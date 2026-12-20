from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import inventory_service as inv
import pytest
import workflow_service as wf_svc
import workflow_store as ws
from engines.lot_intelligence import assess_lot_safety_eligibility
from engines.rescue_cascade import compute_rescue_cascade_options
from farmer_yes import farmer_says_yes
from fastapi.testclient import TestClient
from main import app, state_manager

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _create_lot(
    headers: dict[str, str],
    farmer_id: str,
    farmer_name: str,
    *,
    crop: str = "tomato",
    quantity_q: float = 10.0,
    grade: str = "A",
) -> dict:
    r = client.post(
        "/api/lots",
        headers=headers,
        json={
            "farmer_id": farmer_id,
            "farmer_name": farmer_name,
            "crop": crop,
            "quantity_q": quantity_q,
            "grade": grade,
            "storage_tier": "ambient",
            "destination_id": "APMC-PUNE",
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_01_rescue_never_inflates_commercial_sold_and_reconciles() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=10.0)
    lid = lot["lot_id"]

    # Immediate completed Tier-3 rescue
    r = client.post(
        f"/api/rescue/lots/{lid}/execute",
        headers=h_f,
        json={"tier": 3, "target_id": "BUY-T3-01", "quantity_q": 10.0, "action": "COMPLETE"},
    )
    assert r.status_code == 201, r.text

    inv_lot = inv.get_inventory_lot(lid)
    assert inv_lot is not None
    assert inv_lot.rescued_qty_q == 10.0
    assert inv_lot.sold_qty_q == 0.0
    assert inv_lot.available_qty_q == 0.0

    # Analytics keeps Sold == 0 for purely rescued produce, Rescued == 10q, and reconciles cleanly
    analytics = client.get("/api/analytics/operations", headers=h_op, params={"crop": "tomato"}).json()
    rec = analytics["reconciliation"]
    assert rec["is_reconciled"] is True
    assert abs(rec["delta_q"]) <= 0.01
    assert rec["rescued_q"] >= 10.0
    assert "rescued_q" in rec["formula"]
    assert "returned_q" in rec["note"]


def test_02_returned_cargo_maintains_zero_delta_conservation() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="onion", quantity_q=12.0)
    lid = lot["lot_id"]
    farmer_says_yes(client, h_agg, h_f, lid, 10.0)
    client.post(
        "/api/consignments",
        headers=h_agg,
        json={"allocations": [{"lot_id": lid, "allocated_qty_q": 10.0}], "destination_id": "APMC-PUNE"},
    )
    # Record dispatch of 10q, then partial receipt (7q sold) + explicit dock return (2q returned) + 1q spoilage
    inv.record_dispatch_and_delivery(
        lot_id=lid, phase="DISPATCHED", qty_q=10.0,
        actor_id="TRN-DEMO-01", actor_role="transporter", location="Highway NH-60",
    )
    inv_lot = inv.record_dispatch_and_delivery(
        lot_id=lid, phase="DELIVERED", qty_q=10.0,
        actor_id="BUY-DEMO-01", actor_role="buyer", location="APMC Pune",
        received_qty_q=7.0, returned_qty_q=2.0,
    )
    assert inv_lot.sold_qty_q == 7.0
    assert inv_lot.spoilage_loss_q == 1.0
    assert inv_lot.returned_qty_q == 2.0
    assert inv_lot.available_qty_q == 4.0  # 2.0q untouched + 2.0q returned into available

    # Conservation formula: Available (4) + Sold (7) + Spoilage (1) == Harvested (12); Returned is cumulative flow!
    rhs = (
        inv_lot.available_qty_q + inv_lot.reserved_qty_q + inv_lot.allocated_qty_q
        + inv_lot.dispatched_qty_q + inv_lot.sold_qty_q + inv_lot.rescued_qty_q + inv_lot.spoilage_loss_q
    )
    assert round(rhs, 2) == round(inv_lot.harvested_qty_q, 2)

    analytics = client.get("/api/analytics/operations", headers=h_op, params={"crop": "onion"}).json()
    assert analytics["reconciliation"]["is_reconciled"] is True
    assert abs(analytics["reconciliation"]["delta_q"]) <= 0.01
    assert analytics["reconciliation"]["returned_q"] >= 2.0
    assert "returned_q" in analytics["reconciliation"]["note"]


def test_03_destination_safety_independent_checks_no_unsafe_fallback() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    # Case A: Toxic/contaminated produce (e.g. pesticide / mycotoxin) MUST block ALL Tiers 1-4 including animal feed
    toxic_lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=6.0)
    tid = toxic_lot["lot_id"]
    client.post(
        f"/api/lots/{tid}/inspections",
        headers=h_f,
        json={
            "grade": "C",
            "defects": ["mycotoxin", "pesticide residue"],
            "edible_ok": False,
            "processing_ok": False,
            "feed_ok": True,  # Even if caller flags feed_ok=True, hard safety rule rejects animal feed!
        },
    )
    safety = assess_lot_safety_eligibility(state_manager.lots[tid])
    assert safety["human_edible_eligible"] is False
    assert safety["processing_eligible"] is False
    assert safety["feed_eligible"] is False
    assert safety["compost_eligible"] is False
    assert safety["disposal_eligible"] is False
    assert safety["authorized_disposal_required"] is True

    opts = compute_rescue_cascade_options(
        lot=state_manager.lots[tid],
        markets=state_manager.markets,
        buyers=state_manager.secondary_buyers,
        crops_cfg=state_manager.crops_cfg,
        forecast=state_manager.get_availability_forecast(),
        allow_human_food=safety["human_edible_eligible"],
        allow_processing=safety["processing_eligible"],
        allow_feed=safety["feed_eligible"],
    )
    # Zero Tier 4 food_bank fallback, and Tier 4 animal_feed must also be blocked!
    t4 = next(o for o in opts if o.tier == 4)
    assert t4.feasible is False
    assert t4.target_id == "NONE_SAFE"

    for tier_num in (1, 2, 3, 4):
        assert client.post(
            f"/api/rescue/lots/{tid}/execute",
            headers=h_f,
            json={"tier": tier_num, "action": "APPROVE"},
        ).status_code == 409

    # Also reject ordinary Tier 5 compost for contaminated lots!
    assert client.post(
        f"/api/rescue/lots/{tid}/execute",
        headers=h_op,
        json={"tier": 5, "action": "DISPOSE"},
    ).status_code == 409

    # Case B: Uninspected produce with 0h effective RSL triggers INSPECTION_REQUIRED and cannot auto-approve feed OR ordinary compost
    spoiled_lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=4.0)
    sid = spoiled_lot["lot_id"]
    state_manager.lots[sid].effective_rsl_hours = 0.0
    state_manager.lots[sid].spoilage_pct = 94.0
    s_safety = assess_lot_safety_eligibility(state_manager.lots[sid])
    assert s_safety["feed_eligible"] is False
    assert s_safety["inspection_required"] is True
    assert s_safety["authorized_disposal_required"] is False
    assert s_safety["operational_state"] == "INSPECTION_REQUIRED"
    assert client.post(f"/api/rescue/lots/{sid}/execute", headers=h_f, json={"tier": 4}).status_code == 409
    assert client.post(f"/api/rescue/lots/{sid}/execute", headers=h_op, json={"tier": 5, "action": "DISPOSE"}).status_code == 409
    # After verified physical inspection confirms uncontaminated spoilage, Tier 5 bio-compost proceeds cleanly
    client.post(
        f"/api/lots/{sid}/inspections",
        headers=h_f,
        json={"grade": "C", "defects": ["overripe bruising"], "edible_ok": False, "processing_ok": False, "feed_ok": False},
    )
    assert client.post(f"/api/rescue/lots/{sid}/execute", headers=h_op, json={"tier": 5, "action": "DISPOSE"}).status_code == 201


def test_04_rescue_failure_injection_boundaries_roll_back_cleanly(monkeypatch: pytest.MonkeyPatch) -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    def _cap(buyer_id: str = "BUY-T3-01") -> float:
        ws.sync_buyer_capacities_from_seeds(state_manager.secondary_buyers)
        return next(c for c in ws.list_buyer_capacities() if c.buyer_id == buyer_id).remaining_capacity_q

    # Boundary 1: reserve_inventory_resource fails -> buyer capacity rolled back!
    lot1 = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=5.0)
    cap_before = _cap("BUY-T3-01")
    with monkeypatch.context() as m:
        m.setattr(inv, "reserve_inventory_resource", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("injected reserve fail")))
        with pytest.raises(RuntimeError, match="injected reserve fail"):
            client.post(f"/api/rescue/lots/{lot1['lot_id']}/execute", headers=h_f, json={"tier": 3, "target_id": "BUY-T3-01"})
    assert _cap("BUY-T3-01") == cap_before
    assert inv.get_inventory_lot(lot1["lot_id"]).available_qty_q == 5.0  # type: ignore[union-attr]
    assert ws.list_rescue_operations(lot_id=lot1["lot_id"]) == []

    # Boundary 2: create_rescue_operation fails -> capacity AND reservation AND inventory rolled back!
    with monkeypatch.context() as m:
        m.setattr(ws, "create_rescue_operation", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("injected create_rescue fail")))
        with pytest.raises(RuntimeError, match="injected create_rescue fail"):
            client.post(f"/api/rescue/lots/{lot1['lot_id']}/execute", headers=h_f, json={"tier": 3, "target_id": "BUY-T3-01", "action": "COMPLETE"})
    assert _cap("BUY-T3-01") == cap_before
    l1_after = inv.get_inventory_lot(lot1["lot_id"])
    assert l1_after is not None
    assert l1_after.available_qty_q == 5.0 and l1_after.rescued_qty_q == 0.0 and l1_after.allocated_qty_q == 0.0
    assert state_manager.lots[lot1["lot_id"]].status == "HARVESTED"

    # Boundary 3: event persistence fails AFTER create_rescue_operation -> rescue row deleted & everything restored!
    with monkeypatch.context() as m:
        m.setattr(wf_svc, "_record_lot_and_workflow_event", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("injected event fail")))
        with pytest.raises(RuntimeError, match="injected event fail"):
            client.post(f"/api/rescue/lots/{lot1['lot_id']}/execute", headers=h_f, json={"tier": 3, "target_id": "BUY-T3-01"})
    assert _cap("BUY-T3-01") == cap_before
    assert ws.list_rescue_operations(lot_id=lot1["lot_id"]) == []
    assert inv.get_inventory_lot(lot1["lot_id"]).available_qty_q == 5.0  # type: ignore[union-attr]
    assert state_manager.lots[lot1["lot_id"]].status == "HARVESTED"

    # Boundary 4: update_rescue_operation_svc event fails on COMPLETED confirmation -> rescue stays APPROVED, inventory stays allocated!
    ok_res = client.post(f"/api/rescue/lots/{lot1['lot_id']}/execute", headers=h_f, json={"tier": 3, "target_id": "BUY-T3-01", "action": "APPROVE"})
    assert ok_res.status_code == 201
    rid = ok_res.json()["rescue_id"]
    with monkeypatch.context() as m:
        m.setattr(wf_svc, "_record_lot_and_workflow_event", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("injected receipt event fail")))
        with pytest.raises(RuntimeError, match="injected receipt event fail"):
            client.patch(f"/api/rescue/operations/{rid}", headers=h_op, json={"status": "COMPLETED", "received_qty_q": 5.0})
    op_after = next(o for o in ws.list_rescue_operations(lot_id=lot1["lot_id"]) if o.rescue_id == rid)
    assert op_after.status == "APPROVED"
    l1_mid = inv.get_inventory_lot(lot1["lot_id"])
    assert l1_mid is not None and l1_mid.rescued_qty_q == 0.0 and l1_mid.allocated_qty_q == 5.0


def test_05_rescue_idempotent_retry_and_concurrent_safety() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot_idem = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=4.0)
    lid_i = lot_idem["lot_id"]
    ws.sync_buyer_capacities_from_seeds(state_manager.secondary_buyers)
    cap_before = next(c for c in ws.list_buyer_capacities() if c.buyer_id == "BUY-T3-01").remaining_capacity_q

    payload = {
        "tier": 3,
        "target_id": "BUY-T3-01",
        "quantity_q": 4.0,
        "action": "COMPLETE",
        "idempotency_key": f"idem-retry-{lid_i}",
    }
    r1 = client.post(f"/api/rescue/lots/{lid_i}/execute", headers=h_f, json=payload)
    r2 = client.post(f"/api/rescue/lots/{lid_i}/execute", headers=h_f, json=payload)
    assert r1.status_code == 201 and r2.status_code == 201
    assert r1.json()["rescue_id"] == r2.json()["rescue_id"]
    # Capacity deducted ONCE only (4.0q, not 8.0q)
    assert next(c for c in ws.list_buyer_capacities() if c.buyer_id == "BUY-T3-01").remaining_capacity_q == cap_before - 4.0

    # Concurrent calls without shared idempotency key: only 1 succeeds (201), others blocked (409)
    lot_race = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=3.0)
    lid_r = lot_race["lot_id"]

    def _submit(_: int) -> int:
        res = client.post(
            f"/api/rescue/lots/{lid_r}/execute",
            headers=h_f,
            json={"tier": 3, "target_id": "BUY-T3-01", "quantity_q": 3.0, "action": "APPROVE"},
        )
        return res.status_code

    with ThreadPoolExecutor(max_workers=3) as pool:
        codes = list(pool.map(_submit, [1, 2, 3]))
    assert codes.count(201) == 1
    assert codes.count(409) == 2

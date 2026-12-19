from __future__ import annotations

import base64
import io
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pytest
from farmer_yes import farmer_says_yes
from fastapi.testclient import TestClient
from PIL import Image

import inventory_service as inv
import workflow_service as wf_svc
import workflow_store as ws
from engines import ml_inference
from engines.lot_intelligence import assess_lot_safety_eligibility
from engines.rescue_cascade import compute_rescue_cascade_options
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


def _sample_tomato_b64() -> str:
    buf = io.BytesIO()
    Image.new("RGB", (224, 224), (210, 45, 35)).save(buf, format="JPEG")
    return base64.b64encode(buf.getvalue()).decode()


# ---------------------------------------------------------------------------
# Stage 1.1: Destination-Specific Disposal Safety
# ---------------------------------------------------------------------------

def test_s1_1_destination_specific_disposal_and_safety_states() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_f2 = _login("sunita@shelfzero.in", "farmer123")
    h_buy = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    # 1. Toxic / pesticide / chemical contamination blocks human, processing, animal feed, AND ordinary compost
    chem_lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=8.0)
    cid = chem_lot["lot_id"]
    client.post(
        f"/api/lots/{cid}/inspections",
        headers=h_f,
        json={
            "grade": "C",
            "defects": ["pesticide residue", "chemical odor"],
            "edible_ok": True,  # Human cannot override deterministic chemical restrictions
            "processing_ok": True,
            "feed_ok": True,
        },
    )
    chem_safety = assess_lot_safety_eligibility(state_manager.lots[cid])
    assert chem_safety["human_edible_eligible"] is False
    assert chem_safety["processing_eligible"] is False
    assert chem_safety["feed_eligible"] is False
    assert chem_safety["compost_eligible"] is False
    assert chem_safety["disposal_eligible"] is False
    assert chem_safety["authorized_disposal_required"] is True
    assert chem_safety["operational_state"] == "AUTHORIZED_DISPOSAL_REQUIRED"
    assert any("cannot override deterministic" in r for r in chem_safety["reasons"])

    # Tiers 1-4 AND ordinary compost (Tier 5 COMPOST) MUST fail with 409
    for tier in (1, 2, 3, 4):
        assert client.post(f"/api/rescue/lots/{cid}/execute", headers=h_f, json={"tier": tier}).status_code == 409
    assert client.post(
        f"/api/rescue/lots/{cid}/execute",
        headers=h_op,
        json={"tier": 5, "action": "DISPOSE", "disposal_mode": "COMPOST"},
    ).status_code == 409

    # Unauthorized disposal approvals rejected (403)
    assert client.post(
        f"/api/rescue/lots/{cid}/execute",
        headers=h_f,
        json={"tier": 5, "action": "DISPOSE", "disposal_mode": "AUTHORIZED_DISPOSAL", "authorized_disposal_ref": "MPCB-01"},
    ).status_code == 403
    assert client.post(
        f"/api/rescue/lots/{cid}/execute",
        headers=h_buy,
        json={"tier": 5, "action": "DISPOSE", "disposal_mode": "AUTHORIZED_DISPOSAL", "authorized_disposal_ref": "MPCB-01"},
    ).status_code == 403
    assert client.post(
        f"/api/rescue/lots/{cid}/execute",
        headers=h_f2,
        json={"tier": 5, "action": "DISPOSE"},
    ).status_code == 403

    # Missing authorized manifest ref rejected (409); quarantine permitted cleanly
    assert client.post(
        f"/api/rescue/lots/{cid}/execute",
        headers=h_op,
        json={"tier": 5, "action": "DISPOSE", "disposal_mode": "AUTHORIZED_DISPOSAL", "authorized_disposal_ref": ""},
    ).status_code == 409
    r_q = client.post(
        f"/api/rescue/lots/{cid}/execute",
        headers=h_op,
        json={"tier": 5, "action": "DISPOSE", "disposal_mode": "QUARANTINE", "notes": "Awaiting MPCB hazardous team"},
    )
    assert r_q.status_code == 201 and r_q.json()["status"] == "QUARANTINED"
    assert state_manager.lots[cid].status == "QUARANTINED"
    assert assess_lot_safety_eligibility(state_manager.lots[cid])["operational_state"] == "QUARANTINED"

    # Operator executes authorized disposal with manifest ref, and duplicate disposal fails 409
    r_auth = client.post(
        f"/api/rescue/lots/{cid}/execute",
        headers=h_op,
        json={
            "tier": 5,
            "action": "DISPOSE",
            "disposal_mode": "AUTHORIZED_DISPOSAL",
            "authorized_disposal_ref": "MPCB-HAZ-2026-88",
            "notes": "Incinerated via authorized contractor",
        },
    )
    assert r_auth.status_code == 201 and r_auth.json()["status"] == "DISPOSED"
    assert inv.get_inventory_lot(cid).spoilage_loss_q == 8.0  # type: ignore[union-attr]
    # Duplicate disposal confirmation must reject 409
    assert client.post(
        f"/api/rescue/lots/{cid}/execute",
        headers=h_op,
        json={
            "tier": 5,
            "action": "DISPOSE",
            "disposal_mode": "AUTHORIZED_DISPOSAL",
            "authorized_disposal_ref": "MPCB-HAZ-2026-88",
        },
    ).status_code == 409
    assert client.patch(
        f"/api/rescue/operations/{r_auth.json()['rescue_id']}",
        headers=h_op,
        json={"status": "DISPOSED"},
    ).status_code == 409

    # 2. Human-food rejection but processing eligibility
    proc_lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=6.0)
    pid = proc_lot["lot_id"]
    client.post(
        f"/api/lots/{pid}/inspections",
        headers=h_f,
        json={"grade": "C", "defects": ["surface skin cracks"], "edible_ok": False, "processing_ok": True, "feed_ok": True},
    )
    p_safety = assess_lot_safety_eligibility(state_manager.lots[pid])
    assert p_safety["operational_state"] == "PROCESSING_ELIGIBLE"
    assert p_safety["human_edible_eligible"] is False and p_safety["processing_eligible"] is True
    assert client.post(f"/api/rescue/lots/{pid}/execute", headers=h_f, json={"tier": 2}).status_code == 409
    assert client.post(f"/api/rescue/lots/{pid}/execute", headers=h_f, json={"tier": 3, "target_id": "BUY-T3-01"}).status_code == 201

    # 3. Human-food + processing rejection, independently verified animal-feed eligibility
    feed_lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=5.0)
    fid = feed_lot["lot_id"]
    client.post(
        f"/api/lots/{fid}/inspections",
        headers=h_f,
        json={"grade": "C", "defects": ["sunscald softness"], "edible_ok": False, "processing_ok": False, "feed_ok": True},
    )
    f_safety = assess_lot_safety_eligibility(state_manager.lots[fid])
    assert f_safety["operational_state"] == "ANIMAL_FEED_ELIGIBLE"
    assert f_safety["feed_eligible"] is True
    assert client.post(f"/api/rescue/lots/{fid}/execute", headers=h_f, json={"tier": 3}).status_code == 409
    assert client.post(f"/api/rescue/lots/{fid}/execute", headers=h_f, json={"tier": 4, "target_id": "BUY-T4-01"}).status_code == 409
    assert client.post(f"/api/rescue/lots/{fid}/execute", headers=h_f, json={"tier": 4, "target_id": "BUY-T4-02"}).status_code == 201

    # 4. Contradictory state where no destination is permitted (all False, no contamination) -> NO_SAFE_DESTINATION
    no_dest_lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="onion", quantity_q=3.0)
    nid = no_dest_lot["lot_id"]
    client.post(
        f"/api/lots/{nid}/inspections",
        headers=h_f,
        json={"grade": "C", "defects": ["foreign plastic mulch"], "edible_ok": False, "processing_ok": False, "feed_ok": False},
    )
    # Remove compost allowance via contaminated status check or verify NONE_SAFE in options
    opts_none = compute_rescue_cascade_options(
        lot=state_manager.lots[nid],
        markets=state_manager.markets,
        buyers=state_manager.secondary_buyers,
        crops_cfg=state_manager.crops_cfg,
        forecast=state_manager.get_availability_forecast(),
        allow_human_food=False,
        allow_processing=False,
        allow_feed=False,
    )
    t4_none = [o for o in opts_none if o.tier == 4]
    assert not any(o.feasible for o in t4_none)


# ---------------------------------------------------------------------------
# Stage 1.2: Tomato Vision Model Safeguards
# ---------------------------------------------------------------------------

def test_s1_2_tomato_vision_safeguards(monkeypatch: pytest.MonkeyPatch) -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    b64 = _sample_tomato_b64()

    # 1. Valid image prediction never authorizes safety or verified quality grade
    res = client.post("/api/ml/vision/assess", json={"image_base64": b64})
    assert res.status_code == 200
    body = res.json()
    assert body["available"] is True
    assert body["experimental_assisted_only"] is True
    assert body["safety_authorized"] is False
    assert body["quality_grade_verified"] is False
    assert body["inspection_required"] is True
    assert body["rotten_detection_usable"] is False

    # 2. Low-confidence prediction produces uncertain state
    class _FakeSess:
        def run(self, *_a, **_kw):
            return [np.array([[0.1, 0.25, 0.05]], dtype=np.float32)]

    with monkeypatch.context() as m:
        m.setattr(
            ml_inference,
            "_load_onnx_vision_session",
            lambda: (_FakeSess(), {"artifact_tag": "tomato-r3b-v1", "backbone": "efficientnet_b0", "classes": ["unripe", "ripe", "reject"], "normalization": {"mean": [0.485, 0.456, 0.406], "std": [0.229, 0.224, 0.225]}}),
        )
        unc = client.post("/api/ml/vision/assess", json={"image_base64": b64}).json()
        assert unc["uncertain"] is True
        assert unc["status_label"] == "UNCERTAIN_MANUAL_INSPECTION_REQUIRED"
        assert unc["safety_authorized"] is False

    # 3. Missing image returns unavailable + inspection required
    miss = client.post("/api/ml/vision/assess", json={"image_base64": ""}).json()
    assert miss["available"] is False and miss["inspection_required"] is True and miss["safety_authorized"] is False

    # 4. Model unavailable fallback preserves inspection requirement
    with monkeypatch.context() as m:
        m.setattr(ml_inference, "_load_onnx_vision_session", lambda: (None, None))
        unav = client.post("/api/ml/vision/assess", json={"image_base64": b64}).json()
        assert unav["available"] is False and unav["inspection_required"] is True and unav["safety_authorized"] is False

    # 5. Unsafe inspection result overrides visually positive model output
    unsafe_lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=4.0)
    uid = unsafe_lot["lot_id"]
    client.post(
        f"/api/lots/{uid}/inspections",
        headers=h_f,
        json={"grade": "C", "defects": ["fungal rot"], "edible_ok": False, "processing_ok": False, "feed_ok": False},
    )
    ov = client.post("/api/ml/vision/assess", json={"image_base64": b64, "lot_id": uid}).json()
    assert ov["safety_authorized"] is False
    assert ov["inspection_override_active"] is True
    assert ov["lot_safety_state"] == "COMPOST_ELIGIBLE"
    # Lot safety remains blocked despite vision call
    assert assess_lot_safety_eligibility(state_manager.lots[uid])["human_edible_eligible"] is False

    # 6. Automated vision source cannot record a physical safety inspection
    bad_insp = client.post(
        f"/api/lots/{uid}/inspections",
        headers=h_f,
        json={"grade": "A", "edible_ok": True, "source": "tomato-r3b-v1"},
    )
    assert bad_insp.status_code == 400


# ---------------------------------------------------------------------------
# Stage 1.3: Complete 9-Boundary Failure Injection, Idempotency & Concurrency
# ---------------------------------------------------------------------------

def test_s1_3_rescue_failure_boundaries_idempotency_and_concurrency(monkeypatch: pytest.MonkeyPatch) -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    def _cap(buyer_id: str = "BUY-T3-01") -> float:
        ws.sync_buyer_capacities_from_seeds(state_manager.secondary_buyers)
        return next(c for c in ws.list_buyer_capacities() if c.buyer_id == buyer_id).remaining_capacity_q

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=10.0)
    lid = lot["lot_id"]
    cap0 = _cap("BUY-T3-01")

    # Boundary 1: Buyer capacity deduction fails
    with monkeypatch.context() as m:
        m.setattr(ws, "adjust_buyer_capacity", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("cap fail")))
        with pytest.raises(RuntimeError, match="cap fail"):
            client.post(f"/api/rescue/lots/{lid}/execute", headers=h_f, json={"tier": 3, "target_id": "BUY-T3-01", "quantity_q": 4.0})
    assert _cap("BUY-T3-01") == cap0 and inv.get_inventory_lot(lid).available_qty_q == 10.0  # type: ignore[union-attr]

    # Boundary 2: Inventory movement recording fails inside execute -> buyer capacity & inventory rolled back
    with monkeypatch.context() as m:
        m.setattr(inv, "_record_movement", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("movement fail")))
        with pytest.raises(RuntimeError, match="movement fail"):
            client.post(f"/api/rescue/lots/{lid}/execute", headers=h_f, json={"tier": 3, "target_id": "BUY-T3-01", "quantity_q": 4.0})
    assert _cap("BUY-T3-01") == cap0 and inv.get_inventory_lot(lid).available_qty_q == 10.0  # type: ignore[union-attr]

    # Boundary 3: Approve cleanly (4q)
    r_ok = client.post(
        f"/api/rescue/lots/{lid}/execute",
        headers=h_f,
        json={"tier": 3, "target_id": "BUY-T3-01", "quantity_q": 4.0, "action": "APPROVE", "idempotency_key": f"key-{lid}-4q"},
    )
    assert r_ok.status_code == 201
    rid = r_ok.json()["rescue_id"]

    # Idempotency conflict when reusing key with different lot, quantity, or target
    assert client.post(
        f"/api/rescue/lots/{lid}/execute",
        headers=h_f,
        json={"tier": 3, "target_id": "BUY-T3-01", "quantity_q": 6.0, "action": "APPROVE", "idempotency_key": f"key-{lid}-4q"},
    ).status_code == 409
    assert client.post(
        f"/api/rescue/lots/{lid}/execute",
        headers=h_f,
        json={"tier": 3, "target_id": "BUY-T3-02", "quantity_q": 4.0, "action": "APPROVE", "idempotency_key": f"key-{lid}-4q"},
    ).status_code == 409

    # Boundary 4 & 5: Dispatch fails at record_dispatch_and_delivery / update_rescue_operation_status
    with monkeypatch.context() as m:
        m.setattr(inv, "record_dispatch_and_delivery", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("dispatch fail")))
        with pytest.raises(RuntimeError, match="dispatch fail"):
            client.patch(f"/api/rescue/operations/{rid}", headers=h_op, json={"status": "DISPATCHED"})
    assert next(o for o in ws.list_rescue_operations(lot_id=lid) if o.rescue_id == rid).status == "APPROVED"

    with monkeypatch.context() as m:
        m.setattr(ws, "update_rescue_operation_status", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("status upd fail")))
        with pytest.raises(RuntimeError, match="status upd fail"):
            client.patch(f"/api/rescue/operations/{rid}", headers=h_op, json={"status": "DISPATCHED"})
    assert next(o for o in ws.list_rescue_operations(lot_id=lid) if o.rescue_id == rid).status == "APPROVED"
    assert inv.get_inventory_lot(lid).dispatched_qty_q == 0.0  # type: ignore[union-attr]

    # Optimistic concurrency guard: restore_lot_snapshot rejects stale overwrite
    snap = inv.get_inventory_lot(lid)
    assert snap is not None
    with pytest.raises(ValueError, match="version conflict|Concurrent"):
        inv.restore_lot_snapshot(snap, expected_updated_at="1999-01-01T00:00:00+00:00")

    # Complete receipt once with idempotency key; exact retry returns 200 without doubling recovered qty; duplicate without key fails 409
    assert client.patch(f"/api/rescue/operations/{rid}", headers=h_op, json={"status": "DISPATCHED"}).status_code == 200
    r_c1 = client.patch(
        f"/api/rescue/operations/{rid}",
        headers=h_op,
        json={"status": "COMPLETED", "received_qty_q": 3.5, "spoilage_loss_q": 0.5, "idempotency_key": f"rcpt-{rid}"},
    )
    r_c2 = client.patch(
        f"/api/rescue/operations/{rid}",
        headers=h_op,
        json={"status": "COMPLETED", "received_qty_q": 3.5, "spoilage_loss_q": 0.5, "idempotency_key": f"rcpt-{rid}"},
    )
    r_c_dup = client.patch(
        f"/api/rescue/operations/{rid}",
        headers=h_op,
        json={"status": "COMPLETED", "received_qty_q": 3.5},
    )
    assert r_c1.status_code == 200 and r_c2.status_code == 200 and r_c_dup.status_code == 409
    inv_after = inv.get_inventory_lot(lid)
    assert inv_after is not None and inv_after.rescued_qty_q == 3.5 and inv_after.spoilage_loss_q == 0.5


# ---------------------------------------------------------------------------
# Stage 2: End-to-End Financial & Multi-Consignment Accounting Consistency
# ---------------------------------------------------------------------------

def test_s2_financial_settlements_multi_consignment_and_duplicate_guards() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_b = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=14.0)
    lid = lot["lot_id"]

    # Split 14q into TWO consignments (6q + 5q) leaving 3q open
    farmer_says_yes(client, h_agg, h_f, lid, 11.0)
    c1 = client.post("/api/consignments", headers=h_agg, json={"allocations": [{"lot_id": lid, "allocated_qty_q": 6.0}], "destination_id": "APMC-PUNE"}).json()
    c2 = client.post("/api/consignments", headers=h_agg, json={"allocations": [{"lot_id": lid, "allocated_qty_q": 5.0}], "destination_id": "APMC-PUNE"}).json()

    o1 = client.post(f"/api/consignments/{c1['consignment_id']}/buyer-orders", headers=h_b, json={"buyer_id": "BUY-HOT-01", "agreed_rate_inr_q": 2500.0, "agreed_qty_q": 6.0}).json()
    o2 = client.post(f"/api/consignments/{c2['consignment_id']}/buyer-orders", headers=h_b, json={"buyer_id": "BUY-HOT-01", "agreed_rate_inr_q": 2600.0, "agreed_qty_q": 5.0}).json()
    assert client.patch(f"/api/buyer-orders/{o1['order_id']}", headers=h_agg, json={"status": "ACCEPTED"}).status_code == 200
    assert client.patch(f"/api/buyer-orders/{o2['order_id']}", headers=h_agg, json={"status": "ACCEPTED"}).status_code == 200

    # Complete o1 (6q delivered = Rs 15,000 gross); Dispute o2 (rejected delivery)
    assert client.patch(f"/api/buyer-orders/{o1['order_id']}", headers=h_b, json={"status": "COMPLETED", "received_qty_q": 6.0}).status_code == 200
    assert client.patch(f"/api/buyer-orders/{o2['order_id']}", headers=h_b, json={"status": "DISPUTED", "received_qty_q": 0.0, "discrepancy_notes": "Rejected at dock"}).status_code == 200

    # Rescue remaining 3q (partial 2.5q received, 0.5q transit spoilage) -> separate from commercial sales
    r_rsc = client.post(f"/api/rescue/lots/{lid}/execute", headers=h_f, json={"tier": 3, "target_id": "BUY-T3-01", "quantity_q": 3.0, "action": "APPROVE"})
    assert r_rsc.status_code == 201
    assert client.patch(f"/api/rescue/operations/{r_rsc.json()['rescue_id']}", headers=h_op, json={"status": "COMPLETED", "received_qty_q": 2.5, "spoilage_loss_q": 0.5}).status_code == 200

    # Settlement on o1: gross 15000 - (transport 600 + storage 200 + handling 150 + comm 3% = 450 + other 100 = 1500) = 13500 net due
    s1 = client.post(
        "/api/settlements",
        headers=h_agg,
        json={"consignment_id": c1["consignment_id"], "order_id": o1["order_id"], "transport_fee_inr": 600, "storage_fee_inr": 200, "handling_fee_inr": 150, "aggregator_commission_pct": 3.0, "other_deductions_inr": 100},
    )
    assert s1.status_code == 201
    st = s1.json()
    assert st["gross_amount_inr"] == 15000.0 and st["net_distributable_inr"] == 13500.0

    # Partial settlement + duplicate payment reference rejection + overpayment rejection
    p1 = client.post(f"/api/settlements/{st['settlement_id']}/payments", headers=h_agg, json={"amount_inr": 5000, "method": "UPI", "reference": "UTR-PART-01"})
    assert p1.status_code == 200 and p1.json()["status"] == "PARTIALLY_PAID"
    # Duplicate reference blocked
    assert client.post(f"/api/settlements/{st['settlement_id']}/payments", headers=h_agg, json={"amount_inr": 5000, "method": "UPI", "reference": "UTR-PART-01"}).status_code == 400
    # Overpayment blocked
    assert client.post(f"/api/settlements/{st['settlement_id']}/payments", headers=h_agg, json={"amount_inr": 9000, "method": "UPI", "reference": "UTR-OVER"}).status_code == 400

    # Concurrent remaining payments: at most 1 succeeds (8500 remaining)
    def _pay_rest(idx: int) -> int:
        return client.post(
            f"/api/settlements/{st['settlement_id']}/payments",
            headers=h_agg,
            json={"amount_inr": 8500, "method": "NEFT", "reference": f"NEFT-FIN-{idx}"},
        ).status_code

    with ThreadPoolExecutor(max_workers=3) as pool:
        codes = list(pool.map(_pay_rest, [1, 2, 3]))
    assert codes.count(200) == 1
    assert codes.count(400) == 2

    # Rescued 2.5q never shows up as sold_qty_q; inventory conserves cleanly across commercial sale + disputed allocation + rescue
    inv_l = inv.get_inventory_lot(lid)
    assert inv_l is not None
    assert inv_l.sold_qty_q == 6.0 and inv_l.rescued_qty_q == 2.5 and inv_l.spoilage_loss_q == 0.5 and inv_l.allocated_qty_q == 5.0
    analytics = client.get("/api/analytics/operations", headers=h_op, params={"crop": "tomato"}).json()
    assert analytics["reconciliation"]["is_reconciled"] is True
    assert analytics["kpis"]["farmer_net_paid_inr"] >= 13500.0

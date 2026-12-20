from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import demo_seed
import inventory_service as inv
import notification_service as ntf
import pytest
import workflow_store as ws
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
    destination_id: str = "APMC-PUNE",
    village: str = "",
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
            "destination_id": destination_id,
            "village": village,
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_01_duplicate_notifications_deduped_and_lifecycle() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=6.0)
    lid = lot["lot_id"]
    state_manager.lots[lid].risk_status = "AMBER"
    ntf.sync_state_notifications(state_manager)
    # Second sync with escalation AMBER -> RED updates in-place instead of appending duplicate alert
    state_manager.lots[lid].risk_status = "RED"
    state_manager.lots[lid].effective_rsl_hours = 4.5
    ntf.sync_state_notifications(state_manager)

    feed = client.get("/api/notifications", headers=h_f).json()["notifications"]
    lot_alerts = [n for n in feed if n["entity_id"] == lid and n["dedupe_key"] == f"lot_priority:{lid}"]
    assert len(lot_alerts) == 1
    assert lot_alerts[0]["priority"] == "CRITICAL"
    assert lot_alerts[0]["status"] == "ACTIVE"
    assert lot_alerts[0]["action_url"].startswith("/rescue")

    # Acknowledge -> Resolved lifecycle transitions
    nid = lot_alerts[0]["notification_id"]
    ack = client.patch(f"/api/notifications/{nid}", headers=h_f, json={"status": "ACKNOWLEDGED"}).json()
    assert ack["status"] == "ACKNOWLEDGED"
    res = client.patch(f"/api/notifications/{nid}", headers=h_f, json={"status": "RESOLVED"}).json()
    assert res["status"] == "RESOLVED"


def test_02_concurrent_rescue_approval_race() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=10.0)
    lid = lot["lot_id"]

    def _attempt() -> int:
        r = client.post(
            f"/api/rescue/lots/{lid}/execute",
            headers=h_f,
            json={"tier": 3, "target_id": "BUY-T3-01", "quantity_q": 10.0, "action": "APPROVE"},
        )
        return r.status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        codes = list(pool.map(lambda _: _attempt(), range(4)))

    assert codes.count(201) == 1
    assert codes.count(409) == 3
    ops = [op for op in ws.list_rescue_operations(lot_id=lid) if op.status != "CANCELLED"]
    assert len(ops) == 1


def test_03_concurrent_storage_reservation_race() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")
    h_f2 = _login("sunita@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    # Set a tomato-compatible solar chamber capacity tight (12q free)
    target_ch = next(c for h in state_manager.hubs for c in h.chambers if c.storage_tier == "solar")
    target_ch.capacity_q = 12.0
    target_ch.occupied_q = 0.0
    target_ch.reserved_q = 0.0

    l1 = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=8.0)
    l2 = _create_lot(h_f2, "FRM-1002", "Sunita Deshmukh", crop="tomato", quantity_q=8.0)

    def _book(hdrs: dict[str, str], lot_id: str) -> int:
        return client.post(
            "/api/storage/bookings",
            headers=hdrs,
            json={"lot_id": lot_id, "chamber_id": target_ch.chamber_id, "duration_days": 3},
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_book, h_f1, l1["lot_id"])
        f2 = pool.submit(_book, h_f2, l2["lot_id"])
        codes = [f1.result(), f2.result()]

    assert codes.count(201) == 1
    assert codes.count(409) == 1
    assert inv.get_chamber_reserved_qty(target_ch.chamber_id) == 8.0


def test_04_expired_buyer_demand_window_excluded() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_buy = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=8.0, destination_id="APMC-PUNE")
    expired_iso = (datetime.now(timezone.utc) - timedelta(hours=3)).isoformat()
    r_dem = client.post(
        "/api/buyer/demands",
        headers=h_buy,
        json={
            "buyer_id": "BUY-HOT-01",
            "buyer_name": "Expired Window Buyer",
            "crop": "tomato",
            "qty_q": 8.0,
            "grade": "B",
            "destination_id": "APMC-PUNE",
            "max_price_inr_q": 3500.0,
            "needed_by": expired_iso,
        },
    )
    assert r_dem.status_code == 201, r_dem.text
    did = r_dem.json()["demand_id"]

    res = client.get(f"/api/matching/lots/{lot['lot_id']}", headers=h_f).json()
    verified_ids = {m["demand_id"] for m in res.get("verified_buyer_demands", [])}
    assert did not in verified_ids
    rejected = {m["demand_id"]: m for m in res.get("rejected_demands", [])}
    assert did in rejected
    assert "expired" in rejected[did]["reason"].lower()


def test_05_collective_quantity_changes_and_partial_conversion() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    # Large 22q lot partially contributed (10q) -> fits inside 15q VEH-NSK-02 cleanly (previously checked full_lot_qty=22q and crashed)
    lot = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=22.0, grade="A", destination_id="APMC-PUNE")
    lid = lot["lot_id"]

    r_colv = client.post(
        "/api/collectives",
        headers=h_agg,
        json={
            "title": "Partial Contribution Pool",
            "destination_id": "APMC-PUNE",
            "vehicle_id": "VEH-NSK-02",
            "members": [{"lot_id": lid, "contributed_qty_q": 10.0}],
        },
    )
    assert r_colv.status_code == 201, r_colv.text
    cid = r_colv.json()["collective_id"]

    assert client.post(
        f"/api/collectives/{cid}/consent",
        headers=h_f1,
        json={"lot_id": lid, "consent_status": "CONSENTED"},
    ).status_code == 200

    # Consume 15q elsewhere so only 7q remains (<10q consented) -> conversion must fail with 409!
    ws.create_collection_request(
        lot_id=lid, farmer_id="FRM-1001", farmer_name="Ramesh Patil",
        crop="tomato", grade="A", village="Pimpalgaon", requested_qty_q=15.0,
        proposed_pickup_ts=datetime.now(timezone.utc).isoformat(), destination_id="APMC-PUNE",
    )
    inv.reserve_inventory_resource(
        lot_id=lid, resource_type="consignment", resource_id="HOLD-TEST",
        quantity_q=15.0, requester_id="AGG-PMP-01", requester_role="aggregator", status="CONFIRMED",
    )
    r_conv_fail = client.post(f"/api/collectives/{cid}/convert-consignment", headers=h_agg)
    assert r_conv_fail.status_code == 409

    # Create exact fresh 22q lot and contribute 10q on 15q truck -> succeeds with consignment=10q & remaining=12q!
    lot2 = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=22.0, grade="A", destination_id="APMC-PUNE")
    lid2 = lot2["lot_id"]
    colv2 = client.post(
        "/api/collectives",
        headers=h_agg,
        json={
            "title": "Partial Lot 10q Pool",
            "destination_id": "APMC-PUNE",
            "vehicle_id": "VEH-NSK-02",
            "members": [{"lot_id": lid2, "contributed_qty_q": 10.0}],
        },
    ).json()
    cid2 = colv2["collective_id"]
    assert client.post(f"/api/collectives/{cid2}/consent", headers=h_f1, json={"lot_id": lid2, "consent_status": "CONSENTED"}).status_code == 200
    r_conv_ok = client.post(f"/api/collectives/{cid2}/convert-consignment", headers=h_agg)
    assert r_conv_ok.status_code == 200, r_conv_ok.text
    assert r_conv_ok.json()["consignment"]["total_qty_q"] == 10.0
    assert inv.get_inventory_lot(lid2).available_qty_q == 12.0  # type: ignore[union-attr]


def test_06_collective_route_or_cost_change_requires_reconsent() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=10.0, grade="A", destination_id="APMC-PUNE")
    lid = lot["lot_id"]

    # Operator must NOT be able to forge farmer consent (403)
    colv = client.post(
        "/api/collectives",
        headers=h_agg,
        json={"title": "Re-consent Guard Pool", "destination_id": "APMC-PUNE", "members": [{"lot_id": lid}]},
    ).json()
    cid = colv["collective_id"]
    assert client.post(
        f"/api/collectives/{cid}/consent",
        headers=h_op,
        json={"lot_id": lid, "consent_status": "CONSENTED"},
    ).status_code == 403

    assert client.post(
        f"/api/collectives/{cid}/consent",
        headers=h_f1,
        json={"lot_id": lid, "consent_status": "CONSENTED"},
    ).status_code == 200
    assert client.post(
        f"/api/collectives/{cid}/plan-transport",
        headers=h_agg,
        json={"vehicle_id": "VEH-NSK-02", "agreed_rate_inr_q": 2600.0},
    ).status_code == 200

    # Change vehicle/rate after initial plan -> requires_reconsent=True & resets consent to PENDING!
    r_replan = client.post(
        f"/api/collectives/{cid}/plan-transport",
        headers=h_agg,
        json={"vehicle_id": "VEH-NSK-01", "agreed_rate_inr_q": 2100.0, "handling_fee_inr_q": 75.0},
    )
    assert r_replan.status_code == 200, r_replan.text
    body = r_replan.json()
    assert body["route_plan"]["requires_reconsent"] is True
    assert body["members"][0]["consent_status"] == "PENDING"
    assert client.post(f"/api/collectives/{cid}/convert-consignment", headers=h_agg).status_code == 409

    # Farmer re-consents -> conversion succeeds
    assert client.post(
        f"/api/collectives/{cid}/consent",
        headers=h_f1,
        json={"lot_id": lid, "consent_status": "CONSENTED"},
    ).status_code == 200
    assert client.post(f"/api/collectives/{cid}/convert-consignment", headers=h_agg).status_code == 200


def test_07_missing_sensor_history_honest_disclosure() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="onion", quantity_q=8.0)
    lid = lot["lot_id"]
    state_manager.lots[lid].telemetry_history = []
    intel = client.get(f"/api/intelligence/lots/{lid}", headers=h_f).json()
    assert intel["environment"]["has_historical_series"] is False
    assert intel["epistemic_labels"]["inspection"] == "UNKNOWN"
    assert "MODELED" in intel["epistemic_labels"]["rsl_prediction"]


def test_08_unavailable_live_weather_station_offline_disclosure() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    client.post("/api/crisis/reset", headers=h_op)

    wx = client.get("/api/weather/intelligence", headers=h_op).json()
    # Under pytest offline guard live Open-Meteo is disabled -> must explicitly label snapshot/stale
    assert wx["has_live_api_data"] is False
    assert all(h["data_type"] == "OFFLINE_SNAPSHOT" for h in wx["hubs"])
    assert all(h["stale_disclosure"] for h in wx["hubs"])
    assert all("observed_at" in li for li in wx["lot_impacts"])


def test_09_mandi_supply_without_buyer_demand_fallback() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)
    # Remove all open buyer demands so only APMC mandi benchmarks exist
    for dem in ws.list_buyer_demands(status="OPEN"):
        ws.cancel_buyer_demand(dem.demand_id)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=6.0)
    res = client.get(f"/api/matching/lots/{lot['lot_id']}", headers=h_f).json()
    assert res["verified_buyer_demands"] == []
    assert len(res["mandi_benchmarks"]) >= 1
    assert any(m.get("demand_classification") == "MARKET_SUPPLY_BENCHMARK_NOT_DEMAND" for m in res["mandi_benchmarks"])


def test_10_incomplete_passport_explicit_state_and_no_blank_custody() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="potato", quantity_q=5.0, village="")
    lid = lot["lot_id"]
    # Simulate an unverified lot with zero persisted blocks / missing chain / missing destination metadata
    with ws._connect() as conn:
        conn.execute("DELETE FROM traceability_blocks WHERE lot_id = ?", (lid,))
        conn.commit()
    state_manager.ledger._chains.pop(lid, None)
    state_manager.lots[lid].destination_id = ""
    pp = client.get(f"/api/lots/{lid}/passport-full", headers=h_f).json()
    assert pp["verification_state"] == "NOT_VERIFIED"
    assert pp["physical_inspection_status"] == "UNVERIFIED"
    assert pp["variety_recorded"] is False
    assert pp["farmer_identity"]["village_recorded"] is False
    assert "Currently at  ()" not in str(pp)


def test_11_partial_delivery_and_receipt_discrepancy() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=10.0)
    lid = lot["lot_id"]
    r_exec = client.post(
        f"/api/rescue/lots/{lid}/execute",
        headers=h_f,
        json={"tier": 3, "target_id": "BUY-T3-01", "quantity_q": 10.0, "action": "APPROVE"},
    ).json()
    rid = r_exec["rescue_id"]

    # Totals must NOT credit recovery before receipt confirmation!
    surp_mid = client.get("/api/rescue/surplus", headers=h_op).json()
    assert surp_mid["totals"]["received_q"] == 0.0
    assert surp_mid["totals"]["committed_qty_q"] == 10.0

    # Dispatch then confirm partial receipt (8.5q received, 1.5q arrival shrinkage)
    assert client.patch(f"/api/rescue/operations/{rid}", headers=h_op, json={"status": "DISPATCHED"}).status_code == 200
    r_comp = client.patch(
        f"/api/rescue/operations/{rid}",
        headers=h_op,
        json={"status": "COMPLETED", "received_qty_q": 8.5, "spoilage_loss_q": 1.5, "receiver_name": "Intake Gate #2"},
    )
    assert r_comp.status_code == 200, r_comp.text
    body = r_comp.json()
    assert body["received_qty_q"] == 8.5
    assert body["spoilage_loss_q"] == 1.5
    assert body["recovered_value_inr"] < body["salvage_value_inr"]

    inv_lot = inv.get_inventory_lot(lid)
    assert inv_lot is not None
    assert inv_lot.rescued_qty_q == 8.5
    assert inv_lot.sold_qty_q == 0.0
    assert inv_lot.spoilage_loss_q == 1.5


def test_12_rescue_destination_safety_tier_crop_rejection() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="onion", quantity_q=6.0)
    lid = lot["lot_id"]
    # Tier mismatch: BUY-T3-01 is tier 3, calling with tier=2 must return 409
    assert client.post(
        f"/api/rescue/lots/{lid}/execute",
        headers=h_f,
        json={"tier": 2, "target_id": "BUY-T3-01", "quantity_q": 6.0},
    ).status_code == 409
    # Crop mismatch: onion cannot go to tomato/grape-only processor BUY-T3-01 under tier=3
    accepted_crops = next(b.accepted_crops for b in state_manager.secondary_buyers if b.buyer_id == "BUY-T3-01")
    if "onion" not in accepted_crops:
        assert client.post(
            f"/api/rescue/lots/{lid}/execute",
            headers=h_f,
            json={"tier": 3, "target_id": "BUY-T3-01", "quantity_q": 6.0},
        ).status_code == 409


def test_13_cross_organization_access_blocked() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")
    h_f2 = _login("sunita@shelfzero.in", "farmer123")
    h_buy1 = _login("buyer@shelfzero.in", "provider123")
    h_sto1 = _login("storage@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot1 = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=6.0)
    lid = lot1["lot_id"]
    assert client.get(f"/api/intelligence/lots/{lid}", headers=h_f2).status_code == 403
    assert client.get(f"/api/lots/{lid}/passport-full", headers=h_f2).status_code == 403
    assert client.post(f"/api/rescue/lots/{lid}/execute", headers=h_f2, json={"tier": 2}).status_code == 403
    assert client.get("/api/operator/overview", headers=h_buy1).status_code == 403
    assert client.get("/api/operator/overview", headers=h_sto1).status_code == 403


def test_14_inventory_conservation_across_partial_splits_and_rescue() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_b = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=15.0)
    lid = lot["lot_id"]
    farmer_says_yes(client, h_agg, h_f, lid, 9.0)
    con = client.post(
        "/api/consignments",
        headers=h_agg,
        json={"allocations": [{"lot_id": lid, "allocated_qty_q": 9.0}], "destination_id": "APMC-PUNE"},
    ).json()
    ord_rec = client.post(
        f"/api/consignments/{con['consignment_id']}/buyer-orders",
        headers=h_b,
        json={"buyer_id": "BUY-HOT-01", "agreed_rate_inr_q": 2600.0, "agreed_qty_q": 9.0},
    ).json()
    assert client.patch(f"/api/buyer-orders/{ord_rec['order_id']}", headers=h_agg, json={"status": "ACCEPTED"}).status_code == 200
    assert client.patch(
        f"/api/buyer-orders/{ord_rec['order_id']}",
        headers=h_b,
        json={"status": "COMPLETED", "received_qty_q": 8.0, "discrepancy_notes": "1q bruised"},
    ).status_code == 200

    # Rescue remaining 6q
    r_rsc = client.post(
        f"/api/rescue/lots/{lid}/execute",
        headers=h_f,
        json={"tier": 3, "target_id": "BUY-T3-01", "quantity_q": 6.0, "action": "COMPLETE"},
    )
    assert r_rsc.status_code == 201, r_rsc.text

    analytics = client.get("/api/analytics/operations", headers=h_op).json()
    rec = analytics["reconciliation"]
    assert abs(rec["delta_q"]) <= 0.05
    assert rec["is_reconciled"] is True
    inv_lot = inv.get_inventory_lot(lid)
    assert inv_lot is not None
    assert inv_lot.sold_qty_q == 8.0
    assert inv_lot.rescued_qty_q == 6.0
    assert inv_lot.spoilage_loss_q == 1.0
    accounted = (
        inv_lot.available_qty_q + inv_lot.reserved_qty_q + inv_lot.allocated_qty_q
        + inv_lot.dispatched_qty_q + inv_lot.sold_qty_q + inv_lot.rescued_qty_q
        + inv_lot.spoilage_loss_q
    )
    assert round(accounted, 2) == round(inv_lot.harvested_qty_q, 2)


def test_15_all_13_demo_accounts_and_6_roles_isolated(monkeypatch: pytest.MonkeyPatch) -> None:
    pw = "FinalHardening#13"
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "1")
    monkeypatch.setenv("SHELFZERO_DEMO_ACCOUNT_PASSWORD", pw)

    accounts = [
        ("farmer.demo1@shelfzero.local", "farmer", "FRM-DEMO-01"),
        ("farmer.demo2@shelfzero.local", "farmer", "FRM-DEMO-02"),
        ("farmer.demo3@shelfzero.local", "farmer", "FRM-DEMO-03"),
        ("aggregator.demo1@shelfzero.local", "aggregator", "AGG-DEMO-01"),
        ("aggregator.demo2@shelfzero.local", "aggregator", "AGG-DEMO-02"),
        ("buyer.demo1@shelfzero.local", "buyer", "BUY-DEMO-01"),
        ("buyer.demo2@shelfzero.local", "buyer", "BUY-DEMO-02"),
        ("storage.demo1@shelfzero.local", "storage", "HUB-DEMO-01"),
        ("storage.demo2@shelfzero.local", "storage", "HUB-DEMO-02"),
        ("transporter.demo1@shelfzero.local", "transport", "TRN-DEMO-01"),
        ("transporter.demo2@shelfzero.local", "transport", "TRN-DEMO-02"),
        ("operator.demo1@shelfzero.local", "operator", "OPR-DEMO-01"),
        ("operator.demo2@shelfzero.local", "operator", "OPR-DEMO-02"),
    ]
    with demo_seed.use_demo_db(True):
        demo_seed.ensure_demo_accounts_seeded()

    for email, role, org_id in accounts:
        r = client.post("/api/auth/login", json={"email": email, "password": pw})
        assert r.status_code == 200, f"Login failed for {email}: {r.text}"
        body = r.json()
        assert body["role"] == role
        assert body["org_id"] == org_id
        assert body["is_demo"] is True
        tok = {"Authorization": f"Bearer {body['access_token']}"}
        assert client.get("/api/lots", headers=tok).status_code == 200

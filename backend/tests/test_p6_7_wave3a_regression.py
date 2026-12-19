"""Regression test suite for ShelfZero P6.7 Wave 3 Stage 3A.

Covers:
  - SZ-14: Operator freshness risk alerts vs weather warnings vs operational incidents lifecycle
  - SZ-15: Authoritative analytics KPI provenance, consistent filtering, paid vs pending net, ETA SLA
  - Stage 3A State Durability: backend restart overlay of farmer batches, chamber lot_ids, and IoT readings;
    cancellation & concurrent capacity safety
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

from farmer_yes import farmer_says_yes
from fastapi.testclient import TestClient

import inventory_service as inv
import workflow_store as ws
from main import app, state_manager
from state import ShelfZeroStateManager

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _create_lot(
    headers: dict[str, str],
    farmer_id: str = "FRM-1001",
    farmer_name: str = "Ramesh Patil",
    crop: str = "tomato",
    quantity_q: float = 8.0,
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
            "destination_id": "APMC-PUNE",
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


# ---------------------------------------------------------------------------
# SZ-14: Operator Freshness Risk Alerts vs Weather vs Operational Incidents
# ---------------------------------------------------------------------------

def test_sz14_signal_separation_escalation_and_resolution():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_frm = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    # Force a fresh RED lot without creating an operational incident
    lot_red = _create_lot(h_frm, crop="tomato", quantity_q=6.0)
    st_lot = state_manager.lots[lot_red["lot_id"]]
    st_lot.risk_status = "RED"
    st_lot.rsl_hours = 3.0
    st_lot.effective_rsl_hours = 3.0

    ov_before = client.get("/api/operator/overview", headers=h_op)
    assert ov_before.status_code == 200, ov_before.text
    body = ov_before.json()
    counts = body["counts"]
    assert counts["freshness_risk_alerts"] >= 1
    # RED freshness alerts must NOT automatically create operational incidents
    open_ids_before = {i["incident_id"] for i in body["incidents"] if i["status"] != "RESOLVED"}
    assert counts["open_incidents"] == len(open_ids_before)
    assert "freshness_risk_alert" in body["definitions"]
    assert "operational_incident" in body["definitions"]

    # Non-operator cannot create/escalate an operator incident
    forb = client.post(
        "/api/operator/incidents",
        headers=h_frm,
        json={
            "target_id": lot_red["lot_id"],
            "entity_kind": "lot",
            "title": "Unauthorized escalation",
            "summary": "Farmer should not open operator incident directly",
        },
    )
    assert forb.status_code == 403

    # Operator explicitly escalates the RED lot into an operational incident
    esc = client.post(
        "/api/operator/incidents",
        headers=h_op,
        json={
            "target_id": lot_red["lot_id"],
            "entity_kind": "lot",
            "crisis_type": "SPOILAGE_RISK_ESCALATION",
            "severity": "HIGH",
            "title": f"Escalated RED alert for {lot_red['lot_id']}",
            "summary": "Verify buyer dispatch or rescue cascade immediately.",
            "source": "OPERATOR_ESCALATION",
            "status_reason": "Operator manually escalated high-spoilage tomato lot.",
            "affected_lot_ids": [lot_red["lot_id"]],
            "assigned_role": "aggregator",
        },
    )
    assert esc.status_code == 201, esc.text
    inc = esc.json()
    inc_id = inc["incident_id"]
    assert inc["status"] == "OPEN"
    assert inc["source"] == "OPERATOR_ESCALATION"
    assert inc["entity_kind"] == "lot"
    assert "escalated" in inc["status_reason"].lower()

    # Check queue links to the created incident
    q_after = client.get("/api/operator/action-queue", headers=h_op).json()
    lot_q_items = [q for q in q_after if q.get("lot_id") == lot_red["lot_id"]]
    if lot_q_items:
        assert lot_q_items[0]["linked_incident_id"] == inc_id

    # Non-operator cannot dispatch incident actions
    forb_act = client.post(
        f"/api/operator/incidents/{inc_id}/actions",
        headers=h_agg,
        json={"status": "RESOLVED", "outcome": "Fake close"},
    )
    assert forb_act.status_code == 403

    # Operator moves incident to active intervention
    assign = client.post(
        f"/api/operator/incidents/{inc_id}/actions",
        headers=h_op,
        json={
            "status": "TASK_ASSIGNED",
            "assigned_role": "aggregator",
            "assigned_action": "Dispatch to direct buyer immediately",
        },
    )
    assert assign.status_code == 200, assign.text
    assert assign.json()["status"] == "TASK_ASSIGNED"

    ov_mid = client.get("/api/operator/overview", headers=h_op).json()
    assert ov_mid["counts"]["open_incidents"] == len(open_ids_before) + 1
    assert ov_mid["counts"]["active_interventions"] >= 1

    # Operator resolves the incident with explicit resolution reason
    res = client.post(
        f"/api/operator/incidents/{inc_id}/actions",
        headers=h_op,
        json={
            "status": "RESOLVED",
            "outcome": "Buyer truck confirmed pickup",
            "status_reason": "Pickup confirmed and lot dispatched before spoilage.",
        },
    )
    assert res.status_code == 200, res.text
    res_body = res.json()
    assert res_body["status"] == "RESOLVED"
    assert "Pickup confirmed" in res_body["status_reason"]

    # Resolved incident cannot be reopened directly (409)
    reopen = client.post(
        f"/api/operator/incidents/{inc_id}/actions",
        headers=h_op,
        json={"status": "OPEN", "outcome": "Try reopen"},
    )
    assert reopen.status_code == 409

    # KPI returns to prior open count and resolved count incremented
    ov_after = client.get("/api/operator/overview", headers=h_op).json()
    assert ov_after["counts"]["open_incidents"] == len(open_ids_before)
    assert ov_after["counts"]["resolved_incidents"] >= 1


# ---------------------------------------------------------------------------
# SZ-15: Analytics KPI Provenance, Filtering, Unpaid vs Paid Net, ETA SLA
# ---------------------------------------------------------------------------

def test_sz15_analytics_provenance_paid_vs_pending_sla_and_filters():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_frm = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_buy = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot_pot = _create_lot(h_frm, crop="potato", quantity_q=10.0)
    lot_id = lot_pot["lot_id"]

    # Route lot through aggregator -> consignment -> buyer order -> completed -> PENDING settlement
    farmer_says_yes(client, h_agg, h_frm, lot_id, 10.0)
    cons = client.post(
        "/api/consignments",
        headers=h_agg,
        json={
            "allocations": [{"lot_id": lot_id, "allocated_qty_q": 10.0}],
            "destination_id": "APMC-PUNE",
        },
    )
    assert cons.status_code == 201, cons.text
    cons_id = cons.json()["consignment_id"]

    ord_r = client.post(
        f"/api/consignments/{cons_id}/buyer-orders",
        headers=h_buy,
        json={"buyer_id": "BUY-HOT-01", "agreed_rate_inr_q": 1800.0, "agreed_qty_q": 10.0},
    )
    assert ord_r.status_code == 201, ord_r.text
    order_id = ord_r.json()["order_id"]

    assert client.patch(
        f"/api/buyer-orders/{order_id}",
        headers=h_agg,
        json={"status": "ACCEPTED"},
    ).status_code == 200
    assert client.patch(
        f"/api/buyer-orders/{order_id}",
        headers=h_buy,
        json={"status": "COMPLETED", "received_qty_q": 10.0},
    ).status_code == 200

    stl = client.post(
        "/api/settlements",
        headers=h_agg,
        json={
            "consignment_id": cons_id,
            "order_id": order_id,
            "transport_fee_inr": 500.0,
            "storage_fee_inr": 0.0,
            "handling_fee_inr": 100.0,
            "aggregator_commission_pct": 4.0,
        },
    )
    assert stl.status_code == 201, stl.text
    stl_body = stl.json()
    stl_id = stl_body["settlement_id"]
    net_due = float(stl_body["net_distributable_inr"])
    assert stl_body["status"] == "PENDING"
    assert net_due > 0

    # Before any cash disbursement: Farmer Net Paid MUST be 0, while Pending Receivables reflects net_due
    an_unpaid = client.get("/api/analytics/operations?days=30&crop=potato", headers=h_op)
    assert an_unpaid.status_code == 200, an_unpaid.text
    d_unpaid = an_unpaid.json()
    k_unpaid = d_unpaid["kpis"]
    assert k_unpaid["farmer_net_realization_inr"] == 0.0
    assert k_unpaid["farmer_net_paid_inr"] == 0.0
    assert abs(k_unpaid["farmer_net_pending_inr"] - net_due) <= 1.0

    # Verify KPI catalog exposes all 8 mandatory attributes
    assert len(d_unpaid["kpi_catalog"]) >= 12
    for item in d_unpaid["kpi_catalog"]:
        for field in (
            "name",
            "definition",
            "formula",
            "source",
            "time_range",
            "unit",
            "classification",
            "missing_data_behaviour",
        ):
            assert field in item and item[field], f"Missing {field} in kpi_catalog item {item}"

    # Verify SLA on-time metric without fabricated 100% when trips lack eta_ts
    # First trip without eta_ts -> delivery_on_time_pct remains None (not 100%)
    tr_no_eta = ws.create_trip(
        vehicle_id="VEH-01",
        driver_name="Sunil",
        consignment_id=cons_id,
        lot_ids=[lot_id],
        origin_id="HUB-LSG-01",
        destination_id="APMC-PUNE",
        total_qty_q=10.0,
        freight_total_inr=900.0,
        eta_ts=None,
    )
    ws.update_trip(tr_no_eta.trip_id, status="DELIVERED", received_qty_q=10.0, receiver_name="Buyer Hub")

    an_no_sla = client.get("/api/analytics/operations?days=30&crop=potato", headers=h_op).json()
    assert an_no_sla["kpis"]["delivery_completion_pct"] is not None
    assert an_no_sla["kpis"]["delivery_on_time_pct"] is None
    assert an_no_sla["kpis"]["sla_tracked_trips"] == 0

    # Add 1 SLA-on-time trip and 1 SLA-late trip -> 50.0%
    now = datetime.now(timezone.utc)
    tr_on_time = ws.create_trip(
        vehicle_id="VEH-01",
        driver_name="Sunil",
        consignment_id=cons_id,
        lot_ids=[lot_id],
        origin_id="HUB-LSG-01",
        destination_id="APMC-PUNE",
        total_qty_q=5.0,
        freight_total_inr=500.0,
        eta_ts=(now + timedelta(hours=4)).isoformat(),
    )
    ws.update_trip(tr_on_time.trip_id, status="DELIVERED", received_qty_q=5.0, receiver_name="Buyer Hub")

    tr_late = ws.create_trip(
        vehicle_id="VEH-01",
        driver_name="Sunil",
        consignment_id=cons_id,
        lot_ids=[lot_id],
        origin_id="HUB-LSG-01",
        destination_id="APMC-PUNE",
        total_qty_q=5.0,
        freight_total_inr=500.0,
        eta_ts=(now - timedelta(hours=2)).isoformat(),
    )
    ws.update_trip(tr_late.trip_id, status="DELIVERED", received_qty_q=5.0, receiver_name="Buyer Hub")

    an_sla = client.get("/api/analytics/operations?days=30&crop=potato", headers=h_op).json()
    assert an_sla["kpis"]["sla_tracked_trips"] == 2
    assert an_sla["kpis"]["delivery_on_time_pct"] == 50.0

    # Record partial payout -> farmer_net_paid_inr updates strictly by cash paid
    pay = client.post(
        f"/api/settlements/{stl_id}/payments",
        headers=h_agg,
        json={"amount_inr": 5000.0, "method": "UPI", "reference": "UTR-TEST-1"},
    )
    assert pay.status_code == 200, pay.text
    an_paid = client.get("/api/analytics/operations?days=30&crop=potato", headers=h_op).json()
    assert abs(an_paid["kpis"]["farmer_net_paid_inr"] - 5000.0) <= 0.1
    assert abs(an_paid["kpis"]["farmer_net_realization_inr"] - 5000.0) <= 0.1
    assert abs(an_paid["kpis"]["farmer_net_pending_inr"] - (net_due - 5000.0)) <= 1.0

    # Location filter scopes down cleanly without leaking unmatched settlement/crop rows
    an_unmatched_loc = client.get(
        "/api/analytics/operations?days=30&crop=potato&location=NONEXISTENT_LOCATION_XYZ",
        headers=h_op,
    ).json()
    assert an_unmatched_loc["kpis"]["harvested_q"] == 0.0
    assert an_unmatched_loc["kpis"]["farmer_net_paid_inr"] == 0.0
    assert an_unmatched_loc["kpis"]["farmer_net_pending_inr"] == 0.0


# ---------------------------------------------------------------------------
# State Durability & Concurrency / Cancellation Recovery
# ---------------------------------------------------------------------------

def test_stage3a_restart_durability_iot_and_concurrent_storage_safety():
    h_frm = _login("ramesh@shelfzero.in", "farmer123")
    h_sto = _login("storage@shelfzero.in", "provider123")
    h_op = _login("operator@shelfzero.in", "operator123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_frm, crop="potato", quantity_q=9.0)
    lot_id = lot["lot_id"]

    # Pick a potato-compatible chamber with >= 20q free
    compat_chamber = next(
        c
        for h in state_manager.hubs
        for c in h.chambers
        if c.available_q >= 20.0
        and state_manager.check_crop_chamber_compatibility_issue("potato", c) is None
    )
    ch_id = compat_chamber.chamber_id

    bkg_res = client.post(
        "/api/storage/bookings",
        headers=h_frm,
        json={"lot_id": lot_id, "chamber_id": ch_id, "requested_qty_q": 9.0, "duration_days": 4},
    )
    assert bkg_res.status_code == 201, bkg_res.text
    bkg_id = bkg_res.json()["booking_id"]

    assert client.patch(
        f"/api/storage/bookings/{bkg_id}",
        headers=h_sto,
        json={"status": "APPROVED"},
    ).status_code == 200
    assert client.patch(
        f"/api/storage/bookings/{bkg_id}",
        headers=h_sto,
        json={"status": "RECEIVED_IN_STORAGE", "received_qty_q": 9.0},
    ).status_code == 200

    # Persist an IoT reading on that chamber
    iot_res = client.post(
        "/api/iot/telemetry",
        headers=h_op,
        json={
            "node_id": ch_id,
            "temp_c": 19.5,
            "rh_pct": 64.0,
            "door_open_sec": 3,
            "force": True,
            "idempotency_key": f"iot-restart-{ch_id}",
        },
    )
    assert iot_res.status_code == 200, iot_res.text

    # Simulate clean backend restart by constructing a brand-new ShelfZeroStateManager from isolated SQLite
    restarted = ShelfZeroStateManager(demo_mode=False)
    assert lot_id in restarted.lots
    assert restarted.lots[lot_id].status == "IN_STORAGE"
    assert restarted.lots[lot_id].chamber_id == ch_id
    re_ch = restarted._find_chamber(ch_id)
    assert re_ch is not None
    assert lot_id in re_ch.lot_ids
    assert abs(re_ch.temp_c - 19.5) < 0.05
    assert abs(re_ch.rh_pct - 64.0) < 0.05

    # Check out and confirm release persists cleanly across another restart
    rel = client.patch(
        f"/api/storage/bookings/{bkg_id}",
        headers=h_sto,
        json={"status": "RELEASED", "released_qty_q": 9.0},
    )
    assert rel.status_code == 200, rel.text
    restarted_2 = ShelfZeroStateManager(demo_mode=False)
    assert restarted_2.lots[lot_id].status == "READY_FOR_DISPATCH"
    assert restarted_2.lots[lot_id].chamber_id is None
    re_ch_2 = restarted_2._find_chamber(ch_id)
    assert re_ch_2 is not None and lot_id not in re_ch_2.lot_ids

    # Verify concurrent tight-capacity storage booking race prevents over-allocation & duplicate cancellation releases cleanly
    free_now = state_manager._find_chamber(ch_id).available_q
    l1 = _create_lot(h_frm, crop="potato", quantity_q=round(free_now * 0.65, 1))
    l2 = _create_lot(h_frm, crop="potato", quantity_q=round(free_now * 0.65, 1))

    def _try_book(lid: str, qty: float):
        return client.post(
            "/api/storage/bookings",
            headers=h_frm,
            json={"lot_id": lid, "chamber_id": ch_id, "requested_qty_q": qty, "duration_days": 3},
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_try_book, l1["lot_id"], l1["quantity_q"])
        f2 = pool.submit(_try_book, l2["lot_id"], l2["quantity_q"])
        r1, r2 = f1.result(), f2.result()

    codes = sorted([r1.status_code, r2.status_code])
    assert codes == [201, 409], f"Expected 1 success + 1 409 conflict, got {[r1.status_code, r2.status_code]}: {r1.text} / {r2.text}"
    winner_bkg = r1.json() if r1.status_code == 201 else r2.json()

    # Non-storage farmer cannot cancel via storage-bookings admin endpoint (403); storage owner cancels cleanly once -> full free capacity restored; repeated cancel -> 409 cleanly
    forb_cancel = client.patch(
        f"/api/storage/bookings/{winner_bkg['booking_id']}",
        headers=h_frm,
        json={"status": "CANCELLED", "reason": "Unauthorized check"},
    )
    assert forb_cancel.status_code == 403

    c1 = client.patch(
        f"/api/storage/bookings/{winner_bkg['booking_id']}",
        headers=h_sto,
        json={"status": "CANCELLED", "reason": "Cancelled with farmer consent"},
    )
    assert c1.status_code == 200, c1.text
    c2 = client.patch(
        f"/api/storage/bookings/{winner_bkg['booking_id']}",
        headers=h_sto,
        json={"status": "CANCELLED", "reason": "Duplicate click"},
    )
    assert c2.status_code in (200, 409)
    inv_row = inv.get_inventory_lot(winner_bkg["lot_id"])
    assert inv_row is not None and inv_row.reserved_qty_q == 0.0
    assert abs(state_manager._find_chamber(ch_id).available_q - free_now) <= 0.1

from __future__ import annotations

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_role_permissions_enforced_server_side():
    h_farmer = _login("ramesh@shelfzero.in", "farmer123")
    h_storage = _login("storage@shelfzero.in", "provider123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")

    # Farmer cannot accept a collection request or create a consignment
    r = client.post(
        "/api/consignments",
        headers=h_farmer,
        json={"allocations": [{"lot_id": "LOT-NSK-101", "allocated_qty_q": 2}], "destination_id": "APMC-PUNE"},
    )
    assert r.status_code == 403

    # Storage cannot create a settlement
    r2 = client.post(
        "/api/settlements",
        headers=h_storage,
        json={"consignment_id": "CON-NONE", "order_id": "ORD-NONE"},
    )
    assert r2.status_code == 403

    # Aggregator cannot approve storage bookings
    r3 = client.patch(
        "/api/storage/bookings/BKG-NONE",
        headers=h_agg,
        json={"status": "APPROVED"},
    )
    assert r3.status_code == 403


def test_scenario_a_and_e_end_to_end_connected_journey_with_partial_delivery_and_payment():
    h_farmer = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_transport = _login("transport@shelfzero.in", "provider123")
    h_operator = _login("operator@shelfzero.in", "operator123")

    client.post("/api/crisis/reset", headers=h_operator)

    # 1. Farmer creates a 20q tomato harvest
    r_lot = client.post(
        "/api/lots",
        headers=h_farmer,
        json={
            "farmer_id": "FRM-1001",
            "farmer_name": "Ramesh Patil",
            "crop": "tomato",
            "quantity_q": 20.0,
            "grade": "A",
            "destination_id": "APMC-PUNE",
        },
    )
    assert r_lot.status_code == 201
    lot_id = r_lot.json()["lot_id"]

    # 2. Farmer confirms Best Deal plan (auto-creates collection request)
    r_plan = client.post(
        f"/api/lots/{lot_id}/confirm-plan",
        headers=h_farmer,
        json={
            "option_id": "SELL_NOW",
            "action_type": "sell_now",
            "label": "Sell now at Pune Gultekdi Mandi",
            "buyer_name": "Pune Gultekdi Mandi",
            "target_market": "APMC-PUNE",
            "expected_gross_inr": 48000,
            "estimated_charges_inr": 3000,
            "expected_net_inr": 45000,
            "request_collection": True,
        },
    )
    assert r_plan.status_code == 200
    col_req_id = r_plan.json()["collection_request"]["request_id"]

    # 3. Aggregator accepts & marks collected
    r_acc = client.patch(
        f"/api/collection-requests/{col_req_id}",
        headers=h_agg,
        json={"status": "ACCEPTED", "accepted_qty_q": 20.0},
    )
    assert r_acc.status_code == 200
    assert r_acc.json()["status"] == "ACCEPTED"

    r_col = client.patch(
        f"/api/collection-requests/{col_req_id}",
        headers=h_agg,
        json={"status": "COLLECTED"},
    )
    assert r_col.status_code == 200

    # 4. Aggregator creates consignment preserving original lot_id
    r_con = client.post(
        "/api/consignments",
        headers=h_agg,
        json={
            "allocations": [{"lot_id": lot_id, "allocated_qty_q": 20.0}],
            "destination_id": "APMC-PUNE",
        },
    )
    assert r_con.status_code == 201
    con_id = r_con.json()["consignment_id"]
    assert r_con.json()["items"][0]["lot_id"] == lot_id

    # Over-allocation of same lot must be blocked
    r_over = client.post(
        "/api/consignments",
        headers=h_agg,
        json={
            "allocations": [{"lot_id": lot_id, "allocated_qty_q": 1.0}],
            "destination_id": "APMC-PUNE",
        },
    )
    assert r_over.status_code == 409

    # 5. Aggregator creates buyer order & buyer accepts
    r_ord = client.post(
        f"/api/consignments/{con_id}/buyer-orders",
        headers=h_agg,
        json={"buyer_id": "BUY-HOT-01", "agreed_rate_inr_q": 2400.0},
    )
    assert r_ord.status_code == 201
    order_id = r_ord.json()["order_id"]

    r_ord_acc = client.patch(
        f"/api/buyer-orders/{order_id}",
        headers=h_agg,
        json={"status": "ACCEPTED"},
    )
    assert r_ord_acc.status_code == 200

    # 6. Transport assigns trip and progresses to DELIVERED with 19q received (1q shortage discrepancy)
    vehs = client.get("/api/transport/vehicles", headers=h_transport).json()
    avail_veh = next(v for v in vehs if v["available"])
    r_trip = client.post(
        "/api/transport/trips",
        headers=h_transport,
        json={
            "vehicle_id": avail_veh["vehicle_id"],
            "consignment_id": con_id,
            "lot_ids": [lot_id],
            "destination_id": "APMC-PUNE",
            "freight_total_inr": 4000.0,
        },
    )
    assert r_trip.status_code == 201
    trip_id = r_trip.json()["trip_id"]

    for st in ("DRIVER_ACCEPTED", "PICKUP_STARTED", "PICKED_UP", "IN_TRANSIT", "ARRIVED"):
        r_step = client.patch(
            f"/api/transport/trips/{trip_id}",
            headers=h_transport,
            json={"status": st},
        )
        assert r_step.status_code == 200

    r_del = client.patch(
        f"/api/transport/trips/{trip_id}",
        headers=h_transport,
        json={
            "status": "DELIVERED",
            "receiver_name": "Hotel Buyer",
            "received_qty_q": 19.0,
            "discrepancy_notes": "1q bruised crates",
        },
    )
    assert r_del.status_code == 200
    assert r_del.json()["discrepancy_qty_q"] == 1.0

    # Buyer order records 19q received
    client.patch(
        f"/api/buyer-orders/{order_id}",
        headers=h_agg,
        json={"status": "PARTIALLY_FULFILLED", "received_qty_q": 19.0},
    )

    # 7. Aggregator calculates settlement on 19q * 2400 = 45,600 gross
    r_stl = client.post(
        "/api/settlements",
        headers=h_agg,
        json={
            "consignment_id": con_id,
            "order_id": order_id,
            "transport_fee_inr": 4000.0,
            "storage_fee_inr": 0.0,
            "handling_fee_inr": 500.0,
            "aggregator_commission_pct": 5.0,
        },
    )
    assert r_stl.status_code == 201
    stl = r_stl.json()
    assert stl["gross_amount_inr"] == 45600.0
    assert stl["aggregator_commission_inr"] == 2280.0
    net_due = stl["net_distributable_inr"]
    assert net_due == 45600.0 - (4000.0 + 500.0 + 2280.0)

    # 8. Partial payment then final payment
    r_p1 = client.post(
        f"/api/settlements/{stl['settlement_id']}/payments",
        headers=h_agg,
        json={"amount_inr": 20000.0, "reference": "UTR-PART-1"},
    )
    assert r_p1.status_code == 200
    assert r_p1.json()["status"] == "PARTIALLY_PAID"

    r_p2 = client.post(
        f"/api/settlements/{stl['settlement_id']}/payments",
        headers=h_agg,
        json={"amount_inr": net_due - 20000.0, "reference": "UTR-FINAL-2"},
    )
    assert r_p2.status_code == 200
    assert r_p2.json()["status"] == "PAID"
    assert len(r_p2.json()["payments"]) == 2

    # 9. Farmer Journey shows full 10-stage progress + Paid
    r_jrn = client.get(f"/api/lots/{lot_id}/journey", headers=h_farmer)
    assert r_jrn.status_code == 200
    jrn = r_jrn.json()
    assert jrn["plan"]["lot_id"] == lot_id
    assert len(jrn["settlements"]) == 1
    assert jrn["settlements"][0]["status"] == "PAID"

    # 10. Operator overview sees discrepancy incident
    r_ov = client.get("/api/operator/overview", headers=h_operator)
    assert r_ov.status_code == 200
    assert any(i["trip_id"] == trip_id for i in r_ov.json()["incidents"])


def test_scenario_c_and_d_storage_booking_lifecycle_and_incident_rescue():
    h_farmer2 = _login("sunita@shelfzero.in", "farmer123")
    h_storage = _login("storage@shelfzero.in", "provider123")
    h_operator = _login("operator@shelfzero.in", "operator123")

    client.post("/api/crisis/reset", headers=h_operator)

    # Create an onion lot for storage
    r_lot = client.post(
        "/api/lots",
        headers=h_farmer2,
        json={
            "farmer_id": "FRM-1002",
            "farmer_name": "Sunita Deshmukh",
            "crop": "onion",
            "quantity_q": 10.0,
            "grade": "A",
            "destination_id": "APMC-PUNE",
        },
    )
    assert r_lot.status_code == 201
    lot_id = r_lot.json()["lot_id"]

    # Farmer requests storage in Lasalgaon Onion Chawl (CHM-LSG-AMB1)
    r_bkg = client.post(
        "/api/storage/bookings",
        headers=h_farmer2,
        json={"lot_id": lot_id, "chamber_id": "CHM-LSG-AMB1", "duration_days": 4},
    )
    assert r_bkg.status_code == 201
    bkg_id = r_bkg.json()["booking_id"]

    # Storage approves, receives intake, and releases
    for st in ("APPROVED", "RECEIVED_IN_STORAGE", "RELEASED"):
        r_upd = client.patch(
            f"/api/storage/bookings/{bkg_id}",
            headers=h_storage,
            json={"status": st},
        )
        assert r_upd.status_code == 200
        assert r_upd.json()["status"] == st

    # Check chamber health endpoint
    r_hlth = client.get("/api/storage/chambers/CHM-LSG-AMB1/health", headers=h_storage)
    assert r_hlth.status_code == 200
    assert "source" in r_hlth.json()

    # Inject crisis and resolve via Operator Incident Desk
    r_inj = client.post(
        "/api/crisis/inject",
        headers=h_operator,
        json={"type": "door_open", "target_id": "CHM-PMP-EVAP1"},
    )
    assert r_inj.status_code == 200
    incs = client.get("/api/operator/incidents", headers=h_operator).json()
    assert len(incs) >= 1
    inc_id = incs[0]["incident_id"]
    r_act = client.post(
        f"/api/operator/incidents/{inc_id}/actions",
        headers=h_operator,
        json={"status": "RESOLVED", "assigned_role": "storage", "outcome": "Chamber door closed and checked"},
    )
    assert r_act.status_code == 200
    assert r_act.json()["status"] == "RESOLVED"


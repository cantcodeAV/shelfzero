from __future__ import annotations

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_end_to_end_farmer_aggregator_storage_transporter_flows():
    h_farmer = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_storage = _login("storage@shelfzero.in", "provider123")
    h_transport = _login("transport@shelfzero.in", "provider123")
    h_op = _login("operator@shelfzero.in", "operator123")

    client.post("/api/crisis/reset", headers=h_op)

    # 1. Farmer logs harvest and sells to aggregator
    r_lot = client.post(
        "/api/lots",
        headers=h_farmer,
        json={
            "farmer_id": "FRM-1001",
            "farmer_name": "Ramesh Patil",
            "crop": "tomato",
            "quantity_q": 5.0,
            "grade": "A",
            "destination_id": "APMC-PUNE",
            "expected_price_inr_q": 2900.0,
            "village": "Pimpalgaon",
        },
    )
    assert r_lot.status_code == 201
    lot_id = r_lot.json()["lot_id"]

    aggs = client.get("/api/aggregators", headers=h_farmer).json()
    agg_id = aggs[0]["aggregator_id"]
    assert agg_id == "AGG-PMP-01"
    r_lst = client.post(
        "/api/listings",
        headers=h_farmer,
        json={"lot_id": lot_id, "aggregator_id": agg_id, "expected_price_inr_q": 2920.0},
    )
    assert r_lst.status_code == 201
    listing_id = r_lst.json()["listing_id"]

    # 2. Aggregator accepts and confirms collection -> farmer sees ACCEPTED, then COLLECTED
    r_acc = client.patch(f"/api/listings/{listing_id}/accept", headers=h_agg)
    assert r_acc.status_code == 200
    assert r_acc.json()["status"] == "ACCEPTED"

    act_acc = client.get("/api/farmer/activity", headers=h_farmer).json()
    assert any(a["kind"] == "listing" and a["lot_id"] == lot_id and a["status"] == "ACCEPTED" for a in act_acc)

    r_col = client.post(
        f"/api/listings/{listing_id}/collect",
        headers=h_agg,
        json={"collected_quantity_q": 5.0},
    )
    assert r_col.status_code == 200
    assert r_col.json()["status"] == "IN_STOCK"

    act_col = client.get("/api/farmer/activity", headers=h_farmer).json()
    assert any(a["kind"] == "listing" and a["lot_id"] == lot_id and a["status"] == "COLLECTED" for a in act_col)

    # Aggregator books biologically compatible storage (CHM-LSG-SOL1 holds tomato only; CHM-PMP-EVAP1 holds potato -> 409)
    assert client.post(
        "/api/bookings/storage",
        headers=h_agg,
        json={
            "listing_id": listing_id,
            "provider_id": "CHM-PMP-EVAP1",
            "duration_days": 7,
            "requester_type": "aggregator",
            "requester_id": agg_id,
        },
    ).status_code == 409

    r_agg_bkg = client.post(
        "/api/bookings/storage",
        headers=h_agg,
        json={
            "listing_id": listing_id,
            "provider_id": "CHM-LSG-SOL1",
            "duration_days": 7,
            "requester_type": "aggregator",
            "requester_id": agg_id,
        },
    )
    assert r_agg_bkg.status_code == 201
    assert r_agg_bkg.json()["requester_type"] == "aggregator"

    r_sale = client.post(
        f"/api/listings/{listing_id}/sale",
        headers=h_agg,
        json={"sale_price_inr_q": 3100.0, "buyer_name": "Pune Buyer Co"},
    )
    assert r_sale.status_code == 200
    assert r_sale.json()["status"] == "SOLD"

    # Re-booking an already-SOLD lot into storage is rejected (409 Conflict)
    opts = client.get("/api/storage/options?crop=potato&quantity_q=5", headers=h_farmer).json()
    rec_opt = next((o for o in opts if o["hub_id"] == "HUB-PMP-01" and o["recommended"]), next(o for o in opts if o["hub_id"] == "HUB-PMP-01"))
    hub_id = rec_opt["hub_id"]
    ch_id = rec_opt["chamber_id"]

    assert client.post(
        "/api/bookings/storage",
        headers=h_farmer,
        json={"lot_id": lot_id, "provider_id": ch_id, "duration_days": 7},
    ).status_code == 409

    # 3. Fresh harvest lot (potato -> compatible with HUB-PMP-01 CHM-PMP-ZECC1) books storage -> STORED -> TAKEN_OUT
    r_lot2 = client.post(
        "/api/lots",
        headers=h_farmer,
        json={
            "farmer_id": "FRM-1001",
            "farmer_name": "Ramesh Patil",
            "crop": "potato",
            "quantity_q": 5.0,
            "grade": "A",
            "destination_id": "APMC-PUNE",
            "expected_price_inr_q": 2100.0,
            "village": "Pimpalgaon",
        },
    )
    assert r_lot2.status_code == 201
    lot_id_2 = r_lot2.json()["lot_id"]

    r_sb = client.post(
        "/api/bookings/storage",
        headers=h_farmer,
        json={"lot_id": lot_id_2, "provider_id": ch_id, "duration_days": 7},
    )
    assert r_sb.status_code == 201
    sb_id = r_sb.json()["booking_id"]

    hub_bookings = client.get(f"/api/storage/hubs/{hub_id}/bookings", headers=h_storage).json()
    assert any(b["booking_id"] == sb_id for b in hub_bookings)

    r_stored = client.patch(
        f"/api/bookings/{sb_id}/status",
        headers=h_storage,
        json={"status": "STORED"},
    )
    assert r_stored.status_code == 200
    assert r_stored.json()["status"] == "STORED"

    act_st = client.get("/api/farmer/activity", headers=h_farmer).json()
    assert any(a["kind"] == "storage" and a["lot_id"] == lot_id_2 and a["status"] == "STORED" for a in act_st)

    r_out = client.patch(
        f"/api/bookings/{sb_id}/status",
        headers=h_storage,
        json={"status": "TAKEN_OUT"},
    )
    assert r_out.status_code == 200
    assert r_out.json()["status"] == "TAKEN_OUT"

    # Storage settings toggle accepted=False hides hub from /api/storage/options
    settings = client.get(f"/api/storage/hubs/{hub_id}/settings", headers=h_storage).json()
    for s in settings:
        if s["crop"] == "potato":
            s["accepted"] = False
    r_put = client.put(
        f"/api/storage/hubs/{hub_id}/settings",
        headers=h_storage,
        json={"settings": settings},
    )
    assert r_put.status_code == 200
    opts_after = client.get("/api/storage/options?crop=potato&quantity_q=5", headers=h_farmer).json()
    assert all(o["hub_id"] != hub_id for o in opts_after)

    # 4. Farmer books shared truck -> Transporter accepts -> IN_TRANSIT -> DELIVERED
    trips = client.get("/api/trips?crop=tomato", headers=h_farmer).json()
    trip = next(t for t in trips if t["trip_id"] == "TRIP-DEMO-01")
    free_before = trip["free_q"]

    r_tb = client.post(
        "/api/bookings/transport",
        headers=h_farmer,
        json={"lot_id": lot_id_2, "provider_id": trip["trip_id"]},
    )
    assert r_tb.status_code == 201
    tb_id = r_tb.json()["booking_id"]
    assert r_tb.json()["status"] == "REQUESTED"

    for st in ("BOOKED", "IN_TRANSIT", "DELIVERED"):
        r_upd = client.patch(
            f"/api/bookings/{tb_id}/status",
            headers=h_transport,
            json={"status": st},
        )
        assert r_upd.status_code == 200
        assert r_upd.json()["status"] == st

    act_tr = client.get("/api/farmer/activity", headers=h_farmer).json()
    assert any(a["kind"] == "transport" and a["lot_id"] == lot_id_2 and a["status"] == "DELIVERED" for a in act_tr)

    # 5. Rejecting a transport request (TRN-02's TRIP-DEMO-04 via operator; TRN-01 gets 403) restores free space
    r_lot3 = client.post(
        "/api/lots",
        headers=h_farmer,
        json={
            "farmer_id": "FRM-1001",
            "farmer_name": "Ramesh Patil",
            "crop": "tomato",
            "quantity_q": 5.0,
            "grade": "A",
            "destination_id": "APMC-PUNE",
            "expected_price_inr_q": 2900.0,
            "village": "Pimpalgaon",
        },
    )
    assert r_lot3.status_code == 201
    lot_id_3 = r_lot3.json()["lot_id"]

    r_tb2 = client.post(
        "/api/bookings/transport",
        headers=h_farmer,
        json={"lot_id": lot_id_3, "provider_id": "TRIP-DEMO-04"},
    )
    assert r_tb2.status_code == 201
    tb2_id = r_tb2.json()["booking_id"]
    t4_held = next(t for t in client.get("/api/trips", headers=h_farmer).json() if t["trip_id"] == "TRIP-DEMO-04")
    assert t4_held["free_q"] == 12.0 - 5.0

    assert client.patch(
        f"/api/bookings/{tb2_id}/status",
        headers=h_transport,
        json={"status": "REJECTED"},
    ).status_code == 403

    r_rej = client.patch(
        f"/api/bookings/{tb2_id}/status",
        headers=h_op,
        json={"status": "REJECTED"},
    )
    assert r_rej.status_code == 200
    t4_restored = next(t for t in client.get("/api/trips", headers=h_farmer).json() if t["trip_id"] == "TRIP-DEMO-04")
    assert t4_restored["free_q"] == 12.0
    assert free_before > 0

    # Transporter create & edit trip
    r_new_trip = client.post(
        "/api/trips",
        headers=h_transport,
        json={
            "owner_id": "TRN-01",
            "origin_village": "Niphad",
            "destination_id": "APMC-PUNE",
            "departure_ts": "2026-12-17T08:00:00+05:30",
            "arrival_ts": "2026-12-17T13:00:00+05:30",
            "capacity_q": 22.0,
            "price_inr_per_q": 190.0,
            "price_inr_per_crate": 47.5,
            "trip_mode": "Shared",
            "driver_name": "Kiran More",
            "driver_phone": "+91-90000-00009",
            "loaded_cargo": [{"crop": "tomato", "quantity_q": 4.0}],
        },
    )
    assert r_new_trip.status_code == 201
    new_tid = r_new_trip.json()["trip_id"]
    assert r_new_trip.json()["free_q"] == 18.0

    r_edit_trip = client.patch(
        f"/api/trips/{new_tid}",
        headers=h_transport,
        json={"capacity_q": 25.0},
    )
    assert r_edit_trip.status_code == 200
    assert r_edit_trip.json()["free_q"] == 21.0

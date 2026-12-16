from __future__ import annotations

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_end_to_end_farmer_aggregator_storage_transporter_flows():
    client.post("/api/crisis/reset")

    # 1. Farmer logs harvest and sells to aggregator
    r_lot = client.post(
        "/api/lots",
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

    aggs = client.get("/api/aggregators").json()
    agg_id = aggs[0]["aggregator_id"]
    r_lst = client.post(
        "/api/listings",
        json={"lot_id": lot_id, "aggregator_id": agg_id, "expected_price_inr_q": 2920.0},
    )
    assert r_lst.status_code == 201
    listing_id = r_lst.json()["listing_id"]

    # 2. Aggregator accepts and confirms collection -> farmer sees ACCEPTED, then COLLECTED
    r_acc = client.patch(f"/api/listings/{listing_id}/accept")
    assert r_acc.status_code == 200
    assert r_acc.json()["status"] == "ACCEPTED"

    act_acc = client.get("/api/farmer/activity").json()
    assert any(a["kind"] == "listing" and a["lot_id"] == lot_id and a["status"] == "ACCEPTED" for a in act_acc)

    r_col = client.post(f"/api/listings/{listing_id}/collect", json={"collected_quantity_q": 5.0})
    assert r_col.status_code == 200
    assert r_col.json()["status"] == "IN_STOCK"

    act_col = client.get("/api/farmer/activity").json()
    assert any(a["kind"] == "listing" and a["lot_id"] == lot_id and a["status"] == "COLLECTED" for a in act_col)

    # Aggregator books storage using listing_id (requester_type='aggregator') and records sale
    r_agg_bkg = client.post(
        "/api/bookings/storage",
        json={
            "listing_id": listing_id,
            "provider_id": "CHM-PMP-EVAP1",
            "duration_days": 7,
            "requester_type": "aggregator",
            "requester_id": agg_id,
        },
    )
    assert r_agg_bkg.status_code == 201
    assert r_agg_bkg.json()["requester_type"] == "aggregator"

    r_sale = client.post(
        f"/api/listings/{listing_id}/sale",
        json={"sale_price_inr_q": 3100.0, "buyer_name": "Pune Buyer Co"},
    )
    assert r_sale.status_code == 200
    assert r_sale.json()["status"] == "SOLD"

    # 3. Farmer books storage -> Storage owner confirms STORED -> TAKEN_OUT
    opts = client.get("/api/storage/options?crop=tomato&quantity_q=5").json()
    rec_opt = next(o for o in opts if o["recommended"])
    hub_id = rec_opt["hub_id"]
    ch_id = rec_opt["chamber_id"]

    r_sb = client.post(
        "/api/bookings/storage",
        json={"lot_id": lot_id, "provider_id": ch_id, "duration_days": 7},
    )
    assert r_sb.status_code == 201
    sb_id = r_sb.json()["booking_id"]

    hub_bookings = client.get(f"/api/storage/hubs/{hub_id}/bookings").json()
    assert any(b["booking_id"] == sb_id for b in hub_bookings)

    r_stored = client.patch(f"/api/bookings/{sb_id}/status", json={"status": "STORED"})
    assert r_stored.status_code == 200
    assert r_stored.json()["status"] == "STORED"

    act_st = client.get("/api/farmer/activity").json()
    assert any(a["kind"] == "storage" and a["lot_id"] == lot_id and a["status"] == "STORED" for a in act_st)

    r_out = client.patch(f"/api/bookings/{sb_id}/status", json={"status": "TAKEN_OUT"})
    assert r_out.status_code == 200
    assert r_out.json()["status"] == "TAKEN_OUT"

    # Storage settings toggle accepted=False hides hub from /api/storage/options
    settings = client.get(f"/api/storage/hubs/{hub_id}/settings").json()
    for s in settings:
        if s["crop"] == "tomato":
            s["accepted"] = False
    r_put = client.put(f"/api/storage/hubs/{hub_id}/settings", json={"settings": settings})
    assert r_put.status_code == 200
    opts_after = client.get("/api/storage/options?crop=tomato&quantity_q=5").json()
    assert all(o["hub_id"] != hub_id for o in opts_after)

    # 4. Farmer books shared truck -> Transporter accepts -> IN_TRANSIT -> DELIVERED
    trips = client.get("/api/trips?crop=tomato").json()
    trip = next(t for t in trips if t["trip_id"] == "TRIP-DEMO-01")
    free_before = trip["free_q"]

    r_tb = client.post("/api/bookings/transport", json={"lot_id": lot_id, "provider_id": trip["trip_id"]})
    assert r_tb.status_code == 201
    tb_id = r_tb.json()["booking_id"]
    assert r_tb.json()["status"] == "REQUESTED"

    for st in ("BOOKED", "IN_TRANSIT", "DELIVERED"):
        r_upd = client.patch(f"/api/bookings/{tb_id}/status", json={"status": st})
        assert r_upd.status_code == 200
        assert r_upd.json()["status"] == st

    act_tr = client.get("/api/farmer/activity").json()
    assert any(a["kind"] == "transport" and a["lot_id"] == lot_id and a["status"] == "DELIVERED" for a in act_tr)

    # 5. Rejecting a transport request restores the trip's free space
    r_tb2 = client.post("/api/bookings/transport", json={"lot_id": lot_id, "provider_id": "TRIP-DEMO-04"})
    assert r_tb2.status_code == 201
    tb2_id = r_tb2.json()["booking_id"]
    t4_held = next(t for t in client.get("/api/trips").json() if t["trip_id"] == "TRIP-DEMO-04")
    assert t4_held["free_q"] == 12.0 - 5.0

    r_rej = client.patch(f"/api/bookings/{tb2_id}/status", json={"status": "REJECTED"})
    assert r_rej.status_code == 200
    t4_restored = next(t for t in client.get("/api/trips").json() if t["trip_id"] == "TRIP-DEMO-04")
    assert t4_restored["free_q"] == 12.0
    assert free_before > 0

    # Transporter create & edit trip
    r_new_trip = client.post(
        "/api/trips",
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

    r_edit_trip = client.patch(f"/api/trips/{new_tid}", json={"capacity_q": 25.0})
    assert r_edit_trip.status_code == 200
    assert r_edit_trip.json()["free_q"] == 21.0

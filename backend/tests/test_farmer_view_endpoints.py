from __future__ import annotations

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_farmer_aggregators_listings_bookings_trips_storage_options_and_activity():
    h_farmer = _login("ramesh@shelfzero.in", "farmer123")
    h_op = _login("operator@shelfzero.in", "operator123")
    client.post("/api/crisis/reset", headers=h_op)

    # 1. Aggregators seed data
    r_agg = client.get("/api/aggregators", headers=h_farmer)
    assert r_agg.status_code == 200
    aggs = r_agg.json()
    assert len(aggs) >= 3
    agg_id = aggs[0]["aggregator_id"]

    # 2. Create lot with optional expected_price_inr_q and village
    r_lot = client.post(
        "/api/lots",
        headers=h_farmer,
        json={
            "farmer_id": "FRM-1001",
            "farmer_name": "Ramesh Patil",
            "crop": "tomato",
            "quantity_q": 6.0,
            "grade": "A",
            "destination_id": "APMC-PUNE",
            "expected_price_inr_q": 2900.0,
            "village": "Pimpalgaon",
        },
    )
    assert r_lot.status_code == 201
    lot = r_lot.json()
    assert lot["expected_price_inr_q"] == 2900.0
    assert lot["village"] == "Pimpalgaon"
    lot_id = lot["lot_id"]

    # 3. Create & list aggregator listing
    r_lst = client.post(
        "/api/listings",
        headers=h_farmer,
        json={"lot_id": lot_id, "aggregator_id": agg_id, "expected_price_inr_q": 2920.0},
    )
    assert r_lst.status_code == 201
    assert r_lst.json()["status"] == "LISTED"

    r_lst_get = client.get("/api/listings", headers=h_farmer)
    assert r_lst_get.status_code == 200
    assert any(i["lot_id"] == lot_id for i in r_lst_get.json())

    # 4. Storage options ranked with week/month pricing from storage_tiers.json
    r_opt_tom = client.get("/api/storage/options?crop=tomato&quantity_q=6", headers=h_farmer)
    assert r_opt_tom.status_code == 200
    opts_tom = r_opt_tom.json()
    assert len(opts_tom) > 0
    assert opts_tom[0]["price_unit"] == "week"

    r_opt_pot = client.get("/api/storage/options?crop=potato&quantity_q=6", headers=h_farmer)
    assert r_opt_pot.status_code == 200
    assert r_opt_pot.json()[0]["price_unit"] == "month"

    # 5. Storage booking REQUESTED (does NOT change chamber occupancy yet), then STORED by storage/operator
    target_chamber_id = next(o["chamber_id"] for o in opts_tom if o["recommended"])
    snap_before = client.get("/api/state", headers=h_op).json()
    ch_before = next(
        c for h in snap_before["hubs"] for c in h["chambers"] if c["chamber_id"] == target_chamber_id
    )

    r_sb = client.post(
        "/api/bookings/storage",
        headers=h_farmer,
        json={"lot_id": lot_id, "provider_id": target_chamber_id, "duration_days": 7},
    )
    assert r_sb.status_code == 201
    sb = r_sb.json()
    assert sb["status"] == "REQUESTED"

    snap_mid = client.get("/api/state", headers=h_op).json()
    ch_mid = next(
        c for h in snap_mid["hubs"] for c in h["chambers"] if c["chamber_id"] == target_chamber_id
    )
    assert ch_mid["occupied_q"] == ch_before["occupied_q"]

    r_sb_upd = client.patch(
        f"/api/bookings/{sb['booking_id']}/status",
        headers=h_op,
        json={"status": "STORED"},
    )
    assert r_sb_upd.status_code == 200
    assert r_sb_upd.json()["status"] == "STORED"

    # 6. Shared trips & compatibility flag + transport booking reduces free_q
    r_trips = client.get("/api/trips?crop=tomato", headers=h_farmer)
    assert r_trips.status_code == 200
    trips = r_trips.json()
    assert len(trips) == 4
    trip_tom = next(t for t in trips if t["trip_id"] == "TRIP-DEMO-01")
    assert trip_tom["compatibility"] == "Compatible"
    trip_pot = next(t for t in trips if t["trip_id"] == "TRIP-DEMO-03")
    assert trip_pot["compatibility"] == "Not recommended"

    free_before = trip_tom["free_q"]
    r_tb = client.post(
        "/api/bookings/transport",
        headers=h_farmer,
        json={"lot_id": lot_id, "provider_id": trip_tom["trip_id"]},
    )
    assert r_tb.status_code == 201
    assert r_tb.json()["status"] == "REQUESTED"

    r_trips_after = client.get("/api/trips?crop=tomato", headers=h_farmer).json()
    trip_tom_after = next(t for t in r_trips_after if t["trip_id"] == "TRIP-DEMO-01")
    assert trip_tom_after["free_q"] == free_before - 6.0

    # 7. Unified farmer activity feed
    r_act = client.get("/api/farmer/activity", headers=h_farmer)
    assert r_act.status_code == 200
    kinds = {a["kind"] for a in r_act.json() if a["lot_id"] == lot_id}
    assert {"plan", "listing", "storage", "transport"}.issubset(kinds)


def test_intent_only_farmer_plan_no_booking_no_pooling_and_transport_recompute():
    h_farmer = _login("ramesh@shelfzero.in", "farmer123")
    h_op = _login("operator@shelfzero.in", "operator123")
    client.post("/api/crisis/reset", headers=h_op)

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
            "expected_price_inr_q": 3000.0,
            "village": "Pimpalgaon",
        },
    )
    assert r_lot.status_code == 201
    lot_id = r_lot.json()["lot_id"]

    # Intent-only plan: no storage_chamber_id and no transport_mode
    r_plan = client.post(
        f"/api/lots/{lot_id}/plan",
        headers=h_farmer,
        json={
            "buyer_id": "APMC-PUNE",
            "buyer_name": "Pune Gultekdi Mandi",
            "buyer_type": "mandi",
            "offer_inr_per_q": 3000.0,
            "intent": "store_then_sell",
            "hold_days": 3,
        },
    )
    assert r_plan.status_code == 200
    planned = r_plan.json()
    assert planned["chamber_id"] is None
    assert planned["pooled"] is False
    # Shared estimate (3000 - 200) * 5 = 14000
    assert planned["shelfzero_net_inr"] == 14000.0
    assert "STORE_THEN_SELL" in planned["recommended_action"]["action"]

    passport = client.get(f"/api/passport/{lot_id}", headers=h_farmer).json()
    assert any(b["stage"] == "PLAN_CONFIRMED" for b in passport["blocks"])

    # Booking TRIP-DEMO-04 (price_inr_per_q = 140.0) recomputes shelfzero_net_inr -> (3000 - 140) * 5 = 14300
    r_tb = client.post(
        "/api/bookings/transport",
        headers=h_farmer,
        json={"lot_id": lot_id, "provider_id": "TRIP-DEMO-04"},
    )
    assert r_tb.status_code == 201
    lot_after = next(l for l in client.get("/api/lots", headers=h_farmer).json() if l["lot_id"] == lot_id)
    assert lot_after["shelfzero_net_inr"] == 14300.0

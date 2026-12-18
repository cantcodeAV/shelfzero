"""Phase 1 Authoritative Crop Journey, Quantity Conservation & Cross-Role Integrity Tests."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import demo_seed
import inventory_service as inv
from main import app

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_phase1_14q_tomato_full_six_role_lifecycle_conservation():
    """
    Trace one 14q Tomato lot across Farmer -> Aggregator -> Storage -> Buyer -> Transporter -> Settlement -> QR/Operator:
      - 4q pooled, stored, released, shipped, delivered & settled cleanly
      - Remaining 10q stays available & untouched on Farmer balance (10 + 4 = 14q conserved)
      - Premature full settlement PAID before delivery rejected
      - Public QR verifies chain integrity with privacy redaction
    """
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_b = _login("buyer@shelfzero.in", "provider123")
    h_st = _login("storage@shelfzero.in", "provider123")
    h_tr = _login("transport@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    # 1. Farmer creates 14q Tomato harvest lot
    lot = client.post(
        "/api/lots",
        headers=h_f,
        json={
            "farmer_id": "FRM-1001",
            "farmer_name": "Ramesh Patil",
            "crop": "tomato",
            "quantity_q": 14.0,
            "grade": "A",
            "destination_id": "APMC-PUNE",
        },
    ).json()
    lot_id = lot["lot_id"]
    inv0 = inv.get_inventory_lot(lot_id)
    assert inv0 is not None and inv0.harvested_qty_q == 14.0 and inv0.available_qty_q == 14.0

    # 2. Farmer sells 4q slice to Aggregator (Collection Request -> Accept -> Collect)
    col = client.post(
        "/api/collection-requests",
        headers=h_f,
        json={"lot_id": lot_id, "requested_qty_q": 4.0, "destination_id": "APMC-PUNE"},
    ).json()
    assert client.patch(
        f"/api/collection-requests/{col['request_id']}",
        headers=h_agg,
        json={"status": "ACCEPTED", "accepted_qty_q": 4.0},
    ).status_code == 200
    assert client.patch(
        f"/api/collection-requests/{col['request_id']}",
        headers=h_agg,
        json={"status": "COLLECTED", "accepted_qty_q": 4.0},
    ).status_code == 200

    # 3. Aggregator pools only the 4q into a consignment (10q stays open for Farmer)
    con = client.post(
        "/api/consignments",
        headers=h_agg,
        json={
            "allocations": [{"lot_id": lot_id, "allocated_qty_q": 4.0}],
            "destination_id": "APMC-PUNE",
        },
    ).json()
    cid = con["consignment_id"]
    inv_after_con = inv.get_inventory_lot(lot_id)
    assert inv_after_con is not None
    assert inv_after_con.available_qty_q == 10.0
    assert inv_after_con.allocated_qty_q == 4.0

    # Decisions API must compute net return against exact 10.0q available (not 14q)
    dec = client.get(f"/api/decisions/{lot_id}", headers=h_f).json()
    sell_opt = next(o for o in dec["options"] if o["action"] == "SELL_NOW")
    assert sell_opt["net_value_median_inr"] == pytest.approx(sell_opt["net_value_median_inr_q"] * 10.0, rel=0.05)

    # 4. Storage books & receives 4q for consignment, then buyer & transporter proceed
    opts = client.get("/api/storage/options?crop=tomato&quantity_q=4.0&duration_days=2", headers=h_agg).json()
    safe_ch = next(o for o in opts if o["temp_c"] >= 10.0 and o["free_q"] >= 4.0)
    sb = client.post(
        "/api/storage/bookings",
        headers=h_agg,
        json={"lot_id": lot_id, "consignment_id": cid, "chamber_id": safe_ch["chamber_id"], "requested_qty_q": 4.0, "duration_days": 2},
    ).json()
    assert client.patch(f"/api/storage/bookings/{sb['booking_id']}", headers=h_st, json={"status": "APPROVED"}).status_code == 200
    assert client.patch(f"/api/storage/bookings/{sb['booking_id']}", headers=h_st, json={"status": "RECEIVED_IN_STORAGE", "received_qty_q": 4.0}).status_code == 200

    # 5. Buyer bids & Aggregator accepts (Buyer self-approve blocked 403; second over-bid blocked 409)
    ord_res = client.post(
        f"/api/consignments/{cid}/buyer-orders",
        headers=h_b,
        json={"buyer_id": "BUY-HOT-01", "agreed_qty_q": 4.0, "agreed_rate_inr_q": 3100.0},
    )
    assert ord_res.status_code == 201
    oid = ord_res.json()["order_id"]
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_b, json={"status": "ACCEPTED"}).status_code == 403
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_agg, json={"status": "ACCEPTED"}).status_code == 200
    assert client.post(
        f"/api/consignments/{cid}/buyer-orders",
        headers=h_b,
        json={"buyer_id": "BUY-HOT-01", "agreed_qty_q": 4.0, "agreed_rate_inr_q": 3100.0},
    ).status_code == 409

    # 6. Settlement creation on accepted undelivered order must NOT allow marking full PAID before delivery
    premature_stl = client.post(
        "/api/settlements",
        headers=h_agg,
        json={"consignment_id": cid, "order_id": oid, "transport_fee_inr": 400.0, "storage_fee_inr": 100.0},
    ).json()
    pre_pay_full = client.post(
        f"/api/settlements/{premature_stl['settlement_id']}/payments",
        headers=h_agg,
        json={"amount_inr": premature_stl["net_distributable_inr"], "method": "UPI", "reference": "PRE-DELIVERY"},
    )
    assert pre_pay_full.status_code == 400

    # 7. Transporter assigns trip — must take ONLY consignment's 4.0q, auto-release storage on pickup, and deliver cleanly
    vehicles = client.get("/api/transport/vehicles", headers=h_tr).json()
    veh = vehicles[0]
    trip = client.post(
        "/api/transport/trips",
        headers=h_tr,
        json={"vehicle_id": veh["vehicle_id"], "consignment_id": cid, "lot_ids": [lot_id], "origin_id": safe_ch["chamber_id"], "destination_id": "APMC-PUNE"},
    ).json()
    assert trip["total_qty_q"] == 4.0

    # Assigned is NOT transit or delivered yet
    j_assigned = client.get(f"/api/lots/{lot_id}/journey", headers=h_f).json()
    st_map_a = {s["key"]: s for s in j_assigned["stages"]}
    assert st_map_a["TRANSPORT_ASSIGNED"]["status"] == "completed"
    assert st_map_a["IN_TRANSIT"]["status"] == "in_progress"
    assert st_map_a["DELIVERED"]["done"] is False

    # Pickup & In-Transit auto-releases consignment storage hold cleanly
    assert client.patch(f"/api/transport/trips/{trip['trip_id']}", headers=h_tr, json={"status": "PICKUP_STARTED"}).status_code == 200
    assert client.patch(f"/api/transport/trips/{trip['trip_id']}", headers=h_tr, json={"status": "PICKED_UP"}).status_code == 200
    assert client.patch(f"/api/transport/trips/{trip['trip_id']}", headers=h_tr, json={"status": "IN_TRANSIT"}).status_code == 200
    j_transit = client.get(f"/api/lots/{lot_id}/journey", headers=h_f).json()
    st_map_t = {s["key"]: s for s in j_transit["stages"]}
    assert st_map_t["RELEASED_FROM_STORAGE"]["status"] == "completed"
    assert st_map_t["IN_TRANSIT"]["status"] == "completed"
    assert st_map_t["DELIVERED"]["done"] is False

    # Deliver + Buyer confirm receipt -> exact 10q open + 4q sold conserved!
    assert client.patch(
        f"/api/transport/trips/{trip['trip_id']}",
        headers=h_tr,
        json={"status": "DELIVERED", "received_qty_q": 4.0, "receiver_name": "Buyer Dock"},
    ).status_code == 200
    assert client.patch(
        f"/api/buyer-orders/{oid}",
        headers=h_b,
        json={"status": "COMPLETED", "received_qty_q": 4.0},
    ).status_code == 200

    inv_final = inv.get_inventory_lot(lot_id)
    assert inv_final is not None
    assert inv_final.harvested_qty_q == 14.0
    assert inv_final.available_qty_q == 10.0
    assert inv_final.sold_qty_q == 4.0
    assert inv_final.allocated_qty_q == 0.0
    assert inv_final.dispatched_qty_q == 0.0
    assert inv_final.inventory_status == "PARTIALLY_DELIVERED"

    # Full settlement payment now succeeds after delivery confirmation
    pay_ok = client.post(
        f"/api/settlements/{premature_stl['settlement_id']}/payments",
        headers=h_agg,
        json={"amount_inr": premature_stl["net_distributable_inr"], "method": "NEFT", "reference": "UTR-OK-4Q"},
    )
    assert pay_ok.status_code == 200 and pay_ok.json()["status"] == "PAID"

    j_done = client.get(f"/api/lots/{lot_id}/journey", headers=h_f).json()
    assert j_done["settlement_summary"]["balance_due_inr"] == 0.0
    assert all(s["done"] for s in j_done["stages"])

    # Public QR redacts farmer identity cleanly
    pub = client.get(f"/api/public/verify/{lot_id}").json()
    assert pub["chain_valid"] is True
    assert pub["farmer_identity"]["farmer_name"] == "Verified Smallholder (Private)"


def test_demo_seed_canonical_14q_lot_conservation(monkeypatch: pytest.MonkeyPatch):
    """Canonical demo reset produces physically conserved 14q LOT-DEMO-101 across all 6 roles."""
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "1")
    monkeypatch.setenv("SHELFZERO_DEMO_ACCOUNT_PASSWORD", "Phase1Demo#Pass")
    demo_seed.reset_demo_database()

    with demo_seed.use_demo_db(True):
        inv101 = inv.get_inventory_lot("LOT-DEMO-101")
        assert inv101 is not None
        assert inv101.harvested_qty_q == 14.0
        assert inv101.available_qty_q == 10.0
        assert inv101.sold_qty_q == 4.0
        assert inv101.allocated_qty_q == 0.0
        assert inv101.dispatched_qty_q == 0.0
        assert inv101.inventory_status == "PARTIALLY_DELIVERED"

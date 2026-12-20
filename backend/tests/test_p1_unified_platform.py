"""Comprehensive P1 Unified Platform Verification Tests (15 required test suites)."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

from farmer_yes import farmer_says_yes
from fastapi.testclient import TestClient

import inventory_service as inv
from main import app
from state import ShelfZeroStateManager

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _create_lot(
    headers: dict[str, str],
    farmer_id: str,
    farmer_name: str,
    crop: str = "tomato",
    quantity_q: float = 10.0,
) -> dict:
    r = client.post(
        "/api/lots",
        headers=headers,
        json={
            "farmer_id": farmer_id,
            "farmer_name": farmer_name,
            "crop": crop,
            "quantity_q": quantity_q,
            "grade": "A",
            "destination_id": "APMC-PUNE",
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


def _assert_balance(lot_id: str) -> dict:
    row = inv.get_inventory_lot(lot_id)
    assert row is not None
    total = (
        row.available_qty_q
        + row.reserved_qty_q
        + row.allocated_qty_q
        + row.dispatched_qty_q
        + row.sold_qty_q
        + row.rescued_qty_q
        + row.spoilage_loss_q
    )
    assert abs(total - row.harvested_qty_q) < 0.01
    for val in (
        row.available_qty_q,
        row.reserved_qty_q,
        row.allocated_qty_q,
        row.dispatched_qty_q,
        row.sold_qty_q,
        row.rescued_qty_q,
        row.spoilage_loss_q,
    ):
        assert val >= 0.0
    return row.model_dump()


# ---------------------------------------------------------------------------
# 1. Inventory balance calculations (+ sequential storage + transport non-double deduction)
# ---------------------------------------------------------------------------

def test_01_inventory_balance_and_sequential_services():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_st = _login("storage@shelfzero.in", "provider123")
    h_tr = _login("transport@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=8.0)
    lot_id = lot["lot_id"]
    b0 = _assert_balance(lot_id)
    assert b0["harvested_qty_q"] == 8.0 and b0["available_qty_q"] == 8.0

    # Book sequential storage (CHM-LSG-SOL1) AND transport (TRIP-DEMO-01, 9q free) for same lot
    r_sb = client.post(
        "/api/bookings/storage",
        headers=h_f,
        json={"lot_id": lot_id, "provider_id": "CHM-LSG-SOL1", "duration_days": 5},
    )
    assert r_sb.status_code == 201, r_sb.text
    r_tb = client.post(
        "/api/bookings/transport",
        headers=h_f,
        json={"lot_id": lot_id, "provider_id": "TRIP-DEMO-01"},
    )
    assert r_tb.status_code == 201, r_tb.text

    # Sequential service reservations must NOT double-deduct commercial available_qty_q
    b_mid = _assert_balance(lot_id)
    assert b_mid["available_qty_q"] == 8.0
    assert b_mid["reserved_qty_q"] == 0.0

    # Storage operator checks stock in & out, transport delivers -> full 8q sold without double count
    sb_id = r_sb.json()["booking_id"]
    assert client.patch(f"/api/bookings/{sb_id}/status", headers=h_op, json={"status": "STORED"}).status_code == 200
    assert client.patch(f"/api/bookings/{sb_id}/status", headers=h_op, json={"status": "TAKEN_OUT"}).status_code == 200

    tb_id = r_tb.json()["booking_id"]
    assert client.patch(f"/api/bookings/{tb_id}/status", headers=h_tr, json={"status": "IN_TRANSIT"}).status_code == 200
    b_disp = _assert_balance(lot_id)
    assert b_disp["dispatched_qty_q"] == 8.0 and b_disp["available_qty_q"] == 0.0

    assert client.patch(f"/api/bookings/{tb_id}/status", headers=h_tr, json={"status": "DELIVERED"}).status_code == 200
    b_done = _assert_balance(lot_id)
    assert b_done["sold_qty_q"] == 8.0 and b_done["dispatched_qty_q"] == 0.0
    assert h_st  # quiet unused warning


# ---------------------------------------------------------------------------
# 2. Partial allocations & collection leftover restoration
# ---------------------------------------------------------------------------

def test_02_partial_allocations_release_unused_qty():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=20.0)
    lot_id = lot["lot_id"]

    # Farmer requests collection of 15q out of 20q -> 5q stays available, 15q reserved
    r_cr = client.post(
        "/api/collection-requests",
        headers=h_f,
        json={"lot_id": lot_id, "requested_qty_q": 15.0, "destination_id": "APMC-PUNE"},
    )
    assert r_cr.status_code == 201, r_cr.text
    cr_id = r_cr.json()["request_id"]
    b1 = _assert_balance(lot_id)
    assert b1["available_qty_q"] == 5.0 and b1["reserved_qty_q"] == 15.0

    # Aggregator partially accepts 12q & marks COLLECTED -> 3q unused returned to available (= 8q)
    assert (
        client.patch(
            f"/api/collection-requests/{cr_id}",
            headers=h_agg,
            json={"status": "PARTIALLY_ACCEPTED", "accepted_qty_q": 12.0},
        ).status_code
        == 200
    )
    assert client.patch(f"/api/collection-requests/{cr_id}", headers=h_agg, json={"status": "COLLECTED"}).status_code == 200
    b2 = _assert_balance(lot_id)
    assert b2["reserved_qty_q"] == 12.0 and b2["available_qty_q"] == 8.0

    farmer_says_yes(client, h_agg, h_f, lot_id, 8.0)
    # Remaining 8q can still be allocated into a separate consignment
    assert (
        client.post(
            "/api/consignments",
            headers=h_agg,
            json={"allocations": [{"lot_id": lot_id, "allocated_qty_q": 12.0}], "destination_id": "APMC-PUNE"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/consignments",
            headers=h_agg,
            json={"allocations": [{"lot_id": lot_id, "allocated_qty_q": 8.0}], "destination_id": "APMC-PUNE"},
        ).status_code
        == 201
    )
    b3 = _assert_balance(lot_id)
    assert b3["allocated_qty_q"] == 20.0 and b3["available_qty_q"] == 0.0 and b3["reserved_qty_q"] == 0.0


# ---------------------------------------------------------------------------
# 3. Parent-child lot split tracking & traceability
# ---------------------------------------------------------------------------

def test_03_parent_child_lot_split_provenance():
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="onion", quantity_q=15.0)
    lot_id = lot["lot_id"]

    r_split = client.post(
        f"/api/lots/{lot_id}/split",
        headers=h_f,
        json={"split_qty_q": 6.0, "reason": "Send 6q to Lasalgaon chawl", "destination_id": "APMC-LSG"},
    )
    assert r_split.status_code == 200, r_split.text
    body = r_split.json()
    child_id = body["child_lot"]["lot_id"]
    assert body["child_lot"]["parent_lot_id"] == lot_id
    assert body["child_lot"]["root_lot_id"] == lot_id
    assert body["parent_lot"]["quantity_q"] == 9.0
    assert body["child_lot"]["quantity_q"] == 6.0

    p_bal = _assert_balance(lot_id)
    c_bal = _assert_balance(child_id)
    assert p_bal["harvested_qty_q"] + c_bal["harvested_qty_q"] == 15.0

    passport_child = client.get(f"/api/passport/{child_id}", headers=h_f)
    assert passport_child.status_code == 200
    assert any(b["stage"] == "LOT_SPLIT" for b in passport_child.json()["blocks"])


# ---------------------------------------------------------------------------
# 4 & 5. Double listing prevention + double booking prevention
# ---------------------------------------------------------------------------

def test_04_and_05_double_listing_and_double_booking_prevention():
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=6.0)
    lot_id = lot["lot_id"]

    r1 = client.post(
        "/api/listings",
        headers=h_f,
        json={"lot_id": lot_id, "aggregator_id": "AGG-PMP-01", "expected_price_inr_q": 2900.0},
    )
    assert r1.status_code == 201
    # Double listing on same lot rejected
    r2 = client.post(
        "/api/listings",
        headers=h_f,
        json={"lot_id": lot_id, "aggregator_id": "AGG-LSG-02", "expected_price_inr_q": 2950.0},
    )
    assert r2.status_code == 409

    # Storage double-booking of full 6q lot twice is rejected with 409 Conflict
    s1 = client.post(
        "/api/bookings/storage",
        headers=h_f,
        json={"lot_id": lot_id, "provider_id": "CHM-LSG-SOL1", "duration_days": 4},
    )
    assert s1.status_code == 201
    s2 = client.post(
        "/api/bookings/storage",
        headers=h_f,
        json={"lot_id": lot_id, "provider_id": "CHM-LSG-SOL1", "duration_days": 4},
    )
    assert s2.status_code == 409

    # Incompatible crop in onion chamber or cold tomato chilling chamber rejected with 409 Conflict
    s_bad = client.post(
        "/api/bookings/storage",
        headers=h_f,
        json={"lot_id": lot_id, "provider_id": "CHM-SNR-COLD1", "duration_days": 4},
    )
    assert s_bad.status_code == 409


# ---------------------------------------------------------------------------
# 6. Concurrent inventory reservations
# ---------------------------------------------------------------------------

def test_06_concurrent_inventory_reservations():
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=10.0)
    lot_id = lot["lot_id"]

    farmer_says_yes(client, h_agg, h_f, lot_id, 10.0)
    # 5 concurrent workers each try to allocate 4q out of a 10q lot -> at most 2 can succeed (8q <= 10q)
    def _allocate(_idx: int) -> int:
        res = client.post(
            "/api/consignments",
            headers=h_agg,
            json={"allocations": [{"lot_id": lot_id, "allocated_qty_q": 4.0}], "destination_id": "APMC-PUNE"},
        )
        return res.status_code

    with ThreadPoolExecutor(max_workers=5) as pool:
        codes = list(pool.map(_allocate, range(5)))

    assert codes.count(201) == 2, f"Expected 2 allocations (8q), got {codes}"
    assert codes.count(409) == 3
    bal = _assert_balance(lot_id)
    assert bal["allocated_qty_q"] == 8.0 and bal["reserved_qty_q"] == 2.0 and bal["available_qty_q"] == 0.0


# ---------------------------------------------------------------------------
# 7. Concurrent storage capacity reservations
# ---------------------------------------------------------------------------

def test_07_concurrent_storage_capacity_reservations():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("sunita@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    # Find exact free capacity of CHM-LSG-AMB1 (onion chamber)
    snap = client.get("/api/state", headers=h_op).json()
    ch = next(c for h in snap["hubs"] for c in h["chambers"] if c["chamber_id"] == "CHM-LSG-AMB1")
    free_q = float(ch["available_q"] if ch.get("available_q") is not None else ch["capacity_q"] - ch["occupied_q"])
    chunk_q = round(free_q * 0.4, 2)
    assert chunk_q > 1.0

    # Create 4 separate onion lots each of size 40% of remaining capacity -> at most 2 fit (80% <= 100%)
    lots = [_create_lot(h_f, "FRM-1002", "Sunita Deshmukh", crop="onion", quantity_q=chunk_q) for _ in range(4)]

    def _book(lot_obj: dict) -> int:
        r = client.post(
            "/api/bookings/storage",
            headers=h_f,
            json={"lot_id": lot_obj["lot_id"], "provider_id": "CHM-LSG-AMB1", "duration_days": 3},
        )
        return r.status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        codes = list(pool.map(_book, lots))

    assert codes.count(201) == 2, f"Expected max 2 concurrent storage bookings to fit, got {codes}"
    assert codes.count(409) == 2

    snap_after = client.get("/api/state", headers=h_op).json()
    ch_after = next(c for h in snap_after["hubs"] for c in h["chambers"] if c["chamber_id"] == "CHM-LSG-AMB1")
    assert ch_after["occupied_q"] + ch_after["reserved_q"] <= ch_after["capacity_q"] + 1e-6


# ---------------------------------------------------------------------------
# 8. Concurrent transport capacity reservations
# ---------------------------------------------------------------------------

def test_08_concurrent_transport_capacity_reservations():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    trip = next(t for t in client.get("/api/trips", headers=h_f).json() if t["trip_id"] == "TRIP-DEMO-04")
    free_q = float(trip["free_q"])  # 12.0q free
    req_q = round(free_q * 0.45, 2)  # 45% of free space each -> max 2 fit (90%), 3rd (135%) fails

    lots = [_create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=req_q) for _ in range(4)]

    def _book_trip(lot_obj: dict) -> int:
        return client.post(
            "/api/bookings/transport",
            headers=h_f,
            json={"lot_id": lot_obj["lot_id"], "provider_id": "TRIP-DEMO-04"},
        ).status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        codes = list(pool.map(_book_trip, lots))

    assert codes.count(201) == 2, f"Expected 2 bookings to fit on TRIP-DEMO-04, got {codes}"
    assert codes.count(409) == 2
    trip_after = next(t for t in client.get("/api/trips", headers=h_f).json() if t["trip_id"] == "TRIP-DEMO-04")
    assert trip_after["load_q"] <= trip_after["capacity_q"] + 1e-6


# ---------------------------------------------------------------------------
# 9. Cancellation and exact single resource restoration
# ---------------------------------------------------------------------------

def test_09_cancellation_and_single_restoration():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=7.0)
    lot_id = lot["lot_id"]

    # Collection request hold -> cancel twice (2nd cancel is idempotent, no double credit!)
    r_cr = client.post(
        "/api/collection-requests",
        headers=h_f,
        json={"lot_id": lot_id, "requested_qty_q": 7.0},
    ).json()
    assert _assert_balance(lot_id)["reserved_qty_q"] == 7.0
    assert (
        client.patch(f"/api/collection-requests/{r_cr['request_id']}", headers=h_agg, json={"status": "REJECTED", "reason": "Full"}).status_code
        == 200
    )
    b1 = _assert_balance(lot_id)
    assert b1["available_qty_q"] == 7.0 and b1["reserved_qty_q"] == 0.0

    # Storage cancel restores chamber reserved_q once
    res_before = inv.get_chamber_reserved_qty("CHM-LSG-SOL1")
    r_sb = client.post(
        "/api/storage/bookings",
        headers=h_f,
        json={"lot_id": lot_id, "chamber_id": "CHM-LSG-SOL1", "requested_qty_q": 7.0, "duration_days": 3},
    ).json()
    assert abs(inv.get_chamber_reserved_qty("CHM-LSG-SOL1") - (res_before + 7.0)) < 0.01
    assert client.patch(f"/api/storage/bookings/{r_sb['booking_id']}", headers=h_op, json={"status": "CANCELLED"}).status_code == 200
    # Second cancel cannot double-release
    assert client.patch(f"/api/storage/bookings/{r_sb['booking_id']}", headers=h_op, json={"status": "CANCELLED"}).status_code == 200
    assert abs(inv.get_chamber_reserved_qty("CHM-LSG-SOL1") - res_before) < 0.01

    # Transport reject restores trip free_q once
    r_tb = client.post(
        "/api/bookings/transport",
        headers=h_f,
        json={"lot_id": lot_id, "provider_id": "TRIP-DEMO-04"},
    ).json()
    t_mid = next(t for t in client.get("/api/trips", headers=h_f).json() if t["trip_id"] == "TRIP-DEMO-04")
    assert t_mid["free_q"] == 5.0
    assert client.patch(f"/api/bookings/{r_tb['booking_id']}/status", headers=h_op, json={"status": "REJECTED"}).status_code == 200
    # Repeated REJECT stays at 12.0q free (no over-restoration)
    assert client.patch(f"/api/bookings/{r_tb['booking_id']}/status", headers=h_op, json={"status": "REJECTED"}).status_code == 200
    t_after = next(t for t in client.get("/api/trips", headers=h_f).json() if t["trip_id"] == "TRIP-DEMO-04")
    assert t_after["free_q"] == 12.0


# ---------------------------------------------------------------------------
# 10. Repeated and duplicate API / idempotency-key requests
# ---------------------------------------------------------------------------

def test_10_idempotency_and_repeated_transitions():
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=9.0)
    lot_id = lot["lot_id"]

    # Direct idempotency_key deduplication in reservation engine
    r1 = inv.reserve_inventory_resource(
        lot_id=lot_id,
        resource_type="listing",
        resource_id="AGG-PMP-01",
        quantity_q=4.0,
        requester_id="AGG-PMP-01",
        requester_role="aggregator",
        idempotency_key=f"IDEMP-{lot_id}-1",
    )
    r2 = inv.reserve_inventory_resource(
        lot_id=lot_id,
        resource_type="listing",
        resource_id="AGG-PMP-01",
        quantity_q=4.0,
        requester_id="AGG-PMP-01",
        requester_role="aggregator",
        idempotency_key=f"IDEMP-{lot_id}-1",
    )
    assert r1.reservation_id == r2.reservation_id
    b = _assert_balance(lot_id)
    assert b["reserved_qty_q"] == 4.0 and b["available_qty_q"] == 5.0

    # Repeated API accept / collect calls do not double-transition or corrupt stock
    lot2 = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="potato", quantity_q=5.0)
    lst = client.post(
        "/api/listings",
        headers=h_f,
        json={"lot_id": lot2["lot_id"], "aggregator_id": "AGG-PMP-01"},
    ).json()
    lid = lst["listing_id"]
    assert client.patch(f"/api/listings/{lid}/accept", headers=h_agg).status_code == 200
    assert client.patch(f"/api/listings/{lid}/accept", headers=h_agg).status_code == 200
    assert client.post(f"/api/listings/{lid}/collect", headers=h_agg, json={"collected_quantity_q": 5.0}).status_code == 200
    assert client.post(f"/api/listings/{lid}/collect", headers=h_agg, json={"collected_quantity_q": 5.0}).status_code == 200
    b2 = _assert_balance(lot2["lot_id"])
    assert b2["reserved_qty_q"] == 5.0 and b2["available_qty_q"] == 0.0


# ---------------------------------------------------------------------------
# 11 & 12. Buyer org isolation, Buyer Portal demands, orders, delivery confirmation & dispute
# ---------------------------------------------------------------------------

def test_11_and_12_buyer_isolation_and_order_delivery_confirmation():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_f2 = _login("sunita@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_b1 = _login("buyer@shelfzero.in", "provider123")    # BUY-HOT-01
    h_b2 = _login("buyer2@shelfzero.in", "provider123")   # BUY-T2-01
    h_st = _login("storage@shelfzero.in", "provider123")
    h_tr = _login("transport@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    # Buyer 1 posts produce demand
    r_dem = client.post(
        "/api/buyer/demands",
        headers=h_b1,
        json={"crop": "tomato", "grade": "A", "qty_q": 10.0, "max_price_inr_q": 2800.0, "destination_id": "APMC-PUNE"},
    )
    assert r_dem.status_code == 201, r_dem.text
    dem_id = r_dem.json()["demand_id"]

    # Buyer 2 cannot update/close Buyer 1's demand (org isolation)
    assert client.patch(f"/api/buyer/demands/{dem_id}", headers=h_b2, json={"status": "CANCELLED"}).status_code == 403

    # Farmer logs tomato lot -> Aggregator collects & pools consignment committed to BUY-HOT-01
    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=10.0)
    # Cross-farmer cannot split Farmer 1's lot or view its inventory
    assert client.post(f"/api/lots/{lot['lot_id']}/split", headers=h_f2, json={"split_qty_q": 2.0}).status_code == 403
    assert client.get(f"/api/inventory/lots/{lot['lot_id']}", headers=h_f2).status_code == 403

    farmer_says_yes(client, h_agg, h_f, lot["lot_id"], 10.0)
    con = client.post(
        "/api/consignments",
        headers=h_agg,
        json={
            "allocations": [{"lot_id": lot["lot_id"], "allocated_qty_q": 10.0}],
            "destination_id": "APMC-PUNE",
            "buyer_id": "BUY-HOT-01",
        },
    ).json()
    cid = con["consignment_id"]

    # Transporter org isolation: TRN-01 sees VEH-NSK-01/02, NOT TRN-02's VEH-NSK-03; cannot dispatch on VEH-NSK-03
    tr_vehs = client.get("/api/transport/vehicles", headers=h_tr).json()
    assert all(v["owner_id"] == "TRN-01" for v in tr_vehs)
    assert (
        client.post(
            "/api/transport/trips",
            headers=h_tr,
            json={"vehicle_id": "VEH-NSK-03", "consignment_id": cid, "lot_ids": [lot["lot_id"]]},
        ).status_code
        == 403
    )

    # Buyer 2 cannot view or place order on BUY-HOT-01's committed consignment
    assert client.get(f"/api/consignments/{cid}", headers=h_b2).status_code == 403
    assert (
        client.post(
            f"/api/consignments/{cid}/buyer-orders",
            headers=h_b2,
            json={"buyer_id": "BUY-T2-01", "agreed_rate_inr_q": 2700.0},
        ).status_code
        == 403
    )

    # Buyer 1 places order & confirms receipt with 9.0q accepted (1.0q quality dispute/shortage)
    r_ord = client.post(
        f"/api/consignments/{cid}/buyer-orders",
        headers=h_b1,
        json={"buyer_id": "BUY-HOT-01", "agreed_rate_inr_q": 2750.0, "agreed_qty_q": 10.0},
    )
    assert r_ord.status_code == 201, r_ord.text
    oid = r_ord.json()["order_id"]

    # Buyer 2 cannot confirm Buyer 1's order; Buyer 1 cannot self-accept; Aggregator approves first
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_b2, json={"status": "COMPLETED"}).status_code == 403
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_b1, json={"status": "ACCEPTED"}).status_code == 403
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_b1, json={"status": "COMPLETED"}).status_code == 409
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_agg, json={"status": "ACCEPTED"}).status_code == 200

    r_conf = client.patch(
        f"/api/buyer-orders/{oid}",
        headers=h_b1,
        json={"status": "PARTIALLY_FULFILLED", "received_qty_q": 9.0, "discrepancy_notes": "1q heat bruising on top crates"},
    )
    assert r_conf.status_code == 200, r_conf.text
    assert r_conf.json()["status"] == "PARTIALLY_FULFILLED"
    assert r_conf.json()["discrepancy_qty_q"] == 1.0

    # Inventory ledger reflects 9q sold + 1q spoilage_loss
    bal = _assert_balance(lot["lot_id"])
    assert bal["sold_qty_q"] == 9.0 and bal["spoilage_loss_q"] == 1.0

    # Operator sees auto-created quality dispute incident
    incs = client.get("/api/operator/incidents", headers=h_op).json()
    assert any("dispute" in i["title"].lower() and cid == i["consignment_id"] for i in incs)
    assert h_st  # quiet unused


# ---------------------------------------------------------------------------
# 13 & 14. Farmer-wise pro-rata settlements + cross-role activity visibility
# ---------------------------------------------------------------------------

def test_13_and_14_settlements_and_cross_role_activity():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")
    h_f2 = _login("sunita@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_b1 = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    l1 = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", crop="onion", quantity_q=10.0)
    l2 = _create_lot(h_f2, "FRM-1002", "Sunita Deshmukh", crop="onion", quantity_q=30.0)

    farmer_says_yes(client, h_agg, h_f1, l1["lot_id"], 10.0)
    farmer_says_yes(client, h_agg, h_f2, l2["lot_id"], 30.0)
    con = client.post(
        "/api/consignments",
        headers=h_agg,
        json={
            "allocations": [
                {"lot_id": l1["lot_id"], "allocated_qty_q": 10.0},
                {"lot_id": l2["lot_id"], "allocated_qty_q": 30.0},
            ],
            "destination_id": "APMC-PUNE",
        },
    ).json()

    ord_rec = client.post(
        f"/api/consignments/{con['consignment_id']}/buyer-orders",
        headers=h_b1,
        json={"buyer_id": "BUY-HOT-01", "agreed_rate_inr_q": 2000.0, "agreed_qty_q": 40.0},
    ).json()
    assert client.patch(
        f"/api/buyer-orders/{ord_rec['order_id']}",
        headers=h_agg,
        json={"status": "ACCEPTED"},
    ).status_code == 200
    assert client.patch(
        f"/api/buyer-orders/{ord_rec['order_id']}",
        headers=h_b1,
        json={"status": "COMPLETED", "received_qty_q": 40.0},
    ).status_code == 200

    # Gross = 40 * 2000 = 80,000; fees = 2000 transport + 1000 storage + 1000 handling + 4% comm (3200) + 800 other = 8,000
    # Net = 72,000 split 1:3 -> FRM-1001 gets 18,000 net, FRM-1002 gets 54,000 net
    r_stl = client.post(
        "/api/settlements",
        headers=h_agg,
        json={
            "consignment_id": con["consignment_id"],
            "order_id": ord_rec["order_id"],
            "transport_fee_inr": 2000.0,
            "storage_fee_inr": 1000.0,
            "handling_fee_inr": 1000.0,
            "aggregator_commission_pct": 4.0,
            "other_deductions_inr": 800.0,
        },
    )
    assert r_stl.status_code == 201, r_stl.text
    stl = r_stl.json()
    assert stl["net_distributable_inr"] == 72000.0
    shares = {s["farmer_id"]: s for s in stl["farmer_shares"]}
    assert shares["FRM-1001"]["net_due_inr"] == 18000.0
    assert shares["FRM-1002"]["net_due_inr"] == 54000.0

    # Partial payment -> PARTIALLY_PAID, then full -> PAID
    p1 = client.post(
        f"/api/settlements/{stl['settlement_id']}/payments",
        headers=h_agg,
        json={"amount_inr": 36000.0, "method": "UPI", "reference": "UTR-1"},
    )
    assert p1.status_code == 200 and p1.json()["status"] == "PARTIALLY_PAID"
    p2 = client.post(
        f"/api/settlements/{stl['settlement_id']}/payments",
        headers=h_agg,
        json={"amount_inr": 36000.0, "method": "NEFT", "reference": "UTR-2"},
    )
    assert p2.status_code == 200 and p2.json()["status"] == "PAID"

    # Cross-role activity visibility checks
    f1_act = client.get("/api/farmer/activity", headers=h_f1).json()
    assert any(a["kind"] == "settlement" and a["lot_id"] == l1["lot_id"] and a["status"] == "PAID" for a in f1_act)

    b1_events = client.get("/api/activity", headers=h_b1).json()
    assert any(e["entity_id"] == ord_rec["order_id"] for e in b1_events)

    op_ov = client.get("/api/operator/overview", headers=h_op).json()
    assert len(op_ov["recent_events"]) > 0
    assert "open_buyer_demands" in op_ov["counts"]


# ---------------------------------------------------------------------------
# 15. Persistence across application restart
# ---------------------------------------------------------------------------

def test_15_persistence_across_restart(tmp_path, monkeypatch):
    import auth_service
    import db_store
    import workflow_store

    restart_db = tmp_path / "restart_p1.db"
    secret_p = tmp_path / ".secret.json"
    monkeypatch.setattr(db_store, "DB_PATH", restart_db)
    monkeypatch.setattr(workflow_store, "DB_PATH", restart_db)
    monkeypatch.setattr(auth_service, "AUTH_SECRET_PATH", secret_p)
    monkeypatch.setenv("SHELFZERO_DB_PATH", str(restart_db))

    # Boot 1: create state manager, real lot, split, shared trip, buyer demand, inventory ledger
    sm1 = ShelfZeroStateManager()
    from models import LotCreateRequest, SharedTripCreateRequest

    lot = sm1.create_lot(
        LotCreateRequest(
            farmer_id="FRM-1001",
            farmer_name="Ramesh Patil",
            crop="tomato",
            quantity_q=12.0,
            grade="A",
            destination_id="APMC-PUNE",
        )
    )
    split_res = sm1.split_lot(lot.lot_id, 4.0, "FRM-1001", "farmer", reason="Restart split check")
    child_id = split_res["child_lot"].lot_id
    trip = sm1.create_shared_trip(
        SharedTripCreateRequest(
            owner_id="TRN-01",
            origin_village="Pimpalgaon",
            destination_id="APMC-PUNE",
            departure_ts="2026-12-18T08:00:00+05:30",
            arrival_ts="2026-12-18T13:00:00+05:30",
            capacity_q=18.0,
            price_inr_per_q=180.0,
            price_inr_per_crate=45.0,
            trip_mode="Shared",
            driver_name="Vikram",
            driver_phone="+91-90000-00111",
        )
    )
    dem = workflow_store.create_buyer_demand(
        buyer_id="BUY-HOT-01",
        buyer_name="Pune Hotel & Retail Buyer",
        crop="tomato",
        grade="A",
        qty_q=8.0,
        max_price_inr_q=2900.0,
        destination_id="APMC-PUNE",
        needed_by="Tomorrow morning",
    )

    # Boot 2: fresh state manager loading strictly from restart_db
    sm2 = ShelfZeroStateManager()
    assert lot.lot_id in sm2.lots and sm2.lots[lot.lot_id].quantity_q == 8.0
    assert child_id in sm2.lots and sm2.lots[child_id].parent_lot_id == lot.lot_id
    assert any(t["trip_id"] == trip.trip_id for t in sm2.shared_trips)
    assert any(d.demand_id == dem.demand_id for d in workflow_store.list_buyer_demands())
    assert inv.get_inventory_lot(lot.lot_id).harvested_qty_q == 8.0  # type: ignore[union-attr]
    assert inv.get_inventory_lot(child_id).harvested_qty_q == 4.0  # type: ignore[union-attr]
    assert sm2.get_passport(child_id).chain_valid is True

"""Regression test suite for ShelfZero P6.7 Wave 1 critical fixes.

Covers:
  - TASK 1 (WF1-SEC-01): Buyer order authorization & state-transition rules
  - TASK 2 (SZ-01): Authoritative prorated storage pricing formula
  - TASK 3 (SZ-12): Unified storage capacity, booking/cancel/checkout/concurrent reservations
  - TASK 4 (SZ-07): Buyer consignment procurement eligibility & duplicate bid prevention
  - TASK 5 (SZ-08): Market matcher zero/missing/reserved/partial/available inventory handling
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

from farmer_yes import farmer_says_yes
from fastapi.testclient import TestClient

import inventory_service as inv
import workflow_store as ws
from main import app, state_manager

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
            "destination_id": "APMC-PUNE",
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


# ---------------------------------------------------------------------------
# TASK 1 (WF1-SEC-01): Buyer Authorization & State-Transition Guardrails
# ---------------------------------------------------------------------------

def test_wave1_task1_buyer_order_authorization_and_state_machine():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_b1 = _login("buyer@shelfzero.in", "provider123")
    h_b2 = _login("buyer2@shelfzero.in", "provider123")
    h_st = _login("storage@shelfzero.in", "provider123")
    h_tr = _login("transport@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=10.0)
    farmer_says_yes(client, h_agg, h_f, lot["lot_id"], 10.0)
    con = client.post(
        "/api/consignments",
        headers=h_agg,
        json={
            "allocations": [{"lot_id": lot["lot_id"], "allocated_qty_q": 10.0}],
            "destination_id": "APMC-PUNE",
        },
    ).json()
    cid = con["consignment_id"]

    # Buyer 1 places bid -> OFFER_PENDING
    r_ord = client.post(
        f"/api/consignments/{cid}/buyer-orders",
        headers=h_b1,
        json={"buyer_id": "BUY-HOT-01", "agreed_rate_inr_q": 2650.0, "agreed_qty_q": 10.0},
    )
    assert r_ord.status_code == 201, r_ord.text
    oid = r_ord.json()["order_id"]

    # Buyer CANNOT self-approve or reject own offer
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_b1, json={"status": "ACCEPTED"}).status_code == 403
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_b1, json={"status": "REJECTED"}).status_code == 403

    # Buyer CANNOT skip aggregator approval straight to COMPLETED or PARTIALLY_FULFILLED or DISPUTED
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_b1, json={"status": "COMPLETED"}).status_code == 409
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_b1, json={"status": "PARTIALLY_FULFILLED", "received_qty_q": 8.0}).status_code == 409

    # Unauthorized actors blocked
    for unauth_hdr in (h_f, h_st, h_tr, h_b2):
        assert client.patch(f"/api/buyer-orders/{oid}", headers=unauth_hdr, json={"status": "ACCEPTED"}).status_code == 403

    # Aggregator approves -> ACCEPTED
    acc = client.patch(f"/api/buyer-orders/{oid}", headers=h_agg, json={"status": "ACCEPTED"})
    assert acc.status_code == 200, acc.text
    assert acc.json()["status"] == "ACCEPTED"

    # Cannot transition backwards ACCEPTED -> OFFER_PENDING or ACCEPTED -> REJECTED
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_agg, json={"status": "OFFER_PENDING"}).status_code == 409
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_agg, json={"status": "REJECTED"}).status_code == 409

    # Buyer raises dispute on ACCEPTED order -> DISPUTED; buyer cannot resolve dispute directly
    disp = client.patch(
        f"/api/buyer-orders/{oid}",
        headers=h_b1,
        json={"status": "DISPUTED", "received_qty_q": 9.0, "discrepancy_notes": "Grade B mixed"},
    )
    assert disp.status_code == 200
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_b1, json={"status": "COMPLETED", "received_qty_q": 10.0}).status_code == 403

    # Aggregator resolves dispute -> COMPLETED, after which terminal transitions are blocked
    fin = client.patch(
        f"/api/buyer-orders/{oid}",
        headers=h_agg,
        json={"status": "COMPLETED", "received_qty_q": 9.0},
    )
    assert fin.status_code == 200
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_b1, json={"status": "CANCELLED"}).status_code == 409
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_agg, json={"status": "ACCEPTED"}).status_code == 409


# ---------------------------------------------------------------------------
# TASK 2 (SZ-01): Authoritative Prorated Storage Pricing Formula
# ---------------------------------------------------------------------------

def test_wave1_task2_storage_pricing_proration_and_consistency():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_st = _login("storage@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    hub_id = state_manager.hubs[0].hub_id
    # Configure explicit ₹70/week/q for onion and ₹98/week/q for tomato on hub[0]
    r_set = client.put(
        f"/api/storage/hubs/{hub_id}/settings",
        headers=h_st,
        json={
            "settings": [
                {"hub_id": hub_id, "crop": "tomato", "accepted": True, "price_inr_per_q": 98.0, "price_unit": "week"},
                {"hub_id": hub_id, "crop": "onion", "accepted": True, "price_inr_per_q": 70.0, "price_unit": "week"},
                {"hub_id": hub_id, "crop": "potato", "accepted": True, "price_inr_per_q": 300.0, "price_unit": "month"},
            ]
        },
    )
    assert r_set.status_code == 200, r_set.text
    onion_set = next(s for s in r_set.json() if s["crop"] == "onion")
    assert onion_set["price_unit"] == "week"

    # Case A: ₹70/week/q (₹10/q/day), 20q, 2 days -> ₹400.0 (never flat ₹1,400!)
    opts_2d = client.get("/api/storage/options?crop=onion&quantity_q=20&duration_days=2", headers=h_f).json()
    opt_h0_2d = next(o for o in opts_2d if o["hub_id"] == hub_id)
    assert opt_h0_2d["price"] == 70.0
    assert opt_h0_2d["price_unit"] == "week"
    assert opt_h0_2d["daily_rate_inr_q"] == 10.0
    assert opt_h0_2d["duration_days"] == 2
    assert opt_h0_2d["total_batch_price"] == 400.0

    # Same batch, 7 days -> ₹1,400.0
    opts_7d = client.get("/api/storage/options?crop=onion&quantity_q=20&duration_days=7", headers=h_f).json()
    opt_h0_7d = next(o for o in opts_7d if o["hub_id"] == hub_id)
    assert opt_h0_7d["total_batch_price"] == 1400.0

    # Case B: ₹98/week/q (₹14/q/day), 9q, 2 days vs 7 days -> ₹252.0 vs ₹882.0
    tom_2d = next(
        o for o in client.get("/api/storage/options?crop=tomato&quantity_q=9&duration_days=2", headers=h_f).json()
        if o["hub_id"] == hub_id
    )
    assert tom_2d["total_batch_price"] == 252.0
    tom_7d = next(
        o for o in client.get("/api/storage/options?crop=tomato&quantity_q=9&duration_days=7", headers=h_f).json()
        if o["hub_id"] == hub_id
    )
    assert tom_7d["total_batch_price"] == 882.0

    # Case C: Monthly rate ₹300/month/q (₹10/q/day), 10q, 6 days -> ₹600.0
    pot_6d = next(
        o for o in client.get("/api/storage/options?crop=potato&quantity_q=10&duration_days=6", headers=h_f).json()
        if o["hub_id"] == hub_id
    )
    assert pot_6d["price_unit"] == "month"
    assert pot_6d["daily_rate_inr_q"] == 10.0
    assert pot_6d["total_batch_price"] == 600.0


# ---------------------------------------------------------------------------
# TASK 3 (SZ-12): Unified Storage Capacity & Concurrent Booking Protection
# ---------------------------------------------------------------------------

def test_wave1_task3_storage_capacity_lifecycle_and_concurrency():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")
    h_f2 = _login("sunita@shelfzero.in", "farmer123")
    h_st = _login("storage@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    ch_id = "CHM-LSG-SOL1"
    hub_id = "HUB-LSG-02"
    h0 = client.get(f"/api/storage/chambers/{ch_id}/health", headers=h_st).json()
    base_res = h0["reserved_q"]
    base_occ = h0["chamber"]["occupied_q"]
    base_free = h0["unreserved_free_q"]
    assert abs((h0["chamber"]["capacity_q"] - base_occ - base_res) - base_free) < 0.01
    ch_crop = "tomato"

    # Partial booking (4q of a 10q lot, compatible with CHM-LSG-SOL1) must reserve 4q and upon RECEIVED_IN_STORAGE occupy ONLY 4q (not 10q!)
    lot1 = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", crop=ch_crop, quantity_q=10.0)
    r_bk = client.post(
        "/api/storage/bookings",
        headers=h_f1,
        json={"lot_id": lot1["lot_id"], "chamber_id": ch_id, "requested_qty_q": 4.0, "duration_days": 5},
    )
    assert r_bk.status_code == 201, r_bk.text
    bk_id = r_bk.json()["booking_id"]

    h1 = client.get(f"/api/storage/chambers/{ch_id}/health", headers=h_st).json()
    assert abs(h1["reserved_q"] - (base_res + 4.0)) < 0.01
    assert abs(h1["unreserved_free_q"] - (base_free - 4.0)) < 0.01
    assert abs(ws.get_reserved_qty_for_chamber(ch_id) - h1["reserved_q"]) < 0.01

    # Storage options agrees identically on free_q
    opts = client.get(f"/api/storage/options?crop={ch_crop}&quantity_q=4&duration_days=5", headers=h_f1).json()
    opt_ch = next(o for o in opts if o["chamber_id"] == ch_id)
    assert abs(opt_ch["free_q"] - h1["unreserved_free_q"]) < 0.01

    # Check-in: reserve -> active occupied (4.0q occupied delta, NOT 10.0q!)
    assert client.patch(f"/api/storage/bookings/{bk_id}", headers=h_st, json={"status": "APPROVED"}).status_code == 200
    assert client.patch(f"/api/storage/bookings/{bk_id}", headers=h_st, json={"status": "RECEIVED_IN_STORAGE"}).status_code == 200
    h2 = client.get(f"/api/storage/chambers/{ch_id}/health", headers=h_st).json()
    assert abs(h2["reserved_q"] - base_res) < 0.01
    assert abs(h2["chamber"]["occupied_q"] - (base_occ + 4.0)) < 0.01

    # Checkout -> frees occupied_q; duplicate post-release transition is rejected (409)
    assert client.patch(f"/api/storage/bookings/{bk_id}", headers=h_st, json={"status": "RELEASED"}).status_code == 200
    h3 = client.get(f"/api/storage/chambers/{ch_id}/health", headers=h_st).json()
    assert abs(h3["chamber"]["occupied_q"] - base_occ) < 0.01
    assert abs(h3["unreserved_free_q"] - base_free) < 0.01
    assert client.patch(f"/api/storage/bookings/{bk_id}", headers=h_st, json={"status": "CANCELLED"}).status_code == 409

    # Booking + Cancellation restores capacity cleanly
    lot2 = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", crop=ch_crop, quantity_q=5.0)
    bk2 = client.post(
        "/api/storage/bookings",
        headers=h_f1,
        json={"lot_id": lot2["lot_id"], "chamber_id": ch_id, "requested_qty_q": 5.0, "duration_days": 3},
    ).json()["booking_id"]
    assert client.patch(f"/api/storage/bookings/{bk2}", headers=h_op, json={"status": "CANCELLED"}).status_code == 200
    h4 = client.get(f"/api/storage/chambers/{ch_id}/health", headers=h_st).json()
    assert abs(h4["unreserved_free_q"] - base_free) < 0.01

    # Concurrent reservations cannot exceed chamber remaining capacity (e.g. CHM-PMP-ZECC1 has 25q capacity)
    zecc_id = "CHM-PMP-ZECC1"
    hz = client.get(f"/api/storage/chambers/{zecc_id}/health", headers=h_st).json()
    zecc_free = hz["unreserved_free_q"]
    # Create 4 lots each requesting > 50% of remaining capacity in parallel
    half_plus = round(zecc_free * 0.6, 1)
    conc_lots = [
        _create_lot(h_f2, "FRM-1002", "Sunita Deshmukh", crop="potato", quantity_q=half_plus)
        for _ in range(4)
    ]

    def _try_book(lid: str) -> int:
        res = client.post(
            "/api/storage/bookings",
            headers=h_f2,
            json={"lot_id": lid, "chamber_id": zecc_id, "requested_qty_q": half_plus, "duration_days": 4},
        )
        return res.status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        codes = list(pool.map(_try_book, [l["lot_id"] for l in conc_lots]))

    assert codes.count(201) == 1
    assert codes.count(409) == 3
    hz_after = client.get(f"/api/storage/chambers/{zecc_id}/health", headers=h_st).json()
    assert hz_after["reserved_q"] + hz_after["chamber"]["occupied_q"] <= hz_after["chamber"]["capacity_q"] + 1e-6


# ---------------------------------------------------------------------------
# TASK 4 (SZ-07): Buyer Consignment Procurement Eligibility & Anti-Duplicate
# ---------------------------------------------------------------------------

def test_wave1_task4_consignment_procurement_eligibility():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_b1 = _login("buyer@shelfzero.in", "provider123")
    h_b2 = _login("buyer2@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    l1 = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=8.0)
    l2 = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="onion", quantity_q=8.0)

    farmer_says_yes(client, h_agg, h_f, l1["lot_id"], 8.0)
    farmer_says_yes(client, h_agg, h_f, l2["lot_id"], 8.0)
    c_open = client.post(
        "/api/consignments",
        headers=h_agg,
        json={"allocations": [{"lot_id": l1["lot_id"], "allocated_qty_q": 8.0}], "destination_id": "APMC-PUNE"},
    ).json()
    cid_open = c_open["consignment_id"]

    c_cancel = client.post(
        "/api/consignments",
        headers=h_agg,
        json={"allocations": [{"lot_id": l2["lot_id"], "allocated_qty_q": 8.0}], "destination_id": "APMC-MUM"},
    ).json()
    cid_cancel = c_cancel["consignment_id"]
    ws.update_consignment_status(cid_cancel, "CANCELLED")

    # 1. Open READY_FOR_BUYER appears in buyer feed & available_only; CANCELLED does not
    avail_feed = client.get("/api/consignments?available_only=true", headers=h_b1).json()
    avail_ids = {c["consignment_id"] for c in avail_feed}
    assert cid_open in avail_ids
    assert cid_cancel not in avail_ids
    assert client.post(
        f"/api/consignments/{cid_cancel}/buyer-orders",
        headers=h_b1,
        json={"buyer_id": "BUY-HOT-01", "agreed_rate_inr_q": 2200.0},
    ).status_code == 409

    # 2. Buyer 1 bids full 8q -> consignment becomes fully committed (remaining_qty_q == 0); Buyer 2 blocked cleanly (409)
    o1 = client.post(
        f"/api/consignments/{cid_open}/buyer-orders",
        headers=h_b1,
        json={"buyer_id": "BUY-HOT-01", "agreed_rate_inr_q": 2600.0, "agreed_qty_q": 8.0},
    )
    assert o1.status_code == 201
    oid = o1.json()["order_id"]

    # Buyer 2 feed no longer lists cid_open & backend rejects duplicate/over-allocated bid
    b2_feed_ids = {c["consignment_id"] for c in client.get("/api/consignments", headers=h_b2).json()}
    assert cid_open not in b2_feed_ids
    dup_bid = client.post(
        f"/api/consignments/{cid_open}/buyer-orders",
        headers=h_b2,
        json={"buyer_id": "BUY-T2-01", "agreed_rate_inr_q": 2700.0, "agreed_qty_q": 4.0},
    )
    assert dup_bid.status_code == 409

    # 3. Complete flow -> DELIVERED -> SETTLED -> never appears as available and rejects bids
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_agg, json={"status": "ACCEPTED"}).status_code == 200
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_b1, json={"status": "COMPLETED", "received_qty_q": 8.0}).status_code == 200
    assert cid_open not in {c["consignment_id"] for c in client.get("/api/consignments", headers=h_b1).json()}
    assert client.post(
        f"/api/consignments/{cid_open}/buyer-orders",
        headers=h_b1,
        json={"buyer_id": "BUY-HOT-01", "agreed_rate_inr_q": 2600.0},
    ).status_code == 409

    stl = client.post(
        "/api/settlements",
        headers=h_agg,
        json={"consignment_id": cid_open, "order_id": oid, "aggregator_commission_pct": 4.0},
    ).json()
    client.post(
        f"/api/settlements/{stl['settlement_id']}/payments",
        headers=h_agg,
        json={"amount_inr": stl["net_distributable_inr"], "method": "UPI", "reference": "UTR-W1-07"},
    )
    con_after = client.get(f"/api/consignments/{cid_open}", headers=h_agg).json()
    assert con_after["status"] == "SETTLED"
    assert con_after["procurement_eligible"] is False
    assert cid_open not in {c["consignment_id"] for c in client.get("/api/consignments?available_only=true", headers=h_b1).json()}


# ---------------------------------------------------------------------------
# TASK 5 (SZ-08): Market Matcher Zero / Missing / Reserved / Partial Inventory
# ---------------------------------------------------------------------------

def test_wave1_task5_market_matcher_zero_missing_and_partial_inventory():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_b1 = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    client.post(
        "/api/buyer/demands",
        headers=h_b1,
        json={"crop": "tomato", "grade": "A", "qty_q": 10.0, "max_price_inr_q": 2900.0, "destination_id": "APMC-PUNE"},
    )

    # 1. Available 10q lot -> matches 10q cleanly
    lot_full = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=10.0)
    rep_full = client.get(f"/api/matching/lots/{lot_full['lot_id']}", headers=h_f).json()
    assert rep_full["available_qty_q"] == 10.0
    assert rep_full["inventory_status"] == "AVAILABLE"
    assert any(m["feasible"] and m["matched_qty_q"] == 10.0 for m in rep_full["matches"])

    # 2. Partial reservation (6q reserved out of 10q -> 4q available preserved)
    client.post(
        "/api/collection-requests",
        headers=h_f,
        json={"lot_id": lot_full["lot_id"], "requested_qty_q": 6.0, "destination_id": "APMC-PUNE"},
    )
    rep_partial = client.get(f"/api/matching/lots/{lot_full['lot_id']}", headers=h_f).json()
    assert rep_partial["available_qty_q"] == 4.0
    assert rep_partial["total_lot_qty_q"] == 10.0
    assert rep_partial["inventory_status"] == "PARTIAL_AVAILABLE"
    feasible_matches = [m for m in rep_partial["matches"] if m["feasible"]]
    assert len(feasible_matches) > 0
    assert all(m["matched_qty_q"] <= 4.0 + 1e-6 for m in feasible_matches)

    # 3. Fully reserved / allocated -> 0q available: NEVER substitute 10q, all feasible == False
    farmer_says_yes(client, h_agg, h_f, lot_full["lot_id"], 4.0)
    client.post(
        "/api/consignments",
        headers=h_agg,
        json={"allocations": [{"lot_id": lot_full["lot_id"], "allocated_qty_q": 4.0}], "destination_id": "APMC-PUNE"},
    )
    rep_zero = client.get(f"/api/matching/lots/{lot_full['lot_id']}", headers=h_f).json()
    assert rep_zero["available_qty_q"] == 0.0
    assert rep_zero["inventory_status"] == "FULLY_RESERVED" or rep_zero["inventory_status"] == "FULLY_ALLOCATED"
    assert all(m["matched_qty_q"] == 0.0 for m in rep_zero["matches"])
    assert all(m["feasible"] is False for m in rep_zero["matches"])
    assert all(m["can_confirm_offer"] is False for m in rep_zero["matches"])
    assert rep_zero["sell_now_vs_store"]["best_sell_now"] is None
    assert rep_zero["sell_now_vs_store"]["recommended_strategy"] == "UNAVAILABLE_NO_STOCK"

    # 4. Zero available explicitly via spoilage adjustment
    lot_sold = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=5.0)
    inv.adjust_inventory_lot(lot_id=lot_sold["lot_id"], adjustment_type="spoilage_loss", qty_q=5.0, reason="Heat loss test", actor_id="OPR-1", actor_role="operator")
    rep_dep = client.get(f"/api/matching/lots/{lot_sold['lot_id']}", headers=h_f).json()
    assert rep_dep["available_qty_q"] == 0.0
    assert rep_dep["inventory_status"] == "DEPLETED"
    assert all(m["feasible"] is False and m["matched_qty_q"] == 0.0 for m in rep_dep["matches"])

    # 5. Missing inventory ledger row distinguished honestly from zero inventory
    lot_missing = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=7.0)
    with inv._connect() as conn:
        conn.execute("DELETE FROM inventory_movements WHERE lot_id = ?", (lot_missing["lot_id"],))
        conn.execute("DELETE FROM inventory_lots WHERE lot_id = ?", (lot_missing["lot_id"],))
    rep_missing = client.get(f"/api/matching/lots/{lot_missing['lot_id']}", headers=h_f).json()
    assert rep_missing["has_inventory_record"] is False
    assert rep_missing["inventory_status"] == "MISSING_INVENTORY_RECORD"
    assert rep_missing["available_qty_q"] == 0.0
    assert all(m["feasible"] is False and m["matched_qty_q"] == 0.0 for m in rep_missing["matches"])

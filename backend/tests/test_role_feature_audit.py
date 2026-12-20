"""Regression tests for bugs found in the all-roles feature audit (demo network)."""
from __future__ import annotations

import pytest
from farmer_yes import from_now
from fastapi.testclient import TestClient

from main import app

client = TestClient(app, raise_server_exceptions=False)
ORGS = {
    "F1": ("farmer", "FRM-DEMO-01"), "F2": ("farmer", "FRM-DEMO-02"),
    "A1": ("aggregator", "AGG-DEMO-01"), "A2": ("aggregator", "AGG-DEMO-02"),
    "B1": ("buyer", "BUY-DEMO-01"), "B2": ("buyer", "BUY-DEMO-02"),
    "S2": ("storage", "HUB-DEMO-02"), "T1": ("transport", "TRN-DEMO-01"), "O": ("operator", "OPR-DEMO-01"),
}


@pytest.fixture()
def call(monkeypatch):
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "1")
    tokens = {}

    def _call(who, method, path, body=None):
        if who not in tokens:
            role, org = ORGS[who]
            tokens[who] = client.post("/api/auth/demo-session", json={"role": role, "org_id": org}).json()["access_token"]
        r = client.request(method, path, json=body, headers={"Authorization": f"Bearer {tokens[who]}"})
        return r.status_code, (r.json() if r.headers.get("content-type", "").startswith("application/json") else r.text)

    return _call


def _lot(call, qty=10.0):
    st, lot = call("F1", "POST", "/api/lots", {"farmer_name": "x", "crop": "tomato", "quantity_q": qty})
    assert st in (200, 201), lot
    return lot["lot_id"]


def _stock(call, lot_id):
    return call("O", "GET", f"/api/inventory/lots/{lot_id}")[1]["inventory"]


def _consignment(call, qty=10.0):
    lot = _lot(call, qty)
    st, ask = call("A1", "POST", "/api/collection-requests", {"lot_id": lot, "requested_qty_q": qty})
    assert st == 201 and ask["status"] == "OFFERED", ask
    assert call("F1", "POST", f"/api/lots/{lot}/parts/pickup:{ask['request_id']}/answer", {"yes": True})[0] == 200
    st, con = call("A1", "POST", "/api/consignments", {
        "allocations": [{"lot_id": lot, "allocated_qty_q": qty}], "destination_id": "APMC-PUNE"})
    assert st == 201, con
    return lot, con["consignment_id"]


def _order(call, who, cid, qty=None, rate=2000):
    body = {"buyer_id": ORGS[who][1], "agreed_rate_inr_q": rate}
    if qty:
        body["agreed_qty_q"] = qty
    return call(who, "POST", f"/api/consignments/{cid}/buyer-orders", body)


def test_journey_opens_for_every_lot(call):
    for lot in call("O", "GET", "/api/lots")[1]:
        st, body = call("O", "GET", f"/api/lots/{lot['lot_id']}/journey")
        assert st == 200, (lot["lot_id"], body)


def test_partial_order_keeps_unsold_stock_and_rest_can_be_sold(call):
    lot, cid = _consignment(call)
    st, o1 = _order(call, "B1", cid, 4)
    assert st == 201
    assert call("A1", "PATCH", f"/api/buyer-orders/{o1['order_id']}", {"status": "ACCEPTED"})[0] == 200
    assert call("B1", "PATCH", f"/api/buyer-orders/{o1['order_id']}", {"status": "COMPLETED", "received_qty_q": 4})[0] == 200
    inv = _stock(call, lot)
    assert (inv["sold_qty_q"], inv["allocated_qty_q"], inv["spoilage_loss_q"]) == (4, 6, 0)

    st, o2 = _order(call, "B2", cid, 6)
    assert st == 201, o2
    assert call("A1", "PATCH", f"/api/buyer-orders/{o2['order_id']}", {"status": "ACCEPTED"})[0] == 200
    assert call("B2", "PATCH", f"/api/buyer-orders/{o2['order_id']}", {"status": "COMPLETED", "received_qty_q": 5})[0] == 200
    inv = _stock(call, lot)
    assert (inv["sold_qty_q"], inv["allocated_qty_q"], inv["spoilage_loss_q"]) == (9, 0, 1)
    assert call("A1", "GET", f"/api/consignments/{cid}")[1]["status"] == "DELIVERED"


def test_rejected_offer_frees_consignment_for_other_buyers(call):
    _, cid = _consignment(call)
    oid = _order(call, "B1", cid)[1]["order_id"]
    assert _order(call, "B2", cid)[0] in (403, 409)
    assert call("A1", "PATCH", f"/api/buyer-orders/{oid}", {"status": "REJECTED"})[0] == 200
    assert _order(call, "B2", cid)[0] == 201


def test_bad_values_are_refused(call):
    _, cid = _consignment(call)
    assert _order(call, "B1", cid, 3, rate=-5)[0] == 422
    assert call("B1", "POST", "/api/buyer/demands", {"crop": "mango", "qty_q": 5, "max_price_inr_q": 1})[0] == 422
    assert call("B1", "POST", "/api/buyer/demands", {"crop": "onion", "qty_q": 5, "max_price_inr_q": 1, "destination_id": "NOPE"})[0] == 422
    assert call("T1", "POST", "/api/transport/vehicles", {"name": "v", "capacity_q": -5, "driver_name": "d"})[0] == 422
    assert call("F1", "POST", "/api/lots", {"farmer_name": "x", "crop": "tomato", "quantity_q": 1e9})[0] == 422


def test_settlement_needs_matching_order(call):
    _, cid = _consignment(call)
    oid = _order(call, "B1", cid)[1]["order_id"]
    call("A1", "PATCH", f"/api/buyer-orders/{oid}", {"status": "ACCEPTED"})
    assert call("O", "POST", "/api/settlements", {"consignment_id": "CON-DEMO-02", "order_id": oid})[0] == 400
    assert call("A1", "POST", "/api/settlements", {"consignment_id": cid, "order_id": oid})[0] == 201


def test_collection_belongs_to_one_aggregator_and_moves_forward_only(call):
    lot = _lot(call)
    st, rec = call("F1", "POST", "/api/collection-requests", {"lot_id": lot})
    assert st == 201 and rec["aggregator_id"] == "AGG-DEMO-01"
    path = f"/api/collection-requests/{rec['request_id']}"
    assert call("A2", "PATCH", path, {"status": "ACCEPTED"})[0] == 403
    assert rec["request_id"] not in [r["request_id"] for r in call("A2", "GET", "/api/collection-requests")[1]]
    assert call("A1", "PATCH", path, {"status": "ACCEPTED"})[0] == 200
    assert call("A1", "PATCH", path, {"status": "COLLECTED"})[0] == 200
    for bad in ("REQUESTED", "REJECTED"):
        assert call("A1", "PATCH", path, {"status": bad, "reason": "x"})[0] == 409


def test_accepted_collection_can_be_rejected_and_stock_returns(call):
    lot = _lot(call)
    rid = call("F1", "POST", "/api/collection-requests", {"lot_id": lot})[1]["request_id"]
    call("A1", "PATCH", f"/api/collection-requests/{rid}", {"status": "ACCEPTED"})
    assert call("A1", "PATCH", f"/api/collection-requests/{rid}", {"status": "REJECTED", "reason": "full"})[0] == 200
    assert _stock(call, lot)["available_qty_q"] == 10


def _trip(call, qty=5.0):
    lot = _lot(call, qty)
    veh = call("T1", "POST", "/api/transport/vehicles", {"name": "Test van", "capacity_q": 20, "driver_name": "D"})[1]["vehicle_id"]
    st, trip = call("T1", "POST", "/api/transport/trips", {"vehicle_id": veh, "lot_ids": [lot]})
    assert st == 201, trip
    return lot, veh, trip["trip_id"]


@pytest.mark.parametrize("path", [("DELAYED", "CANCELLED"), ("FAILED_DELIVERY", "RETURNED"), ("DELAYED", "FAILED_DELIVERY", "RETURNED")])
def test_stock_returns_after_failed_trip(call, path):
    lot, _, tid = _trip(call)
    for s in ("PICKUP_STARTED", "PICKED_UP", *path):
        assert call("T1", "PATCH", f"/api/transport/trips/{tid}", {"status": s})[0] == 200
    inv = _stock(call, lot)
    assert (inv["available_qty_q"], inv["dispatched_qty_q"]) == (5, 0)


def test_vehicle_single_trip_and_delivery_quantity_limits(call):
    _, veh, tid = _trip(call)
    assert call("T1", "POST", "/api/transport/trips", {"vehicle_id": veh, "lot_ids": [_lot(call, 2)]})[0] == 409
    for s in ("PICKUP_STARTED", "PICKED_UP", "IN_TRANSIT"):
        call("T1", "PATCH", f"/api/transport/trips/{tid}", {"status": s})
    for qty in (-3, 50):
        assert call("T1", "PATCH", f"/api/transport/trips/{tid}", {"status": "DELIVERED", "received_qty_q": qty})[0] == 400
    assert call("T1", "PATCH", f"/api/transport/trips/{tid}", {"status": "DELIVERED", "received_qty_q": 5})[0] == 200


def test_other_orgs_cannot_change_stock(call):
    lot = _lot(call)
    body = {"adjustment_type": "spoilage_loss", "qty_q": 1, "reason": "test"}
    for who in ("A2", "S2"):
        assert call(who, "POST", f"/api/inventory/lots/{lot}/adjust", body)[0] == 403
    assert call("A2", "POST", f"/api/lots/{lot}/split", {"split_qty_q": 1})[0] == 403
    rid = call("F1", "POST", "/api/collection-requests", {"lot_id": lot, "requested_qty_q": 5})[1]["request_id"]
    assert rid and call("A1", "POST", f"/api/inventory/lots/{lot}/adjust", body)[0] == 200


def test_private_data_stays_private(call):
    assert call("B2", "GET", "/api/governance/consents")[1]["passport_consents"] == []
    assert call("F2", "GET", "/api/entities/consignment/CON-DEMO-01/events")[0] == 403


def test_shared_truck_booking_steps(call):
    st, trip = call("T1", "POST", "/api/trips", {
        "owner_id": "TRN-DEMO-01", "origin_village": "Niphad", "destination_id": "APMC-PUNE",
        "departure_ts": from_now(), "arrival_ts": from_now(hours=6), "capacity_q": 20,
        "price_inr_per_q": 100, "price_inr_per_crate": 20, "trip_mode": "Shared", "driver_name": "D", "driver_phone": "9000000000"})
    assert st in (200, 201), trip
    st, bkg = call("F1", "POST", "/api/bookings/transport", {"lot_id": _lot(call, 8), "provider_id": trip["trip_id"]})
    assert st in (200, 201), bkg
    path = f"/api/bookings/{bkg['booking_id']}/status"
    assert call("T1", "PATCH", path, {"status": "DELIVERED"})[0] in (400, 409)
    assert call("T1", "PATCH", f"/api/trips/{trip['trip_id']}", {"capacity_q": 2})[0] == 409
    for s in ("BOOKED", "IN_TRANSIT", "DELIVERED"):
        st, body = call("T1", "PATCH", path, {"status": s})
        assert st == 200 and body["status"] == s


def test_sold_lot_cannot_be_dispatched(call):
    assert call("O", "POST", "/api/dispatch/pool", {"lot_ids": ["LOT-DEMO-101"], "apply": True})[0] == 409
    assert call("O", "POST", "/api/dispatch/pool", {"lot_ids": ["NOPE"], "apply": True})[0] == 404


def test_voice_search_only_lists_hubs_when_relevant(call):
    assert call("F1", "POST", "/api/ml/voice/search", {"query": "sell my tomato"})[1]["results"]["hubs"] == []
    assert call("F1", "POST", "/api/ml/voice/search", {"query": "cold storage"})[1]["results"]["hubs"]
    routes = call("F1", "POST", "/api/ml/voice/search", {"query": "टमाटर बेचना है"})[1]["suggested_routes"]
    assert routes[0]["route"] == "/matching"

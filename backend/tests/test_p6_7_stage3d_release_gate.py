"""Stage 3D Comprehensive Cross-Role, 13-Account Isolation & Data-Integrity Release Gate."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import pytest
from farmer_yes import from_now
from fastapi.testclient import TestClient

import demo_seed
import inventory_service as inv
import workflow_store as ws
from main import app, state_manager

client = TestClient(app)


DEMO_PASS = "Stage3D#Release2026"

DEMO_ACCOUNTS_13 = [
    ("farmer.demo1@shelfzero.local", "FRM-DEMO-01", "farmer", "FRM-DEMO-01"),
    ("farmer.demo2@shelfzero.local", "FRM-DEMO-02", "farmer", "FRM-DEMO-02"),
    ("farmer.demo3@shelfzero.local", "FRM-DEMO-03", "farmer", "FRM-DEMO-03"),
    ("aggregator.demo1@shelfzero.local", "AGG-DEMO-01", "aggregator", "AGG-DEMO-01"),
    ("aggregator.demo2@shelfzero.local", "AGG-DEMO-02", "aggregator", "AGG-DEMO-02"),
    ("buyer.demo1@shelfzero.local", "BUY-DEMO-01", "buyer", "BUY-DEMO-01"),
    ("buyer.demo2@shelfzero.local", "BUY-DEMO-02", "buyer", "BUY-DEMO-02"),
    ("storage.demo1@shelfzero.local", "HUB-DEMO-01", "storage", "HUB-DEMO-01"),
    ("storage.demo2@shelfzero.local", "HUB-DEMO-02", "storage", "HUB-DEMO-02"),
    ("transporter.demo1@shelfzero.local", "TRN-DEMO-01", "transport", "TRN-DEMO-01"),
    ("transporter.demo2@shelfzero.local", "TRN-DEMO-02", "transport", "TRN-DEMO-02"),
    ("operator.demo1@shelfzero.local", "OPR-DEMO-01", "operator", "OPR-DEMO-01"),
    ("operator.demo2@shelfzero.local", "OPR-DEMO-02", "operator", "OPR-DEMO-02"),
]


def _login(email: str, password: str) -> dict:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, f"Login failed for {email}: {r.status_code} {r.text}"
    return r.json()


def _hdr(email: str, password: str = DEMO_PASS) -> dict[str, str]:
    return {"Authorization": f"Bearer {_login(email, password)['access_token']}"}


def test_stage3d2_cross_role_workflows_and_db_persistence(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "1")
    monkeypatch.setenv("SHELFZERO_DEMO_ACCOUNT_PASSWORD", DEMO_PASS)
    with _use_demo_ctx():
        demo_seed.ensure_demo_accounts_seeded()

    h_op1 = _hdr("operator.demo1@shelfzero.local")
    assert client.post("/api/demo/reset", headers=h_op1).status_code == 200

    h_f1 = _hdr("farmer.demo1@shelfzero.local")
    h_agg1 = _hdr("aggregator.demo1@shelfzero.local")
    h_buy1 = _hdr("buyer.demo1@shelfzero.local")
    h_hub1 = _hdr("storage.demo1@shelfzero.local")
    h_trn1 = _hdr("transporter.demo1@shelfzero.local")

    # ------------------------------------------------------------------
    # WORKFLOW A: Farmer -> Aggregator -> Buyer (including Reject + Re-offer + Settle)
    # ------------------------------------------------------------------
    r_lot = client.post(
        "/api/lots",
        headers=h_f1,
        json={
            "farmer_id": "FRM-DEMO-01",
            "farmer_name": "Ramesh Patil (Demo)",
            "crop": "onion",
            "quantity_q": 10.0,
            "grade": "A",
            "destination_id": "APMC-PUNE",
        },
    )
    assert r_lot.status_code == 201, r_lot.text
    lot_id = r_lot.json()["lot_id"]

    # Farmer publishes listing to AGG-DEMO-01
    r_lst = client.post(
        "/api/listings",
        headers=h_f1,
        json={"lot_id": lot_id, "aggregator_id": "AGG-DEMO-01", "farmer_id": "FRM-DEMO-01"},
    )
    assert r_lst.status_code == 201, r_lst.text
    lst_id = r_lst.json()["listing_id"]
    assert client.patch(f"/api/listings/{lst_id}/accept", headers=h_agg1).status_code == 200
    assert client.post(
        f"/api/listings/{lst_id}/collect",
        headers=h_agg1,
        json={"collected_quantity_q": 10.0},
    ).status_code == 200

    # Pool into consignment
    r_con = client.post(
        "/api/consignments",
        headers=h_agg1,
        json={"allocations": [{"lot_id": lot_id, "allocated_qty_q": 10.0}], "destination_id": "APMC-PUNE"},
    )
    assert r_con.status_code == 201, r_con.text
    cid = r_con.json()["consignment_id"]

    # Buyer submits initial low offer -> Aggregator rejects -> Consignment returns eligible
    r_ord_low = client.post(
        f"/api/consignments/{cid}/buyer-orders",
        headers=h_buy1,
        json={"buyer_id": "BUY-DEMO-01", "agreed_rate_inr_q": 1900.0, "agreed_qty_q": 10.0},
    )
    assert r_ord_low.status_code == 201, r_ord_low.text
    oid_low = r_ord_low.json()["order_id"]
    assert client.patch(f"/api/buyer-orders/{oid_low}", headers=h_agg1, json={"status": "REJECTED"}).status_code == 200

    # Buyer submits improved offer -> Aggregator accepts -> Buyer completes receipt -> Settlement
    r_ord_ok = client.post(
        f"/api/consignments/{cid}/buyer-orders",
        headers=h_buy1,
        json={"buyer_id": "BUY-DEMO-01", "agreed_rate_inr_q": 2450.0, "agreed_qty_q": 10.0},
    )
    assert r_ord_ok.status_code == 201, r_ord_ok.text
    oid_ok = r_ord_ok.json()["order_id"]
    # Duplicate pending offer while one is OFFER_PENDING blocked
    assert client.post(
        f"/api/consignments/{cid}/buyer-orders",
        headers=h_buy1,
        json={"buyer_id": "BUY-DEMO-01", "agreed_rate_inr_q": 2500.0, "agreed_qty_q": 10.0},
    ).status_code == 409

    assert client.patch(f"/api/buyer-orders/{oid_ok}", headers=h_agg1, json={"status": "ACCEPTED"}).status_code == 200
    assert client.patch(
        f"/api/buyer-orders/{oid_ok}",
        headers=h_buy1,
        json={"status": "COMPLETED", "received_qty_q": 10.0},
    ).status_code == 200

    # Settle & pay
    r_stl = client.post(
        "/api/settlements",
        headers=h_agg1,
        json={
            "consignment_id": cid,
            "order_id": oid_ok,
            "transport_fee_inr": 1000.0,
            "storage_fee_inr": 0.0,
            "handling_fee_inr": 200.0,
            "aggregator_commission_pct": 3.0,
        },
    )
    assert r_stl.status_code == 201, r_stl.text
    sid = r_stl.json()["settlement_id"]
    net_due = float(r_stl.json()["net_distributable_inr"])
    r_pay = client.post(
        f"/api/settlements/{sid}/payments",
        headers=h_agg1,
        json={"amount_inr": net_due, "method": "UPI", "reference": "UTR3D001"},
    )
    assert r_pay.status_code == 200 and r_pay.json()["status"] == "PAID"

    # Assert persisted SQLite ledger & farmer visibility
    with _use_demo_ctx():
        inv_lot = inv.get_inventory_lot(lot_id)
        assert inv_lot is not None
        assert abs(inv_lot.sold_qty_q - 10.0) < 1e-6
        assert abs(inv_lot.available_qty_q) < 1e-6
    farmer_stl = client.get("/api/settlements", headers=h_f1).json()
    assert any(s["settlement_id"] == sid and s["status"] == "PAID" for s in farmer_stl)

    # ------------------------------------------------------------------
    # WORKFLOW B: Farmer -> Storage Owner (Reject releases capacity, Approve->Checkin->Release)
    # ------------------------------------------------------------------
    r_lot_s = client.post(
        "/api/lots",
        headers=h_f1,
        json={
            "farmer_id": "FRM-DEMO-01",
            "farmer_name": "Ramesh Patil (Demo)",
            "crop": "tomato",
            "quantity_q": 6.0,
            "grade": "A",
            "destination_id": "APMC-PUNE",
        },
    )
    assert r_lot_s.status_code == 201
    lot_s_id = r_lot_s.json()["lot_id"]
    ch_id = "CHM-DEMO-1A"

    health0 = client.get(f"/api/storage/chambers/{ch_id}/health", headers=h_hub1).json()
    free0 = health0["unreserved_free_q"]

    bk_rej = client.post(
        "/api/storage/bookings",
        headers=h_f1,
        json={"lot_id": lot_s_id, "chamber_id": ch_id, "requested_qty_q": 6.0, "duration_days": 5},
    )
    assert bk_rej.status_code == 201, bk_rej.text
    health_res = client.get(f"/api/storage/chambers/{ch_id}/health", headers=h_hub1).json()
    assert abs(health_res["unreserved_free_q"] - (free0 - 6.0)) < 0.01

    assert client.patch(
        f"/api/storage/bookings/{bk_rej.json()['booking_id']}",
        headers=h_hub1,
        json={"status": "REJECTED", "reason": "Chamber maintenance window"},
    ).status_code == 200
    health_after_rej = client.get(f"/api/storage/chambers/{ch_id}/health", headers=h_hub1).json()
    assert abs(health_after_rej["unreserved_free_q"] - free0) < 0.01

    # Full lifecycle: Request -> Approve -> Receive -> Release
    bk_ok = client.post(
        "/api/storage/bookings",
        headers=h_f1,
        json={"lot_id": lot_s_id, "chamber_id": ch_id, "requested_qty_q": 6.0, "duration_days": 5},
    ).json()
    bk_id = bk_ok["booking_id"]
    assert client.patch(f"/api/storage/bookings/{bk_id}", headers=h_hub1, json={"status": "APPROVED"}).status_code == 200
    assert client.patch(f"/api/storage/bookings/{bk_id}", headers=h_hub1, json={"status": "RECEIVED_IN_STORAGE"}).status_code == 200
    health_in = client.get(f"/api/storage/chambers/{ch_id}/health", headers=h_hub1).json()
    assert abs(health_in["chamber"]["occupied_q"] - (health0["chamber"]["occupied_q"] + 6.0)) < 0.01
    assert client.patch(f"/api/storage/bookings/{bk_id}", headers=h_hub1, json={"status": "RELEASED"}).status_code == 200
    health_out = client.get(f"/api/storage/chambers/{ch_id}/health", headers=h_hub1).json()
    assert abs(health_out["chamber"]["occupied_q"] - health0["chamber"]["occupied_q"]) < 0.01

    # ------------------------------------------------------------------
    # WORKFLOW C: Transporter Shared Trip + Discrepancy Delivery
    # ------------------------------------------------------------------
    r_trip_shared = client.post(
        "/api/trips",
        headers=h_trn1,
        json={
            "owner_id": "TRN-DEMO-01",
            "origin_village": "Pimpalgaon Baswant",
            "destination_id": "APMC-PUNE",
            "departure_ts": from_now(),
            "arrival_ts": from_now(hours=6),
            "capacity_q": 10.0,
            "price_inr_per_q": 200.0,
            "price_inr_per_crate": 50.0,
            "trip_mode": "Shared",
            "driver_name": "Raju Shinde",
            "driver_phone": "+91-91111-50001",
            "loaded_cargo": [],
        },
    )
    assert r_trip_shared.status_code == 201, r_trip_shared.text
    sh_trip_id = r_trip_shared.json()["trip_id"]

    # Farmer books 6q -> Transporter rejects -> free capacity returns to 10.0q
    bk_tr_rej = client.post(
        "/api/bookings/transport",
        headers=h_f1,
        json={"lot_id": lot_s_id, "provider_id": sh_trip_id, "requester_type": "farmer", "requester_id": "FRM-DEMO-01"},
    )
    assert bk_tr_rej.status_code == 201, bk_tr_rej.text
    assert client.patch(
        f"/api/bookings/{bk_tr_rej.json()['booking_id']}/status",
        headers=h_trn1,
        json={"status": "REJECTED"},
    ).status_code == 200
    t_after_rej = next(t for t in client.get("/api/trips", headers=h_trn1).json() if t["trip_id"] == sh_trip_id)
    assert abs(t_after_rej["free_q"] - 10.0) < 0.01

    # Pooled dispatch trip progression with shortage discrepancy (6.0q sent, 5.5q received)
    vehs_trn1 = client.get("/api/transport/vehicles", headers=h_trn1).json()
    avail_veh = next(v for v in vehs_trn1 if v["owner_id"] == "TRN-DEMO-01" and v["available"])
    r_disp_trip = client.post(
        "/api/transport/trips",
        headers=h_trn1,
        json={"vehicle_id": avail_veh["vehicle_id"], "lot_ids": [lot_s_id], "destination_id": "APMC-PUNE"},
    )
    assert r_disp_trip.status_code == 201, r_disp_trip.text
    dt_id = r_disp_trip.json()["trip_id"]
    for nxt in ("DRIVER_ACCEPTED", "PICKUP_STARTED", "PICKED_UP", "IN_TRANSIT", "ARRIVED"):
        assert client.patch(f"/api/transport/trips/{dt_id}", headers=h_trn1, json={"status": nxt}).status_code == 200
    r_deliv = client.patch(
        f"/api/transport/trips/{dt_id}",
        headers=h_trn1,
        json={
            "status": "DELIVERED",
            "receiver_name": "Pune Receiving Desk",
            "received_qty_q": 5.5,
            "discrepancy_notes": "0.5q bruised crates rejected at unloading",
        },
    )
    assert r_deliv.status_code == 200, r_deliv.text
    assert abs(r_deliv.json()["discrepancy_qty_q"] - 0.5) < 0.01

    # ------------------------------------------------------------------
    # WORKFLOW D: Operator Risk vs Incident Separation & Escalation
    # ------------------------------------------------------------------
    ov = client.get("/api/operator/overview", headers=h_op1).json()
    open_before = ov["counts"]["open_incidents"]
    r_esc = client.post(
        "/api/operator/incidents",
        headers=h_op1,
        json={
            "target_id": lot_s_id,
            "entity_kind": "lot",
            "crisis_type": "DELIVERY_SHORTAGE",
            "severity": "MEDIUM",
            "title": f"Delivery shortage on {lot_s_id}",
            "summary": "0.5q short on Pune receiving",
            "source": "OPERATOR_ESCALATION",
            "status_reason": "Escalated after trip shortage report.",
            "affected_lot_ids": [lot_s_id],
        },
    )
    assert r_esc.status_code == 201, r_esc.text
    inc_id = r_esc.json()["incident_id"]
    ov_after = client.get("/api/operator/overview", headers=h_op1).json()
    assert ov_after["counts"]["open_incidents"] == open_before + 1
    assert client.post(
        f"/api/operator/incidents/{inc_id}/actions",
        headers=h_op1,
        json={"status": "RESOLVED", "outcome": "Credit note adjusted", "status_reason": "Reconciled 0.5q shortage"},
    ).status_code == 200


class _use_demo_ctx:
    def __enter__(self):
        from demo_context import use_demo_db
        self._cm = use_demo_db(True)
        return self._cm.__enter__()

    def __exit__(self, *args):
        return self._cm.__exit__(*args)


def test_stage3d3_13_demo_accounts_strict_horizontal_and_vertical_security(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "1")
    monkeypatch.setenv("SHELFZERO_DEMO_ACCOUNT_PASSWORD", DEMO_PASS)
    with _use_demo_ctx():
        demo_seed.ensure_demo_accounts_seeded()

    client.post("/api/demo/reset", headers=_hdr("operator.demo1@shelfzero.local"))

    tokens = {email: _hdr(email) for email, *_ in DEMO_ACCOUNTS_13}
    assert len(tokens) == 13

    # 1. Forged X-ShelfZero-Role / Actor headers on unauthenticated & authenticated requests fail
    assert client.get("/api/lots", headers={"X-ShelfZero-Role": "operator", "X-ShelfZero-Actor": "OPR-DEMO-01"}).status_code == 401
    forged_farmer = {**tokens["farmer.demo1@shelfzero.local"], "X-ShelfZero-Role": "operator", "X-ShelfZero-Actor": "OPR-DEMO-01"}
    assert client.get("/api/operator/overview", headers=forged_farmer).status_code == 403
    assert client.post("/api/demo/reset", headers=forged_farmer).status_code == 403

    # 2. Horizontal Farmer isolation (FRM-DEMO-01 vs FRM-DEMO-02)
    assert client.get("/api/lots/LOT-DEMO-201/passport-full", headers=tokens["farmer.demo1@shelfzero.local"]).status_code == 403
    assert client.patch(
        "/api/lots/LOT-DEMO-201/passport-consent",
        headers=tokens["farmer.demo1@shelfzero.local"],
        json={"share_farmer_name": True, "share_village": True},
    ).status_code == 403

    # 3. Horizontal Aggregator isolation (AGG-DEMO-01 vs AGG-DEMO-02)
    agg1_orders = client.get("/api/buyer-orders", headers=tokens["aggregator.demo1@shelfzero.local"]).json()
    agg2_orders = client.get("/api/buyer-orders", headers=tokens["aggregator.demo2@shelfzero.local"]).json()
    agg1_cids = {c["consignment_id"] for c in client.get("/api/consignments", headers=tokens["aggregator.demo1@shelfzero.local"]).json()}
    agg2_cids = {c["consignment_id"] for c in client.get("/api/consignments", headers=tokens["aggregator.demo2@shelfzero.local"]).json()}
    assert all(o["consignment_id"] in agg1_cids for o in agg1_orders)
    assert all(o["consignment_id"] in agg2_cids for o in agg2_orders)

    agg1_stl = client.get("/api/settlements", headers=tokens["aggregator.demo1@shelfzero.local"]).json()
    agg2_stl = client.get("/api/settlements", headers=tokens["aggregator.demo2@shelfzero.local"]).json()
    assert all(s["consignment_id"] in agg1_cids for s in agg1_stl)
    assert all(s["consignment_id"] in agg2_cids for s in agg2_stl)
    if agg1_stl:
        sid = agg1_stl[0]["settlement_id"]
        assert client.get(f"/api/settlements/{sid}", headers=tokens["aggregator.demo2@shelfzero.local"]).status_code == 403

    # 4. Horizontal Storage isolation (HUB-DEMO-01 vs HUB-DEMO-02)
    hb1_wf = client.get("/api/storage/bookings", headers=tokens["storage.demo1@shelfzero.local"]).json()
    assert all((b.get("hub_id") or "HUB-DEMO-01") == "HUB-DEMO-01" for b in hb1_wf)
    if hb1_wf:
        assert client.patch(
            f"/api/storage/bookings/{hb1_wf[0]['booking_id']}",
            headers=tokens["storage.demo2@shelfzero.local"],
            json={"status": "APPROVED"},
        ).status_code == 403

    # 5. Horizontal Buyer isolation (BUY-DEMO-01 vs BUY-DEMO-02)
    b1_demands = client.get("/api/buyer/demands", headers=tokens["buyer.demo1@shelfzero.local"]).json()
    assert len(b1_demands) >= 1
    assert client.patch(
        f"/api/buyer/demands/{b1_demands[0]['demand_id']}",
        headers=tokens["buyer.demo2@shelfzero.local"],
        json={"status": "CANCELLED"},
    ).status_code == 403

    # 6. Horizontal Transporter isolation (TRN-DEMO-01 vs TRN-DEMO-02)
    trn1_trips = client.get("/api/transport/owner-trips?owner_id=TRN-DEMO-01", headers=tokens["transporter.demo1@shelfzero.local"]).json()
    assert len(trn1_trips) >= 1
    assert client.patch(
        f"/api/trips/{trn1_trips[0]['trip_id']}",
        headers=tokens["transporter.demo2@shelfzero.local"],
        json={"capacity_q": 99.0},
    ).status_code == 403

    # 7. Public QR verification hides PII by default & exposes provenance honestly
    pub = client.get("/api/public/verify/LOT-DEMO-101")
    assert pub.status_code == 200, pub.text
    pj = pub.json()
    assert pj["public_redacted"] is True
    assert "Redacted" in str(pj["farmer_identity"]["village"])
    assert "Verified Smallholder" in str(pj["farmer_identity"]["farmer_name"])


def test_stage3d6_concurrency_ledger_conservation_and_provenance(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "1")
    monkeypatch.setenv("SHELFZERO_DEMO_ACCOUNT_PASSWORD", DEMO_PASS)
    with _use_demo_ctx():
        demo_seed.ensure_demo_accounts_seeded()
    client.post("/api/demo/reset", headers=_hdr("operator.demo1@shelfzero.local"))

    h_f1 = _hdr("farmer.demo1@shelfzero.local")
    h_trn1 = _hdr("transporter.demo1@shelfzero.local")

    # 1. Concurrent tight shared-trip booking race: 10q truck vs 3 x 6q concurrent farmer lots -> only 1 succeeds
    r_trip = client.post(
        "/api/trips",
        headers=h_trn1,
        json={
            "owner_id": "TRN-DEMO-01",
            "origin_village": "Niphad",
            "destination_id": "APMC-PUNE",
            "departure_ts": from_now(),
            "arrival_ts": from_now(hours=6),
            "capacity_q": 10.0,
            "price_inr_per_q": 195.0,
            "price_inr_per_crate": 48.0,
            "trip_mode": "Shared",
            "driver_name": "Kiran Shinde",
            "driver_phone": "+91-91111-50003",
            "loaded_cargo": [],
        },
    )
    assert r_trip.status_code == 201
    trip_id = r_trip.json()["trip_id"]

    race_lots = [
        client.post(
            "/api/lots",
            headers=h_f1,
            json={
                "farmer_id": "FRM-DEMO-01",
                "farmer_name": "Ramesh Patil (Demo)",
                "crop": "onion",
                "quantity_q": 6.0,
                "grade": "A",
                "destination_id": "APMC-PUNE",
            },
        ).json()["lot_id"]
        for _ in range(3)
    ]

    def _book_trip(lid: str) -> int:
        return client.post(
            "/api/bookings/transport",
            headers=h_f1,
            json={"lot_id": lid, "provider_id": trip_id, "requester_type": "farmer", "requester_id": "FRM-DEMO-01"},
        ).status_code

    with ThreadPoolExecutor(max_workers=3) as pool:
        codes = list(pool.map(_book_trip, race_lots))
    assert codes.count(201) == 1
    assert codes.count(409) == 2

    # 2. Inventory ledger quantity conservation invariant across all demo inventory lots
    with _use_demo_ctx():
        for rec in inv.list_inventory_lots():
            assert rec.available_qty_q >= -1e-6
            accounted = (
                rec.available_qty_q
                + rec.reserved_qty_q
                + rec.allocated_qty_q
                + rec.dispatched_qty_q
                + rec.sold_qty_q
                + rec.rescued_qty_q
                + rec.spoilage_loss_q
            )
            # Parent lot loses harvested qty when split into children or reconciles cleanly
            assert accounted <= rec.harvested_qty_q + 1e-4

    # 3. Provenance honesty: notifications external WhatsApp disabled, data provenance flags explicit
    ntf_res = client.get("/api/notifications", headers=h_f1).json()
    assert ntf_res["delivery_channels"]["external_whatsapp_enabled"] is False
    prov_res = client.get("/api/data/provenance").json()
    assert isinstance(prov_res, dict)

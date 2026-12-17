from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

import workflow_service as wsvc
from main import app, state_manager
from models import SharedTripCreateRequest
from state import ShelfZeroStateManager

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_normalize_role_never_defaults_to_operator():
    assert wsvc.normalize_role(None) is None
    assert wsvc.normalize_role("") is None
    assert wsvc.normalize_role("   ") is None
    assert wsvc.normalize_role("unknown_role") is None
    assert wsvc.normalize_role("command_operator") == "operator"
    assert wsvc.normalize_role("transporter") == "transport"
    assert wsvc.normalize_role("storage_owner") == "storage"


def test_unauthenticated_and_forged_header_access_blocked():
    h_op = _login("operator@shelfzero.in", "operator123")
    client.post("/api/crisis/reset", headers=h_op)

    protected_gets = [
        "/api/auth/me",
        "/api/state",
        "/api/lots",
        "/api/decisions/LOT-NSK-101",
        "/api/passport/LOT-NSK-104",
        "/api/analytics/ledger",
        "/api/operator/overview",
        "/api/operator/incidents",
        "/api/consignments",
        "/api/buyer-orders",
        "/api/settlements",
        "/api/storage/bookings",
        "/api/transport/requests",
        "/api/transport/vehicles",
        "/api/transport/trips",
        "/api/transport/owner-trips",
        "/api/transport/bookings?owner_id=TRN-01",
        "/api/aggregator/listings",
        "/api/storage/hubs/HUB-PMP-01/bookings",
        "/api/farmer/activity",
    ]
    for path in protected_gets:
        r_no_auth = client.get(path)
        assert r_no_auth.status_code == 401, f"Expected 401 for unauth GET {path}, got {r_no_auth.status_code}"
        r_forged = client.get(
            path,
            headers={"X-ShelfZero-Role": "operator", "X-ShelfZero-Actor": "OPR-01"},
        )
        assert r_forged.status_code == 401, f"Expected 401 for forged GET {path}, got {r_forged.status_code}"

    # Unauthenticated crisis/IoT mutations blocked
    assert client.post("/api/crisis/inject", json={"type": "door_open"}).status_code == 401
    assert client.post("/api/crisis/reset").status_code == 401
    assert (
        client.post(
            "/api/iot/telemetry",
            json={"node_id": "TRK-01", "temp_c": 12.0, "rh_pct": 80.0},
        ).status_code
        == 401
    )

    # Unauthenticated / invalid WebSocket token rejected cleanly (close 4401)
    with pytest.raises(WebSocketDisconnect) as exc_info:
        with client.websocket_connect("/ws/live"):
            pass
    assert exc_info.value.code == 4401


def test_farmer_with_forged_operator_header_cannot_escalate_privileges():
    h_farmer = _login("ramesh@shelfzero.in", "farmer123")
    forged_headers = {
        **h_farmer,
        "X-ShelfZero-Role": "operator",
        "X-ShelfZero-Actor": "OPR-01",
    }

    assert client.post("/api/crisis/inject", headers=forged_headers, json={"type": "door_open"}).status_code == 403
    assert client.post("/api/crisis/reset", headers=forged_headers).status_code == 403
    assert client.get("/api/operator/overview", headers=forged_headers).status_code == 403
    assert (
        client.post(
            "/api/iot/telemetry",
            headers=forged_headers,
            json={"node_id": "TRK-01", "temp_c": 12.0, "rh_pct": 80.0},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/trips",
            headers=forged_headers,
            json={
                "owner_id": "TRN-01",
                "origin_village": "Niphad",
                "destination_id": "APMC-PUNE",
                "departure_ts": "2026-12-17T08:00:00+05:30",
                "arrival_ts": "2026-12-17T13:00:00+05:30",
                "capacity_q": 20.0,
                "price_inr_per_q": 180.0,
                "price_inr_per_crate": 45.0,
                "trip_mode": "Shared",
                "driver_name": "Test Driver",
                "driver_phone": "+91-90000-00000",
                "loaded_cargo": [],
            },
        ).status_code
        == 403
    )


def test_demo_mode_environment_gating(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delenv("SHELFZERO_DEMO_MODE", raising=False)
    cfg = client.get("/api/auth/config").json()
    assert cfg["demo_mode_enabled"] is False
    assert client.post("/api/auth/guest").status_code == 403
    assert client.post("/api/auth/demo-session", json={"role": "operator"}).status_code == 403

    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "1")
    cfg_on = client.get("/api/auth/config").json()
    assert cfg_on["demo_mode_enabled"] is True

    r_demo = client.post(
        "/api/auth/demo-session",
        json={"role": "aggregator", "org_id": "AGG-PMP-01"},
    )
    assert r_demo.status_code == 200
    body = r_demo.json()
    assert body["role"] == "aggregator"
    assert body["org_id"] == "AGG-PMP-01"
    assert body["is_demo"] is True
    assert client.get("/api/aggregator/listings", headers={"Authorization": f"Bearer {body['access_token']}"}).status_code == 200

    # Once disabled again, issued demo tokens must no longer verify
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "0")
    assert (
        client.get("/api/aggregator/listings", headers={"Authorization": f"Bearer {body['access_token']}"}).status_code
        == 401
    )


def test_cross_org_provider_and_cross_farmer_authorization():
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")
    h_f2 = _login("sunita@shelfzero.in", "farmer123")
    h_agg1 = _login("aggregator@shelfzero.in", "provider123")  # AGG-PMP-01
    h_st1 = _login("storage@shelfzero.in", "provider123")      # HUB-PMP-01
    h_tr1 = _login("transport@shelfzero.in", "provider123")    # TRN-01
    h_op = _login("operator@shelfzero.in", "operator123")
    client.post("/api/crisis/reset", headers=h_op)

    # Farmer 1 creates lot and lists it to AGG-LSG-02 (not AGG-PMP-01)
    r_lot = client.post(
        "/api/lots",
        headers=h_f1,
        json={
            "farmer_id": "FRM-1001",
            "farmer_name": "Ramesh Patil",
            "crop": "tomato",
            "quantity_q": 5.0,
            "grade": "A",
            "destination_id": "APMC-PUNE",
        },
    )
    assert r_lot.status_code == 201, r_lot.text
    lot_id = r_lot.json()["lot_id"]

    lst_other = client.post(
        "/api/listings",
        headers=h_f1,
        json={"lot_id": lot_id, "aggregator_id": "AGG-LSG-02", "expected_price_inr_q": 2800.0},
    ).json()

    # Cross-farmer: Farmer 2 cannot list or book Farmer 1's lot
    assert (
        client.post(
            "/api/listings",
            headers=h_f2,
            json={"lot_id": lot_id, "aggregator_id": "AGG-PMP-01", "expected_price_inr_q": 2800.0},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/bookings/storage",
            headers=h_f2,
            json={"lot_id": lot_id, "provider_id": "CHM-PMP-EVAP1", "duration_days": 5},
        ).status_code
        == 403
    )

    # Cross-org aggregator (AGG-PMP-01) cannot view/accept/collect AGG-LSG-02's listing
    assert client.get("/api/aggregator/listings?aggregator_id=AGG-LSG-02", headers=h_agg1).status_code == 403
    assert client.patch(f"/api/listings/{lst_other['listing_id']}/accept", headers=h_agg1).status_code == 403
    assert client.post(f"/api/listings/{lst_other['listing_id']}/collect", headers=h_agg1, json={"collected_quantity_q": 5.0}).status_code == 403

    # Cross-org storage (HUB-PMP-01) cannot view/edit HUB-LSG-02 settings or bookings
    assert client.get("/api/storage/hubs/HUB-LSG-02/settings", headers=h_st1).status_code == 403
    assert client.get("/api/storage/hubs/HUB-LSG-02/bookings", headers=h_st1).status_code == 403
    bkg_lsg = client.post(
        "/api/bookings/storage",
        headers=h_f1,
        json={"lot_id": lot_id, "provider_id": "CHM-LSG-SOL1", "duration_days": 5},
    ).json()
    assert client.patch(f"/api/bookings/{bkg_lsg['booking_id']}/status", headers=h_st1, json={"status": "STORED"}).status_code == 403

    # Cross-org transporter (TRN-01) cannot create/update trips or query bookings for TRN-02
    assert client.get("/api/transport/owner-trips?owner_id=TRN-02", headers=h_tr1).status_code == 403
    assert client.get("/api/transport/bookings?owner_id=TRN-02", headers=h_tr1).status_code == 403
    assert client.patch("/api/trips/TRIP-DEMO-02", headers=h_tr1, json={"capacity_q": 30.0}).status_code == 403
    assert (
        client.post(
            "/api/trips",
            headers=h_tr1,
            json={
                "owner_id": "TRN-02",
                "origin_village": "Lasalgaon",
                "destination_id": "APMC-PUNE",
                "departure_ts": "2026-12-17T08:00:00+05:30",
                "arrival_ts": "2026-12-17T13:00:00+05:30",
                "capacity_q": 20.0,
                "price_inr_per_q": 180.0,
                "price_inr_per_crate": 45.0,
                "trip_mode": "Shared",
                "driver_name": "Other Driver",
                "driver_phone": "+91-90000-00001",
                "loaded_cargo": [],
            },
        ).status_code
        == 403
    )


def test_duplicate_transport_routes_resolved_cleanly():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_tr1 = _login("transport@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    # Create a System A dispatch trip + lot & booking checks
    r_sys_a = client.get("/api/transport/trips", headers=h_tr1)
    assert r_sys_a.status_code == 200
    assert isinstance(r_sys_a.json(), list)

    # System B owner-trips returns SharedTripView[] cleanly without collision
    r_sys_b = client.get("/api/transport/owner-trips?owner_id=TRN-01", headers=h_tr1)
    assert r_sys_b.status_code == 200
    owner_trips = r_sys_b.json()
    assert len(owner_trips) >= 1
    assert all(t["owner_id"] == "TRN-01" for t in owner_trips)
    assert "free_q" in owner_trips[0]
    assert "compatibility" in owner_trips[0]


def test_iot_device_key_authentication(monkeypatch: pytest.MonkeyPatch):
    h_op = _login("operator@shelfzero.in", "operator123")
    client.post("/api/crisis/reset", headers=h_op)
    client.post("/api/iot/mode", headers=h_op, json={"virtual_mode": False})

    monkeypatch.setenv("SHELFZERO_IOT_SECRET", "esp32-corridor-key")
    bad = client.post(
        "/api/iot/telemetry",
        headers={"X-Device-Key": "wrong-key"},
        json={"node_id": "TRK-01", "temp_c": 12.0, "rh_pct": 80.0},
    )
    assert bad.status_code == 401

    good = client.post(
        "/api/iot/telemetry",
        headers={"X-Device-Key": "esp32-corridor-key"},
        json={"node_id": "TRK-01", "temp_c": 12.0, "rh_pct": 80.0},
    )
    assert good.status_code == 200
    assert good.json()["accepted"] is True
    client.post("/api/crisis/reset", headers=h_op)


def test_shared_trips_and_traceability_persist_across_restart():
    # Create shared trip, append traceability event on a real lot, then instantiate fresh state manager
    created_trip = state_manager.create_shared_trip(
        SharedTripCreateRequest(
            owner_id="TRN-01",
            origin_village="Pimpalgaon",
            destination_id="APMC-PUNE",
            departure_ts="2026-12-18T06:00:00+05:30",
            arrival_ts="2026-12-18T11:30:00+05:30",
            capacity_q=30.0,
            price_inr_per_q=175.0,
            price_inr_per_crate=44.0,
            trip_mode="Shared",
            driver_name="Restart Driver",
            driver_phone="+91-91111-11111",
            loaded_cargo=[{"crop": "tomato", "quantity_q": 6.0}],
        )
    )
    trip_id = created_trip.trip_id

    blk1 = state_manager.ledger.append_event(
        lot_id="LOT-PERSIST-01",
        stage="HARVEST_LOGGED",
        details="Persisted harvest block",
        ts="2026-12-17T08:00:00Z",
    )
    blk2 = state_manager.ledger.append_event(
        lot_id="LOT-PERSIST-01",
        stage="IN_TRANSIT",
        details="Persisted transit block",
        ts="2026-12-17T09:00:00Z",
    )
    assert blk2.prev_hash == blk1.payload_hash

    # Simulate backend process restart by initializing a brand new ShelfZeroStateManager against the same temp SQLite DB
    restarted = ShelfZeroStateManager()

    # 1. Shared trip persisted with exact owner, capacity, and cargo
    trips_after = restarted.get_shared_trips(owner_id="TRN-01")
    found_trip = next((t for t in trips_after if t.trip_id == trip_id), None)
    assert found_trip is not None
    assert found_trip.driver_name == "Restart Driver"
    assert found_trip.capacity_q == 30.0
    assert found_trip.free_q == 24.0

    # 2. Traceability hash chain restored in exact order and validates cleanly
    assert restarted.ledger.verify_chain("LOT-PERSIST-01") is True
    chain = restarted.ledger.get_chain("LOT-PERSIST-01")
    assert len(chain) == 2
    assert [b.stage for b in chain] == ["HARVEST_LOGGED", "IN_TRANSIT"]
    assert chain[0].payload_hash == blk1.payload_hash
    assert chain[1].payload_hash == blk2.payload_hash

    # 3. Post-restart append continues monotonically from restored tail hash and max_seq
    blk3 = restarted.ledger.append_event(
        lot_id="LOT-PERSIST-01",
        stage="DELIVERED",
        details="Post-restart delivered block",
        ts="2026-12-17T10:00:00Z",
    )
    assert blk3.prev_hash == blk2.payload_hash
    seq2 = int(blk2.event_id.split("-")[-1])
    seq3 = int(blk3.event_id.split("-")[-1])
    assert seq3 > seq2
    assert restarted.ledger.verify_chain("LOT-PERSIST-01") is True


def test_supabase_cached_token_preserves_farmer_role_and_demo_directory_gating(
    monkeypatch: pytest.MonkeyPatch,
):
    import auth_service
    import main as main_mod

    # 1. Cached Supabase login profile must carry role='farmer' & org_id=farmer_id so /api/state, /api/auth/me, /api/farmer/activity, WS never 403
    supa_token = "sb-mock-token-frm-1004"
    auth_service._cache_supabase_user(
        supa_token,
        {
            "uid": "uid-1004",
            "farmer_id": "FRM-1004",
            "farmer_name": "Test Supabase Farmer",
            "email": "supabase.farmer@example.com",
            "village": "Thane",
        },
    )
    monkeypatch.setattr(main_mod, "is_supabase_configured", lambda: True)
    monkeypatch.setattr(auth_service, "is_supabase_configured", lambda: True)
    monkeypatch.setattr(main_mod, "load_supabase_batches_for_user", lambda _tok: [])

    headers = {"Authorization": f"Bearer {supa_token}"}
    r_me = client.get("/api/auth/me", headers=headers)
    assert r_me.status_code == 200, r_me.text
    assert r_me.json()["role"] == "farmer"
    assert r_me.json()["org_id"] == "FRM-1004"

    r_state = client.get("/api/state", headers=headers)
    assert r_state.status_code == 200, r_state.text

    r_act = client.get("/api/farmer/activity", headers=headers)
    assert r_act.status_code == 200, r_act.text

    with client.websocket_connect(f"/ws/live?token={supa_token}") as ws:
        frame = ws.receive_json()
        assert frame["type"] == "state"

    # 2. Demo account directory and direct existing-ID demo sign-in remain gated on SHELFZERO_DEMO_MODE
    monkeypatch.delenv("SHELFZERO_DEMO_MODE", raising=False)
    assert client.get("/api/auth/demo-accounts").status_code == 403

    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "1")
    cfg = client.get("/api/auth/config").json()
    assert cfg["demo_mode_enabled"] is True
    assert cfg["demo_accounts_enabled"] is True

    r_dir = client.get("/api/auth/demo-accounts")
    assert r_dir.status_code == 200, r_dir.text
    ids = {row["farmer_id"]: row for row in r_dir.json()}
    assert len(ids) == 13
    assert "FRM-DEMO-01" in ids and "FRM-DEMO-02" in ids

    # Seeded demo farmer login must succeed even when Supabase is configured
    r_demo_login = client.post("/api/auth/login", json={"email": "ramesh@shelfzero.in", "password": "farmer123"})
    assert r_demo_login.status_code == 200, r_demo_login.text
    assert r_demo_login.json()["farmer_id"] == "FRM-1001"
    assert (
        client.get("/api/state", headers={"Authorization": f"Bearer {r_demo_login.json()['access_token']}"}).status_code
        == 200
    )

    # Direct demo-session by existing demo ID resolves that demo profile cleanly
    r_direct = client.post("/api/auth/demo-session", json={"role": "farmer", "org_id": "FRM-DEMO-02"})
    assert r_direct.status_code == 200, r_direct.text
    assert r_direct.json()["farmer_id"] == "FRM-DEMO-02"
    assert r_direct.json()["farmer_name"] == "Sunita Deshmukh (Demo)"


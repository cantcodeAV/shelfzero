from fastapi.testclient import TestClient

from main import app, state_manager


client = TestClient(app)


def _login(email: str, password: str) -> tuple[str, dict[str, str]]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200
    tok = r.json()["access_token"]
    return tok, {"Authorization": f"Bearer {tok}"}


def test_full_rest_api_and_demo_flow():
    _, h_op = _login("operator@shelfzero.in", "operator123")
    # Always start clean
    r_reset = client.post("/api/crisis/reset", headers=h_op)
    assert r_reset.status_code == 200
    snap = r_reset.json()
    assert len(snap["lots"]) >= 10
    assert len(snap["hubs"]) == 3
    assert len(snap["trucks"]) == 3
    assert len(snap["secondary_buyers"]) >= 10
    assert "spoilage_rate_pct" in snap["kpis"]
    assert "loss_avoided_inr" in snap["kpis"]
    assert "alert_to_action_sec" in snap["kpis"]

    # Canonical Lot field check on LOT-NSK-104
    lot104 = next(l for l in snap["lots"] if l["lot_id"] == "LOT-NSK-104")
    for canonical_key in [
        "lot_id", "farmer_id", "farmer_name", "crop", "quantity_q",
        "harvest_ts", "grade", "status", "location", "destination_id",
        "storage_tier", "temp_c", "rh_pct", "rsl_hours", "eta_hours",
        "risk_status", "spoilage_pct", "baseline_net_inr",
        "shelfzero_net_inr", "recommended_action",
    ]:
        assert canonical_key in lot104

    # Demo Step 1: 7-day forecast + 6-tier Evaporative Cooling recommendation
    r_fc = client.get("/api/forecast/availability")
    assert r_fc.status_code == 200
    assert len(r_fc.json()["crops"]["tomato"]["days"]) == 7

    r_dec = client.get("/api/decisions/LOT-NSK-101?hold_days=3", headers=h_op)
    assert r_dec.status_code == 200
    dec = r_dec.json()
    assert dec["recommended_storage_tier"] == "evaporative"
    assert dec["recommended_action"]["action"] == "STORE_THEN_SELL"

    # Demo Step 2: Pool 3 smallholder lots (~37% freight drop)
    r_pool = client.post("/api/dispatch/pool", headers=h_op, json={"apply": True})
    assert r_pool.status_code == 200
    pool = r_pool.json()
    assert pool["pooled_cost_per_q"] == 200.0
    assert pool["freight_savings_pct"] >= 35.0

    # Demo Step 3: Compressor Fail (+12C) -> RED -> Approve Tier 1 Rescue
    r_crisis = client.post(
        "/api/crisis/inject",
        headers=h_op,
        json={"type": "compressor_fail", "target_id": "TRK-01"},
    )
    assert r_crisis.status_code == 200
    crisis = r_crisis.json()
    assert crisis["primary_lot_id"] == "LOT-NSK-104"
    assert len(crisis["options"]) == 4

    r_approve = client.post(
        "/api/rescue/approve",
        headers=h_op,
        json={"lot_id": "LOT-NSK-104", "tier": 1},
    )
    assert r_approve.status_code == 200
    approved = r_approve.json()
    assert approved["lot"]["status"] == "RESCUED"
    assert approved["traceability_block"]["stage"] == "RESCUE_REROUTE"

    # Demo Step 4: Verify QR Lot Passport & SHA-256 hash chain
    r_pass = client.get("/api/passport/LOT-NSK-104", headers=h_op)
    assert r_pass.status_code == 200
    passport = r_pass.json()
    assert passport["chain_valid"] is True
    assert any(b["stage"] == "RESCUE_REROUTE" for b in passport["blocks"])


def test_create_lot_and_iot_telemetry_mode_toggle():
    _, h_op = _login("operator@shelfzero.in", "operator123")
    client.post("/api/crisis/reset", headers=h_op)

    # POST /api/lots (harvest log by operator on behalf of FRM-999)
    r_new = client.post(
        "/api/lots",
        headers=h_op,
        json={
            "farmer_id": "FRM-999",
            "farmer_name": "Prakash Kale",
            "crop": "onion",
            "quantity_q": 7.5,
            "grade": "A",
            "storage_tier": "ambient",
            "destination_id": "APMC-LSG",
        },
    )
    assert r_new.status_code == 201
    new_lot = r_new.json()
    assert new_lot["crop"] == "onion"
    assert new_lot["recommended_action"] is not None

    # IoT telemetry ignored when virtual_mode=True
    r_iot_ignored = client.post(
        "/api/iot/telemetry",
        headers=h_op,
        json={"node_id": "TRK-01", "temp_c": 31.0, "rh_pct": 55.0},
    )
    assert r_iot_ignored.status_code == 200
    assert r_iot_ignored.json()["accepted"] is False

    # Switch to ESP32 Live mode -> telemetry accepted and flips TRK-01 / LOT-NSK-104 to RED
    r_mode = client.post("/api/iot/mode", headers=h_op, json={"virtual_mode": False})
    assert r_mode.status_code == 200
    assert r_mode.json()["virtual_mode"] is False

    r_iot_live = client.post(
        "/api/iot/telemetry",
        headers=h_op,
        json={"node_id": "TRK-01", "temp_c": 31.0, "rh_pct": 55.0},
    )
    assert r_iot_live.status_code == 200
    body = r_iot_live.json()
    assert body["accepted"] is True
    assert "LOT-NSK-104" in body["affected_lot_ids"]
    assert "LOT-NSK-104" in body["red_alert_lot_ids"]

    # Clean up state
    client.post("/api/crisis/reset", headers=h_op)
    assert state_manager.virtual_mode is True


def test_websocket_live_stream_and_tick():
    tok_op, h_op = _login("operator@shelfzero.in", "operator123")
    client.post("/api/crisis/reset", headers=h_op)
    with client.websocket_connect(f"/ws/live?token={tok_op}") as ws:
        # Initial snapshot sent immediately upon connection
        first_frame = ws.receive_json()
        assert first_frame["type"] == "state"
        assert "lots" in first_frame["data"]
        assert "kpis" in first_frame["data"]

        # Trigger explicit tick and verify RSL advances downward
        initial_rsl = next(
            l["rsl_hours"] for l in first_frame["data"]["lots"] if l["lot_id"] == "LOT-NSK-104"
        )
        ws.send_text("tick")
        tick_frame = ws.receive_json()
        assert tick_frame["type"] == "tick"
        next_rsl = next(
            l["rsl_hours"] for l in tick_frame["data"]["lots"] if l["lot_id"] == "LOT-NSK-104"
        )
        assert next_rsl < initial_rsl


def test_blueprint_endpoints_horizon_ledger_presets_and_tamper_audit():
    _, h_op = _login("operator@shelfzero.in", "operator123")
    client.post("/api/crisis/reset", headers=h_op)

    # 1. GET /api/lots & POST /api/lots/preset-smallholders
    r_lots_before = client.get("/api/lots", headers=h_op)
    assert r_lots_before.status_code == 200
    before_count = len(r_lots_before.json())

    r_presets = client.post("/api/lots/preset-smallholders", headers=h_op, json={"mode": "tomato_cluster"})
    assert r_presets.status_code == 201
    created = r_presets.json()
    assert len(created) == 3
    assert [l["quantity_q"] for l in created] == [6.0, 8.0, 5.0]
    assert len(client.get("/api/lots", headers=h_op).json()) == before_count + 3

    # 2. GET /api/lots/{id}/options & GET /api/analytics/forecast
    r_opts = client.get(f"/api/lots/{created[0]['lot_id']}/options?hold_days=3", headers=h_op)
    assert r_opts.status_code == 200
    assert len(r_opts.json()["storage_tiers"]) == 6
    assert client.get("/api/analytics/forecast?crop=tomato").status_code == 200

    # 3. GET /api/analytics/ledger?horizon_h=24 (Time Scrubber corridor counterfactual)
    r_ledger = client.get("/api/analytics/ledger?horizon_h=24", headers=h_op)
    assert r_ledger.status_code == 200
    ledger = r_ledger.json()
    assert ledger["horizon_hours"] == 24
    assert len(ledger["timeline"]) == 4
    assert ledger["shelfzero_total_inr"] > ledger["naive_total_inr"]

    # 4. POST /api/telemetry/fault + GET /api/rescue/{id}/plan + POST /api/rescue/{id}/approve
    r_fault = client.post(
        "/api/telemetry/fault",
        headers=h_op,
        json={"type": "compressor_failure", "target_id": "TRK-01"},
    )
    assert r_fault.status_code == 200
    r_plan = client.get("/api/rescue/LOT-NSK-104/plan", headers=h_op)
    assert r_plan.status_code == 200
    assert len(r_plan.json()) == 4
    r_app = client.post("/api/rescue/LOT-NSK-104/approve", headers=h_op, json={"tier": 1})
    assert r_app.status_code == 200
    assert r_app.json()["lot"]["status"] == "RESCUED"

    # 5. GET /api/passport/{id}/audit (clean vs simulated tamper dry-run)
    r_audit_ok = client.get("/api/passport/LOT-NSK-104/audit?simulate_tamper=false", headers=h_op)
    assert r_audit_ok.status_code == 200
    assert r_audit_ok.json()["chain_valid"] is True

    r_audit_bad = client.get("/api/passport/LOT-NSK-104/audit?simulate_tamper=true", headers=h_op)
    assert r_audit_bad.status_code == 200
    assert r_audit_bad.json()["chain_valid"] is False
    assert r_audit_bad.json()["compromised_event_id"] is not None

    # Confirm real chain remains untampered
    assert client.get("/api/passport/LOT-NSK-104", headers=h_op).json()["chain_valid"] is True
    client.post("/api/crisis/reset", headers=h_op)


def test_farmer_id_isolation_and_ws():
    import sqlite3
    from db_store import DB_PATH

    cfg = client.get("/api/auth/config")
    assert cfg.status_code == 200
    assert cfg.json()["provider"] in ("local_sqlite", "supabase")

    # Wrong password rejected
    bad_login = client.post(
        "/api/auth/login",
        json={"email": "ramesh@shelfzero.in", "password": "wrong-password"},
    )
    assert bad_login.status_code == 401

    # Tampered Bearer token rejected
    assert (
        client.get("/api/auth/me", headers={"Authorization": "Bearer tampered.jwt.token"}).status_code
        == 401
    )

    # Register a temporary farmer with password -> verify salted scrypt hash in DB -> login & clean up
    test_email = "test.farmer.auth@example.com"
    test_pw = "Harvest@2026"
    try:
        reg = client.post(
            "/api/auth/register",
            json={
                "farmer_name": "Kisan Tester",
                "email": test_email,
                "password": test_pw,
                "village": "Niphad",
            },
        )
        assert reg.status_code == 201
        reg_body = reg.json()
        assert reg_body["farmer_id"].startswith("FRM-")
        assert reg_body["access_token"]

        with sqlite3.connect(str(DB_PATH)) as conn:
            row = conn.execute(
                "SELECT password_hash FROM farmers WHERE lower(email) = ?", (test_email,)
            ).fetchone()
        assert row is not None
        assert row[0].startswith("scrypt$")
        assert test_pw not in row[0]

        # Login seeded accounts FRM-1001 & FRM-1002
        login_1001 = client.post(
            "/api/auth/login",
            json={"email": "ramesh@shelfzero.in", "password": "farmer123"},
        )
        login_1002 = client.post(
            "/api/auth/login",
            json={"email": "sunita@shelfzero.in", "password": "farmer123"},
        )
        assert login_1001.status_code == 200
        assert login_1002.status_code == 200
        tok_1001 = login_1001.json()["access_token"]
        tok_1002 = login_1002.json()["access_token"]
        h_1001 = {"Authorization": f"Bearer {tok_1001}"}
        h_1002 = {"Authorization": f"Bearer {tok_1002}"}

        me_res = client.get("/api/auth/me", headers=h_1001)
        assert me_res.status_code == 200
        assert me_res.json()["farmer_id"] == "FRM-1001"

        # Farmer 1001 logs a batch (server forces farmer_id from verified JWT, ignoring body spoofing)
        create_res = client.post(
            "/api/lots",
            headers=h_1001,
            json={
                "farmer_id": "FRM-1002",
                "farmer_name": "Ignored Spoof",
                "crop": "tomato",
                "grade": "A",
                "quantity_q": 4.0,
                "storage_tier": "evaporative",
                "origin_name": "Pimpalgaon Farm",
                "origin_lat": 20.16,
                "origin_lng": 73.98,
            },
        )
        assert create_res.status_code == 201
        lot_1001 = create_res.json()
        lot_id = lot_1001["lot_id"]
        assert lot_1001["farmer_id"] == "FRM-1001"
        assert lot_1001["farmer_name"] == "Ramesh Patil"

        # Farmer 1001 sees their lot in /api/lots; 1002 cannot see it or demo lots
        lots_1001 = {l["lot_id"] for l in client.get("/api/lots", headers=h_1001).json()}
        lots_1002 = {l["lot_id"] for l in client.get("/api/lots", headers=h_1002).json()}
        assert lot_id in lots_1001
        assert "LOT-NSK-104" not in lots_1001
        assert lot_id not in lots_1002
        assert "LOT-NSK-104" not in lots_1002

        # Farmer 1002 gets 403 Forbidden on every single-lot endpoint for 1001's lot or seed lots
        assert client.get(f"/api/decisions/{lot_id}", headers=h_1002).status_code == 403
        assert client.get(f"/api/lots/{lot_id}/options", headers=h_1002).status_code == 403
        assert client.get(f"/api/passport/{lot_id}", headers=h_1002).status_code == 403
        assert client.get(f"/api/passport/{lot_id}/audit", headers=h_1002).status_code == 403
        assert client.get(f"/api/rescue/{lot_id}/plan", headers=h_1002).status_code == 403
        assert (
            client.post(
                "/api/storage/book",
                headers=h_1002,
                json={"lot_id": lot_id, "chamber_id": "CHM-PMP-EVAP1"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/rescue/approve",
                headers=h_1002,
                json={"lot_id": lot_id, "tier": 1},
            ).status_code
            == 403
        )
        assert client.get("/api/passport/LOT-NSK-104", headers=h_1001).status_code == 403

        # Farmer 1001 can save their own sell/storage/transport plan; 1002 gets 403
        plan_403 = client.post(
            f"/api/lots/{lot_id}/plan",
            headers=h_1002,
            json={
                "buyer_id": "APMC-PUNE",
                "buyer_name": "Pune Gultekdi",
                "buyer_type": "mandi",
                "offer_inr_per_q": 2200.0,
                "storage_chamber_id": "CHM-PMP-EVAP1",
                "transport_mode": "shared",
            },
        )
        assert plan_403.status_code == 403

        plan_200 = client.post(
            f"/api/lots/{lot_id}/plan",
            headers=h_1001,
            json={
                "buyer_id": "APMC-PUNE",
                "buyer_name": "Pune Gultekdi",
                "buyer_type": "mandi",
                "offer_inr_per_q": 2200.0,
                "storage_chamber_id": "CHM-PMP-EVAP1",
                "transport_mode": "shared",
            },
        )
        assert plan_200.status_code == 200
        assert plan_200.json()["chamber_id"] == "CHM-PMP-EVAP1"
        assert plan_200.json()["destination_id"] == "APMC-PUNE"

        # Farmer 1001 can read their own passport (including PLAN_CONFIRMED block); 1002's ledger excludes 1001's lot
        pp = client.get(f"/api/passport/{lot_id}", headers=h_1001)
        assert pp.status_code == 200
        assert any(b["stage"] == "PLAN_CONFIRMED" for b in pp.json()["blocks"])
        ledger_1002 = client.get("/api/analytics/ledger", headers=h_1002).json()
        assert all(r["lot_id"] != lot_id for r in ledger_1002["rows"])

        # Scoped WebSocket stream only delivers lots belonging to verified Bearer token
        with client.websocket_connect(f"/ws/live?token={tok_1002}") as ws:
            frame = ws.receive_json()
            assert frame["type"] == "state"
            ws_ids = {l["lot_id"] for l in frame["data"]["lots"]}
            assert lot_id not in ws_ids
            assert "LOT-NSK-104" not in ws_ids

        with client.websocket_connect(f"/ws/live?token={tok_1001}") as ws:
            frame = ws.receive_json()
            assert frame["type"] == "state"
            ws_ids = {l["lot_id"] for l in frame["data"]["lots"]}
            assert lot_id in ws_ids
    finally:
        with sqlite3.connect(str(DB_PATH)) as conn:
            conn.execute("DELETE FROM farmers WHERE lower(email) = ?", (test_email,))
            conn.commit()
        client.post("/api/crisis/reset")

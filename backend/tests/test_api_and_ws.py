from fastapi.testclient import TestClient

from main import app, state_manager


client = TestClient(app)


def test_full_rest_api_and_demo_flow():
    # Always start clean
    r_reset = client.post("/api/crisis/reset")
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

    r_dec = client.get("/api/decisions/LOT-NSK-101?hold_days=3")
    assert r_dec.status_code == 200
    dec = r_dec.json()
    assert dec["recommended_storage_tier"] == "evaporative"
    assert dec["recommended_action"]["action"] == "STORE_THEN_SELL"

    # Demo Step 2: Pool 3 smallholder lots (~37% freight drop)
    r_pool = client.post("/api/dispatch/pool", json={"apply": True})
    assert r_pool.status_code == 200
    pool = r_pool.json()
    assert pool["pooled_cost_per_q"] == 200.0
    assert pool["freight_savings_pct"] >= 35.0

    # Demo Step 3: Compressor Fail (+12C) -> RED -> Approve Tier 1 Rescue
    r_crisis = client.post(
        "/api/crisis/inject",
        json={"type": "compressor_fail", "target_id": "TRK-01"},
    )
    assert r_crisis.status_code == 200
    crisis = r_crisis.json()
    assert crisis["primary_lot_id"] == "LOT-NSK-104"
    assert len(crisis["options"]) == 4

    r_approve = client.post(
        "/api/rescue/approve",
        json={"lot_id": "LOT-NSK-104", "tier": 1},
    )
    assert r_approve.status_code == 200
    approved = r_approve.json()
    assert approved["lot"]["status"] == "RESCUED"
    assert approved["traceability_block"]["stage"] == "RESCUE_REROUTE"

    # Demo Step 4: Verify QR Lot Passport & SHA-256 hash chain
    r_pass = client.get("/api/passport/LOT-NSK-104")
    assert r_pass.status_code == 200
    passport = r_pass.json()
    assert passport["chain_valid"] is True
    assert any(b["stage"] == "RESCUE_REROUTE" for b in passport["blocks"])


def test_create_lot_and_iot_telemetry_mode_toggle():
    client.post("/api/crisis/reset")

    # POST /api/lots (Farmer harvest log)
    r_new = client.post(
        "/api/lots",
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
        json={"node_id": "TRK-01", "temp_c": 31.0, "rh_pct": 55.0},
    )
    assert r_iot_ignored.status_code == 200
    assert r_iot_ignored.json()["accepted"] is False

    # Switch to ESP32 Live mode -> telemetry accepted and flips TRK-01 / LOT-NSK-104 to RED
    r_mode = client.post("/api/iot/mode", json={"virtual_mode": False})
    assert r_mode.status_code == 200
    assert r_mode.json()["virtual_mode"] is False

    r_iot_live = client.post(
        "/api/iot/telemetry",
        json={"node_id": "TRK-01", "temp_c": 31.0, "rh_pct": 55.0},
    )
    assert r_iot_live.status_code == 200
    body = r_iot_live.json()
    assert body["accepted"] is True
    assert "LOT-NSK-104" in body["affected_lot_ids"]
    assert "LOT-NSK-104" in body["red_alert_lot_ids"]

    # Clean up state
    client.post("/api/crisis/reset")
    assert state_manager.virtual_mode is True


def test_websocket_live_stream_and_tick():
    client.post("/api/crisis/reset")
    with client.websocket_connect("/ws/live") as ws:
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
    client.post("/api/crisis/reset")

    # 1. GET /api/lots & POST /api/lots/preset-smallholders
    r_lots_before = client.get("/api/lots")
    assert r_lots_before.status_code == 200
    before_count = len(r_lots_before.json())

    r_presets = client.post("/api/lots/preset-smallholders", json={"mode": "tomato_cluster"})
    assert r_presets.status_code == 201
    created = r_presets.json()
    assert len(created) == 3
    assert [l["quantity_q"] for l in created] == [6.0, 8.0, 5.0]
    assert len(client.get("/api/lots").json()) == before_count + 3

    # 2. GET /api/lots/{id}/options & GET /api/analytics/forecast
    r_opts = client.get(f"/api/lots/{created[0]['lot_id']}/options?hold_days=3")
    assert r_opts.status_code == 200
    assert len(r_opts.json()["storage_tiers"]) == 6
    assert client.get("/api/analytics/forecast?crop=tomato").status_code == 200

    # 3. GET /api/analytics/ledger?horizon_h=24 (Time Scrubber corridor counterfactual)
    r_ledger = client.get("/api/analytics/ledger?horizon_h=24")
    assert r_ledger.status_code == 200
    ledger = r_ledger.json()
    assert ledger["horizon_hours"] == 24
    assert len(ledger["timeline"]) == 4
    assert ledger["shelfzero_total_inr"] > ledger["naive_total_inr"]

    # 4. POST /api/telemetry/fault + GET /api/rescue/{id}/plan + POST /api/rescue/{id}/approve
    r_fault = client.post(
        "/api/telemetry/fault",
        json={"type": "compressor_failure", "target_id": "TRK-01"},
    )
    assert r_fault.status_code == 200
    r_plan = client.get("/api/rescue/LOT-NSK-104/plan")
    assert r_plan.status_code == 200
    assert len(r_plan.json()) == 4
    r_app = client.post("/api/rescue/LOT-NSK-104/approve", json={"tier": 1})
    assert r_app.status_code == 200
    assert r_app.json()["lot"]["status"] == "RESCUED"

    # 5. GET /api/passport/{id}/audit (clean vs simulated tamper dry-run)
    r_audit_ok = client.get("/api/passport/LOT-NSK-104/audit?simulate_tamper=false")
    assert r_audit_ok.status_code == 200
    assert r_audit_ok.json()["chain_valid"] is True

    r_audit_bad = client.get("/api/passport/LOT-NSK-104/audit?simulate_tamper=true")
    assert r_audit_bad.status_code == 200
    assert r_audit_bad.json()["chain_valid"] is False
    assert r_audit_bad.json()["compromised_event_id"] is not None

    # Confirm real chain remains untampered
    assert client.get("/api/passport/LOT-NSK-104").json()["chain_valid"] is True
    client.post("/api/crisis/reset")

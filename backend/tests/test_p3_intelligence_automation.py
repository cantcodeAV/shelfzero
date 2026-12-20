"""Comprehensive P3 Intelligence, Automation, Simulation & Governance Regression Suite."""
from __future__ import annotations

import os
from pathlib import Path

from farmer_yes import farmer_says_yes
from fastapi.testclient import TestClient

import inventory_service as inv
import notification_service as ntf
from engines.analytics_engine import build_operational_analytics
from main import app, state_manager, wf_store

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
    grade: str = "A",
    destination_id: str = "APMC-PUNE",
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
            "destination_id": destination_id,
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


# ---------------------------------------------------------------------------
# P3.1 — Weather Intelligence & Location-Specific Early Warnings
# ---------------------------------------------------------------------------

def test_p3_weather_intelligence_timestamps_and_location_targeting():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=8.0)

    rw = client.get("/api/weather/intelligence", headers=h_f)
    assert rw.status_code == 200, rw.text
    wdata = rw.json()
    assert len(wdata["hubs"]) >= 4
    first_hub = wdata["hubs"][0]
    assert first_hub["observed_at"]
    assert first_hub["source"]
    assert first_hub["data_type"] in ("OBSERVED", "OFFLINE_SNAPSHOT", "FORECAST")
    assert isinstance(first_hub["is_live_api"], bool)
    assert isinstance(first_hub["freshness_seconds"], (int, float))
    assert "wind_kmh" in first_hub["current"] and "precip_mm" in first_hub["current"]

    rwarn = client.get("/api/weather/warnings", headers=h_f)
    assert rwarn.status_code == 200, rwarn.text
    warnings = rwarn.json()
    assert "warnings" in warnings
    assert isinstance(warnings["has_live_api_data"], bool)
    assert isinstance(warnings["lot_impacts"], list)
    assert all(
        al["lot_id"] == lot["lot_id"] or al["farmer_id"] == "FRM-1001"
        for al in warnings["lot_impacts"]
    )


# ---------------------------------------------------------------------------
# P3.2 — Voice Parsing, Multilingual Confirmation Prompts & Accuracy Guard
# ---------------------------------------------------------------------------

def test_p3_voice_confirmation_prompts_search_and_asr_accuracy_guard():
    h_f = _login("ramesh@shelfzero.in", "farmer123")

    # 1. Voice status reports honest readiness without pretending Marathi/Hindi ASR is ready
    rst = client.get("/api/ml/voice/status", headers=h_f)
    assert rst.status_code == 200, rst.text
    vstat = rst.json()
    assert "fine_tuned_asr_ready" in vstat
    assert "bhashini_configured" in vstat

    # 2. Text utterance parse returns localized confirmation requirement (mr / hi / en)
    for lang, text, token in [
        ("mr", "माझ्याकडे 6 क्विंटल टोमॅटो आहेत पुणे मार्केटसाठी", "पुष्टी"),
        ("hi", "मेरे पास 8 क्विंटल टमाटर हैं पुणे मंडी के लिए", "पुष्टि"),
        ("en", "I have 5 quintals of onion for Nashik market", "confirm"),
    ]:
        rp = client.post("/api/ml/voice/parse", headers=h_f, json={"text": text, "language": lang})
        assert rp.status_code == 200, rp.text
        body = rp.json()
        assert body["requires_confirmation"] is True
        cp = body["confirmation_prompt"]
        cp_text = cp if isinstance(cp, str) else cp.get(lang, "")
        assert token.lower() in cp_text.lower()
        assert body["slots"]["qty_quintals"] is not None

    # 3. Voice/typed search routes user cleanly
    rs = client.post("/api/ml/voice/search", headers=h_f, json={"query": "find cold storage for grapes", "language": "en"})
    assert rs.status_code == 200, rs.text
    sdata = rs.json()
    assert sdata["intent"]
    assert any(r["route"] == "/storage" for r in sdata["suggested_routes"])

    # 4. Audio upload in Marathi/Hindi when ASR weights & BHASHINI are unconfigured triggers guard
    # instead of silently falling back to zero-shot Whisper small (WER 109.1%)
    if not (vstat["fine_tuned_asr_ready"] or vstat["bhashini_configured"]):
        dummy_wav = b"RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x80\x3e\x00\x00\x00\x7d\x00\x00\x02\x00\x10\x00data\x00\x00\x00\x00"
        ra = client.post(
            "/api/ml/voice/transcribe",
            headers=h_f,
            data={"language": "mr"},
            files={"file": ("sample.wav", dummy_wav, "audio/wav")},
        )
        assert ra.status_code == 200, ra.text
        adata = ra.json()
        assert adata["accuracy_guard_triggered"] is True
        assert adata["requires_typed_input"] is True
        assert adata["transcript"] == ""


# ---------------------------------------------------------------------------
# P3.3 — Unified Notification Idempotency, Org Isolation & Preferences
# ---------------------------------------------------------------------------

def test_p3_notifications_idempotency_isolation_preferences_and_channels():
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")  # FRM-1001
    h_f2 = _login("sunita@shelfzero.in", "farmer123")  # FRM-1002

    # Idempotent notification emission with identical dedupe_key
    n1 = ntf.emit_notification(
        category="lot_freshness_risk",
        title="Tomato RSL Critical",
        message="Lot requires immediate cooling or sale.",
        recipient_role="farmer",
        recipient_org_id="FRM-1001",
        recipient_actor_id="FRM-1001",
        priority="HIGH",
        entity_type="lot",
        entity_id="LOT-NSK-104",
        dedupe_key="p3_test_dedupe_f1",
    )
    n2 = ntf.emit_notification(
        category="lot_freshness_risk",
        title="Tomato RSL Critical",
        message="Lot requires immediate cooling or sale.",
        recipient_role="farmer",
        recipient_org_id="FRM-1001",
        recipient_actor_id="FRM-1001",
        priority="HIGH",
        entity_type="lot",
        entity_id="LOT-NSK-104",
        dedupe_key="p3_test_dedupe_f1",
    )
    assert n1["notification_id"] == n2["notification_id"]
    assert n1["external_status"] == "not_configured"  # Never claims simulated external delivery!

    # Farmer 1 sees it; Farmer 2 cannot see or modify it
    r_list1 = client.get("/api/notifications", headers=h_f1)
    assert r_list1.status_code == 200
    assert any(n["notification_id"] == n1["notification_id"] for n in r_list1.json()["notifications"])
    assert r_list1.json()["delivery_channels"]["external_whatsapp_enabled"] is False

    r_list2 = client.get("/api/notifications", headers=h_f2)
    assert not any(n["notification_id"] == n1["notification_id"] for n in r_list2.json()["notifications"])

    r_forbid = client.patch(
        f"/api/notifications/{n1['notification_id']}",
        headers=h_f2,
        json={"read": True},
    )
    assert r_forbid.status_code == 403

    # Farmer 1 marks read and updates preference
    assert (
        client.patch(
            f"/api/notifications/{n1['notification_id']}",
            headers=h_f1,
            json={"read": True, "archive": True},
        ).status_code
        == 200
    )
    rp = client.put(
        "/api/notifications/preferences",
        headers=h_f1,
        json={
            "category": "weather_warning",
            "in_app_enabled": True,
            "min_priority": "HIGH",
            "external_opt_in": False,
            "preferred_language": "mr",
        },
    )
    assert rp.status_code == 200, rp.text
    assert rp.json()["preferred_language"] == "mr"


# ---------------------------------------------------------------------------
# P3.4 & P3.5 — Non-Mutating What-If & Deterministic Crisis Sandbox
# ---------------------------------------------------------------------------

def test_p3_what_if_and_crisis_sandbox_never_mutate_production_data():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=10.0)
    lot_id = lot["lot_id"]

    before_ledger = inv.get_inventory_lot(lot_id)
    assert before_ledger is not None
    before_hubs = {h.hub_id: sum(c.occupied_q for c in h.chambers) for h in state_manager.hubs}
    before_orders = len(wf_store.list_buyer_orders())

    rw = client.post(
        "/api/simulations/what-if",
        headers=h_f,
        json={
            "lot_id": lot_id,
            "hold_days": 3,
            "target_market_id": "APMC-MUM",
            "storage_tier": "solar",
            "include_weather_disruption": True,
        },
    )
    assert rw.status_code == 200, rw.text
    wdata = rw.json()
    assert "HYPOTHETICAL WHAT-IF SIMULATION" in wdata["hypothetical_notice"]
    keys = {s["scenario_id"] for s in wdata["scenarios"]}
    assert {
        "SELL_NOW",
        "STORE_DAYS",
        "ALT_MARKET",
        "POOLED_TRANSPORT",
        "DIRECT_TRANSPORT",
        "REDIRECT_PROCESSOR",
        "WEATHER_DISRUPTION",
    }.issubset(keys)

    # Run crisis sandbox twice and confirm deterministic output + zero mutation
    rc1 = client.post(
        "/api/simulations/crisis-sandbox",
        headers=h_f,
        json={"scenario": "compressor_fail"},
    )
    rc2 = client.post(
        "/api/simulations/crisis-sandbox",
        headers=h_f,
        json={"scenario": "compressor_fail"},
    )
    assert rc1.status_code == 200 and rc2.status_code == 200
    c1, c2 = rc1.json(), rc2.json()
    assert c1["simulation_mode"] == "SANDBOX_NON_MUTATING" and c1["requires_operator_execution"] is True
    assert c1["predicted_consequences"] == c2["predicted_consequences"]
    assert len(c1["affected_lots"]) == len(c2["affected_lots"])

    # Also test other crisis types accepted cleanly
    for sc in ["highway_closure", "vehicle_breakdown", "heavy_rainfall", "buyer_cancellation"]:
        assert (
            client.post("/api/simulations/crisis-sandbox", headers=h_op, json={"scenario": sc}).status_code
            == 200
        )

    after_ledger = inv.get_inventory_lot(lot_id)
    assert after_ledger is not None
    after_hubs = {h.hub_id: sum(c.occupied_q for c in h.chambers) for h in state_manager.hubs}
    assert after_ledger.available_qty_q == before_ledger.available_qty_q
    assert after_ledger.reserved_qty_q == before_ledger.reserved_qty_q
    assert after_hubs == before_hubs
    assert len(wf_store.list_buyer_orders()) == before_orders


# ---------------------------------------------------------------------------
# P3.6 — Operational Analytics KPI Accuracy & Anti-Double-Counting Across Splits
# ---------------------------------------------------------------------------

def test_p3_operational_analytics_no_double_counting_across_splits():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    base_analytics = build_operational_analytics(state_manager, role="farmer", org_id="FRM-1001", farmer_ctx_id="FRM-1001")
    base_harv = base_analytics["kpis"]["harvested_q"]

    # Harvest 10.0q
    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="potato", quantity_q=10.0)
    lot_id = lot["lot_id"]

    mid_analytics = build_operational_analytics(state_manager, role="farmer", org_id="FRM-1001", farmer_ctx_id="FRM-1001")
    assert abs(mid_analytics["kpis"]["harvested_q"] - (base_harv + 10.0)) < 1e-6

    # Split 4.0q out into a child lot — parent+child sum must STILL equal +10.0q total harvested!
    _parent_row, child_row = inv.split_inventory_lot(lot_id, split_qty_q=4.0, actor_id="AGG-01", actor_role="aggregator")
    after_split = build_operational_analytics(state_manager, role="farmer", org_id="FRM-1001", farmer_ctx_id="FRM-1001")
    assert abs(after_split["kpis"]["harvested_q"] - (base_harv + 10.0)) < 1e-6
    assert abs(after_split["kpis"]["available_q"] - (base_analytics["kpis"]["available_q"] + 10.0)) < 1e-6
    assert child_row.parent_lot_id == lot_id

    # Check API route supports crop and location filters (including non-farmer roles)
    r_api = client.get("/api/analytics/operations?crop=potato&days=30", headers=h_agg)
    assert r_api.status_code == 200, r_api.text
    pdata = r_api.json()
    assert pdata["scope"]["crop"] == "potato"
    assert "actual_ledger_metrics" in pdata["metric_provenance"]

    # Operator & Buyer analytics must handle SettlementRecord rows cleanly without attribute errors
    r_op = client.get("/api/analytics/operations?days=30", headers=h_op)
    assert r_op.status_code == 200, r_op.text
    h_buy = _login("buyer@shelfzero.in", "provider123")
    r_buy = client.get("/api/analytics/operations?days=30", headers=h_buy)
    assert r_buy.status_code == 200, r_buy.text


# ---------------------------------------------------------------------------
# P3.7 — Explainable AI Decision Support
# ---------------------------------------------------------------------------

def test_p3_ai_advisor_explainability_and_authorization():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")
    h_f2 = _login("sunita@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=6.0)
    lot_id = lot["lot_id"]

    # Farmer 2 must get 403 asking about Farmer 1's private lot
    assert (
        client.post(
            "/api/advisor/query",
            headers=h_f2,
            json={"question": "Should farmer sell or store?", "lot_id": lot_id},
        ).status_code
        == 403
    )

    for qtype in [
        "priority_lots",
        "suitable_buyer",
        "sell_or_store",
        "share_vehicle",
        "highway_closure",
        "compatible_storage",
        "surplus_recovery",
    ]:
        r = client.post(
            "/api/advisor/query",
            headers=h_f1,
            json={"question_type": qtype, "lot_id": lot_id},
        )
        assert r.status_code == 200, f"{qtype}: {r.text}"
        ans = r.json()
        assert ans["action_requires_confirmation"] is True
        assert ans["auto_executed"] is False
        assert ans["evidence"]
        assert ans["data_sources"]
        assert ans["assumptions"]
        assert ans["uncertainty"]


# ---------------------------------------------------------------------------
# P3.8 — IoT Device Auth, Range Validation, Deduplication & Data Integrations Audit
# ---------------------------------------------------------------------------

def test_p3_iot_device_auth_validation_dedupe_and_integrations_audit():
    h_op = _login("operator@shelfzero.in", "operator123")
    prev_secret = os.environ.get("SHELFZERO_IOT_SECRET")
    os.environ["SHELFZERO_IOT_SECRET"] = "test-esp32-secret-key"
    try:
        payload = {
            "node_id": "HUB-NSK-01",
            "temp_c": 14.2,
            "rh_pct": 85.0,
            "ethylene_ppm": 0.4,
            "door_open_sec": 5,
            "idempotency_key": "iot-dedupe-key-001",
            "device_id": "ESP32-NSK-09",
            "is_historical_replay": True,
        }
        # Wrong device key -> 401 and audit logged
        r_bad = client.post(
            "/api/iot/telemetry",
            headers={"X-Device-Key": "wrong-key"},
            json=payload,
        )
        assert r_bad.status_code == 401

        # Range violation -> 422 Pydantic validation
        r_range = client.post(
            "/api/iot/telemetry",
            headers={"X-Device-Key": "test-esp32-secret-key"},
            json={**payload, "temp_c": 140.0, "idempotency_key": "iot-bad-range"},
        )
        assert r_range.status_code == 422

        # Valid device key + historical replay accepted once, duplicate deduplicated
        r_ok = client.post(
            "/api/iot/telemetry",
            headers={"X-Device-Key": "test-esp32-secret-key"},
            json=payload,
        )
        assert r_ok.status_code == 200, r_ok.text
        assert r_ok.json()["duplicate"] is False
        assert r_ok.json()["source"] == "HISTORICAL_REPLAY"

        r_dup = client.post(
            "/api/iot/telemetry",
            headers={"X-Device-Key": "test-esp32-secret-key"},
            json=payload,
        )
        assert r_dup.status_code == 200
        assert r_dup.json()["duplicate"] is True

        r_audit = client.get("/api/data/integrations-audit", headers=h_op)
        assert r_audit.status_code == 200
        assert r_audit.json()["iot_security"]["device_key_configured"] is True
        assert any(a["action"] == "IOT_TELEMETRY_AUTH_FAILED" for a in client.get("/api/governance/audit-logs", headers=h_op).json())
    finally:
        if prev_secret is None:
            os.environ.pop("SHELFZERO_IOT_SECRET", None)
        else:
            os.environ["SHELFZERO_IOT_SECRET"] = prev_secret


# ---------------------------------------------------------------------------
# P3.9 — Governance Consents, Disputes & Cross-Module Order/Notification Flow
# ---------------------------------------------------------------------------

def test_p3_governance_consents_disputes_and_cross_module_flow():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_buy = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="onion", quantity_q=12.0)
    lot_id = lot["lot_id"]

    # Check consent registry & privacy guard (public verify defaults to redacted unless consented)
    r_pub = client.get(f"/api/public/verify/{lot_id}")
    assert r_pub.status_code == 200
    assert r_pub.json()["public_redacted"] is True
    assert "Redacted" in str(r_pub.json()["structured_events"])

    r_cons = client.get("/api/governance/consents", headers=h_f)
    assert r_cons.status_code == 200
    assert any(p["lot_id"] == lot_id for p in r_cons.json()["passport_consents"])

    # Create consignment -> buyer order -> notification emitted to farmer/aggregator -> dispute -> operator resolves
    farmer_says_yes(client, h_agg, h_f, lot_id, 6.0)
    con = client.post(
        "/api/consignments",
        headers=h_agg,
        json={"allocations": [{"lot_id": lot_id, "allocated_qty_q": 6.0}], "destination_id": "APMC-PUNE"},
    ).json()
    ord_resp = client.post(
        f"/api/consignments/{con['consignment_id']}/buyer-orders",
        headers=h_buy,
        json={"buyer_id": "BUY-HOT-01", "agreed_rate_inr_q": 2600.0, "agreed_qty_q": 6.0},
    )
    assert ord_resp.status_code in (200, 201), ord_resp.text
    order_id = ord_resp.json()["order_id"]

    # Raise dispute as buyer, attempt resolve as farmer (403), then resolve as operator
    r_dsp = client.post(
        "/api/governance/disputes",
        headers=h_buy,
        json={"order_id": order_id, "reason": "1q crate bruising during unload"},
    )
    assert r_dsp.status_code == 201, r_dsp.text
    dsp_id = r_dsp.json()["dispute_id"]

    assert (
        client.patch(
            f"/api/governance/disputes/{dsp_id}",
            headers=h_f,
            json={"status": "RESOLVED", "resolution_notes": "unauthorized"},
        ).status_code
        == 403
    )

    r_res = client.patch(
        f"/api/governance/disputes/{dsp_id}",
        headers=h_op,
        json={"status": "RESOLVED", "resolution_notes": "Verified weighing slip and credited Rs 450"},
    )
    assert r_res.status_code == 200, r_res.text
    assert r_res.json()["status"] == "RESOLVED"

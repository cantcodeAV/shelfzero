"""Tests for R8 ML integration endpoints and D03/D07 backlog fixes."""
import base64
import io

from fastapi.testclient import TestClient

from engines.logistics_economics import resolve_osrm_node_id
from main import app, state_manager


def test_d03_hub_ids_resolve_to_osrm_nodes():
    assert resolve_osrm_node_id("HUB-PMP-01") == "apmc_pimpalgaon"
    assert resolve_osrm_node_id("HUB-LSG-02") == "apmc_lasalgaon"
    assert resolve_osrm_node_id("HUB-SNR-03") == "apmc_sinnar"


def test_d07_decision_abstains_when_all_options_blocked():
    sm = state_manager
    orig_rsl = sm.lots["LOT-NSK-101"].rsl_hours
    try:
        sm.lots["LOT-NSK-101"].rsl_hours = 0.0
        report = sm.get_lot_decisions("LOT-NSK-101", hold_days=3)
        assert all(o.blocked for o in report.options)
        assert report.recommended_action.action == "ABSTAIN"
        assert report.recommended_action.target_market == "NONE"
    finally:
        sm.lots["LOT-NSK-101"].rsl_hours = orig_rsl


def test_r8_ml_endpoints():
    with TestClient(app) as client:
        st = client.get("/api/ml/status")
        assert st.status_code == 200
        body = st.json()
        assert body["speech_r7_parser"]["available"] is True
        assert body["biology_r4"]["status"] == "LEARNED_SURVIVAL_BLOCKED"

        th = client.get("/api/ml/thermal/predict", params={"temp_c": 7.5, "door_open": True})
        assert th.status_code == 200
        fc = th.json()["forecasts_c"]
        assert set(fc.keys()) == {"15m", "30m", "60m"}
        # DL-027: persistence deployed; door effect not modelled (no wrong-sign cooling)
        assert all(v == 7.5 for v in fc.values())
        assert th.json()["door_effect_modelled"] is False
        assert body["thermal_r5_rc"]["promoted_model"] == "persistence"
        assert body["vision_r3_tomato"]["rotten_detection_usable"] is False

        vp = client.post("/api/ml/voice/parse", json={"text": "दहा गोणी कांदा लासलगावला विकायचा आहे"})
        assert vp.status_code == 200
        slots = vp.json()["slots"]
        assert slots["crop"] == "onion"
        assert slots["qty_quintals"] == 5.0
        assert slots["mandi"] == "lasalgaon"
        assert slots["intent"] == "sell"

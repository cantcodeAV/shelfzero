from __future__ import annotations

from fastapi.testclient import TestClient

from data_loader import (
    get_freight_economics_dec2026,
    get_provenance_summary,
    is_data_pack_available,
)
from engines.decay_engine import (
    compute_vpd_transpiration_loss_pct,
    evaluate_biological_hazards,
)
from engines.iot_replay import get_all_waveforms_summary, get_replay_step
from engines.logistics_economics import (
    compare_corridor_routes,
    compute_apmc_deductions_per_q,
    get_geo_infrastructure_summary,
    lookup_osrm_leg,
)
from engines.price_forecaster import get_mandi_intelligence, train_and_forecast_crop
from engines.weather_service import (
    compute_evaporative_cooled_conditions,
    compute_stull_wet_bulb_c,
    get_corridor_weather_summary,
)
from main import app
from state import ShelfZeroStateManager


def test_data_pack_provenance_and_dec2026_tariff_override():
    assert is_data_pack_available() is True
    prov = get_provenance_summary()
    assert prov["zero_fake_data_certified"] is True
    assert prov["total_files"] >= 100
    assert prov["api_keys"]["offline_pack_ready"] is True

    econ = get_freight_economics_dec2026()
    assert econ["tariff_override_applied"] is True
    assert 98.8 <= econ["state_average_diesel_price"] <= 99.1
    assert econ["legacy_sept_2026_diesel_price"] == 92.45


def test_weather_solar_and_stull_wet_bulb():
    wx = get_corridor_weather_summary()
    assert wx["hubs_count"] == 6
    nashik = wx["hubs"][0]
    assert len(nashik["forecast_7d"]) == 7
    assert nashik["solar_intelligence"]["observations_count"] > 900
    assert nashik["era5_climatology"]["days_count"] > 900

    tw = compute_stull_wet_bulb_c(35.0, 35.0)
    assert 20.0 <= tw <= 25.0
    cooled_t, cooled_rh, demoted = compute_evaporative_cooled_conditions(35.0, 82.0, eta=0.75)
    assert demoted is True
    assert cooled_t < 35.0


def test_usda_biology_hazards_and_vpd_transpiration():
    loss = compute_vpd_transpiration_loss_pct(32.0, 40.0, 24.0, "tomato")
    assert loss > 0.5

    t_flags = evaluate_biological_hazards("tomato", 8.0, 90.0)
    assert any("Chilling Injury" in f for f in t_flags)

    o_flags = evaluate_biological_hazards("onion", 18.0, 78.0)
    assert any("Sprouting Zone" in f for f in o_flags)
    assert any("Black Mold" in f for f in o_flags)

    p_flags = evaluate_biological_hazards("potato", 2.5, 92.0, ethylene_exposure=0.5)
    assert any("Cold-Induced Sweetening" in f for f in p_flags)
    assert any("Ethylene" in f for f in p_flags)


def test_ceda_price_forecaster_and_mandi_intelligence():
    for crop in ("tomato", "onion", "potato"):
        fc = train_and_forecast_crop(crop, horizon_days=7)
        assert fc["model_available"] is True
        assert fc["training_observations"] >= 2400
        assert len(fc["days"]) == 7
        for d in fc["days"]:
            assert d["price_p10"] <= d["price_p50"] <= d["price_p90"]
            assert d["data_type"] == "FORECAST"

    intel = get_mandi_intelligence("tomato")
    assert intel["summary"]["live_markets_count"] >= 10
    assert len(intel["historical_monthly_trend"]) >= 12
    assert len(intel["seasonal_profile"]) == 12


def test_real_iot_waveform_replay_and_state_tick():
    wf = get_all_waveforms_summary()
    assert wf["door_open_waveform"]["available"] is True
    assert len(wf["door_open_waveform"]["points"]) >= 20
    assert wf["compressor_fail_waveform"]["available"] is True
    assert len(wf["compressor_fail_waveform"]["points"]) >= 20
    assert wf["tomato_co2_spoilage_profile"]["available"] is True

    pt = get_replay_step("door_open", 0)
    assert pt is not None and pt["provenance"] == "REAL_WAVEFORM_REPLAY"

    sm = ShelfZeroStateManager()
    res = sm.inject_crisis("door_open", "CHM-PMP-EVAP1")
    assert "REAL_WAVEFORM_REPLAY" in res.summary
    assert len(sm.active_waveform_replays) >= 1
    sm.simulation_tick(dt_hours=0.05)


def test_osrm_logistics_apmc_fees_and_geo_infrastructure():
    leg = lookup_osrm_leg("APMC-LSG", "APMC-PUNE")
    assert leg is not None
    assert leg["distance_km"] > 150.0
    assert leg["duration_hours"] > 2.5

    apmc_fee = compute_apmc_deductions_per_q("tomato", 1500.0, is_off_yard_processor=False)
    off_yard = compute_apmc_deductions_per_q("tomato", 1500.0, is_off_yard_processor=True)
    assert apmc_fee["adat_pct"] == 6.0
    assert off_yard["total_apmc_deduction_inr_q"] == 0.0

    routes = compare_corridor_routes("apmc_lasalgaon", "tomato", 10.0, day_of_week="Saturday")
    assert len(routes["routes"]) >= 5
    gultekdi = next(r for r in routes["routes"] if r["dest_id"] == "apmc_pune_gultekdi")
    assert gultekdi["closed_on_selected_day"] is True

    geo = get_geo_infrastructure_summary()
    assert geo["counts"]["verified_maharashtra_apmcs"] >= 80
    assert geo["counts"]["osm_corridor_facilities_total"] >= 500


def test_new_real_data_rest_endpoints():
    client = TestClient(app)
    for path in (
        "/api/data/provenance",
        "/api/config/domain",
        "/api/weather/corridor",
        "/api/mandi/intelligence?crop=tomato",
        "/api/iot/waveforms",
        "/api/geo/infrastructure",
        "/api/logistics/routes?origin=apmc_lasalgaon&crop=tomato&quantity_q=10",
    ):
        resp = client.get(path)
        assert resp.status_code == 200, f"Failed {path}: {resp.text}"


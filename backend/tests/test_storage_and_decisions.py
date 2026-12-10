import pytest

from engines.decision_engine import _score_net_quantiles
from engines.storage_advisor import check_chamber_compatibility, evaluate_storage_tiers
from state import ShelfZeroStateManager


def test_six_tier_storage_advisor_recommends_evaporative_for_fresh_tomato():
    sm = ShelfZeroStateManager()
    lot = sm.lots["LOT-NSK-101"]  # Fresh 6q Grade-A tomato (95.5h RSL)
    evals, rec = evaluate_storage_tiers(
        lot=lot,
        hold_days=3,
        hubs=sm.hubs,
        crops_cfg=sm.crops_cfg,
        tiers_cfg=sm.tiers_cfg,
    )
    assert len(evals) == 6
    tier_ids = [e.tier_id for e in evals]
    assert tier_ids == ["ambient", "zecc", "evaporative", "solar", "cold", "reefer"]

    # Ambient and ZECC fail 3-day tomato safety margin; Evaporative (₹8.5/q/day) is cheapest feasible
    ev_map = {e.tier_id: e for e in evals}
    assert ev_map["ambient"].feasible is False
    assert ev_map["zecc"].feasible is False
    assert ev_map["evaporative"].feasible is True
    assert ev_map["evaporative"].recommended is True
    assert rec == "evaporative"
    assert ev_map["evaporative"].savings_vs_ambient_inr_per_q > 2000.0
    # Cold storage at 4C must emit tomato chilling injury warning AND be marked infeasible
    assert any("Chilling injury" in w for w in ev_map["cold"].warnings)
    assert ev_map["cold"].feasible is False
    assert ev_map["cold"].acceleration_factor > 1.0


def test_chamber_compatibility_warnings_ethylene_and_onion():
    sm = ShelfZeroStateManager()
    # CHM-PMP-EVAP1 holds LOT-NSK-105 (tomato) and LOT-NSK-106 (potato) -> ethylene conflict
    evap_chamber = sm.hubs[0].chambers[0]
    warnings = check_chamber_compatibility(evap_chamber, sm.lots, sm.crops_cfg)
    assert any("Ethylene conflict" in w for w in warnings)

    # Book an onion lot into high-RH evaporative chamber -> triggers odor + high-RH alerts
    booked = sm.book_storage_slot("LOT-NSK-203", "CHM-PMP-EVAP1")
    assert any("Odor contamination" in w for w in booked.compatibility_warnings)
    assert any("High humidity" in w for w in booked.compatibility_warnings)


def test_decision_engine_scoring_formula_and_guardrails():
    # Verify exact Net Value/q and Option Score formula (lambda = 0.35)
    res = _score_net_quantiles(
        p_low=4500.0,
        p_med=4900.0,
        p_high=5280.0,
        spoilage_pct=8.0,
        c_storage=25.5,
        c_transport=200.0,
        c_handling=65.0,
        lambda_risk=0.35,
    )
    expected_med = round(4900.0 * 0.92 - 25.5 - 200.0 - 65.0, 2)
    expected_low = round(4500.0 * 0.92 - 25.5 - 200.0 - 65.0, 2)
    expected_score = round(expected_med - 0.35 * (expected_med - expected_low), 2)
    assert res["net_med"] == pytest.approx(expected_med, rel=1e-6)
    assert res["net_low"] == pytest.approx(expected_low, rel=1e-6)
    assert res["score"] == pytest.approx(expected_score, rel=1e-6)


def test_decision_report_recommends_store_then_sell_and_hard_blocks_zero_rsl():
    sm = ShelfZeroStateManager()
    report = sm.get_lot_decisions("LOT-NSK-101", hold_days=3, lambda_risk=0.35)
    assert report.recommended_storage_tier == "evaporative"
    assert report.recommended_action.action == "STORE_THEN_SELL"
    assert report.recommended_action.target_market == "APMC-PUNE"
    assert len(report.what_if_timeline) == 4
    assert [w.label for w in report.what_if_timeline] == ["Now", "+12h", "+24h", "+48h"]
    # At +48h ambient decay makes ShelfZero strictly beat Naive Baseline
    assert report.what_if_timeline[-1].delta_inr > 0

    # Deplete lot RSL to 1.0h -> multi-day STORE_THEN_SELL options must be hard-blocked
    sm.lots["LOT-NSK-101"].rsl_hours = 1.0
    low_rsl_report = sm.get_lot_decisions("LOT-NSK-101", hold_days=3)
    store_opts = [o for o in low_rsl_report.options if o.action == "STORE_THEN_SELL"]
    assert all(o.blocked for o in store_opts)
    assert all(o.rsl_end_hours == 0.0 for o in store_opts)


def test_availability_forecast_detects_tomato_glut_days():
    sm = ShelfZeroStateManager()
    fc = sm.get_availability_forecast(crop="all")
    assert set(fc.crops.keys()) == {"tomato", "onion", "potato"}
    tomato_fc = fc.crops["tomato"]
    assert len(tomato_fc.days) == 7
    assert len(tomato_fc.glut_days) >= 2
    assert tomato_fc.days[0].is_glut_day is True
    assert tomato_fc.days[1].is_glut_day is True
    assert tomato_fc.days[3].is_glut_day is False

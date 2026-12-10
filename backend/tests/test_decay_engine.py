import math
import pytest

from engines.decay_engine import (
    compute_acceleration_factor,
    compute_effective_rsl,
    compute_rh_penalty,
    compute_spoilage_pct,
    evaluate_risk_status,
    step_rsl,
)
from state import ShelfZeroStateManager


def test_rh_penalty_exact_spec_boundaries():
    # Tomato RH band: 85-95%
    assert compute_rh_penalty(85.0, 85.0, 95.0) == 0.0
    assert compute_rh_penalty(90.0, 85.0, 95.0) == 0.0
    assert compute_rh_penalty(95.0, 85.0, 95.0) == 0.0
    # 10% below min -> 0.02 * 10 = 0.20
    assert math.isclose(compute_rh_penalty(75.0, 85.0, 95.0), 0.20, rel_tol=1e-6)
    # 5% above max -> 0.02 * 5 = 0.10
    assert math.isclose(compute_rh_penalty(100.0, 85.0, 95.0), 0.10, rel_tol=1e-6)


def test_q10_acceleration_factor_all_three_crops():
    sm = ShelfZeroStateManager()
    tomato = sm.crops_cfg["tomato"]
    onion = sm.crops_cfg["onion"]
    potato = sm.crops_cfg["potato"]

    # At T_ref and in-band RH -> AF must equal exactly 1.0
    assert compute_acceleration_factor(12.0, 88.0, tomato) == 1.0
    assert compute_acceleration_factor(2.0, 68.0, onion) == 1.0
    assert compute_acceleration_factor(7.0, 92.0, potato) == 1.0

    # At T_ref + 10C and in-band RH -> AF must equal exactly Q10
    assert compute_acceleration_factor(22.0, 90.0, tomato) == pytest.approx(2.4, rel=1e-4)
    assert compute_acceleration_factor(12.0, 67.0, onion) == pytest.approx(1.8, rel=1e-4)
    assert compute_acceleration_factor(17.0, 93.0, potato) == pytest.approx(1.9, rel=1e-4)

    # Combined T + RH penalty check: Tomato at 22C, RH 75% (penalty 0.20) -> 2.4 * 1.2 = 2.88
    assert compute_acceleration_factor(22.0, 75.0, tomato) == pytest.approx(2.88, rel=1e-4)


def test_step_rsl_and_zero_floor():
    assert step_rsl(50.0, 2.0, 2.5) == pytest.approx(45.0, rel=1e-4)
    assert step_rsl(4.0, 3.0, 2.5) == 0.0  # never negative
    assert compute_spoilage_pct(0.0, 96.0) == 100.0
    assert compute_spoilage_pct(96.0, 96.0) < 2.0


def test_risk_triage_thresholds_and_excursions():
    # Margin = effective_rsl - eta
    assert evaluate_risk_status(rsl_hours=60.0, eta_hours=5.0, af=1.0) == "GREEN"   # margin 55 > 48
    assert evaluate_risk_status(rsl_hours=53.0, eta_hours=5.0, af=1.0) == "AMBER"   # margin 48 <= 48
    assert evaluate_risk_status(rsl_hours=17.0, eta_hours=5.0, af=1.0) == "AMBER"   # margin 12 >= 12
    assert evaluate_risk_status(rsl_hours=16.5, eta_hours=5.0, af=1.0) == "RED"     # margin 11.5 < 12
    assert evaluate_risk_status(rsl_hours=4.0, eta_hours=6.0, af=1.0) == "RED"      # RSL < ETA
    assert evaluate_risk_status(rsl_hours=0.0, eta_hours=1.0, af=1.0) == "RED"

    # Door open > 120s forces at least AMBER even if margin > 48h
    assert evaluate_risk_status(rsl_hours=80.0, eta_hours=5.0, af=1.0, door_open_sec=121) == "AMBER"
    assert evaluate_risk_status(rsl_hours=80.0, eta_hours=5.0, af=1.0, door_open_sec=120) == "GREEN"

    # Thermal spike (high AF) compresses effective_rsl and flips GREEN -> RED
    assert compute_effective_rsl(68.0, 5.2) < 14.0
    assert evaluate_risk_status(rsl_hours=68.0, eta_hours=6.5, af=5.2) == "RED"

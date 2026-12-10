from __future__ import annotations

from typing import Any, Dict, Optional

from models import Lot, RiskStatusType, TelemetryPoint


def compute_rh_penalty(rh_pct: float, rh_min: float, rh_max: float) -> float:
    """Exact spec RH penalty: 0 if RH in [rh_min, rh_max], else 0.02 * abs(RH - nearest_bound)."""
    if rh_min <= rh_pct <= rh_max:
        return 0.0
    if rh_pct < rh_min:
        return round(0.02 * (rh_min - rh_pct), 6)
    return round(0.02 * (rh_pct - rh_max), 6)


def compute_acceleration_factor(
    temp_c: float,
    rh_pct: float,
    crop_cfg: Dict[str, Any],
    ethylene_exposure: float = 0.0,
) -> float:
    """AF = Q10^((T - T_ref) / 10) * (1 + RH_Penalty), with optional ethylene stress multiplier."""
    q10 = float(crop_cfg["q10"])
    t_ref = float(crop_cfg["t_ref_c"])
    rh_min = float(crop_cfg["rh_min"])
    rh_max = float(crop_cfg["rh_max"])

    rh_penalty = compute_rh_penalty(rh_pct, rh_min, rh_max)
    af = (q10 ** ((temp_c - t_ref) / 10.0)) * (1.0 + rh_penalty)

    if ethylene_exposure > 0.0:
        # Ethylene exposure accelerates senescence/sprouting sharply in sensitive or overexposed lots
        af *= (1.0 + ethylene_exposure)

    return round(af, 4)


def step_rsl(rsl_hours: float, dt_hours: float, af: float) -> float:
    """RSL(t + dt) = max(0, RSL(t) - (dt * AF))."""
    return round(max(0.0, rsl_hours - (dt_hours * af)), 4)


def compute_effective_rsl(rsl_hours: float, af: float) -> float:
    """Wall-clock hours remaining at current thermal acceleration factor."""
    if rsl_hours <= 0.0:
        return 0.0
    return round(rsl_hours / max(af, 0.1), 2)


def compute_spoilage_pct(rsl_hours: float, base_rsl_hours: float) -> float:
    """Monotonic spoilage % curve coupled to biological RSL depletion."""
    if rsl_hours <= 0.0:
        return 100.0
    life_used = max(0.0, min(1.0, 1.0 - (rsl_hours / max(base_rsl_hours, 1.0))))
    base_loss = 1.0 + 7.5 * (life_used ** 1.3)
    cliff_loss = 0.0
    if rsl_hours < 6.0:
        cliff_loss = ((6.0 - rsl_hours) / 6.0) ** 2 * 45.0
    return round(min(100.0, base_loss + cliff_loss), 2)


def evaluate_risk_status(
    rsl_hours: float,
    eta_hours: float,
    af: float = 1.0,
    door_open_sec: int = 0,
    sensor_excursion: bool = False,
) -> RiskStatusType:
    """
    Spec Risk Triage (Margin = Effective_RSL - ETA):
      - RED: Margin < 12h or Effective_RSL < ETA or RSL <= 0
      - AMBER: 12h <= Margin <= 48h or minor sensor excursion or door_open > 120s
      - GREEN: Margin > 48h with no active excursions
    """
    effective_rsl = compute_effective_rsl(rsl_hours, af)
    margin = effective_rsl - eta_hours

    if rsl_hours <= 0.0 or effective_rsl < eta_hours or margin < 12.0:
        return "RED"
    if margin <= 48.0 or door_open_sec > 120 or sensor_excursion:
        return "AMBER"
    return "GREEN"


def apply_decay_tick(
    lot: Lot,
    dt_hours: float,
    crop_cfg: Dict[str, Any],
    ts_str: Optional[str] = None,
    record_history: bool = True,
) -> Lot:
    """Advance a lot's biological clock by dt_hours and refresh triage + spoilage."""
    af = compute_acceleration_factor(
        temp_c=lot.temp_c,
        rh_pct=lot.rh_pct,
        crop_cfg=crop_cfg,
        ethylene_exposure=lot.ethylene_exposure,
    )
    new_rsl = step_rsl(lot.rsl_hours, dt_hours, af)
    effective_rsl = compute_effective_rsl(new_rsl, af)
    spoilage = compute_spoilage_pct(new_rsl, float(crop_cfg["base_rsl_hours"]))
    risk = evaluate_risk_status(
        rsl_hours=new_rsl,
        eta_hours=lot.eta_hours,
        af=af,
        door_open_sec=lot.door_open_sec,
        sensor_excursion=lot.sensor_excursion,
    )

    lot.acceleration_factor = af
    lot.rsl_hours = round(new_rsl, 2)
    lot.effective_rsl_hours = effective_rsl
    lot.spoilage_pct = spoilage
    lot.risk_status = risk

    if record_history and ts_str is not None:
        lot.telemetry_history.append(
            TelemetryPoint(
                ts=ts_str,
                temp_c=round(lot.temp_c, 2),
                rh_pct=round(lot.rh_pct, 2),
                rsl_hours=lot.rsl_hours,
                af=af,
            )
        )
        if len(lot.telemetry_history) > 40:
            lot.telemetry_history = lot.telemetry_history[-40:]

    return lot

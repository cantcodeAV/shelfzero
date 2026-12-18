from __future__ import annotations

import math
from typing import Any, Dict, List, Optional

from data_loader import load_domain_config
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
    """AF = Q10^((T - T_ref) / 10) * (1 + RH_Penalty), with chilling-injury and ethylene stress multipliers."""
    q10 = float(crop_cfg["q10"])
    t_ref = float(crop_cfg["t_ref_c"])
    rh_min = float(crop_cfg["rh_min"])
    rh_max = float(crop_cfg["rh_max"])
    chill_temp = float(crop_cfg.get("chilling_injury_temp_c", -5.0))

    rh_penalty = compute_rh_penalty(rh_pct, rh_min, rh_max)
    af = (q10 ** ((temp_c - t_ref) / 10.0)) * (1.0 + rh_penalty)

    if temp_c < chill_temp:
        # Chilling injury accelerates post-harvest pitting/decay below crop threshold (e.g. Tomato <10°C)
        chill_delta = chill_temp - temp_c
        af = max(af, 1.0) * (1.0 + 0.18 * chill_delta)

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
    if life_used <= 0.0:
        return 0.0
    base_loss = 8.5 * (life_used ** 1.3)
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
    if lot.crisis_af_floor > 0.0:
        af = round(max(af, lot.crisis_af_floor), 4)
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


def compute_vpd_transpiration_loss_pct(
    temp_c: float,
    rh_pct: float,
    hours: float,
    crop_key: str,
) -> float:
    """
    Sastry/ASHRAE VPD-driven moisture transpiration weight loss (%) using verified
    kt_mg_per_kg_s_mpa from 05_verified_domain_configs/crop_biology_usda_ucdavis.json.
    """
    bio = load_domain_config("crop_biology_usda_ucdavis.json")
    crop_bio = bio.get("crops", {}).get(crop_key.lower(), {})
    kt = float(crop_bio.get("transpiration_sastry_ashrae", {}).get("kt_mg_per_kg_s_mpa", 60.0))
    # Saturation vapour pressure (kPa) via Tetens equation -> convert VPD to MPa
    es_kpa = 0.6108 * math.exp((17.27 * temp_c) / (temp_c + 237.3))
    vpd_mpa = max(0.0, es_kpa * (1.0 - max(0.0, min(100.0, rh_pct)) / 100.0)) / 1000.0
    # mg/kg/s -> % weight loss over duration (1% = 10,000 mg/kg)
    seconds = max(0.0, hours) * 3600.0
    loss_mg_per_kg = kt * vpd_mpa * seconds
    return round(min(25.0, loss_mg_per_kg / 10000.0), 3)


def evaluate_biological_hazards(
    crop_key: str,
    temp_c: float,
    rh_pct: float,
    ethylene_exposure: float = 0.0,
) -> List[str]:
    """
    Non-monotonic physiological hazard flags strictly grounded in USDA AH-66,
    UC Davis Postharvest Fact Sheets, and ICAR-DOGR trials.
    """
    bio = load_domain_config("crop_biology_usda_ucdavis.json")
    crop_bio = bio.get("crops", {}).get(crop_key.lower(), {})
    hazards = crop_bio.get("non_monotonic_hazards", {})
    flags: List[str] = []

    ck = crop_key.lower()
    if ck == "tomato":
        chill_mg = float(hazards.get("chilling_injury_threshold_c_mature_green", 12.5))
        if temp_c < chill_mg:
            flags.append(
                f"USDA AH-66 Chilling Injury: {temp_c}°C < {chill_mg}°C mature-green threshold (pitting & Alternaria risk)."
            )
    elif ck == "onion":
        sprout_zone = hazards.get("u_shaped_sprouting_danger_zone_c", [5.0, 25.0])
        mold_rh = float(hazards.get("black_mold_aspergillus_niger_rh_threshold_pct", 70.0))
        if len(sprout_zone) == 2 and sprout_zone[0] <= temp_c <= sprout_zone[1]:
            flags.append(
                f"ICAR-DOGR Sprouting Zone: {temp_c}°C inside {sprout_zone[0]}–{sprout_zone[1]}°C U-shaped sprouting band."
            )
        if rh_pct > mold_rh:
            flags.append(
                f"Aspergillus niger Black Mold Risk: RH {rh_pct}% exceeds {mold_rh}% dry-onion limit."
            )
    elif ck == "potato":
        cis_c = float(hazards.get("cold_induced_sweetening_threshold_c", 4.0))
        sprout_c = float(hazards.get("sprouting_acceleration_temp_c", 10.0))
        if temp_c < cis_c:
            flags.append(
                f"Cold-Induced Sweetening: {temp_c}°C < {cis_c}°C degrades chipping/fry quality."
            )
        elif temp_c > sprout_c:
            flags.append(
                f"Sprouting Acceleration: {temp_c}°C > {sprout_c}°C accelerates tuber sprouting."
            )
        if ethylene_exposure >= 0.25:
            flags.append(
                "USDA/AHDB Ethylene Sensitivity: >=0.25 ppm accelerates potato respiration (5–10x) & fry darkening."
            )

    return flags

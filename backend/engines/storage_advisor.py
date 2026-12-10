from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

from data_loader import load_domain_config
from engines.decay_engine import (
    compute_acceleration_factor,
    compute_spoilage_pct,
    evaluate_biological_hazards,
    step_rsl,
)
from engines.weather_service import (
    compute_dew_point_c,
    compute_evaporative_cooled_conditions,
    get_hub_weather_detail,
)
from models import Lot, StorageChamber, StorageHub, StorageTierEvaluation, StorageTierType


def get_tier_conditions(
    tier_cfg: Dict[str, Any],
    ambient_temp_c: float,
    ambient_rh_pct: float,
) -> Tuple[float, float]:
    """Resolve projected temperature and RH for a storage tier."""
    if tier_cfg["mode"] == "controlled":
        temp_c = float(tier_cfg["controlled_temp_c"])
        rh_pct = float(tier_cfg["controlled_rh_pct"])
    else:
        temp_c = ambient_temp_c + float(tier_cfg["temp_delta_c"])
        rh_pct = ambient_rh_pct + float(tier_cfg["rh_delta_pct"])
    rh_pct = max(20.0, min(98.0, rh_pct))
    return round(temp_c, 2), round(rh_pct, 2)


def compute_tier_available_capacity(
    tier_id: str,
    hubs: List[StorageHub],
    is_stationary: bool,
) -> float:
    """Total free quintal capacity for a given storage tier across all Nashik hubs."""
    if not is_stationary:
        # Reefer transit fleet capacity modeled separately from stationary chambers
        return 32.0
    free_q = 0.0
    for hub in hubs:
        for ch in hub.chambers:
            if ch.storage_tier == tier_id:
                free_q += max(0.0, ch.capacity_q - ch.occupied_q)
    return round(free_q, 2)


def evaluate_storage_tiers(
    lot: Lot,
    hold_days: int,
    hubs: List[StorageHub],
    crops_cfg: Dict[str, Any],
    tiers_cfg: Dict[str, Any],
    safety_margin_hours: Optional[float] = None,
) -> Tuple[List[StorageTierEvaluation], Optional[StorageTierType]]:
    """
    Simulate projected RSL across all 6 storage tiers over the target holding window.
    Filter to feasible stationary tiers (capacity >= lot qty AND rsl_end > safety_margin)
    and recommend the lowest-cost feasible tier with ₹/q saved vs naive ambient baseline.
    """
    crop_cfg = crops_cfg[lot.crop]
    base_rsl = float(crop_cfg["base_rsl_hours"])
    ref_price = float(crop_cfg["reference_price_inr_per_q"])
    ambient_temp = float(tiers_cfg["metadata"]["ambient_temp_c"])
    ambient_rh = float(tiers_cfg["metadata"]["ambient_rh_pct"])
    hold_hours = max(1, hold_days) * 24.0
    margin_req = safety_margin_hours if safety_margin_hours is not None else max(6.5, lot.eta_hours)

    # First compute naive ambient baseline net/q for savings comparison
    ambient_af = compute_acceleration_factor(ambient_temp, ambient_rh, crop_cfg)
    ambient_rsl_end = step_rsl(lot.rsl_hours, hold_hours, ambient_af)
    ambient_spoilage = compute_spoilage_pct(ambient_rsl_end, base_rsl)
    ambient_net_per_q = ref_price * (1.0 - ambient_spoilage / 100.0)

    evaluations: List[StorageTierEvaluation] = []
    feasible_stationary: List[StorageTierEvaluation] = []

    for tier in tiers_cfg["tiers"]:
        tier_id: StorageTierType = tier["tier_id"]
        is_stationary = bool(tier["stationary"])
        proj_temp, proj_rh = get_tier_conditions(tier, ambient_temp, ambient_rh)
        af = compute_acceleration_factor(proj_temp, proj_rh, crop_cfg)

        sim_hours = hold_hours if is_stationary else max(lot.eta_hours, 4.0)
        rsl_end = step_rsl(lot.rsl_hours, sim_hours, af)
        spoilage_end = compute_spoilage_pct(rsl_end, base_rsl)
        avail_cap = compute_tier_available_capacity(tier_id, hubs, is_stationary)

        if tier["billing_mode"] == "per_km":
            total_cost_per_q = round(
                (float(tier["cost_inr_per_km"]) * lot.distance_km) / max(lot.quantity_q, 1.0),
                2,
            )
        else:
            total_cost_per_q = round(float(tier["cost_inr_per_q_day"]) * hold_days, 2)

        warnings: List[str] = []
        biological_incompatible = False
        if lot.crop == "tomato" and proj_temp < float(crop_cfg["chilling_injury_temp_c"]):
            warnings.append(
                f"Chilling injury risk: {proj_temp}°C is below tomato threshold ({crop_cfg['chilling_injury_temp_c']}°C)."
            )
            biological_incompatible = True
        if lot.crop == "onion" and proj_rh > 75.0:
            warnings.append(
                f"High humidity ({proj_rh}%) risks onion sprouting and neck rot (optimal 65–70%)."
            )
            if proj_rh > 82.0:
                biological_incompatible = True
        if lot.crop == "potato" and proj_temp < 4.0:
            warnings.append(
                f"Cold-induced sweetening risk: {proj_temp}°C is below 4.0°C USDA/NHB processing threshold."
            )
        if tier_id == "cold":
            warnings.append(
                "CWC FY26–27 short-stay note: conventional cold stores often bill 1-month minimum (~₹557/q incl. handling)."
            )
        if tier_id in ("zecc", "evaporative") and ambient_rh > 75.0:
            eta = 0.75 if tier_id == "zecc" else 0.85
            stull_t, _, _ = compute_evaporative_cooled_conditions(ambient_temp, ambient_rh, eta=eta)
            warnings.append(
                f"Stull wet-bulb monsoon warning: high ambient RH ({ambient_rh}%) limits cooling to ~{stull_t}°C."
            )
        if tier_id == "solar":
            hub_wx = get_hub_weather_detail("lasalgaon")
            solar = hub_wx.get("solar_intelligence", {})
            if solar.get("recent_30d_kwh_m2_day") is not None:
                warnings.append(
                    f"NASA POWER Solar CaaS: {solar['recent_30d_kwh_m2_day']} kWh/m²/day ({solar['charging_status']}, 30h PCM backup)."
                )
        if not is_stationary:
            warnings.append("Transit-only refrigeration tier billed per km; not for multi-day stationary storage.")

        feasible = (
            is_stationary
            and not biological_incompatible
            and avail_cap >= lot.quantity_q
            and rsl_end > margin_req
        )

        tier_net_per_q = ref_price * (1.0 - spoilage_end / 100.0) - total_cost_per_q
        savings_vs_ambient = round(tier_net_per_q - ambient_net_per_q, 2)

        if not is_stationary:
            reason = f"Transit reefer at {proj_temp}°C (₹{tier['cost_inr_per_km']}/km); preserves RSL during haulage."
        elif biological_incompatible:
            reason = f"Infeasible (biological incompatibility): {warnings[0]}"
        elif avail_cap < lot.quantity_q:
            reason = f"Infeasible: insufficient free capacity ({avail_cap}q < {lot.quantity_q}q)."
        elif rsl_end <= margin_req:
            reason = (
                f"Infeasible: projected RSL after {hold_days}d drops to {round(rsl_end, 1)}h "
                f"(below {round(margin_req, 1)}h safety margin)."
            )
        else:
            reason = (
                f"Feasible at ₹{tier['cost_inr_per_q_day']}/q/day; retains {round(rsl_end, 1)}h RSL "
                f"(saves ₹{round(savings_vs_ambient, 0):,.0f}/q vs ambient)."
            )

        ev = StorageTierEvaluation(
            tier_id=tier_id,
            name=tier["name"],
            billing_mode=tier["billing_mode"],
            cost_inr_per_q_day=float(tier["cost_inr_per_q_day"]),
            cost_inr_per_km=tier.get("cost_inr_per_km"),
            projected_temp_c=proj_temp,
            projected_rh_pct=proj_rh,
            acceleration_factor=af,
            rsl_start_hours=round(lot.rsl_hours, 2),
            rsl_end_hours=round(rsl_end, 2),
            safety_margin_hours=round(margin_req, 2),
            available_capacity_q=avail_cap,
            feasible=feasible,
            recommended=False,
            total_storage_cost_inr_per_q=total_cost_per_q,
            spoilage_pct_end=spoilage_end,
            savings_vs_ambient_inr_per_q=savings_vs_ambient,
            warnings=warnings,
            reason=reason,
        )
        evaluations.append(ev)
        if feasible:
            feasible_stationary.append(ev)

    recommended_tier: Optional[StorageTierType] = None
    if feasible_stationary:
        # Select lowest-cost feasible stationary tier (tie-break by highest RSL retained)
        best = min(
            feasible_stationary,
            key=lambda e: (e.cost_inr_per_q_day, -e.rsl_end_hours),
        )
        best.recommended = True
        recommended_tier = best.tier_id

    return evaluations, recommended_tier


def check_chamber_compatibility(
    chamber: StorageChamber,
    lots_by_id: Dict[str, Lot],
    crops_cfg: Dict[str, Any],
) -> List[str]:
    """Run FEFO, ethylene, strong-odor, RH, and door-open diagnostics for a storage chamber."""
    warnings: List[str] = []
    chamber_lots = [lots_by_id[lid] for lid in chamber.lot_ids if lid in lots_by_id]
    crops_present = {l.crop for l in chamber_lots}

    has_ethylene_producer = any(crops_cfg[c]["ethylene_producer"] for c in crops_present)
    has_ethylene_sensitive = any(crops_cfg[c]["ethylene_sensitive"] for c in crops_present)
    has_strong_odor = any(crops_cfg[c]["strong_odor"] for c in crops_present)

    if has_ethylene_producer and has_ethylene_sensitive:
        warnings.append(
            "Ethylene conflict: Tomato (ethylene producer) co-stored with Potato (ethylene sensitive — induces sprouting)."
        )
    if has_strong_odor and len(crops_present) > 1:
        warnings.append(
            "Odor contamination risk: Onion (strong odor) sharing airspace with other crops."
        )
    if "onion" in crops_present and chamber.rh_pct > 75.0:
        warnings.append(
            f"High humidity ({chamber.rh_pct}%) alert for stored Onions (optimal 65–70%)."
        )
    if "tomato" in crops_present and chamber.temp_c < 10.0:
        warnings.append(
            f"Chilling injury risk for stored Tomatoes ({chamber.temp_c}°C < 10°C)."
        )
    if chamber.door_open_sec > 120:
        warnings.append(
            f"Door left open for {chamber.door_open_sec}s (>120s threshold) — active thermal excursion."
        )
    if chamber.ethylene_ppm >= 1.0:
        warnings.append(
            f"Elevated ethylene sensor reading ({chamber.ethylene_ppm} ppm) — vent chamber immediately."
        )
    dew_pt = compute_dew_point_c(chamber.temp_c, chamber.rh_pct)
    if (chamber.temp_c - dew_pt) <= 1.2 and chamber.rh_pct >= 92.0:
        warnings.append(
            f"Dew-point condensation risk: air {chamber.temp_c}°C is within {round(chamber.temp_c - dew_pt, 1)}°C of dew point ({dew_pt}°C)."
        )

    return warnings


def sort_lots_fefo(lots: List[Lot]) -> List[Lot]:
    """First-Expired-First-Out ordering strictly by lowest remaining shelf life."""
    return sorted(lots, key=lambda l: (l.effective_rsl_hours, l.rsl_hours, l.lot_id))

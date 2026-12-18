"""P3.4 What-If Decision Simulator & P3.5 Sandbox Crisis Simulator (strictly non-mutating)."""
from __future__ import annotations

import copy
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from engines.decay_engine import compute_acceleration_factor, compute_effective_rsl, evaluate_risk_status
from engines.logistics_economics import compute_apmc_deductions_per_q, lookup_osrm_leg
from engines.weather_intelligence import build_hub_weather_intelligence, resolve_hub_key_for_location

CRISIS_SCENARIOS = (
    "compressor_fail",
    "door_open",
    "excessive_humidity",
    "ethylene_exposure",
    "highway_closure",
    "vehicle_breakdown",
    "delayed_pickup",
    "heavy_rainfall",
    "buyer_cancellation",
)


def _get_reference_modal_price(state_mgr: Any, crop: str) -> float:
    crop_cfg = state_mgr.crops_cfg[crop]
    ref_price = float(crop_cfg["reference_price_inr_per_q"])
    try:
        from engines.price_forecaster import get_mandi_intelligence

        intel = get_mandi_intelligence(crop)
        med = intel.get("summary", {}).get("live_median_modal_inr_q")
        if med and float(med) > 0:
            return float(med)
    except Exception:
        pass
    return ref_price


def run_what_if_simulation(
    state_mgr: Any,
    lot_id: str,
    *,
    hold_days: int = 3,
    target_market_id: Optional[str] = None,
    storage_tier: Optional[str] = None,
    include_weather_disruption: bool = False,
) -> Dict[str, Any]:
    """Compare non-mutating hypothetical post-harvest scenarios for a single lot."""
    if lot_id not in state_mgr.lots:
        raise KeyError(f"Lot '{lot_id}' not found")

    lot = copy.deepcopy(state_mgr.lots[lot_id])
    crop_cfg = state_mgr.crops_cfg[lot.crop]
    q10 = float(crop_cfg.get("q10", 2.0))
    ref_t = float(crop_cfg.get("reference_temp_c", 12.0))
    handling_per_q = float(crop_cfg.get("handling_cost_inr_per_q", 35.0))
    base_price_q = _get_reference_modal_price(state_mgr, lot.crop)
    grade_mult = 1.0 if lot.grade == "A" else (0.90 if lot.grade == "B" else 0.78)
    qty = float(lot.quantity_q)

    markets = list(state_mgr.markets)
    primary_mkt = next((m for m in markets if m.market_id == (target_market_id or lot.destination_id)), markets[0])
    alt_markets = [m for m in markets if m.market_id != primary_mkt.market_id]
    best_alt_mkt = max(
        alt_markets,
        key=lambda m: float(m.price_multiplier.get(lot.crop, 1.0)),
        default=primary_mkt,
    )

    tiers_map = {t["tier_id"]: t for t in state_mgr.tiers_cfg["tiers"]}
    chosen_tier_id = storage_tier if storage_tier in tiers_map else (
        "solar" if lot.crop == "tomato" else "evaporative"
    )
    chosen_tier = tiers_map[chosen_tier_id]

    hub_key = resolve_hub_key_for_location(lot.location.node_id, lot.location.lat, lot.location.lng) or "pimpalgaon_baswant"
    wx = build_hub_weather_intelligence(hub_key)

    def _route_stats(dest_id: str) -> tuple[float, float]:
        leg = lookup_osrm_leg(lot.location.node_id, dest_id) or lookup_osrm_leg("HUB-PMP-01", dest_id)
        if leg and float(leg.get("distance_km", 0)) > 0:
            return float(leg["distance_km"]), float(leg["duration_hours"])
        return float(lot.distance_km or 160.0), float(lot.eta_hours or 4.0)

    def _build_scenario(
        scenario_id: str,
        title: str,
        *,
        price_mult: float,
        hold_h: float,
        sim_temp_c: float,
        sim_rh_pct: float,
        storage_cost_q_day: float,
        transport_per_q: float,
        is_off_yard: bool,
        trade_offs: str,
        extra_risk: str = "",
        base_price_override: Optional[float] = None,
    ) -> Dict[str, Any]:
        af = compute_acceleration_factor(sim_temp_c, sim_rh_pct, crop_cfg)
        # True Q10 physics: biological reference RSL divides by target condition acceleration factor (never multiplied by current_af!)
        wall_clock_rsl_h = compute_effective_rsl(float(lot.rsl_hours), af)
        projected_rsl_h = round(max(0.0, wall_clock_rsl_h - hold_h), 1)
        # Chilling injury penalty if crop stored below crop chilling floor (e.g. tomato <10C, potato <4C)
        min_safe = float(crop_cfg.get("chilling_injury_temp_c") or crop_cfg.get("chilling_threshold_c") or -5.0)
        chilling_risk = sim_temp_c < min_safe and lot.crop in ("tomato", "potato")

        deterioration_pct = round(min(45.0, (hold_h / max(wall_clock_rsl_h, 1.0)) * 22.0 + (8.0 if chilling_risk else 0.0)), 1)
        salable_qty = max(0.0, qty * (1.0 - deterioration_pct / 100.0))
        unit_price = (base_price_override if base_price_override is not None else base_price_q * price_mult) * grade_mult
        gross_rev = round(salable_qty * unit_price, 2)
        stor_cost = round(qty * storage_cost_q_day * (hold_h / 24.0), 2)
        trans_cost = round(qty * transport_per_q, 2)
        apmc_per_q = float(
            compute_apmc_deductions_per_q(lot.crop, unit_price, is_off_yard_processor=is_off_yard)["total_apmc_deduction_inr_q"]
        )
        hand_cost = round(salable_qty * (handling_per_q + apmc_per_q), 2)
        net_val = round(gross_rev - stor_cost - trans_cost - hand_cost, 2)

        feasible = True
        infeasible_reason = ""
        if chilling_risk:
            feasible = False
            infeasible_reason = f"Chilling injury risk: {sim_temp_c:.1f}C is below {lot.crop} safe floor ({min_safe}C)."
        elif projected_rsl_h < 4.0 and hold_h > 0:
            feasible = False
            infeasible_reason = f"Insufficient modeled shelf life after {int(hold_h)}h ({projected_rsl_h}h left)."

        band = round(max(600.0, gross_rev * 0.08), 0)
        return {
            "scenario_id": scenario_id,
            "title": title,
            "feasible": feasible,
            "infeasibility_reason": infeasible_reason,
            "revenue_inr": gross_rev,
            "storage_cost_inr": stor_cost,
            "transport_cost_inr": trans_cost,
            "handling_cost_inr": hand_cost,
            "deterioration_pct": deterioration_pct,
            "projected_rsl_hours": projected_rsl_h,
            "net_realization_inr": net_val,
            "uncertainty_band_inr": {"low": round(net_val - band, 2), "high": round(net_val + band, 2)},
            "assumptions": {
                "temp_c": round(sim_temp_c, 1),
                "rh_pct": round(sim_rh_pct, 1),
                "hold_hours": hold_h,
                "unit_price_inr_q": round(unit_price, 1),
                "q10_acceleration": round(af, 2),
            },
            "trade_offs": trade_offs if not extra_risk else f"{trade_offs} {extra_risk}",
            "simulation_mode": "HYPOTHETICAL_NON_MUTATING",
        }

    dist_prim, eta_prim = _route_stats(primary_mkt.market_id)
    dist_alt, eta_alt = _route_stats(best_alt_mkt.market_id)
    solo_cost_q = max(2000.0 / max(qty, 1.0), 175.0 + dist_prim * 0.55)
    pooled_cost_q = round(max(95.0, solo_cost_q * 0.58), 2)
    alt_solo_q = max(2200.0 / max(qty, 1.0), 180.0 + dist_alt * 0.55)

    hold_h = float(max(1, min(14, hold_days)) * 24)
    tier_temp = float(
        chosen_tier.get("controlled_temp_c")
        or (wx["current"]["fanpad_temp_c"] if chosen_tier_id == "evaporative" else wx["current"]["zecc_temp_c"])
    )
    tier_rh = float(chosen_tier.get("controlled_rh_pct") or wx["current"]["rh_pct"])
    tier_cost = float(chosen_tier.get("cost_inr_per_q_day", 12.0))

    # Find suitable off-yard processor for crop
    proc = next(
        (b for b in state_mgr.secondary_buyers if b.tier == 3 and lot.crop in b.accepted_crops),
        None,
    )
    proc_price = float(proc.offer_inr_per_q.get(lot.crop, base_price_q * 0.72)) if proc else round(base_price_q * 0.72, 1)

    scenarios: List[Dict[str, Any]] = [
        _build_scenario(
            "SELL_NOW",
            f"Sell Immediately at {primary_mkt.name}",
            price_mult=float(primary_mkt.price_multiplier.get(lot.crop, 1.0)),
            hold_h=eta_prim,
            sim_temp_c=lot.temp_c,
            sim_rh_pct=lot.rh_pct,
            storage_cost_q_day=0.0,
            transport_per_q=solo_cost_q,
            is_off_yard=False,
            trade_offs="Locks today's mandi rate immediately with lowest spoilage exposure, but pays full solo freight.",
        ),
        _build_scenario(
            "STORE_DAYS",
            f"Store {hold_days}d ({chosen_tier['name']}) then Sell",
            price_mult=float(primary_mkt.price_multiplier.get(lot.crop, 1.0)) * 1.05,
            hold_h=hold_h + eta_prim,
            sim_temp_c=tier_temp,
            sim_rh_pct=tier_rh,
            storage_cost_q_day=tier_cost,
            transport_per_q=solo_cost_q,
            is_off_yard=False,
            trade_offs="Targets short-term market stabilization while slowing Q10 decay, at storage fee + residual shrink risk.",
        ),
        _build_scenario(
            "ALT_MARKET",
            f"Divert to Alternative Mandi ({best_alt_mkt.name})",
            price_mult=float(best_alt_mkt.price_multiplier.get(lot.crop, 1.0)),
            hold_h=eta_alt,
            sim_temp_c=lot.temp_c + 1.0,
            sim_rh_pct=lot.rh_pct,
            storage_cost_q_day=0.0,
            transport_per_q=alt_solo_q,
            is_off_yard=False,
            trade_offs=f"Captures higher rate at {best_alt_mkt.name} over {round(dist_alt, 1)} km ({round(eta_alt, 1)}h transit).",
        ),
        _build_scenario(
            "POOLED_TRANSPORT",
            f"Share Pooled Vehicle to {primary_mkt.name}",
            price_mult=float(primary_mkt.price_multiplier.get(lot.crop, 1.0)),
            hold_h=eta_prim + 1.5,
            sim_temp_c=min(lot.temp_c, 16.0),
            sim_rh_pct=lot.rh_pct,
            storage_cost_q_day=0.0,
            transport_per_q=pooled_cost_q,
            is_off_yard=False,
            trade_offs="Cuts transport cost ~42% via multi-farmer milk-run load sharing (+1.5h consolidation wait).",
        ),
        _build_scenario(
            "DIRECT_TRANSPORT",
            f"Direct Dedicated Transport to {primary_mkt.name}",
            price_mult=float(primary_mkt.price_multiplier.get(lot.crop, 1.0)),
            hold_h=max(1.0, eta_prim - 0.5),
            sim_temp_c=lot.temp_c,
            sim_rh_pct=lot.rh_pct,
            storage_cost_q_day=0.0,
            transport_per_q=round(solo_cost_q * 1.15, 2),
            is_off_yard=False,
            trade_offs="Fastest point-to-point transit when urgency is critical, but carries unshared truck fixed cost.",
        ),
        _build_scenario(
            "REDIRECT_PROCESSOR",
            f"Redirect to Off-Yard Processor ({proc.name if proc else 'Local Agro-Processor'})",
            price_mult=1.0,
            hold_h=1.5,
            sim_temp_c=lot.temp_c,
            sim_rh_pct=lot.rh_pct,
            storage_cost_q_day=0.0,
            transport_per_q=round(max(75.0, solo_cost_q * 0.45), 2),
            is_off_yard=True,
            base_price_override=proc_price,
            trade_offs="Avoids APMC mandi commission (exempt off-yard) and eliminates long-haul spoilage risk for B/C grade lots.",
        ),
        _build_scenario(
            "WEATHER_DISRUPTION",
            f"Weather Disruption Sensitivity ({wx['name']} Heat/Rain +6h Delay)",
            price_mult=float(primary_mkt.price_multiplier.get(lot.crop, 1.0)) * (0.94 if include_weather_disruption or wx["current"]["precip_mm"] > 0 else 0.96),
            hold_h=eta_prim + 6.0,
            sim_temp_c=max(lot.temp_c, wx["current"]["temp_c"] + 2.5),
            sim_rh_pct=min(96.0, wx["current"]["rh_pct"] + 8.0),
            storage_cost_q_day=0.0,
            transport_per_q=round(solo_cost_q * 1.12, 2),
            is_off_yard=False,
            trade_offs="Stress-tests corridor rain delay (+6h) and higher ambient humidity against net realization.",
            extra_risk=f"Weather source: {wx['data_type']}.",
        ),
    ]

    sell_now_sc = next((s for s in scenarios if s["scenario_id"] == "SELL_NOW"), scenarios[0])
    baseline_net = float(sell_now_sc["net_realization_inr"])
    baseline_rsl = float(sell_now_sc["projected_rsl_hours"])
    for sc in scenarios:
        sc["delta_vs_sell_now_inr"] = round(float(sc["net_realization_inr"]) - baseline_net, 2)
        sc["changed_assumptions"] = {
            "temp_delta_c": round(float(sc["assumptions"]["temp_c"]) - float(lot.temp_c), 1),
            "hold_delta_h": round(float(sc["assumptions"]["hold_hours"]) - float(eta_prim), 1),
            "freight_delta_inr": round(float(sc["transport_cost_inr"]) - float(sell_now_sc["transport_cost_inr"]), 2),
        }

    scenarios_sorted = sorted(scenarios, key=lambda s: (not s["feasible"], -s["net_realization_inr"]))
    return {
        "lot_id": lot.lot_id,
        "crop": lot.crop,
        "quantity_q": qty,
        "grade": lot.grade,
        "current_rsl_hours": round(float(lot.effective_rsl_hours or compute_effective_rsl(lot.rsl_hours, lot.acceleration_factor)), 1),
        "baseline_summary": {
            "baseline_scenario_id": "SELL_NOW",
            "baseline_net_inr": baseline_net,
            "baseline_projected_rsl_hours": baseline_rsl,
            "lot_temp_c": round(float(lot.temp_c), 1),
            "lot_rh_pct": round(float(lot.rh_pct), 1),
            "primary_market_id": primary_mkt.market_id,
            "storage_tier": chosen_tier_id,
        },
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "hypothetical_notice": "HYPOTHETICAL WHAT-IF SIMULATION: Values below are modeled estimates and NEVER modify real inventory, bookings, or settlements.",
        "weather_context": {
            "hub_key": hub_key,
            "data_type": wx["data_type"],
            "source": wx["source"],
            "temp_c": wx["current"]["temp_c"],
            "rh_pct": wx["current"]["rh_pct"],
        },
        "recommended_scenario_id": scenarios_sorted[0]["scenario_id"] if scenarios_sorted else None,
        "scenarios": scenarios_sorted,
    }


def run_crisis_sandbox_simulation(
    state_mgr: Any,
    scenario: str,
    target_id: Optional[str] = None,
    farmer_ctx_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Deterministic non-mutating crisis & disruption sandbox across 9 agricultural failure modes."""
    clean_scenario = scenario.strip().lower()
    if clean_scenario not in CRISIS_SCENARIOS:
        raise ValueError(f"Unsupported crisis sandbox scenario '{scenario}'. Allowed: {', '.join(CRISIS_SCENARIOS)}")

    sandbox_lots = copy.deepcopy(list(state_mgr.lots.values()))
    if farmer_ctx_id:
        sandbox_lots = [l for l in sandbox_lots if l.is_real_batch and l.farmer_id == farmer_ctx_id]

    target = target_id or (state_mgr.hubs[0].hub_id if state_mgr.hubs else "HUB-01")
    affected: List[Dict[str, Any]] = []
    delay_h = 0.0
    cap_impact_q = 0.0
    temp_spike_c = 0.0
    rh_spike_pct = 0.0

    for lot in sandbox_lots:
        match = False
        if target_id and target_id in (lot.lot_id, lot.location.node_id, lot.destination_id):
            match = True
        elif not target_id:
            if clean_scenario in ("compressor_fail", "door_open", "excessive_humidity", "ethylene_exposure"):
                match = True
            elif clean_scenario in ("highway_closure", "vehicle_breakdown", "delayed_pickup", "heavy_rainfall"):
                match = True
            elif clean_scenario == "buyer_cancellation":
                match = lot.quantity_q > 0

        if not match:
            continue

        new_t = lot.temp_c
        new_rh = lot.rh_pct
        extra_delay = 0.0
        extra_msg = ""

        if clean_scenario == "compressor_fail":
            new_t = max(lot.temp_c, 22.0)
            temp_spike_c = max(temp_spike_c, new_t - lot.temp_c)
            cap_impact_q += lot.quantity_q
            extra_msg = "Cooling loss ramps chamber to ambient ~22C."
        elif clean_scenario == "door_open":
            new_t = lot.temp_c + 6.5
            new_rh = min(96.0, lot.rh_pct + 9.0)
            temp_spike_c = max(temp_spike_c, 6.5)
            extra_msg = "Sustained door-open infiltration raises Q10 decay and condensation risk."
        elif clean_scenario == "excessive_humidity":
            new_rh = max(lot.rh_pct, 92.0)
            rh_spike_pct = max(rh_spike_pct, new_rh - lot.rh_pct)
            extra_msg = "High RH (>90%) demotes evaporative cooling and accelerates rot."
        elif clean_scenario == "ethylene_exposure":
            extra_delay = 8.0
            extra_msg = "Ethylene build-up accelerates climacteric ripening by ~1.8x in mixed storage."
        elif clean_scenario in ("highway_closure", "heavy_rainfall"):
            extra_delay = 7.5 if clean_scenario == "highway_closure" else 5.0
            delay_h = max(delay_h, extra_delay)
            extra_msg = "Route blockage adds transit lag before market arrival."
        elif clean_scenario == "vehicle_breakdown":
            extra_delay = 6.0
            new_t = lot.temp_c + 4.5
            delay_h = max(delay_h, extra_delay)
            cap_impact_q += lot.quantity_q
            extra_msg = "Active truck offline; cargo heating until backup carrier dispatch."
        elif clean_scenario == "delayed_pickup":
            extra_delay = 4.5
            new_t = max(lot.temp_c, 23.5)
            delay_h = max(delay_h, extra_delay)
            extra_msg = "Farm-gate pickup wait leaves harvest in ambient shade longer."
        elif clean_scenario == "buyer_cancellation":
            extra_delay = 10.0
            delay_h = max(delay_h, extra_delay)
            cap_impact_q += lot.quantity_q
            extra_msg = "Booked commercial buyer pulled out; unallocated stock needs immediate fallback outlet."

        crop_cfg = state_mgr.crops_cfg[lot.crop]
        cur_af = max(0.25, compute_acceleration_factor(lot.temp_c, lot.rh_pct, crop_cfg))
        new_af = compute_acceleration_factor(new_t, new_rh, crop_cfg) * (1.8 if clean_scenario == "ethylene_exposure" else 1.0)
        sim_bio_rsl = max(0.0, float(lot.rsl_hours) - (extra_delay * new_af))
        sim_rsl = round(compute_effective_rsl(sim_bio_rsl, new_af), 1)
        sim_risk = evaluate_risk_status(sim_bio_rsl, lot.eta_hours + extra_delay, af=new_af)
        est_value = float(lot.shelfzero_net_inr or lot.quantity_q * float(crop_cfg["reference_price_inr_per_q"]))
        loss_at_risk = round(est_value * (0.45 if sim_risk == "RED" else (0.18 if sim_risk == "AMBER" else 0.05)), 2)

        affected.append(
            {
                "lot_id": lot.lot_id,
                "farmer_id": lot.farmer_id,
                "crop": lot.crop,
                "quantity_q": lot.quantity_q,
                "baseline_rsl_hours": round(lot.rsl_hours, 1),
                "baseline_effective_rsl_hours": round(float(lot.effective_rsl_hours or compute_effective_rsl(lot.rsl_hours, cur_af)), 1),
                "simulated_rsl_hours": sim_rsl,
                "baseline_risk": lot.risk_status,
                "simulated_risk": sim_risk,
                "value_at_risk_inr": loss_at_risk,
                "consequence": extra_msg,
            }
        )

    total_var = round(sum(a["value_at_risk_inr"] for a in affected), 2)
    expected_recovery = round(total_var * 0.78, 2)

    actions_by_scenario = {
        "compressor_fail": ["Divert affected cold lots to nearest solar/backup hub", "Trigger Tier 1/2 rapid commercial salvage for RED lots"],
        "door_open": ["Dispatch storage operator seal check", "Inspect exposed upper crates for condensation"],
        "excessive_humidity": ["Demote ZECC/evaporative recommendations; switch to ventilated crates or solar cold storage"],
        "ethylene_exposure": ["Separate tomato lots from high-ethylene mixed chambers immediately"],
        "highway_closure": ["Reroute trucks via NH-160 / Sinnar corridor or divert to Nashik local buyers"],
        "vehicle_breakdown": ["Dispatch standby carrier from nearest transporter pool and transfer cold cargo"],
        "delayed_pickup": ["Move harvest out of direct sun into wet-gunny pre-cooling until pickup"],
        "heavy_rainfall": ["Prioritize covered loading bays and delay open-tempo onion dispatches"],
        "buyer_cancellation": ["Run Surplus Rescue Tier 1/2 re-matching and re-allocate consignment shares"],
    }

    return {
        "scenario": clean_scenario,
        "target_id": target,
        "simulation_mode": "SANDBOX_NON_MUTATING",
        "requires_operator_execution": True,
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "affected_lots_count": len(affected),
        "affected_lots": affected,
        "capacity_impact_q": round(cap_impact_q, 2),
        "delivery_delay_hours": round(delay_h, 1),
        "predicted_consequences": f"{len(affected)} lot(s) impacted; estimated ₹{total_var:,.0f} value exposed without intervention.",
        "alternative_actions": actions_by_scenario.get(clean_scenario, []),
        "expected_recovery_inr": expected_recovery,
        "uncertainty_note": "Deterministic sandbox using Q10 biological scaling and static fallback assumptions (~+/-15% recovery variance). Production inventory was NOT modified.",
    }

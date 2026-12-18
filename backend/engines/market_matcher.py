"""P2.2 Intelligent Supply-to-Buyer Market Matching Engine."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import inventory_service as inv
import workflow_store as ws
from engines.decay_engine import compute_acceleration_factor, compute_spoilage_pct, step_rsl
from engines.logistics_economics import (
    compute_apmc_deductions_per_q,
    compute_vehicle_trip_cost,
    lookup_osrm_leg,
    resolve_osrm_node_id,
)
from engines.lot_intelligence import assess_lot_safety_eligibility
from engines.pooling_planner import haversine_km
from models import Lot


GRADE_RANK: Dict[str, int] = {"A": 3, "B": 2, "C": 1}


def _route_distance_and_eta(
    origin_lat: float, origin_lng: float, origin_node: str, dest_lat: float, dest_lng: float, dest_node: str
) -> tuple[float, float, str]:
    leg = lookup_osrm_leg(origin_node, dest_node)
    if leg and leg.get("distance_km", 0) > 0:
        return round(float(leg["distance_km"]), 1), round(max(0.3, float(leg["duration_hours"])), 2), "OSRM_ROAD_MATRIX"
    km = round(max(3.0, haversine_km(origin_lat, origin_lng, dest_lat, dest_lng) * 1.24), 1)
    return km, round(max(0.3, km / 38.0), 2), "HAVERSINE_ESTIMATED_ROAD"


def _is_demand_expired(needed_by: Optional[str]) -> bool:
    if not needed_by:
        return False
    raw = str(needed_by).strip()
    if "T" not in raw and not raw.endswith("Z"):
        return False
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt < datetime.now(timezone.utc)
    except Exception:
        return False


def evaluate_market_matches(state_mgr: Any, lot_id: str) -> Dict[str, Any]:
    """
    Evaluate real commercial buyer demands, Tier-2 buyers, discounted channels,
    store-then-sell alternatives, and mandi supply benchmarks for a lot.
    Does NOT auto-allocate inventory or create orders until confirmed by an authorized actor.
    """
    if lot_id not in state_mgr.lots:
        raise KeyError(f"Lot '{lot_id}' not found")
    lot: Lot = state_mgr.lots[lot_id]
    crop_cfg = state_mgr.crops_cfg[lot.crop]

    inv_lot = inv.get_inventory_lot(lot.lot_id)
    has_inventory_record = inv_lot is not None
    if inv_lot is None:
        authoritative_avail_q = 0.0
        reserved_q = 0.0
        allocated_q = 0.0
        inventory_status_flag = "MISSING_INVENTORY_RECORD"
        availability_note = "Inventory ledger record missing; supply cannot be matched or offered until inventory is registered."
    else:
        authoritative_avail_q = max(0.0, round(float(inv_lot.available_qty_q), 2))
        reserved_q = round(float(inv_lot.reserved_qty_q), 2)
        allocated_q = round(float(inv_lot.allocated_qty_q + inv_lot.dispatched_qty_q), 2)
        if authoritative_avail_q <= 1e-6:
            if reserved_q > 0:
                inventory_status_flag = "FULLY_RESERVED"
                availability_note = f"All {lot.quantity_q}q is currently reserved ({reserved_q}q); 0q available for new buyer matches."
            elif allocated_q > 0:
                inventory_status_flag = "FULLY_ALLOCATED"
                availability_note = f"All {lot.quantity_q}q is allocated or in transit ({allocated_q}q); 0q available for new buyer matches."
            elif float(inv_lot.sold_qty_q) + float(getattr(inv_lot, "rescued_qty_q", 0.0) or 0.0) + float(inv_lot.spoilage_loss_q) >= float(inv_lot.harvested_qty_q) - 1e-6:
                inventory_status_flag = "DEPLETED"
                availability_note = "Lot stock has already been sold, rescued, or depleted; 0q remaining."
            else:
                inventory_status_flag = "ZERO_AVAILABLE"
                availability_note = "Zero available inventory remaining for new matches."
        elif authoritative_avail_q < float(inv_lot.harvested_qty_q) - 1e-6:
            inventory_status_flag = "PARTIAL_AVAILABLE"
            availability_note = f"{authoritative_avail_q}q available of {inv_lot.harvested_qty_q}q harvested (partial availability preserved)."
        else:
            inventory_status_flag = "AVAILABLE"
            availability_note = f"{authoritative_avail_q}q available for procurement."

    qty_for_match = authoritative_avail_q
    has_available = has_inventory_record and qty_for_match > 1e-6
    safety = assess_lot_safety_eligibility(lot)
    lot_grade_rank = GRADE_RANK.get(lot.grade, 2)

    forecast = state_mgr.get_availability_forecast(crop=lot.crop)
    crop_fc = forecast.crops.get(lot.crop)
    day0_price = crop_fc.days[0].price_median_inr_q if crop_fc and crop_fc.days else float(crop_cfg["reference_price_inr_per_q"])
    day0_arrivals = crop_fc.days[0].total_supply_q if crop_fc and crop_fc.days else 0.0
    handling_q = float(crop_cfg.get("handling_cost_inr_per_q", 65.0))
    base_rsl = float(crop_cfg["base_rsl_hours"])
    af = max(
        float(getattr(lot, "acceleration_factor", 1.0) or 1.0),
        float(getattr(lot, "crisis_af_floor", 1.0) or 1.0),
        compute_acceleration_factor(lot.temp_c, lot.rh_pct, crop_cfg, lot.ethylene_exposure),
    )

    open_demands = [d for d in ws.list_buyer_demands(status="OPEN") if d.crop == lot.crop]
    demand_buyer_ids = {d.buyer_id for d in open_demands}
    buyer_caps = {c.buyer_id: float(c.remaining_capacity_q) for c in ws.list_buyer_capacities()}
    rejected_demands: List[Dict[str, Any]] = []
    candidates: List[Dict[str, Any]] = []

    # 1. Explicit Open Buyer Demands (Real Demand — never confused with mandi supply)
    for d in open_demands:
        if _is_demand_expired(d.needed_by):
            rejected_demands.append({
                "demand_id": d.demand_id,
                "buyer_name": d.buyer_name,
                "reason": f"Buyer delivery window expired ({d.needed_by}).",
            })
            continue
        req_rank = GRADE_RANK.get(d.grade, 2)
        if lot_grade_rank < req_rank:
            rejected_demands.append({
                "demand_id": d.demand_id,
                "buyer_name": d.buyer_name,
                "reason": f"Grade mismatch: lot is Grade {lot.grade} < buyer minimum Grade {d.grade}.",
            })
            continue
        if not safety["human_edible_eligible"]:
            rejected_demands.append({
                "demand_id": d.demand_id,
                "buyer_name": d.buyer_name,
                "reason": "Blocked by safety/edibility gate for human-consumption buyer demand.",
            })
            continue
        mkt = next((m for m in state_mgr.markets if m.market_id == d.destination_id), state_mgr.markets[0])
        km, eta_h, dist_src = _route_distance_and_eta(
            lot.location.lat, lot.location.lng, lot.location.node_id, mkt.lat, mkt.lng, mkt.market_id
        )
        feasible_rsl = eta_h < lot.effective_rsl_hours and step_rsl(lot.rsl_hours, eta_h, af) > 1.0
        matched_q = min(qty_for_match, float(d.qty_q)) if has_available else 0.0
        eff_feasible = has_available and feasible_rsl and matched_q > 1e-6
        fill_ratio = min(1.0, matched_q / max(0.1, float(d.qty_q))) if matched_q > 0 else 0.0
        rsl_arr = step_rsl(lot.rsl_hours, eta_h, af)
        spoil_pct = compute_spoilage_pct(rsl_arr, base_rsl) if eff_feasible else 100.0
        gross_raw = round(float(d.max_price_inr_q) * matched_q, 2)
        spoil_loss_inr = round(gross_raw * (spoil_pct / 100.0), 2) if eff_feasible else gross_raw
        veh_econ = compute_vehicle_trip_cost(km, matched_q or qty_for_match or 1.0, "pickup_1t", resolve_osrm_node_id(mkt.market_id) or "")
        transport_tot = round(float(veh_econ["total_trip_inr"]) * min(1.0, max(0.35, matched_q / 10.0)), 2) if matched_q > 0 else 0.0
        handling_tot = round(handling_q * matched_q, 2)
        total_ded = round(spoil_loss_inr + transport_tot + handling_tot, 2)
        net_total = round(max(0.0, gross_raw - total_ded), 2) if eff_feasible else 0.0
        qty_compat = (
            inventory_status_flag
            if not has_available
            else ("FULL_LOT_MATCH" if matched_q >= qty_for_match - 0.01 else f"PARTIAL_MATCH ({matched_q:.1f}q of {qty_for_match:.1f}q)")
        )
        score = round(
            (40.0 if eff_feasible else 0.0)
            + 25.0 * fill_ratio
            + (20.0 if lot_grade_rank >= req_rank else 0.0)
            + min(15.0, max(0.0, (net_total / max(1.0, matched_q * day0_price)) * 15.0)),
            1,
        ) if eff_feasible else 0.0
        feas_label = (
            f"UNAVAILABLE ({inventory_status_flag.replace('_', ' ')})"
            if not has_available
            else ("FEASIBLE" if feasible_rsl else f"INFEASIBLE (ETA {eta_h}h vs {lot.effective_rsl_hours:.1f}h effective RSL)")
        )
        candidates.append({
            "match_id": f"DEM-{d.demand_id}",
            "channel": "direct_buyer",
            "demand_classification": "REAL_BUYER_DEMAND",
            "target_id": d.buyer_id,
            "target_name": d.buyer_name,
            "demand_id": d.demand_id,
            "destination_id": d.destination_id,
            "crop": lot.crop,
            "required_grade": d.grade,
            "matched_qty_q": round(matched_q, 2),
            "buyer_requested_qty_q": float(d.qty_q),
            "offer_rate_inr_q": float(d.max_price_inr_q),
            "offer_valid_until": d.needed_by,
            "observed_at": d.created_at,
            "quantity_compatibility": qty_compat,
            "delivery_feasibility": feas_label,
            "feasible": eff_feasible,
            "matching_score": score,
            "estimated_net_realization_inr": net_total if eff_feasible else 0.0,
            "estimated_net_per_q": round(net_total / max(0.1, matched_q), 2) if (eff_feasible and matched_q > 0) else 0.0,
            "cost_breakdown": {
                "gross_value_inr": gross_raw,
                "spoilage_pct": round(spoil_pct, 1),
                "spoilage_loss_inr": spoil_loss_inr,
                "transport_inr": transport_tot,
                "storage_inr": 0.0,
                "handling_inr": handling_tot,
                "apmc_fee_inr": 0.0,
                "total_deductions_inr": total_ded,
                "route_km": km,
                "eta_hours": eta_h,
                "route_source": dist_src,
            },
            "why_it_matches": (
                f"Verified OPEN buyer demand {d.demand_id} from {d.buyer_name} for Grade {d.grade}+ {lot.crop} "
                f"up to ₹{d.max_price_inr_q:,.0f}/q ({d.needed_by}); zero APMC commission."
            ),
            "why_lower_ranked": None,
            "data_freshness": "LIVE_SQLITE_BUYER_DEMAND",
            "can_confirm_offer": eff_feasible,
        })

    # Track mismatched crops in open demands concisely for auditability
    for d in ws.list_buyer_demands(status="OPEN"):
        if d.crop != lot.crop:
            rejected_demands.append({
                "demand_id": d.demand_id,
                "buyer_name": d.buyer_name,
                "reason": f"Crop mismatch: buyer wants {d.crop}, lot is {lot.crop}.",
            })

    # 2. Alternative Registered Commercial / Processing Channels (Tier 2 & Tier 3, deduplicated against OPEN buyer_demands)
    for b in state_mgr.secondary_buyers:
        if lot.crop not in b.accepted_crops or b.tier == 4 or b.buyer_id in demand_buyer_ids:
            continue
        if b.tier == 2 and not safety["human_edible_eligible"]:
            rejected_demands.append({
                "demand_id": b.buyer_id,
                "buyer_name": b.name,
                "reason": "Blocked by human-edibility gate for discounted Tier-2 retail channel.",
            })
            continue
        if b.tier == 3 and not safety["processing_eligible"]:
            rejected_demands.append({
                "demand_id": b.buyer_id,
                "buyer_name": b.name,
                "reason": "Blocked by food-processing threshold for Tier-3 plant.",
            })
            continue
        live_cap = buyer_caps.get(b.buyer_id, float(b.intake_capacity_q))
        km, eta_h, dist_src = _route_distance_and_eta(
            lot.location.lat, lot.location.lng, lot.location.node_id, b.lat, b.lng, b.buyer_id
        )
        feasible_rsl = eta_h < lot.effective_rsl_hours and step_rsl(lot.rsl_hours, eta_h, af) > 1.0
        matched_q = min(qty_for_match, live_cap) if (has_available and live_cap > 1e-6) else 0.0
        eff_feasible = has_available and feasible_rsl and matched_q > 1e-6
        offer_q = float(b.offer_inr_per_q.get(lot.crop, day0_price * 0.78))
        rsl_arr = step_rsl(lot.rsl_hours, eta_h, af)
        spoil_pct = compute_spoilage_pct(rsl_arr, base_rsl) if eff_feasible else 100.0
        gross_raw = round(offer_q * matched_q, 2)
        spoil_loss_inr = round(gross_raw * (spoil_pct / 100.0), 2) if eff_feasible else gross_raw
        veh_econ = compute_vehicle_trip_cost(km, matched_q or 1.0, "pickup_1t", "")
        transport_tot = round(float(veh_econ["total_trip_inr"]) * min(1.0, max(0.35, matched_q / 10.0)), 2) if matched_q > 0 else 0.0
        handling_tot = round(handling_q * matched_q * 0.6, 2)
        total_ded = round(spoil_loss_inr + transport_tot + handling_tot, 2)
        net_total = round(max(0.0, gross_raw - total_ded), 2) if eff_feasible else 0.0
        channel = "discounted_selling" if (b.tier == 2 and offer_q < day0_price * 0.9) else ("processor_channel" if b.tier == 3 else "alternative_buyer")
        score = round(
            (35.0 if eff_feasible else 0.0)
            + 20.0 * min(1.0, matched_q / max(0.1, qty_for_match))
            + 15.0
            + min(15.0, max(0.0, (net_total / max(1.0, matched_q * day0_price)) * 15.0)),
            1,
        ) if eff_feasible else 0.0
        qty_compat = (
            inventory_status_flag
            if not has_available
            else ("ZERO_INTAKE_CAPACITY" if live_cap <= 1e-6 else ("FULL_LOT_MATCH" if matched_q >= qty_for_match - 0.01 else f"CAPPED_AT_{matched_q:.1f}q"))
        )
        feas_label = (
            f"UNAVAILABLE ({inventory_status_flag.replace('_', ' ')})"
            if not has_available
            else (
                "INFEASIBLE (Zero remaining buyer intake capacity)"
                if live_cap <= 1e-6
                else ("FEASIBLE" if feasible_rsl else f"INFEASIBLE (ETA {eta_h}h vs {lot.effective_rsl_hours:.1f}h effective RSL)")
            )
        )
        candidates.append({
            "match_id": f"BUY-{b.buyer_id}",
            "channel": channel,
            "demand_classification": "REGISTERED_BUYER_INTAKE" if b.tier == 2 else "PROCESSING_BUYER_INTAKE",
            "target_id": b.buyer_id,
            "target_name": b.name,
            "demand_id": None,
            "destination_id": b.buyer_id,
            "crop": lot.crop,
            "required_grade": "A/B" if b.tier == 2 else "Processing",
            "matched_qty_q": round(matched_q, 2),
            "buyer_requested_qty_q": round(live_cap, 2),
            "offer_rate_inr_q": offer_q,
            "offer_valid_until": "Corridor daily schedule",
            "observed_at": getattr(lot, "harvest_ts", ""),
            "quantity_compatibility": qty_compat,
            "delivery_feasibility": feas_label,
            "feasible": eff_feasible,
            "matching_score": score,
            "estimated_net_realization_inr": net_total if eff_feasible else 0.0,
            "estimated_net_per_q": round(net_total / max(0.1, matched_q), 2) if (eff_feasible and matched_q > 0) else 0.0,
            "cost_breakdown": {
                "gross_value_inr": gross_raw,
                "spoilage_pct": round(spoil_pct, 1),
                "spoilage_loss_inr": spoil_loss_inr,
                "transport_inr": transport_tot,
                "storage_inr": 0.0,
                "handling_inr": handling_tot,
                "apmc_fee_inr": 0.0,
                "total_deductions_inr": total_ded,
                "route_km": km,
                "eta_hours": eta_h,
                "route_source": dist_src,
            },
            "why_it_matches": (
                f"{b.name} ({b.category.replace('_', ' ')}, {km} km) offers ₹{offer_q:,.0f}/q with {live_cap:.0f}q capacity remaining."
            ),
            "why_lower_ranked": None,
            "data_freshness": "SEEDED_CORRIDOR_BUYER_RATE",
            "can_confirm_offer": False,
        })

    # 3. APMC Mandis — explicitly classified as Market Supply / Modal Reference (NOT committed buyer demand)
    if safety["human_edible_eligible"]:
        for mkt in state_mgr.markets:
            km, eta_h, dist_src = _route_distance_and_eta(
                lot.location.lat, lot.location.lng, lot.location.node_id, mkt.lat, mkt.lng, mkt.market_id
            )
            feasible_rsl = eta_h < lot.effective_rsl_hours and step_rsl(lot.rsl_hours, eta_h, af) > 1.0
            eff_feasible = has_available and feasible_rsl
            mult = float(mkt.price_multiplier.get(lot.crop, 1.0))
            rate_q = round(day0_price * mult, 2)
            ded = compute_apmc_deductions_per_q(lot.crop, rate_q, is_off_yard_processor=False)
            apmc_fee_tot = round(float(ded["total_apmc_deduction_inr_q"]) * qty_for_match, 2)
            veh_econ = compute_vehicle_trip_cost(km, qty_for_match or 1.0, "pickup_1t", resolve_osrm_node_id(mkt.market_id) or "")
            transport_tot = round(min(float(mkt.transport_cost_per_q) * qty_for_match, float(veh_econ["total_trip_inr"])), 2) if has_available else 0.0
            handling_tot = round(handling_q * qty_for_match, 2)
            rsl_arr = step_rsl(lot.rsl_hours, eta_h, af)
            spoil_pct = compute_spoilage_pct(rsl_arr, base_rsl) if eff_feasible else 100.0
            gross_raw = round(rate_q * qty_for_match, 2)
            spoil_loss_inr = round(gross_raw * (spoil_pct / 100.0), 2) if eff_feasible else gross_raw
            total_ded = round(spoil_loss_inr + apmc_fee_tot + transport_tot + handling_tot, 2)
            net_total = round(max(0.0, gross_raw - total_ded), 2) if eff_feasible else 0.0
            score = round(
                (30.0 if eff_feasible else 0.0)
                + 15.0
                + min(20.0, max(0.0, (net_total / max(1.0, qty_for_match * day0_price)) * 18.0)),
                1,
            ) if eff_feasible else 0.0
            feas_label = (
                f"UNAVAILABLE ({inventory_status_flag.replace('_', ' ')})"
                if not has_available
                else ("FEASIBLE" if feasible_rsl else f"INFEASIBLE (ETA {eta_h}h vs {lot.effective_rsl_hours:.1f}h effective RSL)")
            )
            candidates.append({
                "match_id": f"MKT-{mkt.market_id}",
                "channel": "alternative_mandi" if mkt.market_id != lot.destination_id else "current_mandi_benchmark",
                "demand_classification": "MARKET_SUPPLY_BENCHMARK_NOT_DEMAND",
                "target_id": mkt.market_id,
                "target_name": mkt.name,
                "demand_id": None,
                "destination_id": mkt.market_id,
                "crop": lot.crop,
                "required_grade": lot.grade,
                "matched_qty_q": round(qty_for_match, 2),
                "buyer_requested_qty_q": None,
                "offer_rate_inr_q": rate_q,
                "offer_valid_until": "Modal daily auction (uncommitted)",
                "observed_at": getattr(lot, "harvest_ts", ""),
                "quantity_compatibility": (
                    "OPEN_MANDI_AUCTION_NO_GUARANTEED_DEMAND"
                    if has_available
                    else inventory_status_flag
                ),
                "delivery_feasibility": feas_label,
                "feasible": eff_feasible,
                "matching_score": score,
                "estimated_net_realization_inr": net_total if eff_feasible else 0.0,
                "estimated_net_per_q": round(net_total / max(0.1, qty_for_match), 2) if (eff_feasible and qty_for_match > 0) else 0.0,
                "cost_breakdown": {
                    "gross_value_inr": gross_raw,
                    "spoilage_pct": round(spoil_pct, 1),
                    "spoilage_loss_inr": spoil_loss_inr,
                    "transport_inr": transport_tot,
                    "storage_inr": 0.0,
                    "handling_inr": handling_tot,
                    "apmc_fee_inr": apmc_fee_tot,
                    "total_deductions_inr": total_ded,
                    "route_km": km,
                    "eta_hours": eta_h,
                    "route_source": dist_src,
                },
                "why_it_matches": (
                    f"Modal APMC price ₹{rate_q:,.0f}/q with {day0_arrivals:,.0f}q/day corridor market arrivals (arrivals indicate market supply volume, not buyer demand commitment)."
                ),
                "why_lower_ranked": None,
                "data_freshness": "AGMARKNET_CEDA_MODELED_AND_SEED_ARRIVALS",
                "can_confirm_offer": False,
            })

    # 4. Sell Now vs Store & Sell Later comparison from decision_engine (only actionable when inventory > 0)
    if has_available:
        dec_report = state_mgr.get_lot_decisions(lot_id, hold_days=3 if lot.rsl_hours >= 72 else 2)
        store_opts = [o for o in dec_report.options if o.action == "STORE_THEN_SELL" and not o.blocked]
        sell_now_opts = [o for o in dec_report.options if o.action == "SELL_NOW" and not o.blocked]
        best_store = max(store_opts, key=lambda o: o.net_value_median_inr, default=None)
        best_sell_now = max(sell_now_opts, key=lambda o: o.net_value_median_inr, default=None)
        rec_strategy = dec_report.recommended_action.action if dec_report.recommended_action else "ABSTAIN"
    else:
        best_store = None
        best_sell_now = None
        rec_strategy = "UNAVAILABLE_NO_STOCK"

    feasible_candidates = [c for c in candidates if c["feasible"]]
    infeasible_candidates = [c for c in candidates if not c["feasible"]]
    feasible_candidates.sort(key=lambda c: (c["matching_score"], c["estimated_net_realization_inr"]), reverse=True)
    infeasible_candidates.sort(key=lambda c: (c["cost_breakdown"]["eta_hours"], c["target_name"]))
    candidates = feasible_candidates + infeasible_candidates

    verified_demands = [c for c in feasible_candidates if c["demand_classification"] == "REAL_BUYER_DEMAND"]
    alternative_channels = [c for c in feasible_candidates if c["demand_classification"] in ("REGISTERED_BUYER_INTAKE", "PROCESSING_BUYER_INTAKE")]
    mandi_benchmarks = [c for c in feasible_candidates if c["demand_classification"] == "MARKET_SUPPLY_BENCHMARK_NOT_DEMAND"]

    for bucket in (verified_demands, alternative_channels, mandi_benchmarks):
        b_top = bucket[0] if bucket else None
        for idx, c in enumerate(bucket):
            if idx > 0 and b_top:
                diff = round(b_top["estimated_net_realization_inr"] - c["estimated_net_realization_inr"], 0)
                c["why_lower_ranked"] = (
                    f"Ranked below {b_top['target_name']} within same category (score {c['matching_score']} vs {b_top['matching_score']}, net realization "
                    + (f"₹{abs(diff):,.0f} lower" if diff >= 0 else f"₹{abs(diff):,.0f} higher modal benchmark")
                    + ")."
                )

    return {
        "lot_id": lot_id,
        "crop": lot.crop,
        "grade": lot.grade,
        "total_lot_qty_q": round(float(lot.quantity_q), 2),
        "available_qty_q": authoritative_avail_q,
        "reserved_qty_q": reserved_q,
        "allocated_qty_q": allocated_q,
        "inventory_status": inventory_status_flag,
        "has_inventory_record": has_inventory_record,
        "availability_note": availability_note,
        "effective_rsl_hours": lot.effective_rsl_hours,
        "safety_eligibility": safety,
        "mandi_arrivals_disclaimer": (
            f"Today's corridor arrival baseline ({day0_arrivals:,.0f}q/day) measures market SUPPLY arriving at APMC yards, NOT committed buyer demand. "
            "Committed demand comes only from active buyer_demands or confirmed commercial orders."
        ),
        "sell_now_vs_store": {
            "best_sell_now": best_sell_now.model_dump() if best_sell_now else None,
            "best_store_and_sell": best_store.model_dump() if best_store else None,
            "recommended_strategy": rec_strategy,
        },
        "verified_buyer_demands": verified_demands,
        "alternative_channels": alternative_channels,
        "mandi_benchmarks": mandi_benchmarks,
        "excluded_infeasible": infeasible_candidates,
        "matches": candidates,
        "rejected_demands": rejected_demands,
        "auto_allocated": False,
        "epistemic_labels": {
            "buyer_demands": "LIVE_SQLITE_RECORDS",
            "mandi_prices": "MODELED_CQR_QUANTILE_FORECAST",
            "transport_costs": "OSRM_ROAD_MATRIX_AND_NHAI_APMC_TARIFFS",
        },
    }

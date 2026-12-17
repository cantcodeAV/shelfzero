"""P2.2 Intelligent Supply-to-Buyer Market Matching Engine."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

import inventory_service as inv
import workflow_store as ws
from engines.decay_engine import compute_acceleration_factor, compute_spoilage_pct, step_rsl
from engines.logistics_economics import compute_apmc_deductions_per_q, lookup_osrm_leg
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

    inv_lot = inv.ensure_inventory_lot(
        lot_id=lot.lot_id,
        farmer_id=lot.farmer_id,
        crop=lot.crop,
        grade=lot.grade,
        quantity_q=lot.quantity_q,
        location=lot.location.node_id,
        status=lot.status,
    )
    qty_for_match = float(inv_lot.available_qty_q) if inv_lot.available_qty_q > 0 else float(lot.quantity_q)
    safety = assess_lot_safety_eligibility(lot)
    lot_grade_rank = GRADE_RANK.get(lot.grade, 2)

    forecast = state_mgr.get_availability_forecast(crop=lot.crop)
    crop_fc = forecast.crops.get(lot.crop)
    day0_price = crop_fc.days[0].price_median_inr_q if crop_fc and crop_fc.days else float(crop_cfg["reference_price_inr_per_q"])
    day0_arrivals = crop_fc.days[0].total_supply_q if crop_fc and crop_fc.days else 0.0
    handling_q = float(crop_cfg.get("handling_cost_inr_per_q", 65.0))
    base_rsl = float(crop_cfg["base_rsl_hours"])
    af = compute_acceleration_factor(lot.temp_c, lot.rh_pct, crop_cfg, lot.ethylene_exposure)

    open_demands = [d for d in ws.list_buyer_demands(status="OPEN") if d.crop == lot.crop]
    rejected_demands: List[Dict[str, Any]] = []
    candidates: List[Dict[str, Any]] = []

    # 1. Explicit Open Buyer Demands (Real Demand — never confused with mandi supply)
    for d in open_demands:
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
        matched_q = min(qty_for_match, float(d.qty_q))
        fill_ratio = min(1.0, matched_q / max(0.1, float(d.qty_q)))
        rsl_arr = step_rsl(lot.rsl_hours, eta_h, af)
        spoil_pct = compute_spoilage_pct(rsl_arr, base_rsl) if feasible_rsl else 100.0
        transport_q = 200.0  # shared freight benchmark; solo would be higher
        gross_total = float(d.max_price_inr_q) * matched_q * (1.0 - spoil_pct / 100.0)
        transport_tot = transport_q * matched_q
        handling_tot = handling_q * matched_q
        net_total = round(max(0.0, gross_total - transport_tot - handling_tot), 2)
        qty_compat = (
            "FULL_LOT_MATCH" if matched_q >= qty_for_match - 0.01 else f"PARTIAL_MATCH ({matched_q:.1f}q of {qty_for_match:.1f}q)"
        )
        score = round(
            (40.0 if feasible_rsl else 0.0)
            + 25.0 * fill_ratio
            + (20.0 if lot_grade_rank >= req_rank else 0.0)
            + min(15.0, max(0.0, (net_total / max(1.0, matched_q * day0_price)) * 15.0)),
            1,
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
            "quantity_compatibility": qty_compat,
            "delivery_feasibility": "FEASIBLE" if feasible_rsl else f"INFEASIBLE (ETA {eta_h}h vs {lot.effective_rsl_hours:.1f}h effective RSL)",
            "feasible": feasible_rsl and inv_lot.available_qty_q > 0,
            "matching_score": score if feasible_rsl else round(score * 0.2, 1),
            "estimated_net_realization_inr": net_total if feasible_rsl else 0.0,
            "estimated_net_per_q": round(net_total / max(0.1, matched_q), 2) if feasible_rsl else 0.0,
            "cost_breakdown": {
                "transport_inr": round(transport_tot, 2),
                "storage_inr": 0.0,
                "handling_inr": round(handling_tot, 2),
                "apmc_fee_inr": 0.0,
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
            "can_confirm_offer": inv_lot.available_qty_q > 0 and feasible_rsl,
        })

    # Track mismatched crops in open demands concisely for auditability
    for d in ws.list_buyer_demands(status="OPEN"):
        if d.crop != lot.crop:
            rejected_demands.append({
                "demand_id": d.demand_id,
                "buyer_name": d.buyer_name,
                "reason": f"Crop mismatch: buyer wants {d.crop}, lot is {lot.crop}.",
            })

    # 2. Alternative Registered Commercial / Discounted Buyers (Tier 2 & Tier 3)
    for b in state_mgr.secondary_buyers:
        if lot.crop not in b.accepted_crops or b.tier == 4:
            continue
        if b.tier == 2 and not safety["human_edible_eligible"]:
            continue
        if b.tier == 3 and not safety["processing_eligible"]:
            continue
        km, eta_h, dist_src = _route_distance_and_eta(
            lot.location.lat, lot.location.lng, lot.location.node_id, b.lat, b.lng, b.buyer_id
        )
        feasible_rsl = eta_h < lot.effective_rsl_hours and step_rsl(lot.rsl_hours, eta_h, af) > 0.5
        offer_q = float(b.offer_inr_per_q.get(lot.crop, day0_price * 0.78))
        matched_q = min(qty_for_match, float(b.intake_capacity_q))
        rsl_arr = step_rsl(lot.rsl_hours, eta_h, af)
        spoil_pct = compute_spoilage_pct(rsl_arr, base_rsl) if feasible_rsl else 100.0
        transport_tot = round(max(250.0, km * 14.0), 2)
        handling_tot = round(handling_q * matched_q * 0.6, 2)
        net_total = round(max(0.0, offer_q * matched_q * (1.0 - spoil_pct / 100.0) - transport_tot - handling_tot), 2)
        channel = "discounted_selling" if (b.tier == 2 and offer_q < day0_price * 0.9) else ("processor_channel" if b.tier == 3 else "alternative_buyer")
        score = round(
            (35.0 if feasible_rsl else 0.0)
            + 20.0 * min(1.0, matched_q / max(0.1, qty_for_match))
            + 15.0
            + min(15.0, max(0.0, (net_total / max(1.0, matched_q * day0_price)) * 15.0)),
            1,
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
            "buyer_requested_qty_q": float(b.intake_capacity_q),
            "offer_rate_inr_q": offer_q,
            "quantity_compatibility": "FULL_LOT_MATCH" if matched_q >= qty_for_match - 0.01 else f"CAPPED_AT_{matched_q:.1f}q",
            "delivery_feasibility": "FEASIBLE" if feasible_rsl else f"INFEASIBLE (ETA {eta_h}h vs {lot.effective_rsl_hours:.1f}h effective RSL)",
            "feasible": feasible_rsl and inv_lot.available_qty_q > 0,
            "matching_score": score if feasible_rsl else round(score * 0.2, 1),
            "estimated_net_realization_inr": net_total if feasible_rsl else 0.0,
            "estimated_net_per_q": round(net_total / max(0.1, matched_q), 2) if feasible_rsl else 0.0,
            "cost_breakdown": {
                "transport_inr": transport_tot,
                "storage_inr": 0.0,
                "handling_inr": handling_tot,
                "apmc_fee_inr": 0.0,
                "route_km": km,
                "eta_hours": eta_h,
                "route_source": dist_src,
            },
            "why_it_matches": (
                f"{b.name} ({b.category.replace('_', ' ')}, {km} km) offers ₹{offer_q:,.0f}/q with {b.intake_capacity_q:.0f}q nominal intake."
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
            mult = float(mkt.price_multiplier.get(lot.crop, 1.0))
            rate_q = round(day0_price * mult, 2)
            ded = compute_apmc_deductions_per_q(lot.crop, rate_q, is_off_yard_processor=False)
            apmc_fee_tot = round(float(ded["total_apmc_deduction_inr_q"]) * qty_for_match, 2)
            transport_tot = round(float(mkt.transport_cost_per_q) * qty_for_match, 2)
            handling_tot = round(handling_q * qty_for_match, 2)
            rsl_arr = step_rsl(lot.rsl_hours, eta_h, af)
            spoil_pct = compute_spoilage_pct(rsl_arr, base_rsl) if feasible_rsl else 100.0
            net_total = round(
                max(0.0, rate_q * qty_for_match * (1.0 - spoil_pct / 100.0) - apmc_fee_tot - transport_tot - handling_tot),
                2,
            )
            score = round(
                (30.0 if feasible_rsl else 0.0)
                + 15.0
                + min(20.0, max(0.0, (net_total / max(1.0, qty_for_match * day0_price)) * 18.0)),
                1,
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
                "quantity_compatibility": "OPEN_MANDI_AUCTION_NO_GUARANTEED_DEMAND",
                "delivery_feasibility": "FEASIBLE" if feasible_rsl else f"INFEASIBLE (ETA {eta_h}h vs {lot.effective_rsl_hours:.1f}h effective RSL)",
                "feasible": feasible_rsl,
                "matching_score": score if feasible_rsl else round(score * 0.2, 1),
                "estimated_net_realization_inr": net_total if feasible_rsl else 0.0,
                "estimated_net_per_q": round(net_total / max(0.1, qty_for_match), 2) if feasible_rsl else 0.0,
                "cost_breakdown": {
                    "transport_inr": transport_tot,
                    "storage_inr": 0.0,
                    "handling_inr": handling_tot,
                    "apmc_fee_inr": apmc_fee_tot,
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

    # 4. Sell Now vs Store & Sell Later comparison from decision_engine
    dec_report = state_mgr.get_lot_decisions(lot_id, hold_days=3 if lot.rsl_hours >= 72 else 2)
    store_opts = [o for o in dec_report.options if o.action == "STORE_THEN_SELL" and not o.blocked]
    sell_now_opts = [o for o in dec_report.options if o.action == "SELL_NOW" and not o.blocked]
    best_store = max(store_opts, key=lambda o: o.net_value_median_inr, default=None)
    best_sell_now = max(sell_now_opts, key=lambda o: o.net_value_median_inr, default=None)

    candidates.sort(key=lambda c: (c["feasible"], c["matching_score"], c["estimated_net_realization_inr"]), reverse=True)
    top = candidates[0] if candidates else None
    for idx, c in enumerate(candidates):
        if idx > 0 and top:
            diff = round(top["estimated_net_realization_inr"] - c["estimated_net_realization_inr"], 0)
            c["why_lower_ranked"] = (
                f"Ranked below {top['target_name']} (score {c['matching_score']} vs {top['matching_score']}, net realization "
                + (f"₹{abs(diff):,.0f} lower" if diff >= 0 else f"subject to open auction uncertainty")
                + ")."
            )

    return {
        "lot_id": lot_id,
        "crop": lot.crop,
        "grade": lot.grade,
        "available_qty_q": inv_lot.available_qty_q,
        "effective_rsl_hours": lot.effective_rsl_hours,
        "safety_eligibility": safety,
        "mandi_arrivals_disclaimer": (
            f"Today's corridor arrival baseline ({day0_arrivals:,.0f}q/day) measures market SUPPLY arriving at APMC yards, NOT committed buyer demand. "
            "Committed demand comes only from active buyer_demands or confirmed commercial orders."
        ),
        "sell_now_vs_store": {
            "best_sell_now": best_sell_now.model_dump() if best_sell_now else None,
            "best_store_and_sell": best_store.model_dump() if best_store else None,
            "recommended_strategy": dec_report.recommended_action.action if dec_report.recommended_action else "ABSTAIN",
        },
        "matches": candidates,
        "rejected_demands": rejected_demands,
        "auto_allocated": False,
        "epistemic_labels": {
            "buyer_demands": "LIVE_SQLITE_RECORDS",
            "mandi_prices": "MODELED_CQR_QUANTILE_FORECAST",
            "transport_costs": "OSRM_ROAD_MATRIX_AND_NHAI_APMC_TARIFFS",
        },
    }

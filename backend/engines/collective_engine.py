"""P2.3 Collective Transport & Selling Engine (using OR-Tools CVRPTW + explicit farmer consent)."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

import inventory_service as inv
import workflow_store as ws
from engines.logistics_economics import compute_apmc_deductions_per_q
from engines.pooling_planner import plan_pooled_dispatch
from models import Lot


def discover_collective_candidates(state_mgr: Any, crop: Optional[str] = None) -> Dict[str, Any]:
    """Discover unallocated compatible farmer lots, excluded lots with reasons, open buyer demands, and available corridor vehicles."""
    lots_by_crop: Dict[str, List[Dict[str, Any]]] = {}
    excluded_lots: List[Dict[str, Any]] = []
    for lot in state_mgr.lots.values():
        if crop and lot.crop != crop:
            continue
        inv_lot = inv.get_inventory_lot(lot.lot_id)
        avail_q = float(inv_lot.available_qty_q) if inv_lot else 0.0
        reason: Optional[str] = None
        if lot.status in ("SOLD", "DELIVERED", "SETTLED", "PAID", "DISPOSED", "RESCUED", "IN_TRANSIT", "DISPATCHED"):
            reason = f"Lot status is {lot.status} (no longer open for pooling)"
        elif float(lot.effective_rsl_hours) <= 0.5:
            reason = f"Remaining shelf life too short ({lot.effective_rsl_hours:.1f}h <= 0.5h)"
        elif avail_q <= 0.1:
            reason = "Zero unreserved available quantity remaining"
        else:
            from engines.lot_intelligence import assess_lot_safety_eligibility
            safety = assess_lot_safety_eligibility(lot)
            if not safety["human_edible_eligible"]:
                reason = f"Food safety block: {'; '.join(safety['reasons']) or safety['safety_tier']}"
        if reason:
            excluded_lots.append({
                "lot_id": lot.lot_id,
                "farmer_name": lot.farmer_name,
                "crop": lot.crop,
                "grade": lot.grade,
                "status": lot.status,
                "available_qty_q": avail_q,
                "reason": reason,
            })
            continue
        lots_by_crop.setdefault(lot.crop, []).append({
            "lot_id": lot.lot_id,
            "farmer_id": lot.farmer_id,
            "farmer_name": lot.farmer_name,
            "village": lot.village or None,
            "crop": lot.crop,
            "grade": lot.grade,
            "available_qty_q": avail_q,
            "destination_id": lot.destination_id,
            "effective_rsl_hours": lot.effective_rsl_hours,
            "risk_status": lot.risk_status,
            "storage_tier": lot.storage_tier,
        })

    open_demands = [d.model_dump() for d in ws.list_buyer_demands(status="OPEN") if not crop or d.crop == crop]
    available_vehicles = [v.model_dump() for v in ws.list_vehicles() if v.available]
    return {
        "compatible_groups": [
            {
                "crop": c,
                "lot_count": len(items),
                "total_available_q": round(sum(i["available_qty_q"] for i in items), 2),
                "lots": items,
            }
            for c, items in lots_by_crop.items()
        ],
        "excluded_lots": excluded_lots,
        "open_buyer_demands": open_demands,
        "available_vehicles": available_vehicles,
    }


def plan_collective_transport_and_economics(
    state_mgr: Any,
    collective: Any,
    vehicle_id: Optional[str] = None,
    handling_fee_inr_q: float = 40.0,
    agreed_rate_inr_q: Optional[float] = None,
) -> tuple[Dict[str, Any], Dict[str, Dict[str, float]], Optional[str]]:
    """
    Plan pooled route over consented member lots via OR-Tools CVRPTW, verify vehicle capacity,
    shelf-life vs transit window, single-vehicle fit, and compute transparent per-farmer gross/freight/fees/expected-net estimates.
    Does not guarantee profit or fix prices.
    """
    consented_members = [m for m in collective.members if m.consent_status == "CONSENTED"]
    if not consented_members:
        raise ValueError("At least one farmer member must grant explicit consent before planning collective transport.")

    eff_vehicle_id = vehicle_id or collective.vehicle_id
    vehicles = ws.list_vehicles()
    veh = next((v for v in vehicles if v.vehicle_id == eff_vehicle_id), None) if eff_vehicle_id else None
    if eff_vehicle_id and not veh:
        raise KeyError(f"Vehicle '{eff_vehicle_id}' not found.")
    total_consented_q = round(sum(float(m.contributed_qty_q) for m in consented_members), 2)

    if veh is None:
        fitting = [v for v in vehicles if v.available and v.capacity_q >= total_consented_q]
        veh = min(fitting, key=lambda v: v.capacity_q, default=None)
    if veh is None:
        raise ValueError(
            f"No single available vehicle fits {total_consented_q:.1f}q consented cargo; split or add capacity."
        )
    if not veh.available:
        raise ValueError(f"Vehicle '{veh.vehicle_id}' is currently dispatched or unavailable.")
    if total_consented_q > veh.capacity_q + 1e-6:
        raise ValueError(
            f"Consented collective volume ({total_consented_q:.1f}q) exceeds {veh.name} capacity ({veh.capacity_q:.1f}q)."
        )

    # Prepare Lot slices with consented quantities & common destination so OR-Tools CVRPTW optimizes route
    pooled_lots: List[Lot] = []
    min_rsl_h = float("inf")
    for m in consented_members:
        if m.lot_id not in state_mgr.lots:
            raise KeyError(f"Member lot '{m.lot_id}' not found.")
        base_lot: Lot = state_mgr.lots[m.lot_id]
        inv_lot = inv.get_inventory_lot(m.lot_id)
        if inv_lot is None or m.contributed_qty_q > inv_lot.available_qty_q + 1e-6:
            avail_val = inv_lot.available_qty_q if inv_lot else 0.0
            raise ValueError(
                f"Lot {m.lot_id} only has {avail_val:.2f}q available vs {m.contributed_qty_q:.2f}q consented."
            )
        if base_lot.destination_id and base_lot.destination_id != collective.destination_id:
            raise ValueError(
                f"Lot {m.lot_id} targets {base_lot.destination_id}, which conflicts with collective destination {collective.destination_id}."
            )
        if veh.cooling_type == "cold" and base_lot.crop == "potato":
            raise ValueError(
                f"Chilling hazard: Cold-tier vehicle {veh.name} cannot transport potato lot {base_lot.lot_id} (<4°C sweetening risk)."
            )
        min_rsl_h = min(min_rsl_h, float(base_lot.effective_rsl_hours))
        pooled_lots.append(
            base_lot.model_copy(
                update={
                    "quantity_q": round(float(m.contributed_qty_q), 2),
                    "destination_id": collective.destination_id,
                }
            )
        )

    comparison = plan_pooled_dispatch(
        pooled_lots,
        state_mgr.markets,
        state_mgr.crops_cfg,
        truck_capacity_q=veh.capacity_q,
    )
    if len(comparison.routes) > 1 and eff_vehicle_id:
        raise ValueError(
            f"OR-Tools requires {len(comparison.routes)} routes/vehicles to serve consented stops; cannot assign single vehicle {veh.vehicle_id}."
        )
    max_eta_h = max(
        (round(r.total_distance_km / 38.0 + 0.5, 2) for r in comparison.routes),
        default=0.0,
    )
    if min_rsl_h < float("inf") and max_eta_h >= min_rsl_h:
        raise ValueError(
            f"Shelf-life transit window violation: estimated pooled transit {max_eta_h:.1f}h exceeds earliest expiry lot ({min_rsl_h:.1f}h effective RSL)."
        )

    # Reference rate (from linked buyer demand, explicit rate, or corridor forecast median; strictly indicative estimate)
    ref_rate = agreed_rate_inr_q
    if ref_rate is None and collective.buyer_demand_id:
        dem = ws.get_buyer_demand(collective.buyer_demand_id)
        if dem:
            ref_rate = float(dem.max_price_inr_q)
    if ref_rate is None:
        fc = state_mgr.get_availability_forecast(crop=collective.crop).crops.get(collective.crop)
        mkt = next((m for m in state_mgr.markets if m.market_id == collective.destination_id), None)
        base_p = fc.days[0].price_median_inr_q if fc and fc.days else float(state_mgr.crops_cfg[collective.crop]["reference_price_inr_per_q"])
        mult = float(mkt.price_multiplier.get(collective.crop, 1.0)) if mkt else 1.0
        ref_rate = round(base_p * mult, 2)

    is_direct_buyer = bool(collective.buyer_id or collective.buyer_demand_id)
    ded_q = (
        0.0
        if is_direct_buyer
        else float(compute_apmc_deductions_per_q(collective.crop, ref_rate, is_off_yard_processor=False)["total_apmc_deduction_inr_q"])
    )

    cost_by_lot: Dict[str, float] = {}
    stops: List[Dict[str, Any]] = []
    for route in comparison.routes:
        for slot in route.fefo_manifest:
            cost_by_lot[slot.lot_id] = float(slot.pooled_cost_inr)
            stops.append({
                "lot_id": slot.lot_id,
                "farmer_name": slot.farmer_name,
                "crop": slot.crop,
                "quantity_q": slot.quantity_q,
                "fefo_unload_order": slot.fefo_unload_order,
                "deck_zone": slot.deck_zone,
                "pooled_freight_inr": slot.pooled_cost_inr,
                "unpooled_freight_inr": slot.unpooled_cost_inr,
                "freight_savings_inr": slot.savings_inr,
            })

    econ_by_lot: Dict[str, Dict[str, float]] = {}
    for m in consented_members:
        q = float(m.contributed_qty_q)
        gross = round(q * ref_rate, 2)
        tr_fee = round(cost_by_lot.get(m.lot_id, q * 200.0), 2)
        other_fees = round(q * (handling_fee_inr_q + ded_q), 2)
        exp_net = round(max(0.0, gross - tr_fee - other_fees), 2)
        econ_by_lot[m.lot_id] = {
            "expected_gross_inr": gross,
            "expected_transport_inr": tr_fee,
            "expected_other_fees_inr": other_fees,
            "expected_net_inr": exp_net,
        }

    route_plan = {
        "solver_used": comparison.solver_used,
        "vehicle_id": veh.vehicle_id,
        "vehicle_name": veh.name,
        "vehicle_capacity_q": veh.capacity_q,
        "total_consented_qty_q": total_consented_q,
        "fill_rate_pct": round((total_consented_q / veh.capacity_q) * 100.0, 1),
        "reference_rate_inr_q": ref_rate,
        "is_estimate_disclaimer": "Expected net figures are indicative pre-settlement estimates; actual realization depends on buyer acceptance weight and final quality.",
        "pooled_cost_per_q": comparison.pooled_cost_per_q,
        "unpooled_cost_per_q": comparison.unpooled_cost_per_q,
        "freight_savings_pct": comparison.freight_savings_pct,
        "stops": stops,
        "waypoints": comparison.routes[0].waypoints if comparison.routes else [],
    }
    return route_plan, econ_by_lot, veh.vehicle_id

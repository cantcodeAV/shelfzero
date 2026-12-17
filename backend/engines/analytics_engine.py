"""P3.6 Authoritative Operational Analytics Engine (ledger-grounded, zero double counting)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import inventory_service as inv
import workflow_store as wf


def _parse_iso(ts: str) -> Optional[datetime]:
    if not ts:
        return None
    try:
        dt = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def build_operational_analytics(
    state_mgr: Any,
    *,
    role: str,
    org_id: str,
    farmer_ctx_id: Optional[str] = None,
    days: int = 30,
    crop_filter: Optional[str] = None,
    location_filter: Optional[str] = None,
) -> Dict[str, Any]:
    """Compute role-scoped KPIs strictly from inventory_lots, workflow records, and state."""
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=max(1, min(365, days)))

    # 1. Authoritative Inventory Ledger (each lot_id appears once; splits move qty parent -> child without inflating sum)
    all_inv = inv.list_inventory_lots()
    state_lots = state_mgr.lots

    filtered_inv: List[inv.InventoryLotRecord] = []
    for row in all_inv:
        if farmer_ctx_id and row.farmer_id != farmer_ctx_id:
            continue
        if crop_filter and row.crop.lower() != crop_filter.strip().lower():
            continue
        st_lot = state_lots.get(row.lot_id)
        if location_filter:
            loc_str = f"{row.current_location} {getattr(st_lot.destination_id, 'upper', lambda: '')() if st_lot else ''}".lower()
            if location_filter.strip().lower() not in loc_str:
                continue
        created_dt = _parse_iso(row.created_at)
        if created_dt and created_dt < cutoff:
            continue
        filtered_inv.append(row)

    # Deduplicate safety: keyed strictly by unique lot_id
    by_lot_id = {r.lot_id: r for r in filtered_inv}
    harvested_q = round(sum(r.harvested_qty_q for r in by_lot_id.values()), 2)
    available_q = round(sum(r.available_qty_q for r in by_lot_id.values()), 2)
    reserved_q = round(sum(r.reserved_qty_q for r in by_lot_id.values()), 2)
    allocated_q = round(sum(r.allocated_qty_q for r in by_lot_id.values()), 2)
    dispatched_q = round(sum(r.dispatched_qty_q for r in by_lot_id.values()), 2)
    sold_q = round(sum(r.sold_qty_q for r in by_lot_id.values()), 2)
    spoilage_q = round(sum(r.spoilage_loss_q for r in by_lot_id.values()), 2)

    risk_dist = {"GREEN": 0, "AMBER": 0, "RED": 0}
    age_hours_list: List[float] = []
    crop_breakdown: Dict[str, Dict[str, float]] = {}

    for lid, r in by_lot_id.items():
        st_lot = state_lots.get(lid)
        if st_lot:
            risk = st_lot.risk_status
            if risk in risk_dist:
                risk_dist[risk] += 1
            h_dt = _parse_iso(st_lot.harvest_ts)
            if h_dt:
                age_hours_list.append(max(0.0, (now - h_dt).total_seconds() / 3600.0))
        bucket = crop_breakdown.setdefault(r.crop, {"harvested_q": 0.0, "available_q": 0.0, "sold_q": 0.0, "spoilage_q": 0.0})
        bucket["harvested_q"] = round(bucket["harvested_q"] + r.harvested_qty_q, 2)
        bucket["available_q"] = round(bucket["available_q"] + r.available_qty_q, 2)
        bucket["sold_q"] = round(bucket["sold_q"] + r.sold_qty_q, 2)
        bucket["spoilage_q"] = round(bucket["spoilage_q"] + r.spoilage_loss_q, 2)

    avg_age_h = round(sum(age_hours_list) / len(age_hours_list), 1) if age_hours_list else 0.0

    # 2. Storage & Transport capacity utilization (role-scoped where applicable)
    hubs_scope = [
        h for h in state_mgr.hubs
        if role != "storage" or h.hub_id == org_id
    ]
    total_storage_cap = sum(ch.capacity_q for h in hubs_scope for ch in h.chambers)
    used_storage_cap = sum(ch.occupied_q + getattr(ch, "reserved_q", 0.0) for h in hubs_scope for ch in h.chambers)
    storage_util_pct = round((used_storage_cap / total_storage_cap) * 100.0, 1) if total_storage_cap > 0 else 0.0

    all_trips = wf.list_trips()
    all_vehicles = wf.list_vehicles()
    if role == "transport":
        vehicles = [v for v in all_vehicles if getattr(v, "owner_id", "") in ("", org_id)]
        veh_ids = {v.vehicle_id for v in vehicles}
        trips_all = [t for t in all_trips if t.vehicle_id in veh_ids]
    else:
        vehicles = all_vehicles
        trips_all = all_trips
    veh_cap = sum(v.capacity_q for v in vehicles)
    trip_load = sum(t.total_qty_q for t in trips_all if t.status not in ("CANCELLED", "FAILED_DELIVERY"))
    transport_util_pct = round(min(100.0, (trip_load / veh_cap) * 100.0), 1) if veh_cap > 0 else 0.0
    delivered_trips = [t for t in trips_all if t.status == "DELIVERED"]
    delivery_perf_pct = (
        round((len(delivered_trips) / len(trips_all)) * 100.0, 1) if trips_all else 0.0
    )

    # 3. Buyer demand fulfilment & settlements (deduplicated)
    demands = wf.list_buyer_demands(buyer_id=org_id if role == "buyer" else None)
    orders = wf.list_buyer_orders(buyer_id=org_id if role == "buyer" else None)
    total_dem_q = sum(d.qty_q for d in demands)
    fulfilled_q = sum(
        (o.received_qty_q if o.received_qty_q is not None else o.agreed_qty_q)
        for o in orders
        if o.status in ("ACCEPTED", "COMPLETED", "PARTIALLY_FULFILLED")
    )
    demand_fulfil_pct = round(min(100.0, (fulfilled_q / total_dem_q) * 100.0), 1) if total_dem_q > 0 else 0.0

    all_settlements = wf.list_settlements(farmer_id=farmer_ctx_id)
    buyer_order_ids = {o.order_id for o in orders}
    settlements = [
        s for s in all_settlements
        if (role != "buyer" or s.order_id in buyer_order_ids)
    ]
    settlement_status_counts: Dict[str, int] = {}
    farmer_net_realization_inr = 0.0
    for s in settlements:
        settlement_status_counts[s.status] = settlement_status_counts.get(s.status, 0) + 1
        if farmer_ctx_id:
            farmer_net_realization_inr += sum(
                sh.net_due_inr for sh in s.farmer_shares if sh.farmer_id == farmer_ctx_id
            )
        else:
            farmer_net_realization_inr += s.net_distributable_inr

    # 4. Rescue cascade realized & estimated recovery (actual rescue_operations table, scoped by visible lots)
    visible_lids = set(by_lot_id.keys())
    rescue_ops = [
        op for op in wf.list_rescue_operations()
        if op.status != "CANCELLED" and (not farmer_ctx_id or op.lot_id in visible_lids)
    ]
    seen_rescue_lots = set()
    qty_rescued_q = 0.0
    est_val_recovered_inr = 0.0
    for op in rescue_ops:
        if op.lot_id in seen_rescue_lots or op.tier >= 5:
            continue
        seen_rescue_lots.add(op.lot_id)
        qty_rescued_q += op.quantity_q
        est_val_recovered_inr += op.salvage_value_inr

    # 5. Trend buckets by lot creation date
    trend_map: Dict[str, Dict[str, float]] = {}
    for r in by_lot_id.values():
        day_key = (r.created_at or now.isoformat())[:10]
        b = trend_map.setdefault(day_key, {"harvested_q": 0.0, "sold_q": 0.0, "spoilage_q": 0.0})
        b["harvested_q"] = round(b["harvested_q"] + r.harvested_qty_q, 2)
        b["sold_q"] = round(b["sold_q"] + r.sold_qty_q, 2)
        b["spoilage_q"] = round(b["spoilage_q"] + r.spoilage_loss_q, 2)
    trends = [{"date": k, **v} for k, v in sorted(trend_map.items())]

    drilldown = [
        {
            "lot_id": r.lot_id,
            "crop": r.crop,
            "grade": r.grade,
            "harvested_q": r.harvested_qty_q,
            "available_q": r.available_qty_q,
            "reserved_q": r.reserved_qty_q,
            "allocated_q": r.allocated_qty_q,
            "sold_q": r.sold_qty_q,
            "spoilage_q": r.spoilage_loss_q,
            "location": r.current_location,
            "status": r.inventory_status,
        }
        for r in list(by_lot_id.values())[:40]
    ]

    return {
        "generated_at_utc": now.isoformat(),
        "scope": {"role": role, "org_id": org_id, "days": days, "crop": crop_filter, "location": location_filter},
        "kpis": {
            "harvested_q": harvested_q,
            "available_q": available_q,
            "reserved_and_allocated_q": round(reserved_q + allocated_q, 2),
            "dispatched_q": dispatched_q,
            "sold_q": sold_q,
            "spoilage_q": spoilage_q,
            "avg_lot_age_hours": avg_age_h,
            "storage_utilization_pct": storage_util_pct,
            "transport_utilization_pct": transport_util_pct,
            "buyer_demand_fulfilment_pct": demand_fulfil_pct,
            "farmer_net_realization_inr": round(farmer_net_realization_inr, 2),
            "quantity_rescued_q": round(qty_rescued_q, 2),
            "estimated_value_recovered_inr": round(est_val_recovered_inr, 2),
            "delivery_on_time_pct": delivery_perf_pct,
        },
        "freshness_risk_distribution": risk_dist,
        "settlement_status": settlement_status_counts,
        "crop_breakdown": [{"crop": k, **v} for k, v in sorted(crop_breakdown.items())],
        "trends": trends,
        "drilldown_records": drilldown,
        "metric_provenance": {
            "actual_ledger_metrics": [
                "harvested_q",
                "available_q",
                "reserved_and_allocated_q",
                "dispatched_q",
                "sold_q",
                "spoilage_q",
                "farmer_net_realization_inr",
                "settlement_status",
            ],
            "estimated_or_modeled_metrics": [
                "estimated_value_recovered_inr",
                "freshness_risk_distribution",
            ],
            "double_counting_guard": "Aggregated once per unique inventory lot_id (parent split quantities deducted cleanly at split time).",
        },
    }

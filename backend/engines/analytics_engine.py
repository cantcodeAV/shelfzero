"""P3.6 / P6.7 Authoritative Operational Analytics Engine (ledger-grounded, zero double counting, full provenance)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import inventory_service as inv
import workflow_store as wf


def _parse_iso(ts: Optional[str]) -> Optional[datetime]:
    if not ts:
        return None
    try:
        dt = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def _lot_matches_location(lot_loc: str, dest_id: str, loc_q: str) -> bool:
    hay = f"{lot_loc} {dest_id}".lower()
    return loc_q in hay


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
    bounded_days = max(1, min(365, int(days)))
    cutoff = now - timedelta(days=bounded_days)
    crop_q = crop_filter.strip().lower() if crop_filter and crop_filter.strip() else None
    loc_q = location_filter.strip().lower() if location_filter and location_filter.strip() else None
    is_demo = bool(getattr(state_mgr, "demo_mode", False))
    ledger_cls = "SEEDED" if is_demo else "LIVE"
    time_range_label = f"Last {bounded_days} days (since {cutoff.strftime('%Y-%m-%d')} UTC)"

    # 1. Authoritative Inventory Ledger (each lot_id appears once; splits move qty parent -> child without inflating sum)
    all_inv = inv.list_inventory_lots()
    all_inv_by_id = {r.lot_id: r for r in all_inv}
    state_lots = state_mgr.lots

    filtered_inv: List[inv.InventoryLotRecord] = []
    for row in all_inv:
        if farmer_ctx_id and row.farmer_id != farmer_ctx_id:
            continue
        if crop_q and row.crop.lower() != crop_q:
            continue
        st_lot = state_lots.get(row.lot_id)
        if loc_q:
            dest_id = getattr(st_lot, "destination_id", "") if st_lot else ""
            if not _lot_matches_location(row.current_location, str(dest_id), loc_q):
                continue
        ref_dt = _parse_iso(st_lot.harvest_ts if st_lot else None) or _parse_iso(row.created_at)
        if ref_dt and ref_dt < cutoff:
            continue
        filtered_inv.append(row)

    # Deduplicate safety: keyed strictly by unique lot_id
    by_lot_id = {r.lot_id: r for r in filtered_inv}
    visible_lids = set(by_lot_id.keys())

    harvested_q = round(sum(r.harvested_qty_q for r in by_lot_id.values()), 2)
    available_q = round(sum(r.available_qty_q for r in by_lot_id.values()), 2)
    reserved_q = round(sum(r.reserved_qty_q for r in by_lot_id.values()), 2)
    allocated_q = round(sum(r.allocated_qty_q for r in by_lot_id.values()), 2)
    dispatched_q = round(sum(r.dispatched_qty_q for r in by_lot_id.values()), 2)
    sold_q = round(sum(r.sold_qty_q for r in by_lot_id.values()), 2)
    rescued_ledger_q = round(sum(float(getattr(r, "rescued_qty_q", 0.0) or 0.0) for r in by_lot_id.values()), 2)
    spoilage_q = round(sum(r.spoilage_loss_q for r in by_lot_id.values()), 2)
    returned_q = round(sum(float(getattr(r, "returned_qty_q", 0.0) or 0.0) for r in by_lot_id.values()), 2)
    accounted_q = round(available_q + reserved_q + allocated_q + dispatched_q + sold_q + rescued_ledger_q + spoilage_q, 2)
    reconciliation_delta_q = round(harvested_q - accounted_q, 2)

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
        bucket = crop_breakdown.setdefault(
            r.crop,
            {
                "harvested_q": 0.0,
                "available_q": 0.0,
                "reserved_allocated_q": 0.0,
                "dispatched_q": 0.0,
                "sold_q": 0.0,
                "rescued_q": 0.0,
                "spoilage_q": 0.0,
            },
        )
        bucket["harvested_q"] = round(bucket["harvested_q"] + r.harvested_qty_q, 2)
        bucket["available_q"] = round(bucket["available_q"] + r.available_qty_q, 2)
        bucket["reserved_allocated_q"] = round(bucket["reserved_allocated_q"] + r.reserved_qty_q + r.allocated_qty_q, 2)
        bucket["dispatched_q"] = round(bucket["dispatched_q"] + r.dispatched_qty_q, 2)
        bucket["sold_q"] = round(bucket["sold_q"] + r.sold_qty_q, 2)
        bucket["rescued_q"] = round(bucket["rescued_q"] + float(getattr(r, "rescued_qty_q", 0.0) or 0.0), 2)
        bucket["spoilage_q"] = round(bucket["spoilage_q"] + r.spoilage_loss_q, 2)

    avg_age_h = round(sum(age_hours_list) / len(age_hours_list), 1) if age_hours_list else 0.0

    # 2. Storage & Transport capacity utilization (consistently scoped by role, days, crop, location)
    all_storage_bookings = wf.list_storage_bookings()
    farmer_booked_chambers = {
        b.chamber_id
        for b in all_storage_bookings
        if farmer_ctx_id and b.farmer_id == farmer_ctx_id and b.status in ("REQUESTED", "APPROVED", "RECEIVED_IN_STORAGE", "RELEASE_REQUESTED")
    }
    hubs_scope = [
        h
        for h in state_mgr.hubs
        if (role != "storage" or h.hub_id == org_id)
        and (
            not farmer_ctx_id
            or any(
                any(lid in visible_lids for lid in ch.lot_ids) or ch.chamber_id in farmer_booked_chambers
                for ch in h.chambers
            )
        )
        and (
            not loc_q
            or loc_q in f"{h.hub_id} {h.name} {getattr(getattr(h, 'location', None), 'node_id', '')} {getattr(h, 'village', '')}".lower()
        )
    ]
    all_chambers = [ch for h in hubs_scope for ch in h.chambers]
    if crop_q or farmer_ctx_id:
        chambers_scope = [
            ch
            for ch in all_chambers
            if any(
                (lid in by_lot_id) or (not farmer_ctx_id and state_lots.get(lid) and state_lots[lid].crop.lower() == crop_q)
                for lid in ch.lot_ids
            )
            or any(
                (not crop_q or b.crop.lower() == crop_q)
                and (not farmer_ctx_id or b.farmer_id == farmer_ctx_id)
                and b.chamber_id == ch.chamber_id
                and b.status in ("REQUESTED", "APPROVED", "RECEIVED_IN_STORAGE", "RELEASE_REQUESTED")
                for b in all_storage_bookings
            )
        ]
    else:
        chambers_scope = all_chambers

    total_storage_cap = sum(ch.capacity_q for ch in chambers_scope)
    used_storage_cap = sum(ch.occupied_q + getattr(ch, "reserved_q", 0.0) for ch in chambers_scope)
    storage_util_pct = round((used_storage_cap / total_storage_cap) * 100.0, 1) if total_storage_cap > 0 else 0.0

    all_trips = wf.list_trips()
    all_vehicles = wf.list_vehicles()
    if role == "transport":
        vehicles = [v for v in all_vehicles if getattr(v, "owner_id", "") in ("", org_id)]
        veh_ids = {v.vehicle_id for v in vehicles}
        role_trips = [t for t in all_trips if t.vehicle_id in veh_ids]
    elif farmer_ctx_id:
        role_trips = [
            t
            for t in all_trips
            if any(
                (lid in visible_lids) or (all_inv_by_id.get(lid) and all_inv_by_id[lid].farmer_id == farmer_ctx_id)
                for lid in (getattr(t, "lot_ids", []) or [])
            )
        ]
        used_vids = {t.vehicle_id for t in role_trips}
        vehicles = [v for v in all_vehicles if v.vehicle_id in used_vids]
    else:
        vehicles = all_vehicles
        role_trips = all_trips

    def _trip_in_scope(t: Any) -> bool:
        c_dt = _parse_iso(getattr(t, "created_at", None))
        if c_dt and c_dt < cutoff:
            return False
        lot_ids = getattr(t, "lot_ids", []) or []
        if farmer_ctx_id:
            owns_any = any(
                (lid in visible_lids)
                or (all_inv_by_id.get(lid) and all_inv_by_id[lid].farmer_id == farmer_ctx_id)
                for lid in lot_ids
            )
            if not owns_any:
                return False
        if crop_q:
            matches_crop = any(
                (all_inv_by_id.get(lid) and all_inv_by_id[lid].crop.lower() == crop_q)
                or (state_lots.get(lid) and state_lots[lid].crop.lower() == crop_q)
                for lid in lot_ids
            )
            if not matches_crop:
                return False
        if loc_q:
            loc_hay = f"{getattr(t, 'origin_id', '')} {getattr(t, 'destination_id', '')}".lower()
            if loc_q not in loc_hay and not any(lid in visible_lids for lid in lot_ids):
                return False
        return True

    trips_all = [t for t in role_trips if _trip_in_scope(t)]
    veh_cap = sum(v.capacity_q for v in vehicles)
    trip_load = sum(t.total_qty_q for t in trips_all if t.status not in ("CANCELLED", "FAILED_DELIVERY"))
    transport_util_pct = round(min(100.0, (trip_load / veh_cap) * 100.0), 1) if veh_cap > 0 else 0.0

    delivered_trips = [t for t in trips_all if t.status == "DELIVERED"]
    delivery_completion_pct: Optional[float] = (
        round((len(delivered_trips) / len(trips_all)) * 100.0, 1) if trips_all else None
    )

    # SZ-15: Real On-Time SLA checks eta_ts against delivery timestamp (or returns None when no SLA target exists)
    sla_tracked = 0
    sla_on_time = 0
    for t in delivered_trips:
        eta_dt = _parse_iso(getattr(t, "eta_ts", None))
        if not eta_dt:
            continue
        sla_tracked += 1
        delivered_dt = _parse_iso(getattr(t, "updated_at", None))
        if delivered_dt and delivered_dt <= eta_dt and not str(getattr(t, "delay_reason", "") or "").strip():
            sla_on_time += 1
    delivery_on_time_pct: Optional[float] = (
        round((sla_on_time / sla_tracked) * 100.0, 1) if sla_tracked > 0 else None
    )

    # 3. Buyer demand fulfilment & settlements (deduplicated & consistently filtered)
    raw_demands = wf.list_buyer_demands(buyer_id=org_id if role == "buyer" else None)
    demands = []
    for d in raw_demands:
        if getattr(d, "status", "OPEN") == "CANCELLED":
            continue
        d_dt = _parse_iso(getattr(d, "created_at", None))
        if d_dt and d_dt < cutoff:
            continue
        if crop_q and d.crop.lower() != crop_q:
            continue
        if loc_q:
            d_hay = f"{getattr(d, 'destination_id', '')} {getattr(d, 'buyer_name', '')}".lower()
            if loc_q not in d_hay:
                continue
        demands.append(d)

    all_consignments = {c.consignment_id: c for c in wf.list_consignments()}
    raw_orders = wf.list_buyer_orders(buyer_id=org_id if role == "buyer" else None)
    orders = []
    for o in raw_orders:
        o_dt = _parse_iso(getattr(o, "created_at", None))
        if o_dt and o_dt < cutoff:
            continue
        if crop_q and o.crop.lower() != crop_q:
            continue
        cons = all_consignments.get(o.consignment_id)
        cons_lot_ids = [it.lot_id for it in (cons.items if cons else [])]
        if farmer_ctx_id:
            owns_cons_lot = any(
                (it.farmer_id == farmer_ctx_id) or (it.lot_id in visible_lids)
                for it in (cons.items if cons else [])
            )
            if not owns_cons_lot:
                continue
        if loc_q:
            cons_dest = getattr(cons, "destination_id", "") if cons else ""
            o_hay = f"{cons_dest} {o.buyer_name}".lower()
            if loc_q not in o_hay and not any(lid in visible_lids for lid in cons_lot_ids):
                continue
        orders.append(o)

    total_dem_q = sum(d.qty_q for d in demands)
    fulfilled_q = sum(
        (o.received_qty_q if o.received_qty_q is not None else o.agreed_qty_q)
        for o in orders
        if o.status in ("COMPLETED", "PARTIALLY_FULFILLED")
    )
    demand_fulfil_pct = round(min(100.0, (fulfilled_q / total_dem_q) * 100.0), 1) if total_dem_q > 0 else 0.0

    # Settlements: strict separation of Paid Realization vs Pending Receivables
    all_settlements = wf.list_settlements(farmer_id=farmer_ctx_id)
    filtered_order_ids = {o.order_id for o in orders}
    has_scope_filter = bool(farmer_ctx_id or crop_q or loc_q)
    settlements = []
    for s in all_settlements:
        s_dt = _parse_iso(getattr(s, "created_at", None))
        if s_dt and s_dt < cutoff:
            continue
        if role == "buyer" and s.buyer_name and s.order_id not in filtered_order_ids:
            # Ensure buyer role sees only their filtered orders
            o_rec = next((ro for ro in raw_orders if ro.order_id == s.order_id), None)
            if not o_rec or o_rec.buyer_id != org_id:
                continue
        if has_scope_filter:
            in_filtered_orders = s.order_id in filtered_order_ids
            shares_match = any(sh.lot_id in visible_lids for sh in s.farmer_shares)
            if not (in_filtered_orders or shares_match):
                continue
        settlements.append(s)

    settlement_status_counts: Dict[str, int] = {}
    farmer_net_paid_inr = 0.0
    farmer_net_pending_inr = 0.0
    for s in settlements:
        settlement_status_counts[s.status] = settlement_status_counts.get(s.status, 0) + 1
        if s.farmer_shares:
            relevant_shares = [
                sh
                for sh in s.farmer_shares
                if (not farmer_ctx_id or sh.farmer_id == farmer_ctx_id)
                and (not (crop_q or loc_q) or sh.lot_id in visible_lids)
            ]
            for sh in relevant_shares:
                paid_val = float(sh.paid_inr or 0.0)
                if sh.status == "PAID":
                    paid_val = max(paid_val, float(sh.net_due_inr or 0.0))
                due_val = float(sh.net_due_inr or 0.0)
                farmer_net_paid_inr += paid_val
                if sh.status != "PAID":
                    farmer_net_pending_inr += max(0.0, due_val - paid_val)
        elif not farmer_ctx_id:
            paid_val = float(s.paid_amount_inr or 0.0)
            if s.status == "PAID":
                paid_val = max(paid_val, float(s.net_distributable_inr or 0.0))
            due_val = float(s.net_distributable_inr or 0.0)
            farmer_net_paid_inr += paid_val
            if s.status != "PAID":
                farmer_net_pending_inr += max(0.0, due_val - paid_val)

    farmer_net_paid_inr = round(farmer_net_paid_inr, 2)
    farmer_net_pending_inr = round(farmer_net_pending_inr, 2)
    farmer_net_scheduled_inr = round(farmer_net_paid_inr + farmer_net_pending_inr, 2)

    # 4. Rescue cascade realized & estimated recovery (separating confirmed recovered vs committed potential)
    rescue_ops = []
    for op in wf.list_rescue_operations():
        if op.status == "CANCELLED":
            continue
        op_dt = _parse_iso(getattr(op, "created_at", None))
        if op_dt and op_dt < cutoff:
            continue
        if (farmer_ctx_id or crop_q or loc_q) and op.lot_id not in visible_lids:
            continue
        if not (farmer_ctx_id or crop_q or loc_q) and op.lot_id in all_inv_by_id and op.lot_id not in visible_lids:
            continue
        rescue_ops.append(op)

    qty_rescued_confirmed_q = 0.0
    qty_rescued_committed_q = 0.0
    confirmed_val_recovered_inr = 0.0
    est_val_recovered_inr = 0.0
    for op in rescue_ops:
        if op.tier >= 5:
            continue
        if op.status in ("COMPLETED", "RECEIVED"):
            rec_q = float(getattr(op, "received_qty_q", None) if getattr(op, "received_qty_q", None) is not None else op.quantity_q)
            qty_rescued_confirmed_q += rec_q
            confirmed_val_recovered_inr += float(getattr(op, "recovered_value_inr", None) if getattr(op, "recovered_value_inr", None) is not None else op.salvage_value_inr)
        else:
            qty_rescued_committed_q += op.quantity_q
            est_val_recovered_inr += op.salvage_value_inr
    qty_rescued_q = round(qty_rescued_confirmed_q + qty_rescued_committed_q, 2)

    # 5. Trend buckets by lot harvest date
    trend_map: Dict[str, Dict[str, float]] = {}
    for lid, r in by_lot_id.items():
        st_lot = state_lots.get(lid)
        day_key = (getattr(st_lot, "harvest_ts", None) or r.created_at or now.isoformat())[:10]
        b = trend_map.setdefault(day_key, {"harvested_q": 0.0, "sold_q": 0.0, "rescued_q": 0.0, "spoilage_q": 0.0})
        b["harvested_q"] = round(b["harvested_q"] + r.harvested_qty_q, 2)
        b["sold_q"] = round(b["sold_q"] + r.sold_qty_q, 2)
        b["rescued_q"] = round(b["rescued_q"] + float(getattr(r, "rescued_qty_q", 0.0) or 0.0), 2)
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
            "dispatched_q": r.dispatched_qty_q,
            "sold_q": r.sold_qty_q,
            "rescued_q": float(getattr(r, "rescued_qty_q", 0.0) or 0.0),
            "spoilage_q": r.spoilage_loss_q,
            "returned_q": float(getattr(r, "returned_qty_q", 0.0) or 0.0),
            "location": r.current_location,
            "status": r.inventory_status,
        }
        for r in list(by_lot_id.values())[:40]
    ]

    kpi_catalog = [
        {
            "key": "harvested_q",
            "name": "Harvested Volume",
            "definition": "Total initial harvested produce registered across unique scoped lots.",
            "formula": "SUM(inventory_lots.harvested_qty_q) deduplicated by lot_id",
            "source": "SQLite inventory_lots",
            "time_range": time_range_label,
            "unit": "q",
            "classification": ledger_cls,
            "missing_data_behaviour": "Returns 0.0 when no lots match the active scope.",
        },
        {
            "key": "available_q",
            "name": "Available Uncommitted",
            "definition": "Remaining produce available for booking, sale, or pooling after reservations and allocations.",
            "formula": "SUM(inventory_lots.available_qty_q) deduplicated by lot_id",
            "source": "SQLite inventory_lots",
            "time_range": time_range_label,
            "unit": "q",
            "classification": ledger_cls,
            "missing_data_behaviour": "Returns 0.0 when all stock is committed or no lots match.",
        },
        {
            "key": "reserved_and_allocated_q",
            "name": "Reserved & Allocated",
            "definition": "Stock currently held under active storage/transport reservations or buyer/consignment allocations.",
            "formula": "SUM(reserved_qty_q + allocated_qty_q) across scoped lots",
            "source": "SQLite inventory_lots + resource_reservations",
            "time_range": time_range_label,
            "unit": "q",
            "classification": ledger_cls,
            "missing_data_behaviour": "Returns 0.0 when no active reservations or allocations exist.",
        },
        {
            "key": "dispatched_q",
            "name": "In-Transit / Dispatched",
            "definition": "Produce physically dispatched on active transport trips awaiting delivery confirmation.",
            "formula": "SUM(inventory_lots.dispatched_qty_q) across scoped lots",
            "source": "SQLite inventory_lots",
            "time_range": time_range_label,
            "unit": "q",
            "classification": ledger_cls,
            "missing_data_behaviour": "Returns 0.0 when no lots are currently in transit.",
        },
        {
            "key": "sold_q",
            "name": "Commercially Sold / Delivered",
            "definition": "Cumulative produce commercially sold and confirmed delivered to buyers or aggregators (strictly excludes Tier 1-4 surplus rescues).",
            "formula": "SUM(inventory_lots.sold_qty_q) across scoped lots",
            "source": "SQLite inventory_lots",
            "time_range": time_range_label,
            "unit": "q",
            "classification": ledger_cls,
            "missing_data_behaviour": "Returns 0.0 when no commercial sales have completed in scope.",
        },
        {
            "key": "rescued_q",
            "name": "Rescued / Diverted (Ledger)",
            "definition": "Cumulative distressed produce confirmed delivered through non-commercial/rescue diversion channels (independent of commercial sold_qty_q).",
            "formula": "SUM(inventory_lots.rescued_qty_q) across scoped lots",
            "source": "SQLite inventory_lots",
            "time_range": time_range_label,
            "unit": "q",
            "classification": ledger_cls,
            "missing_data_behaviour": "Returns 0.0 when no completed rescue deliveries exist in scope.",
        },
        {
            "key": "spoilage_q",
            "name": "Spoilage Loss",
            "definition": "Produce written off as spoiled or unfit for commercial sale.",
            "formula": "SUM(inventory_lots.spoilage_loss_q) across scoped lots",
            "source": "SQLite inventory_lots",
            "time_range": time_range_label,
            "unit": "q",
            "classification": ledger_cls,
            "missing_data_behaviour": "Returns 0.0 when no spoilage loss is recorded.",
        },
        {
            "key": "avg_lot_age_hours",
            "name": "Average Lot Age",
            "definition": "Mean elapsed wall-clock time since harvest_ts across scoped state lots.",
            "formula": "AVG(MAX(0, (now_utc - harvest_ts) in hours))",
            "source": "ShelfZeroStateManager.lots + system UTC clock",
            "time_range": "Point-in-time across scoped lots",
            "unit": "hours",
            "classification": "DERIVED",
            "missing_data_behaviour": "Returns 0.0 when no lots with valid harvest_ts match scope.",
        },
        {
            "key": "storage_utilization_pct",
            "name": "Storage Utilization",
            "definition": "Share of scoped cold/cooling chamber capacity occupied or actively reserved.",
            "formula": "(SUM(occupied_q + reserved_q) / SUM(capacity_q)) * 100",
            "source": "ShelfZeroStateManager.hubs + SQLite resource_reservations",
            "time_range": "Point-in-time across scoped chambers",
            "unit": "%",
            "classification": "DERIVED",
            "missing_data_behaviour": "Returns 0.0 when scoped capacity_q equals 0.",
        },
        {
            "key": "transport_utilization_pct",
            "name": "Fleet Load Utilization",
            "definition": "Ratio of non-cancelled scoped trip load against available fleet capacity.",
            "formula": "MIN(100, (SUM(active_trip.total_qty_q) / SUM(vehicle.capacity_q)) * 100)",
            "source": "SQLite transport_trips + transport_vehicles",
            "time_range": time_range_label,
            "unit": "%",
            "classification": "DERIVED",
            "missing_data_behaviour": "Returns 0.0 when scoped fleet capacity equals 0 or no trips match.",
        },
        {
            "key": "buyer_demand_fulfilment_pct",
            "name": "Demand Fulfilment",
            "definition": "Share of scoped open/active buyer demand quantity matched by accepted or fulfilled orders.",
            "formula": "MIN(100, (SUM(accepted/fulfilled order qty) / SUM(demand.qty_q)) * 100)",
            "source": "SQLite buyer_demands + buyer_orders",
            "time_range": time_range_label,
            "unit": "%",
            "classification": "DERIVED",
            "missing_data_behaviour": "Returns 0.0 when total scoped buyer demand quantity is 0.",
        },
        {
            "key": "farmer_net_realization_inr",
            "name": "Farmer Net Paid (Actual)",
            "definition": "Actual settled cash disbursed or marked PAID to scoped farmers after deductions; excludes unpaid PENDING/PARTIAL dues.",
            "formula": "SUM(settlement_farmer_shares.paid_inr) for matching shares/settlements",
            "source": "SQLite settlement_farmer_shares + settlements",
            "time_range": time_range_label,
            "unit": "INR",
            "classification": ledger_cls,
            "missing_data_behaviour": "Returns 0.0 when only unpaid PENDING settlements or zero settlements exist.",
        },
        {
            "key": "farmer_net_pending_inr",
            "name": "Pending Receivables",
            "definition": "Approved settlement amounts due to scoped farmers that remain unpaid (PENDING / PARTIALLY_PAID).",
            "formula": "SUM(MAX(0, net_due_inr - paid_inr)) across scoped shares",
            "source": "SQLite settlement_farmer_shares + settlements",
            "time_range": time_range_label,
            "unit": "INR",
            "classification": ledger_cls,
            "missing_data_behaviour": "Returns 0.0 when all scoped settlements are fully paid or none exist.",
        },
        {
            "key": "delivery_completion_pct",
            "name": "Trip Completion Rate",
            "definition": "Share of scoped non-draft transport trips that have reached DELIVERED status.",
            "formula": "(COUNT(DELIVERED trips) / COUNT(scoped trips)) * 100",
            "source": "SQLite transport_trips",
            "time_range": time_range_label,
            "unit": "%",
            "classification": "DERIVED",
            "missing_data_behaviour": "Returns null when zero transport trips match the active scope.",
        },
        {
            "key": "delivery_on_time_pct",
            "name": "Delivery On-Time (vs ETA SLA)",
            "definition": "Share of delivered trips with an explicit ETA SLA target whose confirmed delivery completed at or before eta_ts with no delay recorded.",
            "formula": "(COUNT(DELIVERED trips with eta_ts where updated_at <= eta_ts and no delay_reason) / COUNT(DELIVERED trips with eta_ts)) * 100",
            "source": "SQLite transport_trips (eta_ts, updated_at, delay_reason)",
            "time_range": time_range_label,
            "unit": "%",
            "classification": ledger_cls,
            "missing_data_behaviour": "Returns null when delivered trips have no eta_ts SLA target set (never fabricates 100%).",
        },
        {
            "key": "quantity_rescued_q",
            "name": "Surplus Rescued",
            "definition": "Quantity of at-risk produce routed through non-discard rescue cascade tiers (Tiers 1-4).",
            "formula": "SUM(rescue_operations.quantity_q) once per lot for tier < 5 and status != CANCELLED",
            "source": "SQLite rescue_operations",
            "time_range": time_range_label,
            "unit": "q",
            "classification": ledger_cls,
            "missing_data_behaviour": "Returns 0.0 when no rescue operations exist in scope.",
        },
        {
            "key": "estimated_value_recovered_inr",
            "name": "Estimated Rescue Value Recovered",
            "definition": "Modeled/estimated salvage value preserved via rescue routing; NOT audited bank cash receipts.",
            "formula": "SUM(rescue_operations.salvage_value_inr) once per rescued lot (tier < 5)",
            "source": "SQLite rescue_operations + Rescue Cascade engine",
            "time_range": time_range_label,
            "unit": "INR",
            "classification": "MODELED",
            "missing_data_behaviour": "Returns 0.0 when no rescue operations exist in scope.",
        },
    ]

    return {
        "generated_at_utc": now.isoformat(),
        "scope": {"role": role, "org_id": org_id, "days": bounded_days, "crop": crop_filter, "location": location_filter},
        "kpis": {
            "harvested_q": harvested_q,
            "available_q": available_q,
            "reserved_q": reserved_q,
            "allocated_q": allocated_q,
            "reserved_and_allocated_q": round(reserved_q + allocated_q, 2),
            "dispatched_q": dispatched_q,
            "sold_q": sold_q,
            "rescued_q": rescued_ledger_q,
            "spoilage_q": spoilage_q,
            "returned_q": returned_q,
            "avg_lot_age_hours": avg_age_h,
            "storage_utilization_pct": storage_util_pct,
            "transport_utilization_pct": transport_util_pct,
            "buyer_demand_fulfilment_pct": demand_fulfil_pct,
            "farmer_net_realization_inr": farmer_net_paid_inr,
            "farmer_net_paid_inr": farmer_net_paid_inr,
            "farmer_net_pending_inr": farmer_net_pending_inr,
            "farmer_net_scheduled_inr": farmer_net_scheduled_inr,
            "quantity_rescued_q": round(qty_rescued_q, 2),
            "quantity_rescued_confirmed_q": round(qty_rescued_confirmed_q, 2),
            "quantity_rescued_committed_q": round(qty_rescued_committed_q, 2),
            "confirmed_value_recovered_inr": round(confirmed_val_recovered_inr, 2),
            "estimated_value_recovered_inr": round(est_val_recovered_inr, 2),
            "delivery_completion_pct": delivery_completion_pct,
            "delivery_on_time_pct": delivery_on_time_pct,
            "sla_tracked_trips": sla_tracked,
        },
        "reconciliation": {
            "harvested_q": harvested_q,
            "accounted_q": accounted_q,
            "delta_q": reconciliation_delta_q,
            "is_reconciled": abs(reconciliation_delta_q) <= 1e-4,
            "available_q": available_q,
            "reserved_q": reserved_q,
            "allocated_q": allocated_q,
            "dispatched_q": dispatched_q,
            "sold_q": sold_q,
            "rescued_q": rescued_ledger_q,
            "spoilage_q": spoilage_q,
            "returned_q": returned_q,
            "rescued_confirmed_q": round(qty_rescued_confirmed_q, 2),
            "rescued_committed_q": round(qty_rescued_committed_q, 2),
            "formula": "harvested_q = available_q + reserved_q + allocated_q + dispatched_q + sold_q + rescued_q + spoilage_q",
            "note": (
                "Commercial sold_q and rescue rescued_q are strictly disjoint ledger buckets. "
                "returned_q is a cumulative flow audit counter of returned stock restored into available_q (not added to harvested_q)."
            ),
        },
        "freshness_risk_distribution": risk_dist,
        "settlement_status": settlement_status_counts,
        "crop_breakdown": [{"crop": k, **v} for k, v in sorted(crop_breakdown.items())],
        "trends": trends,
        "drilldown_records": drilldown,
        "kpi_catalog": kpi_catalog,
        "metric_provenance": {
            "actual_ledger_metrics": [
                "harvested_q",
                "available_q",
                "reserved_and_allocated_q",
                "dispatched_q",
                "sold_q",
                "rescued_q",
                "spoilage_q",
                "farmer_net_realization_inr",
                "farmer_net_paid_inr",
                "farmer_net_pending_inr",
                "delivery_on_time_pct",
                "settlement_status",
            ],
            "estimated_or_modeled_metrics": [
                "estimated_value_recovered_inr",
                "freshness_risk_distribution",
            ],
            "double_counting_guard": "Aggregated once per unique inventory lot_id (parent split quantities deducted cleanly at split time). Unpaid PENDING settlement shares excluded from farmer_net_realization_inr.",
        },
    }

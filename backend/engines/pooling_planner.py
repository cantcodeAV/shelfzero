from __future__ import annotations

import math
from typing import Any, Dict, List, Literal, Tuple

from models import CargoLoadSlot, DispatchComparison, Lot, MarketNode, PooledRoute

try:
    from ortools.constraint_solver import pywrapcp, routing_enums_pb2

    HAS_ORTOOLS = True
except Exception:  # pragma: no cover - graceful fallback when ortools wheel unavailable
    HAS_ORTOOLS = False


TRUCK_CAPACITY_Q = 20.0
SOLO_CHARTER_MIN_INR = 2000.0
POOLED_TRUCK_TRIP_INR = 3800.0


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def _unpooled_lot_cost(lot: Lot) -> float:
    """Smallholder solo mini-truck charter cost (₹2,000 minimum charter up to 10q)."""
    return round(max(SOLO_CHARTER_MIN_INR, lot.quantity_q * 210.0), 2)


def _solve_cvrptw_ortools(
    lots: List[Lot],
    dest_lat: float,
    dest_lng: float,
    capacity_q: float = TRUCK_CAPACITY_Q,
) -> Tuple[List[List[int]], str]:
    """
    Solve CVRPTW using Google OR-Tools:
      - Depot (index 0) is the destination APMC market; pickup nodes are 1..N (each lot).
      - Capacity dimension enforces sum(quantity_q) <= truck capacity (scaled x10 to int).
      - Time dimension enforces lot delivery within remaining shelf life window (minutes).
    Returns list of vehicle routes (each a list of 0-based lot indices) + solver name.
    """
    if not HAS_ORTOOLS or not lots:
        return _solve_heuristic_fallback(lots, capacity_q)

    n = len(lots)
    # Node 0 = destination depot; nodes 1..n = lot pickup farms/hubs
    coords = [(dest_lat, dest_lng)] + [(l.location.lat, l.location.lng) for l in lots]
    num_nodes = len(coords)
    num_vehicles = max(1, math.ceil(sum(l.quantity_q for l in lots) / capacity_q) + 1)

    dist_matrix: List[List[int]] = []
    time_matrix: List[List[int]] = []
    for i in range(num_nodes):
        d_row: List[int] = []
        t_row: List[int] = []
        for j in range(num_nodes):
            if i == j or i == 0:
                # Open-start pickup-to-APMC CVRPTW: vehicles originate at first farm pickup
                # and terminate at Depot 0 (destination APMC), avoiding bogus APMC->farm deadhead.
                d_row.append(0)
                t_row.append(0)
            else:
                road_km = haversine_km(coords[i][0], coords[i][1], coords[j][0], coords[j][1]) * 1.25
                d_row.append(int(round(road_km * 10)))  # 0.1 km units
                t_row.append(int(round((road_km / 42.0) * 60.0)) + 15)  # travel + 15m load min
        dist_matrix.append(d_row)
        time_matrix.append(t_row)

    demands = [0] + [int(round(l.quantity_q * 10)) for l in lots]
    cap_int = int(round(capacity_q * 10))
    # Time windows in minutes: depot open 48h, each lot bounded by its wall-clock effective RSL
    time_windows = [(0, 48 * 60)] + [
        (
            0,
            max(
                120,
                int(
                    round(
                        min(
                            l.effective_rsl_hours if l.effective_rsl_hours > 0 else l.rsl_hours,
                            72.0,
                        )
                        * 60
                    )
                ),
            ),
        )
        for l in lots
    ]

    manager = pywrapcp.RoutingIndexManager(num_nodes, num_vehicles, 0)
    routing = pywrapcp.RoutingModel(manager)

    def distance_cb(from_idx: int, to_idx: int) -> int:
        return dist_matrix[manager.IndexToNode(from_idx)][manager.IndexToNode(to_idx)]

    transit_cb_idx = routing.RegisterTransitCallback(distance_cb)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_cb_idx)
    # Fixed per-vehicle cost encourages consolidating smallholder lots into fewer trucks
    routing.SetFixedCostOfAllVehicles(3800)

    def demand_cb(from_idx: int) -> int:
        return demands[manager.IndexToNode(from_idx)]

    demand_cb_idx = routing.RegisterUnaryTransitCallback(demand_cb)
    routing.AddDimensionWithVehicleCapacity(
        demand_cb_idx,
        0,
        [cap_int] * num_vehicles,
        True,
        "Capacity",
    )

    def time_cb(from_idx: int, to_idx: int) -> int:
        return time_matrix[manager.IndexToNode(from_idx)][manager.IndexToNode(to_idx)]

    time_cb_idx = routing.RegisterTransitCallback(time_cb)
    routing.AddDimension(
        time_cb_idx,
        60,        # max slack (wait) minutes
        48 * 60,   # max route duration minutes
        False,
        "Time",
    )
    time_dim = routing.GetDimensionOrDie("Time")
    for node_idx, (start, end) in enumerate(time_windows):
        index = manager.NodeToIndex(node_idx)
        time_dim.CumulVar(index).SetRange(start, end)

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = (
        routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    )
    search_params.local_search_metaheuristic = (
        routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    )
    search_params.time_limit.FromMilliseconds(800)

    solution = routing.SolveWithParameters(search_params)
    if not solution:
        return _solve_heuristic_fallback(lots, capacity_q)

    routes: List[List[int]] = []
    for v in range(num_vehicles):
        idx = routing.Start(v)
        route_lot_indices: List[int] = []
        while not routing.IsEnd(idx):
            node = manager.IndexToNode(idx)
            if node > 0:
                route_lot_indices.append(node - 1)
            idx = solution.Value(routing.NextVar(idx))
        if route_lot_indices:
            routes.append(route_lot_indices)

    return (routes, "ortools_cvrptw") if routes else _solve_heuristic_fallback(lots, capacity_q)


def _solve_heuristic_fallback(
    lots: List[Lot],
    capacity_q: float = TRUCK_CAPACITY_Q,
) -> Tuple[List[List[int]], str]:
    """Deterministic capacity + FEFO clustering fallback if OR-Tools is unavailable."""
    # Sort indices by ascending RSL (FEFO urgency) then descending quantity (first-fit decreasing)
    order = sorted(range(len(lots)), key=lambda i: (lots[i].rsl_hours, -lots[i].quantity_q))
    bins: List[List[int]] = []
    bin_loads: List[float] = []

    for idx in order:
        q = lots[idx].quantity_q
        placed = False
        for b_i, load in enumerate(bin_loads):
            if load + q <= capacity_q:
                bins[b_i].append(idx)
                bin_loads[b_i] += q
                placed = True
                break
        if not placed:
            bins.append([idx])
            bin_loads.append(q)

    return bins, "heuristic_fallback"


def _assign_deck_zone(
    crop: str, crops_cfg: Dict[str, Any]
) -> Literal["BOTTOM_DECK", "TOP_DECK_CRATED", "ISOLATED_PARTITION"]:
    cfg = crops_cfg[crop]
    if cfg.get("strong_odor"):
        return "ISOLATED_PARTITION"
    if cfg.get("crush_sensitive"):
        return "TOP_DECK_CRATED"
    return "BOTTOM_DECK"


def _build_compatibility_checks(
    route_lots: List[Lot], crops_cfg: Dict[str, Any]
) -> List[str]:
    checks: List[str] = []
    crops = {l.crop for l in route_lots}
    has_crush_sensitive = any(crops_cfg[c]["crush_sensitive"] for c in crops)
    has_heavy = any(not crops_cfg[c]["crush_sensitive"] for c in crops)
    has_eth_prod = any(crops_cfg[c]["ethylene_producer"] for c in crops)
    has_eth_sens = any(crops_cfg[c]["ethylene_sensitive"] for c in crops)
    has_odor = any(crops_cfg[c]["strong_odor"] for c in crops)

    if has_crush_sensitive and has_heavy:
        checks.append(
            "Crush protection enforced: Tomato crates locked on TOP_DECK_CRATED above heavy Potato/Onion bags (BOTTOM_DECK)."
        )
    if has_eth_prod and has_eth_sens:
        checks.append(
            "Ethylene isolation enforced: Ventilated air-baffle separates Tomato (ethylene producer) from Potato (ethylene sensitive)."
        )
    if has_odor and len(crops) > 1:
        checks.append(
            "Strong-odor isolation enforced: Onion bags sealed in ISOLATED_PARTITION ventilated front compartment."
        )
    if not checks:
        checks.append("Single-crop homogenous load: no cross-commodity compatibility conflicts.")
    return checks


def plan_pooled_dispatch(
    lots: List[Lot],
    markets: List[MarketNode],
    crops_cfg: Dict[str, Any],
    truck_capacity_q: float = TRUCK_CAPACITY_Q,
) -> DispatchComparison:
    """
    Pool dispatch-ready smallholder lots using OR-Tools CVRPTW (+ heuristic fallback),
    enforce cargo compatibility & FEFO unloading order, and compute exact quintal-km cost split.
    """
    if not lots:
        return DispatchComparison(
            solver_used="ortools_cvrptw" if HAS_ORTOOLS else "heuristic_fallback",
            lot_count=0,
            total_quantity_q=0.0,
            unpooled_trip_count=0,
            pooled_trip_count=0,
            unpooled_cost_per_q=0.0,
            pooled_cost_per_q=0.0,
            freight_savings_pct=0.0,
            total_savings_inr=0.0,
            unpooled_avg_fill_rate_pct=0.0,
            pooled_avg_fill_rate_pct=0.0,
            routes=[],
            applied=False,
        )

    markets_by_id = {m.market_id: m for m in markets}
    # Group lots by destination APMC for shared corridor pooling
    by_dest: Dict[str, List[Lot]] = {}
    for l in lots:
        by_dest.setdefault(l.destination_id, []).append(l)

    routes: List[PooledRoute] = []
    solvers_used: set[str] = set()
    route_counter = 1

    total_unpooled_cost = 0.0
    total_pooled_cost = 0.0
    total_qty = sum(l.quantity_q for l in lots)

    for dest_id, dest_lots in by_dest.items():
        mkt = markets_by_id.get(dest_id, markets[0])
        cluster_indices, used = _solve_cvrptw_ortools(
            dest_lots, mkt.lat, mkt.lng, capacity_q=truck_capacity_q
        )
        solvers_used.add(used)

        for idx_group in cluster_indices:
            group_lots = [dest_lots[i] for i in idx_group]
            route_load_q = round(sum(l.quantity_q for l in group_lots), 2)
            effective_cap_q = max(truck_capacity_q, route_load_q)
            fill_rate = round(min(100.0, (route_load_q / effective_cap_q) * 100.0), 2)

            # Build corridor waypoints from pickups -> destination APMC
            waypoints: List[List[float]] = [
                [l.location.lat, l.location.lng] for l in group_lots
            ] + [[mkt.lat, mkt.lng]]

            # Compute route total distance (pickup chain + haul to APMC)
            route_dist = 0.0
            for a, b in zip(waypoints[:-1], waypoints[1:]):
                route_dist += haversine_km(a[0], a[1], b[0], b[1]) * 1.25
            route_dist = round(max(route_dist, max(l.distance_km for l in group_lots)), 1)

            # Pooled route cost: ₹3,800 for full Nashik->Pune/Mumbai corridor haul (>=140 km),
            # distance-scaled for shorter intra-district hauls, solo charter for single-lot routes.
            if len(group_lots) == 1:
                pooled_trip_cost = _unpooled_lot_cost(group_lots[0])
            elif route_dist < 140.0:
                pooled_trip_cost = round(max(2200.0, POOLED_TRUCK_TRIP_INR * (route_dist / 185.0)), 2)
            else:
                pooled_trip_cost = round(POOLED_TRUCK_TRIP_INR, 2)

            unpooled_group_cost = round(sum(_unpooled_lot_cost(l) for l in group_lots), 2)

            # FEFO unloading order: strictly lowest RSL unloaded first
            fefo_sorted = sorted(group_lots, key=lambda l: (l.rsl_hours, l.lot_id))

            # Exact Quintal-km proportional split: sum(pooled_cost_inr) == pooled_trip_cost
            q_km_weights = [l.quantity_q * max(l.distance_km, 1.0) for l in fefo_sorted]
            total_q_km = sum(q_km_weights) or 1.0

            manifest: List[CargoLoadSlot] = []
            allocated_sum = 0.0
            for pos, (lot, w) in enumerate(zip(fefo_sorted, q_km_weights), start=1):
                if pos < len(fefo_sorted):
                    pooled_share = round(pooled_trip_cost * (w / total_q_km), 2)
                    allocated_sum += pooled_share
                else:
                    # Final lot absorbs rounding penny so sum matches pooled_trip_cost to 0.01
                    pooled_share = round(pooled_trip_cost - allocated_sum, 2)

                unpooled_lot = _unpooled_lot_cost(lot)
                unpooled_per_q = round(unpooled_lot / lot.quantity_q, 2)
                pooled_per_q = round(pooled_share / lot.quantity_q, 2)
                lot_savings = round(unpooled_lot - pooled_share, 2)
                lot_sav_pct = round(
                    (lot_savings / unpooled_lot) * 100.0 if unpooled_lot > 0 else 0.0, 2
                )

                manifest.append(
                    CargoLoadSlot(
                        lot_id=lot.lot_id,
                        farmer_name=lot.farmer_name,
                        crop=lot.crop,
                        quantity_q=lot.quantity_q,
                        rsl_hours=lot.rsl_hours,
                        deck_zone=_assign_deck_zone(lot.crop, crops_cfg),
                        fefo_unload_order=pos,
                        distance_km=lot.distance_km,
                        quintal_km=round(w, 2),
                        unpooled_cost_inr=unpooled_lot,
                        unpooled_cost_per_q=unpooled_per_q,
                        pooled_cost_inr=pooled_share,
                        pooled_cost_per_q=pooled_per_q,
                        savings_inr=lot_savings,
                        savings_pct=lot_sav_pct,
                    )
                )

            route_sav_pct = round(
                ((unpooled_group_cost - pooled_trip_cost) / unpooled_group_cost) * 100.0
                if unpooled_group_cost > 0
                else 0.0,
                2,
            )

            routes.append(
                PooledRoute(
                    route_id=f"POOL-RT-{route_counter:02d}",
                    truck_id=f"TRK-POOL-{route_counter:02d}",
                    destination_id=dest_id,
                    capacity_q=effective_cap_q,
                    total_load_q=route_load_q,
                    fill_rate_pct=fill_rate,
                    total_distance_km=route_dist,
                    pooled_trip_cost_inr=pooled_trip_cost,
                    pooled_cost_per_q=round(pooled_trip_cost / route_load_q, 2),
                    unpooled_total_cost_inr=unpooled_group_cost,
                    unpooled_cost_per_q=round(unpooled_group_cost / route_load_q, 2),
                    savings_pct=route_sav_pct,
                    compatibility_checks=_build_compatibility_checks(group_lots, crops_cfg),
                    fefo_manifest=manifest,
                    waypoints=waypoints,
                )
            )
            route_counter += 1
            total_unpooled_cost += unpooled_group_cost
            total_pooled_cost += pooled_trip_cost

    unpooled_per_q = round(total_unpooled_cost / max(total_qty, 1.0), 2)
    pooled_per_q = round(total_pooled_cost / max(total_qty, 1.0), 2)
    total_savings = round(total_unpooled_cost - total_pooled_cost, 2)
    savings_pct = round(
        (total_savings / total_unpooled_cost) * 100.0 if total_unpooled_cost > 0 else 0.0,
        2,
    )
    unpooled_avg_fill = round(
        sum(min(100.0, (l.quantity_q / truck_capacity_q) * 100.0) for l in lots) / len(lots),
        2,
    )
    pooled_avg_fill = round(
        sum(r.fill_rate_pct for r in routes) / max(len(routes), 1),
        2,
    )

    if solvers_used == {"ortools_cvrptw"}:
        solver_used = "ortools_cvrptw"
    elif "ortools_cvrptw" in solvers_used:
        solver_used = "ortools_cvrptw+fallback"
    else:
        solver_used = "heuristic_fallback"

    return DispatchComparison(
        solver_used=solver_used,
        lot_count=len(lots),
        total_quantity_q=round(total_qty, 2),
        unpooled_trip_count=len(lots),
        pooled_trip_count=len(routes),
        unpooled_cost_per_q=unpooled_per_q,
        pooled_cost_per_q=pooled_per_q,
        freight_savings_pct=savings_pct,
        total_savings_inr=total_savings,
        unpooled_avg_fill_rate_pct=unpooled_avg_fill,
        pooled_avg_fill_rate_pct=pooled_avg_fill,
        routes=routes,
        applied=False,
    )

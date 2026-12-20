"""Corridor Clearing Engine with Cooperation Dividend ("Sell Together").

Problem: every ShelfZero recommendation is computed for one lot in isolation, so a wave of
farmers can all be sent to the same mandi on the same day. This engine plans the whole wave
jointly and then shares the extra value so that no participant is worse off than their own
best independent plan.

Pipeline (all read-only, nothing is committed here):
  1. Candidate options per lot come from the existing decision engine (same physics, prices,
     costs and hard RSL blocks). Utility = the engine's own risk-adjusted value
     (median net - lambda * downside spread) x available quantity.
  2. Fallback (independent plan) = the option the decision engine recommends today, valued at
     the best risk-adjusted value the farmer could get alone (revealed-preference guard, so no
     "gain" is ever created just by changing the scoring rule).
  3. A labelled crowding *scenario* dips the price at a market/crop/sale-day when this wave's
     inflow exceeds an assumed room. Volume from non-participants (declined lots) still counts.
  4. CP-SAT chooses one option per lot maximising total value minus crowding loss, subject to
     processor intake capacity and storage-tier free capacity.
  5. Surplus S = coordinated - independent. Integer-rupee transfers that sum to exactly zero
     guarantee every participant >= fallback, and the rest of S is shared per quintal.
     If S is too small, the engine abstains and everyone keeps their own plan.

Scientific boundary: the crowding effect is an explicit, adjustable scenario assumption, not a
measured price elasticity. All money figures are estimates, not guaranteed earnings.
"""
from __future__ import annotations

import math
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

# ---------------------------------------------------------------------------
# Scenario assumptions (explicitly labelled synthetic demo-scale defaults)
# ---------------------------------------------------------------------------

#: Price dip (fraction) per 100% of inflow above the assumed room, by crowding level.
CROWDING_LEVELS: Dict[str, float] = {"off": 0.0, "low": 0.15, "medium": 0.30, "high": 0.45}
DEFAULT_CROWDING = "medium"
#: The modelled dip never exceeds this fraction of the price.
MAX_PRICE_DIP = 0.40

#: Extra quintals of THIS wave each market can take on one sale day before prices dip.
#: Demo-scale scenario values, NOT measured mandi capacities (state arrival data cannot
#: identify individual mandi demand curves).
DEFAULT_MARKET_ROOM_Q: Dict[str, Dict[str, float]] = {
    "APMC-PUNE": {"tomato": 20.0, "onion": 25.0, "potato": 25.0},
    "APMC-MUM": {"tomato": 25.0, "onion": 30.0, "potato": 30.0},
    "APMC-NSK": {"tomato": 12.0, "onion": 15.0, "potato": 12.0},
    "APMC-LSG": {"tomato": 12.0, "onion": 40.0, "potato": 12.0},
}
FALLBACK_ROOM_Q = 15.0
ROOM_SCALE_BOUNDS = (0.25, 4.0)

#: Quantities are modelled in 0.1 q integer units inside the solver.
_QTY_UNITS = 10
#: Money is scaled by this factor inside the solver to keep integer rounding negligible.
_MONEY_SCALE = 10_000
_BP = 10_000  # basis points for price dip
SOLVER_TIME_LIMIT_S = 8.0

SCENARIO_DISCLAIMERS = [
    "Market crowding is an adjustable scenario assumption, not a measured price response.",
    "Market room values are demo-scale assumptions for this wave, not official mandi capacity.",
    "All rupee amounts are risk-adjusted estimates (median minus a safety margin for price risk), not guaranteed earnings.",
    "Every participant is offered at least their own best independent estimate; transfers between participants sum to exactly ₹0.",
    "Nobody is committed until every remaining participant explicitly accepts.",
]


@dataclass
class Option:
    option_id: str
    action: str
    label: str
    target_market: str
    storage_tier: Optional[str]
    hold_days: int
    value_inr: float  # risk-adjusted value for the whole available quantity
    median_inr: float
    spoilage_pct: float
    reason_code: str
    market_key: Optional[Tuple[str, str, int]] = None  # (market, crop, sale_day) for APMC sales
    processor_id: Optional[str] = None


@dataclass
class Participant:
    lot_id: str
    farmer_id: str
    farmer_name: str
    crop: str
    grade: str
    quantity_q: float
    options: List[Option]
    baseline_idx: int
    fallback_value_inr: float  # revealed-preference value of the independent plan (before crowding)
    plan_idx: int = -1
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class ExternalFlow:
    """Volume from lots that are not participating (declined / removed) but still sell."""

    lot_id: str
    crop: str
    quantity_q: float
    market_key: Optional[Tuple[str, str, int]]


class ClearingInputError(ValueError):
    pass


# ---------------------------------------------------------------------------
# Scenario helpers
# ---------------------------------------------------------------------------

def normalize_scenario(crowding: Optional[str], room_scale: Optional[float]) -> Dict[str, Any]:
    level = (crowding or DEFAULT_CROWDING).strip().lower()
    if level not in CROWDING_LEVELS:
        raise ClearingInputError(
            f"Unsupported crowding level '{crowding}'. Allowed: {', '.join(CROWDING_LEVELS)}."
        )
    scale = 1.0 if room_scale is None else float(room_scale)
    if not math.isfinite(scale) or scale < ROOM_SCALE_BOUNDS[0] or scale > ROOM_SCALE_BOUNDS[1]:
        raise ClearingInputError(
            f"Market room scale must be between {ROOM_SCALE_BOUNDS[0]} and {ROOM_SCALE_BOUNDS[1]}."
        )
    return {
        "crowding": level,
        "price_dip_per_100pct_over_room": CROWDING_LEVELS[level],
        "max_price_dip_pct": round(MAX_PRICE_DIP * 100, 1),
        "room_scale": round(scale, 3),
        "provenance": "SCENARIO_ASSUMPTION",
    }


def market_room_q(market_id: str, crop: str, room_scale: float) -> float:
    base = DEFAULT_MARKET_ROOM_Q.get(market_id, {}).get(crop, FALLBACK_ROOM_Q)
    return round(max(0.5, base * room_scale), 2)


def price_dip(total_q: float, room_q: float, sensitivity: float) -> float:
    if sensitivity <= 0 or total_q <= room_q or room_q <= 0:
        return 0.0
    return min(MAX_PRICE_DIP, sensitivity * (total_q - room_q) / room_q)


# ---------------------------------------------------------------------------
# Candidate building (reuses the existing decision engine)
# ---------------------------------------------------------------------------

def _gross_price(state_mgr: Any, forecast_cache: Dict[str, Any], market_id: str, crop: str, day: int) -> float:
    fc = forecast_cache.get(crop)
    if fc is None:
        fc = state_mgr.get_availability_forecast(crop=crop).crops.get(crop)
        forecast_cache[crop] = fc
    if fc is None or not fc.days:
        return float(state_mgr.crops_cfg[crop]["reference_price_inr_per_q"])
    days = {d.day_offset: d for d in fc.days}
    d = days.get(day) or days.get(max(k for k in days if k <= day) if any(k <= day for k in days) else 0) or fc.days[0]
    mkt = next((m for m in state_mgr.markets if m.market_id == market_id), None)
    mult = float(mkt.price_multiplier.get(crop, 1.0)) if mkt else 1.0
    return float(d.price_median_inr_q) * mult


def build_participant(state_mgr: Any, lot: Any, available_q: float) -> Optional[Participant]:
    """Turn one eligible lot into a participant, or None if it has no feasible independent plan."""
    report = state_mgr.get_lot_decisions(lot.lot_id)
    if report.recommended_action.action in ("ABSTAIN",):
        return None
    if available_q <= 0.05:
        return None
    market_ids = {m.market_id for m in state_mgr.markets}
    base_q = float(report.quantity_q) if float(report.quantity_q) > 0 else available_q
    ratio = available_q / base_q if base_q > 0 else 1.0
    options: List[Option] = []
    baseline_idx = -1
    for o in report.options:
        if o.blocked:
            continue
        value = float(o.option_score_inr_q) * available_q
        median = float(o.net_value_median_inr) * ratio
        market_key: Optional[Tuple[str, str, int]] = None
        processor_id: Optional[str] = None
        if o.action in ("SELL_NOW", "STORE_THEN_SELL") and o.target_market in market_ids:
            market_key = (o.target_market, lot.crop, int(o.hold_days))
        elif o.action == "PROCESS":
            processor_id = o.target_market
        options.append(
            Option(
                option_id=o.option_id,
                action=o.action,
                label=o.label,
                target_market=o.target_market,
                storage_tier=o.storage_tier,
                hold_days=int(o.hold_days),
                value_inr=round(value, 2),
                median_inr=round(median, 2),
                spoilage_pct=float(o.spoilage_pct),
                reason_code=o.reason_code,
                market_key=market_key,
                processor_id=processor_id,
            )
        )
        if o.recommended:
            baseline_idx = len(options) - 1
    if not options or baseline_idx < 0:
        return None
    # Revealed-preference guard: the engine's choice is worth at least the best value alone.
    best_alone = max(opt.value_inr for opt in options)
    fallback_value = max(options[baseline_idx].value_inr, best_alone)
    return Participant(
        lot_id=lot.lot_id,
        farmer_id=lot.farmer_id,
        farmer_name=lot.farmer_name,
        crop=lot.crop,
        grade=lot.grade,
        quantity_q=round(available_q, 2),
        options=options,
        baseline_idx=baseline_idx,
        fallback_value_inr=round(fallback_value, 2),
    )


def option_value(p: Participant, idx: int) -> float:
    """Planning value of option idx for participant p (fallback option carries the guard value)."""
    return p.fallback_value_inr if idx == p.baseline_idx else p.options[idx].value_inr


# ---------------------------------------------------------------------------
# Evaluation of an assignment (exact float arithmetic, used for every reported number)
# ---------------------------------------------------------------------------

def evaluate_assignment(
    participants: List[Participant],
    assignment: List[int],
    externals: List[ExternalFlow],
    prices: Dict[Tuple[str, str, int], float],
    rooms: Dict[Tuple[str, str, int], float],
    sensitivity: float,
) -> Dict[str, Any]:
    flows: Dict[Tuple[str, str, int], float] = {}
    for p, idx in zip(participants, assignment):
        key = p.options[idx].market_key
        if key:
            flows[key] = flows.get(key, 0.0) + p.quantity_q
    for ext in externals:
        if ext.market_key:
            flows[ext.market_key] = flows.get(ext.market_key, 0.0) + ext.quantity_q
    dips = {k: price_dip(q, rooms.get(k, FALLBACK_ROOM_Q), sensitivity) for k, q in flows.items()}
    per_lot: List[Dict[str, float]] = []
    total = 0.0
    total_loss = 0.0
    for p, idx in zip(participants, assignment):
        opt = p.options[idx]
        base_val = option_value(p, idx)
        loss = 0.0
        if opt.market_key:
            loss = dips.get(opt.market_key, 0.0) * prices.get(opt.market_key, 0.0) * p.quantity_q
        net = base_val - loss
        per_lot.append({"value_inr": base_val, "crowding_loss_inr": loss, "net_inr": net})
        total += net
        total_loss += loss
    return {"flows": flows, "dips": dips, "per_lot": per_lot, "total_inr": total, "crowding_loss_inr": total_loss}


def capacity_usage(
    participants: List[Participant], assignment: List[int]
) -> Tuple[Dict[str, float], Dict[str, float]]:
    proc: Dict[str, float] = {}
    tier: Dict[str, float] = {}
    for p, idx in zip(participants, assignment):
        opt = p.options[idx]
        if opt.processor_id:
            proc[opt.processor_id] = proc.get(opt.processor_id, 0.0) + p.quantity_q
        if opt.action == "STORE_THEN_SELL" and opt.storage_tier and not p.extra.get(f"in_tier:{opt.storage_tier}"):
            tier[opt.storage_tier] = tier.get(opt.storage_tier, 0.0) + p.quantity_q
    return proc, tier


# ---------------------------------------------------------------------------
# Joint solver
# ---------------------------------------------------------------------------

def _solve_cpsat(
    participants: List[Participant],
    externals: List[ExternalFlow],
    prices: Dict[Tuple[str, str, int], float],
    rooms: Dict[Tuple[str, str, int], float],
    sensitivity: float,
    proc_caps: Dict[str, float],
    tier_caps: Dict[str, float],
    hint: List[int],
    workers: int = 8,
) -> Tuple[Optional[List[int]], Dict[str, Any]]:
    from ortools.sat.python import cp_model

    model = cp_model.CpModel()
    x: List[List[Any]] = []
    for i, p in enumerate(participants):
        row = [model.NewBoolVar(f"x_{i}_{j}") for j in range(len(p.options))]
        model.AddExactlyOne(row)
        x.append(row)
        for j, var in enumerate(row):
            model.AddHint(var, 1 if hint[i] == j else 0)

    def q_units(q: float) -> int:
        return int(round(q * _QTY_UNITS))

    # Capacity constraints
    for proc_id, cap in proc_caps.items():
        terms = [q_units(p.quantity_q) * x[i][j] for i, p in enumerate(participants) for j, o in enumerate(p.options) if o.processor_id == proc_id]
        if terms:
            model.Add(sum(terms) <= q_units(max(0.0, cap)))
    for tier_id, cap in tier_caps.items():
        terms = [
            q_units(p.quantity_q) * x[i][j]
            for i, p in enumerate(participants)
            for j, o in enumerate(p.options)
            if o.action == "STORE_THEN_SELL" and o.storage_tier == tier_id and not p.extra.get(f"in_tier:{tier_id}")
        ]
        if terms:
            model.Add(sum(terms) <= q_units(max(0.0, cap)))

    objective_terms: List[Any] = []
    for i, p in enumerate(participants):
        for j in range(len(p.options)):
            objective_terms.append(int(round(option_value(p, j) * _MONEY_SCALE)) * x[i][j])

    # Crowding loss: loss_k = dip_k * P_k * Q_k with dip_k = min(cap, s * excess_k / room_k)
    if sensitivity > 0:
        keys = sorted({o.market_key for p in participants for o in p.options if o.market_key})
        s_bp = int(round(sensitivity * _BP))
        cap_bp = int(round(MAX_PRICE_DIP * _BP))
        for k_idx, key in enumerate(keys):
            ext_u = sum(q_units(e.quantity_q) for e in externals if e.market_key == key)
            member_terms = [q_units(p.quantity_q) * x[i][j] for i, p in enumerate(participants) for j, o in enumerate(p.options) if o.market_key == key]
            max_u = ext_u + sum(q_units(p.quantity_q) for p in participants)
            room_u = max(1, q_units(rooms.get(key, FALLBACK_ROOM_Q)))
            q_var = model.NewIntVar(0, max_u, f"Q_{k_idx}")
            model.Add(q_var == ext_u + sum(member_terms))
            excess = model.NewIntVar(0, max_u, f"E_{k_idx}")
            model.AddMaxEquality(excess, [q_var - room_u, 0])
            raw_bp_ub = max(1, (s_bp * max_u) // room_u + 1)
            raw_bp = model.NewIntVar(0, raw_bp_ub, f"R_{k_idx}")
            # raw_bp = ceil(s_bp * excess / room_u)
            model.Add(room_u * raw_bp >= s_bp * excess)
            model.Add(room_u * raw_bp <= s_bp * excess + room_u - 1)
            dip_bp = model.NewIntVar(0, cap_bp, f"D_{k_idx}")
            model.AddMinEquality(dip_bp, [raw_bp, cap_bp])
            prod = model.NewIntVar(0, cap_bp * max_u, f"P_{k_idx}")
            model.AddMultiplicationEquality(prod, [dip_bp, q_var])
            # loss(₹) = dip_bp/BP * price * Q_u/QTY_UNITS  -> scaled by MONEY_SCALE
            coef = int(round(prices.get(key, 0.0) * _MONEY_SCALE / (_BP * _QTY_UNITS)))
            if coef > 0:
                objective_terms.append(-coef * prod)

    model.Maximize(sum(objective_terms))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = SOLVER_TIME_LIMIT_S
    solver.parameters.num_search_workers = workers
    solver.parameters.random_seed = 7
    t0 = time.perf_counter()
    status = solver.Solve(model)
    wall_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    status_name = solver.StatusName(status)
    stats = {
        "solver": "OR-Tools CP-SAT",
        "status": status_name,
        "wall_ms": wall_ms,
        "time_limit_s": SOLVER_TIME_LIMIT_S,
        "variables": sum(len(r) for r in x),
    }
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None, stats
    assignment = [next(j for j, var in enumerate(row) if solver.Value(var)) for row in x]
    if status == cp_model.FEASIBLE:
        stats["optimality_gap_note"] = "Time limit reached; best feasible plan returned (not proven optimal)."
    return assignment, stats


def _solve_local_search(
    participants: List[Participant],
    externals: List[ExternalFlow],
    prices: Dict[Tuple[str, str, int], float],
    rooms: Dict[Tuple[str, str, int], float],
    sensitivity: float,
    proc_caps: Dict[str, float],
    tier_caps: Dict[str, float],
    start: List[int],
) -> Tuple[List[int], Dict[str, Any]]:
    """Deterministic improvement search used only if CP-SAT is unavailable."""
    t0 = time.perf_counter()

    def feasible(a: List[int]) -> bool:
        proc, tier = capacity_usage(participants, a)
        return all(v <= proc_caps.get(k, float("inf")) + 1e-6 for k, v in proc.items()) and all(
            v <= tier_caps.get(k, float("inf")) + 1e-6 for k, v in tier.items()
        )

    cur = list(start)
    if not feasible(cur):
        cur = [max(range(len(p.options)), key=lambda j, p=p: (p.options[j].processor_id is None and p.options[j].action != "STORE_THEN_SELL", option_value(p, j))) for p in participants]
    best = evaluate_assignment(participants, cur, externals, prices, rooms, sensitivity)["total_inr"]
    improved = True
    while improved:
        improved = False
        for i, p in enumerate(participants):
            for j in range(len(p.options)):
                if j == cur[i]:
                    continue
                cand = list(cur)
                cand[i] = j
                if not feasible(cand):
                    continue
                val = evaluate_assignment(participants, cand, externals, prices, rooms, sensitivity)["total_inr"]
                if val > best + 1e-6:
                    cur, best, improved = cand, val, True
    return cur, {
        "solver": "Local improvement search (CP-SAT unavailable)",
        "status": "FEASIBLE",
        "wall_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "variables": sum(len(p.options) for p in participants),
    }


# ---------------------------------------------------------------------------
# Surplus allocation (integer rupees, exact budget balance, individual rationality)
# ---------------------------------------------------------------------------

def allocate_transfers(
    fallbacks: List[float], plan_values: List[float], quantities: List[float]
) -> Tuple[Optional[List[int]], int]:
    """Return integer transfers t_i with sum(t) == 0 and plan_i + t_i >= fallback_i.

    Remaining surplus is shared in proportion to quantity using the largest-remainder method.
    Returns (None, pool) when no such transfer vector exists (pool < 0).
    """
    required = [int(math.ceil(round(f - v, 6))) for f, v in zip(fallbacks, plan_values)]
    pool = -sum(required)
    if pool < 0:
        return None, pool
    total_q = sum(quantities)
    if total_q <= 0 or pool == 0:
        return required, pool
    raw = [pool * q / total_q for q in quantities]
    base = [int(math.floor(r)) for r in raw]
    leftover = pool - sum(base)
    order = sorted(range(len(raw)), key=lambda i: (-(raw[i] - base[i]), i))
    for i in order[:leftover]:
        base[i] += 1
    transfers = [r + b for r, b in zip(required, base)]
    assert sum(transfers) == 0
    return transfers, pool


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def _option_view(opt: Option, market_names: Dict[str, str]) -> Dict[str, Any]:
    return {
        "option_id": opt.option_id,
        "action": opt.action,
        "label": opt.label,
        "target_market": opt.target_market,
        "target_name": market_names.get(opt.target_market, opt.target_market),
        "storage_tier": opt.storage_tier,
        "hold_days": opt.hold_days,
        "spoilage_pct": round(opt.spoilage_pct, 2),
        "reason_code": opt.reason_code,
    }


def compute_clearing(
    state_mgr: Any,
    participants: List[Participant],
    externals: Optional[List[ExternalFlow]] = None,
    crowding: Optional[str] = None,
    room_scale: Optional[float] = None,
    workers: int = 8,
) -> Dict[str, Any]:
    """Jointly plan the given participants and compute the cooperation dividend (read-only).

    One worker always returns the same plan when several plans are equally good.
    """
    scenario = normalize_scenario(crowding, room_scale)
    sensitivity = float(scenario["price_dip_per_100pct_over_room"])
    externals = list(externals or [])
    market_names = {m.market_id: m.name for m in state_mgr.markets}
    market_names.update({b.buyer_id: b.name for b in getattr(state_mgr, "secondary_buyers", [])})

    keys = {o.market_key for p in participants for o in p.options if o.market_key}
    keys |= {e.market_key for e in externals if e.market_key}
    forecast_cache: Dict[str, Any] = {}
    prices = {k: _gross_price(state_mgr, forecast_cache, k[0], k[1], k[2]) for k in keys}
    rooms = {k: market_room_q(k[0], k[1], scenario["room_scale"]) for k in keys}

    # Capacities: processor intake and free storage-tier space
    proc_caps = {
        b.buyer_id: float(b.intake_capacity_q)
        for b in getattr(state_mgr, "secondary_buyers", [])
        if any(o.processor_id == b.buyer_id for p in participants for o in p.options)
    }
    tier_caps: Dict[str, float] = {}
    for hub in state_mgr.hubs:
        for ch in hub.chambers:
            avail = ch.available_q if ch.available_q is not None else ch.capacity_q - ch.occupied_q - ch.reserved_q
            tier_caps[ch.storage_tier] = tier_caps.get(ch.storage_tier, 0.0) + max(0.0, float(avail))
    for p in participants:
        lot = state_mgr.lots.get(p.lot_id)
        if lot is not None and str(getattr(lot.location, "node_id", "")).startswith("HUB"):
            p.extra[f"in_tier:{lot.storage_tier}"] = True

    base = {
        "scenario": scenario,
        "disclaimers": list(SCENARIO_DISCLAIMERS),
        "computed_at_sim": getattr(state_mgr, "sim_time_iso", None),
    }
    if len(participants) < 2:
        return {
            **base,
            "outcome": "ABSTAIN",
            "abstain_reason": "At least two participating harvest lots are needed to plan together.",
            "participants": [_participant_view(p, p.baseline_idx, None, None, market_names) for p in participants],
            "market_flows": [],
            "totals": None,
            "solver": None,
        }

    baseline = [p.baseline_idx for p in participants]
    base_eval = evaluate_assignment(participants, baseline, externals, prices, rooms, sensitivity)
    base_proc, base_tier = capacity_usage(participants, baseline)
    overbooked = [
        {"resource_id": k, "kind": "processor", "name": market_names.get(k, k), "requested_q": round(v, 2), "capacity_q": round(proc_caps.get(k, 0.0), 2)}
        for k, v in base_proc.items()
        if v > proc_caps.get(k, float("inf")) + 1e-6
    ] + [
        {"resource_id": k, "kind": "storage_tier", "name": k, "requested_q": round(v, 2), "capacity_q": round(tier_caps.get(k, 0.0), 2)}
        for k, v in base_tier.items()
        if v > tier_caps.get(k, float("inf")) + 1e-6
    ]

    try:
        plan, solver_stats = _solve_cpsat(participants, externals, prices, rooms, sensitivity, proc_caps, tier_caps, baseline, workers)
    except ImportError:
        plan, solver_stats = _solve_local_search(participants, externals, prices, rooms, sensitivity, proc_caps, tier_caps, baseline)
    if plan is None:
        return {
            **base,
            "outcome": "ABSTAIN",
            "abstain_reason": "No plan satisfies every capacity limit; everyone keeps their own plan.",
            "participants": [_participant_view(p, p.baseline_idx, None, None, market_names) for p in participants],
            "market_flows": [],
            "totals": None,
            "solver": solver_stats,
            "baseline_overbooked": overbooked,
        }

    plan_eval = evaluate_assignment(participants, plan, externals, prices, rooms, sensitivity)
    # Never report a plan that is worse than the independent one when the independent one is feasible.
    if not overbooked and plan_eval["total_inr"] < base_eval["total_inr"]:
        plan, plan_eval = baseline, base_eval

    fallbacks = [row["net_inr"] for row in base_eval["per_lot"]]
    plan_values = [row["net_inr"] for row in plan_eval["per_lot"]]
    surplus = plan_eval["total_inr"] - base_eval["total_inr"]
    min_surplus = max(100.0, 2.0 * len(participants))
    transfers, pool = allocate_transfers(fallbacks, plan_values, [p.quantity_q for p in participants])

    flows_view = []
    for key in sorted(set(base_eval["flows"]) | set(plan_eval["flows"])):
        flows_view.append({
            "market_id": key[0],
            "market_name": market_names.get(key[0], key[0]),
            "crop": key[1],
            "sale_day": key[2],
            "room_q": rooms.get(key, FALLBACK_ROOM_Q),
            "gross_price_inr_q": round(prices.get(key, 0.0), 2),
            "independent_q": round(base_eval["flows"].get(key, 0.0), 2),
            "together_q": round(plan_eval["flows"].get(key, 0.0), 2),
            "independent_price_dip_pct": round(base_eval["dips"].get(key, 0.0) * 100, 2),
            "together_price_dip_pct": round(plan_eval["dips"].get(key, 0.0) * 100, 2),
        })

    moved = sum(1 for a, b in zip(baseline, plan) if a != b)
    totals = {
        "participants": len(participants),
        "lots_moved": moved,
        "total_quantity_q": round(sum(p.quantity_q for p in participants), 2),
        "independent_total_inr": round(base_eval["total_inr"], 2),
        "together_total_inr": round(plan_eval["total_inr"], 2),
        "surplus_inr": round(surplus, 2),
        "independent_crowding_loss_inr": round(base_eval["crowding_loss_inr"], 2),
        "together_crowding_loss_inr": round(plan_eval["crowding_loss_inr"], 2),
        "external_lots": len(externals),
        "external_quantity_q": round(sum(e.quantity_q for e in externals), 2),
    }

    abstain_reason: Optional[str] = None
    if moved == 0 or surplus < min_surplus:
        if overbooked and surplus <= 0:
            names = ", ".join(f"{o['name']} ({o['requested_q']:.0f}q asked vs {o['capacity_q']:.0f}q free)" for o in overbooked)
            abstain_reason = (
                f"Individual plans would overbook {names}. A capacity-safe plan exists but cannot keep every farmer "
                "at their own-plan estimate, so no offer is made."
            )
        elif moved == 0 or surplus <= 0:
            abstain_reason = "Everyone's own plans already fit together well — no extra value to share right now."
        else:
            abstain_reason = f"Extra value (₹{surplus:,.0f}) is too small to be worth coordinating (minimum ₹{min_surplus:,.0f})."
    elif transfers is None:
        abstain_reason = "Extra value is too small to keep every participant at or above their own plan."

    if abstain_reason:
        return {
            **base,
            "outcome": "ABSTAIN",
            "abstain_reason": abstain_reason,
            "participants": [
                _participant_view(p, p.baseline_idx, base_eval["per_lot"][i], None, market_names, fallback=fallbacks[i])
                for i, p in enumerate(participants)
            ],
            "market_flows": flows_view,
            "totals": totals,
            "solver": solver_stats,
            "baseline_overbooked": overbooked,
        }

    assert transfers is not None
    rows = []
    for i, p in enumerate(participants):
        p.plan_idx = plan[i]
        rows.append(
            _participant_view(
                p,
                plan[i],
                plan_eval["per_lot"][i],
                transfers[i],
                market_names,
                fallback=fallbacks[i],
                baseline_row=base_eval["per_lot"][i],
            )
        )
    totals["transfers_sum_inr"] = int(sum(transfers))
    totals["shared_dividend_inr"] = int(pool)
    totals["dividend_per_q_inr"] = round(pool / totals["total_quantity_q"], 2) if totals["total_quantity_q"] else 0.0
    return {
        **base,
        "outcome": "OFFER",
        "abstain_reason": None,
        "participants": rows,
        "market_flows": flows_view,
        "totals": totals,
        "solver": solver_stats,
        "baseline_overbooked": overbooked,
        "allocation_rule": "Each participant first receives their own-plan estimate; the remaining extra value is shared per quintal (largest-remainder rounding, exact ₹0 balance).",
    }


def _participant_view(
    p: Participant,
    plan_idx: int,
    plan_row: Optional[Dict[str, float]],
    transfer: Optional[int],
    market_names: Dict[str, str],
    fallback: Optional[float] = None,
    baseline_row: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    base_opt = p.options[p.baseline_idx]
    plan_opt = p.options[plan_idx]
    b_row = baseline_row or plan_row
    independent_net = round(fallback, 2) if fallback is not None else round(p.fallback_value_inr, 2)
    view: Dict[str, Any] = {
        "lot_id": p.lot_id,
        "farmer_id": p.farmer_id,
        "farmer_name": p.farmer_name,
        "crop": p.crop,
        "grade": p.grade,
        "quantity_q": p.quantity_q,
        "independent": {
            **_option_view(base_opt, market_names),
            "value_inr": round(p.fallback_value_inr, 2),
            "crowding_loss_inr": round(b_row["crowding_loss_inr"], 2) if b_row else 0.0,
            "net_inr": independent_net,
        },
        "together": {
            **_option_view(plan_opt, market_names),
            "value_inr": round(plan_row["value_inr"], 2) if plan_row else None,
            "crowding_loss_inr": round(plan_row["crowding_loss_inr"], 2) if plan_row else None,
            "net_before_transfer_inr": round(plan_row["net_inr"], 2) if plan_row else None,
        },
        "moved": plan_idx != p.baseline_idx,
        "transfer_inr": transfer,
    }
    if transfer is not None and plan_row is not None:
        final = plan_row["net_inr"] + transfer
        view["final_inr"] = round(final, 2)
        view["gain_inr"] = round(final - independent_net, 2)
    else:
        view["final_inr"] = None
        view["gain_inr"] = None
    return view

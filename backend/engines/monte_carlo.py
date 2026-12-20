"""Seeded Monte Carlo: what the farmers would most likely earn, selling alone and selling together.

Every run draws one possible week (prices, crowd, space in the mandi, heat) and prices BOTH choices in
that same week with the same rules. The only difference between the two sides is where each crop goes:

  alone     the option the app recommends to each farmer today
  together  the plan of the real Sell Together engine (``corridor_clearing.compute_clearing``)

Prices, freight, storage cost and spoilage come from the app's own decision and forecast engines, so
nothing here favours either side. If planning together does not help, the two sides come out equal.
The results are estimates, never a guarantee.
"""
from __future__ import annotations

import copy
from datetime import date
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

import clearing_service
from engines import corridor_clearing as cc
from engines.price_forecaster import get_mandi_intelligence
from engines.static_priors import get_seasonal_congestion_prior

DEFAULT_TRIALS = 1000
#: Different "who says yes" groups that are planned per request. The planner runs once for each.
MAX_GROUPS = 16
#: z-score of the p10 and p90 ends of the app's price range.
_Z80 = 1.2816
#: How much the crowd lowers the price is unknown, so each run draws one of the app's own levels.
_CROWD_LEVELS = [cc.CROWDING_LEVELS[k] for k in ("low", "medium", "high")]


def _summarize(values: np.ndarray) -> Dict[str, float]:
    p05, p10, p50, p90, p95 = np.percentile(values, [5, 10, 50, 90, 95])
    return {
        "mean": round(float(np.mean(values)), 2),
        "median": round(float(p50), 2),
        "p05": round(float(p05), 2),
        "p10": round(float(p10), 2),
        "p90": round(float(p90), 2),
        "p95": round(float(p95), 2),
    }


def _price_spread(state_mgr: Any, crop: str) -> float:
    """Log-price spread that reproduces the forecast engine's low to high range."""
    fc = state_mgr.get_availability_forecast(crop=crop).crops.get(crop)
    days = [d for d in (fc.days if fc else []) if d.price_low_inr_q > 0 and d.price_high_inr_q > d.price_low_inr_q]
    if not days:
        return 0.12
    widths = [np.log(d.price_high_inr_q / d.price_low_inr_q) / (2 * _Z80) for d in days]
    return float(np.clip(np.median(widths), 0.02, 0.5))


def _price_check(price: Dict[Any, float], crops: List[str]) -> List[Dict[str, Any]]:
    """Crops whose price in the app is far from what the mandis last reported, so the page can say so."""
    out = []
    for crop in crops:
        used = [v for k, v in price.items() if k[1] == crop and k[2] == 0]
        if not used:
            continue
        try:
            reported = get_mandi_intelligence(crop)["summary"].get("live_median_modal_inr_q")
        except Exception:  # no mandi data on this machine: nothing to compare with
            continue
        used_q = float(np.median(used))
        if reported and abs(used_q / float(reported) - 1.0) > 0.25:
            out.append({"crop": crop, "used_inr_q": round(used_q), "reported_inr_q": round(float(reported))})
    return out


def _plan_together(
    state_mgr: Any, parts: List[cc.Participant], joined: Tuple[bool, ...]
) -> Tuple[List[int], List[float]]:
    """Option index and transfer for every crop when only ``joined`` farmers say yes."""
    plan = [p.baseline_idx for p in parts]
    transfers = [0.0] * len(parts)
    members = [i for i, yes in enumerate(joined) if yes]
    if len(members) < 2:
        return plan, transfers
    group = [copy.deepcopy(parts[i]) for i in members]
    outside = [
        cc.ExternalFlow(p.lot_id, p.crop, p.quantity_q, p.options[p.baseline_idx].market_key)
        for i, p in enumerate(parts)
        if not joined[i]
    ]
    result = cc.compute_clearing(state_mgr, group, outside, workers=1)
    if result["outcome"] != "OFFER":
        return plan, transfers
    for i, member, row in zip(members, group, result["participants"]):
        plan[i] = member.plan_idx
        transfers[i] = float(row["transfer_inr"] or 0.0)
    return plan, transfers


def run_bccn_monte_carlo(
    state_mgr: Any,
    n_trials: int = DEFAULT_TRIALS,
    seed: int = 42,
    month: Optional[int] = None,
    participation_rate: Optional[float] = None,
    farmer_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Run reproducible trials. ``farmer_id`` adds that farmer's own crops to the result.

    ``month`` defaults to the current month. Without ``participation_rate`` every run draws its own
    share of farmers who say yes, because nobody knows it in advance.
    """
    n_trials = max(50, min(2000, int(n_trials)))
    month = int(month) if month and 1 <= int(month) <= 12 else date.today().month
    rng = np.random.default_rng(seed)

    avail, _ = clearing_service._eligible_lots(state_mgr, None)
    parts, _ = clearing_service._build(state_mgr, sorted(avail), avail)
    if not parts:
        return {"n_trials": 0, "n_lots": 0, "error": "No open crops to plan"}

    n = len(parts)
    qty = np.array([p.quantity_q for p in parts])
    crops = sorted({p.crop for p in parts})
    season = {c: get_seasonal_congestion_prior(c, month)["arrival_pressure_multiplier"] for c in crops}
    spread = {c: _price_spread(state_mgr, c) for c in crops}
    keys = sorted({o.market_key for p in parts for o in p.options if o.market_key})
    cache: Dict[str, Any] = {}
    price = {k: cc._gross_price(state_mgr, cache, *k) for k in keys}
    room = {k: cc.market_room_q(k[0], k[1], 1.0) / season[k[1]] for k in keys}

    # Who says yes: a few possible groups, each planned once by the real engine.
    n_groups = min(MAX_GROUPS, n_trials, 2**n)
    groups: List[Tuple[bool, ...]] = []
    for _ in range(n_groups):
        rate = rng.uniform(0.5, 1.0) if participation_rate is None else float(np.clip(participation_rate, 0.0, 1.0))
        groups.append(tuple(bool(x) for x in rng.random(n) < rate))
    plans = {g: _plan_together(state_mgr, parts, g) for g in set(groups)}
    alone_plan = [p.baseline_idx for p in parts]

    alone = np.zeros((n_trials, n))
    together = np.zeros((n_trials, n))
    waste = np.zeros((n_trials, 2))
    over = np.zeros((n_trials, 2), dtype=bool)

    for t in range(n_trials):
        # One possible week, shared by both sides.
        statewide = {c: rng.normal() for c in crops}
        market_noise: Dict[Tuple[str, str], float] = {}
        factor: Dict[Any, float] = {}
        for k in keys:
            mk = (k[0], k[1])
            if mk not in market_noise:
                market_noise[mk] = rng.normal()
            z = np.sqrt(0.6) * statewide[k[1]] + np.sqrt(0.4) * market_noise[mk]
            factor[k] = float(np.exp(spread[k[1]] * z))
        crowd = float(rng.choice(_CROWD_LEVELS))
        space = float(rng.uniform(0.7, 1.3))
        heat = float(np.clip(rng.lognormal(0.0, 0.35), 0.4, 3.0))

        plan, transfers = plans[groups[t % n_groups]]
        for side, (choice, extra, out) in enumerate(((alone_plan, None, alone), (plan, transfers, together))):
            flow: Dict[Any, float] = {}
            for p, j in zip(parts, choice):
                k = p.options[j].market_key
                if k:
                    flow[k] = flow.get(k, 0.0) + p.quantity_q
            dip = {k: cc.price_dip(q, room[k] * space, crowd) for k, q in flow.items()}
            over[t, side] = any(q > room[k] * space for k, q in flow.items())
            for i, (p, j) in enumerate(zip(parts, choice)):
                o = p.options[j]
                spoiled = min(1.0, o.spoilage_pct / 100.0 * heat)
                value = o.median_inr
                if o.market_key:
                    k = o.market_key
                    base, paid = price[k], price[k] * factor[k] * (1.0 - dip[k])
                    good = 1.0 - o.spoilage_pct / 100.0
                    value += p.quantity_q * (paid * (1.0 - spoiled) - base * good)
                out[t, i] = value + (extra[i] if extra else 0.0)
                waste[t, side] += p.quantity_q * 100.0 * spoiled

    gain = together.sum(axis=1) - alone.sum(axis=1)

    def pair(cols: List[int]) -> Dict[str, Any]:
        a, b = alone[:, cols].sum(axis=1), together[:, cols].sum(axis=1)
        return {"alone_inr": _summarize(a), "together_inr": _summarize(b), "gain_inr": _summarize(b - a)}

    result: Dict[str, Any] = {
        "n_trials": n_trials,
        "seed": seed,
        "month": month,
        "participation_rate": participation_rate,
        "n_lots": n,
        "total_kg": round(float(qty.sum()) * 100.0, 1),
        "d06_hardcoded_kpis_used": False,
        "independent_policy": {
            "net_inr": _summarize(alone.sum(axis=1)),
            "waste_kg": _summarize(waste[:, 0]),
            "congestion_overflow_rate": round(float(over[:, 0].mean()), 4),
        },
        "bccn_cooperative_policy": {
            "net_inr": _summarize(together.sum(axis=1)),
            "waste_kg": _summarize(waste[:, 1]),
            "congestion_overflow_rate": round(float(over[:, 1].mean()), 4),
            "mean_fraction_lots_worse_off": round(float(np.mean(together < alone - 1.0)), 4),
        },
        "cooperative_gain_inr": _summarize(gain),
        "chance_together_pays_more": round(float(np.mean(gain > 1.0)), 4),
        "chance_no_difference": round(float(np.mean(np.abs(gain) <= 1.0)), 4),
        "price_check": _price_check(price, crops),
        "assumptions": {
            "same_rules_for_both_sides": True,
            "planner": "corridor_clearing.compute_clearing",
            "price_spread_log_sd": {c: round(s, 4) for c, s in spread.items()},
            "seasonal_arrival_multipliers": season,
            "crowding_levels": _CROWD_LEVELS,
            "budget_balanced_transfers": True,
            "abstain_when_together_does_not_help": True,
        },
    }
    if farmer_id:
        mine = [i for i, p in enumerate(parts) if p.farmer_id == farmer_id]
        result["mine"] = (
            {"n_lots": len(mine), "crops": sorted({parts[i].crop for i in mine}), "quantity_q": round(float(qty[mine].sum()), 2), **pair(mine)} if mine else None
        )
    return result

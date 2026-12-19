"""Who can buy this crop, and how much reaches the farmer's hand?

One sum everywhere: latest real price (or the buyer's own offer) x weight - truck cost.
Returns numbers and short codes only; the screen writes the sentences in three languages.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import inventory_service as inv
from engines.lot_intelligence import assess_lot_safety_eligibility
from engines.pooling_planner import haversine_km
from engines.price_forecaster import get_mandi_intelligence
from engines.rescue_cascade import compute_rescue_cascade_options

ROAD_FACTOR = 1.24
ROAD_KMPH = 36.0

# Market towns named in the government price list: id, plain name, latitude, longitude.
TOWNS: Dict[str, Tuple[str, str, float, float]] = {
    "panvel": ("TOWN-PANVEL", "Panvel", 18.989, 73.117),
    "pimpri": ("TOWN-PIMPRI", "Pimpri", 18.629, 73.800),
    "moshi": ("TOWN-MOSHI", "Moshi", 18.679, 73.850),
    "khadiki": ("TOWN-KHADKI", "Khadki", 18.563, 73.842),
    "chakan": ("TOWN-CHAKAN", "Chakan", 18.760, 73.863),
    "shrirampur": ("TOWN-SHRIRAMPUR", "Shrirampur", 19.617, 74.657),
    "rahata": ("TOWN-RAHATA", "Rahata", 19.712, 74.483),
    "sangamner": ("TOWN-SANGAMNER", "Sangamner", 19.577, 74.208),
    "kalyan": ("TOWN-KALYAN", "Kalyan", 19.243, 73.135),
    "otur": ("TOWN-OTUR", "Otur", 19.272, 73.990),
    "narayangaon": ("TOWN-NARAYANGAON", "Narayangaon", 19.115, 73.970),
    "junnar": ("TOWN-JUNNAR", "Junnar", 19.208, 73.875),
    "shevgaon": ("TOWN-SHEVGAON", "Shevgaon", 19.350, 75.220),
    "parner": ("TOWN-PARNER", "Parner", 19.003, 74.440),
    "vinchur": ("TOWN-VINCHUR", "Vinchur", 20.103, 74.240),
    "niphad": ("TOWN-NIPHAD", "Niphad", 20.080, 74.110),
    "kopargaon": ("TOWN-KOPARGAON", "Kopargaon", 19.883, 74.477),
    "sinner": ("TOWN-SINNAR", "Sinnar", 19.845, 74.000),
    "pimpalgaon": ("TOWN-PIMPALGAON", "Pimpalgaon Baswant", 20.167, 73.981),
    "lasalgaon": ("APMC-LSG", "Lasalgaon", 20.145, 74.228),
    "nasik": ("APMC-NSK", "Nashik", 19.998, 73.790),
    "nashik": ("APMC-NSK", "Nashik", 19.998, 73.790),
    "mumbai": ("APMC-MUM", "Mumbai (Vashi)", 19.076, 73.009),
    "pune": ("APMC-PUNE", "Pune", 18.4876, 73.8669),
}
TOWN_BY_ID = {t[0]: t for t in TOWNS.values()}
KIND = {"food_bank": "food_bank", "animal_feed": "animal_feed", "processor": "factory"}


def _town(market: str) -> Optional[Tuple[str, str, float, float]]:
    """'Pune(Pimpri)' is the Pimpri yard, so the name in brackets wins."""
    text = market.lower()
    inner = text.split("(", 1)[1] if "(" in text else text
    return next((t for k, t in TOWNS.items() if k in inner), None) or next((t for k, t in TOWNS.items() if k in text), None)


def road_km(lot: Any, lat: float, lng: float) -> float:
    return round(haversine_km(lot.location.lat, lot.location.lng, lat, lng) * ROAD_FACTOR, 1)


def truck_rate(markets: List[Any], ident: Optional[str], km: Optional[float]) -> float:
    """Expected cost of a place on a shared truck, in rupees per quintal."""
    known = next((m for m in markets if m.market_id == ident), None)
    if known is not None:
        return float(known.transport_cost_per_q)
    if km is None:
        return 200.0
    return float(round(85 + 0.75 * km))


def truck_town(markets: List[Any], lat: float, lng: float) -> Optional[str]:
    """The shared trucks' stop closest to this place, if one is near enough to help."""
    near = min(markets, key=lambda m: haversine_km(lat, lng, m.lat, m.lng), default=None)
    return near.market_id if near is not None and haversine_km(lat, lng, near.lat, near.lng) <= 35 else None


def place_point(state_mgr: Any, ident: Optional[str]) -> Optional[Tuple[float, float]]:
    for rows, key in ((state_mgr.markets, "market_id"), (state_mgr.secondary_buyers, "buyer_id")):
        rec = next((r for r in rows if getattr(r, key) == ident), None)
        if rec is not None:
            return rec.lat, rec.lng
    town = TOWN_BY_ID.get(str(ident or ""))
    return (town[2], town[3]) if town else None


def plan_truck_rate(state_mgr: Any, lot: Any, ident: Optional[str]) -> float:
    point = place_point(state_mgr, ident)
    return truck_rate(state_mgr.markets, ident, road_km(lot, *point) if point else None)


def direct_option(state_mgr: Any, lot: Any, buyer: Any, qty: float) -> Any:
    """What the rescue rules say about this one buyer, food bank or factory (None if it cannot take the crop)."""
    safety = assess_lot_safety_eligibility(lot)
    rows = compute_rescue_cascade_options(
        lot=lot.model_copy(update={"quantity_q": qty}), markets=state_mgr.markets, buyers=[buyer],
        crops_cfg=state_mgr.crops_cfg, forecast=state_mgr.get_availability_forecast(),
        allow_human_food=bool(safety["human_edible_eligible"]),
        allow_processing=bool(safety["processing_eligible"]),
        allow_feed=bool(safety["feed_eligible"]),
    )
    return next((o for o in rows if o.target_id == buyer.buyer_id), None)


def _option(kind: str, how: str, ident: str, name: str, *, rate: float, qty: float, truck: float, km: Optional[float],
            hours: Optional[float], why: Optional[str] = None, loss: float = 0.0, **more: Any) -> Dict[str, Any]:
    gross = rate * qty
    return {
        "key": f"{kind}:{ident}", "kind": kind, "how": how, "id": ident, "name": name, "area": "", "phone": "",
        "km": km, "hours": round(hours, 1) if hours is not None else None,
        "rate_inr_q": round(rate, 2), "gross_inr": round(gross, 2), "truck_inr": round(truck, 2),
        "loss_inr": round(loss, 2), "net_inr": round(max(0.0, gross - truck - loss), 2),
        "ok": why is None, "why": why, "truck_to": None, **more,
    }


def sell_options(state_mgr: Any, lot: Any, days: int = 3) -> Dict[str, Any]:
    stock = inv.get_inventory_lot(lot.lot_id)
    qty = round(float(stock.available_qty_q) if stock else float(lot.quantity_q), 2)
    left = float(lot.effective_rsl_hours or lot.rsl_hours or 0.0)
    safe = assess_lot_safety_eligibility(lot)
    unsafe = None if safe["human_edible_eligible"] else "not_safe"
    prices = get_mandi_intelligence(lot.crop)
    fresh = prices.get("data_freshness") or {}
    out: List[Dict[str, Any]] = []

    seen: Dict[str, Dict[str, Any]] = {}
    for m in prices.get("corridor_markets") or []:
        town = _town(str(m["market"]))
        if town is None or float(m["modal_price_inr_q"]) <= 0:
            continue
        ident, name, lat, lng = town
        km = road_km(lot, lat, lng)
        row = _option(
            "mandi", "plan", ident, name, rate=float(m["modal_price_inr_q"]), qty=qty,
            truck=truck_rate(state_mgr.markets, ident, km) * qty, km=km, hours=km / ROAD_KMPH,
            why=unsafe or ("too_far" if km / ROAD_KMPH >= left else None),
            price_date=m["arrival_date"], low_inr_q=m["min_price_inr_q"], high_inr_q=m["max_price_inr_q"],
            truck_to=truck_town(state_mgr.markets, lat, lng), district=m["district"],
        )
        if ident not in seen or row["net_inr"] > seen[ident]["net_inr"]:
            seen[ident] = row
    out += seen.values()

    for a in state_mgr.aggregators:
        rate = float(a.offer_inr_per_q.get(lot.crop, 0.0))
        if rate > 0:  # the group comes to the farm, so there is no truck to pay
            out.append(_option("group", "group", a.aggregator_id, a.name, rate=rate, qty=qty, truck=0.0,
                               km=float(a.distance_km), hours=None, why=unsafe, area=a.village, phone=a.phone))

    for b in state_mgr.secondary_buyers:
        if lot.crop not in b.accepted_crops:
            continue
        kind = KIND.get(b.category, "buyer" if b.tier == 2 else "factory" if b.tier == 3 else "food_bank")
        km = road_km(lot, b.lat, b.lng)
        o = direct_option(state_mgr, lot, b, qty) if float(b.intake_capacity_q) >= qty > 0 else None
        if o is not None and o.feasible:
            rate = float(o.unit_price_inr_per_q)
            loss = max(0.0, rate * qty - o.transport_cost_inr - o.salvage_value_inr) if o.salvage_value_inr > 0 else 0.0
            out.append(_option(kind, "direct", b.buyer_id, b.name, rate=rate, qty=qty, truck=o.transport_cost_inr,
                               loss=loss, km=o.distance_km, hours=o.eta_hours, phone=b.contact, tier=b.tier))
            continue
        why = unsafe if b.tier == 2 else None
        if float(b.intake_capacity_q) < qty:
            why = "full"
        elif why is None and (b.tier != 2 or km / ROAD_KMPH >= left):
            why = "too_far" if b.tier != 2 or km / ROAD_KMPH >= left else None
        out.append(_option(kind, "plan", b.buyer_id, b.name, rate=float(b.offer_inr_per_q.get(lot.crop, 0.0)), qty=qty,
                           truck=truck_rate(state_mgr.markets, b.buyer_id, km) * qty, km=km, hours=km / ROAD_KMPH, why=why,
                           phone=b.contact, tier=b.tier, truck_to=truck_town(state_mgr.markets, b.lat, b.lng),
                           can_take_q=round(float(b.intake_capacity_q), 1)))

    out.sort(key=lambda o: (not o["ok"], -o["net_inr"], o["km"] or 0))
    best_mandi = next((o for o in out if o["kind"] == "mandi" and o["ok"]), None)
    return {
        "lot_id": lot.lot_id, "crop": lot.crop, "grade": lot.grade, "qty_q": qty,
        "hours_left": round(left, 1), "risk": lot.risk_status,
        "price_date": fresh.get("latest_arrival_date"), "price_age_days": fresh.get("age_days"),
        "price_old": bool(fresh.get("is_stale", True)),
        "options": out,
        "wait": _wait(state_mgr, lot, qty, best_mandi, days) if best_mandi and qty > 0 else None,
    }


def _wait(state_mgr: Any, lot: Any, qty: float, best: Dict[str, Any], days: int) -> Optional[Dict[str, Any]]:
    """Keep it in a cold store for some days and sell at the same mandi: more money, or less?"""
    try:
        rep = state_mgr.get_lot_decisions(lot_id=lot.lot_id, hold_days=days, lambda_risk=0.35)
    except (KeyError, ValueError):
        return None
    pick = lambda a: next((o for o in rep.options if o.action == a and not o.blocked), None)  # noqa: E731
    now, later = pick("SELL_NOW"), pick("STORE_THEN_SELL")
    tier = next((t for t in rep.storage_tiers if t.tier_id == rep.recommended_storage_tier), None)
    store = round(float(tier.cost_inr_per_q_day if tier else 8.5) * days * qty, 2)
    if later is None:
        blocked = next((o for o in rep.options if o.action == "STORE_THEN_SELL"), None)
        return {"days": days, "ok": False, "store_inr": store, "net_inr": 0.0, "diff_inr": 0.0,
                "reason": blocked.block_reason if blocked else None, "mandi": best["name"]}
    ratio = 1.0
    if now is not None and now.net_value_median_inr > 0 and later.net_value_median_inr > 0:
        ratio = max(0.7, min(1.12, (later.net_value_median_inr * qty / max(lot.quantity_q, 0.01) + store)
                             / (now.net_value_median_inr * qty / max(lot.quantity_q, 0.01))))
    net = round(max(0.0, best["net_inr"] * ratio - store), 2)
    return {"days": days, "ok": True, "store_inr": store, "net_inr": net, "diff_inr": round(net - best["net_inr"], 2),
            "reason": None, "mandi": best["name"]}

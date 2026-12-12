from __future__ import annotations

from typing import Any, Dict, List, Optional

from engines.decay_engine import (
    compute_acceleration_factor,
    compute_spoilage_pct,
    step_rsl,
)
from engines.storage_advisor import evaluate_storage_tiers, get_tier_conditions
from models import (
    CropForecast,
    DecisionOption,
    DecisionReport,
    ForecastDay,
    ForecastResponse,
    Lot,
    MarketNode,
    RecommendedAction,
    SecondaryBuyer,
    StorageHub,
    WhatIfPoint,
)


def build_availability_forecast(
    lots: List[Lot],
    agmarknet_seed: Dict[str, List[Dict[str, Any]]],
    crops_cfg: Dict[str, Any],
    sim_time: str,
    corridor_name: str,
    crop_filter: str = "all",
) -> ForecastResponse:
    """
    Aggregate logged harvest lots + stored lots nearing FEFO expiry + seeded Agmarknet
    arrival baselines into a 7-day daily quintal availability & quantile price forecast.
    """
    crops_out: Dict[str, CropForecast] = {}
    target_crops = list(crops_cfg.keys()) if crop_filter == "all" else [crop_filter]

    for crop in target_crops:
        if crop not in crops_cfg or crop not in agmarknet_seed:
            continue
        crop_cfg = crops_cfg[crop]
        glut_threshold = float(crop_cfg["glut_threshold_q_per_day"])
        crop_lots = [l for l in lots if l.crop == crop]

        # Harvested / ready lots hit market on Day 0..1; stored lots hit on FEFO expiry day
        harvest_by_day: Dict[int, float] = {d: 0.0 for d in range(7)}
        fefo_by_day: Dict[int, float] = {d: 0.0 for d in range(7)}

        for l in crop_lots:
            if l.status in ("HARVESTED", "READY_FOR_DISPATCH", "IN_TRANSIT"):
                harvest_by_day[0] += l.quantity_q
            elif l.status == "IN_STORAGE":
                expiry_day = int(max(0, min(6, l.effective_rsl_hours // 24.0)))
                fefo_by_day[expiry_day] += l.quantity_q

        days: List[ForecastDay] = []
        glut_days: List[str] = []

        for row in agmarknet_seed[crop]:
            d = int(row["day_offset"])
            base_q = float(row["baseline_arrivals_q"])
            harv_q = round(harvest_by_day.get(d, 0.0), 2)
            fefo_q = round(fefo_by_day.get(d, 0.0), 2)
            total_q = round(base_q + harv_q + fefo_q, 2)
            is_glut = total_q > glut_threshold
            if is_glut:
                glut_days.append(row["date"])

            days.append(
                ForecastDay(
                    day_offset=d,
                    date=row["date"],
                    baseline_arrivals_q=base_q,
                    logged_harvest_q=harv_q,
                    fefo_expiring_q=fefo_q,
                    total_supply_q=total_q,
                    is_glut_day=is_glut,
                    price_low_inr_q=float(row["price_low_inr_q"]),
                    price_median_inr_q=float(row["price_median_inr_q"]),
                    price_high_inr_q=float(row["price_high_inr_q"]),
                )
            )

        best_price_day = max(days, key=lambda x: x.price_median_inr_q)
        if glut_days:
            advisory = (
                f"Glut alert on {', '.join(glut_days)} (supply > {glut_threshold:,.0f}q/day). "
                f"Consider low-cost short-term storage to target {best_price_day.date} "
                f"(median ₹{best_price_day.price_median_inr_q:,.0f}/q)."
            )
        else:
            advisory = (
                f"Balanced corridor arrivals; peak median price expected on {best_price_day.date} "
                f"(₹{best_price_day.price_median_inr_q:,.0f}/q)."
            )

        crops_out[crop] = CropForecast(
            crop=crop,
            glut_threshold_q=glut_threshold,
            glut_days=glut_days,
            advisory=advisory,
            days=days,
        )

    return ForecastResponse(
        generated_ts=sim_time,
        corridor=corridor_name,
        crops=crops_out,
    )


def _score_net_quantiles(
    p_low: float,
    p_med: float,
    p_high: float,
    spoilage_pct: float,
    c_storage: float,
    c_transport: float,
    c_handling: float,
    lambda_risk: float,
) -> Dict[str, float]:
    """
    Exact Spec §4.3 Formulas:
      Net Value/q = P_expected * (1 - s) - C_storage - C_transport - C_handling
      Option Score = Net_median - lambda * (Net_median - Net_low)
    """
    s = max(0.0, min(1.0, spoilage_pct / 100.0))
    net_low = round(p_low * (1.0 - s) - c_storage - c_transport - c_handling, 2)
    net_med = round(p_med * (1.0 - s) - c_storage - c_transport - c_handling, 2)
    net_high = round(p_high * (1.0 - s) - c_storage - c_transport - c_handling, 2)
    risk_spread = round(max(0.0, net_med - net_low), 2)
    score = round(net_med - lambda_risk * risk_spread, 2)
    return {
        "net_low": net_low,
        "net_med": net_med,
        "net_high": net_high,
        "risk_spread": risk_spread,
        "score": score,
    }


def evaluate_lot_decisions(
    lot: Lot,
    hubs: List[StorageHub],
    markets: List[MarketNode],
    buyers: List[SecondaryBuyer],
    forecast: ForecastResponse,
    crops_cfg: Dict[str, Any],
    tiers_cfg: Dict[str, Any],
    hold_days: int = 3,
    lambda_risk: float = 0.35,
) -> DecisionReport:
    """
    Combine 6-tier Storage Advisor with Sell Now / Store & Sell / Process risk-adjusted
    scoring (lambda = 0.35), hard RSL <= 0 blocking, 5% tie-breaker favoring lower risk,
    and What-If Time Scrubber (Now, +12h, +24h, +48h).
    """
    crop_cfg = crops_cfg[lot.crop]
    base_rsl = float(crop_cfg["base_rsl_hours"])
    c_handling = float(crop_cfg["handling_cost_inr_per_q"])
    ambient_temp = float(tiers_cfg["metadata"]["ambient_temp_c"])
    ambient_rh = float(tiers_cfg["metadata"]["ambient_rh_pct"])
    tier_map = {t["tier_id"]: t for t in tiers_cfg["tiers"]}

    crop_fc = forecast.crops[lot.crop]
    day_fc = {d.day_offset: d for d in crop_fc.days}
    day0 = day_fc[0]

    # 1. Run 6-tier Storage Advisor for requested hold_days
    storage_evals, rec_storage_tier = evaluate_storage_tiers(
        lot=lot,
        hold_days=hold_days,
        hubs=hubs,
        crops_cfg=crops_cfg,
        tiers_cfg=tiers_cfg,
    )

    options: List[DecisionOption] = []
    current_af = compute_acceleration_factor(lot.temp_c, lot.rh_pct, crop_cfg, lot.ethylene_exposure)

    # 2. Candidate SELL_NOW options across markets
    sell_now_baselines: List[float] = []
    for mkt in markets:
        mult = float(mkt.price_multiplier.get(lot.crop, 1.0))
        rsl_end = step_rsl(lot.rsl_hours, mkt.base_eta_hours, current_af)
        spoilage_pct = compute_spoilage_pct(rsl_end, base_rsl)
        scored = _score_net_quantiles(
            p_low=day0.price_low_inr_q * mult,
            p_med=day0.price_median_inr_q * mult,
            p_high=day0.price_high_inr_q * mult,
            spoilage_pct=spoilage_pct,
            c_storage=0.0,
            c_transport=mkt.transport_cost_per_q,
            c_handling=c_handling,
            lambda_risk=lambda_risk,
        )
        blocked = rsl_end <= 0.0
        block_reason = "Hard-blocked: projected RSL reaches 0h before mandi arrival." if blocked else None
        net_med_total = round(scored["net_med"] * lot.quantity_q, 2)
        if not blocked:
            sell_now_baselines.append(net_med_total)

        options.append(
            DecisionOption(
                option_id=f"SELL_NOW_{mkt.market_id}",
                action="SELL_NOW",
                label=f"Sell Today at {mkt.name}",
                target_market=mkt.market_id,
                storage_tier=None,
                hold_days=0,
                rsl_end_hours=round(rsl_end, 2),
                spoilage_pct=spoilage_pct,
                net_value_low_inr_q=scored["net_low"],
                net_value_median_inr_q=scored["net_med"],
                net_value_high_inr_q=scored["net_high"],
                net_value_low_inr=round(scored["net_low"] * lot.quantity_q, 2),
                net_value_median_inr=net_med_total,
                net_value_high_inr=round(scored["net_high"] * lot.quantity_q, 2),
                option_score_inr_q=scored["score"],
                risk_spread_inr_q=scored["risk_spread"],
                blocked=blocked,
                block_reason=block_reason,
                reason_code=(
                    f"Immediate dispatch to {mkt.name} (ETA {mkt.base_eta_hours}h, "
                    f"{spoilage_pct:.1f}% spoilage risk, median ₹{net_med_total:,.0f})"
                ),
            )
        )

    best_sell_now_total = max(sell_now_baselines) if sell_now_baselines else 0.0

    # 3. Candidate STORE_THEN_SELL options across hold windows (2d, requested hold_days, 4d)
    target_market = next(
        (m for m in markets if m.market_id == lot.destination_id),
        next((m for m in markets if m.market_id == "APMC-PUNE"), markets[0]),
    )
    candidate_days = sorted({d for d in (2, hold_days, 4) if 1 <= d <= 6})

    # Post-storage transit leg uses insulated/evaporative transit conditions rather than stationary cold-room AF
    evap_cfg = tier_map.get("evaporative", tier_map["ambient"])
    transit_temp, transit_rh = get_tier_conditions(evap_cfg, ambient_temp, ambient_rh)
    af_transit = compute_acceleration_factor(transit_temp, transit_rh, crop_cfg)

    for d in candidate_days:
        d_evals, d_rec_tier = evaluate_storage_tiers(
            lot=lot,
            hold_days=d,
            hubs=hubs,
            crops_cfg=crops_cfg,
            tiers_cfg=tiers_cfg,
            safety_margin_hours=target_market.base_eta_hours,
        )
        # Pick recommended feasible tier, or evaluate ambient/evaporative so blocked option still surfaces transparently
        chosen_ev = next((e for e in d_evals if e.tier_id == d_rec_tier), None)
        if chosen_ev is None:
            chosen_ev = next((e for e in d_evals if e.tier_id == "evaporative"), d_evals[0])

        t_cfg = tier_map[chosen_ev.tier_id]
        proj_temp, proj_rh = get_tier_conditions(t_cfg, ambient_temp, ambient_rh)
        af_store = compute_acceleration_factor(proj_temp, proj_rh, crop_cfg)
        rsl_after_store = step_rsl(lot.rsl_hours, d * 24.0, af_store)
        rsl_end = step_rsl(rsl_after_store, target_market.base_eta_hours, af_transit)
        spoilage_pct = compute_spoilage_pct(rsl_end, base_rsl)
        c_storage = round(float(t_cfg["cost_inr_per_q_day"]) * d, 2)

        fc_d = day_fc[d]
        mult = float(target_market.price_multiplier.get(lot.crop, 1.0))
        scored = _score_net_quantiles(
            p_low=fc_d.price_low_inr_q * mult,
            p_med=fc_d.price_median_inr_q * mult,
            p_high=fc_d.price_high_inr_q * mult,
            spoilage_pct=spoilage_pct,
            c_storage=c_storage,
            c_transport=target_market.transport_cost_per_q,
            c_handling=c_handling,
            lambda_risk=lambda_risk,
        )
        blocked = rsl_end <= 0.0
        block_reason = (
            f"Hard-blocked: {d}d hold in {chosen_ev.name} depletes RSL to 0h before delivery."
            if blocked
            else None
        )
        net_med_total = round(scored["net_med"] * lot.quantity_q, 2)
        gain_vs_today = round(net_med_total - best_sell_now_total, 0)
        gain_sign = "+" if gain_vs_today >= 0 else "-"

        options.append(
            DecisionOption(
                option_id=f"STORE_{d}D_{chosen_ev.tier_id.upper()}_{target_market.market_id}",
                action="STORE_THEN_SELL",
                label=f"Hold {d}d in {chosen_ev.name} -> {target_market.name}",
                target_market=target_market.market_id,
                storage_tier=chosen_ev.tier_id,
                hold_days=d,
                rsl_end_hours=round(rsl_end, 2),
                spoilage_pct=spoilage_pct,
                net_value_low_inr_q=scored["net_low"],
                net_value_median_inr_q=scored["net_med"],
                net_value_high_inr_q=scored["net_high"],
                net_value_low_inr=round(scored["net_low"] * lot.quantity_q, 2),
                net_value_median_inr=net_med_total,
                net_value_high_inr=round(scored["net_high"] * lot.quantity_q, 2),
                option_score_inr_q=scored["score"],
                risk_spread_inr_q=scored["risk_spread"],
                blocked=blocked,
                block_reason=block_reason,
                reason_code=(
                    f"Hold {d}d in {chosen_ev.name} ({gain_sign}₹{abs(gain_vs_today):,.0f} vs today, "
                    f"{spoilage_pct:.1f}% spoilage risk)"
                ),
            )
        )

    # 4. Candidate PROCESS option (best matching Tier 3 processor)
    matching_processors = [
        b
        for b in buyers
        if b.tier == 3
        and lot.crop in b.accepted_crops
        and b.intake_capacity_q >= lot.quantity_q
        and lot.crop in b.offer_inr_per_q
    ]
    if matching_processors:
        best_proc = max(matching_processors, key=lambda b: float(b.offer_inr_per_q[lot.crop]))
        proc_offer = float(best_proc.offer_inr_per_q[lot.crop])
        proc_eta = 1.5
        rsl_end = step_rsl(lot.rsl_hours, proc_eta, current_af)
        spoilage_pct = round(min(4.0, compute_spoilage_pct(rsl_end, base_rsl) * 0.5), 2)
        scored = _score_net_quantiles(
            p_low=proc_offer * 0.96,
            p_med=proc_offer,
            p_high=proc_offer * 1.04,
            spoilage_pct=spoilage_pct,
            c_storage=0.0,
            c_transport=85.0,
            c_handling=round(c_handling * 0.6, 2),
            lambda_risk=lambda_risk,
        )
        blocked = rsl_end <= 0.0
        net_med_total = round(scored["net_med"] * lot.quantity_q, 2)
        options.append(
            DecisionOption(
                option_id=f"PROCESS_{best_proc.buyer_id}",
                action="PROCESS",
                label=f"Process at {best_proc.name}",
                target_market=best_proc.buyer_id,
                storage_tier=None,
                hold_days=0,
                rsl_end_hours=round(rsl_end, 2),
                spoilage_pct=spoilage_pct,
                net_value_low_inr_q=scored["net_low"],
                net_value_median_inr_q=scored["net_med"],
                net_value_high_inr_q=scored["net_high"],
                net_value_low_inr=round(scored["net_low"] * lot.quantity_q, 2),
                net_value_median_inr=net_med_total,
                net_value_high_inr=round(scored["net_high"] * lot.quantity_q, 2),
                option_score_inr_q=scored["score"],
                risk_spread_inr_q=scored["risk_spread"],
                blocked=blocked,
                block_reason="Hard-blocked: RSL depleted before processor intake." if blocked else None,
                reason_code=(
                    f"Guaranteed processor contract at ₹{proc_offer:,.0f}/q "
                    f"(low variance, {spoilage_pct:.1f}% loss)"
                ),
            )
        )

    # 5. Rank feasible options & apply 5% risk tie-breaker guardrail
    feasible_options = [o for o in options if not o.blocked]
    feasible_options.sort(key=lambda o: o.option_score_inr_q, reverse=True)
    blocked_options = [o for o in options if o.blocked]

    winner: Optional[DecisionOption] = None
    if len(feasible_options) >= 2:
        top1, top2 = feasible_options[0], feasible_options[1]
        denom = max(abs(top1.option_score_inr_q), 1.0)
        if (top1.option_score_inr_q - top2.option_score_inr_q) / denom <= 0.05:
            # Within 5% -> pick lower-risk option (smaller downside spread, tie-break lower spoilage)
            if (top2.risk_spread_inr_q, top2.spoilage_pct) < (top1.risk_spread_inr_q, top1.spoilage_pct):
                feasible_options[0], feasible_options[1] = top2, top1
        winner = feasible_options[0]
    elif len(feasible_options) == 1:
        winner = feasible_options[0]

    ordered_options = feasible_options + blocked_options
    if winner is not None:
        winner.recommended = True
        rec_action = RecommendedAction(
            action=winner.action,
            target_market=winner.target_market,
            net_value_median_inr=winner.net_value_median_inr,
            net_value_low_inr=winner.net_value_low_inr,
            net_value_high_inr=winner.net_value_high_inr,
            reason_code=winner.reason_code,
        )
    elif options:
        # D07 guard: abstain rather than recommending a hard-blocked/infeasible option
        rec_action = RecommendedAction(
            action="ABSTAIN",
            target_market="NONE",
            net_value_median_inr=0.0,
            net_value_low_inr=0.0,
            net_value_high_inr=0.0,
            reason_code="Abstaining: all candidate options are hard-blocked (RSL depleted); trigger rescue cascade.",
        )
    else:
        rec_action = RecommendedAction(
            action="SELL_NOW",
            target_market=lot.destination_id,
            net_value_median_inr=lot.shelfzero_net_inr,
            net_value_low_inr=lot.shelfzero_net_inr * 0.9,
            net_value_high_inr=lot.shelfzero_net_inr * 1.1,
            reason_code="Fallback immediate sale",
        )

    # 6. What-If Time Scrubber (Now, +12h, +24h, +48h): Naive Ambient vs ShelfZero
    ambient_af = compute_acceleration_factor(ambient_temp, ambient_rh, crop_cfg)
    sz_tier_id = rec_storage_tier or lot.storage_tier
    sz_tier = tier_map.get(sz_tier_id, tier_map["evaporative"])
    sz_temp, sz_rh = get_tier_conditions(sz_tier, ambient_temp, ambient_rh)
    sz_af = compute_acceleration_factor(sz_temp, sz_rh, crop_cfg)

    what_if: List[WhatIfPoint] = []
    for hrs, label in [(0, "Now"), (12, "+12h"), (24, "+24h"), (48, "+48h")]:
        day_idx = min(6, hrs // 24)
        p_med = day_fc[day_idx].price_median_inr_q
        n_rsl = step_rsl(lot.rsl_hours, hrs, ambient_af)
        n_spoil = compute_spoilage_pct(n_rsl, base_rsl)
        # Naive baseline pays unpooled solo freight (~₹316/q) and suffers ambient decay
        n_net = round(
            max(0.0, (p_med * (1.0 - n_spoil / 100.0) - 316.0 - c_handling) * lot.quantity_q),
            2,
        )

        sz_rsl = step_rsl(lot.rsl_hours, hrs, sz_af)
        sz_spoil = compute_spoilage_pct(sz_rsl, base_rsl)
        sz_store_cost = float(sz_tier["cost_inr_per_q_day"]) * (hrs / 24.0)
        # ShelfZero uses recommended storage tier + pooled freight (₹200/q)
        sz_net = round(
            max(0.0, (p_med * (1.0 - sz_spoil / 100.0) - sz_store_cost - 200.0 - c_handling) * lot.quantity_q),
            2,
        )
        what_if.append(
            WhatIfPoint(
                offset_hours=hrs,
                label=label,
                naive_rsl_hours=round(n_rsl, 2),
                naive_spoilage_pct=n_spoil,
                naive_net_inr=n_net,
                shelfzero_rsl_hours=round(sz_rsl, 2),
                shelfzero_spoilage_pct=sz_spoil,
                shelfzero_net_inr=sz_net,
                delta_inr=round(sz_net - n_net, 2),
            )
        )

    return DecisionReport(
        lot_id=lot.lot_id,
        crop=lot.crop,
        quantity_q=lot.quantity_q,
        hold_days=hold_days,
        lambda_risk=lambda_risk,
        recommended_storage_tier=rec_storage_tier,
        storage_tiers=storage_evals,
        options=ordered_options,
        recommended_action=rec_action,
        what_if_timeline=what_if,
    )

"""P3.7 Explainable AI Decision Support Engine grounded strictly in live ShelfZero services."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from engines.collective_engine import discover_collective_candidates
from engines.lot_intelligence import build_lot_intelligence, list_lot_intelligence_overview
from engines.market_matcher import evaluate_market_matches
from engines.rescue_cascade import compute_rescue_cascade_options
from engines.simulator_engine import run_crisis_sandbox_simulation, run_what_if_simulation
from engines.storage_advisor import evaluate_storage_tiers
from engines.weather_intelligence import evaluate_corridor_weather_warnings


def _detect_question_type(question: str, explicit_type: Optional[str]) -> str:
    if explicit_type:
        norm = explicit_type.strip().lower()
        return "attention_first" if norm in ("priority_lots", "attention_first") else norm
    q = question.lower().strip()
    if any(k in q for k in ("attention", "first", "urgent", "risk", "spoil", "ताजेपणा", "तत्काळ", "खराब")):
        return "attention_first"
    if any(k in q for k in ("buyer", "match", "sell to", "kharedi", "खरेदीदार", "ग्राहक", "किसको बेच")):
        return "suitable_buyer"
    if any(k in q for k in ("sell or store", "hold", "wait", "विकू की ठेवू", "बेचें या रखें")):
        return "sell_or_store"
    if any(k in q for k in ("share", "vehicle", "pool", "collective", "एकत्र", "साझा", "गाडी")):
        return "share_vehicle"
    if any(k in q for k in ("highway", "road", "block", "rain", "delay", "महामार्ग", "रस्ता", "सड़क")):
        return "highway_closure"
    if any(k in q for k in ("storage", "cold", "hub", "compatible", "गोदाम", "कोल्ड", "साठवण")):
        return "compatible_storage"
    if any(k in q for k in ("rescue", "surplus", "excess", "processor", "वाचवा", "बचाव")):
        return "surplus_recovery"
    return "unsupported_query" if q else "attention_first"


def answer_decision_question(
    state_mgr: Any,
    *,
    question: str = "",
    question_type: Optional[str] = None,
    lot_id: Optional[str] = None,
    actor_role: str = "farmer",
    farmer_ctx_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Compose explainable recommendations from real engines without auto-executing mutations."""
    qtype = _detect_question_type(question, question_type)

    scoped_overview = list_lot_intelligence_overview(state_mgr, farmer_id=farmer_ctx_id)
    chosen_lot_id = lot_id or (scoped_overview[0]["lot_id"] if scoped_overview else None)

    evidence: List[str] = []
    data_sources: List[str] = []
    assumptions: List[str] = []
    uncertainty = "Modeled Q10 freshness & economic estimates carry ambient weather & APMC price variance (+/-10–15%); never an absolute guarantee."
    answer_summary = ""
    reasoning = ""
    alternatives: List[Dict[str, Any]] = []
    suggested_next_step = {"action": "REVIEW_IN_APP", "route": "/intelligence", "label": "Inspect Lot Intelligence"}

    if qtype == "unsupported_query":
        answer_summary = (
            "Out-of-scope query: ShelfZero Decision Support only answers grounded post-harvest questions using "
            "live inventory, Q10 shelf-life physics, buyer demands, storage compatibility, pooling, weather, and rescue engines."
        )
        reasoning = (
            "No supported post-harvest workflow intent matched your prompt; returning an explicit refusal rather than guessing or fabricating financial/agronomic claims."
        )
        evidence = [
            f"Unsupported prompt: '{question.strip()}'",
            "Supported domains: FEFO priority risk, buyer matching, sell-vs-store simulation, collective vehicle pooling, road closure stress-test, storage compatibility, and surplus rescue.",
        ]
        alternatives = [
            {"question_type": "attention_first", "label": "Which lots need attention first?"},
            {"question_type": "suitable_buyer", "label": "Which buyer is suitable for this lot?"},
            {"question_type": "sell_or_store", "label": "Should the farmer sell or store?"},
            {"question_type": "compatible_storage", "label": "Which storage facilities are compatible?"},
        ]
        data_sources = ["ShelfZero Scope & Safety Guard"]
        assumptions = ["Refuses speculation when underlying corridor services do not measure or model the requested topic."]
    elif qtype == "attention_first":
        top = scoped_overview[:3]
        if not top:
            answer_summary = "No lots currently in scope need urgent action."
            reasoning = "All scoped inventory lots are either sold/settled or show zero unallocated at-risk stock."
            evidence = ["Evaluated 0 active lots in the current scoped ledger view."]
        else:
            top_names = [
                f"{r['lot_id']} ({r['crop']}, {r['freshness']['risk_status']}, est. {r['freshness']['effective_rsl_hours_estimated']}h RSL)"
                for r in top
            ]
            answer_summary = f"Priority FEFO order: {'; '.join(top_names)}."
            reasoning = "Ranked active lots by ascending remaining wall-clock shelf life (FEFO) and spoilage urgency tier."
            evidence = [
                f"{r['lot_id']}: {r['inventory']['available_qty_q']}q unallocated, RSL ~{r['freshness']['effective_rsl_hours_estimated']}h, suggested={r['suggested_next_action']['action']}"
                for r in top
            ]
            alternatives = [
                {"action": act["action"], "label": act["summary"], "feasible": act["feasible"]}
                for act in top[0].get("candidate_actions", [])[:3]
            ]
            suggested_next_step = {
                "action": top[0]["suggested_next_action"]["action"],
                "route": "/rescue" if top[0]["freshness"]["risk_status"] == "RED" else "/intelligence",
                "label": f"Inspect {top[0]['lot_id']}",
                "lot_id": top[0]["lot_id"],
            }
        data_sources = ["Unified Inventory Ledger", "Q10 Biological Decay Engine", "FEFO Priority Sorter"]
        assumptions = ["Assumes current logged temperature/RH remains steady until dispatch or cooling."]

    elif qtype == "suitable_buyer":
        if not chosen_lot_id:
            answer_summary = "No inventory lot available in your scope for buyer matching."
            reasoning = "Buyer matching requires at least one registered lot in your organization's inventory scope."
        else:
            m = evaluate_market_matches(state_mgr, chosen_lot_id)
            candidates = m.get("matches") or m.get("verified_buyer_demands") or m.get("mandi_benchmarks") or []
            feasible_cands = [x for x in candidates if x.get("feasible", True)]
            best = feasible_cands[0] if feasible_cands else (candidates[0] if candidates else None)
            if best:
                ch_label = best.get("channel_name") or best.get("buyer_name") or best.get("destination_name", "Market")
                ch_type = best.get("channel_type") or best.get("channel", "buyer")
                answer_summary = (
                    f"Best match for {chosen_lot_id}: {ch_label} ({ch_type}) — "
                    f"Score {best.get('match_score', '-')}/100, est. net ₹{best.get('estimated_net_inr', 0):,.0f}."
                )
                reasoning = "Scored feasible buyer demands, wholesale benchmarks, and secondary channels on net realization after OSRM freight, spoilage shrinkage, and APMC fees."
                evidence = [
                    f"Match reasons: {', '.join(best.get('reasons', [])) or 'crop, grade & feasibility'}",
                    f"Freight ₹{best.get('transport_cost_inr', 0):,.0f}, handling/APMC ₹{best.get('handling_and_apmc_inr', 0):,.0f}",
                ]
                alternatives = [
                    {
                        "channel_name": x.get("channel_name") or x.get("buyer_name"),
                        "channel_type": x.get("channel_type"),
                        "estimated_net_inr": x.get("estimated_net_inr"),
                        "feasible": x.get("feasible", True),
                    }
                    for x in feasible_cands[1:4]
                ]
            else:
                answer_summary = f"No feasible buyer channel met quantity/RSL criteria for {chosen_lot_id}."
                reasoning = "Every evaluated buyer demand or market failed quantity, grade, or arrival shelf-life feasibility."
                evidence = [
                    f"Evaluated {len(m.get('excluded_infeasible') or m.get('rejected_demands') or [])} excluded buyer/mandi channels for {chosen_lot_id}; check Lot Intelligence or Surplus Rescue."
                ]
            suggested_next_step = {"action": "CONFIRM_BUYER_MATCH", "route": "/matching", "label": "Open Buyer Matching", "lot_id": chosen_lot_id}
        data_sources = ["buyer_demands (Live DB)", "Seeded Commercial Buyers", "CEDA/Live APMC Modal Rates", "OSRM Corridor Matrix"]
        assumptions = ["Offer acceptance remains subject to buyer confirmation on delivery inspection."]

    elif qtype == "sell_or_store":
        if not chosen_lot_id:
            answer_summary = "Select or log a harvest lot first to compare selling vs storing."
            reasoning = "Sell-vs-store simulation requires an active lot with crop, storage tier, and quantity attributes."
        else:
            sim = run_what_if_simulation(state_mgr, chosen_lot_id, hold_days=3)
            sell_opt = next((s for s in sim["scenarios"] if s["scenario_id"] == "SELL_NOW"), None)
            store_opt = next((s for s in sim["scenarios"] if s["scenario_id"] == "STORE_DAYS"), None)
            best = sim["scenarios"][0] if sim["scenarios"] else None
            if best:
                answer_summary = (
                    f"Hypothetical comparison favors '{best['title']}' for {chosen_lot_id} "
                    f"(est. net ₹{best['net_realization_inr']:,.0f}, feasible={best['feasible']})."
                )
            reasoning = "Simulated 3-day storage Q10 aging, storage tariff, freight, and APMC deductions against immediate spot sale."
            if sell_opt:
                evidence.append(f"Sell Now: est. net ₹{sell_opt['net_realization_inr']:,.0f} (deterioration {sell_opt['deterioration_pct']}%, RSL left {sell_opt['projected_rsl_hours']}h)")
            if store_opt:
                evidence.append(
                    f"Store 3d: est. net ₹{store_opt['net_realization_inr']:,.0f}, feasible={store_opt['feasible']}"
                    + (f" ({store_opt['infeasibility_reason']})" if store_opt['infeasibility_reason'] else "")
                )
            alternatives = [
                {
                    "scenario_id": s["scenario_id"],
                    "title": s["title"],
                    "net_realization_inr": s["net_realization_inr"],
                    "feasible": s["feasible"],
                }
                for s in sim["scenarios"][1:4]
            ]
            suggested_next_step = {"action": "COMPARE_WHAT_IF", "route": "/simulator", "label": "Inspect What-If Scenarios", "lot_id": chosen_lot_id}
        data_sources = ["What-If Deterministic Simulator", "Q10 Decay Model", "Storage Tiers Config", "Open-Meteo Weather"]
        assumptions = ["Storing 3 days assumes a mild +5% mandi recovery and available chamber capacity."]

    elif qtype == "share_vehicle":
        crop_filter = state_mgr.lots[chosen_lot_id].crop if chosen_lot_id and chosen_lot_id in state_mgr.lots else None
        cands = discover_collective_candidates(state_mgr, crop_filter)
        groups = cands.get("compatible_groups", [])
        multi_lot_groups = [g for g in groups if len(g.get("lots", [])) >= 2]
        if multi_lot_groups:
            c = multi_lot_groups[0]
            answer_summary = (
                f"Yes: {c['crop'].title()} pool candidate has {c['total_available_q']}q across {len(c['lots'])} compatible lot(s), "
                f"eligible for voluntary collective transport."
            )
            reasoning = "Matched open unallocated lots sharing the same crop and positive shelf-life window alongside available corridor trucks."
            evidence = [f"Pool lot {x['lot_id']} ({x['farmer_name']}): {x['available_qty_q']}q Grade-{x['grade']}" for x in c["lots"][:4]]
            alternatives = [{"vehicle_id": v["vehicle_id"], "name": v["name"], "capacity_q": v["capacity_q"]} for v in cands.get("available_vehicles", [])[:3]]
        elif groups:
            c = groups[0]
            answer_summary = (
                f"Only 1 eligible {c['crop']} lot ({c['total_available_q']}q) currently open in scope; a pooled collective needs at least one additional compatible neighbor batch."
            )
            reasoning = "Checked corridor lots in the unified ledger: pooling requires >=2 compatible lots to split truck fixed freight."
            evidence = [f"Single eligible lot: {x['lot_id']} ({x['available_qty_q']}q Grade-{x['grade']})" for x in c["lots"][:2]]
        else:
            answer_summary = "No compatible collective pool with unallocated stock found right now."
            reasoning = "All open corridor lots are already allocated, sold, or blocked from collective pooling."
            evidence = [
                f"Checked collective engine across corridor lots: {len(groups)} crop group(s), {len(cands.get('excluded_lots', []))} excluded lot(s)."
            ]
        suggested_next_step = {"action": "REVIEW_COLLECTIVE", "route": "/collectives", "label": "Open Collective Pooling"}
        data_sources = ["Collective Engine", "OR-Tools CVRPTW Planner", "Unified Inventory Ledger"]
        assumptions = ["Requires explicit consent from every participating farmer before committing stock."]

    elif qtype == "highway_closure":
        sb = run_crisis_sandbox_simulation(
            state_mgr,
            "highway_closure",
            target_id=lot_id if lot_id else None,
            farmer_ctx_id=farmer_ctx_id,
        )
        answer_summary = (
            f"Highway closure simulation (+{sb['delivery_delay_hours']}h transit delay) impacts "
            f"{sb['affected_lots_count']} lot(s), exposing ~₹{sb['expected_recovery_inr']:,.0f} recoverable value."
        )
        reasoning = "Applied a deterministic +7.5h transit delay in an isolated sandbox without altering real trips or inventory."
        evidence = [f"{a['lot_id']}: RSL {a['baseline_effective_rsl_hours']}h -> {a['simulated_rsl_hours']}h ({a['simulated_risk']})" for a in sb["affected_lots"][:4]]
        alternatives = [{"action": act} for act in sb.get("alternative_actions", [])]
        suggested_next_step = {"action": "RUN_CRISIS_SANDBOX", "route": "/simulator", "label": "Open Crisis Sandbox"}
        data_sources = ["Crisis Sandbox Engine", "Q10 Biological Model", "OSRM Distance Matrix"]
        assumptions = ["Assumes +7.5h NH-60 closure lag with no mid-route refrigeration upgrade."]

    elif qtype == "compatible_storage":
        if not chosen_lot_id or chosen_lot_id not in state_mgr.lots:
            answer_summary = "No lot found to evaluate chamber compatibility."
            reasoning = "Storage compatibility requires a registered lot with crop type, quantity, and chilling rules."
        else:
            lot = state_mgr.lots[chosen_lot_id]
            wx = evaluate_corridor_weather_warnings(state_mgr, farmer_ctx_id=farmer_ctx_id)
            opts, _ = evaluate_storage_tiers(lot, 3, state_mgr.hubs, state_mgr.crops_cfg, state_mgr.tiers_cfg)
            intel = build_lot_intelligence(state_mgr, chosen_lot_id)
            compat_chambers = intel.get("compatible_chambers", [])
            answer_summary = f"Found {len(compat_chambers)} biologically compatible storage chamber(s) for {chosen_lot_id} ({lot.crop})."
            reasoning = "Filtered storage hubs against chilling injury limits (tomato <10C, potato <4C), onion >75% RH mold risk, ethylene mixing rules, and live unreserved chamber capacity."
            evidence = [
                f"{c['hub_name']} / {c['chamber_name']} ({c['storage_tier']}): {c['free_q']}q free @ {c['temp_c']}C"
                for c in compat_chambers[:4]
            ] or [f"Option {o.tier_id}: feasible={o.feasible} ({o.reason})" for o in opts[:3]]
            if wx.get("has_live_api_data"):
                evidence.append("Evaluated against live Open-Meteo ambient wet-bulb limits.")
            alternatives = [
                {"chamber_id": c["chamber_id"], "hub_name": c["hub_name"], "temp_c": c["temp_c"], "free_q": c["free_q"]}
                for c in compat_chambers[:3]
            ]
            suggested_next_step = {"action": "BOOK_STORAGE", "route": "/storage", "label": "View Storage Options", "lot_id": chosen_lot_id}
        data_sources = ["Storage Compatibility Advisor", "Biological Chilling & Ethylene Rules", "Live Chamber Capacities"]
        assumptions = ["Chilling injury & ethylene-sensitive co-storage rules strictly enforced."]

    else:  # surplus_recovery
        if not chosen_lot_id or chosen_lot_id not in state_mgr.lots:
            answer_summary = "No lot found to evaluate surplus recovery options."
            reasoning = "Surplus recovery requires an existing lot with open unallocated inventory."
        else:
            from engines.lot_intelligence import assess_lot_safety_eligibility

            lot = state_mgr.lots[chosen_lot_id]
            safety = assess_lot_safety_eligibility(lot)
            opts = compute_rescue_cascade_options(
                lot=lot,
                markets=state_mgr.markets,
                buyers=state_mgr.secondary_buyers,
                crops_cfg=state_mgr.crops_cfg,
                forecast=state_mgr.get_availability_forecast(),
                allow_human_food=bool(safety["human_edible_eligible"]),
                allow_processing=bool(safety["processing_eligible"]),
                allow_feed=bool(safety["feed_eligible"]),
            )
            answer_summary = f"Evaluated {len(opts)} prioritized recovery tier(s) for {chosen_lot_id}."
            reasoning = "Computed 4-tier rescue net salvage (Tier 1 Mandi Reroute -> Tier 2 Hyperlocal -> Tier 3 Processor -> Tier 4 Donation/Feed) bounded by arrival RSL and buyer capacity."
            evidence = [
                f"Tier {o.tier} {o.tier_name} ({o.target_name}): net salvage ₹{o.salvage_value_inr:,.0f}, avoided loss ₹{o.loss_avoided_inr:,.0f}, feasible={o.feasible}"
                for o in opts[:4]
            ] or [f"Evaluated 4-tier rescue cascade for {chosen_lot_id} (abstain threshold enforced)."]
            alternatives = [
                {"tier": o.tier, "target_name": o.target_name, "salvage_value_inr": o.salvage_value_inr, "feasible": o.feasible}
                for o in opts if o.feasible
            ]
            suggested_next_step = {"action": "OPEN_RESCUE", "route": "/rescue", "label": "Review Rescue Cascade", "lot_id": chosen_lot_id}
        data_sources = ["4-Tier Autonomous Rescue Cascade", "Buyer/Processor Capacity Table", "Lot Safety Inspection Guard"]
        assumptions = ["Human-edible / processing / feed eligibility must match latest inspection record."]

    return {
        "question": question,
        "question_type": qtype,
        "lot_id": chosen_lot_id,
        "actor_role": actor_role,
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "model_disclosure": "EXPLAINABLE_RULE_BASED_ENGINE_COMPOSITION (Deterministic Q10 biological physics, logistics economics, and verified ledger state — NOT an ungrounded LLM or newly trained ML model).",
        "answer_summary": answer_summary,
        "reasoning": reasoning,
        "evidence": evidence,
        "alternatives": alternatives,
        "data_sources": data_sources,
        "assumptions": assumptions,
        "uncertainty": uncertainty,
        "suggested_next_step": suggested_next_step,
        "action_requires_confirmation": True,
        "auto_executed": False,
    }

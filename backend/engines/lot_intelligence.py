"""P2.1 Lot Intelligence & P2.5 Food Safety / Eligibility Assessment Engine."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import inventory_service as inv
import workflow_store as ws
from engines.decay_engine import evaluate_biological_hazards
from models import Lot


DEFAULT_VARIETY_BY_CROP: Dict[str, str] = {
    "tomato": "Hybrid Roma / Pusa Ruby (Nashik Belt)",
    "onion": "Nashik Red / Bhima Super (Garwa)",
    "potato": "Kufri Jyoti / Lady Rosetta",
}


def assess_lot_safety_eligibility(
    lot: Lot,
    inspections: Optional[List[Any]] = None,
) -> Dict[str, Any]:
    """
    Evaluate human consumption, commercial processing, and animal feed / compost suitability.
    Returns explicit suitability flags and block reasons so unsafe produce is never diverted
    into human food channels.
    """
    insps = inspections if inspections is not None else ws.list_lot_inspections(lot.lot_id)
    latest_insp = insps[0] if insps else None

    eff_rsl = float(lot.effective_rsl_hours)
    spoil = float(lot.spoilage_pct)
    reasons: List[str] = []

    human_edible = True
    processing_ok = True
    feed_ok = True

    if eff_rsl <= 0.0 or spoil >= 60.0 or lot.status in ("SPOILED", "DISPOSED"):
        human_edible = False
        reasons.append(
            f"Unsuitable for direct human consumption (effective RSL {eff_rsl:.1f}h, modeled spoilage {spoil:.1f}%)."
        )
    if spoil >= 80.0 or lot.status == "DISPOSED":
        processing_ok = False
        reasons.append(f"Past safe processing threshold ({spoil:.1f}% modeled deterioration).")

    if latest_insp is not None:
        if not latest_insp.edible_ok:
            human_edible = False
            reasons.append(
                f"Latest inspection ({latest_insp.inspection_id}) marked produce inedible for direct human channels."
            )
        if not latest_insp.processing_ok:
            processing_ok = False
            reasons.append(
                f"Latest inspection ({latest_insp.inspection_id}) blocked food processing use."
            )
        if not latest_insp.feed_ok:
            feed_ok = False
            reasons.append(
                f"Latest inspection ({latest_insp.inspection_id}) marked lot unsafe for animal feed (compost/disposal only)."
            )

    if not human_edible and not processing_ok:
        safety_tier = "NON_FOOD_FEED_OR_DISPOSAL" if feed_ok else "DISPOSAL_ONLY"
    elif not human_edible:
        safety_tier = "PROCESSING_OR_FEED_ONLY"
    elif eff_rsl <= 12.0 or spoil >= 20.0:
        safety_tier = "URGENT_EDIBLE_SALVAGE"
    else:
        safety_tier = "FOOD_GRADE_OK"

    return {
        "human_edible_eligible": human_edible,
        "processing_eligible": processing_ok,
        "feed_eligible": feed_ok,
        "safety_tier": safety_tier,
        "latest_inspection_id": latest_insp.inspection_id if latest_insp else None,
        "inspection_status": "AVAILABLE" if latest_insp else "UNKNOWN",
        "reasons": reasons,
    }


def _harvest_age_hours(lot: Lot, ref_iso: Optional[str]) -> float:
    try:
        h_dt = datetime.fromisoformat(lot.harvest_ts.replace("Z", "+00:00"))
        now_dt = (
            datetime.fromisoformat(ref_iso.replace("Z", "+00:00"))
            if ref_iso
            else datetime.now(timezone.utc)
        )
        return round(max(0.0, (now_dt - h_dt).total_seconds() / 3600.0), 1)
    except Exception:
        return 0.0


def build_lot_intelligence(state_mgr: Any, lot_id: str) -> Dict[str, Any]:
    """Assemble a complete P2.1 Lot Intelligence profile combining inventory, Q10, storage, transport, inspections, and decisions."""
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
        parent_lot_id=lot.parent_lot_id,
        root_lot_id=lot.root_lot_id,
    )
    reservations = inv.list_reservations(lot_id=lot_id)
    movements = inv.list_inventory_movements(lot_id=lot_id)
    inspections = ws.list_lot_inspections(lot_id)
    safety = assess_lot_safety_eligibility(lot, inspections)

    hazards = evaluate_biological_hazards(lot.crop, lot.temp_c, lot.rh_pct, lot.ethylene_exposure)
    if lot.chamber_id:
        ch = state_mgr._find_chamber(lot.chamber_id)
        if ch:
            for w in ch.compatibility_warnings:
                if w not in hazards:
                    hazards.append(w)

    # FEFO priority rank across all active lots (1 = earliest expiry)
    active_lots = [
        l
        for l in state_mgr.lots.values()
        if l.status not in ("SOLD", "DELIVERED", "SETTLED", "PAID", "DISPOSED")
    ]
    fefo_sorted = sorted(active_lots, key=lambda x: (x.effective_rsl_hours, x.rsl_hours, x.lot_id))
    fefo_rank = next((idx + 1 for idx, x in enumerate(fefo_sorted) if x.lot_id == lot_id), None)

    # Active reservation checks
    active_res = [r for r in reservations if r.status in ("REQUESTED", "APPROVED", "CONFIRMED", "ACTIVE")]
    has_active_storage = any(r.resource_type == "storage_chamber" for r in active_res)
    has_active_transport = any(r.resource_type == "transport_trip" for r in active_res)

    # Storage & transport history
    wf_storage = [b.model_dump() for b in ws.list_storage_bookings() if b.lot_id == lot_id]
    farmer_bookings = [b.model_dump() for b in state_mgr.farmer_bookings.values() if b.lot_id == lot_id]
    wf_trips = [t.model_dump() for t in ws.list_trips(lot_id=lot_id)]
    plan_rec = ws.get_farmer_plan(lot_id)

    # Economics preview
    try:
        dec_report = state_mgr.get_lot_decisions(lot_id, hold_days=3 if lot.rsl_hours >= 72 else 2)
    except Exception:
        dec_report = None

    available_q = float(inv_lot.available_qty_q)
    reserved_q = float(inv_lot.reserved_qty_q)
    allocated_q = float(inv_lot.allocated_qty_q)
    dispatched_q = float(inv_lot.dispatched_qty_q)
    sold_q = float(inv_lot.sold_qty_q)

    # Evaluate feasible candidate next actions: SELL, STORE, TRANSPORT, PROCESS, INSPECT
    storage_opts = state_mgr.get_storage_options(lot.crop, max(0.5, available_q or lot.quantity_q))
    compatible_chambers = [
        o for o in storage_opts if state_mgr.check_crop_chamber_compatibility_issue(lot.crop, state_mgr._find_chamber(o.chamber_id)) is None and o.free_q >= (available_q or lot.quantity_q)
    ]

    actions: List[Dict[str, Any]] = []
    # SELL
    sell_feasible = available_q > 0 and safety["human_edible_eligible"]
    actions.append({
        "action": "SELL",
        "feasible": sell_feasible,
        "priority": 1 if (sell_feasible and (lot.risk_status in ("AMBER", "RED") or available_q > 0)) else 4,
        "summary": (
            f"List or match {available_q:.1f}q unreserved produce to verified buyers / mandis"
            if sell_feasible
            else ("No unreserved available quantity remaining." if available_q <= 0 else "Blocked by human edibility check.")
        ),
        "expected_net_inr": round(float(lot.shelfzero_net_inr), 2) if sell_feasible else 0.0,
    })
    # STORE
    store_feasible = (available_q > 0 or reserved_q > 0 or allocated_q > 0) and not has_active_storage and len(compatible_chambers) > 0 and safety["human_edible_eligible"]
    best_ch = compatible_chambers[0] if compatible_chambers else None
    actions.append({
        "action": "STORE",
        "feasible": store_feasible,
        "priority": 2 if (store_feasible and lot.risk_status == "GREEN" and lot.rsl_hours > 48) else 4,
        "summary": (
            f"Book biologically compatible {best_ch.hub_name} ({best_ch.chamber_name}, {best_ch.temp_c}°C, {best_ch.free_q}q free)"
            if store_feasible and best_ch
            else ("Active storage already reserved/occupied." if has_active_storage else "No compatible free chamber or edible stock available.")
        ),
        "recommended_chamber_id": best_ch.chamber_id if best_ch else None,
    })
    # TRANSPORT
    trp_feasible = (available_q > 0 or allocated_q > 0 or reserved_q > 0) and not has_active_transport and dispatched_q == 0 and sold_q < lot.quantity_q
    actions.append({
        "action": "TRANSPORT",
        "feasible": trp_feasible,
        "priority": 2 if (trp_feasible and lot.risk_status != "GREEN") else 3,
        "summary": (
            f"Assign pooled or shared corridor transport from {lot.location.node_id} -> {lot.destination_id}"
            if trp_feasible
            else ("Active transport already booked/dispatched." if (has_active_transport or dispatched_q > 0) else "No transportable stock remaining.")
        ),
    })
    # PROCESS
    proc_feasible = (available_q > 0 or reserved_q > 0) and safety["processing_eligible"] and (lot.risk_status in ("AMBER", "RED") or lot.grade == "C" or not safety["human_edible_eligible"])
    actions.append({
        "action": "PROCESS",
        "feasible": proc_feasible,
        "priority": 1 if (proc_feasible and (not safety["human_edible_eligible"] or lot.risk_status == "RED")) else 5,
        "summary": (
            "Divert to Tier-3 secondary processor (pulp/dehydration) before biological expiry"
            if proc_feasible
            else "Fresh Grade A/B stock better served by fresh sale/storage unless deteriorated."
        ),
    })
    # INSPECT
    inspect_needed = len(inspections) == 0 or lot.risk_status != "GREEN" or lot.sensor_excursion
    actions.append({
        "action": "INSPECT",
        "feasible": True,
        "priority": 1 if (not inspections and lot.risk_status == "RED") else (3 if inspect_needed else 6),
        "summary": (
            "No physical inspection logged yet — record grade, visible defects & safety suitability."
            if not inspections
            else f"Last inspected {inspections[0].created_at} (Grade {inspections[0].grade}); re-inspect after excursion/handling."
        ),
    })

    feasible_sorted = sorted([a for a in actions if a["feasible"]], key=lambda x: x["priority"])
    suggested = feasible_sorted[0] if feasible_sorted else actions[-1]

    # Plain-language deterioration explanation
    deterioration_explanation = (
        f"{lot.crop.capitalize()} experiences {lot.acceleration_factor:.2f}x modeled Q10 aging at "
        f"{lot.temp_c:.1f}°C / {lot.rh_pct:.0f}% RH (effective shelf-life estimate {lot.effective_rsl_hours:.1f}h vs "
        f"{crop_cfg['base_rsl_hours']:.0f}h baseline). "
        + (f"Detected hazards: {'; '.join(hazards)}." if hazards else "No active chilling, ethylene, or condensation alarms.")
    )

    variety = DEFAULT_VARIETY_BY_CROP.get(lot.crop, f"Standard {lot.crop.capitalize()}")
    harvest_age_h = _harvest_age_hours(lot, state_mgr.sim_time_iso if lot.lot_id.startswith(("LOT-NSK-10", "LOT-NSK-20")) else None)

    decision_history: List[Dict[str, Any]] = []
    if plan_rec:
        decision_history.append({
            "source": "farmer_plan",
            "ts": plan_rec.confirmed_at,
            "summary": f"Confirmed {plan_rec.label} (est net ₹{plan_rec.expected_net_inr:,.0f})",
        })
    for ev in ws.list_events(lot_id=lot_id, limit=20):
        decision_history.append({
            "source": f"workflow:{ev.source}",
            "ts": ev.ts,
            "summary": f"{ev.event_type}: {ev.details}",
        })

    passport = state_mgr.get_passport(lot_id)

    return {
        "lot_id": lot.lot_id,
        "parent_lot_id": inv_lot.parent_lot_id,
        "root_lot_id": inv_lot.root_lot_id,
        "farmer_id": inv_lot.farmer_id,
        "farmer_name": lot.farmer_name,
        "org_id": inv_lot.org_id,
        "crop": lot.crop,
        "variety": variety,
        "grade": inv_lot.grade,
        "harvest_ts": lot.harvest_ts,
        "harvest_age_hours": harvest_age_h,
        "current_location": inv_lot.current_location or lot.location.node_id,
        "status": lot.status,
        "inventory": {
            "unit": inv_lot.unit,
            "harvested_qty_q": inv_lot.harvested_qty_q,
            "available_qty_q": inv_lot.available_qty_q,
            "reserved_qty_q": inv_lot.reserved_qty_q,
            "allocated_qty_q": inv_lot.allocated_qty_q,
            "dispatched_qty_q": inv_lot.dispatched_qty_q,
            "sold_qty_q": inv_lot.sold_qty_q,
            "spoilage_loss_q": inv_lot.spoilage_loss_q,
            "returned_qty_q": inv_lot.returned_qty_q,
            "inventory_status": inv_lot.inventory_status,
        },
        "freshness": {
            "risk_status": lot.risk_status,
            "rsl_hours_estimated": round(float(lot.rsl_hours), 1),
            "effective_rsl_hours_estimated": round(float(lot.effective_rsl_hours), 1),
            "acceleration_factor_modeled": round(float(lot.acceleration_factor), 2),
            "spoilage_pct_modeled": round(float(lot.spoilage_pct), 1),
            "deterioration_explanation": deterioration_explanation,
            "biological_hazards": hazards,
        },
        "environment": {
            "storage_tier": lot.storage_tier,
            "chamber_id": lot.chamber_id,
            "temp_c": lot.temp_c,
            "rh_pct": lot.rh_pct,
            "ethylene_exposure_ppm": lot.ethylene_exposure,
            "door_open_sec": lot.door_open_sec,
            "sensor_excursion": lot.sensor_excursion,
            "telemetry_history": [pt.model_dump() for pt in lot.telemetry_history],
        },
        "fefo_priority": {
            "rank": fefo_rank,
            "total_active_lots": len(fefo_sorted),
            "priority_label": "HIGHEST" if fefo_rank == 1 or lot.risk_status == "RED" else ("ELEVATED" if lot.risk_status == "AMBER" else "NORMAL"),
        },
        "safety_eligibility": safety,
        "suggested_next_action": suggested,
        "candidate_actions": actions,
        "economics_report": dec_report.model_dump() if dec_report else None,
        "reservations": [r.model_dump() for r in reservations],
        "movements": [m.model_dump() for m in movements],
        "inspections": [i.model_dump() for i in inspections],
        "storage_history": wf_storage + [b for b in farmer_bookings if b["type"] == "storage"],
        "transport_history": wf_trips + [b for b in farmer_bookings if b["type"] == "transport"],
        "decision_history": decision_history,
        "traceability_events": [b.model_dump() for b in passport.blocks],
        "traceability_chain_valid": passport.chain_valid,
        "epistemic_labels": {
            "rsl_prediction": "MODELED_Q10_ESTIMATE (unvalidated biological model; not a laboratory guarantee)",
            "variety": "DEFAULT_CORRIDOR_CULTIVAR_IF_UNSPECIFIED",
            "telemetry": "SIMULATED" if state_mgr.virtual_mode else "LIVE_IOT_OR_WEATHER",
            "inspection": safety["inspection_status"],
            "data_origin": "LIVE_REAL" if lot.is_real_batch else "SEEDED_DEMO",
        },
    }


def list_lot_intelligence_overview(
    state_mgr: Any, farmer_id: Optional[str] = None
) -> List[Dict[str, Any]]:
    lots = list(state_mgr.lots.values())
    if farmer_id:
        lots = [l for l in lots if l.is_real_batch and l.farmer_id == farmer_id]
    lots_sorted = sorted(lots, key=lambda l: (l.effective_rsl_hours, l.rsl_hours))
    summaries: List[Dict[str, Any]] = []
    for lot in lots_sorted:
        profile = build_lot_intelligence(state_mgr, lot.lot_id)
        summaries.append({
            "lot_id": profile["lot_id"],
            "farmer_id": profile["farmer_id"],
            "farmer_name": profile["farmer_name"],
            "crop": profile["crop"],
            "variety": profile["variety"],
            "grade": profile["grade"],
            "inventory": profile["inventory"],
            "freshness": profile["freshness"],
            "fefo_priority": profile["fefo_priority"],
            "safety_eligibility": profile["safety_eligibility"],
            "suggested_next_action": profile["suggested_next_action"],
            "epistemic_labels": profile["epistemic_labels"],
        })
    return summaries

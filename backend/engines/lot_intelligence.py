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


_TOXIC_OR_CONTAMINATED_TOKENS = (
    "contaminat",
    "pesticide",
    "chemical",
    "mycotoxin",
    "aflatoxin",
    "heavy_metal",
    "heavy metal",
    "poison",
    "sewage",
    "diesel",
    "kerosene",
    "toxic",
)
_SEVERE_SPOILAGE_DEFECT_TOKENS = ("fungal", "fungus", "mold", "mould", "rot", "rotten", "putrid", "slime")


def assess_lot_safety_eligibility(
    lot: Lot,
    inspections: Optional[List[Any]] = None,
) -> Dict[str, Any]:
    """
    Independently evaluate safety suitability for all five operational routes:
      1) Human fresh consumption (`human_edible_eligible`)
      2) Commercial processing (`processing_eligible`)
      3) Animal feed (`feed_eligible`)
      4) Bio-composting (`compost_eligible` / `disposal_eligible` for uncontaminated organic waste only)
      5) Authorized hazardous disposal (`authorized_disposal_required`)

    Enforces deterministic safety bounds that cannot be overridden by optimistic inspection flags
    or missing-inspection fallbacks. Never equates modeled RSL expiry with physical contamination.
    """
    insps = inspections if inspections is not None else ws.list_lot_inspections(lot.lot_id)
    latest_insp = insps[0] if insps else None

    eff_rsl = float(lot.effective_rsl_hours)
    spoil = float(lot.spoilage_pct)
    lot_status_up = str(lot.status).upper()
    reasons: List[str] = []
    blocked_destinations: List[str] = []

    human_edible = True
    processing_ok = True
    feed_ok = True
    compost_ok = True
    authorized_disposal_req = False
    inspection_required = False

    defects_text = " ".join(str(d).lower() for d in (getattr(latest_insp, "defects", None) or []))
    notes_text = str(getattr(latest_insp, "notes", "") or "").lower()
    combined_text = f"{defects_text} {notes_text}".strip()

    has_chemical_or_toxin = any(tok in combined_text for tok in _TOXIC_OR_CONTAMINATED_TOKENS)
    has_severe_rot = any(tok in combined_text for tok in _SEVERE_SPOILAGE_DEFECT_TOKENS)

    det_block_human = False
    det_block_processing = False
    det_block_feed = False
    det_block_compost = False

    # 1. Chemical / toxic contamination blocks ALL food, feed, and ordinary composting independently
    if lot_status_up == "CONTAMINATED" or has_chemical_or_toxin:
        human_edible = False
        processing_ok = False
        feed_ok = False
        compost_ok = False
        authorized_disposal_req = True
        det_block_human = det_block_processing = det_block_feed = det_block_compost = True
        msg = (
            "Contamination/toxin detected: blocked independently for human consumption, "
            "commercial processing, animal feed, and ordinary composting (authorized disposal required)."
        )
        reasons.append(msg)
        blocked_destinations.extend([
            "human_food: chemical/toxin contamination",
            "processing: chemical/toxin contamination",
            "animal_feed: chemical/toxin contamination",
            "compost: chemical/toxin contamination (hazardous route required)",
        ])

    # 2. Biological thresholds & status blocks
    if eff_rsl <= 0.0 or spoil >= 60.0 or lot_status_up in ("SPOILED", "DISPOSED", "CONTAMINATED", "QUARANTINED"):
        human_edible = False
        det_block_human = True
        reasons.append(
            f"Unsuitable for direct human consumption (modeled RSL {eff_rsl:.1f}h, spoilage {spoil:.1f}%, status {lot.status})."
        )
        blocked_destinations.append(f"human_food: RSL {eff_rsl:.1f}h / spoilage {spoil:.1f}% / status {lot.status}")

    if spoil >= 80.0 or lot_status_up in ("SPOILED", "DISPOSED", "CONTAMINATED", "QUARANTINED"):
        processing_ok = False
        det_block_processing = True
        reasons.append(f"Past safe processing threshold ({spoil:.1f}% modeled deterioration / status {lot.status}).")
        blocked_destinations.append(f"processing: spoilage {spoil:.1f}% / status {lot.status}")

    # 3. Severe rot or high spoilage blocks animal feed independently (no fallback from food rejection)
    if has_severe_rot or spoil >= 90.0 or lot_status_up in ("SPOILED", "DISPOSED", "CONTAMINATED", "QUARANTINED"):
        feed_ok = False
        det_block_feed = True
        reasons.append(
            f"Unsuitable for animal feed ({'severe rot defect' if has_severe_rot else f'{spoil:.1f}% deterioration'} / status {lot.status})."
        )
        blocked_destinations.append("animal_feed: severe rot / spoilage / quarantine")

    # 4. Missing physical inspection on expired/high-spoilage/quarantined stock triggers inspection/quarantine
    # (never auto-approves animal feed OR ordinary composting; never invents physical contamination)
    if latest_insp is None and (eff_rsl <= 0.0 or spoil >= 60.0 or lot_status_up in ("SPOILED", "QUARANTINED")):
        inspection_required = True
        feed_ok = False
        compost_ok = False
        det_block_feed = True
        reasons.append(
            "Missing verified physical inspection on expired/quarantined batch: physical inspection required before feed or compost routing (modeled RSL expiry alone is not proof of physical contamination)."
        )
        blocked_destinations.append("animal_feed: physical inspection required")
        blocked_destinations.append("compost: physical inspection required to confirm absence of contamination")

    # 5. Apply explicit verified inspection findings (cannot override deterministic restrictions upward)
    if latest_insp is not None:
        if not latest_insp.edible_ok:
            human_edible = False
            reasons.append(
                f"Inspection ({latest_insp.inspection_id} by {latest_insp.inspector_id}) marked produce inedible for fresh human sale."
            )
            blocked_destinations.append("human_food: inspection inedible")
        elif det_block_human:
            reasons.append("Human inspection edible_ok flag cannot override deterministic safety restrictions.")

        if not latest_insp.processing_ok:
            processing_ok = False
            reasons.append(
                f"Inspection ({latest_insp.inspection_id} by {latest_insp.inspector_id}) blocked food processing use."
            )
            blocked_destinations.append("processing: inspection blocked")
        elif det_block_processing:
            reasons.append("Human inspection processing_ok flag cannot override deterministic safety restrictions.")

        if not latest_insp.feed_ok:
            feed_ok = False
            reasons.append(
                f"Inspection ({latest_insp.inspection_id} by {latest_insp.inspector_id}) marked lot unsafe for animal feed."
            )
            blocked_destinations.append("animal_feed: inspection unsafe for feed")
        elif det_block_feed:
            reasons.append("Human inspection feed_ok flag cannot override deterministic contamination/spoilage restrictions.")

        if det_block_compost:
            reasons.append("Ordinary bio-compost remains blocked under deterministic contamination restrictions.")

    quarantined = lot_status_up == "QUARANTINED" or authorized_disposal_req or (
        inspection_required and not human_edible and not processing_ok and not feed_ok and not compost_ok
    )

    eligible_states: List[str] = []
    if human_edible:
        eligible_states.append("HUMAN_FOOD_ELIGIBLE")
    if processing_ok:
        eligible_states.append("PROCESSING_ELIGIBLE")
    if feed_ok:
        eligible_states.append("ANIMAL_FEED_ELIGIBLE")
    if compost_ok and not authorized_disposal_req and not inspection_required:
        eligible_states.append("COMPOST_ELIGIBLE")
    if authorized_disposal_req:
        eligible_states.append("AUTHORIZED_DISPOSAL_REQUIRED")

    if lot_status_up == "QUARANTINED":
        operational_state = "QUARANTINED"
    elif authorized_disposal_req:
        operational_state = "AUTHORIZED_DISPOSAL_REQUIRED"
    elif inspection_required:
        operational_state = "INSPECTION_REQUIRED"
    elif human_edible:
        operational_state = "HUMAN_FOOD_ELIGIBLE"
    elif processing_ok:
        operational_state = "PROCESSING_ELIGIBLE"
    elif feed_ok:
        operational_state = "ANIMAL_FEED_ELIGIBLE"
    elif compost_ok:
        operational_state = "COMPOST_ELIGIBLE"
    else:
        operational_state = "NO_SAFE_DESTINATION"
        if not eligible_states:
            eligible_states.append("NO_SAFE_DESTINATION")

    if not human_edible and not processing_ok:
        if authorized_disposal_req:
            safety_tier = "AUTHORIZED_DISPOSAL_REQUIRED"
        elif inspection_required:
            safety_tier = "INSPECTION_REQUIRED"
        elif feed_ok:
            safety_tier = "NON_FOOD_FEED_OR_COMPOST"
        elif compost_ok:
            safety_tier = "COMPOST_ELIGIBLE"
        else:
            safety_tier = "NO_SAFE_DESTINATION"
    elif not human_edible:
        safety_tier = "PROCESSING_OR_FEED_ONLY" if feed_ok else "PROCESSING_ELIGIBLE"
    elif eff_rsl <= 12.0 or spoil >= 20.0:
        safety_tier = "URGENT_EDIBLE_SALVAGE"
    else:
        safety_tier = "FOOD_GRADE_OK"

    if operational_state == "INSPECTION_REQUIRED":
        next_safe_action = "RECORD_PHYSICAL_INSPECTION_OR_QUARANTINE"
    elif operational_state == "AUTHORIZED_DISPOSAL_REQUIRED":
        next_safe_action = "QUARANTINE_AND_AUTHORIZED_OPERATOR_DISPOSAL"
    elif operational_state == "QUARANTINED":
        next_safe_action = "AWAIT_INSPECTION_OR_AUTHORIZED_DISPOSAL_CLEARANCE"
    elif operational_state == "COMPOST_ELIGIBLE":
        next_safe_action = "COMPOST_VIA_TIER5"
    elif operational_state == "NO_SAFE_DESTINATION":
        next_safe_action = "QUARANTINE_NO_SAFE_DESTINATION"
    else:
        next_safe_action = "EVALUATE_ELIGIBLE_RESCUE_TIERS"

    return {
        "human_edible_eligible": human_edible,
        "processing_eligible": processing_ok,
        "feed_eligible": feed_ok,
        "compost_eligible": compost_ok,
        "disposal_eligible": compost_ok,
        "authorized_disposal_required": authorized_disposal_req,
        "inspection_required": inspection_required,
        "quarantined": quarantined,
        "operational_state": operational_state,
        "eligible_states": eligible_states,
        "blocked_destinations": sorted(set(blocked_destinations)),
        "next_safe_action": next_safe_action,
        "safety_tier": safety_tier,
        "latest_inspection_id": latest_insp.inspection_id if latest_insp else None,
        "latest_inspector_id": latest_insp.inspector_id if latest_insp else None,
        "latest_inspector_role": latest_insp.inspector_role if latest_insp else None,
        "latest_inspection_ts": latest_insp.created_at if latest_insp else None,
        "inspection_status": "AVAILABLE" if latest_insp else "INSPECTION_REQUIRED" if inspection_required else "UNKNOWN",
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
    rescued_q = float(getattr(inv_lot, "rescued_qty_q", 0.0) or 0.0)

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
    trp_feasible = (available_q > 0 or allocated_q > 0 or reserved_q > 0) and not has_active_transport and dispatched_q == 0 and (sold_q + rescued_q) < lot.quantity_q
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

    # Combine in-memory Q10 tick history with any persisted chamber/lot IoT readings (never fabricated)
    raw_hist = [pt.model_dump() for pt in lot.telemetry_history]
    persisted_iot = (
        ws.list_iot_readings(node_id=lot.chamber_id, limit=100, ascending=True)
        if lot.chamber_id
        else ws.list_iot_readings(lot_id=lot.lot_id, limit=100, ascending=True)
    )
    telemetry_points: List[Dict[str, Any]] = []
    for pt in raw_hist:
        telemetry_points.append({
            **pt,
            "source": "SIMULATED_TICK" if state_mgr.virtual_mode else "LIVE_STATE_TICK",
            "is_live": not state_mgr.virtual_mode,
        })
    for row in persisted_iot:
        telemetry_points.append({
            "ts": row["reading_ts"],
            "temp_c": row["temp_c"],
            "rh_pct": row["rh_pct"],
            "rsl_hours": float(lot.rsl_hours),
            "effective_rsl_hours": float(lot.effective_rsl_hours),
            "source": row.get("source") or ("PHYSICAL_SENSOR" if row.get("is_live") else "HISTORICAL_REPLAY"),
            "is_live": bool(row.get("is_live")),
        })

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
            "rescued_qty_q": float(getattr(inv_lot, "rescued_qty_q", 0.0) or 0.0),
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
            "telemetry_history": telemetry_points,
            "has_historical_series": len(telemetry_points) >= 2,
            "condition_origin": (
                "PHYSICAL_SENSOR"
                if (persisted_iot and any(r.get("is_live") for r in persisted_iot))
                else ("SIMULATED" if state_mgr.virtual_mode else "CURRENT_OBSERVED")
            ),
        },
        "fefo_priority": {
            "rank": fefo_rank,
            "total_active_lots": len(fefo_sorted),
            "priority_label": "HIGHEST" if fefo_rank == 1 or lot.risk_status == "RED" else ("ELEVATED" if lot.risk_status == "AMBER" else "NORMAL"),
        },
        "safety_eligibility": safety,
        "suggested_next_action": suggested,
        "candidate_actions": actions,
        "compatible_chambers": [o.model_dump() for o in compatible_chambers],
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

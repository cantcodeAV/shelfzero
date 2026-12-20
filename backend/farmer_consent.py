"""The farmer decides.

Farmer groups and the control room can ask for a farmer's crop, never take it. Nothing is
held, pooled, sold or given away until the farmer says yes, and the farmer can take a yes
back until the crop has been picked up.
"""
from __future__ import annotations

from typing import Any, Dict, Optional, Set

from fastapi import HTTPException

import inventory_service as inv
import workflow_store as ws
from db_store import get_farmer, save_farmer_batch

ASKING_ROLES = ("aggregator", "operator")

CROP_WORDS: Dict[str, Dict[str, str]] = {
    "tomato": {"en": "tomato", "mr": "टोमॅटो", "hi": "टमाटर"},
    "onion": {"en": "onion", "mr": "कांदा", "hi": "प्याज"},
    "potato": {"en": "potato", "mr": "बटाटा", "hi": "आलू"},
}


def needs_farmer_yes(lot: Any, actor_role: str) -> bool:
    """Real farmer crops need the farmer's own yes; practice (simulation) crops do not."""
    return bool(getattr(lot, "is_real_batch", False)) and actor_role in ASKING_ROLES


def promised_qty(lot_id: str, org_ids: Optional[Set[str]] = None) -> float:
    """How much of this crop the farmer has already agreed to hand over (to these groups, if given)."""
    total = 0.0
    for hold in inv.list_reservations(lot_id=lot_id, active_only=True):
        if hold.resource_type not in ("collection", "listing"):
            continue
        if org_ids is not None and hold.resource_id not in org_ids:
            continue
        total += float(hold.quantity_q)
    return round(total, 2)


def party(state_mgr: Any, role: str, org_id: str) -> Dict[str, str]:
    """Name, phone and village of whoever is on the other side. Never invents a number."""
    name = phone = area = ""
    if role == "aggregator":
        rec = next((a for a in state_mgr.aggregators if a.aggregator_id == org_id), None)
        if rec is not None:
            name, phone, area = rec.name, rec.phone, rec.village
    elif role == "transport":
        rec = next((t for t in state_mgr.transporters if t.owner_id == org_id), None)
        if rec is not None:
            name, phone, area = rec.name, rec.phone, rec.village
    elif role == "buyer":
        rec = next((b for b in state_mgr.secondary_buyers if b.buyer_id == org_id), None)
        if rec is not None:
            name, phone = rec.name, rec.contact
    elif role == "storage":
        rec = next((h for h in state_mgr.hubs if h.hub_id == org_id), None)
        if rec is not None:
            name, area = rec.name, rec.block
    if org_id and (not name or not phone):
        profile = get_farmer(org_id) or {}
        name = name or str(profile.get("farmer_name") or "")
        phone = phone or str(profile.get("phone") or "")
        area = area or str(profile.get("village") or "")
    return {"role": role, "id": org_id, "name": name, "phone": phone, "area": area}


def _qty_text(qty: float) -> str:
    return f"{float(qty):g}"


def _tell(
    *, role: str, org_id: str, title: str, en: str, mr: str, hi: str,
    entity_type: str, entity_id: str, url: str, key: str, category: str = "farmer_answer",
) -> None:
    """Send an in-app message. A message must never stop the action itself."""
    try:
        import notification_service as ntf

        ntf.emit_notification(
            category=category,
            recipient_role=role,
            recipient_org_id=org_id,
            title=title,
            message=en,
            message_mr=mr,
            message_hi=hi,
            priority="HIGH",
            entity_type=entity_type,
            entity_id=entity_id,
            action_url=url,
            dedupe_key=key,
        )
    except Exception:  # pragma: no cover - messages are best effort
        pass


def _ask_farmer_message(lot: Any, qty: float, place: str, asker: str, entity_type: str, entity_id: str) -> None:
    crop = CROP_WORDS.get(lot.crop, {"en": lot.crop, "mr": lot.crop, "hi": lot.crop})
    q = _qty_text(qty)
    _tell(
        role="farmer",
        org_id=lot.farmer_id,
        title="Your answer is needed",
        en=f"{asker} asks: can {q} quintal of your {crop['en']} go to {place}? Nothing moves until you say yes.",
        mr=f"{asker} विचारत आहे: तुमचा {q} क्विंटल {crop['mr']} {place} येथे पाठवायचा का? तुम्ही हो म्हणेपर्यंत काहीही पाठवले जाणार नाही.",
        hi=f"{asker} पूछ रहे हैं: क्या आपका {q} क्विंटल {crop['hi']} {place} भेजें? जब तक आप हाँ नहीं कहते, कुछ भी नहीं भेजा जाएगा।",
        entity_type=entity_type,
        entity_id=entity_id,
        url=f"/crop/{lot.lot_id}",
        key=f"ask:{entity_id}",
    )


def _answer_message(
    state_mgr: Any, lot: Any, *, role: str, org_id: str, qty: float, word: str, place: str,
    entity_type: str, entity_id: str, url: str,
) -> None:
    """word: yes | no | cancelled"""
    if not org_id:
        return
    crop = CROP_WORDS.get(lot.crop, {"en": lot.crop, "mr": lot.crop, "hi": lot.crop})
    q, who = _qty_text(qty), lot.farmer_name
    texts = {
        "yes": (
            "The farmer said yes",
            f"{who} said yes: {q} quintal {crop['en']} for {place}. Call the farmer to fix the pickup.",
            f"{who} यांनी हो म्हटले: {q} क्विंटल {crop['mr']}, {place}. माल उचलण्याची वेळ ठरवण्यासाठी फोन करा.",
            f"{who} ने हाँ कहा: {q} क्विंटल {crop['hi']}, {place}. माल उठाने का समय तय करने के लिए फ़ोन करें।",
        ),
        "no": (
            "The farmer said no",
            f"{who} said no: {q} quintal {crop['en']} for {place}. The crop stays with the farmer.",
            f"{who} यांनी नाही म्हटले: {q} क्विंटल {crop['mr']}, {place}. माल शेतकऱ्याकडेच राहील.",
            f"{who} ने मना किया: {q} क्विंटल {crop['hi']}, {place}. माल किसान के पास ही रहेगा।",
        ),
        "cancelled": (
            "The farmer cancelled",
            f"{who} cancelled before pickup: {q} quintal {crop['en']} for {place}.",
            f"{who} यांनी माल उचलण्याआधी रद्द केले: {q} क्विंटल {crop['mr']}, {place}.",
            f"{who} ने माल उठाने से पहले रद्द किया: {q} क्विंटल {crop['hi']}, {place}.",
        ),
    }
    title, en, mr, hi = texts[word]
    _tell(
        role=role, org_id=org_id, title=title, en=en, mr=mr, hi=hi,
        entity_type=entity_type, entity_id=entity_id, url=url, key=f"answer:{word}:{entity_id}",
    )


def _log(state_mgr: Any, lot_id: str, entity_type: str, entity_id: str, event: str, actor_id: str, actor_role: str, details: str) -> None:
    import workflow_service as wsvc

    wsvc._record_lot_and_workflow_event(
        state_mgr, entity_type, entity_id, event, actor_id, actor_role, details, lot_id=lot_id,
    )


def _own_lot(state_mgr: Any, lot_id: str, farmer_id: Optional[str]) -> Any:
    lot = state_mgr.lots.get(lot_id)
    if lot is None:
        raise HTTPException(status_code=404, detail="This crop was not found.")
    if not farmer_id or lot.farmer_id != farmer_id:
        raise HTTPException(status_code=403, detail="Only the farmer who owns this crop can answer.")
    return lot


# ---------------------------------------------------------------------------
# Food bank, factory, nearby buyer or another mandi (rescue suggestions)
# ---------------------------------------------------------------------------

def save_rescue_offer(
    state_mgr: Any, lot: Any, *, tier: int, target_id: str, target_name: str, target_category: str,
    qty: float, unit_price: float, net_value: float, loss_avoided: float, food_kg: float,
    edibility_class: str, actor_id: str, actor_role: str, notes: str, idempotency_key: str,
) -> Any:
    """Save the suggestion and ask the farmer. No stock and no buyer space is held."""
    for op in ws.list_rescue_operations(lot_id=lot.lot_id):
        if op.status == "OFFERED" and op.target_id == target_id and op.suggested_by_id == actor_id:
            return op
    asker = party(state_mgr, actor_role, actor_id)
    rec = ws.create_rescue_operation(
        lot_id=lot.lot_id,
        tier=tier,
        target_id=target_id,
        target_name=target_name,
        target_category=target_category,
        quantity_q=qty,
        unit_price_inr_q=unit_price,
        salvage_value_inr=net_value,
        loss_avoided_inr=loss_avoided,
        food_saved_kg=food_kg,
        edibility_class=edibility_class,
        status="OFFERED",
        spoilage_loss_q=0.0,
        actor_id=actor_id,
        notes=notes,
        idempotency_key=idempotency_key,
        suggested_by_role=actor_role,
        suggested_by_id=actor_id,
        suggested_by_name=asker["name"],
        prev_destination_id=lot.destination_id,
        prev_lot_status=lot.status,
    )
    _log(
        state_mgr, lot.lot_id, "rescue_operation", rec.rescue_id, "FARMER_ASKED", actor_id, actor_role,
        f"{asker['name'] or 'Control room'} asked the farmer to send {_qty_text(qty)}q to {target_name}. Waiting for the farmer.",
    )
    _ask_farmer_message(lot, qty, target_name, asker["name"] or "ShelfZero", "rescue_operation", rec.rescue_id)
    return rec


def _find_rescue(rescue_id: str) -> Any:
    op = next((o for o in ws.list_rescue_operations() if o.rescue_id == rescue_id), None)
    if op is None:
        raise HTTPException(status_code=404, detail="This question was not found.")
    return op


def answer_rescue(state_mgr: Any, rescue_id: str, yes: bool, farmer_id: Optional[str]) -> Any:
    import workflow_service as wsvc
    from workflow_models import RescueExecuteRequest

    op = _find_rescue(rescue_id)
    lot = _own_lot(state_mgr, op.lot_id, farmer_id)
    if op.status != "OFFERED":
        raise HTTPException(status_code=409, detail="You have already answered this, or it was taken back.")
    if not yes:
        rec = ws.close_rescue_offer(rescue_id, "The farmer said no.", farmer_answered=True)
        _log(state_mgr, lot.lot_id, "rescue_operation", rescue_id, "FARMER_SAID_NO", lot.farmer_id, "farmer",
             f"{lot.farmer_name} said no to {op.target_name}. The crop stays with the farmer.")
    else:
        rec = wsvc.execute_rescue_operation(
            state_mgr, op.lot_id,
            RescueExecuteRequest(tier=op.tier, target_id=op.target_id, quantity_q=op.quantity_q),  # type: ignore[arg-type]
            actor_id=lot.farmer_id, actor_role="farmer", farmer_ctx_id=lot.farmer_id, accepting=op,
        )
        close_stale_questions(state_mgr, lot)
    _answer_message(
        state_mgr, lot, role=op.suggested_by_role, org_id=op.suggested_by_id, qty=op.quantity_q,
        word="yes" if yes else "no", place=op.target_name, entity_type="rescue_operation",
        entity_id=rescue_id, url="/rescue",
    )
    return rec


def cancel_rescue(state_mgr: Any, rescue_id: str, farmer_id: Optional[str]) -> Any:
    import workflow_service as wsvc

    op = _find_rescue(rescue_id)
    lot = _own_lot(state_mgr, op.lot_id, farmer_id)
    if op.status != "APPROVED":
        raise HTTPException(status_code=409, detail="It is too late to cancel: the crop has already been picked up.")
    rec = wsvc.update_rescue_operation_svc(
        state_mgr, rescue_id, "CANCELLED", "The farmer cancelled before pickup.",
        actor_id=lot.farmer_id, actor_role="farmer",
    )
    _answer_message(
        state_mgr, lot, role=op.suggested_by_role, org_id=op.suggested_by_id, qty=op.quantity_q,
        word="cancelled", place=op.target_name, entity_type="rescue_operation", entity_id=rescue_id, url="/rescue",
    )
    return rec


# ---------------------------------------------------------------------------
# Farmer group wants to collect and sell the crop (pickup suggestions)
# ---------------------------------------------------------------------------

def nearest_group(state_mgr: Any) -> str:
    groups = sorted(state_mgr.aggregators, key=lambda a: float(a.distance_km or 0.0))
    return groups[0].aggregator_id if groups else "AGG-PMP-01"


def ask_for_pickup(
    state_mgr: Any, lot: Any, *, qty: float, actor_id: str, actor_role: str, aggregator_id: str,
    destination_id: str, pickup_ts: str, demand: Any = None, note: str = "",
) -> Any:
    """A group (or the control room for a group) asks to collect this crop. The farmer answers."""
    stock = inv.get_inventory_lot(lot.lot_id)
    free_q = float(stock.available_qty_q) if stock else float(lot.quantity_q)
    if qty <= 0 or qty > free_q + 1e-6:
        raise HTTPException(status_code=409, detail=f"Only {free_q:g} quintal of this crop is still open.")
    group = party(state_mgr, "aggregator", aggregator_id)
    asker = group if actor_role == "aggregator" else party(state_mgr, actor_role, actor_id)
    rate: Optional[float] = None
    if demand is not None:
        rate = float(demand.max_price_inr_q)
    else:
        rec = next((a for a in state_mgr.aggregators if a.aggregator_id == aggregator_id), None)
        rate = float(rec.offer_inr_per_q.get(lot.crop, 0.0)) if rec is not None else None
    out = ws.create_collection_request(
        lot_id=lot.lot_id,
        farmer_id=lot.farmer_id,
        farmer_name=lot.farmer_name,
        crop=lot.crop,
        grade=lot.grade,
        village=lot.village or lot.location.node_id,
        requested_qty_q=qty,
        proposed_pickup_ts=pickup_ts,
        destination_id=destination_id,
        aggregator_id=aggregator_id,
        initiated_by=actor_role,
        from_name=asker["name"],
        offer_rate_inr_q=rate or None,
        buyer_demand_id=demand.demand_id if demand is not None else "",
        buyer_name=demand.buyer_name if demand is not None else "",
        reason=note,
    )
    _log(
        state_mgr, lot.lot_id, "collection_request", out.request_id, "FARMER_ASKED", actor_id, actor_role,
        f"{asker['name'] or group['name']} asked the farmer for {_qty_text(qty)}q. Waiting for the farmer.",
    )
    _ask_farmer_message(
        lot, qty, out.buyer_name or group["name"] or "ShelfZero", asker["name"] or group["name"] or "ShelfZero",
        "collection_request", out.request_id,
    )
    return out


def _find_pickup(request_id: str) -> Any:
    req = next((c for c in ws.list_collection_requests() if c.request_id == request_id), None)
    if req is None:
        raise HTTPException(status_code=404, detail="This question was not found.")
    return req


def answer_pickup(state_mgr: Any, request_id: str, yes: bool, farmer_id: Optional[str]) -> Any:
    import workflow_service as wsvc
    from workflow_models import BuyerOrderCreateRequest, ConsignmentAllocationInput, ConsignmentCreateRequest

    req = _find_pickup(request_id)
    lot = _own_lot(state_mgr, req.lot_id, farmer_id)
    if req.status != "OFFERED":
        raise HTTPException(status_code=409, detail="You have already answered this, or it was taken back.")
    place = req.buyer_name or party(state_mgr, "aggregator", req.aggregator_id)["name"]

    if not yes:
        rec = ws.update_collection_request(request_id, "CANCELLED", reason="The farmer said no.", farmer_answered=True)
        _log(state_mgr, lot.lot_id, "collection_request", request_id, "FARMER_SAID_NO", lot.farmer_id, "farmer",
             f"{lot.farmer_name} said no. The crop stays with the farmer.")
    else:
        demand = ws.get_buyer_demand(req.buyer_demand_id) if req.buyer_demand_id else None
        if req.buyer_demand_id and (demand is None or demand.status != "OPEN"):
            ws.update_collection_request(request_id, "CANCELLED", reason="The buyer no longer needs it.")
            raise HTTPException(status_code=409, detail="This buyer no longer needs the crop. Your crop is still with you.")
        qty = float(req.requested_qty_q)
        with inv._TX_LOCK:
            inv.ensure_inventory_lot(
                lot_id=lot.lot_id, farmer_id=lot.farmer_id, crop=lot.crop, grade=lot.grade,
                quantity_q=lot.quantity_q, location=lot.location.node_id, status=lot.status,
            )
            try:
                inv.reserve_inventory_resource(
                    lot_id=lot.lot_id, resource_type="collection", resource_id=req.aggregator_id,
                    quantity_q=qty, requester_id=req.aggregator_id, requester_role="aggregator",
                    status="CONFIRMED", external_ref_id=request_id,
                    reason=f"The farmer said yes to pickup {request_id}",
                )
            except ValueError as exc:
                raise HTTPException(
                    status_code=409,
                    detail="Some of this crop has already gone somewhere else, so this is no longer possible.",
                ) from exc
            try:
                rec = ws.update_collection_request(request_id, "ACCEPTED", accepted_qty_q=qty, farmer_answered=True)
            except Exception:
                inv.transition_reservation(
                    external_ref_id=request_id, resource_type="collection", new_status="CANCELLED",
                    actor_id=lot.farmer_id, actor_role="farmer", reason="Could not save the answer",
                )
                raise
            lot.status = "COLLECTION_ACCEPTED"
            if lot.is_real_batch:
                save_farmer_batch(lot)
        _log(state_mgr, lot.lot_id, "collection_request", request_id, "FARMER_SAID_YES", lot.farmer_id, "farmer",
             f"{lot.farmer_name} said yes to {_qty_text(qty)}q for {place}")
        if demand is not None:
            # The farmer agreed to this buyer and this price, so the sale can be offered to the buyer now.
            con = wsvc.create_consignment_from_lots(
                state_mgr,
                ConsignmentCreateRequest(
                    allocations=[ConsignmentAllocationInput(lot_id=lot.lot_id, allocated_qty_q=qty)],
                    destination_id=demand.destination_id, buyer_id=demand.buyer_id, target_window=demand.needed_by,
                ),
                actor_id=req.aggregator_id, actor_role="aggregator", farmer_agreed=True,
            )
            wsvc.create_order_for_consignment(
                state_mgr, con.consignment_id,
                BuyerOrderCreateRequest(
                    buyer_id=demand.buyer_id, agreed_rate_inr_q=demand.max_price_inr_q, agreed_qty_q=qty,
                    delivery_deadline=demand.needed_by, terms=f"Matched from buyer demand {demand.demand_id}",
                ),
                actor_id=req.aggregator_id, actor_role="aggregator", actor_name=demand.buyer_name,
            )
        close_stale_questions(state_mgr, lot)
    _answer_message(
        state_mgr, lot, role="aggregator", org_id=req.aggregator_id, qty=req.requested_qty_q,
        word="yes" if yes else "no", place=place, entity_type="collection_request",
        entity_id=request_id, url="/aggregator",
    )
    return rec


def pickup_can_be_cancelled(req: Any) -> bool:
    """Until the group has picked the crop up or put it into a load."""
    if req.status not in ("REQUESTED", "ACCEPTED", "PARTIALLY_ACCEPTED"):
        return False
    hold = next(iter(inv.list_reservations(external_ref_id=req.request_id, resource_type="collection")), None)
    return hold is None or hold.status != "COMPLETED"


def cancel_pickup(state_mgr: Any, request_id: str, farmer_id: Optional[str]) -> Any:
    import workflow_service as wsvc
    from workflow_models import CollectionRequestAction

    req = _find_pickup(request_id)
    lot = _own_lot(state_mgr, req.lot_id, farmer_id)
    if not pickup_can_be_cancelled(req):
        raise HTTPException(status_code=409, detail="It is too late to cancel here. Please call the group.")
    rec = wsvc.act_on_collection_req(
        state_mgr, request_id, CollectionRequestAction(status="CANCELLED", reason="The farmer cancelled before pickup."),
        actor_id=lot.farmer_id, actor_role="farmer",
    )
    _answer_message(
        state_mgr, lot, role="aggregator", org_id=req.aggregator_id, qty=req.accepted_qty_q or req.requested_qty_q,
        word="cancelled", place=party(state_mgr, "aggregator", req.aggregator_id)["name"],
        entity_type="collection_request", entity_id=request_id, url="/aggregator",
    )
    return rec


# ---------------------------------------------------------------------------
# Everything a farmer can answer or cancel, by one part id
# ---------------------------------------------------------------------------

def close_stale_questions(state_mgr: Any, lot: Any) -> None:
    """After a yes, questions that need more crop than is left can no longer happen: take them away."""
    stock = inv.get_inventory_lot(lot.lot_id)
    left = float(stock.available_qty_q) if stock else 0.0
    for op in ws.list_rescue_operations(lot_id=lot.lot_id):
        if op.status == "OFFERED" and (op.quantity_q > left + 1e-6 or lot.rescue_tier_applied is not None):
            ws.close_rescue_offer(op.rescue_id, "The crop went somewhere else.", farmer_answered=False)
    for req in ws.list_collection_requests(farmer_id=lot.farmer_id):
        if req.lot_id == lot.lot_id and req.status == "OFFERED" and req.requested_qty_q > left + 1e-6:
            ws.update_collection_request(req.request_id, "CANCELLED", reason="The crop went somewhere else.")


def _split(part_id: str) -> tuple[str, str]:
    kind, _, ref = part_id.partition(":")
    if not ref:
        raise HTTPException(status_code=404, detail="This step was not found.")
    return kind, ref


def answer_part(state_mgr: Any, lot_id: str, part_id: str, yes: bool, farmer_id: Optional[str]) -> None:
    _own_lot(state_mgr, lot_id, farmer_id)
    kind, ref = _split(part_id)
    if kind == "rescue" and _find_rescue(ref).lot_id == lot_id:
        answer_rescue(state_mgr, ref, yes, farmer_id)
    elif kind == "pickup" and _find_pickup(ref).lot_id == lot_id:
        answer_pickup(state_mgr, ref, yes, farmer_id)
    else:
        raise HTTPException(status_code=404, detail="This question was not found.")


def cancel_part(state_mgr: Any, lot_id: str, part_id: str, farmer_id: Optional[str]) -> None:
    import workflow_service as wsvc
    from workflow_models import StorageBookingUpdateRequest

    lot = _own_lot(state_mgr, lot_id, farmer_id)
    kind, ref = _split(part_id)
    if kind == "rescue" and _find_rescue(ref).lot_id == lot_id:
        cancel_rescue(state_mgr, ref, farmer_id)
        return
    if kind == "pickup" and _find_pickup(ref).lot_id == lot_id:
        cancel_pickup(state_mgr, ref, farmer_id)
        return
    if kind == "listing":
        listing = state_mgr.listings.get(ref)
        if listing is None or listing.lot_id != lot_id:
            raise HTTPException(status_code=404, detail="This step was not found.")
        try:
            state_mgr.withdraw_listing(ref)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail="It is too late to cancel: the group has the crop.") from exc
        _answer_message(
            state_mgr, lot, role="aggregator", org_id=listing.aggregator_id, qty=listing.quantity_q,
            word="cancelled", place=listing.aggregator_name, entity_type="listing", entity_id=ref,
            url="/aggregator/listings",
        )
        return
    if kind == "booking":
        booking = state_mgr.farmer_bookings.get(ref)
        if booking is None or booking.lot_id != lot_id:
            raise HTTPException(status_code=404, detail="This step was not found.")
        try:
            state_mgr.update_booking_status(booking_id=ref, status="REJECTED", farmer_id=farmer_id)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail="It is too late to cancel here. Please call them.") from exc
        owner_role = "storage" if booking.type == "storage" else "transport"
        owner_id = booking.hub_id
        if booking.type == "transport":
            trip = next((t for t in state_mgr.shared_trips if t["trip_id"] == booking.provider_id), None)
            owner_id = str((trip or {}).get("owner_id") or "")
        _answer_message(
            state_mgr, lot, role=owner_role, org_id=owner_id, qty=booking.quantity_q, word="cancelled",
            place=booking.provider_name, entity_type=f"{booking.type}_booking", entity_id=ref,
            url="/store/bookings" if booking.type == "storage" else "/transport/bookings",
        )
        return
    if kind == "store":
        booking = ws.get_storage_booking(ref)
        if booking is None or booking.lot_id != lot_id:
            raise HTTPException(status_code=404, detail="This step was not found.")
        if booking.status not in ("REQUESTED", "APPROVED"):
            raise HTTPException(status_code=409, detail="It is too late to cancel: the crop is already in the store.")
        wsvc.act_on_storage_booking(
            state_mgr, ref,
            StorageBookingUpdateRequest(status="CANCELLED", reason="The farmer cancelled."),
            actor_id=lot.farmer_id, actor_role="farmer",
        )
        _answer_message(
            state_mgr, lot, role="storage", org_id=booking.hub_id, qty=booking.requested_qty_q, word="cancelled",
            place=party(state_mgr, "storage", booking.hub_id)["name"], entity_type="storage_booking",
            entity_id=ref, url="/store/bookings",
        )
        return
    raise HTTPException(status_code=409, detail="It is too late to cancel here. Please call them.")

"""Shared 5-role connected supply-chain orchestration service for ShelfZero."""
from __future__ import annotations

import re
import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException

import farmer_consent as consent
import sell_options
import inventory_service as inv
import workflow_store as ws
from db_store import save_farmer_batch
from engines.storage_advisor import check_chamber_compatibility
from models import Lot
from state import ShelfZeroStateManager
from workflow_models import (
    BuyerOrderCreateRequest,
    BuyerOrderRecord,
    BuyerOrderUpdateRequest,
    CollectionRequestAction,
    CollectionRequestCreate,
    CollectionRequestRecord,
    CollectiveConsentRequest,
    CollectiveCreateRequest,
    CollectivePlanTransportRequest,
    CollectiveRecord,
    ConsignmentAllocationInput,
    ConsignmentCreateRequest,
    ConsignmentRecord,
    FarmerPlanConfirmRequest,
    FarmerPlanRecord,
    IncidentActionRequest,
    LotInspectionCreateRequest,
    LotInspectionRecord,
    OperatorIncidentCreateRequest,
    OperatorIncidentRecord,
    PassportConsentRecord,
    PassportConsentUpdateRequest,
    ProductRole,
    RescueExecuteRequest,
    RescueOperationRecord,
    SettlementCreateRequest,
    SettlementPaymentCreateRequest,
    SettlementRecord,
    StorageBookingCreateRequest,
    StorageBookingRecord,
    StorageBookingUpdateRequest,
    TransportTripCreateRequest,
    TransportTripRecord,
    TransportTripUpdateRequest,
    TransportVehicleCreateRequest,
    TransportVehicleRecord,
)
from engines.lot_intelligence import (
    DEFAULT_VARIETY_BY_CROP,
    assess_lot_safety_eligibility,
    build_lot_intelligence,
    list_lot_intelligence_overview,
)
from engines.market_matcher import evaluate_market_matches
from engines.collective_engine import (
    discover_collective_candidates,
    plan_collective_transport_and_economics,
)
from engines.rescue_cascade import compute_rescue_cascade_options

LEGACY_ROLE_MAP: Dict[str, ProductRole] = {
    "farmer": "farmer",
    "aggregator": "aggregator",
    "buyer": "buyer",
    "storage": "storage",
    "storage_owner": "storage",
    "transport": "transport",
    "transporter": "transport",
    "operator": "operator",
    "command_operator": "operator",
    "auditor": "operator",
    "hub_manager": "storage",
    "dispatcher": "transport",
}

TRIP_TRANSITIONS: Dict[str, set[str]] = {
    "ASSIGNED": {"DRIVER_ACCEPTED", "PICKUP_STARTED", "DELAYED", "CANCELLED"},
    "DRIVER_ACCEPTED": {"PICKUP_STARTED", "DELAYED", "CANCELLED"},
    "PICKUP_STARTED": {"PICKED_UP", "DELAYED", "FAILED_DELIVERY", "CANCELLED"},
    "PICKED_UP": {"IN_TRANSIT", "ARRIVED", "DELAYED", "FAILED_DELIVERY", "RETURNED"},
    "IN_TRANSIT": {"ARRIVED", "DELIVERED", "DELAYED", "FAILED_DELIVERY", "RETURNED"},
    "ARRIVED": {"DELIVERED", "FAILED_DELIVERY", "RETURNED"},
    "DELAYED": {"PICKUP_STARTED", "PICKED_UP", "IN_TRANSIT", "ARRIVED", "DELIVERED", "FAILED_DELIVERY", "CANCELLED"},
    "DELIVERED": set(),
    "FAILED_DELIVERY": {"RETURNED", "CANCELLED"},
    "CANCELLED": set(),
    "RETURNED": set(),
}

BUYER_ORDER_TRANSITIONS: Dict[str, set[str]] = {
    "DRAFT": {"OFFER_PENDING", "CANCELLED"},
    "OFFER_PENDING": {"ACCEPTED", "REJECTED", "CANCELLED"},
    "ACCEPTED": {"COMPLETED", "PARTIALLY_FULFILLED", "DISPUTED", "CANCELLED"},
    "PARTIALLY_FULFILLED": {"COMPLETED", "DISPUTED"},
    "DISPUTED": {"COMPLETED", "PARTIALLY_FULFILLED", "CANCELLED"},
    "COMPLETED": set(),
    "REJECTED": set(),
    "CANCELLED": set(),
}


def normalize_role(raw_role: Optional[str]) -> Optional[ProductRole]:
    """Map validated role strings cleanly; NEVER escalate missing or unknown roles to operator."""
    if not raw_role:
        return None
    key = raw_role.strip().lower()
    return LEGACY_ROLE_MAP.get(key)


def require_role(
    raw_role: Optional[str],
    allowed: Tuple[ProductRole, ...],
    action_label: str,
) -> ProductRole:
    role = normalize_role(raw_role)
    if role is None:
        raise HTTPException(
            status_code=401,
            detail=f"Authenticated role is required to {action_label}.",
        )
    if role not in allowed:
        raise HTTPException(
            status_code=403,
            detail=f"Role '{role}' is not permitted to {action_label}. Allowed: {', '.join(allowed)}.",
        )
    return role


def _persist_lot(lot: Lot) -> None:
    if lot.is_real_batch:
        save_farmer_batch(lot)


def _record_lot_and_workflow_event(
    state_mgr: ShelfZeroStateManager,
    entity_type: str,
    entity_id: str,
    event_type: str,
    actor_id: str,
    actor_role: str,
    details: str,
    lot_id: Optional[str] = None,
    consignment_id: Optional[str] = None,
    source: str = "manual",
) -> None:
    ws.append_event(
        entity_type=entity_type,
        entity_id=entity_id,
        event_type=event_type,
        actor_id=actor_id,
        actor_role=actor_role,
        details=details,
        lot_id=lot_id,
        consignment_id=consignment_id,
        source=source,
    )
    if lot_id and lot_id in state_mgr.lots:
        state_mgr.ledger.append_event(
            lot_id=lot_id,
            stage=event_type,
            details=details,
            ts=state_mgr.sim_time_iso,
        )


# ---------------------------------------------------------------------------
# Farmer Plan & Journey
# ---------------------------------------------------------------------------

def confirm_farmer_plan(
    state_mgr: ShelfZeroStateManager,
    lot_id: str,
    req: FarmerPlanConfirmRequest,
    actor_id: str,
    actor_role: ProductRole,
    farmer_ctx_id: Optional[str] = None,
) -> Dict[str, Any]:
    if lot_id not in state_mgr.lots:
        raise HTTPException(status_code=404, detail=f"Lot '{lot_id}' not found")
    lot = state_mgr.lots[lot_id]
    if actor_role == "farmer" and farmer_ctx_id and lot.farmer_id != farmer_ctx_id:
        raise HTTPException(status_code=403, detail="You can only confirm a plan for your own crop batch.")

    now = datetime.now(timezone.utc).isoformat()
    plan = FarmerPlanRecord(
        lot_id=lot_id,
        farmer_id=lot.farmer_id,
        option_id=req.option_id,
        action_type=req.action_type,
        label=req.label,
        buyer_name=req.buyer_name,
        target_market=req.target_market or lot.destination_id,
        storage_tier=req.storage_tier,
        hold_days=req.hold_days,
        expected_gross_inr=round(req.expected_gross_inr, 2),
        estimated_charges_inr=round(req.estimated_charges_inr, 2),
        expected_net_inr=round(req.expected_net_inr, 2),
        data_source=req.data_source,
        data_date=req.data_date,
        confirmed_at=now,
        requires_reapproval=False,
    )
    ws.save_farmer_plan(plan)

    known_targets = (
        {m.market_id for m in state_mgr.markets}
        | {b.buyer_id for b in state_mgr.secondary_buyers}
        | {h.hub_id for h in state_mgr.hubs}
    )
    if req.target_market in known_targets:
        lot.destination_id = req.target_market
    lot.shelfzero_net_inr = round(req.expected_net_inr or lot.shelfzero_net_inr, 2)
    _persist_lot(lot)

    _record_lot_and_workflow_event(
        state_mgr,
        entity_type="lot",
        entity_id=lot_id,
        event_type="PLAN_CONFIRMED",
        actor_id=actor_id,
        actor_role=actor_role,
        details=f"Farmer confirmed plan: {req.label} (expected net ₹{req.expected_net_inr:.0f})",
        lot_id=lot_id,
    )

    col_req: Optional[CollectionRequestRecord] = None
    if req.request_collection:
        inv.ensure_inventory_lot(
            lot_id=lot.lot_id,
            farmer_id=lot.farmer_id,
            crop=lot.crop,
            grade=lot.grade,
            quantity_q=lot.quantity_q,
            location=lot.location.node_id,
            status=lot.status,
        )
        col_req = ws.create_collection_request(
            lot_id=lot_id,
            farmer_id=lot.farmer_id,
            farmer_name=lot.farmer_name,
            crop=lot.crop,
            grade=lot.grade,
            village=lot.location.node_id,
            requested_qty_q=lot.quantity_q,
            proposed_pickup_ts=now,
            destination_id=lot.destination_id,
            aggregator_id=_collection_aggregator_id(state_mgr, actor_role, None),
        )
        try:
            inv.reserve_inventory_resource(
                lot_id=lot_id,
                resource_type="collection",
                resource_id=col_req.aggregator_id,
                quantity_q=lot.quantity_q,
                requester_id=col_req.aggregator_id,
                requester_role="aggregator",
                status="REQUESTED",
                external_ref_id=col_req.request_id,
                reason=f"Collection request {col_req.request_id}",
            )
        except ValueError:
            pass
        lot.status = "COLLECTION_REQUESTED"
        _persist_lot(lot)
        _record_lot_and_workflow_event(
            state_mgr,
            entity_type="collection_request",
            entity_id=col_req.request_id,
            event_type="COLLECTION_REQUESTED",
            actor_id=actor_id,
            actor_role=actor_role,
            details=f"Collection requested for {lot.quantity_q}q {lot.crop} to {lot.destination_id}",
            lot_id=lot_id,
        )

    return {"plan": plan.model_dump(), "collection_request": col_req.model_dump() if col_req else None, "lot": lot.model_dump()}


def get_lot_journey(state_mgr: ShelfZeroStateManager, lot_id: str, actor_role: ProductRole, farmer_ctx_id: Optional[str] = None) -> Dict[str, Any]:
    if lot_id not in state_mgr.lots:
        raise HTTPException(status_code=404, detail=f"Lot '{lot_id}' not found")
    lot = state_mgr.lots[lot_id]
    if actor_role == "farmer" and farmer_ctx_id and lot.farmer_id != farmer_ctx_id:
        raise HTTPException(status_code=403, detail="You can only view the journey for your own crop batch.")

    plan = ws.get_farmer_plan(lot_id)
    collections = [c for c in ws.list_collection_requests() if c.lot_id == lot_id]
    consignments = ws.list_consignments(lot_id=lot_id)
    bookings = [b for b in ws.list_storage_bookings() if b.lot_id == lot_id]
    trips = ws.list_trips(lot_id=lot_id)
    settlements = [s for s in ws.list_settlements() if any(sh.lot_id == lot_id for sh in s.farmer_shares)]
    events = ws.list_events(lot_id=lot_id, limit=100)
    passport = state_mgr.get_passport(lot_id)

    orders = []
    for c in consignments:
        orders.extend(ws.list_buyer_orders(consignment_id=c.consignment_id))

    # Build 10-stage canonical journey checklist strictly from persisted workflow & inventory records
    inv_lot = inv.get_inventory_lot(lot_id)
    has_col = len(collections) > 0
    col_accepted = any(c.status in ("ACCEPTED", "PARTIALLY_ACCEPTED", "COLLECTED") for c in collections)
    col_collected = any(c.status == "COLLECTED" for c in collections) or any(
        i.pickup_status == "COLLECTED" for c in consignments for i in c.items
    )
    bkg_approved = any(b.status in ("APPROVED", "RECEIVED_IN_STORAGE", "RELEASE_REQUESTED", "RELEASED") for b in bookings)
    bkg_in = any(b.status in ("RECEIVED_IN_STORAGE", "RELEASE_REQUESTED", "RELEASED") for b in bookings)
    # Only consider storage released if an actual storage booking reached RELEASED
    bkg_out = any(b.status == "RELEASED" for b in bookings)
    trip_assigned = len(trips) > 0
    trip_transit = any(t.status in ("PICKED_UP", "IN_TRANSIT", "ARRIVED", "DELIVERED") for t in trips)
    order_delivered = any(o.status in ("COMPLETED", "PARTIALLY_FULFILLED") for o in orders)
    trip_delivered = any(t.status == "DELIVERED" for t in trips) or order_delivered

    ord_net_due = round(sum(sh.net_due_inr for s in settlements for sh in s.farmer_shares if sh.lot_id == lot_id), 2)
    ord_gross = round(sum(sh.gross_share_inr for s in settlements for sh in s.farmer_shares if sh.lot_id == lot_id), 2)
    ord_ded = round(sum(sh.deductions_inr for s in settlements for sh in s.farmer_shares if sh.lot_id == lot_id), 2)
    ord_paid = round(sum(sh.paid_inr for s in settlements for sh in s.farmer_shares if sh.lot_id == lot_id), 2)
    settlement_status = settlements[0].status if settlements else None

    def _st(done_cond: bool, progress_cond: bool = False, optional: bool = False, has_entity: bool = False) -> str:
        if done_cond:
            return "completed"
        if progress_cond:
            return "in_progress"
        if optional and not has_entity:
            return "skipped"
        return "pending"

    stages = [
        {"key": "HARVESTED", "label": "Harvest registered", "done": True, "status": "completed", "qty_q": lot.quantity_q, "ts": lot.harvest_ts},
        {"key": "COLLECTION_REQUESTED", "label": "Collection requested / accepted", "done": col_accepted, "status": _st(col_accepted, has_col)},
        {"key": "COLLECTED", "label": "Collected by aggregator", "done": col_collected, "status": _st(col_collected, col_accepted)},
        {"key": "STORAGE_APPROVED", "label": "Storage booking confirmed", "done": bkg_approved, "status": _st(bkg_approved, len(bookings) > 0, True, len(bookings) > 0), "optional": True},
        {"key": "IN_STORAGE", "label": "Received into storage", "done": bkg_in, "status": _st(bkg_in, bkg_approved, True, len(bookings) > 0), "optional": True},
        {"key": "RELEASED_FROM_STORAGE", "label": "Released from storage", "done": bkg_out, "status": _st(bkg_out, any(b.status == "RELEASE_REQUESTED" for b in bookings), True, bkg_in), "optional": True},
        {"key": "TRANSPORT_ASSIGNED", "label": "Transport assigned", "done": trip_assigned, "status": _st(trip_assigned)},
        {"key": "IN_TRANSIT", "label": "Picked up / in transit", "done": trip_transit, "status": _st(trip_transit, trip_assigned)},
        {"key": "DELIVERED", "label": "Delivered to buyer", "done": trip_delivered, "status": _st(trip_delivered, trip_transit)},
        {
            "key": "SETTLEMENT",
            "label": (
                "Paid in full"
                if settlement_status == "PAID" and trip_delivered
                else "Advance / Partial paid"
                if settlement_status == "PARTIALLY_PAID"
                else "Awaiting delivery confirmation"
                if not trip_delivered
                else "Settlement pending"
            ),
            "done": settlement_status == "PAID" and trip_delivered,
            "status": _st(settlement_status == "PAID" and trip_delivered, settlement_status in ("PARTIALLY_PAID", "PENDING")),
        },
    ]

    return {
        "lot": lot.model_dump(),
        "inventory_breakdown": inv_lot.model_dump() if inv_lot else None,
        "settlement_summary": {
            "status": settlement_status or ("AWAITING_DELIVERY" if not trip_delivered else "NOT_CREATED"),
            "gross_inr": ord_gross,
            "deductions_inr": ord_ded,
            "net_due_inr": ord_net_due,
            "paid_inr": ord_paid,
            "balance_due_inr": round(max(0.0, ord_net_due - ord_paid), 2),
            "delivery_confirmed": trip_delivered,
        },
        "plan": plan.model_dump() if plan else None,
        "stages": stages,
        "collection_requests": [c.model_dump() for c in collections],
        "consignments": [c.model_dump() for c in consignments],
        "buyer_orders": [o.model_dump() for o in orders],
        "storage_bookings": [b.model_dump() for b in bookings],
        "trips": [t.model_dump() for t in trips],
        "settlements": [s.model_dump() for s in settlements],
        "events": [e.model_dump() for e in events],
        "traceability_chain": [b.model_dump() for b in passport.blocks],
    }


# ---------------------------------------------------------------------------
# Aggregator Workflows
# ---------------------------------------------------------------------------

def _collection_aggregator_id(state_mgr: ShelfZeroStateManager, actor_role: ProductRole, actor_org_id: Optional[str]) -> str:
    """Pick an aggregator that exists in this network (demo and live networks have different ones)."""
    known = [a.aggregator_id for a in state_mgr.aggregators]
    if actor_role == "aggregator" and actor_org_id:
        return actor_org_id
    return "AGG-PMP-01" if "AGG-PMP-01" in known or not known else known[0]


def create_collection_req(
    state_mgr: ShelfZeroStateManager,
    req: CollectionRequestCreate,
    actor_id: str,
    actor_role: ProductRole,
    farmer_ctx_id: Optional[str] = None,
    actor_org_id: Optional[str] = None,
) -> CollectionRequestRecord:
    if req.lot_id not in state_mgr.lots:
        raise HTTPException(status_code=404, detail=f"Lot '{req.lot_id}' not found")
    lot = state_mgr.lots[req.lot_id]
    if actor_role == "farmer" and farmer_ctx_id and lot.farmer_id != farmer_ctx_id:
        raise HTTPException(status_code=403, detail="You can only request collection for your own crop.")
    qty = req.requested_qty_q if req.requested_qty_q is not None else lot.quantity_q
    if qty <= 0 or qty > lot.quantity_q + 1e-6:
        raise HTTPException(status_code=400, detail=f"Requested quantity must be between 0.1q and {lot.quantity_q}q.")
    if consent.needs_farmer_yes(lot, actor_role):
        return consent.ask_for_pickup(
            state_mgr,
            lot,
            qty=round(float(qty), 2),
            actor_id=actor_org_id or actor_id,
            actor_role=actor_role,
            aggregator_id=(
                _collection_aggregator_id(state_mgr, actor_role, actor_org_id)
                if actor_role == "aggregator"
                else consent.nearest_group(state_mgr)
            ),
            destination_id=req.destination_id or lot.destination_id,
            pickup_ts=req.proposed_pickup_ts or datetime.now(timezone.utc).isoformat(),
            note=req.notes,
        )

    inv.ensure_inventory_lot(
        lot_id=lot.lot_id,
        farmer_id=lot.farmer_id,
        crop=lot.crop,
        grade=lot.grade,
        quantity_q=lot.quantity_q,
        location=lot.location.node_id,
        status=lot.status,
    )
    rec = ws.create_collection_request(
        lot_id=lot.lot_id,
        farmer_id=lot.farmer_id,
        farmer_name=lot.farmer_name,
        crop=lot.crop,
        grade=lot.grade,
        village=lot.location.node_id,
        requested_qty_q=qty,
        proposed_pickup_ts=req.proposed_pickup_ts or datetime.now(timezone.utc).isoformat(),
        destination_id=req.destination_id or lot.destination_id,
        aggregator_id=_collection_aggregator_id(state_mgr, actor_role, actor_org_id),
    )
    try:
        inv.reserve_inventory_resource(
            lot_id=lot.lot_id,
            resource_type="collection",
            resource_id=rec.aggregator_id,
            quantity_q=qty,
            requester_id=rec.aggregator_id,
            requester_role="aggregator",
            status="REQUESTED",
            external_ref_id=rec.request_id,
            reason=f"Collection request {rec.request_id}",
        )
    except ValueError as exc:
        ws.update_collection_request(rec.request_id, "CANCELLED", reason=str(exc))
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    lot.status = "COLLECTION_REQUESTED"
    _persist_lot(lot)
    _record_lot_and_workflow_event(
        state_mgr,
        entity_type="collection_request",
        entity_id=rec.request_id,
        event_type="COLLECTION_REQUESTED",
        actor_id=actor_id,
        actor_role=actor_role,
        details=f"Collection request {rec.request_id} created for {qty}q {lot.crop}",
        lot_id=lot.lot_id,
    )
    return rec


def act_on_collection_req(
    state_mgr: ShelfZeroStateManager,
    request_id: str,
    action: CollectionRequestAction,
    actor_id: str,
    actor_role: ProductRole,
    actor_org_aliases: Optional[set[str]] = None,
) -> CollectionRequestRecord:
    cur = next((c for c in ws.list_collection_requests() if c.request_id == request_id), None)
    if cur is None:
        raise HTTPException(status_code=404, detail=f"Collection request {request_id} not found")
    if actor_role == "aggregator" and actor_org_aliases is not None and cur.aggregator_id not in actor_org_aliases:
        raise HTTPException(status_code=403, detail="This collection request belongs to another aggregator.")
    if cur.status == "OFFERED":
        # Still a question to the farmer: whoever asked can take it back, nobody can answer for the farmer.
        if action.status != "CANCELLED":
            raise HTTPException(status_code=409, detail="Waiting for the farmer. Only the farmer can say yes.")
        rec = ws.update_collection_request(request_id, "CANCELLED", reason=action.reason or "The question was taken back.")
        _record_lot_and_workflow_event(
            state_mgr, "collection_request", request_id, "QUESTION_TAKEN_BACK", actor_id, actor_role,
            "The question to the farmer was taken back.", lot_id=cur.lot_id,
        )
        return rec
    hold = next(iter(inv.list_reservations(external_ref_id=request_id, resource_type="collection")), None)
    # Stock already moved into a consignment: the hold is used up and cannot be released again.
    hold_consumed = hold is not None and hold.status == "COMPLETED"
    if hold_consumed and action.status in ("REJECTED", "CANCELLED"):
        raise HTTPException(status_code=409, detail="This crop is already in a consignment and can no longer be rejected.")
    try:
        rec = ws.update_collection_request(
            request_id=request_id,
            status=action.status,
            accepted_qty_q=action.accepted_qty_q,
            proposed_pickup_ts=action.proposed_pickup_ts,
            reason=action.reason,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        code = 409 if "Cannot change collection" in str(exc) else 400
        raise HTTPException(status_code=code, detail=str(exc)) from exc

    if rec.lot_id in state_mgr.lots and not hold_consumed and cur.status != rec.status:
        lot = state_mgr.lots[rec.lot_id]
        if rec.status in ("ACCEPTED", "PARTIALLY_ACCEPTED"):
            lot.status = "COLLECTION_ACCEPTED"
            inv.transition_reservation(
                external_ref_id=rec.request_id,
                resource_type="collection",
                new_status="CONFIRMED",
                actor_id=actor_id,
                actor_role=actor_role,
                quantity_q=rec.accepted_qty_q or None,
            )
        elif rec.status == "COLLECTED":
            lot.status = "COLLECTED"
            inv.transition_reservation(
                external_ref_id=rec.request_id,
                resource_type="collection",
                new_status="ACTIVE",
                actor_id=actor_id,
                actor_role=actor_role,
                quantity_q=rec.accepted_qty_q or rec.requested_qty_q,
            )
        elif rec.status in ("REJECTED", "CANCELLED"):
            lot.status = "HARVESTED"
            inv.transition_reservation(
                external_ref_id=rec.request_id,
                resource_type="collection",
                new_status="CANCELLED" if hold is not None and hold.status != "REQUESTED" else rec.status,
                actor_id=actor_id,
                actor_role=actor_role,
                reason=rec.reason,
            )
        _persist_lot(lot)

    _record_lot_and_workflow_event(
        state_mgr,
        entity_type="collection_request",
        entity_id=rec.request_id,
        event_type=f"COLLECTION_{rec.status}",
        actor_id=actor_id,
        actor_role=actor_role,
        details=f"Collection {rec.status.lower()} ({rec.accepted_qty_q}q)" + (f" — {rec.reason}" if rec.reason else ""),
        lot_id=rec.lot_id,
    )
    return rec


def create_consignment_from_lots(
    state_mgr: ShelfZeroStateManager,
    req: ConsignmentCreateRequest,
    actor_id: str,
    actor_role: ProductRole,
    farmer_agreed: bool = False,
) -> ConsignmentRecord:
    """farmer_agreed: the caller has already checked every farmer's yes (Sell Together groups, accepted offers)."""
    if not req.allocations:
        raise HTTPException(status_code=400, detail="Select at least one crop lot to create a consignment.")

    seen_lots: set[str] = set()
    crops: set[str] = set()
    grades: set[str] = set()
    prepared_items: List[Dict[str, Any]] = []

    for alloc in req.allocations:
        if alloc.lot_id in seen_lots:
            raise HTTPException(status_code=400, detail=f"Lot {alloc.lot_id} appears more than once in the consignment.")
        seen_lots.add(alloc.lot_id)
        if alloc.lot_id not in state_mgr.lots:
            raise HTTPException(status_code=404, detail=f"Lot '{alloc.lot_id}' not found")
        if alloc.allocated_qty_q <= 0:
            raise HTTPException(status_code=400, detail=f"Allocated quantity for {alloc.lot_id} must be positive.")
        lot = state_mgr.lots[alloc.lot_id]
        crops.add(lot.crop)
        grades.add(lot.grade)
        prepared_items.append(
            {
                "lot_id": lot.lot_id,
                "farmer_id": lot.farmer_id,
                "farmer_name": lot.farmer_name,
                "allocated_qty_q": alloc.allocated_qty_q,
                "max_available_q": lot.quantity_q,
                "grade": lot.grade,
                "collected": lot.status == "COLLECTED",
            }
        )

    # Compatibility guard: do not mix incompatible crops (e.g., tomato + onion/potato) in one bulk buyer consignment
    if len(crops) > 1:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot mix different crops ({', '.join(sorted(crops))}) in one bulk buyer consignment; keep tomato, onion, and potato in separate consignments.",
        )

    crop = next(iter(crops))
    grade = next(iter(grades)) if len(grades) == 1 else "Mixed"

    with inv._TX_LOCK:
        if not farmer_agreed:
            not_asked = []
            for item in prepared_items:
                lot = state_mgr.lots[item["lot_id"]]
                if not consent.needs_farmer_yes(lot, actor_role):
                    continue
                promised = consent.promised_qty(lot.lot_id, None if actor_role == "operator" else {actor_id})
                if float(item["allocated_qty_q"]) > promised + 1e-6:
                    not_asked.append(f"{lot.farmer_name} ({promised:g} of {float(item['allocated_qty_q']):g} quintal agreed)")
            if not_asked:
                raise HTTPException(
                    status_code=409,
                    detail="The farmer has to say yes first: " + ", ".join(not_asked) + ". Ask the farmer, then make the load.",
                )
        for item in prepared_items:
            lot = state_mgr.lots[item["lot_id"]]
            inv.ensure_inventory_lot(
                lot_id=lot.lot_id,
                farmer_id=lot.farmer_id,
                crop=lot.crop,
                grade=lot.grade,
                quantity_q=lot.quantity_q,
                location=lot.location.node_id,
                status=lot.status,
            )
        created_res_ids: List[str] = []
        try:
            con = ws.create_consignment(
                aggregator_id=actor_id,
                destination_id=req.destination_id,
                crop=crop,
                grade=grade,
                target_window=req.target_window,
                buyer_id=req.buyer_id,
                items=prepared_items,
            )
            for item in con.items:
                res = inv.reserve_inventory_resource(
                    lot_id=item.lot_id,
                    resource_type="consignment",
                    resource_id=con.consignment_id,
                    quantity_q=item.allocated_qty_q,
                    requester_id=actor_id,
                    requester_role=actor_role,
                    status="CONFIRMED",
                    external_ref_id=con.consignment_id,
                    reason=f"Allocated {item.allocated_qty_q}q to consignment {con.consignment_id}",
                    convert_from_collections=True,
                    promised_only=(promise := not farmer_agreed and consent.needs_farmer_yes(state_mgr.lots[item.lot_id], actor_role)),
                    promised_to=actor_id if promise and actor_role == "aggregator" else None,
                )
                created_res_ids.append(res.reservation_id)
        except ValueError as exc:
            for rid in created_res_ids:
                try:
                    inv.transition_reservation(
                        reservation_id=rid,
                        new_status="CANCELLED",
                        actor_id=actor_id,
                        actor_role=actor_role,
                        reason=f"Rollback failed consignment allocation: {exc}",
                    )
                except Exception:
                    pass
            if "con" in locals():
                try:
                    ws.update_consignment_status(con.consignment_id, status="CANCELLED")
                except Exception:
                    pass
            raise HTTPException(status_code=409, detail=str(exc)) from exc

    for item in con.items:
        lot = state_mgr.lots.get(item.lot_id)
        if lot and lot.status in ("HARVESTED", "COLLECTION_REQUESTED", "COLLECTION_ACCEPTED", "COLLECTED"):
            lot.status = "READY_FOR_DISPATCH"
            _persist_lot(lot)
        _record_lot_and_workflow_event(
            state_mgr,
            entity_type="consignment",
            entity_id=con.consignment_id,
            event_type="CONSIGNMENT_CREATED",
            actor_id=actor_id,
            actor_role=actor_role,
            details=f"Included {item.allocated_qty_q}q in consignment {con.consignment_id} for {con.destination_id}",
            lot_id=item.lot_id,
            consignment_id=con.consignment_id,
        )

    return con


def create_order_for_consignment(
    state_mgr: ShelfZeroStateManager,
    consignment_id: str,
    req: BuyerOrderCreateRequest,
    actor_id: str,
    actor_role: ProductRole,
    actor_name: Optional[str] = None,
    actor_org_aliases: Optional[set[str]] = None,
) -> BuyerOrderRecord:
    con = ws.get_consignment(consignment_id)
    if not con:
        raise HTTPException(status_code=404, detail=f"Consignment '{consignment_id}' not found")
    if not con.procurement_eligible or con.status in ws.INELIGIBLE_PROCUREMENT_CONSIGNMENT_STATUSES:
        raise HTTPException(
            status_code=409,
            detail=f"Consignment '{consignment_id}' ({con.status}) is not eligible for new buyer bids ({con.remaining_qty_q:.2f}q remaining).",
        )
    if actor_role == "aggregator":
        aliases = actor_org_aliases or {actor_id}
        if con.aggregator_id not in aliases:
            raise HTTPException(
                status_code=403,
                detail=f"Aggregator '{actor_id}' is not authorized to create orders on consignment '{consignment_id}'.",
            )
    if actor_role == "buyer":
        if req.buyer_id and req.buyer_id != actor_id:
            raise HTTPException(status_code=403, detail=f"Buyers may only place orders under their own org ID ('{actor_id}').")
        if con.buyer_id and con.buyer_id != actor_id:
            raise HTTPException(status_code=403, detail="Consignment is committed to a different buyer.")
    eff_buyer_id = actor_id if actor_role == "buyer" else req.buyer_id

    buyer = next((b for b in state_mgr.secondary_buyers if b.buyer_id == eff_buyer_id), None)
    buyer_name = buyer.name if buyer else (actor_name or eff_buyer_id)
    agreed_q = req.agreed_qty_q if req.agreed_qty_q is not None else con.remaining_qty_q
    if agreed_q <= 0 or agreed_q > con.remaining_qty_q + 1e-6:
        raise HTTPException(
            status_code=409 if con.remaining_qty_q <= 0 else 400,
            detail=f"Order quantity ({agreed_q}q) must be between 0.1q and remaining {con.remaining_qty_q}q.",
        )

    try:
        order = ws.create_buyer_order(
            consignment_id=consignment_id,
            buyer_id=eff_buyer_id,
            buyer_name=buyer_name,
            crop=con.crop,
            agreed_qty_q=round(agreed_q, 2),
            agreed_rate_inr_q=round(req.agreed_rate_inr_q, 2),
            delivery_deadline=req.delivery_deadline,
            terms=req.terms,
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    for item in con.items:
        _record_lot_and_workflow_event(
            state_mgr,
            entity_type="buyer_order",
            entity_id=order.order_id,
            event_type="BUYER_ORDER_CREATED",
            actor_id=actor_id,
            actor_role=actor_role,
            details=f"Buyer offer created with {buyer_name} at ₹{order.agreed_rate_inr_q}/q for {order.agreed_qty_q}q",
            lot_id=item.lot_id,
            consignment_id=consignment_id,
        )
    return order


def act_on_buyer_order(
    state_mgr: ShelfZeroStateManager,
    order_id: str,
    req: BuyerOrderUpdateRequest,
    actor_id: str,
    actor_role: ProductRole,
    actor_org_aliases: Optional[set[str]] = None,
) -> BuyerOrderRecord:
    cur = ws.get_buyer_order(order_id)
    if not cur:
        raise HTTPException(status_code=404, detail=f"Buyer order '{order_id}' not found")
    con = ws.get_consignment(cur.consignment_id)

    # 1. Actor role + resource ownership enforcement
    if actor_role not in ("buyer", "aggregator", "operator"):
        raise HTTPException(status_code=403, detail=f"Role '{actor_role}' is not permitted to update buyer orders.")
    if actor_role == "buyer" and cur.buyer_id != actor_id:
        raise HTTPException(status_code=403, detail=f"Buyer '{actor_id}' is not authorized to update order '{order_id}'.")
    if actor_role == "aggregator":
        aliases = actor_org_aliases or {actor_id}
        if not con or con.aggregator_id not in aliases:
            raise HTTPException(
                status_code=403,
                detail=f"Aggregator is not authorized to update order '{order_id}' belonging to another organization.",
            )

    # 2. Target-action role restrictions (buyer cannot self-approve or reject offers or resolve disputes)
    if req.status in ("ACCEPTED", "REJECTED") and actor_role == "buyer":
        raise HTTPException(
            status_code=403,
            detail="Buyers cannot approve or reject their own offers; aggregator or operator approval is required.",
        )
    if cur.status == "DISPUTED" and actor_role == "buyer" and req.status != cur.status:
        raise HTTPException(
            status_code=403,
            detail="Only the consignment aggregator or operator may resolve a disputed buyer order.",
        )

    # 3. Strict state-transition validation
    allowed_next = BUYER_ORDER_TRANSITIONS.get(cur.status, set())
    if req.status not in allowed_next:
        if cur.status == "OFFER_PENDING" and req.status in ("COMPLETED", "PARTIALLY_FULFILLED", "DISPUTED"):
            raise HTTPException(
                status_code=409,
                detail=f"Pending buyer offer '{order_id}' must be accepted by the aggregator before marking receipt or completion.",
            )
        raise HTTPException(
            status_code=409,
            detail=f"Invalid buyer order transition from {cur.status} to {req.status} for '{order_id}'.",
        )

    if req.status in ("COMPLETED", "PARTIALLY_FULFILLED", "DISPUTED"):
        if req.received_qty_q is None:
            if req.status == "COMPLETED":
                req.received_qty_q = cur.agreed_qty_q
            elif req.status == "DISPUTED":
                req.received_qty_q = cur.received_qty_q if cur.received_qty_q is not None else 0.0
            else:
                raise HTTPException(status_code=400, detail="received_qty_q is required when marking PARTIALLY_FULFILLED.")
        if req.received_qty_q < 0 or req.received_qty_q > cur.agreed_qty_q + 1e-6:
            raise HTTPException(status_code=400, detail=f"Received quantity must be between 0 and {cur.agreed_qty_q}q.")

    try:
        order = ws.update_buyer_order(
            order_id=order_id,
            status=req.status,
            received_qty_q=req.received_qty_q,
            discrepancy_notes=req.discrepancy_notes,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    con = ws.get_consignment(order.consignment_id)
    if con:
        total_alloc = sum(i.allocated_qty_q for i in con.items) or 1.0
        if order.status in ("COMPLETED", "PARTIALLY_FULFILLED") and order.received_qty_q is not None:
            # An order may cover only part of the consignment: deliver that share, keep the rest in stock.
            order_share = min(1.0, float(order.agreed_qty_q) / total_alloc)
            ratio = float(order.received_qty_q) / total_alloc
            fully_ordered = con.remaining_qty_q <= 0.05 and not any(
                o.order_id != order.order_id and o.status in ("OFFER_PENDING", "ACCEPTED", "DISPUTED")
                for o in ws.list_buyer_orders(consignment_id=con.consignment_id)
            )
            for item in con.items:
                item_inv = inv.get_inventory_lot(item.lot_id)
                active_con_res = inv.list_reservations(
                    lot_id=item.lot_id,
                    resource_type="consignment",
                    resource_id=con.consignment_id,
                    active_only=True,
                )
                if item_inv and active_con_res and (item_inv.allocated_qty_q > 0 or item_inv.dispatched_qty_q > 0):
                    for cr in active_con_res if fully_ordered else []:
                        inv.transition_reservation(
                            reservation_id=cr.reservation_id,
                            new_status="COMPLETED",
                            actor_id=actor_id,
                            actor_role=actor_role,
                            reason=f"Consignment {con.consignment_id} confirmed delivered via order {order.order_id}",
                        )
                    updated_inv = inv.record_dispatch_and_delivery(
                        lot_id=item.lot_id,
                        phase="DELIVERED",
                        qty_q=round(item.allocated_qty_q * order_share, 4),
                        actor_id=actor_id,
                        actor_role=actor_role,
                        location=order.buyer_name,
                        received_qty_q=round(item.allocated_qty_q * ratio, 4),
                        reason=f"Buyer {order.buyer_name} confirmed {order.received_qty_q}q received",
                    )
                    lot_obj = state_mgr.lots.get(item.lot_id)
                    if lot_obj:
                        remaining_unsettled = (
                            updated_inv.available_qty_q
                            + updated_inv.reserved_qty_q
                            + updated_inv.allocated_qty_q
                            + updated_inv.dispatched_qty_q
                        )
                        if order.status == "COMPLETED" and remaining_unsettled <= 1e-6:
                            lot_obj.status = "SOLD"
                        elif order.status == "PARTIALLY_FULFILLED":
                            lot_obj.status = "PARTIALLY_SOLD"
                        _persist_lot(lot_obj)
            if order.discrepancy_qty_q > 0 or order.status == "DISPUTED":
                ws.create_incident(
                    crisis_type="quality_or_quantity_dispute",
                    severity="HIGH",
                    target_id=order.order_id,
                    affected_lot_ids=[i.lot_id for i in con.items],
                    consignment_id=con.consignment_id,
                    title=f"Buyer dispute on {order.order_id} ({order.discrepancy_qty_q}q discrepancy)",
                    summary=order.discrepancy_notes or f"Agreed {order.agreed_qty_q}q, buyer received {order.received_qty_q}q.",
                    source="BUYER_RECEIPT_DISPUTE",
                    entity_kind="buyer_order",
                    status_reason=f"Open buyer discrepancy ({order.discrepancy_qty_q}q short on {order.agreed_qty_q}q) requiring aggregator/operator resolution.",
                )
        elif order.status == "DISPUTED":
            ws.create_incident(
                crisis_type="quality_or_quantity_dispute",
                severity="HIGH",
                target_id=order.order_id,
                affected_lot_ids=[i.lot_id for i in con.items],
                consignment_id=con.consignment_id,
                title=f"Buyer dispute on {order.order_id}",
                summary=order.discrepancy_notes or "Buyer raised quality or quantity dispute.",
                source="BUYER_RECEIPT_DISPUTE",
                entity_kind="buyer_order",
                status_reason="Buyer marked order DISPUTED; awaiting aggregator investigation and settlement adjustment.",
            )
        for item in con.items:
            _record_lot_and_workflow_event(
                state_mgr,
                entity_type="buyer_order",
                entity_id=order.order_id,
                event_type=f"BUYER_ORDER_{order.status}",
                actor_id=actor_id,
                actor_role=actor_role,
                details=(
                    f"Buyer order {order.status.lower()} ({order.buyer_name})"
                    + (f", received {order.received_qty_q}q" if order.received_qty_q is not None else "")
                ),
                lot_id=item.lot_id,
                consignment_id=con.consignment_id,
            )
    return order


def create_consignment_settlement(
    state_mgr: ShelfZeroStateManager,
    req: SettlementCreateRequest,
    actor_id: str,
    actor_role: ProductRole,
) -> SettlementRecord:
    try:
        settlement = ws.create_settlement(
            consignment_id=req.consignment_id,
            order_id=req.order_id,
            transport_fee_inr=req.transport_fee_inr,
            storage_fee_inr=req.storage_fee_inr,
            handling_fee_inr=req.handling_fee_inr,
            aggregator_commission_pct=req.aggregator_commission_pct,
            other_deductions_inr=req.other_deductions_inr,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    for sh in settlement.farmer_shares:
        if sh.lot_id in state_mgr.lots:
            lot = state_mgr.lots[sh.lot_id]
            inv_lot = inv.get_inventory_lot(sh.lot_id)
            rem_active = (
                (inv_lot.available_qty_q + inv_lot.reserved_qty_q + inv_lot.allocated_qty_q + inv_lot.dispatched_qty_q)
                if inv_lot
                else 0.0
            )
            if rem_active <= 1e-6:
                lot.status = "SETTLEMENT_PENDING"
                all_lot_shares = [
                    s_sh.net_due_inr
                    for st_rec in ws.list_settlements(farmer_id=lot.farmer_id)
                    for s_sh in st_rec.farmer_shares
                    if s_sh.lot_id == sh.lot_id
                ]
                lot.shelfzero_net_inr = round(sum(all_lot_shares) if all_lot_shares else sh.net_due_inr, 2)
            _persist_lot(lot)
        _record_lot_and_workflow_event(
            state_mgr,
            entity_type="settlement",
            entity_id=settlement.settlement_id,
            event_type="SETTLEMENT_CREATED",
            actor_id=actor_id,
            actor_role=actor_role,
            details=f"Settlement prepared: gross ₹{sh.gross_share_inr:.0f}, deductions ₹{sh.deductions_inr:.0f}, net due ₹{sh.net_due_inr:.0f}",
            lot_id=sh.lot_id,
            consignment_id=settlement.consignment_id,
        )
    return settlement


def add_settlement_payment(
    state_mgr: ShelfZeroStateManager,
    settlement_id: str,
    req: SettlementPaymentCreateRequest,
    actor_id: str,
    actor_role: ProductRole,
) -> SettlementRecord:
    try:
        settlement = ws.record_settlement_payment(
            settlement_id=settlement_id,
            amount_inr=req.amount_inr,
            method=req.method,
            reference=req.reference,
            recorded_by=f"{actor_role}:{actor_id}",
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    for sh in settlement.farmer_shares:
        if sh.lot_id in state_mgr.lots:
            lot = state_mgr.lots[sh.lot_id]
            inv_lot = inv.get_inventory_lot(sh.lot_id)
            rem_active = (
                (inv_lot.available_qty_q + inv_lot.reserved_qty_q + inv_lot.allocated_qty_q + inv_lot.dispatched_qty_q)
                if inv_lot
                else 0.0
            )
            if rem_active <= 1e-6:
                lot.status = settlement.status
            _persist_lot(lot)
        _record_lot_and_workflow_event(
            state_mgr,
            entity_type="settlement",
            entity_id=settlement.settlement_id,
            event_type=f"PAYMENT_{settlement.status}",
            actor_id=actor_id,
            actor_role=actor_role,
            details=f"Recorded ₹{req.amount_inr:.0f} via {req.method} (status: {settlement.status})",
            lot_id=sh.lot_id,
            consignment_id=settlement.consignment_id,
        )
    return settlement


# ---------------------------------------------------------------------------
# Storage Workflows
# ---------------------------------------------------------------------------

def request_storage_booking(
    state_mgr: ShelfZeroStateManager,
    req: StorageBookingCreateRequest,
    actor_id: str,
    actor_role: ProductRole,
    farmer_ctx_id: Optional[str] = None,
) -> StorageBookingRecord:
    if req.lot_id not in state_mgr.lots:
        raise HTTPException(status_code=404, detail=f"Lot '{req.lot_id}' not found")
    lot = state_mgr.lots[req.lot_id]
    if actor_role == "farmer" and farmer_ctx_id and lot.farmer_id != farmer_ctx_id:
        raise HTTPException(status_code=403, detail="You can only request storage for your own crop.")

    chamber = state_mgr._find_chamber(req.chamber_id)
    if not chamber:
        raise HTTPException(status_code=404, detail=f"Chamber '{req.chamber_id}' not found")
    hub = next((h for h in state_mgr.hubs if any(c.chamber_id == req.chamber_id for c in h.chambers)), None)
    if not hub:
        raise HTTPException(status_code=404, detail="Parent storage hub not found")

    qty = req.requested_qty_q if req.requested_qty_q is not None else lot.quantity_q
    if qty <= 0 or qty > lot.quantity_q + 1e-6:
        raise HTTPException(status_code=400, detail=f"Requested quantity ({qty}q) must be between 0.1q and {lot.quantity_q}q.")
    tier_tariffs = {"ambient": 0.0, "zecc": 5.0, "evaporative": 8.5, "solar": 18.0, "cold": 36.0, "reefer": 32.0}
    daily_tier = tier_tariffs.get(chamber.storage_tier, 8.5)
    with inv._TX_LOCK:
        # Crop compatibility & hub setting checks executed atomically inside _TX_LOCK
        setting = state_mgr.storage_crop_settings.get((hub.hub_id, lot.crop))
        if setting is not None and not setting.accepted:
            raise HTTPException(status_code=409, detail=f"{hub.name} is currently not accepting {lot.crop}.")
        compat_issue = state_mgr.check_crop_chamber_compatibility_issue(lot.crop, chamber)
        if compat_issue:
            raise HTTPException(status_code=409, detail=compat_issue)
        if setting is not None:
            unit_days = 7 if setting.price_unit == "week" else 30
            tariff = round(float(setting.price_inr_per_q) / unit_days, 4)
        else:
            tariff = daily_tier
        inv.ensure_inventory_lot(
            lot_id=lot.lot_id,
            farmer_id=lot.farmer_id,
            crop=lot.crop,
            grade=lot.grade,
            quantity_q=lot.quantity_q,
            location=lot.location.node_id,
            status=lot.status,
        )
        bkg_id = ws._uid("BKG")
        try:
            inv.reserve_inventory_resource(
                lot_id=lot.lot_id,
                resource_type="storage_chamber",
                resource_id=chamber.chamber_id,
                quantity_q=qty,
                requester_id=actor_id,
                requester_role=actor_role,
                status="REQUESTED",
                external_ref_id=bkg_id,
                resource_capacity_q=chamber.capacity_q,
                resource_occupied_q=chamber.occupied_q,
                reason=f"Storage requested ({qty}q in {chamber.name})",
            )
            try:
                bkg = ws.create_storage_booking(
                    lot_id=lot.lot_id,
                    consignment_id=req.consignment_id,
                    farmer_id=lot.farmer_id,
                    farmer_name=lot.farmer_name,
                    hub_id=hub.hub_id,
                    chamber_id=chamber.chamber_id,
                    crop=lot.crop,
                    requested_qty_q=qty,
                    chamber_capacity_q=chamber.capacity_q,
                    chamber_occupied_q=chamber.occupied_q,
                    duration_days=req.duration_days,
                    tariff_inr_q_day=tariff,
                    booking_id=bkg_id,
                )
            except Exception:
                inv.transition_reservation(
                    external_ref_id=bkg_id,
                    resource_type="storage_chamber",
                    new_status="CANCELLED",
                    actor_id=actor_id,
                    actor_role=actor_role,
                    reason="Rollback failed storage booking creation",
                )
                raise
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc

        lot.status = "STORAGE_REQUESTED"
        _persist_lot(lot)
        state_mgr._refresh_chamber_diagnostics()
    _record_lot_and_workflow_event(
        state_mgr,
        entity_type="storage_booking",
        entity_id=bkg.booking_id,
        event_type="STORAGE_REQUESTED",
        actor_id=actor_id,
        actor_role=actor_role,
        details=f"Storage requested: {bkg.requested_qty_q}q in {chamber.name} for {bkg.duration_days} days",
        lot_id=lot.lot_id,
        consignment_id=bkg.consignment_id,
    )
    return bkg


def act_on_storage_booking(
    state_mgr: ShelfZeroStateManager,
    booking_id: str,
    req: StorageBookingUpdateRequest,
    actor_id: str,
    actor_role: ProductRole,
) -> StorageBookingRecord:
    cur_bkg = ws.get_storage_booking(booking_id)
    if not cur_bkg:
        raise HTTPException(status_code=404, detail=f"Storage booking '{booking_id}' not found")

    target_chamber_id = req.chamber_id
    target_hub_id: Optional[str] = None
    target_ch = None

    with inv._TX_LOCK:
        if target_chamber_id and target_chamber_id != cur_bkg.chamber_id:
            target_ch = state_mgr._find_chamber(target_chamber_id)
            if not target_ch:
                raise HTTPException(status_code=404, detail=f"Chamber '{target_chamber_id}' not found")
            hub = next((h for h in state_mgr.hubs if any(c.chamber_id == target_chamber_id for c in h.chambers)), None)
            target_hub_id = hub.hub_id if hub else None
            if hub is not None:
                setting = state_mgr.storage_crop_settings.get((hub.hub_id, cur_bkg.crop))
                if setting is not None and not setting.accepted:
                    raise HTTPException(status_code=409, detail=f"{hub.name} is currently not accepting {cur_bkg.crop}.")
            compat_issue = state_mgr.check_crop_chamber_compatibility_issue(cur_bkg.crop, target_ch)
            if compat_issue:
                raise HTTPException(status_code=409, detail=compat_issue)
        elif req.status in ("APPROVED", "RECEIVED_IN_STORAGE"):
            existing_ch = state_mgr._find_chamber(cur_bkg.chamber_id)
            if existing_ch is not None:
                compat_issue = state_mgr.check_crop_chamber_compatibility_issue(cur_bkg.crop, existing_ch)
                if compat_issue:
                    raise HTTPException(status_code=409, detail=compat_issue)
        if target_ch is not None:
            try:
                inv.reassign_storage_reservation_chamber(
                    external_ref_id=booking_id,
                    new_chamber_id=target_ch.chamber_id,
                    new_capacity_q=target_ch.capacity_q,
                    new_occupied_q=target_ch.occupied_q,
                )
            except ValueError as exc:
                raise HTTPException(status_code=409, detail=str(exc)) from exc

        try:
            bkg = ws.update_storage_booking(
                booking_id=booking_id,
                status=req.status,
                chamber_id=target_chamber_id,
                hub_id=target_hub_id,
                received_qty_q=req.received_qty_q,
                released_qty_q=req.released_qty_q,
                reason=req.reason,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            status_code = 409 if "Cannot transition" in str(exc) else 400
            raise HTTPException(status_code=status_code, detail=str(exc)) from exc

        res_status_map: Dict[str, Any] = {
            "APPROVED": "APPROVED",
            "RECEIVED_IN_STORAGE": "ACTIVE",
            "RELEASE_REQUESTED": "ACTIVE",
            "RELEASED": "COMPLETED",
            "REJECTED": "REJECTED",
            "CANCELLED": "CANCELLED",
        }
        if bkg.status in res_status_map:
            try:
                inv.transition_reservation(
                    external_ref_id=bkg.booking_id,
                    resource_type="storage_chamber",
                    new_status=res_status_map[bkg.status],
                    actor_id=actor_id,
                    actor_role=actor_role,
                    reason=req.reason or f"Storage booking {bkg.status}",
                )
            except ValueError as exc:
                raise HTTPException(status_code=409, detail=str(exc)) from exc

        lot = state_mgr.lots.get(bkg.lot_id)
        if lot:
            if bkg.status == "APPROVED":
                lot.status = "STORAGE_APPROVED"
            elif bkg.status == "RECEIVED_IN_STORAGE":
                try:
                    state_mgr.book_storage_slot(
                        bkg.lot_id,
                        bkg.chamber_id,
                        enforce_compatibility=True,
                        qty_q=bkg.received_qty_q or bkg.requested_qty_q,
                    )
                except ValueError as exc:
                    raise HTTPException(status_code=409, detail=str(exc)) from exc
                lot.status = "IN_STORAGE"
            elif bkg.status == "RELEASE_REQUESTED":
                lot.status = "RELEASE_REQUESTED"
            elif bkg.status == "RELEASED":
                state_mgr.release_storage_slot(bkg.lot_id, bkg.chamber_id, bkg.released_qty_q or bkg.requested_qty_q)
                lot.status = "READY_FOR_DISPATCH"
            elif bkg.status in ("REJECTED", "CANCELLED"):
                lot.status = "HARVESTED"
            _persist_lot(lot)
        state_mgr._refresh_chamber_diagnostics()

    _record_lot_and_workflow_event(
        state_mgr,
        entity_type="storage_booking",
        entity_id=bkg.booking_id,
        event_type=f"STORAGE_{bkg.status}",
        actor_id=actor_id,
        actor_role=actor_role,
        details=f"Storage {bkg.status.lower().replace('_', ' ')} at {bkg.chamber_id}" + (f" — {bkg.reason}" if bkg.reason else ""),
        lot_id=bkg.lot_id,
        consignment_id=bkg.consignment_id,
    )
    return bkg


# ---------------------------------------------------------------------------
# Transport Workflows
# ---------------------------------------------------------------------------

def _resolve_trip_lot_qty_map(
    state_mgr: ShelfZeroStateManager,
    lot_ids: List[str],
    consignment_id: Optional[str],
) -> Dict[str, float]:
    """Return authoritative per-lot dispatch quantities from consignment items or open inventory."""
    con_items: Dict[str, float] = {}
    if consignment_id:
        con = ws.get_consignment(consignment_id)
        if con:
            for item in con.items:
                con_items[item.lot_id] = con_items.get(item.lot_id, 0.0) + float(item.allocated_qty_q)
    qty_map: Dict[str, float] = {}
    for lid in lot_ids:
        if lid in con_items and con_items[lid] > 0:
            qty_map[lid] = round(con_items[lid], 2)
        elif lid in state_mgr.lots:
            inv_lot = inv.get_inventory_lot(lid)
            if inv_lot is not None:
                eff = inv_lot.allocated_qty_q if inv_lot.allocated_qty_q > 0 else (
                    inv_lot.available_qty_q + inv_lot.reserved_qty_q + inv_lot.allocated_qty_q
                )
                qty_map[lid] = round(eff if eff > 0 else float(inv_lot.dispatched_qty_q or state_mgr.lots[lid].quantity_q), 2)
            else:
                qty_map[lid] = round(state_mgr.lots[lid].quantity_q, 2)
    return qty_map


def assign_transport_trip(
    state_mgr: ShelfZeroStateManager,
    req: TransportTripCreateRequest,
    actor_id: str,
    actor_role: ProductRole,
    actor_org_id: Optional[str] = None,
) -> TransportTripRecord:
    with inv._TX_LOCK:
        vehicles = ws.list_vehicles()
        veh = next((v for v in vehicles if v.vehicle_id == req.vehicle_id), None)
        if not veh:
            raise HTTPException(status_code=404, detail=f"Vehicle '{req.vehicle_id}' not found")
        if actor_role == "transport" and actor_org_id and veh.owner_id != actor_org_id:
            raise HTTPException(
                status_code=403,
                detail=f"Transporter '{actor_org_id}' is not authorized to dispatch vehicle '{veh.vehicle_id}'.",
            )
        if not veh.available:
            raise HTTPException(status_code=409, detail=f"{veh.name} is already on another trip.")
        if not req.lot_ids:
            raise HTTPException(status_code=400, detail="Select at least one crop lot for the trip.")

        for lid in req.lot_ids:
            if lid not in state_mgr.lots:
                raise HTTPException(status_code=404, detail=f"Lot '{lid}' not found")
        lot_qty_map = _resolve_trip_lot_qty_map(state_mgr, req.lot_ids, req.consignment_id)
        total_qty = round(sum(lot_qty_map.get(lid, state_mgr.lots[lid].quantity_q) for lid in req.lot_ids), 2)

        if total_qty > veh.capacity_q + 1e-6:
            raise HTTPException(
                status_code=409,
                detail=f"Load ({total_qty:.1f}q) exceeds {veh.name} capacity ({veh.capacity_q:.1f}q).",
            )

        # Check if any lot already has an active trip
        active_trips = [t for t in ws.list_trips() if t.status not in ("DELIVERED", "CANCELLED", "RETURNED")]
        for lid in req.lot_ids:
            if any(lid in t.lot_ids for t in active_trips):
                raise HTTPException(status_code=409, detail=f"Lot {lid} already has an active transport assignment.")

        freight = req.freight_total_inr if req.freight_total_inr > 0 else round(total_qty * 200.0, 2)
        trip = ws.create_trip(
            vehicle_id=veh.vehicle_id,
            driver_name=veh.driver_name,
            consignment_id=req.consignment_id,
            lot_ids=req.lot_ids,
            origin_id=req.origin_id,
            destination_id=req.destination_id,
            total_qty_q=total_qty,
            freight_total_inr=freight,
            eta_ts=req.eta_ts,
            owner_id=veh.owner_id,
        )

        for lid in req.lot_ids:
            lot = state_mgr.lots[lid]
            lot_trip_qty = lot_qty_map.get(lid, lot.quantity_q)
            inv_lot = inv.ensure_inventory_lot(
                lot_id=lot.lot_id,
                farmer_id=lot.farmer_id,
                crop=lot.crop,
                grade=lot.grade,
                quantity_q=lot.quantity_q,
                location=lot.location.node_id,
                status=lot.status,
            )
            try:
                inv.reserve_inventory_resource(
                    lot_id=lid,
                    resource_type="transport_trip",
                    resource_id=trip.trip_id,
                    quantity_q=lot_trip_qty,
                    requester_id=actor_org_id or actor_id,
                    requester_role=actor_role,
                    status="CONFIRMED",
                    external_ref_id=f"{trip.trip_id}:{lid}",
                    reason=f"Assigned {lot_trip_qty}q to dispatch trip {trip.trip_id}",
                )
            except ValueError as exc:
                for held in inv.list_reservations(resource_type="transport_trip", resource_id=trip.trip_id, active_only=True):
                    inv.transition_reservation(
                        reservation_id=held.reservation_id,
                        new_status="CANCELLED",
                        actor_id=actor_id,
                        actor_role=actor_role,
                        reason=str(exc),
                    )
                ws.update_trip(trip.trip_id, status="CANCELLED", proof_note=str(exc))
                raise HTTPException(status_code=409, detail=str(exc)) from exc
            if inv_lot.available_qty_q <= 1e-6:
                lot.status = "TRANSPORT_ASSIGNED"
            lot.destination_id = req.destination_id
            _persist_lot(lot)
            _record_lot_and_workflow_event(
                state_mgr,
                entity_type="transport_trip",
                entity_id=trip.trip_id,
                event_type="TRANSPORT_ASSIGNED",
                actor_id=actor_id,
                actor_role=actor_role,
                details=f"Assigned {veh.name} for {lot_trip_qty}q (driver: {veh.driver_name}) to {req.destination_id} (₹{trip.freight_per_q_inr:.0f}/q)",
                lot_id=lid,
                consignment_id=req.consignment_id,
            )
        return trip


def update_transport_trip_status(
    state_mgr: ShelfZeroStateManager,
    trip_id: str,
    req: TransportTripUpdateRequest,
    actor_id: str,
    actor_role: ProductRole,
    actor_org_id: Optional[str] = None,
) -> TransportTripRecord:
    cur = ws.get_trip(trip_id)
    if not cur:
        raise HTTPException(status_code=404, detail=f"Trip '{trip_id}' not found")
    if actor_role == "transport" and actor_org_id and cur.owner_id != actor_org_id:
        raise HTTPException(
            status_code=403,
            detail=f"Transporter '{actor_org_id}' is not authorized to update trip '{trip_id}'.",
        )
    if req.status != cur.status and req.status not in TRIP_TRANSITIONS.get(cur.status, set()):
        raise HTTPException(
            status_code=409,
            detail=f"Cannot move trip from {cur.status} directly to {req.status}.",
        )
    if req.received_qty_q is not None and not 0 <= req.received_qty_q <= cur.total_qty_q + 1e-6:
        raise HTTPException(status_code=400, detail=f"Received quantity must be between 0q and {cur.total_qty_q}q.")

    try:
        trip = ws.update_trip(
            trip_id=trip_id,
            status=req.status,
            eta_ts=req.eta_ts,
            delay_reason=req.delay_reason,
            receiver_name=req.receiver_name,
            received_qty_q=req.received_qty_q,
            discrepancy_notes=req.discrepancy_notes,
            proof_note=req.proof_note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if trip.consignment_id:
        if trip.status == "IN_TRANSIT":
            ws.update_consignment_status(trip.consignment_id, "IN_TRANSIT")
        elif trip.status == "DELIVERED":
            ws.update_consignment_status(trip.consignment_id, "DELIVERED")

    lot_qty_map = _resolve_trip_lot_qty_map(state_mgr, trip.lot_ids, trip.consignment_id)
    total_trip_q = trip.total_qty_q or 1.0
    delivery_ratio = (
        float(trip.received_qty_q) / total_trip_q
        if trip.status == "DELIVERED" and trip.received_qty_q is not None
        else 1.0
    )

    if trip.status in ("PICKED_UP", "IN_TRANSIT", "ARRIVED") and trip.consignment_id:
        for sb in ws.list_storage_bookings():
            if sb.consignment_id == trip.consignment_id and sb.status in ("APPROVED", "RECEIVED_IN_STORAGE", "RELEASE_REQUESTED"):
                ws.update_storage_booking(
                    booking_id=sb.booking_id,
                    status="RELEASED",
                    released_qty_q=sb.received_qty_q or sb.requested_qty_q,
                    reason=f"Released onto trip {trip.trip_id}",
                )
                inv.transition_reservation(
                    external_ref_id=sb.booking_id,
                    resource_type="storage_chamber",
                    new_status="COMPLETED",
                    actor_id=actor_id,
                    actor_role=actor_role,
                    reason=f"Released onto trip {trip.trip_id}",
                )
                state_mgr.release_storage_slot(sb.lot_id, sb.chamber_id, sb.received_qty_q or sb.requested_qty_q)
                _record_lot_and_workflow_event(
                    state_mgr,
                    entity_type="storage_booking",
                    entity_id=sb.booking_id,
                    event_type="STORAGE_RELEASED",
                    actor_id=actor_id,
                    actor_role=actor_role,
                    details=f"Released {sb.received_qty_q or sb.requested_qty_q}q from {sb.chamber_id} for trip {trip.trip_id}",
                    lot_id=sb.lot_id,
                    consignment_id=trip.consignment_id,
                )

    for lid in trip.lot_ids:
        lot = state_mgr.lots.get(lid)
        lot_trip_qty = lot_qty_map.get(lid, lot.quantity_q if lot else trip.total_qty_q)
        if lot:
            updated_inv = None
            # The lot's own hold says whether it was really picked up (a DELAYED trip may be before or after pickup).
            hold = next(iter(inv.list_reservations(external_ref_id=f"{trip.trip_id}:{lid}", resource_type="transport_trip")), None)
            on_board = hold.status == "ACTIVE" if hold else cur.status in ("PICKED_UP", "IN_TRANSIT", "ARRIVED")
            if trip.status in ("PICKED_UP", "IN_TRANSIT", "ARRIVED") and not on_board and cur.status != trip.status:
                inv.transition_reservation(
                    external_ref_id=f"{trip.trip_id}:{lid}",
                    resource_type="transport_trip",
                    new_status="ACTIVE",
                    actor_id=actor_id,
                    actor_role=actor_role,
                )
                updated_inv = inv.record_dispatch_and_delivery(
                    lot_id=lid,
                    phase="DISPATCHED",
                    qty_q=lot_trip_qty,
                    actor_id=actor_id,
                    actor_role=actor_role,
                    location=trip.origin_id,
                    reason=f"Dispatched {lot_trip_qty}q on {trip.trip_id}",
                )
            elif trip.status == "DELIVERED" and cur.status != "DELIVERED":
                inv.transition_reservation(
                    external_ref_id=f"{trip.trip_id}:{lid}",
                    resource_type="transport_trip",
                    new_status="COMPLETED",
                    actor_id=actor_id,
                    actor_role=actor_role,
                )
                updated_inv = inv.record_dispatch_and_delivery(
                    lot_id=lid,
                    phase="DELIVERED",
                    qty_q=lot_trip_qty,
                    actor_id=actor_id,
                    actor_role=actor_role,
                    location=trip.destination_id,
                    received_qty_q=round(lot_trip_qty * delivery_ratio, 2),
                    reason=f"Delivered {round(lot_trip_qty * delivery_ratio, 2)}q to {trip.receiver_name or trip.destination_id}",
                )
            elif trip.status in ("CANCELLED", "RETURNED") and cur.status not in ("CANCELLED", "RETURNED"):
                inv.transition_reservation(
                    external_ref_id=f"{trip.trip_id}:{lid}",
                    resource_type="transport_trip",
                    new_status="CANCELLED",
                    actor_id=actor_id,
                    actor_role=actor_role,
                )
                if on_board:
                    updated_inv = inv.record_dispatch_and_delivery(
                        lot_id=lid,
                        phase="RETURNED",
                        qty_q=lot_trip_qty,
                        actor_id=actor_id,
                        actor_role=actor_role,
                        location=trip.origin_id,
                        reason=f"Trip {trip.trip_id} {trip.status.lower()}",
                    )
            inv_now = updated_inv or inv.get_inventory_lot(lid)
            rem_unsettled = (
                inv_now.available_qty_q + inv_now.reserved_qty_q + inv_now.allocated_qty_q + inv_now.dispatched_qty_q
                if inv_now
                else 0.0
            )
            if trip.status in ("PICKED_UP", "IN_TRANSIT", "ARRIVED"):
                if rem_unsettled - (inv_now.dispatched_qty_q if inv_now else 0.0) <= 1e-6:
                    lot.status = "IN_TRANSIT"
            elif trip.status == "DELIVERED":
                lot.status = "DELIVERED" if rem_unsettled <= 1e-6 else "AT_HUB"
            elif trip.status == "DELAYED":
                lot.status = "DELAYED"
            elif trip.status in ("CANCELLED", "RETURNED"):
                lot.status = "AT_HUB" if inv_now and inv_now.available_qty_q > 0 else "READY_FOR_DISPATCH"
            _persist_lot(lot)

        detail_msg = f"Trip {trip.trip_id}: {trip.status.lower().replace('_', ' ')}"
        if trip.status == "DELIVERED":
            detail_msg += f" — received {trip.received_qty_q}q by {trip.receiver_name or 'buyer'}"
            if trip.discrepancy_qty_q > 0:
                detail_msg += f" (shortage/damage: {trip.discrepancy_qty_q}q)"
        elif trip.delay_reason:
            detail_msg += f" — {trip.delay_reason}"

        _record_lot_and_workflow_event(
            state_mgr,
            entity_type="transport_trip",
            entity_id=trip.trip_id,
            event_type=f"TRIP_{trip.status}",
            actor_id=actor_id,
            actor_role=actor_role,
            details=detail_msg,
            lot_id=lid,
            consignment_id=trip.consignment_id,
        )

    # Raise operator incident automatically if delivery discrepancy occurred
    if trip.status == "DELIVERED" and trip.discrepancy_qty_q > 0:
        ws.create_incident(
            crisis_type="delivery_discrepancy",
            severity="HIGH",
            target_id=trip.trip_id,
            affected_lot_ids=trip.lot_ids,
            consignment_id=trip.consignment_id,
            trip_id=trip.trip_id,
            title=f"Delivery discrepancy on {trip.trip_id} ({trip.discrepancy_qty_q}q short)",
            summary=trip.discrepancy_notes or f"Dispatched {trip.total_qty_q}q, received {trip.received_qty_q}q.",
            source="TRIP_DELIVERY_DISCREPANCY",
            entity_kind="trip",
            status_reason=f"Delivered trip {trip.trip_id} logged {trip.discrepancy_qty_q}q quantity discrepancy.",
        )

    return trip


# ---------------------------------------------------------------------------
# Operator Overview, Action Queue & Incidents (SZ-14 Separation & Lifecycle)
# ---------------------------------------------------------------------------

OPERATOR_SIGNAL_DEFINITIONS: Dict[str, str] = {
    "freshness_risk_alert": "Biological Q10 shelf-life alert on a specific batch (RED urgency or AMBER watch) derived from ambient/storage conditions vs transit time. Remains a crop risk signal until escalated or broken.",
    "weather_warning": "Corridor meteorological warning (heat spike, heavy rainfall, high wind, or high-RH cooling degradation) mapped to active farms, storage hubs, or transit corridors.",
    "operational_incident": "Tracked disruption or exception record (sensor fault, compressor breakdown, highway jam, delivery discrepancy, buyer dispute, or escalated lot) requiring operator triage.",
    "active_intervention": "Operational incident currently assigned/in-progress (TASK_ASSIGNED / IN_PROGRESS) or an active approved surplus rescue diversion.",
    "resolved_incident": "Operational incident closed after verified recovery, repair, or settlement adjustment with recorded resolution outcome.",
}


def get_operator_action_queue(state_mgr: ShelfZeroStateManager) -> List[Dict[str, Any]]:
    queue: List[Dict[str, Any]] = []
    incidents = ws.list_incidents()
    open_inc_by_lot: Dict[str, str] = {}
    open_inc_by_trip: Dict[str, str] = {}
    for inc in incidents:
        if inc.status == "RESOLVED":
            continue
        for lid in inc.affected_lot_ids:
            open_inc_by_lot.setdefault(lid, inc.incident_id)
        if inc.trip_id:
            open_inc_by_trip.setdefault(inc.trip_id, inc.incident_id)
        if inc.target_id.startswith("LOT-"):
            open_inc_by_lot.setdefault(inc.target_id, inc.incident_id)
        elif inc.target_id.startswith("TRP-"):
            open_inc_by_trip.setdefault(inc.target_id, inc.incident_id)

    for cr in ws.list_collection_requests():
        if cr.status == "REQUESTED":
            queue.append({
                "id": cr.request_id,
                "category": "COLLECTION",
                "severity": "MEDIUM",
                "title": f"Collection pending: {cr.farmer_name} ({cr.requested_qty_q}q {cr.crop})",
                "target_role": "aggregator",
                "lot_id": cr.lot_id,
                "linked_incident_id": open_inc_by_lot.get(cr.lot_id),
                "created_at": cr.created_at,
            })
    for b in ws.list_storage_bookings():
        if b.status == "REQUESTED":
            queue.append({
                "id": b.booking_id,
                "category": "STORAGE",
                "severity": "MEDIUM",
                "title": f"Storage booking awaiting approval: {b.farmer_name} ({b.requested_qty_q}q in {b.chamber_id})",
                "target_role": "storage",
                "lot_id": b.lot_id,
                "linked_incident_id": open_inc_by_lot.get(b.lot_id),
                "created_at": b.created_at,
            })
    for t in ws.list_trips():
        if t.status in ("DELAYED", "FAILED_DELIVERY") or (t.status == "DELIVERED" and t.discrepancy_qty_q > 0):
            queue.append({
                "id": t.trip_id,
                "category": "TRANSPORT",
                "severity": "HIGH",
                "title": f"Trip {t.status.lower()}: {t.trip_id} ({t.driver_name})",
                "target_role": "transport",
                "lot_id": t.lot_ids[0] if t.lot_ids else None,
                "linked_incident_id": open_inc_by_trip.get(t.trip_id),
                "created_at": t.updated_at,
            })
    for s in ws.list_settlements():
        if s.status != "PAID":
            queue.append({
                "id": s.settlement_id,
                "category": "SETTLEMENT",
                "severity": "MEDIUM",
                "title": f"Settlement {s.status.lower()}: {s.buyer_name} (₹{max(0.0, s.net_distributable_inr - s.paid_amount_inr):.0f} due)",
                "target_role": "aggregator",
                "lot_id": s.farmer_shares[0].lot_id if s.farmer_shares else None,
                "created_at": s.updated_at,
            })
    for inc in incidents:
        if inc.status != "RESOLVED":
            queue.append({
                "id": inc.incident_id,
                "category": "INCIDENT",
                "severity": inc.severity,
                "title": inc.title,
                "target_role": inc.assigned_role or "operator",
                "lot_id": inc.affected_lot_ids[0] if inc.affected_lot_ids else None,
                "linked_incident_id": inc.incident_id,
                "source": inc.source,
                "status_reason": inc.status_reason,
                "created_at": inc.created_at,
            })
    for lot in state_mgr.lots.values():
        if lot.risk_status == "RED":
            queue.append({
                "id": lot.lot_id,
                "category": "SPOILAGE_RISK",
                "severity": "HIGH",
                "title": f"Urgent freshness risk: {lot.farmer_name} ({lot.quantity_q}q {lot.crop}, {lot.effective_rsl_hours:.0f}h left)",
                "target_role": "operator",
                "lot_id": lot.lot_id,
                "linked_incident_id": open_inc_by_lot.get(lot.lot_id),
                "created_at": lot.harvest_ts,
            })
    return queue


def get_operator_overview(state_mgr: ShelfZeroStateManager) -> Dict[str, Any]:
    from engines.weather_intelligence import evaluate_corridor_weather_warnings

    collections = ws.list_collection_requests()
    consignments = ws.list_consignments()
    orders = ws.list_buyer_orders()
    demands = ws.list_buyer_demands()
    bookings = ws.list_storage_bookings()
    fbk_storage = [b for b in state_mgr.farmer_bookings.values() if b.type == "storage"]
    vehicles = ws.list_vehicles()
    trips = ws.list_trips()
    shared_trips = state_mgr.get_shared_trips()
    listings = state_mgr.get_listings()
    settlements = ws.list_settlements()
    incidents = ws.list_incidents()
    rescue_ops = ws.list_rescue_operations()
    queue = get_operator_action_queue(state_mgr)

    weather_report = evaluate_corridor_weather_warnings(state_mgr)
    weather_warnings_list = weather_report.get("warnings", [])

    total_cap = sum(c.capacity_q for h in state_mgr.hubs for c in h.chambers) or 1.0
    total_occ = sum(c.occupied_q + getattr(c, "reserved_q", 0.0) for h in state_mgr.hubs for c in h.chambers)

    open_incidents_list = [i for i in incidents if i.status != "RESOLVED"]
    active_interventions_cnt = (
        sum(1 for i in open_incidents_list if i.status in ("TASK_ASSIGNED", "IN_PROGRESS"))
        + sum(1 for r in rescue_ops if r.status in ("APPROVED", "IN_TRANSIT"))
    )
    resolved_incidents_cnt = sum(1 for i in incidents if i.status == "RESOLVED")
    red_risk_lots = [l for l in state_mgr.lots.values() if l.risk_status == "RED"]
    amber_watch_lots = [l for l in state_mgr.lots.values() if l.risk_status == "AMBER"]

    return {
        "counts": {
            "active_lots": len(state_mgr.lots),
            "pending_collections": sum(1 for c in collections if c.status == "REQUESTED") + sum(1 for l in listings if l.status == "LISTED"),
            "active_consignments": sum(1 for c in consignments if c.status not in ("SETTLED", "CANCELLED")),
            "pending_storage_bookings": sum(1 for b in bookings if b.status == "REQUESTED") + sum(1 for b in fbk_storage if b.status == "REQUESTED"),
            "available_vehicles": sum(1 for v in vehicles if v.available),
            "active_trips": sum(1 for t in trips if t.status not in ("DELIVERED", "CANCELLED", "RETURNED")) + len(shared_trips),
            "open_incidents": len(open_incidents_list),
            "active_interventions": active_interventions_cnt,
            "resolved_incidents": resolved_incidents_cnt,
            "freshness_risk_alerts": len(red_risk_lots),
            "freshness_watch_lots": len(amber_watch_lots),
            "weather_warnings": len(weather_warnings_list),
            "pending_settlements_inr": round(sum(max(0.0, s.net_distributable_inr - s.paid_amount_inr) for s in settlements), 2),
            "storage_utilization_pct": round((total_occ / total_cap) * 100, 1),
            "open_buyer_demands": sum(1 for d in demands if d.status == "OPEN"),
            "active_listings": sum(1 for l in listings if l.status != "REJECTED"),
        },
        "definitions": OPERATOR_SIGNAL_DEFINITIONS,
        "weather_warnings": weather_warnings_list[:20],
        "action_queue": queue,
        "collections": [c.model_dump() for c in collections],
        "consignments": [c.model_dump() for c in consignments],
        "buyer_orders": [o.model_dump() for o in orders],
        "buyer_demands": [d.model_dump() for d in demands],
        "storage_bookings": [b.model_dump() for b in bookings],
        "farmer_bookings": [b.model_dump() for b in state_mgr.farmer_bookings.values()],
        "listings": [l.model_dump() for l in listings],
        "vehicles": [v.model_dump() for v in vehicles],
        "trips": [t.model_dump() for t in trips],
        "shared_trips": [s.model_dump() for s in shared_trips],
        "settlements": [s.model_dump() for s in settlements],
        "incidents": [i.model_dump() for i in incidents],
        "recent_events": [e.model_dump() for e in ws.list_events(limit=60)],
    }


def list_unified_activity(
    state_mgr: ShelfZeroStateManager,
    actor_role: ProductRole,
    actor_id: str,
    org_id: str,
    limit: int = 80,
) -> List[Dict[str, Any]]:
    """Consistent role-isolated cross-platform activity stream."""
    events = ws.list_events(limit=250)
    out: List[Dict[str, Any]] = []
    if actor_role == "farmer":
        owned_lots = {lid for lid, lot in state_mgr.lots.items() if lot.farmer_id == actor_id}
        filtered = [e for e in events if (e.lot_id in owned_lots or e.actor_id == actor_id)]
    elif actor_role == "buyer":
        buyer_orders = {o.order_id for o in ws.list_buyer_orders(buyer_id=org_id)}
        buyer_cons = {o.consignment_id for o in ws.list_buyer_orders(buyer_id=org_id)}
        filtered = [
            e
            for e in events
            if e.actor_id == org_id
            or (e.entity_type == "buyer_order" and e.entity_id in buyer_orders)
            or (e.entity_type == "buyer_demand" and e.actor_id == org_id)
            or (e.consignment_id and e.consignment_id in buyer_cons)
        ]
    elif actor_role == "aggregator":
        agg_listings = {l.listing_id for l in state_mgr.get_listings(aggregator_id=org_id)}
        agg_cons = {c.consignment_id for c in ws.list_consignments() if c.aggregator_id == org_id}
        filtered = [
            e
            for e in events
            if (
                e.actor_id == org_id
                or (e.entity_type == "listing" and e.entity_id in agg_listings)
                or (e.consignment_id and e.consignment_id in agg_cons)
                or e.entity_type in ("collection_request", "buyer_demand", "buyer_order", "settlement")
            )
        ]
    elif actor_role == "storage":
        hub = next((h for h in state_mgr.hubs if h.hub_id == org_id), None)
        ch_ids = {c.chamber_id for c in hub.chambers} if hub else set()
        hub_bkgs = {
            b.booking_id
            for b in state_mgr.farmer_bookings.values()
            if b.type == "storage" and (b.hub_id == org_id or b.provider_id in ch_ids)
        } | {
            sb.booking_id for sb in ws.list_storage_bookings() if sb.hub_id == org_id or sb.chamber_id in ch_ids
        }
        filtered = [e for e in events if e.actor_id == org_id or e.entity_id in hub_bkgs]
    elif actor_role == "transport":
        owner_trips = {t["trip_id"] for t in state_mgr.shared_trips if t.get("owner_id") == org_id}
        owner_disp = {t.trip_id for t in ws.list_trips() if t.owner_id == org_id}
        owner_bkgs = {b.booking_id for b in state_mgr.get_transport_bookings_for_owner(org_id)}
        filtered = [
            e
            for e in events
            if e.actor_id == org_id or e.entity_id in (owner_trips | owner_disp | owner_bkgs)
        ]
    else:
        filtered = events

    for ev in filtered[:limit]:
        out.append(ev.model_dump())
    return out


def escalate_operator_incident(
    state_mgr: ShelfZeroStateManager,
    req: OperatorIncidentCreateRequest,
    actor_id: str,
    actor_role: ProductRole,
) -> OperatorIncidentRecord:
    existing = next(
        (
            i
            for i in ws.list_incidents()
            if i.status != "RESOLVED" and i.target_id == req.target_id and i.crisis_type == req.crisis_type
        ),
        None,
    )
    if existing is not None:
        return existing

    affected = list(req.affected_lot_ids)
    if req.entity_kind == "lot" and req.target_id in state_mgr.lots and req.target_id not in affected:
        affected.append(req.target_id)
    reason = req.status_reason.strip() or f"Escalated by {actor_role} ({actor_id}) for tracked incident resolution."
    inc = ws.create_incident(
        crisis_type=req.crisis_type,
        severity=req.severity,
        target_id=req.target_id,
        affected_lot_ids=affected,
        consignment_id=req.consignment_id,
        trip_id=req.trip_id,
        chamber_id=req.chamber_id,
        title=req.title,
        summary=req.summary,
        source=req.source or "OPERATOR_ESCALATION",
        entity_kind=req.entity_kind or "lot",
        status_reason=reason,
    )
    for lid in affected or [req.target_id]:
        _record_lot_and_workflow_event(
            state_mgr,
            entity_type="incident",
            entity_id=inc.incident_id,
            event_type="INCIDENT_OPENED",
            actor_id=actor_id,
            actor_role=actor_role,
            details=f"Escalated {inc.crisis_type}: {inc.title}",
            lot_id=lid if lid in state_mgr.lots else None,
            consignment_id=inc.consignment_id,
        )
    return inc


def act_on_incident(
    state_mgr: ShelfZeroStateManager,
    incident_id: str,
    req: IncidentActionRequest,
    actor_id: str,
    actor_role: ProductRole,
) -> OperatorIncidentRecord:
    cur = next((i for i in ws.list_incidents() if i.incident_id == incident_id), None)
    if cur is None:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
    if actor_role != "operator":
        if not cur.assigned_role or cur.assigned_role != actor_role:
            raise HTTPException(
                status_code=403,
                detail=f"Role '{actor_role}' is not assigned to incident '{incident_id}' (assigned to '{cur.assigned_role or 'operator'}').",
            )
    if cur.status == "RESOLVED" and req.status != "RESOLVED":
        raise HTTPException(status_code=409, detail=f"Resolved incident '{incident_id}' cannot transition back to {req.status}.")

    status_reason = (req.status_reason or "").strip()
    if not status_reason:
        if req.status == "RESOLVED":
            status_reason = req.outcome or req.assigned_action or f"Resolved by {actor_role} ({actor_id})."
        elif req.status in ("TASK_ASSIGNED", "IN_PROGRESS"):
            status_reason = req.assigned_action or f"Active intervention assigned to {req.assigned_role or cur.assigned_role or actor_role}."

    try:
        inc = ws.update_incident(
            incident_id=incident_id,
            status=req.status,
            assigned_role=req.assigned_role,
            assigned_action=req.assigned_action,
            rescue_tier=req.rescue_tier,
            outcome=req.outcome,
            status_reason=status_reason,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    if req.rescue_tier in (1, 2, 3, 4):
        for lid in inc.affected_lot_ids:
            if lid in state_mgr.lots:
                state_mgr.approve_rescue(lid, req.rescue_tier)

    for lid in inc.affected_lot_ids:
        _record_lot_and_workflow_event(
            state_mgr,
            entity_type="incident",
            entity_id=inc.incident_id,
            event_type=f"INCIDENT_{inc.status}",
            actor_id=actor_id,
            actor_role=actor_role,
            details=f"Rescue/Incident {inc.status.lower()}: {inc.assigned_action or inc.outcome or inc.title}",
            lot_id=lid,
            consignment_id=inc.consignment_id,
        )
    return inc


# ---------------------------------------------------------------------------
# P2 Flagship Orchestration Services (2.1 - 2.6)
# ---------------------------------------------------------------------------

def record_lot_inspection(
    state_mgr: ShelfZeroStateManager,
    lot_id: str,
    req: LotInspectionCreateRequest,
    actor_id: str,
    actor_role: ProductRole,
    farmer_ctx_id: Optional[str] = None,
) -> LotInspectionRecord:
    if lot_id not in state_mgr.lots:
        raise HTTPException(status_code=404, detail=f"Lot '{lot_id}' not found")
    lot = state_mgr.lots[lot_id]
    if actor_role == "farmer" and farmer_ctx_id and lot.farmer_id != farmer_ctx_id:
        raise HTTPException(status_code=403, detail="You may only record inspections for your own lots.")
    src_norm = (req.source or "").strip().lower()
    if any(tok in src_norm for tok in ("vision", "tomato-r3", "tomato_r3", "ml_auto")):
        raise HTTPException(
            status_code=400,
            detail="Automated vision model output cannot independently record or authorize a physical safety inspection.",
        )
    grade = req.grade or lot.grade
    rec = ws.create_lot_inspection(
        lot_id=lot_id,
        inspector_id=actor_id,
        inspector_role=actor_role,
        grade=grade,
        defects=req.defects,
        edible_ok=req.edible_ok,
        processing_ok=req.processing_ok,
        feed_ok=req.feed_ok,
        temp_c=req.temp_c if req.temp_c is not None else lot.temp_c,
        rh_pct=req.rh_pct if req.rh_pct is not None else lot.rh_pct,
        notes=req.notes,
        source=req.source,
        evidence_ref=req.evidence_ref,
    )
    if req.grade and req.grade != lot.grade:
        lot.grade = req.grade
        inv.update_lot_grade(lot_id, req.grade)
        _persist_lot(lot)
    _record_lot_and_workflow_event(
        state_mgr,
        entity_type="inspection",
        entity_id=rec.inspection_id,
        event_type="LOT_INSPECTED",
        actor_id=actor_id,
        actor_role=actor_role,
        details=f"Inspection {rec.inspection_id}: Grade {rec.grade}, edible={rec.edible_ok}, processing={rec.processing_ok}, feed={rec.feed_ok}",
        lot_id=lot_id,
        source=req.source,
    )
    return rec


def confirm_market_match_offer(
    state_mgr: ShelfZeroStateManager,
    lot_id: str,
    demand_id: str,
    quantity_q: Optional[float],
    actor_id: str,
    actor_role: ProductRole,
    farmer_ctx_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Explicit participant confirmation of a matching buyer demand — creates collection/offer only on explicit call."""
    if lot_id not in state_mgr.lots:
        raise HTTPException(status_code=404, detail=f"Lot '{lot_id}' not found")
    lot = state_mgr.lots[lot_id]
    if actor_role == "farmer" and farmer_ctx_id and lot.farmer_id != farmer_ctx_id:
        raise HTTPException(status_code=403, detail="Farmers may only confirm offers on their own lots.")
    dem = ws.get_buyer_demand(demand_id)
    if not dem or dem.status != "OPEN":
        raise HTTPException(status_code=404, detail=f"Open buyer demand '{demand_id}' not found")

    report = evaluate_market_matches(state_mgr, lot_id)
    match = next((m for m in report["matches"] if m.get("demand_id") == demand_id), None)
    if match is None or not match.get("feasible"):
        reason = next((r["reason"] for r in report["rejected_demands"] if r["demand_id"] == demand_id), None)
        raise HTTPException(
            status_code=409,
            detail=reason or (match["delivery_feasibility"] if match else "Lot is incompatible with buyer demand."),
        )

    eff_qty = quantity_q if quantity_q is not None else float(match["matched_qty_q"])
    inv_lot = inv.get_inventory_lot(lot_id)
    avail = float(inv_lot.available_qty_q) if inv_lot else 0.0
    if inv_lot is None:
        raise HTTPException(status_code=409, detail=f"Inventory ledger record for '{lot_id}' is missing; cannot reserve supply.")
    if eff_qty <= 0 or eff_qty > avail + 1e-6:
        raise HTTPException(status_code=409, detail=f"Requested match quantity {eff_qty}q exceeds available {avail}q.")

    if actor_role == "farmer":
        # Farmer creates collection request towards destination & buyer demand
        col = create_collection_req(
            state_mgr,
            CollectionRequestCreate(
                lot_id=lot_id,
                requested_qty_q=eff_qty,
                destination_id=dem.destination_id,
                notes=f"Matched to {dem.buyer_name} ({dem.demand_id})",
            ),
            actor_id=actor_id,
            actor_role=actor_role,
            farmer_ctx_id=farmer_ctx_id,
        )
        return {"action": "COLLECTION_REQUESTED", "demand_id": dem.demand_id, "collection_request": col.model_dump()}

    # A group or the control room may go ahead only with crop the farmer has already promised; otherwise they ask.
    if consent.needs_farmer_yes(lot, actor_role):
        promised = consent.promised_qty(lot_id, None if actor_role == "operator" else {actor_id})
        if eff_qty > promised + 1e-6:
            ask = consent.ask_for_pickup(
                state_mgr,
                lot,
                qty=round(float(eff_qty), 2),
                actor_id=actor_id,
                actor_role=actor_role,
                aggregator_id=actor_id if actor_role == "aggregator" else consent.nearest_group(state_mgr),
                destination_id=dem.destination_id,
                pickup_ts=datetime.now(timezone.utc).isoformat(),
                demand=dem,
            )
            return {"action": "FARMER_ASKED", "demand_id": dem.demand_id, "collection_request": ask.model_dump()}

    # Aggregator/Operator allocates lot into buyer-committed consignment + creates pending offer
    con = create_consignment_from_lots(
        state_mgr,
        ConsignmentCreateRequest(
            allocations=[ConsignmentAllocationInput(lot_id=lot_id, allocated_qty_q=eff_qty)],
            destination_id=dem.destination_id,
            buyer_id=dem.buyer_id,
            target_window=dem.needed_by,
        ),
        actor_id=actor_id,
        actor_role=actor_role,
    )
    order = create_order_for_consignment(
        state_mgr,
        con.consignment_id,
        BuyerOrderCreateRequest(
            buyer_id=dem.buyer_id,
            agreed_rate_inr_q=dem.max_price_inr_q,
            agreed_qty_q=eff_qty,
            delivery_deadline=dem.needed_by,
            terms=f"Matched from buyer demand {dem.demand_id}",
        ),
        actor_id=actor_id,
        actor_role=actor_role,
        actor_name=dem.buyer_name,
    )
    return {
        "action": "CONSIGNMENT_AND_OFFER_CREATED",
        "demand_id": dem.demand_id,
        "consignment": con.model_dump(),
        "buyer_order": order.model_dump(),
    }


_COLLECTIVE_GRADE_RANK: Dict[str, int] = {"A": 3, "B": 2, "C": 1}


def _validate_collective_compatibility(
    state_mgr: ShelfZeroStateManager,
    destination_id: str,
    member_entries: List[tuple[Lot, float]],
    buyer_demand_id: Optional[str] = None,
    buyer_id: Optional[str] = None,
    vehicle_id: Optional[str] = None,
) -> tuple[str, Optional[BuyerDemandRecord]]:
    """
    Enforce documented ShelfZero business rules for voluntary collective pooling:
    - Single crop homogeneity across all member lots
    - Fresh-grade (A/B) vs processing-grade (C) isolation (never pool Grade C with A/B)
    - Destination alignment with destination_id (and linked buyer demand destination)
    - Food-safety edibility and positive remaining shelf life
    - Buyer demand crop, minimum GRADE_RANK, open status, and buyer_id consistency
    - Vehicle existence, availability, and capacity sufficiency when vehicle_id specified
    """
    if not member_entries:
        raise HTTPException(status_code=400, detail="Select at least one lot to form a collective.")

    valid_markets = {m.market_id for m in state_mgr.markets}
    if destination_id not in valid_markets:
        raise HTTPException(status_code=404, detail=f"Destination market '{destination_id}' not found.")

    crops: set[str] = set()
    grades: set[str] = set()
    total_qty = 0.0

    for lot, qty in member_entries:
        if lot.status in ("SOLD", "DELIVERED", "SETTLED", "PAID", "DISPOSED", "RESCUED", "IN_TRANSIT", "DISPATCHED"):
            raise HTTPException(status_code=409, detail=f"Lot {lot.lot_id} has status {lot.status} and cannot join a collective.")
        if float(lot.effective_rsl_hours) <= 0.5:
            raise HTTPException(status_code=409, detail=f"Lot {lot.lot_id} has insufficient remaining shelf life ({lot.effective_rsl_hours:.1f}h) for pooled dispatch.")
        safety = assess_lot_safety_eligibility(lot)
        if not safety["human_edible_eligible"]:
            raise HTTPException(
                status_code=409,
                detail=f"Lot {lot.lot_id} failed edibility eligibility for collective sale: {'; '.join(safety['reasons']) or safety['safety_tier']}",
            )
        if lot.destination_id and lot.destination_id != destination_id:
            raise HTTPException(
                status_code=409,
                detail=f"Destination mismatch: Lot {lot.lot_id} targets {lot.destination_id}, whereas collective targets {destination_id}.",
            )
        inv_lot = inv.get_inventory_lot(lot.lot_id)
        avail_q = float(inv_lot.available_qty_q) if inv_lot else 0.0
        if inv_lot is None:
            raise HTTPException(status_code=409, detail=f"Inventory ledger record missing for lot '{lot.lot_id}'.")
        if qty <= 0 or qty > avail_q + 1e-6:
            raise HTTPException(status_code=409, detail=f"Lot {lot.lot_id} has {avail_q:.2f}q available; cannot allocate {qty:.2f}q.")
        crops.add(lot.crop)
        grades.add(lot.grade)
        total_qty += float(qty)

    if len(crops) > 1:
        raise HTTPException(status_code=409, detail="Collective members must share the same crop type to maintain crop-safe transport & pooled sale.")
    crop = next(iter(crops))

    # Processing-tier Grade C must remain separate from fresh-market Grade A/B lots
    if "C" in grades and any(g in ("A", "B") for g in grades):
        raise HTTPException(
            status_code=409,
            detail="Grade compatibility conflict: Grade C (processing tier) lots cannot be pooled with fresh-market Grade A/B lots.",
        )

    dem: Optional[BuyerDemandRecord] = None
    if buyer_demand_id:
        dem = ws.get_buyer_demand(buyer_demand_id)
        if not dem:
            raise HTTPException(status_code=404, detail=f"Buyer demand '{buyer_demand_id}' not found.")
        if dem.status != "OPEN":
            raise HTTPException(status_code=409, detail=f"Buyer demand '{buyer_demand_id}' is {dem.status}, not OPEN.")
        if dem.crop != crop:
            raise HTTPException(
                status_code=409,
                detail=f"Buyer demand '{buyer_demand_id}' requires {dem.crop}, incompatible with {crop} collective.",
            )
        if dem.destination_id != destination_id:
            raise HTTPException(
                status_code=409,
                detail=f"Buyer demand '{buyer_demand_id}' requires delivery to {dem.destination_id}, not {destination_id}.",
            )
        if buyer_id and buyer_id != dem.buyer_id:
            raise HTTPException(
                status_code=409,
                detail=f"Buyer '{buyer_id}' does not match demand '{buyer_demand_id}' owner '{dem.buyer_id}'.",
            )
        req_rank = _COLLECTIVE_GRADE_RANK.get(dem.grade, 2)
        for lot, _ in member_entries:
            if _COLLECTIVE_GRADE_RANK.get(lot.grade, 2) < req_rank:
                raise HTTPException(
                    status_code=409,
                    detail=f"Grade compatibility conflict: Lot {lot.lot_id} (Grade {lot.grade}) is below buyer demand {dem.demand_id} minimum Grade {dem.grade}.",
                )

    if vehicle_id:
        veh = next((v for v in ws.list_vehicles() if v.vehicle_id == vehicle_id), None)
        if not veh:
            raise HTTPException(status_code=404, detail=f"Vehicle '{vehicle_id}' not found.")
        if not veh.available:
            raise HTTPException(status_code=409, detail=f"Vehicle '{vehicle_id}' is currently unavailable.")
        if total_qty > veh.capacity_q + 1e-6:
            raise HTTPException(
                status_code=409,
                detail=f"Collective quantity ({total_qty:.1f}q) exceeds {veh.name} capacity ({veh.capacity_q:.1f}q).",
            )

    return crop, dem


def create_collective_proposal(
    state_mgr: ShelfZeroStateManager,
    req: CollectiveCreateRequest,
    actor_id: str,
    actor_role: ProductRole,
    farmer_ctx_id: Optional[str] = None,
) -> CollectiveRecord:
    if not req.members:
        raise HTTPException(status_code=400, detail="Select at least one lot to form a collective.")
    prepared: List[Dict[str, Any]] = []
    member_entries: List[tuple[Lot, float]] = []
    seen_lots: set[str] = set()

    for m in req.members:
        if m.lot_id in seen_lots:
            raise HTTPException(status_code=400, detail=f"Duplicate lot {m.lot_id} in collective.")
        seen_lots.add(m.lot_id)
        if m.lot_id not in state_mgr.lots:
            raise HTTPException(status_code=404, detail=f"Lot '{m.lot_id}' not found")
        lot = state_mgr.lots[m.lot_id]
        inv_lot = inv.get_inventory_lot(lot.lot_id)
        avail_q = float(inv_lot.available_qty_q) if inv_lot else 0.0
        qty = float(m.contributed_qty_q) if m.contributed_qty_q is not None else avail_q
        member_entries.append((lot, qty))
        # Explicit consent required per farmer; only automatically consented if the creating farmer owns this lot
        auto_consent = "CONSENTED" if (actor_role == "farmer" and farmer_ctx_id == lot.farmer_id) else "PENDING"
        prepared.append({
            "lot_id": lot.lot_id,
            "farmer_id": lot.farmer_id,
            "farmer_name": lot.farmer_name,
            "village": (lot.village or "").strip() or lot.location.node_id,
            "contributed_qty_q": qty,
            "consent_status": auto_consent,
        })

    crop, dem = _validate_collective_compatibility(
        state_mgr=state_mgr,
        destination_id=req.destination_id,
        member_entries=member_entries,
        buyer_demand_id=req.buyer_demand_id,
        buyer_id=req.buyer_id,
        vehicle_id=req.vehicle_id,
    )
    eff_buyer_id = req.buyer_id or (dem.buyer_id if dem else None)

    colv = ws.create_collective(
        organizer_id=actor_id,
        organizer_role=actor_role,
        title=req.title,
        crop=crop,
        destination_id=req.destination_id,
        buyer_demand_id=req.buyer_demand_id,
        buyer_id=eff_buyer_id,
        vehicle_id=req.vehicle_id,
        members=prepared,
    )
    ws.append_event(
        entity_type="collective",
        entity_id=colv.collective_id,
        event_type="COLLECTIVE_CREATED",
        actor_id=actor_id,
        actor_role=actor_role,
        details=f"Collective '{colv.title}' created for {colv.target_qty_q}q {colv.crop} -> {colv.destination_id}",
    )
    return colv


def act_on_collective_consent(
    state_mgr: ShelfZeroStateManager,
    collective_id: str,
    req: CollectiveConsentRequest,
    actor_id: str,
    actor_role: ProductRole,
    farmer_ctx_id: Optional[str] = None,
) -> CollectiveRecord:
    colv = ws.get_collective(collective_id)
    if not colv:
        raise HTTPException(status_code=404, detail=f"Collective '{collective_id}' not found")
    member = next((m for m in colv.members if m.lot_id == req.lot_id), None)
    if not member:
        raise HTTPException(status_code=404, detail=f"Lot '{req.lot_id}' is not part of collective '{collective_id}'")
    if actor_role != "farmer" or not farmer_ctx_id or member.farmer_id != farmer_ctx_id:
        raise HTTPException(
            status_code=403,
            detail="Only the owning farmer may grant, decline, or withdraw collective consent.",
        )

    if colv.status in ("COMMITTED", "SETTLED", "CANCELLED"):
        raise HTTPException(status_code=409, detail=f"Cannot modify consent after collective is {colv.status}.")

    updated = ws.update_collective_member_consent(collective_id, req.lot_id, req.consent_status)
    # If all previously pending re-consent members now agree (and nobody withdrew while a prior plan was active), clear reconsent block
    cur_rp = dict(updated.route_plan or {}) if isinstance(updated.route_plan, dict) else {}
    if cur_rp.get("requires_reconsent"):
        consented_cnt = sum(1 for mm in updated.members if mm.consent_status == "CONSENTED")
        pending_cnt = sum(1 for mm in updated.members if mm.consent_status == "PENDING")
        if consented_cnt > 0 and pending_cnt == 0 and req.consent_status == "CONSENTED":
            cur_rp["requires_reconsent"] = False
            cur_rp["reconsent_reason"] = ""
            updated = ws.update_collective_plan_and_economics(
                collective_id=collective_id,
                vehicle_id=updated.vehicle_id,
                route_plan=cur_rp,
                member_economics={},
            )
    elif req.consent_status in ("DECLINED", "WITHDRAWN") and cur_rp.get("plan_version"):
        # Plan stops & freight splits changed because a farmer withdrew after planning
        cur_rp["requires_reconsent"] = True
        cur_rp["reconsent_reason"] = f"Member {member.farmer_name} ({req.lot_id}) {req.consent_status.lower()}; remaining farmers must re-plan & re-consent."
        updated = ws.update_collective_plan_and_economics(
            collective_id=collective_id,
            vehicle_id=updated.vehicle_id,
            route_plan=cur_rp,
            member_economics={},
            reset_consents_to_pending=True,
        )
    _record_lot_and_workflow_event(
        state_mgr,
        entity_type="collective",
        entity_id=collective_id,
        event_type=f"COLLECTIVE_MEMBER_{req.consent_status}",
        actor_id=actor_id,
        actor_role=actor_role,
        details=f"{member.farmer_name} set collective consent to {req.consent_status} for {member.contributed_qty_q}q",
        lot_id=req.lot_id,
    )
    return updated


def plan_collective_transport_api_svc(
    state_mgr: ShelfZeroStateManager,
    collective_id: str,
    req: CollectivePlanTransportRequest,
    actor_id: str,
    actor_role: ProductRole,
) -> CollectiveRecord:
    colv = ws.get_collective(collective_id)
    if not colv:
        raise HTTPException(status_code=404, detail=f"Collective '{collective_id}' not found")
    try:
        route_plan, econ, veh_id = plan_collective_transport_and_economics(
            state_mgr,
            colv,
            vehicle_id=req.vehicle_id,
            handling_fee_inr_q=req.handling_fee_inr_q,
            agreed_rate_inr_q=req.agreed_rate_inr_q,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    prev_rp = dict(colv.route_plan or {}) if isinstance(colv.route_plan, dict) else {}
    prev_ver = int(prev_rp.get("plan_version") or 0)
    prev_sig = str(prev_rp.get("plan_signature") or "")
    new_sig = (
        f"{veh_id}:{route_plan['total_consented_qty_q']}:{route_plan['pooled_cost_per_q']}:"
        f"{route_plan['reference_rate_inr_q']}:{round(req.handling_fee_inr_q, 2)}"
    )
    materially_changed = prev_ver >= 1 and prev_sig != "" and prev_sig != new_sig
    next_ver = prev_ver + 1 if materially_changed else max(1, prev_ver)
    route_plan["plan_version"] = next_ver
    route_plan["plan_signature"] = new_sig
    route_plan["requires_reconsent"] = bool(materially_changed)
    route_plan["reconsent_reason"] = (
        f"Plan updated (v{prev_ver} -> v{next_ver}: vehicle/route/cost changed); farmers must re-consent before conversion."
        if materially_changed
        else ""
    )

    upd = ws.update_collective_plan_and_economics(
        collective_id=collective_id,
        vehicle_id=veh_id,
        route_plan=route_plan,
        member_economics=econ,
        status="OPEN" if materially_changed else "PLANNED",
        reset_consents_to_pending=materially_changed,
    )
    ws.append_event(
        entity_type="collective",
        entity_id=collective_id,
        event_type="COLLECTIVE_TRANSPORT_PLANNED",
        actor_id=actor_id,
        actor_role=actor_role,
        details=f"Planned {route_plan['solver_used']} on {route_plan['vehicle_name']} ({route_plan['fill_rate_pct']}% fill, ₹{route_plan['pooled_cost_per_q']}/q)",
    )
    return upd


def convert_collective_to_consignment(
    state_mgr: ShelfZeroStateManager,
    collective_id: str,
    actor_id: str,
    actor_role: ProductRole,
) -> Dict[str, Any]:
    colv = ws.get_collective(collective_id)
    if not colv:
        raise HTTPException(status_code=404, detail=f"Collective '{collective_id}' not found")
    if colv.status in ("COMMITTED", "SETTLED", "CANCELLED"):
        raise HTTPException(status_code=409, detail=f"Collective '{collective_id}' is already {colv.status}.")

    rp_cur = colv.route_plan if isinstance(colv.route_plan, dict) else {}
    if rp_cur.get("requires_reconsent"):
        raise HTTPException(
            status_code=409,
            detail=rp_cur.get("reconsent_reason") or "Collective plan or membership changed; awaiting farmer re-consent before conversion.",
        )

    consented = [m for m in colv.members if m.consent_status == "CONSENTED"]
    if not consented:
        raise HTTPException(status_code=409, detail="Cannot convert collective: zero farmers have granted consent.")

    member_entries: List[tuple[Lot, float]] = []
    for m in consented:
        if m.lot_id not in state_mgr.lots:
            raise HTTPException(status_code=404, detail=f"Consented lot '{m.lot_id}' not found.")
        member_entries.append((state_mgr.lots[m.lot_id], float(m.contributed_qty_q)))

    _validate_collective_compatibility(
        state_mgr=state_mgr,
        destination_id=colv.destination_id,
        member_entries=member_entries,
        buyer_demand_id=colv.buyer_demand_id,
        buyer_id=colv.buyer_id,
        vehicle_id=colv.vehicle_id,
    )

    # Re-check active trips before allocating anything so partial consignment cannot leak if trip creation would conflict
    active_trips = [t for t in ws.list_trips() if t.status not in ("DELIVERED", "CANCELLED", "RETURNED")]
    for m in consented:
        if any(m.lot_id in t.lot_ids for t in active_trips):
            raise HTTPException(status_code=409, detail=f"Lot {m.lot_id} already has an active transport assignment.")

    # Recompute route plan against the current set of consented members & live vehicle capacity
    prev_rate = (colv.route_plan or {}).get("reference_rate_inr_q") if isinstance(colv.route_plan, dict) else None
    try:
        route_plan, econ_map, veh_id = plan_collective_transport_and_economics(
            state_mgr,
            colv,
            vehicle_id=colv.vehicle_id,
            agreed_rate_inr_q=float(prev_rate) if (prev_rate and not colv.buyer_demand_id) else None,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    # Verify consented collective cargo fits on chosen vehicle (using contributed_qty_q, not full parent lot qty)
    if veh_id:
        veh = next((v for v in ws.list_vehicles() if v.vehicle_id == veh_id), None)
        consented_qty = round(sum(float(m.contributed_qty_q) for m in consented), 2)
        if not veh or not veh.available:
            raise HTTPException(status_code=409, detail=f"Vehicle '{veh_id}' is unavailable for conversion.")
        if consented_qty > veh.capacity_q + 1e-6:
            raise HTTPException(
                status_code=409,
                detail=f"Load ({consented_qty:.1f}q) exceeds {veh.name} capacity ({veh.capacity_q:.1f}q).",
            )

    lot_snapshots: Dict[str, tuple[str, str]] = {
        m.lot_id: (state_mgr.lots[m.lot_id].status, state_mgr.lots[m.lot_id].destination_id)
        for m in consented
    }
    con: Optional[ConsignmentRecord] = None
    trip: Optional[TransportTripRecord] = None
    order: Optional[BuyerOrderRecord] = None

    try:
        # Allocate ONLY consented lots into unified consignment (preserving per-farmer provenance)
        con = create_consignment_from_lots(
            state_mgr,
            ConsignmentCreateRequest(
                allocations=[ConsignmentAllocationInput(lot_id=m.lot_id, allocated_qty_q=m.contributed_qty_q) for m in consented],
                destination_id=colv.destination_id,
                buyer_id=colv.buyer_id,
                target_window="Collective Pooled Dispatch",
            ),
            actor_id=actor_id,
            actor_role=actor_role,
            farmer_agreed=True,
        )

        if veh_id:
            tot_freight = round(sum(float(econ_map.get(m.lot_id, {}).get("expected_transport_inr") or (m.contributed_qty_q * 200.0)) for m in consented), 2)
            trip = assign_transport_trip(
                state_mgr,
                TransportTripCreateRequest(
                    vehicle_id=veh_id,
                    consignment_id=con.consignment_id,
                    lot_ids=[m.lot_id for m in consented],
                    destination_id=colv.destination_id,
                    freight_total_inr=tot_freight,
                ),
                actor_id=actor_id,
                actor_role=actor_role,
            )

        if colv.buyer_id:
            rate = float((route_plan or {}).get("reference_rate_inr_q") or 2400.0)
            order = create_order_for_consignment(
                state_mgr,
                con.consignment_id,
                BuyerOrderCreateRequest(
                    buyer_id=colv.buyer_id,
                    agreed_rate_inr_q=rate,
                    agreed_qty_q=con.total_qty_q,
                    terms=f"Collective sale ({colv.title})",
                ),
                actor_id=actor_id,
                actor_role=actor_role,
            )

        upd = ws.update_collective_plan_and_economics(
            collective_id=collective_id,
            vehicle_id=veh_id,
            route_plan=route_plan or {},
            member_economics=econ_map,
            status="COMMITTED",
            consignment_id=con.consignment_id,
        )
    except Exception:
        # Compensating rollback: release all reservations & mark partial artifacts CANCELLED cleanly
        if order is not None:
            try:
                ws.update_buyer_order(order.order_id, status="CANCELLED", discrepancy_notes="Rollback failed collective conversion")
            except Exception:
                pass
        if trip is not None:
            for r in inv.list_reservations(resource_type="transport_trip", resource_id=trip.trip_id):
                if r.status in ("REQUESTED", "APPROVED", "CONFIRMED", "ACTIVE"):
                    try:
                        inv.transition_reservation(
                            reservation_id=r.reservation_id,
                            new_status="CANCELLED",
                            actor_id=actor_id,
                            actor_role=actor_role,
                            reason="Rollback failed collective conversion trip",
                        )
                    except Exception:
                        pass
            try:
                ws.update_trip(trip.trip_id, status="CANCELLED", proof_note="Rollback failed collective conversion")
            except Exception:
                pass
        if con is not None:
            for r in inv.list_reservations(resource_type="consignment", resource_id=con.consignment_id):
                if r.status in ("REQUESTED", "APPROVED", "CONFIRMED", "ACTIVE"):
                    try:
                        inv.transition_reservation(
                            reservation_id=r.reservation_id,
                            new_status="CANCELLED",
                            actor_id=actor_id,
                            actor_role=actor_role,
                            reason="Rollback failed collective conversion consignment",
                        )
                    except Exception:
                        pass
            try:
                ws.update_consignment_status(con.consignment_id, status="CANCELLED")
            except Exception:
                pass
        for lid, (prev_status, prev_dest) in lot_snapshots.items():
            lot_obj = state_mgr.lots.get(lid)
            if lot_obj is not None:
                lot_obj.status = prev_status
                lot_obj.destination_id = prev_dest
                _persist_lot(lot_obj)
        raise

    return {
        "collective": upd.model_dump(),
        "consignment": con.model_dump(),
        "trip": trip.model_dump() if trip else None,
        "buyer_order": order.model_dump() if order else None,
    }


_PRIVATE_MONEY = re.compile(r"(?:₹|\bRs\.?|\bINR)\s*-?\d[\d,]*(?:\.\d+)?")
_PRIVATE_PHONE = re.compile(r"(?<![\w.])(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?![\w.])")


def _strip_private(value: Any, farmer_id: str) -> Any:
    """Last pass over the public record: no farmer ID, money or phone number anywhere, whatever an event note says."""
    if isinstance(value, dict):
        return {k: _strip_private(v, farmer_id) for k, v in value.items()}
    if isinstance(value, list):
        return [_strip_private(v, farmer_id) for v in value]
    if isinstance(value, str):
        if farmer_id:
            value = value.replace(farmer_id, "FRM-PRIVATE")
        return _PRIVATE_PHONE.sub("(phone private)", _PRIVATE_MONEY.sub("(amount private)", value))
    return value


def build_enriched_passport_view(
    state_mgr: ShelfZeroStateManager, lot_id: str, public_mode: bool = False
) -> Dict[str, Any]:
    if lot_id not in state_mgr.lots:
        raise KeyError(f"Lot '{lot_id}' not found")
    lot = state_mgr.lots[lot_id]
    base_pp = state_mgr.get_passport(lot_id)
    inv_lot = inv.get_inventory_lot(lot_id)
    movements = inv.list_inventory_movements(lot_id=lot_id)
    inspections = ws.list_lot_inspections(lot_id)
    events = ws.list_events(lot_id=lot_id, limit=100)
    consent = ws.get_passport_consent(lot_id)
    bookings = [b for b in ws.list_storage_bookings() if b.lot_id == lot_id]
    trips = ws.list_trips(lot_id=lot_id)
    settlements = [s for s in ws.list_settlements() if any(sh.lot_id == lot_id for sh in s.farmer_shares)]
    orders = []
    for con in ws.list_consignments(lot_id=lot_id):
        orders.extend(ws.list_buyer_orders(consignment_id=con.consignment_id))

    structured_events: List[Dict[str, Any]] = []
    block_hash_by_stage = {b.stage: b.payload_hash for b in base_pp.blocks}

    def _redact_public_text(raw: str) -> str:
        text = str(raw or "")
        if not public_mode:
            return text
        if not consent.share_farmer_name:
            if lot.farmer_name:
                text = text.replace(lot.farmer_name, "Verified Smallholder (Private)")
            if lot.farmer_id:
                text = text.replace(lot.farmer_id, "FRM-PRIVATE")
        if not consent.share_village and lot.village:
            text = text.replace(lot.village, "Private Location")
        return text

    for ev in events:
        structured_events.append({
            "event_id": ev.event_id,
            "ts": ev.ts,
            "actor": "Redacted Participant" if (public_mode and ev.actor_role == "farmer" and not consent.share_farmer_name) else ev.actor_id,
            "organization": ev.actor_role.upper(),
            "event_type": ev.event_type,
            "source": ev.source,
            "evidence_ref": ev.entity_id,
            "location": getattr(ev, "location", "") or lot.location.node_id,
            "quantity_q": lot.quantity_q,
            "payload_hash": block_hash_by_stage.get(ev.event_type),
            "details": _redact_public_text(
                "Farmer identity redacted (private by default)"
                if (public_mode and ev.event_type == "HARVEST_LOGGED" and not consent.share_farmer_name)
                else ev.details
            ),
        })

    # Include inventory movements as structured custody events sorted chronologically
    for m in movements:
        structured_events.append({
            "event_id": m.movement_id,
            "ts": m.created_at,
            "actor": "Redacted Producer" if (public_mode and m.actor_role == "farmer" and not consent.share_farmer_name) else m.actor_id,
            "organization": m.actor_role.upper(),
            "event_type": f"INV_{m.movement_type}",
            "source": "inventory_ledger",
            "evidence_ref": m.reservation_id or m.plan_group_id or m.movement_id,
            "location": m.location or lot.location.node_id,
            "quantity_q": m.qty_delta_q,
            "payload_hash": None,
            "details": _redact_public_text(m.reason),
        })

    structured_events.sort(key=lambda item: str(item.get("ts") or ""))

    integrity_notice = (
        "SHA-256 hash chaining and QR verification prove cryptographic integrity and sequencing of recorded ledger "
        "entries since capture; they do NOT independently prove the physical truthfulness of unverified origin claims."
    )

    raw_village = (lot.village or "").strip()
    village_recorded = bool(raw_village)
    if public_mode and not consent.share_village:
        display_village = "Redacted (Private by farmer preference)"
    elif village_recorded:
        display_village = raw_village
    else:
        display_village = "Not recorded"

    farmer_identity = {
        "farmer_name": lot.farmer_name if (not public_mode or consent.share_farmer_name) else "Verified Smallholder (Private)",
        "village": display_village,
        "village_recorded": village_recorded,
        "consent": consent.model_dump(),
    }

    raw_variety = getattr(lot, "variety", None)
    variety_recorded = bool(raw_variety and str(raw_variety).strip())
    variety_label = str(raw_variety).strip() if variety_recorded else "Not recorded"
    category_ref_variety = DEFAULT_VARIETY_BY_CROP.get(lot.crop)
    latest_iot = ws.get_latest_iot_for_chamber(lot.chamber_id) if lot.chamber_id else None

    if len(base_pp.blocks) == 0:
        verification_state = "NOT_VERIFIED"
    elif not base_pp.chain_valid:
        verification_state = "FAILED"
    else:
        verification_state = "HASH_CHAIN_VERIFIED"

    payload: Dict[str, Any] = {
        "lot_id": lot.lot_id,
        "parent_lot_id": inv_lot.parent_lot_id if inv_lot else lot.parent_lot_id,
        "root_lot_id": inv_lot.root_lot_id if inv_lot else (lot.root_lot_id or lot.lot_id),
        "crop": lot.crop,
        "variety": variety_label,
        "variety_recorded": variety_recorded,
        "category_reference_variety": category_ref_variety,
        "grade": lot.grade,
        "harvest_ts": lot.harvest_ts,
        "quantity_q": lot.quantity_q,
        "inventory_breakdown": inv_lot.model_dump() if inv_lot else None,
        "status": lot.status,
        "risk_status": lot.risk_status,
        "verification_state": verification_state,
        "physical_inspection_status": "VERIFIED" if len(inspections) > 0 else "UNVERIFIED",
        "farmer_identity": farmer_identity,
        "observations": {
            "latest_temp_c": lot.temp_c,
            "latest_rh_pct": lot.rh_pct,
            "storage_tier": lot.storage_tier,
            "data_origin": "LIVE_REAL" if lot.is_real_batch else "SEEDED_DEMO",
            "observation_mode": (
                "CHAMBER_TELEMETRY_LOGGED"
                if latest_iot is not None
                else ("TIER_AMBIENT_ESTIMATE" if not lot.is_real_batch else "ESTIMATED_CORRIDOR_CONDITIONS")
            ),
            "telemetry_source": str(latest_iot.get("source") or "sensor") if latest_iot is not None else "model_estimate",
            "has_inspection": len(inspections) > 0,
        },
        "inspections": [i.model_dump() for i in inspections],
        "storage_events": [{"booking_id": b.booking_id, "chamber_id": b.chamber_id, "status": b.status, "intake_ts": b.intake_ts, "release_ts": b.release_ts} for b in bookings],
        "transport_events": [{"trip_id": t.trip_id, "origin_id": t.origin_id, "destination_id": t.destination_id, "status": t.status} for t in trips],
        "buyer_delivery_status": [{"order_id": o.order_id, "status": o.status, "agreed_qty_q": o.agreed_qty_q, "received_qty_q": o.received_qty_q} for o in orders] if not public_mode else [{"order_id": o.order_id, "status": o.status} for o in orders],
        "settlement_status": settlements[0].status if settlements else "NOT_SETTLED",
        "chain_valid": base_pp.chain_valid,
        "block_count": base_pp.block_count,
        "latest_hash": base_pp.latest_hash,
        "qr_payload": base_pp.qr_payload,
        "blocks": [b.model_dump() for b in base_pp.blocks] if not public_mode else [
            {
                **b.model_dump(),
                "details": (
                    f"{b.stage} verified at {b.ts}"
                    if (b.stage == "HARVEST_LOGGED" and not consent.share_farmer_name)
                    else _redact_public_text(b.details)
                ),
            }
            for b in base_pp.blocks
        ],
        "structured_events": structured_events,
        "integrity_disclaimer": integrity_notice,
        "public_redacted": public_mode,
    }
    return _strip_private(payload, lot.farmer_id) if public_mode else payload


def list_rescue_surplus_overview(
    state_mgr: ShelfZeroStateManager, farmer_id: Optional[str] = None
) -> Dict[str, Any]:
    """Identify unsold/unallocated stock prioritized by freshness risk + remaining buyer capacities."""
    forecast = state_mgr.get_availability_forecast()
    caps = {c.buyer_id: c for c in ws.list_buyer_capacities()}
    surplus_lots: List[Dict[str, Any]] = []

    sorted_lots = sorted(
        state_mgr.lots.values(),
        key=lambda l: (0 if l.risk_status == "RED" else (1 if l.risk_status == "AMBER" else 2), l.effective_rsl_hours),
    )
    at_risk_q = 0.0
    eligible_q = 0.0
    for lot in sorted_lots:
        if farmer_id and not (lot.is_real_batch and lot.farmer_id == farmer_id):
            continue
        inv_lot = inv.get_inventory_lot(lot.lot_id)
        avail_q = round(inv_lot.available_qty_q if inv_lot else lot.quantity_q, 2)
        if avail_q <= 0 or lot.status in ("SOLD", "DELIVERED", "SETTLED", "PAID", "DISPOSED"):
            continue
        prior_ops = [
            op for op in ws.list_rescue_operations(lot_id=lot.lot_id)
            if op.status in ("APPROVED", "DISPATCHED", "IN_TRANSIT", "COMPLETED", "DISPOSED")
        ]
        already_rescued = lot.status == "RESCUED" or lot.rescue_tier_applied is not None or len(prior_ops) > 0
        safety = assess_lot_safety_eligibility(lot)
        eval_lot = lot.model_copy(update={"quantity_q": avail_q})
        options = compute_rescue_cascade_options(
            lot=eval_lot,
            markets=state_mgr.markets,
            buyers=state_mgr.secondary_buyers,
            crops_cfg=state_mgr.crops_cfg,
            forecast=forecast,
            allow_human_food=bool(safety["human_edible_eligible"]),
            allow_processing=bool(safety["processing_eligible"]),
            allow_feed=bool(safety["feed_eligible"]),
        )
        # Annotate options with safety suitability & live persisted remaining capacity
        annotated_opts: List[Dict[str, Any]] = []
        lot_has_eligible_opt = False
        for o in options:
            d = o.model_dump()
            buyer = next((b for b in state_mgr.secondary_buyers if b.buyer_id == o.target_id), None)
            if buyer and buyer.buyer_id in caps:
                d["remaining_capacity_q"] = caps[buyer.buyer_id].remaining_capacity_q
            eligible_safe = True
            safety_note = None
            if o.tier in (1, 2) and not safety["human_edible_eligible"]:
                eligible_safe = False
                safety_note = "Blocked for commercial human sale (failed edibility safety check)."
            elif o.tier == 3 and not safety["processing_eligible"]:
                eligible_safe = False
                safety_note = "Blocked for food processing (past processing spoilage threshold)."
            elif o.tier == 4 and buyer and buyer.category == "food_bank" and not safety["human_edible_eligible"]:
                eligible_safe = False
                safety_note = "Blocked for human food bank redistribution; use non-food feed or disposal."
            elif o.tier == 4 and buyer and buyer.category == "animal_feed" and not safety["feed_eligible"]:
                eligible_safe = False
                safety_note = "Blocked for animal feed; use Tier-5 bio-compost disposal."
            has_cap = buyer is None or d.get("remaining_capacity_q", 999.0) >= avail_q - 1e-6
            if not has_cap and eligible_safe:
                safety_note = f"Insufficient remaining capacity ({d.get('remaining_capacity_q', 0):.1f}q < {avail_q:.1f}q required)."
            d["eligible_for_safety"] = bool(eligible_safe and has_cap)
            d["safety_note"] = safety_note
            if d["feasible"] and d["eligible_for_safety"]:
                lot_has_eligible_opt = True
            annotated_opts.append(d)

        if not already_rescued:
            if lot.risk_status in ("RED", "AMBER"):
                at_risk_q += avail_q
            if lot_has_eligible_opt:
                eligible_q += avail_q

        surplus_lots.append({
            "lot_id": lot.lot_id,
            "farmer_name": lot.farmer_name,
            "crop": lot.crop,
            "grade": lot.grade,
            "available_qty_q": avail_q,
            "risk_status": lot.risk_status,
            "effective_rsl_hours": lot.effective_rsl_hours,
            "status": lot.status,
            "already_rescued": already_rescued,
            "safety_eligibility": safety,
            "options": annotated_opts,
        })

    ops = [op.model_dump() for op in ws.list_rescue_operations()]
    if farmer_id:
        farmer_lots = {lid for lid, lt in state_mgr.lots.items() if lt.is_real_batch and lt.farmer_id == farmer_id}
        ops = [o for o in ops if o["lot_id"] in farmer_lots]

    proposed_q = round(sum(o["quantity_q"] for o in ops if o["status"] == "OFFERED"), 2)
    accepted_q = round(sum(o["quantity_q"] for o in ops if o["status"] in ("APPROVED", "DISPATCHED", "IN_TRANSIT")), 2)
    dispatched_q = round(sum(o["quantity_q"] for o in ops if o["status"] in ("DISPATCHED", "IN_TRANSIT")), 2)
    received_q = round(
        sum(
            (o["received_qty_q"] if o.get("received_qty_q") is not None else o["quantity_q"])
            for o in ops
            if o["status"] == "COMPLETED"
        ),
        2,
    )
    confirmed_val = round(
        sum(
            (o["recovered_value_inr"] if o.get("recovered_value_inr") is not None else o["salvage_value_inr"])
            for o in ops
            if o["status"] == "COMPLETED"
        ),
        2,
    )
    potential_val = round(
        sum(o["salvage_value_inr"] for o in ops if o["status"] in ("APPROVED", "DISPATCHED", "IN_TRANSIT")),
        2,
    )
    return {
        "surplus_lots": surplus_lots,
        "buyer_capacities": [c.model_dump() for c in caps.values()],
        "rescue_operations": ops,
        "totals": {
            "at_risk_q": round(at_risk_q, 2),
            "eligible_q": round(eligible_q, 2),
            "proposed_q": proposed_q,
            "accepted_q": accepted_q,
            "committed_qty_q": accepted_q,
            "dispatched_q": dispatched_q,
            "received_q": received_q,
            "recovered_qty_q": received_q,
            "confirmed_value_recovered_inr": confirmed_val,
            "value_recovered_inr": confirmed_val,
            "potential_recovery_value_inr": potential_val,
            "disposed_spoilage_q": round(sum(o["spoilage_loss_q"] for o in ops), 2),
        },
    }


_RESCUE_ALLOWED_TRANSITIONS: Dict[str, set] = {
    "OFFERED": {"APPROVED", "CANCELLED"},
    "QUARANTINED": {"DISPOSED", "CANCELLED"},
    "APPROVED": {"DISPATCHED", "IN_TRANSIT", "COMPLETED", "CANCELLED"},
    "DISPATCHED": {"IN_TRANSIT", "COMPLETED", "CANCELLED"},
    "IN_TRANSIT": {"COMPLETED", "CANCELLED"},
}


def execute_rescue_operation(
    state_mgr: ShelfZeroStateManager,
    lot_id: str,
    req: RescueExecuteRequest,
    actor_id: str,
    actor_role: ProductRole,
    farmer_ctx_id: Optional[str] = None,
    accepting: Optional[RescueOperationRecord] = None,
) -> RescueOperationRecord:
    """Send surplus somewhere useful. For a real farmer's crop only the farmer can do this (tiers 1 to 4);
    a group or the control room creates an OFFERED question instead. `accepting` is the question the farmer said yes to."""
    if lot_id not in state_mgr.lots:
        raise HTTPException(status_code=404, detail=f"Lot '{lot_id}' not found")
    lot = state_mgr.lots[lot_id]
    if actor_role == "farmer" and farmer_ctx_id and lot.farmer_id != farmer_ctx_id:
        raise HTTPException(status_code=403, detail="You may only approve rescue actions for your own crop lot.")
    asking = consent.needs_farmer_yes(lot, actor_role)

    with inv._TX_LOCK:
        # Idempotent retry support with strict payload parity validation
        if req.idempotency_key:
            existing_idem = ws.get_rescue_by_idempotency_key(req.idempotency_key)
            if existing_idem is not None:
                if existing_idem.lot_id != lot_id or int(existing_idem.tier) != int(req.tier):
                    raise HTTPException(
                        status_code=409,
                        detail=f"Idempotency key already committed to a different lot/tier ({existing_idem.lot_id}, tier {existing_idem.tier}).",
                    )
                if req.quantity_q is not None and abs(float(req.quantity_q) - float(existing_idem.quantity_q)) > 1e-4:
                    raise HTTPException(
                        status_code=409,
                        detail=f"Idempotency key quantity mismatch ({req.quantity_q}q != {existing_idem.quantity_q}q).",
                    )
                if req.target_id and req.target_id != existing_idem.target_id:
                    raise HTTPException(
                        status_code=409,
                        detail=f"Idempotency key destination mismatch ({req.target_id} != {existing_idem.target_id}).",
                    )
                return existing_idem

        # Strict repeat-rescue prevention
        prior_ops = [
            op for op in ws.list_rescue_operations(lot_id=lot_id)
            if op.status in ("APPROVED", "DISPATCHED", "IN_TRANSIT", "COMPLETED", "DISPOSED")
        ]
        if lot.status in ("RESCUED", "DISPOSED") or lot.rescue_tier_applied is not None or prior_ops:
            raise HTTPException(
                status_code=409,
                detail=f"Lot '{lot_id}' has already been rescued/disposed (repeat rescue blocked).",
            )

        inv_lot = inv.ensure_inventory_lot(
            lot_id=lot.lot_id, farmer_id=lot.farmer_id, crop=lot.crop, grade=lot.grade,
            quantity_q=lot.quantity_q, location=lot.location.node_id, status=lot.status,
        )
        inv_snapshot = inv_lot
        prev_lot_state = (lot.status, lot.rescue_tier_applied, lot.destination_id)
        qty = round(req.quantity_q if req.quantity_q is not None else float(inv_lot.available_qty_q), 2)
        if qty <= 0 or qty > inv_lot.available_qty_q + 1e-6:
            raise HTTPException(
                status_code=409,
                detail=f"Insufficient available quantity ({inv_lot.available_qty_q:.2f}q) on '{lot_id}' for rescue.",
            )

        safety = assess_lot_safety_eligibility(lot)

        # Tier 5: Destination-specific disposal & quarantine safety
        if req.tier == 5 or req.action == "DISPOSE":
            eff_mode = req.disposal_mode or (
                "AUTHORIZED_DISPOSAL"
                if req.target_id and "HAZARD" in req.target_id.upper()
                else "COMPOST"
            )
            if eff_mode == "QUARANTINE":
                created_quar_rid: Optional[str] = None
                try:
                    lot.status = "QUARANTINED"
                    _persist_lot(lot)
                    rec = ws.create_rescue_operation(
                        lot_id=lot_id,
                        tier=5,
                        target_id="QUARANTINE-HOLD",
                        target_name="Controlled Quarantine Hold (Awaiting Inspection / Disposal Clearance)",
                        target_category="quarantine",
                        quantity_q=qty,
                        unit_price_inr_q=0.0,
                        salvage_value_inr=0.0,
                        loss_avoided_inr=0.0,
                        food_saved_kg=0.0,
                        edibility_class=safety["operational_state"],
                        status="QUARANTINED",
                        spoilage_loss_q=0.0,
                        actor_id=actor_id,
                        notes=req.notes or "Held under controlled quarantine pending inspection / disposal clearance",
                        idempotency_key=req.idempotency_key or "",
                    )
                    created_quar_rid = rec.rescue_id
                    _record_lot_and_workflow_event(
                        state_mgr, "rescue_operation", rec.rescue_id, "LOT_QUARANTINED",
                        actor_id, actor_role, f"Quarantined {qty}q ({rec.notes})", lot_id=lot_id,
                    )
                    return rec
                except Exception:
                    if created_quar_rid:
                        try:
                            ws.delete_rescue_operation(created_quar_rid)
                        except Exception:
                            pass
                    lot.status, lot.rescue_tier_applied, lot.destination_id = prev_lot_state
                    try:
                        _persist_lot(lot)
                    except Exception:
                        pass
                    raise

            if eff_mode == "AUTHORIZED_DISPOSAL":
                if actor_role != "operator":
                    raise HTTPException(
                        status_code=403,
                        detail="Only an authorized Network Operator may approve hazardous/authorized disposal.",
                    )
                auth_ref = (req.authorized_disposal_ref or "").strip()
                if len(auth_ref) < 4:
                    raise HTTPException(
                        status_code=409,
                        detail="No verified authorized disposal permit/manifest reference provided (`authorized_disposal_ref`); batch must remain quarantined.",
                    )
                target_id_eff = req.target_id or "DISPOSAL-HAZARD-AUTH"
                target_name_eff = f"Authorized Hazardous Disposal ({auth_ref})"
                target_cat_eff = "authorized_disposal"
            else:
                # Ordinary COMPOST
                if safety["authorized_disposal_required"]:
                    raise HTTPException(
                        status_code=409,
                        detail="Ordinary composting blocked: chemical/toxic contamination requires authorized hazardous disposal or quarantine.",
                    )
                if safety["inspection_required"]:
                    raise HTTPException(
                        status_code=409,
                        detail="Physical inspection required before ordinary composting: record an inspection confirming absence of contamination or place the lot under quarantine.",
                    )
                if not safety["compost_eligible"]:
                    raise HTTPException(
                        status_code=409,
                        detail=f"Batch is not eligible for ordinary composting ({safety['operational_state']}).",
                    )
                target_id_eff = "DISPOSAL-COMPOST"
                target_name_eff = "Bio-Compost / Organic Disposal Log"
                target_cat_eff = "disposal"

            created_disposal_rid: Optional[str] = None
            latest_inv_ts: Optional[str] = None
            try:
                adj_inv = inv.adjust_inventory_lot(
                    lot_id=lot_id,
                    adjustment_type="spoilage_loss",
                    qty_q=qty,
                    reason=req.notes or f"Recorded {target_cat_eff} ({target_id_eff})",
                    actor_id=actor_id,
                    actor_role=actor_role,
                )
                latest_inv_ts = adj_inv.updated_at
                lot.status = "DISPOSED"
                _persist_lot(lot)
                rec = ws.create_rescue_operation(
                    lot_id=lot_id,
                    tier=5,
                    target_id=target_id_eff,
                    target_name=target_name_eff,
                    target_category=target_cat_eff,
                    quantity_q=qty,
                    unit_price_inr_q=0.0,
                    salvage_value_inr=0.0,
                    loss_avoided_inr=0.0,
                    food_saved_kg=0.0,
                    edibility_class=safety["operational_state"],
                    status="DISPOSED",
                    spoilage_loss_q=qty,
                    actor_id=actor_id,
                    notes=req.notes or target_name_eff,
                    idempotency_key=req.idempotency_key or "",
                )
                created_disposal_rid = rec.rescue_id
                _record_lot_and_workflow_event(
                    state_mgr, "rescue_operation", rec.rescue_id, "RESCUE_DISPOSAL_LOGGED",
                    actor_id, actor_role, f"Logged {qty}q {target_cat_eff} ({rec.notes})", lot_id=lot_id,
                )
                return rec
            except Exception:
                if created_disposal_rid:
                    try:
                        ws.delete_rescue_operation(created_disposal_rid)
                    except Exception:
                        pass
                try:
                    inv.restore_lot_snapshot(inv_snapshot, expected_updated_at=latest_inv_ts)
                except Exception:
                    pass
                lot.status, lot.rescue_tier_applied, lot.destination_id = prev_lot_state
                try:
                    _persist_lot(lot)
                except Exception:
                    pass
                raise

        # Tier 1-4 independent destination safety gating (no unsafe fallback)
        if req.tier in (1, 2) and not safety["human_edible_eligible"]:
            raise HTTPException(
                status_code=409,
                detail=f"Food safety gate rejected Tier {req.tier}: {'; '.join(safety['reasons'])}",
            )
        if req.tier == 3 and not safety["processing_eligible"]:
            raise HTTPException(
                status_code=409,
                detail=f"Safety gate rejected Tier 3 processing: {'; '.join(safety['reasons'])}",
            )
        if req.tier == 4 and not safety["human_edible_eligible"] and not safety["feed_eligible"]:
            raise HTTPException(
                status_code=409,
                detail=f"Safety gate rejected Tier 4 (neither human food nor animal feed safe): {'; '.join(safety['reasons'])}. Use Tier-5 disposal.",
            )

        eval_lot = lot.model_copy(update={"quantity_q": qty})
        forecast = state_mgr.get_availability_forecast()
        options = compute_rescue_cascade_options(
            lot=eval_lot, markets=state_mgr.markets, buyers=state_mgr.secondary_buyers,
            crops_cfg=state_mgr.crops_cfg, forecast=forecast,
            allow_human_food=bool(safety["human_edible_eligible"]),
            allow_processing=bool(safety["processing_eligible"]),
            allow_feed=bool(safety["feed_eligible"]),
        )
        chosen = next((o for o in options if o.tier == req.tier), None)
        eff_target_id = req.target_id or (chosen.target_id if chosen else "")
        buyer = next((b for b in state_mgr.secondary_buyers if b.buyer_id == eff_target_id), None)
        mkt = next((m for m in state_mgr.markets if m.market_id == eff_target_id), None) if buyer is None else None

        if req.target_id and buyer is None and mkt is None:
            raise HTTPException(status_code=404, detail=f"Rescue destination '{req.target_id}' not found.")
        if eff_target_id == "NONE_SAFE":
            raise HTTPException(
                status_code=409,
                detail=f"No biologically safe Tier {req.tier} destination exists for lot '{lot_id}'; use Tier-5 bio-compost disposal.",
            )

        capacity_deducted = False
        if buyer is not None:
            if buyer.tier != req.tier:
                raise HTTPException(
                    status_code=409,
                    detail=f"Destination {buyer.name} belongs to Tier {buyer.tier}, not Tier {req.tier}.",
                )
            if lot.crop not in buyer.accepted_crops:
                raise HTTPException(
                    status_code=409,
                    detail=f"Destination {buyer.name} does not accept crop '{lot.crop}'.",
                )
            if buyer.category == "food_bank" and not safety["human_edible_eligible"]:
                raise HTTPException(
                    status_code=409,
                    detail="Unsafe produce cannot be routed to human food bank redistribution; select animal feed or Tier-5 disposal.",
                )
            if req.tier == 4 and buyer.category == "animal_feed" and not safety["feed_eligible"]:
                raise HTTPException(status_code=409, detail="Lot flagged unsafe for animal feed; use Tier-5 disposal.")
            if chosen and chosen.target_id == buyer.buyer_id and not chosen.feasible:
                raise HTTPException(status_code=409, detail=f"Rescue destination unreachable: {chosen.reason}")
            if asking:
                if float(buyer.intake_capacity_q) < qty - 1e-6:
                    raise HTTPException(
                        status_code=409,
                        detail=f"{buyer.name} can take only {float(buyer.intake_capacity_q):g} quintal now.",
                    )
            else:
                try:
                    cap_after = ws.adjust_buyer_capacity(buyer.buyer_id, qty)
                    buyer.intake_capacity_q = cap_after.remaining_capacity_q
                    capacity_deducted = True
                except ValueError as exc:
                    raise HTTPException(status_code=409, detail=str(exc)) from exc
            target_name = buyer.name
            target_cat = buyer.category
            unit_p = float(buyer.offer_inr_per_q.get(lot.crop, chosen.unit_price_inr_per_q if chosen else 0.0))
            if chosen and chosen.target_id == buyer.buyer_id:
                salvage_val = round(chosen.salvage_value_inr, 2)
                loss_avoid = round(chosen.loss_avoided_inr, 2)
            else:
                own = sell_options.direct_option(state_mgr, eval_lot, buyer, qty)
                truck = sell_options.plan_truck_rate(state_mgr, lot, buyer.buyer_id) * qty if req.tier != 4 else 0.0
                salvage_val = round(own.salvage_value_inr if own is not None and own.feasible else max(0.0, unit_p * qty - truck), 2)
                loss_avoid = salvage_val
        elif mkt is not None and chosen is not None and req.tier == 1:
            if not chosen.feasible:
                raise HTTPException(status_code=409, detail=f"Rescue tier {req.tier} infeasible: {chosen.reason}")
            target_name = chosen.target_name if eff_target_id == chosen.target_id else mkt.name
            target_cat = "apmc_mandi"
            unit_p = chosen.unit_price_inr_per_q
            salvage_val = round(chosen.salvage_value_inr, 2)
            loss_avoid = round(chosen.loss_avoided_inr, 2)
        elif chosen is not None:
            if not chosen.feasible:
                raise HTTPException(status_code=409, detail=f"Rescue tier {req.tier} infeasible: {chosen.reason}")
            target_name = chosen.target_name
            target_cat = "apmc_mandi"
            unit_p = chosen.unit_price_inr_per_q
            salvage_val = round(chosen.salvage_value_inr, 2)
            loss_avoid = round(chosen.loss_avoided_inr, 2)
        else:
            raise HTTPException(status_code=404, detail=f"No valid rescue destination found for tier {req.tier}")

        food_kg = round(qty * 100.0, 1) if (safety["human_edible_eligible"] or safety["processing_eligible"]) else 0.0

        if asking:
            return consent.save_rescue_offer(
                state_mgr,
                lot,
                tier=int(req.tier),
                target_id=eff_target_id,
                target_name=target_name,
                target_category=target_cat,
                qty=qty,
                unit_price=unit_p,
                net_value=salvage_val,
                loss_avoided=loss_avoid,
                food_kg=food_kg,
                edibility_class=safety["safety_tier"],
                actor_id=actor_id,
                actor_role=actor_role,
                notes=req.notes or (chosen.reason if chosen else "Surplus recovery"),
                idempotency_key=req.idempotency_key or "",
            )
        if accepting is not None:
            # The farmer gets exactly the price and place shown in the question.
            target_name = accepting.target_name
            target_cat = accepting.target_category
            unit_p = float(accepting.unit_price_inr_q)
            salvage_val = round(float(accepting.salvage_value_inr), 2)
            loss_avoid = round(float(accepting.loss_avoided_inr), 2)

        created_rid: Optional[str] = None
        latest_inv_ts: Optional[str] = None
        try:
            inv.reserve_inventory_resource(
                lot_id=lot_id,
                resource_type="consignment",
                resource_id=f"RESCUE-T{req.tier}-{eff_target_id}",
                quantity_q=qty,
                requester_id=eff_target_id or actor_id,
                requester_role=actor_role,
                status="CONFIRMED",
                external_ref_id=f"RSC-HOLD-{lot_id}",
                reason=f"Surplus rescue allocation ({qty}q -> {target_name})",
            )
            res_lot_row = inv.get_inventory_lot(lot_id)
            latest_inv_ts = res_lot_row.updated_at if res_lot_row else None

            final_status = "COMPLETED" if req.action == "COMPLETE" else "APPROVED"
            if req.action == "COMPLETE":
                deliv_row = inv.record_dispatch_and_delivery(
                    lot_id=lot_id, phase="DELIVERED", qty_q=qty,
                    actor_id=actor_id, actor_role=actor_role,
                    location=target_name, received_qty_q=qty,
                    delivery_outcome="RESCUED",
                    reason=f"Rescue fulfilled at {target_name}",
                )
                latest_inv_ts = deliv_row.updated_at

            if accepting is not None:
                rec = ws.accept_rescue_offer(
                    accepting.rescue_id,
                    actor_id=actor_id,
                    prev_destination_id=lot.destination_id,
                    prev_lot_status=lot.status,
                )
            else:
                rec = ws.create_rescue_operation(
                    lot_id=lot_id,
                    tier=req.tier,
                    target_id=eff_target_id,
                    target_name=target_name,
                    target_category=target_cat,
                    quantity_q=qty,
                    unit_price_inr_q=unit_p,
                    salvage_value_inr=salvage_val,
                    loss_avoided_inr=loss_avoid,
                    food_saved_kg=food_kg,
                    edibility_class=safety["safety_tier"],
                    status=final_status,
                    spoilage_loss_q=0.0,
                    received_qty_q=qty if final_status == "COMPLETED" else None,
                    recovered_value_inr=salvage_val if final_status == "COMPLETED" else None,
                    actor_id=actor_id,
                    notes=req.notes or (chosen.reason if chosen else "Surplus recovery"),
                    idempotency_key=req.idempotency_key or "",
                    prev_destination_id=lot.destination_id,
                    prev_lot_status=lot.status,
                )
                created_rid = rec.rescue_id
            lot.status = "RESCUED"
            lot.rescue_tier_applied = req.tier
            lot.destination_id = eff_target_id or lot.destination_id
            _persist_lot(lot)
            _record_lot_and_workflow_event(
                state_mgr, "rescue_operation", rec.rescue_id, f"RESCUE_TIER_{req.tier}_{final_status}",
                actor_id, actor_role, f"Rescued {qty}q to {target_name} (est net salvage ₹{salvage_val:,.0f})",
                lot_id=lot_id,
            )
            return rec
        except Exception:
            if accepting is not None:
                try:
                    ws.restore_rescue_operation(accepting)
                except Exception:
                    pass
            if created_rid:
                try:
                    ws.delete_rescue_operation(created_rid)
                except Exception:
                    pass
            try:
                inv.restore_lot_snapshot(
                    inv_snapshot,
                    cancel_external_ref_id=f"RSC-HOLD-{lot_id}",
                    expected_updated_at=latest_inv_ts,
                )
            except Exception:
                pass
            lot.status, lot.rescue_tier_applied, lot.destination_id = prev_lot_state
            try:
                _persist_lot(lot)
            except Exception:
                pass
            if capacity_deducted and buyer is not None:
                try:
                    restored = ws.adjust_buyer_capacity(buyer.buyer_id, -qty)
                    buyer.intake_capacity_q = restored.remaining_capacity_q
                except Exception:
                    pass
            raise


def update_rescue_operation_svc(
    state_mgr: ShelfZeroStateManager,
    rescue_id: str,
    status: str,
    notes: str,
    actor_id: str,
    actor_role: ProductRole,
    received_qty_q: Optional[float] = None,
    spoilage_loss_q: Optional[float] = None,
    receiver_name: str = "",
    proof_note: str = "",
    idempotency_key: str = "",
) -> RescueOperationRecord:
    clean_idem = (idempotency_key or "").strip()
    with inv._TX_LOCK:
        ops = ws.list_rescue_operations()
        cur = next((o for o in ops if o.rescue_id == rescue_id), None)
        if not cur:
            raise HTTPException(status_code=404, detail=f"Rescue operation '{rescue_id}' not found")
        if clean_idem and getattr(cur, "receipt_idempotency_key", "") == clean_idem and cur.status == status:
            if received_qty_q is not None and cur.received_qty_q is not None and abs(float(received_qty_q) - float(cur.received_qty_q)) > 1e-4:
                raise HTTPException(status_code=409, detail="Receipt idempotency key mismatch on received_qty_q.")
            return cur
        if cur.status in ("COMPLETED", "DISPOSED", "CANCELLED"):
            raise HTTPException(status_code=409, detail=f"Rescue operation '{rescue_id}' is already finalized ({cur.status}).")
        if cur.status == status:
            return cur
        if cur.status == "OFFERED":
            # Nothing is held for a question, so there is nothing to release. Only the farmer can say yes.
            if status != "CANCELLED":
                raise HTTPException(status_code=409, detail="Waiting for the farmer. Only the farmer can say yes.")
            closed = ws.close_rescue_offer(rescue_id, notes or "The question was taken back.", farmer_answered=False)
            _record_lot_and_workflow_event(
                state_mgr, "rescue_operation", rescue_id, "QUESTION_TAKEN_BACK", actor_id, actor_role,
                f"The question about {cur.target_name} was taken back.", lot_id=cur.lot_id,
            )
            return closed
        allowed = _RESCUE_ALLOWED_TRANSITIONS.get(cur.status, set())
        if status not in allowed:
            raise HTTPException(
                status_code=409,
                detail=f"Invalid rescue transition {cur.status} -> {status} (allowed: {', '.join(sorted(allowed))}).",
            )

        eff_rec: Optional[float] = None
        eff_spoil: Optional[float] = None
        eff_val: Optional[float] = None
        inv_before = inv.get_inventory_lot(cur.lot_id)
        latest_inv_ts: Optional[str] = inv_before.updated_at if inv_before else None
        prev_lot_state = (
            (state_mgr.lots[cur.lot_id].status, state_mgr.lots[cur.lot_id].rescue_tier_applied)
            if cur.lot_id in state_mgr.lots
            else None
        )
        capacity_restored = False
        buyer_for_restore = next((b for b in state_mgr.secondary_buyers if b.buyer_id == cur.target_id), None)
        rescue_row_updated = False

        try:
            if status in ("DISPATCHED", "IN_TRANSIT"):
                if cur.status not in ("DISPATCHED", "IN_TRANSIT"):
                    disp_inv = inv.record_dispatch_and_delivery(
                        lot_id=cur.lot_id, phase="DISPATCHED", qty_q=cur.quantity_q,
                        actor_id=actor_id, actor_role=actor_role,
                        location=f"In transit -> {cur.target_name}",
                        reason=notes or f"Dispatched rescue {rescue_id} to {cur.target_name}",
                    )
                    latest_inv_ts = disp_inv.updated_at
            elif status == "COMPLETED":
                eff_rec = round(received_qty_q if received_qty_q is not None else cur.quantity_q, 2)
                if eff_rec < 0 or eff_rec > cur.quantity_q + 1e-6:
                    raise HTTPException(
                        status_code=400,
                        detail=f"received_qty_q ({eff_rec}q) must be between 0 and rescue quantity ({cur.quantity_q}q).",
                    )
                eff_spoil = round(
                    spoilage_loss_q if spoilage_loss_q is not None else max(0.0, cur.quantity_q - eff_rec),
                    2,
                )
                if eff_rec + eff_spoil > cur.quantity_q + 1e-6:
                    raise HTTPException(
                        status_code=400,
                        detail="received_qty_q + spoilage_loss_q cannot exceed committed rescue quantity.",
                    )
                ret_q = round(max(0.0, cur.quantity_q - eff_rec - eff_spoil), 2)
                eff_val = round(cur.salvage_value_inr * (eff_rec / max(0.1, cur.quantity_q)), 2)
                deliv_inv = inv.record_dispatch_and_delivery(
                    lot_id=cur.lot_id, phase="DELIVERED", qty_q=cur.quantity_q,
                    actor_id=actor_id, actor_role=actor_role,
                    location=cur.target_name, received_qty_q=eff_rec,
                    returned_qty_q=ret_q,
                    delivery_outcome="RESCUED",
                    reason=proof_note or notes or f"Confirmed rescue receipt {eff_rec}q at {cur.target_name}",
                )
                latest_inv_ts = deliv_inv.updated_at
            elif status == "CANCELLED":
                if cur.status != "QUARANTINED":
                    inv.transition_reservation(
                        external_ref_id=f"RSC-HOLD-{cur.lot_id}",
                        resource_type="consignment",
                        new_status="CANCELLED",
                        actor_id=actor_id,
                        actor_role=actor_role,
                        reason=notes or "Rescue operation cancelled",
                    )
                    cur_inv_after_cancel = inv.get_inventory_lot(cur.lot_id)
                    latest_inv_ts = cur_inv_after_cancel.updated_at if cur_inv_after_cancel else latest_inv_ts
                if buyer_for_restore is not None:
                    cap_after = ws.adjust_buyer_capacity(buyer_for_restore.buyer_id, -cur.quantity_q)
                    buyer_for_restore.intake_capacity_q = cap_after.remaining_capacity_q
                    capacity_restored = True
                if cur.lot_id in state_mgr.lots:
                    lot = state_mgr.lots[cur.lot_id]
                    lot.status = cur.prev_lot_status or "HARVESTED"
                    lot.rescue_tier_applied = None
                    if cur.prev_destination_id:
                        lot.destination_id = cur.prev_destination_id
                    _persist_lot(lot)

            upd = ws.update_rescue_operation_status(
                rescue_id,
                status,
                notes=notes,
                received_qty_q=eff_rec,
                recovered_value_inr=eff_val,
                spoilage_loss_q=eff_spoil,
                receiver_name=receiver_name,
                proof_note=proof_note,
                receipt_idempotency_key=clean_idem,
            )
            rescue_row_updated = True
            _record_lot_and_workflow_event(
                state_mgr, "rescue_operation", upd.rescue_id, f"RESCUE_{status}",
                actor_id, actor_role,
                f"Rescue {rescue_id} -> {status}" + (f" (confirmed {eff_rec}q)" if eff_rec is not None else ""),
                lot_id=cur.lot_id,
            )
            return upd
        except Exception:
            if rescue_row_updated:
                try:
                    ws.restore_rescue_operation(cur)
                except Exception:
                    pass
            if inv_before is not None:
                try:
                    inv.restore_lot_snapshot(inv_before, expected_updated_at=latest_inv_ts)
                except Exception:
                    pass
            if capacity_restored and buyer_for_restore is not None:
                try:
                    cap_reverted = ws.adjust_buyer_capacity(buyer_for_restore.buyer_id, cur.quantity_q)
                    buyer_for_restore.intake_capacity_q = cap_reverted.remaining_capacity_q
                except Exception:
                    pass
            if prev_lot_state is not None and cur.lot_id in state_mgr.lots:
                lot = state_mgr.lots[cur.lot_id]
                lot.status, lot.rescue_tier_applied = prev_lot_state
                try:
                    _persist_lot(lot)
                except Exception:
                    pass
            raise


def build_digital_twin_snapshot(
    state_mgr: ShelfZeroStateManager,
    crop_filter: Optional[str] = None,
    location_filter: Optional[str] = None,
    risk_filter: Optional[str] = None,
    status_filter: Optional[str] = None,
    actor_role: str = "operator",
    farmer_ctx_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Unified P2.6 Geospatial + Inventory + Demand + Bottleneck Digital Twin snapshot with explicit data provenance."""
    lots = list(state_mgr.lots.values())
    if actor_role == "farmer" and farmer_ctx_id:
        lots = [l for l in lots if l.is_real_batch and l.farmer_id == farmer_ctx_id]

    filtered_lots: List[Lot] = []
    for l in lots:
        if crop_filter and crop_filter != "all" and l.crop != crop_filter:
            continue
        if risk_filter and risk_filter != "all" and l.risk_status != risk_filter:
            continue
        if status_filter and status_filter != "all" and l.status != status_filter:
            continue
        if location_filter and location_filter != "all":
            loc_str = f"{l.location.node_id} {l.destination_id} {l.village or ''}".lower()
            if location_filter.lower() not in loc_str:
                continue
        filtered_lots.append(l)

    inv_by_id = {r.lot_id: r for r in inv.list_inventory_lots()}
    hubs_summary: List[Dict[str, Any]] = []
    bottlenecks: List[Dict[str, Any]] = []

    for h in state_mgr.hubs:
        if location_filter and location_filter != "all":
            if location_filter.lower() not in f"{h.hub_id} {h.name} {h.block}".lower():
                continue
        cap = sum(c.capacity_q for c in h.chambers) or 1.0
        occ = sum(c.occupied_q for c in h.chambers)
        res_q = sum(c.reserved_q for c in h.chambers)
        util_pct = round(((occ + res_q) / cap) * 100.0, 1)
        hubs_summary.append({
            "hub_id": h.hub_id,
            "name": h.name,
            "block": h.block,
            "lat": h.lat,
            "lng": h.lng,
            "capacity_q": cap,
            "occupied_q": occ,
            "reserved_q": res_q,
            "utilization_pct": util_pct,
            "chambers": [c.model_dump() for c in h.chambers],
            "data_origin": "SIMULATED" if state_mgr.virtual_mode else "LIVE_IOT_TELEMETRY",
        })
        if util_pct >= 80.0:
            bottlenecks.append({
                "kind": "STORAGE_CONGESTION",
                "severity": "HIGH" if util_pct >= 95.0 else "MEDIUM",
                "target_id": h.hub_id,
                "message": f"{h.name} at {util_pct}% capacity ({occ + res_q:.1f}q / {cap:.0f}q).",
            })

    for l in filtered_lots:
        if l.risk_status == "RED":
            bottlenecks.append({
                "kind": "FRESHNESS_HOTSPOT",
                "severity": "HIGH",
                "target_id": l.lot_id,
                "message": f"{l.lot_id} ({l.crop}, {l.quantity_q}q at {l.location.node_id}): {l.effective_rsl_hours:.1f}h effective RSL.",
            })

    for inc in ws.list_incidents():
        if inc.status != "RESOLVED":
            bottlenecks.append({
                "kind": "OPERATIONAL_DISRUPTION",
                "severity": inc.severity,
                "target_id": inc.incident_id,
                "message": inc.title,
            })

    demands = [d for d in ws.list_buyer_demands(status="OPEN") if not crop_filter or crop_filter == "all" or d.crop == crop_filter]
    supply_by_crop: Dict[str, float] = {}
    for l in filtered_lots:
        inv_r = inv_by_id.get(l.lot_id)
        avail = inv_r.available_qty_q if inv_r else l.quantity_q
        supply_by_crop[l.crop] = round(supply_by_crop.get(l.crop, 0.0) + avail, 2)
    demand_by_crop: Dict[str, float] = {}
    for d in demands:
        demand_by_crop[d.crop] = round(demand_by_crop.get(d.crop, 0.0) + d.qty_q, 2)

    all_crops = sorted(set(supply_by_crop.keys()) | set(demand_by_crop.keys()) | {"tomato", "onion", "potato"})
    supply_vs_demand = [
        {
            "crop": c,
            "available_supply_q": supply_by_crop.get(c, 0.0),
            "open_buyer_demand_q": demand_by_crop.get(c, 0.0),
            "unmatched_surplus_q": round(max(0.0, supply_by_crop.get(c, 0.0) - demand_by_crop.get(c, 0.0)), 2),
        }
        for c in all_crops
    ]

    filtered_lot_ids = {l.lot_id for l in filtered_lots}
    any_lot_filter = any(
        f and f != "all" for f in (crop_filter, location_filter, risk_filter, status_filter)
    ) or (actor_role == "farmer" and bool(farmer_ctx_id))
    filtered_hub_ids = {h["hub_id"] for h in hubs_summary}

    lot_nodes = [
        {
            "lot_id": l.lot_id,
            "farmer_id": l.farmer_id,
            "farmer_name": l.farmer_name,
            "crop": l.crop,
            "grade": l.grade,
            "quantity_q": l.quantity_q,
            "available_qty_q": inv_by_id[l.lot_id].available_qty_q if l.lot_id in inv_by_id else l.quantity_q,
            "status": l.status,
            "risk_status": l.risk_status,
            "rsl_hours": l.rsl_hours,
            "effective_rsl_hours": l.effective_rsl_hours,
            "temp_c": l.temp_c,
            "rh_pct": l.rh_pct,
            "eta_hours": l.eta_hours,
            "lat": l.location.lat,
            "lng": l.location.lng,
            "location": {"lat": l.location.lat, "lng": l.location.lng, "node_id": l.location.node_id},
            "location_node": l.location.node_id,
            "destination_id": l.destination_id,
            "data_origin": "LIVE_REAL" if l.is_real_batch else "SEEDED_DEMO",
        }
        for l in filtered_lots
    ]

    filtered_trucks = [
        {**t.model_dump(), "data_origin": "SIMULATED_TELEMETRY" if state_mgr.virtual_mode else "LIVE_IOT"}
        for t in state_mgr.trucks.values()
        if not any_lot_filter or any(lid in filtered_lot_ids for lid in t.lot_ids)
    ]
    filtered_trips = [
        t.model_dump()
        for t in ws.list_trips()
        if not any_lot_filter or any(lid in filtered_lot_ids for lid in t.lot_ids)
    ]
    filtered_shared_trips = [
        s.model_dump()
        for s in state_mgr.get_shared_trips()
        if (
            not crop_filter
            or crop_filter == "all"
            or not getattr(s, "cargo_breakdown", None)
            or any(getattr(cb, "crop", "") == crop_filter for cb in s.cargo_breakdown)
        )
        and (not location_filter or location_filter == "all" or location_filter.lower() in f"{s.origin_id} {s.destination_id}".lower())
    ]
    filtered_markets = [
        {**m.model_dump(), "data_origin": "HISTORICAL_AND_OSRM_GEO"}
        for m in state_mgr.markets
        if not location_filter or location_filter == "all" or location_filter.lower() in f"{m.market_id} {m.name}".lower() or any(l.destination_id == m.market_id for l in filtered_lots)
    ]
    if actor_role != "operator":
        bottlenecks = [
            b for b in bottlenecks
            if b["target_id"] in filtered_lot_ids or b["target_id"] in filtered_hub_ids
        ]

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "virtual_mode": state_mgr.virtual_mode,
        "filters_applied": {
            "crop": crop_filter or "all",
            "location": location_filter or "all",
            "risk": risk_filter or "all",
            "status": status_filter or "all",
            "role": actor_role,
        },
        "lots": lot_nodes,
        "hubs": hubs_summary,
        "markets": filtered_markets,
        "buyers": [
            {**b.model_dump(), "data_origin": "SEEDED_CORRIDOR_BUYER"} for b in state_mgr.secondary_buyers
            if not crop_filter or crop_filter == "all" or crop_filter in (b.accepted_crops or [])
        ],
        "buyer_demands": [d.model_dump() for d in demands],
        "trucks": filtered_trucks,
        "trips": filtered_trips,
        "shared_trips": filtered_shared_trips,
        "collectives": [c.model_dump() for c in ws.list_collectives(farmer_id=farmer_ctx_id if actor_role == "farmer" else None)],
        "supply_vs_demand": supply_vs_demand,
        "bottlenecks": bottlenecks,
        "timeline": [e.model_dump() for e in ws.list_events(limit=40)],
        "data_provenance_legend": {
            "LIVE_REAL": "User-logged batches, SQLite orders, demands, inspections & collectives (Open-Meteo weather when active).",
            "HISTORICAL_AND_OSRM_GEO": "Validated corridor OSRM 15x15 road distances, NHAI tolls & APMC modal rates.",
            "SEEDED_DEMO": "Canonical Nashik corridor seed batches, trucks & rescue partners for walkthrough simulation.",
            "SIMULATED": "Virtual simulation ticks or fault injection replays (Mendeley / Zenodo traces).",
            "MODELED_PREDICTION": "Q10 freshness estimates & Ridge/Split-CQR price quantile intervals (estimates, not guarantees).",
        },
    }

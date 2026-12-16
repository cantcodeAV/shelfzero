"""Shared 5-role connected supply-chain orchestration service for ShelfZero."""
from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException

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
    ConsignmentCreateRequest,
    ConsignmentRecord,
    FarmerPlanConfirmRequest,
    FarmerPlanRecord,
    IncidentActionRequest,
    OperatorIncidentRecord,
    ProductRole,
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

LEGACY_ROLE_MAP: Dict[str, ProductRole] = {
    "farmer": "farmer",
    "aggregator": "aggregator",
    "storage": "storage",
    "transport": "transport",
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


def normalize_role(raw_role: Optional[str]) -> ProductRole:
    if not raw_role:
        return "operator"
    key = raw_role.strip().lower()
    return LEGACY_ROLE_MAP.get(key, "operator")


def require_role(
    raw_role: Optional[str],
    allowed: Tuple[ProductRole, ...],
    action_label: str,
) -> ProductRole:
    role = normalize_role(raw_role)
    if role not in allowed:
        raise HTTPException(
            status_code=403,
            detail=f"Role '{role}' is not permitted to {action_label}. Allowed: {', '.join(allowed)}.",
        )
    return role


def _persist_lot(lot: Lot) -> None:
    if lot.is_real_batch and "PYTEST_CURRENT_TEST" not in os.environ:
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

    if req.target_market:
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
        )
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

    # Build 10-stage canonical journey checklist from persisted records
    has_col = len(collections) > 0
    col_accepted = any(c.status in ("ACCEPTED", "PARTIALLY_ACCEPTED", "COLLECTED") for c in collections)
    col_collected = any(c.status == "COLLECTED" for c in collections) or len(consignments) > 0
    bkg_approved = any(b.status in ("APPROVED", "RECEIVED_IN_STORAGE", "RELEASE_REQUESTED", "RELEASED") for b in bookings)
    bkg_in = any(b.status in ("RECEIVED_IN_STORAGE", "RELEASE_REQUESTED", "RELEASED") for b in bookings)
    bkg_out = any(b.status == "RELEASED" for b in bookings)
    trip_assigned = len(trips) > 0
    trip_transit = any(t.status in ("PICKED_UP", "IN_TRANSIT", "ARRIVED", "DELIVERED") for t in trips)
    trip_delivered = any(t.status == "DELIVERED" for t in trips) or lot.status == "DELIVERED"
    settlement_status = settlements[0].status if settlements else None

    stages = [
        {"key": "HARVESTED", "label": "Harvest registered", "done": True},
        {"key": "COLLECTION_REQUESTED", "label": "Collection requested / accepted", "done": has_col or col_accepted},
        {"key": "COLLECTED", "label": "Collected by aggregator", "done": col_collected},
        {"key": "STORAGE_APPROVED", "label": "Storage booking confirmed", "done": bkg_approved, "optional": True},
        {"key": "IN_STORAGE", "label": "Received into storage", "done": bkg_in, "optional": True},
        {"key": "RELEASED_FROM_STORAGE", "label": "Released from storage", "done": bkg_out, "optional": True},
        {"key": "TRANSPORT_ASSIGNED", "label": "Transport assigned", "done": trip_assigned},
        {"key": "IN_TRANSIT", "label": "Picked up / in transit", "done": trip_transit},
        {"key": "DELIVERED", "label": "Delivered to buyer", "done": trip_delivered},
        {
            "key": "SETTLEMENT",
            "label": (
                "Paid"
                if settlement_status == "PAID"
                else "Partially paid"
                if settlement_status == "PARTIALLY_PAID"
                else "Settlement pending"
            ),
            "done": settlement_status == "PAID",
        },
    ]

    return {
        "lot": lot.model_dump(),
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

def create_collection_req(
    state_mgr: ShelfZeroStateManager,
    req: CollectionRequestCreate,
    actor_id: str,
    actor_role: ProductRole,
    farmer_ctx_id: Optional[str] = None,
) -> CollectionRequestRecord:
    if req.lot_id not in state_mgr.lots:
        raise HTTPException(status_code=404, detail=f"Lot '{req.lot_id}' not found")
    lot = state_mgr.lots[req.lot_id]
    if actor_role == "farmer" and farmer_ctx_id and lot.farmer_id != farmer_ctx_id:
        raise HTTPException(status_code=403, detail="You can only request collection for your own crop.")
    qty = req.requested_qty_q if req.requested_qty_q is not None else lot.quantity_q
    if qty <= 0 or qty > lot.quantity_q + 1e-6:
        raise HTTPException(status_code=400, detail=f"Requested quantity must be between 0.1q and {lot.quantity_q}q.")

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
    )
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
) -> CollectionRequestRecord:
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
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if rec.lot_id in state_mgr.lots:
        lot = state_mgr.lots[rec.lot_id]
        if rec.status in ("ACCEPTED", "PARTIALLY_ACCEPTED"):
            lot.status = "COLLECTION_ACCEPTED"
        elif rec.status == "COLLECTED":
            lot.status = "COLLECTED"
        elif rec.status in ("REJECTED", "CANCELLED"):
            lot.status = "HARVESTED"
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
) -> ConsignmentRecord:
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
    except ValueError as exc:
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
) -> BuyerOrderRecord:
    con = ws.get_consignment(consignment_id)
    if not con:
        raise HTTPException(status_code=404, detail=f"Consignment '{consignment_id}' not found")

    buyer = next((b for b in state_mgr.secondary_buyers if b.buyer_id == req.buyer_id), None)
    buyer_name = buyer.name if buyer else req.buyer_id
    agreed_q = req.agreed_qty_q if req.agreed_qty_q is not None else con.total_qty_q
    if agreed_q <= 0 or agreed_q > con.total_qty_q + 1e-6:
        raise HTTPException(status_code=400, detail=f"Order quantity must be between 0.1q and {con.total_qty_q}q.")

    order = ws.create_buyer_order(
        consignment_id=consignment_id,
        buyer_id=req.buyer_id,
        buyer_name=buyer_name,
        crop=con.crop,
        agreed_qty_q=round(agreed_q, 2),
        agreed_rate_inr_q=round(req.agreed_rate_inr_q, 2),
        delivery_deadline=req.delivery_deadline,
        terms=req.terms,
    )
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
) -> BuyerOrderRecord:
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
            lot.status = "SETTLEMENT_PENDING"
            lot.shelfzero_net_inr = round(sh.net_due_inr, 2)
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

    # Crop compatibility check against existing lots in the chamber
    candidate_chamber = chamber.model_copy(update={"lot_ids": [*chamber.lot_ids, lot.lot_id]})
    compat_warnings = check_chamber_compatibility(candidate_chamber, state_mgr.lots, state_mgr.crops_cfg)
    if any("Ethylene conflict" in w or "Chilling injury" in w for w in compat_warnings):
        raise HTTPException(status_code=409, detail=compat_warnings[0])

    qty = req.requested_qty_q if req.requested_qty_q is not None else lot.quantity_q
    tier_tariffs = {"ambient": 0.0, "zecc": 5.0, "evaporative": 8.5, "solar": 18.0, "cold": 36.0, "reefer": 32.0}
    tariff = tier_tariffs.get(chamber.storage_tier, 8.5)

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
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    lot.status = "STORAGE_REQUESTED"
    _persist_lot(lot)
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
    target_chamber_id = req.chamber_id
    target_hub_id: Optional[str] = None
    if target_chamber_id:
        ch = state_mgr._find_chamber(target_chamber_id)
        if not ch:
            raise HTTPException(status_code=404, detail=f"Chamber '{target_chamber_id}' not found")
        hub = next((h for h in state_mgr.hubs if any(c.chamber_id == target_chamber_id for c in h.chambers)), None)
        target_hub_id = hub.hub_id if hub else None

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
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    lot = state_mgr.lots.get(bkg.lot_id)
    if lot:
        if bkg.status == "APPROVED":
            lot.status = "STORAGE_APPROVED"
        elif bkg.status == "RECEIVED_IN_STORAGE":
            state_mgr.book_storage_slot(bkg.lot_id, bkg.chamber_id)
            lot.status = "IN_STORAGE"
        elif bkg.status == "RELEASE_REQUESTED":
            lot.status = "RELEASE_REQUESTED"
        elif bkg.status == "RELEASED":
            ch = state_mgr._find_chamber(bkg.chamber_id)
            if ch and bkg.lot_id in ch.lot_ids:
                ch.lot_ids.remove(bkg.lot_id)
                state_mgr._refresh_chamber_diagnostics()
            lot.chamber_id = None
            lot.status = "READY_FOR_DISPATCH"
        elif bkg.status in ("REJECTED", "CANCELLED"):
            lot.status = "HARVESTED"
        _persist_lot(lot)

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

def assign_transport_trip(
    state_mgr: ShelfZeroStateManager,
    req: TransportTripCreateRequest,
    actor_id: str,
    actor_role: ProductRole,
) -> TransportTripRecord:
    vehicles = ws.list_vehicles()
    veh = next((v for v in vehicles if v.vehicle_id == req.vehicle_id), None)
    if not veh:
        raise HTTPException(status_code=404, detail=f"Vehicle '{req.vehicle_id}' not found")
    if not req.lot_ids:
        raise HTTPException(status_code=400, detail="Select at least one crop lot for the trip.")

    total_qty = 0.0
    for lid in req.lot_ids:
        if lid not in state_mgr.lots:
            raise HTTPException(status_code=404, detail=f"Lot '{lid}' not found")
        total_qty += state_mgr.lots[lid].quantity_q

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
    )

    for lid in req.lot_ids:
        lot = state_mgr.lots[lid]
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
            details=f"Assigned {veh.name} (driver: {veh.driver_name}) to {req.destination_id} (₹{trip.freight_per_q_inr:.0f}/q)",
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
) -> TransportTripRecord:
    cur = ws.get_trip(trip_id)
    if not cur:
        raise HTTPException(status_code=404, detail=f"Trip '{trip_id}' not found")
    if req.status != cur.status and req.status not in TRIP_TRANSITIONS.get(cur.status, set()):
        raise HTTPException(
            status_code=409,
            detail=f"Cannot move trip from {cur.status} directly to {req.status}.",
        )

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

    for lid in trip.lot_ids:
        lot = state_mgr.lots.get(lid)
        if lot:
            if trip.status in ("PICKED_UP", "IN_TRANSIT", "ARRIVED"):
                lot.status = "IN_TRANSIT"
            elif trip.status == "DELIVERED":
                lot.status = "DELIVERED"
            elif trip.status == "DELAYED":
                lot.status = "DELAYED"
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
        )

    return trip


# ---------------------------------------------------------------------------
# Operator Overview, Action Queue & Incidents
# ---------------------------------------------------------------------------

def get_operator_action_queue(state_mgr: ShelfZeroStateManager) -> List[Dict[str, Any]]:
    queue: List[Dict[str, Any]] = []
    for cr in ws.list_collection_requests():
        if cr.status == "REQUESTED":
            queue.append({
                "id": cr.request_id,
                "category": "COLLECTION",
                "severity": "MEDIUM",
                "title": f"Collection pending: {cr.farmer_name} ({cr.requested_qty_q}q {cr.crop})",
                "target_role": "aggregator",
                "lot_id": cr.lot_id,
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
    for inc in ws.list_incidents():
        if inc.status != "RESOLVED":
            queue.append({
                "id": inc.incident_id,
                "category": "INCIDENT",
                "severity": inc.severity,
                "title": inc.title,
                "target_role": inc.assigned_role or "operator",
                "lot_id": inc.affected_lot_ids[0] if inc.affected_lot_ids else None,
                "created_at": inc.created_at,
            })
    for lot in state_mgr.lots.values():
        if lot.risk_status == "RED":
            queue.append({
                "id": lot.lot_id,
                "category": "SPOILAGE_RISK",
                "severity": "HIGH",
                "title": f"Urgent freshness risk: {lot.farmer_name} ({lot.quantity_q}q {lot.crop}, {lot.rsl_hours:.0f}h left)",
                "target_role": "operator",
                "lot_id": lot.lot_id,
                "created_at": lot.harvest_ts,
            })
    return queue


def get_operator_overview(state_mgr: ShelfZeroStateManager) -> Dict[str, Any]:
    collections = ws.list_collection_requests()
    consignments = ws.list_consignments()
    orders = ws.list_buyer_orders()
    bookings = ws.list_storage_bookings()
    vehicles = ws.list_vehicles()
    trips = ws.list_trips()
    settlements = ws.list_settlements()
    incidents = ws.list_incidents()
    queue = get_operator_action_queue(state_mgr)

    total_cap = sum(c.capacity_q for h in state_mgr.hubs for c in h.chambers) or 1.0
    total_occ = sum(c.occupied_q for h in state_mgr.hubs for c in h.chambers)

    return {
        "counts": {
            "active_lots": len(state_mgr.lots),
            "pending_collections": sum(1 for c in collections if c.status == "REQUESTED"),
            "active_consignments": sum(1 for c in consignments if c.status not in ("SETTLED", "CANCELLED")),
            "pending_storage_bookings": sum(1 for b in bookings if b.status == "REQUESTED"),
            "available_vehicles": sum(1 for v in vehicles if v.available),
            "active_trips": sum(1 for t in trips if t.status not in ("DELIVERED", "CANCELLED", "RETURNED")),
            "open_incidents": sum(1 for i in incidents if i.status != "RESOLVED"),
            "pending_settlements_inr": round(sum(max(0.0, s.net_distributable_inr - s.paid_amount_inr) for s in settlements), 2),
            "storage_utilization_pct": round((total_occ / total_cap) * 100, 1),
        },
        "action_queue": queue,
        "collections": [c.model_dump() for c in collections],
        "consignments": [c.model_dump() for c in consignments],
        "buyer_orders": [o.model_dump() for o in orders],
        "storage_bookings": [b.model_dump() for b in bookings],
        "vehicles": [v.model_dump() for v in vehicles],
        "trips": [t.model_dump() for t in trips],
        "settlements": [s.model_dump() for s in settlements],
        "incidents": [i.model_dump() for i in incidents],
    }


def act_on_incident(
    state_mgr: ShelfZeroStateManager,
    incident_id: str,
    req: IncidentActionRequest,
    actor_id: str,
    actor_role: ProductRole,
) -> OperatorIncidentRecord:
    try:
        inc = ws.update_incident(
            incident_id=incident_id,
            status=req.status,
            assigned_role=req.assigned_role,
            assigned_action=req.assigned_action,
            rescue_tier=req.rescue_tier,
            outcome=req.outcome,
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

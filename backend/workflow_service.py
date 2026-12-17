"""Shared 5-role connected supply-chain orchestration service for ShelfZero."""
from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException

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
                new_status=rec.status,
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

    with inv._TX_LOCK:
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
                inv.reserve_inventory_resource(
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
    actor_name: Optional[str] = None,
) -> BuyerOrderRecord:
    con = ws.get_consignment(consignment_id)
    if not con:
        raise HTTPException(status_code=404, detail=f"Consignment '{consignment_id}' not found")
    if con.status == "CANCELLED":
        raise HTTPException(status_code=409, detail=f"Consignment '{consignment_id}' is cancelled.")
    if actor_role == "buyer":
        if req.buyer_id and req.buyer_id != actor_id:
            raise HTTPException(status_code=403, detail=f"Buyers may only place orders under their own org ID ('{actor_id}').")
        if con.buyer_id and con.buyer_id != actor_id:
            raise HTTPException(status_code=403, detail="Consignment is committed to a different buyer.")
    eff_buyer_id = actor_id if actor_role == "buyer" else req.buyer_id

    buyer = next((b for b in state_mgr.secondary_buyers if b.buyer_id == eff_buyer_id), None)
    buyer_name = buyer.name if buyer else (actor_name or eff_buyer_id)
    agreed_q = req.agreed_qty_q if req.agreed_qty_q is not None else con.total_qty_q
    if agreed_q <= 0 or agreed_q > con.total_qty_q + 1e-6:
        raise HTTPException(status_code=400, detail=f"Order quantity must be between 0.1q and {con.total_qty_q}q.")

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
    cur = ws.get_buyer_order(order_id)
    if not cur:
        raise HTTPException(status_code=404, detail=f"Buyer order '{order_id}' not found")
    if actor_role == "buyer" and cur.buyer_id != actor_id:
        raise HTTPException(status_code=403, detail=f"Buyer '{actor_id}' is not authorized to update order '{order_id}'.")
    if cur.status in ("COMPLETED", "PARTIALLY_FULFILLED") and req.status in ("CANCELLED", "REJECTED"):
        raise HTTPException(status_code=409, detail=f"Cannot cancel or reject already finalized buyer order '{order_id}' ({cur.status}).")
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
            ratio = float(order.received_qty_q) / total_alloc
            for item in con.items:
                item_inv = inv.get_inventory_lot(item.lot_id)
                if item_inv and (item_inv.allocated_qty_q > 0 or item_inv.dispatched_qty_q > 0):
                    updated_inv = inv.record_dispatch_and_delivery(
                        lot_id=item.lot_id,
                        phase="DELIVERED",
                        qty_q=item.allocated_qty_q,
                        actor_id=actor_id,
                        actor_role=actor_role,
                        location=order.buyer_name,
                        received_qty_q=round(item.allocated_qty_q * ratio, 2),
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

    # Crop compatibility & hub setting checks
    setting = state_mgr.storage_crop_settings.get((hub.hub_id, lot.crop))
    if setting is not None and not setting.accepted:
        raise HTTPException(status_code=409, detail=f"{hub.name} is currently not accepting {lot.crop}.")
    compat_issue = state_mgr.check_crop_chamber_compatibility_issue(lot.crop, chamber)
    if compat_issue:
        raise HTTPException(status_code=409, detail=compat_issue)

    qty = req.requested_qty_q if req.requested_qty_q is not None else lot.quantity_q
    if qty <= 0 or qty > lot.quantity_q + 1e-6:
        raise HTTPException(status_code=400, detail=f"Requested quantity ({qty}q) must be between 0.1q and {lot.quantity_q}q.")
    tier_tariffs = {"ambient": 0.0, "zecc": 5.0, "evaporative": 8.5, "solar": 18.0, "cold": 36.0, "reefer": 32.0}
    tariff = tier_tariffs.get(chamber.storage_tier, 8.5)

    with inv._TX_LOCK:
        inv.ensure_inventory_lot(
            lot_id=lot.lot_id,
            farmer_id=lot.farmer_id,
            crop=lot.crop,
            grade=lot.grade,
            quantity_q=lot.quantity_q,
            location=lot.location.node_id,
            status=lot.status,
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
            )
            inv.reserve_inventory_resource(
                lot_id=lot.lot_id,
                resource_type="storage_chamber",
                resource_id=chamber.chamber_id,
                quantity_q=qty,
                requester_id=actor_id,
                requester_role=actor_role,
                status="REQUESTED",
                external_ref_id=bkg.booking_id,
                resource_capacity_q=chamber.capacity_q,
                resource_occupied_q=chamber.occupied_q,
                reason=f"Storage requested ({qty}q in {chamber.name})",
            )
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
    target_chamber_id = req.chamber_id
    target_hub_id: Optional[str] = None
    if target_chamber_id:
        ch = state_mgr._find_chamber(target_chamber_id)
        if not ch:
            raise HTTPException(status_code=404, detail=f"Chamber '{target_chamber_id}' not found")
        hub = next((h for h in state_mgr.hubs if any(c.chamber_id == target_chamber_id for c in h.chambers)), None)
        target_hub_id = hub.hub_id if hub else None

    with inv._TX_LOCK:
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
            except ValueError:
                pass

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
            owner_id=veh.owner_id,
        )

        for lid in req.lot_ids:
            lot = state_mgr.lots[lid]
            inv.ensure_inventory_lot(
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
                    quantity_q=lot.quantity_q,
                    requester_id=actor_org_id or actor_id,
                    requester_role=actor_role,
                    status="CONFIRMED",
                    external_ref_id=f"{trip.trip_id}:{lid}",
                    reason=f"Assigned to dispatch trip {trip.trip_id}",
                )
            except ValueError as exc:
                ws.update_trip(trip.trip_id, status="CANCELLED", proof_note=str(exc))
                raise HTTPException(status_code=409, detail=str(exc)) from exc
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

    total_trip_q = trip.total_qty_q or 1.0
    delivery_ratio = (
        float(trip.received_qty_q) / total_trip_q
        if trip.status == "DELIVERED" and trip.received_qty_q is not None
        else 1.0
    )

    for lid in trip.lot_ids:
        lot = state_mgr.lots.get(lid)
        if lot:
            if trip.status in ("PICKED_UP", "IN_TRANSIT", "ARRIVED") and cur.status not in ("PICKED_UP", "IN_TRANSIT", "ARRIVED"):
                inv.transition_reservation(
                    external_ref_id=f"{trip.trip_id}:{lid}",
                    resource_type="transport_trip",
                    new_status="ACTIVE",
                    actor_id=actor_id,
                    actor_role=actor_role,
                )
                inv.record_dispatch_and_delivery(
                    lot_id=lid,
                    phase="DISPATCHED",
                    qty_q=lot.quantity_q,
                    actor_id=actor_id,
                    actor_role=actor_role,
                    location=trip.origin_id,
                    reason=f"Dispatched on {trip.trip_id}",
                )
            elif trip.status == "DELIVERED" and cur.status != "DELIVERED":
                inv.transition_reservation(
                    external_ref_id=f"{trip.trip_id}:{lid}",
                    resource_type="transport_trip",
                    new_status="COMPLETED",
                    actor_id=actor_id,
                    actor_role=actor_role,
                )
                inv.record_dispatch_and_delivery(
                    lot_id=lid,
                    phase="DELIVERED",
                    qty_q=lot.quantity_q,
                    actor_id=actor_id,
                    actor_role=actor_role,
                    location=trip.destination_id,
                    received_qty_q=round(lot.quantity_q * delivery_ratio, 2),
                    reason=f"Delivered to {trip.receiver_name or trip.destination_id}",
                )
            elif trip.status in ("CANCELLED", "RETURNED") and cur.status not in ("CANCELLED", "RETURNED"):
                inv.transition_reservation(
                    external_ref_id=f"{trip.trip_id}:{lid}",
                    resource_type="transport_trip",
                    new_status="CANCELLED",
                    actor_id=actor_id,
                    actor_role=actor_role,
                )
                if cur.status in ("PICKED_UP", "IN_TRANSIT", "ARRIVED"):
                    inv.record_dispatch_and_delivery(
                        lot_id=lid,
                        phase="RETURNED",
                        qty_q=lot.quantity_q,
                        actor_id=actor_id,
                        actor_role=actor_role,
                        location=trip.origin_id,
                        reason=f"Trip {trip.trip_id} {trip.status.lower()}",
                    )
            if trip.status in ("PICKED_UP", "IN_TRANSIT", "ARRIVED"):
                lot.status = "IN_TRANSIT"
            elif trip.status == "DELIVERED":
                lot.status = "DELIVERED"
            elif trip.status == "DELAYED":
                lot.status = "DELAYED"
            elif trip.status in ("CANCELLED", "RETURNED"):
                lot.status = "READY_FOR_DISPATCH"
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
    demands = ws.list_buyer_demands()
    bookings = ws.list_storage_bookings()
    fbk_storage = [b for b in state_mgr.farmer_bookings.values() if b.type == "storage"]
    vehicles = ws.list_vehicles()
    trips = ws.list_trips()
    shared_trips = state_mgr.get_shared_trips()
    listings = state_mgr.get_listings()
    settlements = ws.list_settlements()
    incidents = ws.list_incidents()
    queue = get_operator_action_queue(state_mgr)

    total_cap = sum(c.capacity_q for h in state_mgr.hubs for c in h.chambers) or 1.0
    total_occ = sum(c.occupied_q for h in state_mgr.hubs for c in h.chambers)

    return {
        "counts": {
            "active_lots": len(state_mgr.lots),
            "pending_collections": sum(1 for c in collections if c.status == "REQUESTED") + sum(1 for l in listings if l.status == "LISTED"),
            "active_consignments": sum(1 for c in consignments if c.status not in ("SETTLED", "CANCELLED")),
            "pending_storage_bookings": sum(1 for b in bookings if b.status == "REQUESTED") + sum(1 for b in fbk_storage if b.status == "REQUESTED"),
            "available_vehicles": sum(1 for v in vehicles if v.available),
            "active_trips": sum(1 for t in trips if t.status not in ("DELIVERED", "CANCELLED", "RETURNED")) + len(shared_trips),
            "open_incidents": sum(1 for i in incidents if i.status != "RESOLVED"),
            "pending_settlements_inr": round(sum(max(0.0, s.net_distributable_inr - s.paid_amount_inr) for s in settlements), 2),
            "storage_utilization_pct": round((total_occ / total_cap) * 100, 1),
            "open_buyer_demands": sum(1 for d in demands if d.status == "OPEN"),
            "active_listings": sum(1 for l in listings if l.status != "REJECTED"),
        },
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
    avail = inv_lot.available_qty_q if inv_lot else lot.quantity_q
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


def create_collective_proposal(
    state_mgr: ShelfZeroStateManager,
    req: CollectiveCreateRequest,
    actor_id: str,
    actor_role: ProductRole,
    farmer_ctx_id: Optional[str] = None,
) -> CollectiveRecord:
    if not req.members:
        raise HTTPException(status_code=400, detail="Select at least one lot to form a collective.")
    crops: set[str] = set()
    prepared: List[Dict[str, Any]] = []
    seen_lots: set[str] = set()

    for m in req.members:
        if m.lot_id in seen_lots:
            raise HTTPException(status_code=400, detail=f"Duplicate lot {m.lot_id} in collective.")
        seen_lots.add(m.lot_id)
        if m.lot_id not in state_mgr.lots:
            raise HTTPException(status_code=404, detail=f"Lot '{m.lot_id}' not found")
        lot = state_mgr.lots[m.lot_id]
        inv_lot = inv.ensure_inventory_lot(
            lot_id=lot.lot_id, farmer_id=lot.farmer_id, crop=lot.crop, grade=lot.grade,
            quantity_q=lot.quantity_q, location=lot.location.node_id, status=lot.status,
        )
        qty = float(m.contributed_qty_q) if m.contributed_qty_q is not None else float(inv_lot.available_qty_q)
        if qty <= 0 or qty > inv_lot.available_qty_q + 1e-6:
            raise HTTPException(status_code=409, detail=f"Lot {lot.lot_id} has {inv_lot.available_qty_q:.2f}q available; cannot propose {qty:.2f}q.")
        crops.add(lot.crop)
        # Explicit consent required per farmer; only automatically consented if the creating farmer owns this lot
        auto_consent = "CONSENTED" if (actor_role == "farmer" and farmer_ctx_id == lot.farmer_id) else "PENDING"
        prepared.append({
            "lot_id": lot.lot_id,
            "farmer_id": lot.farmer_id,
            "farmer_name": lot.farmer_name,
            "village": lot.village or lot.location.node_id,
            "contributed_qty_q": qty,
            "consent_status": auto_consent,
        })

    if len(crops) > 1:
        raise HTTPException(status_code=409, detail="Collective members must share the same crop type to maintain crop-safe transport & pooled sale.")

    colv = ws.create_collective(
        organizer_id=actor_id,
        organizer_role=actor_role,
        title=req.title,
        crop=next(iter(crops)),
        destination_id=req.destination_id,
        buyer_demand_id=req.buyer_demand_id,
        buyer_id=req.buyer_id,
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
    if actor_role == "farmer":
        if not farmer_ctx_id or member.farmer_id != farmer_ctx_id:
            raise HTTPException(status_code=403, detail="You may only submit consent for your own farmer lot.")
    elif actor_role != "operator":
        raise HTTPException(status_code=403, detail="Only the owning farmer (or corridor operator) may grant farmer consent.")

    if colv.status in ("COMMITTED", "SETTLED", "CANCELLED"):
        raise HTTPException(status_code=409, detail=f"Cannot modify consent after collective is {colv.status}.")

    updated = ws.update_collective_member_consent(collective_id, req.lot_id, req.consent_status)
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

    upd = ws.update_collective_plan_and_economics(
        collective_id=collective_id,
        vehicle_id=veh_id,
        route_plan=route_plan,
        member_economics=econ,
        status="PLANNED",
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
    if colv.status == "COMMITTED":
        raise HTTPException(status_code=409, detail=f"Collective '{collective_id}' is already committed.")

    consented = [m for m in colv.members if m.consent_status == "CONSENTED"]
    if not consented:
        raise HTTPException(status_code=409, detail="Cannot convert collective: zero farmers have granted consent.")

    route_plan = colv.route_plan
    econ_map: Dict[str, Dict[str, float]] = {}
    veh_id = colv.vehicle_id
    if not route_plan or not route_plan.get("vehicle_id"):
        try:
            route_plan, econ_map, veh_id = plan_collective_transport_and_economics(state_mgr, colv)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        veh_id = veh_id or route_plan.get("vehicle_id")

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
    )

    trip: Optional[TransportTripRecord] = None
    if veh_id:
        tot_freight = round(sum(float(m.expected_transport_inr or (m.contributed_qty_q * 200.0)) for m in consented), 2)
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

    order: Optional[BuyerOrderRecord] = None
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

    if not econ_map:
        econ_map = {
            m.lot_id: {
                "expected_gross_inr": m.expected_gross_inr,
                "expected_transport_inr": m.expected_transport_inr,
                "expected_other_fees_inr": m.expected_other_fees_inr,
                "expected_net_inr": m.expected_net_inr,
            }
            for m in consented
        }

    upd = ws.update_collective_plan_and_economics(
        collective_id=collective_id,
        vehicle_id=veh_id,
        route_plan=route_plan or {},
        member_economics=econ_map,
        status="COMMITTED",
        consignment_id=con.consignment_id,
    )
    return {
        "collective": upd.model_dump(),
        "consignment": con.model_dump(),
        "trip": trip.model_dump() if trip else None,
        "buyer_order": order.model_dump() if order else None,
    }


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
    for ev in reversed(events):
        structured_events.append({
            "event_id": ev.event_id,
            "ts": ev.ts,
            "actor": "Redacted Participant" if (public_mode and ev.actor_role == "farmer" and not consent.share_farmer_name) else ev.actor_id,
            "organization": ev.actor_role.upper(),
            "event_type": ev.event_type,
            "source": ev.source,
            "evidence_ref": ev.entity_id,
            "details": "Farmer identity redacted (private by default)" if (public_mode and ev.event_type == "HARVEST_LOGGED" and not consent.share_farmer_name) else ev.details,
        })

    # Include inventory movements as structured custody events if any aren't already mirrored
    for m in movements:
        structured_events.append({
            "event_id": m.movement_id,
            "ts": m.created_at,
            "actor": "Producer" if (public_mode and m.actor_role == "farmer" and not consent.share_farmer_name) else m.actor_id,
            "organization": m.actor_role.upper(),
            "event_type": f"INV_{m.movement_type}",
            "source": "inventory_ledger",
            "evidence_ref": m.reservation_id or m.plan_group_id or m.movement_id,
            "details": m.reason,
        })

    integrity_notice = (
        "SHA-256 hash chaining and QR verification prove cryptographic integrity and sequencing of recorded ledger "
        "entries since capture; they do NOT independently prove the physical truthfulness of unverified origin claims."
    )

    farmer_identity = {
        "farmer_name": lot.farmer_name if (not public_mode or consent.share_farmer_name) else "Verified Smallholder (Private)",
        "village": (lot.village or "Nashik Corridor") if (not public_mode or consent.share_village) else "Nashik District (Region Only)",
        "consent": consent.model_dump(),
    }

    payload: Dict[str, Any] = {
        "lot_id": lot.lot_id,
        "parent_lot_id": inv_lot.parent_lot_id if inv_lot else lot.parent_lot_id,
        "root_lot_id": inv_lot.root_lot_id if inv_lot else (lot.root_lot_id or lot.lot_id),
        "crop": lot.crop,
        "variety": DEFAULT_VARIETY_BY_CROP.get(lot.crop, lot.crop),
        "grade": lot.grade,
        "harvest_ts": lot.harvest_ts,
        "quantity_q": lot.quantity_q,
        "status": lot.status,
        "risk_status": lot.risk_status,
        "farmer_identity": farmer_identity,
        "observations": {
            "latest_temp_c": lot.temp_c,
            "latest_rh_pct": lot.rh_pct,
            "storage_tier": lot.storage_tier,
            "data_origin": "LIVE_REAL" if lot.is_real_batch else "SEEDED_DEMO",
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
            {**b.model_dump(), "details": f"{b.stage} verified at {b.ts}"} if (b.stage == "HARVEST_LOGGED" and not consent.share_farmer_name) else b.model_dump()
            for b in base_pp.blocks
        ],
        "structured_events": structured_events,
        "integrity_disclaimer": integrity_notice,
        "public_redacted": public_mode,
    }
    return payload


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
    for lot in sorted_lots:
        if farmer_id and not (lot.is_real_batch and lot.farmer_id == farmer_id):
            continue
        inv_lot = inv.get_inventory_lot(lot.lot_id)
        avail_q = inv_lot.available_qty_q if inv_lot else lot.quantity_q
        if avail_q <= 0 or lot.status in ("SOLD", "DELIVERED", "SETTLED", "PAID", "DISPOSED"):
            continue
        prior_ops = [op for op in ws.list_rescue_operations(lot_id=lot.lot_id) if op.status in ("APPROVED", "IN_TRANSIT", "COMPLETED", "DISPOSED")]
        already_rescued = lot.status == "RESCUED" or lot.rescue_tier_applied is not None or len(prior_ops) > 0
        safety = assess_lot_safety_eligibility(lot)
        options = compute_rescue_cascade_options(
            lot=lot,
            markets=state_mgr.markets,
            buyers=state_mgr.secondary_buyers,
            crops_cfg=state_mgr.crops_cfg,
            forecast=forecast,
        )
        # Annotate options with safety suitability & live persisted remaining capacity
        annotated_opts: List[Dict[str, Any]] = []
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
            d["eligible_for_safety"] = eligible_safe and (buyer is None or d.get("remaining_capacity_q", 999) >= avail_q - 1e-6)
            d["safety_note"] = safety_note
            annotated_opts.append(d)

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
    return {
        "surplus_lots": surplus_lots,
        "buyer_capacities": [c.model_dump() for c in caps.values()],
        "rescue_operations": ops,
        "totals": {
            "recovered_qty_q": round(sum(o["quantity_q"] for o in ops if o["status"] in ("APPROVED", "COMPLETED")), 2),
            "value_recovered_inr": round(sum(o["salvage_value_inr"] for o in ops if o["status"] in ("APPROVED", "COMPLETED")), 2),
            "disposed_spoilage_q": round(sum(o["spoilage_loss_q"] for o in ops), 2),
        },
    }


def execute_rescue_operation(
    state_mgr: ShelfZeroStateManager,
    lot_id: str,
    req: RescueExecuteRequest,
    actor_id: str,
    actor_role: ProductRole,
    farmer_ctx_id: Optional[str] = None,
) -> RescueOperationRecord:
    if lot_id not in state_mgr.lots:
        raise HTTPException(status_code=404, detail=f"Lot '{lot_id}' not found")
    lot = state_mgr.lots[lot_id]
    if actor_role == "farmer" and farmer_ctx_id and lot.farmer_id != farmer_ctx_id:
        raise HTTPException(status_code=403, detail="You may only approve rescue actions for your own crop lot.")

    with inv._TX_LOCK:
        # Strict repeat-rescue prevention
        prior_ops = [op for op in ws.list_rescue_operations(lot_id=lot_id) if op.status in ("APPROVED", "IN_TRANSIT", "COMPLETED", "DISPOSED")]
        if lot.status in ("RESCUED", "DISPOSED") or lot.rescue_tier_applied is not None or prior_ops:
            raise HTTPException(
                status_code=409,
                detail=f"Lot '{lot_id}' has already been rescued/disposed (repeat rescue blocked).",
            )

        inv_lot = inv.ensure_inventory_lot(
            lot_id=lot.lot_id, farmer_id=lot.farmer_id, crop=lot.crop, grade=lot.grade,
            quantity_q=lot.quantity_q, location=lot.location.node_id, status=lot.status,
        )
        qty = req.quantity_q if req.quantity_q is not None else float(inv_lot.available_qty_q)
        if qty <= 0 or qty > inv_lot.available_qty_q + 1e-6:
            raise HTTPException(
                status_code=409,
                detail=f"Insufficient available quantity ({inv_lot.available_qty_q:.2f}q) on '{lot_id}' for rescue.",
            )

        safety = assess_lot_safety_eligibility(lot)

        # Tier 5: Record unavoidable spoilage / composting disposal
        if req.tier == 5 or req.action == "DISPOSE":
            inv.adjust_inventory_lot(
                lot_id=lot_id,
                adjustment_type="spoilage_loss",
                qty_q=qty,
                reason=req.notes or "Recorded unavoidable post-harvest spoilage / safe disposal",
                actor_id=actor_id,
                actor_role=actor_role,
            )
            lot.status = "DISPOSED"
            _persist_lot(lot)
            rec = ws.create_rescue_operation(
                lot_id=lot_id,
                tier=5,
                target_id="DISPOSAL-COMPOST",
                target_name="Bio-Compost / Safe Disposal Log",
                target_category="disposal",
                quantity_q=qty,
                unit_price_inr_q=0.0,
                salvage_value_inr=0.0,
                loss_avoided_inr=0.0,
                food_saved_kg=0.0,
                edibility_class=safety["safety_tier"],
                status="DISPOSED",
                spoilage_loss_q=qty,
                actor_id=actor_id,
                notes=req.notes or "Unavoidable spoilage logged safely",
            )
            _record_lot_and_workflow_event(
                state_mgr, "rescue_operation", rec.rescue_id, "RESCUE_DISPOSAL_LOGGED",
                actor_id, actor_role, f"Logged {qty}q spoilage/disposal ({rec.notes})", lot_id=lot_id,
            )
            return rec

        # Tier 1-4 safety gating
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

        forecast = state_mgr.get_availability_forecast()
        options = compute_rescue_cascade_options(
            lot=lot, markets=state_mgr.markets, buyers=state_mgr.secondary_buyers,
            crops_cfg=state_mgr.crops_cfg, forecast=forecast,
        )
        chosen = next((o for o in options if o.tier == req.tier), None)
        eff_target_id = req.target_id or (chosen.target_id if chosen else "")
        buyer = next((b for b in state_mgr.secondary_buyers if b.buyer_id == eff_target_id), None)

        if buyer is not None:
            if buyer.category == "food_bank" and not safety["human_edible_eligible"]:
                raise HTTPException(
                    status_code=409,
                    detail="Unsafe produce cannot be routed to human food bank redistribution; select animal feed or Tier-5 disposal.",
                )
            if req.tier == 4 and buyer.category == "animal_feed" and not safety["feed_eligible"]:
                raise HTTPException(status_code=409, detail="Lot flagged unsafe for animal feed; use Tier-5 disposal.")
            try:
                cap_after = ws.adjust_buyer_capacity(buyer.buyer_id, qty)
                buyer.intake_capacity_q = cap_after.remaining_capacity_q
            except ValueError as exc:
                raise HTTPException(status_code=409, detail=str(exc)) from exc
            target_name = buyer.name
            target_cat = buyer.category
            unit_p = float(buyer.offer_inr_per_q.get(lot.crop, chosen.unit_price_inr_per_q if chosen else 0.0))
        elif chosen is not None:
            if not chosen.feasible:
                raise HTTPException(status_code=409, detail=f"Rescue tier {req.tier} infeasible: {chosen.reason}")
            target_name = chosen.target_name
            target_cat = "apmc_mandi"
            unit_p = chosen.unit_price_inr_per_q
        else:
            raise HTTPException(status_code=404, detail=f"No valid rescue destination found for tier {req.tier}")

        salvage_val = round(unit_p * qty, 2)
        loss_avoid = round(chosen.loss_avoided_inr * (qty / max(0.1, lot.quantity_q)), 2) if chosen else salvage_val
        food_kg = round(qty * 100.0, 1) if (safety["human_edible_eligible"] or safety["processing_eligible"]) else 0.0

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

        final_status = "COMPLETED" if req.action == "COMPLETE" else "APPROVED"
        if req.action == "COMPLETE":
            inv.record_dispatch_and_delivery(
                lot_id=lot_id, phase="DELIVERED", qty_q=qty,
                actor_id=actor_id, actor_role=actor_role,
                location=target_name, received_qty_q=qty,
                reason=f"Rescue fulfilled at {target_name}",
            )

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
            actor_id=actor_id,
            notes=req.notes or (chosen.reason if chosen else "Surplus recovery"),
        )
        lot.status = "RESCUED"
        lot.rescue_tier_applied = req.tier
        lot.destination_id = eff_target_id or lot.destination_id
        _persist_lot(lot)
        _record_lot_and_workflow_event(
            state_mgr, "rescue_operation", rec.rescue_id, f"RESCUE_TIER_{req.tier}_{final_status}",
            actor_id, actor_role, f"Rescued {qty}q to {target_name} (est salvage ₹{salvage_val:,.0f})",
            lot_id=lot_id,
        )
        return rec


def update_rescue_operation_svc(
    state_mgr: ShelfZeroStateManager,
    rescue_id: str,
    status: str,
    notes: str,
    actor_id: str,
    actor_role: ProductRole,
) -> RescueOperationRecord:
    with inv._TX_LOCK:
        ops = ws.list_rescue_operations()
        cur = next((o for o in ops if o.rescue_id == rescue_id), None)
        if not cur:
            raise HTTPException(status_code=404, detail=f"Rescue operation '{rescue_id}' not found")
        if cur.status == status:
            return cur
        if cur.status in ("COMPLETED", "DISPOSED", "CANCELLED"):
            raise HTTPException(status_code=409, detail=f"Rescue operation '{rescue_id}' is already finalized ({cur.status}).")

        if status == "COMPLETED":
            inv.record_dispatch_and_delivery(
                lot_id=cur.lot_id, phase="DELIVERED", qty_q=cur.quantity_q,
                actor_id=actor_id, actor_role=actor_role,
                location=cur.target_name, received_qty_q=cur.quantity_q,
                reason=f"Completed rescue recovery {rescue_id} at {cur.target_name}",
            )
        elif status == "CANCELLED":
            inv.transition_reservation(
                external_ref_id=f"RSC-HOLD-{cur.lot_id}",
                resource_type="consignment",
                new_status="CANCELLED",
                actor_id=actor_id,
                actor_role=actor_role,
                reason=notes or "Rescue operation cancelled",
            )
            buyer = next((b for b in state_mgr.secondary_buyers if b.buyer_id == cur.target_id), None)
            if buyer is not None:
                try:
                    cap_after = ws.adjust_buyer_capacity(buyer.buyer_id, -cur.quantity_q)
                    buyer.intake_capacity_q = cap_after.remaining_capacity_q
                except Exception:
                    pass
            if cur.lot_id in state_mgr.lots:
                lot = state_mgr.lots[cur.lot_id]
                lot.status = "HARVESTED"
                lot.rescue_tier_applied = None
                _persist_lot(lot)

        upd = ws.update_rescue_operation_status(rescue_id, status, notes=notes)
        _record_lot_and_workflow_event(
            state_mgr, "rescue_operation", upd.rescue_id, f"RESCUE_{status}",
            actor_id, actor_role, f"Rescue {rescue_id} -> {status}", lot_id=cur.lot_id,
        )
        return upd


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

    lot_nodes = [
        {
            "lot_id": l.lot_id,
            "farmer_name": l.farmer_name,
            "crop": l.crop,
            "quantity_q": l.quantity_q,
            "available_qty_q": inv_by_id[l.lot_id].available_qty_q if l.lot_id in inv_by_id else l.quantity_q,
            "status": l.status,
            "risk_status": l.risk_status,
            "effective_rsl_hours": l.effective_rsl_hours,
            "lat": l.location.lat,
            "lng": l.location.lng,
            "location_node": l.location.node_id,
            "destination_id": l.destination_id,
            "data_origin": "LIVE_REAL" if l.is_real_batch else "SEEDED_DEMO",
        }
        for l in filtered_lots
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
        "markets": [
            {**m.model_dump(), "data_origin": "HISTORICAL_AND_OSRM_GEO"} for m in state_mgr.markets
        ],
        "buyers": [
            {**b.model_dump(), "data_origin": "SEEDED_CORRIDOR_BUYER"} for b in state_mgr.secondary_buyers
        ],
        "buyer_demands": [d.model_dump() for d in demands],
        "trucks": [
            {**t.model_dump(), "data_origin": "SIMULATED_TELEMETRY" if state_mgr.virtual_mode else "LIVE_IOT"}
            for t in state_mgr.trucks.values()
        ],
        "trips": [t.model_dump() for t in ws.list_trips()],
        "shared_trips": [s.model_dump() for s in state_mgr.get_shared_trips()],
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

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

ProductRole = Literal["farmer", "aggregator", "buyer", "storage", "transport", "operator"]

CollectionStatus = Literal[
    "OFFERED",  # a farmer group asked for the crop; nothing moves until the farmer says yes
    "REQUESTED",
    "ACCEPTED",
    "PARTIALLY_ACCEPTED",
    "REJECTED",
    "COLLECTED",
    "CANCELLED",
]

ConsignmentStatus = Literal[
    "DRAFT",
    "READY_FOR_BUYER",
    "ORDER_PENDING",
    "ORDER_ACCEPTED",
    "IN_STORAGE",
    "READY_FOR_DISPATCH",
    "IN_TRANSIT",
    "DELIVERED",
    "SETTLED",
    "CANCELLED",
]

BuyerOrderStatus = Literal[
    "DRAFT",
    "OFFER_PENDING",
    "ACCEPTED",
    "REJECTED",
    "PARTIALLY_FULFILLED",
    "COMPLETED",
    "DISPUTED",
    "CANCELLED",
]

StorageBookingStatus = Literal[
    "REQUESTED",
    "APPROVED",
    "REJECTED",
    "RECEIVED_IN_STORAGE",
    "RELEASE_REQUESTED",
    "RELEASED",
    "CANCELLED",
]

TripStatus = Literal[
    "ASSIGNED",
    "DRIVER_ACCEPTED",
    "PICKUP_STARTED",
    "PICKED_UP",
    "IN_TRANSIT",
    "ARRIVED",
    "DELIVERED",
    "DELAYED",
    "FAILED_DELIVERY",
    "CANCELLED",
    "RETURNED",
]

SettlementStatus = Literal["PENDING", "PARTIALLY_PAID", "PAID"]
IncidentStatus = Literal["OPEN", "TASK_ASSIGNED", "IN_PROGRESS", "RESOLVED"]


class FarmerPlanConfirmRequest(BaseModel):
    option_id: str
    action_type: str = "sell_now"
    label: str
    buyer_name: str = ""
    target_market: str = ""
    storage_tier: str = "ambient"
    hold_days: int = 0
    expected_gross_inr: float = 0.0
    estimated_charges_inr: float = 0.0
    expected_net_inr: float = 0.0
    data_source: str = "ShelfZero Decision Engine"
    data_date: str = "2025-10-30"
    request_collection: bool = True


class FarmerPlanRecord(BaseModel):
    lot_id: str
    farmer_id: str
    option_id: str
    action_type: str
    label: str
    buyer_name: str
    target_market: str
    storage_tier: str
    hold_days: int
    expected_gross_inr: float
    estimated_charges_inr: float
    expected_net_inr: float
    data_source: str
    data_date: str
    confirmed_at: str
    requires_reapproval: bool = False


class CollectionRequestCreate(BaseModel):
    lot_id: str
    requested_qty_q: Optional[float] = None
    proposed_pickup_ts: Optional[str] = None
    destination_id: Optional[str] = None
    notes: str = ""


class CollectionRequestAction(BaseModel):
    status: CollectionStatus
    accepted_qty_q: Optional[float] = None
    proposed_pickup_ts: Optional[str] = None
    reason: str = ""


class CollectionRequestRecord(BaseModel):
    request_id: str
    lot_id: str
    farmer_id: str
    farmer_name: str
    aggregator_id: str
    crop: str
    grade: str
    village: str
    requested_qty_q: float
    accepted_qty_q: float
    proposed_pickup_ts: str
    destination_id: str
    status: CollectionStatus
    reason: str = ""
    initiated_by: str = "farmer"
    from_name: str = ""
    offer_rate_inr_q: Optional[float] = None
    buyer_demand_id: str = ""
    buyer_name: str = ""
    responded_at: Optional[str] = None
    created_at: str
    updated_at: str


class ConsignmentAllocationInput(BaseModel):
    lot_id: str
    allocated_qty_q: float


class ConsignmentCreateRequest(BaseModel):
    allocations: List[ConsignmentAllocationInput]
    destination_id: str
    buyer_id: Optional[str] = None
    target_window: str = "Next 24 hours"
    notes: str = ""


class ConsignmentItemRecord(BaseModel):
    item_id: str
    consignment_id: str
    lot_id: str
    farmer_id: str
    farmer_name: str
    allocated_qty_q: float
    grade: str
    pickup_status: str
    created_at: str


class ConsignmentRecord(BaseModel):
    consignment_id: str
    aggregator_id: str
    buyer_id: Optional[str] = None
    destination_id: str
    crop: str
    grade: str
    target_window: str
    status: ConsignmentStatus
    total_qty_q: float
    remaining_qty_q: float = 0.0
    procurement_eligible: bool = True
    items: List[ConsignmentItemRecord] = Field(default_factory=list)
    created_at: str
    updated_at: str


class BuyerDemandCreateRequest(BaseModel):
    crop: Literal["tomato", "onion", "potato"]
    grade: str = "A"
    qty_q: float = Field(..., gt=0.0)
    max_price_inr_q: float = Field(..., gt=0.0)
    destination_id: str = "APMC-PUNE"
    needed_by: str = "Within 48h"
    notes: str = ""


class BuyerDemandUpdateRequest(BaseModel):
    status: Literal["OPEN", "FULFILLED", "CANCELLED"]
    notes: str = ""


class BuyerDemandRecord(BaseModel):
    demand_id: str
    buyer_id: str
    buyer_name: str
    crop: str
    grade: str = "A"
    qty_q: float
    max_price_inr_q: float
    destination_id: str
    needed_by: str
    notes: str = ""
    status: str = "OPEN"
    created_at: str
    updated_at: str


class BuyerOrderCreateRequest(BaseModel):
    buyer_id: str
    agreed_rate_inr_q: float = Field(..., gt=0.0)
    agreed_qty_q: Optional[float] = None
    delivery_deadline: str = "Within 24h"
    terms: str = "Standard mandi quality check on arrival"


class BuyerOrderUpdateRequest(BaseModel):
    status: BuyerOrderStatus
    received_qty_q: Optional[float] = None
    discrepancy_notes: str = ""


class BuyerOrderRecord(BaseModel):
    order_id: str
    consignment_id: str
    buyer_id: str
    buyer_name: str
    crop: str
    agreed_qty_q: float
    received_qty_q: Optional[float] = None
    agreed_rate_inr_q: float
    delivery_deadline: str
    status: BuyerOrderStatus
    terms: str
    discrepancy_qty_q: float = 0.0
    discrepancy_notes: str = ""
    created_at: str
    updated_at: str


class StorageBookingCreateRequest(BaseModel):
    lot_id: str
    chamber_id: str
    consignment_id: Optional[str] = None
    requested_qty_q: Optional[float] = None
    duration_days: int = 3
    notes: str = ""


class StorageBookingUpdateRequest(BaseModel):
    status: StorageBookingStatus
    chamber_id: Optional[str] = None
    received_qty_q: Optional[float] = None
    released_qty_q: Optional[float] = None
    reason: str = ""


class StorageBookingRecord(BaseModel):
    booking_id: str
    lot_id: str
    consignment_id: Optional[str] = None
    farmer_id: str
    farmer_name: str
    hub_id: str
    chamber_id: str
    crop: str
    requested_qty_q: float
    received_qty_q: float = 0.0
    released_qty_q: float = 0.0
    duration_days: int
    tariff_inr_q_day: float
    status: StorageBookingStatus
    reason: str = ""
    intake_ts: Optional[str] = None
    release_ts: Optional[str] = None
    created_at: str
    updated_at: str


class TransportVehicleCreateRequest(BaseModel):
    name: str = Field(..., min_length=1)
    vehicle_type: str = "Insulated Mini-Truck"
    capacity_q: float = Field(default=20.0, gt=0.0)
    cooling_type: str = "ambient"
    driver_name: str = Field(..., min_length=1)
    driver_phone: str = ""
    condition_note: str = "Good condition"


class TransportVehicleRecord(BaseModel):
    vehicle_id: str
    owner_id: str = "TRN-01"
    name: str
    vehicle_type: str
    capacity_q: float
    cooling_type: str
    driver_name: str
    driver_phone: str
    available: bool = True
    condition_note: str = ""
    created_at: str


class TransportTripCreateRequest(BaseModel):
    vehicle_id: str
    consignment_id: Optional[str] = None
    lot_ids: List[str]
    origin_id: str = "HUB-PMP-01"
    destination_id: str = "APMC-PUNE"
    freight_total_inr: float = 0.0
    eta_ts: Optional[str] = None


class TransportTripUpdateRequest(BaseModel):
    status: TripStatus
    eta_ts: Optional[str] = None
    delay_reason: str = ""
    receiver_name: str = ""
    received_qty_q: Optional[float] = None
    discrepancy_notes: str = ""
    proof_note: str = ""


class TransportTripRecord(BaseModel):
    trip_id: str
    owner_id: str = "TRN-01"
    vehicle_id: str
    driver_name: str
    consignment_id: Optional[str] = None
    lot_ids: List[str]
    origin_id: str
    destination_id: str
    total_qty_q: float
    freight_total_inr: float
    freight_per_q_inr: float
    status: TripStatus
    eta_ts: Optional[str] = None
    delay_reason: str = ""
    receiver_name: str = ""
    received_qty_q: Optional[float] = None
    discrepancy_qty_q: float = 0.0
    discrepancy_notes: str = ""
    proof_note: str = ""
    created_at: str
    updated_at: str


class SettlementCreateRequest(BaseModel):
    consignment_id: str
    order_id: str
    transport_fee_inr: float = Field(default=0.0, ge=0.0)
    storage_fee_inr: float = Field(default=0.0, ge=0.0)
    handling_fee_inr: float = Field(default=0.0, ge=0.0)
    aggregator_commission_pct: float = Field(default=4.0, ge=0.0, le=100.0)
    other_deductions_inr: float = Field(default=0.0, ge=0.0)


class SettlementPaymentCreateRequest(BaseModel):
    amount_inr: float
    method: str = "Manual / Bank Transfer"
    reference: str = ""


class SettlementFarmerShareRecord(BaseModel):
    share_id: str
    settlement_id: str
    lot_id: str
    farmer_id: str
    farmer_name: str
    qty_q: float
    gross_share_inr: float
    deductions_inr: float
    net_due_inr: float
    paid_inr: float
    status: SettlementStatus


class SettlementPaymentRecord(BaseModel):
    payment_id: str
    settlement_id: str
    amount_inr: float
    method: str
    reference: str
    recorded_by: str
    created_at: str


class SettlementRecord(BaseModel):
    settlement_id: str
    consignment_id: str
    order_id: str
    buyer_name: str
    accepted_qty_q: float
    agreed_rate_inr_q: float
    gross_amount_inr: float
    transport_fee_inr: float
    storage_fee_inr: float
    handling_fee_inr: float
    aggregator_commission_inr: float
    other_deductions_inr: float
    net_distributable_inr: float
    paid_amount_inr: float
    status: SettlementStatus
    farmer_shares: List[SettlementFarmerShareRecord] = Field(default_factory=list)
    payments: List[SettlementPaymentRecord] = Field(default_factory=list)
    created_at: str
    updated_at: str


class WorkflowEventRecord(BaseModel):
    event_id: str
    entity_type: str
    entity_id: str
    lot_id: Optional[str] = None
    consignment_id: Optional[str] = None
    event_type: str
    actor_id: str
    actor_role: str
    ts: str
    details: str
    metadata: Dict[str, Any] = Field(default_factory=dict)
    source: str = "manual"


class OperatorIncidentRecord(BaseModel):
    incident_id: str
    crisis_type: str
    severity: str
    target_id: str
    affected_lot_ids: List[str] = Field(default_factory=list)
    consignment_id: Optional[str] = None
    trip_id: Optional[str] = None
    chamber_id: Optional[str] = None
    title: str
    summary: str
    status: IncidentStatus
    assigned_role: Optional[str] = None
    assigned_action: Optional[str] = None
    rescue_tier: Optional[int] = None
    outcome: str = ""
    source: str = "CORRIDOR_EVENT"
    entity_kind: str = "corridor"
    status_reason: str = ""
    created_at: str
    updated_at: str


class OperatorIncidentCreateRequest(BaseModel):
    crisis_type: str = "escalated_risk"
    severity: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] = "HIGH"
    target_id: str
    affected_lot_ids: List[str] = Field(default_factory=list)
    consignment_id: Optional[str] = None
    trip_id: Optional[str] = None
    chamber_id: Optional[str] = None
    title: str
    summary: str
    source: str = "OPERATOR_ESCALATION"
    entity_kind: str = "lot"
    status_reason: str = ""


class IncidentActionRequest(BaseModel):
    status: IncidentStatus = "TASK_ASSIGNED"
    assigned_role: Optional[ProductRole] = None
    assigned_action: str = ""
    rescue_tier: Optional[int] = None
    outcome: str = ""
    status_reason: str = ""


# ---------------------------------------------------------------------------
# P2 Flagship Schemas (Inspections, Consent, Collectives, Rescue Operations)
# ---------------------------------------------------------------------------

class LotInspectionCreateRequest(BaseModel):
    grade: Optional[Literal["A", "B", "C"]] = None
    defects: List[str] = Field(default_factory=list)
    edible_ok: bool = False
    processing_ok: bool = False
    feed_ok: bool = False
    temp_c: Optional[float] = None
    rh_pct: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    notes: str = ""
    source: str = "field_inspection"
    evidence_ref: str = ""


class LotInspectionRecord(BaseModel):
    inspection_id: str
    lot_id: str
    inspector_id: str
    inspector_role: str
    grade: str
    defects: List[str] = Field(default_factory=list)
    edible_ok: bool
    processing_ok: bool
    feed_ok: bool
    temp_c: Optional[float] = None
    rh_pct: Optional[float] = None
    notes: str = ""
    source: str = "field_inspection"
    evidence_ref: str = ""
    created_at: str


class PassportConsentUpdateRequest(BaseModel):
    share_farmer_name: bool = False
    share_village: bool = False


class PassportConsentRecord(BaseModel):
    lot_id: str
    share_farmer_name: bool = False
    share_village: bool = False
    updated_by: str = ""
    updated_at: str


class CollectiveMemberInput(BaseModel):
    lot_id: str
    contributed_qty_q: Optional[float] = Field(default=None, gt=0.0)


class CollectiveCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=120)
    destination_id: str = "APMC-PUNE"
    buyer_demand_id: Optional[str] = None
    buyer_id: Optional[str] = None
    vehicle_id: Optional[str] = None
    members: List[CollectiveMemberInput] = Field(default_factory=list)


class CollectiveConsentRequest(BaseModel):
    lot_id: str
    consent_status: Literal["CONSENTED", "DECLINED", "WITHDRAWN"]


class CollectivePlanTransportRequest(BaseModel):
    vehicle_id: Optional[str] = None
    handling_fee_inr_q: float = 40.0
    agreed_rate_inr_q: Optional[float] = None


class CollectiveMemberRecord(BaseModel):
    member_id: str
    collective_id: str
    lot_id: str
    farmer_id: str
    farmer_name: str
    village: str
    contributed_qty_q: float
    consent_status: Literal["PENDING", "CONSENTED", "DECLINED", "WITHDRAWN"]
    consent_ts: Optional[str] = None
    expected_gross_inr: float = 0.0
    expected_transport_inr: float = 0.0
    expected_other_fees_inr: float = 0.0
    expected_net_inr: float = 0.0
    consignment_id: Optional[str] = None
    settlement_id: Optional[str] = None


class CollectiveRecord(BaseModel):
    collective_id: str
    organizer_id: str
    organizer_role: str
    title: str
    crop: str
    destination_id: str
    buyer_demand_id: Optional[str] = None
    buyer_id: Optional[str] = None
    target_qty_q: float
    vehicle_id: Optional[str] = None
    status: Literal["DRAFT", "OPEN", "PLANNED", "COMMITTED", "SETTLED", "CANCELLED"]
    route_plan: Dict[str, Any] = Field(default_factory=dict)
    members: List[CollectiveMemberRecord] = Field(default_factory=list)
    created_at: str
    updated_at: str


class RescueExecuteRequest(BaseModel):
    tier: Literal[1, 2, 3, 4, 5]
    target_id: Optional[str] = None
    quantity_q: Optional[float] = Field(default=None, gt=0.0)
    action: Literal["APPROVE", "COMPLETE", "DISPOSE"] = "APPROVE"
    disposal_mode: Optional[Literal["COMPOST", "AUTHORIZED_DISPOSAL", "QUARANTINE"]] = None
    authorized_disposal_ref: str = ""
    notes: str = ""
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


class RescueOperationRecord(BaseModel):
    rescue_id: str
    lot_id: str
    tier: int
    target_id: str
    target_name: str
    target_category: str
    quantity_q: float
    unit_price_inr_q: float
    salvage_value_inr: float
    loss_avoided_inr: float
    food_saved_kg: float
    edibility_class: str
    status: Literal["OFFERED", "QUARANTINED", "APPROVED", "DISPATCHED", "IN_TRANSIT", "COMPLETED", "DISPOSED", "CANCELLED"]
    spoilage_loss_q: float = 0.0
    received_qty_q: Optional[float] = None
    recovered_value_inr: Optional[float] = None
    receiver_name: str = ""
    proof_note: str = ""
    idempotency_key: str = ""
    receipt_idempotency_key: str = ""
    actor_id: str
    notes: str = ""
    suggested_by_role: str = ""
    suggested_by_id: str = ""
    suggested_by_name: str = ""
    responded_at: Optional[str] = None
    prev_destination_id: str = ""
    prev_lot_status: str = ""
    created_at: str
    updated_at: str


class BuyerCapacityRecord(BaseModel):
    buyer_id: str
    total_capacity_q: float
    used_capacity_q: float
    remaining_capacity_q: float
    updated_at: str


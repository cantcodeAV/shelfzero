from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


CropType = Literal["tomato", "onion", "potato"]
GradeType = Literal["A", "B", "C"]
StorageTierType = Literal["ambient", "zecc", "evaporative", "solar", "cold", "reefer"]
RiskStatusType = Literal["GREEN", "AMBER", "RED"]
CrisisType = Literal["compressor_fail", "door_open", "highway_jam", "ethylene_alert"]


class Location(BaseModel):
    lat: float
    lng: float
    node_id: str


class RecommendedAction(BaseModel):
    action: str
    target_market: str
    net_value_median_inr: float
    net_value_low_inr: float
    net_value_high_inr: float
    reason_code: str


class TelemetryPoint(BaseModel):
    ts: str
    temp_c: float
    rh_pct: float
    rsl_hours: float
    af: float


class Lot(BaseModel):
    lot_id: str
    farmer_id: str
    farmer_name: str
    crop: CropType
    quantity_q: float
    harvest_ts: str
    grade: GradeType = "A"
    status: str = "HARVESTED"
    location: Location
    destination_id: str
    storage_tier: StorageTierType = "ambient"
    temp_c: float
    rh_pct: float
    rsl_hours: float
    eta_hours: float
    risk_status: RiskStatusType = "GREEN"
    spoilage_pct: float = 0.0
    baseline_net_inr: float = 0.0
    shelfzero_net_inr: float = 0.0
    recommended_action: Optional[RecommendedAction] = None

    # Extended operational digital-twin metadata (non-conflicting with canonical keys)
    acceleration_factor: float = 1.0
    effective_rsl_hours: float = 0.0
    door_open_sec: int = 0
    sensor_excursion: bool = False
    ethylene_exposure: float = 0.0
    chamber_id: Optional[str] = None
    distance_km: float = 185.0
    rescue_tier_applied: Optional[int] = None
    pooled: bool = False
    crisis_af_floor: float = 0.0
    is_real_batch: bool = False
    expected_price_inr_q: Optional[float] = None
    village: str = ""
    parent_lot_id: Optional[str] = None
    root_lot_id: Optional[str] = None
    telemetry_history: List[TelemetryPoint] = Field(default_factory=list)


class TraceabilityBlock(BaseModel):
    event_id: str
    lot_id: str
    ts: str
    stage: str
    details: str
    prev_hash: str
    payload_hash: str


class PassportResponse(BaseModel):
    lot_id: str
    crop: CropType
    farmer_name: str
    quantity_q: float
    grade: GradeType
    status: str
    risk_status: RiskStatusType
    chain_valid: bool
    block_count: int
    latest_hash: str
    qr_payload: str
    blocks: List[TraceabilityBlock]


class StorageChamber(BaseModel):
    chamber_id: str
    name: str
    storage_tier: StorageTierType
    capacity_q: float
    occupied_q: float
    reserved_q: float = 0.0
    available_q: Optional[float] = None
    temp_c: float
    rh_pct: float
    door_open_sec: int = 0
    ethylene_ppm: float = 0.0
    micro_sharing_available: bool = True
    lot_ids: List[str] = Field(default_factory=list)
    compatibility_warnings: List[str] = Field(default_factory=list)


class StorageHub(BaseModel):
    hub_id: str
    name: str
    block: str
    lat: float
    lng: float
    chambers: List[StorageChamber] = Field(default_factory=list)


class MarketNode(BaseModel):
    market_id: str
    name: str
    lat: float
    lng: float
    distance_from_nashik_km: float
    base_eta_hours: float
    transport_cost_per_q: float
    price_multiplier: Dict[str, float]


class Truck(BaseModel):
    truck_id: str
    driver_name: str
    vehicle_type: str
    storage_tier: StorageTierType
    capacity_q: float
    load_q: float
    status: str
    lat: float
    lng: float
    temp_c: float
    rh_pct: float
    origin_id: str
    destination_id: str
    eta_hours: float
    lot_ids: List[str] = Field(default_factory=list)
    waypoints: List[List[float]] = Field(default_factory=list)
    rerouted: bool = False


class SecondaryBuyer(BaseModel):
    buyer_id: str
    name: str
    tier: Literal[2, 3, 4]
    category: str
    lat: float
    lng: float
    accepted_crops: List[CropType]
    intake_capacity_q: float
    offer_inr_per_q: Dict[str, float]
    contact: str


class RescueOption(BaseModel):
    tier: Literal[1, 2, 3, 4]
    tier_name: str
    target_id: str
    target_name: str
    target_lat: float
    target_lng: float
    distance_km: float
    eta_hours: float
    feasible: bool
    unit_price_inr_per_q: float
    transport_cost_inr: float
    salvage_value_inr: float
    baseline_value_inr: float
    loss_avoided_inr: float
    value_recovery_pct: float
    food_saved_kg: float
    reason: str


class RescueCascadeResult(BaseModel):
    crisis_type: CrisisType
    target_id: str
    affected_lot_ids: List[str]
    primary_lot_id: str
    triggered_ts: str
    summary: str
    options: List[RescueOption]


class KPIs(BaseModel):
    spoilage_rate_pct: float
    net_realization_inr_per_q: float
    loss_avoided_inr: float
    loss_avoided_kg: float
    transport_cost_per_q: float
    vehicle_fill_rate_pct: float
    on_time_within_rsl_pct: float
    alert_to_action_sec: float


class CounterfactualRow(BaseModel):
    lot_id: str
    farmer_name: str
    crop: CropType
    quantity_q: float
    status: str
    risk_status: RiskStatusType
    baseline_net_inr: float
    shelfzero_net_inr: float
    delta_inr: float
    baseline_spoilage_pct: float
    shelfzero_spoilage_pct: float
    kg_saved: float


class AlertEvent(BaseModel):
    alert_id: str
    ts: str
    severity: Literal["INFO", "AMBER", "RED"]
    lot_id: Optional[str] = None
    node_id: Optional[str] = None
    crisis_type: Optional[str] = None
    message: str
    resolved: bool = False


class WhatsAppMessage(BaseModel):
    msg_id: str
    ts: str
    lot_id: str
    farmer_name: str
    direction: Literal["INBOUND", "OUTBOUND"] = "OUTBOUND"
    message_en: str
    message_mr: str
    message_hi: str
    action_hint: Optional[str] = None
    recommended_tier: Optional[Literal[1, 2, 3, 4]] = None
    approved: bool = False


class ForecastDay(BaseModel):
    day_offset: int
    date: str
    baseline_arrivals_q: float
    logged_harvest_q: float
    fefo_expiring_q: float
    total_supply_q: float
    is_glut_day: bool
    price_low_inr_q: float
    price_median_inr_q: float
    price_high_inr_q: float


class CropForecast(BaseModel):
    crop: CropType
    glut_threshold_q: float
    glut_days: List[str]
    advisory: str
    days: List[ForecastDay]


class ForecastResponse(BaseModel):
    generated_ts: str
    corridor: str
    crops: Dict[str, CropForecast]


class StorageTierEvaluation(BaseModel):
    tier_id: StorageTierType
    name: str
    billing_mode: str
    cost_inr_per_q_day: float
    cost_inr_per_km: Optional[float] = None
    projected_temp_c: float
    projected_rh_pct: float
    acceleration_factor: float
    rsl_start_hours: float
    rsl_end_hours: float
    safety_margin_hours: float
    available_capacity_q: float
    feasible: bool
    recommended: bool = False
    total_storage_cost_inr_per_q: float
    spoilage_pct_end: float
    savings_vs_ambient_inr_per_q: float
    warnings: List[str] = Field(default_factory=list)
    reason: str


class DecisionOption(BaseModel):
    option_id: str
    action: Literal["SELL_NOW", "STORE_THEN_SELL", "PROCESS"]
    label: str
    target_market: str
    storage_tier: Optional[StorageTierType] = None
    hold_days: int = 0
    rsl_end_hours: float
    spoilage_pct: float
    net_value_low_inr_q: float
    net_value_median_inr_q: float
    net_value_high_inr_q: float
    net_value_low_inr: float
    net_value_median_inr: float
    net_value_high_inr: float
    option_score_inr_q: float
    risk_spread_inr_q: float
    blocked: bool = False
    block_reason: Optional[str] = None
    recommended: bool = False
    reason_code: str


class WhatIfPoint(BaseModel):
    offset_hours: int
    label: str
    naive_rsl_hours: float
    naive_spoilage_pct: float
    naive_net_inr: float
    shelfzero_rsl_hours: float
    shelfzero_spoilage_pct: float
    shelfzero_net_inr: float
    delta_inr: float


class DecisionReport(BaseModel):
    lot_id: str
    crop: CropType
    quantity_q: float
    hold_days: int
    lambda_risk: float
    recommended_storage_tier: Optional[StorageTierType] = None
    storage_tiers: List[StorageTierEvaluation]
    options: List[DecisionOption]
    recommended_action: RecommendedAction
    what_if_timeline: List[WhatIfPoint]


class CargoLoadSlot(BaseModel):
    lot_id: str
    farmer_name: str
    crop: CropType
    quantity_q: float
    rsl_hours: float
    deck_zone: Literal["BOTTOM_DECK", "TOP_DECK_CRATED", "ISOLATED_PARTITION"]
    fefo_unload_order: int
    distance_km: float
    quintal_km: float
    unpooled_cost_inr: float
    unpooled_cost_per_q: float
    pooled_cost_inr: float
    pooled_cost_per_q: float
    savings_inr: float
    savings_pct: float


class PooledRoute(BaseModel):
    route_id: str
    truck_id: str
    destination_id: str
    capacity_q: float
    total_load_q: float
    fill_rate_pct: float
    total_distance_km: float
    pooled_trip_cost_inr: float
    pooled_cost_per_q: float
    unpooled_total_cost_inr: float
    unpooled_cost_per_q: float
    savings_pct: float
    compatibility_checks: List[str]
    fefo_manifest: List[CargoLoadSlot]
    waypoints: List[List[float]]


class DispatchComparison(BaseModel):
    solver_used: str
    lot_count: int
    total_quantity_q: float
    unpooled_trip_count: int
    pooled_trip_count: int
    unpooled_cost_per_q: float
    pooled_cost_per_q: float
    freight_savings_pct: float
    total_savings_inr: float
    unpooled_avg_fill_rate_pct: float
    pooled_avg_fill_rate_pct: float
    routes: List[PooledRoute]
    applied: bool = False


class GapHeatmapBlock(BaseModel):
    block: str
    lat: float
    lng: float
    daily_surplus_q: float
    cold_chain_capacity_q: float
    gap_q: float
    gap_severity: Literal["LOW", "MODERATE", "HIGH", "CRITICAL"]
    primary_crop: CropType


class AssumptionsInfo(BaseModel):
    data_sources: List[str]
    assumptions: List[str]
    limitations: List[str]


class StateSnapshot(BaseModel):
    sim_time: str
    tick_count: int
    virtual_mode: bool
    lots: List[Lot]
    hubs: List[StorageHub]
    markets: List[MarketNode]
    trucks: List[Truck]
    kpis: KPIs
    alerts: List[AlertEvent]
    secondary_buyers: List[SecondaryBuyer]
    whatsapp_messages: List[WhatsAppMessage]
    gap_heatmap: List[GapHeatmapBlock]
    counterfactual_ledger: List[CounterfactualRow]
    assumptions: AssumptionsInfo
    active_crisis: Optional[RescueCascadeResult] = None


# --- Request Payloads ---

class LotCreateRequest(BaseModel):
    farmer_id: str = "FRM-NEW"
    farmer_name: str
    crop: CropType
    quantity_q: float = Field(..., gt=0, le=10000)
    grade: GradeType = "A"
    storage_tier: StorageTierType = "ambient"
    destination_id: str = "APMC-PUNE"
    lat: float = 20.1670
    lng: float = 73.9810
    node_id: str = "FARM-NSK-NEW"
    expected_price_inr_q: Optional[float] = Field(default=None, ge=0.0)
    village: str = ""
    harvest_date: Optional[str] = None


class DispatchPoolRequest(BaseModel):
    lot_ids: Optional[List[str]] = None
    apply: bool = True


class CrisisInjectRequest(BaseModel):
    type: CrisisType
    target_id: Optional[str] = None


class RescueApproveRequest(BaseModel):
    lot_id: str
    tier: Literal[1, 2, 3, 4]


class RescueApproveResponse(BaseModel):
    lot: Lot
    approved_option: RescueOption
    traceability_block: TraceabilityBlock
    kpis: KPIs
    alert_to_action_sec: float


class PassportBlockAudit(BaseModel):
    event_id: str
    stage: str
    ts: str
    expected_prev_hash: str
    actual_prev_hash: str
    expected_payload_hash: str
    actual_payload_hash: str
    valid: bool


class PassportAuditResponse(BaseModel):
    lot_id: str
    simulated_tamper: bool
    chain_valid: bool
    compromised_event_id: Optional[str] = None
    block_audits: List[PassportBlockAudit]


class HorizonComparisonPoint(BaseModel):
    horizon_hours: int
    label: str
    naive_spoilage_pct: float
    shelfzero_spoilage_pct: float
    naive_net_inr: float
    shelfzero_net_inr: float
    loss_avoided_inr: float
    loss_avoided_kg: float


class HorizonLedgerResponse(BaseModel):
    horizon_hours: int
    kpis: KPIs
    naive_total_inr: float
    shelfzero_total_inr: float
    timeline: List[HorizonComparisonPoint]
    rows: List[CounterfactualRow]


class FaultTriggerRequest(BaseModel):
    type: str
    target_id: Optional[str] = None


class PresetSmallholdersRequest(BaseModel):
    mode: Literal["mixed_corridor", "tomato_cluster"] = "mixed_corridor"


class RescueTierBody(BaseModel):
    tier: Literal[1, 2, 3, 4] = 1


class IotTelemetryRequest(BaseModel):
    node_id: str = Field(..., min_length=1, max_length=64)
    temp_c: float = Field(..., ge=-40.0, le=70.0)
    rh_pct: float = Field(..., ge=0.0, le=100.0)
    door_open_sec: int = Field(default=0, ge=0, le=86400)
    ethylene_ppm: float = Field(default=0.0, ge=0.0, le=500.0)
    reading_ts: Optional[str] = None
    idempotency_key: Optional[str] = Field(default=None, max_length=128)
    device_id: Optional[str] = Field(default=None, max_length=64)
    is_historical_replay: bool = False
    force: bool = False


class SensorModeRequest(BaseModel):
    virtual_mode: bool


class StorageBookRequest(BaseModel):
    lot_id: str
    chamber_id: str


class FarmerProfile(BaseModel):
    farmer_id: str
    farmer_name: str
    village: str = ""
    email: str = ""
    role: str = "farmer"
    org_id: str = ""
    is_demo: bool = False


class FarmerCreateRequest(BaseModel):
    farmer_name: str = Field(..., min_length=1, max_length=120)
    village: str = Field(default="", max_length=120)


class FarmerRegisterRequest(BaseModel):
    farmer_name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=180)
    password: str = Field(..., min_length=6, max_length=128)
    village: str = Field(default="", max_length=120)


class FarmerLoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=180)
    password: str = Field(..., min_length=1, max_length=128)


class FarmerPhoneRegisterRequest(BaseModel):
    farmer_name: str = Field(..., min_length=1, max_length=120)
    phone: str = Field(..., min_length=10, max_length=24)
    pin: str = Field(..., min_length=6, max_length=6)
    village: str = Field(default="", max_length=120)


class FarmerPhoneLoginRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=24)
    pin: str = Field(..., min_length=6, max_length=6)


class FarmerSetPinRequest(BaseModel):
    phone: Optional[str] = Field(default=None, max_length=24)
    pin: str = Field(..., min_length=6, max_length=6)


class DemoSessionRequest(BaseModel):
    role: Literal["farmer", "aggregator", "buyer", "storage", "transport", "operator"] = "farmer"
    org_id: str = Field(default="", max_length=64)


class FarmerAuthResponse(BaseModel):
    farmer_id: str = ""
    farmer_name: str = ""
    email: str = ""
    phone_last4: str = ""
    village: str = ""
    role: str = "farmer"
    org_id: str = ""
    is_demo: bool = False
    access_token: Optional[str] = None
    provider: str = "local_sqlite"
    requires_email_confirmation: bool = False


class FarmerAnswerRequest(BaseModel):
    """The farmer's own yes or no to a question about their crop."""

    yes: bool


class AuthConfigResponse(BaseModel):
    provider: str
    supabase_configured: bool
    demo_accounts_enabled: bool
    demo_mode_enabled: bool = False
    demo_password_configured: bool = False
    phone_pin_enabled: bool = True
    helpline_phone: Optional[str] = None


class FarmerPlanRequest(BaseModel):
    buyer_id: Optional[str] = None
    buyer_name: str = Field(..., min_length=1, max_length=120)
    buyer_type: Literal["mandi", "buyer"] = "mandi"
    offer_inr_per_q: Optional[float] = Field(default=None, ge=0.0)
    storage_chamber_id: Optional[str] = None
    transport_mode: Optional[Literal["shared", "solo", "self"]] = None
    intent: Optional[Literal["sell_now", "store_then_sell"]] = None
    hold_days: Optional[int] = Field(default=None, ge=1, le=30)


ListingStatus = Literal["LISTED", "ACCEPTED", "COLLECTED", "IN_STOCK", "SOLD", "REJECTED", "WITHDRAWN"]
FarmerBookingType = Literal["storage", "transport"]
FarmerBookingStatus = Literal[
    "REQUESTED",
    "STORED",
    "TAKEN_OUT",
    "BOOKED",
    "IN_TRANSIT",
    "DELIVERED",
    "REJECTED",
]
RequesterType = Literal["farmer", "aggregator"]


class AggregatorInfo(BaseModel):
    aggregator_id: str
    name: str
    village: str
    distance_km: float
    offer_inr_per_q: Dict[str, float]
    phone: str


class TransporterInfo(BaseModel):
    owner_id: str
    name: str
    village: str
    phone: str


class ListingCreateRequest(BaseModel):
    lot_id: str
    aggregator_id: str
    expected_price_inr_q: Optional[float] = Field(default=None, ge=0.0)


class ListingCollectRequest(BaseModel):
    collected_quantity_q: float = Field(..., gt=0.0)


class ListingSaleRequest(BaseModel):
    sale_price_inr_q: float = Field(..., gt=0.0)
    buyer_name: str = Field(..., min_length=1, max_length=120)


class ListingRecord(BaseModel):
    listing_id: str
    lot_id: str
    farmer_id: str
    farmer_name: str = ""
    farmer_phone: str = ""
    village: str = ""
    grade: str = "A"
    aggregator_id: str
    aggregator_name: str = ""
    crop: CropType
    quantity_q: float
    collected_quantity_q: Optional[float] = None
    expected_price_inr_q: float
    sale_price_inr_q: Optional[float] = None
    buyer_name: Optional[str] = None
    sold_ts: Optional[str] = None
    status: ListingStatus = "LISTED"
    created_ts: str


class FarmerBookingStorageCreate(BaseModel):
    lot_id: Optional[str] = None
    listing_id: Optional[str] = None
    provider_id: str  # chamber_id
    duration_days: int = Field(default=7, ge=1, le=180)
    requester_type: RequesterType = "farmer"
    requester_id: Optional[str] = None


class FarmerBookingTransportCreate(BaseModel):
    lot_id: Optional[str] = None
    listing_id: Optional[str] = None
    provider_id: str  # trip_id
    requester_type: RequesterType = "farmer"
    requester_id: Optional[str] = None


class FarmerBookingStatusUpdate(BaseModel):
    status: FarmerBookingStatus


class FarmerBookingRecord(BaseModel):
    booking_id: str
    type: FarmerBookingType
    lot_id: str
    farmer_id: str
    requester_type: RequesterType = "farmer"
    requester_id: str = ""
    requester_name: str = ""
    requester_phone: str = ""
    pickup_location: str = ""
    hub_id: str = ""
    provider_id: str
    provider_name: str = ""
    crop: CropType
    quantity_q: float
    duration_days: Optional[int] = None
    status: FarmerBookingStatus
    created_ts: str


class SharedTripCargo(BaseModel):
    crop: CropType
    quantity_q: float


class SharedTripCreateRequest(BaseModel):
    owner_id: str
    origin_village: str
    destination_id: str
    departure_ts: str
    arrival_ts: str
    capacity_q: float = Field(..., gt=0.0)
    price_inr_per_q: float = Field(..., ge=0.0)
    price_inr_per_crate: float = Field(..., ge=0.0)
    trip_mode: Literal["Solo", "Shared"] = "Shared"
    driver_name: str
    driver_phone: str
    loaded_cargo: List[SharedTripCargo] = Field(default_factory=list)


class SharedTripUpdateRequest(BaseModel):
    origin_village: Optional[str] = None
    destination_id: Optional[str] = None
    departure_ts: Optional[str] = None
    arrival_ts: Optional[str] = None
    capacity_q: Optional[float] = Field(default=None, gt=0.0)
    price_inr_per_q: Optional[float] = Field(default=None, ge=0.0)
    price_inr_per_crate: Optional[float] = Field(default=None, ge=0.0)
    trip_mode: Optional[Literal["Solo", "Shared"]] = None
    driver_name: Optional[str] = None
    driver_phone: Optional[str] = None


class SharedTripView(BaseModel):
    trip_id: str
    owner_id: str = "TRN-01"
    truck_id: str
    driver_name: str
    driver_phone: str
    origin_village: str
    destination_id: str
    departure_ts: str
    arrival_ts: str
    capacity_q: float
    load_q: float
    free_q: float
    price_inr_per_q: float
    price_inr_per_crate: float
    trip_mode: Literal["Solo", "Shared"] = "Shared"
    loaded_cargo: List[SharedTripCargo] = Field(default_factory=list)
    compatibility: Literal["Compatible", "Needs separate deck", "Not recommended"] = "Compatible"
    compatibility_reason: str = ""
    has_left: bool = False


class StorageCropSetting(BaseModel):
    hub_id: str
    crop: CropType
    accepted: bool = True
    price_inr_per_q: float = Field(..., ge=0.0)
    price_unit: Literal["week", "month"]


class StorageHubSettingsUpdate(BaseModel):
    settings: List[StorageCropSetting]


class StorageOptionView(BaseModel):
    hub_id: str
    hub_name: str
    block: str
    chamber_id: str
    chamber_name: str
    storage_tier: StorageTierType
    distance_km: float
    free_q: float
    capacity_q: float
    temp_c: float
    rh_pct: float
    price: float
    price_unit: Literal["week", "month"]
    daily_rate_inr_q: float = 0.0
    duration_days: int = 7
    total_batch_price: float
    fit_score: float
    recommended: bool = False
    compatible: bool = True
    incompatibility_reason: Optional[str] = None
    is_nearest_facility: bool = False
    is_nearest_compatible: bool = False
    recommendation_tag: Optional[
        Literal["BEST_NEAREST", "BEST_OVERALL", "NEAREST_COMPATIBLE", "NEAREST_INELIGIBLE"]
    ] = None
    recommendation_reason: Optional[str] = None
    reason: str = ""


class FarmerActivityItem(BaseModel):
    kind: Literal[
        "plan",
        "listing",
        "collection",
        "consignment",
        "storage",
        "transport",
        "settlement",
        "buyer_order",
        "inventory",
    ]
    lot_id: str
    label: str
    status: str
    updated_ts: str
    ref_id: Optional[str] = None

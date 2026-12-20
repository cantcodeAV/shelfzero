export type CropType = 'tomato' | 'onion' | 'potato';
export type GradeType = 'A' | 'B' | 'C';
export type StorageTierType = 'ambient' | 'zecc' | 'evaporative' | 'solar' | 'cold' | 'reefer';
export type RiskStatusType = 'GREEN' | 'AMBER' | 'RED';
export type CrisisType = 'compressor_fail' | 'door_open' | 'highway_jam' | 'ethylene_alert';
export type ProductRole = 'farmer' | 'aggregator' | 'buyer' | 'storage' | 'transport' | 'operator';
export type UserRole =
  | ProductRole
  | 'storage_owner'
  | 'transporter'
  | 'command_operator'
  | 'hub_manager'
  | 'dispatcher'
  | 'auditor';
export type FarmerLanguage = 'mr' | 'hi' | 'en';

export interface FarmerProfile {
  farmer_id: string;
  farmer_name: string;
  village: string;
  email?: string;
  role?: ProductRole;
  org_id?: string;
  is_demo?: boolean;
}

export interface FarmerAuthResponse {
  farmer_id: string;
  farmer_name: string;
  email: string;
  phone_last4?: string;
  village: string;
  role?: ProductRole;
  org_id?: string;
  is_demo?: boolean;
  access_token: string | null;
  provider: 'supabase' | 'local_sqlite' | string;
  requires_email_confirmation: boolean;
}

export interface AuthConfigResponse {
  provider: string;
  supabase_configured: boolean;
  demo_accounts_enabled: boolean;
  demo_mode_enabled?: boolean;
  demo_password_configured?: boolean;
  phone_pin_enabled?: boolean;
  /** Our own help number. Not shown until it is set on the server. */
  helpline_phone?: string | null;
}

export interface Location {
  lat: number;
  lng: number;
  node_id: string;
}

export interface RecommendedAction {
  action: string;
  target_market: string;
  net_value_median_inr: number;
  net_value_low_inr: number;
  net_value_high_inr: number;
  reason_code: string;
}

export interface TelemetryPoint {
  ts: string;
  temp_c: number;
  rh_pct: number;
  rsl_hours: number;
  af?: number;
  source?: string;
  is_live?: boolean;
}

export interface ChamberTelemetryReading {
  reading_id: string;
  node_id: string;
  lot_id: string;
  temp_c: number;
  rh_pct: number;
  ethylene_ppm: number;
  door_open_sec: number;
  reading_ts: string;
  ingested_at: string;
  device_id: string;
  is_live: number | boolean;
  source: string;
}

export interface ChamberHealthResponse {
  chamber: {
    chamber_id: string;
    name: string;
    storage_tier: StorageTierType;
    capacity_q: number;
    occupied_q: number;
    reserved_q?: number;
    available_q?: number;
    temp_c: number;
    rh_pct: number;
    door_open_sec: number;
  };
  reserved_q: number;
  unreserved_free_q: number;
  source: string;
  reading_mode: string;
  history_count: number;
  has_historical_series: boolean;
  history: ChamberTelemetryReading[];
  history_unavailable_reason: string | null;
}

export interface Lot {
  lot_id: string;
  farmer_id: string;
  farmer_name: string;
  crop: CropType;
  quantity_q: number;
  harvest_ts: string;
  grade: GradeType;
  status: string;
  location: Location;
  destination_id: string;
  storage_tier: StorageTierType;
  temp_c: number;
  rh_pct: number;
  rsl_hours: number;
  eta_hours: number;
  risk_status: RiskStatusType;
  spoilage_pct: number;
  baseline_net_inr: number;
  shelfzero_net_inr: number;
  recommended_action: RecommendedAction | null;
  acceleration_factor: number;
  effective_rsl_hours: number;
  door_open_sec: number;
  sensor_excursion: boolean;
  ethylene_exposure: number;
  chamber_id: string | null;
  distance_km: number;
  rescue_tier_applied: number | null;
  pooled?: boolean;
  crisis_af_floor?: number;
  is_real_batch?: boolean;
  expected_price_inr_q?: number | null;
  village?: string;
  parent_lot_id?: string | null;
  root_lot_id?: string | null;
  telemetry_history: TelemetryPoint[];
}

export interface TraceabilityBlock {
  event_id: string;
  lot_id: string;
  ts: string;
  stage: string;
  details: string;
  prev_hash: string;
  payload_hash: string;
}

export interface PassportResponse {
  lot_id: string;
  crop: CropType;
  farmer_name: string;
  quantity_q: number;
  grade: GradeType;
  status: string;
  risk_status: RiskStatusType;
  chain_valid: boolean;
  block_count: number;
  latest_hash: string;
  qr_payload: string;
  blocks: TraceabilityBlock[];
}

export interface StorageChamber {
  chamber_id: string;
  name: string;
  storage_tier: StorageTierType;
  capacity_q: number;
  occupied_q: number;
  reserved_q?: number;
  available_q?: number;
  temp_c: number;
  rh_pct: number;
  door_open_sec: number;
  ethylene_ppm: number;
  micro_sharing_available: boolean;
  lot_ids: string[];
  compatibility_warnings: string[];
}

export interface StorageHub {
  hub_id: string;
  name: string;
  block: string;
  lat: number;
  lng: number;
  chambers: StorageChamber[];
}

export interface MarketNode {
  market_id: string;
  name: string;
  lat: number;
  lng: number;
  distance_from_nashik_km: number;
  base_eta_hours: number;
  transport_cost_per_q: number;
  price_multiplier: Record<string, number>;
}

export interface Truck {
  truck_id: string;
  driver_name: string;
  vehicle_type: string;
  storage_tier: StorageTierType;
  capacity_q: number;
  load_q: number;
  status: string;
  lat: number;
  lng: number;
  temp_c: number;
  rh_pct: number;
  origin_id: string;
  destination_id: string;
  eta_hours: number;
  lot_ids: string[];
  waypoints: [number, number][];
  rerouted: boolean;
}

export interface SecondaryBuyer {
  buyer_id: string;
  name: string;
  tier: 2 | 3 | 4;
  category: string;
  lat: number;
  lng: number;
  accepted_crops: CropType[];
  intake_capacity_q: number;
  offer_inr_per_q: Record<string, number>;
  contact: string;
}

export interface RescueOption {
  tier: 1 | 2 | 3 | 4;
  tier_name: string;
  target_id: string;
  target_name: string;
  target_lat: number;
  target_lng: number;
  distance_km: number;
  eta_hours: number;
  feasible: boolean;
  unit_price_inr_per_q: number;
  transport_cost_inr: number;
  salvage_value_inr: number;
  baseline_value_inr: number;
  loss_avoided_inr: number;
  value_recovery_pct: number;
  food_saved_kg: number;
  reason: string;
}

export interface RescueCascadeResult {
  crisis_type: CrisisType;
  target_id: string;
  affected_lot_ids: string[];
  primary_lot_id: string;
  triggered_ts: string;
  summary: string;
  options: RescueOption[];
}

export interface KPIs {
  spoilage_rate_pct: number;
  net_realization_inr_per_q: number;
  loss_avoided_inr: number;
  loss_avoided_kg: number;
  transport_cost_per_q: number;
  vehicle_fill_rate_pct: number;
  on_time_within_rsl_pct: number;
  alert_to_action_sec: number;
}

export interface CounterfactualRow {
  lot_id: string;
  farmer_name: string;
  crop: CropType;
  quantity_q: number;
  status: string;
  risk_status: RiskStatusType;
  baseline_net_inr: number;
  shelfzero_net_inr: number;
  delta_inr: number;
  baseline_spoilage_pct: number;
  shelfzero_spoilage_pct: number;
  kg_saved: number;
}

export interface AlertEvent {
  alert_id: string;
  ts: string;
  severity: 'INFO' | 'AMBER' | 'RED';
  lot_id: string | null;
  node_id: string | null;
  crisis_type: string | null;
  message: string;
  resolved: boolean;
}

export interface WhatsAppMessage {
  msg_id: string;
  ts: string;
  lot_id: string;
  farmer_name: string;
  direction: 'INBOUND' | 'OUTBOUND';
  message_en: string;
  message_mr: string;
  message_hi: string;
  action_hint: string | null;
  recommended_tier?: 1 | 2 | 3 | 4 | null;
  approved: boolean;
}

export interface ForecastDay {
  day_offset: number;
  date: string;
  baseline_arrivals_q: number;
  logged_harvest_q: number;
  fefo_expiring_q: number;
  total_supply_q: number;
  is_glut_day: boolean;
  price_low_inr_q: number;
  price_median_inr_q: number;
  price_high_inr_q: number;
}

export interface CropForecast {
  crop: CropType;
  glut_threshold_q: number;
  glut_days: string[];
  advisory: string;
  days: ForecastDay[];
}

export interface ForecastResponse {
  generated_ts: string;
  corridor: string;
  crops: Record<string, CropForecast>;
}

export interface StorageTierEvaluation {
  tier_id: StorageTierType;
  name: string;
  billing_mode: string;
  cost_inr_per_q_day: number;
  cost_inr_per_km: number | null;
  projected_temp_c: number;
  projected_rh_pct: number;
  acceleration_factor: number;
  rsl_start_hours: number;
  rsl_end_hours: number;
  safety_margin_hours: number;
  available_capacity_q: number;
  feasible: boolean;
  recommended: boolean;
  total_storage_cost_inr_per_q: number;
  spoilage_pct_end: number;
  savings_vs_ambient_inr_per_q: number;
  warnings: string[];
  reason: string;
}

export interface DecisionOption {
  option_id: string;
  action: 'SELL_NOW' | 'STORE_THEN_SELL' | 'PROCESS';
  label: string;
  target_market: string;
  storage_tier: StorageTierType | null;
  hold_days: number;
  rsl_end_hours: number;
  spoilage_pct: number;
  net_value_low_inr_q: number;
  net_value_median_inr_q: number;
  net_value_high_inr_q: number;
  net_value_low_inr: number;
  net_value_median_inr: number;
  net_value_high_inr: number;
  option_score_inr_q: number;
  risk_spread_inr_q: number;
  blocked: boolean;
  block_reason: string | null;
  recommended: boolean;
  reason_code: string;
}

export interface WhatIfPoint {
  offset_hours: number;
  label: string;
  naive_rsl_hours: number;
  naive_spoilage_pct: number;
  naive_net_inr: number;
  shelfzero_rsl_hours: number;
  shelfzero_spoilage_pct: number;
  shelfzero_net_inr: number;
  delta_inr: number;
}

export interface DecisionReport {
  lot_id: string;
  crop: CropType;
  quantity_q: number;
  hold_days: number;
  lambda_risk: number;
  recommended_storage_tier: StorageTierType | null;
  storage_tiers: StorageTierEvaluation[];
  options: DecisionOption[];
  recommended_action: RecommendedAction;
  what_if_timeline: WhatIfPoint[];
}

export interface CargoLoadSlot {
  lot_id: string;
  farmer_name: string;
  crop: CropType;
  quantity_q: number;
  rsl_hours: number;
  deck_zone: 'BOTTOM_DECK' | 'TOP_DECK_CRATED' | 'ISOLATED_PARTITION';
  fefo_unload_order: number;
  distance_km: number;
  quintal_km: number;
  unpooled_cost_inr: number;
  unpooled_cost_per_q: number;
  pooled_cost_inr: number;
  pooled_cost_per_q: number;
  savings_inr: number;
  savings_pct: number;
}

export interface PooledRoute {
  route_id: string;
  truck_id: string;
  destination_id: string;
  capacity_q: number;
  total_load_q: number;
  fill_rate_pct: number;
  total_distance_km: number;
  pooled_trip_cost_inr: number;
  pooled_cost_per_q: number;
  unpooled_total_cost_inr: number;
  unpooled_cost_per_q: number;
  savings_pct: number;
  compatibility_checks: string[];
  fefo_manifest: CargoLoadSlot[];
  waypoints: [number, number][];
}

export interface DispatchComparison {
  solver_used: string;
  lot_count: number;
  total_quantity_q: number;
  unpooled_trip_count: number;
  pooled_trip_count: number;
  unpooled_cost_per_q: number;
  pooled_cost_per_q: number;
  freight_savings_pct: number;
  total_savings_inr: number;
  unpooled_avg_fill_rate_pct: number;
  pooled_avg_fill_rate_pct: number;
  routes: PooledRoute[];
  applied: boolean;
}

export interface GapHeatmapBlock {
  block: string;
  lat: number;
  lng: number;
  daily_surplus_q: number;
  cold_chain_capacity_q: number;
  gap_q: number;
  gap_severity: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  primary_crop: CropType;
}

export interface AssumptionsInfo {
  data_sources: string[];
  assumptions: string[];
  limitations: string[];
}

export interface StateSnapshot {
  sim_time: string;
  tick_count: number;
  virtual_mode: boolean;
  lots: Lot[];
  hubs: StorageHub[];
  markets: MarketNode[];
  trucks: Truck[];
  kpis: KPIs;
  alerts: AlertEvent[];
  secondary_buyers: SecondaryBuyer[];
  whatsapp_messages: WhatsAppMessage[];
  gap_heatmap: GapHeatmapBlock[];
  counterfactual_ledger: CounterfactualRow[];
  assumptions: AssumptionsInfo;
  active_crisis: RescueCascadeResult | null;
}

export interface LotCreateRequest {
  farmer_id?: string;
  farmer_name: string;
  crop: CropType;
  quantity_q: number;
  grade?: GradeType;
  storage_tier?: StorageTierType;
  destination_id?: string;
  lat?: number;
  lng?: number;
  node_id?: string;
  expected_price_inr_q?: number;
  village?: string;
  harvest_date?: string;
}

export interface DispatchPoolRequest {
  lot_ids?: string[];
  apply?: boolean;
}

export interface CrisisInjectRequest {
  type: CrisisType;
  target_id?: string;
}

export interface RescueApproveRequest {
  lot_id: string;
  tier: 1 | 2 | 3 | 4;
}

export interface RescueApproveResponse {
  lot: Lot;
  approved_option: RescueOption;
  traceability_block: TraceabilityBlock;
  kpis: KPIs;
  alert_to_action_sec: number;
  /** Set instead of everything above when someone else suggested it and the farmer must answer first. */
  waiting_for_farmer?: boolean;
  farmer_name?: string;
}

export interface IotTelemetryRequest {
  node_id: string;
  temp_c: number;
  rh_pct: number;
  door_open_sec?: number;
  force?: boolean;
}

export interface PassportBlockAudit {
  event_id: string;
  stage: string;
  ts: string;
  expected_prev_hash: string;
  actual_prev_hash: string;
  expected_payload_hash: string;
  actual_payload_hash: string;
  valid: boolean;
}

export interface PassportAuditResponse {
  lot_id: string;
  simulated_tamper: boolean;
  chain_valid: boolean;
  compromised_event_id: string | null;
  block_audits: PassportBlockAudit[];
}

export interface HorizonComparisonPoint {
  horizon_hours: number;
  label: string;
  naive_spoilage_pct: number;
  shelfzero_spoilage_pct: number;
  naive_net_inr: number;
  shelfzero_net_inr: number;
  loss_avoided_inr: number;
  loss_avoided_kg: number;
}

export interface HorizonLedgerResponse {
  horizon_hours: number;
  kpis: KPIs;
  naive_total_inr: number;
  shelfzero_total_inr: number;
  timeline: HorizonComparisonPoint[];
  rows: CounterfactualRow[];
}

export interface IotTelemetryResponse {
  accepted: boolean;
  virtual_mode: boolean;
  node_id?: string;
  temp_c?: number;
  rh_pct?: number;
  reason?: string;
  affected_lot_ids: string[];
  red_alert_lot_ids?: string[];
}

export interface StorageBookRequest {
  lot_id: string;
  chamber_id: string;
}

export interface VoiceParseResponse {
  model: string;
  text: string;
  language?: string;
  requires_confirmation?: boolean;
  confirmation_prompt?: string | Record<string, string>;
  slots: {
    crop: CropType | null;
    raw_qty: number | null;
    unit: string | null;
    qty_quintals: number | null;
    mandi: string | null;
    intent: string | null;
  };
}

export interface VoiceTranscribeResponse {
  model: string;
  transcript: string;
  detected_language: string;
  requires_confirmation?: boolean;
  confirmation_prompt?: string | Record<string, string>;
  accuracy_guard_triggered?: boolean;
  requires_typed_input?: boolean;
  error_message?: string | null;
  fallback_mode?: string;
  slots: VoiceParseResponse['slots'];
}

export interface WsFrame {
  type:
  | 'state'
  | 'tick'
  | 'pong'
  | 'lot_created'
  | 'preset_lots_created'
  | 'storage_booked'
  | 'dispatch_pooled'
  | 'crisis_injected'
  | 'rescue_approved'
  | 'crisis_reset'
  | 'iot_telemetry'
  | 'sensor_mode_changed';
  data?: StateSnapshot;
  event?: Record<string, unknown>;
  sim_time?: string;
}

/* ML wiring (R2 v2 market outlook, R3b tomato photo check) */
export interface MarketOutlookDay {
  h: number;
  date: string;
  p10: number;
  p50: number;
  p90: number;
}

export interface MarketOutlookSeries {
  series: string;
  crop: CropType;
  market: string;
  district: string | null;
  as_of: string;
  price_today_inr_q: number;
  days: MarketOutlookDay[];
  p_crash_7d: number | null;
  p_glut_7d: number | null;
}

export interface MarketOutlookResponse {
  available: boolean;
  reason?: string;
  model_version?: string;
  point_forecast_promoted?: boolean;
  point_forecast_note?: string;
  interval_coverage_test?: number;
  latest_as_of?: string | null;
  is_stale?: boolean;
  freshness_status?: string;
  series?: MarketOutlookSeries[];
}

export interface TomatoPhotoAssessResponse {
  available: boolean;
  reason?: string;
  model?: string;
  predicted_class?: 'unripe' | 'ripe' | 'reject' | 'raw' | 'half_ripe' | 'rotten';
  confidence?: number;
  uncertain?: boolean;
  confidence_threshold?: number;
  probabilities?: Record<string, number>;
  domain_warning?: string;
  rotten_detection_usable?: boolean;
  experimental_assisted_only?: boolean;
  safety_authorized?: boolean;
  quality_grade_verified?: boolean;
  inspection_required?: boolean;
  status_label?: string;
}

export interface FarmerPlanRecord {
  lot_id: string;
  farmer_id: string;
  option_id: string;
  action_type: string;
  label: string;
  buyer_name: string;
  target_market: string;
  storage_tier: string;
  hold_days: number;
  expected_gross_inr: number;
  estimated_charges_inr: number;
  expected_net_inr: number;
  data_source: string;
  data_date: string;
  confirmed_at: string;
  requires_reapproval: boolean;
}

export interface CollectionRequestRecord {
  request_id: string;
  lot_id: string;
  farmer_id: string;
  farmer_name: string;
  aggregator_id: string;
  crop: CropType;
  grade: GradeType;
  village: string;
  requested_qty_q: number;
  accepted_qty_q: number;
  proposed_pickup_ts: string;
  destination_id: string;
  status: 'REQUESTED' | 'ACCEPTED' | 'PARTIALLY_ACCEPTED' | 'REJECTED' | 'COLLECTED' | 'CANCELLED';
  reason: string;
  created_at: string;
  updated_at: string;
}

export interface ConsignmentItemRecord {
  item_id: string;
  consignment_id: string;
  lot_id: string;
  farmer_id: string;
  farmer_name: string;
  allocated_qty_q: number;
  grade: string;
  pickup_status: string;
  created_at: string;
}

export interface ConsignmentRecord {
  consignment_id: string;
  aggregator_id: string;
  buyer_id: string | null;
  destination_id: string;
  crop: string;
  grade: string;
  target_window: string;
  status: string;
  total_qty_q: number;
  remaining_qty_q?: number;
  procurement_eligible?: boolean;
  items: ConsignmentItemRecord[];
  created_at: string;
  updated_at: string;
}

export interface BuyerOrderRecord {
  order_id: string;
  consignment_id: string;
  buyer_id: string;
  buyer_name: string;
  crop: string;
  agreed_qty_q: number;
  received_qty_q: number | null;
  agreed_rate_inr_q: number;
  delivery_deadline: string;
  status: string;
  terms: string;
  discrepancy_qty_q: number;
  discrepancy_notes: string;
  created_at: string;
  updated_at: string;
}

export interface StorageBookingRecord {
  booking_id: string;
  lot_id: string;
  consignment_id: string | null;
  farmer_id: string;
  farmer_name: string;
  hub_id: string;
  chamber_id: string;
  crop: string;
  requested_qty_q: number;
  received_qty_q: number;
  released_qty_q: number;
  duration_days: number;
  tariff_inr_q_day: number;
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'RECEIVED_IN_STORAGE' | 'RELEASE_REQUESTED' | 'RELEASED' | 'CANCELLED';
  reason: string;
  intake_ts: string | null;
  release_ts: string | null;
  created_at: string;
  updated_at: string;
}

export interface TransportVehicleRecord {
  vehicle_id: string;
  name: string;
  vehicle_type: string;
  capacity_q: number;
  cooling_type: string;
  driver_name: string;
  driver_phone: string;
  available: boolean;
  condition_note: string;
  created_at: string;
}

export interface TransportTripRecord {
  trip_id: string;
  vehicle_id: string;
  driver_name: string;
  consignment_id: string | null;
  lot_ids: string[];
  origin_id: string;
  destination_id: string;
  total_qty_q: number;
  freight_total_inr: number;
  freight_per_q_inr: number;
  status: string;
  eta_ts: string | null;
  delay_reason: string;
  receiver_name: string;
  received_qty_q: number | null;
  discrepancy_qty_q: number;
  discrepancy_notes: string;
  proof_note: string;
  created_at: string;
  updated_at: string;
}

export interface SettlementFarmerShareRecord {
  share_id: string;
  settlement_id: string;
  lot_id: string;
  farmer_id: string;
  farmer_name: string;
  qty_q: number;
  gross_share_inr: number;
  deductions_inr: number;
  net_due_inr: number;
  paid_inr: number;
  status: 'PENDING' | 'PARTIALLY_PAID' | 'PAID';
}

export interface SettlementPaymentRecord {
  payment_id: string;
  settlement_id: string;
  amount_inr: number;
  method: string;
  reference: string;
  recorded_by: string;
  created_at: string;
}

export interface SettlementRecord {
  settlement_id: string;
  consignment_id: string;
  order_id: string;
  buyer_name: string;
  accepted_qty_q: number;
  agreed_rate_inr_q: number;
  gross_amount_inr: number;
  transport_fee_inr: number;
  storage_fee_inr: number;
  handling_fee_inr: number;
  aggregator_commission_inr: number;
  other_deductions_inr: number;
  net_distributable_inr: number;
  paid_amount_inr: number;
  status: 'PENDING' | 'PARTIALLY_PAID' | 'PAID';
  farmer_shares: SettlementFarmerShareRecord[];
  payments: SettlementPaymentRecord[];
  created_at: string;
  updated_at: string;
}

export interface WorkflowEventRecord {
  event_id: string;
  entity_type: string;
  entity_id: string;
  lot_id: string | null;
  consignment_id: string | null;
  event_type: string;
  actor_id: string;
  actor_role: string;
  ts: string;
  details: string;
  metadata: Record<string, unknown>;
  source: string;
}

export interface OperatorIncidentRecord {
  incident_id: string;
  crisis_type: string;
  severity: string;
  target_id: string;
  affected_lot_ids: string[];
  consignment_id: string | null;
  trip_id: string | null;
  chamber_id: string | null;
  title: string;
  summary: string;
  source?: string;
  entity_kind?: string;
  status_reason?: string;
  status: 'OPEN' | 'TASK_ASSIGNED' | 'IN_PROGRESS' | 'RESOLVED';
  assigned_role: string | null;
  assigned_action: string | null;
  rescue_tier: number | null;
  outcome: string;
  created_at: string;
  updated_at: string;
}

export interface LotJourneyStage {
  key: string;
  label: string;
  done: boolean;
  status?: 'completed' | 'in_progress' | 'pending' | 'skipped';
  qty_q?: number;
  ts?: string;
  optional?: boolean;
}

export interface LotJourneyResponse {
  lot: Lot;
  inventory_breakdown?: InventoryLotRecord | null;
  settlement_summary?: {
    status: string;
    gross_inr: number;
    deductions_inr: number;
    net_due_inr: number;
    paid_inr: number;
    balance_due_inr: number;
    delivery_confirmed: boolean;
  };
  plan: FarmerPlanRecord | null;
  stages: LotJourneyStage[];
  collection_requests: CollectionRequestRecord[];
  consignments: ConsignmentRecord[];
  buyer_orders: BuyerOrderRecord[];
  storage_bookings: StorageBookingRecord[];
  trips: TransportTripRecord[];
  settlements: SettlementRecord[];
  events: WorkflowEventRecord[];
  traceability_chain: TraceabilityBlock[];
}

export interface OperatorQueueItem {
  id: string;
  category: string;
  severity: string;
  title: string;
  target_role: string;
  lot_id: string | null;
  linked_incident_id?: string | null;
  created_at: string;
}

export interface OperatorOverviewResponse {
  counts: {
    active_lots: number;
    pending_collections: number;
    active_consignments: number;
    pending_storage_bookings: number;
    available_vehicles: number;
    active_trips: number;
    open_incidents: number;
    active_interventions?: number;
    resolved_incidents?: number;
    freshness_risk_alerts?: number;
    freshness_watch_lots?: number;
    weather_warnings?: number;
    pending_settlements_inr: number;
    storage_utilization_pct: number;
    open_buyer_demands?: number;
    active_listings?: number;
  };
  definitions?: Record<string, string>;
  weather_warnings?: Array<Record<string, any>>;
  action_queue: OperatorQueueItem[];
  collections: CollectionRequestRecord[];
  consignments: ConsignmentRecord[];
  buyer_orders: BuyerOrderRecord[];
  storage_bookings: StorageBookingRecord[];
  vehicles: TransportVehicleRecord[];
  trips: TransportTripRecord[];
  settlements: SettlementRecord[];
  incidents: OperatorIncidentRecord[];
  recent_events?: WorkflowEventRecord[];
}

export interface AggregatorInfo {
  aggregator_id: string;
  name: string;
  village: string;
  distance_km: number;
  offer_inr_per_q: Record<string, number>;
  phone: string;
}

export interface TransporterInfo {
  owner_id: string;
  name: string;
  village: string;
  phone: string;
}

export interface ListingRecord {
  listing_id: string;
  lot_id: string;
  farmer_id: string;
  farmer_name: string;
  farmer_phone: string;
  village: string;
  grade: string;
  aggregator_id: string;
  aggregator_name: string;
  crop: CropType;
  quantity_q: number;
  collected_quantity_q?: number | null;
  expected_price_inr_q: number;
  sale_price_inr_q?: number | null;
  buyer_name?: string | null;
  sold_ts?: string | null;
  status: 'LISTED' | 'ACCEPTED' | 'COLLECTED' | 'IN_STOCK' | 'SOLD' | 'REJECTED';
  created_ts: string;
}

export interface FarmerBookingRecord {
  booking_id: string;
  type: 'storage' | 'transport';
  lot_id: string;
  farmer_id: string;
  requester_type: 'farmer' | 'aggregator';
  requester_id: string;
  requester_name: string;
  requester_phone: string;
  pickup_location: string;
  hub_id: string;
  provider_id: string;
  provider_name: string;
  crop: CropType;
  quantity_q: number;
  duration_days?: number | null;
  status: 'REQUESTED' | 'STORED' | 'TAKEN_OUT' | 'BOOKED' | 'IN_TRANSIT' | 'DELIVERED' | 'REJECTED';
  created_ts: string;
}

export interface SharedTripCargo {
  crop: CropType;
  quantity_q: number;
}

export interface SharedTripView {
  trip_id: string;
  owner_id: string;
  truck_id: string;
  driver_name: string;
  driver_phone: string;
  origin_village: string;
  destination_id: string;
  departure_ts: string;
  arrival_ts: string;
  capacity_q: number;
  load_q: number;
  free_q: number;
  price_inr_per_q: number;
  price_inr_per_crate: number;
  trip_mode: 'Solo' | 'Shared';
  loaded_cargo: SharedTripCargo[];
  compatibility: 'Compatible' | 'Needs separate deck' | 'Not recommended';
  compatibility_reason: string;
}

export interface StorageCropSetting {
  hub_id: string;
  crop: CropType;
  accepted: boolean;
  price_inr_per_q: number;
  price_unit: 'week' | 'month';
}

export interface StorageOptionView {
  hub_id: string;
  hub_name: string;
  block: string;
  chamber_id: string;
  chamber_name: string;
  storage_tier: StorageTierType;
  distance_km: number;
  free_q: number;
  capacity_q: number;
  temp_c: number;
  rh_pct: number;
  price: number;
  price_unit: 'week' | 'month';
  daily_rate_inr_q?: number;
  duration_days?: number;
  total_batch_price: number;
  fit_score: number;
  recommended: boolean;
  compatible?: boolean;
  incompatibility_reason?: string | null;
  is_nearest_facility?: boolean;
  is_nearest_compatible?: boolean;
  recommendation_tag?: 'BEST_NEAREST' | 'BEST_OVERALL' | 'NEAREST_COMPATIBLE' | 'NEAREST_INELIGIBLE' | null;
  recommendation_reason?: string | null;
  reason: string;
}

export interface FarmerActivityItem {
  kind: 'plan' | 'listing' | 'storage' | 'transport' | 'collection' | 'consignment' | 'settlement' | 'buyer_order' | 'inventory';
  lot_id: string;
  label: string;
  status: string;
  updated_ts: string;
  ref_id?: string | null;
}

export interface BuyerDemandRecord {
  demand_id: string;
  buyer_id: string;
  buyer_name: string;
  crop: string;
  grade: string;
  qty_q: number;
  max_price_inr_q: number;
  destination_id: string;
  needed_by: string;
  notes: string;
  status: 'OPEN' | 'MATCHED' | 'FULFILLED' | 'CANCELLED' | string;
  created_at: string;
  updated_at: string;
}

export interface InventoryLotRecord {
  lot_id: string;
  parent_lot_id?: string | null;
  root_lot_id: string;
  farmer_id: string;
  org_id: string;
  crop: string;
  grade: string;
  unit: string;
  harvested_qty_q: number;
  available_qty_q: number;
  reserved_qty_q: number;
  allocated_qty_q: number;
  dispatched_qty_q: number;
  sold_qty_q: number;
  rescued_qty_q?: number;
  spoilage_loss_q: number;
  returned_qty_q: number;
  current_location: string;
  inventory_status: string;
  created_at: string;
  updated_at: string;
}

export interface InventoryMovementRecord {
  movement_id: string;
  lot_id: string;
  parent_lot_id?: string | null;
  reservation_id?: string | null;
  plan_group_id?: string | null;
  movement_type: string;
  qty_delta_q: number;
  before_available_q: number;
  after_available_q: number;
  before_reserved_q: number;
  after_reserved_q: number;
  before_allocated_q: number;
  after_allocated_q: number;
  before_dispatched_q: number;
  after_dispatched_q: number;
  before_sold_q: number;
  after_sold_q: number;
  before_rescued_q?: number;
  after_rescued_q?: number;
  before_spoilage_q: number;
  after_spoilage_q: number;
  location: string;
  actor_id: string;
  actor_role: string;
  reason: string;
  idempotency_key?: string | null;
  created_at: string;
}

export interface ReservationRecord {
  reservation_id: string;
  plan_group_id: string;
  lot_id: string;
  resource_type: string;
  resource_id: string;
  external_ref_id: string;
  requester_id: string;
  requester_role: string;
  quantity_q: number;
  status: string;
  idempotency_key?: string | null;
  reason: string;
  created_at: string;
  updated_at: string;
}

export interface InventoryLotDetailResponse {
  lot: InventoryLotRecord;
  movements: InventoryMovementRecord[];
  reservations: ReservationRecord[];
}

export interface LotInspectionRecord {
  inspection_id: string;
  lot_id: string;
  inspector_id: string;
  inspector_role: string;
  grade: string;
  defects: string[];
  edible_ok: boolean;
  processing_ok: boolean;
  feed_ok: boolean;
  temp_c?: number | null;
  rh_pct?: number | null;
  notes: string;
  source: string;
  evidence_ref: string;
  created_at: string;
}

export interface LotIntelligenceProfile {
  lot_id: string;
  parent_lot_id?: string | null;
  root_lot_id: string;
  farmer_id: string;
  farmer_name: string;
  org_id: string;
  crop: CropType;
  variety: string;
  grade: GradeType;
  harvest_ts: string;
  harvest_age_hours: number;
  current_location: string;
  status: string;
  inventory: {
    unit: string;
    harvested_qty_q: number;
    available_qty_q: number;
    reserved_qty_q: number;
    allocated_qty_q: number;
    dispatched_qty_q: number;
    sold_qty_q: number;
    rescued_qty_q?: number;
    spoilage_loss_q: number;
    returned_qty_q: number;
    inventory_status: string;
  };
  freshness: {
    risk_status: RiskStatusType;
    rsl_hours_estimated: number;
    effective_rsl_hours_estimated: number;
    acceleration_factor_modeled: number;
    spoilage_pct_modeled: number;
    deterioration_explanation: string;
    biological_hazards: string[];
  };
  environment: {
    storage_tier: StorageTierType;
    chamber_id?: string | null;
    temp_c: number;
    rh_pct: number;
    ethylene_exposure_ppm: number;
    door_open_sec: number;
    sensor_excursion: boolean;
    telemetry_history: TelemetryPoint[];
    has_historical_series?: boolean;
    condition_origin?: string;
  };
  fefo_priority: {
    rank: number | null;
    total_active_lots: number;
    priority_label: string;
  };
  safety_eligibility: {
    human_edible_eligible: boolean;
    processing_eligible: boolean;
    feed_eligible: boolean;
    compost_eligible?: boolean;
    disposal_eligible?: boolean;
    authorized_disposal_required?: boolean;
    inspection_required?: boolean;
    quarantined?: boolean;
    operational_state?: string;
    eligible_states?: string[];
    blocked_destinations?: string[];
    next_safe_action?: string;
    safety_tier: string;
    latest_inspection_id?: string | null;
    latest_inspector_id?: string | null;
    latest_inspector_role?: string | null;
    latest_inspection_ts?: string | null;
    inspection_status: string;
    reasons: string[];
  };
  suggested_next_action: {
    action: string;
    feasible: boolean;
    priority: number;
    summary: string;
    expected_net_inr?: number;
    recommended_chamber_id?: string | null;
  };
  candidate_actions: {
    action: string;
    feasible: boolean;
    priority: number;
    summary: string;
    expected_net_inr?: number;
    recommended_chamber_id?: string | null;
  }[];
  reservations: ReservationRecord[];
  movements: InventoryMovementRecord[];
  inspections: LotInspectionRecord[];
  decision_history: { source: string; ts: string; summary: string }[];
  traceability_events: TraceabilityBlock[];
  traceability_chain_valid: boolean;
  epistemic_labels: Record<string, string>;
}

export interface MarketMatchCandidate {
  match_id: string;
  channel: string;
  demand_classification: string;
  target_id: string;
  target_name: string;
  demand_id?: string | null;
  destination_id: string;
  crop: string;
  required_grade: string;
  matched_qty_q: number;
  buyer_requested_qty_q?: number | null;
  offer_rate_inr_q: number;
  offer_valid_until?: string;
  observed_at?: string;
  quantity_compatibility: string;
  delivery_feasibility: string;
  feasible: boolean;
  matching_score: number;
  estimated_net_realization_inr: number;
  estimated_net_per_q: number;
  cost_breakdown: {
    gross_value_inr?: number;
    spoilage_pct?: number;
    spoilage_loss_inr?: number;
    transport_inr: number;
    storage_inr: number;
    handling_inr: number;
    apmc_fee_inr: number;
    total_deductions_inr?: number;
    route_km: number;
    eta_hours: number;
    route_source: string;
  };
  why_it_matches: string;
  why_lower_ranked?: string | null;
  data_freshness: string;
  can_confirm_offer: boolean;
}

export interface MarketMatchingReport {
  lot_id: string;
  crop: CropType;
  grade: GradeType;
  total_lot_qty_q?: number;
  available_qty_q: number;
  reserved_qty_q?: number;
  allocated_qty_q?: number;
  inventory_status?: string;
  has_inventory_record?: boolean;
  availability_note?: string;
  effective_rsl_hours: number;
  safety_eligibility: LotIntelligenceProfile['safety_eligibility'];
  mandi_arrivals_disclaimer: string;
  sell_now_vs_store: {
    best_sell_now: DecisionOption | null;
    best_store_and_sell: DecisionOption | null;
    recommended_strategy: string;
  };
  verified_buyer_demands?: MarketMatchCandidate[];
  alternative_channels?: MarketMatchCandidate[];
  mandi_benchmarks?: MarketMatchCandidate[];
  excluded_infeasible?: MarketMatchCandidate[];
  matches: MarketMatchCandidate[];
  rejected_demands: { demand_id: string; buyer_name: string; reason: string }[];
  auto_allocated: boolean;
  epistemic_labels: Record<string, string>;
}

export interface CollectiveMemberRecord {
  member_id: string;
  collective_id: string;
  lot_id: string;
  farmer_id: string;
  farmer_name: string;
  village: string;
  contributed_qty_q: number;
  consent_status: 'PENDING' | 'CONSENTED' | 'DECLINED' | 'WITHDRAWN';
  consent_ts?: string | null;
  expected_gross_inr: number;
  expected_transport_inr: number;
  expected_other_fees_inr: number;
  expected_net_inr: number;
  consignment_id?: string | null;
  settlement_id?: string | null;
}

export interface CollectiveRecord {
  collective_id: string;
  organizer_id: string;
  organizer_role: string;
  title: string;
  crop: string;
  destination_id: string;
  buyer_demand_id?: string | null;
  buyer_id?: string | null;
  target_qty_q: number;
  vehicle_id?: string | null;
  status: string;
  route_plan: {
    solver_used?: string;
    vehicle_id?: string;
    vehicle_name?: string;
    vehicle_capacity_q?: number;
    total_consented_qty_q?: number;
    fill_rate_pct?: number;
    reference_rate_inr_q?: number;
    is_estimate_disclaimer?: string;
    pooled_cost_per_q?: number;
    unpooled_cost_per_q?: number;
    freight_savings_pct?: number;
    plan_version?: number;
    requires_reconsent?: boolean;
    reconsent_reason?: string;
    stops?: {
      lot_id: string;
      farmer_name: string;
      crop: string;
      quantity_q: number;
      fefo_unload_order: number;
      deck_zone: string;
      pooled_freight_inr: number;
      unpooled_freight_inr: number;
      freight_savings_inr: number;
    }[];
  };
  members: CollectiveMemberRecord[];
  created_at: string;
  updated_at: string;
}

export interface EnrichedPassportView {
  lot_id: string;
  parent_lot_id?: string | null;
  root_lot_id: string;
  crop: CropType;
  variety: string;
  variety_recorded?: boolean;
  category_reference_variety?: string | null;
  grade: GradeType;
  harvest_ts: string;
  quantity_q: number;
  status: string;
  risk_status: RiskStatusType;
  farmer_identity: {
    farmer_name: string;
    village: string;
    village_recorded?: boolean;
    consent: {
      lot_id: string;
      share_farmer_name: boolean;
      share_village: boolean;
      updated_by: string;
      updated_at: string;
    };
  };
  observations: {
    latest_temp_c: number;
    latest_rh_pct: number;
    storage_tier: string;
    data_origin: string;
    observation_mode?: string;
    telemetry_source?: string;
    has_inspection?: boolean;
  };
  inspections: LotInspectionRecord[];
  storage_events: { booking_id: string; chamber_id: string; status: string; intake_ts?: string | null; release_ts?: string | null }[];
  transport_events: { trip_id: string; origin_id: string; destination_id: string; status: string }[];
  buyer_delivery_status: { order_id: string; status: string; agreed_qty_q?: number; received_qty_q?: number | null }[];
  settlement_status: string;
  verification_state?: 'NOT_VERIFIED' | 'FAILED' | 'HASH_CHAIN_VERIFIED';
  physical_inspection_status?: 'VERIFIED' | 'UNVERIFIED';
  chain_valid: boolean;
  block_count: number;
  latest_hash: string;
  qr_payload: string;
  blocks: TraceabilityBlock[];
  structured_events: {
    event_id: string;
    ts: string;
    actor: string;
    organization: string;
    event_type: string;
    source: string;
    evidence_ref: string;
    location?: string;
    quantity_q?: number;
    payload_hash?: string | null;
    details: string;
  }[];
  integrity_disclaimer: string;
  public_redacted: boolean;
}

export interface RescueOperationRecord {
  rescue_id: string;
  lot_id: string;
  tier: number;
  target_id: string;
  target_name: string;
  target_category: string;
  quantity_q: number;
  unit_price_inr_q: number;
  salvage_value_inr: number;
  loss_avoided_inr: number;
  food_saved_kg: number;
  edibility_class: string;
  status: string;
  spoilage_loss_q: number;
  received_qty_q?: number | null;
  recovered_value_inr?: number | null;
  receiver_name?: string;
  proof_note?: string;
  actor_id: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface SurplusOverviewResponse {
  surplus_lots: {
    lot_id: string;
    farmer_name: string;
    crop: string;
    grade: string;
    available_qty_q: number;
    risk_status: RiskStatusType;
    effective_rsl_hours: number;
    status: string;
    already_rescued: boolean;
    safety_eligibility: LotIntelligenceProfile['safety_eligibility'];
    options: (RescueOption & {
      remaining_capacity_q?: number;
      eligible_for_safety?: boolean;
      safety_note?: string | null;
    })[];
  }[];
  buyer_capacities: {
    buyer_id: string;
    total_capacity_q: number;
    used_capacity_q: number;
    remaining_capacity_q: number;
    updated_at: string;
  }[];
  rescue_operations: RescueOperationRecord[];
  totals: {
    at_risk_q?: number;
    eligible_q?: number;
    proposed_q?: number;
    accepted_q?: number;
    committed_qty_q?: number;
    dispatched_q?: number;
    received_q?: number;
    recovered_qty_q: number;
    confirmed_value_recovered_inr?: number;
    value_recovered_inr: number;
    potential_recovery_value_inr?: number;
    disposed_spoilage_q: number;
  };
}

export interface DigitalTwinSnapshot {
  generated_at: string;
  virtual_mode: boolean;
  filters_applied: Record<string, string>;
  lots: (Lot & { available_qty_q: number; location_node: string; data_origin: string })[];
  hubs: (StorageHub & {
    capacity_q: number;
    occupied_q: number;
    reserved_q: number;
    utilization_pct: number;
    data_origin: string;
  })[];
  markets: (MarketNode & { data_origin: string })[];
  buyers: (SecondaryBuyer & { data_origin: string })[];
  buyer_demands: BuyerDemandRecord[];
  trucks: (Truck & { data_origin: string })[];
  trips: TransportTripRecord[];
  shared_trips: SharedTripView[];
  collectives: CollectiveRecord[];
  supply_vs_demand: {
    crop: string;
    available_supply_q: number;
    open_buyer_demand_q: number;
    unmatched_surplus_q: number;
  }[];
  bottlenecks: { kind: string; severity: string; target_id: string; message: string }[];
  timeline: WorkflowEventRecord[];
  data_provenance_legend: Record<string, string>;
}

/** Money across many possible weeks. `median` is the most likely amount, p10 to p90 the usual range. */
export interface MoneyOdds {
  mean: number;
  median: number;
  p05: number;
  p10: number;
  p90: number;
  p95: number;
}

export interface MonteCarloResult {
  n_trials: number;
  n_lots: number;
  month?: number;
  independent_policy: { net_inr: MoneyOdds };
  bccn_cooperative_policy: { net_inr: MoneyOdds };
  cooperative_gain_inr: MoneyOdds;
  chance_together_pays_more: number;
  /** Crops whose price in the app is far from the last mandi reports. */
  price_check?: { crop: string; used_inr_q: number; reported_inr_q: number }[];
  /** Only for a signed-in farmer who has a crop for sale. */
  mine?: { n_lots: number; crops: string[]; quantity_q: number; alone_inr: MoneyOdds; together_inr: MoneyOdds; gain_inr: MoneyOdds } | null;
}

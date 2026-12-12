export type CropType = 'tomato' | 'onion' | 'potato';
export type GradeType = 'A' | 'B' | 'C';
export type StorageTierType = 'ambient' | 'zecc' | 'evaporative' | 'solar' | 'cold' | 'reefer';
export type RiskStatusType = 'GREEN' | 'AMBER' | 'RED';
export type CrisisType = 'compressor_fail' | 'door_open' | 'highway_jam' | 'ethylene_alert';
export type UserRole = 'command_operator' | 'hub_manager' | 'dispatcher' | 'auditor' | 'farmer';
export type FarmerLanguage = 'mr' | 'hi' | 'en';

export interface FarmerProfile {
  farmer_id: string;
  farmer_name: string;
  village: string;
  email?: string;
}

export interface FarmerAuthResponse {
  farmer_id: string;
  farmer_name: string;
  email: string;
  village: string;
  access_token: string | null;
  provider: 'supabase' | 'local_sqlite' | string;
  requires_email_confirmation: boolean;
}

export interface AuthConfigResponse {
  provider: string;
  supabase_configured: boolean;
  demo_accounts_enabled: boolean;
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
  af: number;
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
  slots: VoiceParseResponse['slots'];
}

export interface VoiceParseResponse {
  model: string;
  text: string;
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
  series?: MarketOutlookSeries[];
}

export interface TomatoPhotoAssessResponse {
  available: boolean;
  reason?: string;
  model?: string;
  predicted_class?: 'unripe' | 'ripe' | 'reject' | 'raw' | 'half_ripe' | 'rotten';
  confidence?: number;
  probabilities?: Record<string, number>;
  domain_warning?: string;
  rotten_detection_usable?: boolean;
}

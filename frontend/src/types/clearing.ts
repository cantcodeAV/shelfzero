// Sell Together — Corridor Clearing with Cooperation Dividend (contracts for /api/clearing/*)

export type ClearingCrowding = 'off' | 'low' | 'medium' | 'high';

export type ClearingRoundStatus =
  | 'PREVIEW'
  | 'PENDING_ACCEPTANCE'
  | 'AGREED'
  | 'COMMITTED'
  | 'ABSTAINED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'SUPERSEDED';

export type ClearingResponse = 'PREVIEW' | 'PENDING' | 'ACCEPTED' | 'COMMITTED' | 'NOT_OFFERED';

export interface ClearingOptionView {
  option_id: string;
  action: 'SELL_NOW' | 'STORE_THEN_SELL' | 'PROCESS';
  label: string;
  target_market: string;
  target_name: string;
  storage_tier: string | null;
  hold_days: number;
  spoilage_pct: number;
  reason_code: string;
}

export interface ClearingParticipant {
  lot_id: string;
  farmer_id: string;
  farmer_name: string;
  crop: 'tomato' | 'onion' | 'potato';
  grade: string;
  quantity_q: number;
  independent: ClearingOptionView & { value_inr: number; crowding_loss_inr: number; net_inr: number };
  together: ClearingOptionView & {
    value_inr: number | null;
    crowding_loss_inr: number | null;
    net_before_transfer_inr: number | null;
  };
  moved: boolean;
  transfer_inr: number | null;
  final_inr: number | null;
  gain_inr: number | null;
  response: ClearingResponse;
  terms_changed: boolean;
  responded_at: string | null;
}

export interface ClearingMarketFlow {
  market_id: string;
  market_name: string;
  crop: string;
  sale_day: number;
  room_q: number;
  gross_price_inr_q: number;
  independent_q: number;
  together_q: number;
  independent_price_dip_pct: number;
  together_price_dip_pct: number;
}

export interface ClearingTotals {
  participants: number;
  lots_moved: number;
  total_quantity_q: number;
  independent_total_inr: number;
  together_total_inr: number;
  surplus_inr: number;
  independent_crowding_loss_inr: number;
  together_crowding_loss_inr: number;
  external_lots: number;
  external_quantity_q: number;
  transfers_sum_inr?: number;
  shared_dividend_inr?: number;
  dividend_per_q_inr?: number;
}

export interface ClearingOptedOut {
  lot_id: string;
  farmer_id: string;
  farmer_name: string;
  crop: string;
  quantity_q: number;
  status: 'DECLINED' | 'REMOVED';
  reason: string;
  keeps_plan: string;
  ts: string;
}

export interface ClearingEvent {
  ts: string;
  type: string;
  detail: string;
  actor_role?: string | null;
}

export interface ClearingRound {
  round_id: string | null;
  status: ClearingRoundStatus;
  version: number;
  crop: string;
  outcome: 'OFFER' | 'ABSTAIN';
  abstain_reason: string | null;
  totals: ClearingTotals | null;
  market_flows: ClearingMarketFlow[];
  solver: { solver: string; status: string; wall_ms: number; variables?: number; optimality_gap_note?: string } | null;
  scenario: {
    crowding: ClearingCrowding;
    price_dip_per_100pct_over_room: number;
    max_price_dip_pct: number;
    room_scale: number;
    provenance: string;
  } | null;
  disclaimers: string[];
  baseline_overbooked?: { resource_id: string; kind: string; name: string; requested_q: number; capacity_q: number }[];
  allocation_rule?: string | null;
  participants: ClearingParticipant[];
  opted_out: ClearingOptedOut[];
  excluded_lots?: { lot_id: string; farmer_name?: string; crop?: string; reason: string }[];
  events: ClearingEvent[];
  created_at?: string;
  expires_at?: string | null;
  committed_at?: string | null;
  reconsent_needed?: number;
}

export interface FarmerClearingLot {
  lot_id: string;
  crop: 'tomato' | 'onion' | 'potato';
  grade: string;
  quantity_q: number;
  independent: ClearingParticipant['independent'];
  together: ClearingParticipant['together'];
  moved: boolean;
  transfer_inr: number | null;
  final_inr: number | null;
  gain_inr: number | null;
  response: ClearingResponse;
  terms_changed: boolean;
  responded_at: string | null;
}

export interface FarmerClearingOffer {
  round_id: string;
  status: ClearingRoundStatus;
  version: number;
  outcome: 'OFFER' | 'ABSTAIN';
  abstain_reason: string | null;
  expires_at: string | null;
  created_at: string;
  committed_at: string | null;
  participant_count: number;
  accepted_count: number;
  network_extra_inr: number | null;
  crowding: ClearingCrowding | null;
  my_lots: FarmerClearingLot[];
  my_opted_out: {
    lot_id: string;
    crop: string;
    quantity_q: number;
    status: string;
    reason: string;
    keeps_plan: string;
    keeps_option?: Pick<ClearingOptionView, 'option_id' | 'action' | 'label' | 'target_market' | 'target_name' | 'storage_tier' | 'hold_days'> | null;
  }[];
  disclaimers: string[];
}

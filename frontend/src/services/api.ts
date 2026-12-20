import type {
  AuthConfigResponse,
  CropType,
  CrisisInjectRequest,
  DecisionReport,
  DispatchComparison,
  DispatchPoolRequest,
  FarmerAuthResponse,
  FarmerProfile,
  ForecastResponse,
  HorizonLedgerResponse,
  IotTelemetryRequest,
  IotTelemetryResponse,
  Lot,
  LotCreateRequest,
  MarketOutlookResponse,
  PassportAuditResponse,
  PassportResponse,
  RescueApproveRequest,
  RescueApproveResponse,
  RescueCascadeResult,
  RescueOption,
  StateSnapshot,
  StorageBookRequest,
  StorageChamber,
  TomatoPhotoAssessResponse,
  VoiceParseResponse,
  VoiceTranscribeResponse,
  BuyerDemandRecord,
  BuyerOrderRecord,
  ChamberHealthResponse,
  CollectionRequestRecord,
  CollectiveRecord,
  ConsignmentRecord,
  DigitalTwinSnapshot,
  EnrichedPassportView,
  InventoryLotDetailResponse,
  InventoryLotRecord,
  LotInspectionRecord,
  LotIntelligenceProfile,
  LotJourneyResponse,
  MarketMatchingReport,
  ReservationRecord,
  RescueOperationRecord,
  SurplusOverviewResponse,
  OperatorIncidentRecord,
  OperatorOverviewResponse,
  OperatorQueueItem,
  ProductRole,
  SettlementRecord,
  StorageBookingRecord,
  TransportTripRecord,
  TransportVehicleRecord,
  WorkflowEventRecord,
  AggregatorInfo,
  ListingRecord,
  FarmerBookingRecord,
  SharedTripView,
  StorageCropSetting,
  StorageOptionView,
  FarmerActivityItem,
  TransporterInfo,
  MonteCarloResult,
} from '../types/shelfzero';
import type { ClearingCrowding, ClearingRound, FarmerClearingOffer } from '../types/clearing';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

let _authToken: string | null =
  typeof window !== 'undefined'
    ? window.localStorage.getItem('shelfzero_auth_token')
    : null;

let _onUnauthorizedHandler: (() => void) | null = null;

export function setApiAuthToken(token: string | null): void {
  _authToken = token;
}

export function setOnUnauthorized(handler: (() => void) | null): void {
  _onUnauthorizedHandler = handler;
}

export function formatApiErrorDetail(raw: unknown, fallback: string): string {
  if (!raw) return fallback;
  if (typeof raw === 'string') return raw.trim() || fallback;
  if (Array.isArray(raw)) {
    const parts = raw
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          const msg = typeof rec.msg === 'string' ? rec.msg : typeof rec.message === 'string' ? rec.message : '';
          const locArr = Array.isArray(rec.loc)
            ? rec.loc.filter((seg) => seg !== 'body' && seg !== 'query').map(String)
            : [];
          if (msg && locArr.length > 0) return `${locArr.join('.')}: ${msg}`;
          if (msg) return msg;
          return JSON.stringify(rec);
        }
        return String(item);
      })
      .filter(Boolean);
    return parts.length > 0 ? parts.join(' • ') : fallback;
  }
  if (typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    const candidate = rec.message ?? rec.detail ?? rec.error ?? rec.reason;
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    if (candidate) return formatApiErrorDetail(candidate, fallback);
    try {
      return JSON.stringify(rec);
    } catch {
      return fallback;
    }
  }
  return String(raw);
}

export { request as apiRequest };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const authHeader: Record<string, string> = _authToken
    ? { Authorization: `Bearer ${_authToken}` }
    : {};
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...authHeader,
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (res.status === 401 && _authToken && _onUnauthorizedHandler && !path.startsWith('/api/auth/')) {
    _onUnauthorizedHandler();
  }

  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { detail?: unknown; message?: unknown; error?: unknown };
      const raw = body?.detail ?? body?.message ?? body?.error;
      if (raw !== undefined && raw !== null) {
        detail = formatApiErrorDetail(raw, detail);
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export function getLiveWebSocketUrl(token?: string | null): string {
  const explicit = import.meta.env.VITE_WS_URL as string | undefined;
  const tok = token === undefined ? _authToken : token;
  const qs = tok ? `?token=${encodeURIComponent(tok)}` : '';
  if (explicit) return `${explicit}${qs}`;
  if (API_BASE) {
    try {
      const base = new URL(API_BASE, window.location.href);
      const wsProto = base.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${base.host}/ws/live${qs}`;
    } catch {
      // Fall back to current origin below if VITE_API_BASE_URL is not a valid URL
    }
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/live${qs}`;
}

export const shelfZeroApi = {
  getAuthConfig: (): Promise<AuthConfigResponse> =>
    request<AuthConfigResponse>('/api/auth/config'),

  loginFarmer: (email: string, password: string): Promise<FarmerAuthResponse> =>
    request<FarmerAuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  loginFarmerPhone: (phone: string, pin: string): Promise<FarmerAuthResponse> =>
    request<FarmerAuthResponse>('/api/auth/login-phone', {
      method: 'POST',
      body: JSON.stringify({ phone, pin }),
    }),

  registerFarmerAccount: (
    farmer_name: string,
    email: string,
    password: string,
    village = '',
  ): Promise<FarmerAuthResponse> =>
    request<FarmerAuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ farmer_name, email, password, village }),
    }),

  registerFarmerPhone: (
    farmer_name: string,
    phone: string,
    pin: string,
    village = '',
  ): Promise<FarmerAuthResponse> =>
    request<FarmerAuthResponse>('/api/auth/register-phone', {
      method: 'POST',
      body: JSON.stringify({ farmer_name, phone, pin, village }),
    }),

  setFarmerPin: (pin: string, phone?: string): Promise<{ farmer_id: string; phone_last4: string; pin_set: boolean }> =>
    request<{ farmer_id: string; phone_last4: string; pin_set: boolean }>('/api/auth/pin', {
      method: 'POST',
      body: JSON.stringify({ pin, phone }),
    }),

  getAuthMe: (): Promise<FarmerProfile> => request<FarmerProfile>('/api/auth/me'),

  guestSession: (): Promise<FarmerAuthResponse> =>
    request<FarmerAuthResponse>('/api/auth/guest', { method: 'POST' }),

  continueAsDemo: (): Promise<FarmerAuthResponse> =>
    request<FarmerAuthResponse>('/api/auth/demo-continue', { method: 'POST' }),

  resetDemoOnly: (): Promise<StateSnapshot> =>
    request<StateSnapshot>('/api/demo/reset', { method: 'POST' }),

  startDemoSession: (role: ProductRole, org_id?: string): Promise<FarmerAuthResponse> =>
    request<FarmerAuthResponse>('/api/auth/demo-session', {
      method: 'POST',
      body: JSON.stringify({ role, org_id }),
    }),

  getDemoAccounts: (): Promise<FarmerProfile[]> =>
    request<FarmerProfile[]>('/api/auth/demo-accounts'),

  getFarmers: (): Promise<FarmerProfile[]> => request<FarmerProfile[]>('/api/farmers'),

  createFarmer: (farmer_name: string, village = ''): Promise<FarmerProfile> =>
    request<FarmerProfile>('/api/farmers', {
      method: 'POST',
      body: JSON.stringify({ farmer_name, village }),
    }),

  getState: (): Promise<StateSnapshot> => request<StateSnapshot>('/api/state'),

  createLot: (payload: LotCreateRequest): Promise<Lot> =>
    request<Lot>('/api/lots', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveFarmerPlan: (
    lotId: string,
    payload: {
      buyer_id?: string | null;
      buyer_name: string;
      buyer_type: 'mandi' | 'buyer';
      offer_inr_per_q?: number | null;
      storage_chamber_id?: string | null;
      transport_mode?: 'shared' | 'solo' | 'self' | null;
      intent?: 'sell_now' | 'store_then_sell';
      hold_days?: number;
    },
  ): Promise<Lot> =>
    request<Lot>(`/api/lots/${encodeURIComponent(lotId)}/plan`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAvailabilityForecast: (crop: CropType | 'all' = 'all'): Promise<ForecastResponse> =>
    request<ForecastResponse>(`/api/forecast/availability?crop=${encodeURIComponent(crop)}`),

  getLotDecisions: (
    lotId: string,
    params?: { hold_days?: number; lambda_risk?: number },
  ): Promise<DecisionReport> => {
    const query = new URLSearchParams();
    if (params?.hold_days !== undefined) query.set('hold_days', String(params.hold_days));
    if (params?.lambda_risk !== undefined) query.set('lambda_risk', String(params.lambda_risk));
    const qs = query.toString();
    return request<DecisionReport>(`/api/decisions/${encodeURIComponent(lotId)}${qs ? `?${qs}` : ''}`);
  },

  poolDispatch: (payload: DispatchPoolRequest = { apply: true }): Promise<DispatchComparison> =>
    request<DispatchComparison>('/api/dispatch/pool', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  injectCrisis: (payload: CrisisInjectRequest): Promise<RescueCascadeResult> =>
    request<RescueCascadeResult>('/api/crisis/inject', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  approveRescue: (payload: RescueApproveRequest): Promise<RescueApproveResponse> =>
    request<RescueApproveResponse>('/api/rescue/approve', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetCrisis: (): Promise<StateSnapshot> =>
    request<StateSnapshot>('/api/crisis/reset', {
      method: 'POST',
    }),

  sendIotTelemetry: (payload: IotTelemetryRequest): Promise<IotTelemetryResponse> =>
    request<IotTelemetryResponse>('/api/iot/telemetry', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  setSensorMode: (virtualMode: boolean): Promise<{ virtual_mode: boolean }> =>
    request<{ virtual_mode: boolean }>('/api/iot/mode', {
      method: 'POST',
      body: JSON.stringify({ virtual_mode: virtualMode }),
    }),

  bookStorageSlot: (payload: StorageBookRequest): Promise<StorageChamber> =>
    request<StorageChamber>('/api/storage/book', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPassport: (lotId: string): Promise<PassportResponse> =>
    request<PassportResponse>(`/api/passport/${encodeURIComponent(lotId)}`),

  auditPassport: (lotId: string, simulateTamper = false): Promise<PassportAuditResponse> =>
    request<PassportAuditResponse>(
      `/api/passport/${encodeURIComponent(lotId)}/audit?simulate_tamper=${String(simulateTamper)}`,
    ),

  createPresetSmallholders: (
    mode: 'mixed_corridor' | 'tomato_cluster' = 'mixed_corridor',
  ): Promise<Lot[]> =>
    request<Lot[]>('/api/lots/preset-smallholders', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),

  getHorizonLedger: (horizonHours = 0): Promise<HorizonLedgerResponse> =>
    request<HorizonLedgerResponse>(`/api/analytics/ledger?horizon_h=${horizonHours}`),

  getRescuePlan: (lotId: string): Promise<RescueOption[]> =>
    request<RescueOption[]>(`/api/rescue/${encodeURIComponent(lotId)}/plan`),

  // Real-Data Pack Intelligence Endpoints
  getDataProvenance: (): Promise<Record<string, unknown>> =>
    request<Record<string, unknown>>('/api/data/provenance'),

  getDomainConfig: (): Promise<Record<string, unknown>> =>
    request<Record<string, unknown>>('/api/config/domain'),

  getCorridorWeather: (): Promise<Record<string, unknown>> =>
    request<Record<string, unknown>>('/api/weather/corridor'),

  getMandiIntelligence: (crop: 'tomato' | 'onion' | 'potato' = 'tomato'): Promise<Record<string, unknown>> =>
    request<Record<string, unknown>>(`/api/mandi/intelligence?crop=${crop}`),

  getIotWaveforms: (): Promise<Record<string, unknown>> =>
    request<Record<string, unknown>>('/api/iot/waveforms'),

  getGeoInfrastructure: (): Promise<Record<string, unknown>> =>
    request<Record<string, unknown>>('/api/geo/infrastructure'),

  getLogisticsRoutes: (
    origin = 'apmc_lasalgaon',
    crop: 'tomato' | 'onion' | 'potato' = 'tomato',
    quantityQ = 10,
    dayOfWeek?: string,
  ): Promise<Record<string, unknown>> => {
    const q = new URLSearchParams({
      origin,
      crop,
      quantity_q: String(quantityQ),
    });
    if (dayOfWeek) q.set('day_of_week', dayOfWeek);
    return request<Record<string, unknown>>(`/api/logistics/routes?${q.toString()}`);
  },

  refreshRealData: (): Promise<{ refreshed: boolean; count: number; fetched_at?: string; reason?: string }> =>
    request('/api/real-data/refresh', { method: 'POST' }),

  parseVoiceUtterance: (text: string, language?: string): Promise<VoiceParseResponse> =>
    request<VoiceParseResponse>('/api/ml/voice/parse', {
      method: 'POST',
      body: JSON.stringify({ text, language }),
    }),

  getMarketOutlook: (crop?: CropType, market?: string): Promise<MarketOutlookResponse> => {
    const q = new URLSearchParams();
    if (crop) q.set('crop', crop);
    if (market) q.set('market', market);
    return request<MarketOutlookResponse>(`/api/ml/market/outlook?${q.toString()}`);
  },

  assessTomatoPhoto: (imageBase64: string): Promise<TomatoPhotoAssessResponse> =>
    request<TomatoPhotoAssessResponse>('/api/ml/vision/assess', {
      method: 'POST',
      body: JSON.stringify({ image_base64: imageBase64 }),
    }),

  transcribeVoiceAudio: async (
    audioBlob: Blob,
    language?: string,
  ): Promise<VoiceTranscribeResponse> => {
    const fd = new FormData();
    fd.append('file', audioBlob, 'voice.wav');
    if (language) fd.append('language', language);
    const res = await fetch(`${API_BASE}/api/ml/voice/transcribe`, {
      method: 'POST',
      headers: _authToken ? { Authorization: `Bearer ${_authToken}` } : undefined,
      body: fd,
    });
    if (!res.ok) {
      let detail = `${res.status} ${res.statusText}`;
      try {
        const body = (await res.json()) as { detail?: unknown; message?: unknown };
        detail = formatApiErrorDetail(body?.detail ?? body?.message, detail);
      } catch {
        // ignore non-JSON error body
      }
      throw new Error(detail);
    }
    return (await res.json()) as VoiceTranscribeResponse;
  },

  // -------------------------------------------------------------------------
  // Connected 5-Role Supply-Chain Workflow APIs
  // -------------------------------------------------------------------------

  confirmLotPlan: (
    lotId: string,
    payload: {
      option_id: string;
      action_type: string;
      label: string;
      buyer_name?: string;
      target_market?: string;
      storage_tier?: string;
      hold_days?: number;
      expected_gross_inr?: number;
      estimated_charges_inr?: number;
      expected_net_inr?: number;
      data_source?: string;
      data_date?: string;
      request_collection?: boolean;
    },
  ) =>
    request(`/api/lots/${encodeURIComponent(lotId)}/confirm-plan`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getLotJourney: (lotId: string): Promise<LotJourneyResponse> =>
    request<LotJourneyResponse>(`/api/lots/${encodeURIComponent(lotId)}/journey`),

  listCollectionRequests: (): Promise<CollectionRequestRecord[]> =>
    request<CollectionRequestRecord[]>('/api/collection-requests'),

  createCollectionRequest: (payload: {
    lot_id: string;
    requested_qty_q?: number;
    proposed_pickup_ts?: string;
    destination_id?: string;
    notes?: string;
  }): Promise<CollectionRequestRecord> =>
    request<CollectionRequestRecord>('/api/collection-requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCollectionRequest: (
    requestId: string,
    payload: {
      status: string;
      accepted_qty_q?: number;
      proposed_pickup_ts?: string;
      reason?: string;
    },
  ): Promise<CollectionRequestRecord> =>
    request<CollectionRequestRecord>(`/api/collection-requests/${encodeURIComponent(requestId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listConsignments: (
    lotId?: string,
    opts?: { availableOnly?: boolean; includeClosed?: boolean },
  ): Promise<ConsignmentRecord[]> => {
    const q = new URLSearchParams();
    if (lotId) q.set('lot_id', lotId);
    if (opts?.availableOnly) q.set('available_only', 'true');
    if (opts?.includeClosed) q.set('include_closed', 'true');
    const qs = q.toString();
    return request<ConsignmentRecord[]>(qs ? `/api/consignments?${qs}` : '/api/consignments');
  },

  createConsignment: (payload: {
    allocations: { lot_id: string; allocated_qty_q: number }[];
    destination_id: string;
    buyer_id?: string;
    target_window?: string;
    notes?: string;
  }): Promise<ConsignmentRecord> =>
    request<ConsignmentRecord>('/api/consignments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listBuyerOrders: (consignmentId?: string): Promise<BuyerOrderRecord[]> =>
    request<BuyerOrderRecord[]>(
      consignmentId
        ? `/api/buyer-orders?consignment_id=${encodeURIComponent(consignmentId)}`
        : '/api/buyer-orders',
    ),

  createBuyerOrder: (
    consignmentId: string,
    payload: {
      buyer_id: string;
      agreed_rate_inr_q: number;
      agreed_qty_q?: number;
      delivery_deadline?: string;
      terms?: string;
    },
  ): Promise<BuyerOrderRecord> =>
    request<BuyerOrderRecord>(`/api/consignments/${encodeURIComponent(consignmentId)}/buyer-orders`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBuyerOrder: (
    orderId: string,
    payload: { status: string; received_qty_q?: number; discrepancy_notes?: string },
  ): Promise<BuyerOrderRecord> =>
    request<BuyerOrderRecord>(`/api/buyer-orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listSettlements: (): Promise<SettlementRecord[]> =>
    request<SettlementRecord[]>('/api/settlements'),

  createSettlement: (payload: {
    consignment_id: string;
    order_id: string;
    transport_fee_inr?: number;
    storage_fee_inr?: number;
    handling_fee_inr?: number;
    aggregator_commission_pct?: number;
    other_deductions_inr?: number;
  }): Promise<SettlementRecord> =>
    request<SettlementRecord>('/api/settlements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recordSettlementPayment: (
    settlementId: string,
    payload: { amount_inr: number; method?: string; reference?: string },
  ): Promise<SettlementRecord> =>
    request<SettlementRecord>(`/api/settlements/${encodeURIComponent(settlementId)}/payments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listStorageBookings: (): Promise<StorageBookingRecord[]> =>
    request<StorageBookingRecord[]>('/api/storage/bookings'),

  createStorageBooking: (payload: {
    lot_id: string;
    chamber_id: string;
    consignment_id?: string;
    requested_qty_q?: number;
    duration_days?: number;
    notes?: string;
  }): Promise<StorageBookingRecord> =>
    request<StorageBookingRecord>('/api/storage/bookings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStorageBooking: (
    bookingId: string,
    payload: {
      status: string;
      chamber_id?: string;
      received_qty_q?: number;
      released_qty_q?: number;
      reason?: string;
    },
  ): Promise<StorageBookingRecord> =>
    request<StorageBookingRecord>(`/api/storage/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listTransportRequests: (): Promise<Lot[]> =>
    request<Lot[]>('/api/transport/requests'),

  listVehicles: (): Promise<TransportVehicleRecord[]> =>
    request<TransportVehicleRecord[]>('/api/transport/vehicles'),

  createVehicle: (payload: {
    name: string;
    vehicle_type?: string;
    capacity_q: number;
    cooling_type?: string;
    driver_name: string;
    driver_phone?: string;
    condition_note?: string;
  }): Promise<TransportVehicleRecord> =>
    request<TransportVehicleRecord>('/api/transport/vehicles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listTrips: (lotId?: string): Promise<TransportTripRecord[]> =>
    request<TransportTripRecord[]>(
      lotId ? `/api/transport/trips?lot_id=${encodeURIComponent(lotId)}` : '/api/transport/trips',
    ),

  createTrip: (payload: {
    vehicle_id: string;
    consignment_id?: string;
    lot_ids: string[];
    origin_id?: string;
    destination_id?: string;
    freight_total_inr?: number;
    eta_ts?: string;
  }): Promise<TransportTripRecord> =>
    request<TransportTripRecord>('/api/transport/trips', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTrip: (
    tripId: string,
    payload: {
      status: string;
      eta_ts?: string;
      delay_reason?: string;
      receiver_name?: string;
      received_qty_q?: number;
      discrepancy_notes?: string;
      proof_note?: string;
    },
  ): Promise<TransportTripRecord> =>
    request<TransportTripRecord>(`/api/transport/trips/${encodeURIComponent(tripId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getOperatorOverview: (): Promise<OperatorOverviewResponse> =>
    request<OperatorOverviewResponse>('/api/operator/overview'),

  getOperatorActionQueue: (): Promise<OperatorQueueItem[]> =>
    request<OperatorQueueItem[]>('/api/operator/action-queue'),

  listIncidents: (): Promise<OperatorIncidentRecord[]> =>
    request<OperatorIncidentRecord[]>('/api/operator/incidents'),

  createIncident: (payload: {
    target_id: string;
    entity_kind?: 'lot' | 'chamber' | 'trip' | 'consignment' | 'corridor';
    crisis_type?: string;
    severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    title: string;
    summary: string;
    source?: string;
    status_reason?: string;
    affected_lot_ids?: string[];
    trip_id?: string | null;
    chamber_id?: string | null;
    consignment_id?: string | null;
    assigned_role?: ProductRole | null;
    assigned_action?: string | null;
  }): Promise<OperatorIncidentRecord> =>
    request<OperatorIncidentRecord>('/api/operator/incidents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  actOnIncident: (
    incidentId: string,
    payload: {
      status?: string;
      assigned_role?: ProductRole;
      assigned_action?: string;
      rescue_tier?: number;
      outcome?: string;
      status_reason?: string;
    },
  ): Promise<OperatorIncidentRecord> =>
    request<OperatorIncidentRecord>(`/api/operator/incidents/${encodeURIComponent(incidentId)}/actions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getEntityEvents: (entityType: string, entityId: string): Promise<WorkflowEventRecord[]> =>
    request<WorkflowEventRecord[]>(
      `/api/entities/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/events`,
    ),

  // -------------------------------------------------------------------------
  // Farmer-View Endpoints (Aggregators, Listings, Bookings, Trips, Activity)
  // -------------------------------------------------------------------------

  getAggregators: (): Promise<AggregatorInfo[]> =>
    request<AggregatorInfo[]>('/api/aggregators'),

  createListing: (payload: {
    lot_id: string;
    aggregator_id: string;
    expected_price_inr_q?: number;
  }): Promise<ListingRecord> =>
    request<ListingRecord>('/api/listings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getListings: (): Promise<ListingRecord[]> =>
    request<ListingRecord[]>('/api/listings'),

  createFarmerStorageBooking: (payload: {
    lot_id?: string;
    listing_id?: string;
    provider_id: string;
    duration_days?: number;
    requester_type?: 'farmer' | 'aggregator';
    requester_id?: string;
  }): Promise<FarmerBookingRecord> =>
    request<FarmerBookingRecord>('/api/bookings/storage', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createFarmerTransportBooking: (payload: {
    lot_id?: string;
    listing_id?: string;
    provider_id: string;
    requester_type?: 'farmer' | 'aggregator';
    requester_id?: string;
  }): Promise<FarmerBookingRecord> =>
    request<FarmerBookingRecord>('/api/bookings/transport', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBookingStatus: (bookingId: string, status: string): Promise<FarmerBookingRecord> =>
    request<FarmerBookingRecord>(`/api/bookings/${encodeURIComponent(bookingId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  getSharedTrips: (destinationId?: string, crop?: CropType, ownerId?: string): Promise<SharedTripView[]> => {
    const q = new URLSearchParams();
    if (destinationId) q.set('destination_id', destinationId);
    if (crop) q.set('crop', crop);
    if (ownerId) q.set('owner_id', ownerId);
    return request<SharedTripView[]>(`/api/trips?${q.toString()}`);
  },

  getStorageOptions: (crop: CropType, quantityQ: number, durationDays = 7, lotId?: string): Promise<StorageOptionView[]> => {
    const q = new URLSearchParams({
      crop,
      quantity_q: String(quantityQ),
      duration_days: String(durationDays),
    });
    if (lotId) q.set('lot_id', lotId);
    return request<StorageOptionView[]>(`/api/storage/options?${q.toString()}`);
  },

  getFarmerActivity: (): Promise<FarmerActivityItem[]> =>
    request<FarmerActivityItem[]>('/api/farmer/activity'),

  getChamberHealth: (chamberId: string): Promise<ChamberHealthResponse> =>
    request<ChamberHealthResponse>(`/api/storage/chambers/${encodeURIComponent(chamberId)}/health`),

  // -------------------------------------------------------------------------
  // Provider Views: Aggregator, Storage Owner, Transporter
  // -------------------------------------------------------------------------

  getAggregatorListings: (aggregatorId?: string): Promise<ListingRecord[]> =>
    request<ListingRecord[]>(
      aggregatorId
        ? `/api/aggregator/listings?aggregator_id=${encodeURIComponent(aggregatorId)}`
        : '/api/aggregator/listings',
    ),

  acceptListing: (listingId: string): Promise<ListingRecord> =>
    request<ListingRecord>(`/api/listings/${encodeURIComponent(listingId)}/accept`, {
      method: 'PATCH',
    }),

  rejectListing: (listingId: string): Promise<ListingRecord> =>
    request<ListingRecord>(`/api/listings/${encodeURIComponent(listingId)}/reject`, {
      method: 'PATCH',
    }),

  collectListing: (listingId: string, collectedQuantityQ: number): Promise<ListingRecord> =>
    request<ListingRecord>(`/api/listings/${encodeURIComponent(listingId)}/collect`, {
      method: 'POST',
      body: JSON.stringify({ collected_quantity_q: collectedQuantityQ }),
    }),

  recordListingSale: (
    listingId: string,
    salePriceInrQ: number,
    buyerName: string,
  ): Promise<ListingRecord> =>
    request<ListingRecord>(`/api/listings/${encodeURIComponent(listingId)}/sale`, {
      method: 'POST',
      body: JSON.stringify({ sale_price_inr_q: salePriceInrQ, buyer_name: buyerName }),
    }),

  getHubSettings: (hubId: string): Promise<StorageCropSetting[]> =>
    request<StorageCropSetting[]>(`/api/storage/hubs/${encodeURIComponent(hubId)}/settings`),

  updateHubSettings: (hubId: string, settings: StorageCropSetting[]): Promise<StorageCropSetting[]> =>
    request<StorageCropSetting[]>(`/api/storage/hubs/${encodeURIComponent(hubId)}/settings`, {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    }),

  getHubBookings: (hubId: string): Promise<FarmerBookingRecord[]> =>
    request<FarmerBookingRecord[]>(`/api/storage/hubs/${encodeURIComponent(hubId)}/bookings`),

  getTransporters: (): Promise<TransporterInfo[]> =>
    request<TransporterInfo[]>('/api/transporters'),

  createSharedTrip: (payload: {
    owner_id: string;
    origin_village: string;
    destination_id: string;
    departure_ts: string;
    arrival_ts: string;
    capacity_q: number;
    price_inr_per_q: number;
    price_inr_per_crate: number;
    trip_mode: 'Solo' | 'Shared';
    driver_name: string;
    driver_phone: string;
    loaded_cargo: { crop: CropType; quantity_q: number }[];
  }): Promise<SharedTripView> =>
    request<SharedTripView>('/api/trips', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSharedTrip: (
    tripId: string,
    payload: Partial<{
      origin_village: string;
      destination_id: string;
      departure_ts: string;
      arrival_ts: string;
      capacity_q: number;
      price_inr_per_q: number;
      price_inr_per_crate: number;
      trip_mode: 'Solo' | 'Shared';
      driver_name: string;
      driver_phone: string;
    }>,
  ): Promise<SharedTripView> =>
    request<SharedTripView>(`/api/trips/${encodeURIComponent(tripId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getOwnerTrips: (ownerId: string): Promise<SharedTripView[]> =>
    request<SharedTripView[]>(
      `/api/transport/owner-trips?owner_id=${encodeURIComponent(ownerId)}`,
    ),

  getOwnerTransportBookings: (ownerId: string): Promise<FarmerBookingRecord[]> =>
    request<FarmerBookingRecord[]>(
      `/api/transport/bookings?owner_id=${encodeURIComponent(ownerId)}`,
    ),

  // -------------------------------------------------------------------------
  // Unified P1 Inventory, Buyer Portal & Cross-Role Activity
  // -------------------------------------------------------------------------

  splitLot: (
    lotId: string,
    payload: { split_qty_q: number; reason?: string; destination_id?: string },
  ): Promise<{ parent_lot: Lot; child_lot: Lot; parent_inventory: InventoryLotRecord; child_inventory: InventoryLotRecord }> =>
    request(`/api/lots/${encodeURIComponent(lotId)}/split`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listInventoryLots: (): Promise<InventoryLotRecord[]> =>
    request<InventoryLotRecord[]>('/api/inventory/lots'),

  getInventoryLotDetail: (lotId: string): Promise<InventoryLotDetailResponse> =>
    request<InventoryLotDetailResponse>(`/api/inventory/lots/${encodeURIComponent(lotId)}`),

  adjustInventoryLot: (
    lotId: string,
    payload: {
      adjustment_type: 'spoilage_loss' | 'returned' | 'quantity_correction';
      qty_q: number;
      reason: string;
      location?: string;
    },
  ): Promise<InventoryLotRecord> =>
    request<InventoryLotRecord>(`/api/inventory/lots/${encodeURIComponent(lotId)}/adjust`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listReservations: (params?: {
    lot_id?: string;
    resource_type?: string;
    active_only?: boolean;
  }): Promise<ReservationRecord[]> => {
    const q = new URLSearchParams();
    if (params?.lot_id) q.set('lot_id', params.lot_id);
    if (params?.resource_type) q.set('resource_type', params.resource_type);
    if (params?.active_only) q.set('active_only', 'true');
    const qs = q.toString();
    return request<ReservationRecord[]>(qs ? `/api/inventory/reservations?${qs}` : '/api/inventory/reservations');
  },

  listBuyerDemands: (status?: string): Promise<BuyerDemandRecord[]> =>
    request<BuyerDemandRecord[]>(
      status ? `/api/buyer/demands?status=${encodeURIComponent(status)}` : '/api/buyer/demands',
    ),

  createBuyerDemand: (payload: {
    crop: CropType;
    grade?: string;
    qty_q: number;
    max_price_inr_q: number;
    destination_id?: string;
    needed_by?: string;
    notes?: string;
  }): Promise<BuyerDemandRecord> =>
    request<BuyerDemandRecord>('/api/buyer/demands', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBuyerDemand: (
    demandId: string,
    payload: { status: string; notes?: string },
  ): Promise<BuyerDemandRecord> =>
    request<BuyerDemandRecord>(`/api/buyer/demands/${encodeURIComponent(demandId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listUnifiedActivity: (limit = 60): Promise<WorkflowEventRecord[]> =>
    request<WorkflowEventRecord[]>(`/api/activity?limit=${encodeURIComponent(String(limit))}`),

  // -------------------------------------------------------------------------
  // P2 Flagship Intelligence & Coordination APIs (P2.1 - P2.6)
  // -------------------------------------------------------------------------

  listLotIntelligenceOverview: (): Promise<LotIntelligenceProfile[]> =>
    request<LotIntelligenceProfile[]>('/api/intelligence/lots'),

  getLotIntelligence: (lotId: string): Promise<LotIntelligenceProfile> =>
    request<LotIntelligenceProfile>(`/api/intelligence/lots/${encodeURIComponent(lotId)}`),

  recordLotInspection: (
    lotId: string,
    payload: {
      grade?: 'A' | 'B' | 'C';
      defects?: string[];
      edible_ok: boolean;
      processing_ok: boolean;
      feed_ok: boolean;
      notes?: string;
    },
  ): Promise<LotInspectionRecord> =>
    request<LotInspectionRecord>(`/api/lots/${encodeURIComponent(lotId)}/inspections`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMarketMatchesForLot: (lotId: string): Promise<MarketMatchingReport> =>
    request<MarketMatchingReport>(`/api/matching/lots/${encodeURIComponent(lotId)}`),

  listMatchingOpportunities: (crop?: string): Promise<MarketMatchingReport[]> =>
    request<MarketMatchingReport[]>(
      crop ? `/api/matching/opportunities?crop=${encodeURIComponent(crop)}` : '/api/matching/opportunities',
    ),

  confirmMarketOffer: (
    lotId: string,
    payload: { demand_id: string; quantity_q?: number },
  ): Promise<Record<string, unknown>> =>
    request<Record<string, unknown>>(`/api/matching/lots/${encodeURIComponent(lotId)}/confirm-offer`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  discoverCollectives: (crop?: string): Promise<{
    compatible_groups: {
      crop: string;
      lot_count: number;
      total_available_q: number;
      lots: {
        lot_id: string;
        farmer_id: string;
        farmer_name: string;
        village: string;
        crop: string;
        grade: string;
        available_qty_q: number;
        destination_id: string;
        effective_rsl_hours: number;
        risk_status: string;
        storage_tier?: string;
      }[];
    }[];
    excluded_lots?: {
      lot_id: string;
      farmer_name: string;
      crop: string;
      grade: string;
      status: string;
      available_qty_q: number;
      reason: string;
    }[];
    open_buyer_demands: BuyerDemandRecord[];
    available_vehicles: TransportVehicleRecord[];
  }> =>
    request(crop ? `/api/collectives/discover?crop=${encodeURIComponent(crop)}` : '/api/collectives/discover'),

  listCollectives: (): Promise<CollectiveRecord[]> =>
    request<CollectiveRecord[]>('/api/collectives'),

  createCollective: (payload: {
    title: string;
    destination_id: string;
    buyer_demand_id?: string;
    buyer_id?: string;
    vehicle_id?: string;
    members: { lot_id: string; contributed_qty_q?: number }[];
  }): Promise<CollectiveRecord> =>
    request<CollectiveRecord>('/api/collectives', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  consentCollective: (
    collectiveId: string,
    payload: { lot_id: string; consent_status: 'CONSENTED' | 'DECLINED' | 'WITHDRAWN' },
  ): Promise<CollectiveRecord> =>
    request<CollectiveRecord>(`/api/collectives/${encodeURIComponent(collectiveId)}/consent`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  planCollectiveTransport: (
    collectiveId: string,
    payload: { vehicle_id?: string; handling_fee_inr_q?: number; agreed_rate_inr_q?: number },
  ): Promise<CollectiveRecord> =>
    request<CollectiveRecord>(`/api/collectives/${encodeURIComponent(collectiveId)}/plan-transport`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  convertCollectiveToConsignment: (collectiveId: string): Promise<Record<string, unknown>> =>
    request<Record<string, unknown>>(`/api/collectives/${encodeURIComponent(collectiveId)}/convert-consignment`, {
      method: 'POST',
    }),

  getEnrichedPassport: (lotId: string): Promise<EnrichedPassportView> =>
    request<EnrichedPassportView>(`/api/lots/${encodeURIComponent(lotId)}/passport-full`),

  updatePassportConsent: (
    lotId: string,
    payload: { share_farmer_name: boolean; share_village: boolean },
  ): Promise<{ lot_id: string; share_farmer_name: boolean; share_village: boolean }> =>
    request(`/api/lots/${encodeURIComponent(lotId)}/passport-consent`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getPublicVerifyPassport: (lotId: string): Promise<EnrichedPassportView> =>
    request<EnrichedPassportView>(`/api/public/verify/${encodeURIComponent(lotId)}`),

  getRescueSurplusOverview: (): Promise<SurplusOverviewResponse> =>
    request<SurplusOverviewResponse>('/api/rescue/surplus'),

  executeRescueOperation: (
    lotId: string,
    payload: {
      tier: 1 | 2 | 3 | 4 | 5;
      target_id?: string;
      quantity_q?: number;
      action?: 'APPROVE' | 'COMPLETE' | 'DISPOSE';
      disposal_mode?: 'COMPOST' | 'AUTHORIZED_DISPOSAL' | 'QUARANTINE';
      authorized_disposal_ref?: string;
      notes?: string;
      idempotency_key?: string;
    },
  ): Promise<RescueOperationRecord> =>
    request<RescueOperationRecord>(`/api/rescue/lots/${encodeURIComponent(lotId)}/execute`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRescueOperation: (
    rescueId: string,
    payload: {
      status: string;
      notes?: string;
      received_qty_q?: number;
      spoilage_loss_q?: number;
      receiver_name?: string;
      proof_note?: string;
      idempotency_key?: string;
    },
  ): Promise<RescueOperationRecord> =>
    request<RescueOperationRecord>(`/api/rescue/operations/${encodeURIComponent(rescueId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getDigitalTwinSnapshot: (filters?: {
    crop?: string;
    location?: string;
    risk?: string;
    status?: string;
  }): Promise<DigitalTwinSnapshot> => {
    const q = new URLSearchParams();
    if (filters?.crop) q.set('crop', filters.crop);
    if (filters?.location) q.set('location', filters.location);
    if (filters?.risk) q.set('risk', filters.risk);
    if (filters?.status) q.set('status', filters.status);
    const qs = q.toString();
    return request<DigitalTwinSnapshot>(qs ? `/api/digital-twin/snapshot?${qs}` : '/api/digital-twin/snapshot');
  },

  // --- P3.1–P3.9 Intelligence, Automation, Simulation & Governance APIs ---

  getWeatherIntelligence: (): Promise<Record<string, any>> =>
    request<Record<string, any>>('/api/weather/intelligence'),

  getWeatherWarnings: (): Promise<Record<string, any>> =>
    request<Record<string, any>>('/api/weather/warnings'),

  getVoiceStatus: (): Promise<Record<string, any>> =>
    request<Record<string, any>>('/api/ml/voice/status'),

  voiceSearch: (query: string, language?: string): Promise<Record<string, any>> =>
    request<Record<string, any>>('/api/ml/voice/search', {
      method: 'POST',
      body: JSON.stringify({ query, language }),
    }),

  getNotifications: (params?: { category?: string; status?: string; unread_only?: boolean; include_archived?: boolean }): Promise<{
    notifications: Record<string, any>[];
    unread_count: number;
    delivery_channels: Record<string, any>;
  }> => {
    const q = new URLSearchParams();
    if (params?.category) q.set('category', params.category);
    if (params?.status) q.set('status', params.status);
    if (params?.unread_only) q.set('unread_only', 'true');
    if (params?.include_archived) q.set('include_archived', 'true');
    const qs = q.toString();
    return request(qs ? `/api/notifications?${qs}` : '/api/notifications');
  },

  updateNotification: (
    notificationId: string,
    body: { read?: boolean; archive?: boolean; status?: 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED' | 'EXPIRED' },
  ): Promise<Record<string, any>> =>
    request<Record<string, any>>(`/api/notifications/${encodeURIComponent(notificationId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  getNotificationPreferences: (): Promise<Record<string, any>[]> =>
    request<Record<string, any>[]>('/api/notifications/preferences'),

  updateNotificationPreference: (body: {
    category: string;
    in_app_enabled: boolean;
    min_priority: string;
    external_opt_in: boolean;
    preferred_language: string;
  }): Promise<Record<string, any>> =>
    request<Record<string, any>>('/api/notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  /** Monte Carlo: the most probable money, alone and together. Takes no settings. */
  getMostLikelyMoney: (): Promise<MonteCarloResult> =>
    request<MonteCarloResult>('/api/simulation/monte-carlo', { method: 'POST', body: '{}' }),

  simulateWhatIf: (body: {
    lot_id: string;
    hold_days?: number;
    target_market_id?: string;
    storage_tier?: string;
    include_weather_disruption?: boolean;
  }): Promise<Record<string, any>> =>
    request<Record<string, any>>('/api/simulations/what-if', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  simulateCrisisSandbox: (body: { scenario: string; target_id?: string }): Promise<Record<string, any>> =>
    request<Record<string, any>>('/api/simulations/crisis-sandbox', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getOperationalAnalytics: (params?: { days?: number; crop?: string; location?: string }): Promise<Record<string, any>> => {
    const q = new URLSearchParams();
    if (params?.days) q.set('days', String(params.days));
    if (params?.crop) q.set('crop', params.crop);
    if (params?.location) q.set('location', params.location);
    const qs = q.toString();
    return request<Record<string, any>>(qs ? `/api/analytics/operations?${qs}` : '/api/analytics/operations');
  },

  queryAiAdvisor: (body: { question?: string; question_type?: string; lot_id?: string }): Promise<Record<string, any>> =>
    request<Record<string, any>>('/api/advisor/query', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getIntegrationsAudit: (): Promise<Record<string, any>> =>
    request<Record<string, any>>('/api/data/integrations-audit'),

  getGovernanceAuditLogs: (limit = 100): Promise<Record<string, any>[]> =>
    request<Record<string, any>[]>(`/api/governance/audit-logs?limit=${limit}`),

  listDisputes: (): Promise<Record<string, any>[]> =>
    request<Record<string, any>[]>('/api/governance/disputes'),

  createDispute: (body: { order_id?: string; consignment_id?: string; against_org_id?: string; reason: string }): Promise<Record<string, any>> =>
    request<Record<string, any>>('/api/governance/disputes', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  resolveDispute: (disputeId: string, body: { status: 'UNDER_REVIEW' | 'RESOLVED' | 'ESCALATED'; resolution_notes?: string }): Promise<Record<string, any>> =>
    request<Record<string, any>>(`/api/governance/disputes/${encodeURIComponent(disputeId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  getGovernanceConsents: (): Promise<Record<string, any>> =>
    request<Record<string, any>>('/api/governance/consents'),

  // Sell Together — Corridor Clearing with Cooperation Dividend
  simulateClearing: (body: { crop?: string; crowding?: ClearingCrowding; room_scale?: number }): Promise<ClearingRound> =>
    request<ClearingRound>('/api/clearing/simulate', { method: 'POST', body: JSON.stringify(body) }),

  createClearingRound: (body: { crop?: string; crowding?: ClearingCrowding; room_scale?: number }): Promise<ClearingRound> =>
    request<ClearingRound>('/api/clearing/rounds', { method: 'POST', body: JSON.stringify(body) }),

  listClearingRounds: (limit = 10): Promise<ClearingRound[]> =>
    request<ClearingRound[]>(`/api/clearing/rounds?limit=${limit}`),

  getClearingRound: (roundId: string): Promise<ClearingRound> =>
    request<ClearingRound>(`/api/clearing/rounds/${encodeURIComponent(roundId)}`),

  getMyClearingOffers: (): Promise<FarmerClearingOffer[]> =>
    request<FarmerClearingOffer[]>('/api/clearing/my-offers'),

  respondClearingOffer: (
    roundId: string,
    body: { lot_id: string; decision: 'ACCEPT' | 'DECLINE'; version: number },
  ): Promise<FarmerClearingOffer> =>
    request<FarmerClearingOffer>(`/api/clearing/rounds/${encodeURIComponent(roundId)}/respond`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  removeClearingLot: (roundId: string, body: { lot_id: string; reason?: string }): Promise<ClearingRound> =>
    request<ClearingRound>(`/api/clearing/rounds/${encodeURIComponent(roundId)}/remove`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  commitClearingRound: (roundId: string): Promise<ClearingRound> =>
    request<ClearingRound>(`/api/clearing/rounds/${encodeURIComponent(roundId)}/commit`, { method: 'POST' }),

  cancelClearingRound: (roundId: string): Promise<ClearingRound> =>
    request<ClearingRound>(`/api/clearing/rounds/${encodeURIComponent(roundId)}/cancel`, { method: 'POST' }),
};

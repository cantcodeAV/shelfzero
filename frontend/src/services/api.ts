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
  BuyerOrderRecord,
  CollectionRequestRecord,
  ConsignmentRecord,
  LotJourneyResponse,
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
} from '../types/shelfzero';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

let _authToken: string | null =
  typeof window !== 'undefined'
    ? window.localStorage.getItem('shelfzero_auth_token')
    : null;

let _activeRole: ProductRole = 'farmer';
let _activeActorId = 'demo-farmer';

let _onUnauthorizedHandler: (() => void) | null = null;

export function setApiAuthToken(token: string | null): void {
  _authToken = token;
}

export function setApiRoleContext(role: ProductRole, actorId?: string): void {
  _activeRole = role;
  _activeActorId = actorId || `demo-${role}`;
}

export function setOnUnauthorized(handler: (() => void) | null): void {
  _onUnauthorizedHandler = handler;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const authHeader: Record<string, string> = _authToken
    ? { Authorization: `Bearer ${_authToken}` }
    : {};
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      'X-ShelfZero-Role': _activeRole,
      'X-ShelfZero-Actor': _activeActorId,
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
      const body = (await res.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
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

  getAuthMe: (): Promise<FarmerProfile> => request<FarmerProfile>('/api/auth/me'),

  guestSession: (): Promise<FarmerAuthResponse> =>
    request<FarmerAuthResponse>('/api/auth/guest', { method: 'POST' }),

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

  parseVoiceUtterance: (text: string): Promise<VoiceParseResponse> =>
    request<VoiceParseResponse>('/api/ml/voice/parse', {
      method: 'POST',
      body: JSON.stringify({ text }),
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
      body: fd,
    });
    if (!res.ok) {
      throw new Error(`${res.status} ${res.statusText}`);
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

  listConsignments: (lotId?: string): Promise<ConsignmentRecord[]> =>
    request<ConsignmentRecord[]>(
      lotId ? `/api/consignments?lot_id=${encodeURIComponent(lotId)}` : '/api/consignments',
    ),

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

  actOnIncident: (
    incidentId: string,
    payload: {
      status?: string;
      assigned_role?: ProductRole;
      assigned_action?: string;
      rescue_tier?: number;
      outcome?: string;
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

  getStorageOptions: (crop: CropType, quantityQ: number): Promise<StorageOptionView[]> =>
    request<StorageOptionView[]>(
      `/api/storage/options?crop=${encodeURIComponent(crop)}&quantity_q=${encodeURIComponent(String(quantityQ))}`,
    ),

  getFarmerActivity: (): Promise<FarmerActivityItem[]> =>
    request<FarmerActivityItem[]>('/api/farmer/activity'),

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
    request<SharedTripView[]>(`/api/transport/trips?owner_id=${encodeURIComponent(ownerId)}`),

  getOwnerTransportBookings: (ownerId: string): Promise<FarmerBookingRecord[]> =>
    request<FarmerBookingRecord[]>(
      `/api/transport/bookings?owner_id=${encodeURIComponent(ownerId)}`,
    ),
};

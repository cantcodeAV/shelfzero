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
} from '../types/shelfzero';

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
      transport_mode: 'shared' | 'solo' | 'self';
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
};

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  getLiveWebSocketUrl,
  setApiAuthToken,
  setOnUnauthorized,
  shelfZeroApi,
} from '../services/api';
import type {
  AlertEvent,
  AssumptionsInfo,
  AuthConfigResponse,
  CounterfactualRow,
  CrisisType,
  FarmerAuthResponse,
  FarmerProfile,
  GapHeatmapBlock,
  IotTelemetryRequest,
  IotTelemetryResponse,
  KPIs,
  Lot,
  LotCreateRequest,
  MarketNode,
  ProductRole,
  RescueApproveResponse,
  RescueCascadeResult,
  SecondaryBuyer,
  StateSnapshot,
  StorageChamber,
  StorageHub,
  Truck,
  UserRole,
  WhatsAppMessage,
  WsFrame,
} from '../types/shelfzero';

export function normalizeProductRole(r: UserRole): ProductRole {
  if (r === 'farmer' || r === 'aggregator' || r === 'buyer' || r === 'storage' || r === 'transport' || r === 'operator') {
    return r;
  }
  if (r === 'storage_owner' || r === 'hub_manager') return 'storage';
  if (r === 'transporter' || r === 'dispatcher') return 'transport';
  return 'operator';
}

export interface ProviderIdentityState {
  aggregatorId: string;
  hubId: string;
  transporterId: string;
}

export type WsConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'polling_fallback';

export interface ShelfZeroContextValue {
  snapshot: StateSnapshot | null;
  lots: Lot[];
  hubs: StorageHub[];
  markets: MarketNode[];
  trucks: Truck[];
  kpis: KPIs | null;
  alerts: AlertEvent[];
  secondaryBuyers: SecondaryBuyer[];
  whatsappMessages: WhatsAppMessage[];
  gapHeatmap: GapHeatmapBlock[];
  counterfactualLedger: CounterfactualRow[];
  assumptions: AssumptionsInfo | null;
  activeCrisis: RescueCascadeResult | null;
  virtualMode: boolean;
  simTime: string;
  tickCount: number;

  wsStatus: WsConnectionStatus;
  loading: boolean;
  error: string | null;

  // UI-agnostic shared coordination state (consumed by upcoming UI/UX components)
  role: UserRole;
  productRole: ProductRole;
  setRole: (role: UserRole) => void;
  providerIds: ProviderIdentityState;
  setProviderId: (key: keyof ProviderIdentityState, id: string) => void;
  farmers: FarmerProfile[];
  activeFarmerId: string;
  activeFarmer: FarmerProfile | null;
  authSession: FarmerProfile | null;
  authConfig: AuthConfigResponse | null;
  authChecking: boolean;
  isGuestSession: boolean;
  loginModalOpen: boolean;
  setLoginModalOpen: (open: boolean) => void;
  startGuestSession: () => Promise<void>;
  continueAsDemo: () => Promise<FarmerAuthResponse>;
  loginWithDemoAccount: (role: ProductRole, orgId: string) => Promise<FarmerAuthResponse>;
  loginFarmer: (email: string, password: string) => Promise<FarmerAuthResponse>;
  loginFarmerPhone: (phone: string, pin: string) => Promise<FarmerAuthResponse>;
  registerFarmerAccount: (
    farmerName: string,
    email: string,
    password: string,
    village?: string,
  ) => Promise<FarmerAuthResponse>;
  registerFarmerPhone: (
    farmerName: string,
    phone: string,
    pin: string,
    village?: string,
  ) => Promise<FarmerAuthResponse>;
  logoutFarmer: () => void;
  selectedLotId: string | null;
  setSelectedLotId: (lotId: string | null) => void;
  assumptionsOpen: boolean;
  setAssumptionsOpen: (open: boolean) => void;

  // Bound backend actions
  refreshState: () => Promise<StateSnapshot>;
  createLot: (payload: LotCreateRequest) => Promise<Lot>;
  createPresetSmallholders: (mode?: 'mixed_corridor' | 'tomato_cluster') => Promise<Lot[]>;
  bookStorageSlot: (lotId: string, chamberId: string) => Promise<StorageChamber>;
  injectCrisis: (type: CrisisType, targetId?: string) => Promise<RescueCascadeResult>;
  openRescueModalForLot: (lotId: string) => Promise<void>;
  approveRescue: (lotId: string, tier: 1 | 2 | 3 | 4) => Promise<RescueApproveResponse>;
  resetDemo: () => Promise<StateSnapshot>;
  toggleSensorMode: (virtualMode?: boolean) => Promise<boolean>;
  sendIotTelemetry: (payload: IotTelemetryRequest) => Promise<IotTelemetryResponse>;
  dismissActiveCrisis: () => void;
}

const ShelfZeroContext = createContext<ShelfZeroContextValue | null>(null);

export const ShelfZeroProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [snapshot, setSnapshot] = useState<StateSnapshot | null>(null);
  const [manualCrisis, setManualCrisis] = useState<RescueCascadeResult | null>(null);
  const [dismissedCrisisKey, setDismissedCrisisKey] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('connecting');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [authSession, setAuthSession] = useState<FarmerProfile | null>(() => {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem('shelfzero_auth_profile');
      if (raw) {
        try {
          return JSON.parse(raw) as FarmerProfile;
        } catch {
          return null;
        }
      }
    }
    return null;
  });
  const [role, setRole] = useState<UserRole>(() => (authSession?.role as UserRole) || 'farmer');
  const [authConfig, setAuthConfig] = useState<AuthConfigResponse | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem('shelfzero_auth_token');
    }
    return null;
  });
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(false);
  const [isGuestSession, setIsGuestSession] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem('shelfzero_is_guest') === '1' || !authToken;
    }
    return true;
  });
  const [selectedLotId, setSelectedLotId] = useState<string | null>(null);
  const [assumptionsOpen, setAssumptionsOpen] = useState<boolean>(false);
  const [providerIds, setProviderIds] = useState<ProviderIdentityState>(() => {
    const defaults: ProviderIdentityState = {
      aggregatorId: 'AGG-PMP-01',
      hubId: 'HUB-PMP-01',
      transporterId: 'TRN-01',
    };
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('shelfzero_provider_ids');
        if (raw) return { ...defaults, ...(JSON.parse(raw) as Partial<ProviderIdentityState>) };
      } catch {
        // ignore parse errors
      }
    }
    return defaults;
  });

  const setProviderId = useCallback((key: keyof ProviderIdentityState, id: string) => {
    setProviderIds((prev) => {
      const next = { ...prev, [key]: id };
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('shelfzero_provider_ids', JSON.stringify(next));
      }
      return next;
    });
  }, []);

  const productRole = normalizeProductRole(authSession?.role ?? role);
  const scopedToken = authToken;
  setApiAuthToken(scopedToken);

  const activeFarmer = productRole === 'farmer' ? authSession : null;
  const activeFarmerId = activeFarmer?.farmer_id ?? '';
  const farmers = useMemo<FarmerProfile[]>(
    () => (authSession ? [authSession] : []),
    [authSession],
  );

  const persistSession = useCallback(
    (token: string | null, profile: FarmerProfile | null, guest = false) => {
      setApiAuthToken(token);
      if (typeof window !== 'undefined') {
        if (token && profile) {
          window.localStorage.setItem('shelfzero_auth_token', token);
          window.localStorage.setItem('shelfzero_auth_profile', JSON.stringify(profile));
          window.localStorage.setItem('shelfzero_is_guest', guest ? '1' : '0');
        } else {
          window.localStorage.removeItem('shelfzero_auth_token');
          window.localStorage.removeItem('shelfzero_auth_profile');
          window.localStorage.removeItem('shelfzero_is_guest');
        }
      }
      if (profile?.role === 'aggregator' && profile.org_id) {
        setProviderId('aggregatorId', profile.org_id);
      } else if (profile?.role === 'storage' && profile.org_id) {
        setProviderId('hubId', profile.org_id);
      } else if (profile?.role === 'transport' && profile.org_id) {
        setProviderId('transporterId', profile.org_id);
      }
      setIsGuestSession(guest || !token);
      setAuthToken(token);
      setAuthSession(profile);
      setRole((profile?.role as UserRole) || 'farmer');
    },
    [setProviderId],
  );

  const continueAsDemo = useCallback(async () => {
    const res = await shelfZeroApi.continueAsDemo();
    if (res.access_token && res.farmer_id) {
      persistSession(
        res.access_token,
        {
          farmer_id: res.farmer_id,
          farmer_name: res.farmer_name,
          village: res.village,
          email: res.email,
          role: res.role ?? 'farmer',
          org_id: res.org_id ?? res.farmer_id,
          is_demo: true,
        },
        true,
      );
      setSelectedLotId(null);
      setManualCrisis(null);
      setDismissedCrisisKey(null);
      setLoginModalOpen(false);
    }
    return res;
  }, [persistSession]);

  const startGuestSession = useCallback(async () => {
    try {
      await continueAsDemo();
    } catch {
      // ignore if demo mode disabled
    }
  }, [continueAsDemo]);

  const loginWithDemoAccount = useCallback(
    async (demoRole: ProductRole, orgId: string) => {
      const res = await shelfZeroApi.startDemoSession(demoRole, orgId);
      if (res.access_token && res.farmer_id) {
        persistSession(
          res.access_token,
          {
            farmer_id: res.farmer_id,
            farmer_name: res.farmer_name,
            village: res.village,
            email: res.email,
            role: res.role ?? demoRole,
            org_id: res.org_id ?? orgId,
            is_demo: true,
          },
          true,
        );
        setRole(res.role ?? demoRole);
        setSelectedLotId(null);
        setManualCrisis(null);
        setDismissedCrisisKey(null);
        setLoginModalOpen(false);
      }
      return res;
    },
    [persistSession],
  );

  const logoutFarmer = useCallback(() => {
    persistSession(null, null, false);
    setSnapshot(null);
    setSelectedLotId(null);
    setManualCrisis(null);
    setDismissedCrisisKey(null);
    setError(null);
    setLoginModalOpen(true);
  }, [persistSession]);

  const loginFarmer = useCallback(
    async (email: string, password: string) => {
      const res = await shelfZeroApi.loginFarmer(email, password);
      if (res.access_token && res.farmer_id) {
        persistSession(res.access_token, {
          farmer_id: res.farmer_id,
          farmer_name: res.farmer_name,
          village: res.village,
          email: res.email,
          role: res.role ?? 'farmer',
          org_id: res.org_id ?? res.farmer_id,
          is_demo: res.is_demo,
        }, Boolean(res.is_demo));
        setSelectedLotId(null);
        setManualCrisis(null);
        setDismissedCrisisKey(null);
        setLoginModalOpen(false);
      }
      return res;
    },
    [persistSession],
  );

  const registerFarmerAccount = useCallback(
    async (farmerName: string, email: string, password: string, village = '') => {
      const res = await shelfZeroApi.registerFarmerAccount(farmerName, email, password, village);
      if (res.access_token && res.farmer_id && !res.requires_email_confirmation) {
        persistSession(res.access_token, {
          farmer_id: res.farmer_id,
          farmer_name: res.farmer_name,
          village: res.village,
          email: res.email,
        }, false);
        setSelectedLotId(null);
        setManualCrisis(null);
        setDismissedCrisisKey(null);
        setLoginModalOpen(false);
      }
      return res;
    },
    [persistSession],
  );

  const loginFarmerPhone = useCallback(
    async (phone: string, pin: string) => {
      const res = await shelfZeroApi.loginFarmerPhone(phone, pin);
      if (res.access_token && res.farmer_id) {
        persistSession(res.access_token, {
          farmer_id: res.farmer_id,
          farmer_name: res.farmer_name,
          village: res.village,
          email: res.email,
          role: res.role ?? 'farmer',
          org_id: res.org_id ?? res.farmer_id,
          is_demo: res.is_demo,
        }, Boolean(res.is_demo));
        setSelectedLotId(null);
        setManualCrisis(null);
        setDismissedCrisisKey(null);
        setLoginModalOpen(false);
      }
      return res;
    },
    [persistSession],
  );

  const registerFarmerPhone = useCallback(
    async (farmerName: string, phone: string, pin: string, village = '') => {
      const res = await shelfZeroApi.registerFarmerPhone(farmerName, phone, pin, village);
      if (res.access_token && res.farmer_id) {
        persistSession(res.access_token, {
          farmer_id: res.farmer_id,
          farmer_name: res.farmer_name,
          village: res.village,
          email: res.email,
          role: res.role ?? 'farmer',
          org_id: res.org_id ?? res.farmer_id,
          is_demo: false,
        }, false);
        setSelectedLotId(null);
        setManualCrisis(null);
        setDismissedCrisisKey(null);
        setLoginModalOpen(false);
      }
      return res;
    },
    [persistSession],
  );

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef<boolean>(false);

  const getCrisisKey = (c: RescueCascadeResult) =>
    `${c.primary_lot_id}:${c.crisis_type}:${c.triggered_ts}`;

  const activeCrisis = useMemo<RescueCascadeResult | null>(() => {
    if (manualCrisis) return manualCrisis;
    const serverCrisis = snapshot?.active_crisis ?? null;
    if (!serverCrisis) return null;
    if (dismissedCrisisKey === getCrisisKey(serverCrisis)) return null;
    return serverCrisis;
  }, [manualCrisis, snapshot?.active_crisis, dismissedCrisisKey]);

  const applySnapshot = useCallback((next: StateSnapshot) => {
    setSnapshot(next);
    if (!next.active_crisis) {
      setDismissedCrisisKey(null);
    }
    setError(null);
    setLoading(false);
  }, []);

  const refreshState = useCallback(async () => {
    const next = await shelfZeroApi.getState();
    applySnapshot(next);
    return next;
  }, [applySnapshot]);

  useEffect(() => {
    setOnUnauthorized(() => {
      logoutFarmer();
    });
    return () => setOnUnauthorized(null);
  }, [logoutFarmer]);

  useEffect(() => {
    let active = true;
    void shelfZeroApi
      .getAuthConfig()
      .then((cfg) => {
        if (!active) return;
        setAuthConfig(cfg);
        if (!authToken) {
          setLoginModalOpen(true);
          setAuthChecking(false);
          return;
        }
        setAuthChecking(true);
        setApiAuthToken(authToken);
        void shelfZeroApi
          .getAuthMe()
          .then((profile) => {
            if (!active) return;
            const storedGuest =
              typeof window !== 'undefined' && window.localStorage.getItem('shelfzero_is_guest') === '1';
            persistSession(authToken, profile, Boolean(profile.is_demo) || (storedGuest && !profile.email));
            if (profile.role && profile.role !== 'farmer') {
              setRole(profile.role);
            }
          })
          .catch(() => {
            if (!active) return;
            persistSession(null, null, false);
            setLoginModalOpen(true);
          })
          .finally(() => {
            if (active) setAuthChecking(false);
          });
      })
      .catch(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Initial HTTP hydration + auto-reconnecting WebSocket /ws/live with HTTP polling fallback
  useEffect(() => {
    unmountedRef.current = false;
    setApiAuthToken(scopedToken);

    if (!scopedToken) {
      setLoading(false);
      return;
    }

    void refreshState().catch((err: unknown) => {
      if (!unmountedRef.current) {
        setError(err instanceof Error ? err.message : 'Failed to load initial state');
        setLoading(false);
      }
    });

    const startFallbackPolling = () => {
      if (pollTimerRef.current !== null) return;
      pollTimerRef.current = window.setInterval(() => {
        void refreshState().catch(() => {
          // keep trying silently during backend restarts
        });
      }, 4000);
    };

    const stopFallbackPolling = () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };

    let attempt = 0;
    const connectWs = () => {
      if (unmountedRef.current) return;
      try {
        setWsStatus(attempt === 0 ? 'connecting' : 'reconnecting');
        const ws = new WebSocket(getLiveWebSocketUrl(scopedToken));
        wsRef.current = ws;

        ws.onopen = () => {
          attempt = 0;
          setWsStatus('connected');
          stopFallbackPolling();
        };

        ws.onmessage = (evt: MessageEvent<string>) => {
          try {
            const frame = JSON.parse(evt.data) as WsFrame;
            if (frame.data) {
              applySnapshot(frame.data);
            }
          } catch {
            // ignore malformed frames
          }
        };

        ws.onerror = () => {
          ws.close();
        };

        ws.onclose = () => {
          if (unmountedRef.current) return;
          attempt += 1;
          setWsStatus('polling_fallback');
          startFallbackPolling();
          const backoffMs = Math.min(10000, 1000 * Math.pow(1.5, attempt));
          reconnectTimerRef.current = window.setTimeout(connectWs, backoffMs);
        };
      } catch {
        setWsStatus('polling_fallback');
        startFallbackPolling();
      }
    };

    connectWs();

    return () => {
      unmountedRef.current = true;
      stopFallbackPolling();
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [applySnapshot, refreshState, scopedToken]);

  const createLot = useCallback(
    async (payload: LotCreateRequest) => {
      const created = await shelfZeroApi.createLot(payload);
      await refreshState();
      return created;
    },
    [refreshState],
  );

  const createPresetSmallholders = useCallback(
    async (mode: 'mixed_corridor' | 'tomato_cluster' = 'mixed_corridor') => {
      const created = await shelfZeroApi.createPresetSmallholders(mode);
      await refreshState();
      return created;
    },
    [refreshState],
  );

  const openRescueModalForLot = useCallback(
    async (lotId: string) => {
      const options = await shelfZeroApi.getRescuePlan(lotId);
      const lot = snapshot?.lots.find((l) => l.lot_id === lotId);
      setDismissedCrisisKey(null);
      setManualCrisis({
        crisis_type: 'compressor_fail',
        target_id: lot?.location.node_id ?? lotId,
        affected_lot_ids: [lotId],
        primary_lot_id: lotId,
        triggered_ts: snapshot?.sim_time ?? new Date().toISOString(),
        summary: `Autonomous 4-Tier Salvage Evaluation for ${lotId} (RSL ${lot?.rsl_hours ?? 0}h vs ETA ${lot?.eta_hours ?? 0}h).`,
        options,
      });
    },
    [snapshot?.lots, snapshot?.sim_time],
  );

  const bookStorageSlot = useCallback(
    async (lotId: string, chamberId: string) => {
      const chamber = await shelfZeroApi.bookStorageSlot({ lot_id: lotId, chamber_id: chamberId });
      await refreshState();
      return chamber;
    },
    [refreshState],
  );

  const injectCrisis = useCallback(
    async (type: CrisisType, targetId?: string) => {
      const result = await shelfZeroApi.injectCrisis({ type, target_id: targetId });
      setManualCrisis(null);
      setDismissedCrisisKey(null);
      await refreshState();
      return result;
    },
    [refreshState],
  );

  const approveRescue = useCallback(
    async (lotId: string, tier: 1 | 2 | 3 | 4) => {
      const result = await shelfZeroApi.approveRescue({ lot_id: lotId, tier });
      setManualCrisis(null);
      setDismissedCrisisKey(null);
      await refreshState();
      return result;
    },
    [refreshState],
  );

  const resetDemo = useCallback(async () => {
    const next = authSession?.is_demo
      ? await shelfZeroApi.resetDemoOnly()
      : await shelfZeroApi.resetCrisis();
    setManualCrisis(null);
    setDismissedCrisisKey(null);
    setSelectedLotId(null);
    applySnapshot(next);
    return next;
  }, [applySnapshot, authSession?.is_demo]);

  const toggleSensorMode = useCallback(
    async (nextVirtual?: boolean) => {
      const target = nextVirtual ?? !(snapshot?.virtual_mode ?? true);
      const res = await shelfZeroApi.setSensorMode(target);
      await refreshState();
      return res.virtual_mode;
    },
    [refreshState, snapshot?.virtual_mode],
  );

  const sendIotTelemetry = useCallback(
    async (payload: IotTelemetryRequest) => {
      const res = await shelfZeroApi.sendIotTelemetry(payload);
      if (res.accepted) {
        await refreshState();
      }
      return res;
    },
    [refreshState],
  );

  const dismissActiveCrisis = useCallback(() => {
    setManualCrisis(null);
    if (snapshot?.active_crisis) {
      setDismissedCrisisKey(getCrisisKey(snapshot.active_crisis));
    }
  }, [snapshot?.active_crisis]);

  const value = useMemo<ShelfZeroContextValue>(
    () => ({
      snapshot,
      lots: snapshot?.lots ?? [],
      hubs: snapshot?.hubs ?? [],
      markets: snapshot?.markets ?? [],
      trucks: snapshot?.trucks ?? [],
      kpis: snapshot?.kpis ?? null,
      alerts: snapshot?.alerts ?? [],
      secondaryBuyers: snapshot?.secondary_buyers ?? [],
      whatsappMessages: snapshot?.whatsapp_messages ?? [],
      gapHeatmap: snapshot?.gap_heatmap ?? [],
      counterfactualLedger: snapshot?.counterfactual_ledger ?? [],
      assumptions: snapshot?.assumptions ?? null,
      activeCrisis,
      virtualMode: snapshot?.virtual_mode ?? true,
      simTime: snapshot?.sim_time ?? '',
      tickCount: snapshot?.tick_count ?? 0,
      wsStatus,
      loading,
      error,
      role,
      productRole,
      setRole,
      providerIds,
      setProviderId,
      farmers,
      activeFarmerId,
      activeFarmer,
      authSession,
      authConfig,
      authChecking,
      isGuestSession,
      loginModalOpen,
      setLoginModalOpen,
      startGuestSession,
      continueAsDemo,
      loginWithDemoAccount,
      loginFarmer,
      loginFarmerPhone,
      registerFarmerAccount,
      registerFarmerPhone,
      logoutFarmer,
      selectedLotId,
      setSelectedLotId,
      assumptionsOpen,
      setAssumptionsOpen,
      refreshState,
      createLot,
      createPresetSmallholders,
      bookStorageSlot,
      injectCrisis,
      openRescueModalForLot,
      approveRescue,
      resetDemo,
      toggleSensorMode,
      sendIotTelemetry,
      dismissActiveCrisis,
    }),
    [
      snapshot,
      activeCrisis,
      wsStatus,
      loading,
      error,
      role,
      providerIds,
      setProviderId,
      farmers,
      activeFarmerId,
      activeFarmer,
      authSession,
      authConfig,
      authChecking,
      isGuestSession,
      loginModalOpen,
      startGuestSession,
      continueAsDemo,
      loginWithDemoAccount,
      loginFarmer,
      loginFarmerPhone,
      registerFarmerAccount,
      registerFarmerPhone,
      logoutFarmer,
      selectedLotId,
      assumptionsOpen,
      refreshState,
      createLot,
      createPresetSmallholders,
      bookStorageSlot,
      injectCrisis,
      openRescueModalForLot,
      approveRescue,
      resetDemo,
      toggleSensorMode,
      sendIotTelemetry,
      dismissActiveCrisis,
    ],
  );

  return <ShelfZeroContext.Provider value={value}>{children}</ShelfZeroContext.Provider>;
};

export function useShelfZeroContext(): ShelfZeroContextValue {
  const ctx = useContext(ShelfZeroContext);
  if (!ctx) {
    throw new Error('useShelfZeroContext must be used inside <ShelfZeroProvider>');
  }
  return ctx;
}

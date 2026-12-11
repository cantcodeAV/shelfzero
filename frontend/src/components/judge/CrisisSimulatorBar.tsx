import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  Cpu,
  DoorOpen,
  FlaskConical,
  Globe,
  Info,
  Radio,
  RotateCcw,
  SlidersHorizontal,
  Sprout,
  TrafficCone,
  UserCheck,
  Zap,
} from 'lucide-react';
import { useCrisisRescue, useShelfZeroState } from '../../hooks';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import type { FarmerLanguage, UserRole } from '../../types/shelfzero';

const ROLES: { id: UserRole; label: string; routeHint?: string }[] = [
  { id: 'command_operator', label: 'Operator View', routeHint: '/' },
  { id: 'farmer', label: 'Farmer', routeHint: '/farmer' },
  { id: 'dispatcher', label: 'Truck Coordinator', routeHint: '/decisions' },
  { id: 'hub_manager', label: 'Storage Operator', routeHint: '/storage' },
  { id: 'auditor', label: 'Buyer / Record Check', routeHint: '/passport/LOT-NSK-104' },
];

const LANGUAGES: { code: FarmerLanguage; label: string; short: string }[] = [
  { code: 'en', label: 'English', short: 'English' },
  { code: 'mr', label: 'मराठी (Marathi)', short: 'मराठी' },
  { code: 'hi', label: 'हिंदी (Hindi)', short: 'हिंदी' },
];

export const CrisisSimulatorBar: React.FC = () => {
  const {
    wsStatus,
    simTime,
    virtualMode,
    alerts,
    role,
    setRole,
    toggleSensorMode,
    setAssumptionsOpen,
    setSelectedLotId,
    openRescueModalForLot,
  } = useShelfZeroState();
  const { language, setLanguage } = useSiteLanguage();
  const { busy, triggerCrisis, reset } = useCrisisRescue();
  const navigate = useNavigate();

  const [bellOpen, setBellOpen] = useState(false);
  const [simMenuOpen, setSimMenuOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  const unresolvedAlerts = alerts.filter((a) => !a.resolved);
  const formattedClock = simTime ? simTime.replace('T', ' ').replace('Z', ' UTC') : 'Syncing...';
  const currentRoleLabel = ROLES.find((r) => r.id === role)?.label ?? 'Operator View';
  const currentLangShort = LANGUAGES.find((l) => l.code === language)?.short ?? 'English';

  const closeAllMenus = () => {
    setBellOpen(false);
    setSimMenuOpen(false);
    setRoleMenuOpen(false);
    setLangMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-moss-dark bg-moss-dark text-surface">
      <div className="flex h-20 items-center justify-between gap-4 px-5 sm:px-7">
        {/* Left: Brand + Live Clock */}
        <div className="flex min-w-0 items-center gap-5">
          <div className="flex items-center gap-3.5">
            <Sprout className="h-8 w-8 shrink-0 text-sand" />
            <div className="min-w-0">
              <span className="font-heading text-2xl font-bold tracking-tight text-surface">
                ShelfZero
              </span>
              <p className="hidden truncate text-sm text-moss-tint xl:block">
                Harvest freshness, market prices &amp; shared transport
              </p>
            </div>
          </div>

          <div className="hidden items-center gap-2 rounded-sm border border-surface/30 bg-transparent px-3.5 py-1.5 text-sm 2xl:flex">
            <span
              className={`h-2 w-2 rounded-full ${
                wsStatus === 'connected'
                  ? 'bg-sand'
                  : wsStatus === 'polling_fallback'
                  ? 'bg-ochre-tint'
                  : 'bg-moss-tint/60'
              }`}
            />
            <span className="tabular-nums text-sm text-moss-tint">{formattedClock}</span>
          </div>
        </div>

        {/* Right: Test Alerts + Bell + Data Info + Switch View + Language Dropdown (far right) */}
        <div className="flex shrink-0 items-center gap-2.5">
          {/* Compact Simulator & Sensor Controls Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !simMenuOpen;
                closeAllMenus();
                setSimMenuOpen(next);
              }}
              className="inline-flex h-11 items-center gap-2 rounded-sm border border-surface/35 bg-transparent px-3.5 text-sm font-medium text-surface transition-colors hover:border-surface/70 hover:bg-moss/60"
            >
              <SlidersHorizontal className="h-4 w-4 text-sand" />
              <span className="hidden lg:inline">Test Alerts</span>
              <ChevronDown className="h-4 w-4 text-moss-tint" />
            </button>

            {simMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-sm border border-border bg-surface p-2 shadow-sm">
                <div className="border-b border-border px-2.5 py-1.5 text-sm font-semibold text-soil">
                  Simulate Corridor Faults
                </div>
                <div className="mt-1 space-y-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void triggerCrisis('compressor_fail', 'TRK-01');
                      setSimMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink hover:bg-moss-tint hover:text-moss disabled:opacity-50"
                  >
                    <Zap className="h-4 w-4 text-moss" />
                    <span>Heat spike (TRK-01)</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void triggerCrisis('door_open', 'CHM-PMP-EVAP1');
                      setSimMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink hover:bg-moss-tint hover:text-moss disabled:opacity-50"
                  >
                    <DoorOpen className="h-4 w-4 text-moss" />
                    <span>Door open (Storage)</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void triggerCrisis('highway_jam', 'TRK-01');
                      setSimMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink hover:bg-moss-tint hover:text-moss disabled:opacity-50"
                  >
                    <TrafficCone className="h-4 w-4 text-moss" />
                    <span>6h Road jam (NH-160)</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void triggerCrisis('ethylene_alert', 'CHM-PMP-EVAP1');
                      setSimMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink hover:bg-moss-tint hover:text-moss disabled:opacity-50"
                  >
                    <FlaskConical className="h-4 w-4 text-moss" />
                    <span>Gas alert (Mixed room)</span>
                  </button>
                </div>

                <div className="my-2 border-t border-border" />

                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      void toggleSensorMode();
                      setSimMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink hover:bg-moss-tint"
                  >
                    <span className="flex items-center gap-2.5">
                      {virtualMode ? (
                        <Radio className="h-4 w-4 text-moss" />
                      ) : (
                        <Cpu className="h-4 w-4 text-moss" />
                      )}
                      <span>{virtualMode ? 'Mode: Virtual Sim' : 'Mode: ESP32 Live'}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void reset();
                      setSimMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink-muted hover:bg-soil-tint hover:text-ink disabled:opacity-50"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset demo state</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Live Alerts Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !bellOpen;
                closeAllMenus();
                setBellOpen(next);
              }}
              aria-label="Open alerts feed"
              className={`relative inline-flex h-11 w-11 items-center justify-center rounded-sm border transition-colors ${
                unresolvedAlerts.length > 0
                  ? 'border-brick bg-brick-tint text-brick'
                  : 'border-surface/35 bg-transparent text-surface hover:border-surface/70 hover:bg-moss/60'
              }`}
              title="Live alerts"
            >
              <Bell className="h-4 w-4" />
              {unresolvedAlerts.length > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brick px-1 text-sm font-semibold text-surface">
                  {unresolvedAlerts.length}
                </span>
              )}
            </button>

            {bellOpen && (
              <div className="absolute right-0 mt-2 w-80 rounded-sm border border-border bg-surface p-4 sm:w-96">
                <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
                  <span className="text-base font-semibold text-soil">Alerts</span>
                  <button
                    type="button"
                    onClick={() => setBellOpen(false)}
                    className="text-sm font-medium text-moss hover:underline"
                  >
                    Close
                  </button>
                </div>
                {alerts.length === 0 ? (
                  <p className="py-4 text-center text-base text-ink-muted">
                    No active alerts right now.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-2.5 overflow-y-auto">
                    {alerts.slice(0, 6).map((a) => (
                      <div
                        key={a.alert_id}
                        className={`rounded-sm border p-3 text-sm ${
                          a.resolved
                            ? 'border-border bg-bg text-ink-muted'
                            : 'border-l-4 border-border border-l-brick bg-brick-tint text-ink'
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span className="flex items-center gap-1.5">
                            <AlertTriangle className="h-4 w-4 text-brick" />
                            {a.lot_id ?? a.node_id}
                          </span>
                          <span className={a.resolved ? 'text-ink-muted' : 'text-brick'}>
                            {a.resolved ? 'Resolved' : 'Spoiling'}
                          </span>
                        </div>
                        <p className="mt-1 text-sm leading-snug">{a.message}</p>
                        {a.lot_id && (
                          <div className="mt-2 flex gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedLotId(a.lot_id!);
                                setBellOpen(false);
                              }}
                              className="text-sm font-semibold text-moss hover:underline"
                            >
                              View details
                            </button>
                            {!a.resolved && (
                              <button
                                type="button"
                                onClick={() => {
                                  void openRescueModalForLot(a.lot_id!);
                                  setBellOpen(false);
                                }}
                                className="text-sm font-semibold text-brick hover:underline"
                              >
                                Save my crop →
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Data Info */}
          <button
            type="button"
            onClick={() => {
              closeAllMenus();
              setAssumptionsOpen(true);
            }}
            className="inline-flex h-11 items-center gap-2 rounded-sm border border-surface/35 bg-transparent px-3.5 text-sm font-medium text-surface transition-colors hover:border-surface/70 hover:bg-moss/60"
            title="Data sources and assumptions"
          >
            <Info className="h-4 w-4 text-sand" />
            <span className="hidden xl:inline">Data info</span>
          </button>

          {/* Switch View Dropdown (beside Data Info) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !roleMenuOpen;
                closeAllMenus();
                setRoleMenuOpen(next);
              }}
              className="inline-flex h-11 items-center gap-2 rounded-sm border border-surface/35 bg-transparent px-3.5 text-sm font-medium text-surface transition-colors hover:border-surface/70 hover:bg-moss/60"
              title="Switch View"
            >
              <UserCheck className="h-4 w-4 text-sand" />
              <span className="hidden max-w-[150px] truncate md:inline">{currentRoleLabel}</span>
              <ChevronDown className="h-4 w-4 text-moss-tint" />
            </button>

            {roleMenuOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-sm border border-border bg-surface p-2 shadow-sm">
                <div className="border-b border-border px-2.5 py-1.5 text-sm font-semibold text-soil">
                  Switch View
                </div>
                <div className="mt-1 space-y-1">
                  {ROLES.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setRole(r.id);
                        setRoleMenuOpen(false);
                        if (r.routeHint) navigate(r.routeHint);
                      }}
                      className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-left text-sm font-medium transition-colors ${
                        role === r.id
                          ? 'border-l-[3px] border-l-moss bg-moss-tint font-semibold text-moss'
                          : 'border-l-[3px] border-l-transparent text-ink hover:bg-soil-tint'
                      }`}
                    >
                      <span className="truncate">{r.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Language Switcher Dropdown (far top-right corner, English default/first) */}
          <div data-no-translate="true" className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !langMenuOpen;
                closeAllMenus();
                setLangMenuOpen(next);
              }}
              aria-label="Select language"
              className="inline-flex h-11 items-center gap-2 rounded-sm border border-surface/35 bg-transparent px-3.5 text-sm font-medium text-surface transition-colors hover:border-surface/70 hover:bg-moss/60"
            >
              <Globe className="h-4 w-4 text-sand" />
              <span>{currentLangShort}</span>
              <ChevronDown className="h-4 w-4 text-moss-tint" />
            </button>

            {langMenuOpen && (
              <div className="absolute right-0 mt-2 w-48 rounded-sm border border-border bg-surface p-2 shadow-sm">
                <div className="space-y-1">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => {
                        setLanguage(l.code);
                        setLangMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-left text-sm font-medium transition-colors ${
                        language === l.code
                          ? 'border-l-[3px] border-l-moss bg-moss-tint font-semibold text-moss'
                          : 'border-l-[3px] border-l-transparent text-ink hover:bg-soil-tint'
                      }`}
                    >
                      <span>{l.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

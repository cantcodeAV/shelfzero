import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Cpu,
  DoorOpen,
  FlaskConical,
  Info,
  Radio,
  RotateCcw,
  TrafficCone,
  Zap,
} from 'lucide-react';
import { useCrisisRescue, useShelfZeroState } from '../../hooks';

export const CrisisSimulatorBar: React.FC = () => {
  const {
    wsStatus,
    simTime,
    virtualMode,
    alerts,
    toggleSensorMode,
    setAssumptionsOpen,
    setSelectedLotId,
    openRescueModalForLot,
  } = useShelfZeroState();
  const { busy, triggerCrisis, reset } = useCrisisRescue();
  const [bellOpen, setBellOpen] = useState(false);

  const unresolvedAlerts = alerts.filter((a) => !a.resolved);
  const formattedClock = simTime ? simTime.replace('T', ' ').replace('Z', ' UTC') : 'Syncing...';

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        {/* Brand & Connection Status */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <Activity className="h-6 w-6 text-soil" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-heading text-xl font-bold tracking-tight text-soil">
                  ShelfZero
                </span>
              </div>
              <p className="hidden text-sm text-ink-muted xl:block">
                Harvest freshness, market prices &amp; shared transport
              </p>
            </div>
          </div>

          <div className="hidden items-center gap-2 rounded-sm border border-border bg-bg px-3 py-1.5 text-sm md:flex">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                wsStatus === 'connected'
                  ? 'bg-moss'
                  : wsStatus === 'polling_fallback'
                  ? 'bg-ochre'
                  : 'bg-ink-muted'
              }`}
            />
            <span className="tabular-nums text-sm text-ink-muted">{formattedClock}</span>
          </div>
        </div>

        {/* Crisis Simulator Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 hidden text-sm font-medium text-ink-muted lg:inline">
            Test alerts:
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerCrisis('compressor_fail', 'TRK-01')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm border border-border bg-surface px-3 py-1.5 text-sm font-medium text-ink transition-colors hover:border-moss hover:bg-moss-tint hover:text-moss disabled:opacity-50"
            title="Replay Mendeley DHT22 controlled heat spike (+12°C) on TRK-01"
          >
            <Zap className="h-4 w-4 text-soil" />
            <span>Heat spike</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerCrisis('door_open', 'CHM-PMP-EVAP1')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm border border-border bg-surface px-3 py-1.5 text-sm font-medium text-ink transition-colors hover:border-moss hover:bg-moss-tint hover:text-moss disabled:opacity-50"
            title="Replay Zenodo 15130001 cold-room door-open trace on CHM-PMP-EVAP1"
          >
            <DoorOpen className="h-4 w-4 text-soil" />
            <span>Door open</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerCrisis('highway_jam', 'TRK-01')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm border border-border bg-surface px-3 py-1.5 text-sm font-medium text-ink transition-colors hover:border-moss hover:bg-moss-tint hover:text-moss disabled:opacity-50"
            title="Inject 6-hour NH-160 Kasara Ghat blockage"
          >
            <TrafficCone className="h-4 w-4 text-soil" />
            <span>Road jam</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerCrisis('ethylene_alert', 'CHM-PMP-EVAP1')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm border border-border bg-surface px-3 py-1.5 text-sm font-medium text-ink transition-colors hover:border-moss hover:bg-moss-tint hover:text-moss disabled:opacity-50"
            title="Inject gas ripening spike in mixed chamber"
          >
            <FlaskConical className="h-4 w-4 text-soil" />
            <span className="hidden sm:inline">Gas alert</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void reset()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm border border-border bg-surface px-3 py-1.5 text-sm font-medium text-ink transition-colors hover:border-moss hover:bg-moss-tint hover:text-moss disabled:opacity-50"
            title="Reset simulation back to clean initial state"
          >
            <RotateCcw className="h-4 w-4 text-soil" />
            <span>Reset</span>
          </button>
        </div>

        {/* Right Controls: Sensor Toggle, Alerts Bell, Info */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void toggleSensorMode()}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border px-3 py-2 text-sm font-medium transition-colors ${
              virtualMode
                ? 'border-soil bg-surface text-soil hover:bg-soil-tint'
                : 'border-moss bg-moss-tint text-moss'
            }`}
            title="Switch between Virtual Simulator and live ESP32+DHT22 sensor"
          >
            {virtualMode ? <Radio className="h-4 w-4 text-soil" /> : <Cpu className="h-4 w-4 text-moss" />}
            <span>{virtualMode ? 'Virtual Sim' : 'ESP32 Live'}</span>
          </button>

          {/* Live Alerts Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setBellOpen((o) => !o)}
              aria-label="Open alerts feed"
              className={`relative inline-flex h-[44px] w-[44px] items-center justify-center rounded-sm border transition-colors ${
                unresolvedAlerts.length > 0
                  ? 'border-brick bg-brick-tint text-brick'
                  : 'border-soil bg-surface text-soil hover:bg-soil-tint'
              }`}
              title="Live alerts"
            >
              <Bell className="h-5 w-5" />
              {unresolvedAlerts.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brick px-1 text-sm font-bold text-surface">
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

          <button
            type="button"
            onClick={() => setAssumptionsOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-soil bg-surface px-3 py-2 text-sm font-medium text-soil transition-colors hover:bg-soil-tint"
            title="Data sources and assumptions"
          >
            <Info className="h-4 w-4 text-soil" />
            <span className="hidden sm:inline">Data info</span>
          </button>
        </div>
      </div>
    </header>
  );
};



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
    <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-slate-950/95 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        {/* Brand & Live Pipeline Status */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 shadow-lg shadow-emerald-950/50">
              <Activity className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-white">
                  SHELF<span className="text-emerald-400">ZERO</span>
                </span>
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  AG-06 TWIN
                </span>
                <span
                  className="hidden rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300 sm:inline"
                  title="Backed by ShelfZero Real Data Pack v2 (CEDA 2019-2025, Open-Meteo ERA5, NASA POWER, Zenodo/Mendeley IoT, OSRM 15x15)"
                >
                  REAL DATA v2
                </span>
              </div>
              <p className="hidden text-[10px] font-medium tracking-wide text-slate-400 xl:block">
                Sense → Predict → Decide → Coordinate → Verify
              </p>
            </div>
          </div>

          <div className="hidden items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1 text-xs md:flex">
            <span
              className={`h-2 w-2 rounded-full ${
                wsStatus === 'connected'
                  ? 'animate-pulse bg-emerald-400'
                  : wsStatus === 'polling_fallback'
                  ? 'bg-amber-400'
                  : 'bg-slate-500'
              }`}
            />
            <span className="font-mono text-[11px] text-slate-300">{formattedClock}</span>
          </div>
        </div>

        {/* Judge Crisis Simulator Fault Triggers */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 hidden text-[10px] font-bold uppercase tracking-wider text-slate-500 lg:inline">
            Crisis Sim:
          </span>
          <button
            disabled={busy}
            onClick={() => void triggerCrisis('compressor_fail', 'TRK-01')}
            className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 transition hover:border-rose-400 hover:bg-rose-500/20 disabled:opacity-50"
            title="Replay Mendeley DHT22 controlled heat spike (+12°C REAL_WAVEFORM_REPLAY) on TRK-01"
          >
            <Zap className="h-3.5 w-3.5 text-rose-400" />
            <span>Compressor +12°C</span>
          </button>

          <button
            disabled={busy}
            onClick={() => void triggerCrisis('door_open', 'CHM-PMP-EVAP1')}
            className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-300 transition hover:border-amber-400 hover:bg-amber-500/20 disabled:opacity-50"
            title="Replay Zenodo 15130001 cold-room door-open trace (REAL_WAVEFORM_REPLAY) on CHM-PMP-EVAP1"
          >
            <DoorOpen className="h-3.5 w-3.5 text-amber-400" />
            <span>Door Open</span>
          </button>

          <button
            disabled={busy}
            onClick={() => void triggerCrisis('highway_jam', 'TRK-01')}
            className="flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-500/10 px-2.5 py-1.5 text-xs font-semibold text-orange-300 transition hover:border-orange-400 hover:bg-orange-500/20 disabled:opacity-50"
            title="Inject 6-hour NH-160 Kasara Ghat blockage"
          >
            <TrafficCone className="h-3.5 w-3.5 text-orange-400" />
            <span>6h Highway Jam</span>
          </button>

          <button
            disabled={busy}
            onClick={() => void triggerCrisis('ethylene_alert', 'CHM-PMP-EVAP1')}
            className="flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/10 px-2.5 py-1.5 text-xs font-semibold text-purple-300 transition hover:border-purple-400 hover:bg-purple-500/20 disabled:opacity-50"
            title="Inject ethylene cross-contamination spike in mixed chamber"
          >
            <FlaskConical className="h-3.5 w-3.5 text-purple-400" />
            <span className="hidden sm:inline">Ethylene Breach</span>
          </button>

          <button
            disabled={busy}
            onClick={() => void reset()}
            className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-700 disabled:opacity-50"
            title="Reset simulation back to clean initial demo state"
          >
            <RotateCcw className="h-3.5 w-3.5 text-slate-300" />
            <span>Reset</span>
          </button>
        </div>

        {/* Right Controls: Sensor Toggle, Alerts Bell, Assumptions */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => void toggleSensorMode()}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              virtualMode
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20'
                : 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200 shadow-sm shadow-emerald-500/20'
            }`}
            title="Switch between deterministic Virtual Simulator and live ESP32+DHT22 hardware webhook"
          >
            {virtualMode ? <Radio className="h-3.5 w-3.5" /> : <Cpu className="h-3.5 w-3.5 animate-pulse" />}
            <span>{virtualMode ? 'Virtual Sim' : 'ESP32 Live'}</span>
          </button>

          {/* Live Alerts Bell */}
          <div className="relative">
            <button
              onClick={() => setBellOpen((o) => !o)}
              className={`relative flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                unresolvedAlerts.length > 0
                  ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
              }`}
              title="Live Biological & Cold-Chain Alerts"
            >
              <Bell className="h-4 w-4" />
              {unresolvedAlerts.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {unresolvedAlerts.length}
                </span>
              )}
            </button>

            {bellOpen && (
              <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-700 bg-slate-900 p-3 shadow-2xl">
                <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Corridor Alert Feed
                  </span>
                  <button
                    onClick={() => setBellOpen(false)}
                    className="text-[11px] text-slate-400 hover:text-white"
                  >
                    Close
                  </button>
                </div>
                {alerts.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500">
                    No active thermal or transit excursions.
                  </p>
                ) : (
                  <div className="max-h-64 space-y-2 overflow-y-auto">
                    {alerts.slice(0, 6).map((a) => (
                      <div
                        key={a.alert_id}
                        className={`rounded-lg border p-2 text-xs ${
                          a.resolved
                            ? 'border-slate-800 bg-slate-950/60 text-slate-400'
                            : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                        }`}
                      >
                        <div className="flex items-center justify-between font-mono text-[10px]">
                          <span className="flex items-center gap-1 font-bold">
                            <AlertTriangle className="h-3 w-3" />
                            {a.lot_id ?? a.node_id}
                          </span>
                          <span>{a.resolved ? 'RESOLVED' : 'ACTIVE RED'}</span>
                        </div>
                        <p className="mt-1 text-[11px] leading-snug">{a.message}</p>
                        {a.lot_id && (
                          <div className="mt-1.5 flex gap-2">
                            <button
                              onClick={() => {
                                setSelectedLotId(a.lot_id!);
                                setBellOpen(false);
                              }}
                              className="text-[10px] font-semibold text-sky-400 hover:underline"
                            >
                              Open Twin
                            </button>
                            {!a.resolved && (
                              <button
                                onClick={() => {
                                  void openRescueModalForLot(a.lot_id!);
                                  setBellOpen(false);
                                }}
                                className="text-[10px] font-semibold text-emerald-400 hover:underline"
                              >
                                Rescue Cascade →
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
            onClick={() => setAssumptionsOpen(true)}
            className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300"
            title="Data Sources, Q10 Calibration Assumptions & Real-World Limitations"
          >
            <Info className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Assumptions</span>
          </button>
        </div>
      </div>
    </header>
  );
};

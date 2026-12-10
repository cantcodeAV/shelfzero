import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Factory,
  HeartHandshake,
  MapPin,
  ShieldAlert,
  Store,
  X,
} from 'lucide-react';
import { useCrisisRescue, useShelfZeroState } from '../../hooks';

const TIER_ICONS = {
  1: MapPin,
  2: Store,
  3: Factory,
  4: HeartHandshake,
};

export const RescueCascadeModal: React.FC = () => {
  const { lots } = useShelfZeroState();
  const { activeCrisis, busy, approveTier, dismissActiveCrisis } = useCrisisRescue();

  if (!activeCrisis) return null;

  const primaryLot = lots.find((l) => l.lot_id === activeCrisis.primary_lot_id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-rose-500/50 bg-slate-900 shadow-2xl shadow-rose-950/40">
        {/* Crisis Banner Header */}
        <div className="flex items-start justify-between border-b border-rose-500/30 bg-gradient-to-r from-rose-950/80 via-slate-900 to-slate-900 px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/50 bg-rose-500/20 sz-pulse-red">
              <ShieldAlert className="h-5 w-5 text-rose-300" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-rose-500 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-white">
                  AUTONOMOUS 4-TIER RESCUE CASCADE
                </span>
                <span className="font-mono text-sm font-bold text-rose-300">
                  {activeCrisis.primary_lot_id} • {activeCrisis.crisis_type.replace('_', ' ').toUpperCase()}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-200">{activeCrisis.summary}</p>
              {primaryLot && (
                <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[11px] text-slate-300">
                  <span>
                    Crop: <strong className="capitalize text-white">{primaryLot.crop}</strong> ({primaryLot.quantity_q}q)
                  </span>
                  <span>
                    Temp: <strong className="text-rose-300">{primaryLot.temp_c}°C</strong>
                  </span>
                  <span>
                    Decay AF: <strong className="text-amber-300">{primaryLot.acceleration_factor}×</strong>
                  </span>
                  <span>
                    Effective RSL: <strong className="text-rose-300">{primaryLot.effective_rsl_hours}h</strong> vs ETA{' '}
                    <strong className="text-white">{primaryLot.eta_hours}h</strong>
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            onClick={dismissActiveCrisis}
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
            title="Minimize modal (re-open anytime from Alerts Bell or Lot Twin)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 4-Tier Salvage Waterfall Cards */}
        <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto p-6 md:grid-cols-2">
          {activeCrisis.options.map((opt, idx) => {
            const Icon = TIER_ICONS[opt.tier];
            const isTopRecommended =
              opt.feasible &&
              activeCrisis.options.findIndex((o) => o.feasible) === idx;

            return (
              <div
                key={opt.tier}
                className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                  !opt.feasible
                    ? 'border-slate-800 bg-slate-950/50 opacity-60'
                    : isTopRecommended
                    ? 'border-emerald-500/60 bg-emerald-950/20 ring-1 ring-emerald-500/30'
                    : 'border-slate-800 bg-slate-950/90 hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800 text-emerald-400">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="text-xs font-extrabold text-white">{opt.tier_name}</span>
                    </div>
                    {isTopRecommended ? (
                      <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                        RECOMMENDED
                      </span>
                    ) : !opt.feasible ? (
                      <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                        UNREACHABLE
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-2.5 text-sm font-bold text-emerald-300">{opt.target_name}</div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{opt.reason}</p>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-slate-800/80 bg-slate-900/90 p-2.5 font-mono text-xs">
                    <div>
                      <div className="text-[10px] text-slate-400">Net Salvage</div>
                      <div className="font-bold text-white">
                        ₹{opt.salvage_value_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Loss Avoided</div>
                      <div className="font-bold text-emerald-400">
                        +₹{opt.loss_avoided_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Dist / ETA</div>
                      <div className="font-bold text-sky-300">
                        {opt.distance_km}km • {opt.eta_hours}h
                      </div>
                    </div>
                  </div>

                  {/* Value Recovery Confidence Bar */}
                  <div className="mt-2.5">
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>Value Recovery Band</span>
                      <span className="font-mono font-semibold text-slate-200">
                        {opt.value_recovery_pct}% • {opt.food_saved_kg} kg saved
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${Math.max(10, Math.min(100, opt.value_recovery_pct))}%` }}
                      />
                    </div>
                  </div>
                </div>

                <button
                  disabled={busy || !opt.feasible}
                  onClick={() => void approveTier(activeCrisis.primary_lot_id, opt.tier)}
                  className={`mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                    !opt.feasible
                      ? 'cursor-not-allowed border border-slate-800 bg-slate-900 text-slate-500'
                      : isTopRecommended
                      ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400'
                      : 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  }`}
                >
                  {opt.feasible ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>1-Click Approve Tier {opt.tier} & Reroute Live</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4" />
                      <span>Exceeds Remaining Shelf Life</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-slate-800 bg-slate-950 px-6 py-3 text-[11px] text-slate-400">
          <span className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-amber-400" />
            Approving logs an immutable SHA-256 block, updates map route polylines, and notifies Farmer Bot in Marathi/Hindi.
          </span>
          <button
            onClick={dismissActiveCrisis}
            className="font-semibold text-slate-300 hover:text-white"
          >
            Inspect Map First
          </button>
        </div>
      </div>
    </div>
  );
};

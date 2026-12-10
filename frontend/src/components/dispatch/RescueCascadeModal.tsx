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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-md">
        {/* Crisis Banner Header */}
        <div className="flex items-start justify-between border-b border-border border-l-4 border-l-brick bg-brick-tint px-6 py-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-1 h-6 w-6 shrink-0 text-brick" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-brick px-2.5 py-0.5 text-sm font-semibold text-surface">
                  Save My Crop
                </span>
                <span className="tabular-nums text-base font-bold text-ink">
                  {activeCrisis.primary_lot_id} • {activeCrisis.crisis_type.replace('_', ' ')}
                </span>
              </div>
              <p className="mt-1 text-base text-ink">{activeCrisis.summary}</p>
              {primaryLot && (
                <div className="mt-2 flex flex-wrap gap-4 text-sm text-ink-muted">
                  <span>
                    Crop: <strong className="capitalize text-ink">{primaryLot.crop}</strong> ({primaryLot.quantity_q}q)
                  </span>
                  <span>
                    Temp: <strong className="text-brick">{primaryLot.temp_c}°C</strong>
                  </span>
                  <span>
                    Freshness left: <strong className="text-brick">{primaryLot.effective_rsl_hours}h</strong> vs travel{' '}
                    <strong className="text-ink">{primaryLot.eta_hours}h</strong>
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            aria-label="Close save crop dialog"
            onClick={dismissActiveCrisis}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-soil bg-surface text-soil hover:bg-soil-tint"
            title="Minimize dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 4-Tier Options */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto bg-bg p-6 md:grid-cols-2">
          {activeCrisis.options.map((opt, idx) => {
            const Icon = TIER_ICONS[opt.tier];
            const isTopRecommended =
              opt.feasible &&
              activeCrisis.options.findIndex((o) => o.feasible) === idx;

            return (
              <div
                key={opt.tier}
                className={`flex flex-col justify-between rounded-lg border bg-surface p-5 ${
                  !opt.feasible
                    ? 'border-border opacity-65'
                    : isTopRecommended
                    ? 'border-moss'
                    : 'border-border'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon className="h-5 w-5 text-soil" />
                      <span className="text-base font-semibold text-soil">{opt.tier_name}</span>
                    </div>
                    {isTopRecommended ? (
                      <span className="rounded-md bg-moss-tint px-2.5 py-0.5 text-sm font-semibold text-moss">
                        Best choice
                      </span>
                    ) : !opt.feasible ? (
                      <span className="rounded-md bg-brick-tint px-2.5 py-0.5 text-sm font-semibold text-brick">
                        Too far
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-2 text-lg font-bold text-ink">{opt.target_name}</div>
                  <p className="mt-1 text-sm leading-relaxed text-ink-muted">{opt.reason}</p>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-md border border-border bg-bg p-3 text-sm">
                    <div>
                      <div className="text-ink-muted">Expected</div>
                      <div className="tabular-nums text-base font-bold text-ink">
                        ₹{opt.salvage_value_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                    <div>
                      <div className="text-ink-muted">You save</div>
                      <div className="tabular-nums text-base font-bold text-moss">
                        +₹{opt.loss_avoided_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                    <div>
                      <div className="text-ink-muted">Distance</div>
                      <div className="tabular-nums text-base font-bold text-ink">
                        {opt.distance_km}km · {opt.eta_hours}h
                      </div>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="flex justify-between text-sm text-ink-muted">
                      <span>Value recovered</span>
                      <span className="tabular-nums font-semibold text-ink">
                        {opt.value_recovery_pct}% · {opt.food_saved_kg} kg saved
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-soil-tint">
                      <div
                        className="h-full rounded-full bg-moss"
                        style={{ width: `${Math.max(10, Math.min(100, opt.value_recovery_pct))}%` }}
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy || !opt.feasible}
                  onClick={() => void approveTier(activeCrisis.primary_lot_id, opt.tier)}
                  className={`mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md px-4 py-2.5 text-base font-semibold transition-colors ${
                    !opt.feasible
                      ? 'cursor-not-allowed border border-border bg-bg text-ink-muted'
                      : isTopRecommended
                      ? 'bg-moss text-surface hover:bg-moss-dark'
                      : 'border border-soil bg-surface text-soil hover:bg-soil-tint'
                  }`}
                >
                  {opt.feasible ? (
                    <>
                      <CheckCircle2 className="h-5 w-5" />
                      <span>Confirm Option {opt.tier}</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-5 w-5" />
                      <span>Not enough freshness left</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-6 py-3 text-sm text-ink-muted">
          <span className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-soil" />
            Confirming updates the safe crop record, route map, and sends a Marathi/Hindi message.
          </span>
          <button
            type="button"
            onClick={dismissActiveCrisis}
            className="font-semibold text-soil hover:underline"
          >
            View map first
          </button>
        </div>
      </div>
    </div>
  );
};

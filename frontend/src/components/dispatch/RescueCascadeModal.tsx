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
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-danger-border bg-surface shadow-xl">
        {/* Crisis Banner Header */}
        <div className="flex items-start justify-between border-b border-danger-border bg-danger-tint px-6 py-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-1 h-6 w-6 shrink-0 text-danger" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-danger px-2.5 py-0.5 text-sm font-semibold text-white">
                  Save My Crop
                </span>
                <span className="font-mono text-base font-bold text-ink">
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
                    Temp: <strong className="text-danger">{primaryLot.temp_c}°C</strong>
                  </span>
                  <span>
                    Freshness left: <strong className="text-danger">{primaryLot.effective_rsl_hours}h</strong> vs travel{' '}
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
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-ink hover:bg-canvas"
            title="Minimize dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 4-Tier Options */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto bg-canvas p-6 md:grid-cols-2">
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
                    ? 'border-line opacity-65'
                    : isTopRecommended
                    ? 'border-brand'
                    : 'border-line'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon className="h-5 w-5 text-brand" />
                      <span className="text-base font-semibold text-ink">{opt.tier_name}</span>
                    </div>
                    {isTopRecommended ? (
                      <span className="rounded-md border border-brand-border bg-brand-tint px-2.5 py-0.5 text-sm font-semibold text-brand">
                        Best choice
                      </span>
                    ) : !opt.feasible ? (
                      <span className="rounded-md border border-danger-border bg-danger-tint px-2.5 py-0.5 text-sm font-semibold text-danger">
                        Too far
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-2 text-lg font-bold text-brand">{opt.target_name}</div>
                  <p className="mt-1 text-sm leading-relaxed text-ink-muted">{opt.reason}</p>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-md border border-line bg-canvas p-3 text-sm">
                    <div>
                      <div className="text-ink-muted">Expected</div>
                      <div className="font-mono text-base font-bold text-ink">
                        ₹{opt.salvage_value_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                    <div>
                      <div className="text-ink-muted">You save</div>
                      <div className="font-mono text-base font-bold text-brand">
                        +₹{opt.loss_avoided_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                    <div>
                      <div className="text-ink-muted">Distance</div>
                      <div className="font-mono text-base font-bold text-ink">
                        {opt.distance_km}km · {opt.eta_hours}h
                      </div>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="flex justify-between text-sm text-ink-muted">
                      <span>Value recovered</span>
                      <span className="font-mono font-semibold text-ink">
                        {opt.value_recovery_pct}% · {opt.food_saved_kg} kg saved
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-canvas">
                      <div
                        className="h-full rounded-full bg-brand"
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
                      ? 'cursor-not-allowed border border-line bg-canvas text-ink-muted'
                      : isTopRecommended
                      ? 'bg-brand text-white hover:bg-brand-hover'
                      : 'border border-line bg-surface text-ink hover:border-brand hover:bg-brand-tint'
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

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-6 py-3 text-sm text-ink-muted">
          <span className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-brand" />
            Confirming updates the safe crop record, route map, and sends a Marathi/Hindi message.
          </span>
          <button
            type="button"
            onClick={dismissActiveCrisis}
            className="font-semibold text-brand hover:underline"
          >
            View map first
          </button>
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { Button, Icon, Modal, ModalCloseButton } from '../ui';
import { useCrisisRescue, useShelfZeroState } from '../../hooks';

export const RescueCascadeModal: React.FC = () => {
  const { lots, productRole } = useShelfZeroState();
  const { activeCrisis, busy, error, approveTier, dismissActiveCrisis, lastApproval, clearApproval } = useCrisisRescue();

  if (lastApproval?.waiting_for_farmer) {
    const done = () => {
      clearApproval();
      dismissActiveCrisis();
    };
    return (
      <Modal open onClose={done} title="We asked the farmer" maxWidthClass="max-w-md">
        <div className="flex flex-col items-center gap-3 px-6 py-8 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-moss-tint text-moss-dark">
            <Icon name="clock" className="h-7 w-7" />
          </span>
          <h2 className="text-xl font-extrabold text-ink">We asked the farmer</h2>
          <p className="text-base text-ink">Waiting for {lastApproval.farmer_name ?? 'the farmer'} to say yes or no.</p>
          <p className="text-sm text-ink-muted">Nothing moves before that. You will get a message when they answer.</p>
          <Button variant="primary" size="lg" className="mt-2 w-full" onClick={done}>
            OK
          </Button>
        </div>
      </Modal>
    );
  }

  if (!activeCrisis) return null;

  const primaryLot = lots.find((l) => l.lot_id === activeCrisis.primary_lot_id);

  return (
    <Modal
      open={Boolean(activeCrisis)}
      onClose={dismissActiveCrisis}
      title={'Save my crop'}
      maxWidthClass="max-w-4xl"
    >
        {/* Crisis Banner Header */}
        <div className="flex items-start justify-between border-b border-brick bg-brick-tint px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-sm bg-brick px-2.5 py-0.5 text-sm font-semibold text-surface">
                Save my crop
              </span>
              <span className="tabular-nums text-base font-bold text-ink">
                {activeCrisis.primary_lot_id} ({activeCrisis.crisis_type.replace('_', ' ')})
              </span>
            </div>
            <p className="mt-1 text-base text-ink">{activeCrisis.summary}</p>
            {primaryLot && (
              <div className="mt-2 flex flex-wrap gap-4 text-sm text-ink-muted">
                <span>
                  Crop: <strong className="capitalize text-ink">{primaryLot.crop}</strong> ({primaryLot.quantity_q}q)
                </span>
                <span>
                  Heat: <strong className="text-brick">{primaryLot.temp_c}°C</strong>
                </span>
                <span>
                  Stays fresh: <strong className="text-brick">{primaryLot.effective_rsl_hours}h</strong> travel time{' '}
                  <strong className="text-ink">{primaryLot.eta_hours}h</strong>
                </span>
              </div>
            )}
          </div>

          <ModalCloseButton onClick={dismissActiveCrisis} label="Close" />
        </div>

        {error && (
          <div className="border-b border-brick bg-brick-tint px-6 py-2.5 text-sm font-semibold text-brick">
            {error}
          </div>
        )}

        {/* 4-Tier Options */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto bg-bg p-6 md:grid-cols-2">
          {activeCrisis.options.map((opt, idx) => {
            const isTopRecommended =
              opt.feasible &&
              activeCrisis.options.findIndex((o) => o.feasible) === idx;

            return (
              <div
                key={opt.tier}
                className={`flex flex-col justify-between rounded-sm border bg-surface p-5 ${
                  !opt.feasible
                    ? 'border-border opacity-65'
                    : isTopRecommended
                    ? 'border-moss'
                    : 'border-border'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-semibold text-soil">{opt.tier_name}</span>
                    {isTopRecommended ? (
                      <span className="rounded-sm border border-moss bg-moss-tint px-2.5 py-0.5 text-sm font-semibold text-moss">
                        Best choice
                      </span>
                    ) : !opt.feasible ? (
                      <span className="rounded-sm border border-brick bg-brick-tint px-2.5 py-0.5 text-sm font-semibold text-brick">
                        Too far
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-2 text-lg font-bold text-ink">{opt.target_name}</div>
                  <p className="mt-1 text-sm leading-relaxed text-ink-muted">{opt.reason}</p>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-sm border border-border bg-bg p-3 text-sm">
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
                      <span>Money saved</span>
                      <span className="tabular-nums font-semibold text-ink">
                        {opt.value_recovery_pct}% · {opt.food_saved_kg} kg saved
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-sm bg-soil-tint">
                      <div
                        className="h-full rounded-sm bg-moss"
                        style={{ width: `${Math.max(10, Math.min(100, opt.value_recovery_pct))}%` }}
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy || !opt.feasible}
                  onClick={() => void approveTier(activeCrisis.primary_lot_id, opt.tier)}
                  className={`mt-4 flex min-h-[48px] w-full items-center justify-center rounded-sm px-4 py-2.5 text-base font-semibold ${
                    !opt.feasible
                      ? 'cursor-not-allowed border border-border bg-bg text-ink-muted'
                      : isTopRecommended
                      ? 'bg-moss text-surface hover:bg-moss-dark'
                      : 'border border-soil bg-surface text-soil hover:bg-soil-tint'
                  }`}
                >
                  {opt.feasible ? (
                    <span>{productRole === 'farmer' ? 'Yes, do this' : 'Ask the farmer'}</span>
                  ) : (
                    <span>It would spoil on the way</span>
                  )}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-6 py-3 text-sm text-ink-muted">
          <span>
            Nothing moves until the farmer says yes. We will update the crop&apos;s record and send a message.
          </span>
            <button
            type="button"
            onClick={dismissActiveCrisis}
            className="min-h-[44px] font-semibold text-soil hover:underline"
          >
            See the map first
          </button>
        </div>
    </Modal>
  );
};

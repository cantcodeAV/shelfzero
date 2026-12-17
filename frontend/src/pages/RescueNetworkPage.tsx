import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, CropVisual, EmptyState, PageHeader, StatusPill } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { SurplusOverviewResponse } from '../types/shelfzero';
import { friendlyCrop, friendlyDateTime, friendlyStatus } from '../utils/friendlyNames';

export const RescueNetworkPage: React.FC = () => {
  const { productRole, refreshState, tickCount } = useShelfZeroState();
  const [data, setData] = useState<SurplusOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await shelfZeroApi.getRescueSurplusOverview();
      setData(res);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load surplus rescue network');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, tickCount]);

  const handleExecuteRescue = async (
    lotId: string,
    tier: 1 | 2 | 3 | 4 | 5,
    targetId?: string,
    action: 'APPROVE' | 'COMPLETE' | 'DISPOSE' = 'APPROVE',
  ) => {
    setBusyKey(`${lotId}-${tier}`);
    setError(null);
    setNotice(null);
    try {
      const rec = await shelfZeroApi.executeRescueOperation(lotId, {
        tier,
        target_id: targetId,
        action,
      });
      setNotice(
        rec.status === 'DISPOSED'
          ? `Logged safe disposal (${rec.spoilage_loss_q}q) for ${lotId}.`
          : `Approved Tier ${tier} rescue (${rec.rescue_id}) to ${rec.target_name} — ${rec.quantity_q}q reserved & destination capacity updated.`,
      );
      await Promise.all([load(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Rescue execution failed');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateOp = async (rescueId: string, status: string) => {
    setBusyKey(rescueId);
    setError(null);
    try {
      await shelfZeroApi.updateRescueOperation(rescueId, { status });
      setNotice(`Updated rescue operation ${rescueId} -> ${status}.`);
      await Promise.all([load(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update rescue operation');
    } finally {
      setBusyKey(null);
    }
  };

  const canExecute = productRole === 'farmer' || productRole === 'aggregator' || productRole === 'operator';
  const canUpdateStatus = productRole === 'aggregator' || productRole === 'buyer' || productRole === 'operator';

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        title="Surplus Rescue Network"
        subtitle="Prioritized unsold/at-risk stock recovery across commercial buyers, discounted liquidation, processors, food banks/feed, and audited disposal."
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Refresh Rescue Queue
          </Button>
        }
      />

      {error && (
        <div className="rounded-[14px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-[14px] border border-moss bg-moss-tint px-4 py-3 text-sm font-semibold text-moss">
          {notice}
        </div>
      )}

      {loading || !data ? (
        <Card>
          <p className="py-4 text-sm text-ink-muted">Scanning unallocated surplus and destination capacities...</p>
        </Card>
      ) : (
        <>
          {/* Quiet Recovery Totals Strip */}
          <div className="grid grid-cols-1 divide-y divide-border/60 rounded-[16px] border border-border/75 bg-surface shadow-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <div className="text-xs font-medium text-ink-muted">Quantity Recovered / Committed</div>
              <div className="mt-1 tabular-nums text-2xl font-extrabold text-moss-dark">{data.totals.recovered_qty_q} q</div>
            </div>
            <div className="p-4">
              <div className="text-xs font-medium text-ink-muted">Estimated Salvage Value Recovered</div>
              <div className="mt-1 tabular-nums text-2xl font-extrabold text-ink">
                ₹{data.totals.value_recovered_inr.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs font-medium text-ink-muted">Audited Spoilage / Disposal Logged</div>
              <div className="mt-1 tabular-nums text-2xl font-extrabold text-brick">{data.totals.disposed_spoilage_q} q</div>
            </div>
          </div>

          {/* 4-Tier Cascade Funnel Overview */}
          <div className="grid grid-cols-2 divide-y divide-border/60 rounded-[16px] border border-border/75 bg-surface text-xs shadow-xs sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-3.5">
              <div className="font-bold text-moss-dark">Tier 1 · Commercial Buyer</div>
              <div className="mt-0.5 text-ink-muted">Grade-A reroute before decay</div>
            </div>
            <div className="p-3.5">
              <div className="font-bold text-ink">Tier 2 · Discount Channel</div>
              <div className="mt-0.5 text-ink-muted">Same-day local wholesale</div>
            </div>
            <div className="p-3.5">
              <div className="font-bold text-ochre">Tier 3 · Food Processing</div>
              <div className="mt-0.5 text-ink-muted">Pulp, dehydrate, or puree</div>
            </div>
            <div className="p-3.5">
              <div className="font-bold text-brick">Tier 4/5 · Feed &amp; Compost</div>
              <div className="mt-0.5 text-ink-muted">ABSTAIN food-safety guarded</div>
            </div>
          </div>

          {/* Remaining Destination Capacities */}
          <Card>
            <h2 className="mb-3 border-b border-border/60 pb-2 font-heading text-base font-bold text-ink">
              Rescue Buyer &amp; Processor Remaining Capacity ({data.buyer_capacities.length})
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {data.buyer_capacities.map((c) => (
                <div key={c.buyer_id} className="rounded-[12px] border border-border/75 bg-bg/60 p-3 text-xs">
                  <div className="font-bold text-ink">{c.buyer_id}</div>
                  <div className="mt-1 tabular-nums text-base font-extrabold text-moss-dark">
                    {c.remaining_capacity_q}q free
                  </div>
                  <div className="text-ink-muted">
                    Used {c.used_capacity_q}q / {c.total_capacity_q}q
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* At-Risk / Surplus Lots */}
          <Card>
            <h2 className="mb-3 border-b border-border/60 pb-2 font-heading text-lg font-bold text-ink">
              Surplus &amp; Freshness-Risk Queue ({data.surplus_lots.length})
            </h2>
            {data.surplus_lots.length === 0 ? (
              <EmptyState
                title="No unallocated surplus stock pending"
                description="All active harvest lots are either commercially allocated or sold."
              />
            ) : (
              <div className="space-y-4">
                {data.surplus_lots.map((s) => (
                  <div key={s.lot_id} className="rounded-[14px] border border-border/80 bg-bg/50 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <CropVisual crop={s.crop} size="sm" />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-heading text-base font-bold text-ink">
                              {s.lot_id} · {friendlyCrop(s.crop)} ({s.available_qty_q}q, Grade {s.grade})
                            </span>
                            <StatusPill status={s.risk_status} />
                            <span className="rounded-[6px] bg-soil-tint px-2 py-0.5 text-xs font-semibold text-soil">
                              {s.safety_eligibility.safety_tier}
                            </span>
                            {s.already_rescued && <StatusPill status="GREEN" label="ALREADY RESCUED" />}
                          </div>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            Farmer: {s.farmer_name} · Est. Effective RSL: {s.effective_rsl_hours.toFixed(1)}h · Edible:{' '}
                            {s.safety_eligibility.human_edible_eligible ? 'Yes' : 'Blocked'} · Processing:{' '}
                            {s.safety_eligibility.processing_eligible ? 'Yes' : 'Blocked'}
                          </p>
                        </div>
                      </div>

                      {!s.already_rescued && canExecute && (
                        <Button
                          variant="warn"
                          disabled={busyKey === `${s.lot_id}-5`}
                          onClick={() => void handleExecuteRescue(s.lot_id, 5, undefined, 'DISPOSE')}
                        >
                          Log Spoilage / Compost (Tier 5)
                        </Button>
                      )}
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                      {s.options.map((opt) => (
                        <div
                          key={`${s.lot_id}-t${opt.tier}`}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-[10px] border bg-surface p-3 text-xs ${
                            opt.feasible && opt.eligible_for_safety ? 'border-border' : 'border-border opacity-60'
                          }`}
                        >
                          <div className="min-w-[180px] flex-1">
                            <div className="font-bold text-ink">
                              Tier {opt.tier}: {opt.target_name}
                            </div>
                            <p className="mt-0.5 text-ink-muted">{opt.safety_note ?? opt.reason}</p>
                            {opt.remaining_capacity_q !== undefined && (
                              <div className="mt-0.5 font-semibold text-soil">
                                Destination capacity left: {opt.remaining_capacity_q}q
                              </div>
                            )}
                          </div>
                          <div className="text-right">
                            <div className="tabular-nums font-bold text-moss">
                              ₹{opt.salvage_value_inr.toLocaleString('en-IN')}
                            </div>
                            {!s.already_rescued && canExecute && opt.feasible && opt.eligible_for_safety && (
                              <Button
                                variant="primary"
                                className="mt-1"
                                disabled={busyKey === `${s.lot_id}-${opt.tier}`}
                                onClick={() => void handleExecuteRescue(s.lot_id, opt.tier as 1 | 2 | 3 | 4, opt.target_id, 'APPROVE')}
                              >
                                Approve Rescue
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Active & Completed Rescue Operations */}
          {data.rescue_operations.length > 0 && (
            <Card>
              <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
                Rescue Operations Log ({data.rescue_operations.length})
              </h2>
              <div className="space-y-2 text-xs">
                {data.rescue_operations.map((op) => (
                  <div key={op.rescue_id} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border bg-bg px-3 py-2">
                    <div>
                      <strong>{op.rescue_id}</strong> · {op.lot_id} → {op.target_name} (Tier {op.tier}, {op.quantity_q}q · ₹{op.salvage_value_inr.toLocaleString('en-IN')}) ·{' '}
                      <span className="text-ink-muted">{friendlyDateTime(op.created_at)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPill
                        status={op.status === 'COMPLETED' ? 'GREEN' : op.status === 'CANCELLED' || op.status === 'DISPOSED' ? 'RED' : 'AMBER'}
                        label={friendlyStatus(op.status)}
                      />
                      {canUpdateStatus && op.status === 'APPROVED' && (
                        <>
                          <Button variant="primary" disabled={busyKey === op.rescue_id} onClick={() => void handleUpdateOp(op.rescue_id, 'COMPLETED')}>
                            Mark Delivered
                          </Button>
                          <Button variant="warn" disabled={busyKey === op.rescue_id} onClick={() => void handleUpdateOp(op.rescue_id, 'CANCELLED')}>
                            Cancel
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
};

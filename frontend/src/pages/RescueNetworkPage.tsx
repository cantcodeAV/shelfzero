import React, { useCallback, useEffect, useState } from 'react';
import { Breadcrumbs, Button, Card, ConfirmationDialog, CropVisual, EmptyState, MetricStrip, PageHeader, StatusPill, ToastBanner } from '../components/ui';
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
  const [pendingRescue, setPendingRescue] = useState<{
    kind: 'execute';
    lotId: string;
    tier: 1 | 2 | 3 | 4 | 5;
    targetId?: string;
    targetName: string;
    action: 'APPROVE' | 'COMPLETE' | 'DISPOSE';
    disposalMode?: 'COMPOST' | 'AUTHORIZED_DISPOSAL' | 'QUARANTINE';
    qtyQ: number;
    salvageInr: number;
  } | {
    kind: 'update';
    rescueId: string;
    status: 'DISPATCHED' | 'COMPLETED' | 'CANCELLED';
    label: string;
    maxQtyQ?: number;
  } | null>(null);
  const [receiptQty, setReceiptQty] = useState<string>('');
  const [receiptSpoilage, setReceiptSpoilage] = useState<string>('0');
  const [receiverName, setReceiverName] = useState<string>('');
  const [receiptProof, setReceiptProof] = useState<string>('');
  const [authDisposalRef, setAuthDisposalRef] = useState<string>('');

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
    disposalMode?: 'COMPOST' | 'AUTHORIZED_DISPOSAL' | 'QUARANTINE',
    authorizedDisposalRef?: string,
  ) => {
    setBusyKey(`${lotId}-${tier}`);
    setError(null);
    setNotice(null);
    try {
      const rec = await shelfZeroApi.executeRescueOperation(lotId, {
        tier,
        target_id: targetId,
        action,
        disposal_mode: disposalMode,
        authorized_disposal_ref: authorizedDisposalRef,
      });
      setNotice(
        rec.status === 'QUARANTINED'
          ? `Placed ${lotId} under controlled quarantine (${rec.rescue_id}) awaiting inspection/disposal clearance.`
          : rec.status === 'DISPOSED'
          ? `Logged ${disposalMode === 'AUTHORIZED_DISPOSAL' ? 'authorized hazardous disposal' : 'bio-compost'} (${rec.spoilage_loss_q}q) for ${lotId}.`
          : `Approved Tier ${tier} rescue (${rec.rescue_id}) to ${rec.target_name} — ${rec.quantity_q}q reserved & destination capacity updated.`,
      );
      await Promise.all([load(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Rescue execution failed');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateOp = async (
    rescueId: string,
    status: string,
    extras?: { received_qty_q?: number; spoilage_loss_q?: number; receiver_name?: string; proof_note?: string },
  ) => {
    setBusyKey(rescueId);
    setError(null);
    try {
      await shelfZeroApi.updateRescueOperation(rescueId, { status, ...extras });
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
      <Breadcrumbs items={[{ label: 'Recovery', to: '/' }, { label: 'Surplus Rescue Network' }]} />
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
        <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      {loading || !data ? (
        <Card>
          <p className="py-4 text-sm text-ink-muted">Scanning unallocated surplus and destination capacities...</p>
        </Card>
      ) : (
        <>
          {/* Truthful Rescue Funnel Totals */}
          <MetricStrip
            columns={4}
            items={[
              {
                label: 'At-Risk / Eligible Surplus',
                value: `${(data.totals.at_risk_q ?? 0).toFixed(1)} q`,
                sublabel: `Eligible for rescue: ${(data.totals.eligible_q ?? 0).toFixed(1)} q`,
              },
              {
                label: 'Committed / In Transit',
                value: `${(data.totals.committed_qty_q ?? 0).toFixed(1)} q`,
                sublabel: `Est. potential salvage: ₹${(data.totals.potential_recovery_value_inr ?? 0).toLocaleString('en-IN')}`,
                tone: 'ochre',
                provenance: 'MODELED_Q10',
              },
              {
                label: 'Confirmed Recovered',
                value: `${(data.totals.received_q ?? data.totals.recovered_qty_q).toFixed(1)} q`,
                sublabel: `Confirmed value: ₹${(data.totals.confirmed_value_recovered_inr ?? data.totals.value_recovered_inr).toLocaleString('en-IN')}`,
                tone: 'moss',
                provenance: 'ACTUAL_LEDGER',
              },
              {
                label: 'Audited Spoilage / Disposal',
                value: `${data.totals.disposed_spoilage_q} q`,
                sublabel: 'Tier 5 & arrival shrinkage',
                tone: data.totals.disposed_spoilage_q > 0 ? 'brick' : 'default',
              },
            ]}
          />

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
                              {s.safety_eligibility.operational_state ?? s.safety_eligibility.safety_tier}
                            </span>
                            {s.already_rescued && <StatusPill status="GREEN" label="ALREADY RESCUED" />}
                          </div>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            Farmer: {s.farmer_name} · Est. Effective RSL: {s.effective_rsl_hours.toFixed(1)}h · Permitted:{' '}
                            {(s.safety_eligibility.eligible_states ?? []).join(', ') || s.safety_eligibility.safety_tier}
                            {s.safety_eligibility.latest_inspector_id
                              ? ` · Inspected by ${s.safety_eligibility.latest_inspector_id} (${s.safety_eligibility.inspection_status})`
                              : ` · Inspection: ${s.safety_eligibility.inspection_status}`}
                          </p>
                          {(s.safety_eligibility.blocked_destinations?.length ?? 0) > 0 && (
                            <p className="mt-1 text-[11px] font-medium text-brick">
                              Blocked routes: {s.safety_eligibility.blocked_destinations?.join(' · ')}
                            </p>
                          )}
                          {(s.safety_eligibility.inspection_required || s.safety_eligibility.authorized_disposal_required) && (
                            <p className="mt-0.5 text-[11px] font-semibold text-ochre">
                              Required next step: {s.safety_eligibility.next_safe_action ?? 'Inspect or quarantine lot before disposal'}
                            </p>
                          )}
                        </div>
                      </div>

                      {!s.already_rescued && canExecute && (
                        <div className="flex flex-wrap items-center gap-2">
                          {s.safety_eligibility.compost_eligible !== false && !s.safety_eligibility.authorized_disposal_required && !s.safety_eligibility.inspection_required && (
                            <Button
                              variant="warn"
                              disabled={busyKey === `${s.lot_id}-5`}
                              onClick={() =>
                                setPendingRescue({
                                  kind: 'execute',
                                  lotId: s.lot_id,
                                  tier: 5,
                                  targetName: 'Bio-Compost / Organic Disposal',
                                  action: 'DISPOSE',
                                  disposalMode: 'COMPOST',
                                  qtyQ: s.available_qty_q,
                                  salvageInr: 0,
                                })
                              }
                            >
                              Log Bio-Compost (Tier 5)
                            </Button>
                          )}
                          {(s.safety_eligibility.inspection_required || s.safety_eligibility.authorized_disposal_required) && s.status !== 'QUARANTINED' && (
                            <Button
                              variant="secondary"
                              disabled={busyKey === `${s.lot_id}-5`}
                              onClick={() =>
                                setPendingRescue({
                                  kind: 'execute',
                                  lotId: s.lot_id,
                                  tier: 5,
                                  targetName: 'Controlled Quarantine Hold',
                                  action: 'DISPOSE',
                                  disposalMode: 'QUARANTINE',
                                  qtyQ: s.available_qty_q,
                                  salvageInr: 0,
                                })
                              }
                            >
                              Quarantine Hold
                            </Button>
                          )}
                          {s.safety_eligibility.authorized_disposal_required && productRole === 'operator' && (
                            <Button
                              variant="warn"
                              disabled={busyKey === `${s.lot_id}-5`}
                              onClick={() => {
                                setAuthDisposalRef('');
                                setPendingRescue({
                                  kind: 'execute',
                                  lotId: s.lot_id,
                                  tier: 5,
                                  targetName: 'Authorized Hazardous Disposal Facility',
                                  action: 'DISPOSE',
                                  disposalMode: 'AUTHORIZED_DISPOSAL',
                                  qtyQ: s.available_qty_q,
                                  salvageInr: 0,
                                });
                              }}
                            >
                              Authorized Disposal (Operator)
                            </Button>
                          )}
                        </div>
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
                            {!opt.feasible || !opt.eligible_for_safety ? (
                              <span className="inline-block rounded-full bg-brick-tint px-2 py-0.5 text-[11px] font-semibold text-brick">
                                Blocked / Infeasible
                              </span>
                            ) : opt.tier === 4 && opt.salvage_value_inr === 0 ? (
                              <div className="text-xs font-semibold text-moss-dark">
                                Non-cash donation · {opt.food_saved_kg.toFixed(0)} kg saved
                              </div>
                            ) : (
                              <div className="tabular-nums font-bold text-moss">
                                Est. net ₹{opt.salvage_value_inr.toLocaleString('en-IN')}
                              </div>
                            )}
                            {!s.already_rescued && canExecute && opt.feasible && opt.eligible_for_safety && (
                              <Button
                                variant="primary"
                                className="mt-1"
                                disabled={busyKey === `${s.lot_id}-${opt.tier}`}
                                onClick={() =>
                                  setPendingRescue({
                                    kind: 'execute',
                                    lotId: s.lot_id,
                                    tier: opt.tier as 1 | 2 | 3 | 4,
                                    targetId: opt.target_id,
                                    targetName: opt.target_name,
                                    action: 'APPROVE',
                                    qtyQ: s.available_qty_q,
                                    salvageInr: opt.salvage_value_inr,
                                  })
                                }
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
                      <strong>{op.rescue_id}</strong> · {op.lot_id} → {op.target_name} (Tier {op.tier}, {op.quantity_q}q ·{' '}
                      {op.status === 'COMPLETED'
                        ? `Confirmed ${op.received_qty_q ?? op.quantity_q}q · ₹${(op.recovered_value_inr ?? op.salvage_value_inr).toLocaleString('en-IN')}`
                        : `Est. net ₹${op.salvage_value_inr.toLocaleString('en-IN')}`}
                      {op.spoilage_loss_q > 0 ? ` · Loss ${op.spoilage_loss_q}q` : ''}) ·{' '}
                      <span className="text-ink-muted">{friendlyDateTime(op.created_at)}</span>
                      {op.receiver_name ? <span className="text-ink-muted"> · Receiver: {op.receiver_name}</span> : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPill
                        status={op.status === 'COMPLETED' ? 'GREEN' : op.status === 'CANCELLED' || op.status === 'DISPOSED' ? 'RED' : 'AMBER'}
                        label={friendlyStatus(op.status)}
                      />
                      {canUpdateStatus && op.status === 'APPROVED' && (
                        <Button
                          variant="secondary"
                          disabled={busyKey === op.rescue_id}
                          onClick={() =>
                            setPendingRescue({
                              kind: 'update',
                              rescueId: op.rescue_id,
                              status: 'DISPATCHED',
                              label: `Mark rescue ${op.rescue_id} (${op.quantity_q}q -> ${op.target_name}) as dispatched?`,
                            })
                          }
                        >
                          Dispatch
                        </Button>
                      )}
                      {canUpdateStatus && (op.status === 'APPROVED' || op.status === 'DISPATCHED' || op.status === 'IN_TRANSIT') && (
                        <>
                          <Button
                            variant="primary"
                            disabled={busyKey === op.rescue_id}
                            onClick={() => {
                              setReceiptQty(String(op.quantity_q));
                              setReceiptSpoilage('0');
                              setReceiverName('');
                              setReceiptProof('');
                              setPendingRescue({
                                kind: 'update',
                                rescueId: op.rescue_id,
                                status: 'COMPLETED',
                                label: `Confirm receipt of rescue ${op.rescue_id} at ${op.target_name} (committed ${op.quantity_q}q).`,
                                maxQtyQ: op.quantity_q,
                              });
                            }}
                          >
                            Confirm Receipt
                          </Button>
                          <Button
                            variant="warn"
                            disabled={busyKey === op.rescue_id}
                            onClick={() =>
                              setPendingRescue({
                                kind: 'update',
                                rescueId: op.rescue_id,
                                status: 'CANCELLED',
                                label: `Cancel rescue ${op.rescue_id} and release destination capacity?`,
                              })
                            }
                          >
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
      <ConfirmationDialog
        open={Boolean(pendingRescue)}
        onClose={() => {
          if (!busyKey) setPendingRescue(null);
        }}
        onConfirm={async () => {
          if (!pendingRescue) return;
          const act = pendingRescue;
          setPendingRescue(null);
          if (act.kind === 'execute') {
            await handleExecuteRescue(
              act.lotId,
              act.tier,
              act.targetId,
              act.action,
              act.disposalMode,
              act.disposalMode === 'AUTHORIZED_DISPOSAL' ? authDisposalRef.trim() : undefined,
            );
          } else if (act.status === 'COMPLETED') {
            await handleUpdateOp(act.rescueId, act.status, {
              received_qty_q: Number(receiptQty) || 0,
              spoilage_loss_q: Number(receiptSpoilage) || 0,
              receiver_name: receiverName.trim(),
              proof_note: receiptProof.trim(),
            });
          } else {
            await handleUpdateOp(act.rescueId, act.status);
          }
        }}
        title={
          pendingRescue?.kind === 'execute'
            ? pendingRescue.action === 'DISPOSE'
              ? `Confirm Tier 5 Disposal (${pendingRescue.lotId})`
              : `Confirm Tier ${pendingRescue.tier} Rescue (${pendingRescue.lotId})`
            : pendingRescue?.status === 'COMPLETED'
              ? `Confirm Rescue Delivery Receipt (${pendingRescue.rescueId})`
              : 'Confirm Rescue Status Update'
        }
        message={
          pendingRescue?.kind === 'execute'
            ? `${pendingRescue.qtyQ}q -> ${pendingRescue.targetName}${
                pendingRescue.action === 'APPROVE'
                  ? ` (est. net salvage ₹${pendingRescue.salvageInr.toLocaleString('en-IN')})`
                  : ' (recorded as spoilage disposal)'
              }`
            : pendingRescue?.label ?? ''
        }
        variant={pendingRescue?.kind === 'execute' && pendingRescue.action === 'DISPOSE' ? 'danger' : 'primary'}
        confirmLabel="Confirm Action"
        details={
          pendingRescue?.kind === 'execute' && pendingRescue.disposalMode === 'AUTHORIZED_DISPOSAL' ? (
            <label className="block text-left text-xs">
              <span className="font-semibold text-ink-muted">Authorized Hazardous Disposal Manifest / Permit Ref (required)</span>
              <input
                type="text"
                placeholder="e.g. MPCB-HAZ-2026-041"
                value={authDisposalRef}
                onChange={(e) => setAuthDisposalRef(e.target.value)}
                className="mt-1 w-full rounded-[8px] border border-border bg-bg px-2.5 py-1.5 text-ink"
              />
            </label>
          ) : pendingRescue?.kind === 'update' && pendingRescue.status === 'COMPLETED' ? (
            <div className="space-y-2 text-left text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="font-semibold text-ink-muted">Received Qty (q)</span>
                  <input
                    type="number"
                    min={0}
                    max={pendingRescue.maxQtyQ}
                    step="0.1"
                    value={receiptQty}
                    onChange={(e) => setReceiptQty(e.target.value)}
                    className="mt-1 w-full rounded-[8px] border border-border bg-bg px-2.5 py-1.5 text-ink"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-ink-muted">Transit Spoilage Loss (q)</span>
                  <input
                    type="number"
                    min={0}
                    max={pendingRescue.maxQtyQ}
                    step="0.1"
                    value={receiptSpoilage}
                    onChange={(e) => setReceiptSpoilage(e.target.value)}
                    className="mt-1 w-full rounded-[8px] border border-border bg-bg px-2.5 py-1.5 text-ink"
                  />
                </label>
              </div>
              <label className="block">
                <span className="font-semibold text-ink-muted">Receiver / Weighbridge Contact</span>
                <input
                  type="text"
                  placeholder="e.g. Sahyadri Intake Supervisor"
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  className="mt-1 w-full rounded-[8px] border border-border bg-bg px-2.5 py-1.5 text-ink"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-ink-muted">Receipt Proof / Note (optional)</span>
                <input
                  type="text"
                  placeholder="Slip / quality check reference"
                  value={receiptProof}
                  onChange={(e) => setReceiptProof(e.target.value)}
                  className="mt-1 w-full rounded-[8px] border border-border bg-bg px-2.5 py-1.5 text-ink"
                />
              </label>
            </div>
          ) : undefined
        }
      />
    </div>
  );
};

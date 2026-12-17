import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Card, EmptyState, Modal, PageHeader, SkeletonCard, StatusPill } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { MarketMatchingReport } from '../types/shelfzero';

type MarketMatchOption = MarketMatchingReport['matches'][number];
import { friendlyCrop } from '../utils/friendlyNames';

export const MarketMatchingPage: React.FC = () => {
  const { lots, productRole, tickCount } = useShelfZeroState();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedLotId, setSelectedLotId] = useState<string>(searchParams.get('lotId') ?? lots[0]?.lot_id ?? '');
  const [report, setReport] = useState<MarketMatchingReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmMatch, setConfirmMatch] = useState<{ opt: MarketMatchOption; qty: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const paramLot = searchParams.get('lotId');
    if (paramLot) {
      setSelectedLotId(paramLot);
    } else if (!selectedLotId && lots[0]?.lot_id) {
      setSelectedLotId(lots[0].lot_id);
    }
  }, [lots, searchParams, selectedLotId]);

  const loadMatches = useCallback(async () => {
    if (!selectedLotId) {
      setLoading(false);
      return;
    }
    try {
      const data = await shelfZeroApi.getMarketMatchesForLot(selectedLotId);
      setReport(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to compute buyer matches');
    } finally {
      setLoading(false);
    }
  }, [selectedLotId]);

  useEffect(() => {
    void loadMatches();
  }, [loadMatches, tickCount]);

  const handleConfirmOffer = async (demandId: string, matchedQty: number) => {
    if (!report) return;
    setBusyId(demandId);
    setError(null);
    setNotice(null);
    try {
      const res = await shelfZeroApi.confirmMarketOffer(report.lot_id, {
        demand_id: demandId,
        quantity_q: matchedQty,
      });
      setNotice(`Confirmed offer for ${demandId} (${String(res.action ?? 'OK')}). Inventory reserved cleanly.`);
      await loadMatches();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not confirm offer');
    } finally {
      setBusyId(null);
    }
  };

  const canConfirm = productRole === 'farmer' || productRole === 'aggregator' || productRole === 'operator';

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        title="Intelligent Market Matching"
        subtitle="Compare verified commercial buyer demands against registered buyers, discounted liquidation, store-then-sell strategies, and APMC modal supply benchmarks."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {productRole === 'buyer' && (
              <Link
                to="/buyer"
                className="inline-flex min-h-[44px] items-center rounded-full bg-moss px-4 text-sm font-bold text-surface hover:bg-moss-dark"
              >
                Post Buyer Demand →
              </Link>
            )}
            <select
              aria-label="Select lot to match"
              value={selectedLotId}
              onChange={(e) => {
                setSelectedLotId(e.target.value);
                setSearchParams({ lotId: e.target.value });
              }}
              className="min-h-[44px] rounded-full border border-border bg-surface px-4 text-sm font-semibold text-ink"
            >
              {lots.map((l) => (
                <option key={l.lot_id} value={l.lot_id}>
                  {l.lot_id} · {l.farmer_name} ({friendlyCrop(l.crop)}, {l.quantity_q}q Grade {l.grade})
                </option>
              ))}
            </select>
          </div>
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

      {loading ? (
        <SkeletonCard rows={4} />
      ) : !report ? (
        <EmptyState
          title="Select a harvest lot"
          description="Log or select a lot to evaluate matching buyers, transport costs, and estimated net realizations."
        />
      ) : (
        <>
          {/* Sell Now vs Store & Sell Later Comparison */}
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
              <h2 className="font-heading text-lg font-bold text-ink">
                Sell Now vs Store &amp; Sell Later ({friendlyCrop(report.crop)} · {report.available_qty_q}q Available)
              </h2>
              <span className="rounded-[8px] border border-ochre/35 bg-ochre-tint px-2.5 py-1 text-[11px] font-semibold text-ochre">
                Mandi quotes ≠ buyer demand · No auto-allocation
              </span>
            </div>
            <div className="grid grid-cols-1 divide-y divide-border/60 rounded-[12px] border border-border/75 bg-bg/50 md:grid-cols-2 md:divide-x md:divide-y-0">
              <div className="p-4 text-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Sell Immediately</div>
                {report.sell_now_vs_store.best_sell_now ? (
                  <>
                    <div className="mt-1 font-bold text-ink">{report.sell_now_vs_store.best_sell_now.label}</div>
                    <div className="mt-1 tabular-nums text-xl font-extrabold text-moss-dark">
                      Est. ₹{report.sell_now_vs_store.best_sell_now.net_value_median_inr.toLocaleString('en-IN')}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-muted">{report.sell_now_vs_store.best_sell_now.reason_code}</div>
                  </>
                ) : (
                  <p className="mt-1 text-xs text-ink-muted">No feasible immediate mandi option.</p>
                )}
              </div>

              <div className="p-4 text-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Store &amp; Sell Later</div>
                {report.sell_now_vs_store.best_store_and_sell ? (
                  <>
                    <div className="mt-1 font-bold text-ink">{report.sell_now_vs_store.best_store_and_sell.label}</div>
                    <div className="mt-1 tabular-nums text-xl font-extrabold text-moss-dark">
                      Est. ₹{report.sell_now_vs_store.best_store_and_sell.net_value_median_inr.toLocaleString('en-IN')}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-muted">{report.sell_now_vs_store.best_store_and_sell.reason_code}</div>
                  </>
                ) : (
                  <p className="mt-1 text-xs text-ink-muted">Holding in storage is unsafe or uneconomical for remaining shelf life.</p>
                )}
              </div>
            </div>
          </Card>

          {/* Ranked Channels & Transparent Explanations */}
          <Card>
            <h2 className="mb-3 border-b border-border/60 pb-2.5 font-heading text-lg font-bold text-ink">
              Ranked Buyer Demands, Direct Channels &amp; Mandi Benchmarks ({report.matches.length})
            </h2>
            <div className="space-y-3">
              {report.matches.map((m) => (
                <div
                  key={m.match_id}
                  className={`rounded-[14px] border p-4 text-sm ${
                    m.feasible ? 'border-border/80 bg-bg/50' : 'border-border/60 bg-surface opacity-65'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-base font-bold text-ink">{m.target_name}</span>
                        <span className="rounded-[6px] bg-soil-tint px-2 py-0.5 text-xs font-semibold text-soil">
                          Score {m.matching_score}/100
                        </span>
                        <StatusPill
                          status={
                            m.demand_classification === 'REAL_BUYER_DEMAND'
                              ? 'GREEN'
                              : m.demand_classification === 'MARKET_SUPPLY_BENCHMARK_NOT_DEMAND'
                                ? 'AMBER'
                                : 'GREEN'
                          }
                          label={
                            m.demand_classification === 'REAL_BUYER_DEMAND'
                              ? 'REAL BUYER DEMAND'
                              : m.demand_classification === 'MARKET_SUPPLY_BENCHMARK_NOT_DEMAND'
                                ? 'MANDI SUPPLY BENCHMARK'
                                : m.channel.replace('_', ' ').toUpperCase()
                          }
                        />
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">{m.why_it_matches}</p>
                      {m.why_lower_ranked && (
                        <p className="mt-0.5 text-xs text-ochre">{m.why_lower_ranked}</p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-3 text-xs text-ink-muted">
                        <span>Qty: <strong>{m.matched_qty_q}q</strong> ({m.quantity_compatibility})</span>
                        <span>Feasibility: <strong>{m.delivery_feasibility}</strong></span>
                        <span>Transport: ₹{m.cost_breakdown.transport_inr.toLocaleString('en-IN')} ({m.cost_breakdown.route_km} km, {m.cost_breakdown.eta_hours}h)</span>
                        <span>Handling: ₹{m.cost_breakdown.handling_inr.toLocaleString('en-IN')}</span>
                        {m.cost_breakdown.apmc_fee_inr > 0 && (
                          <span>APMC Fee: ₹{m.cost_breakdown.apmc_fee_inr.toLocaleString('en-IN')}</span>
                        )}
                        <span>Source: {m.data_freshness}</span>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="tabular-nums text-lg font-bold text-moss">
                        Est. Net ₹{m.estimated_net_realization_inr.toLocaleString('en-IN')}
                      </div>
                      <div className="text-xs text-ink-muted">
                        ₹{m.estimated_net_per_q.toLocaleString('en-IN')}/q (offer ₹{m.offer_rate_inr_q}/q)
                      </div>
                      {m.can_confirm_offer && m.demand_id && canConfirm && (
                        <Button
                          variant="primary"
                          className="mt-2"
                          disabled={busyId === m.demand_id}
                          onClick={() => setConfirmMatch({ opt: m, qty: m.matched_qty_q })}
                        >
                          Select &amp; Confirm →
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {report.rejected_demands.length > 0 && (
            <details className="rounded-[16px] border border-border/75 bg-surface p-4 shadow-xs">
              <summary className="cursor-pointer font-heading text-sm font-bold text-brick">
                Show {report.rejected_demands.length} Incompatible Buyer Demands Excluded
              </summary>
              <ul className="mt-3 space-y-1 text-xs text-ink-muted">
                {report.rejected_demands.map((rd) => (
                  <li key={rd.demand_id}>
                    <strong>{rd.buyer_name}</strong> ({rd.demand_id}): {rd.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {confirmMatch && (
            <Modal
              open={Boolean(confirmMatch)}
              onClose={() => setConfirmMatch(null)}
              title="Review & Confirm Buyer Match"
            >
              <div className="space-y-4 p-5 sm:p-6">
                <div>
                  <h2 className="font-heading text-lg font-bold text-ink">
                    Confirm Buyer Demand Offer
                  </h2>
                  <p className="mt-1 text-xs text-ink-muted">
                    {confirmMatch.opt.target_name} · Lot <span className="font-mono">{report.lot_id}</span>
                  </p>
                </div>

                <label className="block">
                  <span className="text-xs font-semibold text-ink-muted">
                    Allocate Quantity (q, max {confirmMatch.opt.matched_qty_q} q)
                  </span>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    max={confirmMatch.opt.matched_qty_q}
                    value={confirmMatch.qty}
                    onChange={(e) =>
                      setConfirmMatch((prev) =>
                        prev ? { ...prev, qty: Number(e.target.value) || 0 } : null,
                      )
                    }
                    className="mt-1 min-h-[42px] w-full rounded-[10px] border border-border bg-bg px-3 text-sm font-semibold text-ink"
                  />
                </label>

                <div className="space-y-1.5 rounded-[12px] border border-border bg-bg p-3.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-ink-muted">Offer Rate:</span>
                    <strong>₹{confirmMatch.opt.offer_rate_inr_q.toLocaleString('en-IN')}/q</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">Est. Net per Quintal:</span>
                    <strong>₹{confirmMatch.opt.estimated_net_per_q.toLocaleString('en-IN')}/q</strong>
                  </div>
                  <div className="flex justify-between border-t border-border pt-2 text-sm">
                    <span className="font-semibold text-ink">Estimated Net Realization:</span>
                    <strong className="text-moss-dark tabular-nums">
                      ₹{Math.round(confirmMatch.opt.estimated_net_per_q * confirmMatch.qty).toLocaleString('en-IN')}
                    </strong>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="secondary" onClick={() => setConfirmMatch(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    disabled={
                      busyId === confirmMatch.opt.demand_id ||
                      confirmMatch.qty <= 0 ||
                      confirmMatch.qty > confirmMatch.opt.matched_qty_q
                    }
                    onClick={async () => {
                      const { opt, qty } = confirmMatch;
                      setConfirmMatch(null);
                      await handleConfirmOffer(opt.demand_id!, qty);
                    }}
                  >
                    Confirm &amp; Reserve Supply
                  </Button>
                </div>
              </div>
            </Modal>
          )}
        </>
      )}
    </div>
  );
};

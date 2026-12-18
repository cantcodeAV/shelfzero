import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Breadcrumbs,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  ModalCloseButton,
  PageHeader,
  SearchableSelect,
  SkeletonCard,
  StatusPill,
  ToastBanner,
} from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { InventoryLotRecord, MarketMatchingReport } from '../types/shelfzero';

type MarketMatchOption = MarketMatchingReport['matches'][number];
import { friendlyCrop } from '../utils/friendlyNames';

export const MarketMatchingPage: React.FC = () => {
  const { lots, productRole, tickCount } = useShelfZeroState();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedLotId, setSelectedLotId] = useState<string>(searchParams.get('lotId') ?? lots[0]?.lot_id ?? '');
  const [report, setReport] = useState<MarketMatchingReport | null>(null);
  const [availQtyMap, setAvailQtyMap] = useState<Record<string, number>>({});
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
      const [data, oppsList, invList] = await Promise.all([
        shelfZeroApi.getMarketMatchesForLot(selectedLotId),
        shelfZeroApi.listMatchingOpportunities().catch(() => [] as MarketMatchingReport[]),
        productRole === 'buyer'
          ? Promise.resolve([] as InventoryLotRecord[])
          : shelfZeroApi.listInventoryLots().catch(() => [] as InventoryLotRecord[]),
      ]);
      const nextAvail: Record<string, number> = { [data.lot_id]: data.available_qty_q };
      for (const opp of oppsList) {
        nextAvail[opp.lot_id] = opp.available_qty_q;
      }
      for (const r of invList) {
        nextAvail[r.lot_id] = r.available_qty_q;
      }
      setAvailQtyMap(nextAvail);
      setReport(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to compute buyer matches');
    } finally {
      setLoading(false);
    }
  }, [selectedLotId, productRole]);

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
      <Breadcrumbs items={[{ label: 'Markets', to: '/' }, { label: 'Intelligent Market Matching' }]} />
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
            <SearchableSelect
              value={selectedLotId}
              placeholder="Choose supply lot..."
              searchPlaceholder="Search lot, farmer, crop..."
              className="min-w-[290px]"
              onChange={(val) => {
                setSelectedLotId(val);
                setSearchParams({ lotId: val });
              }}
              options={lots.map((l) => {
                const availQ = availQtyMap[l.lot_id];
                const availTxt =
                  availQ !== undefined ? `${availQ}q / ${l.quantity_q}q avail` : `${l.quantity_q}q total`;
                return {
                  value: l.lot_id,
                  label: `${l.lot_id} · ${friendlyCrop(l.crop)} (${availTxt})`,
                  subtitle: `${l.farmer_name} · Grade ${l.grade}`,
                };
              })}
            />
          </div>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadMatches()} />}
      {notice && (
        <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />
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
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-lg font-bold text-ink">
                  Sell Now vs Store &amp; Sell Later ({friendlyCrop(report.crop)} · {report.available_qty_q}q Available
                  {report.total_lot_qty_q !== undefined && report.total_lot_qty_q !== report.available_qty_q
                    ? ` of ${report.total_lot_qty_q}q`
                    : ''}
                  )
                </h2>
                {report.available_qty_q <= 0 && (
                  <StatusPill
                    status="RED"
                    label={report.has_inventory_record === false ? 'Missing Ledger' : '0q Available'}
                  />
                )}
              </div>
              <span className="rounded-[8px] border border-ochre/35 bg-ochre-tint px-2.5 py-1 text-[11px] font-semibold text-ochre">
                Mandi quotes ≠ buyer demand · No auto-allocation
              </span>
            </div>
            {report.available_qty_q <= 0 && (
              <div
                role="status"
                className="mb-3 rounded-[12px] border border-brick/40 bg-brick-tint/60 px-4 py-2.5 text-xs font-semibold text-brick"
              >
                {report.availability_note ||
                  'Zero unallocated inventory remains on this lot; matching offers are disabled.'}
              </div>
            )}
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

          {/* Separate Verified Demands, Alternative Commercial Channels, Mandi Benchmarks & Infeasible Destinations */}
          {(() => {
            const verifiedDemands = report.verified_buyer_demands ?? report.matches.filter((m) => m.feasible && m.demand_classification === 'REAL_BUYER_DEMAND');
            const altChannels = report.alternative_channels ?? report.matches.filter((m) => m.feasible && m.demand_classification !== 'REAL_BUYER_DEMAND' && m.demand_classification !== 'MARKET_SUPPLY_BENCHMARK_NOT_DEMAND');
            const mandiRefs = report.mandi_benchmarks ?? report.matches.filter((m) => m.feasible && m.demand_classification === 'MARKET_SUPPLY_BENCHMARK_NOT_DEMAND');
            const excludedInfeasible = report.excluded_infeasible ?? report.matches.filter((m) => !m.feasible);

            const renderChannelCard = (m: typeof report.matches[number]) => (
              <div
                key={m.match_id}
                className="rounded-[14px] border border-border/80 bg-bg/50 p-4 text-sm"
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
                            ? 'VERIFIED BUYER DEMAND'
                            : m.demand_classification === 'MARKET_SUPPLY_BENCHMARK_NOT_DEMAND'
                              ? 'MANDI SUPPLY REFERENCE (NOT DEMAND)'
                              : m.channel.replace(/_/g, ' ').toUpperCase()
                        }
                      />
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">{m.why_it_matches}</p>
                    {m.why_lower_ranked && (
                      <p className="mt-0.5 text-xs text-ochre">{m.why_lower_ranked}</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-muted">
                      <span>Qty: <strong>{m.matched_qty_q}q</strong> ({m.quantity_compatibility})</span>
                      {m.cost_breakdown.gross_value_inr != null && (
                        <span>Gross: ₹{m.cost_breakdown.gross_value_inr.toLocaleString('en-IN')}</span>
                      )}
                      <span>Transport: ₹{m.cost_breakdown.transport_inr.toLocaleString('en-IN')} ({m.cost_breakdown.route_km} km, {m.cost_breakdown.eta_hours}h)</span>
                      <span>Handling: ₹{m.cost_breakdown.handling_inr.toLocaleString('en-IN')}</span>
                      {m.cost_breakdown.apmc_fee_inr > 0 && (
                        <span>APMC Fee: ₹{m.cost_breakdown.apmc_fee_inr.toLocaleString('en-IN')}</span>
                      )}
                      {(m.cost_breakdown.spoilage_loss_inr ?? 0) > 0 && (
                        <span className="text-brick">
                          Est. Spoilage Loss ({m.cost_breakdown.spoilage_pct}%): -₹{Number(m.cost_breakdown.spoilage_loss_inr).toLocaleString('en-IN')}
                        </span>
                      )}
                      <span>Source: {m.data_freshness}</span>
                      {m.offer_valid_until && <span>Window: {m.offer_valid_until}</span>}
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
            );

            return (
              <div className="space-y-4">
                <Card>
                  <h2 className="mb-3 border-b border-border/60 pb-2 font-heading text-lg font-bold text-ink">
                    1. Verified Buyer Demands ({verifiedDemands.length})
                  </h2>
                  {verifiedDemands.length === 0 ? (
                    <p className="text-xs text-ink-muted">No feasible open commercial buyer demand contracts currently match this batch's grade, quantity, and remaining shelf life.</p>
                  ) : (
                    <div className="space-y-3">{verifiedDemands.map(renderChannelCard)}</div>
                  )}
                </Card>

                <Card>
                  <h2 className="mb-3 border-b border-border/60 pb-2 font-heading text-lg font-bold text-ink">
                    2. Alternative Commercial &amp; Processing Channels ({altChannels.length})
                  </h2>
                  {altChannels.length === 0 ? (
                    <p className="text-xs text-ink-muted">No feasible registered discounted buyers or processors within remaining shelf life.</p>
                  ) : (
                    <div className="space-y-3">{altChannels.map(renderChannelCard)}</div>
                  )}
                </Card>

                <Card>
                  <h2 className="mb-2 border-b border-border/60 pb-2 font-heading text-lg font-bold text-ink">
                    3. APMC Mandi Supply Reference Benchmarks ({mandiRefs.length})
                  </h2>
                  <p className="mb-3 text-xs text-ink-muted">{report.mandi_arrivals_disclaimer}</p>
                  {mandiRefs.length === 0 ? (
                    <p className="text-xs text-ink-muted">No APMC mandi routes are reachable within remaining shelf life.</p>
                  ) : (
                    <div className="space-y-3">{mandiRefs.map(renderChannelCard)}</div>
                  )}
                </Card>

                {excludedInfeasible.length > 0 && (
                  <details className="rounded-[16px] border border-border/75 bg-surface p-4 shadow-xs">
                    <summary className="cursor-pointer font-heading text-sm font-bold text-brick">
                      Excluded Infeasible Destinations ({excludedInfeasible.length}) — Not Viable / Blocked
                    </summary>
                    <div className="mt-3 space-y-2 text-xs">
                      {excludedInfeasible.map((m) => (
                        <div key={m.match_id} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border/60 bg-bg/50 px-3 py-2">
                          <div>
                            <strong className="text-ink">{m.target_name}</strong> ({m.cost_breakdown.route_km} km, {m.cost_breakdown.eta_hours}h road ETA)
                            <div className="text-brick">{m.delivery_feasibility}</div>
                          </div>
                          <span className="rounded-[6px] bg-brick-tint px-2 py-0.5 font-semibold text-brick">
                            Excluded
                          </span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            );
          })()}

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
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-heading text-lg font-bold text-ink">
                      Confirm Buyer Demand Offer
                    </h2>
                    <p className="mt-1 text-xs text-ink-muted">
                      {confirmMatch.opt.target_name} · Lot <span className="font-mono">{report.lot_id}</span>
                    </p>
                  </div>
                  <ModalCloseButton onClick={() => setConfirmMatch(null)} />
                </div>

                <Input
                  label={`Allocate Quantity (q, max ${confirmMatch.opt.matched_qty_q} q)`}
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
                />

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

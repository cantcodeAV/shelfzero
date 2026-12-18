import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Breadcrumbs,
  Button,
  Drawer,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  Modal,
  ModalCloseButton,
  PageHeader,
  SearchableSelect,
  SkeletonCard,
  StatusPill,
  Tabs,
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
  const userPickedRef = useRef(false);
  const preferredLot = lots.find((l) => !['SOLD', 'RESCUED', 'IN_TRANSIT', 'IN_STORAGE'].includes(l.status)) ?? lots[0];
  const [selectedLotId, setSelectedLotId] = useState<string>(searchParams.get('lotId') ?? preferredLot?.lot_id ?? '');
  const [report, setReport] = useState<MarketMatchingReport | null>(null);
  const [availQtyMap, setAvailQtyMap] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmMatch, setConfirmMatch] = useState<{ opt: MarketMatchOption; qty: number } | null>(null);
  const [channelTab, setChannelTab] = useState<'verified' | 'alt' | 'mandi'>('verified');
  const [excludedOpen, setExcludedOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const paramLot = searchParams.get('lotId');
    if (paramLot) {
      setSelectedLotId(paramLot);
    } else if (!selectedLotId && lots.length > 0) {
      const openLot = lots.find((l) => !['SOLD', 'RESCUED', 'IN_TRANSIT', 'IN_STORAGE'].includes(l.status)) ?? lots[0];
      if (openLot?.lot_id) {
        setSelectedLotId(openLot.lot_id);
      }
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
      if (!searchParams.get('lotId') && !userPickedRef.current && (nextAvail[selectedLotId] ?? 0) <= 0.05) {
        const betterId =
          lots.find((l) => (nextAvail[l.lot_id] ?? 0) > 0.05)?.lot_id ??
          oppsList.find((o) => o.available_qty_q > 0.05)?.lot_id;
        if (betterId && betterId !== selectedLotId) {
          setSelectedLotId(betterId);
          return;
        }
      }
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

  const verifiedDemands = report
    ? report.verified_buyer_demands ?? report.matches.filter((m) => m.feasible && m.demand_classification === 'REAL_BUYER_DEMAND')
    : [];
  const altChannels = report
    ? report.alternative_channels ?? report.matches.filter((m) => m.feasible && m.demand_classification !== 'REAL_BUYER_DEMAND' && m.demand_classification !== 'MARKET_SUPPLY_BENCHMARK_NOT_DEMAND')
    : [];
  const mandiRefs = report
    ? report.mandi_benchmarks ?? report.matches.filter((m) => m.feasible && m.demand_classification === 'MARKET_SUPPLY_BENCHMARK_NOT_DEMAND')
    : [];
  const excludedInfeasible = report
    ? report.excluded_infeasible ?? report.matches.filter((m) => !m.feasible)
    : [];

  const activeList =
    channelTab === 'verified' ? verifiedDemands : channelTab === 'alt' ? altChannels : mandiRefs;

  return (
    <div className="sz-shell">
      <Breadcrumbs items={[{ label: 'Markets', to: '/' }, { label: 'Buyer Matching' }]} />
      <PageHeader
        eyebrow="Market Matching"
        title="Compare Verified Buyers & Markets"
        subtitle="See estimated net realization after transport, handling, and transit freshness loss — you always review and confirm."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {productRole === 'buyer' && (
              <Link
                to="/buyer"
                className="inline-flex min-h-[42px] items-center rounded-[12px] bg-moss px-4 text-xs font-bold text-surface hover:bg-moss-dark"
              >
                Post Buyer Demand →
              </Link>
            )}
            <SearchableSelect
              value={selectedLotId}
              placeholder="Choose supply lot..."
              searchPlaceholder="Search lot, farmer, crop..."
              className="min-w-[270px]"
              onChange={(val) => {
                userPickedRef.current = true;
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
            {report && (excludedInfeasible.length > 0 || report.rejected_demands.length > 0) && (
              <button
                type="button"
                onClick={() => setExcludedOpen(true)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] border border-border bg-surface px-3.5 text-xs font-semibold text-ink-muted hover:border-moss hover:text-ink"
              >
                <Icon name="info" className="h-3.5 w-3.5" />
                <span>Excluded ({excludedInfeasible.length + report.rejected_demands.length})</span>
              </button>
            )}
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
          description="Select any crop lot above to compare buyers and net realization."
        />
      ) : (
        <>
          {/* ONE FOCAL STRATEGY VERDICT STRIP */}
          <section className="overflow-hidden rounded-[22px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-6 py-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-heading text-lg font-extrabold text-ink">
                  {friendlyCrop(report.crop)} · {report.available_qty_q}q Available
                </h2>
                {report.available_qty_q <= 0 && (
                  <StatusPill
                    status="RED"
                    label={report.has_inventory_record === false ? 'Missing Ledger' : '0q Available'}
                  />
                )}
              </div>
              <span className="text-xs font-medium text-ink-muted">
                Mandis show corridor modal quotes · Buyer Demands are real open bids
              </span>
            </div>

            {report.available_qty_q <= 0 && (
              <div role="status" className="border-b border-brick/20 bg-brick-tint/60 px-6 py-2.5 text-xs font-semibold text-brick">
                {report.availability_note || 'Zero unallocated inventory remains on this lot; matching offers are disabled.'}
              </div>
            )}

            <div className="grid grid-cols-1 divide-y divide-border/70 md:grid-cols-2 md:divide-x md:divide-y-0">
              <div className="p-6">
                <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Sell Immediately</div>
                {report.sell_now_vs_store.best_sell_now ? (
                  <>
                    <div className="mt-1 sz-num text-2xl font-extrabold text-moss-dark">
                      Est. ₹{report.sell_now_vs_store.best_sell_now.net_value_median_inr.toLocaleString('en-IN')}
                    </div>
                    <div className="mt-1 text-sm font-bold text-ink">{report.sell_now_vs_store.best_sell_now.label}</div>
                    <div className="mt-0.5 text-xs text-ink-muted">{report.sell_now_vs_store.best_sell_now.reason_code}</div>
                  </>
                ) : (
                  <p className="mt-1 text-xs text-ink-muted">No feasible immediate option.</p>
                )}
              </div>

              <div className="p-6">
                <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Store &amp; Sell Later</div>
                {report.sell_now_vs_store.best_store_and_sell ? (
                  <>
                    <div className="mt-1 sz-num text-2xl font-extrabold text-moss-dark">
                      Est. ₹{report.sell_now_vs_store.best_store_and_sell.net_value_median_inr.toLocaleString('en-IN')}
                    </div>
                    <div className="mt-1 text-sm font-bold text-ink">{report.sell_now_vs_store.best_store_and_sell.label}</div>
                    <div className="mt-0.5 text-xs text-ink-muted">{report.sell_now_vs_store.best_store_and_sell.reason_code}</div>
                  </>
                ) : (
                  <p className="mt-1 text-xs text-ink-muted">Holding in storage is unsafe or uneconomical for remaining fresh life.</p>
                )}
              </div>
            </div>
          </section>

          {/* SINGLE SEGMENTED CHANNEL BENCH */}
          <section className="overflow-hidden rounded-[22px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
              <Tabs
                variant="segmented"
                ariaLabel="Market channel filter"
                activeId={channelTab}
                onChange={(id) => setChannelTab(id as 'verified' | 'alt' | 'mandi')}
                items={[
                  { id: 'verified', label: 'Verified Buyer Demands', badge: verifiedDemands.length },
                  { id: 'alt', label: 'Direct & Processing', badge: altChannels.length },
                  { id: 'mandi', label: 'APMC Benchmarks', badge: mandiRefs.length },
                ]}
              />
              {channelTab === 'mandi' && report.mandi_arrivals_disclaimer && (
                <span className="text-[11px] text-ink-muted">{report.mandi_arrivals_disclaimer}</span>
              )}
            </div>

            {activeList.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title={
                    channelTab === 'verified'
                      ? 'No matching buyer demands right now'
                      : channelTab === 'alt'
                        ? 'No direct/processing channels available'
                        : 'No APMC benchmarks reachable in time'
                  }
                  description="Switch tabs above to inspect other sales channels or corridor APMC benchmarks."
                />
              </div>
            ) : (
              <div className="divide-y divide-border/70">
                {activeList.map((m) => (
                  <div key={m.match_id} className="flex flex-col gap-3 px-6 py-4 transition-colors hover:bg-bg/45 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-base font-bold text-ink">{m.target_name}</span>
                        <span className="rounded-full bg-wash px-2.5 py-0.5 sz-num text-[11px] font-bold text-ink">
                          Fit {m.matching_score}/100
                        </span>
                        <StatusPill
                          status={m.demand_classification === 'MARKET_SUPPLY_BENCHMARK_NOT_DEMAND' ? 'AMBER' : 'GREEN'}
                          label={
                            m.demand_classification === 'REAL_BUYER_DEMAND'
                              ? 'Open Buyer Bid'
                              : m.demand_classification === 'MARKET_SUPPLY_BENCHMARK_NOT_DEMAND'
                                ? 'Mandi Quote'
                                : m.channel.replace(/_/g, ' ')
                          }
                        />
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">{m.why_it_matches}</p>
                      <details className="mt-1.5 text-xs text-ink-muted">
                        <summary className="cursor-pointer font-semibold text-moss hover:underline">
                          Cost breakdown ({m.matched_qty_q}q · {m.cost_breakdown.route_km} km · {m.cost_breakdown.eta_hours}h)
                        </summary>
                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 rounded-[10px] bg-wash px-3 py-2 text-[11px] tabular-nums">
                          {m.cost_breakdown.gross_value_inr != null && (
                            <span>Gross: ₹{m.cost_breakdown.gross_value_inr.toLocaleString('en-IN')}</span>
                          )}
                          <span>Transport: −₹{m.cost_breakdown.transport_inr.toLocaleString('en-IN')}</span>
                          <span>Handling: −₹{m.cost_breakdown.handling_inr.toLocaleString('en-IN')}</span>
                          {m.cost_breakdown.apmc_fee_inr > 0 && (
                            <span>APMC Fee: −₹{m.cost_breakdown.apmc_fee_inr.toLocaleString('en-IN')}</span>
                          )}
                          {(m.cost_breakdown.spoilage_loss_inr ?? 0) > 0 && (
                            <span className="text-brick">
                              Modeled Loss ({m.cost_breakdown.spoilage_pct}%): −₹{Number(m.cost_breakdown.spoilage_loss_inr).toLocaleString('en-IN')}
                            </span>
                          )}
                          <span>Source: {m.data_freshness}</span>
                        </div>
                      </details>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <div className="text-right tabular-nums">
                        <div className="sz-num text-xl font-extrabold text-moss-dark">
                          Est. ₹{m.estimated_net_realization_inr.toLocaleString('en-IN')}
                        </div>
                        <div className="text-xs text-ink-muted">
                          ₹{m.estimated_net_per_q.toLocaleString('en-IN')}/q net (bid ₹{m.offer_rate_inr_q}/q)
                        </div>
                      </div>
                      {m.can_confirm_offer && m.demand_id && canConfirm && (
                        <Button
                          variant="primary"
                          disabled={busyId === m.demand_id}
                          onClick={() => setConfirmMatch({ opt: m, qty: m.matched_qty_q })}
                        >
                          Confirm →
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <Drawer open={excludedOpen} onClose={() => setExcludedOpen(false)} title="Excluded Buyers & Routes" maxWidthClass="max-w-lg">
            <div className="flex h-full flex-col overflow-y-auto bg-surface p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <h2 className="font-heading text-lg font-bold text-ink">Excluded Buyers &amp; Routes</h2>
                <ModalCloseButton onClick={() => setExcludedOpen(false)} />
              </div>
              <div className="mt-4 space-y-3 text-xs">
                {excludedInfeasible.map((m) => (
                  <div key={m.match_id} className="rounded-[12px] border border-border/75 p-3">
                    <div className="font-bold text-ink">
                      {m.target_name} ({m.cost_breakdown.route_km} km · {m.cost_breakdown.eta_hours}h)
                    </div>
                    <div className="mt-0.5 text-brick">{m.delivery_feasibility}</div>
                  </div>
                ))}
                {report.rejected_demands.map((rd) => (
                  <div key={rd.demand_id} className="rounded-[12px] border border-border/75 p-3">
                    <div className="font-bold text-ink">
                      {rd.buyer_name} ({rd.demand_id})
                    </div>
                    <div className="mt-0.5 text-ink-muted">{rd.reason}</div>
                  </div>
                ))}
              </div>
            </div>
          </Drawer>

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

                <div className="space-y-1.5 rounded-[12px] bg-wash p-3.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-ink-muted">Offer Rate:</span>
                    <strong>₹{confirmMatch.opt.offer_rate_inr_q.toLocaleString('en-IN')}/q</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">Est. Net per Quintal:</span>
                    <strong>₹{confirmMatch.opt.estimated_net_per_q.toLocaleString('en-IN')}/q</strong>
                  </div>
                  <div className="flex justify-between border-t border-border/60 pt-2 text-sm">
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

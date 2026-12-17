import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CropVisual, EmptyState, Modal, PageHeader, SkeletonCard, StatusPill } from '../../components/ui';
import { Icon } from '../../components/ui/Icon';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type {
  BuyerDemandRecord,
  BuyerOrderRecord,
  ConsignmentRecord,
  CropType,
  WorkflowEventRecord,
} from '../../types/shelfzero';
import { friendlyCrop, friendlyDateTime, friendlyPlace, friendlyStage, friendlyStatus } from '../../utils/friendlyNames';

export const BuyerPortalPage: React.FC = () => {
  const { authSession, secondaryBuyers, markets, refreshState, tickCount } = useShelfZeroState();

  const buyerOrgId =
    authSession?.org_id || authSession?.farmer_id || secondaryBuyers[0]?.buyer_id || 'BUY-HOT-01';
  const buyerProfile = secondaryBuyers.find((b) => b.buyer_id === buyerOrgId);

  const [consignments, setConsignments] = useState<ConsignmentRecord[]>([]);
  const [orders, setOrders] = useState<BuyerOrderRecord[]>([]);
  const [demands, setDemands] = useState<BuyerDemandRecord[]>([]);
  const [activity, setActivity] = useState<WorkflowEventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [cropFilter, setCropFilter] = useState<'all' | CropType>('all');
  const [offerModalCon, setOfferModalCon] = useState<ConsignmentRecord | null>(null);
  const [offerRates, setOfferRates] = useState<Record<string, string>>({});
  const [offerQtys, setOfferQtys] = useState<Record<string, string>>({});
  const [offerTerms, setOfferTerms] = useState<Record<string, string>>({});

  // Delivery confirmation / dispute state per order
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [receivedQtys, setReceivedQtys] = useState<Record<string, string>>({});
  const [disputeNotes, setDisputeNotes] = useState<Record<string, string>>({});

  // Post Buyer Demand Requirement form
  const [demandCrop, setDemandCrop] = useState<CropType>('tomato');
  const [demandGrade, setDemandGrade] = useState<string>('A');
  const [demandQty, setDemandQty] = useState<string>('10');
  const [demandMaxPrice, setDemandMaxPrice] = useState<string>('2800');
  const [demandDest, setDemandDest] = useState<string>('APMC-PUNE');
  const [demandNeededBy, setDemandNeededBy] = useState<string>('Within 24 hours');
  const [demandNotes, setDemandNotes] = useState<string>('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [cons, ords, dems, acts] = await Promise.all([
        shelfZeroApi.listConsignments(),
        shelfZeroApi.listBuyerOrders(),
        shelfZeroApi.listBuyerDemands(),
        shelfZeroApi.listUnifiedActivity(25),
      ]);
      setConsignments(cons);
      setOrders(ords);
      setDemands(dems);
      setActivity(acts);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load buyer portal');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll, tickCount]);

  const handleOpenOfferModal = (con: ConsignmentRecord) => {
    setOfferRates((prev) => ({
      ...prev,
      [con.consignment_id]: prev[con.consignment_id] || '2600',
    }));
    setOfferQtys((prev) => ({
      ...prev,
      [con.consignment_id]: prev[con.consignment_id] || String(con.total_qty_q),
    }));
    setOfferTerms((prev) => ({
      ...prev,
      [con.consignment_id]: prev[con.consignment_id] || 'Grade-checked arrival settlement',
    }));
    setOfferModalCon(con);
  };

  const handlePlaceOrder = async (con: ConsignmentRecord) => {
    const rate = Number(offerRates[con.consignment_id] || '2600');
    const qty = Number(offerQtys[con.consignment_id] || String(con.total_qty_q));
    if (Number.isNaN(rate) || rate <= 0 || Number.isNaN(qty) || qty <= 0 || qty > con.total_qty_q) {
      setError(`Enter a valid rate (₹/q) and quantity between 0.5 and ${con.total_qty_q} q.`);
      return;
    }
    setBusyKey(`ord-${con.consignment_id}`);
    setError(null);
    setNotice(null);
    try {
      const created = await shelfZeroApi.createBuyerOrder(con.consignment_id, {
        buyer_id: buyerOrgId,
        agreed_rate_inr_q: rate,
        agreed_qty_q: qty,
        terms: offerTerms[con.consignment_id] || 'Grade-checked arrival settlement',
      });
      setOfferModalCon(null);
      setNotice(
        `Submitted offer ${created.order_id} on ${con.consignment_id} for ${created.agreed_qty_q} q at ₹${created.agreed_rate_inr_q.toLocaleString('en-IN')}/q.`,
      );
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not place buyer order');
    } finally {
      setBusyKey(null);
    }
  };

  const handleOrderConfirm = async (
    order: BuyerOrderRecord,
    targetStatus: 'COMPLETED' | 'PARTIALLY_FULFILLED' | 'DISPUTED' | 'CANCELLED',
  ) => {
    const rawQty = receivedQtys[order.order_id];
    const recQty = rawQty !== undefined && rawQty !== '' ? Number(rawQty) : order.agreed_qty_q;
    const notes = disputeNotes[order.order_id] || '';
    if (targetStatus === 'DISPUTED' && !notes.trim()) {
      setError('Please describe the quality or weight issue before raising a dispute.');
      return;
    }
    setBusyKey(`upd-${order.order_id}`);
    setError(null);
    setNotice(null);
    try {
      const updated = await shelfZeroApi.updateBuyerOrder(order.order_id, {
        status: targetStatus,
        received_qty_q: targetStatus === 'CANCELLED' ? undefined : recQty,
        discrepancy_notes: notes,
      });
      setExpandedOrderId(null);
      setNotice(`Order ${updated.order_id} marked ${friendlyStatus(updated.status)}.`);
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update order');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateDemand = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(demandQty);
    const maxPrice = Number(demandMaxPrice);
    if (Number.isNaN(qty) || qty <= 0 || Number.isNaN(maxPrice) || maxPrice <= 0) {
      setError('Please enter valid demand quantity and maximum price.');
      return;
    }
    setBusyKey('create-demand');
    setError(null);
    setNotice(null);
    try {
      const created = await shelfZeroApi.createBuyerDemand({
        crop: demandCrop,
        grade: demandGrade,
        qty_q: qty,
        max_price_inr_q: maxPrice,
        destination_id: demandDest,
        needed_by: demandNeededBy,
        notes: demandNotes,
      });
      setDemandNotes('');
      setNotice(
        `Posted buyer requirement ${created.demand_id} for ${created.qty_q} q ${friendlyCrop(created.crop)}.`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post requirement');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCloseDemand = async (demandId: string, status: string) => {
    setBusyKey(`dem-${demandId}`);
    setError(null);
    try {
      await shelfZeroApi.updateBuyerDemand(demandId, { status });
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update demand');
    } finally {
      setBusyKey(null);
    }
  };

  const filteredConsignments = useMemo(
    () =>
      consignments.filter((c) => cropFilter === 'all' || c.crop === cropFilter),
    [consignments, cropFilter],
  );

  const openOrders = orders.filter((o) =>
    ['OFFER_PENDING', 'ACCEPTED', 'IN_TRANSIT', 'PARTIALLY_FULFILLED'].includes(o.status),
  );
  const completedOrders = orders.filter((o) => o.status === 'COMPLETED');

  if (loading) {
    return (
      <div className="w-full space-y-5 p-4 sm:p-6">
        <SkeletonCard rows={6} />
      </div>
    );
  }

  return (
    <div className="w-full space-y-6 p-4 sm:p-6 lg:p-8">
      <PageHeader
        eyebrow="COMMERCIAL PROCUREMENT DESK"
        title="Buyer Procurement & Orders"
        subtitle={`${authSession?.farmer_name ?? buyerProfile?.name ?? 'Commercial Buyer'} (${buyerOrgId}) · Inspect pooled FPO consignments, submit custom price & quantity bids, and verify traced deliveries.`}
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              to="/matching"
              className="inline-flex min-h-[42px] items-center rounded-[10px] border border-moss/40 bg-moss-tint px-4 text-sm font-bold text-moss-dark transition-colors hover:bg-moss hover:text-surface"
            >
              Supply Matcher →
            </Link>
            <Button variant="secondary" onClick={() => void loadAll()}>
              Refresh Desk
            </Button>
          </div>
        }
      />

      {error && (
        <div role="alert" className="rounded-[12px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-[12px] border border-moss bg-moss-tint px-4 py-3 text-sm font-semibold text-moss-dark">
          {notice}
        </div>
      )}

      {/* Clean Single Hairline Overview Bar */}
      <div className="grid grid-cols-2 divide-y divide-border/70 rounded-[16px] border border-border/75 bg-surface shadow-xs sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Pooled Supply Lots</div>
          <div className="mt-1 font-heading text-2xl font-bold text-ink tabular-nums">
            {consignments.length}
          </div>
          <div className="mt-0.5 text-xs text-ink-muted">
            {consignments.reduce((acc, c) => acc + c.total_qty_q, 0)} q ready to bid
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Open Requirements</div>
          <div className="mt-1 font-heading text-2xl font-bold text-ink tabular-nums">
            {demands.filter((d) => d.status === 'OPEN').length}
          </div>
          <div className="mt-0.5 text-xs text-ink-muted">Direct contract specs</div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Active Orders</div>
          <div className="mt-1 font-heading text-2xl font-bold text-ochre tabular-nums">
            {openOrders.length}
          </div>
          <div className="mt-0.5 text-xs text-ink-muted">Pending acceptance / delivery</div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Confirmed Receipts</div>
          <div className="mt-1 font-heading text-2xl font-bold text-moss tabular-nums">
            {completedOrders.length}
          </div>
          <div className="mt-0.5 text-xs text-ink-muted">Completed settlements linked</div>
        </div>
      </div>

      {/* Studio Consignment Catalogue */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-xl font-bold tracking-tight text-ink">
              Available Pooled Consignments ({filteredConsignments.length})
            </h2>
            <p className="text-xs text-ink-muted">
              Verified FPO &amp; collective bundles retaining individual farmer lot traceability. Select a lot to customize offer price &amp; quantity.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-[10px] border border-border/80 bg-surface p-1">
            {(['all', 'tomato', 'onion', 'potato'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCropFilter(c)}
                className={`rounded-[8px] px-3 py-1.5 text-xs font-bold capitalize transition-colors ${
                  cropFilter === c ? 'bg-moss text-surface' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {c === 'all' ? 'All Crops' : friendlyCrop(c)}
              </button>
            ))}
          </div>
        </div>

        {filteredConsignments.length === 0 ? (
          <EmptyState
            title="No matching consignments available"
            description="Post a demand requirement below so farmers and FPO aggregators can bundle your preferred crop and grade."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredConsignments.map((con) => {
              const canBid = !['COMPLETED', 'CANCELLED', 'DELIVERED'].includes(con.status);
              return (
                <article
                  key={con.consignment_id}
                  className="flex flex-col justify-between rounded-[16px] border border-border/80 bg-surface p-5 shadow-xs transition-shadow hover:shadow-md"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5">
                        <CropVisual crop={con.crop} size="lg" />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-heading text-lg font-bold text-ink">
                              {friendlyCrop(con.crop)} · {con.total_qty_q} q
                            </h3>
                            <StatusPill
                              status={con.status === 'OPEN' || con.status === 'CONSOLIDATED' ? 'GREEN' : 'AMBER'}
                              label={friendlyStatus(con.status)}
                            />
                          </div>
                          <p className="mt-0.5 text-xs font-semibold text-ink-muted">
                            Grade {con.grade} • {friendlyPlace(con.destination_id)} • {con.target_window}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-ink-muted">{con.consignment_id}</p>
                        </div>
                      </div>
                    </div>

                    {/* Farmer provenance chips with public QR passport inspection */}
                    {con.items.length > 0 && (
                      <div className="mt-4 rounded-[12px] bg-bg/70 p-3">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                          Contributing Lots ({con.items.length} farmers)
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {con.items.map((it) => (
                            <Link
                              key={it.item_id}
                              to={`/public/verify/${encodeURIComponent(it.lot_id)}`}
                              className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-moss hover:text-moss-dark"
                              title="Verify traceable farmer lot passport"
                            >
                              <Icon name="shield" className="h-3.5 w-3.5 text-moss" />
                              <span>{it.farmer_name}</span>
                              <span className="font-mono text-[11px] text-ink-muted">({it.allocated_qty_q}q)</span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3.5">
                    <span className="text-xs text-ink-muted">
                      Min partial bid: 0.5 q • Traceable QR verified
                    </span>
                    <Button
                      variant={canBid ? 'primary' : 'secondary'}
                      disabled={!canBid || busyKey === `ord-${con.consignment_id}`}
                      onClick={() => handleOpenOfferModal(con)}
                    >
                      Inspect &amp; Offer →
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Orders & Structured Delivery Receipt */}
      <Card
        title={`My Orders & Delivery Receipt (${orders.length})`}
        subtitle="Confirm received weight on arrival, document partial delivery tolerances, or log quality issues transparently."
      >
        {orders.length === 0 ? (
          <EmptyState
            title="No active buyer orders yet"
            description="Select any pooled consignment above and submit a custom offer to initiate an order."
          />
        ) : (
          <div className="space-y-3">
            {orders.map((ord) => {
              const isFinal = ['COMPLETED', 'DISPUTED', 'CANCELLED'].includes(ord.status);
              const isExpanded = expandedOrderId === ord.order_id;
              return (
                <div
                  key={ord.order_id}
                  className="rounded-[14px] border border-border/80 bg-bg/50 p-4 transition-colors"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <CropVisual crop={ord.crop} size="sm" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-heading text-base font-bold text-ink">
                            {friendlyCrop(ord.crop)} · {ord.agreed_qty_q} q @ ₹{ord.agreed_rate_inr_q.toLocaleString('en-IN')}/q
                          </span>
                          <StatusPill
                            status={
                              ord.status === 'COMPLETED'
                                ? 'GREEN'
                                : ord.status === 'DISPUTED' || ord.status === 'CANCELLED'
                                  ? 'RED'
                                  : 'AMBER'
                            }
                            label={friendlyStatus(ord.status)}
                          />
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          <span className="font-mono">{ord.order_id}</span> · Consignment{' '}
                          <span className="font-mono">{ord.consignment_id}</span> · Contract Value{' '}
                          <strong className="text-ink">
                            ₹{(ord.agreed_qty_q * ord.agreed_rate_inr_q).toLocaleString('en-IN')}
                          </strong>
                          {ord.terms ? ` · ${ord.terms}` : ''}
                        </p>
                      </div>
                    </div>

                    {!isFinal && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="primary"
                          disabled={busyKey === `upd-${ord.order_id}`}
                          onClick={() => void handleOrderConfirm(ord, 'COMPLETED')}
                        >
                          Confirm Full Receipt ({ord.agreed_qty_q}q)
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() =>
                            setExpandedOrderId((prev) => (prev === ord.order_id ? null : ord.order_id))
                          }
                        >
                          {isExpanded ? 'Hide Exceptions' : 'Partial / Dispute'}
                        </Button>
                      </div>
                    )}
                  </div>

                  {isExpanded && !isFinal && (
                    <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border/70 pt-3 sm:grid-cols-12 sm:items-end">
                      <label className="block sm:col-span-3">
                        <span className="text-xs font-semibold text-ink-muted">Actual Received Qty (q)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          max={ord.agreed_qty_q}
                          placeholder={String(ord.agreed_qty_q)}
                          value={receivedQtys[ord.order_id] ?? String(ord.agreed_qty_q)}
                          onChange={(e) =>
                            setReceivedQtys((p) => ({ ...p, [ord.order_id]: e.target.value }))
                          }
                          className="mt-1 min-h-[42px] w-full rounded-[10px] border border-border bg-surface px-3 text-sm text-ink"
                        />
                      </label>
                      <label className="block sm:col-span-5">
                        <span className="text-xs font-semibold text-ink-muted">Inspection / Shortage Note</span>
                        <input
                          type="text"
                          placeholder="Required for quality dispute or weight difference"
                          value={disputeNotes[ord.order_id] ?? ''}
                          onChange={(e) =>
                            setDisputeNotes((p) => ({ ...p, [ord.order_id]: e.target.value }))
                          }
                          className="mt-1 min-h-[42px] w-full rounded-[10px] border border-border bg-surface px-3 text-sm text-ink"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2 sm:col-span-4 sm:justify-end">
                        <Button
                          variant="secondary"
                          disabled={busyKey === `upd-${ord.order_id}`}
                          onClick={() => void handleOrderConfirm(ord, 'PARTIALLY_FULFILLED')}
                        >
                          Partial Receipt
                        </Button>
                        <Button
                          variant="warn"
                          disabled={busyKey === `upd-${ord.order_id}`}
                          onClick={() => void handleOrderConfirm(ord, 'DISPUTED')}
                        >
                          Raise Dispute
                        </Button>
                        <Button
                          variant="danger"
                          disabled={busyKey === `upd-${ord.order_id}`}
                          onClick={() => void handleOrderConfirm(ord, 'CANCELLED')}
                        >
                          Cancel Order
                        </Button>
                      </div>
                    </div>
                  )}

                  {ord.discrepancy_notes && (
                    <p className="mt-2 rounded-[8px] bg-ochre-tint/40 px-3 py-1.5 text-xs font-medium text-soil">
                      Inspection Note: {ord.discrepancy_notes}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Demand Requirement Builder + Active Posted Demands */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card
          className="lg:col-span-5"
          title="Post Produce Requirement"
          subtitle="Direct commercial buyer demand (separate from open APMC mandi arrivals)."
        >
          <form onSubmit={(e) => void handleCreateDemand(e)} className="space-y-3.5 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-soil">Crop</span>
                <select
                  value={demandCrop}
                  onChange={(e) => setDemandCrop(e.target.value as CropType)}
                  className="mt-1 h-10 w-full rounded-[10px] border border-border bg-bg px-3"
                >
                  <option value="tomato">Tomato</option>
                  <option value="onion">Onion</option>
                  <option value="potato">Potato</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-soil">Min Grade</span>
                <select
                  value={demandGrade}
                  onChange={(e) => setDemandGrade(e.target.value)}
                  className="mt-1 h-10 w-full rounded-[10px] border border-border bg-bg px-3"
                >
                  <option value="A">Grade A</option>
                  <option value="B">Grade B</option>
                  <option value="C">Grade C</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-soil">Required Qty (q)</span>
                <input
                  type="number"
                  min="1"
                  step="0.5"
                  value={demandQty}
                  onChange={(e) => setDemandQty(e.target.value)}
                  className="mt-1 h-10 w-full rounded-[10px] border border-border bg-bg px-3"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-soil">Max Rate (₹/q)</span>
                <input
                  type="number"
                  min="100"
                  step="50"
                  value={demandMaxPrice}
                  onChange={(e) => setDemandMaxPrice(e.target.value)}
                  className="mt-1 h-10 w-full rounded-[10px] border border-border bg-bg px-3"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-soil">Delivery Location</span>
                <select
                  value={demandDest}
                  onChange={(e) => setDemandDest(e.target.value)}
                  className="mt-1 h-10 w-full rounded-[10px] border border-border bg-bg px-3"
                >
                  {markets.map((m) => (
                    <option key={m.market_id} value={m.market_id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-soil">Needed By</span>
                <input
                  type="text"
                  value={demandNeededBy}
                  onChange={(e) => setDemandNeededBy(e.target.value)}
                  className="mt-1 h-10 w-full rounded-[10px] border border-border bg-bg px-3"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-semibold text-soil">Quality / Packaging Notes</span>
              <input
                type="text"
                placeholder="e.g., Plastic crate packing, uniform ripeness"
                value={demandNotes}
                onChange={(e) => setDemandNotes(e.target.value)}
                className="mt-1 h-10 w-full rounded-[10px] border border-border bg-bg px-3"
              />
            </label>

            <Button type="submit" variant="primary" disabled={busyKey === 'create-demand'}>
              Post Demand to Aggregators
            </Button>
          </form>
        </Card>

        <Card className="lg:col-span-7" title={`My Posted Requirements (${demands.length})`}>
          {demands.length === 0 ? (
            <EmptyState
              title="No demand requirements posted"
              description="Post your crop and grade demand on the left so local FPO aggregators can pool lots for you."
            />
          ) : (
            <div className="space-y-2.5">
              {demands.map((d) => (
                <div
                  key={d.demand_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-border/80 bg-bg/50 p-3.5 text-sm"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                      <span>
                        {friendlyCrop(d.crop)} · {d.qty_q} q (Grade {d.grade}) ≤ ₹{d.max_price_inr_q.toLocaleString('en-IN')}/q
                      </span>
                      <StatusPill
                        status={d.status === 'OPEN' ? 'GREEN' : d.status === 'CANCELLED' ? 'RED' : 'AMBER'}
                        label={friendlyStatus(d.status)}
                      />
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {friendlyPlace(d.destination_id)} · {d.needed_by} · {friendlyDateTime(d.created_at)}
                    </p>
                  </div>
                  {d.status === 'OPEN' && (
                    <div className="flex gap-2">
                      <Button
                        variant="secondary"
                        disabled={busyKey === `dem-${d.demand_id}`}
                        onClick={() => void handleCloseDemand(d.demand_id, 'FULFILLED')}
                      >
                        Mark Fulfilled
                      </Button>
                      <Button
                        variant="warn"
                        disabled={busyKey === `dem-${d.demand_id}`}
                        onClick={() => void handleCloseDemand(d.demand_id, 'CANCELLED')}
                      >
                        Cancel
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Unified Buyer Activity Feed */}
      <Card title={`Recent Activity Feed (${activity.length})`}>
        {activity.length === 0 ? (
          <p className="text-sm text-ink-muted">No recent buyer events recorded yet.</p>
        ) : (
          <div className="max-h-56 space-y-2 overflow-y-auto">
            {activity.map((ev) => (
              <div
                key={ev.event_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border/70 bg-bg/50 px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-[6px] bg-moss-tint px-2 py-0.5 font-semibold text-moss-dark">
                    {friendlyStage(ev.event_type)}
                  </span>
                  <span className="text-ink">{ev.details}</span>
                </div>
                <span className="text-ink-muted">{friendlyDateTime(ev.ts)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Offer Customization & Economics Confirmation Modal */}
      {offerModalCon && (
        <Modal
          open={Boolean(offerModalCon)}
          onClose={() => setOfferModalCon(null)}
          title={`Inspect & Submit Offer — ${friendlyCrop(offerModalCon.crop)}`}
        >
          <div className="p-5 sm:p-6">
            <h2 className="font-heading text-lg font-bold text-ink">
              Inspect &amp; Submit Offer — {friendlyCrop(offerModalCon.crop)}
            </h2>
            <p className="mb-4 text-xs text-ink-muted">
              {offerModalCon.consignment_id} · {offerModalCon.total_qty_q} q Grade {offerModalCon.grade} → {friendlyPlace(offerModalCon.destination_id)}
            </p>
            {(() => {
            const conId = offerModalCon.consignment_id;
            const bidQty = Number(offerQtys[conId] || offerModalCon.total_qty_q) || 0;
            const bidRate = Number(offerRates[conId] || '2600') || 0;
            const totalOfferInr = Math.round(bidQty * bidRate);
            return (
              <div className="space-y-4">
                <div className="flex items-center gap-3 rounded-[12px] bg-bg p-3.5">
                  <CropVisual crop={offerModalCon.crop} size="md" />
                  <div>
                    <div className="text-sm font-bold text-ink">
                      {friendlyCrop(offerModalCon.crop)} · {offerModalCon.total_qty_q} q Available
                    </div>
                    <div className="text-xs text-ink-muted">
                      Delivery target: {offerModalCon.target_window} • {offerModalCon.items.length} contributing farm lot(s)
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-semibold text-ink-muted">Bid Quantity (q)</span>
                    <input
                      type="number"
                      min="0.5"
                      step="0.5"
                      max={offerModalCon.total_qty_q}
                      value={offerQtys[conId] ?? String(offerModalCon.total_qty_q)}
                      onChange={(e) =>
                        setOfferQtys((p) => ({ ...p, [conId]: e.target.value }))
                      }
                      className="mt-1 min-h-[42px] w-full rounded-[10px] border border-border bg-bg px-3 text-sm font-semibold text-ink"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-ink-muted">Offered Rate (₹/q)</span>
                    <input
                      type="number"
                      min="100"
                      step="50"
                      value={offerRates[conId] ?? '2600'}
                      onChange={(e) =>
                        setOfferRates((p) => ({ ...p, [conId]: e.target.value }))
                      }
                      className="mt-1 min-h-[42px] w-full rounded-[10px] border border-border bg-bg px-3 text-sm font-semibold text-ink"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="text-xs font-semibold text-ink-muted">Settlement &amp; Quality Terms</span>
                  <input
                    type="text"
                    value={offerTerms[conId] ?? 'Grade-checked arrival settlement'}
                    onChange={(e) =>
                      setOfferTerms((p) => ({ ...p, [conId]: e.target.value }))
                    }
                    className="mt-1 min-h-[42px] w-full rounded-[10px] border border-border bg-bg px-3 text-sm text-ink"
                  />
                </label>

                <div className="flex items-center justify-between rounded-[12px] border border-moss/25 bg-moss-tint/60 p-3.5">
                  <span className="text-sm font-semibold text-moss-dark">Estimated Total Order Value</span>
                  <span className="font-heading text-xl font-extrabold text-moss-dark tabular-nums">
                    ₹{totalOfferInr.toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <Button variant="secondary" onClick={() => setOfferModalCon(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    disabled={busyKey === `ord-${conId}`}
                    onClick={() => void handlePlaceOrder(offerModalCon)}
                  >
                    {busyKey === `ord-${conId}` ? 'Submitting Offer...' : 'Submit Commercial Offer'}
                  </Button>
                </div>
              </div>
            );
          })()}
          </div>
        </Modal>
      )}
    </div>
  );
};

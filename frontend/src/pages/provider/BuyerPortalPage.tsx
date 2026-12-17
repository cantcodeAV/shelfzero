import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CropVisual, EmptyState, PageHeader, SkeletonCard, StatusPill } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type {
  BuyerDemandRecord,
  BuyerOrderRecord,
  ConsignmentRecord,
  CropType,
  WorkflowEventRecord,
} from '../../types/shelfzero';
import { friendlyCrop, friendlyDateTime, friendlyPlace } from '../../utils/friendlyNames';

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

  // Order placement state per consignment
  const [openOfferId, setOpenOfferId] = useState<string | null>(null);
  const [offerRates, setOfferRates] = useState<Record<string, string>>({});
  const [offerQtys, setOfferQtys] = useState<Record<string, string>>({});
  const [offerTerms, setOfferTerms] = useState<Record<string, string>>({});

  // Delivery confirmation / dispute state per order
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

  const handlePlaceOrder = async (con: ConsignmentRecord) => {
    const rate = Number(offerRates[con.consignment_id] || '2600');
    const qty = Number(offerQtys[con.consignment_id] || String(con.total_qty_q));
    if (Number.isNaN(rate) || rate <= 0 || Number.isNaN(qty) || qty <= 0) {
      setError('Enter a valid rate (₹/q) and quantity (quintals).');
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
      setNotice(`Submitted offer ${created.order_id} on ${con.consignment_id} for ${created.agreed_qty_q}q at ₹${created.agreed_rate_inr_q}/q.`);
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not place buyer order');
    } finally {
      setBusyKey(null);
    }
  };

  const handleOrderConfirm = async (order: BuyerOrderRecord, targetStatus: 'COMPLETED' | 'PARTIALLY_FULFILLED' | 'DISPUTED' | 'CANCELLED') => {
    const rawQty = receivedQtys[order.order_id];
    const recQty = rawQty !== undefined && rawQty !== '' ? Number(rawQty) : order.agreed_qty_q;
    const notes = disputeNotes[order.order_id] || '';
    if (targetStatus === 'DISPUTED' && !notes.trim()) {
      setError('Please describe the quality or weight issue in the dispute note first.');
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
      setNotice(`Order ${updated.order_id} updated (${updated.status}).`);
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
      setNotice(`Posted buyer requirement ${created.demand_id} for ${created.qty_q}q ${created.crop}.`);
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

  const openConsignments = consignments.filter((c) => c.status !== 'CANCELLED');

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        eyebrow="Commercial Procurement"
        title="Buyer Portal"
        subtitle={`${buyerProfile?.name ?? authSession?.farmer_name ?? buyerOrgId} (${buyerOrgId}) · Direct contract supply from FPO consignments (separate from open APMC mandi arrivals).`}
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              to="/matching"
              className="inline-flex min-h-[40px] items-center rounded-[10px] border border-moss/40 bg-moss-tint px-4 text-sm font-semibold text-moss-dark transition-colors hover:bg-moss hover:text-surface"
            >
              Market Matcher →
            </Link>
            <Button variant="secondary" onClick={() => void loadAll()}>
              Refresh Desk
            </Button>
          </div>
        }
      />

      {/* Quiet Hairline Procurement Summary Strip */}
      <div className="grid grid-cols-2 divide-y divide-border/60 rounded-[16px] border border-border/75 bg-surface shadow-xs lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-4">
          <div className="text-xs font-medium text-ink-muted">Open Consignments</div>
          <div className="mt-1 tabular-nums text-2xl font-extrabold text-moss-dark">{openConsignments.length}</div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-ink-muted">Open Demands</div>
          <div className="mt-1 tabular-nums text-2xl font-extrabold text-ink">
            {demands.filter((d) => d.status === 'OPEN').length}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-ink-muted">Active Orders</div>
          <div className="mt-1 tabular-nums text-2xl font-extrabold text-ochre">
            {orders.filter((o) => o.status !== 'COMPLETED' && o.status !== 'CANCELLED' && o.status !== 'REJECTED').length}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-ink-muted">Completed Deliveries</div>
          <div className="mt-1 tabular-nums text-2xl font-extrabold text-ink">
            {orders.filter((o) => o.status === 'COMPLETED' || o.status === 'PARTIALLY_FULFILLED').length}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-[12px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-[12px] border border-moss/40 bg-moss-tint px-4 py-3 text-sm font-semibold text-moss-dark">
          {notice}
        </div>
      )}

      {/* Available Pooled Consignments */}
      <Card>
        <h2 className="mb-3 border-b border-border/60 pb-2.5 font-heading text-lg font-bold text-ink">
          Available Pooled Consignments ({openConsignments.length})
        </h2>
        {loading ? (
          <SkeletonCard rows={4} />
        ) : openConsignments.length === 0 ? (
          <EmptyState
            title="No pooled consignments available"
            description="Aggregators publish graded consignments here once farmer lots are collected."
          />
        ) : (
          <div className="space-y-3">
            {openConsignments.map((con) => {
              const isOfferOpen = openOfferId === con.consignment_id;
              return (
                <div
                  key={con.consignment_id}
                  className={`rounded-[14px] border p-4 transition-all ${
                    isOfferOpen ? 'border-moss bg-moss-tint/25' : 'border-border/75 bg-bg/50 hover:bg-surface'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <CropVisual crop={con.crop} size="sm" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-heading text-base font-bold text-ink">
                            {friendlyCrop(con.crop)} · {con.total_qty_q} q
                          </span>
                          <span className="text-xs font-medium text-ink-muted">{con.consignment_id}</span>
                          <StatusPill status="GREEN" label={con.status} />
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          Grade {con.grade} · Destination: {friendlyPlace(con.destination_id)} · {con.items.length} farmer lot(s) · {con.target_window}
                        </p>
                      </div>
                    </div>

                    <Button
                      variant={isOfferOpen ? 'secondary' : 'primary'}
                      onClick={() => setOpenOfferId(isOfferOpen ? null : con.consignment_id)}
                    >
                      {isOfferOpen ? 'Close Offer' : 'Place Offer'}
                    </Button>
                  </div>

                  {isOfferOpen && (
                    <div className="mt-3 flex flex-wrap items-end gap-2.5 border-t border-border/60 pt-3">
                      <label className="text-xs font-medium text-ink-muted">
                        Rate (₹/q)
                        <input
                          type="number"
                          min="100"
                          step="50"
                          aria-label={`Rate for ${con.consignment_id}`}
                          value={offerRates[con.consignment_id] ?? '2600'}
                          onChange={(e) =>
                            setOfferRates((p) => ({ ...p, [con.consignment_id]: e.target.value }))
                          }
                          className="mt-1 block h-10 w-28 rounded-[10px] border border-border bg-surface px-2.5 text-sm font-semibold text-ink"
                        />
                      </label>
                      <label className="text-xs font-medium text-ink-muted">
                        Qty (q)
                        <input
                          type="number"
                          min="0.5"
                          step="0.5"
                          max={con.total_qty_q}
                          aria-label={`Quantity for ${con.consignment_id}`}
                          value={offerQtys[con.consignment_id] ?? String(con.total_qty_q)}
                          onChange={(e) =>
                            setOfferQtys((p) => ({ ...p, [con.consignment_id]: e.target.value }))
                          }
                          className="mt-1 block h-10 w-24 rounded-[10px] border border-border bg-surface px-2.5 text-sm font-semibold text-ink"
                        />
                      </label>
                      <label className="min-w-[180px] flex-1 text-xs font-medium text-ink-muted">
                        Delivery Terms (optional)
                        <input
                          type="text"
                          placeholder="e.g. Gate delivery within 24h"
                          value={offerTerms[con.consignment_id] ?? ''}
                          onChange={(e) =>
                            setOfferTerms((p) => ({ ...p, [con.consignment_id]: e.target.value }))
                          }
                          className="mt-1 block h-10 w-full rounded-[10px] border border-border bg-surface px-2.5 text-sm text-ink"
                        />
                      </label>
                      <Button
                        variant="primary"
                        disabled={busyKey === `ord-${con.consignment_id}`}
                        onClick={async () => {
                          await handlePlaceOrder(con);
                          setOpenOfferId(null);
                        }}
                      >
                        Submit Offer
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* My Buyer Orders & Delivery Confirmation */}
      <Card>
        <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
          My Orders &amp; Delivery Receipt ({orders.length})
        </h2>
        {orders.length === 0 ? (
          <EmptyState
            title="No buyer orders yet"
            description="Place an offer on an available consignment above to track delivery and receipt."
          />
        ) : (
          <div className="space-y-3">
            {orders.map((ord) => {
              const isOpen = ord.status !== 'COMPLETED' && ord.status !== 'CANCELLED' && ord.status !== 'REJECTED';
              return (
                <div
                  key={ord.order_id}
                  className="rounded-[14px] border border-border bg-bg p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-base font-bold text-ink">
                          {ord.order_id} · {friendlyCrop(ord.crop)} ({ord.agreed_qty_q} q @ ₹{ord.agreed_rate_inr_q}/q)
                        </span>
                        <StatusPill
                          status={
                            ord.status === 'CANCELLED' || ord.status === 'DISPUTED' || ord.status === 'REJECTED'
                              ? 'RED'
                              : ord.status === 'COMPLETED'
                                ? 'GREEN'
                                : 'AMBER'
                          }
                          label={ord.status}
                        />
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">
                        Consignment: {ord.consignment_id} · Agreed value ₹{(ord.agreed_qty_q * ord.agreed_rate_inr_q).toLocaleString('en-IN')}
                        {ord.received_qty_q != null && ` · Received: ${ord.received_qty_q}q`}
                        {ord.discrepancy_notes && ` · Note: ${ord.discrepancy_notes}`}
                      </p>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                      <label className="text-xs font-semibold text-soil">
                        Received (q):
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          max={ord.agreed_qty_q}
                          value={receivedQtys[ord.order_id] ?? String(ord.agreed_qty_q)}
                          onChange={(e) =>
                            setReceivedQtys((p) => ({ ...p, [ord.order_id]: e.target.value }))
                          }
                          className="ml-1.5 h-9 w-20 rounded-[10px] border border-border bg-surface px-2 text-sm"
                        />
                      </label>
                      <input
                        type="text"
                        placeholder="Quality / shortage note (required if raising dispute)"
                        value={disputeNotes[ord.order_id] ?? ''}
                        onChange={(e) =>
                          setDisputeNotes((p) => ({ ...p, [ord.order_id]: e.target.value }))
                        }
                        className="h-11 min-w-[160px] flex-1 rounded-[10px] border border-border bg-surface px-2.5 text-sm"
                      />
                      <Button
                        variant="primary"
                        disabled={busyKey === `upd-${ord.order_id}`}
                        onClick={() => void handleOrderConfirm(ord, 'COMPLETED')}
                      >
                        Confirm Receipt
                      </Button>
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
                        Raise Quality Dispute
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={busyKey === `upd-${ord.order_id}`}
                        onClick={() => void handleOrderConfirm(ord, 'CANCELLED')}
                      >
                        Cancel Order
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Post & Track Buyer Demand Requirements */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
            Post Produce Requirement
          </h2>
          <form onSubmit={(e) => void handleCreateDemand(e)} className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-soil">Crop</span>
                <select
                  value={demandCrop}
                  onChange={(e) => setDemandCrop(e.target.value as CropType)}
                  className="mt-1 h-10 w-full rounded-[12px] border border-border bg-bg px-3"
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
                  className="mt-1 h-10 w-full rounded-[12px] border border-border bg-bg px-3"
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
                  className="mt-1 h-10 w-full rounded-[12px] border border-border bg-bg px-3"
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
                  className="mt-1 h-10 w-full rounded-[12px] border border-border bg-bg px-3"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-soil">Delivery Location</span>
                <select
                  value={demandDest}
                  onChange={(e) => setDemandDest(e.target.value)}
                  className="mt-1 h-10 w-full rounded-[12px] border border-border bg-bg px-3"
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
                  className="mt-1 h-10 w-full rounded-[12px] border border-border bg-bg px-3"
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
                className="mt-1 h-10 w-full rounded-[12px] border border-border bg-bg px-3"
              />
            </label>

            <Button type="submit" variant="primary" disabled={busyKey === 'create-demand'}>
              Post Demand to Aggregators
            </Button>
          </form>
        </Card>

        <Card className="lg:col-span-7">
          <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
            My Posted Requirements ({demands.length})
          </h2>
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
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-border bg-bg p-3 text-sm"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                      <span>
                        {friendlyCrop(d.crop)} · {d.qty_q} q (Grade {d.grade}) ≤ ₹{d.max_price_inr_q}/q
                      </span>
                      <StatusPill
                        status={d.status === 'OPEN' ? 'GREEN' : d.status === 'CANCELLED' ? 'RED' : 'AMBER'}
                        label={d.status}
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
      <Card>
        <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
          Recent Activity Feed ({activity.length})
        </h2>
        {activity.length === 0 ? (
          <p className="text-sm text-ink-muted">No recent buyer events recorded yet.</p>
        ) : (
          <div className="max-h-56 space-y-2 overflow-y-auto">
            {activity.map((ev) => (
              <div
                key={ev.event_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-border bg-bg px-3 py-2 text-xs"
              >
                <div>
                  <span className="mr-2 rounded-full bg-soil-tint px-2 py-0.5 font-semibold text-soil">
                    {ev.event_type}
                  </span>
                  <span className="text-ink">{ev.details}</span>
                </div>
                <span className="text-ink-muted">{friendlyDateTime(ev.ts)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};

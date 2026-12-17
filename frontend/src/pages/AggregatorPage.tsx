import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, PageHeader, SkeletonCard } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type {
  BuyerOrderRecord,
  CollectionRequestRecord,
  ConsignmentRecord,
  SettlementRecord,
} from '../types/shelfzero';
import { friendlyCrop, friendlyDateTime, friendlyPlace } from '../utils/friendlyNames';

export const AggregatorPage: React.FC = () => {
  const { lots, secondaryBuyers, refreshState, setSelectedLotId } = useShelfZeroState();

  const [collections, setCollections] = useState<CollectionRequestRecord[]>([]);
  const [consignments, setConsignments] = useState<ConsignmentRecord[]>([]);
  const [orders, setOrders] = useState<BuyerOrderRecord[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filters & forms
  const [cropFilter, setCropFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [partialQtys, setPartialQtys] = useState<Record<string, string>>({});

  // Consignment builder
  const [selectedAllocations, setSelectedAllocations] = useState<Record<string, number>>({});
  const [conDest, setConDest] = useState<string>('APMC-PUNE');
  const [conWindow, setConWindow] = useState<string>('Next 24 hours');

  // Buyer order builder
  const [orderConId, setOrderConId] = useState<string>('');
  const [orderBuyerId, setOrderBuyerId] = useState<string>('');
  const [orderRate, setOrderRate] = useState<string>('2400');

  // Settlement builder
  const [settleOrderId, setSettleOrderId] = useState<string>('');
  const [transportFee, setTransportFee] = useState<string>('1200');
  const [storageFee, setStorageFee] = useState<string>('0');
  const [handlingFee, setHandlingFee] = useState<string>('300');
  const [commPct, setCommPct] = useState<string>('4');
  const [payInputs, setPayInputs] = useState<Record<string, { amount: string; ref: string }>>({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [col, con, ord, stl] = await Promise.all([
        shelfZeroApi.listCollectionRequests(),
        shelfZeroApi.listConsignments(),
        shelfZeroApi.listBuyerOrders(),
        shelfZeroApi.listSettlements(),
      ]);
      setCollections(col);
      setConsignments(con);
      setOrders(ord);
      setSettlements(stl);
      if (!orderConId && con[0]) setOrderConId(con[0].consignment_id);
      if (!orderBuyerId && secondaryBuyers[0]) setOrderBuyerId(secondaryBuyers[0].buyer_id);
      if (!settleOrderId && ord[0]) setSettleOrderId(ord[0].order_id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load aggregator workspace');
    } finally {
      setLoading(false);
    }
  }, [orderBuyerId, orderConId, secondaryBuyers, settleOrderId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredCollections = useMemo(
    () =>
      collections.filter((c) => {
        if (cropFilter !== 'all' && c.crop !== cropFilter) return false;
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        return true;
      }),
    [collections, cropFilter, statusFilter],
  );

  // Lots eligible to be grouped into a consignment
  const consolidatableLots = useMemo(
    () =>
      lots.filter(
        (l) =>
          l.status === 'COLLECTION_ACCEPTED' ||
          l.status === 'COLLECTED' ||
          l.status === 'READY_FOR_DISPATCH' ||
          l.status === 'HARVESTED',
      ),
    [lots],
  );

  const handleCollectionAction = async (
    req: CollectionRequestRecord,
    status: string,
  ) => {
    setError(null);
    setNotice(null);
    const partialVal = Number(partialQtys[req.request_id] || req.requested_qty_q);
    const reason = (rejectReasons[req.request_id] || '').trim();
    if (status === 'REJECTED' && !reason) {
      setError('Please enter a reason before rejecting a collection request.');
      return;
    }
    try {
      await shelfZeroApi.updateCollectionRequest(req.request_id, {
        status,
        accepted_qty_q: status === 'PARTIALLY_ACCEPTED' ? partialVal : req.requested_qty_q,
        reason,
      });
      setNotice(`Collection ${req.request_id} updated to ${status}.`);
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update collection request');
    }
  };

  const toggleLotAllocation = (lotId: string, defaultQty: number) => {
    setSelectedAllocations((prev) => {
      const next = { ...prev };
      if (next[lotId] !== undefined) {
        delete next[lotId];
      } else {
        next[lotId] = defaultQty;
      }
      return next;
    });
  };

  const handleCreateConsignment = async () => {
    setError(null);
    setNotice(null);
    const allocations = Object.entries(selectedAllocations)
      .filter(([, q]) => q > 0)
      .map(([lot_id, allocated_qty_q]) => ({ lot_id, allocated_qty_q }));
    if (allocations.length === 0) {
      setError('Select at least one farmer lot to create a consignment.');
      return;
    }
    try {
      const created = await shelfZeroApi.createConsignment({
        allocations,
        destination_id: conDest,
        target_window: conWindow,
      });
      setSelectedAllocations({});
      setOrderConId(created.consignment_id);
      setNotice(`Consignment ${created.consignment_id} created (${created.total_qty_q}q) with original farmer lot IDs preserved.`);
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create consignment');
    }
  };

  const handleCreateBuyerOrder = async () => {
    if (!orderConId || !orderBuyerId) return;
    setError(null);
    setNotice(null);
    try {
      const ord = await shelfZeroApi.createBuyerOrder(orderConId, {
        buyer_id: orderBuyerId,
        agreed_rate_inr_q: Number(orderRate) || 2200,
      });
      setSettleOrderId(ord.order_id);
      setNotice(`Buyer order ${ord.order_id} created for ${ord.buyer_name} at ₹${ord.agreed_rate_inr_q}/q.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create buyer order');
    }
  };

  const handleOrderStatus = async (order: BuyerOrderRecord, status: string) => {
    setError(null);
    setNotice(null);
    try {
      await shelfZeroApi.updateBuyerOrder(order.order_id, {
        status,
        received_qty_q: status === 'COMPLETED' ? order.agreed_qty_q : undefined,
      });
      setNotice(`Order ${order.order_id} marked ${status}.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update order');
    }
  };

  const handleCreateSettlement = async () => {
    const ord = orders.find((o) => o.order_id === settleOrderId);
    if (!ord) {
      setError('Select a buyer order first.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const stl = await shelfZeroApi.createSettlement({
        consignment_id: ord.consignment_id,
        order_id: ord.order_id,
        transport_fee_inr: Number(transportFee) || 0,
        storage_fee_inr: Number(storageFee) || 0,
        handling_fee_inr: Number(handlingFee) || 0,
        aggregator_commission_pct: Number(commPct) || 0,
      });
      setNotice(`Settlement ${stl.settlement_id} calculated (Net ₹${stl.net_distributable_inr.toLocaleString('en-IN')}).`);
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create settlement');
    }
  };

  const handleRecordPayment = async (settlementId: string) => {
    const entry = payInputs[settlementId] ?? { amount: '', ref: '' };
    const amt = Number(entry.amount);
    if (!amt || amt <= 0) {
      setError('Enter a positive payout amount in ₹.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const updated = await shelfZeroApi.recordSettlementPayment(settlementId, {
        amount_inr: amt,
        method: 'Manual / Bank Transfer',
        reference: entry.ref || 'MANUAL-LEDGER',
      });
      setNotice(`Recorded ₹${amt.toLocaleString('en-IN')} payment on ${updated.settlement_id} (${updated.status}).`);
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Payment recording failed');
    }
  };

  const pendingReqCount = collections.filter((c) => c.status === 'REQUESTED').length;
  const acceptedQty = collections
    .filter((c) => c.status === 'ACCEPTED' || c.status === 'PARTIALLY_ACCEPTED' || c.status === 'COLLECTED')
    .reduce((acc, c) => acc + c.accepted_qty_q, 0);

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        eyebrow="FPO & Aggregator Network"
        title="Consignments & Payouts"
        subtitle="Pool graded farmer lots into commercial consignments, lock buyer orders, and settle farmer payouts transparently."
        action={
          <Button variant="secondary" onClick={() => void loadAll()}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </Button>
        }
      />

      {/* Pipeline Navigation Strip */}
      <div className="grid grid-cols-1 divide-y divide-border/60 rounded-[16px] border border-border/75 bg-surface shadow-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Link
          to="/agg/listings"
          className="flex items-center justify-between px-4 py-3.5 transition-colors hover:bg-bg/70"
        >
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">1. Incoming Listings</div>
            <div className="mt-0.5 text-sm font-semibold text-ink">Accept farmer offers</div>
          </div>
          <span className="text-xs font-semibold text-moss">Open →</span>
        </Link>
        <Link
          to="/agg/stock"
          className="flex items-center justify-between px-4 py-3.5 transition-colors hover:bg-bg/70"
        >
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">2. Collected Stock</div>
            <div className="mt-0.5 text-sm font-semibold text-ink">Manage stock &amp; rates</div>
          </div>
          <span className="text-xs font-semibold text-moss">Open →</span>
        </Link>
        <div className="flex items-center justify-between bg-moss-tint/50 px-4 py-3.5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-moss-dark">3. Consignments &amp; Payouts</div>
            <div className="mt-0.5 text-sm font-bold text-ink">Pool lots &amp; settle payouts</div>
          </div>
          <span className="rounded-[8px] bg-moss px-2 py-0.5 text-[11px] font-bold text-surface">Active</span>
        </div>
      </div>

      {loading && collections.length === 0 && consignments.length === 0 && <SkeletonCard rows={5} />}

      {error && (
        <div className="rounded-[12px] border border-brick bg-brick-tint px-4 py-3 text-sm font-medium text-brick">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-[12px] border border-moss/40 bg-moss-tint px-4 py-3 text-sm font-medium text-moss-dark">
          {notice}
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 divide-y divide-border/60 overflow-hidden rounded-[16px] border border-border/75 bg-surface shadow-xs sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-4">
          <div className="text-xs font-medium text-ink-muted">Awaiting Collection Action</div>
          <div className="mt-1 tabular-nums text-2xl font-extrabold text-ochre">{pendingReqCount}</div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-ink-muted">Accepted / Collected Qty</div>
          <div className="mt-1 tabular-nums text-2xl font-extrabold text-moss-dark">{acceptedQty.toFixed(1)}q</div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-ink-muted">Active Consignments</div>
          <div className="mt-1 tabular-nums text-2xl font-extrabold text-ink">{consignments.length}</div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-ink-muted">Settlements Tracked</div>
          <div className="mt-1 tabular-nums text-2xl font-extrabold text-soil">{settlements.length}</div>
        </div>
      </div>

      {/* FEATURE 3A: Collection Requests Inbox */}
      <section className="rounded-[16px] border border-border/75 bg-surface p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
          <h2 className="font-heading text-lg font-bold text-ink">
            1. Farmer Collection Requests ({filteredCollections.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by crop"
              value={cropFilter}
              onChange={(e) => setCropFilter(e.target.value)}
              className="min-h-[40px] rounded-[10px] border border-border bg-bg px-3.5 text-sm text-ink"
            >
              <option value="all">All crops</option>
              <option value="tomato">Tomato</option>
              <option value="onion">Onion</option>
              <option value="potato">Potato</option>
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[40px] rounded-full border border-border bg-bg px-3.5 text-sm text-ink"
            >
              <option value="all">All statuses</option>
              <option value="REQUESTED">Requested</option>
              <option value="ACCEPTED">Accepted</option>
              <option value="PARTIALLY_ACCEPTED">Partially accepted</option>
              <option value="COLLECTED">Collected</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        </div>

        {filteredCollections.length === 0 ? (
          <p className="py-4 text-sm text-ink-muted">
            No collection requests yet. When a farmer confirms a harvest plan, their request appears here automatically.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredCollections.map((req) => (
              <div
                key={req.request_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-bg p-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedLotId(req.lot_id)}
                      className="font-semibold text-moss hover:underline"
                    >
                      {req.lot_id}
                    </button>
                    <span className="font-bold text-ink">{req.farmer_name}</span>
                    <span className="rounded-full bg-soil-tint px-2.5 py-0.5 text-xs font-semibold text-soil">
                      {req.status}
                    </span>
                  </div>
                  <div className="text-sm text-ink-muted">
                    {friendlyCrop(req.crop)} (Grade {req.grade}) · {req.requested_qty_q}q requested · Village:{' '}
                    {friendlyPlace(req.village)} · Dest: {friendlyPlace(req.destination_id)} ·{' '}
                    {friendlyDateTime(req.created_at)}
                  </div>
                  {req.reason && <div className="text-sm text-brick">Note: {req.reason}</div>}
                </div>

                {req.status === 'REQUESTED' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={0.5}
                      max={req.requested_qty_q}
                      step={0.5}
                      placeholder={`${req.requested_qty_q}q`}
                      value={partialQtys[req.request_id] ?? ''}
                      onChange={(e) =>
                        setPartialQtys((p) => ({ ...p, [req.request_id]: e.target.value }))
                      }
                      className="min-h-[40px] w-24 rounded-sm border border-border bg-surface px-2.5 text-sm"
                      title="Accepted quantity (q)"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCollectionAction(req, 'ACCEPTED')}
                      className="min-h-[40px] rounded-full bg-moss px-4 py-1.5 text-sm font-semibold text-surface hover:bg-moss-dark"
                    >
                      Accept Full
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCollectionAction(req, 'PARTIALLY_ACCEPTED')}
                      className="min-h-[40px] rounded-full border border-moss bg-surface px-3.5 py-1.5 text-sm font-semibold text-moss hover:bg-moss-tint"
                    >
                      Accept Partial
                    </button>
                    <input
                      type="text"
                      placeholder="Reject reason"
                      value={rejectReasons[req.request_id] ?? ''}
                      onChange={(e) =>
                        setRejectReasons((p) => ({ ...p, [req.request_id]: e.target.value }))
                      }
                      className="min-h-[40px] w-36 rounded-sm border border-border bg-surface px-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCollectionAction(req, 'REJECTED')}
                      className="min-h-[40px] rounded-full border border-brick bg-brick-tint px-3.5 py-1.5 text-sm font-semibold text-brick"
                    >
                      Reject
                    </button>
                  </div>
                )}

                {(req.status === 'ACCEPTED' || req.status === 'PARTIALLY_ACCEPTED') && (
                  <button
                    type="button"
                    onClick={() => void handleCollectionAction(req, 'COLLECTED')}
                    className="min-h-[40px] rounded-full bg-moss px-4 py-1.5 text-sm font-semibold text-surface hover:bg-moss-dark"
                  >
                    Mark Collected ({req.accepted_qty_q}q)
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* FEATURE 3B: Lot Consolidation into Consignments */}
      <section className="rounded-sm border border-border bg-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <h2 className="font-heading text-lg font-semibold text-soil">
              2. Consolidate Compatible Lots into a Consignment
            </h2>
            <p className="text-sm text-ink-muted">
              Original farmer Crop IDs remain intact inside the consignment manifest.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={conDest}
              onChange={(e) => setConDest(e.target.value)}
              className="min-h-[42px] rounded-full border border-border bg-bg px-4 text-sm text-ink"
            >
              <option value="APMC-PUNE">Pune Gultekdi Mandi</option>
              <option value="APMC-MUM">Mumbai Vashi Mandi</option>
              <option value="APMC-NSK">Nashik Mandi</option>
              <option value="APMC-LSG">Lasalgaon Mandi</option>
            </select>
            <input
              type="text"
              value={conWindow}
              onChange={(e) => setConWindow(e.target.value)}
              className="min-h-[42px] rounded-sm border border-border bg-bg px-3 text-sm text-ink"
              placeholder="Delivery window"
            />
            <button
              type="button"
              onClick={() => void handleCreateConsignment()}
              className="min-h-[42px] rounded-full bg-moss px-5 py-2 text-sm font-semibold text-surface hover:bg-moss-dark"
            >
              Create Consignment ({Object.keys(selectedAllocations).length} selected)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
          {consolidatableLots.map((lot) => {
            const checked = selectedAllocations[lot.lot_id] !== undefined;
            return (
              <button
                key={lot.lot_id}
                type="button"
                aria-pressed={checked}
                onClick={() => toggleLotAllocation(lot.lot_id, lot.quantity_q)}
                className={`cursor-pointer rounded-sm border p-3.5 text-left text-sm transition-colors ${
                  checked ? 'border-moss bg-moss-tint' : 'border-border bg-bg hover:border-soil'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-bold text-ink">
                  <span>{lot.farmer_name}</span>
                  <span className="tabular-nums text-moss">{lot.quantity_q}q</span>
                </div>
                <div className="mt-1 text-ink-muted">
                  {lot.lot_id} · {friendlyCrop(lot.crop)} (Grade {lot.grade}) · {lot.rsl_hours.toFixed(0)}h fresh
                </div>
              </button>
            );
          })}
        </div>

        {consignments.length > 0 && (
          <div className="mt-5 space-y-3 border-t border-border pt-4">
            <h3 className="text-base font-semibold text-soil">Active Consignments &amp; Manifests</h3>
            {consignments.map((con) => (
              <div key={con.consignment_id} className="rounded-sm border border-border bg-bg p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-ink">
                    {con.consignment_id} · {friendlyCrop(con.crop)} ({con.total_qty_q}q) →{' '}
                    {friendlyPlace(con.destination_id)}
                  </div>
                  <span className="rounded-full bg-soil-tint px-3 py-0.5 text-xs font-semibold text-soil">
                    {con.status}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  {con.items.map((it) => (
                    <span
                      key={it.item_id}
                      className="rounded-sm border border-border bg-surface px-2.5 py-1 text-ink"
                    >
                      {it.farmer_name} ({it.lot_id}): <strong>{it.allocated_qty_q}q</strong>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* FEATURE 4: Bulk Buyer Matching & Farmer-Wise Settlement */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-sm border border-border bg-surface p-5">
          <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
            3. Bulk Buyer Orders
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              value={orderConId}
              onChange={(e) => setOrderConId(e.target.value)}
              className="min-h-[42px] rounded-sm border border-border bg-bg px-3 text-sm"
            >
              <option value="">Select consignment</option>
              {consignments.map((c) => (
                <option key={c.consignment_id} value={c.consignment_id}>
                  {c.consignment_id} ({c.crop} {c.total_qty_q}q)
                </option>
              ))}
            </select>
            <select
              value={orderBuyerId}
              onChange={(e) => setOrderBuyerId(e.target.value)}
              className="min-h-[42px] rounded-sm border border-border bg-bg px-3 text-sm"
            >
              <option value="">Select buyer</option>
              {secondaryBuyers.map((b) => (
                <option key={b.buyer_id} value={b.buyer_id}>
                  {b.name}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                value={orderRate}
                onChange={(e) => setOrderRate(e.target.value)}
                className="min-h-[42px] w-24 rounded-sm border border-border bg-bg px-2.5 text-sm"
                placeholder="₹/q"
              />
              <button
                type="button"
                onClick={() => void handleCreateBuyerOrder()}
                className="min-h-[42px] flex-1 rounded-full bg-moss px-3 text-sm font-semibold text-surface hover:bg-moss-dark"
              >
                Send Offer
              </button>
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {orders.map((ord) => (
              <div key={ord.order_id} className="rounded-sm border border-border bg-bg p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-ink">
                  <span>
                    {ord.order_id} · {ord.buyer_name}
                  </span>
                  <span className="text-moss">
                    {ord.agreed_qty_q}q @ ₹{ord.agreed_rate_inr_q}/q
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-ink-muted">
                  <span>
                    Consignment {ord.consignment_id} · Status: <strong>{ord.status}</strong>
                  </span>
                  <div className="flex gap-2">
                    {ord.status === 'OFFER_PENDING' && (
                      <button
                        type="button"
                        onClick={() => void handleOrderStatus(ord, 'ACCEPTED')}
                        className="rounded-full bg-moss px-3 py-1 text-xs font-semibold text-surface"
                      >
                        Record Buyer Accepted
                      </button>
                    )}
                    {ord.status === 'ACCEPTED' && (
                      <button
                        type="button"
                        onClick={() => void handleOrderStatus(ord, 'COMPLETED')}
                        className="rounded-full border border-moss bg-surface px-3 py-1 text-xs font-semibold text-moss"
                      >
                        Record Delivered &amp; Received
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-sm border border-border bg-surface p-5">
          <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
            4. Farmer-Wise Settlement Ledger
          </h2>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <select
              value={settleOrderId}
              onChange={(e) => setSettleOrderId(e.target.value)}
              className="col-span-2 min-h-[42px] rounded-sm border border-border bg-bg px-3 text-sm sm:col-span-3"
            >
              <option value="">Select buyer order to settle</option>
              {orders.map((o) => (
                <option key={o.order_id} value={o.order_id}>
                  {o.order_id} — {o.buyer_name} ({o.agreed_qty_q}q @ ₹{o.agreed_rate_inr_q}/q)
                </option>
              ))}
            </select>
            <label className="text-xs text-ink-muted">
              Transport ₹
              <input
                type="number"
                value={transportFee}
                onChange={(e) => setTransportFee(e.target.value)}
                className="mt-1 w-full rounded-sm border border-border bg-bg px-2.5 py-1.5 text-sm text-ink"
              />
            </label>
            <label className="text-xs text-ink-muted">
              Storage ₹
              <input
                type="number"
                value={storageFee}
                onChange={(e) => setStorageFee(e.target.value)}
                className="mt-1 w-full rounded-sm border border-border bg-bg px-2.5 py-1.5 text-sm text-ink"
              />
            </label>
            <label className="text-xs text-ink-muted">
              Handling ₹ / Comm %
              <div className="mt-1 flex gap-1">
                <input
                  type="number"
                  value={handlingFee}
                  onChange={(e) => setHandlingFee(e.target.value)}
                  className="w-1/2 rounded-sm border border-border bg-bg px-2 py-1.5 text-sm text-ink"
                />
                <input
                  type="number"
                  value={commPct}
                  onChange={(e) => setCommPct(e.target.value)}
                  className="w-1/2 rounded-sm border border-border bg-bg px-2 py-1.5 text-sm text-ink"
                />
              </div>
            </label>
          </div>
          <button
            type="button"
            onClick={() => void handleCreateSettlement()}
            className="mt-3 min-h-[42px] w-full rounded-full bg-moss px-4 py-2 text-sm font-semibold text-surface hover:bg-moss-dark"
          >
            Calculate Transparent Settlement
          </button>

          <div className="mt-4 space-y-3">
            {settlements.map((s) => (
              <div key={s.settlement_id} className="rounded-sm border border-border bg-bg p-3.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-ink">
                  <span>
                    {s.settlement_id} · {s.buyer_name}
                  </span>
                  <span className="rounded-full bg-moss-tint px-2.5 py-0.5 text-xs font-semibold text-moss">
                    {s.status}
                  </span>
                </div>
                <div className="mt-1 tabular-nums text-xs text-ink-muted">
                  Gross ₹{s.gross_amount_inr.toLocaleString('en-IN')} · Transport ₹{s.transport_fee_inr} · Storage ₹
                  {s.storage_fee_inr} · Handling ₹{s.handling_fee_inr} · Aggregator Fee ₹{s.aggregator_commission_inr}
                </div>
                <div className="mt-1.5 flex justify-between font-semibold text-ink">
                  <span>Net to Farmers: ₹{s.net_distributable_inr.toLocaleString('en-IN')}</span>
                  <span className="text-moss">Paid: ₹{s.paid_amount_inr.toLocaleString('en-IN')}</span>
                </div>
                <div className="mt-2 space-y-1 border-t border-border pt-2">
                  {s.farmer_shares.map((sh) => (
                    <div key={sh.share_id} className="flex justify-between text-xs">
                      <span>
                        {sh.farmer_name} ({sh.lot_id}, {sh.qty_q}q)
                      </span>
                      <span className="tabular-nums font-semibold">
                        Due ₹{sh.net_due_inr.toLocaleString('en-IN')} · Paid ₹{sh.paid_inr.toLocaleString('en-IN')} (
                        {sh.status})
                      </span>
                    </div>
                  ))}
                </div>
                {s.status !== 'PAID' && (
                  <div className="mt-3 flex gap-2">
                    <input
                      type="number"
                      placeholder="Amount ₹"
                      value={payInputs[s.settlement_id]?.amount ?? ''}
                      onChange={(e) =>
                        setPayInputs((p) => ({
                          ...p,
                          [s.settlement_id]: { amount: e.target.value, ref: p[s.settlement_id]?.ref ?? '' },
                        }))
                      }
                      className="min-h-[38px] w-28 rounded-sm border border-border bg-surface px-2.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Ref (UTR/Manual)"
                      value={payInputs[s.settlement_id]?.ref ?? ''}
                      onChange={(e) =>
                        setPayInputs((p) => ({
                          ...p,
                          [s.settlement_id]: { amount: p[s.settlement_id]?.amount ?? '', ref: e.target.value },
                        }))
                      }
                      className="min-h-[38px] flex-1 rounded-sm border border-border bg-surface px-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRecordPayment(s.settlement_id)}
                      className="min-h-[38px] rounded-full bg-moss px-4 text-xs font-semibold text-surface"
                    >
                      Record Payout
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};


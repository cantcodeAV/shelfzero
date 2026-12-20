import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  CropVisual,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Select,
  StatusPill,
  Tabs,
  ToastBanner,
} from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type {
  BuyerOrderRecord,
  CollectionRequestRecord,
  ConsignmentRecord,
  SettlementRecord,
} from '../types/shelfzero';
import { friendlyCrop, friendlyDateTime, friendlyPlace, friendlyStatus } from '../utils/friendlyNames';

type AggTab = 'all' | 'collections' | 'consolidate' | 'orders' | 'settlements';

export const AggregatorPage: React.FC = () => {
  const { lots, secondaryBuyers, refreshState } = useShelfZeroState();

  const [collections, setCollections] = useState<CollectionRequestRecord[]>([]);
  const [consignments, setConsignments] = useState<ConsignmentRecord[]>([]);
  const [orders, setOrders] = useState<BuyerOrderRecord[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AggTab>('all');

  // Collection filters & per-row progressive disclosure
  const [cropFilter, setCropFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [expandedReqId, setExpandedReqId] = useState<string | null>(null);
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
      setError(e instanceof Error ? e.message : 'Could not load this page. Try again.');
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

  // Check if mixed crops are currently selected so FPO sees clear biological/buyer guidance
  const selectedLotObjects = useMemo(
    () => consolidatableLots.filter((l) => selectedAllocations[l.lot_id] !== undefined),
    [consolidatableLots, selectedAllocations],
  );
  const selectedCrops = useMemo(
    () => Array.from(new Set(selectedLotObjects.map((l) => l.crop))),
    [selectedLotObjects],
  );
  const mixedCropWarning = selectedCrops.length > 1;
  const totalSelectedQty = useMemo(
    () => Object.values(selectedAllocations).reduce((acc, q) => acc + (Number(q) || 0), 0),
    [selectedAllocations],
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
      setError('Write a short reason first, so the farmer knows why.');
      return;
    }
    if (status === 'PARTIALLY_ACCEPTED' && (Number.isNaN(partialVal) || partialVal <= 0 || partialVal > req.requested_qty_q)) {
      setError(`Write a weight between 0.5 and ${req.requested_qty_q} quintal.`);
      return;
    }
    try {
      await shelfZeroApi.updateCollectionRequest(req.request_id, {
        status,
        accepted_qty_q: status === 'PARTIALLY_ACCEPTED' ? partialVal : req.requested_qty_q,
        reason,
      });
      setExpandedReqId(null);
      setNotice(`Saved. Now: ${friendlyStatus(status)}.`);
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work. Try again.');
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
    if (mixedCropWarning) {
      setError(`One load can hold only one kind of crop. You picked: ${selectedCrops.map(friendlyCrop).join(', ')}.`);
      return;
    }
    const allocations = Object.entries(selectedAllocations)
      .filter(([, q]) => q > 0)
      .map(([lot_id, allocated_qty_q]) => ({ lot_id, allocated_qty_q }));
    if (allocations.length === 0) {
      setError('Choose at least one crop for the load.');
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
      setNotice(`Load ready: ${created.total_qty_q} quintal. Each farmer's share is kept separate.`);
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not make the load. Try again.');
    }
  };

  const handleCreateBuyerOrder = async () => {
    if (!orderConId || !orderBuyerId) {
      setError('Choose a load and a buyer first.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const ord = await shelfZeroApi.createBuyerOrder(orderConId, {
        buyer_id: orderBuyerId,
        agreed_rate_inr_q: Number(orderRate) || 2200,
      });
      setSettleOrderId(ord.order_id);
      setNotice(`Offer sent to ${ord.buyer_name} at ₹${ord.agreed_rate_inr_q.toLocaleString('en-IN')} per quintal.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the offer. Try again.');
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
      setNotice(`Saved. The order is now: ${friendlyStatus(status)}.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change the order. Try again.');
    }
  };

  const handleCreateSettlement = async () => {
    const ord = orders.find((o) => o.order_id === settleOrderId);
    if (!ord) {
      setError('Choose an order first.');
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
      setNotice(`Worked out. ₹${stl.net_distributable_inr.toLocaleString('en-IN')} goes to the farmers.`);
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not work out the payment. Try again.');
    }
  };

  const handleRecordPayment = async (settlementId: string) => {
    const entry = payInputs[settlementId] ?? { amount: '', ref: '' };
    const amt = Number(entry.amount);
    if (!amt || amt <= 0) {
      setError('Write the amount you paid.');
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
      setNotice(`₹${amt.toLocaleString('en-IN')} noted as paid. Now: ${friendlyStatus(updated.status)}.`);
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the payment. Try again.');
    }
  };

  const pendingReqCount = collections.filter((c) => c.status === 'REQUESTED').length;
  const acceptedQty = collections
    .filter((c) => c.status === 'ACCEPTED' || c.status === 'PARTIALLY_ACCEPTED' || c.status === 'COLLECTED')
    .reduce((acc, c) => acc + c.accepted_qty_q, 0);

  return (
    <div className="sz-shell">
      <PageHeader
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              to="/agg/listings"
              className="inline-flex min-h-[42px] items-center rounded-sm border border-border bg-surface px-4 text-sm font-semibold text-ink hover:bg-bg"
            >
              Crops offered to you
            </Link>
            <Link
              to="/agg/stock"
              className="inline-flex min-h-[42px] items-center rounded-sm border border-border bg-surface px-4 text-sm font-semibold text-ink hover:bg-bg"
            >
              My stock
            </Link>
            <Button variant="secondary" onClick={() => void loadAll()}>
              {loading ? 'Loading...' : 'Refresh'}
            </Button>
          </div>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadAll()} />}
      {notice && (
        <ToastBanner
          tone="success"
          message={notice}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Hairline FPO Consignment Telemetry */}
      <div className="flex items-center gap-2.5 rounded-md border border-moss/25 bg-moss-tint/45 px-4 py-2.5 text-xs text-ink">
        <span className="font-bold text-moss-dark">The farmer decides.</span>
        <span className="text-ink-muted">
          Each farmer&apos;s crop, share and money is kept separate. No crop is moved or donated until the farmer says yes.
        </span>
      </div>

      <div className="grid grid-cols-2 divide-x divide-y divide-border/70 overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75 sm:grid-cols-4 sm:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">To pick up</div>
          <div className={`mt-1 sz-num text-2xl font-extrabold ${pendingReqCount > 0 ? 'text-ochre' : 'text-ink'}`}>{pendingReqCount}</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">Picked up</div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-moss-dark">{acceptedQty} q</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">Loads made</div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-ink">{consignments.length}</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">Payments</div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-ink">{settlements.length}</div>
        </div>
      </div>

      {/* Stage Filter Tabs */}
      <Tabs
        variant="segmented"
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as AggTab)}
        ariaLabel="Your four steps"
        items={[
          { id: 'all', label: 'All steps' },
          { id: 'collections', label: '1. Pick up', badge: collections.length },
          { id: 'consolidate', label: '2. Make a load', badge: consolidatableLots.length },
          { id: 'orders', label: '3. Sell to a buyer', badge: orders.length },
          { id: 'settlements', label: '4. Pay farmers', badge: settlements.length },
        ]}
      />

      {/* 1. Farmer Collection Requests */}
      {(activeTab === 'all' || activeTab === 'collections') && (
        <Card
          title={`1. Pick up from farmers (${filteredCollections.length})`}
          subtitle="Take the full weight, take a part of it, or say no with a reason."
          action={
            <div className="flex flex-wrap gap-2">
              <Select
                aria-label="Show one crop"
                value={cropFilter}
                onChange={(e) => setCropFilter(e.target.value)}
                wrapperClassName="w-36"
                options={[
                  { value: 'all', label: 'All crops' },
                  { value: 'tomato', label: 'Tomato' },
                  { value: 'onion', label: 'Onion' },
                  { value: 'potato', label: 'Potato' },
                ]}
              />
              <Select
                aria-label="Show one stage"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                wrapperClassName="w-40"
                options={[
                  { value: 'all', label: 'All stages' },
                  { value: 'REQUESTED', label: 'Requested' },
                  { value: 'ACCEPTED', label: 'Accepted' },
                  { value: 'COLLECTED', label: 'Collected' },
                  { value: 'REJECTED', label: 'Said no' },
                ]}
              />
            </div>
          }
        >
          {filteredCollections.length === 0 ? (
            <EmptyState
              title="No requests here"
              description="When a farmer asks you to sell a crop, it comes here."
            />
          ) : (
            <div className="space-y-3">
              {filteredCollections.map((req) => {
                const isExpanded = expandedReqId === req.request_id;
                return (
                  <div
                    key={req.request_id}
                    className="rounded-md border border-border/80 bg-bg/50 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <CropVisual crop={req.crop} size="sm" />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-heading text-base font-bold text-ink">
                              {req.farmer_name} · {friendlyCrop(req.crop)} ({req.requested_qty_q} q)
                            </span>
                            <StatusPill
                              status={
                                req.status === 'COLLECTED' || req.status === 'ACCEPTED'
                                  ? 'GREEN'
                                  : req.status === 'REJECTED'
                                    ? 'RED'
                                    : 'AMBER'
                              }
                              label={friendlyStatus(req.status)}
                            />
                          </div>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            <span className="font-mono">{req.lot_id}</span> · Quality {req.grade} ·{' '}
                            {req.village || 'Nashik'} → {friendlyPlace(req.destination_id)} ·{' '}
                            {friendlyDateTime(req.created_at)}
                          </p>
                        </div>
                      </div>

                      {req.status === 'REQUESTED' && (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="primary"
                            onClick={() => void handleCollectionAction(req, 'ACCEPTED')}
                          >
                            Take all ({req.requested_qty_q}q)
                          </Button>
                          <Button
                            variant="secondary"
                            onClick={() =>
                              setExpandedReqId((prev) =>
                                prev === req.request_id ? null : req.request_id,
                              )
                            }
                          >
                            {isExpanded ? 'Close' : 'Take less, or say no'}
                          </Button>
                        </div>
                      )}

                      {(req.status === 'ACCEPTED' || req.status === 'PARTIALLY_ACCEPTED') && (
                        <Button
                          variant="primary"
                          onClick={() => void handleCollectionAction(req, 'COLLECTED')}
                        >
                          I picked it up ({req.accepted_qty_q}q)
                        </Button>
                      )}
                    </div>

                    {isExpanded && req.status === 'REQUESTED' && (
                      <div className="mt-3.5 grid grid-cols-1 gap-3 border-t border-border/70 pt-3 sm:grid-cols-12 sm:items-end">
                        <label className="block sm:col-span-3">
                          <span className="text-xs font-semibold text-ink-muted">Weight you will take (quintal)</span>
                          <input
                            type="number"
                            min="0.5"
                            step="0.5"
                            max={req.requested_qty_q}
                            value={partialQtys[req.request_id] ?? String(req.requested_qty_q)}
                            onChange={(e) =>
                              setPartialQtys((p) => ({ ...p, [req.request_id]: e.target.value }))
                            }
                            className="mt-1 min-h-[40px] w-full rounded-sm border border-border bg-surface px-3 text-sm text-ink"
                          />
                        </label>
                        <label className="block sm:col-span-5">
                          <span className="text-xs font-semibold text-ink-muted">Reason</span>
                          <input
                            type="text"
                            placeholder="For example, the truck is full"
                            value={rejectReasons[req.request_id] ?? ''}
                            onChange={(e) =>
                              setRejectReasons((p) => ({ ...p, [req.request_id]: e.target.value }))
                            }
                            className="mt-1 min-h-[40px] w-full rounded-sm border border-border bg-surface px-3 text-sm text-ink"
                          />
                        </label>
                        <div className="flex flex-wrap gap-2 sm:col-span-4 sm:justify-end">
                          <Button
                            variant="secondary"
                            onClick={() => void handleCollectionAction(req, 'PARTIALLY_ACCEPTED')}
                          >
                            Take this much
                          </Button>
                          <Button
                            variant="danger"
                            onClick={() => void handleCollectionAction(req, 'REJECTED')}
                          >
                            Say no
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* 2. Lot Consolidation into Commercial Consignments */}
      {(activeTab === 'all' || activeTab === 'consolidate') && (
        <Card
          title="2. Put crops together in one load"
          subtitle="Choose crops of one kind and the weight from each. Every farmer's share stays separate."
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {consolidatableLots.map((lot) => {
                const checked = selectedAllocations[lot.lot_id] !== undefined;
                return (
                  <div
                    key={lot.lot_id}
                    className={`rounded-md border p-4 transition-all ${
                      checked
                        ? 'border-moss bg-moss-tint/60 shadow-xs'
                        : 'border-border/80 bg-bg/50 hover:border-moss/50'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={checked}
                      onClick={() => toggleLotAllocation(lot.lot_id, lot.quantity_q)}
                      className="flex w-full items-start justify-between gap-2 text-left"
                    >
                      <div className="flex items-center gap-2.5">
                        <CropVisual crop={lot.crop} size="sm" />
                        <div>
                          <div className="text-sm font-bold text-ink">{lot.farmer_name}</div>
                          <div className="text-xs text-ink-muted">
                            <span className="font-mono">{lot.lot_id}</span> · Quality {lot.grade}
                          </div>
                        </div>
                      </div>
                      <span className="rounded-full bg-surface px-2.5 py-1 text-xs font-bold text-moss-dark tabular-nums">
                        {lot.quantity_q} q
                      </span>
                    </button>

                    <div className="mt-2.5 flex items-center justify-between text-xs text-ink-muted">
                      <span>{friendlyCrop(lot.crop)} • {Math.round(lot.rsl_hours)} hours fresh</span>
                      {checked && (
                        <label
                          className="flex items-center gap-1.5 font-semibold text-moss-dark"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span>Take (quintal):</span>
                          <input
                            type="number"
                            min="0.5"
                            step="0.5"
                            max={lot.quantity_q}
                            value={selectedAllocations[lot.lot_id]}
                            onChange={(e) =>
                              setSelectedAllocations((prev) => ({
                                ...prev,
                                [lot.lot_id]: Number(e.target.value) || 0,
                              }))
                            }
                            className="h-7 w-16 rounded-xs border border-moss/40 bg-surface px-2 text-right text-xs font-bold text-ink"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {mixedCropWarning && (
              <div className="rounded-md border border-ochre bg-ochre-tint/50 px-4 py-2.5 text-xs font-semibold text-soil">
                You picked different crops ({selectedCrops.map(friendlyCrop).join(' + ')}). Use one kind in a load. Some crops spoil others.
              </div>
            )}

            <div className="flex flex-wrap items-end justify-between gap-3 rounded-md border border-border/75 bg-bg/60 p-4">
              <div className="flex flex-wrap gap-3">
                <Select
                  label="Where it goes"
                  value={conDest}
                  onChange={(e) => setConDest(e.target.value)}
                  wrapperClassName="w-56"
                  options={[
                    { value: 'APMC-PUNE', label: 'Pune Gultekdi Mandi' },
                    { value: 'APMC-MUM', label: 'Mumbai Vashi Mandi' },
                    { value: 'APMC-NSK', label: 'Nashik Mandi' },
                    { value: 'APMC-LSG', label: 'Lasalgaon Mandi' },
                  ]}
                />
                <Input
                  label="When it leaves"
                  type="text"
                  value={conWindow}
                  onChange={(e) => setConWindow(e.target.value)}
                  wrapperClassName="w-48"
                />
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold text-ink tabular-nums">
                  Total: {totalSelectedQty.toFixed(1)} q
                </span>
                <Button
                  variant="primary"
                  disabled={selectedLotObjects.length === 0 || mixedCropWarning}
                  onClick={() => void handleCreateConsignment()}
                >
                  Make this load ({selectedLotObjects.length} chosen)
                </Button>
              </div>
            </div>

            {consignments.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <h3 className="font-heading text-base font-bold text-ink">
                  Loads you made
                </h3>
                {consignments.map((con) => (
                  <div key={con.consignment_id} className="rounded-md border border-border/80 bg-bg/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-ink">
                        <span className="font-mono">{con.consignment_id}</span> · {friendlyCrop(con.crop)} ({con.total_qty_q} q) →{' '}
                        {friendlyPlace(con.destination_id)}
                      </div>
                      <StatusPill
                        status={con.status === 'OPEN' || con.status === 'CONSOLIDATED' ? 'GREEN' : 'AMBER'}
                        label={friendlyStatus(con.status)}
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                      {con.items.map((it) => (
                        <span
                          key={it.item_id}
                          className="rounded-sm border border-border bg-surface px-2.5 py-1 text-ink"
                        >
                          {it.farmer_name} (<span className="font-mono">{it.lot_id}</span>): <strong>{it.allocated_qty_q} q</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      )}

      {/* 3 & 4. Bulk Buyer Offers + Per-Farmer Settlement Ledger */}
      {(activeTab === 'all' || activeTab === 'orders' || activeTab === 'settlements') && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {(activeTab === 'all' || activeTab === 'orders') && (
            <Card title="3. Offer the load to a buyer">
              <div className="space-y-3 rounded-md border border-border/75 bg-bg/50 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Select
                    label="Load"
                    aria-label="Choose a load"
                    value={orderConId}
                    onChange={(e) => setOrderConId(e.target.value)}
                    options={[
                      { value: '', label: 'Choose a load' },
                      ...consignments.map((c) => ({
                        value: c.consignment_id,
                        label: `${c.consignment_id} (${friendlyCrop(c.crop)} ${c.total_qty_q}q)`,
                      })),
                    ]}
                  />
                  <Select
                    label="Buyer"
                    aria-label="Choose a buyer"
                    value={orderBuyerId}
                    onChange={(e) => setOrderBuyerId(e.target.value)}
                    options={[
                      { value: '', label: 'Choose a buyer' },
                      ...secondaryBuyers.map((b) => ({
                        value: b.buyer_id,
                        label: b.name,
                      })),
                    ]}
                  />
                  <Input
                    type="number"
                    min="1"
                    label="Price per quintal (₹)"
                    aria-label="Price per quintal in rupees"
                    value={orderRate}
                    onChange={(e) => setOrderRate(e.target.value)}
                    placeholder="e.g. 2400"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                  <div className="text-xs text-ink-muted">
                    {(() => {
                      const selCon = consignments.find((c) => c.consignment_id === orderConId);
                      const rateNum = Number(orderRate);
                      if (!selCon) {
                        return 'Choose a load and write a price to see the total.';
                      }
                      const remQ = selCon.remaining_qty_q ?? selCon.total_qty_q;
                      if (remQ <= 0) {
                        return 'This load is already fully sold.';
                      }
                      if (!rateNum || rateNum <= 0) {
                        return `${remQ} quintal left. Write a price to see the total.`;
                      }
                      return `${remQ} quintal at ₹${rateNum.toLocaleString('en-IN')} each is about ₹${Math.round(remQ * rateNum).toLocaleString('en-IN')}`;
                    })()}
                  </div>
                  <Button
                    variant="primary"
                    disabled={
                      !orderConId ||
                      !orderBuyerId ||
                      Number(orderRate) <= 0 ||
                      (() => {
                        const selCon = consignments.find((c) => c.consignment_id === orderConId);
                        return selCon ? (selCon.remaining_qty_q ?? selCon.total_qty_q) <= 0 : false;
                      })()
                    }
                    onClick={() => void handleCreateBuyerOrder()}
                  >
                    Send the offer
                  </Button>
                </div>
              </div>

              <div className="mt-4 space-y-2.5">
                {orders.map((ord) => (
                  <div key={ord.order_id} className="rounded-md border border-border/80 bg-bg/50 p-3.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-ink">
                      <span>{ord.buyer_name}</span>
                      <span className="text-moss tabular-nums">
                        {ord.agreed_qty_q} q @ ₹{ord.agreed_rate_inr_q.toLocaleString('en-IN')}/q
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                      <span>
                        <span className="font-mono">{ord.order_id}</span> · {ord.consignment_id} ·{' '}
                        <StatusPill
                          status={ord.status === 'COMPLETED' ? 'GREEN' : 'AMBER'}
                          label={friendlyStatus(ord.status)}
                        />
                      </span>
                      <div className="flex gap-2">
                        {ord.status === 'OFFER_PENDING' && (
                          <Button variant="primary" onClick={() => void handleOrderStatus(ord, 'ACCEPTED')}>
                            Buyer said yes
                          </Button>
                        )}
                        {ord.status === 'ACCEPTED' && (
                          <Button variant="secondary" onClick={() => void handleOrderStatus(ord, 'COMPLETED')}>
                            It was delivered
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {(activeTab === 'all' || activeTab === 'settlements') && (
            <Card title="4. Pay each farmer">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <select
                  aria-label="Choose an order"
                  value={settleOrderId}
                  onChange={(e) => setSettleOrderId(e.target.value)}
                  className="col-span-2 min-h-[42px] rounded-sm border border-border bg-bg px-3 text-sm sm:col-span-3"
                >
                  <option value="">Choose an order</option>
                  {orders.map((o) => (
                    <option key={o.order_id} value={o.order_id}>
                      {o.order_id} — {o.buyer_name} ({o.agreed_qty_q}q @ ₹{o.agreed_rate_inr_q}/q)
                    </option>
                  ))}
                </select>
                <label className="text-xs font-semibold text-ink-muted">
                  Truck cost (₹)
                  <input
                    type="number"
                    value={transportFee}
                    onChange={(e) => setTransportFee(e.target.value)}
                    className="mt-1 min-h-[38px] w-full rounded-sm border border-border bg-bg px-2.5 text-sm text-ink"
                  />
                </label>
                <label className="text-xs font-semibold text-ink-muted">
                  Storage cost (₹)
                  <input
                    type="number"
                    value={storageFee}
                    onChange={(e) => setStorageFee(e.target.value)}
                    className="mt-1 min-h-[38px] w-full rounded-sm border border-border bg-bg px-2.5 text-sm text-ink"
                  />
                </label>
                <label className="text-xs font-semibold text-ink-muted">
                  Labour ₹ and fee %
                  <div className="mt-1 flex gap-1.5">
                    <input
                      type="number"
                      value={handlingFee}
                      onChange={(e) => setHandlingFee(e.target.value)}
                      className="min-h-[38px] w-1/2 rounded-sm border border-border bg-bg px-2 text-sm text-ink"
                    />
                    <input
                      type="number"
                      value={commPct}
                      onChange={(e) => setCommPct(e.target.value)}
                      className="min-h-[38px] w-1/2 rounded-sm border border-border bg-bg px-2 text-sm text-ink"
                    />
                  </div>
                </label>
              </div>
              <Button variant="primary" fullWidth className="mt-3" onClick={() => void handleCreateSettlement()}>
                Work out each farmer&apos;s share
              </Button>

              <div className="mt-4 space-y-3">
                {settlements.map((s) => (
                  <div key={s.settlement_id} className="rounded-md border border-border/80 bg-bg/50 p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-ink">
                      <span>{s.buyer_name}</span>
                      <StatusPill
                        status={s.status === 'PAID' ? 'GREEN' : 'AMBER'}
                        label={friendlyStatus(s.status)}
                      />
                    </div>
                    <div className="mt-1 tabular-nums text-xs text-ink-muted">
                      Total sale ₹{s.gross_amount_inr.toLocaleString('en-IN')} · Truck ₹{s.transport_fee_inr} · Storage ₹
                      {s.storage_fee_inr} · Labour ₹{s.handling_fee_inr} · Company fee ₹{s.aggregator_commission_inr}
                    </div>
                    <div className="mt-2 flex justify-between font-bold text-ink">
                      <span>For farmers: ₹{s.net_distributable_inr.toLocaleString('en-IN')}</span>
                      <span className="text-moss">Paid: ₹{s.paid_amount_inr.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="mt-2.5 space-y-1 border-t border-border/70 pt-2">
                      {s.farmer_shares.map((sh) => (
                        <div key={sh.share_id} className="flex justify-between text-xs">
                          <span>
                            {sh.farmer_name} (<span className="font-mono">{sh.lot_id}</span>, {sh.qty_q}q)
                          </span>
                          <span className="tabular-nums font-semibold">
                            Still to pay ₹{sh.net_due_inr.toLocaleString('en-IN')} · Paid ₹{sh.paid_inr.toLocaleString('en-IN')} (
                            {friendlyStatus(sh.status)})
                          </span>
                        </div>
                      ))}
                    </div>
                    {s.status !== 'PAID' && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <input
                          type="number"
                          placeholder="Amount paid ₹"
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
                          placeholder="Bank or UPI number (if any)"
                          value={payInputs[s.settlement_id]?.ref ?? ''}
                          onChange={(e) =>
                            setPayInputs((p) => ({
                              ...p,
                              [s.settlement_id]: { amount: p[s.settlement_id]?.amount ?? '', ref: e.target.value },
                            }))
                          }
                          className="min-h-[38px] flex-1 rounded-sm border border-border bg-surface px-2.5 text-sm"
                        />
                        <Button variant="primary" onClick={() => void handleRecordPayment(s.settlement_id)}>
                          Save this payment
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
};

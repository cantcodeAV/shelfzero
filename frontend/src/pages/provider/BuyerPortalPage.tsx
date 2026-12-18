import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Breadcrumbs,
  Button,
  Card,
  ConfirmationDialog,
  CropVisual,
  DataTable,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  ModalCloseButton,
  PageHeader,
  SegmentedControl,
  Select,
  SkeletonCard,
  StatusPill,
  Tabs,
  ToastBanner,
} from '../../components/ui';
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
  const [supplyViewMode, setSupplyViewMode] = useState<'cards' | 'table'>('cards');
  const [deskSection, setDeskSection] = useState<'supply' | 'orders' | 'activity'>('supply');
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
  const [modalError, setModalError] = useState<string | null>(null);
  const [cancelDemandTarget, setCancelDemandTarget] = useState<BuyerDemandRecord | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [cons, ords, dems, acts] = await Promise.all([
        shelfZeroApi.listConsignments(undefined, { availableOnly: true }),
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
    const remQ = con.remaining_qty_q ?? con.total_qty_q;
    setOfferRates((prev) => ({
      ...prev,
      [con.consignment_id]: prev[con.consignment_id] || '2600',
    }));
    setOfferQtys((prev) => ({
      ...prev,
      [con.consignment_id]: prev[con.consignment_id] || String(remQ),
    }));
    setOfferTerms((prev) => ({
      ...prev,
      [con.consignment_id]: prev[con.consignment_id] || 'Grade-checked arrival settlement',
    }));
    setModalError(null);
    setOfferModalCon(con);
  };

  const handlePlaceOrder = async (con: ConsignmentRecord) => {
    const maxRemQ = con.remaining_qty_q ?? con.total_qty_q;
    const rate = Number(offerRates[con.consignment_id] || '2600');
    const qty = Number(offerQtys[con.consignment_id] || String(maxRemQ));
    if (Number.isNaN(rate) || rate <= 0 || Number.isNaN(qty) || qty <= 0 || qty > maxRemQ) {
      setModalError(`Enter a valid rate (₹/q) and quantity between 0.5 and ${maxRemQ} q.`);
      return;
    }
    setBusyKey(`ord-${con.consignment_id}`);
    setModalError(null);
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

  const availableConsignments = useMemo(
    () =>
      consignments.filter(
        (c) =>
          (c.procurement_eligible ?? true) &&
          ['READY_FOR_BUYER', 'ORDER_PENDING'].includes(c.status) &&
          (c.remaining_qty_q ?? c.total_qty_q) > 0.05,
      ),
    [consignments],
  );

  const filteredConsignments = useMemo(
    () =>
      availableConsignments.filter((c) => cropFilter === 'all' || c.crop === cropFilter),
    [availableConsignments, cropFilter],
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
    <div className="sz-shell">
      <Breadcrumbs
        items={[
          { label: 'Commercial Buyer', to: '/buyer' },
          { label: 'Procurement & Orders' },
        ]}
      />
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

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadAll()} />}
      {notice && (
        <ToastBanner
          tone="success"
          message={notice}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Commercial Procurement Hero Strip + Hairline Telemetry Bar */}
      <section className="overflow-hidden rounded-[22px] bg-surface shadow-sm ring-1 ring-inset ring-border/75">
        <div className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden bg-[#0E3621] px-6 py-5 text-white">
          <img
            src="/images/wholesale-buyer-crates.jpg"
            alt="Heirloom red tomatoes, purple Nashik onions, and golden potatoes in procurement crates"
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover opacity-65 sm:w-2/3"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B2B1A] via-[#0E3621]/92 to-[#0E3621]/25" />
          <div className="relative z-10 max-w-xl">
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-200/90">
              Verified Nashik Corridor Supply
            </div>
            <div className="mt-0.5 sz-editorial-title text-xl font-bold tracking-tight sm:text-2xl">
              {authSession?.farmer_name ?? buyerProfile?.name ?? 'Commercial Procurement Desk'}
            </div>
            <p className="mt-0.5 text-xs text-emerald-100/90">
              Inspect pooled FPO consignments, post custom contract requirements, and verify digital quality passports.
            </p>
          </div>
          <Link
            to="/matching"
            className="relative z-10 inline-flex min-h-[38px] items-center rounded-full border border-white/25 bg-black/25 px-4 text-xs font-bold text-white backdrop-blur-sm transition-colors hover:bg-white hover:text-[#0E3621]"
          >
            Open Supply Matcher →
          </Link>
        </div>

        <div className="grid grid-cols-2 divide-x divide-y divide-border/70 sm:grid-cols-4 sm:divide-y-0">
          <div className="px-5 py-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Pooled Supply Lots</div>
            <div className="mt-1 sz-num text-2xl font-extrabold text-moss">{availableConsignments.length}</div>
            <div className="text-[11px] text-ink-muted">
              {availableConsignments.reduce((acc, c) => acc + (c.remaining_qty_q ?? c.total_qty_q), 0)} q ready to bid
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Open Requirements</div>
            <div className="mt-1 sz-num text-2xl font-extrabold text-ink">
              {demands.filter((d) => d.status === 'OPEN').length}
            </div>
            <div className="text-[11px] text-ink-muted">Direct contract specs</div>
          </div>
          <div className="px-5 py-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Active Orders</div>
            <div className={`mt-1 sz-num text-2xl font-extrabold ${openOrders.length > 0 ? 'text-ochre' : 'text-ink'}`}>
              {openOrders.length}
            </div>
            <div className="text-[11px] text-ink-muted">Pending acceptance / delivery</div>
          </div>
          <div className="px-5 py-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Confirmed Receipts</div>
            <div className="mt-1 sz-num text-2xl font-extrabold text-moss">{completedOrders.length}</div>
            <div className="text-[11px] text-ink-muted">Completed settlements linked</div>
          </div>
        </div>
      </section>

      <Tabs
        variant="underline"
        ariaLabel="Buyer procurement sections"
        activeId={deskSection}
        onChange={(id) => setDeskSection(id as 'supply' | 'orders' | 'activity')}
        items={[
          { id: 'supply', label: 'Wholesale Catalog & Demand Bench', badge: availableConsignments.length },
          { id: 'orders', label: 'Orders & Delivery Receipts', badge: orders.length },
          { id: 'activity', label: 'Procurement Ledger Feed', badge: activity.length },
        ]}
      />

      {deskSection === 'supply' && (
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left 7 Cols: Available Pooled Supply Catalog */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-xl font-bold tracking-tight text-ink">
                Available Pooled Consignments ({filteredConsignments.length})
              </h2>
              <p className="text-xs text-ink-muted">
                Verified FPO &amp; collective bundles retaining individual farmer lot traceability.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                value={supplyViewMode}
                onChange={setSupplyViewMode}
                ariaLabel="Consignment layout toggle"
                options={[
                  { id: 'cards', label: 'Cards' },
                  { id: 'table', label: 'Compare Table' },
                ]}
              />
              <Tabs
                variant="segmented"
                activeId={cropFilter}
                onChange={(id) => setCropFilter(id as 'all' | CropType)}
                ariaLabel="Filter available consignments by crop"
                items={[
                  { id: 'all', label: 'All Crops' },
                  { id: 'tomato', label: friendlyCrop('tomato') },
                  { id: 'onion', label: friendlyCrop('onion') },
                  { id: 'potato', label: friendlyCrop('potato') },
                ]}
              />
            </div>
          </div>

          {filteredConsignments.length === 0 ? (
            <div className="overflow-hidden rounded-[20px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
              <div className="grid grid-cols-1 items-center sm:grid-cols-12">
                <div className="relative h-44 w-full overflow-hidden bg-soil-tint sm:col-span-5 sm:h-full">
                  <img
                    src="/images/wholesale-buyer-crates.jpg"
                    alt="Fresh heirloom tomatoes, purple onions, and golden potatoes in procurement crates"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="space-y-2.5 p-6 sm:col-span-7">
                  <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-moss-dark">
                    Direct FPO Sourcing
                  </div>
                  <div className="font-heading text-lg font-extrabold text-ink">
                    No open pooled lots in this filter right now
                  </div>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Post your crop specification on the Demand Bench so Nashik FPO collectives aggregate graded lots for you, or browse individual ready batches in Supply Matcher.
                  </p>
                  <div className="pt-1">
                    <Link
                      to="/matching"
                      className="inline-flex min-h-[38px] items-center rounded-full bg-moss px-4 text-xs font-bold text-surface transition-colors hover:bg-moss-dark"
                    >
                      Explore Individual Batches →
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          ) : supplyViewMode === 'table' ? (
            <DataTable
              rows={filteredConsignments}
              rowKey={(c) => c.consignment_id}
              pageSize={8}
              caption="Available pooled consignments for buyer bidding"
              emptyTitle="No open consignments"
              columns={[
                {
                  key: 'crop',
                  header: 'Crop & Lot',
                  sortValue: (c) => c.crop,
                  render: (c) => (
                    <div>
                      <div className="font-bold text-ink">{friendlyCrop(c.crop)} · Grade {c.grade}</div>
                      <div className="font-mono text-[11px] text-ink-muted">{c.consignment_id}</div>
                    </div>
                  ),
                },
                {
                  key: 'qty',
                  header: 'Open Qty',
                  align: 'right',
                  sortValue: (c) => c.remaining_qty_q ?? c.total_qty_q,
                  render: (c) => (
                    <span className="sz-num font-bold text-moss">
                      {c.remaining_qty_q ?? c.total_qty_q} q
                    </span>
                  ),
                },
                {
                  key: 'destination',
                  header: 'Hub / Window',
                  sortValue: (c) => c.destination_id,
                  render: (c) => (
                    <div className="text-xs">
                      <div className="font-semibold text-ink">{friendlyPlace(c.destination_id)}</div>
                      <div className="text-ink-muted">{c.target_window}</div>
                    </div>
                  ),
                },
                {
                  key: 'lots',
                  header: 'Farmers',
                  align: 'right',
                  sortValue: (c) => c.items.length,
                  render: (c) => <span className="tabular-nums text-xs">{c.items.length} lot(s)</span>,
                },
                {
                  key: 'action',
                  header: 'Bid Action',
                  align: 'right',
                  render: (c) => {
                    const remQ = c.remaining_qty_q ?? c.total_qty_q;
                    const canBid =
                      (c.procurement_eligible ?? true) &&
                      ['READY_FOR_BUYER', 'ORDER_PENDING'].includes(c.status) &&
                      remQ > 0.05;
                    return (
                      <Button
                        size="sm"
                        variant={canBid ? 'primary' : 'secondary'}
                        disabled={!canBid || busyKey === `ord-${c.consignment_id}`}
                        onClick={() => handleOpenOfferModal(c)}
                      >
                        Offer →
                      </Button>
                    );
                  },
                },
              ]}
            />
          ) : (
            <div className="space-y-4">
              {filteredConsignments.map((con) => {
                const remQ = con.remaining_qty_q ?? con.total_qty_q;
                const canBid =
                  (con.procurement_eligible ?? true) &&
                  ['READY_FOR_BUYER', 'ORDER_PENDING'].includes(con.status) &&
                  remQ > 0.05;
                return (
                  <article
                    key={con.consignment_id}
                    className="sz-spotlight-lift flex flex-col justify-between rounded-[18px] bg-surface p-5 shadow-xs ring-1 ring-inset ring-border/75"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <CropVisual crop={con.crop} size="lg" />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-heading text-lg font-bold text-ink">
                                {friendlyCrop(con.crop)} · <span className="sz-num">{remQ} q</span>
                              </h3>
                              <StatusPill
                                status={con.status === 'READY_FOR_BUYER' ? 'GREEN' : 'AMBER'}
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

                      {con.items.length > 0 && (
                        <div className="mt-4 rounded-[12px] bg-wash/75 p-3">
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

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3.5">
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

          {/* Compact Active / Recent Orders Preview right beneath Supply */}
          {orders.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-base font-bold text-ink">
                  Latest Contract Orders ({orders.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setDeskSection('orders')}
                  className="text-xs font-bold text-moss hover:underline"
                >
                  Open full delivery receipts →
                </button>
              </div>
              {orders.slice(0, 3).map((ord) => (
                <div
                  key={ord.order_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-surface px-4 py-3 shadow-xs ring-1 ring-inset ring-border/70"
                >
                  <div className="flex items-center gap-3">
                    <CropVisual crop={ord.crop} size="sm" />
                    <div>
                      <div className="text-sm font-bold text-ink">
                        {friendlyCrop(ord.crop)} · <span className="sz-num">{ord.agreed_qty_q} q @ ₹{ord.agreed_rate_inr_q.toLocaleString('en-IN')}/q</span>
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        <span className="font-mono">{ord.order_id}</span> · <span className="sz-num">Value ₹{(ord.agreed_qty_q * ord.agreed_rate_inr_q).toLocaleString('en-IN')}</span>
                      </div>
                    </div>
                  </div>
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
              ))}
            </div>
          )}
        </section>

        {/* Right 5 Cols: Sticky Demand Spec Sheet & Posted Specs */}
        <aside className="space-y-5 lg:sticky lg:top-20 lg:col-span-5">
          <Card
            title="Post Produce Requirement"
            subtitle="Direct commercial buyer demand (separate from open APMC mandi arrivals)."
          >
            <form onSubmit={(e) => void handleCreateDemand(e)} className="space-y-3.5 text-sm">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Crop"
                  value={demandCrop}
                  onChange={(e) => setDemandCrop(e.target.value as CropType)}
                  options={[
                    { value: 'tomato', label: 'Tomato' },
                    { value: 'onion', label: 'Onion' },
                    { value: 'potato', label: 'Potato' },
                  ]}
                />
                <Select
                  label="Min Grade"
                  value={demandGrade}
                  onChange={(e) => setDemandGrade(e.target.value)}
                  options={[
                    { value: 'A', label: 'Grade A' },
                    { value: 'B', label: 'Grade B' },
                    { value: 'C', label: 'Grade C' },
                  ]}
                />
                <Input
                  label="Required Qty (q)"
                  type="number"
                  min="1"
                  step="0.5"
                  value={demandQty}
                  onChange={(e) => setDemandQty(e.target.value)}
                />
                <Input
                  label="Max Rate (₹/q)"
                  type="number"
                  min="100"
                  step="50"
                  value={demandMaxPrice}
                  onChange={(e) => setDemandMaxPrice(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Delivery Location"
                  value={demandDest}
                  onChange={(e) => setDemandDest(e.target.value)}
                  options={markets.map((m) => ({ value: m.market_id, label: m.name }))}
                />
                <Input
                  label="Needed By"
                  type="text"
                  value={demandNeededBy}
                  onChange={(e) => setDemandNeededBy(e.target.value)}
                />
              </div>

              <Input
                label="Quality / Packaging Notes"
                type="text"
                placeholder="e.g., Plastic crate packing, uniform ripeness"
                value={demandNotes}
                onChange={(e) => setDemandNotes(e.target.value)}
              />

              <Button type="submit" variant="primary" className="w-full" loading={busyKey === 'create-demand'} disabled={busyKey === 'create-demand'}>
                Post Demand to Aggregators
              </Button>
            </form>
          </Card>

          <Card title={`My Posted Requirements (${demands.length})`}>
            {demands.length === 0 ? (
              <EmptyState
                title="No demand requirements posted"
                description="Post your crop and grade demand above so local FPO aggregators can pool lots for you."
              />
            ) : (
              <div className="space-y-2.5">
                {demands.map((d) => (
                  <div
                    key={d.demand_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-wash/75 p-3.5 text-sm"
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
                        {friendlyPlace(d.destination_id)} · Needed by {d.needed_by.includes('T') ? friendlyDateTime(d.needed_by) : d.needed_by}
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
                          onClick={() => setCancelDemandTarget(d)}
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
        </aside>
      </div>
      )}

      {deskSection === 'orders' && (
      <Card
        title={`My Orders & Delivery Receipt (${orders.length})`}
        subtitle="Confirm received weight on arrival, document partial delivery tolerances, or log quality issues transparently."
      >
        {orders.length === 0 ? (
          <EmptyState
            title="No active buyer orders yet"
            description="Select any pooled consignment in Wholesale Catalog and submit a custom offer to initiate an order."
          />
        ) : (
          <div className="space-y-3">
            {orders.map((ord) => {
              const isFinal = ['COMPLETED', 'DISPUTED', 'CANCELLED', 'REJECTED'].includes(ord.status);
              const canConfirmReceipt = ['ACCEPTED', 'PARTIALLY_FULFILLED'].includes(ord.status);
              const isPendingApproval = ord.status === 'OFFER_PENDING';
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

                    {isPendingApproval && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-[8px] border border-ochre/40 bg-ochre-tint px-3 py-1.5 text-xs font-semibold text-ochre">
                          Awaiting Aggregator Approval
                        </span>
                        <Button
                          variant="secondary"
                          disabled={busyKey === `upd-${ord.order_id}`}
                          onClick={() => void handleOrderConfirm(ord, 'CANCELLED')}
                        >
                          Withdraw Offer
                        </Button>
                      </div>
                    )}

                    {canConfirmReceipt && (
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

                  {isExpanded && canConfirmReceipt && !isFinal && (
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
      )}

      {deskSection === 'activity' && (
      <Card title={`Recent Activity Feed (${activity.length})`}>
        <DataTable
          rows={activity}
          rowKey={(ev) => ev.event_id}
          pageSize={8}
          caption="Procurement ledger feed"
          emptyTitle="No recent buyer events recorded yet"
          emptyDescription="Offers, order acceptances, and delivery confirmations will appear here."
          columns={[
            {
              key: 'stage',
              header: 'Stage',
              sortValue: (ev) => friendlyStage(ev.event_type),
              render: (ev) => (
                <span className="inline-flex rounded-[6px] bg-moss-tint px-2 py-0.5 text-xs font-semibold text-moss">
                  {friendlyStage(ev.event_type)}
                </span>
              ),
            },
            {
              key: 'details',
              header: 'Event Details',
              sortValue: (ev) => ev.details,
              render: (ev) => <span className="text-xs text-ink">{ev.details}</span>,
            },
            {
              key: 'ts',
              header: 'Timestamp',
              align: 'right',
              sortValue: (ev) => ev.ts,
              render: (ev) => <span className="font-mono text-xs text-ink-muted">{friendlyDateTime(ev.ts)}</span>,
            },
          ]}
        />
      </Card>
      )}

      {/* Offer Customization & Economics Confirmation Modal */}
      {offerModalCon && (
        <Modal
          open={Boolean(offerModalCon)}
          closeDisabled={busyKey === `ord-${offerModalCon.consignment_id}`}
          onClose={() => {
            if (busyKey !== `ord-${offerModalCon.consignment_id}`) {
              setModalError(null);
              setOfferModalCon(null);
            }
          }}
          title={`Inspect & Submit Offer — ${friendlyCrop(offerModalCon.crop)}`}
        >
          <div className="p-5 sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-heading text-lg font-bold text-ink">
                  Inspect &amp; Submit Offer — {friendlyCrop(offerModalCon.crop)}
                </h2>
                <p className="text-xs text-ink-muted">
                  {offerModalCon.consignment_id} · {offerModalCon.remaining_qty_q ?? offerModalCon.total_qty_q} q Grade {offerModalCon.grade} → {friendlyPlace(offerModalCon.destination_id)}
                </p>
              </div>
              <ModalCloseButton onClick={() => setOfferModalCon(null)} />
            </div>
            {modalError && <ErrorState variant="inline" message={modalError} className="mb-4" />}
            {(() => {
            const conId = offerModalCon.consignment_id;
            const maxRemQ = offerModalCon.remaining_qty_q ?? offerModalCon.total_qty_q;
            const bidQty = Number(offerQtys[conId] || maxRemQ) || 0;
            const bidRate = Number(offerRates[conId] || '2600') || 0;
            const totalOfferInr = Math.round(bidQty * bidRate);
            return (
              <div className="space-y-4">
                <div className="flex items-center gap-3 rounded-md bg-bg p-3.5">
                  <CropVisual crop={offerModalCon.crop} size="md" />
                  <div>
                    <div className="text-sm font-bold text-ink">
                      {friendlyCrop(offerModalCon.crop)} · {maxRemQ} q Available
                    </div>
                    <div className="text-xs text-ink-muted">
                      Delivery target: {offerModalCon.target_window} • {offerModalCon.items.length} contributing farm lot(s)
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Bid Quantity (q)"
                    type="number"
                    min="0.5"
                    step="0.5"
                    max={maxRemQ}
                    value={offerQtys[conId] ?? String(maxRemQ)}
                    onChange={(e) =>
                      setOfferQtys((p) => ({ ...p, [conId]: e.target.value }))
                    }
                  />
                  <Input
                    label="Offered Rate (₹/q)"
                    type="number"
                    min="100"
                    step="50"
                    value={offerRates[conId] ?? '2600'}
                    onChange={(e) =>
                      setOfferRates((p) => ({ ...p, [conId]: e.target.value }))
                    }
                  />
                </div>

                <Input
                  label="Settlement & Quality Terms"
                  type="text"
                  value={offerTerms[conId] ?? 'Grade-checked arrival settlement'}
                  onChange={(e) =>
                    setOfferTerms((p) => ({ ...p, [conId]: e.target.value }))
                  }
                />

                <div className="flex items-center justify-between rounded-md border border-moss/25 bg-moss-tint/60 p-3.5">
                  <span className="text-sm font-semibold text-moss-dark">Estimated Total Order Value</span>
                  <span className="font-heading text-xl font-extrabold text-moss-dark tabular-nums">
                    ₹{totalOfferInr.toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <Button variant="secondary" disabled={busyKey === `ord-${conId}`} onClick={() => setOfferModalCon(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busyKey === `ord-${conId}`}
                    disabled={busyKey === `ord-${conId}`}
                    onClick={() => void handlePlaceOrder(offerModalCon)}
                  >
                    Submit Commercial Offer
                  </Button>
                </div>
              </div>
            );
          })()}
          </div>
        </Modal>
      )}

      {cancelDemandTarget && (
        <ConfirmationDialog
          open={Boolean(cancelDemandTarget)}
          onClose={() => setCancelDemandTarget(null)}
          onConfirm={async () => {
            await handleCloseDemand(cancelDemandTarget.demand_id, 'CANCELLED');
            setCancelDemandTarget(null);
          }}
          title="Cancel Produce Demand"
          message={`Cancel demand ${cancelDemandTarget.demand_id} (${friendlyCrop(cancelDemandTarget.crop)} · ${cancelDemandTarget.qty_q}q)?`}
          confirmLabel="Cancel Demand"
          cancelLabel="Keep Open"
          variant="warn"
          loading={busyKey === `dem-${cancelDemandTarget.demand_id}`}
        />
      )}
    </div>
  );
};

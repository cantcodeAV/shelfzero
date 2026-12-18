import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Breadcrumbs,
  Button,
  Card,
  CropVisual,
  EmptyState,
  ErrorState,
  Input,
  MetricStrip,
  Modal,
  ModalCloseButton,
  PageHeader,
  SegmentedControl,
  Select,
  SkeletonCard,
  StatusBadge,
  StatusPill,
  ToastBanner,
} from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type {
  AggregatorInfo,
  CropType,
  ListingRecord,
  SharedTripView,
  StorageOptionView,
} from '../../types/shelfzero';

export const AggregatorStockPage: React.FC = () => {
  const { authSession, providerIds, setProviderId, secondaryBuyers, tickCount } = useShelfZeroState();
  const [aggregators, setAggregators] = useState<AggregatorInfo[]>([]);
  const [listings, setListings] = useState<ListingRecord[]>([]);
  const [mandiPrices, setMandiPrices] = useState<Record<string, { market: string; price: number }>>({});
  const [saleForms, setSaleForms] = useState<Record<string, { price: string; buyer: string }>>({});
  const [initialLoading, setInitialLoading] = useState(true);
  const [stockFilter, setStockFilter] = useState<'all' | 'active' | 'sold'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Compact modal for Request storage / Book transport
  const [modal, setModal] = useState<{
    mode: 'storage' | 'transport';
    listing: ListingRecord;
    storageOpts: StorageOptionView[];
    trips: SharedTripView[];
  } | null>(null);

  const isLockedOrg = Boolean(authSession?.role === 'aggregator' && authSession?.org_id);
  const activeAggId = isLockedOrg && authSession?.org_id ? authSession.org_id : providerIds.aggregatorId;
  const activeAggObj = aggregators.find((a) => a.aggregator_id === activeAggId);

  const load = useCallback(async () => {
    try {
      const [aggs, lsts] = await Promise.all([
        shelfZeroApi.getAggregators(),
        shelfZeroApi.getAggregatorListings(activeAggId),
      ]);
      setAggregators(aggs);
      setListings(lsts);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load stock');
    } finally {
      setInitialLoading(false);
    }
  }, [activeAggId]);

  useEffect(() => {
    void load();
  }, [load, tickCount]);

  useEffect(() => {
    const id = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(id);
  }, [load]);

  // Fetch mandi modal prices for crops in stock
  useEffect(() => {
    const crops = Array.from(new Set(listings.map((l) => l.crop)));
    crops.forEach((c) => {
      if (mandiPrices[c]) return;
      shelfZeroApi
        .getMandiIntelligence(c)
        .then((res) => {
          const m = (res as { corridor_markets?: { market: string; modal_price_inr_q: number }[] })
            ?.corridor_markets?.[0];
          if (m) {
            setMandiPrices((prev) => ({
              ...prev,
              [c]: { market: m.market, price: m.modal_price_inr_q },
            }));
          }
        })
        .catch(() => undefined);
    });
  }, [listings, mandiPrices]);

  const stockItems = listings.filter(
    (l) => l.status === 'COLLECTED' || l.status === 'IN_STOCK' || l.status === 'SOLD',
  );

  const handleRecordSale = async (rec: ListingRecord) => {
    const form = saleForms[rec.listing_id] ?? { price: '', buyer: '' };
    const price = Number(form.price);
    if (!price || price <= 0 || !form.buyer.trim()) {
      setError('Enter selling price and buyer name.');
      return;
    }
    setBusyId(rec.listing_id);
    setError(null);
    setNotice(null);
    try {
      await shelfZeroApi.recordListingSale(rec.listing_id, price, form.buyer.trim());
      setNotice(`Recorded sale for ${rec.listing_id} at ₹${price}/q.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record sale');
    } finally {
      setBusyId(null);
    }
  };

  const openModal = async (mode: 'storage' | 'transport', rec: ListingRecord) => {
    setError(null);
    const qty = rec.collected_quantity_q ?? rec.quantity_q;
    try {
      if (mode === 'storage') {
        const storageOpts = await shelfZeroApi.getStorageOptions(rec.crop, qty);
        setModal({ mode, listing: rec, storageOpts, trips: [] });
      } else {
        const trips = await shelfZeroApi.getSharedTrips(undefined, rec.crop);
        setModal({ mode, listing: rec, storageOpts: [], trips });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load options');
    }
  };

  const handleBookFromModal = async (providerId: string) => {
    if (!modal) return;
    setError(null);
    setNotice(null);
    try {
      if (modal.mode === 'storage') {
        await shelfZeroApi.createFarmerStorageBooking({
          listing_id: modal.listing.listing_id,
          provider_id: providerId,
          duration_days: 7,
          requester_type: 'aggregator',
          requester_id: activeAggId,
        });
        setNotice(`Storage requested for ${modal.listing.listing_id}.`);
      } else {
        await shelfZeroApi.createFarmerTransportBooking({
          listing_id: modal.listing.listing_id,
          provider_id: providerId,
          requester_type: 'aggregator',
          requester_id: activeAggId,
        });
        setNotice(`Transport requested for ${modal.listing.listing_id}.`);
      }
      setModal(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Booking failed');
    }
  };

  const buyersForCrop = (crop: CropType) =>
    secondaryBuyers.filter((b) => b.accepted_crops.includes(crop)).slice(0, 3);

  const activeStock = stockItems.filter((s) => s.status === 'IN_STOCK' || s.status === 'COLLECTED');
  const soldStock = stockItems.filter((s) => s.status === 'SOLD');
  const activeStockQ = activeStock.reduce((acc, r) => acc + (r.collected_quantity_q ?? r.quantity_q), 0);
  const soldStockQ = soldStock.reduce((acc, r) => acc + (r.collected_quantity_q ?? r.quantity_q), 0);
  const displayedStock =
    stockFilter === 'active' ? activeStock : stockFilter === 'sold' ? soldStock : stockItems;

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <Breadcrumbs items={[{ label: 'FPO / Aggregator', to: '/agg/listings' }, { label: 'My Stock & Sales' }]} />
      <PageHeader
        eyebrow="FPO & Aggregator Network"
        title="My Stock & Sales"
        subtitle="Manage collected stock, compare mandi and buyer rates, book storage or transport, and close sales."
        action={
          isLockedOrg ? (
            <span className="inline-flex min-h-[44px] items-center rounded-sm border border-border bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs">
              {activeAggObj ? `${activeAggObj.name} (${activeAggObj.village})` : activeAggId}
            </span>
          ) : (
            <Select
              aria-label="Viewing as aggregator"
              value={activeAggId}
              onChange={(e) => setProviderId('aggregatorId', e.target.value)}
              wrapperClassName="min-w-[240px]"
              options={aggregators.map((a) => ({
                value: a.aggregator_id,
                label: `${a.name} (${a.village})`,
              }))}
            />
          )
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void load()} />}
      {notice && (
        <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      {/* Pipeline Navigation Strip */}
      <div className="grid grid-cols-1 divide-y divide-border/60 rounded-lg border border-border/75 bg-surface shadow-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Link
          to="/agg/listings"
          className="flex items-center justify-between px-4 py-3.5 transition-colors hover:bg-bg/70"
        >
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">1. Incoming Listings</div>
            <div className="mt-0.5 text-sm font-semibold text-ink">Accept farmer offers</div>
          </div>
          <span className="text-xs font-semibold text-moss">← Back</span>
        </Link>
        <div className="flex items-center justify-between bg-moss-tint/50 px-4 py-3.5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-moss">2. Collected Stock</div>
            <div className="mt-0.5 text-sm font-bold text-ink tabular-nums">
              {activeStock.length} active ({activeStockQ.toFixed(1)} q) · {soldStock.length} sold ({soldStockQ.toFixed(1)} q)
            </div>
          </div>
          <StatusBadge tone="success" label="Active" dot={false} />
        </div>
        <Link
          to="/aggregator"
          className="flex items-center justify-between px-4 py-3.5 transition-colors hover:bg-bg/70"
        >
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">3. Consignments &amp; Payouts</div>
            <div className="mt-0.5 text-sm font-semibold text-ink">Pool loads &amp; settle buyers</div>
          </div>
          <span className="text-xs font-semibold text-moss">Open →</span>
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <MetricStrip
          className="flex-1"
          columns={3}
          items={[
            {
              label: 'Ready to Sell',
              value: `${activeStockQ.toFixed(1)} q`,
              sublabel: `${activeStock.length} unsold collected batch(es)`,
              tone: activeStock.length > 0 ? 'moss' : 'default',
            },
            {
              label: 'Sold / Dispatched',
              value: `${soldStockQ.toFixed(1)} q`,
              sublabel: `${soldStock.length} closed sale(s)`,
            },
            {
              label: 'Tracked Mandi Benchmarks',
              value: Object.keys(mandiPrices).length,
              sublabel: 'Live / latest corridor references',
              provenance: 'LIVE_OBSERVED',
            },
          ]}
        />
      </div>

      {stockItems.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            ariaLabel="Filter FPO stock by status"
            value={stockFilter}
            onChange={setStockFilter}
            options={[
              { id: 'all', label: 'All Stock', badge: stockItems.length },
              { id: 'active', label: 'Ready to Sell', badge: activeStock.length },
              { id: 'sold', label: 'Sold', badge: soldStock.length },
            ]}
          />
        </div>
      )}

      {initialLoading && stockItems.length === 0 ? (
        <SkeletonCard rows={5} />
      ) : displayedStock.length === 0 ? (
        <EmptyState
          title={stockItems.length === 0 ? 'No collected stock yet' : 'No stock matching this filter'}
          description="Confirm collected quantities on Farmer Listings to move batches into My Stock."
        />
      ) : (
        <div className="space-y-4">
          {displayedStock.map((rec) => {
            const qty = rec.collected_quantity_q ?? rec.quantity_q;
            const mandi = mandiPrices[rec.crop];
            const buyers = buyersForCrop(rec.crop);
            return (
              <Card key={rec.listing_id}>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* Left: Stock & Actions */}
                  <div className="space-y-3 lg:col-span-7">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <CropVisual crop={rec.crop} size="sm" />
                        <div>
                          <div className="flex items-center gap-2">
                            <h2 className="font-heading text-base font-bold capitalize text-ink">
                              {rec.crop} · {qty} q (Grade {rec.grade || 'A'})
                            </h2>
                            <StatusPill
                              status={rec.status === 'SOLD' ? 'GREEN' : 'AMBER'}
                              label={
                                rec.status === 'SOLD'
                                  ? 'Sold'
                                  : rec.status === 'IN_STOCK'
                                    ? 'In stock'
                                    : 'Collected · Ready'
                              }
                            />
                          </div>
                          <p className="text-xs text-ink-muted">
                            From {rec.farmer_name || rec.farmer_id} · {rec.lot_id}
                          </p>
                        </div>
                      </div>
                      {(rec.status === 'IN_STOCK' || rec.status === 'COLLECTED') && (
                        <div className="flex flex-wrap gap-2">
                          <Button variant="secondary" onClick={() => void openModal('storage', rec)}>
                            Request storage
                          </Button>
                          <Button variant="secondary" onClick={() => void openModal('transport', rec)}>
                            Book transport
                          </Button>
                        </div>
                      )}
                    </div>

                    {rec.status === 'SOLD' ? (
                      <div className="rounded-[10px] border border-moss/40 bg-moss-tint px-4 py-2.5 text-sm font-semibold text-moss-dark">
                        Sold to {rec.buyer_name} at ₹{rec.sale_price_inr_q}/q
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                        <Input
                          type="number"
                          placeholder="Selling ₹/q"
                          aria-label="Selling price per quintal"
                          value={saleForms[rec.listing_id]?.price ?? ''}
                          onChange={(e) =>
                            setSaleForms((p) => ({
                              ...p,
                              [rec.listing_id]: {
                                price: e.target.value,
                                buyer: p[rec.listing_id]?.buyer ?? '',
                              },
                            }))
                          }
                          wrapperClassName="w-36"
                        />
                        <Input
                          type="text"
                          placeholder="Buyer name / details"
                          aria-label="Buyer name or details"
                          value={saleForms[rec.listing_id]?.buyer ?? ''}
                          onChange={(e) =>
                            setSaleForms((p) => ({
                              ...p,
                              [rec.listing_id]: {
                                price: p[rec.listing_id]?.price ?? '',
                                buyer: e.target.value,
                              },
                            }))
                          }
                          wrapperClassName="min-w-[180px] flex-1"
                        />
                        <Button
                          variant="primary"
                          loading={busyId === rec.listing_id}
                          disabled={busyId === rec.listing_id}
                          onClick={() => void handleRecordSale(rec)}
                        >
                          Record sale
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Right: Mandi & Buyer Prices for this Crop */}
                  <div className="space-y-2 rounded-[14px] border border-border bg-bg p-3.5 text-sm lg:col-span-5">
                    <div className="font-semibold text-soil">Market &amp; Buyer Prices ({rec.crop})</div>
                    {mandi && (
                      <div className="flex justify-between">
                        <span className="text-ink-muted">Mandi ({mandi.market}):</span>
                        <strong className="text-moss">₹{mandi.price}/q</strong>
                      </div>
                    )}
                    {buyers.map((b) => {
                      const offer = b.offer_inr_per_q[rec.crop] ?? 0;
                      return (
                        <div key={b.buyer_id} className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate text-ink">{b.name}</span>
                          <div className="flex shrink-0 items-center gap-2">
                            <strong className="tabular-nums text-ink">₹{offer}/q</strong>
                            {rec.status === 'IN_STOCK' && offer > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSaleForms((p) => ({
                                    ...p,
                                    [rec.listing_id]: { price: String(offer), buyer: b.name },
                                  }))
                                }
                                className="rounded-full border border-moss bg-moss-tint px-2 py-0.5 text-[11px] font-bold text-moss-dark hover:bg-moss hover:text-surface"
                              >
                                Use offer
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Accessible Booking Modal */}
      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal ? `${modal.mode === 'storage' ? 'Request Storage' : 'Book Transport'} (${modal.listing.crop})` : 'Book Service'}
        maxWidthClass="max-w-lg"
      >
        {modal && (
          <div className="overflow-y-auto p-5">
            <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
              <h3 className="font-heading text-lg font-bold text-soil">
                {modal.mode === 'storage' ? 'Request Storage' : 'Book Transport'} ({modal.listing.crop})
              </h3>
              <ModalCloseButton onClick={() => setModal(null)} />
            </div>

            {modal.mode === 'storage' ? (
              modal.storageOpts.length === 0 ? (
                <EmptyState title="No compatible chambers found" description="No storage chambers currently match this crop." />
              ) : (
                <div className="space-y-2.5">
                  {modal.storageOpts.map((opt) => (
                    <div
                      key={opt.chamber_id}
                      className="flex items-center justify-between gap-3 rounded-[12px] border border-border bg-bg p-3 text-sm"
                    >
                      <div>
                        <div className="font-bold text-ink">
                          {opt.hub_name} — {opt.chamber_name}
                        </div>
                        <div className="text-xs text-ink-muted">
                          {opt.free_q}q free · ₹{opt.price}/{opt.price_unit}
                        </div>
                      </div>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={opt.free_q < (modal.listing.collected_quantity_q ?? modal.listing.quantity_q)}
                        onClick={() => void handleBookFromModal(opt.chamber_id)}
                      >
                        Book
                      </Button>
                    </div>
                  ))}
                </div>
              )
            ) : modal.trips.length === 0 ? (
              <EmptyState title="No scheduled trips available" description="No compatible shared transport trips found right now." />
            ) : (
              <div className="space-y-2.5">
                {modal.trips.map((tr) => (
                  <div
                    key={tr.trip_id}
                    className="flex items-center justify-between gap-3 rounded-[12px] border border-border bg-bg p-3 text-sm"
                  >
                    <div>
                      <div className="font-bold text-ink">
                        {tr.origin_village} → {tr.destination_id}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {tr.free_q}q free · ₹{tr.price_inr_per_q}/q · {tr.compatibility}
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={tr.free_q < (modal.listing.collected_quantity_q ?? modal.listing.quantity_q)}
                      onClick={() => void handleBookFromModal(tr.trip_id)}
                    >
                      Book
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

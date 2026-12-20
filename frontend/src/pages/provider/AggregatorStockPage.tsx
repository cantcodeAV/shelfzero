import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  CropVisual,
  EmptyState,
  ErrorState,
  Input,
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
      setError(e instanceof Error ? e.message : 'Could not load your stock. Try again.');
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
      setError('Write the price and the buyer\'s name.');
      return;
    }
    setBusyId(rec.listing_id);
    setError(null);
    setNotice(null);
    try {
      await shelfZeroApi.recordListingSale(rec.listing_id, price, form.buyer.trim());
      setNotice(`Sale saved at ₹${price} per quintal.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the sale. Try again.');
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
      setError(e instanceof Error ? e.message : 'Could not load the choices. Try again.');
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
        setNotice('Storage asked for. Wait for their answer.');
      } else {
        await shelfZeroApi.createFarmerTransportBooking({
          listing_id: modal.listing.listing_id,
          provider_id: providerId,
          requester_type: 'aggregator',
          requester_id: activeAggId,
        });
        setNotice('Truck asked for. Wait for their answer.');
      }
      setModal(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The booking did not work. Try again.');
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
    <div className="sz-shell">
      <PageHeader
        action={
          isLockedOrg ? (
            <span className="inline-flex min-h-[44px] items-center rounded-sm border border-border bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs">
              {activeAggObj ? `${activeAggObj.name} (${activeAggObj.village})` : activeAggId}
            </span>
          ) : (
            <Select
              aria-label="Viewing as farmer company"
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

      {/* UNIFIED 3-STEP FPO PIPELINE STEPPER */}
      <nav
        aria-label="Your three steps"
        className="grid grid-cols-1 divide-y divide-border/70 overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      >
        <Link
          to="/agg/listings"
          className="flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-bg/70"
        >
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink-muted">1. Farmer requests</div>
            <div className="mt-0.5 text-sm font-semibold text-ink">Say yes or no</div>
          </div>
          <span className="shrink-0 text-xs font-bold text-moss">← Back</span>
        </Link>
        <div className="flex items-center justify-between gap-3 bg-moss-tint/55 px-5 py-4">
          <div className="min-w-0">
            <div className="text-xs font-bold text-moss-dark">2. My stock</div>
            <div className="mt-0.5 sz-num text-sm font-bold text-ink">
              Ready {activeStockQ.toFixed(1)} q ({activeStock.length}) · Sold {soldStockQ.toFixed(1)} q ({soldStock.length})
            </div>
          </div>
          <StatusBadge tone="success" label="Open" dot={false} className="shrink-0" />
        </div>
        <Link
          to="/aggregator"
          className="flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-bg/70"
        >
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink-muted">3. Sell and pay farmers</div>
            <div className="mt-0.5 text-sm font-semibold text-ink">Make loads, pay shares</div>
          </div>
          <span className="shrink-0 text-xs font-bold text-moss">Open →</span>
        </Link>
      </nav>

      {stockItems.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            ariaLabel="Show part of the stock"
            value={stockFilter}
            onChange={setStockFilter}
            options={[
              { id: 'all', label: 'All', badge: stockItems.length },
              { id: 'active', label: 'Ready to sell', badge: activeStock.length },
              { id: 'sold', label: 'Sold', badge: soldStock.length },
            ]}
          />
        </div>
      )}

      {initialLoading && stockItems.length === 0 ? (
        <SkeletonCard rows={5} />
      ) : displayedStock.length === 0 ? (
        <EmptyState
          title={stockItems.length === 0 ? 'No stock yet' : 'Nothing here now'}
          description="When you pick up a crop from a farmer, it comes here."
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
                            <h2 className="font-heading text-base font-bold text-ink">
                              {rec.crop.charAt(0).toUpperCase() + rec.crop.slice(1)} ·{' '}
                              <span className="sz-num">{qty} q</span> (Quality {rec.grade || 'A'})
                            </h2>
                            <StatusPill
                              status={rec.status === 'SOLD' ? 'GREEN' : 'AMBER'}
                              label={
                                rec.status === 'SOLD'
                                  ? 'Sold'
                                  : rec.status === 'IN_STOCK'
                                    ? 'In stock'
                                    : 'Ready to sell'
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
                            Ask for storage
                          </Button>
                          <Button variant="secondary" onClick={() => void openModal('transport', rec)}>
                            Book a truck
                          </Button>
                        </div>
                      )}
                    </div>

                    {rec.status === 'SOLD' ? (
                      <div className="rounded-md border border-moss/35 bg-moss-tint px-4 py-2.5 text-sm font-semibold text-moss-dark">
                        Sold to {rec.buyer_name} at <span className="sz-num font-bold">₹{Number(rec.sale_price_inr_q ?? 0).toLocaleString('en-IN')} / q</span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                        <Input
                          type="number"
                          placeholder="₹ per quintal"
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
                          placeholder="Buyer's name"
                          aria-label="Buyer's name"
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
                          Save this sale
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Right: Mandi & Buyer Prices for this Crop */}
                  <div className="space-y-2.5 rounded-lg border border-border/75 bg-wash/55 p-4 text-sm lg:col-span-5">
                    <div className="font-heading text-xs font-bold text-ink-muted">
                      Prices today · {rec.crop.charAt(0).toUpperCase() + rec.crop.slice(1)}
                    </div>
                    {mandi && (
                      <div className="flex items-center justify-between border-b border-border/50 pb-2 text-xs">
                        <span className="font-medium text-ink-muted">Mandi ({mandi.market})</span>
                        <strong className="sz-num text-sm font-extrabold text-moss-dark">
                          ₹{Number(mandi.price).toLocaleString('en-IN')} / q
                        </strong>
                      </div>
                    )}
                    {buyers.map((b) => {
                      const offer = b.offer_inr_per_q[rec.crop] ?? 0;
                      return (
                        <div key={b.buyer_id} className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium text-ink">{b.name}</span>
                          <div className="flex shrink-0 items-center gap-2">
                            <strong className="sz-num font-bold text-ink">
                              ₹{Number(offer).toLocaleString('en-IN')} / q
                            </strong>
                            {rec.status === 'IN_STOCK' && offer > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSaleForms((p) => ({
                                    ...p,
                                    [rec.listing_id]: { price: String(offer), buyer: b.name },
                                  }))
                                }
                                className="rounded-full border border-moss bg-moss-tint px-2 py-0.5 text-xs font-bold text-moss-dark hover:bg-moss hover:text-surface"
                              >
                                Use this price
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
        title={modal ? `${modal.mode === 'storage' ? 'Ask for storage' : 'Book a truck'} (${modal.listing.crop})` : 'Book'}
        maxWidthClass="max-w-lg"
      >
        {modal && (
          <div className="overflow-y-auto p-5">
            <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
              <h3 className="font-heading text-lg font-bold text-soil">
                {modal.mode === 'storage' ? 'Ask for storage' : 'Book a truck'} ({modal.listing.crop})
              </h3>
              <ModalCloseButton onClick={() => setModal(null)} />
            </div>

            {modal.mode === 'storage' ? (
              modal.storageOpts.length === 0 ? (
                <EmptyState title="No free cold room" description="No cold room can keep this crop now." />
              ) : (
                <div className="space-y-2.5">
                  {modal.storageOpts.map((opt) => (
                    <div
                      key={opt.chamber_id}
                      className="flex items-center justify-between gap-3 rounded-md border border-border bg-bg p-3 text-sm"
                    >
                      <div>
                        <div className="font-bold text-ink">
                          {opt.hub_name} — {opt.chamber_name}
                        </div>
                        <div className="text-xs text-ink-muted">
                          {opt.free_q}quintal free · ₹{opt.price}/{opt.price_unit}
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
              <EmptyState title="No trucks going now" description="No shared truck fits this crop now. Try again later." />
            ) : (
              <div className="space-y-2.5">
                {modal.trips.map((tr) => (
                  <div
                    key={tr.trip_id}
                    className="flex items-center justify-between gap-3 rounded-md border border-border bg-bg p-3 text-sm"
                  >
                    <div>
                      <div className="font-bold text-ink">
                        {tr.origin_village} → {tr.destination_id}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {tr.free_q}quintal free · ₹{tr.price_inr_per_q}/q · {tr.compatibility}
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

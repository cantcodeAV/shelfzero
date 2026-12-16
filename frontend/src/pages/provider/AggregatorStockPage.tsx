import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, EmptyState, PageHeader, StatusPill } from '../../components/ui';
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
  const { providerIds, setProviderId, secondaryBuyers, tickCount } = useShelfZeroState();
  const [aggregators, setAggregators] = useState<AggregatorInfo[]>([]);
  const [listings, setListings] = useState<ListingRecord[]>([]);
  const [mandiPrices, setMandiPrices] = useState<Record<string, { market: string; price: number }>>({});
  const [saleForms, setSaleForms] = useState<Record<string, { price: string; buyer: string }>>({});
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

  const activeAggId = providerIds.aggregatorId;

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

  const stockItems = listings.filter((l) => l.status === 'IN_STOCK' || l.status === 'SOLD');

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

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        title="My Stock & Sales"
        subtitle="Manage collected stock, compare mandi and buyer prices, book storage or transport, and record sales."
        action={
          <label className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-semibold text-soil">
            <span>Viewing as:</span>
            <select
              aria-label="Viewing as aggregator"
              value={activeAggId}
              onChange={(e) => setProviderId('aggregatorId', e.target.value)}
              className="bg-transparent text-ink outline-none"
            >
              {aggregators.map((a) => (
                <option key={a.aggregator_id} value={a.aggregator_id}>
                  {a.name} ({a.village})
                </option>
              ))}
            </select>
          </label>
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

      {stockItems.length === 0 ? (
        <EmptyState
          title="No collected stock yet"
          description="Confirm collected quantities on Farmer Listings to move batches into My Stock."
        />
      ) : (
        <div className="space-y-4">
          {stockItems.map((rec) => {
            const qty = rec.collected_quantity_q ?? rec.quantity_q;
            const mandi = mandiPrices[rec.crop];
            const buyers = buyersForCrop(rec.crop);
            return (
              <Card key={rec.listing_id}>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* Left: Stock & Actions */}
                  <div className="space-y-3 lg:col-span-7">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="font-heading text-lg font-bold capitalize text-ink">
                            {rec.crop} · {qty} q (Grade {rec.grade || 'A'})
                          </h2>
                          <StatusPill
                            status={rec.status === 'SOLD' ? 'GREEN' : 'AMBER'}
                            label={rec.status === 'IN_STOCK' ? 'In stock' : 'Sold'}
                          />
                        </div>
                        <p className="text-sm text-ink-muted">
                          From {rec.farmer_name || rec.farmer_id} · Lot {rec.lot_id}
                        </p>
                      </div>
                      {rec.status === 'IN_STOCK' && (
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
                      <div className="rounded-[12px] border border-moss bg-moss-tint px-4 py-3 text-sm font-semibold text-moss">
                        Sold to {rec.buyer_name} at ₹{rec.sale_price_inr_q}/q
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                        <input
                          type="number"
                          placeholder="Selling ₹/q"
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
                          className="min-h-[44px] w-32 rounded-[14px] border border-border bg-bg px-3 text-sm text-ink"
                        />
                        <input
                          type="text"
                          placeholder="Buyer name / details"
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
                          className="min-h-[44px] flex-1 rounded-[14px] border border-border bg-bg px-3 text-sm text-ink"
                        />
                        <Button
                          variant="primary"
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
                    {buyers.map((b) => (
                      <div key={b.buyer_id} className="flex justify-between text-xs">
                        <span className="truncate text-ink">{b.name}</span>
                        <strong className="tabular-nums text-ink">
                          ₹{b.offer_inr_per_q[rec.crop] ?? 0}/q
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Compact Booking Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-[14px] border border-border bg-surface p-5">
            <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
              <h3 className="font-heading text-lg font-bold text-soil">
                {modal.mode === 'storage' ? 'Request Storage' : 'Book Transport'} ({modal.listing.crop})
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="min-h-[40px] rounded-full px-3 text-sm font-semibold text-ink-muted hover:bg-soil-tint"
              >
                Close
              </button>
            </div>

            {modal.mode === 'storage' ? (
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
                      disabled={opt.free_q < (modal.listing.collected_quantity_q ?? modal.listing.quantity_q)}
                      onClick={() => void handleBookFromModal(opt.chamber_id)}
                    >
                      Book
                    </Button>
                  </div>
                ))}
              </div>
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
        </div>
      )}
    </div>
  );
};

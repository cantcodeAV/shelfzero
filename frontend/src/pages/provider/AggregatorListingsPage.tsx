import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, EmptyState, PageHeader, StatusPill } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { AggregatorInfo, ListingRecord } from '../../types/shelfzero';

export const AggregatorListingsPage: React.FC = () => {
  const { providerIds, setProviderId, tickCount } = useShelfZeroState();
  const [aggregators, setAggregators] = useState<AggregatorInfo[]>([]);
  const [listings, setListings] = useState<ListingRecord[]>([]);
  const [collectQtys, setCollectQtys] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      setError(e instanceof Error ? e.message : 'Failed to load listings');
    }
  }, [activeAggId]);

  useEffect(() => {
    void load();
  }, [load, tickCount]);

  useEffect(() => {
    const id = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(id);
  }, [load]);

  const handleAccept = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await shelfZeroApi.acceptListing(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not accept listing');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await shelfZeroApi.rejectListing(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reject listing');
    } finally {
      setBusyId(null);
    }
  };

  const handleCollect = async (rec: ListingRecord) => {
    const qty = Number(collectQtys[rec.listing_id] ?? rec.quantity_q);
    if (!qty || qty <= 0) {
      setError('Enter a valid collected quantity.');
      return;
    }
    setBusyId(rec.listing_id);
    setError(null);
    try {
      await shelfZeroApi.collectListing(rec.listing_id, qty);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not confirm collection');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        title="Farmer Listings"
        subtitle="Accept farmer harvest listings, call the farmer, and confirm collected quantity."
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

      {listings.length === 0 ? (
        <EmptyState
          title="No farmer listings yet"
          description="When a farmer chooses Sell to Aggregator on their Sell page, their listing appears here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {listings.map((rec) => (
            <Card key={rec.listing_id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-heading text-lg font-bold capitalize text-ink">
                      {rec.crop} · {rec.quantity_q} q
                    </h2>
                    <StatusPill
                      status={
                        rec.status === 'REJECTED'
                          ? 'RED'
                          : rec.status === 'LISTED'
                            ? 'AMBER'
                            : 'GREEN'
                      }
                      label={rec.status}
                    />
                  </div>
                  <p className="mt-1 text-sm text-ink-muted">
                    Farmer: <strong>{rec.farmer_name || rec.farmer_id}</strong> · Location:{' '}
                    {rec.village || 'Nashik'} · Lot {rec.lot_id}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs text-ink-muted">Expected price</div>
                  <div className="tabular-nums text-lg font-bold text-moss">
                    ₹{rec.expected_price_inr_q}/q
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                {rec.farmer_phone && (
                  <a
                    href={`tel:${rec.farmer_phone.replace(/[^+\d]/g, '')}`}
                    className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-bg px-4 text-sm font-semibold text-soil hover:border-moss"
                  >
                    Call farmer
                  </a>
                )}

                {rec.status === 'LISTED' && (
                  <>
                    <Button
                      variant="primary"
                      disabled={busyId === rec.listing_id}
                      onClick={() => void handleAccept(rec.listing_id)}
                    >
                      Accept
                    </Button>
                    <Button
                      variant="warn"
                      disabled={busyId === rec.listing_id}
                      onClick={() => void handleReject(rec.listing_id)}
                    >
                      Reject
                    </Button>
                  </>
                )}

                {rec.status === 'ACCEPTED' && (
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      aria-label="Collected quantity (q)"
                      value={collectQtys[rec.listing_id] ?? String(rec.quantity_q)}
                      onChange={(e) =>
                        setCollectQtys((p) => ({ ...p, [rec.listing_id]: e.target.value }))
                      }
                      className="min-h-[44px] w-24 rounded-[14px] border border-border bg-bg px-3 text-sm font-semibold text-ink"
                    />
                    <Button
                      variant="primary"
                      disabled={busyId === rec.listing_id}
                      onClick={() => void handleCollect(rec)}
                    >
                      Confirm collected
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

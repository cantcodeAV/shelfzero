import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CropVisual, EmptyState, PageHeader, SkeletonCard, StatusPill } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { AggregatorInfo, ListingRecord } from '../../types/shelfzero';
import { friendlyStatus } from '../../utils/friendlyNames';

export const AggregatorListingsPage: React.FC = () => {
  const { authSession, providerIds, setProviderId, tickCount } = useShelfZeroState();
  const [aggregators, setAggregators] = useState<AggregatorInfo[]>([]);
  const [listings, setListings] = useState<ListingRecord[]>([]);
  const [collectQtys, setCollectQtys] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [initialLoading, setInitialLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      setError(e instanceof Error ? e.message : 'Failed to load listings');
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
        eyebrow="FPO & Aggregator Network"
        title="Farmer Listings"
        subtitle="Accept farmer harvest listings, coordinate pickups, and confirm collected produce into FPO stock."
        action={
          isLockedOrg ? (
            <span className="inline-flex min-h-[40px] items-center rounded-[10px] border border-border bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs">
              {activeAggObj ? `${activeAggObj.name} (${activeAggObj.village})` : activeAggId}
            </span>
          ) : (
            <label className="inline-flex min-h-[40px] items-center gap-2 rounded-[10px] border border-border bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs">
              <span className="text-ink-muted">Hub:</span>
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
          )
        }
      />

      {error && (
        <div className="rounded-[12px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}

      {/* Collection-to-Payout Pipeline Strip */}
      <div className="grid grid-cols-1 divide-y divide-border/60 rounded-[16px] border border-border/75 bg-surface shadow-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="flex items-center justify-between bg-moss-tint/50 px-4 py-3.5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-moss-dark">1. Incoming Listings</div>
            <div className="mt-0.5 text-sm font-bold text-ink">
              {listings.filter((l) => l.status === 'LISTED').length} pending ·{' '}
              {listings.filter((l) => l.status === 'ACCEPTED').length} pickup
            </div>
          </div>
          <span className="rounded-[8px] bg-moss px-2 py-0.5 text-[11px] font-bold text-surface">Active</span>
        </div>
        <Link
          to="/agg/stock"
          className="flex items-center justify-between px-4 py-3.5 transition-colors hover:bg-bg/70"
        >
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">2. Collected Stock</div>
            <div className="mt-0.5 text-sm font-semibold text-ink">
              {listings.filter((l) => l.status === 'COLLECTED' || l.status === 'IN_STOCK' || l.status === 'SOLD').length} handled batches
            </div>
          </div>
          <span className="text-xs font-semibold text-moss">Open →</span>
        </Link>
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

      {/* Underline Filter Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-border/75">
        {(
          [
            ['all', 'All', listings.length],
            ['LISTED', 'Awaiting Approval', listings.filter((l) => l.status === 'LISTED').length],
            ['ACCEPTED', 'Accepted (Pickup)', listings.filter((l) => l.status === 'ACCEPTED').length],
            ['COLLECTED', 'Collected', listings.filter((l) => l.status === 'COLLECTED').length],
            ['IN_STOCK', 'In Stock', listings.filter((l) => l.status === 'IN_STOCK').length],
            ['SOLD', 'Sold', listings.filter((l) => l.status === 'SOLD').length],
            ['REJECTED', 'Rejected', listings.filter((l) => l.status === 'REJECTED').length],
          ] as const
        ).map(([val, lbl, count]) => (
          <button
            key={val}
            type="button"
            onClick={() => setStatusFilter(val)}
            className={`inline-flex min-h-[42px] items-center gap-1.5 border-b-2 px-3.5 text-xs font-semibold transition-colors ${
              statusFilter === val
                ? 'border-moss text-moss-dark'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <span>{lbl}</span>
            <span className={`rounded-[6px] px-1.5 py-0.5 text-[11px] tabular-nums ${statusFilter === val ? 'bg-moss-tint text-moss-dark' : 'bg-bg text-ink-muted'}`}>
              {count}
            </span>
          </button>
        ))}
      </div>

      {initialLoading && listings.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <SkeletonCard rows={4} />
          <SkeletonCard rows={4} />
        </div>
      ) : listings.filter((l) => statusFilter === 'all' || l.status === statusFilter).length === 0 ? (
        <EmptyState
          title="No matching farmer listings"
          description="When farmers submit produce or choose Sell to Aggregator, their listings appear here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {listings
            .filter((l) => statusFilter === 'all' || l.status === statusFilter)
            .map((rec) => (
            <Card key={rec.listing_id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <CropVisual crop={rec.crop} size="sm" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-heading text-base font-bold capitalize text-ink">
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
                        label={friendlyStatus(rec.status)}
                      />
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      Farmer: <strong className="text-ink">{rec.farmer_name || rec.farmer_id}</strong> ·{' '}
                      {rec.village || 'Nashik'} · {rec.lot_id}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-medium text-ink-muted">Expected</div>
                  <div className="tabular-nums text-lg font-extrabold text-moss-dark">
                    ₹{rec.expected_price_inr_q}/q
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                {rec.farmer_phone && (
                  <a
                    href={`tel:${rec.farmer_phone.replace(/[^+\d]/g, '')}`}
                    className="inline-flex min-h-[40px] items-center rounded-[10px] border border-border bg-bg px-3.5 text-xs font-semibold text-ink hover:border-moss"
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
                      className="min-h-[40px] w-24 rounded-[10px] border border-border bg-bg px-3 text-sm font-semibold text-ink"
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

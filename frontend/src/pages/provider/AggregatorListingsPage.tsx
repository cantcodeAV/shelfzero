import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Breadcrumbs,
  Button,
  ConfirmationDialog,
  CropVisual,
  EmptyState,
  ErrorState,
  Input,
  MetricStrip,
  PageHeader,
  Select,
  SkeletonCard,
  StatusBadge,
  StatusPill,
  Tabs,
} from '../../components/ui';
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
  const [rejectTarget, setRejectTarget] = useState<ListingRecord | null>(null);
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
      setRejectTarget(null);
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
      <Breadcrumbs items={[{ label: 'FPO / Aggregator', to: '/agg/listings' }, { label: 'Farmer Listings' }]} />

      <PageHeader
        eyebrow="FPO & Aggregator Network"
        title="Farmer Listings"
        subtitle="Accept farmer harvest listings, coordinate pickups, and confirm collected produce into FPO stock."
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

      <MetricStrip
        columns={4}
        items={[
          {
            label: 'Pending Requests',
            value: listings.filter((l) => l.status === 'LISTED').length,
            sublabel: 'Awaiting pickup confirmation',
            tone: listings.some((l) => l.status === 'LISTED') ? 'ochre' : 'default',
          },
          {
            label: 'Scheduled Pickup',
            value: `${listings
              .filter((l) => l.status === 'ACCEPTED')
              .reduce((s, l) => s + Number(l.quantity_q || 0), 0)
              .toFixed(1)} q`,
            sublabel: `${listings.filter((l) => l.status === 'ACCEPTED').length} accepted batches`,
            tone: 'info',
          },
          {
            label: 'In FPO Stock',
            value: `${listings
              .filter((l) => l.status === 'COLLECTED' || l.status === 'IN_STOCK')
              .reduce((s, l) => s + Number(l.collected_quantity_q ?? l.quantity_q ?? 0), 0)
              .toFixed(1)} q`,
            sublabel: `${listings.filter((l) => l.status === 'COLLECTED' || l.status === 'IN_STOCK').length} collected lots`,
            tone: 'moss',
          },
          {
            label: 'Sold / Settled',
            value: listings.filter((l) => l.status === 'SOLD').length,
            sublabel: 'Closed farmer listings',
          },
        ]}
      />

      {/* Asymmetric FPO Intake & Consolidation Flow (8/4 Split) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {/* Underline Filter Tabs */}
          <Tabs
            variant="underline"
            activeId={statusFilter}
            onChange={setStatusFilter}
            ariaLabel="Filter farmer listings by status"
            items={[
              { id: 'all', label: 'All', badge: listings.length },
              { id: 'LISTED', label: 'Pending', badge: listings.filter((l) => l.status === 'LISTED').length },
              { id: 'ACCEPTED', label: 'Pickup', badge: listings.filter((l) => l.status === 'ACCEPTED').length },
              { id: 'COLLECTED', label: 'Collected', badge: listings.filter((l) => l.status === 'COLLECTED').length },
              { id: 'IN_STOCK', label: 'In Stock', badge: listings.filter((l) => l.status === 'IN_STOCK').length },
              { id: 'SOLD', label: 'Sold', badge: listings.filter((l) => l.status === 'SOLD').length },
              { id: 'REJECTED', label: 'Rejected', badge: listings.filter((l) => l.status === 'REJECTED').length },
            ]}
          />

          {initialLoading && listings.length === 0 ? (
            <div className="space-y-3">
              <SkeletonCard rows={4} />
              <SkeletonCard rows={4} />
            </div>
          ) : listings.filter((l) => statusFilter === 'all' || l.status === statusFilter).length === 0 ? (
            <EmptyState
              title="No matching farmer listings"
              description="When farmers submit produce or choose Sell to Aggregator, their listings appear here."
            />
          ) : (
            <div className="space-y-3">
              {listings
                .filter((l) => statusFilter === 'all' || l.status === statusFilter)
                .map((rec) => (
                  <article
                    key={rec.listing_id}
                    className="sz-spotlight-lift overflow-hidden rounded-[18px] bg-surface p-5 shadow-xs ring-1 ring-inset ring-border/75"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <CropVisual crop={rec.crop} size="md" />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-heading text-lg font-extrabold capitalize text-ink">
                              {rec.crop} · <span className="font-mono">{rec.quantity_q} q</span>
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
                            {rec.village || 'Nashik'} · <span className="font-mono">{rec.lot_id}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="rounded-[12px] bg-wash px-4 py-2 text-right">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Expected Benchmark</div>
                          <div className="font-mono text-lg font-bold tabular-nums text-moss">
                            ₹{rec.expected_price_inr_q}/q
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3">
                      {rec.farmer_phone ? (
                        <a
                          href={`tel:${rec.farmer_phone.replace(/[^+\d]/g, '')}`}
                          className="inline-flex min-h-[40px] items-center rounded-[10px] border border-border bg-bg px-3.5 text-xs font-semibold text-ink hover:border-moss"
                        >
                          Call farmer ({rec.farmer_phone})
                        </a>
                      ) : (
                        <span className="text-xs text-ink-muted">Direct FPO listing channel</span>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {rec.status === 'LISTED' && (
                          <>
                            <Button
                              variant="primary"
                              loading={busyId === rec.listing_id}
                              disabled={busyId === rec.listing_id}
                              onClick={() => void handleAccept(rec.listing_id)}
                            >
                              Accept &amp; Schedule Pickup
                            </Button>
                            <Button
                              variant="warn"
                              disabled={busyId === rec.listing_id}
                              onClick={() => setRejectTarget(rec)}
                            >
                              Reject
                            </Button>
                          </>
                        )}

                        {rec.status === 'ACCEPTED' && (
                          <div className="flex flex-wrap items-center gap-2">
                            <Input
                              type="number"
                              step="0.5"
                              min="0.5"
                              aria-label="Collected quantity (q)"
                              value={collectQtys[rec.listing_id] ?? String(rec.quantity_q)}
                              onChange={(e) =>
                                setCollectQtys((p) => ({ ...p, [rec.listing_id]: e.target.value }))
                              }
                              wrapperClassName="w-28"
                            />
                            <Button
                              variant="primary"
                              loading={busyId === rec.listing_id}
                              disabled={busyId === rec.listing_id}
                              onClick={() => void handleCollect(rec)}
                            >
                              Confirm collected
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
            </div>
          )}
        </div>

        {/* Sticky Right FPO Pipeline Flow Rail */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-[20px] bg-gradient-to-br from-[#0E3A22] to-[#165332] p-5 text-white shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/80">
              Consolidation Pipeline
            </div>
            <h3 className="mt-1 font-heading text-xl font-bold">
              {activeAggObj ? activeAggObj.name : activeAggId}
            </h3>
            <p className="mt-0.5 text-xs text-emerald-100/85">
              Track village intake &rarr; graded stock &rarr; buyer consignments without losing farmer provenance.
            </p>

            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between rounded-[12px] bg-white/10 px-3.5 py-2.5 backdrop-blur-sm">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                    1. Incoming Listings
                  </div>
                  <div className="font-mono text-sm font-bold">
                    {listings.filter((l) => l.status === 'LISTED').length} pending ·{' '}
                    {listings.filter((l) => l.status === 'ACCEPTED').length} pickup
                  </div>
                </div>
                <StatusBadge tone="success" label="Active" dot={false} />
              </div>

              <Link
                to="/agg/stock"
                className="flex items-center justify-between rounded-[12px] bg-white/10 px-3.5 py-2.5 transition-colors hover:bg-white/20"
              >
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                    2. Collected Stock
                  </div>
                  <div className="font-mono text-sm font-bold">
                    {listings.filter((l) => l.status === 'COLLECTED' || l.status === 'IN_STOCK' || l.status === 'SOLD').length}{' '}
                    handled batches
                  </div>
                </div>
                <span className="text-xs font-bold text-amber-300">Open →</span>
              </Link>

              <Link
                to="/aggregator"
                className="flex items-center justify-between rounded-[12px] bg-white/10 px-3.5 py-2.5 transition-colors hover:bg-white/20"
              >
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                    3. Consignments &amp; Payouts
                  </div>
                  <div className="text-xs text-emerald-50">Pool loads &amp; settle farmers</div>
                </div>
                <span className="text-xs font-bold text-amber-300">Open →</span>
              </Link>
            </div>
          </div>

          <div className="rounded-[18px] bg-wash p-5">
            <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Intake Volume by Crop
            </div>
            <div className="mt-3 space-y-2.5">
              {(['tomato', 'onion', 'potato'] as const).map((c) => {
                const sumQ = listings
                  .filter((l) => l.crop === c && l.status !== 'REJECTED')
                  .reduce((s, l) => s + Number(l.quantity_q || 0), 0);
                return (
                  <div key={c} className="flex items-center justify-between rounded-[12px] bg-surface px-3.5 py-2.5 text-sm shadow-xs">
                    <span className="font-semibold capitalize text-ink">{c}</span>
                    <span className="font-mono font-bold tabular-nums text-moss">
                      {sumQ.toFixed(1)} q
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {rejectTarget && (
        <ConfirmationDialog
          open={Boolean(rejectTarget)}
          onClose={() => {
            if (!busyId) setRejectTarget(null);
          }}
          onConfirm={() => void handleReject(rejectTarget.listing_id)}
          title="Decline Farmer Listing"
          message={`Decline ${rejectTarget.quantity_q}q ${rejectTarget.crop} from ${rejectTarget.farmer_name || rejectTarget.farmer_id}?`}
          confirmLabel="Decline Listing"
          cancelLabel="Keep Open"
          variant="warn"
          loading={busyId === rejectTarget.listing_id}
          error={error}
        />
      )}
    </div>
  );
};

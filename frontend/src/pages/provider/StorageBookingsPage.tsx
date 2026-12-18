import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Breadcrumbs,
  Button,
  Card,
  ConfirmationDialog,
  CropVisual,
  EmptyState,
  ErrorState,
  PageHeader,
  SegmentedControl,
  Select,
  SkeletonCard,
  StatusPill,
} from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { FarmerBookingRecord, StorageBookingRecord } from '../../types/shelfzero';
import { friendlyStatus } from '../../utils/friendlyNames';

export const StorageBookingsPage: React.FC = () => {
  const { authSession, hubs, providerIds, setProviderId, refreshState, tickCount } = useShelfZeroState();
  const isLockedOrg = Boolean(authSession?.role === 'storage' && authSession?.org_id);
  const activeHubId = isLockedOrg && authSession?.org_id ? authSession.org_id : providerIds.hubId;
  const hub = hubs.find((h) => h.hub_id === activeHubId) ?? hubs[0];

  const [bookings, setBookings] = useState<FarmerBookingRecord[]>([]);
  const [wfBookings, setWfBookings] = useState<StorageBookingRecord[]>([]);
  const [chamberChoices, setChamberChoices] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'REQUESTED' | 'ACTIVE' | 'CLOSED'>('ALL');
  const [initialLoading, setInitialLoading] = useState(true);
  const [rejectTarget, setRejectTarget] = useState<{ kind: 'farmer' | 'wf'; id: string; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    if (!hub) return;
    try {
      const [list, allWf] = await Promise.all([
        shelfZeroApi.getHubBookings(hub.hub_id),
        shelfZeroApi.listStorageBookings().catch(() => [] as StorageBookingRecord[]),
      ]);
      const activeWfList = allWf.filter((b) => b.hub_id === hub.hub_id);
      const wfKeys = new Set(activeWfList.map((b) => `${b.lot_id}:${Number(b.requested_qty_q).toFixed(1)}`));
      setBookings(list.filter((b) => !wfKeys.has(`${b.lot_id}:${Number(b.quantity_q).toFixed(1)}`)));
      setWfBookings(activeWfList);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load bookings');
    } finally {
      setInitialLoading(false);
    }
  }, [hub]);

  const handleWfStatus = async (bookingId: string, status: string, chamberId?: string) => {
    setBusyId(bookingId);
    setError(null);
    try {
      await shelfZeroApi.updateStorageBooking(bookingId, { status, ...(chamberId ? { chamber_id: chamberId } : {}) });
      await Promise.all([loadBookings(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update consignment booking');
    } finally {
      setBusyId(null);
    }
  };

  useEffect(() => {
    void loadBookings();
  }, [loadBookings, tickCount]);

  useEffect(() => {
    const id = window.setInterval(() => void loadBookings(), 5000);
    return () => window.clearInterval(id);
  }, [loadBookings]);

  const handleStatus = async (bookingId: string, status: string) => {
    setBusyId(bookingId);
    setError(null);
    try {
      await shelfZeroApi.updateBookingStatus(bookingId, status);
      await Promise.all([loadBookings(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update booking');
    } finally {
      setBusyId(null);
    }
  };

  if (!hub) return null;

  const pendingReqCount =
    bookings.filter((b) => b.status === 'REQUESTED').length +
    wfBookings.filter((wb) => wb.status === 'REQUESTED').length;
  const activeStoredCount =
    bookings.filter((b) => b.status === 'BOOKED' || b.status === 'STORED').length +
    wfBookings.filter((wb) => wb.status === 'APPROVED' || wb.status === 'RECEIVED_IN_STORAGE').length;
  const usedLoadQ = hub.chambers.reduce((s, c) => s + c.occupied_q + Number(c.reserved_q ?? 0), 0);
  const totalCapQ = hub.chambers.reduce((s, c) => s + c.capacity_q, 0);

  const matchesFilter = (st: string) => {
    if (statusFilter === 'REQUESTED') return st === 'REQUESTED';
    if (statusFilter === 'ACTIVE') return ['BOOKED', 'STORED', 'APPROVED', 'RECEIVED_IN_STORAGE', 'RELEASE_REQUESTED'].includes(st);
    if (statusFilter === 'CLOSED') return ['TAKEN_OUT', 'RELEASED', 'REJECTED', 'CANCELLED'].includes(st);
    return true;
  };
  const visibleFarmerBookings = bookings.filter((b) => matchesFilter(b.status));
  const visibleWfBookings = wfBookings.filter((wb) => matchesFilter(wb.status));

  return (
    <div className="sz-shell">
      <Breadcrumbs items={[{ label: 'Storage Facility', to: '/store/details' }, { label: 'Storage Bookings' }]} />
      <PageHeader
        title="Storage Bookings"
        subtitle="Review incoming storage requests from farmers and aggregators, confirm intake, and mark taken out."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/store/details"
              className="inline-flex min-h-[44px] items-center rounded-sm border border-moss/40 bg-moss-tint px-4 text-xs font-semibold text-moss transition-colors hover:bg-moss hover:text-on-moss"
            >
              Chambers &amp; Tariffs →
            </Link>
            {isLockedOrg ? (
              <span className="inline-flex min-h-[44px] max-w-full items-center truncate rounded-sm border border-border bg-surface px-4 text-sm font-semibold text-soil">
                {hub.name} ({hub.block})
              </span>
            ) : (
              <Select
                aria-label="Viewing as storage hub"
                value={hub.hub_id}
                onChange={(e) => setProviderId('hubId', e.target.value)}
                wrapperClassName="min-w-[230px]"
                options={hubs.map((h) => ({ value: h.hub_id, label: `${h.name} (${h.block})` }))}
              />
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 divide-y divide-border/70 overflow-hidden rounded-[20px] bg-surface shadow-xs ring-1 ring-inset ring-border/75 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Pending Requests</div>
          <div className={`mt-1 sz-num text-2xl font-extrabold ${pendingReqCount > 0 ? 'text-ochre' : 'text-ink'}`}>{pendingReqCount}</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Booked / Stored</div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-moss-dark">{activeStoredCount}</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Active Space Load</div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-ink">{usedLoadQ.toFixed(1)} / {totalCapQ.toFixed(1)} q</div>
        </div>
      </div>

      <SegmentedControl
        ariaLabel="Filter storage bookings by status"
        value={statusFilter}
        onChange={setStatusFilter}
        options={[
          { id: 'ALL', label: 'All Bookings', badge: bookings.length + wfBookings.length },
          { id: 'REQUESTED', label: 'Pending', badge: pendingReqCount },
          { id: 'ACTIVE', label: 'Stored / Approved', badge: activeStoredCount },
          { id: 'CLOSED', label: 'Released / Closed' },
        ]}
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadBookings()} />}

      {initialLoading && bookings.length === 0 && wfBookings.length === 0 ? (
        <SkeletonCard rows={4} />
      ) : visibleFarmerBookings.length === 0 && visibleWfBookings.length === 0 ? (
        <EmptyState
          title="No matching storage bookings"
          description="Incoming storage requests from farmers or aggregators appear here."
        />
      ) : visibleFarmerBookings.length > 0 ? (
        <div className="space-y-3">
          {visibleFarmerBookings.map((b) => {
            const ch = hub.chambers.find((c) => c.chamber_id === b.provider_id);
            const hubFree = hub.chambers.reduce(
              (s, c) => s + Math.max(0, c.capacity_q - c.occupied_q - (c.reserved_q ?? 0)),
              0,
            );
            const freeQ = ch
              ? Math.max(0, Number((ch.capacity_q - ch.occupied_q - (ch.reserved_q ?? 0)).toFixed(1)))
              : Number(hubFree.toFixed(1));
            const hasSpace = freeQ >= b.quantity_q;
            return (
              <Card key={b.booking_id}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <CropVisual crop={b.crop} size="sm" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-base font-bold text-ink">
                          <span className="capitalize">{b.crop}</span> · <span className="sz-num">{b.quantity_q} q</span>
                        </span>
                        <StatusPill
                          status={
                            b.status === 'REJECTED'
                              ? 'RED'
                              : b.status === 'REQUESTED'
                                ? 'AMBER'
                                : 'GREEN'
                          }
                          label={b.status}
                        />
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">
                        Requester: <strong className="text-ink">{b.requester_name || b.farmer_id}</strong> ({b.requester_type}) ·{' '}
                        Chamber: {b.provider_name} ({freeQ}q free) · {b.duration_days ?? 7} days
                      </p>
                      {b.status === 'REQUESTED' && !hasSpace && (
                        <p className="mt-1 text-xs font-semibold text-brick">
                          Cannot confirm stored: free space ({freeQ}q) is less than {b.quantity_q}q.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {b.status === 'REQUESTED' && (
                      <>
                        <Button
                          variant="primary"
                          disabled={!hasSpace || busyId === b.booking_id}
                          onClick={() => void handleStatus(b.booking_id, 'STORED')}
                        >
                          Confirm stored
                        </Button>
                        <Button
                          variant="warn"
                          disabled={busyId === b.booking_id}
                          onClick={() =>
                            setRejectTarget({
                              kind: 'farmer',
                              id: b.booking_id,
                              label: `${b.quantity_q}q ${b.crop} (${b.requester_name || b.farmer_id})`,
                            })
                          }
                        >
                          Reject
                        </Button>
                      </>
                    )}

                    {b.status === 'STORED' && (
                      <Button
                        variant="secondary"
                        disabled={busyId === b.booking_id}
                        onClick={() => void handleStatus(b.booking_id, 'TAKEN_OUT')}
                      >
                        Mark taken out
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : null}

      {visibleWfBookings.length > 0 && (
        <div className="space-y-3 pt-2">
          <h2 className="font-heading text-base font-semibold text-soil">
            Consignment &amp; Direct Storage Requests ({visibleWfBookings.length})
          </h2>
          {visibleWfBookings.map((wb) => (
            <Card key={wb.booking_id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-heading text-base font-bold text-ink">
                      <span className="font-mono">{wb.booking_id}</span> · <span className="capitalize">{wb.crop}</span> · <span className="sz-num">{wb.requested_qty_q} q</span>
                    </span>
                    <StatusPill
                      status={
                        wb.status === 'REJECTED' || wb.status === 'CANCELLED'
                          ? 'RED'
                          : wb.status === 'REQUESTED'
                            ? 'AMBER'
                            : 'GREEN'
                      }
                      label={friendlyStatus(wb.status)}
                    />
                  </div>
                  <p className="mt-1 text-sm text-ink-muted">
                    Farmer: <strong>{wb.farmer_name}</strong> · Chamber: {wb.chamber_id} · {wb.duration_days} days
                    {wb.consignment_id ? ` · Consignment ${wb.consignment_id}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {wb.status === 'REQUESTED' && (
                    <>
                      <Select
                        aria-label={`Assign chamber for ${wb.booking_id}`}
                        value={chamberChoices[wb.booking_id] ?? wb.chamber_id}
                        onChange={(e) =>
                          setChamberChoices((prev) => ({ ...prev, [wb.booking_id]: e.target.value }))
                        }
                        wrapperClassName="min-w-[210px]"
                        options={hub.chambers.map((c) => {
                          const free = Math.max(0, c.capacity_q - c.occupied_q - (c.reserved_q ?? 0));
                          return {
                            value: c.chamber_id,
                            label: `${c.name} (${c.temp_c}°C • ${free.toFixed(0)}q free)`,
                          };
                        })}
                      />
                      <Button
                        variant="primary"
                        loading={busyId === wb.booking_id}
                        disabled={busyId === wb.booking_id}
                        onClick={() => void handleWfStatus(wb.booking_id, 'APPROVED', chamberChoices[wb.booking_id] ?? wb.chamber_id)}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="warn"
                        disabled={busyId === wb.booking_id}
                        onClick={() =>
                          setRejectTarget({
                            kind: 'wf',
                            id: wb.booking_id,
                            label: `${wb.requested_qty_q}q ${wb.crop} (${wb.farmer_name})`,
                          })
                        }
                      >
                        Reject
                      </Button>
                    </>
                  )}
                  {wb.status === 'APPROVED' && (
                    <Button
                      variant="primary"
                      loading={busyId === wb.booking_id}
                      disabled={busyId === wb.booking_id}
                      onClick={() => void handleWfStatus(wb.booking_id, 'RECEIVED_IN_STORAGE')}
                    >
                      Mark Received
                    </Button>
                  )}
                  {(wb.status === 'RECEIVED_IN_STORAGE' || wb.status === 'RELEASE_REQUESTED') && (
                    <Button
                      variant="secondary"
                      loading={busyId === wb.booking_id}
                      disabled={busyId === wb.booking_id}
                      onClick={() => void handleWfStatus(wb.booking_id, 'RELEASED')}
                    >
                      Release Stock
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {rejectTarget && (
        <ConfirmationDialog
          open={Boolean(rejectTarget)}
          onClose={() => {
            if (!busyId) setRejectTarget(null);
          }}
          onConfirm={async () => {
            const target = rejectTarget;
            if (target.kind === 'farmer') {
              await handleStatus(target.id, 'REJECTED');
            } else {
              await handleWfStatus(target.id, 'REJECTED');
            }
            setRejectTarget(null);
          }}
          title="Reject Storage Request"
          message={`Reject storage booking request for ${rejectTarget.label}? Reserved chamber space will be released.`}
          confirmLabel="Reject Booking"
          cancelLabel="Keep Pending"
          variant="warn"
          loading={busyId === rejectTarget.id}
          error={error}
        />
      )}
    </div>
  );
};

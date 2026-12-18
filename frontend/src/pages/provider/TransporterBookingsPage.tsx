import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Breadcrumbs, Button, Card, ConfirmationDialog, CropVisual, EmptyState, ErrorState, PageHeader, Select, SkeletonCard, StatusPill, Tabs } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { FarmerBookingRecord, TransporterInfo } from '../../types/shelfzero';
import { friendlyStatus } from '../../utils/friendlyNames';

export const TransporterBookingsPage: React.FC = () => {
  const { authSession, providerIds, setProviderId, refreshState, tickCount } = useShelfZeroState();
  const isLockedOrg = Boolean(authSession?.role === 'transport' && authSession?.org_id);
  const activeOwnerId = isLockedOrg && authSession?.org_id ? authSession.org_id : providerIds.transporterId;

  const [transporters, setTransporters] = useState<TransporterInfo[]>([]);
  const activeTrObj = transporters.find((tr) => tr.owner_id === activeOwnerId);
  const [bookings, setBookings] = useState<FarmerBookingRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [rejectConfirm, setRejectConfirm] = useState<FarmerBookingRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [trns, list] = await Promise.all([
        shelfZeroApi.getTransporters(),
        shelfZeroApi.getOwnerTransportBookings(activeOwnerId),
      ]);
      setTransporters(trns);
      setBookings(list);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load bookings');
    } finally {
      setLoading(false);
    }
  }, [activeOwnerId]);

  useEffect(() => {
    void load();
  }, [load, tickCount]);

  useEffect(() => {
    const id = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(id);
  }, [load]);

  const handleStatus = async (bookingId: string, status: string) => {
    setBusyId(bookingId);
    setError(null);
    try {
      await shelfZeroApi.updateBookingStatus(bookingId, status);
      await Promise.all([load(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update booking');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="sz-shell">
      <Breadcrumbs items={[{ label: 'Transport & Fleet', to: '/transport/trips' }, { label: 'Bookings & Delivery' }]} />
      <PageHeader
        title="Bookings & Delivery"
        subtitle="Accept or reject shared truck requests and update delivery progress (Booked → In Transit → Delivered)."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/transport/trips"
              className="inline-flex min-h-[44px] items-center rounded-sm border border-moss/40 bg-moss-tint px-4 text-xs font-semibold text-moss transition-colors hover:bg-moss hover:text-on-moss"
            >
              ← Manage Trips &amp; Fleet
            </Link>
            {isLockedOrg ? (
              <span className="inline-flex min-h-[44px] max-w-full items-center truncate rounded-full border border-border bg-surface px-4 text-sm font-semibold text-soil">
                {activeTrObj ? `${activeTrObj.name} (${activeTrObj.village})` : activeOwnerId}
              </span>
            ) : (
              <Select
                aria-label="Viewing as transporter"
                value={activeOwnerId}
                onChange={(e) => setProviderId('transporterId', e.target.value)}
                options={transporters.map((tr) => ({
                  value: tr.owner_id,
                  label: `${tr.name} (${tr.village})`,
                }))}
                wrapperClassName="min-w-[240px]"
              />
            )}
          </div>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void load()} />}

      <div className="grid grid-cols-2 divide-x divide-y divide-border/70 overflow-hidden rounded-[20px] bg-surface shadow-xs ring-1 ring-inset ring-border/75 sm:grid-cols-4 sm:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">New Requests</div>
          <div className={`mt-1 sz-num text-2xl font-extrabold ${bookings.some((b) => b.status === 'REQUESTED') ? 'text-ochre' : 'text-ink'}`}>
            {bookings.filter((b) => b.status === 'REQUESTED').length}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Booked</div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-ink">
            {bookings.filter((b) => b.status === 'BOOKED').length}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">In Transit</div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-sky-700">
            {bookings.filter((b) => b.status === 'IN_TRANSIT').length}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Delivered</div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-moss-dark">
            {bookings.filter((b) => b.status === 'DELIVERED').length}
          </div>
        </div>
      </div>

      <Tabs
        variant="segmented"
        ariaLabel="Filter transport bookings"
        activeId={statusFilter}
        onChange={setStatusFilter}
        items={[
          { id: 'ALL', label: 'All Bookings', badge: bookings.length },
          { id: 'REQUESTED', label: 'New Requests', badge: bookings.filter((b) => b.status === 'REQUESTED').length },
          { id: 'ACTIVE', label: 'Booked / Transit', badge: bookings.filter((b) => b.status === 'BOOKED' || b.status === 'IN_TRANSIT').length },
          { id: 'DELIVERED', label: 'Delivered', badge: bookings.filter((b) => b.status === 'DELIVERED').length },
        ]}
      />

      {loading ? (
        <div className="space-y-3">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : bookings.length === 0 ? (
        <EmptyState
          title="No transport requests yet"
          description="When a farmer or aggregator books space on one of your trips, the request appears here."
        />
      ) : (
        <div className="space-y-3">
          {bookings
            .filter((b) => {
              if (statusFilter === 'REQUESTED') return b.status === 'REQUESTED';
              if (statusFilter === 'ACTIVE') return b.status === 'BOOKED' || b.status === 'IN_TRANSIT';
              if (statusFilter === 'DELIVERED') return b.status === 'DELIVERED';
              return true;
            })
            .map((b) => (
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
                        label={friendlyStatus(b.status)}
                      />
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      Requester: <strong className="text-ink">{b.requester_name || b.farmer_id}</strong> ({b.requester_type}) ·{' '}
                      Pickup: {b.pickup_location || 'Nashik'} · Trip: {b.provider_id}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {b.requester_phone && (
                    <a
                      href={`tel:${b.requester_phone.replace(/[^+\d]/g, '')}`}
                      className="inline-flex min-h-[40px] items-center rounded-[10px] border border-border bg-bg px-3.5 text-xs font-semibold text-ink hover:border-moss"
                    >
                      Call {b.requester_type === 'aggregator' ? 'aggregator' : 'farmer'}
                    </a>
                  )}

                  {b.status === 'REQUESTED' && (
                    <>
                      <Button
                        variant="primary"
                        disabled={busyId === b.booking_id}
                        onClick={() => void handleStatus(b.booking_id, 'BOOKED')}
                      >
                        Accept
                      </Button>
                      <Button
                        variant="warn"
                        disabled={busyId === b.booking_id}
                        onClick={() => setRejectConfirm(b)}
                      >
                        Reject
                      </Button>
                    </>
                  )}

                  {b.status === 'BOOKED' && (
                    <Button
                      variant="primary"
                      disabled={busyId === b.booking_id}
                      onClick={() => void handleStatus(b.booking_id, 'IN_TRANSIT')}
                    >
                      Mark In Transit
                    </Button>
                  )}

                  {b.status === 'IN_TRANSIT' && (
                    <Button
                      variant="primary"
                      disabled={busyId === b.booking_id}
                      onClick={() => void handleStatus(b.booking_id, 'DELIVERED')}
                    >
                      Mark Delivered
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(rejectConfirm)}
        onClose={() => setRejectConfirm(null)}
        onConfirm={async () => {
          if (!rejectConfirm) return;
          const id = rejectConfirm.booking_id;
          setRejectConfirm(null);
          await handleStatus(id, 'REJECTED');
        }}
        title="Reject transport request?"
        message={
          rejectConfirm
            ? `Decline ${rejectConfirm.quantity_q} q of ${rejectConfirm.crop} requested by ${rejectConfirm.requester_name || rejectConfirm.farmer_id}? Reserved truck capacity will be released back to free space.`
            : ''
        }
        confirmLabel="Reject Booking"
        variant="danger"
        loading={Boolean(rejectConfirm && busyId === rejectConfirm.booking_id)}
      />
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CropVisual, EmptyState, PageHeader, StatusPill } from '../../components/ui';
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
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load bookings');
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
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        title="Bookings & Delivery"
        subtitle="Accept or reject shared truck requests and update delivery progress (Booked → In Transit → Delivered)."
        action={
          isLockedOrg ? (
            <span className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold text-soil">
              {activeTrObj ? `${activeTrObj.name} (${activeTrObj.village})` : activeOwnerId}
            </span>
          ) : (
            <label className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-semibold text-soil">
              <span>Viewing as:</span>
              <select
                aria-label="Viewing as transporter"
                value={activeOwnerId}
                onChange={(e) => setProviderId('transporterId', e.target.value)}
                className="bg-transparent text-ink outline-none"
              >
                {transporters.map((tr) => (
                  <option key={tr.owner_id} value={tr.owner_id}>
                    {tr.name} ({tr.village})
                  </option>
                ))}
              </select>
            </label>
          )
        }
      />

      {error && (
        <div className="rounded-[14px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}

      {/* Dispatch Queue Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border/75 bg-surface px-5 py-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-6 text-sm">
          <div>
            <span className="text-ink-muted">New Requests: </span>
            <strong className="tabular-nums text-ochre">
              {bookings.filter((b) => b.status === 'REQUESTED').length}
            </strong>
          </div>
          <div>
            <span className="text-ink-muted">Booked: </span>
            <strong className="tabular-nums text-ink">
              {bookings.filter((b) => b.status === 'BOOKED').length}
            </strong>
          </div>
          <div>
            <span className="text-ink-muted">In Transit: </span>
            <strong className="tabular-nums text-moss-dark">
              {bookings.filter((b) => b.status === 'IN_TRANSIT').length}
            </strong>
          </div>
          <div>
            <span className="text-ink-muted">Delivered: </span>
            <strong className="tabular-nums text-ink">
              {bookings.filter((b) => b.status === 'DELIVERED').length}
            </strong>
          </div>
        </div>
        <Link
          to="/transport/trips"
          className="inline-flex min-h-[40px] items-center rounded-[10px] border border-moss/40 bg-moss-tint px-4 text-xs font-semibold text-moss-dark transition-colors hover:bg-moss hover:text-surface"
        >
          ← Manage Trips &amp; Fleet
        </Link>
      </div>

      {bookings.length === 0 ? (
        <EmptyState
          title="No transport requests yet"
          description="When a farmer or aggregator books space on one of your trips, the request appears here."
        />
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => (
            <Card key={b.booking_id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <CropVisual crop={b.crop} size="sm" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-heading text-base font-bold capitalize text-ink">
                        {b.crop} · {b.quantity_q} q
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
                        onClick={() => void handleStatus(b.booking_id, 'REJECTED')}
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
    </div>
  );
};

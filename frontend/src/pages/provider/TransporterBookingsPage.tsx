import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, EmptyState, PageHeader, StatusPill } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { FarmerBookingRecord, TransporterInfo } from '../../types/shelfzero';

export const TransporterBookingsPage: React.FC = () => {
  const { providerIds, setProviderId, refreshState, tickCount } = useShelfZeroState();
  const activeOwnerId = providerIds.transporterId;

  const [transporters, setTransporters] = useState<TransporterInfo[]>([]);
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
        }
      />

      {error && (
        <div className="rounded-[14px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}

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
                      label={b.status}
                    />
                  </div>
                  <p className="mt-1 text-sm text-ink-muted">
                    Requester: <strong>{b.requester_name || b.farmer_id}</strong> ({b.requester_type}) ·{' '}
                    Pickup: {b.pickup_location || 'Nashik'} · Trip: {b.provider_id}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {b.requester_phone && (
                    <a
                      href={`tel:${b.requester_phone.replace(/[^+\d]/g, '')}`}
                      className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-bg px-4 text-sm font-semibold text-soil hover:border-moss"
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

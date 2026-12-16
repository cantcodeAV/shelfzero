import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, EmptyState, PageHeader, StatusPill } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { FarmerBookingRecord } from '../../types/shelfzero';

export const StorageBookingsPage: React.FC = () => {
  const { hubs, providerIds, setProviderId, refreshState, tickCount } = useShelfZeroState();
  const activeHubId = providerIds.hubId;
  const hub = hubs.find((h) => h.hub_id === activeHubId) ?? hubs[0];

  const [bookings, setBookings] = useState<FarmerBookingRecord[]>([]);
  const [acceptedIds, setAcceptedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    if (!hub) return;
    try {
      const list = await shelfZeroApi.getHubBookings(hub.hub_id);
      setBookings(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load bookings');
    }
  }, [hub]);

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

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        title="Storage Bookings"
        subtitle="Review incoming storage requests from farmers and aggregators, confirm intake, and mark taken out."
        action={
          <label className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-semibold text-soil">
            <span>Viewing as:</span>
            <select
              aria-label="Viewing as storage hub"
              value={hub.hub_id}
              onChange={(e) => setProviderId('hubId', e.target.value)}
              className="bg-transparent text-ink outline-none"
            >
              {hubs.map((h) => (
                <option key={h.hub_id} value={h.hub_id}>
                  {h.name} ({h.block})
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
          title="No booking requests for this hub"
          description="Incoming storage requests from farmers or aggregators will appear here."
        />
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => {
            const ch = hub.chambers.find((c) => c.chamber_id === b.provider_id);
            const freeQ = ch ? Math.max(0, Number((ch.capacity_q - ch.occupied_q).toFixed(1))) : 0;
            const hasSpace = freeQ >= b.quantity_q;
            return (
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
                      {acceptedIds[b.booking_id] && b.status === 'REQUESTED' && (
                        <StatusPill status="GREEN" label="Accepted (awaiting arrival)" />
                      )}
                    </div>
                    <p className="mt-1 text-sm text-ink-muted">
                      Requester: <strong>{b.requester_name || b.farmer_id}</strong> ({b.requester_type}) ·{' '}
                      Chamber: {b.provider_name} ({freeQ}q free) · Duration: {b.duration_days ?? 7} days
                    </p>
                    {b.status === 'REQUESTED' && !hasSpace && (
                      <p className="mt-1 text-xs font-semibold text-brick">
                        Cannot confirm stored: free space ({freeQ}q) is less than {b.quantity_q}q.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {b.status === 'REQUESTED' && (
                      <>
                        {!acceptedIds[b.booking_id] && (
                          <Button
                            variant="secondary"
                            onClick={() =>
                              setAcceptedIds((p) => ({ ...p, [b.booking_id]: true }))
                            }
                          >
                            Accept
                          </Button>
                        )}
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
                          onClick={() => void handleStatus(b.booking_id, 'REJECTED')}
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
      )}
    </div>
  );
};

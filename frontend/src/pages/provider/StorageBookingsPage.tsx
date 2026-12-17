import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CropVisual, EmptyState, PageHeader, StatusPill } from '../../components/ui';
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
  const [error, setError] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    if (!hub) return;
    try {
      const [list, allWf] = await Promise.all([
        shelfZeroApi.getHubBookings(hub.hub_id),
        shelfZeroApi.listStorageBookings().catch(() => [] as StorageBookingRecord[]),
      ]);
      setBookings(list);
      setWfBookings(allWf.filter((b) => b.hub_id === hub.hub_id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load bookings');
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

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        title="Storage Bookings"
        subtitle="Review incoming storage requests from farmers and aggregators, confirm intake, and mark taken out."
        action={
          isLockedOrg ? (
            <span className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold text-soil">
              {hub.name} ({hub.block})
            </span>
          ) : (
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
          )
        }
      />

      {/* Bookings Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border/75 bg-surface px-5 py-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-6 text-sm">
          <div>
            <span className="text-ink-muted">Pending Requests: </span>
            <strong className="tabular-nums text-ochre">
              {bookings.filter((b) => b.status === 'REQUESTED').length +
                wfBookings.filter((wb) => wb.status === 'REQUESTED').length}
            </strong>
          </div>
          <div>
            <span className="text-ink-muted">Booked / Stored: </span>
            <strong className="tabular-nums text-moss-dark">
              {bookings.filter((b) => b.status === 'BOOKED' || b.status === 'STORED').length +
                wfBookings.filter((wb) => wb.status === 'APPROVED' || wb.status === 'RECEIVED_IN_STORAGE').length}
            </strong>
          </div>
          <div>
            <span className="text-ink-muted">Active Space Load: </span>
            <strong className="tabular-nums text-ink">
              {hub.chambers.reduce((s, c) => s + c.occupied_q + Number(c.reserved_q ?? 0), 0).toFixed(1)} /{' '}
              {hub.chambers.reduce((s, c) => s + c.capacity_q, 0).toFixed(1)} q
            </strong>
          </div>
        </div>
        <Link
          to="/store/details"
          className="inline-flex min-h-[40px] items-center rounded-[10px] border border-moss/40 bg-moss-tint px-4 text-xs font-semibold text-moss-dark transition-colors hover:bg-moss hover:text-surface"
        >
          Chambers &amp; Tariffs →
        </Link>
      </div>

      {error && (
        <div className="rounded-[12px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}

      {bookings.length === 0 && wfBookings.length === 0 ? (
        <EmptyState
          title="No booking requests for this hub"
          description="Incoming storage requests from farmers or aggregators will appear here."
        />
      ) : bookings.length > 0 ? (
        <div className="space-y-3">
          {bookings.map((b) => {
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
      ) : null}

      {wfBookings.length > 0 && (
        <div className="space-y-3 pt-2">
          <h2 className="font-heading text-base font-semibold text-soil">
            Consignment &amp; Direct Storage Requests ({wfBookings.length})
          </h2>
          {wfBookings.map((wb) => (
            <Card key={wb.booking_id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-heading text-base font-bold capitalize text-ink">
                      {wb.booking_id} · {wb.crop} · {wb.requested_qty_q} q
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
                      <select
                        aria-label={`Assign chamber for ${wb.booking_id}`}
                        value={chamberChoices[wb.booking_id] ?? wb.chamber_id}
                        onChange={(e) =>
                          setChamberChoices((prev) => ({ ...prev, [wb.booking_id]: e.target.value }))
                        }
                        className="min-h-[38px] rounded-[10px] border border-border bg-bg px-2.5 text-xs font-semibold text-ink"
                      >
                        {hub.chambers.map((c) => {
                          const free = Math.max(0, c.capacity_q - c.occupied_q - (c.reserved_q ?? 0));
                          return (
                            <option key={c.chamber_id} value={c.chamber_id}>
                              {c.name} ({c.temp_c}°C • {free.toFixed(0)}q free)
                            </option>
                          );
                        })}
                      </select>
                      <Button
                        variant="primary"
                        disabled={busyId === wb.booking_id}
                        onClick={() => void handleWfStatus(wb.booking_id, 'APPROVED', chamberChoices[wb.booking_id] ?? wb.chamber_id)}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="warn"
                        disabled={busyId === wb.booking_id}
                        onClick={() => void handleWfStatus(wb.booking_id, 'REJECTED')}
                      >
                        Reject
                      </Button>
                    </>
                  )}
                  {wb.status === 'APPROVED' && (
                    <Button
                      variant="primary"
                      disabled={busyId === wb.booking_id}
                      onClick={() => void handleWfStatus(wb.booking_id, 'RECEIVED_IN_STORAGE')}
                    >
                      Mark Received
                    </Button>
                  )}
                  {(wb.status === 'RECEIVED_IN_STORAGE' || wb.status === 'RELEASE_REQUESTED') && (
                    <Button
                      variant="secondary"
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
    </div>
  );
};

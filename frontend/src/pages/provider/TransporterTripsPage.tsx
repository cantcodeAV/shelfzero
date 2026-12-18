import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AgriRadarMap } from '../../components/map/AgriRadarMap';
import { Breadcrumbs, Button, Card, CropVisual, EmptyState, ErrorState, Input, Modal, ModalCloseButton, PageHeader, Select, SkeletonCard, StatusPill, ToastBanner } from '../../components/ui';

function formatLocalDatetimeOffset(hoursAhead: number): string {
  const dt = new Date(Date.now() + hoursAhead * 3600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { CropType, SharedTripView, TransporterInfo } from '../../types/shelfzero';
import { friendlyDateTime, friendlyPlace } from '../../utils/friendlyNames';

export const TransporterTripsPage: React.FC = () => {
  const { authSession, lots, hubs, markets, trucks, secondaryBuyers, setSelectedLotId, providerIds, setProviderId, tickCount } = useShelfZeroState();
  const isLockedOrg = Boolean(authSession?.role === 'transport' && authSession?.org_id);
  const activeOwnerId = isLockedOrg && authSession?.org_id ? authSession.org_id : providerIds.transporterId;

  const [transporters, setTransporters] = useState<TransporterInfo[]>([]);
  const activeTrObj = transporters.find((tr) => tr.owner_id === activeOwnerId);
  const [trips, setTrips] = useState<SharedTripView[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [creatingTrip, setCreatingTrip] = useState<boolean>(false);
  const [addModalOpen, setAddModalOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCap, setEditCap] = useState<string>('');
  const [editPriceQ, setEditPriceQ] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add trip form
  const [originVillage, setOriginVillage] = useState('Pimpalgaon Baswant');
  const [destId, setDestId] = useState('APMC-PUNE');
  const [departureTs, setDepartureTs] = useState(() => formatLocalDatetimeOffset(1));
  const [arrivalTs, setArrivalTs] = useState(() => formatLocalDatetimeOffset(6));
  const [capacityQ, setCapacityQ] = useState('20');
  const [priceQ, setPriceQ] = useState('200');
  const [priceCrate, setPriceCrate] = useState('50');
  const [tripMode, setTripMode] = useState<'Solo' | 'Shared'>('Shared');
  const [driverName, setDriverName] = useState('Raju Shinde');
  const [driverPhone, setDriverPhone] = useState('+91-90000-00001');
  const [cargoCrop, setCargoCrop] = useState<CropType>('tomato');
  const [cargoQty, setCargoQty] = useState('0');

  const load = useCallback(async () => {
    try {
      const [trns, list] = await Promise.all([
        shelfZeroApi.getTransporters(),
        shelfZeroApi.getOwnerTrips(activeOwnerId),
      ]);
      setTransporters(trns);
      setTrips(list);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load trips');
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

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingTrip) return;
    setError(null);
    setNotice(null);
    setCreatingTrip(true);
    const loadedQty = Number(cargoQty) || 0;
    try {
      const created = await shelfZeroApi.createSharedTrip({
        owner_id: activeOwnerId,
        origin_village: originVillage.trim(),
        destination_id: destId,
        departure_ts: departureTs,
        arrival_ts: arrivalTs,
        capacity_q: Number(capacityQ) || 20,
        price_inr_per_q: Number(priceQ) || 200,
        price_inr_per_crate: Number(priceCrate) || 50,
        trip_mode: tripMode,
        driver_name: driverName.trim(),
        driver_phone: driverPhone.trim(),
        loaded_cargo: loadedQty > 0 ? [{ crop: cargoCrop, quantity_q: loadedQty }] : [],
      });
      setNotice(`Trip ${created.trip_id} added (${created.free_q}q available).`);
      setAddModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add trip');
    } finally {
      setCreatingTrip(false);
    }
  };

  const handleSaveEdit = async (tripId: string) => {
    setError(null);
    try {
      await shelfZeroApi.updateSharedTrip(tripId, {
        capacity_q: Number(editCap) || undefined,
        price_inr_per_q: Number(editPriceQ) || undefined,
      });
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update trip');
    }
  };

  return (
    <div className="sz-shell">
      <Breadcrumbs items={[{ label: 'Transport & Fleet', to: '/transport/trips' }, { label: 'My Trips' }]} />
      <PageHeader
        eyebrow="Fleet & Route Operations"
        title="My Trips"
        subtitle="Manage scheduled corridor trips, track live free capacity, and pool partial farmer loads."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            {isLockedOrg ? (
              <span className="inline-flex min-h-[40px] items-center rounded-[10px] border border-border bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs">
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
            <Button variant="primary" onClick={() => setAddModalOpen(true)}>
              + Schedule New Trip
            </Button>
          </div>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void load()} />}
      {notice && (
        <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      {/* Sahyadri Corridor Visual Strip + Hairline Fleet Telemetry Bar */}
      <section className="overflow-hidden rounded-[22px] bg-surface shadow-sm ring-1 ring-inset ring-border/75">
        <div className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden bg-[#0E3621] px-6 py-5 text-white">
          <img
            src="/images/reefer-freight-corridor.jpg"
            alt="Refrigerated agricultural freight corridor along Sahyadri hills"
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover opacity-65 sm:w-2/3"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B2B1A] via-[#0E3621]/92 to-[#0E3621]/25" />
          <div className="relative z-10">
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-200/90">
              Sahyadri Cold Freight Corridor
            </div>
            <div className="mt-0.5 sz-editorial-title text-xl font-bold tracking-tight sm:text-2xl">
              {activeTrObj ? activeTrObj.name : 'Active Corridor Fleet'}
            </div>
            <p className="mt-0.5 text-xs text-emerald-100/90">
              Pooled pickup routes linking Nashik harvest hubs directly to Pune &amp; Mumbai markets.
            </p>
          </div>
          <Link
            to="/transport/bookings"
            className="relative z-10 inline-flex min-h-[38px] items-center rounded-full border border-white/25 bg-black/25 px-4 text-xs font-bold text-white backdrop-blur-sm transition-colors hover:bg-white hover:text-[#0E3621]"
          >
            Open Dispatch Queue →
          </Link>
        </div>

        <div className="grid grid-cols-2 divide-x divide-y divide-border/70 sm:grid-cols-4 sm:divide-y-0">
          <div className="px-5 py-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Active Trips</div>
            <div className="mt-1 sz-num text-2xl font-extrabold text-ink">{trips.length}</div>
            <div className="text-[11px] text-ink-muted">Published corridor runs</div>
          </div>
          <div className="px-5 py-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Free Capacity</div>
            <div className="mt-1 sz-num text-2xl font-extrabold text-moss">
              {trips.reduce((s, t) => s + t.free_q, 0).toFixed(1)} q
            </div>
            <div className="text-[11px] text-ink-muted">Open space for pooling</div>
          </div>
          <div className="px-5 py-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Fleet Utilized</div>
            <div className="mt-1 sz-num text-2xl font-extrabold text-ink">
              {trips.reduce((s, t) => s + Math.max(0, t.capacity_q - t.free_q), 0).toFixed(1)} /{' '}
              {trips.reduce((s, t) => s + t.capacity_q, 0).toFixed(1)} q
            </div>
            <div className="text-[11px] text-ink-muted">Assigned cargo weight</div>
          </div>
          <div className="flex items-center justify-between px-5 py-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Dispatch Queue</div>
              <Link to="/transport/bookings" className="mt-1 inline-block text-sm font-bold text-moss hover:underline">
                Open Booking Requests →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Add Trip Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Schedule New Corridor Trip"
        maxWidthClass="max-w-3xl"
      >
        <div className="overflow-y-auto p-5">
          <div className="flex items-center justify-between border-b border-border/60 pb-3">
            <div>
              <h2 className="font-heading text-lg font-bold text-ink">Schedule New Corridor Trip</h2>
              <p className="text-xs text-ink-muted">Publish available truck space, timings, and freight rate.</p>
            </div>
            <ModalCloseButton onClick={() => setAddModalOpen(false)} />
          </div>
          <form onSubmit={(e) => void handleCreateTrip(e)} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            label="Starting village"
            type="text"
            value={originVillage}
            onChange={(e) => setOriginVillage(e.target.value)}
            required
          />
          <Select
            label="Destination mandi"
            value={destId}
            onChange={(e) => setDestId(e.target.value)}
            options={
              markets.length > 0
                ? markets.map((m) => ({ value: m.market_id, label: m.name }))
                : [
                    { value: 'APMC-PUNE', label: 'Pune Gultekdi Mandi' },
                    { value: 'APMC-MUM', label: 'Mumbai Vashi Mandi' },
                    { value: 'APMC-NSK', label: 'Nashik Mandi' },
                    { value: 'APMC-LSG', label: 'Lasalgaon Mandi' },
                  ]
            }
          />
          <Input
            label="Departure time"
            type="datetime-local"
            value={departureTs}
            onChange={(e) => setDepartureTs(e.target.value)}
            required
          />
          <Input
            label="Expected arrival"
            type="datetime-local"
            value={arrivalTs}
            onChange={(e) => setArrivalTs(e.target.value)}
            required
          />
          <Input
            label="Capacity (q)"
            type="number"
            min="1"
            value={capacityQ}
            onChange={(e) => setCapacityQ(e.target.value)}
            required
          />
          <Input
            label="Price ₹/quintal"
            type="number"
            min="0"
            value={priceQ}
            onChange={(e) => {
              setPriceQ(e.target.value);
              setPriceCrate(String(Math.round((Number(e.target.value) || 0) * 0.25)));
            }}
            required
          />
          <Input
            label="Price ₹/crate (25kg)"
            type="number"
            min="0"
            value={priceCrate}
            onChange={(e) => setPriceCrate(e.target.value)}
            required
          />
          <Select
            label="Mode"
            value={tripMode}
            onChange={(e) => setTripMode(e.target.value as 'Solo' | 'Shared')}
            options={[
              { value: 'Shared', label: 'Shared' },
              { value: 'Solo', label: 'Solo' },
            ]}
          />
          <Input
            label="Driver name"
            type="text"
            value={driverName}
            onChange={(e) => setDriverName(e.target.value)}
            required
          />
          <Input
            label="Driver phone"
            type="text"
            value={driverPhone}
            onChange={(e) => setDriverPhone(e.target.value)}
            required
          />
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-ink-muted">
              Loaded cargo (crop &amp; q)
            </span>
            <div className="flex gap-1.5">
              <Select
                aria-label="Loaded cargo crop"
                value={cargoCrop}
                onChange={(e) => setCargoCrop(e.target.value as CropType)}
                options={[
                  { value: 'tomato', label: 'Tomato' },
                  { value: 'onion', label: 'Onion' },
                  { value: 'potato', label: 'Potato' },
                ]}
                wrapperClassName="flex-1"
              />
              <Input
                aria-label="Loaded cargo quantity"
                type="number"
                min="0"
                step="0.5"
                value={cargoQty}
                onChange={(e) => setCargoQty(e.target.value)}
                wrapperClassName="w-24"
              />
            </div>
          </div>
          <div className="flex items-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setAddModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={creatingTrip} className="flex-1">
              Publish Trip
            </Button>
          </div>
        </form>
        </div>
      </Modal>

      {/* Map-Anchored Corridor Fleet Workbench (5/7 Split) */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Left 5 Cols: Corridor Route Map */}
        <section className="overflow-hidden rounded-[20px] bg-surface shadow-xs ring-1 ring-inset ring-border/75 xl:sticky xl:top-20 xl:col-span-5">
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
            <div>
              <h2 className="font-heading text-sm font-bold text-ink">Nashik — Pune/Mumbai Route Map</h2>
              <p className="text-[11px] text-ink-muted">Pickup hubs, APMC markets &amp; scheduled route links</p>
            </div>
            <StatusPill status="GREEN" label="Corridor View" />
          </div>
          <div className="h-[460px] w-full">
            <AgriRadarMap
              lots={lots}
              hubs={hubs}
              markets={markets}
              trucks={trucks}
              secondaryBuyers={secondaryBuyers}
              onSelectLot={(id) => setSelectedLotId(id)}
            />
          </div>
        </section>

        {/* Right 7 Cols: Scheduled Trip Manifests */}
        <section className="space-y-4 xl:col-span-7">
          {loading ? (
            <div className="space-y-3">
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : trips.length === 0 ? (
            <EmptyState title="No trips yet" description="Click Schedule New Trip above to add your first trip." />
          ) : (
            <div className="space-y-4">
          {trips.map((tr) => {
            const usedQ = Math.max(0, tr.capacity_q - tr.free_q);
            const loadPct = Math.min(100, Math.round((usedQ / Math.max(1, tr.capacity_q)) * 100));
            const estFreightEarnings = Math.round(usedQ * tr.price_inr_per_q);
            return (
            <Card key={tr.trip_id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-heading text-lg font-bold text-ink">
                      {tr.origin_village} → {friendlyPlace(tr.destination_id)}
                    </h3>
                    <StatusPill status="GREEN" label={tr.trip_mode} />
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    <span className="font-mono">{tr.trip_id}</span> · Driver: <strong className="text-ink">{tr.driver_name}</strong> ({tr.driver_phone})
                  </p>
                </div>
                <div className="flex items-center gap-5 text-right">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Booked Freight</div>
                    <div className="tabular-nums text-lg font-bold text-ink">
                      ₹{estFreightEarnings.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Space Left</div>
                    <div className="tabular-nums text-xl font-bold text-moss">
                      {tr.free_q} / {tr.capacity_q} q
                    </div>
                  </div>
                </div>
              </div>

              {/* Route Progress Corridor Ribbon */}
              <div className="mt-3.5 flex items-center gap-2 rounded-[12px] bg-moss-tint/40 px-3.5 py-2.5 text-xs">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-moss" />
                <span className="font-semibold text-ink">{tr.origin_village}</span>
                <div className="h-[2px] flex-1 border-t border-dashed border-moss/40" />
                <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-moss-dark">
                  Pooled Pickup Window
                </span>
                <div className="h-[2px] flex-1 border-t border-dashed border-moss/40" />
                <span className="font-semibold text-moss-dark">{friendlyPlace(tr.destination_id)}</span>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-moss bg-surface" />
              </div>

              <div className="mt-3">
                <div className="flex items-center justify-between text-[11px] font-semibold text-ink-muted">
                  <span>Load utilization ({loadPct}%)</span>
                  <span>{usedQ.toFixed(1)} q loaded</span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-border/60">
                  <div
                    className={`h-full rounded-full ${loadPct > 85 ? 'bg-brick' : loadPct > 55 ? 'bg-ochre' : 'bg-moss'}`}
                    style={{ width: `${Math.max(4, loadPct)}%` }}
                  />
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-1 gap-3 rounded-[12px] border border-border/75 bg-bg/60 p-3.5 text-xs text-ink sm:grid-cols-3">
                <div>
                  <span className="text-ink-muted">Schedule:</span>{' '}
                  <strong>{friendlyDateTime(tr.departure_ts)}</strong> → <strong>{friendlyDateTime(tr.arrival_ts)}</strong>
                </div>
                <div>
                  <span className="text-ink-muted">Tariff:</span>{' '}
                  <strong>₹{tr.price_inr_per_q}/q</strong> (₹{tr.price_inr_per_crate}/crate)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-ink-muted">Manifest:</span>
                  {tr.loaded_cargo.length === 0 ? (
                    <span className="text-ink-muted">No cargo loaded yet</span>
                  ) : (
                    tr.loaded_cargo.map((c, idx) => (
                      <span
                        key={`${c.crop}-${idx}`}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-border bg-surface px-2 py-0.5 font-semibold"
                      >
                        <CropVisual crop={c.crop} size="sm" />
                        <span className="capitalize">{c.crop}</span> {c.quantity_q}q
                      </span>
                    ))
                  )}
                </div>
              </div>

              {editingId === tr.trip_id ? (
                <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
                  <Input
                    label="Capacity (q)"
                    type="number"
                    placeholder="Capacity (q)"
                    value={editCap}
                    onChange={(e) => setEditCap(e.target.value)}
                    wrapperClassName="w-28"
                  />
                  <Input
                    label="Price ₹/q"
                    type="number"
                    placeholder="Price ₹/q"
                    value={editPriceQ}
                    onChange={(e) => setEditPriceQ(e.target.value)}
                    wrapperClassName="w-28"
                  />
                  <Button variant="primary" onClick={() => void handleSaveEdit(tr.trip_id)}>
                    Save
                  </Button>
                  <Button variant="secondary" onClick={() => setEditingId(null)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="mt-3 border-t border-border pt-3">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setEditingId(tr.trip_id);
                      setEditCap(String(tr.capacity_q));
                      setEditPriceQ(String(tr.price_inr_per_q));
                    }}
                  >
                    Edit trip
                  </Button>
                </div>
              )}
            </Card>
            );
          })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, EmptyState, PageHeader, StatusPill } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { CropType, SharedTripView, TransporterInfo } from '../../types/shelfzero';
import { friendlyDateTime, friendlyPlace } from '../../utils/friendlyNames';

export const TransporterTripsPage: React.FC = () => {
  const { providerIds, setProviderId, tickCount } = useShelfZeroState();
  const activeOwnerId = providerIds.transporterId;

  const [transporters, setTransporters] = useState<TransporterInfo[]>([]);
  const [trips, setTrips] = useState<SharedTripView[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCap, setEditCap] = useState<string>('');
  const [editPriceQ, setEditPriceQ] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add trip form
  const [originVillage, setOriginVillage] = useState('Pimpalgaon Baswant');
  const [destId, setDestId] = useState('APMC-PUNE');
  const [departureTs, setDepartureTs] = useState('2026-12-17T07:00');
  const [arrivalTs, setArrivalTs] = useState('2026-12-17T12:30');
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
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load trips');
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
    setError(null);
    setNotice(null);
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
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add trip');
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
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        title="My Trips"
        subtitle="Add truck trips with route, timings, capacity and rates, and track live available space."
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
      {notice && (
        <div className="rounded-[14px] border border-moss bg-moss-tint px-4 py-3 text-sm font-semibold text-moss">
          {notice}
        </div>
      )}

      {/* Add Trip Form */}
      <Card>
        <h2 className="mb-3 font-heading text-lg font-semibold text-soil">Add Trip</h2>
        <form onSubmit={(e) => void handleCreateTrip(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <label className="text-xs font-semibold text-ink-muted">
            Starting village
            <input
              type="text"
              value={originVillage}
              onChange={(e) => setOriginVillage(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-bg px-3 text-sm text-ink"
              required
            />
          </label>
          <label className="text-xs font-semibold text-ink-muted">
            Destination mandi
            <select
              value={destId}
              onChange={(e) => setDestId(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-bg px-3 text-sm text-ink"
            >
              <option value="APMC-PUNE">Pune Gultekdi Mandi</option>
              <option value="APMC-MUM">Mumbai Vashi Mandi</option>
              <option value="APMC-NSK">Nashik Mandi</option>
              <option value="APMC-LSG">Lasalgaon Mandi</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-ink-muted">
            Departure time
            <input
              type="datetime-local"
              value={departureTs}
              onChange={(e) => setDepartureTs(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-bg px-3 text-sm text-ink"
              required
            />
          </label>
          <label className="text-xs font-semibold text-ink-muted">
            Expected arrival
            <input
              type="datetime-local"
              value={arrivalTs}
              onChange={(e) => setArrivalTs(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-bg px-3 text-sm text-ink"
              required
            />
          </label>
          <label className="text-xs font-semibold text-ink-muted">
            Capacity (q)
            <input
              type="number"
              min="1"
              value={capacityQ}
              onChange={(e) => setCapacityQ(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-bg px-3 text-sm text-ink"
              required
            />
          </label>
          <label className="text-xs font-semibold text-ink-muted">
            Price ₹/quintal
            <input
              type="number"
              min="0"
              value={priceQ}
              onChange={(e) => {
                setPriceQ(e.target.value);
                setPriceCrate(String(Math.round((Number(e.target.value) || 0) * 0.25)));
              }}
              className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-bg px-3 text-sm text-ink"
              required
            />
          </label>
          <label className="text-xs font-semibold text-ink-muted">
            Price ₹/crate (25kg)
            <input
              type="number"
              min="0"
              value={priceCrate}
              onChange={(e) => setPriceCrate(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-bg px-3 text-sm text-ink"
              required
            />
          </label>
          <label className="text-xs font-semibold text-ink-muted">
            Mode
            <select
              value={tripMode}
              onChange={(e) => setTripMode(e.target.value as 'Solo' | 'Shared')}
              className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-bg px-3 text-sm text-ink"
            >
              <option value="Shared">Shared</option>
              <option value="Solo">Solo</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-ink-muted">
            Driver name
            <input
              type="text"
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-bg px-3 text-sm text-ink"
              required
            />
          </label>
          <label className="text-xs font-semibold text-ink-muted">
            Driver phone
            <input
              type="text"
              value={driverPhone}
              onChange={(e) => setDriverPhone(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-[12px] border border-border bg-bg px-3 text-sm text-ink"
              required
            />
          </label>
          <label className="text-xs font-semibold text-ink-muted">
            Loaded cargo (crop &amp; q)
            <div className="mt-1 flex gap-1.5">
              <select
                value={cargoCrop}
                onChange={(e) => setCargoCrop(e.target.value as CropType)}
                className="min-h-[44px] flex-1 rounded-[12px] border border-border bg-bg px-2 text-sm text-ink"
              >
                <option value="tomato">Tomato</option>
                <option value="onion">Onion</option>
                <option value="potato">Potato</option>
              </select>
              <input
                type="number"
                min="0"
                step="0.5"
                value={cargoQty}
                onChange={(e) => setCargoQty(e.target.value)}
                className="min-h-[44px] w-20 rounded-[12px] border border-border bg-bg px-2 text-sm text-ink"
              />
            </div>
          </label>
          <div className="flex items-end">
            <Button variant="primary" type="submit" className="w-full">
              Add trip
            </Button>
          </div>
        </form>
      </Card>

      {/* Trip Cards */}
      {trips.length === 0 ? (
        <EmptyState title="No trips yet" description="Use the form above to add your first trip." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {trips.map((tr) => (
            <Card key={tr.trip_id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-heading text-lg font-bold text-ink">
                      {tr.origin_village} → {friendlyPlace(tr.destination_id)}
                    </h3>
                    <StatusPill status="GREEN" label={tr.trip_mode} />
                  </div>
                  <p className="mt-1 text-sm text-ink-muted">
                    {tr.trip_id} · Driver: {tr.driver_name} ({tr.driver_phone})
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs text-ink-muted">Space left</div>
                  <div className="tabular-nums text-xl font-bold text-moss">
                    {tr.free_q} / {tr.capacity_q} q
                  </div>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-[12px] border border-border bg-bg p-3 text-xs text-ink">
                <div>
                  Departs: <strong>{friendlyDateTime(tr.departure_ts)}</strong>
                </div>
                <div>
                  Arrives: <strong>{friendlyDateTime(tr.arrival_ts)}</strong>
                </div>
                <div>
                  Rate: <strong>₹{tr.price_inr_per_q}/q</strong> (₹{tr.price_inr_per_crate}/crate)
                </div>
                <div>
                  Loaded:{' '}
                  <strong>
                    {tr.loaded_cargo.length === 0
                      ? 'Empty'
                      : tr.loaded_cargo.map((c) => `${c.crop} ${c.quantity_q}q`).join(', ')}
                  </strong>
                </div>
              </div>

              {editingId === tr.trip_id ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <input
                    type="number"
                    placeholder="Capacity (q)"
                    value={editCap}
                    onChange={(e) => setEditCap(e.target.value)}
                    className="min-h-[44px] w-28 rounded-[12px] border border-border bg-bg px-3 text-sm"
                  />
                  <input
                    type="number"
                    placeholder="Price ₹/q"
                    value={editPriceQ}
                    onChange={(e) => setEditPriceQ(e.target.value)}
                    className="min-h-[44px] w-28 rounded-[12px] border border-border bg-bg px-3 text-sm"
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
          ))}
        </div>
      )}
    </div>
  );
};

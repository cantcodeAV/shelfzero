import React, { useCallback, useEffect, useState } from 'react';
import { useDispatchPooling, useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { Lot, TransportTripRecord, TransportVehicleRecord } from '../types/shelfzero';
import { friendlyCrop, friendlyDateTime, friendlyPlace } from '../utils/friendlyNames';

const NEXT_TRIP_STEPS: Record<string, { label: string; status: string }[]> = {
  ASSIGNED: [
    { label: 'Driver Accept', status: 'DRIVER_ACCEPTED' },
    { label: 'Mark Delayed', status: 'DELAYED' },
  ],
  DRIVER_ACCEPTED: [
    { label: 'Start Pickup', status: 'PICKUP_STARTED' },
    { label: 'Mark Delayed', status: 'DELAYED' },
  ],
  PICKUP_STARTED: [
    { label: 'Confirm Picked Up', status: 'PICKED_UP' },
    { label: 'Mark Delayed', status: 'DELAYED' },
  ],
  PICKED_UP: [
    { label: 'In Transit', status: 'IN_TRANSIT' },
    { label: 'Mark Delayed', status: 'DELAYED' },
  ],
  IN_TRANSIT: [
    { label: 'Arrived at Buyer', status: 'ARRIVED' },
    { label: 'Mark Delayed', status: 'DELAYED' },
  ],
  DELAYED: [
    { label: 'Resume In Transit', status: 'IN_TRANSIT' },
    { label: 'Arrived at Buyer', status: 'ARRIVED' },
  ],
};

export const TransportPage: React.FC = () => {
  const { lots, refreshState, setSelectedLotId } = useShelfZeroState();
  const { comparison, loading: poolLoading, previewPooling } = useDispatchPooling(true);

  const [requests, setRequests] = useState<Lot[]>([]);
  const [vehicles, setVehicles] = useState<TransportVehicleRecord[]>([]);
  const [trips, setTrips] = useState<TransportTripRecord[]>([]);
  const [selectedLotIds, setSelectedLotIds] = useState<string[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [destId, setDestId] = useState<string>('APMC-PUNE');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add vehicle form
  const [vehName, setVehName] = useState('');
  const [vehDriver, setVehDriver] = useState('');
  const [vehCap, setVehCap] = useState('20');
  const [vehCooling, setVehCooling] = useState('ambient');

  // Delivery confirmation inputs per trip
  const [deliveryForm, setDeliveryForm] = useState<
    Record<string, { receiver: string; qty: string; notes: string }>
  >({});

  const loadTransport = useCallback(async () => {
    try {
      const [reqs, vehs, trps] = await Promise.all([
        shelfZeroApi.listTransportRequests(),
        shelfZeroApi.listVehicles(),
        shelfZeroApi.listTrips(),
      ]);
      setRequests(reqs);
      setVehicles(vehs);
      setTrips(trps);
      if (!selectedVehicleId && vehs.find((v) => v.available)) {
        setSelectedVehicleId(vehs.find((v) => v.available)!.vehicle_id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load transport workspace');
    }
  }, [selectedVehicleId]);

  useEffect(() => {
    void loadTransport();
  }, [loadTransport]);

  const toggleLot = (lid: string) => {
    setSelectedLotIds((prev) =>
      prev.includes(lid) ? prev.filter((x) => x !== lid) : [...prev, lid],
    );
  };

  const handlePlanPooled = async () => {
    const ids = selectedLotIds.length > 0 ? selectedLotIds : requests.slice(0, 3).map((r) => r.lot_id);
    if (ids.length === 0) return;
    setSelectedLotIds(ids);
    await previewPooling(ids);
  };

  const handleAssignTrip = async () => {
    if (!selectedVehicleId) {
      setError('Select an available vehicle.');
      return;
    }
    const ids = selectedLotIds.length > 0 ? selectedLotIds : requests.slice(0, 2).map((r) => r.lot_id);
    if (ids.length === 0) {
      setError('Select at least one transport-ready lot.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const freightTotal =
        comparison && comparison.routes[0] ? comparison.routes[0].pooled_trip_cost_inr : 0;
      const trip = await shelfZeroApi.createTrip({
        vehicle_id: selectedVehicleId,
        lot_ids: ids,
        destination_id: destId,
        freight_total_inr: freightTotal,
      });
      setSelectedLotIds([]);
      setNotice(`Trip ${trip.trip_id} assigned (${trip.total_qty_q}q) to ${trip.driver_name}.`);
      await Promise.all([loadTransport(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not assign trip');
    }
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehName.trim() || !vehDriver.trim()) return;
    setError(null);
    try {
      await shelfZeroApi.createVehicle({
        name: vehName.trim(),
        driver_name: vehDriver.trim(),
        capacity_q: Number(vehCap) || 20,
        cooling_type: vehCooling,
      });
      setVehName('');
      setVehDriver('');
      await loadTransport();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register vehicle');
    }
  };

  const handleTripStep = async (trip: TransportTripRecord, nextStatus: string) => {
    setError(null);
    setNotice(null);
    try {
      await shelfZeroApi.updateTrip(trip.trip_id, {
        status: nextStatus,
        delay_reason: nextStatus === 'DELAYED' ? 'Corridor traffic / manual delay report' : '',
      });
      setNotice(`Trip ${trip.trip_id} updated to ${nextStatus}.`);
      await Promise.all([loadTransport(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update trip');
    }
  };

  const handleConfirmDelivery = async (trip: TransportTripRecord) => {
    const form = deliveryForm[trip.trip_id] ?? {
      receiver: 'Mandi Receiver',
      qty: String(trip.total_qty_q),
      notes: '',
    };
    const recQty = Number(form.qty);
    if (Number.isNaN(recQty) || recQty < 0) {
      setError('Enter the actual received quantity in quintals.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const updated = await shelfZeroApi.updateTrip(trip.trip_id, {
        status: 'DELIVERED',
        receiver_name: form.receiver || 'Buyer Receiver',
        received_qty_q: recQty,
        discrepancy_notes: form.notes,
        proof_note: `Manual delivery confirmation (${recQty}q received)`,
      });
      setNotice(
        updated.discrepancy_qty_q > 0
          ? `Delivered with ${updated.discrepancy_qty_q}q discrepancy — exception raised for Operator & Aggregator.`
          : `Trip ${updated.trip_id} delivered cleanly (${recQty}q).`,
      );
      await Promise.all([loadTransport(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not confirm delivery');
    }
  };

  const fallbackReadyLots = lots.filter(
    (l) => l.status === 'READY_FOR_DISPATCH' || l.status === 'COLLECTED',
  );
  const readyLots = requests.length > 0 ? requests : fallbackReadyLots;

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-soil">
            Transport Workspace — Load Planner &amp; Trip Delivery
          </h1>
          <p className="text-sm text-ink-muted">
            Plan shared truck loads with existing route/compatibility rules, assign drivers, and record delivery confirmation. (Route ETAs are planned/simulated, not live GPS.)
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadTransport()}
          className="min-h-[42px] rounded-full border border-border bg-surface px-4 py-1.5 text-sm font-semibold text-soil hover:bg-soil-tint"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-sm border border-brick bg-brick-tint px-4 py-3 text-sm font-medium text-brick">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-sm border border-moss bg-moss-tint px-4 py-3 text-sm font-medium text-moss">
          {notice}
        </div>
      )}

      {/* FEATURE 7: Smart Truck & Shared Load Planner */}
      <section className="rounded-sm border border-border bg-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <h2 className="font-heading text-lg font-semibold text-soil">
            1. Transport-Ready Loads &amp; Shared Truck Planner ({readyLots.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedVehicleId}
              onChange={(e) => setSelectedVehicleId(e.target.value)}
              className="min-h-[42px] rounded-full border border-border bg-bg px-4 text-sm text-ink"
            >
              <option value="">Select available truck</option>
              {vehicles
                .filter((v) => v.available)
                .map((v) => (
                  <option key={v.vehicle_id} value={v.vehicle_id}>
                    {v.name} ({v.capacity_q}q · {v.driver_name})
                  </option>
                ))}
            </select>
            <select
              value={destId}
              onChange={(e) => setDestId(e.target.value)}
              className="min-h-[42px] rounded-full border border-border bg-bg px-4 text-sm text-ink"
            >
              <option value="APMC-PUNE">Pune Gultekdi Mandi</option>
              <option value="APMC-MUM">Mumbai Vashi Mandi</option>
              <option value="APMC-NSK">Nashik Mandi</option>
            </select>
            <button
              type="button"
              disabled={poolLoading}
              onClick={() => void handlePlanPooled()}
              className="min-h-[42px] rounded-full border border-moss bg-surface px-4 text-sm font-semibold text-moss hover:bg-moss-tint"
            >
              {poolLoading ? 'Calculating...' : 'Run Shared Load Planner'}
            </button>
            <button
              type="button"
              onClick={() => void handleAssignTrip()}
              className="min-h-[42px] rounded-full bg-moss px-5 text-sm font-semibold text-surface hover:bg-moss-dark"
            >
              Assign Trip ({selectedLotIds.length} lots)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
          {readyLots.map((lot) => {
            const active = selectedLotIds.includes(lot.lot_id);
            return (
              <div
                key={lot.lot_id}
                onClick={() => toggleLot(lot.lot_id)}
                className={`cursor-pointer rounded-sm border p-3.5 text-sm ${
                  active ? 'border-moss bg-moss-tint' : 'border-border bg-bg hover:border-soil'
                }`}
              >
                <div className="flex items-center justify-between font-bold text-ink">
                  <span>{lot.farmer_name}</span>
                  <span className="tabular-nums text-moss">{lot.quantity_q}q</span>
                </div>
                <div className="mt-1 text-ink-muted">
                  {lot.lot_id} · {friendlyCrop(lot.crop)} · To {friendlyPlace(lot.destination_id)} ·{' '}
                  {lot.rsl_hours.toFixed(0)}h fresh
                </div>
              </div>
            );
          })}
        </div>

        {comparison && comparison.routes[0] && (
          <div className="mt-4 rounded-sm border border-border bg-bg p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-soil">
              <span>
                Planner Summary ({comparison.solver_used}): {comparison.routes[0].total_load_q}q load ·{' '}
                {comparison.routes[0].fill_rate_pct}% fill
              </span>
              <span className="text-moss">
                Solo ₹{comparison.unpooled_cost_per_q}/q → Shared ₹{comparison.pooled_cost_per_q}/q (Save{' '}
                {comparison.freight_savings_pct.toFixed(1)}%)
              </span>
            </div>
          </div>
        )}
      </section>

      {/* FEATURE 8: Trip Tracking & Delivery Confirmation + Fleet */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-sm border border-border bg-surface p-5 lg:col-span-8">
          <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
            2. Active &amp; Completed Trips ({trips.length})
          </h2>
          {trips.length === 0 ? (
            <p className="py-4 text-sm text-ink-muted">
              No trips assigned yet. Select ready lots and an available truck above to create a trip.
            </p>
          ) : (
            <div className="space-y-3">
              {trips.map((trip) => {
                const steps = NEXT_TRIP_STEPS[trip.status] ?? [];
                const canDeliver = trip.status === 'ARRIVED' || trip.status === 'IN_TRANSIT';
                return (
                  <div key={trip.trip_id} className="rounded-sm border border-border bg-bg p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-ink">
                        {trip.trip_id} · Driver: {trip.driver_name} ({trip.total_qty_q}q)
                      </div>
                      <span className="rounded-full bg-soil-tint px-3 py-0.5 text-xs font-semibold text-soil">
                        {trip.status}
                      </span>
                    </div>
                    <div className="mt-1 text-ink-muted">
                      {friendlyPlace(trip.origin_id)} → {friendlyPlace(trip.destination_id)} · Freight: ₹
                      {trip.freight_total_inr.toLocaleString('en-IN')} (₹{trip.freight_per_q_inr}/q) ·{' '}
                      {friendlyDateTime(trip.updated_at)}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {trip.lot_ids.map((lid) => (
                        <button
                          key={lid}
                          type="button"
                          onClick={() => setSelectedLotId(lid)}
                          className="rounded-sm border border-border bg-surface px-2.5 py-0.5 text-xs font-semibold text-moss hover:underline"
                        >
                          {lid}
                        </button>
                      ))}
                    </div>

                    {trip.status === 'DELIVERED' && (
                      <div className="mt-2 rounded-sm border border-moss bg-moss-tint px-3 py-2 text-xs font-medium text-ink">
                        Received {trip.received_qty_q}q by {trip.receiver_name}
                        {trip.discrepancy_qty_q > 0 && (
                          <span className="ml-2 font-bold text-brick">
                            (Discrepancy: {trip.discrepancy_qty_q}q short)
                          </span>
                        )}
                      </div>
                    )}

                    {steps.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {steps.map((st) => (
                          <button
                            key={st.status}
                            type="button"
                            onClick={() => void handleTripStep(trip, st.status)}
                            className={`min-h-[38px] rounded-full px-4 text-xs font-semibold ${
                              st.status === 'DELAYED'
                                ? 'border border-ochre bg-ochre-tint text-ochre'
                                : 'bg-moss text-surface hover:bg-moss-dark'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {canDeliver && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                        <input
                          type="text"
                          placeholder="Receiver name"
                          value={deliveryForm[trip.trip_id]?.receiver ?? ''}
                          onChange={(e) =>
                            setDeliveryForm((p) => ({
                              ...p,
                              [trip.trip_id]: {
                                receiver: e.target.value,
                                qty: p[trip.trip_id]?.qty ?? String(trip.total_qty_q),
                                notes: p[trip.trip_id]?.notes ?? '',
                              },
                            }))
                          }
                          className="min-h-[38px] w-36 rounded-sm border border-border bg-surface px-2.5 text-xs"
                        />
                        <input
                          type="number"
                          step="0.5"
                          placeholder="Received qty (q)"
                          value={deliveryForm[trip.trip_id]?.qty ?? String(trip.total_qty_q)}
                          onChange={(e) =>
                            setDeliveryForm((p) => ({
                              ...p,
                              [trip.trip_id]: {
                                receiver: p[trip.trip_id]?.receiver ?? '',
                                qty: e.target.value,
                                notes: p[trip.trip_id]?.notes ?? '',
                              },
                            }))
                          }
                          className="min-h-[38px] w-28 rounded-sm border border-border bg-surface px-2.5 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Damage/shortage note (if any)"
                          value={deliveryForm[trip.trip_id]?.notes ?? ''}
                          onChange={(e) =>
                            setDeliveryForm((p) => ({
                              ...p,
                              [trip.trip_id]: {
                                receiver: p[trip.trip_id]?.receiver ?? '',
                                qty: p[trip.trip_id]?.qty ?? String(trip.total_qty_q),
                                notes: e.target.value,
                              },
                            }))
                          }
                          className="min-h-[38px] flex-1 rounded-sm border border-border bg-surface px-2.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleConfirmDelivery(trip)}
                          className="min-h-[38px] rounded-full bg-moss px-4 text-xs font-semibold text-surface"
                        >
                          Confirm Delivery Proof
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-sm border border-border bg-surface p-5 lg:col-span-4">
          <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
            3. Fleet &amp; Drivers ({vehicles.length})
          </h2>
          <div className="space-y-2.5">
            {vehicles.map((v) => (
              <div key={v.vehicle_id} className="rounded-sm border border-border bg-bg p-3 text-sm">
                <div className="flex items-center justify-between font-bold text-ink">
                  <span>{v.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      v.available ? 'bg-moss-tint text-moss' : 'bg-ochre-tint text-ochre'
                    }`}
                  >
                    {v.available ? 'Available' : 'On Trip'}
                  </span>
                </div>
                <div className="mt-1 text-xs text-ink-muted">
                  {v.vehicle_type} · {v.capacity_q}q · Driver: {v.driver_name}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={(e) => void handleAddVehicle(e)} className="mt-4 space-y-2 border-t border-border pt-3">
            <div className="text-sm font-semibold text-soil">Register Vehicle</div>
            <input
              type="text"
              placeholder="Vehicle name"
              value={vehName}
              onChange={(e) => setVehName(e.target.value)}
              className="w-full rounded-sm border border-border bg-bg px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Driver name"
                value={vehDriver}
                onChange={(e) => setVehDriver(e.target.value)}
                className="flex-1 rounded-sm border border-border bg-bg px-3 py-2 text-sm"
              />
              <input
                type="number"
                placeholder="Cap (q)"
                value={vehCap}
                onChange={(e) => setVehCap(e.target.value)}
                className="w-20 rounded-sm border border-border bg-bg px-2.5 py-2 text-sm"
              />
            </div>
            <select
              value={vehCooling}
              onChange={(e) => setVehCooling(e.target.value)}
              className="w-full rounded-sm border border-border bg-bg px-3 py-2 text-sm"
            >
              <option value="ambient">Ambient / Ventilated</option>
              <option value="evaporative">Evaporative Cooled</option>
              <option value="cold">Refrigerated (Reefer)</option>
            </select>
            <button
              type="submit"
              className="min-h-[40px] w-full rounded-full border border-moss bg-moss-tint text-sm font-semibold text-moss hover:bg-moss hover:text-surface"
            >
              Add Vehicle
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, EmptyState, ErrorState, Input, PageHeader, Select, StatusBadge } from '../components/ui';
import { useDispatchPooling, useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { Lot, TransportTripRecord, TransportVehicleRecord } from '../types/shelfzero';
import { friendlyCrop, friendlyDateTime, friendlyPlace } from '../utils/friendlyNames';

const NEXT_TRIP_STEPS: Record<string, { label: string; status: string }[]> = {
  ASSIGNED: [
    { label: 'Driver said yes', status: 'DRIVER_ACCEPTED' },
    { label: 'It is late', status: 'DELAYED' },
  ],
  DRIVER_ACCEPTED: [
    { label: 'Going to pick up', status: 'PICKUP_STARTED' },
    { label: 'It is late', status: 'DELAYED' },
  ],
  PICKUP_STARTED: [
    { label: 'Picked up', status: 'PICKED_UP' },
    { label: 'It is late', status: 'DELAYED' },
  ],
  PICKED_UP: [
    { label: 'On the road', status: 'IN_TRANSIT' },
    { label: 'It is late', status: 'DELAYED' },
  ],
  IN_TRANSIT: [
    { label: 'Reached the buyer', status: 'ARRIVED' },
    { label: 'It is late', status: 'DELAYED' },
  ],
  DELAYED: [
    { label: 'On the road again', status: 'IN_TRANSIT' },
    { label: 'Reached the buyer', status: 'ARRIVED' },
  ],
};

const TRIP_WORD: Record<string, string> = {
  ASSIGNED: 'Truck chosen',
  DRIVER_ACCEPTED: 'Driver said yes',
  PICKUP_STARTED: 'Going to pick up',
  PICKED_UP: 'Picked up',
  IN_TRANSIT: 'On the road',
  DELAYED: 'Late',
  ARRIVED: 'Reached',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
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
      setNotice(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load this page. Try again.');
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
      setError('Choose a free truck.');
      return;
    }
    const ids = selectedLotIds.length > 0 ? selectedLotIds : requests.slice(0, 2).map((r) => r.lot_id);
    if (ids.length === 0) {
      setError('Choose at least one crop to load.');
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
      setNotice(`Trip given to ${trip.driver_name}, ${trip.total_qty_q} quintal.`);
      await Promise.all([loadTransport(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not make the trip. Try again.');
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
      setError(err instanceof Error ? err.message : 'Could not add the truck. Try again.');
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
      setNotice('Saved.');
      await Promise.all([loadTransport(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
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
      setError('Write the weight that arrived.');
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
          ? `Delivered, but ${updated.discrepancy_qty_q} quintal less. We told the farmer company.`
          : `Delivered in full, ${recQty} quintal.`,
      );
      await Promise.all([loadTransport(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the delivery. Try again.');
    }
  };

  const fallbackReadyLots = lots.filter(
    (l) => l.status === 'READY_FOR_DISPATCH' || l.status === 'COLLECTED',
  );
  const readyLots = requests.length > 0 ? requests : fallbackReadyLots;

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        action={
          <Button variant="secondary" onClick={() => void loadTransport()}>
            Refresh
          </Button>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadTransport()} />}
      {notice && (
        <div className="rounded-md border border-moss/40 bg-moss-tint px-4 py-3 text-sm font-semibold text-moss-dark">
          {notice}
        </div>
      )}

      {/* FEATURE 7: Smart Truck & Shared Load Planner */}
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border/75 pb-3">
          <h2 className="font-heading text-lg font-bold text-ink">
            1. Crops ready for a truck ({readyLots.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Choose a truck"
              value={selectedVehicleId}
              onChange={(e) => setSelectedVehicleId(e.target.value)}
              options={[
                { value: '', label: 'Choose a truck' },
                ...vehicles
                  .filter((v) => v.available)
                  .map((v) => ({
                    value: v.vehicle_id,
                    label: `${v.name} (carries ${v.capacity_q} quintal, ${v.driver_name})`,
                  })),
              ]}
            />
            <Select
              aria-label="Choose the mandi"
              value={destId}
              onChange={(e) => setDestId(e.target.value)}
              options={[
                { value: 'APMC-PUNE', label: 'Pune Gultekdi Mandi' },
                { value: 'APMC-MUM', label: 'Mumbai Vashi Mandi' },
                { value: 'APMC-NSK', label: 'Nashik Mandi' },
              ]}
            />
            <Button variant="secondary" disabled={poolLoading} onClick={() => void handlePlanPooled()}>
              {poolLoading ? 'Working it out...' : 'Plan the load'}
            </Button>
            <Button variant="primary" onClick={() => void handleAssignTrip()}>
              Start the trip ({selectedLotIds.length} crops)
            </Button>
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
                  {lot.rsl_hours.toFixed(0)} hours fresh
                </div>
              </div>
            );
          })}
        </div>

        {comparison && comparison.routes[0] && (
          <div className="mt-4 rounded-sm border border-border bg-bg p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-soil">
              <span>
                The plan ({comparison.solver_used}): {comparison.routes[0].total_load_q}quintal ·{' '}
                {comparison.routes[0].fill_rate_pct}% full
              </span>
              <span className="text-moss">
                Alone ₹{comparison.unpooled_cost_per_q}per quintal → shared ₹{comparison.pooled_cost_per_q}per quintal (saves{' '}
                {comparison.freight_savings_pct.toFixed(1)}%)
              </span>
            </div>
          </div>
        )}
      </Card>

      {/* FEATURE 8: Trip Tracking & Delivery Confirmation + Fleet */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <h2 className="mb-3 border-b border-border/75 pb-2 font-heading text-lg font-bold text-ink">
            2. Trips ({trips.length})
          </h2>
          {trips.length === 0 ? (
            <EmptyState
              title="No trips yet"
              description="Choose crops and a truck above to make a trip."
            />
          ) : (
            <div className="space-y-3">
              {trips.map((trip) => {
                const steps = NEXT_TRIP_STEPS[trip.status] ?? [];
                const canDeliver = trip.status === 'ARRIVED' || trip.status === 'IN_TRANSIT';
                return (
                  <div key={trip.trip_id} className="rounded-md border border-border/75 bg-bg p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-ink">
                        <span>Driver: {trip.driver_name}</span> · <span>{trip.total_qty_q} quintal</span> <span className="text-xs font-medium text-ink-muted">{trip.trip_id}</span>
                      </div>
                      <StatusBadge
                        tone={trip.status === 'DELAYED' ? 'warning' : trip.status === 'DELIVERED' ? 'success' : 'info'}
                        label={TRIP_WORD[trip.status] ?? trip.status}
                        dot
                      />
                    </div>
                    <div className="mt-1 text-ink-muted">
                      {friendlyPlace(trip.origin_id)} → {friendlyPlace(trip.destination_id)} · Truck cost: ₹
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
                        Received {trip.received_qty_q}quintal, taken by {trip.receiver_name}
                        {trip.discrepancy_qty_q > 0 && (
                          <span className="ml-2 font-bold text-brick">
                            (missing: {trip.discrepancy_qty_q}quintal)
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
                      <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
                        <Input
                          aria-label="Who received it"
                          type="text"
                          placeholder="Who received it"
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
                          wrapperClassName="w-36"
                        />
                        <Input
                          aria-label="Weight that arrived, in quintal"
                          type="number"
                          step="0.5"
                          placeholder="Weight that arrived (quintal)"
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
                          wrapperClassName="w-28"
                        />
                        <Input
                          aria-label="Damage or missing weight"
                          type="text"
                          placeholder="Any damage or missing weight?"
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
                          wrapperClassName="flex-1 min-w-[160px]"
                        />
                        <Button variant="primary" onClick={() => void handleConfirmDelivery(trip)}>
                          It was delivered
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-4">
          <h2 className="mb-3 border-b border-border/75 pb-2 font-heading text-lg font-bold text-ink">
            3. Trucks and drivers ({vehicles.length})
          </h2>
          <div className="space-y-2.5">
            {vehicles.map((v) => (
              <div key={v.vehicle_id} className="rounded-md border border-border/75 bg-bg p-3 text-sm">
                <div className="flex items-center justify-between font-bold text-ink">
                  <span>{v.name}</span>
                  <StatusBadge tone={v.available ? 'success' : 'warning'} label={v.available ? 'Free' : 'On a trip'} dot />
                </div>
                <div className="mt-1 text-xs text-ink-muted">
                  {v.vehicle_type} · {v.capacity_q} quintal · Driver: {v.driver_name}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={(e) => void handleAddVehicle(e)} className="mt-4 space-y-2.5 border-t border-border pt-3">
            <div className="text-sm font-semibold text-ink">Add a truck</div>
            <Input
              aria-label="Truck name or number"
              type="text"
              placeholder="Truck name or number"
              value={vehName}
              onChange={(e) => setVehName(e.target.value)}
            />
            <div className="flex gap-2">
              <Input
                aria-label="Driver's name"
                type="text"
                placeholder="Driver's name"
                value={vehDriver}
                onChange={(e) => setVehDriver(e.target.value)}
                wrapperClassName="flex-1"
              />
              <Input
                aria-label="How much it carries, in quintal"
                type="number"
                placeholder="Carries (quintal)"
                value={vehCap}
                onChange={(e) => setVehCap(e.target.value)}
                wrapperClassName="w-24"
              />
            </div>
            <Select
              aria-label="Cooling"
              value={vehCooling}
              onChange={(e) => setVehCooling(e.target.value)}
              options={[
                { value: 'ambient', label: 'Open or with air' },
                { value: 'evaporative', label: 'Water-cooled' },
                { value: 'cold', label: 'Cold truck' },
              ]}
            />
            <Button type="submit" variant="primary" className="w-full">
              Add this truck
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
};

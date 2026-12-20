import React, { useCallback, useEffect, useState } from 'react';
import { FarmerStorageView } from '../components/farmer/FarmerStorageView';
import { ColdChainHeatMap } from '../components/map/ColdChainHeatMap';
import { RealDataIntelligencePanel } from '../components/twin/RealDataIntelligencePanel';
import { useLotDecisions, useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { StorageBookingRecord } from '../types/shelfzero';
import { statusText, storageTierText } from '../lib/providerWords';
import { l3, useWords } from '../lib/words';
import { friendlyCrop, friendlyDateTime, friendlyWarning } from '../utils/friendlyNames';

export const StoragePage: React.FC = () => {
  const { productRole } = useShelfZeroState();
  if (productRole === 'farmer') {
    return <FarmerStorageView />;
  }
  return <StorageOperationsView />;
};

const StorageOperationsView: React.FC = () => {
  const words = useWords();
  const { w, num } = words;
  const {
    hubs,
    lots,
    gapHeatmap,
    secondaryBuyers,
    productRole,
    refreshState,
    setSelectedLotId,
  } = useShelfZeroState();

  const [selectedHubId, setSelectedHubId] = useState<string>(
    hubs[0]?.hub_id ?? 'HUB-PMP-01',
  );
  const selectedHub = hubs.find((h) => h.hub_id === selectedHubId) ?? hubs[0];

  const allChambers = hubs.flatMap((h) =>
    h.chambers.map((c) => ({ ...c, hubName: h.name, hubBlock: h.block })),
  );
  const [activeChamberId, setActiveChamberId] = useState<string>(
    allChambers[0]?.chamber_id ?? 'CHM-PMP-EVAP1',
  );
  const activeChamber =
    allChambers.find((c) => c.chamber_id === activeChamberId) ?? allChambers[0];

  // Micro-storage booking controls
  const bookableLots = lots.filter(
    (l) => l.status === 'HARVESTED' || l.status === 'READY_FOR_DISPATCH' || l.status === 'IN_STORAGE',
  );
  const [bookLotId, setBookLotId] = useState<string>(bookableLots[0]?.lot_id ?? '');
  const [bookStatus, setBookStatus] = useState<string | null>(null);
  const [bookings, setBookings] = useState<StorageBookingRecord[]>([]);
  const [bookingRejectReasons, setBookingRejectReasons] = useState<Record<string, string>>({});

  const loadBookings = useCallback(async () => {
    try {
      const list = await shelfZeroApi.listStorageBookings();
      setBookings(list);
    } catch {
      // ignore initial load error
    }
  }, []);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  // 6-tier storage comparison state
  const [compareLotId, setCompareLotId] = useState<string>(lots[0]?.lot_id ?? '');
  const [holdDays, setHoldDays] = useState<number>(3);
  const { report: storageReport, loading: storageLoading } = useLotDecisions(
    compareLotId || null,
    holdDays,
    0.35,
  );

  useEffect(() => {
    if (!bookableLots.some((l) => l.lot_id === bookLotId)) {
      setBookLotId(bookableLots[0]?.lot_id ?? '');
    }
  }, [bookableLots, bookLotId]);

  useEffect(() => {
    if (!lots.some((l) => l.lot_id === compareLotId)) {
      setCompareLotId(lots[0]?.lot_id ?? '');
    }
  }, [lots, compareLotId]);

  const handleBookSlot = async () => {
    if (!activeChamber || !bookLotId) return;
    setBookStatus(null);
    try {
      await shelfZeroApi.createStorageBooking({
        lot_id: bookLotId,
        chamber_id: activeChamber.chamber_id,
        duration_days: holdDays,
      });
      setBookStatus(
        w(l3('Asked for space in {room}. Waiting for an answer.', '{room} मध्ये जागा मागितली. उत्तराची वाट पहा.', '{room} में जगह माँगी। जवाब का इंतज़ार है।'), { room: activeChamber.name }),
      );
      await Promise.all([loadBookings(), refreshState()]);
    } catch (err: unknown) {
      setBookStatus(err instanceof Error ? err.message : 'Could not reserve space right now');
    }
  };

  const handleBookingAction = async (booking: StorageBookingRecord, status: string) => {
    setBookStatus(null);
    const reason = (bookingRejectReasons[booking.booking_id] ?? '').trim();
    if (status === 'REJECTED' && !reason) {
      setBookStatus('Please write why you are saying no.');
      return;
    }
    try {
      await shelfZeroApi.updateStorageBooking(booking.booking_id, {
        status,
        reason,
      });
      setBookStatus(w(l3('Saved: {what}.', 'जतन झाले: {what}.', 'सहेजा गया: {what}।'), { what: statusText(words, status) }));
      await Promise.all([loadBookings(), refreshState()]);
    } catch (err: unknown) {
      setBookStatus(err instanceof Error ? err.message : 'Could not update booking');
    }
  };

  const activeReservedQ = activeChamber ? Number(activeChamber.reserved_q ?? 0) : 0;
  const activeUsedQ = activeChamber ? Number((activeChamber.occupied_q + activeReservedQ).toFixed(2)) : 0;
  const activeFreeQ = activeChamber
    ? activeChamber.available_q ?? Math.max(0, Number((activeChamber.capacity_q - activeUsedQ).toFixed(2)))
    : 0;
  const activeUtilPct = activeChamber
    ? Math.min(100, Math.round((activeUsedQ / Math.max(1, activeChamber.capacity_q)) * 100))
    : 0;
  const activeStatus =
    activeChamber && activeChamber.door_open_sec > 120
      ? { label: `Door open ${activeChamber.door_open_sec}s: close door soon`, tone: 'border-brick bg-brick-tint text-brick' }
      : activeChamber && activeChamber.temp_c > 22
        ? { label: `Warm (${activeChamber.temp_c}°C): best for onions & potatoes`, tone: 'border-ochre bg-ochre-tint text-ochre' }
        : { label: `Cool (${activeChamber?.temp_c ?? 14}°C): Safe for storage`, tone: 'border-moss bg-moss-tint text-moss' };

  return (
    <div className="w-full space-y-4 p-4 sm:p-5">
      {/* UNIFIED STORAGE WORKSPACE: Rooms + Live Conditions + Request Space in ONE Card */}
      <section className="rounded-sm border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-2xl font-semibold text-soil">
              Rooms and space
            </h1>

            {hubs.length > 0 && (
              <select
                aria-label="Select storage hub"
                value={selectedHub?.hub_id ?? ''}
                onChange={(e) => {
                  const nextHubId = e.target.value;
                  setSelectedHubId(nextHubId);
                  const nextHub = hubs.find((h) => h.hub_id === nextHubId);
                  if (nextHub?.chambers[0]) {
                    setActiveChamberId(nextHub.chambers[0].chamber_id);
                  }
                }}
                className="min-h-[44px] w-full max-w-[360px] rounded-full border border-border bg-bg px-4 py-1.5 text-sm font-semibold text-soil"
              >
                {hubs.map((h) => (
                  <option key={h.hub_id} value={h.hub_id}>
                    {h.name} ({h.block})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
          {/* LEFT: Selected Hub Chambers + Request Storage Space */}
          <div className="flex flex-col justify-between space-y-4 xl:col-span-7">
            {selectedHub && (
              <div className={`grid flex-1 grid-cols-1 gap-3 ${selectedHub.chambers.length > 1 ? 'md:grid-cols-2' : ''}`}>
                {selectedHub.chambers.map((ch) => {
                  const isSelected = ch.chamber_id === activeChamber?.chamber_id;
                  const chReservedQ = Number(ch.reserved_q ?? 0);
                  const chUsedQ = Number((ch.occupied_q + chReservedQ).toFixed(2));
                  const chLots = lots
                    .filter((l) => ch.lot_ids.includes(l.lot_id))
                    .sort((a, b) => a.effective_rsl_hours - b.effective_rsl_hours);

                  return (
                    <div
                      key={ch.chamber_id}
                      onClick={() => setActiveChamberId(ch.chamber_id)}
                      className={`cursor-pointer rounded-sm border p-4 ${isSelected
                          ? 'border-moss bg-moss-tint/50'
                          : 'border-border bg-bg hover:border-soil'
                        }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-base font-bold text-ink">{ch.name}</div>
                          <span className="tabular-nums text-sm text-ink-muted">
                            <span data-no-translate="true">
                              {storageTierText(words, ch.storage_tier)} · {w(l3('{a} of {b} quintal used', '{b} पैकी {a} क्विंटल भरले', '{b} में से {a} क्विंटल भरा'), { a: num(chUsedQ), b: num(ch.capacity_q) })}
                            </span>
                          </span>
                        </div>

                        <div className="text-right tabular-nums text-sm">
                          <div className="font-bold text-ink">{ch.temp_c}°C</div>
                          <div className="text-ink-muted">{ch.rh_pct}% damp air</div>
                        </div>
                      </div>

                      {ch.door_open_sec > 0 && (
                        <div
                          className={`mt-2.5 rounded-sm border px-3 py-1.5 text-sm font-semibold ${ch.door_open_sec > 120
                              ? 'border-brick bg-brick-tint text-brick'
                              : 'border-ochre bg-ochre-tint text-ochre'
                            }`}
                        >
                          Door open {ch.door_open_sec}s
                          {ch.door_open_sec > 120 ? ' (too long)' : ' (ok)'}
                        </div>
                      )}

                      {ch.compatibility_warnings.length > 0 && (
                        <div className="mt-2.5 space-y-1.5">
                          {ch.compatibility_warnings.map((w, i) => (
                            <div
                              key={i}
                              className="rounded-sm border border-ochre bg-ochre-tint px-3 py-2 text-sm text-ink"
                            >
                              {friendlyWarning(w)}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Stored Crops Sorted by Urgency */}
                      <div className="mt-3 space-y-2">
                        <div className="text-sm font-semibold text-ink-muted">
                          Crops inside. Top one goes first.
                        </div>
                        {chLots.length === 0 ? (
                          <div className="rounded-sm border border-dashed border-border py-2.5 text-center text-sm text-ink-muted">
                            Empty. Ready to book.
                          </div>
                        ) : (
                          chLots.map((l, idx) => (
                            <button
                              key={l.lot_id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedLotId(l.lot_id);
                              }}
                              className="flex min-h-[44px] w-full items-center justify-between rounded-sm border border-border bg-surface px-3 py-2 text-left text-sm hover:border-soil"
                            >
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="rounded-full bg-moss-tint px-2 py-0.5 tabular-nums font-semibold text-moss">
                                  #{idx + 1}
                                </span>
                                <span className="font-bold text-ink">{l.farmer_name}</span>
                                <span className="capitalize text-ink-muted">
                                  ({l.crop} {l.quantity_q}q)
                                </span>
                              </span>
                              <span
                                className={`tabular-nums font-bold ${l.risk_status === 'RED'
                                    ? 'text-brick'
                                    : l.risk_status === 'AMBER'
                                      ? 'text-ochre'
                                      : 'text-moss'
                                  }`}
                              >
                                {l.rsl_hours.toFixed(0)}h
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Request Storage Space Bar (Integrated inside unified card) */}
            <div className="space-y-3 rounded-sm border border-border bg-bg p-4">
              <div className="font-heading text-base font-semibold text-soil">
                Keep a crop here
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Select crop batch to store"
                  value={bookLotId}
                  onChange={(e) => setBookLotId(e.target.value)}
                  className="min-h-[44px] min-w-[200px] flex-1 rounded-full border border-border bg-surface px-4 py-1.5 text-sm text-ink"
                >
                  {bookableLots.map((l) => (
                    <option key={l.lot_id} value={l.lot_id}>
                      {l.farmer_name} ({l.crop}, {l.quantity_q}q)
                    </option>
                  ))}
                </select>
                <span className="text-sm text-ink-muted">into</span>
                <span className="rounded-full border border-border bg-soil-tint px-4 py-2 text-sm font-semibold text-soil">
                  {activeChamber?.name}
                </span>
                <button
                  type="button"
                  onClick={() => void handleBookSlot()}
                  className="min-h-[44px] shrink-0 rounded-full bg-moss px-5 py-2 text-sm font-semibold text-surface hover:bg-moss-dark"
                >
                  Ask for space
                </button>
              </div>
              {bookStatus && <p className="text-sm font-medium text-moss">{bookStatus}</p>}
            </div>
          </div>

          {/* RIGHT: Simple Room Status & Free Space */}
          <div className="flex flex-col justify-between space-y-4 border-t border-border pt-4 xl:col-span-5 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
            <div className="space-y-3">
              <h2 className="font-heading text-lg font-semibold text-soil">
                {activeChamber?.name}
              </h2>

              <div className={`rounded-sm border px-4 py-3 text-base font-semibold ${activeStatus.tone}`}>
                {activeStatus.label}
              </div>

              {activeChamber && (
                <>
                  <div className="rounded-sm border border-border bg-bg p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-medium text-ink-muted">Free space</span>
                      <span className="tabular-nums text-2xl font-bold text-moss">
                        {activeFreeQ}q free
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-soil-tint">
                      <div
                        className="h-full rounded-full bg-moss"
                        style={{ width: `${activeUtilPct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex justify-between tabular-nums text-sm text-ink-muted">
                      <span data-no-translate="true">{w(l3('{a} of {b} quintal used. {c} inside, {d} promised.', '{b} पैकी {a} क्विंटल भरले. {c} आत, {d} ठरलेले.', '{b} में से {a} क्विंटल भरा। {c} अंदर, {d} बुक।'), { a: num(activeUsedQ), b: num(activeChamber.capacity_q), c: num(activeChamber.occupied_q), d: num(activeReservedQ) })}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 divide-x divide-border rounded-sm border border-border bg-bg">
                    <div className="p-3">
                      <div className="text-sm text-ink-muted">Heat</div>
                      <div className="mt-0.5 tabular-nums text-xl font-bold text-ink">
                        {activeChamber.temp_c}°C
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="text-sm text-ink-muted">Moisture</div>
                      <div className="mt-0.5 tabular-nums text-xl font-bold text-ink">
                        {activeChamber.rh_pct}%
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="text-sm text-ink-muted">Door open</div>
                      <div className="mt-0.5 tabular-nums text-xl font-bold text-ink">
                        {activeChamber.door_open_sec}s
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {activeChamber && activeChamber.compatibility_warnings.length > 0 ? (
              <div className="rounded-sm border border-ochre bg-ochre-tint p-3.5 text-sm font-medium text-ink">
                {friendlyWarning(activeChamber.compatibility_warnings[0])}
              </div>
            ) : (
              <div className="rounded-sm border border-border bg-bg p-3.5 text-sm text-ink-muted">
                Tap any room to see its heat and free space.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Storage Booking Requests & Intake/Release Queue */}
      <section className="rounded-sm border border-border bg-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="font-heading text-lg font-semibold text-soil">
              <span data-no-translate="true">{w(l3('Bookings', 'बुकिंग', 'बुकिंग'))} ({num(bookings.length)})</span>
            </h2>
            <p className="text-sm text-ink-muted">
              First say yes. Then mark the crop when it comes in, and when it goes out.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadBookings()}
            className="min-h-[38px] rounded-full border border-border bg-bg px-3.5 text-sm font-semibold text-soil hover:bg-soil-tint"
          >
            Refresh
          </button>
        </div>

        {bookings.length === 0 ? (
          <p className="py-3 text-sm text-ink-muted">
            No bookings yet. New ones show up here.
          </p>
        ) : (
          <div className="space-y-2.5">
            {bookings.map((b) => (
              <div
                key={b.booking_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-bg p-3.5 text-sm"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedLotId(b.lot_id)}
                      className="font-semibold text-moss hover:underline"
                    >
                      {b.lot_id}
                    </button>
                    <span className="font-bold text-ink">{b.farmer_name}</span>
                    <span className="rounded-full bg-soil-tint px-2.5 py-0.5 text-xs font-semibold text-soil">
                      <span data-no-translate="true">{statusText(words, b.status)}</span>
                    </span>
                  </div>
                  <div className="text-ink-muted">
                    <span data-no-translate="true">
                      {words.cropWeight(b.crop, b.requested_qty_q)} · {w(l3('{n} days', '{n} दिवस', '{n} दिन'), { n: num(b.duration_days) })} · {hubs.flatMap((h) => h.chambers).find((c) => c.chamber_id === b.chamber_id)?.name ?? b.chamber_id} · {w(l3('₹{n} a quintal each day', 'रोज प्रति क्विंटल ₹{n}', 'रोज़ प्रति क्विंटल ₹{n}'), { n: num(b.tariff_inr_q_day) })} ·{' '}
                    </span>
                    {friendlyDateTime(b.created_at)}
                  </div>
                  {b.reason && <div className="text-xs text-brick">Note: {b.reason}</div>}
                </div>

                {(productRole === 'storage' || productRole === 'operator') && (
                  <div className="flex flex-wrap items-center gap-2">
                    {b.status === 'REQUESTED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleBookingAction(b, 'APPROVED')}
                          className="min-h-[38px] rounded-full bg-moss px-4 text-xs font-semibold text-surface"
                        >
                          Say yes
                        </button>
                        <input
                          type="text"
                          placeholder="Why not?"
                          value={bookingRejectReasons[b.booking_id] ?? ''}
                          onChange={(e) =>
                            setBookingRejectReasons((p) => ({ ...p, [b.booking_id]: e.target.value }))
                          }
                          className="min-h-[38px] w-32 rounded-sm border border-border bg-surface px-2.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleBookingAction(b, 'REJECTED')}
                          className="min-h-[38px] rounded-full border border-brick bg-brick-tint px-3.5 text-xs font-semibold text-brick"
                        >
                          Say no
                        </button>
                      </>
                    )}
                    {b.status === 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => void handleBookingAction(b, 'RECEIVED_IN_STORAGE')}
                        className="min-h-[38px] rounded-full bg-moss px-4 text-xs font-semibold text-surface"
                      >
                        Crop came in
                      </button>
                    )}
                    {b.status === 'RECEIVED_IN_STORAGE' && (
                      <button
                        type="button"
                        onClick={() => void handleBookingAction(b, 'RELEASED')}
                        className="min-h-[38px] rounded-full border border-moss bg-surface px-4 text-xs font-semibold text-moss"
                      >
                        Crop went out
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Storage Options & Savings vs Open Shade (sorted into Storage) */}
      <section className="rounded-sm border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-lg font-semibold text-soil">
              What each way of storing earns
            </h2>
            {storageLoading && <span className="text-sm text-moss">Checking freshness...</span>}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex w-full min-w-0 items-center gap-2 font-medium text-ink sm:w-auto">
              <span className="shrink-0 text-ink-muted">Crop:</span>
              <select
                value={compareLotId}
                onChange={(e) => setCompareLotId(e.target.value)}
                className="min-h-[44px] w-full min-w-0 max-w-[360px] rounded-full border border-border bg-bg px-4 py-1.5 tabular-nums text-sm text-ink"
              >
                {lots.map((l) => (
                  <option key={l.lot_id} value={l.lot_id}>
                    {l.farmer_name} ({friendlyCrop(l.crop)}, {l.quantity_q}q, {l.rsl_hours.toFixed(0)}h fresh)
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 font-medium text-ink">
              <span className="text-ink-muted">Keep for:</span>
              <select
                value={holdDays}
                onChange={(e) => setHoldDays(Number(e.target.value))}
                className="min-h-[44px] rounded-full border border-border bg-bg px-4 py-1.5 text-sm text-ink"
              >
                {[1, 2, 3, 4, 5].map((d) => (
                  <option key={d} value={d}>
                    {d} {d === 1 ? 'Day' : 'Days'}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-sm border border-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-soil-tint font-semibold text-soil">
              <tr>
                <th className="px-3 py-2.5">Way to store</th>
                <th className="px-2.5 py-2.5">Cost</th>
                <th className="px-2.5 py-2.5">Heat / moisture</th>
                <th className="px-2.5 py-2.5">Stays fresh</th>
                <th className="px-2.5 py-2.5">Extra money</th>
                <th className="px-3 py-2.5">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(storageReport?.storage_tiers ?? []).map((t) => (
                <tr
                  key={t.tier_id}
                  className={t.recommended ? 'bg-moss-tint font-medium text-ink' : 'text-ink'}
                >
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap items-center gap-2 font-semibold">
                      <span>{t.name}</span>
                      {t.recommended && (
                        <span className="rounded-full bg-moss px-2.5 py-0.5 text-sm font-semibold text-surface">
                          Best value
                        </span>
                      )}
                    </div>
                    {t.warnings.length > 0 && (
                      <div className="mt-1 text-sm text-ochre">
                        {friendlyWarning(t.warnings[0])}
                      </div>
                    )}
                  </td>
                  <td className="px-2.5 py-3 tabular-nums">
                    {t.billing_mode === 'per_km'
                      ? `₹${t.cost_inr_per_km}/km`
                      : `₹${t.cost_inr_per_q_day}/q/d`}
                  </td>
                  <td className="px-2.5 py-3 tabular-nums">
                    {t.projected_temp_c}°C / {t.projected_rh_pct}%
                  </td>
                  <td className="px-2.5 py-3 tabular-nums font-bold">
                    {t.rsl_end_hours.toFixed(1)}h
                  </td>
                  <td className="px-2.5 py-3 tabular-nums">
                    <span
                      className={
                        t.savings_vs_ambient_inr_per_q > 0 ? 'font-bold text-moss' : 'text-ink-muted'
                      }
                    >
                      {t.savings_vs_ambient_inr_per_q >= 0 ? '+' : ''}₹
                      {t.savings_vs_ambient_inr_per_q.toFixed(0)}/q
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    {t.recommended ? (
                      <span className="font-semibold text-moss">Best</span>
                    ) : t.feasible ? (
                      <span className="text-ink">Works</span>
                    ) : (
                      <span className="text-brick">Not safe</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Nashik Storage Shortage Map (sorted into Storage) */}
      <section className="rounded-sm border border-border bg-surface p-5">
        <div className="mb-3">
          <h2 className="font-heading text-lg font-semibold text-soil">
            Where Nashik needs more cold rooms
          </h2>
        </div>

        <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
          <div className="xl:col-span-7">
            <ColdChainHeatMap blocks={gapHeatmap} buyers={secondaryBuyers} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:col-span-5">
            {gapHeatmap.map((g) => (
              <div key={g.block} className="flex flex-col justify-between rounded-sm border border-border bg-bg p-3.5 text-sm">
                <div className="flex items-center justify-between gap-2 font-bold text-ink">
                  <span className="truncate">{g.block}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${g.gap_severity === 'CRITICAL'
                        ? 'bg-brick-tint text-brick'
                        : g.gap_severity === 'HIGH'
                          ? 'bg-ochre-tint text-ochre'
                          : 'bg-moss-tint text-moss'
                      }`}
                  >
                    <span data-no-translate="true">{g.gap_severity === 'CRITICAL' ? w(l3('Very short', 'खूप कमी', 'बहुत कम')) : g.gap_severity === 'HIGH' ? w(l3('Short', 'कमी', 'कम')) : w(l3('Enough', 'पुरेसे', 'काफ़ी'))}</span>
                  </span>
                </div>
                <div className="mt-2 tabular-nums text-sm text-ink-muted">
                  <span data-no-translate="true">{w(l3('No room for {n} quintal of {crop} a day', 'रोज {n} क्विंटल {crop} साठी जागा नाही', 'रोज़ {n} क्विंटल {crop} के लिए जगह नहीं'), { n: num(g.gap_q), crop: words.crop(g.primary_crop) })}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Weather, NASA Solar & Real Cold-Room Sensor Archives (sorted into Storage) */}
      <RealDataIntelligencePanel mode="storage" />
    </div>
  );
};

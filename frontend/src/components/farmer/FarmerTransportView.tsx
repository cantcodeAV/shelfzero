import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { SharedTripView } from '../../types/shelfzero';
import { cropName, FARMER_T, fmtDigits } from '../../utils/farmerTranslations';
import { friendlyDateTime, friendlyPlace } from '../../utils/friendlyNames';
import { MyActivity } from './MyActivity';

export const FarmerTransportView: React.FC = () => {
  const { lots, activeFarmerId, refreshState, tickCount } = useShelfZeroState();
  const { language } = useSiteLanguage();
  const [searchParams] = useSearchParams();
  const t = FARMER_T[language];

  const lotParam = searchParams.get('lot');
  const buyerParam = searchParams.get('buyer');
  const intentParam = searchParams.get('intent');
  const validDestinations = ['APMC-PUNE', 'APMC-MUM', 'APMC-LSG', 'APMC-NSK'];
  const destinationFilter =
    buyerParam && validDestinations.includes(buyerParam) ? buyerParam : undefined;

  const myBatches = useMemo(
    () => lots.filter((l) => l.is_real_batch && (!activeFarmerId || l.farmer_id === activeFarmerId)),
    [lots, activeFarmerId],
  );

  const [selectedLotId, setSelectedLotId] = useState<string>(() => myBatches[0]?.lot_id ?? '');
  const [mode, setMode] = useState<'shared' | 'solo'>('shared');
  const [trips, setTrips] = useState<SharedTripView[]>([]);
  const [loading, setLoading] = useState(false);
  const [bookingBusy, setBookingBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activityKey, setActivityKey] = useState(0);

  useEffect(() => {
    if (lotParam && myBatches.some((b) => b.lot_id === lotParam)) {
      setSelectedLotId(lotParam);
    } else if (!myBatches.some((b) => b.lot_id === selectedLotId)) {
      setSelectedLotId(myBatches[0]?.lot_id ?? '');
    }
  }, [myBatches, selectedLotId, lotParam]);

  const selectedBatch = myBatches.find((b) => b.lot_id === selectedLotId) ?? null;

  const loadTrips = useCallback(async () => {
    if (!selectedBatch) {
      setTrips([]);
      return;
    }
    setLoading(true);
    try {
      const list = await shelfZeroApi.getSharedTrips(destinationFilter, selectedBatch.crop);
      setTrips(list);
    } catch {
      setTrips([]);
    } finally {
      setLoading(false);
    }
  }, [selectedBatch, destinationFilter]);

  useEffect(() => {
    void loadTrips();
  }, [loadTrips, tickCount]);

  const handleBookTrip = async (tripId: string) => {
    if (!selectedBatch) return;
    setError(null);
    setMessage(null);
    setBookingBusy(tripId);
    try {
      await shelfZeroApi.createFarmerTransportBooking({
        lot_id: selectedBatch.lot_id,
        provider_id: tripId,
      });
      setMessage(t.truckBookedMsg);
      setActivityKey((k) => k + 1);
      await Promise.all([loadTrips(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not book space');
    } finally {
      setBookingBusy(null);
    }
  };

  const soloCostInr = selectedBatch
    ? Math.round(Math.max(2000, selectedBatch.quantity_q * 210))
    : 0;

  const compatBadge = (compat: SharedTripView['compatibility']) => {
    if (compat === 'Compatible') {
      return { label: t.compatCompatible, cls: 'bg-moss-tint text-moss' };
    }
    if (compat === 'Needs separate deck') {
      return { label: t.compatSeparateDeck, cls: 'bg-ochre-tint text-ochre' };
    }
    return { label: t.compatNotRecommended, cls: 'bg-brick-tint text-brick' };
  };

  return (
    <div data-no-translate="true" className="w-full space-y-5 p-4 sm:p-6">
      <div className="border-b border-border pb-3">
        <h1 className="font-heading text-2xl font-semibold text-soil">
          {t.transportViewTitle}
        </h1>
        <p className="text-sm text-ink-muted">{t.transportViewSub}</p>
      </div>

      {intentParam && selectedBatch && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-moss bg-moss-tint px-4 py-3 text-sm">
          <span className="font-semibold text-ink">
            {t.planningForBanner}: {fmtDigits(selectedBatch.quantity_q, language)}q{' '}
            {cropName(selectedBatch.crop, language)}
            {buyerParam ? ` -> ${friendlyPlace(buyerParam)}` : ''}
          </span>
          <Link
            to="/decisions"
            className="inline-flex min-h-[36px] items-center font-bold text-moss underline"
          >
            {t.backToSellLink}
          </Link>
        </div>
      )}

      {myBatches.length === 0 ? (
        <div className="rounded-[14px] border border-border bg-surface p-5 text-base text-ink-muted">
          {t.noFarmerBatchesMsg}
        </div>
      ) : (
        <>
          {/* Batch Selector + Solo / Shared Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-border bg-surface p-4">
            <label className="flex flex-col gap-1 text-sm font-semibold text-soil">
              <span>{t.selectBatchLabel}</span>
              <select
                value={selectedLotId}
                onChange={(e) => setSelectedLotId(e.target.value)}
                className="min-h-[44px] rounded-[14px] border border-border bg-bg px-3.5 text-base text-ink"
              >
                {myBatches.map((b) => (
                  <option key={b.lot_id} value={b.lot_id}>
                    {cropName(b.crop, language)} · {fmtDigits(b.quantity_q, language)}{' '}
                    {t.quintalsUnit} ({b.lot_id})
                  </option>
                ))}
              </select>
            </label>

            <div className="flex rounded-full border border-border bg-bg p-1 text-sm font-semibold">
              <button
                type="button"
                onClick={() => setMode('shared')}
                className={`min-h-[44px] rounded-full px-5 ${
                  mode === 'shared' ? 'bg-moss text-surface' : 'text-soil hover:bg-soil-tint'
                }`}
              >
                {t.sharedTabLabel}
              </button>
              <button
                type="button"
                onClick={() => setMode('solo')}
                className={`min-h-[44px] rounded-full px-5 ${
                  mode === 'solo' ? 'bg-moss text-surface' : 'text-soil hover:bg-soil-tint'
                }`}
              >
                {t.soloTabLabel}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-[14px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
              {error}
            </div>
          )}
          {message && (
            <div className="rounded-[14px] border border-moss bg-moss-tint px-4 py-3 text-sm font-semibold text-moss">
              {message}
            </div>
          )}

          {mode === 'solo' && selectedBatch ? (
            <section className="rounded-[14px] border border-border bg-surface p-5">
              <div className="text-sm font-semibold text-ink-muted">
                {t.estimatedSoloCostLabel}
              </div>
              <div className="mt-1 tabular-nums text-3xl font-bold text-soil">
                ₹{fmtDigits(soloCostInr, language)}
              </div>
              <p className="mt-1 text-sm text-ink-muted">{t.transportSoloDesc}</p>
            </section>
          ) : (
            selectedBatch && (
              <section className="space-y-3">
                {loading && <p className="text-sm text-ink-muted">...</p>}
                {trips.map((trip) => {
                  const badge = compatBadge(trip.compatibility);
                  const hasSpace = trip.free_q >= selectedBatch.quantity_q;
                  return (
                    <div
                      key={trip.trip_id}
                      className="rounded-[14px] border border-border bg-surface p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-heading text-lg font-bold text-ink">
                              {trip.origin_village} → {friendlyPlace(trip.destination_id)}
                            </span>
                            <span
                              className={`rounded-full px-3 py-0.5 text-xs font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <p className="text-sm text-ink-muted">{trip.compatibility_reason}</p>
                        </div>

                        <div className="text-left sm:text-right">
                          <div className="tabular-nums text-xl font-bold text-moss">
                            ₹{fmtDigits(trip.price_inr_per_q, language)} / {t.quintalsUnit}
                          </div>
                          <div className="text-xs text-ink-muted">
                            {t.pricePerCrateLabel}: ₹{fmtDigits(trip.price_inr_per_crate, language)}
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 rounded-[14px] border border-border bg-bg p-3 text-sm sm:grid-cols-4">
                        <div>
                          <div className="text-xs text-ink-muted">{t.departureLabel}</div>
                          <div className="font-semibold text-ink">
                            {friendlyDateTime(trip.departure_ts)}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-ink-muted">{t.arrivalLabel}</div>
                          <div className="font-semibold text-ink">
                            {friendlyDateTime(trip.arrival_ts)}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-ink-muted">{t.spaceLeftLabel}</div>
                          <div className="font-bold text-moss">
                            {fmtDigits(trip.free_q, language)} / {fmtDigits(trip.capacity_q, language)}{' '}
                            {t.quintalsUnit}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-ink-muted">{t.loadedCargoLabel}</div>
                          <div className="font-semibold text-ink">
                            {trip.loaded_cargo.length === 0
                              ? t.emptyTruckLabel
                              : trip.loaded_cargo
                                  .map(
                                    (c) =>
                                      `${cropName(c.crop, language)} (${fmtDigits(c.quantity_q, language)}q)`,
                                  )
                                  .join(', ')}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          disabled={!hasSpace || bookingBusy === trip.trip_id}
                          onClick={() => void handleBookTrip(trip.trip_id)}
                          className="min-h-[44px] rounded-full bg-moss px-5 py-2 text-sm font-semibold text-surface hover:bg-moss-dark disabled:opacity-50"
                        >
                          {bookingBusy === trip.trip_id ? '...' : t.bookSharedTruckBtn}
                        </button>
                        <a
                          href={`tel:${trip.driver_phone.replace(/[^+\d]/g, '')}`}
                          className="inline-flex min-h-[44px] items-center rounded-full border border-soil bg-surface px-4 py-2 text-sm font-semibold text-soil hover:bg-soil-tint"
                        >
                          {t.callDriverBtn}: {trip.driver_name}
                        </a>
                      </div>
                    </div>
                  );
                })}
              </section>
            )
          )}
        </>
      )}

      <MyActivity refreshKey={activityKey} />
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { SharedTripView } from '../../types/shelfzero';
import { cropName, FARMER_T, fmtDigits } from '../../utils/farmerTranslations';
import { friendlyDateTime, friendlyPlace } from '../../utils/friendlyNames';
import { CropVisual, EmptyState, Modal, PageHeader, SkeletonCard } from '../ui';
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
  const [confirmTrip, setConfirmTrip] = useState<SharedTripView | null>(null);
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
    setError(null);
    try {
      const list = await shelfZeroApi.getSharedTrips(destinationFilter, selectedBatch.crop);
      setTrips(list);
    } catch (e) {
      setTrips([]);
      setError(e instanceof Error ? e.message : 'Unable to load shared transport vehicles.');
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
      setConfirmTrip(null);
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
    <div data-no-translate="true" className="mx-auto w-full max-w-[1160px] space-y-6 p-4 sm:p-6">
      <PageHeader
        eyebrow={language === 'mr' ? 'वाहतूक आणि शेअरिंग' : language === 'hi' ? 'परिवहन और साझा ट्रक' : 'Transport & Pooling'}
        title={t.transportViewTitle}
        subtitle={t.transportViewSub}
      />

      {intentParam && selectedBatch && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-moss/40 bg-moss-tint/70 px-4 py-3 text-sm">
          <span className="font-semibold text-ink">
            {t.planningForBanner}: {fmtDigits(selectedBatch.quantity_q, language)}q{' '}
            {cropName(selectedBatch.crop, language)}
            {buyerParam ? ` -> ${friendlyPlace(buyerParam)}` : ''}
          </span>
          <Link
            to="/decisions"
            className="inline-flex min-h-[36px] items-center font-semibold text-moss underline"
          >
            {t.backToSellLink}
          </Link>
        </div>
      )}

      {myBatches.length === 0 ? (
        <EmptyState
          title={t.noFarmerBatchesMsg}
          description={language === 'mr' ? 'प्रथम मुख्य पानावर पीक नोंदवा.' : language === 'hi' ? 'पहले होम पेज पर अपनी फसल दर्ज करें।' : 'Log a harvest on Home first to join a pooled truck or estimate transport.'}
        />
      ) : (
        <>
          {/* Batch Selector + Solo / Shared Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-border/75 bg-surface p-4 shadow-xs sm:p-5">
            <div className="flex flex-1 items-center gap-3">
              {selectedBatch && <CropVisual crop={selectedBatch.crop} size="sm" />}
              <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <span>{t.selectBatchLabel}</span>
                <select
                  value={selectedLotId}
                  onChange={(e) => setSelectedLotId(e.target.value)}
                  className="min-h-[44px] rounded-[10px] border border-border bg-bg px-3.5 text-sm font-semibold text-ink"
                >
                  {myBatches.map((b) => (
                    <option key={b.lot_id} value={b.lot_id}>
                      {cropName(b.crop, language)} · {fmtDigits(b.quantity_q, language)}{' '}
                      {t.quintalsUnit} ({b.lot_id})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex gap-1 rounded-[12px] border border-border/80 bg-bg p-1 text-sm font-semibold">
              <button
                type="button"
                onClick={() => setMode('shared')}
                className={`min-h-[40px] rounded-[8px] px-4 transition-colors ${
                  mode === 'shared' ? 'bg-moss text-surface shadow-xs' : 'text-soil hover:bg-soil-tint/50'
                }`}
              >
                {t.sharedTabLabel}
              </button>
              <button
                type="button"
                onClick={() => setMode('solo')}
                className={`min-h-[40px] rounded-[8px] px-4 transition-colors ${
                  mode === 'solo' ? 'bg-moss text-surface shadow-xs' : 'text-soil hover:bg-soil-tint/50'
                }`}
              >
                {t.soloTabLabel}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-[12px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
              {error}
            </div>
          )}
          {message && (
            <div className="rounded-[12px] border border-moss/40 bg-moss-tint px-4 py-3 text-sm font-semibold text-moss-dark">
              {message}
            </div>
          )}

          {mode === 'solo' && selectedBatch ? (
            <section className="rounded-[16px] border border-border/75 bg-surface p-5 shadow-xs sm:p-6">
              <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                {t.estimatedSoloCostLabel}
              </div>
              <div className="mt-1 tabular-nums text-3xl font-extrabold text-soil">
                ₹{fmtDigits(soloCostInr, language)}
              </div>
              <p className="mt-1 text-sm text-ink-muted">{t.transportSoloDesc}</p>
            </section>
          ) : (
            selectedBatch && (
              <section className="space-y-3">
                {loading && trips.length === 0 && (
                  <div className="space-y-3">
                    <SkeletonCard rows={4} />
                    <SkeletonCard rows={4} />
                  </div>
                )}
                {!loading && trips.length === 0 && (
                  <EmptyState
                    title={
                      language === 'mr'
                        ? 'सध्या सामायिक ट्रक उपलब्ध नाहीत'
                        : language === 'hi'
                          ? 'अभी कोई साझा ट्रक उपलब्ध नहीं है'
                          : 'No shared trucks available for this route yet'
                    }
                    description={
                      language === 'mr'
                        ? 'वेगळा बॅच निवडा किंवा स्वतंत्र वाहतूक खर्च पहा.'
                        : language === 'hi'
                          ? 'दूसरा बैच चुनें या सिंगल ट्रक का खर्च देखें।'
                          : 'Switch to Single Truck estimate or select a different harvest batch.'
                    }
                  />
                )}
                {trips.map((trip) => {
                  const badge = compatBadge(trip.compatibility);
                  const hasSpace = trip.free_q >= selectedBatch.quantity_q;
                  const freePct = Math.min(100, Math.max(5, Math.round((trip.free_q / Math.max(1, trip.capacity_q)) * 100)));
                  return (
                    <div
                      key={trip.trip_id}
                      className="rounded-[16px] border border-border/75 bg-surface p-5 shadow-xs transition-shadow hover:shadow-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-heading text-lg font-bold text-ink">
                              {trip.origin_village} → {friendlyPlace(trip.destination_id)}
                            </span>
                            <span
                              className={`rounded-[8px] px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <p className="text-sm text-ink-muted">{trip.compatibility_reason}</p>
                        </div>

                        <div className="text-left sm:text-right">
                          <div className="tabular-nums text-xl font-extrabold text-moss-dark">
                            ₹{fmtDigits(trip.price_inr_per_q, language)} / {t.quintalsUnit}
                          </div>
                          <div className="text-xs text-ink-muted">
                            {t.pricePerCrateLabel}: ₹{fmtDigits(trip.price_inr_per_crate, language)}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-2 divide-y divide-border/60 rounded-[12px] border border-border/70 bg-bg/50 text-sm sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                        <div className="p-3">
                          <div className="text-xs text-ink-muted">{t.departureLabel}</div>
                          <div className="mt-0.5 font-semibold text-ink">
                            {friendlyDateTime(trip.departure_ts)}
                          </div>
                        </div>
                        <div className="p-3">
                          <div className="text-xs text-ink-muted">{t.arrivalLabel}</div>
                          <div className="mt-0.5 font-semibold text-ink">
                            {friendlyDateTime(trip.arrival_ts)}
                          </div>
                        </div>
                        <div className="p-3">
                          <div className="text-xs text-ink-muted">{t.spaceLeftLabel}</div>
                          <div className="mt-0.5 font-bold text-moss tabular-nums">
                            {fmtDigits(trip.free_q, language)} / {fmtDigits(trip.capacity_q, language)}{' '}
                            {t.quintalsUnit}
                          </div>
                          <div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-border/60">
                            <div className="h-full rounded-full bg-moss transition-all" style={{ width: `${freePct}%` }} />
                          </div>
                        </div>
                        <div className="p-3">
                          <div className="text-xs text-ink-muted">{t.loadedCargoLabel}</div>
                          <div className="mt-0.5 font-semibold text-ink">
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
                          onClick={() => setConfirmTrip(trip)}
                          className="min-h-[44px] rounded-[10px] bg-moss px-5 py-2 text-sm font-semibold text-surface shadow-xs transition-colors hover:bg-moss-dark disabled:opacity-50"
                        >
                          {bookingBusy === trip.trip_id ? '...' : t.bookSharedTruckBtn}
                        </button>
                        <a
                          href={`tel:${trip.driver_phone.replace(/[^+\d]/g, '')}`}
                          className="inline-flex min-h-[44px] items-center rounded-[10px] border border-border bg-surface px-4 py-2 text-sm font-semibold text-ink hover:border-moss hover:bg-bg"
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

      {confirmTrip && selectedBatch && (
        <Modal
          open={Boolean(confirmTrip)}
          onClose={() => setConfirmTrip(null)}
          title={t.bookSharedTruckBtn}
        >
          <div data-no-translate="true" className="space-y-4 p-5 sm:p-6">
            <div>
              <h2 className="font-heading text-lg font-bold text-ink">
                {language === 'mr'
                  ? 'वाहतूक जागा पक्की करा'
                  : language === 'hi'
                    ? 'ट्रक बुकिंग की पुष्टि करें'
                    : 'Confirm Shared Transport Booking'}
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                {confirmTrip.origin_village} → {friendlyPlace(confirmTrip.destination_id)} · {confirmTrip.driver_name}
              </p>
            </div>

            <div className="space-y-2 rounded-[12px] border border-border bg-bg p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-muted">{t.selectBatchLabel}:</span>
                <strong>{cropName(selectedBatch.crop, language)} · {fmtDigits(selectedBatch.quantity_q, language)} {t.quintalsUnit}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">{t.departureLabel}:</span>
                <strong>{friendlyDateTime(confirmTrip.departure_ts)}</strong>
              </div>
              <div className="flex justify-between border-t border-border pt-2">
                <span className="font-semibold text-ink">
                  {language === 'mr' ? 'अंदाजे वाहतूक खर्च' : language === 'hi' ? 'अनुमानित परिवहन खर्च' : 'Est. Freight Cost'}:
                </span>
                <strong className="text-lg text-moss-dark tabular-nums">
                  ₹{fmtDigits(Math.round(confirmTrip.price_inr_per_q * selectedBatch.quantity_q), language)}
                </strong>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmTrip(null)}
                className="min-h-[44px] rounded-[10px] border border-border bg-surface px-4 text-sm font-semibold text-ink hover:bg-bg"
              >
                {language === 'mr' ? 'मागे जा' : language === 'hi' ? 'वापस जाएं' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={bookingBusy === confirmTrip.trip_id}
                onClick={() => void handleBookTrip(confirmTrip.trip_id)}
                className="min-h-[44px] rounded-[10px] bg-moss px-5 text-sm font-semibold text-surface hover:bg-moss-dark disabled:opacity-50"
              >
                {bookingBusy === confirmTrip.trip_id
                  ? '...'
                  : language === 'mr'
                    ? 'जागा पक्की करा'
                    : language === 'hi'
                      ? 'बुकिंग कन्फर्म करें'
                      : 'Confirm Space'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { useFarmerActions, useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { SharedTripView } from '../../types/shelfzero';
import { cropName, FARMER_T, fmtDigits } from '../../utils/farmerTranslations';
import { friendlyDateTime, friendlyPlace } from '../../utils/friendlyNames';
import {
  Breadcrumbs,
  Button,
  ConfirmationDialog,
  CropVisual,
  EmptyState,
  ErrorState,
  Select,
  SkeletonCard,
  Tabs,
  ToastBanner,
} from '../ui';
import { Icon } from '../ui/Icon';
import { MyActivity } from './MyActivity';

export const FarmerTransportView: React.FC = () => {
  const { lots, activeFarmerId, refreshState, tickCount } = useShelfZeroState();
  const { speakText } = useFarmerActions();
  const { language } = useSiteLanguage();
  const [searchParams] = useSearchParams();
  const t = FARMER_T[language];

  const lotParam = searchParams.get('lot');
  const buyerParam = searchParams.get('buyer');
  // The shared trucks' stop nearest to the chosen market or buyer.
  const toParam = searchParams.get('to') ?? buyerParam;
  const intentParam = searchParams.get('intent');
  const validDestinations = ['APMC-PUNE', 'APMC-MUM', 'APMC-LSG', 'APMC-NSK'];
  const destinationFilter =
    toParam && validDestinations.includes(toParam) ? toParam : undefined;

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
  const [modalError, setModalError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activityKey, setActivityKey] = useState(0);
  const bookInFlightRef = useRef<boolean>(false);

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
    if (confirmTrip) return;
    void loadTrips();
  }, [loadTrips, tickCount, confirmTrip]);

  const handleBookTrip = async (tripId: string) => {
    if (!selectedBatch || bookInFlightRef.current || bookingBusy) return;
    bookInFlightRef.current = true;
    setError(null);
    setModalError(null);
    setMessage(null);
    setBookingBusy(tripId);
    try {
      const booked = await shelfZeroApi.createFarmerTransportBooking({
        lot_id: selectedBatch.lot_id,
        provider_id: tripId,
      });
      setConfirmTrip(null);
      setMessage(
        `${t.truckBookedMsg} (${booked.booking_id} · ${booked.status})`,
      );
      setActivityKey((k) => k + 1);
      await Promise.all([loadTrips(), refreshState()]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not book space';
      setModalError(msg);
      setError(msg);
    } finally {
      bookInFlightRef.current = false;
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

  const localizeTripReason = (raw: string): string => {
    if (language === 'en') return raw;
    const low = raw.toLowerCase();
    if (low.includes('same-crop') || low.includes('no mixing')) {
      return language === 'mr'
        ? 'एकाच पिकाचा भार: वास किंवा मिसळण्याचा धोका नाही.'
        : 'एक ही फसल का लोड: कोई मिश्रण या गंध जोखिम नहीं।';
    }
    if (low.includes('onion') && low.includes('partition')) {
      return language === 'mr'
        ? 'कांद्याचा तीव्र वास असल्यामुळे ट्रकमध्ये वेगळा कप्पा आवश्यक.'
        : 'प्याज की तेज गंध के कारण अलग पार्टीशन आवश्यक है।';
    }
    if (low.includes('empty')) {
      return language === 'mr' ? 'रिकामी गाडी — सर्व पिकांसाठी सुरक्षित.' : 'खाली ट्रक — सभी फसलों के लिए सुरक्षित।';
    }
    return raw;
  };

  const handleSpeakTransportSummary = () => {
    if (!selectedBatch) return;
    const compat = trips.filter((tr) => tr.compatibility === 'Compatible' && tr.free_q >= selectedBatch.quantity_q);
    const best = compat[0] ?? trips[0];
    const cLabel = cropName(selectedBatch.crop, language);
    const msg = best
      ? language === 'mr'
        ? `${fmtDigits(selectedBatch.quantity_q, 'mr')} क्विंटल ${cLabel} साठी ${fmtDigits(compat.length, 'mr')} सामायिक ट्रक उपलब्ध आहेत. सर्वोत्तम दर ${fmtDigits(best.price_inr_per_q, 'mr')} रुपये प्रति क्विंटल आहे.`
        : language === 'hi'
          ? `${fmtDigits(selectedBatch.quantity_q, 'hi')} क्विंटल ${cLabel} के लिए ${fmtDigits(compat.length, 'hi')} साझा ट्रक उपलब्ध हैं। सबसे कम भाड़ा ${fmtDigits(best.price_inr_per_q, 'hi')} रुपये प्रति क्विंटल है।`
          : `${compat.length} compatible shared trucks found for ${selectedBatch.quantity_q} quintals ${cLabel}, starting at ${best.price_inr_per_q} rupees per quintal.`
      : language === 'mr'
        ? `सध्या सामायिक ट्रक उपलब्ध नाही. एकट्या गाडीचा अंदाजे खर्च ${fmtDigits(soloCostInr, 'mr')} रुपये आहे.`
        : language === 'hi'
          ? `अभी साझा ट्रक उपलब्ध नहीं है। अकेले ट्रक का अनुमानित खर्च ${fmtDigits(soloCostInr, 'hi')} रुपये है।`
          : `No shared truck is currently listed. Estimated solo vehicle cost is ${soloCostInr} rupees.`;
    speakText(msg);
  };

  return (
    <div data-no-translate="true" className="sz-shell">
      <Breadcrumbs items={[{ label: t.navHome, to: '/farmer' }, { label: t.transportViewTitle }]} />

      <div className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-lg bg-[#103922] px-5 py-5 text-white shadow-sm sm:px-7">
        <img
          src="/images/reefer-freight-corridor.jpg"
          alt="Shared refrigerated truck along Sahyadri corridor"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover opacity-60 sm:w-3/5"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0C2E1B] via-[#103922]/92 to-[#103922]/25" />
        <div className="relative z-10 max-w-xl">
          <div className="text-xs font-bold text-emerald-200/90">
            {language === 'mr' ? 'वाहतूक आणि शेअरिंग' : language === 'hi' ? 'परिवहन और साझा ट्रक' : 'Transport & Pooling'}
          </div>
          <h1 className="mt-1 sz-editorial-title text-2xl font-extrabold sm:text-3xl">
            {t.transportViewTitle}
          </h1>
          <p className="mt-1 text-xs text-emerald-100/90 sm:text-sm">{t.transportViewSub}</p>
        </div>
        <button
          type="button"
          onClick={handleSpeakTransportSummary}
          disabled={!selectedBatch}
          className="relative z-10 inline-flex min-h-[42px] items-center gap-2 rounded-full border border-white/25 bg-black/25 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white hover:text-[#103922] disabled:opacity-50"
        >
          <Icon name="speaker" className="h-4 w-4" />
          <span>{t.readAloud}</span>
        </button>
      </div>

      {intentParam && selectedBatch && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-moss/40 bg-moss-tint/70 px-4 py-3 text-sm">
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
          <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-border/80 bg-surface p-4 shadow-xs sm:p-5">
            <div className="flex min-w-[240px] flex-1 items-end gap-3">
              {selectedBatch && <CropVisual crop={selectedBatch.crop} size="sm" className="shrink-0" />}
              <Select
                label={t.selectBatchLabel}
                value={selectedLotId}
                onChange={(e) => setSelectedLotId(e.target.value)}
                wrapperClassName="min-w-[200px] flex-1"
                options={myBatches.map((b) => ({
                  value: b.lot_id,
                  label: `${cropName(b.crop, language)} · ${fmtDigits(b.quantity_q, language)} ${t.quintalsUnit} (${b.lot_id})`,
                }))}
              />
            </div>

            <Tabs
              variant="segmented"
              activeId={mode}
              onChange={(id) => setMode(id as 'shared' | 'solo')}
              ariaLabel={t.transportViewTitle}
              items={[
                { id: 'shared', label: t.sharedTabLabel },
                { id: 'solo', label: t.soloTabLabel },
              ]}
            />
          </div>

          {selectedBatch && (() => {
            const compatTrips = trips.filter((tr) => tr.compatibility === 'Compatible' && tr.free_q >= selectedBatch.quantity_q);
            const lowestPerQ = compatTrips.length > 0 ? Math.min(...compatTrips.map((tr) => tr.price_inr_per_q)) : null;
            const estSharedTotal = lowestPerQ !== null ? Math.round(lowestPerQ * selectedBatch.quantity_q) : null;
            const savings = estSharedTotal !== null ? Math.max(0, soloCostInr - estSharedTotal) : null;
            return (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-wash/75 px-4 py-2.5 text-xs text-ink-muted tabular-nums">
                <span>
                  <strong className="text-ink">{fmtDigits(compatTrips.length, language)}</strong>{' '}
                  {language === 'mr'
                    ? 'योग्य सामायिक ट्रक'
                    : language === 'hi'
                      ? 'उपयुक्त साझा ट्रक'
                      : `compatible shared truck${compatTrips.length === 1 ? '' : 's'}`}
                  {lowestPerQ !== null
                    ? language === 'mr'
                      ? ` · सर्वोत्तम दर ₹${fmtDigits(lowestPerQ, language)}/${t.quintalsUnit}`
                      : language === 'hi'
                        ? ` · सबसे कम दर ₹${fmtDigits(lowestPerQ, language)}/${t.quintalsUnit}`
                        : ` · Best rate ₹${fmtDigits(lowestPerQ, language)}/q`
                    : ''}
                </span>
                <span>
                  {savings && savings > 0
                    ? <strong className="text-moss-dark">
                        {language === 'mr'
                          ? `एकट्या ट्रकपेक्षा ₹${fmtDigits(savings.toLocaleString('en-IN'), language)} वाचवा (₹${fmtDigits(soloCostInr.toLocaleString('en-IN'), language)})`
                          : language === 'hi'
                            ? `अकेले ट्रक से ₹${fmtDigits(savings.toLocaleString('en-IN'), language)} बचाएं (₹${fmtDigits(soloCostInr.toLocaleString('en-IN'), language)})`
                            : `Save up to ₹${fmtDigits(savings.toLocaleString('en-IN'), language)} vs Solo (₹${fmtDigits(soloCostInr.toLocaleString('en-IN'), language)})`}
                      </strong>
                    : <span>{t.estimatedSoloCostLabel}: ₹{fmtDigits(soloCostInr.toLocaleString('en-IN'), language)}</span>}
                </span>
              </div>
            );
          })()}

          {error && (
            <ErrorState
              variant="inline"
              message={error}
              onRetry={() => void loadTrips()}
              retryLabel={language === 'mr' ? 'पुन्हा प्रयत्न करा' : language === 'hi' ? 'पुनः प्रयास करें' : 'Retry'}
            />
          )}
          {message && (
            <ToastBanner
              tone="success"
              message={message}
              onDismiss={() => setMessage(null)}
              action={
                <Link to="/passport" className="text-xs font-bold underline">
                  {language === 'mr' ? 'पैसे व नोंद पहा →' : language === 'hi' ? 'भुगतान व रिकॉर्ड देखें →' : 'Payments & Record →'}
                </Link>
              }
            />
          )}

          {mode === 'solo' && selectedBatch ? (
            <section className="rounded-lg border border-border/75 bg-surface p-5 shadow-xs sm:p-6">
              <div className="text-xs font-semibold text-ink-muted">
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
                {[...trips]
                  .sort((a, b) => {
                    const rank = (c: SharedTripView['compatibility']) =>
                      c === 'Compatible' ? 0 : c === 'Needs separate deck' ? 1 : 2;
                    return rank(a.compatibility) - rank(b.compatibility) || a.price_inr_per_q - b.price_inr_per_q;
                  })
                  .map((trip) => {
                  const badge = compatBadge(trip.compatibility);
                  const hasSpace = trip.free_q >= selectedBatch.quantity_q;
                  const freePct = Math.min(100, Math.max(5, Math.round((trip.free_q / Math.max(1, trip.capacity_q)) * 100)));
                  return (
                    <div
                      key={trip.trip_id}
                      className="rounded-lg border border-border/75 bg-surface p-5 shadow-xs transition-shadow hover:shadow-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-heading text-lg font-bold text-ink">
                              {trip.origin_village} → {friendlyPlace(trip.destination_id)}
                            </span>
                            <span
                              className={`rounded-sm px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <p className="text-sm text-ink-muted">{localizeTripReason(trip.compatibility_reason)}</p>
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

                      <div className="mt-4 grid grid-cols-2 divide-y divide-border/60 rounded-md border border-border/70 bg-bg/50 text-sm sm:grid-cols-4 sm:divide-x sm:divide-y-0">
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
                                      `${cropName(c.crop, language)} (${fmtDigits(c.quantity_q, language)} ${t.quintalsUnit})`,
                                  )
                                  .join(', ')}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        <Button
                          variant="primary"
                          disabled={!hasSpace || bookingBusy === trip.trip_id}
                          loading={bookingBusy === trip.trip_id}
                          onClick={() => {
                            setModalError(null);
                            setConfirmTrip(trip);
                          }}
                        >
                          {t.bookSharedTruckBtn}
                        </Button>
                        <a
                          href={`tel:${trip.driver_phone.replace(/[^+\d]/g, '')}`}
                          className="inline-flex min-h-[44px] items-center rounded-sm border border-border bg-surface px-4 py-2 text-sm font-semibold text-ink hover:border-moss hover:bg-bg"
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

      <MyActivity refreshKey={activityKey} collapsedByDefault />

      {confirmTrip && selectedBatch && (
        <ConfirmationDialog
          open={Boolean(confirmTrip)}
          onClose={() => {
            if (!bookingBusy) {
              setModalError(null);
              setConfirmTrip(null);
            }
          }}
          onConfirm={() => void handleBookTrip(confirmTrip.trip_id)}
          title={
            language === 'mr'
              ? 'वाहतूक जागा पक्की करा'
              : language === 'hi'
                ? 'ट्रक बुकिंग की पुष्टि करें'
                : 'Confirm Shared Transport Booking'
          }
          message={`${confirmTrip.origin_village} → ${friendlyPlace(confirmTrip.destination_id)} · ${confirmTrip.driver_name}`}
          details={
            <div data-no-translate="true" className="space-y-1.5 text-sm text-ink">
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">{t.selectBatchLabel}:</span>
                <strong>{cropName(selectedBatch.crop, language)} · {fmtDigits(selectedBatch.quantity_q, language)} {t.quintalsUnit}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">{t.departureLabel}:</span>
                <strong>{friendlyDateTime(confirmTrip.departure_ts)}</strong>
              </div>
              <div className="flex justify-between gap-2 border-t border-border pt-2">
                <span className="font-semibold text-ink">
                  {language === 'mr' ? 'अंदाजे वाहतूक खर्च' : language === 'hi' ? 'अनुमानित परिवहन खर्च' : 'Est. Freight Cost'}:
                </span>
                <strong className="text-base text-moss-dark tabular-nums">
                  ₹{fmtDigits(Math.round(confirmTrip.price_inr_per_q * selectedBatch.quantity_q), language)}
                </strong>
              </div>
            </div>
          }
          confirmLabel={
            language === 'mr'
              ? 'जागा पक्की करा'
              : language === 'hi'
                ? 'बुकिंग कन्फर्म करें'
                : 'Confirm Space'
          }
          cancelLabel={language === 'mr' ? 'मागे जा' : language === 'hi' ? 'वापस जाएं' : 'Cancel'}
          loading={Boolean(bookingBusy)}
          error={modalError}
        />
      )}
    </div>
  );
};

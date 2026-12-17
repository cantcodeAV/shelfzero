import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { StorageOptionView } from '../../types/shelfzero';
import { cropName, FARMER_T, fmtDigits } from '../../utils/farmerTranslations';
import { friendlyPlace } from '../../utils/friendlyNames';
import { CropVisual, EmptyState, Modal, PageHeader, SkeletonCard } from '../ui';
import { MyActivity } from './MyActivity';

export const FarmerStorageView: React.FC = () => {
  const { lots, activeFarmerId, refreshState } = useShelfZeroState();
  const { language } = useSiteLanguage();
  const [searchParams] = useSearchParams();
  const t = FARMER_T[language];

  const lotParam = searchParams.get('lot');
  const daysParam = searchParams.get('days');
  const buyerParam = searchParams.get('buyer');
  const intentParam = searchParams.get('intent');

  const myBatches = useMemo(
    () => lots.filter((l) => l.is_real_batch && (!activeFarmerId || l.farmer_id === activeFarmerId)),
    [lots, activeFarmerId],
  );

  const [selectedLotId, setSelectedLotId] = useState<string>(() => myBatches[0]?.lot_id ?? '');
  const [durationDays, setDurationDays] = useState<number>(() => {
    const parsed = Number(daysParam);
    return Number.isFinite(parsed) && parsed >= 1 && parsed <= 30 ? Math.round(parsed) : 7;
  });
  const [options, setOptions] = useState<StorageOptionView[]>([]);
  const [loading, setLoading] = useState(false);
  const [bookingBusy, setBookingBusy] = useState<string | null>(null);
  const [confirmChamber, setConfirmChamber] = useState<StorageOptionView | null>(null);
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

  useEffect(() => {
    const parsed = Number(daysParam);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 30) {
      setDurationDays(Math.round(parsed));
    }
  }, [daysParam]);

  const dayChoices = useMemo(
    () => Array.from(new Set([durationDays, 3, 7, 14, 30])).sort((a, b) => a - b),
    [durationDays],
  );

  const selectedBatch = myBatches.find((b) => b.lot_id === selectedLotId) ?? null;

  const loadOptions = useCallback(async () => {
    if (!selectedBatch) {
      setOptions([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await shelfZeroApi.getStorageOptions(
        selectedBatch.crop,
        selectedBatch.quantity_q,
      );
      setOptions(res);
    } catch (e) {
      setOptions([]);
      setError(e instanceof Error ? e.message : 'Unable to load storage facilities right now.');
    } finally {
      setLoading(false);
    }
  }, [selectedBatch]);

  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  const handleBook = async (chamberId: string) => {
    if (!selectedBatch) return;
    setError(null);
    setMessage(null);
    setBookingBusy(chamberId);
    try {
      await shelfZeroApi.createFarmerStorageBooking({
        lot_id: selectedBatch.lot_id,
        provider_id: chamberId,
        duration_days: durationDays,
      });
      setConfirmChamber(null);
      setMessage(t.bookingRequestedMsg);
      setActivityKey((k) => k + 1);
      await Promise.all([loadOptions(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not book storage');
    } finally {
      setBookingBusy(null);
    }
  };

  const recommendedOpt = options.find((o) => o.recommended) ?? options[0] ?? null;
  const otherOptions = options.filter((o) => o.chamber_id !== recommendedOpt?.chamber_id);

  const unitLabel = (unit: 'week' | 'month') =>
    unit === 'week' ? t.perWeekLabel : t.perMonthLabel;

  return (
    <div data-no-translate="true" className="mx-auto w-full max-w-[1160px] space-y-6 p-4 sm:p-6">
      <PageHeader
        eyebrow={language === 'mr' ? 'सुरक्षित साठवणूक' : language === 'hi' ? 'सुरक्षित भंडारण' : 'Cold & Cool Storage'}
        title={t.storageViewTitle}
        subtitle={t.storageViewSub}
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
          description={language === 'mr' ? 'प्रथम मुख्य पानावर पीक नोंदवा.' : language === 'hi' ? 'पहले होम पेज पर अपनी फसल दर्ज करें।' : 'Log a harvest on Home first to compare nearby cooling chambers.'}
        />
      ) : (
        <>
          {/* Batch & Duration Selector */}
          <div className="flex flex-wrap items-center gap-4 rounded-[16px] border border-border/75 bg-surface p-4 shadow-xs sm:p-5">
            {selectedBatch && <CropVisual crop={selectedBatch.crop} size="sm" />}
            <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-ink-muted">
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

            <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              <span>{t.durationDaysLabel}</span>
              <select
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="min-h-[44px] rounded-[10px] border border-border bg-bg px-3.5 text-sm font-semibold text-ink"
              >
                {dayChoices.map((d) => (
                  <option key={d} value={d}>
                    {fmtDigits(d, language)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && (
            <div className="rounded-[12px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
              {error}
            </div>
          )}
          {message && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-moss/40 bg-moss-tint px-4 py-3 text-sm font-semibold text-moss-dark">
              <span>{message}</span>
              {intentParam === 'store_then_sell' && selectedBatch && (
                <Link
                  to={`/dispatch?lot=${encodeURIComponent(selectedBatch.lot_id)}${buyerParam ? `&buyer=${encodeURIComponent(buyerParam)}` : ''}`}
                  className="inline-flex min-h-[36px] items-center font-bold text-moss underline"
                >
                  {t.nextPlanTransportLink}
                </Link>
              )}
            </div>
          )}

          {/* Recommended Storage Card */}
          {loading && options.length === 0 && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <SkeletonCard rows={4} />
              <SkeletonCard rows={4} />
            </div>
          )}
          {recommendedOpt && selectedBatch && (
            <section className="rounded-[16px] border border-moss/50 bg-moss-tint/55 p-5 shadow-xs sm:p-6">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-moss-dark">
                  {t.recommendedStorageLabel}
                </span>
                <span className="rounded-[8px] bg-moss px-2.5 py-0.5 text-xs font-bold text-surface">
                  {t.bestBadge}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <h2 className="font-heading text-xl font-bold text-ink">
                    {recommendedOpt.hub_name} — {recommendedOpt.chamber_name}
                  </h2>
                  <p className="text-sm text-ink-muted">{recommendedOpt.reason}</p>
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-sm font-medium text-ink">
                    <span>
                      {t.distanceLabel}:{' '}
                      <strong>{fmtDigits(recommendedOpt.distance_km, language)} km</strong>
                    </span>
                    <span>
                      {t.freeSpaceLabel}:{' '}
                      <strong className="tabular-nums">
                        {fmtDigits(recommendedOpt.free_q, language)} / {fmtDigits(recommendedOpt.capacity_q, language)} {t.quintalsUnit}
                      </strong>
                    </span>
                    <span className="rounded-[8px] border border-border bg-surface px-2.5 py-0.5 text-xs font-semibold text-ink tabular-nums">
                      {fmtDigits(recommendedOpt.temp_c, language)}°C · {fmtDigits(recommendedOpt.rh_pct, language)}% RH
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full max-w-xs overflow-hidden rounded-full bg-surface">
                    <div
                      className="h-full rounded-full bg-moss transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(6, Math.round((recommendedOpt.free_q / Math.max(1, recommendedOpt.capacity_q)) * 100)))}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <div className="text-xs text-ink-muted">
                    ₹{fmtDigits(recommendedOpt.price, language)} /{' '}
                    {unitLabel(recommendedOpt.price_unit)} / {t.quintalsUnit}
                  </div>
                  <div className="tabular-nums text-2xl font-extrabold text-moss-dark">
                    ₹{fmtDigits(recommendedOpt.total_batch_price, language)}
                  </div>
                  <div className="text-xs text-ink-muted">
                    {t.totalForBatchLabel} ({fmtDigits(selectedBatch.quantity_q, language)}{' '}
                    {t.quintalsUnit} / {unitLabel(recommendedOpt.price_unit)})
                  </div>
                  <button
                    type="button"
                    disabled={
                      recommendedOpt.free_q < selectedBatch.quantity_q ||
                      bookingBusy === recommendedOpt.chamber_id
                    }
                    onClick={() => setConfirmChamber(recommendedOpt)}
                    className="mt-3 min-h-[44px] rounded-[10px] bg-moss px-5 py-2 text-sm font-semibold text-surface shadow-xs transition-colors hover:bg-moss-dark disabled:opacity-50"
                  >
                    {bookingBusy === recommendedOpt.chamber_id ? '...' : t.bookStorageBtn}
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Other Storage Options */}
          {otherOptions.length > 0 && selectedBatch && (
            <section className="rounded-[16px] border border-border/75 bg-surface p-5 shadow-xs sm:p-6">
              <h2 className="mb-3 font-heading text-lg font-bold tracking-tight text-ink">
                {t.otherStorageLabel} {loading ? '...' : ''}
              </h2>
              <div className="space-y-2.5">
                {otherOptions.map((opt) => {
                  const fits = opt.free_q >= selectedBatch.quantity_q;
                  return (
                    <div
                      key={opt.chamber_id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border/80 bg-bg/50 p-4 transition-colors hover:border-moss/50 hover:bg-surface"
                    >
                      <div className="space-y-1">
                        <div className="text-base font-bold text-ink">
                          {opt.hub_name} — {opt.chamber_name}
                        </div>
                        <div className="text-sm text-ink-muted">{opt.reason}</div>
                        <div className="text-xs font-medium text-ink tabular-nums">
                          {t.distanceLabel}: {fmtDigits(opt.distance_km, language)} km ·{' '}
                          {t.freeSpaceLabel}: {fmtDigits(opt.free_q, language)} {t.quintalsUnit}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-right tabular-nums">
                          <div className="text-lg font-bold text-ink">
                            ₹{fmtDigits(opt.total_batch_price, language)}
                          </div>
                          <div className="text-xs text-ink-muted">
                            ₹{fmtDigits(opt.price, language)} / {unitLabel(opt.price_unit)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!fits || bookingBusy === opt.chamber_id}
                          onClick={() => setConfirmChamber(opt)}
                          className="min-h-[44px] rounded-[10px] border border-moss bg-surface px-4 text-sm font-semibold text-moss-dark transition-colors hover:bg-moss-tint disabled:opacity-40"
                        >
                          {bookingBusy === opt.chamber_id ? '...' : t.bookStorageBtn}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      <MyActivity refreshKey={activityKey} />

      {confirmChamber && selectedBatch && (
        <Modal
          open={Boolean(confirmChamber)}
          onClose={() => setConfirmChamber(null)}
          title={t.bookStorageBtn}
        >
          <div data-no-translate="true" className="space-y-4 p-5 sm:p-6">
            <div>
              <h2 className="font-heading text-lg font-bold text-ink">
                {language === 'mr'
                  ? 'साठवणूक विनंती पक्की करा'
                  : language === 'hi'
                    ? 'भंडारण बुकिंग की पुष्टि करें'
                    : 'Confirm Storage Request'}
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                {confirmChamber.hub_name} — {confirmChamber.chamber_name} ({fmtDigits(confirmChamber.temp_c, language)}°C)
              </p>
            </div>

            <div className="space-y-2 rounded-[12px] border border-border bg-bg p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-muted">{t.selectBatchLabel}:</span>
                <strong>{cropName(selectedBatch.crop, language)} · {fmtDigits(selectedBatch.quantity_q, language)} {t.quintalsUnit}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">{t.durationDaysLabel}:</span>
                <strong>{fmtDigits(durationDays, language)} {language === 'mr' ? 'दिवस' : language === 'hi' ? 'दिन' : 'days'}</strong>
              </div>
              <div className="flex justify-between border-t border-border pt-2">
                <span className="font-semibold text-ink">{t.totalForBatchLabel}:</span>
                <strong className="text-lg text-moss-dark tabular-nums">
                  ₹{fmtDigits(confirmChamber.total_batch_price, language)}
                </strong>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmChamber(null)}
                className="min-h-[44px] rounded-[10px] border border-border bg-surface px-4 text-sm font-semibold text-ink hover:bg-bg"
              >
                {language === 'mr' ? 'मागे जा' : language === 'hi' ? 'वापस जाएं' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={bookingBusy === confirmChamber.chamber_id}
                onClick={() => void handleBook(confirmChamber.chamber_id)}
                className="min-h-[44px] rounded-[10px] bg-moss px-5 text-sm font-semibold text-surface hover:bg-moss-dark disabled:opacity-50"
              >
                {bookingBusy === confirmChamber.chamber_id
                  ? '...'
                  : language === 'mr'
                    ? 'बुकिंग पक्की करा'
                    : language === 'hi'
                      ? 'बुकिंग कन्फर्म करें'
                      : 'Confirm Booking'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

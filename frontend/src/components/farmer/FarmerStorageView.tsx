import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { StorageOptionView } from '../../types/shelfzero';
import { cropName, FARMER_T, fmtDigits } from '../../utils/farmerTranslations';
import { friendlyPlace } from '../../utils/friendlyNames';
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
    try {
      const res = await shelfZeroApi.getStorageOptions(
        selectedBatch.crop,
        selectedBatch.quantity_q,
      );
      setOptions(res);
    } catch {
      setOptions([]);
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
    <div data-no-translate="true" className="w-full space-y-5 p-4 sm:p-6">
      <div className="border-b border-border pb-3">
        <h1 className="font-heading text-2xl font-semibold text-soil">
          {t.storageViewTitle}
        </h1>
        <p className="text-sm text-ink-muted">{t.storageViewSub}</p>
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
          {/* Batch & Duration Selector */}
          <div className="flex flex-wrap items-center gap-4 rounded-[14px] border border-border bg-surface p-4">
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

            <label className="flex flex-col gap-1 text-sm font-semibold text-soil">
              <span>{t.durationDaysLabel}</span>
              <select
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="min-h-[44px] rounded-[14px] border border-border bg-bg px-3.5 text-base text-ink"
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
            <div className="rounded-[14px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
              {error}
            </div>
          )}
          {message && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-moss bg-moss-tint px-4 py-3 text-sm font-semibold text-moss">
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
          {recommendedOpt && selectedBatch && (
            <section className="rounded-[14px] border border-moss bg-moss-tint p-5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-moss">
                  {t.recommendedStorageLabel}
                </span>
                <span className="rounded-full bg-moss px-3 py-0.5 text-xs font-semibold text-surface">
                  {t.bestBadge}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="font-heading text-xl font-bold text-ink">
                    {recommendedOpt.hub_name} — {recommendedOpt.chamber_name}
                  </h2>
                  <p className="text-sm text-ink-muted">{recommendedOpt.reason}</p>
                  <div className="flex flex-wrap gap-4 pt-1 text-sm font-medium text-ink">
                    <span>
                      {t.distanceLabel}:{' '}
                      <strong>{fmtDigits(recommendedOpt.distance_km, language)} km</strong>
                    </span>
                    <span>
                      {t.freeSpaceLabel}:{' '}
                      <strong>
                        {fmtDigits(recommendedOpt.free_q, language)} {t.quintalsUnit}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <div className="text-xs text-ink-muted">
                    ₹{fmtDigits(recommendedOpt.price, language)} /{' '}
                    {unitLabel(recommendedOpt.price_unit)} / {t.quintalsUnit}
                  </div>
                  <div className="tabular-nums text-2xl font-bold text-moss">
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
                    onClick={() => void handleBook(recommendedOpt.chamber_id)}
                    className="mt-3 min-h-[44px] rounded-full bg-moss px-5 py-2 text-sm font-semibold text-surface hover:bg-moss-dark disabled:opacity-50"
                  >
                    {bookingBusy === recommendedOpt.chamber_id ? '...' : t.bookStorageBtn}
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Other Storage Options */}
          {otherOptions.length > 0 && selectedBatch && (
            <section className="rounded-[14px] border border-border bg-surface p-5">
              <h2 className="mb-3 font-heading text-lg font-semibold text-soil">
                {t.otherStorageLabel} {loading ? '...' : ''}
              </h2>
              <div className="space-y-3">
                {otherOptions.map((opt) => {
                  const fits = opt.free_q >= selectedBatch.quantity_q;
                  return (
                    <div
                      key={opt.chamber_id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-bg p-4"
                    >
                      <div className="space-y-1">
                        <div className="text-base font-bold text-ink">
                          {opt.hub_name} — {opt.chamber_name}
                        </div>
                        <div className="text-sm text-ink-muted">{opt.reason}</div>
                        <div className="text-sm text-ink">
                          {t.distanceLabel}: {fmtDigits(opt.distance_km, language)} km ·{' '}
                          {t.freeSpaceLabel}: {fmtDigits(opt.free_q, language)} {t.quintalsUnit}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-right">
                          <div className="tabular-nums text-lg font-bold text-ink">
                            ₹{fmtDigits(opt.total_batch_price, language)}
                          </div>
                          <div className="text-xs text-ink-muted">
                            ₹{fmtDigits(opt.price, language)} / {unitLabel(opt.price_unit)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!fits || bookingBusy === opt.chamber_id}
                          onClick={() => void handleBook(opt.chamber_id)}
                          className="min-h-[44px] rounded-full border border-moss bg-surface px-4 text-sm font-semibold text-moss hover:bg-moss-tint disabled:opacity-40"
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
    </div>
  );
};

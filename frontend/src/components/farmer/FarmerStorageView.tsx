import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { StorageOptionView } from '../../types/shelfzero';
import { cropName, FARMER_T, fmtDigits } from '../../utils/farmerTranslations';
import { friendlyPlace } from '../../utils/friendlyNames';
import {
  Breadcrumbs,
  Button,
  ConfirmationDialog,
  CropVisual,
  EmptyState,
  ErrorState,
  MetricStrip,
  PageHeader,
  Select,
  SkeletonCard,
  StatusBadge,
  ToastBanner,
} from '../ui';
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
    () => Array.from(new Set([durationDays, 1, 2, 3, 7, 14, 30])).sort((a, b) => a - b),
    [durationDays],
  );

  const selectedBatch = myBatches.find((b) => b.lot_id === selectedLotId) ?? null;
  const loadSeqRef = useRef(0);

  const loadOptions = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    if (!selectedBatch) {
      setOptions([]);
      return;
    }
    setOptions([]);
    setConfirmChamber(null);
    setLoading(true);
    setError(null);
    try {
      const res = await shelfZeroApi.getStorageOptions(
        selectedBatch.crop,
        selectedBatch.quantity_q,
        durationDays,
        selectedBatch.lot_id,
      );
      if (loadSeqRef.current === seq) {
        setOptions(res);
      }
    } catch (e) {
      if (loadSeqRef.current === seq) {
        setOptions([]);
        setError(e instanceof Error ? e.message : 'Unable to load storage facilities right now.');
      }
    } finally {
      if (loadSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [selectedBatch, durationDays]);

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

  const recommendedOpt = options.find((o) => o.recommended) ?? null;
  const otherOptions = recommendedOpt
    ? options.filter((o) => o.chamber_id !== recommendedOpt.chamber_id)
    : options;

  const recommendationHeadline = (opt: StorageOptionView) => {
    if (opt.recommendation_tag === 'BEST_NEAREST') {
      return language === 'mr'
        ? 'सर्वोत्तम आणि सर्वात जवळचे गोदाम'
        : language === 'hi'
          ? 'सर्वोत्तम और सबसे नजदीकी स्टोरेज'
          : 'Best Match · Nearest Compatible Facility';
    }
    return language === 'mr'
      ? 'तुमच्या पिकासाठी सर्वोत्तम सुरक्षित पर्याय'
      : language === 'hi'
        ? 'आपकी फसल के लिए सर्वोत्तम सुरक्षित विकल्प'
        : 'Best Overall Match (Safe & Available)';
  };

  const optionTagBadge = (opt: StorageOptionView) => {
    if (opt.recommendation_tag === 'NEAREST_COMPATIBLE') {
      return {
        label: language === 'mr' ? 'सर्वात जवळचे सुरक्षित' : language === 'hi' ? 'सबसे नजदीकी सुरक्षित' : 'Nearest Compatible',
        cls: 'bg-moss-tint text-moss-dark border border-moss/30',
      };
    }
    if (opt.recommendation_tag === 'NEAREST_INELIGIBLE' || opt.is_nearest_facility) {
      return {
        label: language === 'mr' ? 'जवळचे (सध्या अनुपलब्ध/अयोग्य)' : language === 'hi' ? 'सबसे नजदीकी (अनुपलब्ध/अयोग्य)' : 'Nearest Facility (Ineligible)',
        cls: 'bg-ochre-tint text-ochre border border-ochre/30',
      };
    }
    return null;
  };

  const unitLabel = (unit: 'week' | 'month') =>
    unit === 'week' ? t.perWeekLabel : t.perMonthLabel;

  return (
    <div data-no-translate="true" className="mx-auto w-full max-w-[1160px] space-y-6 p-4 sm:p-6">
      <Breadcrumbs items={[{ label: t.navHome, to: '/farmer' }, { label: t.storageViewTitle }]} />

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
          <div className="flex flex-wrap items-end gap-4 rounded-lg border border-border/80 bg-surface p-4 shadow-xs sm:p-5">
            {selectedBatch && <CropVisual crop={selectedBatch.crop} size="sm" className="shrink-0" />}
            <Select
              label={t.selectBatchLabel}
              value={selectedLotId}
              onChange={(e) => setSelectedLotId(e.target.value)}
              wrapperClassName="min-w-[220px] flex-1"
              options={myBatches.map((b) => ({
                value: b.lot_id,
                label: `${cropName(b.crop, language)} · ${fmtDigits(b.quantity_q, language)} ${t.quintalsUnit} (${b.lot_id})`,
              }))}
            />
            <Select
              label={t.durationDaysLabel}
              value={String(durationDays)}
              onChange={(e) => setDurationDays(Number(e.target.value))}
              wrapperClassName="min-w-[130px]"
              options={dayChoices.map((d) => ({
                value: String(d),
                label: fmtDigits(d, language),
              }))}
            />
          </div>

          {selectedBatch && (
            <MetricStrip
              columns={4}
              items={[
                {
                  label: t.selectBatchLabel,
                  value: `${cropName(selectedBatch.crop, language)} · ${fmtDigits(selectedBatch.quantity_q, language)} ${t.quintalsUnit}`,
                  sublabel: selectedBatch.lot_id,
                },
                {
                  label: language === 'mr' ? 'सर्वोत्तम सुरक्षित अंतर' : language === 'hi' ? 'सर्वोत्तम सुरक्षित दूरी' : 'Best Safe Distance',
                  value: recommendedOpt ? `${fmtDigits(recommendedOpt.distance_km, language)} km` : '—',
                  sublabel: recommendedOpt?.hub_name,
                  tone: 'moss',
                },
                {
                  label: language === 'mr' ? 'चेंबर तापमान / आर्द्रता' : language === 'hi' ? 'चैंबर तापमान / नमी' : 'Chamber Temp / RH',
                  value: recommendedOpt ? `${fmtDigits(recommendedOpt.temp_c, language)}°C · ${fmtDigits(recommendedOpt.rh_pct, language)}%` : '—',
                  sublabel: recommendedOpt ? `${fmtDigits(recommendedOpt.free_q, language)}/${fmtDigits(recommendedOpt.capacity_q, language)} ${t.quintalsUnit} ${t.freeSpaceLabel}` : undefined,
                },
                {
                  label: t.totalForBatchLabel,
                  value: recommendedOpt ? `₹${fmtDigits(recommendedOpt.total_batch_price, language)}` : '—',
                  sublabel: `${fmtDigits(durationDays, language)} ${language === 'mr' ? 'दिवस' : language === 'hi' ? 'दिन' : 'days'}`,
                  tone: 'moss',
                },
              ]}
            />
          )}

          {error && (
            <ErrorState
              variant="inline"
              message={error}
              onRetry={() => void loadOptions()}
              retryLabel={language === 'mr' ? 'पुन्हा प्रयत्न करा' : language === 'hi' ? 'पुनः प्रयास करें' : 'Retry'}
            />
          )}
          {message && (
            <ToastBanner
              tone="success"
              message={message}
              onDismiss={() => setMessage(null)}
              action={
                intentParam === 'store_then_sell' && selectedBatch ? (
                  <Link
                    to={`/dispatch?lot=${encodeURIComponent(selectedBatch.lot_id)}${buyerParam ? `&buyer=${encodeURIComponent(buyerParam)}` : ''}`}
                    className="inline-flex min-h-[36px] items-center font-bold text-moss underline"
                  >
                    {t.nextPlanTransportLink}
                  </Link>
                ) : undefined
              }
            />
          )}

          {/* Recommended Storage Card */}
          {loading && options.length === 0 && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <SkeletonCard rows={4} />
              <SkeletonCard rows={4} />
            </div>
          )}
          {!loading && options.length > 0 && !recommendedOpt && selectedBatch && (
            <div className="rounded-[14px] border border-ochre bg-ochre-tint px-4 py-3 text-sm font-semibold text-ink">
              {language === 'mr'
                ? 'सध्या सर्व चेंबरमध्ये पुरेशी जागा किंवा पीक-सुरक्षित तापमान नाही. खालील तपशील पहा किंवा वेगळी मुदत निवडा.'
                : language === 'hi'
                  ? 'फ़िलहाल किसी भी चेंबर में पूरी जगह या फसल-सुरक्षित तापमान उपलब्ध नहीं है। नीचे कारण देखें।'
                  : 'No facility currently fits your full batch with crop-safe temperature. Review reasons below.'}
            </div>
          )}
          {recommendedOpt && selectedBatch && (
            <section className="rounded-[16px] border border-moss/50 bg-moss-tint/55 p-5 shadow-xs sm:p-6">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-moss-dark">
                  {recommendationHeadline(recommendedOpt)}
                </span>
                <span className="rounded-[8px] bg-moss px-2.5 py-0.5 text-xs font-bold text-surface">
                  {recommendedOpt.recommendation_tag === 'BEST_NEAREST'
                    ? (language === 'mr' ? 'सर्वोत्तम · जवळचे' : language === 'hi' ? 'सर्वोत्तम · नजदीकी' : 'Best & Nearest')
                    : (language === 'mr' ? 'सर्वोत्तम एकूण' : language === 'hi' ? 'सर्वोत्तम कुल' : 'Best Overall')}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <h2 className="font-heading text-xl font-bold text-ink">
                    {recommendedOpt.hub_name} — {recommendedOpt.chamber_name}
                  </h2>
                  <p className="text-sm text-ink-muted">
                    {recommendedOpt.recommendation_reason || recommendedOpt.reason}
                  </p>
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
                    ₹{fmtDigits(recommendedOpt.price, language)} / {unitLabel(recommendedOpt.price_unit)} / {t.quintalsUnit}
                    {recommendedOpt.daily_rate_inr_q !== undefined && (
                      <span> (₹{fmtDigits(recommendedOpt.daily_rate_inr_q, language)}/q/day)</span>
                    )}
                  </div>
                  <div className="tabular-nums text-2xl font-extrabold text-moss-dark">
                    ₹{fmtDigits(recommendedOpt.total_batch_price, language)}
                  </div>
                  <div className="text-xs text-ink-muted">
                    {t.totalForBatchLabel}: {fmtDigits(selectedBatch.quantity_q, language)}{' '}
                    {t.quintalsUnit} × {fmtDigits(recommendedOpt.duration_days ?? durationDays, language)}{' '}
                    {language === 'mr' ? 'दिवस' : language === 'hi' ? 'दिन' : 'days'}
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
                  const compatOk = opt.compatible !== false;
                  const tagBadge = optionTagBadge(opt);
                  return (
                    <div
                      key={opt.chamber_id}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-[14px] border p-4 transition-colors ${
                        !compatOk
                          ? 'border-brick/40 bg-brick-tint/35'
                          : 'border-border/80 bg-bg/50 hover:border-moss/50 hover:bg-surface'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="text-base font-bold text-ink">
                            {opt.hub_name} — {opt.chamber_name}
                          </div>
                          {!compatOk && (
                            <StatusBadge
                              tone="danger"
                              label={
                                language === 'mr'
                                  ? 'असुरक्षित तापमान / वास धोका'
                                  : language === 'hi'
                                    ? 'असुरक्षित तापमान / गंध जोखिम'
                                    : 'Crop Unsafe (Blocked)'
                              }
                              dot={false}
                            />
                          )}
                          {tagBadge && compatOk && (
                            <StatusBadge
                              tone={opt.recommendation_tag === 'NEAREST_COMPATIBLE' ? 'success' : 'warning'}
                              label={tagBadge.label}
                              dot={false}
                            />
                          )}
                        </div>
                        <div className={`text-sm ${!compatOk ? 'font-medium text-brick' : 'text-ink-muted'}`}>
                          {opt.incompatibility_reason || opt.recommendation_reason || opt.reason}
                        </div>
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
                            ₹{fmtDigits(opt.price, language)} / {unitLabel(opt.price_unit)} ·{' '}
                            {fmtDigits(selectedBatch.quantity_q, language)}q × {fmtDigits(opt.duration_days ?? durationDays, language)}d
                          </div>
                        </div>
                        <Button
                          variant="secondary"
                          disabled={!fits || !compatOk || bookingBusy === opt.chamber_id}
                          loading={bookingBusy === opt.chamber_id}
                          onClick={() => {
                            setError(null);
                            setConfirmChamber(opt);
                          }}
                          className={compatOk ? 'border-moss text-moss-dark hover:bg-moss-tint' : 'opacity-60'}
                        >
                          {!compatOk
                            ? language === 'mr'
                              ? 'अयोग्य'
                              : language === 'hi'
                                ? 'अनुपयुक्त'
                                : 'Unsafe'
                            : t.bookStorageBtn}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      <MyActivity refreshKey={activityKey} collapsedByDefault />

      {confirmChamber && selectedBatch && (
        <ConfirmationDialog
          open={Boolean(confirmChamber)}
          onClose={() => {
            if (!bookingBusy) setConfirmChamber(null);
          }}
          onConfirm={() => void handleBook(confirmChamber.chamber_id)}
          title={
            language === 'mr'
              ? 'साठवणूक विनंती पक्की करा'
              : language === 'hi'
                ? 'भंडारण बुकिंग की पुष्टि करें'
                : 'Confirm Storage Request'
          }
          message={`${confirmChamber.hub_name} — ${confirmChamber.chamber_name} (${fmtDigits(confirmChamber.temp_c, language)}°C)`}
          details={
            <div data-no-translate="true" className="space-y-1.5 text-sm text-ink">
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">{t.selectBatchLabel}:</span>
                <strong>{cropName(selectedBatch.crop, language)} · {fmtDigits(selectedBatch.quantity_q, language)} {t.quintalsUnit}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">
                  {language === 'mr' ? 'दर' : language === 'hi' ? 'दर' : 'Rate'}:
                </span>
                <strong>
                  ₹{fmtDigits(confirmChamber.price, language)} / {unitLabel(confirmChamber.price_unit)} / q
                  {confirmChamber.daily_rate_inr_q !== undefined ? ` (₹${fmtDigits(confirmChamber.daily_rate_inr_q, language)}/q/d)` : ''}
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">{t.durationDaysLabel}:</span>
                <strong>{fmtDigits(durationDays, language)} {language === 'mr' ? 'दिवस' : language === 'hi' ? 'दिन' : 'days'}</strong>
              </div>
              <div className="flex justify-between gap-2 border-t border-border pt-2">
                <span className="font-semibold text-ink">{t.totalForBatchLabel}:</span>
                <strong className="text-base text-moss-dark tabular-nums">
                  ₹{fmtDigits(confirmChamber.total_batch_price, language)}
                </strong>
              </div>
            </div>
          }
          confirmLabel={
            language === 'mr'
              ? 'बुकिंग पक्की करा'
              : language === 'hi'
                ? 'बुकिंग कन्फर्म करें'
                : 'Confirm Booking'
          }
          cancelLabel={language === 'mr' ? 'मागे जा' : language === 'hi' ? 'वापस जाएं' : 'Cancel'}
          loading={bookingBusy === confirmChamber.chamber_id}
          error={error}
        />
      )}
    </div>
  );
};

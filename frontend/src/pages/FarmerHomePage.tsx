import React, { useEffect, useRef, useState } from 'react';
import { MyActivity } from '../components/farmer/MyActivity';
import { useNavigate } from 'react-router-dom';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { Icon } from '../components/ui/Icon';
import { useFarmerActions, useLotDecisions, useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { CropType, GradeType, StorageTierType, VoiceParseResponse } from '../types/shelfzero';
import { startWavRecording, type WavRecordingSession } from '../utils/audioWavRecorder';
import {
  cropName,
  FARMER_T,
  fmtDigits,
  marketName,
  riskLabel,
  storageTierName,
} from '../utils/farmerTranslations';

const MANDI_TO_ID: Record<string, string> = {
  pune: 'APMC-PUNE',
  mumbai_vashi: 'APMC-MUM',
  nashik: 'APMC-NSK',
  lasalgaon: 'APMC-LSG',
  pimpalgaon: 'APMC-NSK',
};

const BASE_RSL_BY_CROP: Record<CropType, number> = {
  tomato: 72,
  onion: 168,
  potato: 168,
};

type UnitMode = 'quintal' | 'crate' | 'bag';

const CropIllustration: React.FC<{ crop: CropType }> = ({ crop }) => {
  if (crop === 'tomato') {
    return (
      <svg viewBox="0 0 64 48" className="h-12 w-16" aria-hidden="true">
        <circle cx="23" cy="29" r="13" fill="#D93829" />
        <circle cx="19" cy="25" r="3" fill="#F27D72" opacity="0.7" />
        <circle cx="40" cy="27" r="14" fill="#E34434" />
        <circle cx="35" cy="22" r="3.5" fill="#F69288" opacity="0.7" />
        <path d="M23 16c-2-4-5-5-7-4 3 2 4 4 5 5M23 16c2-4 5-5 7-4-3 2-4 4-5 5M23 16v-5" stroke="#2D6A3E" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        <path d="M40 13c-2-4-5-5-7-4 3 2 4 4 5 5M40 13c2-4 5-5 7-4-3 2-4 4-5 5M40 13v-5" stroke="#2D6A3E" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      </svg>
    );
  }
  if (crop === 'onion') {
    return (
      <svg viewBox="0 0 64 48" className="h-12 w-16" aria-hidden="true">
        <path d="M24 14c0-4 2-7 3-9 0 3 1 6 1 9 5 2 10 8 10 15 0 8-6 14-14 14S10 37 10 29c0-7 5-13 14-15z" fill="#A24B6E" />
        <path d="M24 16c-4 3-7 8-7 13 0 6 3 10 7 12" stroke="#C97897" strokeWidth="2" fill="none" />
        <path d="M42 18c0-3 1.5-5 2.5-7 0 2.5 1 5 1 7 4 2 8 6.5 8 12 0 6.5-5 11.5-11.5 11.5S31 36.5 31 30c0-5.5 4-10 11-12z" fill="#B85D82" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 48" className="h-12 w-16" aria-hidden="true">
      <ellipse cx="26" cy="28" rx="16" ry="12" transform="rotate(-12 26 28)" fill="#C69553" />
      <ellipse cx="41" cy="24" rx="13" ry="10" transform="rotate(14 41 24)" fill="#D6A969" />
      <circle cx="21" cy="25" r="1.4" fill="#8D6432" />
      <circle cx="30" cy="31" r="1.4" fill="#8D6432" />
      <circle cx="43" cy="22" r="1.3" fill="#8D6432" />
    </svg>
  );
};

export const FarmerHomePage: React.FC = () => {
  const {
    lots,
    hubs,
    trucks,
    alerts,
    whatsappMessages,
    activeFarmerId,
    activeFarmer,
    setSelectedLotId,
    openRescueModalForLot,
  } = useShelfZeroState();
  const {
    language,
    setLanguage,
    submitting,
    logHarvest,
    approveWhatsAppRescue,
    speakText,
  } = useFarmerActions();
  const { language: siteLang } = useSiteLanguage();
  const navigate = useNavigate();

  useEffect(() => {
    if (siteLang !== language) setLanguage(siteLang);
  }, [siteLang, language, setLanguage]);

  const t = FARMER_T[language];

  // Wizard State
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [crop, setCrop] = useState<CropType>('tomato');
  const [unitMode, setUnitMode] = useState<UnitMode>('quintal');
  const [unitCount, setUnitCount] = useState<number>(6);
  const [grade, setGrade] = useState<GradeType>('A');
  const [storageTier, setStorageTier] = useState<StorageTierType>('evaporative');
  const [destinationId, setDestinationId] = useState<string>('APMC-PUNE');
  const [expectedPrice, setExpectedPrice] = useState<string>('');
  const [village, setVillage] = useState<string>(() => activeFarmer?.village ?? '');
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [showAllBatches, setShowAllBatches] = useState<boolean>(false);
  const [activityRefreshKey, setActivityRefreshKey] = useState<number>(0);
  const [selectedAdviceLotId, setSelectedAdviceLotId] = useState<string>('');
  const [pricesRising, setPricesRising] = useState<boolean>(false);

  // Voice State
  const [listening, setListening] = useState<boolean>(false);
  const [voiceParsing, setVoiceParsing] = useState<boolean>(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [showTextFallback, setShowTextFallback] = useState<boolean>(false);
  const [voiceText, setVoiceText] = useState<string>('');
  const wavRecorderRef = useRef<WavRecordingSession | null>(null);
  const autoStopTimerRef = useRef<number | null>(null);
  const wizardRef = useRef<HTMLDivElement | null>(null);

  const unitMultiplier = unitMode === 'crate' ? 0.25 : unitMode === 'bag' ? 0.5 : 1;
  const quantityQ = Math.max(1, Math.round(unitCount * unitMultiplier * 2) / 2);

  const realBatches = lots.filter(
    (l) => l.is_real_batch && (!activeFarmerId || l.farmer_id === activeFarmerId),
  );
  const redLots = realBatches.filter((l) => l.risk_status === 'RED');
  const amberLots = realBatches.filter((l) => l.risk_status === 'AMBER');
  const urgentLot = redLots[0] ?? amberLots[0] ?? null;
  const adviceLot =
    realBatches.find((l) => l.lot_id === selectedAdviceLotId) ?? urgentLot ?? realBatches[0] ?? null;
  const { report: adviceReport } = useLotDecisions(adviceLot?.lot_id ?? null, 3, 0.35);

  useEffect(() => {
    if (activeFarmer?.village && !village) {
      setVillage(activeFarmer.village);
    }
  }, [activeFarmer?.village, village]);

  useEffect(() => {
    let cancelled = false;
    shelfZeroApi
      .getMandiIntelligence(crop)
      .then((res) => {
        if (cancelled) return;
        const marketsList = (res as { corridor_markets?: { modal_price_inr_q?: number }[] })?.corridor_markets;
        const firstModal = marketsList?.[0]?.modal_price_inr_q;
        if (typeof firstModal === 'number' && firstModal > 0) {
          setExpectedPrice(String(Math.round(firstModal)));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [crop]);

  useEffect(() => {
    if (!adviceLot) {
      setPricesRising(false);
      return;
    }
    let cancelled = false;
    shelfZeroApi
      .getMarketOutlook(adviceLot.crop)
      .then((res) => {
        if (cancelled) return;
        const days = res?.series?.[0]?.days ?? [];
        if (days.length >= 2) {
          const first = days[0].p50;
          const last = days[days.length - 1].p50;
          setPricesRising(last > first + 30);
        } else {
          setPricesRising(false);
        }
      })
      .catch(() => {
        if (!cancelled) setPricesRising(false);
      });
    return () => {
      cancelled = true;
    };
  }, [adviceLot?.lot_id, adviceLot?.crop]);

  const freeChambersCount = hubs.reduce(
    (acc, h) => acc + h.chambers.filter((c) => c.capacity_q - c.occupied_q >= 2).length,
    0,
  );
  const marketOppCount = lots.filter((l) => Boolean(l.recommended_action)).length;
  const transportCount = trucks.length;
  const otherAlertsCount = Math.max(alerts.filter((a) => !a.resolved).length, redLots.length);

  const pendingWa = whatsappMessages.find((m) => m.direction === 'OUTBOUND' && !m.approved);

  const adjustUnits = (delta: number) => {
    setUnitCount((prev) => Math.max(1, Math.min(400, prev + delta)));
  };

  const handleSaveHarvest = async () => {
    setSavedNotice(false);
    const parsedPrice = Number(expectedPrice);
    const created = await logHarvest({
      farmer_id: activeFarmerId,
      farmer_name: activeFarmer?.farmer_name ?? t.farmerProfileName,
      crop,
      quantity_q: quantityQ,
      grade,
      storage_tier: storageTier,
      destination_id: destinationId,
      expected_price_inr_q: parsedPrice > 0 ? parsedPrice : undefined,
      village: village.trim() || activeFarmer?.village || '',
    });
    if (created) {
      setSavedNotice(true);
      setStep(1);
      setActivityRefreshKey((k) => k + 1);
      const spoken =
        language === 'mr'
          ? `${fmtDigits(created.quantity_q, 'mr')} क्विंटल ${cropName(created.crop, 'mr')} जतन केले.`
          : language === 'hi'
            ? `${fmtDigits(created.quantity_q, 'hi')} क्विंटल ${cropName(created.crop, 'hi')} सहेजा गया।`
            : `Saved ${created.quantity_q} quintals of ${cropName(created.crop, 'en')}.`;
      speakText(spoken);
    }
  };

  const applyParsedSlots = (slots: VoiceParseResponse['slots'], heardText?: string) => {
    if (slots.crop) setCrop(slots.crop);
    if (slots.qty_quintals !== null || slots.raw_qty !== null) {
      const qVal = slots.qty_quintals ?? slots.raw_qty ?? 6;
      setUnitMode('quintal');
      setUnitCount(Math.max(1, Math.round(qVal * 2) / 2));
    }
    if (slots.mandi && MANDI_TO_ID[slots.mandi]) {
      setDestinationId(MANDI_TO_ID[slots.mandi]);
    }

    const finalCrop = slots.crop ?? crop;
    const finalQty = slots.qty_quintals ?? slots.raw_qty ?? quantityQ;
    const prefix = heardText ? `${t.voiceHeardPrefix}: "${heardText}" • ` : '';
    const msg = `${prefix}${t.voiceUnderstoodPrefix}: ${fmtDigits(finalQty, language)} ${t.quintalsUnit} ${cropName(finalCrop, language)}`;
    setVoiceFeedback(msg);
    speakText(`${t.voiceUnderstoodPrefix}: ${fmtDigits(finalQty, language)} ${t.quintalsUnit} ${cropName(finalCrop, language)}`);
    setStep(4);
  };

  const runVoiceParse = async (utterance: string) => {
    const clean = utterance.trim();
    if (!clean) return;
    setVoiceParsing(true);
    setVoiceError(null);
    setVoiceFeedback(null);
    try {
      const res = await shelfZeroApi.parseVoiceUtterance(clean);
      applyParsedSlots(res.slots, clean);
    } catch {
      setVoiceError(t.voiceMicUnsupported);
    } finally {
      setVoiceParsing(false);
    }
  };

  const stopAndTranscribeWav = async () => {
    if (autoStopTimerRef.current !== null) {
      window.clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    const session = wavRecorderRef.current;
    wavRecorderRef.current = null;
    setListening(false);
    if (!session) return;

    setVoiceParsing(true);
    setVoiceError(null);
    setVoiceFeedback(null);
    try {
      const wavBlob = await session.stop();
      const res = await shelfZeroApi.transcribeVoiceAudio(wavBlob, language);
      if (!res.transcript) {
        setShowTextFallback(true);
        setVoiceError(t.voiceMicUnsupported);
        return;
      }
      applyParsedSlots(res.slots, res.transcript);
    } catch {
      setShowTextFallback(true);
      setVoiceError(t.voiceMicUnsupported);
    } finally {
      setVoiceParsing(false);
    }
  };

  const handleMicClick = async () => {
    if (listening) {
      await stopAndTranscribeWav();
      return;
    }

    setVoiceError(null);
    setVoiceFeedback(null);
    try {
      const session = await startWavRecording();
      wavRecorderRef.current = session;
      setListening(true);
      autoStopTimerRef.current = window.setTimeout(() => {
        void stopAndTranscribeWav();
      }, 7000);
    } catch {
      setListening(false);
      setShowTextFallback(true);
      setVoiceError(t.voiceMicUnsupported);
    }
  };

  const getUrgentAlertMessage = () => {
    if (!urgentLot) return '';
    const cLabel = cropName(urgentLot.crop, language);
    const qLabel = fmtDigits(urgentLot.quantity_q, language);
    if (language === 'mr') {
      return `${qLabel} क्विंटल ${cLabel} चे तापमान वाढले आहे. पिकाचे नुकसान होण्याची शक्यता आहे.`;
    }
    if (language === 'hi') {
      return `${qLabel} क्विंटल ${cLabel} का तापमान बढ़ गया है। फसल खराब होने की संभावना है।`;
    }
    return `Temperature is high for ${qLabel}q ${cLabel}. Risk of spoilage soon.`;
  };

  const sortedBatches = [...realBatches].sort((a, b) => b.harvest_ts.localeCompare(a.harvest_ts));
  const visibleBatches = showAllBatches ? sortedBatches : sortedBatches.slice(0, 4);

  const stepsMeta = [
    { num: 1 as const, label: t.step1Short },
    { num: 2 as const, label: t.step2Short },
    { num: 3 as const, label: t.step3Short },
    { num: 4 as const, label: t.step4Short },
  ];

  return (
    <div data-no-translate="true" className="mx-auto w-full max-w-[1400px] space-y-5 p-4 sm:p-6">
      {/* 1. GREETING BANNER */}
      <section className="relative overflow-hidden rounded-[16px] border border-border bg-gradient-to-r from-[#FFFDF8] via-[#FAF6EC] to-[#E5EFE0] px-5 py-4 shadow-sm sm:px-7">
        <div className="relative z-10 flex items-center gap-4">
          {/* Illustrated Farmer Avatar */}
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-[#2D6A3E]/20 bg-[#F3ECD9] sm:h-16 sm:w-16">
            <svg viewBox="0 0 64 64" className="h-12 w-12" aria-hidden="true">
              <circle cx="32" cy="35" r="14" fill="#D99B66" />
              <path d="M16 26c0-10 7-16 16-16s16 6 16 16c-6-3-26-3-32 0z" fill="#FFFFFF" stroke="#D5CCB8" strokeWidth="1.5" />
              <path d="M22 18c6-3 14-3 20 0" stroke="#2D6A3E" strokeWidth="2.5" strokeLinecap="round" fill="none" />
              <circle cx="27" cy="34" r="1.8" fill="#2B2118" />
              <circle cx="37" cy="34" r="1.8" fill="#2B2118" />
              <path d="M27 41c3 2 7 2 10 0" stroke="#6B4A2F" strokeWidth="2" strokeLinecap="round" fill="none" />
              <path d="M16 58c2-9 9-12 16-12s14 3 16 12" fill="#FFFFFF" />
            </svg>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-xl font-bold text-[#1E4D2B] sm:text-2xl">
                {t.greetingPrefix}, {activeFarmer?.farmer_name ?? t.farmerProfileName}!
              </h1>
              <span className="rounded-full border border-[#2D6A3E]/30 bg-moss-tint px-2.5 py-0.5 font-mono text-xs font-bold text-[#1E4D2B]">
                {t.farmerIdLabel}: {activeFarmerId}
              </span>
            </div>
            <p className="text-sm text-ink-muted sm:text-base">{t.greetingSub}</p>
          </div>
        </div>

        {/* Soft Landscape Illustration on Right */}
        <svg
          viewBox="0 0 360 100"
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 hidden h-full w-80 opacity-85 md:block"
        >
          <circle cx="240" cy="24" r="14" fill="#F6D57E" opacity="0.7" />
          <path d="M0 100 Q90 52 190 78 T360 68 L360 100 Z" fill="#BBD6A8" />
          <path d="M40 100 Q150 68 250 86 T360 80 L360 100 Z" fill="#89B979" />
          <rect x="285" y="54" width="38" height="24" rx="2" fill="#FFFDF8" />
          <path d="M280 56 L304 40 L328 56 Z" fill="#A3402E" />
          <rect x="299" y="64" width="10" height="14" fill="#6B4A2F" />
        </svg>
      </section>

      {/* 2. 4 QUICK ACTION CARDS */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => wizardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
          className="flex min-h-[68px] items-center justify-between gap-3 rounded-[14px] border-2 border-[#2D6A3E] bg-surface px-4 py-3 text-left shadow-sm"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#2D6A3E] text-surface">
              <Icon name="sprout" className="h-5 w-5" />
            </span>
            <span className="text-base font-bold text-ink">{t.cardLogHarvest}</span>
          </div>
          <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-[#2D6A3E]" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/decisions')}
          className="flex min-h-[68px] items-center justify-between gap-3 rounded-[14px] border border-border bg-surface px-4 py-3 text-left hover:border-[#2D6A3E]"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-soil-tint text-soil">
              <Icon name="store" className="h-5 w-5" />
            </span>
            <span className="text-base font-bold text-ink">{t.cardFindBuyers}</span>
          </div>
          <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-ink-muted" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/storage')}
          className="flex min-h-[68px] items-center justify-between gap-3 rounded-[14px] border border-border bg-surface px-4 py-3 text-left hover:border-[#2D6A3E]"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-soil-tint text-soil">
              <Icon name="warehouse" className="h-5 w-5" />
            </span>
            <span className="text-base font-bold text-ink">{t.cardFindStorage}</span>
          </div>
          <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-ink-muted" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/dispatch')}
          className="flex min-h-[68px] items-center justify-between gap-3 rounded-[14px] border border-border bg-surface px-4 py-3 text-left hover:border-[#2D6A3E]"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-soil-tint text-soil">
              <Icon name="truck" className="h-5 w-5" />
            </span>
            <span className="text-base font-bold text-ink">{t.cardBookTransport}</span>
          </div>
          <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-ink-muted" />
        </button>
      </section>

      {/* 3. MAIN 2-COLUMN WORKSPACE */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* LEFT COLUMN: 4-Step Wizard + My Harvest Batches */}
        <div className="space-y-5 xl:col-span-7">
          {/* 4-Step Log Your Harvest Wizard */}
          <section
            ref={wizardRef}
            className="rounded-[16px] border border-border bg-surface p-5 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-lg font-bold text-ink sm:text-xl">
                {t.wizardTitle}
              </h2>
              {savedNotice && (
                <span className="rounded-full bg-moss-tint px-3 py-1 text-xs font-bold text-[#2D6A3E]">
                  {t.savedToast}
                </span>
              )}
            </div>

            {/* Stepper Progress */}
            <div className="mt-4 grid grid-cols-4 gap-2">
              {stepsMeta.map((s, idx) => {
                const isDone = step > s.num;
                const isCurrent = step === s.num;
                return (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => setStep(s.num)}
                    className="relative flex flex-col items-center text-center"
                  >
                    {idx < 3 && (
                      <div
                        className={`absolute left-1/2 top-4 hidden h-0.5 w-full sm:block ${isDone ? 'bg-[#2D6A3E]' : 'bg-border'
                          }`}
                      />
                    )}
                    <span
                      className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${isCurrent || isDone
                        ? 'bg-[#2D6A3E] text-surface'
                        : 'bg-border/70 text-ink-muted'
                        }`}
                    >
                      {isDone ? <Icon name="check" className="h-4 w-4" /> : fmtDigits(s.num, language)}
                    </span>
                    <span
                      className={`mt-1.5 text-xs font-semibold ${isCurrent ? 'text-[#1E4D2B]' : 'text-ink-muted'
                        }`}
                    >
                      {s.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Wizard Body */}
            <div className="mt-5 rounded-[14px] border border-border bg-bg/50 p-4 sm:p-5">
              {step === 1 && (
                <div className="space-y-4">
                  <div className="text-base font-bold text-ink">{t.step1Prompt}</div>
                  <div className="grid grid-cols-3 gap-3">
                    {(['tomato', 'onion', 'potato'] as CropType[]).map((c) => {
                      const active = crop === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCrop(c)}
                          className={`relative flex min-h-[116px] flex-col items-center justify-center gap-2 rounded-[14px] border-2 p-3 transition-all ${active
                            ? 'border-[#2D6A3E] bg-surface shadow-sm'
                            : 'border-border bg-surface/70 hover:border-soil'
                            }`}
                        >
                          {active && (
                            <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#2D6A3E] text-surface">
                              <Icon name="check" className="h-3.5 w-3.5" />
                            </span>
                          )}
                          <CropIllustration crop={c} />
                          <span className="text-base font-bold text-ink">
                            {cropName(c, language)}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#2D6A3E] px-6 text-base font-bold text-surface hover:bg-[#1E4D2B]"
                  >
                    <span>{t.nextBtn}</span>
                    <Icon name="arrow-right" className="h-4 w-4" />
                  </button>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div className="text-base font-bold text-ink">{t.step2Prompt}</div>

                  {/* Unit Selector */}
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['quintal', t.unitQuintal],
                        ['crate', t.unitCrate],
                        ['bag', t.unitBag],
                      ] as const
                    ).map(([uKey, uLabel]) => (
                      <button
                        key={uKey}
                        type="button"
                        onClick={() => setUnitMode(uKey)}
                        className={`min-h-[42px] rounded-full border text-sm font-bold ${unitMode === uKey
                          ? 'border-[#2D6A3E] bg-[#2D6A3E] text-surface'
                          : 'border-border bg-surface text-ink hover:border-soil'
                          }`}
                      >
                        {uLabel}
                      </button>
                    ))}
                  </div>

                  {/* Big Stepper */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-surface p-3.5">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => adjustUnits(-1)}
                        aria-label="Decrease"
                        className="flex h-12 w-12 items-center justify-center rounded-full border border-soil bg-bg text-soil hover:bg-soil-tint"
                      >
                        <Icon name="minus" className="h-5 w-5" />
                      </button>
                      <div className="min-w-[110px] text-center">
                        <div className="tabular-nums text-2xl font-bold text-ink">
                          {fmtDigits(unitCount, language)}
                        </div>
                        <div className="text-xs font-semibold text-[#2D6A3E]">
                          = {fmtDigits(quantityQ, language)} {t.quintalsUnit}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => adjustUnits(1)}
                        aria-label="Increase"
                        className="flex h-12 w-12 items-center justify-center rounded-full bg-[#2D6A3E] text-surface hover:bg-[#1E4D2B]"
                      >
                        <Icon name="plus" className="h-5 w-5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {[5, 10, 15, 20].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setUnitCount(v)}
                          className={`min-h-[40px] rounded-full border px-3.5 text-sm font-bold ${unitCount === v
                            ? 'border-[#2D6A3E] bg-[#2D6A3E] text-surface'
                            : 'border-border bg-bg text-ink'
                            }`}
                        >
                          {fmtDigits(v, language)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="min-h-[48px] rounded-full border border-border bg-surface px-5 text-base font-bold text-ink"
                    >
                      {t.backBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-[#2D6A3E] px-6 text-base font-bold text-surface hover:bg-[#1E4D2B]"
                    >
                      <span>{t.nextBtn}</span>
                      <Icon name="arrow-right" className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div className="text-base font-bold text-ink">{t.step3Prompt}</div>

                  <div>
                    <div className="mb-1.5 text-sm font-semibold text-ink-muted">{t.qualityLabel}</div>
                    <div className="grid grid-cols-3 gap-2.5">
                      {(
                        [
                          ['A', '★★★', t.qualityBest],
                          ['B', '★★', t.qualityRegular],
                          ['C', '★', t.qualityProcessing],
                        ] as const
                      ).map(([gId, stars, gLbl]) => (
                        <button
                          key={gId}
                          type="button"
                          onClick={() => setGrade(gId)}
                          className={`flex min-h-[60px] flex-col items-center justify-center rounded-[12px] border-2 p-2 ${grade === gId
                            ? 'border-[#2D6A3E] bg-surface text-[#1E4D2B]'
                            : 'border-border bg-surface/70 text-ink'
                            }`}
                        >
                          <span className="text-sm text-ochre">{stars}</span>
                          <span className="text-sm font-bold">{gLbl}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-sm font-semibold text-ink-muted">{t.storageLabel}</div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {(['ambient', 'zecc', 'evaporative', 'solar', 'cold'] as StorageTierType[]).map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setStorageTier(tier)}
                          className={`min-h-[48px] rounded-[10px] border-2 px-3 py-2 text-left text-sm font-bold ${storageTier === tier
                            ? 'border-[#2D6A3E] bg-surface text-[#1E4D2B]'
                            : 'border-border bg-surface/70 text-ink'
                            }`}
                        >
                          {storageTierName(tier, language)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-semibold text-ink-muted">
                      <span>{t.expectedPriceLabel}</span>
                      <input
                        type="number"
                        min={0}
                        value={expectedPrice}
                        onChange={(e) => setExpectedPrice(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-[10px] border border-border bg-surface px-3 text-base font-semibold text-ink"
                      />
                    </label>
                    <label className="block text-sm font-semibold text-ink-muted">
                      <span>{t.villageLocationLabel}</span>
                      <input
                        type="text"
                        value={village}
                        onChange={(e) => setVillage(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-[10px] border border-border bg-surface px-3 text-base font-semibold text-ink"
                      />
                    </label>
                  </div>

                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="min-h-[48px] rounded-full border border-border bg-surface px-5 text-base font-bold text-ink"
                    >
                      {t.backBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(4)}
                      className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-[#2D6A3E] px-6 text-base font-bold text-surface hover:bg-[#1E4D2B]"
                    >
                      <span>{t.nextBtn}</span>
                      <Icon name="arrow-right" className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <div className="text-base font-bold text-ink">{t.step4Prompt}</div>

                  <div>
                    <div className="mb-1.5 text-sm font-semibold text-ink-muted">{t.marketLabel}</div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {['APMC-PUNE', 'APMC-MUM', 'APMC-NSK', 'APMC-LSG'].map((mId) => (
                        <button
                          key={mId}
                          type="button"
                          onClick={() => setDestinationId(mId)}
                          className={`min-h-[46px] rounded-[10px] border-2 px-2.5 py-2 text-sm font-bold ${destinationId === mId
                            ? 'border-[#2D6A3E] bg-[#2D6A3E] text-surface'
                            : 'border-border bg-surface text-ink'
                            }`}
                        >
                          {marketName(mId, language)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-[10px] border border-border bg-bg px-3.5 py-2.5">
                    <div className="text-xs font-semibold text-ink-muted">{t.farmerNameLabel}</div>
                    <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-base font-bold text-ink">
                        {activeFarmer?.farmer_name ?? t.farmerProfileName}
                      </span>
                      <span className="rounded-full bg-moss-tint px-2.5 py-0.5 font-mono text-xs font-bold text-[#1E4D2B]">
                        {t.farmerIdLabel}: {activeFarmerId}
                      </span>
                    </div>
                  </div>

                  {/* Clean Summary */}
                  <div className="rounded-[10px] border border-[#2D6A3E]/30 bg-moss-tint/50 px-4 py-3 text-sm font-semibold text-[#1E4D2B]">
                    {cropName(crop, language)} • {fmtDigits(quantityQ, language)} {t.quintalsUnit} •{' '}
                    {storageTierName(storageTier, language)} • {marketName(destinationId, language)}
                  </div>

                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="min-h-[48px] rounded-full border border-border bg-surface px-5 text-base font-bold text-ink"
                    >
                      {t.backBtn}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleSaveHarvest()}
                      className="flex min-h-[50px] flex-1 items-center justify-center rounded-full bg-[#2D6A3E] px-6 text-base font-bold text-surface hover:bg-[#1E4D2B] disabled:opacity-50"
                    >
                      <span>{submitting ? t.savingBtn : t.saveHarvestBtn}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* My Harvest Batches Table (Only real logged farmer batches from SQLite) */}
          <section className="rounded-[16px] border border-border bg-surface p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-lg font-bold text-ink">
                {t.myBatchesTitle} ({fmtDigits(sortedBatches.length, language)})
              </h2>
              {sortedBatches.length > 4 && (
                <button
                  type="button"
                  onClick={() => setShowAllBatches((v) => !v)}
                  className="inline-flex items-center gap-1 text-sm font-bold text-[#2D6A3E] hover:underline"
                >
                  <span>{showAllBatches ? t.showLessBatches : t.viewAllBatches}</span>
                  <Icon name="arrow-right" className="h-4 w-4" />
                </button>
              )}
            </div>

            {sortedBatches.length === 0 ? (
              <div className="rounded-[12px] border border-dashed border-border bg-bg/60 p-6 text-center">
                <div className="text-base font-bold text-ink">{t.noBatchesTitle}</div>
                <p className="mt-1 text-sm text-ink-muted">{t.noBatchesSub}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-semibold text-ink-muted">
                      <th className="py-2 pr-3">{t.colBatch}</th>
                      <th className="py-2 pr-3">{t.colCrop}</th>
                      <th className="py-2 pr-3">{t.colQuantity}</th>
                      <th className="py-2 pr-3">{t.colFreshness}</th>
                      <th className="py-2 pr-3">{t.colEstValue}</th>
                      <th className="py-2 pr-3">{t.colStatus}</th>
                      <th className="py-2 text-right">{t.colAction}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {visibleBatches.map((lot) => {
                      const baseRsl = BASE_RSL_BY_CROP[lot.crop] ?? 72;
                      const pct = Math.max(5, Math.min(100, Math.round((lot.effective_rsl_hours / baseRsl) * 100)));
                      const barColor =
                        lot.risk_status === 'RED'
                          ? 'bg-brick'
                          : lot.risk_status === 'AMBER'
                            ? 'bg-ochre'
                            : 'bg-[#2D6A3E]';
                      const badgeCls =
                        lot.risk_status === 'RED'
                          ? 'bg-brick-tint text-brick'
                          : lot.risk_status === 'AMBER'
                            ? 'bg-ochre-tint text-ochre'
                            : 'bg-moss-tint text-[#2D6A3E]';

                      return (
                        <tr key={lot.lot_id}>
                          <td className="py-3 pr-3 font-semibold text-ink">
                            {lot.farmer_name}
                          </td>
                          <td className="py-3 pr-3 font-bold text-ink">
                            {cropName(lot.crop, language)}
                          </td>
                          <td className="py-3 pr-3 tabular-nums font-medium text-ink">
                            <div>{fmtDigits(lot.quantity_q, language)} {t.quintalsUnit}</div>
                            <div className="text-xs text-ink-muted">{fmtDigits(lot.temp_c.toFixed(1), language)}°C</div>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="text-xs font-semibold text-ink">
                              {fmtDigits(Math.round(lot.effective_rsl_hours), language)} {t.hrsLeft} ({fmtDigits(pct, language)}%)
                            </div>
                            <div className="mt-1 h-2 w-28 overflow-hidden rounded-full bg-border/60">
                              <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                            </div>
                          </td>
                          <td className="py-3 pr-3 tabular-nums font-bold text-[#1E4D2B]">
                            ₹{fmtDigits(Math.round(lot.shelfzero_net_inr).toLocaleString('en-IN'), language)}
                          </td>
                          <td className="py-3 pr-3">
                            <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${badgeCls}`}>
                              {riskLabel(lot.risk_status, language)}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAdviceLotId(lot.lot_id);
                                setSelectedLotId(lot.lot_id);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#2D6A3E] px-3 py-1.5 text-xs font-bold text-surface hover:bg-[#1E4D2B]"
                            >
                              <Icon name="eye" className="h-3.5 w-3.5" />
                              <span>{t.viewBtn}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <MyActivity refreshKey={activityRefreshKey} />
        </div>

        {/* RIGHT COLUMN: AI Farmer Assistant + Voice Bar */}
        <div className="xl:col-span-5">
          <section className="overflow-hidden rounded-[16px] border border-border bg-surface shadow-sm">
            {/* Dark Green Header */}
            <div className="flex items-center justify-between bg-[#1E4D2B] px-5 py-4 text-surface">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
                  <Icon name="bot" className="h-5 w-5" />
                </span>
                <span className="font-heading text-lg font-bold">{t.assistantTitle}</span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
                <span className="h-2 w-2 rounded-full bg-[#6AE38C]" />
                <span>{t.onlineBadge}</span>
              </span>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              {/* Advice Card for selected or most urgent batch */}
              {adviceLot ? (() => {
                const isRed = adviceLot.risk_status === 'RED';
                const isGreen = adviceLot.risk_status === 'GREEN';
                const recAct = adviceReport?.recommended_action?.action ?? adviceLot.recommended_action?.action ?? 'SELL_NOW';
                const recBadge =
                  isGreen && pricesRising
                    ? t.recWait
                    : recAct === 'STORE_THEN_SELL'
                      ? t.recStore
                      : t.recSellNow;
                const recReason =
                  isGreen && pricesRising
                    ? t.adviceReasonWait
                    : adviceReport?.recommended_action?.reason_code ??
                      adviceLot.recommended_action?.reason_code ??
                      getUrgentAlertMessage();

                return (
                  <div
                    className={`rounded-[12px] border p-4 ${
                      isRed
                        ? 'border-brick/40 bg-brick-tint/65'
                        : 'border-[#2D6A3E]/30 bg-moss-tint/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-base font-bold text-ink">{t.adviceTitle}</div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                          recBadge === t.recSellNow
                            ? 'bg-brick text-surface'
                            : 'bg-[#2D6A3E] text-surface'
                        }`}
                      >
                        {recBadge}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-3 gap-2 rounded-[10px] border border-border bg-surface p-2.5 text-xs">
                      <div>
                        <div className="text-ink-muted">{t.spoilageRiskLabel}</div>
                        <div className="font-bold text-ink">{riskLabel(adviceLot.risk_status, language)}</div>
                      </div>
                      <div>
                        <div className="text-ink-muted">{t.freshnessLeftLabel}</div>
                        <div className="font-bold text-ink">
                          {fmtDigits(Math.round(adviceLot.effective_rsl_hours || adviceLot.rsl_hours), language)}h
                        </div>
                      </div>
                      <div>
                        <div className="text-ink-muted">{t.spoilagePctLabel}</div>
                        <div className="font-bold text-ink">
                          {fmtDigits(adviceLot.spoilage_pct.toFixed(1), language)}%
                        </div>
                      </div>
                    </div>

                    <p className="mt-2.5 text-sm leading-relaxed text-ink">
                      {cropName(adviceLot.crop, language)} ({fmtDigits(adviceLot.quantity_q, language)} {t.quintalsUnit}):{' '}
                      {recReason}
                    </p>

                    {isRed && (
                      <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => void openRescueModalForLot(adviceLot.lot_id)}
                          className="flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#2D6A3E] px-4 text-sm font-bold text-surface hover:bg-[#1E4D2B]"
                        >
                          <Icon name="truck" className="h-4 w-4" />
                          <span>{t.sellNowBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate('/storage')}
                          className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-bold text-ink hover:border-soil"
                        >
                          <Icon name="warehouse" className="h-4 w-4 text-soil" />
                          <span>{t.findOtherStorageBtn}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })() : (
                <div className="rounded-[12px] border border-[#2D6A3E]/30 bg-moss-tint/60 p-4">
                  <div className="text-base font-bold text-[#1E4D2B]">{t.noUrgentTitle}</div>
                  <p className="mt-1 text-sm text-ink-muted">{t.noUrgentSub}</p>
                </div>
              )}

              {/* Pending 1-Tap Farmer Advice (if any WhatsApp alert is waiting) */}
              {pendingWa && (
                <div className="rounded-[12px] border border-border bg-bg p-3.5 text-sm">
                  <p className="text-ink">
                    {language === 'mr'
                      ? pendingWa.message_mr
                      : language === 'hi'
                        ? pendingWa.message_hi
                        : pendingWa.message_en}
                  </p>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void approveWhatsAppRescue(pendingWa.lot_id, pendingWa.recommended_tier ?? 1)
                    }
                    className="mt-2.5 min-h-[42px] w-full rounded-full bg-[#2D6A3E] px-4 text-sm font-bold text-surface hover:bg-[#1E4D2B]"
                  >
                    {t.confirmAdviceBtn}
                  </button>
                </div>
              )}

              {/* 2x2 Summary Tiles */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/decisions')}
                  className="flex items-center justify-between rounded-[12px] border border-border bg-bg/70 p-3.5 text-left hover:border-[#2D6A3E]"
                >
                  <div className="flex items-center gap-2.5">
                    <Icon name="chart" className="h-5 w-5 text-[#2D6A3E]" />
                    <span className="text-sm font-semibold text-ink">{t.tileMarketOpp}</span>
                  </div>
                  <span className="tabular-nums text-lg font-bold text-[#1E4D2B]">
                    {fmtDigits(marketOppCount, language)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/storage')}
                  className="flex items-center justify-between rounded-[12px] border border-border bg-bg/70 p-3.5 text-left hover:border-[#2D6A3E]"
                >
                  <div className="flex items-center gap-2.5">
                    <Icon name="warehouse" className="h-5 w-5 text-[#2D6A3E]" />
                    <span className="text-sm font-semibold text-ink">{t.tileStorageSugg}</span>
                  </div>
                  <span className="tabular-nums text-lg font-bold text-[#1E4D2B]">
                    {fmtDigits(freeChambersCount, language)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/dispatch')}
                  className="flex items-center justify-between rounded-[12px] border border-border bg-bg/70 p-3.5 text-left hover:border-[#2D6A3E]"
                >
                  <div className="flex items-center gap-2.5">
                    <Icon name="truck" className="h-5 w-5 text-[#2D6A3E]" />
                    <span className="text-sm font-semibold text-ink">{t.tileTransportUpd}</span>
                  </div>
                  <span className="tabular-nums text-lg font-bold text-[#1E4D2B]">
                    {fmtDigits(transportCount, language)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => (urgentLot ? void openRescueModalForLot(urgentLot.lot_id) : navigate('/impact'))}
                  className="flex items-center justify-between rounded-[12px] border border-border bg-bg/70 p-3.5 text-left hover:border-ochre"
                >
                  <div className="flex items-center gap-2.5">
                    <Icon name="bell" className="h-5 w-5 text-ochre" />
                    <span className="text-sm font-semibold text-ink">{t.tileOtherAlerts}</span>
                  </div>
                  <span className="tabular-nums text-lg font-bold text-ochre">
                    {fmtDigits(otherAlertsCount, language)}
                  </span>
                </button>
              </div>

              {/* Bottom Green Voice Bar (Speak to ShelfZero) */}
              <div className="rounded-[14px] bg-[#2D6A3E] p-4 text-surface">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleMicClick()}
                      disabled={voiceParsing}
                      aria-label={t.voiceTitle}
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface shadow transition-transform active:scale-95 ${listening ? 'animate-pulse text-brick ring-4 ring-white/60' : 'text-[#2D6A3E]'
                        }`}
                    >
                      <Icon name="mic" className="h-6 w-6" />
                    </button>
                    <div>
                      <div className="text-base font-bold">
                        {voiceParsing
                          ? t.voiceProcessing
                          : listening
                            ? t.voiceListening
                            : t.voiceTitle}
                      </div>
                      <button
                        type="button"
                        onClick={() => void runVoiceParse(t.voiceSampleUtterance)}
                        className="text-left text-xs text-white/90 underline-offset-2 hover:underline"
                      >
                        {t.voiceExample}
                      </button>
                    </div>
                  </div>

                  {/* Waveform indicator */}
                  <div className="flex items-center gap-1" aria-hidden="true">
                    {[12, 22, 16, 26, 14].map((h, i) => (
                      <span
                        key={i}
                        className={`w-1 rounded-full bg-white/85 ${listening ? 'animate-pulse' : ''}`}
                        style={{ height: `${h}px` }}
                      />
                    ))}
                  </div>
                </div>

                {voiceFeedback && (
                  <div className="mt-3 rounded-[10px] bg-white/15 px-3 py-2 text-sm font-semibold">
                    {voiceFeedback}
                  </div>
                )}

                {voiceError && (
                  <div className="mt-3 rounded-[10px] bg-white/15 px-3 py-2 text-xs text-white">
                    {voiceError}
                  </div>
                )}

                {showTextFallback && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runVoiceParse(voiceText);
                    }}
                    className="mt-3 flex gap-2"
                  >
                    <input
                      type="text"
                      value={voiceText}
                      onChange={(e) => setVoiceText(e.target.value)}
                      placeholder={t.voiceFallbackPlaceholder}
                      className="min-h-[40px] flex-1 rounded-[8px] px-3 text-sm text-ink"
                    />
                    <button
                      type="submit"
                      disabled={voiceParsing || !voiceText.trim()}
                      className="min-h-[40px] rounded-[8px] bg-[#14371D] px-3.5 text-sm font-bold text-surface"
                    >
                      {t.voiceApplyBtn}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

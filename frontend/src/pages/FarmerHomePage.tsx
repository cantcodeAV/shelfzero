import React, { useEffect, useRef, useState } from 'react';
import { MyActivity } from '../components/farmer/MyActivity';
import { TomatoPhotoCheck } from '../components/ml/TomatoPhotoCheck';
import { useNavigate } from 'react-router-dom';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { CropVisual, Drawer, Modal, ModalCloseButton } from '../components/ui';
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

export const FarmerHomePage: React.FC = () => {
  const {
    lots,
    hubs,
    trucks,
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
    error: harvestError,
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
  const [showPhotoHelper, setShowPhotoHelper] = useState<boolean>(false);
  const [showAdviceDetails, setShowAdviceDetails] = useState<boolean>(false);
  const [harvestModalOpen, setHarvestModalOpen] = useState<boolean>(false);
  const [assistantDrawerOpen, setAssistantDrawerOpen] = useState<boolean>(false);
  const [showActivitySection, setShowActivitySection] = useState<boolean>(false);

  // Voice, Search & Offline Draft State
  const [listening, setListening] = useState<boolean>(false);
  const [voiceParsing, setVoiceParsing] = useState<boolean>(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [showTextFallback, setShowTextFallback] = useState<boolean>(true);
  const [voiceText, setVoiceText] = useState<string>('');
  const [voiceStatusInfo, setVoiceStatusInfo] = useState<{
    marathi_hindi_asr_ready: boolean;
    accuracy_warning?: string | null;
    bhashini_configured?: boolean;
  } | null>(null);
  const [pendingVoiceConfirm, setPendingVoiceConfirm] = useState<{
    heardText: string;
    slots: VoiceParseResponse['slots'];
    confirmationPrompt: string;
  } | null>(null);
  const [voiceSearchResults, setVoiceSearchResults] = useState<{
    intent: string;
    summary: string;
    suggested_routes: { route: string; label: string }[];
  } | null>(null);
  const [offlineDrafts, setOfflineDrafts] = useState<
    {
      draft_id: string;
      farmer_id: string;
      crop: CropType;
      quantity_q: number;
      grade: GradeType;
      storage_tier: StorageTierType;
      destination_id: string;
      created_at: string;
    }[]
  >(() => {
    try {
      const raw = window.localStorage.getItem('shelfzero_offline_harvest_drafts');
      return raw ? (JSON.parse(raw) as []) : [];
    } catch {
      return [];
    }
  });
  const [draftSyncNotice, setDraftSyncNotice] = useState<string | null>(null);
  const wavRecorderRef = useRef<WavRecordingSession | null>(null);
  const autoStopTimerRef = useRef<number | null>(null);
  const wizardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    shelfZeroApi
      .getVoiceStatus()
      .then((res) => {
        if (!cancelled) {
          setVoiceStatusInfo({
            marathi_hindi_asr_ready: Boolean(res.fine_tuned_asr_ready || res.bhashini_configured),
            accuracy_warning: res.accuracy_warning ?? null,
            bhashini_configured: Boolean(res.bhashini_configured),
          });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const persistDrafts = (next: typeof offlineDrafts) => {
    setOfflineDrafts(next);
    try {
      window.localStorage.setItem('shelfzero_offline_harvest_drafts', JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };

  const handleSaveOfflineDraft = () => {
    const draft = {
      draft_id: `DRF-${Date.now().toString(36).toUpperCase()}`,
      farmer_id: activeFarmerId,
      crop,
      quantity_q: quantityQ,
      grade,
      storage_tier: storageTier,
      destination_id: destinationId,
      created_at: new Date().toISOString(),
    };
    const next = [draft, ...offlineDrafts.slice(0, 9)];
    persistDrafts(next);
    setDraftSyncNotice(
      language === 'mr'
        ? 'ऑफलाइन मसुदा जतन केला. इंटरनेट आल्यावर सिंक करा.'
        : language === 'hi'
          ? 'ऑफ़लाइन ड्राफ्ट सहेजा गया। ऑनलाइन होने पर सिंक करें।'
          : 'Saved offline harvest draft locally.',
    );
  };

  const handleSyncOfflineDrafts = async () => {
    if (offlineDrafts.length === 0) return;
    let synced = 0;
    const remaining: typeof offlineDrafts = [];
    for (const d of offlineDrafts) {
      const created = await logHarvest({
        farmer_id: d.farmer_id || activeFarmerId,
        farmer_name: activeFarmer?.farmer_name ?? t.farmerProfileName,
        crop: d.crop,
        quantity_q: d.quantity_q,
        grade: d.grade,
        storage_tier: d.storage_tier,
        destination_id: d.destination_id,
        village: village.trim() || activeFarmer?.village || '',
      });
      if (created) {
        synced += 1;
      } else {
        remaining.push(d);
      }
    }
    persistDrafts(remaining);
    setActivityRefreshKey((k) => k + 1);
    setDraftSyncNotice(
      synced > 0
        ? `Synced ${synced} offline draft(s) to live ledger.`
        : 'Could not sync offline drafts — check backend connectivity.',
    );
  };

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
      setHarvestModalOpen(false);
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

  const confirmPendingVoice = () => {
    if (!pendingVoiceConfirm) return;
    const { slots, heardText } = pendingVoiceConfirm;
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
    setPendingVoiceConfirm(null);
    setStep(4);
    setHarvestModalOpen(true);
  };

  const queueVoiceConfirmation = (
    slots: VoiceParseResponse['slots'],
    heardText: string,
    serverPrompt?: string | Record<string, string>,
  ) => {
    const finalCrop = slots.crop ?? crop;
    const finalQty = slots.qty_quintals ?? slots.raw_qty ?? quantityQ;
    const defaultPrompt =
      language === 'mr'
        ? `पुष्टी करा: ${fmtDigits(finalQty, 'mr')} क्विंटल ${cropName(finalCrop, 'mr')} नोंदवायचे का?`
        : language === 'hi'
          ? `पुष्टि करें: क्या ${fmtDigits(finalQty, 'hi')} क्विंटल ${cropName(finalCrop, 'hi')} दर्ज करना है?`
          : `Confirm recognized harvest: ${finalQty} quintals ${cropName(finalCrop, 'en')}?`;
    const resolvedServer =
      typeof serverPrompt === 'string'
        ? serverPrompt
        : serverPrompt?.[language] || serverPrompt?.en || '';
    const confirmationPrompt = resolvedServer || defaultPrompt;
    setPendingVoiceConfirm({ slots, heardText, confirmationPrompt });
    speakText(confirmationPrompt);
  };

  const runVoiceSearch = async (query: string) => {
    const clean = query.trim();
    if (!clean) return;
    try {
      const sr = await shelfZeroApi.voiceSearch(clean, language);
      setVoiceSearchResults({
        intent: sr.intent,
        summary: sr.summary,
        suggested_routes: sr.suggested_routes ?? [],
      });
    } catch {
      setVoiceSearchResults(null);
    }
  };

  const runVoiceParse = async (utterance: string) => {
    const clean = utterance.trim();
    if (!clean) return;
    setVoiceParsing(true);
    setVoiceError(null);
    setVoiceFeedback(null);
    setPendingVoiceConfirm(null);
    try {
      const res = await shelfZeroApi.parseVoiceUtterance(clean, language);
      queueVoiceConfirmation(res.slots, clean, res.confirmation_prompt);
      void runVoiceSearch(clean);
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
    setPendingVoiceConfirm(null);
    try {
      const wavBlob = await session.stop();
      const res = await shelfZeroApi.transcribeVoiceAudio(wavBlob, language);
      if (res.accuracy_guard_triggered || res.requires_typed_input || !res.transcript) {
        setShowTextFallback(true);
        setVoiceError(res.error_message || t.voiceMicUnsupported);
        return;
      }
      queueVoiceConfirmation(res.slots, res.transcript, res.confirmation_prompt);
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

  const sortedBatches = [...realBatches].sort((a, b) => b.harvest_ts.localeCompare(a.harvest_ts));
  const visibleBatches = showAllBatches ? sortedBatches : sortedBatches.slice(0, 4);
  const totalQtyQ = sortedBatches.reduce((sum, b) => sum + Number(b.quantity_q || 0), 0);
  const totalEstInr = sortedBatches.reduce((sum, b) => sum + Number(b.shelfzero_net_inr || 0), 0);
  const urgentCount = sortedBatches.filter((b) => b.risk_status === 'RED').length;

  const stepsMeta = [
    { num: 1 as const, label: t.step1Short },
    { num: 2 as const, label: t.step2Short },
    { num: 3 as const, label: t.step3Short },
    { num: 4 as const, label: t.step4Short },
  ];

  return (
    <div data-no-translate="true" className="mx-auto w-full max-w-[1360px] space-y-6 p-4 sm:p-6">
      {/* A. WELCOME AREA & STOCK SUMMARY */}
      <section className="overflow-hidden rounded-[22px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
        <div className="grid grid-cols-1 items-center md:grid-cols-12">
          <div className="space-y-3 p-6 sm:p-8 md:col-span-8">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-moss">
                {t.farmerIdLabel}: {activeFarmerId}
              </span>
              <span className="text-border">•</span>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  urgentCount > 0 ? 'text-brick' : 'text-moss'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${urgentCount > 0 ? 'bg-brick' : 'bg-moss'}`}
                />
                {urgentCount > 0
                  ? language === 'mr'
                    ? `${fmtDigits(urgentCount, language)} बॅच तातडीने तपासा`
                    : language === 'hi'
                      ? `${fmtDigits(urgentCount, language)} बैच पर तुरंत ध्यान दें`
                      : `${urgentCount} crop needs attention`
                  : language === 'mr'
                    ? 'सर्व पिके सुरक्षित आहेत'
                    : language === 'hi'
                      ? 'सभी फसलें सुरक्षित हैं'
                      : 'All crops safe today'}
              </span>
            </div>

            <h1 className="font-heading text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              {t.greetingPrefix}, {activeFarmer?.farmer_name ?? t.farmerProfileName}
            </h1>
            <p className="text-sm text-ink-muted sm:text-base">{t.greetingSub}</p>

            {/* Borderless Inline Summary */}
            <div className="flex flex-wrap items-center gap-x-8 gap-y-2 pt-1 text-sm">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  {language === 'mr' ? 'आजचा साठा' : language === 'hi' ? 'आज का स्टॉक' : 'Today’s Stock'}
                </div>
                <div className="mt-0.5 tabular-nums text-lg font-extrabold text-ink">
                  {fmtDigits(sortedBatches.length, language)} {language === 'mr' ? 'बॅचेस' : language === 'hi' ? 'बैच' : 'batches'} ·{' '}
                  {fmtDigits(totalQtyQ.toFixed(1), language)} {t.quintalsUnit}
                </div>
              </div>
              {totalEstInr > 0 && (
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    {language === 'mr' ? 'अंदाजे उत्पन्न' : language === 'hi' ? 'अनुमानित कमाई' : 'Est. Return'}
                  </div>
                  <div className="mt-0.5 tabular-nums text-lg font-extrabold text-moss">
                    ₹{fmtDigits(Math.round(totalEstInr).toLocaleString('en-IN'), language)}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setHarvestModalOpen(true);
                }}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-[10px] bg-moss px-5 text-sm font-bold text-surface shadow-sm transition-all hover:bg-moss-dark sm:text-base"
              >
                <Icon name="plus" className="h-5 w-5" />
                <span>{t.cardLogHarvest}</span>
              </button>
              <button
                type="button"
                onClick={() => setAssistantDrawerOpen(true)}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-[10px] border border-border bg-bg px-4 text-sm font-semibold text-ink transition-colors hover:border-moss hover:text-moss"
              >
                <Icon name="mic" className="h-4 w-4 text-moss" />
                <span>
                  {language === 'mr' ? 'मदत / बोलून सांगा' : language === 'hi' ? 'मदद / बोलकर पूछें' : 'Ask / Speak'}
                </span>
              </button>
              {savedNotice && (
                <span className="rounded-[8px] bg-moss-tint px-3 py-1.5 text-xs font-bold text-moss-dark">
                  {t.savedToast}
                </span>
              )}
            </div>
          </div>

          {/* Crisp Framed Farmland Sunrise Photography (Unobstructed) */}
          <div className="hidden h-full p-3 md:col-span-4 md:block">
            <div className="h-full min-h-[210px] overflow-hidden rounded-[16px]">
              <img
                src="/images/farm-sunrise.jpg"
                alt="Maharashtra agricultural terraced fields"
                className="h-full w-full object-cover object-center"
              />
            </div>
          </div>
        </div>
      </section>

      {/* B. SINGLE PRIORITY RECOMMENDATION BANNER (When a crop needs guidance or action) */}
      {adviceLot && (() => {
        const isRed = adviceLot.risk_status === 'RED';
        const isGreen = adviceLot.risk_status === 'GREEN';
        const recAct = adviceReport?.recommended_action?.action ?? adviceLot.recommended_action?.action ?? 'SELL_NOW';
        const plainFarmerReason =
          isGreen && pricesRising
            ? t.adviceReasonWait
            : recAct === 'STORE_THEN_SELL'
              ? language === 'mr'
                ? 'थंड गोदामात काही वेळ साठवणूक करा — बाजारभाव चांगला मिळू शकतो.'
                : language === 'hi'
                  ? 'ठंडे गोदाम में कुछ समय रखें — आगे बेहतर भाव मिल सकता है।'
                  : 'Keep cool in nearby storage briefly to preserve freshness and fetch a better price.'
              : isRed
                ? language === 'mr'
                  ? 'ही बॅच सर्वात आधी विका किंवा थंड गोदामात हलवा — गरमीमुळे नुकसान होऊ शकते.'
                  : language === 'hi'
                    ? 'यह बैच सबसे पहले बेचें या कोल्ड स्टोरेज में रखें — गर्मी से नुकसान हो सकता है।'
                    : 'Your tomatoes are getting less fresh — sell this batch first or cool today.'
                : language === 'mr'
                  ? `विक्रीसाठी चांगली वेळ आहे (अंदाजे ₹${fmtDigits(Math.round(adviceLot.shelfzero_net_inr).toLocaleString('en-IN'), language)}).`
                  : language === 'hi'
                    ? `बिक्री का अच्छा समय है (अनुमानित ₹${fmtDigits(Math.round(adviceLot.shelfzero_net_inr).toLocaleString('en-IN'), language)})।`
                    : `Good condition to sell or schedule pickup (est. ₹${Math.round(adviceLot.shelfzero_net_inr).toLocaleString('en-IN')}).`;

        return (
          <section
            className={`flex flex-col gap-4 rounded-[16px] px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${
              isRed ? 'border border-brick/30 bg-brick-tint/65' : 'bg-moss-tint/85'
            }`}
          >
            <div className="flex min-w-0 items-start gap-3 sm:flex-1">
              <span
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${
                  isRed ? 'bg-brick text-surface' : 'bg-moss text-surface'
                }`}
              >
                <Icon name={isRed ? 'alert' : 'sprout'} className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink-muted">
                  <span>{t.assistantTitle}</span>
                  <span>·</span>
                  <span className="text-ink">
                    {cropName(adviceLot.crop, language)} · {fmtDigits(adviceLot.quantity_q, language)} {t.quintalsUnit}
                  </span>
                </div>
                <p className="mt-0.5 text-sm font-bold leading-snug text-ink sm:text-base">{plainFarmerReason}</p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => (isRed ? void openRescueModalForLot(adviceLot.lot_id) : navigate('/decisions'))}
                className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-[10px] px-4 text-sm font-bold text-surface shadow-xs ${
                  isRed ? 'bg-brick hover:bg-brick/90' : 'bg-moss hover:bg-moss-dark'
                }`}
              >
                <Icon name="store" className="h-4 w-4" />
                <span>{isRed ? t.sellNowBtn : t.cardFindBuyers}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/storage')}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[10px] border border-border bg-surface px-3.5 text-sm font-semibold text-ink hover:border-moss"
              >
                <span>{t.cardFindStorage}</span>
              </button>
            </div>
          </section>
        );
      })()}

      {/* C. PRIMARY FARMER ACTIONS (4 Clear Destinations) */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => navigate('/decisions')}
          className="group flex min-h-[68px] items-center justify-between gap-3 rounded-[14px] bg-surface px-4 py-3.5 text-left shadow-xs ring-1 ring-inset ring-border/70 transition-all hover:-translate-y-0.5 hover:shadow-sm"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-moss-tint text-moss">
              <Icon name="store" className="h-5 w-5" />
            </span>
            <span className="text-sm font-bold leading-snug text-ink sm:text-base">{t.cardFindBuyers}</span>
          </div>
          <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/storage')}
          className="group flex min-h-[68px] items-center justify-between gap-3 rounded-[14px] bg-surface px-4 py-3.5 text-left shadow-xs ring-1 ring-inset ring-border/70 transition-all hover:-translate-y-0.5 hover:shadow-sm"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-soil-tint text-soil">
              <Icon name="warehouse" className="h-5 w-5" />
            </span>
            <span className="text-sm font-bold leading-snug text-ink sm:text-base">{t.cardFindStorage}</span>
          </div>
          <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/dispatch')}
          className="group flex min-h-[68px] items-center justify-between gap-3 rounded-[14px] bg-surface px-4 py-3.5 text-left shadow-xs ring-1 ring-inset ring-border/70 transition-all hover:-translate-y-0.5 hover:shadow-sm"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-soil-tint text-soil">
              <Icon name="truck" className="h-5 w-5" />
            </span>
            <span className="text-sm font-bold leading-snug text-ink sm:text-base">{t.cardBookTransport}</span>
          </div>
          <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/passport')}
          className="group flex min-h-[68px] items-center justify-between gap-3 rounded-[14px] bg-surface px-4 py-3.5 text-left shadow-xs ring-1 ring-inset ring-border/70 transition-all hover:-translate-y-0.5 hover:shadow-sm"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-soil-tint text-soil">
              <Icon name="shield" className="h-5 w-5" />
            </span>
            <span className="text-sm font-bold leading-snug text-ink sm:text-base">
              {language === 'mr' ? 'पैसे व नोंद' : language === 'hi' ? 'भुगतान व रिकॉर्ड' : 'View Payments'}
            </span>
          </div>
          <Icon name="chevron-right" className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5" />
        </button>
      </section>

      {/* 3. FULL-WIDTH VISUAL CROP STORY CANVAS */}
      <div className="space-y-6">
        <div className="space-y-6">
          {/* Focused Guided Harvest Modal (opens cleanly on demand) */}
          <Modal
            open={harvestModalOpen}
            onClose={() => setHarvestModalOpen(false)}
            title={t.wizardTitle}
            maxWidthClass="max-w-2xl"
          >
            <div data-no-translate="true" ref={wizardRef} className="overflow-y-auto p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <h2 className="font-heading text-lg font-bold text-ink sm:text-xl">
                  {t.wizardTitle}
                </h2>
                <ModalCloseButton onClick={() => setHarvestModalOpen(false)} />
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
                          <CropVisual crop={c} size="lg" className="h-20 w-full rounded-[10px]" />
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

                  {crop === 'tomato' && (
                    <div className="rounded-[12px] border border-border bg-surface/80 p-3">
                      <button
                        type="button"
                        onClick={() => setShowPhotoHelper((v) => !v)}
                        className="flex min-h-[44px] w-full items-center justify-between text-left text-sm font-bold text-moss-dark"
                      >
                        <span className="flex items-center gap-2">
                          <Icon name="eye" className="h-4 w-4 shrink-0" />
                          <span>
                            {language === 'mr'
                              ? 'ऐच्छिक: टोमॅटोचा फोटो पाहून ताजेपणा तपासा'
                              : language === 'hi'
                                ? 'वैकल्पिक: टमाटर की फोटो से ताजगी जांचें'
                                : 'Optional: Check tomato ripeness with a phone photo'}
                          </span>
                        </span>
                        <Icon
                          name="chevron-down"
                          className={`h-4 w-4 shrink-0 transition-transform ${showPhotoHelper ? 'rotate-180' : ''}`}
                        />
                      </button>
                      {showPhotoHelper && (
                        <div className="mt-3">
                          <TomatoPhotoCheck language={language} />
                        </div>
                      )}
                    </div>
                  )}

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

                  {harvestError && (
                    <div
                      role="alert"
                      className="rounded-[12px] border border-brick bg-brick-tint px-4 py-2.5 text-sm font-semibold text-brick"
                    >
                      {harvestError}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="min-h-[48px] rounded-full border border-border bg-surface px-5 text-base font-bold text-ink"
                    >
                      {t.backBtn}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveOfflineDraft}
                      className="min-h-[48px] rounded-full border border-moss bg-moss-tint px-4 text-sm font-bold text-moss hover:bg-moss/15"
                    >
                      {language === 'mr'
                        ? 'ऑफलाइन जतन करा'
                        : language === 'hi'
                          ? 'ऑफ़लाइन सहेजें'
                          : 'Save Offline Draft'}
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

                  {(offlineDrafts.length > 0 || draftSyncNotice) && (
                    <div className="rounded-[12px] border border-ochre/40 bg-ochre-tint/40 p-3 text-xs text-ink">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">
                          Offline Drafts Saved Locally: {offlineDrafts.length}
                        </span>
                        {offlineDrafts.length > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleSyncOfflineDrafts()}
                            className="rounded-full bg-[#2D6A3E] px-3 py-1 font-bold text-surface hover:bg-[#1E4D2B]"
                          >
                            Sync Saved Drafts ({offlineDrafts.length})
                          </button>
                        )}
                      </div>
                      {draftSyncNotice && (
                        <div className="mt-1 font-semibold text-[#1E4D2B]">{draftSyncNotice}</div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            </div>
          </Modal>

          {/* C. CROP OVERVIEW (Visual Crop Story Cards ABOVE THE FOLD) */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-xl font-bold text-ink">
                  {t.myBatchesTitle} ({fmtDigits(sortedBatches.length, language)})
                </h2>
                <p className="text-xs text-ink-muted">
                  {language === 'mr'
                    ? 'तुमच्या पिकांची सध्याची स्थिती आणि पुढची कृती'
                    : language === 'hi'
                      ? 'आपकी फसलों की ताज़ा स्थिति और अगला कदम'
                      : 'Current crop freshness and one clear next step for each harvest'}
                </p>
              </div>
              {sortedBatches.length > 4 && (
                <button
                  type="button"
                  onClick={() => setShowAllBatches((v) => !v)}
                  className="inline-flex items-center gap-1 text-sm font-bold text-moss hover:underline"
                >
                  <span>{showAllBatches ? t.showLessBatches : t.viewAllBatches}</span>
                  <Icon name="arrow-right" className="h-4 w-4" />
                </button>
              )}
            </div>

            {sortedBatches.length === 0 ? (
              <div className="rounded-[18px] bg-surface p-8 text-center shadow-xs ring-1 ring-inset ring-border/70">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[14px] bg-moss-tint text-moss">
                  <Icon name="sprout" className="h-7 w-7" />
                </div>
                <div className="mt-3 text-lg font-bold text-ink">{t.noBatchesTitle}</div>
                <p className="mx-auto mt-1 max-w-md text-sm text-ink-muted">{t.noBatchesSub}</p>
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setHarvestModalOpen(true);
                  }}
                  className="mt-4 inline-flex min-h-[46px] items-center gap-2 rounded-[10px] bg-moss px-5 text-sm font-bold text-surface hover:bg-moss-dark"
                >
                  <Icon name="plus" className="h-4 w-4" />
                  <span>{t.cardLogHarvest}</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {visibleBatches.map((lot) => {
                  const baseRsl = BASE_RSL_BY_CROP[lot.crop] ?? 72;
                  const pct = Math.max(6, Math.min(100, Math.round((lot.effective_rsl_hours / baseRsl) * 100)));
                  const barColor =
                    lot.risk_status === 'RED'
                      ? 'bg-brick'
                      : lot.risk_status === 'AMBER'
                        ? 'bg-ochre'
                        : 'bg-moss';
                  const statusText =
                    lot.risk_status === 'RED'
                      ? language === 'mr'
                        ? 'लवकर विका'
                        : language === 'hi'
                          ? 'जल्द बेचें'
                          : 'Sell this crop first'
                      : lot.risk_status === 'AMBER'
                        ? language === 'mr'
                          ? 'ताजेपणा कमी होत आहे'
                          : language === 'hi'
                            ? 'ताज़गी कम हो रही है'
                            : 'Getting less fresh'
                        : language === 'mr'
                          ? 'ताजे आणि सुरक्षित'
                          : language === 'hi'
                            ? 'ताज़ा और सुरक्षित'
                            : 'Fresh & Safe';
                  const badgeCls =
                    lot.risk_status === 'RED'
                      ? 'bg-brick-tint text-brick'
                      : lot.risk_status === 'AMBER'
                        ? 'bg-ochre-tint text-ochre'
                        : 'bg-moss-tint text-moss-dark';
                  const isSelectedCard = adviceLot?.lot_id === lot.lot_id;

                  return (
                    <article
                      key={lot.lot_id}
                      className={`group flex flex-col justify-between overflow-hidden rounded-[18px] bg-surface shadow-xs ring-1 transition-all hover:shadow-sm ${
                        isSelectedCard ? 'ring-2 ring-moss' : 'ring-border/75'
                      }`}
                    >
                      <div>
                        <div className="relative h-40 w-full overflow-hidden bg-surface">
                          <CropVisual crop={lot.crop} size="lg" className="h-40 w-full rounded-none ring-0" />
                          <span
                            className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-xs font-bold shadow-xs ${badgeCls}`}
                          >
                            {statusText}
                          </span>
                          <span className="absolute bottom-3 right-3 rounded-[8px] bg-surface/95 px-2.5 py-1 font-mono text-xs font-bold text-ink shadow-xs backdrop-blur-sm">
                            {fmtDigits(lot.quantity_q, language)} {t.quintalsUnit}
                          </span>
                        </div>

                        <div className="p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="font-heading text-lg font-bold text-ink">
                                {cropName(lot.crop, language)}
                              </h3>
                              <p className="text-xs text-ink-muted">
                                {lot.village ? `${lot.village} · ` : ''}
                                {fmtDigits(lot.temp_c.toFixed(1), language)}°C
                              </p>
                            </div>
                            <div className="text-right tabular-nums">
                              <div className="text-[11px] font-medium text-ink-muted">{t.colEstValue}</div>
                              <div className="text-lg font-bold text-moss-dark">
                                ₹{fmtDigits(Math.round(lot.shelfzero_net_inr).toLocaleString('en-IN'), language)}
                              </div>
                            </div>
                          </div>

                          <div className="mt-3">
                            <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
                              <span>{t.colFreshness}</span>
                              <span className="tabular-nums font-semibold text-ink">
                                {fmtDigits(Math.round(lot.effective_rsl_hours), language)} {t.hrsLeft}
                              </span>
                            </div>
                            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-soil-tint">
                              <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-border/60 bg-bg/40 px-4 py-3">
                        <button
                          type="button"
                          onClick={() => navigate('/decisions')}
                          className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-moss px-4 text-sm font-bold text-surface transition-colors hover:bg-moss-dark"
                        >
                          <span>{lot.risk_status === 'RED' ? t.sellNowBtn : t.cardFindBuyers}</span>
                          <span>→</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAdviceLotId(lot.lot_id);
                            setSelectedLotId(lot.lot_id);
                            setAssistantDrawerOpen(true);
                          }}
                          className="inline-flex min-h-[42px] items-center justify-center rounded-[10px] px-3 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface hover:text-moss"
                        >
                          {t.viewBtn}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {(offlineDrafts.length > 0 || draftSyncNotice) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-ochre-tint/70 px-4 py-3 text-xs text-ink">
              <div>
                <span className="font-bold">Offline Drafts Saved Locally: {offlineDrafts.length}</span>
                {draftSyncNotice && <span className="ml-2 font-semibold text-moss-dark">· {draftSyncNotice}</span>}
              </div>
              {offlineDrafts.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleSyncOfflineDrafts()}
                  className="rounded-[8px] bg-moss px-3 py-1.5 font-bold text-surface hover:bg-moss-dark"
                >
                  Sync Saved Drafts ({offlineDrafts.length})
                </button>
              )}
            </div>
          )}

          <div className="rounded-[16px] bg-surface p-4 shadow-xs ring-1 ring-inset ring-border/70">
            <button
              type="button"
              onClick={() => setShowActivitySection((v) => !v)}
              className="flex min-h-[40px] w-full items-center justify-between text-left"
            >
              <span className="font-heading text-sm font-bold text-ink">
                {language === 'mr'
                  ? 'मागील व्यवहार आणि नोंदी पहा'
                  : language === 'hi'
                    ? 'पिछले लेन-देन व रिकॉर्ड देखें'
                    : 'View Recent Activity & Requests'}
              </span>
              <Icon
                name="chevron-down"
                className={`h-4 w-4 text-ink-muted transition-transform ${showActivitySection ? 'rotate-180' : ''}`}
              />
            </button>
            {showActivitySection && (
              <div className="mt-3">
                <MyActivity refreshKey={activityRefreshKey} />
              </div>
            )}
          </div>
        </div>

        {/* D. ON-DEMAND ASSISTANT & VOICE DRAWER (No permanent box cluttering crop cards) */}
        <Drawer
          open={assistantDrawerOpen || Boolean(pendingVoiceConfirm) || Boolean(pendingWa)}
          onClose={() => setAssistantDrawerOpen(false)}
          title={t.assistantTitle}
          maxWidthClass="max-w-lg"
        >
          <section className="flex h-full flex-col overflow-y-auto bg-surface">
            <div className="flex items-center justify-between border-b border-border/60 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-moss text-surface">
                  <Icon name="bot" className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-heading text-base font-bold text-ink">{t.assistantTitle}</h2>
                  <p className="text-xs text-ink-muted">
                    {language === 'mr'
                      ? 'सध्याचा एक स्पष्ट सल्ला'
                      : language === 'hi'
                        ? 'इस समय की एक आसान सलाह'
                        : 'One clear suggestion & voice helper'}
                  </p>
                </div>
              </div>
              <ModalCloseButton onClick={() => setAssistantDrawerOpen(false)} label="Close assistant" />
            </div>

            <div className="space-y-4 p-5">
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
                const rawReason =
                  adviceReport?.recommended_action?.reason_code ?? adviceLot.recommended_action?.reason_code ?? '';
                const plainFarmerReason =
                  isGreen && pricesRising
                    ? t.adviceReasonWait
                    : recAct === 'STORE_THEN_SELL'
                      ? language === 'mr'
                        ? 'थंड गोदामात काही वेळ साठवणूक करा — बाजारभाव चांगला मिळू शकतो.'
                        : language === 'hi'
                          ? 'ठंडे गोदाम में कुछ समय रखें — आगे बेहतर भाव मिल सकता है।'
                          : 'Store in cool storage briefly to keep your crop fresh and fetch a better rate.'
                      : isRed
                        ? language === 'mr'
                          ? 'ही बॅच सर्वात आधी विका किंवा जवळच्या थंड गोदामात हलवा — गरमीमुळे नुकसान होऊ शकते.'
                          : language === 'hi'
                            ? 'यह बैच सबसे पहले बेचें या नजदीकी कोल्ड स्टोरेज में रखें — गर्मी से खराब हो सकता है।'
                            : 'Sell this batch first or move to nearby cool storage right away.'
                        : language === 'mr'
                          ? `जवळच्या बाजारात विक्रीसाठी चांगली वेळ आहे (अंदाजे मिळकत ₹${fmtDigits(Math.round(adviceLot.shelfzero_net_inr).toLocaleString('en-IN'), language)}).`
                          : language === 'hi'
                            ? `नजदीकी मंडी में बेचने का अच्छा समय है (अनुमानित आय ₹${fmtDigits(Math.round(adviceLot.shelfzero_net_inr).toLocaleString('en-IN'), language)})।`
                            : `Good time to dispatch to the nearby mandi (est. ₹${Math.round(adviceLot.shelfzero_net_inr).toLocaleString('en-IN')}).`;

                return (
                  <div className={`rounded-[14px] p-4 ${isRed ? 'bg-brick-tint/65' : 'bg-moss-tint/55'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                        {cropName(adviceLot.crop, language)} · {fmtDigits(adviceLot.quantity_q, language)} {t.quintalsUnit}
                      </span>
                      <span
                        className={`rounded-[8px] px-2.5 py-1 text-xs font-bold ${
                          recBadge === t.recSellNow ? 'bg-brick text-surface' : 'bg-moss text-surface'
                        }`}
                      >
                        {recBadge}
                      </span>
                    </div>

                    <p className="mt-2.5 text-base font-semibold leading-snug text-ink">{plainFarmerReason}</p>

                    <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
                      <span>
                        {t.freshnessLeftLabel}:{' '}
                        <strong className="text-ink">
                          {fmtDigits(Math.round(adviceLot.effective_rsl_hours || adviceLot.rsl_hours), language)}h
                        </strong>
                      </span>
                      <span>
                        {t.spoilageRiskLabel}: <strong className="text-ink">{riskLabel(adviceLot.risk_status, language)}</strong>
                      </span>
                    </div>

                    {rawReason && (
                      <div className="mt-2.5">
                        <button
                          type="button"
                          onClick={() => setShowAdviceDetails((v) => !v)}
                          className="text-xs font-semibold text-moss-dark underline"
                        >
                          {showAdviceDetails
                            ? language === 'mr'
                              ? 'तपशील लपवा'
                              : language === 'hi'
                                ? 'विवरण छिपाएं'
                                : 'Hide details'
                            : language === 'mr'
                              ? 'अधिक तपशील पहा'
                              : language === 'hi'
                                ? 'अधिक जानकारी देखें'
                                : 'Why? Show details'}
                        </button>
                        {showAdviceDetails && (
                          <div className="mt-1.5 rounded-[10px] bg-surface/90 p-2.5 text-xs text-ink-muted">
                            {rawReason}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          isRed ? void openRescueModalForLot(adviceLot.lot_id) : navigate('/decisions')
                        }
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-[10px] bg-moss px-4 text-sm font-bold text-surface transition-colors hover:bg-moss-dark"
                      >
                        <Icon name="store" className="h-4 w-4" />
                        <span>{isRed ? t.sellNowBtn : t.cardFindBuyers}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/storage')}
                        className="flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border border-border bg-surface px-4 text-sm font-bold text-ink hover:border-moss"
                      >
                        <Icon name="warehouse" className="h-4 w-4 text-soil" />
                        <span>{t.cardFindStorage}</span>
                      </button>
                    </div>
                  </div>
                );
              })() : (
                <div className="rounded-[14px] bg-moss-tint/55 p-4">
                  <div className="text-base font-bold text-moss-dark">{t.noUrgentTitle}</div>
                  <p className="mt-1 text-sm text-ink-muted">{t.noUrgentSub}</p>
                </div>
              )}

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
                    className="mt-2.5 min-h-[42px] w-full rounded-[10px] bg-moss px-4 text-sm font-bold text-surface hover:bg-moss-dark"
                  >
                    {t.confirmAdviceBtn}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-3 divide-x divide-border/70 rounded-[12px] bg-bg/75 py-2.5 text-center text-xs">
                <button type="button" onClick={() => navigate('/decisions')} className="px-2 hover:text-moss">
                  <div className="text-ink-muted">{t.tileMarketOpp}</div>
                  <div className="mt-0.5 tabular-nums text-base font-bold text-ink">
                    {fmtDigits(marketOppCount, language)}
                  </div>
                </button>
                <button type="button" onClick={() => navigate('/storage')} className="px-2 hover:text-moss">
                  <div className="text-ink-muted">{t.tileStorageSugg}</div>
                  <div className="mt-0.5 tabular-nums text-base font-bold text-ink">
                    {fmtDigits(freeChambersCount, language)}
                  </div>
                </button>
                <button type="button" onClick={() => navigate('/dispatch')} className="px-2 hover:text-moss">
                  <div className="text-ink-muted">{t.tileTransportUpd}</div>
                  <div className="mt-0.5 tabular-nums text-base font-bold text-ink">
                    {fmtDigits(transportCount, language)}
                  </div>
                </button>
              </div>

              {/* Clean Speak to ShelfZero Bar */}
              <div className="rounded-[14px] bg-moss-dark p-4 text-surface">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleMicClick()}
                      disabled={voiceParsing}
                      aria-label={t.voiceTitle}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-surface shadow-xs transition-transform active:scale-95 ${
                        listening ? 'animate-pulse text-brick ring-2 ring-white/70' : 'text-moss'
                      }`}
                    >
                      <Icon name="mic" className="h-5 w-5" />
                    </button>
                    <div>
                      <div className="text-sm font-bold">
                        {voiceParsing ? t.voiceProcessing : listening ? t.voiceListening : t.voiceTitle}
                      </div>
                      <button
                        type="button"
                        onClick={() => void runVoiceParse(t.voiceSampleUtterance)}
                        className="text-left text-xs text-white/85 underline-offset-2 hover:underline"
                      >
                        {t.voiceExample}
                      </button>
                    </div>
                  </div>
                </div>

                {voiceStatusInfo && language !== 'en' && !voiceStatusInfo.marathi_hindi_asr_ready && (
                  <div className="mt-2.5 rounded-[8px] bg-black/25 px-3 py-1.5 text-[11px] text-white/90">
                    {language === 'mr'
                      ? 'मराठी/हिंदी थेट आवाज ASR मॉडेल कॉन्फिगर नाही — अचूकतेसाठी खाली टाइप करा किंवा उदाहरण वापरा.'
                      : language === 'hi'
                        ? 'हिंदी/मराठी लाइव स्पीच ASR मॉडल कॉन्फ़िगर नहीं है — सटीकता के लिए नीचे टाइप करें या उदाहरण चुनें।'
                        : voiceStatusInfo.accuracy_warning}
                  </div>
                )}

                {pendingVoiceConfirm && (
                  <div className="mt-3 rounded-[10px] bg-surface p-3 text-ink shadow-sm">
                    <div className="text-xs font-bold uppercase tracking-wide text-moss">
                      {language === 'mr' ? 'पुष्टी आवश्यक आहे' : language === 'hi' ? 'पुष्टि आवश्यक है' : 'Confirmation Required'}
                    </div>
                    <div className="mt-1 text-sm font-bold">{pendingVoiceConfirm.confirmationPrompt}</div>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={confirmPendingVoice}
                        className="rounded-[8px] bg-moss px-3.5 py-1.5 text-xs font-bold text-surface hover:bg-moss-dark"
                      >
                        {language === 'mr' ? 'होय, लागू करा' : language === 'hi' ? 'हाँ, लागू करें' : 'Confirm & Apply'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceText(pendingVoiceConfirm.heardText);
                          setPendingVoiceConfirm(null);
                          setShowTextFallback(true);
                        }}
                        className="rounded-[8px] border border-border bg-bg px-3 py-1.5 text-xs font-semibold text-ink"
                      >
                        {language === 'mr' ? 'बदला / रद्द करा' : language === 'hi' ? 'बदलें / रद्द करें' : 'Edit / Cancel'}
                      </button>
                    </div>
                  </div>
                )}

                {voiceFeedback && (
                  <div className="mt-2.5 rounded-[8px] bg-white/15 px-3 py-1.5 text-xs font-semibold">
                    {voiceFeedback}
                  </div>
                )}

                {voiceError && (
                  <div className="mt-2.5 rounded-[8px] bg-white/15 px-3 py-1.5 text-xs text-white">
                    {voiceError}
                  </div>
                )}

                {voiceSearchResults && voiceSearchResults.suggested_routes.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {voiceSearchResults.suggested_routes.map((r) => (
                      <button
                        key={r.route}
                        type="button"
                        onClick={() => navigate(r.route)}
                        className="rounded-[8px] bg-white px-2.5 py-1 text-[11px] font-bold text-moss-dark"
                      >
                        {r.label} →
                      </button>
                    ))}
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
                      className="min-h-[40px] flex-1 rounded-[8px] bg-surface px-3 text-sm text-ink"
                    />
                    <button
                      type="submit"
                      disabled={voiceParsing || !voiceText.trim()}
                      className="min-h-[40px] rounded-[8px] bg-moss px-3.5 text-xs font-bold text-surface hover:bg-moss/90"
                    >
                      {t.voiceApplyBtn}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </section>
        </Drawer>
      </div>
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { CropJourneyBar } from '../components/farmer/CropJourneyBar';
import { MyActivity } from '../components/farmer/MyActivity';
import { SellTogetherHomeCard } from '../components/clearing/SellTogetherHomeCard';
import { TomatoPhotoCheck } from '../components/ml/TomatoPhotoCheck';
import { useNavigate } from 'react-router-dom';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { CropVisual, Drawer, FreshnessGauge, Modal, ModalCloseButton, ToastBanner } from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { useFarmerActions, useLotDecisions, useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { CropType, GradeType, InventoryLotRecord, SettlementRecord, StorageTierType, VoiceParseResponse } from '../types/shelfzero';
import { GRADE } from '../lib/cropWords';
import { usePath } from '../lib/path';
import { useWords } from '../lib/words';
import { friendlyPlace } from '../utils/friendlyNames';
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
  const { day } = useWords();
  const { crops: tracked } = usePath();

  const todayIsoDate = new Date().toISOString().slice(0, 10);

  // Wizard State
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [crop, setCrop] = useState<CropType>('tomato');
  const [unitMode, setUnitMode] = useState<UnitMode>('quintal');
  const [unitCount, setUnitCount] = useState<number>(6);
  const [grade, setGrade] = useState<GradeType>('A');
  const [storageTier, setStorageTier] = useState<StorageTierType>('evaporative');
  const [destinationId, setDestinationId] = useState<string>('APMC-PUNE');
  const [harvestDate, setHarvestDate] = useState<string>(todayIsoDate);
  const [wizardValidationError, setWizardValidationError] = useState<string | null>(null);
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
  const [invLotsMap, setInvLotsMap] = useState<Record<string, InventoryLotRecord>>({});
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [showCompletedBatches, setShowCompletedBatches] = useState<boolean>(false);
  const wavRecorderRef = useRef<WavRecordingSession | null>(null);
  const autoStopTimerRef = useRef<number | null>(null);
  const wizardRef = useRef<HTMLDivElement | null>(null);
  const saveInFlightRef = useRef<boolean>(false);

  const openHarvestForm = () => {
    // The first harvest gets one question on each screen. After that, the quick form.
    if (realBatches.length === 0) {
      navigate('/add');
      return;
    }
    resetHarvestWizard();
    setHarvestModalOpen(true);
  };

  const resetHarvestWizard = () => {
    setStep(1);
    setCrop('tomato');
    setUnitMode('quintal');
    setUnitCount(6);
    setGrade('A');
    setStorageTier('evaporative');
    setDestinationId('APMC-PUNE');
    setHarvestDate(new Date().toISOString().slice(0, 10));
    setExpectedPrice('');
    setVillage(activeFarmer?.village ?? '');
    setWizardValidationError(null);
    setShowPhotoHelper(false);
  };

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

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      shelfZeroApi.listInventoryLots(),
      shelfZeroApi.listSettlements(),
    ]).then(([invRes, setRes]) => {
      if (!active) return;
      if (invRes.status === 'fulfilled') {
        const map: Record<string, InventoryLotRecord> = {};
        for (const r of invRes.value) map[r.lot_id] = r;
        setInvLotsMap(map);
      }
      if (setRes.status === 'fulfilled') {
        setSettlements(setRes.value);
      }
    });
    return () => {
      active = false;
    };
  }, [lots, activeFarmerId, activityRefreshKey]);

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
        ? 'या फोनवर जतन केले. इंटरनेट आल्यावर पाठवा.'
        : language === 'hi'
          ? 'इस फ़ोन पर सहेजा गया। इंटरनेट आने पर भेजें।'
          : 'Saved on this phone. Send it when you have internet.',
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
        ? language === 'mr'
          ? `${fmtDigits(synced, 'mr')} पीक जतन झाले.`
          : language === 'hi'
            ? `${fmtDigits(synced, 'hi')} फसल सहेजी गई।`
            : `${synced} ${synced === 1 ? 'harvest' : 'harvests'} saved.`
        : language === 'mr'
          ? 'अजून इंटरनेट नाही. नंतर पुन्हा प्रयत्न करा.'
          : language === 'hi'
            ? 'अभी इंटरनेट नहीं है। बाद में फिर कोशिश करें।'
            : 'No internet yet. Please try again later.',
    );
  };

  const unitMultiplier = unitMode === 'crate' ? 0.25 : unitMode === 'bag' ? 0.5 : 1;
  const quantityQ = Math.max(1, Math.round(unitCount * unitMultiplier * 2) / 2);

  const realBatches = lots.filter(
    (l) => l.is_real_batch && (!activeFarmerId || l.farmer_id === activeFarmerId),
  );
  const realOpenBatches = realBatches.filter((l) => {
    const rec = invLotsMap[l.lot_id];
    return rec ? rec.available_qty_q > 0.05 : l.quantity_q > 0.05;
  });
  const advicePool = realOpenBatches.length > 0 ? realOpenBatches : realBatches;
  const redLots = advicePool.filter((l) => l.risk_status === 'RED');
  const amberLots = advicePool.filter((l) => l.risk_status === 'AMBER');
  const urgentLot = redLots[0] ?? amberLots[0] ?? null;
  const adviceLot =
    advicePool.find((l) => l.lot_id === selectedAdviceLotId) ?? urgentLot ?? advicePool[0] ?? null;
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
    if (saveInFlightRef.current || submitting) return;
    setSavedNotice(false);
    setWizardValidationError(null);

    const validCrops: CropType[] = ['tomato', 'onion', 'potato'];
    const validGrades: GradeType[] = ['A', 'B', 'C'];
    if (!validCrops.includes(crop)) {
      setWizardValidationError('Please select a valid crop.');
      setStep(1);
      return;
    }
    if (!Number.isFinite(quantityQ) || quantityQ < 1 || quantityQ > 400) {
      setWizardValidationError('The weight must be between 1 and 400 quintals.');
      setStep(2);
      return;
    }
    if (!validGrades.includes(grade)) {
      setWizardValidationError('Please choose how the crop looks.');
      setStep(3);
      return;
    }
    if (!harvestDate || harvestDate > new Date().toISOString().slice(0, 10)) {
      setWizardValidationError('Please choose the day you picked it. It cannot be after today.');
      setStep(3);
      return;
    }
    if (!destinationId) {
      setWizardValidationError('Please choose a market.');
      return;
    }

    saveInFlightRef.current = true;
    try {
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
        harvest_date: harvestDate,
      });
      if (created) {
        setSavedNotice(true);
        resetHarvestWizard();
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
    } finally {
      saveInFlightRef.current = false;
    }
  };

  const confirmPendingVoice = () => {
    if (!pendingVoiceConfirm) return;
    const { slots, heardText } = pendingVoiceConfirm;
    if (slots.qty_quintals !== null || slots.raw_qty !== null) {
      const qVal = slots.qty_quintals ?? slots.raw_qty ?? 6;
      setUnitMode('quintal');
      setUnitCount(Math.max(1, Math.round(qVal * 2) / 2));
    }
    if (slots.mandi && MANDI_TO_ID[slots.mandi]) {
      setDestinationId(MANDI_TO_ID[slots.mandi]);
    }
    setPendingVoiceConfirm(null);

    if (!slots.crop) {
      setWizardValidationError(
        language === 'mr'
          ? 'आवाजातून पीक ओळखले नाही — कृपया खालीलपैकी पीक निवडा.'
          : language === 'hi'
            ? 'आवाज़ से फसल की पहचान नहीं हुई — कृपया नीचे से फसल चुनें।'
            : 'Crop was not recognized from voice input — please select Tomato, Onion, or Potato below.',
      );
      setStep(1);
      setHarvestModalOpen(true);
      return;
    }

    setCrop(slots.crop);
    setWizardValidationError(null);
    const finalQty = slots.qty_quintals ?? slots.raw_qty ?? quantityQ;
    const prefix = heardText ? `${t.voiceHeardPrefix}: "${heardText}" • ` : '';
    const msg = `${prefix}${t.voiceUnderstoodPrefix}: ${fmtDigits(finalQty, language)} ${t.quintalsUnit} ${cropName(slots.crop, language)}`;
    setVoiceFeedback(msg);
    speakText(`${t.voiceUnderstoodPrefix}: ${fmtDigits(finalQty, language)} ${t.quintalsUnit} ${cropName(slots.crop, language)}`);
    setStep(4);
    setHarvestModalOpen(true);
  };

  const queueVoiceConfirmation = (
    slots: VoiceParseResponse['slots'],
    heardText: string,
    serverPrompt?: string | Record<string, string>,
  ) => {
    if (!slots.crop) {
      const finalQty = slots.qty_quintals ?? slots.raw_qty;
      const clarificationPrompt =
        language === 'mr'
          ? `ऐकले: "${heardText}". पीक स्पष्ट नाही${finalQty ? ` (${fmtDigits(finalQty, 'mr')} क्विंटल)` : ''} — पुढे पीक निवडण्यासाठी होय दाबा.`
          : language === 'hi'
            ? `सुना: "${heardText}"। फसल स्पष्ट नहीं हुई${finalQty ? ` (${fmtDigits(finalQty, 'hi')} क्विंटल)` : ''} — फसल चुनने के लिए आगे बढ़ें।`
            : `Heard "${heardText}". Crop was not detected${finalQty ? ` (${finalQty} quintals)` : ''} — proceed to choose crop manually.`;
      setPendingVoiceConfirm({ slots, heardText, confirmationPrompt: clarificationPrompt });
      speakText(clarificationPrompt);
      return;
    }
    const finalCrop = slots.crop;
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

  const openQtyOf = (lot: (typeof realBatches)[number]) => {
    const rec = invLotsMap[lot.lot_id];
    return Number(rec ? rec.available_qty_q : lot.quantity_q || 0);
  };
  const openEstNetInr = (lot: (typeof realBatches)[number]) => {
    const q = Number(lot.quantity_q || 0);
    const ratio = q > 0 ? Math.max(0, Math.min(1, openQtyOf(lot) / q)) : 1;
    return Math.round(Number(lot.shelfzero_net_inr || 0) * ratio);
  };
  const riskOrder: Record<string, number> = { RED: 0, AMBER: 1, GREEN: 2 };
  const sortedBatches = [...realBatches].sort((a, b) => {
    const rDiff = (riskOrder[a.risk_status] ?? 9) - (riskOrder[b.risk_status] ?? 9);
    if (rDiff !== 0) return rDiff;
    const hDiff = Number(a.effective_rsl_hours ?? 999) - Number(b.effective_rsl_hours ?? 999);
    if (Math.abs(hDiff) > 0.1) return hDiff;
    return b.harvest_ts.localeCompare(a.harvest_ts);
  });
  const activeBatches = sortedBatches.filter((b) => openQtyOf(b) > 0.05);
  const completedBatches = sortedBatches.filter((b) => openQtyOf(b) <= 0.05);
  const batchesForDisplay = activeBatches.length > 0 ? activeBatches : [];
  const visibleBatches = showAllBatches ? batchesForDisplay : batchesForDisplay.slice(0, 6);
  const totalQtyQ = sortedBatches.reduce((sum, b) => sum + Number(b.quantity_q || 0), 0);
  // The tracked crops know what is already promised to a truck or a buyer. Use them once they are read.
  const openAvailQ = tracked
    ? tracked.reduce((sum, c) => sum + c.undecided_q, 0)
    : sortedBatches.reduce((sum, b) => sum + openQtyOf(b), 0);
  const openCount = tracked ? tracked.filter((c) => c.undecided_q > 0.05).length : activeBatches.length;
  const committedQtyQ = Math.max(0, totalQtyQ - openAvailQ);
  const totalEstInr = activeBatches.reduce((sum, b) => sum + openEstNetInr(b), 0);
  const urgentCount = tracked
    ? tracked.filter((c) => c.headline.yours && (c.headline.urgent || c.headline.code === 'answer' || c.headline.code === 'store_ending')).length
    : activeBatches.filter((b) => b.risk_status === 'RED').length;

  const { pendingPayoutInr, paidPayoutInr } = settlements.reduce(
    (acc, s) => {
      const shares = s.farmer_shares?.filter((sh) => !activeFarmerId || sh.farmer_id === activeFarmerId) ?? [];
      if (shares.length > 0) {
        for (const sh of shares) {
          acc.paidPayoutInr += Number(sh.paid_inr || 0);
          acc.pendingPayoutInr += Math.max(0, Number(sh.net_due_inr || 0) - Number(sh.paid_inr || 0));
        }
      } else {
        acc.paidPayoutInr += Number(s.paid_amount_inr || 0);
        acc.pendingPayoutInr += Math.max(0, Number(s.net_distributable_inr || 0) - Number(s.paid_amount_inr || 0));
      }
      return acc;
    },
    { pendingPayoutInr: 0, paidPayoutInr: 0 },
  );

  const stepsMeta = [
    { num: 1 as const, label: t.step1Short },
    { num: 2 as const, label: t.step2Short },
    { num: 3 as const, label: t.step3Short },
    { num: 4 as const, label: t.step4Short },
  ];

  return (
    <div data-no-translate="true" className="sz-shell">
      {/* A. FLAGSHIP EDITORIAL HARVEST HERO */}
      <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-moss-dark via-moss-dark to-moss text-white shadow-lg ring-1 ring-white/10">
        <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-marigold/10 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 right-1/3 h-44 w-72 rounded-full bg-marigold/10 blur-3xl" />
        <div className="grid grid-cols-1 items-stretch md:grid-cols-12">
          <div className="relative z-10 flex flex-col justify-between space-y-3 p-4 sm:space-y-5 sm:p-8 md:col-span-7 lg:col-span-8">
            <div className="space-y-2 sm:space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-mono text-xs font-semibold text-white/95 backdrop-blur-sm">
                  {t.farmerIdLabel}: {activeFarmerId}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                    urgentCount > 0 ? 'bg-brick text-white' : 'bg-white/15 text-white/85'
                  }`}
                >
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${urgentCount > 0 ? 'bg-white' : 'bg-marigold'}`} />
                  {realBatches.length === 0
                    ? language === 'mr'
                      ? 'ShelfZero मध्ये स्वागत आहे'
                      : language === 'hi'
                        ? 'ShelfZero में आपका स्वागत है'
                        : 'Welcome to ShelfZero'
                    : urgentCount > 0
                    ? language === 'mr'
                      ? `${fmtDigits(urgentCount, language)} पिकाकडे लगेच लक्ष द्या`
                      : language === 'hi'
                        ? `${fmtDigits(urgentCount, language)} फसल पर तुरंत ध्यान दें`
                        : urgentCount === 1 ? '1 crop needs you now' : `${urgentCount} crops need you now`
                    : language === 'mr'
                      ? 'सर्व पिके सुरक्षित आहेत'
                      : language === 'hi'
                        ? 'सभी फसलें सुरक्षित हैं'
                        : 'All crops safe today'}
                </span>
              </div>

              <h1 className="sz-display text-2xl font-bold text-white sm:text-4xl">
                {t.greetingPrefix}, {activeFarmer?.farmer_name ?? t.farmerProfileName}
              </h1>
              <p className="hidden max-w-xl text-sm text-white/85 sm:block sm:text-base">{t.greetingSub}</p>
            </div>

            {/* Borderless Hero Telemetry Bar */}
            <div className="flex flex-wrap items-end justify-between gap-4 border-t border-white/15 pt-4">
              <div className="grid w-full grid-cols-2 gap-x-4 gap-y-2.5 sm:flex sm:w-auto sm:flex-wrap sm:items-start sm:gap-x-8">
                <div>
                  <div className="text-xs font-semibold text-white/85">
                    {language === 'mr' ? 'विकायचे बाकी' : language === 'hi' ? 'बेचना बाकी' : 'Left to sell'}
                  </div>
                  <div className="mt-0.5 sz-num text-xl font-extrabold text-white sm:text-2xl">
                    {realBatches.length === 0 ? (language === 'mr' ? 'अजून काही नाही' : language === 'hi' ? 'अभी कुछ नहीं' : 'Nothing yet') : (<>
                    {fmtDigits(openCount, language)}{' '}
                    {language === 'mr'
                      ? 'पिके'
                      : language === 'hi'
                        ? 'फसलें'
                        : openCount === 1
                          ? 'crop'
                          : 'crops'}{' '}
                    · {fmtDigits(openAvailQ.toFixed(1), language)} {t.quintalsUnit}
                    </>)}
                  </div>
                  {committedQtyQ > 0.05 && (
                    <div className="mt-0.5 hidden sz-num text-xs text-white/85 sm:block">
                      {fmtDigits(totalQtyQ.toFixed(1), language)} {t.quintalsUnit} {language === 'mr' ? 'एकूण' : language === 'hi' ? 'कुल' : 'harvested'} ·{' '}
                      {fmtDigits(committedQtyQ.toFixed(1), language)} {t.quintalsUnit} {language === 'mr' ? 'विकलेले किंवा पाठवलेले' : language === 'hi' ? 'बिका या भेजा गया' : 'sold or sent'}
                    </div>
                  )}
                </div>
                {totalEstInr > 0 && (
                  <div>
                    <div className="text-xs font-semibold text-white/85">
                      {language === 'mr' ? 'यातून सुमारे मिळतील' : language === 'hi' ? 'इससे लगभग मिलेंगे' : 'It can earn you about'}
                    </div>
                    <div className="mt-0.5 sz-num text-xl font-extrabold text-marigold sm:text-2xl">
                      ₹{fmtDigits(Math.round(totalEstInr).toLocaleString('en-IN'), language)}
                    </div>
                  </div>
                )}
                {(paidPayoutInr > 0 || pendingPayoutInr > 0) && (
                  <button
                    type="button"
                    onClick={() => navigate('/passport')}
                    className="group col-span-2 flex flex-wrap items-baseline gap-x-2 text-left transition-opacity hover:opacity-90 sm:block"
                  >
                    <div className="text-xs font-semibold text-white/85">
                      {language === 'mr' ? 'माझे पैसे' : language === 'hi' ? 'मेरा पैसा' : 'My money'}
                    </div>
                    <div className="mt-0.5 sz-num text-lg font-bold text-white sm:text-xl">
                      {language === 'mr' ? 'जमा' : language === 'hi' ? 'प्राप्त' : 'Paid'} ₹{fmtDigits(Math.round(paidPayoutInr).toLocaleString('en-IN'), language)}
                      {pendingPayoutInr > 0 && (
                        <span className="ml-2 text-marigold">
                          · {language === 'mr' ? 'बाकी' : language === 'hi' ? 'बाकी' : 'Due'} ₹{fmtDigits(Math.round(pendingPayoutInr).toLocaleString('en-IN'), language)}
                        </span>
                      )}
                      <span className="ml-1.5 text-xs text-white/85 group-hover:translate-x-0.5">→</span>
                    </div>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={openHarvestForm}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-[12px] bg-white px-5 text-sm font-bold text-moss-dark shadow-sm transition-transform hover:-translate-y-0.5 hover:bg-marigold-light sm:text-base"
                >
                  <Icon name="plus" className="h-5 w-5" />
                  <span>{t.cardLogHarvest}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAssistantDrawerOpen(true)}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-[12px] border border-white/25 bg-white/10 px-4 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
                >
                  <Icon name="mic" className="h-4 w-4 text-marigold" />
                  <span>
                    {language === 'mr' ? 'बोलून विचारा' : language === 'hi' ? 'बोलकर पूछें' : 'Ask by voice'}
                  </span>
                </button>
                {savedNotice && (
                  <span className="rounded-[10px] bg-white/20 px-3 py-1.5 text-xs font-bold text-white">
                    {t.savedToast}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Crisp Framed Farmland Photography Blended Seamlessly */}
          <div className="relative hidden md:col-span-5 md:block lg:col-span-4">
            <img
              src="/images/farm-sunrise.jpg"
              alt="Maharashtra agricultural terraced fields"
              className="h-full min-h-[240px] w-full object-cover object-center"
              loading="eager"
              decoding="async"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-moss-dark via-moss-dark/25 to-transparent" />
          </div>
        </div>
      </section>

      {savedNotice && (
        <ToastBanner
          tone="success"
          message={t.savedToast}
          onDismiss={() => setSavedNotice(false)}
          action={
            <button
              type="button"
              onClick={() => navigate('/decisions')}
              className="text-xs font-bold underline"
            >
              {t.cardFindBuyers} →
            </button>
          }
        />
      )}

      {/* Step-by-step journey, pending farmer approvals, live custody & trust strip */}
      <CropJourneyBar
        onAddHarvest={openHarvestForm}
      />

      {/* Sell Together (Corridor Clearing) offer banner */}
      <SellTogetherHomeCard language={language} />

      {/* 3. 8/4 MORNING FARM WORKBENCH (Left: Priority Spotlight + Open Roster | Right: Voice Helper & Activity Rail) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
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
                        className={`absolute left-1/2 top-4 hidden h-0.5 w-full sm:block ${isDone ? 'bg-moss' : 'bg-border'
                          }`}
                      />
                    )}
                    <span
                      className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${isCurrent || isDone
                        ? 'bg-moss text-surface'
                        : 'bg-border/70 text-ink-muted'
                        }`}
                    >
                      {isDone ? <Icon name="check" className="h-4 w-4" /> : fmtDigits(s.num, language)}
                    </span>
                    <span
                      className={`mt-1.5 text-xs font-semibold ${isCurrent ? 'text-moss-dark' : 'text-ink-muted'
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
                            ? 'border-moss bg-surface shadow-sm'
                            : 'border-border bg-surface/70 hover:border-soil'
                            }`}
                        >
                          {active && (
                            <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-moss text-surface">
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
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-moss px-6 text-base font-bold text-surface hover:bg-moss-dark"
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
                          ? 'border-moss bg-moss text-surface'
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
                        <div className="text-xs font-semibold text-moss">
                          = {fmtDigits(quantityQ, language)} {t.quintalsUnit}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => adjustUnits(1)}
                        aria-label="Increase"
                        className="flex h-12 w-12 items-center justify-center rounded-full bg-moss text-surface hover:bg-moss-dark"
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
                            ? 'border-moss bg-moss text-surface'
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
                      className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-moss px-6 text-base font-bold text-surface hover:bg-moss-dark"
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
                            ? 'border-moss bg-surface text-moss-dark'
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
                            ? 'border-moss bg-surface text-moss-dark'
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

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                    <label className="block text-sm font-semibold text-ink-muted">
                      <span>{language === 'mr' ? 'कापणी तारीख' : language === 'hi' ? 'कब तोड़ी' : 'When did you pick it?'}</span>
                      <input
                        type="date"
                        max={todayIsoDate}
                        value={harvestDate}
                        onChange={(e) => setHarvestDate(e.target.value)}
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
                      className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-moss px-6 text-base font-bold text-surface hover:bg-moss-dark"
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
                            ? 'border-moss bg-moss text-surface'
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
                      <span className="rounded-full bg-moss-tint px-2.5 py-0.5 font-mono text-xs font-bold text-moss-dark">
                        {t.farmerIdLabel}: {activeFarmerId}
                      </span>
                    </div>
                  </div>

                  {/* Clean Summary */}
                  <div className="rounded-[10px] border border-moss/30 bg-moss-tint/50 px-4 py-3 text-sm font-semibold text-moss-dark">
                    <div>
                      {cropName(crop, language)} • {fmtDigits(quantityQ, language)} {t.quintalsUnit} • {language === 'mr' ? GRADE[grade].mr : language === 'hi' ? GRADE[grade].hi : GRADE[grade].en} •{' '}
                      {storageTierName(storageTier, language)} • {marketName(destinationId, language)}
                    </div>
                    <div className="mt-1 text-xs font-medium text-ink-muted">
                      {language === 'mr' ? 'काढणी' : language === 'hi' ? 'तुड़ाई' : 'Picked'}: {day(harvestDate)}
                      {village.trim() ? ` · ${village.trim()}` : ''}
                    </div>
                  </div>

                  {(wizardValidationError || harvestError) && (
                    <div
                      role="alert"
                      className="rounded-[12px] border border-brick bg-brick-tint px-4 py-2.5 text-sm font-semibold text-brick"
                    >
                      {wizardValidationError || harvestError}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="min-h-[48px] rounded-sm border border-border bg-surface px-5 text-base font-bold text-ink transition-colors hover:bg-soil-tint"
                    >
                      {t.backBtn}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveOfflineDraft}
                      className="min-h-[48px] rounded-sm border border-moss bg-moss-tint px-4 text-sm font-bold text-moss-dark hover:bg-moss/15"
                    >
                      {language === 'mr'
                        ? 'या फोनवर जतन करा'
                        : language === 'hi'
                          ? 'इस फ़ोन पर सहेजें'
                          : 'Save on this phone'}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleSaveHarvest()}
                      className="flex min-h-[50px] flex-1 items-center justify-center rounded-sm bg-moss px-6 text-base font-bold text-on-moss transition-colors hover:bg-moss-dark disabled:opacity-50"
                    >
                      <span>{submitting ? t.savingBtn : t.saveHarvestBtn}</span>
                    </button>
                  </div>

                  {(offlineDrafts.length > 0 || draftSyncNotice) && (
                    <div className="rounded-md border border-ochre/40 bg-ochre-tint/40 p-3 text-xs text-ink">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">
                          {language === 'mr'
                            ? `या फोनवर थांबलेली: ${fmtDigits(offlineDrafts.length, language)}`
                            : language === 'hi'
                              ? `इस फ़ोन पर रुकी: ${fmtDigits(offlineDrafts.length, language)}`
                              : `Waiting on this phone: ${offlineDrafts.length}`}
                        </span>
                        {offlineDrafts.length > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleSyncOfflineDrafts()}
                            className="min-h-[36px] rounded-sm bg-moss px-3 py-1 font-bold text-on-moss hover:bg-moss-dark"
                          >
                            {language === 'mr'
                              ? `आता पाठवा (${fmtDigits(offlineDrafts.length, language)})`
                              : language === 'hi'
                                ? `अभी भेजें (${fmtDigits(offlineDrafts.length, language)})`
                                : `Send now (${offlineDrafts.length})`}
                          </button>
                        )}
                      </div>
                      {draftSyncNotice && (
                        <div className="mt-1 font-semibold text-moss-dark">{draftSyncNotice}</div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            </div>
          </Modal>

          {/* C. CROP OVERVIEW (Active Unsold Harvests vs Completed/Rescued Lots) */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-xl font-bold text-ink">
                  {t.myBatchesTitle} ({fmtDigits(activeBatches.length, language)})
                </h2>
                <p className="text-xs text-ink-muted">
                  {language === 'mr'
                    ? 'अजून न विकलेली पिके'
                    : language === 'hi'
                      ? 'जो फसलें अभी नहीं बिकीं'
                      : 'Crops you have not sold yet'}
                </p>
              </div>
              {activeBatches.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllBatches((v) => !v)}
                  className="inline-flex min-h-[44px] items-center gap-1 text-sm font-bold text-moss hover:underline"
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
                  onClick={openHarvestForm}
                  className="mt-4 inline-flex min-h-[46px] items-center gap-2 rounded-[10px] bg-moss px-5 text-sm font-bold text-surface hover:bg-moss-dark"
                >
                  <Icon name="plus" className="h-4 w-4" />
                  <span>{t.cardLogHarvest}</span>
                </button>
              </div>
            ) : activeBatches.length === 0 ? (
              <ToastBanner
                tone="success"
                title={language === 'mr' ? 'तुमच्या सर्व पिकांची सोय झाली' : language === 'hi' ? 'सभी फसलों का इंतज़ाम हो गया' : 'All your crops are taken care of'}
                message={language === 'mr' ? 'तुमच्या सर्व पिकांची स्थिती खाली पूर्ण नोंदींमध्ये पहा किंवा नवीन पीक नोंदवा.' : language === 'hi' ? 'अपनी सभी फसलों का विवरण नीचे पूर्ण बैच सूची में देखें या नई फसल दर्ज करें।' : 'See your money and records below, or add a new harvest.'}
                action={
                  <button
                    type="button"
                    onClick={() => {
                      resetHarvestWizard();
                      setHarvestModalOpen(true);
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm bg-moss px-3.5 text-xs font-bold text-on-moss hover:bg-moss-dark"
                  >
                    <Icon name="plus" className="h-3.5 w-3.5" />
                    <span>{t.cardLogHarvest}</span>
                  </button>
                }
              />
            ) : (
              <div className="space-y-4">
                {/* #1 Priority Spotlight Card */}
                {(() => {
                  const spotlightLot = adviceLot ?? visibleBatches[0];
                  if (!spotlightLot) return null;
                  const isRed = spotlightLot.risk_status === 'RED';
                  const isAmber = spotlightLot.risk_status === 'AMBER';
                  const baseRsl = BASE_RSL_BY_CROP[spotlightLot.crop] ?? 72;
                  const invRec = invLotsMap[spotlightLot.lot_id];
                  const qtyLabel =
                    invRec && Math.abs(invRec.available_qty_q - spotlightLot.quantity_q) > 0.05
                      ? `${fmtDigits(invRec.available_qty_q, language)}/${fmtDigits(spotlightLot.quantity_q, language)} ${t.quintalsUnit}`
                      : `${fmtDigits(spotlightLot.quantity_q, language)} ${t.quintalsUnit}`;
                  const spotlightHeadline = isRed
                    ? language === 'mr'
                      ? 'हे सर्वात आधी विका'
                      : language === 'hi'
                        ? 'इसे सबसे पहले बेचें'
                        : 'Sell this one first'
                    : isAmber
                      ? language === 'mr'
                        ? 'लवकर विका किंवा साठवा'
                        : language === 'hi'
                          ? 'जल्दी बेचें या रखें'
                          : 'Sell it or store it soon'
                      : language === 'mr'
                        ? 'ताजे आहे. चांगल्या भावाची वाट पाहू शकता'
                        : language === 'hi'
                          ? 'ताज़ी है। अच्छे भाव का इंतज़ार कर सकते हैं'
                          : 'Fresh. You can wait for a good price';

                  return (
                    <article
                      className={`overflow-hidden rounded-[20px] bg-surface shadow-sm ring-1 ${
                        isRed ? 'ring-brick/50' : isAmber ? 'ring-ochre/45' : 'ring-moss/35'
                      }`}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12">
                        <div className="relative min-h-[170px] overflow-hidden bg-wash sm:col-span-4">
                          <CropVisual crop={spotlightLot.crop} size="lg" className="h-full min-h-[170px] w-full rounded-none ring-0" />
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 to-transparent" />
                          <span
                            className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold shadow-xs ${
                              isRed ? 'bg-brick text-white' : isAmber ? 'bg-ochre text-white' : 'bg-moss text-white'
                            }`}
                          >
                            <Icon name={isRed ? 'alert' : isAmber ? 'info' : 'check'} className="h-3 w-3" />
                            <span>
                              {isRed
                                ? language === 'mr' ? 'लवकर विका' : language === 'hi' ? 'जल्द बेचें' : 'Sell first'
                                : isAmber
                                  ? language === 'mr' ? 'लक्ष द्या' : language === 'hi' ? 'ध्यान दें' : 'Watch'
                                  : language === 'mr' ? 'ताजे' : language === 'hi' ? 'ताज़ा' : 'Fresh'}
                            </span>
                          </span>
                          <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white">
                            <span className="font-mono text-xs font-bold">{spotlightLot.lot_id}</span>
                            <span className="rounded-full bg-black/45 px-2.5 py-0.5 font-mono text-xs font-bold backdrop-blur-sm">
                              {qtyLabel}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col justify-between p-4 sm:col-span-8 sm:p-5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className={`text-xs font-bold ${isRed ? 'text-brick' : 'text-moss-dark'}`}>
                                {spotlightHeadline}
                              </div>
                              <h3 className="mt-1 font-heading text-xl font-extrabold text-ink sm:text-2xl">
                                {cropName(spotlightLot.crop, language)} · {qtyLabel}
                              </h3>
                              <p className="mt-0.5 text-xs text-ink-muted">
                                {spotlightLot.village || friendlyPlace(spotlightLot.location?.node_id)} ·{' '}
                                {fmtDigits(spotlightLot.temp_c.toFixed(1), language)}°C
                              </p>
                            </div>

                            <div className="flex items-center gap-3">
                              <FreshnessGauge
                                hoursLeft={spotlightLot.effective_rsl_hours}
                                baseHours={baseRsl}
                                riskStatus={spotlightLot.risk_status}
                                size={54}
                                label={`${Math.round(spotlightLot.effective_rsl_hours)} ${t.hrsLeft}`}
                              />
                              <div className="text-right tabular-nums">
                                <div className="text-xs font-semibold text-ink-muted">
                                  {t.colEstValue}
                                </div>
                                <div className="sz-num text-2xl font-extrabold text-moss">
                                  ₹{fmtDigits(openEstNetInr(spotlightLot).toLocaleString('en-IN'), language)}
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                            <button
                              type="button"
                              onClick={() =>
                                isRed
                                  ? void openRescueModalForLot(spotlightLot.lot_id)
                                  : navigate(`/decisions?lot=${encodeURIComponent(spotlightLot.lot_id)}`)
                              }
                              className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[10px] px-4 text-sm font-bold text-white shadow-xs transition-colors ${
                                isRed ? 'bg-brick hover:bg-brick/90' : 'bg-moss hover:bg-moss-dark'
                              }`}
                            >
                              <span>{isRed ? t.sellNowBtn : t.cardFindBuyers}</span>
                              <span>→</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/storage?lot=${encodeURIComponent(spotlightLot.lot_id)}`)}
                              className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-border bg-bg px-3.5 text-sm font-semibold text-ink hover:border-moss"
                            >
                              {t.cardFindStorage}
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/crop/${encodeURIComponent(spotlightLot.lot_id)}`)}
                              className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-moss/35 bg-moss-tint px-3 text-xs font-bold text-moss-dark hover:bg-moss hover:text-on-moss"
                            >
                              {language === 'mr' ? 'कुठे आहे?' : language === 'hi' ? 'कहाँ है?' : 'Where is it?'}
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/passport/${encodeURIComponent(spotlightLot.lot_id)}`)}
                              className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] px-2.5 text-xs font-semibold text-ink-muted hover:bg-wash hover:text-moss"
                            >
                              {language === 'mr' ? 'QR नोंद' : language === 'hi' ? 'QR रिकॉर्ड' : 'QR record'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })()}

                {/* Remaining Open Batches as Compact Clean Hairline Roster */}
                {(() => {
                  const spotlightId = (adviceLot ?? visibleBatches[0])?.lot_id;
                  const restBatches = visibleBatches.filter((l) => l.lot_id !== spotlightId);
                  if (restBatches.length === 0) return null;
                  return (
                    <div className="divide-y divide-border/70 overflow-hidden rounded-[18px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
                      {restBatches.map((lot) => {
                        const baseRsl = BASE_RSL_BY_CROP[lot.crop] ?? 72;
                        const statusText =
                          lot.risk_status === 'RED'
                            ? language === 'mr' ? 'लवकर विका' : language === 'hi' ? 'जल्द बेचें' : 'Sell first'
                            : lot.risk_status === 'AMBER'
                              ? language === 'mr' ? 'लक्ष द्या' : language === 'hi' ? 'ध्यान दें' : 'Getting less fresh'
                              : language === 'mr' ? 'ताजे व सुरक्षित' : language === 'hi' ? 'ताज़ा व सुरक्षित' : 'Fresh & Safe';
                        const badgeCls =
                          lot.risk_status === 'RED'
                            ? 'bg-brick-tint text-brick'
                            : lot.risk_status === 'AMBER'
                              ? 'bg-ochre-tint text-ochre'
                              : 'bg-moss-tint text-moss-dark';
                        const invRec = invLotsMap[lot.lot_id];
                        const qtyStr =
                          invRec && Math.abs(invRec.available_qty_q - lot.quantity_q) > 0.05
                            ? `${fmtDigits(invRec.available_qty_q, language)}/${fmtDigits(lot.quantity_q, language)} ${t.quintalsUnit}`
                            : `${fmtDigits(lot.quantity_q, language)} ${t.quintalsUnit}`;

                        return (
                          <div
                            key={lot.lot_id}
                            className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-bg/45 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex min-w-0 items-center gap-3.5">
                              <CropVisual crop={lot.crop} size="sm" className="h-14 w-16 shrink-0 rounded-[12px]" />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="font-heading text-base font-bold text-ink">
                                    {cropName(lot.crop, language)} · {qtyStr}
                                  </h3>
                                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${badgeCls}`}>
                                    {statusText}
                                  </span>
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                                  <span className="font-mono">{lot.lot_id}</span>
                                  <span>·</span>
                                  <span>{lot.village || friendlyPlace(lot.location?.node_id)}</span>
                                  <span>·</span>
                                  <span>{fmtDigits(lot.temp_c.toFixed(1), language)}°C</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-4 sm:justify-end">
                              <div className="flex items-center gap-3">
                                <FreshnessGauge
                                  hoursLeft={lot.effective_rsl_hours}
                                  baseHours={baseRsl}
                                  riskStatus={lot.risk_status}
                                  size={44}
                                  label={`${Math.round(lot.effective_rsl_hours)} ${t.hrsLeft}`}
                                />
                                <div className="text-right tabular-nums">
                                  <div className="text-xs font-semibold text-ink-muted">
                                    {fmtDigits(Math.round(lot.effective_rsl_hours), language)} {t.hrsLeft}
                                  </div>
                                  <div className="sz-num text-lg font-extrabold text-moss">
                                    ₹{fmtDigits(openEstNetInr(lot).toLocaleString('en-IN'), language)}
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/decisions?lot=${encodeURIComponent(lot.lot_id)}`)}
                                  className="inline-flex min-h-[44px] items-center gap-1 rounded-[10px] bg-moss px-3.5 text-xs font-bold text-on-moss hover:bg-moss-dark"
                                >
                                  <span>{lot.risk_status === 'RED' ? t.sellNowBtn : t.cardFindBuyers}</span>
                                  <span>→</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => navigate(`/crop/${encodeURIComponent(lot.lot_id)}`)}
                                  className="inline-flex min-h-[44px] items-center rounded-[10px] border border-moss/35 bg-moss-tint px-2.5 text-xs font-bold text-moss-dark hover:bg-moss hover:text-on-moss"
                                >
                                  {language === 'mr' ? 'कुठे आहे?' : language === 'hi' ? 'कहाँ है?' : 'Where is it?'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => navigate(`/passport/${encodeURIComponent(lot.lot_id)}`)}
                                  className="inline-flex min-h-[44px] items-center rounded-[10px] border border-border bg-bg px-2.5 text-xs font-semibold text-ink-muted hover:border-moss hover:text-moss"
                                >
                                  {language === 'mr' ? 'QR नोंद' : language === 'hi' ? 'QR रिकॉर्ड' : 'QR record'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedAdviceLotId(lot.lot_id);
                                    setSelectedLotId(lot.lot_id);
                                    setAssistantDrawerOpen(true);
                                  }}
                                  className="inline-flex min-h-[44px] items-center rounded-[10px] px-2 text-xs font-semibold text-ink-muted hover:bg-wash hover:text-moss"
                                >
                                  {language === 'mr' ? 'सल्ला' : language === 'hi' ? 'सलाह' : 'Advice'}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}

            {completedBatches.length > 0 && (
              <div className="rounded-[16px] border border-border/80 bg-surface p-4 shadow-xs">
                <button
                  type="button"
                  onClick={() => setShowCompletedBatches((v) => !v)}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left"
                >
                  <div>
                    <div className="font-heading text-sm font-bold text-ink">
                      {language === 'mr'
                        ? `पूर्ण झालेली पिके (${fmtDigits(completedBatches.length, language)})`
                        : language === 'hi'
                          ? `पूरी हुई फसलें (${fmtDigits(completedBatches.length, language)})`
                          : `Finished crops (${completedBatches.length})`}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {language === 'mr'
                        ? 'या बॅचेस पुढे विक्री, संकलन किंवा बचावासाठी पाठवल्या आहेत — QR नोंद व पेमेंट पहा.'
                        : language === 'hi'
                          ? 'ये बैच बिक्री, समूहन या बचाव के लिए आगे जा चुके हैं — QR रिकॉर्ड व भुगतान देखें।'
                          : 'Already sold, stored or given. See the money and the QR record.'}
                    </div>
                  </div>
                  <Icon
                    name="chevron-down"
                    className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${showCompletedBatches ? 'rotate-180' : ''}`}
                  />
                </button>
                {showCompletedBatches && (
                  <div className="mt-3 divide-y divide-border/70 border-t border-border/70 pt-2">
                    {completedBatches.map((lot) => {
                      const invRec = invLotsMap[lot.lot_id];
                      const rescuedQ = Number(invRec?.rescued_qty_q ?? 0);
                      const soldQ = Number(invRec?.sold_qty_q ?? 0);
                      const outcomeLabel =
                        rescuedQ > 0
                          ? (language === 'mr' ? `वाचवले (${fmtDigits(rescuedQ, language)}q)` : language === 'hi' ? `बचाया (${fmtDigits(rescuedQ, language)}q)` : `Rescued (${rescuedQ}q)`)
                          : soldQ > 0
                            ? (language === 'mr' ? `विक्री पूर्ण (${fmtDigits(soldQ, language)}q)` : language === 'hi' ? `बिक्री पूर्ण (${fmtDigits(soldQ, language)}q)` : `Sold (${soldQ}q)`)
                            : (language === 'mr' ? 'प्रक्रियेत / नियोजित' : language === 'hi' ? 'प्रगति पर / आवंटित' : 'Allocated / In Progress');
                      return (
                        <div key={lot.lot_id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                          <div className="flex items-center gap-3">
                            <CropVisual crop={lot.crop} size="sm" className="shrink-0" />
                            <div>
                              <div className="font-bold text-ink">
                                {cropName(lot.crop, language)} · {fmtDigits(lot.quantity_q, language)} {t.quintalsUnit}
                              </div>
                              <div className="font-mono text-xs text-ink-muted">{lot.lot_id} · {outcomeLabel}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate(`/passport/${encodeURIComponent(lot.lot_id)}`)}
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-sm border border-border bg-bg px-3 text-xs font-semibold text-ink hover:border-moss hover:text-moss"
                          >
                            <span>{language === 'mr' ? 'पैसे व QR नोंद →' : language === 'hi' ? 'भुगतान व QR रिकॉर्ड →' : 'Payments & Record →'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {(offlineDrafts.length > 0 || draftSyncNotice) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-ochre-tint/70 px-4 py-3 text-xs text-ink">
              <div>
                <span className="font-bold">
                  {language === 'mr'
                    ? `या फोनवर थांबलेली: ${fmtDigits(offlineDrafts.length, language)}`
                    : language === 'hi'
                      ? `इस फ़ोन पर रुकी: ${fmtDigits(offlineDrafts.length, language)}`
                      : `Waiting on this phone: ${offlineDrafts.length}`}
                </span>
                {draftSyncNotice && <span className="ml-2 font-semibold text-moss-dark">· {draftSyncNotice}</span>}
              </div>
              {offlineDrafts.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleSyncOfflineDrafts()}
                  className="min-h-[44px] rounded-sm bg-moss px-3 py-1.5 font-bold text-on-moss hover:bg-moss-dark"
                >
                  {language === 'mr'
                    ? `आता पाठवा (${fmtDigits(offlineDrafts.length, language)})`
                    : language === 'hi'
                      ? `अभी भेजें (${fmtDigits(offlineDrafts.length, language)})`
                      : `Send now (${offlineDrafts.length})`}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right Sticky Helper & Quick Activity Rail (4 cols) */}
        <aside className="space-y-4 lg:sticky lg:top-24 lg:col-span-4">
          <div className="rounded-[20px] bg-wash/80 p-4 ring-1 ring-inset ring-moss/15 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-moss-dark">
                {language === 'mr' ? 'बोलून विचारा' : language === 'hi' ? 'बोलकर पूछें' : 'Ask for help'}
              </div>
              <button
                type="button"
                onClick={() => setAssistantDrawerOpen(true)}
                className="text-xs font-bold text-moss hover:underline"
              >
                {t.viewBtn} →
              </button>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-ink">
              {language === 'mr'
                ? 'मराठी/हिंदीत बोलून पीक व भाव विचारा किंवा वाहतूक जोडा.'
                : language === 'hi'
                  ? 'बोलकर भाव पूछें, या स्टोरेज व ट्रक बुकिंग देखें।'
                  : 'Ask about prices, storage or a truck in your own language.'}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAssistantDrawerOpen(true)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] bg-moss px-3 text-xs font-bold text-on-moss hover:bg-moss-dark"
              >
                <Icon name="mic" className="h-3.5 w-3.5" />
                <span>{language === 'mr' ? 'बोलून विचारा' : language === 'hi' ? 'बोलकर पूछें' : 'Ask by voice'}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/dispatch')}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] border border-border bg-surface px-3 text-xs font-semibold text-ink hover:border-moss"
              >
                <Icon name="truck" className="h-3.5 w-3.5 text-moss" />
                <span>{t.navTransport}</span>
              </button>
            </div>
          </div>

          <div className="rounded-[20px] bg-surface p-4 shadow-xs ring-1 ring-inset ring-border/75">
            <button
              type="button"
              onClick={() => setShowActivitySection((v) => !v)}
              className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left"
            >
              <div>
                <div className="font-heading text-sm font-bold text-ink">
                  {language === 'mr'
                    ? 'मागील व्यवहार आणि नोंदी'
                    : language === 'hi'
                      ? 'हाल के लेन-देन व रिकॉर्ड'
                      : 'What I did before'}
                </div>
                <div className="text-xs text-ink-muted">
                  {language === 'mr'
                    ? 'विक्री, साठवणूक व वाहतूक स्थिती पहा'
                    : language === 'hi'
                      ? 'बिक्री, भंडारण और वाहन स्थिति देखें'
                      : 'Past sales, storage and truck requests'}
                </div>
              </div>
              <Icon
                name="chevron-down"
                className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${showActivitySection ? 'rotate-180' : ''}`}
              />
            </button>
            {showActivitySection && (
              <div className="mt-3 border-t border-border/60 pt-2">
                <MyActivity refreshKey={activityRefreshKey} />
              </div>
            )}
          </div>
        </aside>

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
                          ? `जवळच्या बाजारात विक्रीसाठी चांगली वेळ आहे (अंदाजे मिळकत ₹${fmtDigits(openEstNetInr(adviceLot).toLocaleString('en-IN'), language)}).`
                          : language === 'hi'
                            ? `नजदीकी मंडी में बेचने का अच्छा समय है (अनुमानित आय ₹${fmtDigits(openEstNetInr(adviceLot).toLocaleString('en-IN'), language)})।`
                            : `Good time to dispatch to the nearby mandi (est. ₹${openEstNetInr(adviceLot).toLocaleString('en-IN')}).`;

                return (
                  <div className={`rounded-[14px] p-4 ${isRed ? 'bg-brick-tint/65' : 'bg-moss-tint/55'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink-muted">
                        {cropName(adviceLot.crop, language)} · {fmtDigits(openQtyOf(adviceLot), language)} {t.quintalsUnit}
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
                          isRed
                            ? void openRescueModalForLot(adviceLot.lot_id)
                            : navigate(`/decisions?lot=${encodeURIComponent(adviceLot.lot_id)}`)
                        }
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-sm bg-moss px-4 text-sm font-bold text-on-moss transition-colors hover:bg-moss-dark"
                      >
                        <Icon name="store" className="h-4 w-4" />
                        <span>{isRed ? t.sellNowBtn : t.cardFindBuyers}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/storage?lot=${encodeURIComponent(adviceLot.lot_id)}`)}
                        className="flex min-h-[44px] items-center justify-center gap-2 rounded-sm border border-border bg-surface px-4 text-sm font-bold text-ink hover:border-moss"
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
                  <div className="mt-2.5 rounded-[8px] bg-black/25 px-3 py-1.5 text-xs text-white/90">
                    {language === 'mr'
                      ? 'मराठी/हिंदी थेट आवाज ASR मॉडेल कॉन्फिगर नाही — अचूकतेसाठी खाली टाइप करा किंवा उदाहरण वापरा.'
                      : language === 'hi'
                        ? 'हिंदी/मराठी लाइव स्पीच ASR मॉडल कॉन्फ़िगर नहीं है — सटीकता के लिए नीचे टाइप करें या उदाहरण चुनें।'
                        : voiceStatusInfo.accuracy_warning}
                  </div>
                )}

                {pendingVoiceConfirm && (
                  <div className="mt-3 rounded-[10px] bg-surface p-3 text-ink shadow-sm">
                    <div className="text-xs font-bold text-moss">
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
                        className="rounded-[8px] bg-white px-2.5 py-1 text-xs font-bold text-moss-dark"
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

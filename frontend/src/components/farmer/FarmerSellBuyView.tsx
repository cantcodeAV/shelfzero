import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MyActivity } from './MyActivity';
import { MarketRiskCard } from '../ml/MarketRiskCard';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { Breadcrumbs, CropVisual, ErrorState, Tabs, ToastBanner } from '../ui';
import { Icon } from '../ui/Icon';
import { useFarmerActions, useLotDecisions, useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { AggregatorInfo, CropType, InventoryLotRecord } from '../../types/shelfzero';
import { cropName, FARMER_T, fmtDigits } from '../../utils/farmerTranslations';

interface CorridorQuote {
  market: string;
  district: string;
  min_price_inr_q: number;
  max_price_inr_q: number;
  modal_price_inr_q: number;
  arrival_date: string;
  is_stale?: boolean;
  freshness_status?: string;
}

interface SelectedBuyerChoice {
  buyer_id: string | null;
  buyer_name: string;
  buyer_type: 'mandi' | 'buyer';
  offer_inr_per_q: number;
  subtitle: string;
  contact?: string;
}

function mapMandiMarketId(marketName: string): string | null {
  const lower = marketName.toLowerCase();
  if (lower.includes('pune')) return 'APMC-PUNE';
  if (lower.includes('mumbai') || lower.includes('vashi') || lower.includes('panvel')) return 'APMC-MUM';
  if (lower.includes('lasalgaon')) return 'APMC-LSG';
  if (lower.includes('nashik') || lower.includes('pimpalgaon')) return 'APMC-NSK';
  return null;
}

export const FarmerSellBuyView: React.FC = () => {
  const { lots, secondaryBuyers, activeFarmerId, activeFarmer, refreshState } =
    useShelfZeroState();
  const { language } = useSiteLanguage();
  const { logHarvest, speakText } = useFarmerActions();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const t = FARMER_T[language];

  const myBatches = useMemo(
    () => lots.filter((l) => l.is_real_batch && (!activeFarmerId || l.farmer_id === activeFarmerId)),
    [lots, activeFarmerId],
  );

  const lotParam = searchParams.get('lot');
  const paramBatch = lotParam ? myBatches.find((b) => b.lot_id === lotParam) ?? null : null;

  const [crop, setCrop] = useState<CropType>(() => paramBatch?.crop ?? myBatches[0]?.crop ?? 'tomato');
  const [selectedLotId, setSelectedLotId] = useState<string>(() => paramBatch?.lot_id ?? myBatches[0]?.lot_id ?? '');

  useEffect(() => {
    if (paramBatch && paramBatch.lot_id !== selectedLotId) {
      setSelectedLotId(paramBatch.lot_id);
      setCrop(paramBatch.crop);
    }
  }, [paramBatch?.lot_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [customQtyQ] = useState<number>(6);
  const [holdDays, setHoldDays] = useState<number>(2);

  // Interactive selections made by the farmer
  const [buyerSourceTab, setBuyerSourceTab] = useState<'mandi' | 'buyer' | 'aggregator'>('mandi');
  const [buyerFilter, setBuyerFilter] = useState<'all' | 2 | 3 | 4>('all');
  const [selectedBuyer, setSelectedBuyer] = useState<SelectedBuyerChoice | null>(null);

  const [aggregators, setAggregators] = useState<AggregatorInfo[]>([]);
  const [invLotsMap, setInvLotsMap] = useState<Record<string, InventoryLotRecord>>({});
  const [listingBusyId, setListingBusyId] = useState<string | null>(null);
  const [listingNotice, setListingNotice] = useState<string | null>(null);
  const [activityRefreshKey, setActivityRefreshKey] = useState<number>(0);

  const [quotes, setQuotes] = useState<CorridorQuote[]>([]);
  const [marketFreshness, setMarketFreshness] = useState<{
    latest_arrival_date?: string;
    is_stale?: boolean;
    warning?: string | null;
  } | null>(null);
  const [loadingQuotes, setLoadingQuotes] = useState<boolean>(true);
  const [savingPlan, setSavingPlan] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const autoPickedOpenRef = useRef<boolean>(false);

  useEffect(() => {
    shelfZeroApi
      .listInventoryLots()
      .then((list) => {
        const m: Record<string, InventoryLotRecord> = {};
        for (const r of list) m[r.lot_id] = r;
        setInvLotsMap(m);
        if (!paramBatch && !autoPickedOpenRef.current && myBatches.length > 0) {
          autoPickedOpenRef.current = true;
          const openBatch = myBatches.find((b) => {
            const rec = m[b.lot_id];
            return (rec ? rec.available_qty_q : b.quantity_q) > 0.05;
          });
          if (openBatch) {
            setSelectedLotId(openBatch.lot_id);
            setCrop(openBatch.crop);
          }
        }
      })
      .catch(() => undefined);
  }, [lots, activityRefreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedBatch = useMemo(
    () => myBatches.find((b) => b.lot_id === selectedLotId) ?? null,
    [myBatches, selectedLotId],
  );
  const selectedInv = selectedBatch ? invLotsMap[selectedBatch.lot_id] : undefined;
  const authoritativeBatchAvailQ = selectedBatch
    ? (selectedInv ? selectedInv.available_qty_q : selectedBatch.quantity_q)
    : customQtyQ;
  const hasZeroAvailableBatch = Boolean(selectedBatch && selectedInv && selectedInv.available_qty_q <= 0);
  const effectiveQtyQ = selectedBatch ? authoritativeBatchAvailQ : customQtyQ;

  useEffect(() => {
    if (myBatches.length === 0) {
      if (selectedLotId) setSelectedLotId('');
      return;
    }
    if (selectedLotId && !myBatches.some((b) => b.lot_id === selectedLotId)) {
      const matchCrop = myBatches.find((b) => b.crop === crop);
      const next = matchCrop ?? myBatches[0];
      setSelectedLotId(next.lot_id);
      setCrop(next.crop);
    } else if (!selectedLotId) {
      const first = myBatches[0];
      setSelectedLotId(first.lot_id);
      setCrop(first.crop);
    }
  }, [myBatches, selectedLotId, crop]);

  useEffect(() => {
    shelfZeroApi
      .getAggregators()
      .then(setAggregators)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingQuotes(true);
    shelfZeroApi
      .getMandiIntelligence(crop)
      .then((res) => {
        if (cancelled) return;
        const rawList = Array.isArray(res.corridor_markets)
          ? (res.corridor_markets as CorridorQuote[])
          : [];
        const freshMeta = (res.data_freshness as { latest_arrival_date?: string; is_stale?: boolean; warning?: string | null } | undefined) ?? null;
        setMarketFreshness(freshMeta);
        const sorted = [...rawList].sort((a, b) => b.modal_price_inr_q - a.modal_price_inr_q);
        const top = sorted.slice(0, 6);
        setQuotes(top);
        if (top.length > 0) {
          setSelectedBuyer((prev) => {
            if (prev && prev.buyer_type === 'mandi') {
              return {
                buyer_id: mapMandiMarketId(top[0].market),
                buyer_name: top[0].market,
                buyer_type: 'mandi',
                offer_inr_per_q: top[0].modal_price_inr_q,
                subtitle: top[0].district,
              };
            }
            return (
              prev ?? {
                buyer_id: mapMandiMarketId(top[0].market),
                buyer_name: top[0].market,
                buyer_type: 'mandi',
                offer_inr_per_q: top[0].modal_price_inr_q,
                subtitle: top[0].district,
              }
            );
          });
        }
      })
      .catch(() => {
        if (!cancelled) setQuotes([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingQuotes(false);
      });
    return () => {
      cancelled = true;
    };
  }, [crop]);

  const { report } = useLotDecisions(selectedLotId || null, holdDays, 0.35);

  const buyersForCrop = useMemo(() => {
    return secondaryBuyers.filter((b) => {
      const acceptsCrop = b.accepted_crops.includes(crop);
      const matchesTier = buyerFilter === 'all' || b.tier === buyerFilter;
      return acceptsCrop && matchesTier;
    });
  }, [secondaryBuyers, crop, buyerFilter]);

  const buyerRatePerQ = selectedBuyer?.offer_inr_per_q ?? quotes[0]?.modal_price_inr_q ?? 1800;
  const grossQuoteInr = Math.max(0, Math.round(buyerRatePerQ * effectiveQtyQ));
  const estTransportCost = Math.round(200 * effectiveQtyQ);
  const estimatedNetInr = Math.max(0, grossQuoteInr - estTransportCost);

  const strategyComparison = useMemo(() => {
    const opts = report?.options ?? [];
    const sellNowOpt =
      opts.find((o) => o.action === 'SELL_NOW' && !o.blocked) ??
      opts.find((o) => o.action === 'SELL_NOW') ??
      null;
    const storeSellOpt =
      opts.find((o) => o.action === 'STORE_THEN_SELL' && !o.blocked) ??
      opts.find((o) => o.action === 'STORE_THEN_SELL') ??
      null;
    const tierInfo = report?.storage_tiers?.find(
      (st) => st.tier_id === report?.recommended_storage_tier,
    );
    const estStorageCost = tierInfo
      ? Math.round(tierInfo.cost_inr_per_q_day * holdDays * effectiveQtyQ)
      : Math.round(8.5 * holdDays * effectiveQtyQ);

    const sellNet = estimatedNetInr;
    const sellBlocked = Boolean(sellNowOpt?.blocked);
    const storeBlocked = Boolean(storeSellOpt?.blocked);
    // Keep Store Net strictly reconciled against selected buyer rate minus transport and storage cost
    // (with conservative modeled quality/price factor only when backend store option is viable and positive)
    const modeledStoreRatio =
      !storeBlocked &&
      storeSellOpt &&
      sellNowOpt &&
      sellNowOpt.net_value_median_inr > 0 &&
      storeSellOpt.net_value_median_inr > 0
        ? Math.max(0.7, Math.min(1.12, (storeSellOpt.net_value_median_inr + estStorageCost) / sellNowOpt.net_value_median_inr))
        : 1;
    const storeNet = storeBlocked
      ? 0
      : Math.max(0, Math.round(sellNet * modeledStoreRatio) - estStorageCost);
    const diff = storeNet - sellNet;
    const storeWins = !storeBlocked && storeNet > sellNet;
    const buyerLabel = selectedBuyer?.buyer_name || (language === 'mr' ? 'निवडलेला बाजार' : language === 'hi' ? 'चयनित बाजार' : 'selected buyer');
    const summaryText =
      language === 'mr'
        ? `${buyerLabel} साठी तात्काळ विक्रीचा अंदाजे निव्वळ परतावा ₹${sellNet.toLocaleString('en-IN')} आहे; ${holdDays} दिवस साठवणूक केल्यास अंदाजे ₹${storeNet.toLocaleString('en-IN')} मिळू शकतात (मॉडेल अंदाज).`
        : language === 'hi'
          ? `${buyerLabel} पर तुरंत बेचने से अनुमानित शुद्ध आय ₹${sellNet.toLocaleString('en-IN')} है; ${holdDays} दिन भंडारण के बाद अनुमानित ₹${storeNet.toLocaleString('en-IN')} (मॉडल अनुमान).`
          : `At ${buyerLabel}, Sell Now net is ₹${sellNet.toLocaleString('en-IN')} (₹${grossQuoteInr.toLocaleString('en-IN')} gross minus ₹${estTransportCost.toLocaleString('en-IN')} transport) vs ₹${storeNet.toLocaleString('en-IN')} after ${holdDays}d cool storage.`;

    return {
      sellNowOpt,
      storeSellOpt,
      estStorageCost,
      estTransportCost,
      grossQuoteInr,
      sellNet,
      storeNet,
      diff,
      sellBlocked,
      storeBlocked,
      storeWins,
      bestReason: summaryText,
    };
  }, [report, holdDays, effectiveQtyQ, grossQuoteInr, estTransportCost, estimatedNetInr, selectedBuyer, language]);

  const buyerTypeLabel = (tier: number) => {
    if (tier === 2) return t.filterLocalBuyers;
    if (tier === 3) return t.filterFactories;
    return t.filterFoodBanks;
  };

  const handleProceed = async (intent: 'sell_now' | 'store_then_sell') => {
    if (savingPlan || !selectedBuyer) return;
    setSaveError(null);
    setSavingPlan(true);
    try {
      let targetLotId = selectedLotId;
      if (!targetLotId) {
        const created = await logHarvest({
          farmer_id: activeFarmerId || undefined,
          farmer_name: activeFarmer?.farmer_name ?? t.farmerProfileName,
          crop,
          quantity_q: effectiveQtyQ,
          grade: 'A',
          storage_tier: 'ambient',
          destination_id: selectedBuyer.buyer_id ?? 'APMC-PUNE',
        });
        if (!created) {
          throw new Error('Could not log crop batch');
        }
        targetLotId = created.lot_id;
        setSelectedLotId(targetLotId);
      }

      await shelfZeroApi.saveFarmerPlan(targetLotId, {
        buyer_id: selectedBuyer.buyer_id,
        buyer_name: selectedBuyer.buyer_name,
        buyer_type: selectedBuyer.buyer_type,
        offer_inr_per_q: selectedBuyer.offer_inr_per_q,
        intent,
        ...(intent === 'store_then_sell' ? { hold_days: holdDays } : {}),
      });

      await refreshState();
      setActivityRefreshKey((k) => k + 1);

      const buyerParam = selectedBuyer.buyer_id || selectedBuyer.buyer_name;
      const params = new URLSearchParams();
      params.set('lot', targetLotId);
      if (buyerParam) params.set('buyer', buyerParam);
      params.set('intent', intent);
      if (intent === 'store_then_sell') {
        params.set('days', String(holdDays));
        navigate(`/storage?${params.toString()}`);
      } else {
        navigate(`/dispatch?${params.toString()}`);
      }
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Could not save plan');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleSellToAggregator = async (agg: AggregatorInfo) => {
    setSaveError(null);
    setListingNotice(null);
    setListingBusyId(agg.aggregator_id);
    try {
      let targetLotId = selectedLotId;
      if (!targetLotId) {
        const created = await logHarvest({
          farmer_id: activeFarmerId || undefined,
          farmer_name: activeFarmer?.farmer_name ?? t.farmerProfileName,
          crop,
          quantity_q: effectiveQtyQ,
          grade: 'A',
          storage_tier: 'ambient',
          destination_id: 'APMC-PUNE',
          expected_price_inr_q: agg.offer_inr_per_q[crop] ?? undefined,
          village: activeFarmer?.village ?? '',
        });
        if (!created) throw new Error('Could not log crop batch');
        targetLotId = created.lot_id;
        setSelectedLotId(targetLotId);
      }
      await shelfZeroApi.createListing({
        lot_id: targetLotId,
        aggregator_id: agg.aggregator_id,
        expected_price_inr_q: agg.offer_inr_per_q[crop],
      });
      await refreshState();
      setListingNotice(t.listingConfirmedMsg);
      setActivityRefreshKey((k) => k + 1);
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Could not list with aggregator');
    } finally {
      setListingBusyId(null);
    }
  };

  const handleReadSummary = () => {
    const cLabel = cropName(crop, language);
    const buyerText = selectedBuyer?.buyer_name ?? '';
    const msg =
      language === 'mr'
        ? `${fmtDigits(effectiveQtyQ, 'mr')} क्विंटल ${cLabel}. खरेदीदार: ${buyerText}. अंदाजे पैसे: ₹${fmtDigits(estimatedNetInr, 'mr')}.`
        : language === 'hi'
          ? `${fmtDigits(effectiveQtyQ, 'hi')} क्विंटल ${cLabel}। खरीदार: ${buyerText}। अनुमानित रकम: ₹${fmtDigits(estimatedNetInr, 'hi')}।`
          : `${effectiveQtyQ} quintals ${cLabel}. Buyer: ${buyerText}. Estimated return: ₹${estimatedNetInr}.`;
    speakText(msg);
  };

  return (
    <div data-no-translate="true" className="sz-shell">
      <Breadcrumbs items={[{ label: t.navHome, to: '/farmer' }, { label: t.sellBuyTitle }]} />

      {/* Editorial Market Corridor Banner */}
      <div className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-[22px] bg-[#103922] px-5 py-5 text-white shadow-sm sm:px-7">
        <img
          src="/images/mandi-market-corridor.jpg"
          alt="Morning Maharashtra agricultural wholesale market with fresh tomato, onion, and potato crates"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover opacity-55 sm:w-3/5"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0C2E1B] via-[#103922]/93 to-[#103922]/30" />
        <div className="relative z-10 max-w-xl">
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-200/90">
            {language === 'mr' ? 'विक्री आणि भाव' : language === 'hi' ? 'बिक्री और मंडी भाव' : 'Market & Sales'}
          </div>
          <h1 className="mt-1 sz-editorial-title text-2xl font-extrabold tracking-tight sm:text-3xl">
            {t.sellBuyTitle}
          </h1>
          <p className="mt-1 text-xs text-emerald-100/90 sm:text-sm">{t.sellBuySubtitle}</p>
        </div>
        <button
          type="button"
          onClick={handleReadSummary}
          className="relative z-10 inline-flex min-h-[42px] items-center gap-2 rounded-full border border-white/25 bg-black/25 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white hover:text-[#103922]"
        >
          <Icon name="speaker" className="h-4 w-4" />
          <span>{t.readAloud}</span>
        </button>
      </div>

      {/* COMPACT BATCH SELECTOR BAR */}
      <section className="rounded-[18px] bg-surface p-4 shadow-xs ring-1 ring-inset ring-border/75 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {(['tomato', 'onion', 'potato'] as CropType[]).map((c) => {
              const active = crop === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setCrop(c);
                    const firstOfCrop = myBatches.find((b) => b.crop === c);
                    setSelectedLotId(firstOfCrop?.lot_id ?? '');
                    setSelectedBuyer(null);
                  }}
                  className={`inline-flex min-h-[42px] items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-bold transition-all ${
                    active
                      ? 'border-moss bg-moss text-on-moss shadow-xs'
                      : 'border-border/80 bg-bg text-ink hover:border-moss/60'
                  }`}
                >
                  <CropVisual crop={c} size="sm" className="h-6 w-6 rounded-full" />
                  <span>{cropName(c, language)}</span>
                </button>
              );
            })}
          </div>

          {selectedBatch && selectedInv && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-ink-muted tabular-nums">
              <span>
                {language === 'mr' ? 'एकूण' : language === 'hi' ? 'कुल' : 'Harvested'}:{' '}
                <strong className="text-ink">{fmtDigits(selectedInv.harvested_qty_q, language)} {t.quintalsUnit}</strong>
              </span>
              <span>
                {language === 'mr' ? 'उपलब्ध' : language === 'hi' ? 'उपलब्ध' : 'Open'}:{' '}
                <strong className={selectedInv.available_qty_q > 0 ? 'text-moss-dark' : 'text-brick'}>
                  {fmtDigits(selectedInv.available_qty_q, language)} {t.quintalsUnit}
                </strong>
              </span>
              <span>
                {language === 'mr' ? 'राखीव' : language === 'hi' ? 'आरक्षित' : 'Reserved'}:{' '}
                <strong className="text-ink">
                  {fmtDigits((selectedInv.reserved_qty_q + selectedInv.allocated_qty_q).toFixed(1), language)} {t.quintalsUnit}
                </strong>
              </span>
              <span>
                {language === 'mr' ? 'विक्री' : language === 'hi' ? 'बिक्री' : 'Dispatched'}:{' '}
                <strong className="text-ink">
                  {fmtDigits((selectedInv.dispatched_qty_q + selectedInv.sold_qty_q).toFixed(1), language)} {t.quintalsUnit}
                </strong>
              </span>
            </div>
          )}
        </div>

        {myBatches.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
            <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              {language === 'mr' ? 'बॅच' : language === 'hi' ? 'बैच' : 'Batch'}:
            </span>
            {myBatches.map((b) => {
              const invRec = invLotsMap[b.lot_id];
              const availQ = invRec ? invRec.available_qty_q : b.quantity_q;
              const isZero = invRec !== undefined && availQ <= 0;
              return (
                <button
                  key={b.lot_id}
                  type="button"
                  onClick={() => {
                    setSelectedLotId(b.lot_id);
                    setCrop(b.crop);
                    setSelectedBuyer(null);
                  }}
                  className={`min-h-[38px] rounded-[10px] border px-3 py-1 text-left text-xs transition-colors ${
                    selectedLotId === b.lot_id
                      ? 'border-moss bg-moss-tint font-bold text-moss-dark'
                      : 'border-border/80 bg-bg/60 text-ink hover:border-moss/60'
                  }`}
                >
                  <span>{cropName(b.crop, language)}</span>
                  <span className="mx-1 text-ink-muted">·</span>
                  <span className={`tabular-nums ${isZero ? 'text-brick font-semibold' : ''}`}>
                    {invRec && availQ !== b.quantity_q
                      ? `${fmtDigits(availQ, language)}/${fmtDigits(b.quantity_q, language)} ${t.quintalsUnit}`
                      : `${fmtDigits(b.quantity_q, language)} ${t.quintalsUnit}`}
                  </span>
                  <span className="mx-1 text-ink-muted">·</span>
                  <span className="text-ink-muted tabular-nums">
                    {fmtDigits(Math.round(b.effective_rsl_hours), language)}h
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* STICKY 8/4 DECISION STUDIO */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          {/* Mobile-first Quick Decision Bar (so primary actions never require scrolling 2 screens down) */}
          {(() => {
            const { sellBlocked: sellNowBlocked, storeBlocked, storeWins: bestIsStore, sellNet: sellNowNet } =
              strategyComparison;
            return (
              <div className="rounded-[18px] bg-surface p-4 shadow-sm ring-1 ring-inset ring-moss/30 lg:hidden">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-moss-dark">
                      {cropName(crop, language)} · {fmtDigits(effectiveQtyQ, language)} {t.quintalsUnit}
                    </div>
                    <div className="text-sm font-bold text-ink">
                      {selectedBuyer?.buyer_name ?? '—'} ·{' '}
                      <span className="sz-num text-moss-dark">
                        ₹{fmtDigits(sellNowNet.toLocaleString('en-IN'), language)} {t.netLabel}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={savingPlan || !selectedBuyer || sellNowBlocked || hasZeroAvailableBatch}
                    onClick={() => void handleProceed('sell_now')}
                    className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] px-3 text-xs font-bold transition-colors disabled:opacity-50 ${
                      !bestIsStore && !sellNowBlocked ? 'bg-moss text-surface' : 'border border-moss/50 bg-bg text-moss-dark'
                    }`}
                  >
                    <Icon name="truck" className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{language === 'mr' ? 'आता विका' : language === 'hi' ? 'अभी बेचें' : 'Sell Now'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingPlan || !selectedBuyer || storeBlocked || hasZeroAvailableBatch}
                    onClick={() => void handleProceed('store_then_sell')}
                    className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] px-3 text-xs font-bold transition-colors disabled:opacity-50 ${
                      bestIsStore && !storeBlocked ? 'bg-moss text-surface' : 'border border-border bg-bg text-ink'
                    }`}
                  >
                    <Icon name="warehouse" className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{language === 'mr' ? 'आधी साठवा' : language === 'hi' ? 'पहले स्टोर करें' : 'Store First'}</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {/* BUYER & MANDI WORKBENCH */}
          <section className="rounded-[18px] bg-surface p-4 shadow-xs ring-1 ring-inset ring-border/75 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-heading text-base font-bold tracking-tight text-ink sm:text-lg">
                {t.step2ChooseBuyerTitle.replace(/^[0-9२]+\.\s*/, '')}
              </h2>

              <Tabs
                variant="segmented"
                activeId={buyerSourceTab}
                onChange={(id) => setBuyerSourceTab(id as 'mandi' | 'buyer' | 'aggregator')}
                ariaLabel={t.step2ChooseBuyerTitle}
                items={[
                  { id: 'mandi', label: t.mandiTabLabel },
                  { id: 'buyer', label: t.directBuyerTabLabel },
                  { id: 'aggregator', label: t.aggregatorTabLabel },
                ]}
              />
            </div>

            {buyerSourceTab === 'aggregator' ? (
              <div className="mt-4 space-y-3">
                {quotes[0] && (
                  <div className="rounded-[10px] bg-wash px-3.5 py-2 text-xs text-ink">
                    {t.mandiModalContext} ({quotes[0].market}):{' '}
                    <strong className="text-moss-dark tabular-nums">
                      ₹{fmtDigits(quotes[0].modal_price_inr_q, language)} {t.perQuintal}
                    </strong>
                  </div>
                )}
                {listingNotice && (
                  <ToastBanner
                    tone="success"
                    message={listingNotice}
                    onDismiss={() => setListingNotice(null)}
                  />
                )}
                <div className="divide-y divide-border/70 rounded-[14px] border border-border/75 bg-bg/35">
                  {aggregators.map((agg) => {
                    const offer = agg.offer_inr_per_q[crop] ?? 0;
                    return (
                      <div
                        key={agg.aggregator_id}
                        className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <div className="text-sm font-bold text-ink">{agg.name}</div>
                          <div className="text-xs text-ink-muted">
                            {agg.village} · {fmtDigits(agg.distance_km, language)} km · {agg.phone}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-3 sm:justify-end">
                          <div className="text-right tabular-nums">
                            <span className="sz-num text-lg font-extrabold text-moss-dark">
                              ₹{fmtDigits(offer.toLocaleString('en-IN'), language)}
                            </span>
                            <span className="ml-1 text-xs text-ink-muted">{t.perQuintal}</span>
                          </div>
                          <button
                            type="button"
                            disabled={listingBusyId === agg.aggregator_id}
                            onClick={() => void handleSellToAggregator(agg)}
                            className="min-h-[40px] rounded-[10px] bg-moss px-4 text-xs font-bold text-surface hover:bg-moss-dark disabled:opacity-50"
                          >
                            {listingBusyId === agg.aggregator_id ? '...' : t.sellToAggregatorBtn}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : buyerSourceTab === 'mandi' ? (
              loadingQuotes ? (
                <div className="mt-4 rounded-[12px] bg-bg/60 p-6 text-center text-sm font-medium text-ink-muted">
                  {t.loadingRates}
                </div>
              ) : (
                <>
                  {marketFreshness?.is_stale && (
                    <div className="mt-3 rounded-[10px] border border-ochre/45 bg-ochre-tint/70 px-3.5 py-2 text-xs font-semibold text-ink">
                      {language === 'mr'
                        ? `संदर्भ बाजारभाव (${marketFreshness.latest_arrival_date || 'मागील दिनांक'}): हे तात्काळ लिलावाचे दर नाहीत.`
                        : language === 'hi'
                          ? `संदर्भ मंडी भाव (${marketFreshness.latest_arrival_date || 'पिछली तारीख'}): यह तुरंत नीलामी का पक्का भाव नहीं है।`
                          : `Stale Snapshot: Observed market quote date ${marketFreshness.latest_arrival_date || 'unverified'} — corridor reference, not live auction guaranteed price.`}
                    </div>
                  )}
                  <div className="mt-3 divide-y divide-border/70 overflow-hidden rounded-[14px] border border-border/75 bg-surface">
                    {quotes.map((q, idx) => {
                      const isBest = idx === 0;
                      const isSelected =
                        selectedBuyer?.buyer_type === 'mandi' && selectedBuyer.buyer_name === q.market;
                      const perKg = (q.modal_price_inr_q / 100).toFixed(2);
                      return (
                        <div
                          key={`${q.market}-${idx}`}
                          className={`flex flex-col gap-2.5 px-4 py-3 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                            isSelected ? 'bg-moss-tint/55' : 'hover:bg-bg/45'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-ink sm:text-base">{q.market}</span>
                              {isBest && (
                                <span className="rounded-full bg-ochre px-2 py-0.5 text-[10px] font-bold text-surface">
                                  {t.bestRateBadge}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-ink-muted">
                              {q.district}
                              {q.arrival_date ? ` · ${q.arrival_date}` : ''}
                              {q.is_stale ? ' (Snapshot)' : ''}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-4 sm:justify-end">
                            <div className="text-right tabular-nums">
                              <div className="sz-num text-lg font-extrabold text-moss-dark">
                                ₹{fmtDigits(Math.round(q.modal_price_inr_q).toLocaleString('en-IN'), language)}
                                <span className="ml-1 font-sans text-xs font-medium text-ink-muted">
                                  {t.perQuintal}
                                </span>
                              </div>
                              <div className="text-[11px] font-semibold text-soil">
                                ₹{fmtDigits(perKg, language)} {t.perKg}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBuyer({
                                  buyer_id: mapMandiMarketId(q.market),
                                  buyer_name: q.market,
                                  buyer_type: 'mandi',
                                  offer_inr_per_q: q.modal_price_inr_q,
                                  subtitle: q.district,
                                });
                              }}
                              className={`inline-flex min-h-[38px] min-w-[92px] items-center justify-center gap-1 rounded-[10px] px-3 text-xs font-bold transition-colors ${
                                isSelected
                                  ? 'bg-moss text-surface'
                                  : 'border border-border bg-bg text-ink hover:border-moss'
                              }`}
                            >
                              {isSelected && <Icon name="check" className="h-3.5 w-3.5" />}
                              <span>{isSelected ? t.selectedBtn : t.selectBtn}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['all', t.filterAllBuyers],
                      [2, t.filterLocalBuyers],
                      [3, t.filterFactories],
                      [4, t.filterFoodBanks],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={String(val)}
                      type="button"
                      onClick={() => setBuyerFilter(val)}
                      className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold transition-colors ${
                        buyerFilter === val
                          ? 'border-moss bg-moss text-surface'
                          : 'border-border/80 bg-bg text-ink-muted hover:text-ink'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {buyersForCrop.length === 0 ? (
                  <p className="rounded-[12px] bg-bg/60 p-4 text-center text-sm text-ink-muted">
                    {t.noBuyersForCrop}
                  </p>
                ) : (
                  <div className="divide-y divide-border/70 overflow-hidden rounded-[14px] border border-border/75 bg-surface">
                    {buyersForCrop.map((b) => {
                      const offerPrice = b.offer_inr_per_q[crop] ?? 0;
                      const isSelected =
                        selectedBuyer?.buyer_type === 'buyer' && selectedBuyer.buyer_id === b.buyer_id;
                      return (
                        <div
                          key={b.buyer_id}
                          className={`flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${
                            isSelected ? 'bg-moss-tint/55' : 'hover:bg-bg/45'
                          }`}
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-ink">{b.name}</span>
                              <span className="rounded-full bg-soil-tint px-2 py-0.5 text-[10px] font-semibold text-soil">
                                {buyerTypeLabel(b.tier)}
                              </span>
                            </div>
                            <p className="text-xs text-ink-muted">
                              {t.acceptsUpTo}: {fmtDigits(b.intake_capacity_q, language)} {t.quintalsUnit} · {b.contact}
                            </p>
                          </div>
                          <div className="flex items-center justify-between gap-4 sm:justify-end">
                            <div className="text-right tabular-nums">
                              <div className="sz-num text-lg font-extrabold text-moss-dark">
                                ₹{fmtDigits(offerPrice.toLocaleString('en-IN'), language)}
                                <span className="ml-1 font-sans text-xs font-medium text-ink-muted">
                                  {t.perQuintal}
                                </span>
                              </div>
                              <div className="text-[11px] font-semibold text-soil">
                                ₹{fmtDigits((offerPrice / 100).toFixed(2), language)} {t.perKg}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBuyer({
                                  buyer_id: b.buyer_id,
                                  buyer_name: b.name,
                                  buyer_type: 'buyer',
                                  offer_inr_per_q: offerPrice,
                                  subtitle: buyerTypeLabel(b.tier),
                                  contact: b.contact,
                                });
                              }}
                              className={`inline-flex min-h-[38px] min-w-[92px] items-center justify-center gap-1 rounded-[10px] px-3 text-xs font-bold transition-colors ${
                                isSelected
                                  ? 'bg-moss text-surface'
                                  : 'border border-border bg-bg text-ink hover:border-moss'
                              }`}
                            >
                              {isSelected && <Icon name="check" className="h-3.5 w-3.5" />}
                              <span>{isSelected ? t.selectedBtn : t.selectBtn}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* VISUAL STRATEGY COMPARISON BAR (Sell Now vs Store N days then sell) */}
          {strategyComparison.sellNowOpt && strategyComparison.storeSellOpt && (() => {
            const {
              estStorageCost,
              estTransportCost,
              sellNet,
              storeNet,
              diff,
              storeBlocked,
              storeWins,
              bestReason,
            } = strategyComparison;
            const maxVal = Math.max(1, sellNet, storeNet);

            return (
              <section className="rounded-[18px] bg-surface p-4 shadow-xs ring-1 ring-inset ring-border/75 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-heading text-base font-bold tracking-tight text-ink sm:text-lg">
                    {t.step3CompareTitle.replace(/^3\.\s*/, '')} ({fmtDigits(holdDays, language)}d)
                  </h2>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <span>{t.waitDaysLabel}:</span>
                      <select
                        value={holdDays}
                        onChange={(e) => setHoldDays(Number(e.target.value))}
                        className="min-h-[36px] rounded-[8px] border border-border bg-bg px-2.5 text-xs font-bold text-ink"
                      >
                        {[1, 2, 3, 4].map((d) => (
                          <option key={d} value={d}>
                            {fmtDigits(d, language)} {d === 1 ? t.dayUnit : t.daysUnit}
                          </option>
                        ))}
                      </select>
                    </label>
                    <span className="rounded-full bg-moss-tint px-2.5 py-1 sz-num text-xs font-bold text-moss-dark">
                      {diff >= 0 ? '+' : '-'}₹{fmtDigits(Math.abs(diff).toLocaleString('en-IN'), language)}
                    </span>
                  </div>
                </div>

                <div className="mt-4 space-y-3">
                  {/* Bar 1: Sell Now */}
                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="flex items-center gap-2 text-ink">
                        <span>{t.sellNowCol}</span>
                        {!storeWins && (
                          <span className="rounded-full bg-moss px-2 py-0.5 text-[10px] font-bold text-surface">
                            {t.bestBadge}
                          </span>
                        )}
                      </span>
                      <span className="sz-num text-sm font-extrabold text-moss-dark">
                        ₹{fmtDigits(sellNet.toLocaleString('en-IN'), language)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-bg">
                      <div
                        className={`h-full rounded-full transition-all ${!storeWins ? 'bg-moss' : 'bg-moss/45'}`}
                        style={{ width: `${Math.max(8, Math.round((sellNet / maxVal) * 100))}%` }}
                      />
                    </div>
                    <div className="mt-1 text-[11px] text-ink-muted tabular-nums">
                      {t.transportCostLabel}: ₹{fmtDigits(estTransportCost.toLocaleString('en-IN'), language)} · {t.storageCostLabel}: ₹{fmtDigits(0, language)}
                    </div>
                  </div>

                  {/* Bar 2: Store & Sell Later */}
                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="flex items-center gap-2 text-ink">
                        <span>{t.storeThenSellCol} ({fmtDigits(holdDays, language)}d)</span>
                        {storeWins && (
                          <span className="rounded-full bg-moss px-2 py-0.5 text-[10px] font-bold text-surface">
                            {t.bestBadge}
                          </span>
                        )}
                      </span>
                      <span className={`sz-num text-sm font-extrabold ${storeBlocked || storeNet <= 0 ? 'text-brick' : 'text-moss-dark'}`}>
                        ₹{fmtDigits(storeNet.toLocaleString('en-IN'), language)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-bg">
                      <div
                        className={`h-full rounded-full transition-all ${storeBlocked ? 'bg-brick/60' : storeWins ? 'bg-moss' : 'bg-moss/45'}`}
                        style={{ width: `${storeBlocked ? 10 : Math.max(8, Math.round((storeNet / maxVal) * 100))}%` }}
                      />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted tabular-nums">
                      <span>
                        {t.storageCostLabel}: ₹{fmtDigits(estStorageCost.toLocaleString('en-IN'), language)} · {t.transportCostLabel}: ₹{fmtDigits(estTransportCost.toLocaleString('en-IN'), language)}
                      </span>
                      {(storeBlocked || storeNet <= 0) && (
                        <span className="font-semibold text-brick">
                          {language === 'mr'
                            ? 'खराब होण्याचा धोका — आजच विक्री करा'
                            : language === 'hi'
                              ? 'खराब होने का जोखिम — आज ही बेचें'
                              : 'Too risky to hold — sell fresh today'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <p className="mt-3 text-xs text-ink-muted">{bestReason}</p>
              </section>
            );
          })()}

          {/* Price range and risk this week */}
          <MarketRiskCard crop={crop} />
        </div>

        {/* STICKY RIGHT RAIL: WATERFALL PLAN LEDGER & CONFIRM ACTIONS */}
        <aside className="lg:sticky lg:top-20 lg:col-span-4">
          {(() => {
            const {
              sellNowOpt,
              storeSellOpt,
              sellBlocked: sellNowBlocked,
              storeBlocked,
              storeWins: bestIsStore,
              sellNet: sellNowNet,
              storeNet,
              grossQuoteInr: gQuote,
              estTransportCost,
              estStorageCost,
            } = strategyComparison;

            return (
              <section className="rounded-[20px] bg-surface p-5 shadow-sm ring-1 ring-inset ring-moss/30">
                <div className="text-[11px] font-bold uppercase tracking-wider text-moss-dark">
                  {t.whatNextTitle}
                </div>
                <h3 className="mt-1 font-heading text-xl font-extrabold text-ink">
                  {cropName(crop, language)} · {fmtDigits(effectiveQtyQ, language)} {t.quintalsUnit}
                </h3>
                <div className="mt-1 text-xs text-ink-muted">
                  {selectedBuyer?.buyer_name ?? '—'} ·{' '}
                  <strong className="sz-num text-ink">
                    ₹{fmtDigits(Math.round(buyerRatePerQ).toLocaleString('en-IN'), language)} {t.perQuintal}
                  </strong>
                </div>

                {/* Transparent Gross -> Net Waterfall */}
                <dl className="mt-4 space-y-2 border-y border-border/70 py-3 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <dt className="text-ink-muted">
                      {language === 'mr' ? 'अंदाजे एकूण किंमत' : language === 'hi' ? 'अनुमानित कुल मूल्य' : 'Gross Quote'}
                    </dt>
                    <dd className="sz-num font-bold text-ink">
                      ₹{fmtDigits(gQuote.toLocaleString('en-IN'), language)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ink-muted">{t.transportCostLabel}</dt>
                    <dd className="sz-num text-ink-muted">
                      −₹{fmtDigits(estTransportCost.toLocaleString('en-IN'), language)}
                    </dd>
                  </div>
                  <div className="flex justify-between pt-1">
                    <dt className="font-bold text-ink">{t.sellNowCol} ({t.netLabel})</dt>
                    <dd className="sz-num text-lg font-extrabold text-moss-dark">
                      ₹{fmtDigits(sellNowNet.toLocaleString('en-IN'), language)}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-border/50 pt-2">
                    <dt className="text-ink-muted">
                      {t.storeThenSellCol} ({fmtDigits(holdDays, language)}d, −₹{fmtDigits(estStorageCost.toLocaleString('en-IN'), language)})
                    </dt>
                    <dd className={`sz-num font-bold ${storeBlocked ? 'text-brick' : 'text-ink'}`}>
                      ₹{fmtDigits(storeNet.toLocaleString('en-IN'), language)}
                    </dd>
                  </div>
                </dl>

                {hasZeroAvailableBatch && (
                  <ToastBanner
                    tone="danger"
                    className="mt-3"
                    message={
                      language === 'mr'
                        ? `${selectedBatch?.lot_id} वर ० ${t.quintalsUnit} शिल्लक आहे (इतर व्यवहारात आरक्षित).`
                        : language === 'hi'
                          ? `${selectedBatch?.lot_id} पर ० ${t.quintalsUnit} शेष है (अन्य प्रक्रिया में आरक्षित)।`
                          : `0 ${t.quintalsUnit} available on ${selectedBatch?.lot_id} — pick an open batch.`
                    }
                  />
                )}

                {saveError && <ErrorState variant="inline" message={saveError} className="mt-3" />}

                <div className="mt-4 space-y-2.5">
                  <button
                    type="button"
                    disabled={savingPlan || !selectedBuyer || sellNowBlocked || hasZeroAvailableBatch}
                    onClick={() => void handleProceed('sell_now')}
                    className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] px-4 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      !bestIsStore && !sellNowBlocked
                        ? 'bg-moss text-surface shadow-xs hover:bg-moss-dark'
                        : 'border border-moss/60 bg-bg text-moss-dark hover:bg-moss-tint'
                    }`}
                  >
                    <Icon name="truck" className="h-4 w-4" />
                    <span>{t.sellNowArrangeTransportBtn}</span>
                    {!bestIsStore && !sellNowBlocked && (
                      <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold">
                        {t.bestBadge}
                      </span>
                    )}
                  </button>
                  {sellNowBlocked && (
                    <p className="text-xs font-semibold text-brick">
                      {sellNowOpt?.reason_code || t.optionBlockedReason}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={savingPlan || !selectedBuyer || storeBlocked || hasZeroAvailableBatch}
                    onClick={() => void handleProceed('store_then_sell')}
                    className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] px-4 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      bestIsStore && !storeBlocked
                        ? 'bg-moss text-surface shadow-xs hover:bg-moss-dark'
                        : 'border border-border bg-bg text-ink hover:border-moss'
                    }`}
                  >
                    <Icon name="warehouse" className="h-4 w-4" />
                    <span>{t.storeFirstFindStorageBtn}</span>
                    {bestIsStore && !storeBlocked && (
                      <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold">
                        {t.bestBadge}
                      </span>
                    )}
                  </button>
                  {storeBlocked && (
                    <p className="text-xs font-semibold text-brick">
                      {storeSellOpt?.reason_code || t.optionBlockedReason}
                    </p>
                  )}
                </div>

                {/* Plain before-you-confirm trust & next-step reassurance */}
                <div className="mt-4 space-y-1.5 rounded-[12px] border border-border/75 bg-bg/65 p-3 text-xs text-ink">
                  <div className="flex items-center gap-1.5 font-bold text-moss-dark">
                    <Icon name="shield" className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {language === 'mr'
                        ? 'पुष्टी करण्यापूर्वी खात्री करा'
                        : language === 'hi'
                          ? 'पक्का करने से पहले जान लें'
                          : 'Before you confirm'}
                    </span>
                  </div>
                  <p className="leading-relaxed text-ink-muted">
                    {language === 'mr'
                      ? 'वर दाखवलेली रक्कम ट्रक आणि साठवणूक खर्च वजा केल्यानंतरची अंदाजे आहे. तुम्ही हो म्हणेपर्यंत काहीही बुक किंवा पाठवले जात नाही; पीक उचलण्यापूर्वी तुम्ही कधीही स्थिती पाहू किंवा रद्द करू शकता.'
                      : language === 'hi'
                        ? 'ऊपर दिखाया भाव ट्रक और स्टोरेज खर्च घटाने के बाद का अनुमान है। आपकी पुष्टि से पहले कुछ बुक या भेजा नहीं जाता; पिकअप से पहले आप स्थिति देख सकते हैं या रद्द कर सकते हैं।'
                        : 'Prices above are real net estimates after truck and storage costs. Nothing is booked or sent until you confirm, and you can track custody or cancel before pickup.'}
                  </p>
                </div>
              </section>
            );
          })()}
        </aside>
      </div>

      <MyActivity refreshKey={activityRefreshKey} collapsedByDefault />
    </div>
  );
};

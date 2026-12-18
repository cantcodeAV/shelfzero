import React, { useEffect, useMemo, useState } from 'react';
import { MyActivity } from './MyActivity';
import { MarketRiskCard } from '../ml/MarketRiskCard';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { Breadcrumbs, CropVisual, ErrorState, MetricStrip, PageHeader, Tabs, ToastBanner } from '../ui';
import { Icon } from '../ui/Icon';
import { useFarmerActions, useLotDecisions, useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { AggregatorInfo, CropType, DecisionOption, InventoryLotRecord } from '../../types/shelfzero';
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

  useEffect(() => {
    shelfZeroApi
      .listInventoryLots()
      .then((list) => {
        const m: Record<string, InventoryLotRecord> = {};
        for (const r of list) m[r.lot_id] = r;
        setInvLotsMap(m);
      })
      .catch(() => undefined);
  }, [lots, activityRefreshKey]);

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

  const recommendedOpt: DecisionOption | null = useMemo(() => {
    const opts = report?.options ?? [];
    return opts.find((o) => o.recommended && !o.blocked) ?? opts.find((o) => !o.blocked) ?? null;
  }, [report?.options]);

  const buyersForCrop = useMemo(() => {
    return secondaryBuyers.filter((b) => {
      const acceptsCrop = b.accepted_crops.includes(crop);
      const matchesTier = buyerFilter === 'all' || b.tier === buyerFilter;
      return acceptsCrop && matchesTier;
    });
  }, [secondaryBuyers, crop, buyerFilter]);

  const buyerRatePerQ = selectedBuyer?.offer_inr_per_q ?? quotes[0]?.modal_price_inr_q ?? 1800;
  const baseModalRateQ = quotes[0]?.modal_price_inr_q ?? buyerRatePerQ;
  const buyerDeltaInr = Math.round((buyerRatePerQ - baseModalRateQ) * effectiveQtyQ);
  const estimatedNetInr = Math.max(
    0,
    Math.round((buyerRatePerQ - 200) * effectiveQtyQ),
  );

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
    const estTransportCost = Math.round(200 * effectiveQtyQ);

    const sellNet = sellNowOpt
      ? Math.max(0, Math.round(sellNowOpt.net_value_median_inr + buyerDeltaInr))
      : estimatedNetInr;
    const storeNet = storeSellOpt
      ? Math.max(0, Math.round(storeSellOpt.net_value_median_inr + buyerDeltaInr))
      : Math.max(0, estimatedNetInr - estStorageCost);
    const diff = storeNet - sellNet;
    const sellBlocked = Boolean(sellNowOpt?.blocked);
    const storeBlocked = Boolean(storeSellOpt?.blocked);
    const storeWins =
      !storeBlocked &&
      (recommendedOpt?.action === 'STORE_THEN_SELL' || diff > 0);
    const buyerLabel = selectedBuyer?.buyer_name || (language === 'mr' ? 'निवडलेला बाजार' : language === 'hi' ? 'चयनित बाजार' : 'selected buyer');
    const summaryText =
      language === 'mr'
        ? `${buyerLabel} साठी तात्काळ विक्रीचा अंदाजे निव्वळ परतावा ₹${sellNet.toLocaleString('en-IN')} आहे; ${holdDays} दिवस साठवणूक केल्यास अंदाजे ₹${storeNet.toLocaleString('en-IN')} मिळू शकतात (मॉडेल अंदाज).`
        : language === 'hi'
          ? `${buyerLabel} पर तुरंत बेचने से अनुमानित शुद्ध आय ₹${sellNet.toLocaleString('en-IN')} है; ${holdDays} दिन भंडारण के बाद अनुमानित ₹${storeNet.toLocaleString('en-IN')} (मॉडल अनुमान).`
          : `At ${buyerLabel}, modeled Sell Now net is ₹${sellNet.toLocaleString('en-IN')} vs ₹${storeNet.toLocaleString('en-IN')} after ${holdDays}d cool storage (modeled comparison, not guaranteed auction price).`;

    return {
      sellNowOpt,
      storeSellOpt,
      estStorageCost,
      estTransportCost,
      sellNet,
      storeNet,
      diff,
      sellBlocked,
      storeBlocked,
      storeWins,
      bestReason: summaryText,
    };
  }, [report, holdDays, effectiveQtyQ, buyerDeltaInr, estimatedNetInr, recommendedOpt, selectedBuyer, language]);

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
    <div data-no-translate="true" className="mx-auto w-full max-w-[1160px] space-y-6 p-4 sm:p-6">
      <Breadcrumbs items={[{ label: t.navHome, to: '/farmer' }, { label: t.sellBuyTitle }]} />

      {/* Header */}
      <PageHeader
        eyebrow={language === 'mr' ? 'विक्री आणि भाव' : language === 'hi' ? 'बिक्री और मंडी भाव' : 'Market & Sales'}
        title={t.sellBuyTitle}
        subtitle={t.sellBuySubtitle}
        action={
          <button
            type="button"
            onClick={handleReadSummary}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] border border-border bg-surface px-4 py-2 text-sm font-semibold text-ink shadow-xs transition-colors hover:border-moss hover:bg-moss-tint/40"
          >
            <Icon name="speaker" className="h-4 w-4 text-moss" />
            <span>{t.readAloud}</span>
          </button>
        }
      />

      {/* STEP 1: SELECT HARVEST BATCH OR CROP */}
      <section className="rounded-[16px] border border-border/75 bg-surface p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-heading text-lg font-bold tracking-tight text-ink sm:text-xl">
            {language === 'mr'
              ? '१. तुमचे पीक किंवा बॅच निवडा'
              : language === 'hi'
                ? '१. अपनी फसल या बैच चुनें'
                : '1. Select Your Harvest Crop or Batch'}
          </h2>
          {myBatches.length > 0 && (
            <span className="text-xs font-medium text-ink-muted">
              {myBatches.length} {language === 'mr' ? 'बॅचेस उपलब्ध' : language === 'hi' ? 'बैच उपलब्ध' : 'batches ready'}
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:max-w-xl sm:grid-cols-3">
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
                className={`flex min-h-[56px] items-center gap-3 rounded-[12px] border px-3 py-2 text-left transition-all ${
                  active
                    ? 'border-moss bg-moss-tint/70 shadow-xs ring-1 ring-moss/30'
                    : 'border-border/80 bg-bg/70 hover:border-moss/50 hover:bg-surface'
                }`}
              >
                <CropVisual crop={c} size="sm" className="shrink-0" />
                <span className={`text-sm font-bold ${active ? 'text-moss-dark' : 'text-ink'}`}>
                  {cropName(c, language)}
                </span>
              </button>
            );
          })}
        </div>

        {myBatches.length > 0 && (
          <div className="mt-4 border-t border-border/60 pt-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {language === 'mr' ? 'तुमच्या नोंदवलेल्या बॅचेस' : language === 'hi' ? 'आपके दर्ज बैच' : 'Your Logged Batches'}
            </div>
            <div className="flex flex-wrap gap-2">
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
                    className={`min-h-[44px] rounded-[10px] border px-3.5 py-2 text-left text-sm transition-colors ${
                      selectedLotId === b.lot_id
                        ? 'border-moss bg-moss-tint font-semibold text-moss-dark'
                        : 'border-border/80 bg-bg/60 text-ink hover:border-moss/60'
                    }`}
                  >
                    <span className="font-bold">{cropName(b.crop, language)}</span>
                    <span className="mx-1.5 text-ink-muted">·</span>
                    <span className={`tabular-nums ${isZero ? 'text-brick font-semibold' : ''}`}>
                      {invRec && availQ !== b.quantity_q
                        ? `${fmtDigits(availQ, language)}/${fmtDigits(b.quantity_q, language)} ${t.quintalsUnit}`
                        : `${fmtDigits(b.quantity_q, language)} ${t.quintalsUnit}`}
                    </span>
                    <span className="mx-1.5 text-ink-muted">·</span>
                    <span className="text-xs text-ink-muted tabular-nums">
                      {fmtDigits(Math.round(b.effective_rsl_hours), language)}h fresh
                    </span>
                  </button>
                );
              })}
            </div>
            {selectedBatch && selectedInv && (
              <MetricStrip
                className="mt-3"
                columns={4}
                items={[
                  {
                    label: language === 'mr' ? 'एकूण काढणी' : language === 'hi' ? 'कुल कटाई' : 'Harvested',
                    value: `${fmtDigits(selectedInv.harvested_qty_q, language)} ${t.quintalsUnit}`,
                  },
                  {
                    label: language === 'mr' ? 'विक्रीसाठी उपलब्ध' : language === 'hi' ? 'बिक्री हेतु उपलब्ध' : 'Available Open',
                    value: `${fmtDigits(selectedInv.available_qty_q, language)} ${t.quintalsUnit}`,
                    tone: selectedInv.available_qty_q > 0 ? 'moss' : 'brick',
                  },
                  {
                    label: language === 'mr' ? 'राखीव / एकत्रित' : language === 'hi' ? 'आरक्षित / समूहित' : 'Reserved / Pooled',
                    value: `${fmtDigits((selectedInv.reserved_qty_q + selectedInv.allocated_qty_q).toFixed(1), language)} ${t.quintalsUnit}`,
                  },
                  {
                    label: language === 'mr' ? 'पाठवलेले / विकलेले' : language === 'hi' ? 'भेजा / बेचा गया' : 'Dispatched / Sold',
                    value: `${fmtDigits((selectedInv.dispatched_qty_q + selectedInv.sold_qty_q).toFixed(1), language)} ${t.quintalsUnit}`,
                  },
                ]}
              />
            )}
          </div>
        )}
      </section>

      {/* Price range and risk this week (market-r2-v2) */}
      <MarketRiskCard crop={crop} />

      {/* STEP 2: SELECT BUYER OR MANDI */}
      <section className="rounded-[16px] border border-border/75 bg-surface p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-lg font-bold tracking-tight text-ink sm:text-xl">
            {t.step2ChooseBuyerTitle}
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
              <div className="rounded-[10px] border border-border/70 bg-bg/70 px-4 py-2.5 text-sm text-ink">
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
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {aggregators.map((agg) => {
                const offer = agg.offer_inr_per_q[crop] ?? 0;
                return (
                  <div
                    key={agg.aggregator_id}
                    className="flex flex-col justify-between rounded-[14px] border border-border/80 bg-bg/50 p-4 transition-all hover:border-moss/50 hover:bg-surface"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-ink">{agg.name}</h3>
                        <p className="text-xs text-ink-muted">
                          {agg.village} · {fmtDigits(agg.distance_km, language)} km
                        </p>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="text-xl font-extrabold text-moss-dark">
                          ₹{fmtDigits(offer, language)}
                        </div>
                        <div className="text-xs text-ink-muted">{t.perQuintal}</div>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={listingBusyId === agg.aggregator_id}
                        onClick={() => void handleSellToAggregator(agg)}
                        className="min-h-[44px] flex-1 rounded-[10px] bg-moss px-4 text-sm font-semibold text-surface transition-colors hover:bg-moss-dark disabled:opacity-50"
                      >
                        {listingBusyId === agg.aggregator_id ? '...' : t.sellToAggregatorBtn}
                      </button>
                      <a
                        href={`tel:${agg.phone.replace(/[^+\d]/g, '')}`}
                        className="inline-flex min-h-[44px] items-center rounded-[10px] border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:border-moss"
                      >
                        {agg.phone}
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : buyerSourceTab === 'mandi' ? (
          loadingQuotes ? (
            <div className="mt-4 rounded-[12px] border border-border/70 bg-bg/60 p-6 text-center text-sm font-medium text-ink-muted">
              {t.loadingRates}
            </div>
          ) : (
            <>
              {marketFreshness?.is_stale && (
                <div className="mt-3 rounded-sm border border-ochre/45 bg-ochre-tint px-3.5 py-2.5 text-xs font-semibold text-ink">
                  {language === 'mr'
                    ? `संदर्भ बाजारभाव (${marketFreshness.latest_arrival_date || 'मागील दिनांक'}): हे तात्काळ लिलावाचे दर नाहीत.`
                    : language === 'hi'
                      ? `संदर्भ मंडी भाव (${marketFreshness.latest_arrival_date || 'पिछली तारीख'}): यह तुरंत नीलामी का पक्का भाव नहीं है।`
                      : `Stale Snapshot: Observed market quote date ${marketFreshness.latest_arrival_date || 'unverified'} — use for corridor reference, not live auction guaranteed price.`}
                </div>
              )}
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {quotes.map((q, idx) => {
                const isBest = idx === 0;
                const isSelected =
                  selectedBuyer?.buyer_type === 'mandi' && selectedBuyer.buyer_name === q.market;
                const perKg = (q.modal_price_inr_q / 100).toFixed(2);
                return (
                  <div
                    key={`${q.market}-${idx}`}
                    className={`flex flex-col justify-between rounded-[14px] border p-4 transition-all ${
                      isSelected
                        ? 'border-moss bg-moss-tint/60 shadow-xs ring-1 ring-moss/30'
                        : 'border-border/80 bg-bg/50 hover:border-moss/50 hover:bg-surface'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-base font-bold text-ink">{q.market}</div>
                          <div className="text-xs text-ink-muted">
                            {q.district}
                            {q.arrival_date ? ` · ${q.arrival_date}` : ''}
                            {q.is_stale ? ' (Snapshot)' : ''}
                          </div>
                        </div>
                        {isBest && (
                          <span className="shrink-0 rounded-[8px] bg-ochre px-2.5 py-0.5 text-[11px] font-bold text-surface">
                            {t.bestRateBadge}
                          </span>
                        )}
                      </div>

                      <div className="mt-3 tabular-nums">
                        <span className="text-2xl font-extrabold text-moss-dark">
                          ₹{fmtDigits(Math.round(q.modal_price_inr_q).toLocaleString('en-IN'), language)}
                        </span>
                        <span className="ml-1 text-xs font-medium text-ink-muted">
                          {t.perQuintal}
                        </span>
                        <div className="text-xs font-semibold text-soil">
                          ₹{fmtDigits(perKg, language)} {t.perKg}
                        </div>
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
                      className={`mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[10px] text-sm font-semibold transition-colors ${
                        isSelected
                          ? 'bg-moss text-surface'
                          : 'border border-border bg-surface text-ink hover:border-moss'
                      }`}
                    >
                      {isSelected && <Icon name="check" className="h-4 w-4" />}
                      <span>{isSelected ? t.selectedBtn : t.selectBtn}</span>
                    </button>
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
                  className={`min-h-[36px] rounded-[8px] border px-3 text-xs font-semibold transition-colors ${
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
              <p className="rounded-[12px] border border-border/70 bg-bg/60 p-4 text-center text-sm text-ink-muted">
                {t.noBuyersForCrop}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {buyersForCrop.map((b) => {
                  const offerPrice = b.offer_inr_per_q[crop] ?? 0;
                  const isSelected =
                    selectedBuyer?.buyer_type === 'buyer' && selectedBuyer.buyer_id === b.buyer_id;
                  return (
                    <div
                      key={b.buyer_id}
                      className={`rounded-[14px] border p-4 transition-all ${
                        isSelected
                          ? 'border-moss bg-moss-tint/60 shadow-xs ring-1 ring-moss/30'
                          : 'border-border/80 bg-bg/50 hover:border-moss/50 hover:bg-surface'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <span className="inline-flex rounded-[6px] bg-soil-tint px-2 py-0.5 text-[11px] font-semibold text-soil">
                            {buyerTypeLabel(b.tier)}
                          </span>
                          <h3 className="mt-1.5 text-base font-bold text-ink">{b.name}</h3>
                          <p className="text-xs text-ink-muted">
                            {t.acceptsUpTo}: {fmtDigits(b.intake_capacity_q, language)} {t.quintalsUnit}
                          </p>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="text-xl font-extrabold text-moss-dark">
                            ₹{fmtDigits(offerPrice, language)}
                            <span className="ml-1 text-xs font-medium text-ink-muted">
                              {t.perQuintal}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-soil">
                            ₹{fmtDigits((offerPrice / 100).toFixed(2), language)} {t.perKg}
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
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
                          className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[10px] text-sm font-semibold transition-colors ${
                            isSelected
                              ? 'bg-moss text-surface'
                              : 'border border-border bg-surface text-ink hover:border-moss'
                          }`}
                        >
                          {isSelected && <Icon name="check" className="h-4 w-4" />}
                          <span>{isSelected ? t.selectedBtn : t.selectBtn}</span>
                        </button>
                        <a
                          href={`tel:${b.contact}`}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-[10px] border border-border bg-surface px-3.5 text-xs font-semibold text-ink hover:border-moss"
                        >
                          <span>Call</span>
                          <span>{b.contact}</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* SIDE-BY-SIDE COMPARE: Sell now vs Store N days then sell */}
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

        return (
          <section className="rounded-[16px] border border-border/75 bg-surface p-5 shadow-xs sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-lg font-bold tracking-tight text-ink sm:text-xl">
                {t.step3CompareTitle} ({fmtDigits(holdDays, language)}d)
              </h2>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <span>{t.waitDaysLabel}:</span>
                  <select
                    value={holdDays}
                    onChange={(e) => setHoldDays(Number(e.target.value))}
                    className="min-h-[40px] rounded-[10px] border border-border bg-bg px-3 text-sm font-semibold text-ink"
                  >
                    {[1, 2, 3, 4].map((d) => (
                      <option key={d} value={d}>
                        {fmtDigits(d, language)} {d === 1 ? t.dayUnit : t.daysUnit}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="rounded-[8px] bg-moss-tint px-3 py-1.5 text-xs font-bold text-moss-dark tabular-nums">
                  {t.differenceLabel}: {diff >= 0 ? '+' : '-'}₹
                  {fmtDigits(Math.abs(diff).toLocaleString('en-IN'), language)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div
                className={`rounded-[14px] border p-4 ${
                  !storeWins ? 'border-moss bg-moss-tint/50 ring-1 ring-moss/25' : 'border-border/80 bg-bg/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-heading text-base font-bold text-ink">{t.sellNowCol}</span>
                  {!storeWins && (
                    <span className="rounded-[6px] bg-moss px-2.5 py-0.5 text-xs font-bold text-surface">
                      {t.bestBadge}
                    </span>
                  )}
                </div>
                <div className="mt-3 space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t.netLabel}:</span>
                    <strong className="text-moss-dark tabular-nums">
                      ₹{fmtDigits(sellNet.toLocaleString('en-IN'), language)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t.storageCostLabel}:</span>
                    <span className="tabular-nums">₹{fmtDigits(0, language)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t.transportCostLabel}:</span>
                    <span className="tabular-nums">₹{fmtDigits(estTransportCost.toLocaleString('en-IN'), language)}</span>
                  </div>
                </div>
              </div>

              <div
                className={`rounded-[14px] border p-4 ${
                  storeWins ? 'border-moss bg-moss-tint/50 ring-1 ring-moss/25' : 'border-border/80 bg-bg/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-heading text-base font-bold text-ink">
                    {t.storeThenSellCol} ({fmtDigits(holdDays, language)}d)
                  </span>
                  {storeWins && (
                    <span className="rounded-[6px] bg-moss px-2.5 py-0.5 text-xs font-bold text-surface">
                      {t.bestBadge}
                    </span>
                  )}
                </div>
                <div className="mt-3 space-y-1.5 text-sm">
                    <div className="flex justify-between">
                    <span className="text-ink-muted">{t.netLabel}:</span>
                    <strong className={`tabular-nums ${storeBlocked || storeNet <= 0 ? 'text-brick' : 'text-moss-dark'}`}>
                      ₹{fmtDigits(storeNet.toLocaleString('en-IN'), language)}
                    </strong>
                  </div>
                  {(storeBlocked || storeNet <= 0) && (
                    <div className="rounded-[8px] bg-brick-tint/70 px-2.5 py-1 text-[11px] font-semibold text-brick">
                      {language === 'mr'
                        ? 'खराब होण्याचा जास्त धोका — आजच विक्री करा'
                        : language === 'hi'
                          ? 'खराब होने का अधिक जोखिम — आज ही बेचें'
                          : 'Too risky to hold — sell fresh today'}
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t.storageCostLabel}:</span>
                    <span className="tabular-nums">₹{fmtDigits(estStorageCost.toLocaleString('en-IN'), language)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t.transportCostLabel}:</span>
                    <span className="tabular-nums">₹{fmtDigits(estTransportCost.toLocaleString('en-IN'), language)}</span>
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-3 text-sm text-ink-muted">{bestReason}</p>
          </section>
        );
      })()}

      {/* WHAT NEXT? REDIRECT FLOW */}
      {(() => {
        const {
          sellNowOpt,
          storeSellOpt,
          sellBlocked: sellNowBlocked,
          storeBlocked,
          storeWins: bestIsStore,
          sellNet: sellNowNet,
          storeNet,
        } = strategyComparison;

        return (
          <section className="rounded-[16px] border border-moss/40 bg-surface p-5 shadow-sm sm:p-6">
            <h2 className="font-heading text-xl font-bold tracking-tight text-ink">
              {t.whatNextTitle}
            </h2>

            <div className="mt-4 grid grid-cols-2 divide-y divide-border/60 rounded-[12px] border border-border/75 bg-bg/50 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="p-3.5">
                <div className="text-xs font-medium text-ink-muted">{t.colCrop}</div>
                <div className="mt-1 text-base font-bold text-ink">
                  {cropName(crop, language)} • {fmtDigits(effectiveQtyQ, language)} {t.quintalsUnit}
                </div>
              </div>

              <div className="p-3.5">
                <div className="text-xs font-medium text-ink-muted">{t.selectedBuyerLabel}</div>
                <div className="mt-1 truncate text-base font-bold text-ink">
                  {selectedBuyer?.buyer_name ?? '—'}
                </div>
                <div className="text-xs font-semibold text-moss tabular-nums">
                  {t.quotedPriceLabel}: ₹{fmtDigits(Math.round(buyerRatePerQ), language)} {t.perQuintal}
                </div>
              </div>

              <div className="p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-ink-muted">
                  <span>{t.sellNowCol}</span>
                  {!bestIsStore && !sellNowBlocked && (
                    <span className="rounded-[6px] bg-moss px-2 py-0.5 text-[10px] font-bold text-surface">
                      {t.bestBadge}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-xl font-extrabold text-moss-dark tabular-nums">
                  ₹{fmtDigits(sellNowNet.toLocaleString('en-IN'), language)}
                </div>
              </div>

              <div className="p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-ink-muted">
                  <span>
                    {t.storeThenSellCol} ({fmtDigits(holdDays, language)}d)
                  </span>
                  {bestIsStore && !storeBlocked && (
                    <span className="rounded-[6px] bg-moss px-2 py-0.5 text-[10px] font-bold text-surface">
                      {t.bestBadge}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-xl font-extrabold text-moss-dark tabular-nums">
                  ₹{fmtDigits(storeNet.toLocaleString('en-IN'), language)}
                </div>
              </div>
            </div>

            {hasZeroAvailableBatch && (
              <ToastBanner
                tone="danger"
                className="mt-3"
                message={
                  language === 'mr'
                    ? `${selectedBatch?.lot_id} वर ० ${t.quintalsUnit} शिल्लक आहे (इतर व्यवहारात आरक्षित). नवीन नियोजनासाठी दुसरी उपलब्ध बॅच निवडा.`
                    : language === 'hi'
                      ? `${selectedBatch?.lot_id} पर ० ${t.quintalsUnit} शेष है (अन्य प्रक्रिया में आरक्षित)। नई योजना के लिए दूसरी उपलब्ध बैच चुनें।`
                      : `0 ${t.quintalsUnit} available on ${selectedBatch?.lot_id} (reserved/allocated in another workflow). Pick an unallocated batch to confirm a new sale or storage plan.`
                }
              />
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-soil-tint/50 px-3.5 py-2.5 text-xs text-ink-muted tabular-nums">
              <span>
                {language === 'mr' ? 'अंदाजे एकूण किंमत' : language === 'hi' ? 'अनुमानित कुल मूल्य' : 'Gross Quote'}:{' '}
                <strong className="text-ink">
                  ₹{fmtDigits(Math.round(buyerRatePerQ * effectiveQtyQ).toLocaleString('en-IN'), language)}
                </strong>{' '}
                (₹{fmtDigits(Math.round(buyerRatePerQ), language)} × {fmtDigits(effectiveQtyQ, language)} {t.quintalsUnit})
              </span>
              <span>
                {t.transportCostLabel}:{' '}
                <strong className="text-ink">
                  -₹{fmtDigits(strategyComparison.estTransportCost.toLocaleString('en-IN'), language)}
                </strong>
                {' · '}
                {t.storageCostLabel} ({fmtDigits(holdDays, language)}d):{' '}
                <strong className="text-ink">
                  -₹{fmtDigits(strategyComparison.estStorageCost.toLocaleString('en-IN'), language)}
                </strong>
              </span>
            </div>

            {saveError && <ErrorState variant="inline" message={saveError} className="mt-3" />}

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <button
                  type="button"
                  disabled={savingPlan || !selectedBuyer || sellNowBlocked || hasZeroAvailableBatch}
                  onClick={() => void handleProceed('sell_now')}
                  className={`flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[10px] px-5 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:text-base ${
                    !bestIsStore && !sellNowBlocked
                      ? 'bg-moss text-surface shadow-xs hover:bg-moss-dark'
                      : 'border border-moss/60 bg-surface text-moss-dark hover:bg-moss-tint'
                  }`}
                >
                  <Icon name="truck" className="h-5 w-5" />
                  <span>{t.sellNowArrangeTransportBtn}</span>
                  {!bestIsStore && !sellNowBlocked && (
                    <span className="rounded-[6px] bg-surface/95 px-2 py-0.5 text-xs font-bold text-moss-dark">
                      {t.bestBadge}
                    </span>
                  )}
                </button>
                {sellNowBlocked && (
                  <p className="mt-1.5 text-xs font-semibold text-brick">
                    {sellNowOpt?.reason_code || t.optionBlockedReason}
                  </p>
                )}
              </div>

              <div>
                <button
                  type="button"
                  disabled={savingPlan || !selectedBuyer || storeBlocked || hasZeroAvailableBatch}
                  onClick={() => void handleProceed('store_then_sell')}
                  className={`flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[10px] px-5 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:text-base ${
                    bestIsStore && !storeBlocked
                      ? 'bg-moss text-surface shadow-xs hover:bg-moss-dark'
                      : 'border border-moss/60 bg-surface text-moss-dark hover:bg-moss-tint'
                  }`}
                >
                  <Icon name="warehouse" className="h-5 w-5" />
                  <span>{t.storeFirstFindStorageBtn}</span>
                  {bestIsStore && !storeBlocked && (
                    <span className="rounded-[6px] bg-surface/95 px-2 py-0.5 text-xs font-bold text-moss-dark">
                      {t.bestBadge}
                    </span>
                  )}
                </button>
                {storeBlocked && (
                  <p className="mt-1.5 text-xs font-semibold text-brick">
                    {storeSellOpt?.reason_code || t.optionBlockedReason}
                  </p>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      <MyActivity refreshKey={activityRefreshKey} collapsedByDefault />
    </div>
  );
};

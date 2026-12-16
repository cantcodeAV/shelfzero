import React, { useEffect, useMemo, useState } from 'react';
import { MyActivity } from './MyActivity';
import { MarketRiskCard } from '../ml/MarketRiskCard';
import { useNavigate } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { Icon } from '../ui/Icon';
import { useFarmerActions, useLotDecisions, useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { AggregatorInfo, CropType, DecisionOption } from '../../types/shelfzero';
import { cropName, FARMER_T, fmtDigits } from '../../utils/farmerTranslations';

interface CorridorQuote {
  market: string;
  district: string;
  min_price_inr_q: number;
  max_price_inr_q: number;
  modal_price_inr_q: number;
  arrival_date: string;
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
  const t = FARMER_T[language];

  const myBatches = useMemo(
    () => lots.filter((l) => l.is_real_batch && (!activeFarmerId || l.farmer_id === activeFarmerId)),
    [lots, activeFarmerId],
  );

  const [crop, setCrop] = useState<CropType>(() => myBatches[0]?.crop ?? 'tomato');
  const [selectedLotId, setSelectedLotId] = useState<string>(() => myBatches[0]?.lot_id ?? '');
  const [customQtyQ] = useState<number>(6);
  const [holdDays, setHoldDays] = useState<number>(2);

  // Interactive selections made by the farmer
  const [buyerSourceTab, setBuyerSourceTab] = useState<'mandi' | 'buyer' | 'aggregator'>('mandi');
  const [buyerFilter, setBuyerFilter] = useState<'all' | 2 | 3 | 4>('all');
  const [selectedBuyer, setSelectedBuyer] = useState<SelectedBuyerChoice | null>(null);

  const [aggregators, setAggregators] = useState<AggregatorInfo[]>([]);
  const [listingBusyId, setListingBusyId] = useState<string | null>(null);
  const [listingNotice, setListingNotice] = useState<string | null>(null);
  const [activityRefreshKey, setActivityRefreshKey] = useState<number>(0);

  const [quotes, setQuotes] = useState<CorridorQuote[]>([]);
  const [loadingQuotes, setLoadingQuotes] = useState<boolean>(true);
  const [savingPlan, setSavingPlan] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const selectedBatch = useMemo(
    () => myBatches.find((b) => b.lot_id === selectedLotId) ?? null,
    [myBatches, selectedLotId],
  );
  const effectiveQtyQ = selectedBatch ? selectedBatch.quantity_q : customQtyQ;

  useEffect(() => {
    if (!myBatches.some((b) => b.lot_id === selectedLotId)) {
      const matchCrop = myBatches.find((b) => b.crop === crop);
      const next = matchCrop ?? myBatches[0] ?? null;
      setSelectedLotId(next?.lot_id ?? '');
      if (next) {
        setCrop(next.crop);
      }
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
  const estimatedNetInr = Math.max(
    0,
    Math.round((buyerRatePerQ - 200) * effectiveQtyQ),
  );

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
        hold_days: intent === 'store_then_sell' ? holdDays : 0,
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
    <div data-no-translate="true" className="mx-auto w-full max-w-[1200px] space-y-5 p-4 sm:p-6">
      {/* Header */}
      <section className="rounded-[18px] border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-bold text-[#1E4D2B] sm:text-3xl">
              {t.sellBuyTitle}
            </h1>
            <p className="mt-1 text-sm text-ink-muted sm:text-base">{t.sellBuySubtitle}</p>
          </div>
          <button
            type="button"
            onClick={handleReadSummary}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-bg px-4 py-2 text-sm font-bold text-ink hover:border-[#2D6A3E] hover:bg-moss-tint/50"
          >
            <Icon name="speaker" className="h-4 w-4 text-[#2D6A3E]" />
            <span>{t.readAloud}</span>
          </button>
        </div>
      </section>

      {/* Price range and risk this week (market-r2-v2) */}
      <MarketRiskCard crop={crop} />

      {/* STEP 2: SELECT BUYER OR MANDI */}
      <section className="rounded-[18px] border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-lg font-bold text-[#1E4D2B] sm:text-xl">
            {t.step2ChooseBuyerTitle}
          </h2>

          <div className="flex flex-wrap rounded-full border border-border bg-bg p-1">
            <button
              type="button"
              onClick={() => setBuyerSourceTab('mandi')}
              className={`min-h-[44px] rounded-full px-4 text-sm font-bold ${
                buyerSourceTab === 'mandi'
                  ? 'bg-[#2D6A3E] text-surface'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.mandiTabLabel}
            </button>
            <button
              type="button"
              onClick={() => setBuyerSourceTab('buyer')}
              className={`min-h-[44px] rounded-full px-4 text-sm font-bold ${
                buyerSourceTab === 'buyer'
                  ? 'bg-[#2D6A3E] text-surface'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.directBuyerTabLabel}
            </button>
            <button
              type="button"
              onClick={() => setBuyerSourceTab('aggregator')}
              className={`min-h-[44px] rounded-full px-4 text-sm font-bold ${
                buyerSourceTab === 'aggregator'
                  ? 'bg-[#2D6A3E] text-surface'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.aggregatorTabLabel}
            </button>
          </div>
        </div>

        {buyerSourceTab === 'aggregator' ? (
          <div className="mt-4 space-y-3">
            {quotes[0] && (
              <div className="rounded-[12px] border border-border bg-bg px-4 py-2.5 text-sm text-ink">
                {t.mandiModalContext} ({quotes[0].market}):{' '}
                <strong className="text-[#1E4D2B]">
                  ₹{fmtDigits(quotes[0].modal_price_inr_q, language)} {t.perQuintal}
                </strong>
              </div>
            )}
            {listingNotice && (
              <div className="rounded-[12px] border border-[#2D6A3E] bg-moss-tint px-4 py-2.5 text-sm font-bold text-[#1E4D2B]">
                {listingNotice}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {aggregators.map((agg) => {
                const offer = agg.offer_inr_per_q[crop] ?? 0;
                return (
                  <div
                    key={agg.aggregator_id}
                    className="flex flex-col justify-between rounded-[14px] border border-border bg-bg p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-ink">{agg.name}</h3>
                        <p className="text-xs text-ink-muted">
                          {agg.village} · {fmtDigits(agg.distance_km, language)} km
                        </p>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="text-xl font-extrabold text-[#1E4D2B]">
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
                        className="min-h-[44px] flex-1 rounded-full bg-[#2D6A3E] px-4 text-sm font-bold text-surface hover:bg-[#1E4D2B] disabled:opacity-50"
                      >
                        {listingBusyId === agg.aggregator_id ? '...' : t.sellToAggregatorBtn}
                      </button>
                      <a
                        href={`tel:${agg.phone.replace(/[^+\d]/g, '')}`}
                        className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-surface px-3.5 text-xs font-bold text-ink hover:border-[#2D6A3E]"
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
            <div className="mt-4 rounded-[14px] border border-border bg-bg p-6 text-center text-sm font-semibold text-ink-muted">
              {t.loadingRates}
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {quotes.map((q, idx) => {
                const isBest = idx === 0;
                const isSelected =
                  selectedBuyer?.buyer_type === 'mandi' && selectedBuyer.buyer_name === q.market;
                const perKg = (q.modal_price_inr_q / 100).toFixed(2);
                return (
                  <div
                    key={`${q.market}-${idx}`}
                    onClick={() => {
                      setSelectedBuyer({
                        buyer_id: mapMandiMarketId(q.market),
                        buyer_name: q.market,
                        buyer_type: 'mandi',
                        offer_inr_per_q: q.modal_price_inr_q,
                        subtitle: q.district,
                      });
                    }}
                    className={`flex cursor-pointer flex-col justify-between rounded-[14px] border-2 p-4 transition-all ${
                      isSelected
                        ? 'border-[#2D6A3E] bg-moss-tint/70 shadow-sm'
                        : 'border-border bg-bg hover:border-[#2D6A3E]/50'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-base font-bold text-ink">{q.market}</div>
                          <div className="text-xs text-ink-muted">{q.district}</div>
                        </div>
                        {isBest && (
                          <span className="shrink-0 rounded-full bg-ochre px-2.5 py-0.5 text-[11px] font-bold text-surface">
                            {t.bestRateBadge}
                          </span>
                        )}
                      </div>

                      <div className="mt-3 tabular-nums">
                        <span className="text-2xl font-extrabold text-[#1E4D2B]">
                          ₹{fmtDigits(Math.round(q.modal_price_inr_q).toLocaleString('en-IN'), language)}
                        </span>
                        <span className="ml-1 text-xs font-semibold text-ink-muted">
                          {t.perQuintal}
                        </span>
                        <div className="text-xs font-bold text-soil">
                          ₹{fmtDigits(perKg, language)} {t.perKg}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className={`mt-3 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-full text-sm font-bold ${
                        isSelected
                          ? 'bg-[#2D6A3E] text-surface'
                          : 'border border-border bg-surface text-ink hover:border-[#2D6A3E]'
                      }`}
                    >
                      {isSelected && <Icon name="check" className="h-4 w-4" />}
                      <span>{isSelected ? t.selectedBtn : t.selectBtn}</span>
                    </button>
                  </div>
                );
              })}
            </div>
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
                  className={`min-h-[36px] rounded-full border px-3.5 text-xs font-bold ${
                    buyerFilter === val
                      ? 'border-[#2D6A3E] bg-[#2D6A3E] text-surface'
                      : 'border-border bg-bg text-ink-muted hover:text-ink'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {buyersForCrop.length === 0 ? (
              <p className="rounded-[12px] border border-border bg-bg p-4 text-center text-sm text-ink-muted">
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
                      className={`cursor-pointer rounded-[14px] border-2 p-4 transition-all ${
                        isSelected
                          ? 'border-[#2D6A3E] bg-moss-tint/70 shadow-sm'
                          : 'border-border bg-bg hover:border-[#2D6A3E]/50'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <span className="inline-flex rounded-full bg-soil-tint px-2.5 py-0.5 text-xs font-bold text-soil">
                            {buyerTypeLabel(b.tier)}
                          </span>
                          <h3 className="mt-1 text-base font-bold text-ink">{b.name}</h3>
                          <p className="text-xs text-ink-muted">
                            {t.acceptsUpTo}: {fmtDigits(b.intake_capacity_q, language)} {t.quintalsUnit}
                          </p>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="text-xl font-extrabold text-[#1E4D2B]">
                            ₹{fmtDigits(offerPrice, language)}
                            <span className="ml-1 text-xs font-semibold text-ink-muted">
                              {t.perQuintal}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-soil">
                            ₹{fmtDigits((offerPrice / 100).toFixed(2), language)} {t.perKg}
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-bold ${
                            isSelected
                              ? 'bg-[#2D6A3E] text-surface'
                              : 'border border-border bg-surface text-ink'
                          }`}
                        >
                          {isSelected && <Icon name="check" className="h-4 w-4" />}
                          <span>{isSelected ? t.selectedBtn : t.selectBtn}</span>
                        </button>
                        <a
                          href={`tel:${b.contact}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-border bg-surface px-3.5 text-xs font-bold text-ink hover:border-[#2D6A3E]"
                        >
                          <span>📞</span>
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
      {(() => {
        const opts = report?.options ?? [];
        const sellNowOpt =
          opts.find((o) => o.action === 'SELL_NOW' && !o.blocked) ??
          opts.find((o) => o.action === 'SELL_NOW') ??
          null;
        const storeSellOpt =
          opts.find((o) => o.action === 'STORE_THEN_SELL' && !o.blocked) ??
          opts.find((o) => o.action === 'STORE_THEN_SELL') ??
          null;

        if (!sellNowOpt || !storeSellOpt) return null;

        const sellNet = Math.round(sellNowOpt.net_value_median_inr);
        const storeNet = Math.round(storeSellOpt.net_value_median_inr);
        const diff = storeNet - sellNet;
        const storeWins = !storeSellOpt.blocked && (recommendedOpt?.action === 'STORE_THEN_SELL' || diff > 0);
        const bestReason = recommendedOpt?.reason_code ?? storeSellOpt.reason_code;
        const tierInfo = report?.storage_tiers?.find(
          (st) => st.tier_id === report?.recommended_storage_tier,
        );
        const estStorageCost = tierInfo
          ? Math.round(tierInfo.cost_inr_per_q_day * holdDays * effectiveQtyQ)
          : Math.round(8.5 * holdDays * effectiveQtyQ);
        const estTransportCost = Math.round(200 * effectiveQtyQ);

        return (
          <section className="rounded-[18px] border border-border bg-surface p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-lg font-bold text-[#1E4D2B] sm:text-xl">
                {t.step3CompareTitle} ({fmtDigits(holdDays, language)}d)
              </h2>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm font-bold text-ink">
                  <span>{t.waitDaysLabel}:</span>
                  <select
                    value={holdDays}
                    onChange={(e) => setHoldDays(Number(e.target.value))}
                    className="min-h-[44px] rounded-[10px] border border-border bg-bg px-3 text-sm font-bold text-ink"
                  >
                    {[1, 2, 3, 4].map((d) => (
                      <option key={d} value={d}>
                        {fmtDigits(d, language)} {d === 1 ? t.dayUnit : t.daysUnit}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="rounded-full bg-moss-tint px-3 py-1 text-xs font-bold text-[#1E4D2B]">
                  {t.differenceLabel}: {diff >= 0 ? '+' : '-'}₹
                  {fmtDigits(Math.abs(diff).toLocaleString('en-IN'), language)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div
                className={`rounded-[14px] border-2 p-4 ${
                  !storeWins ? 'border-[#2D6A3E] bg-moss-tint/60' : 'border-border bg-bg'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-heading text-base font-bold text-ink">{t.sellNowCol}</span>
                  {!storeWins && (
                    <span className="rounded-full bg-[#2D6A3E] px-2.5 py-0.5 text-xs font-bold text-surface">
                      {t.bestBadge}
                    </span>
                  )}
                </div>
                <div className="mt-2 space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t.netLabel}:</span>
                    <strong className="text-[#1E4D2B]">
                      ₹{fmtDigits(sellNet.toLocaleString('en-IN'), language)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t.storageCostLabel}:</span>
                    <span>₹{fmtDigits(0, language)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t.transportCostLabel}:</span>
                    <span>₹{fmtDigits(estTransportCost.toLocaleString('en-IN'), language)}</span>
                  </div>
                </div>
              </div>

              <div
                className={`rounded-[14px] border-2 p-4 ${
                  storeWins ? 'border-[#2D6A3E] bg-moss-tint/60' : 'border-border bg-bg'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-heading text-base font-bold text-ink">
                    {t.storeThenSellCol} ({fmtDigits(holdDays, language)}d)
                  </span>
                  {storeWins && (
                    <span className="rounded-full bg-[#2D6A3E] px-2.5 py-0.5 text-xs font-bold text-surface">
                      {t.bestBadge}
                    </span>
                  )}
                </div>
                <div className="mt-2 space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t.netLabel}:</span>
                    <strong className="text-[#1E4D2B]">
                      ₹{fmtDigits(storeNet.toLocaleString('en-IN'), language)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t.storageCostLabel}:</span>
                    <span>₹{fmtDigits(estStorageCost.toLocaleString('en-IN'), language)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">{t.transportCostLabel}:</span>
                    <span>₹{fmtDigits(estTransportCost.toLocaleString('en-IN'), language)}</span>
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-3 text-sm font-medium text-ink-muted">{bestReason}</p>
          </section>
        );
      })()}

      {/* WHAT NEXT? REDIRECT FLOW */}
      {(() => {
        const opts = report?.options ?? [];
        const sellNowOpt =
          opts.find((o) => o.action === 'SELL_NOW' && !o.blocked) ??
          opts.find((o) => o.action === 'SELL_NOW') ??
          null;
        const storeSellOpt =
          opts.find((o) => o.action === 'STORE_THEN_SELL' && !o.blocked) ??
          opts.find((o) => o.action === 'STORE_THEN_SELL') ??
          null;
        const sellNowBlocked = Boolean(sellNowOpt?.blocked);
        const storeBlocked = Boolean(storeSellOpt?.blocked);
        const bestIsStore =
          !storeBlocked &&
          (recommendedOpt?.action === 'STORE_THEN_SELL' ||
            (storeSellOpt && sellNowOpt
              ? storeSellOpt.net_value_median_inr > sellNowOpt.net_value_median_inr
              : false));
        const sellNowNet = sellNowOpt
          ? Math.round(sellNowOpt.net_value_median_inr)
          : estimatedNetInr;
        const storeNet = storeSellOpt
          ? Math.round(storeSellOpt.net_value_median_inr)
          : estimatedNetInr;

        return (
          <section className="rounded-[18px] border-2 border-[#2D6A3E] bg-surface p-5 shadow-sm">
            <h2 className="font-heading text-xl font-bold text-[#1E4D2B]">
              {t.whatNextTitle}
            </h2>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-[12px] border border-border bg-bg p-3.5">
                <div className="text-xs font-semibold text-ink-muted">{t.colCrop}</div>
                <div className="mt-1 text-base font-bold text-ink">
                  {cropName(crop, language)} • {fmtDigits(effectiveQtyQ, language)} {t.quintalsUnit}
                </div>
              </div>

              <div className="rounded-[12px] border border-border bg-bg p-3.5">
                <div className="text-xs font-semibold text-ink-muted">{t.selectedBuyerLabel}</div>
                <div className="mt-1 truncate text-base font-bold text-ink">
                  {selectedBuyer?.buyer_name ?? '—'}
                </div>
                <div className="text-xs font-bold text-[#2D6A3E] tabular-nums">
                  {t.quotedPriceLabel}: ₹{fmtDigits(Math.round(buyerRatePerQ), language)} {t.perQuintal}
                </div>
              </div>

              <div className="rounded-[12px] border border-border bg-bg p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-ink-muted">
                  <span>{t.sellNowCol}</span>
                  {!bestIsStore && !sellNowBlocked && (
                    <span className="rounded-full bg-[#2D6A3E] px-2 py-0.5 text-[11px] font-bold text-surface">
                      {t.bestBadge}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-xl font-extrabold text-[#1E4D2B] tabular-nums">
                  ₹{fmtDigits(sellNowNet.toLocaleString('en-IN'), language)}
                </div>
              </div>

              <div className="rounded-[12px] border border-border bg-bg p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-ink-muted">
                  <span>
                    {t.storeThenSellCol} ({fmtDigits(holdDays, language)}d)
                  </span>
                  {bestIsStore && !storeBlocked && (
                    <span className="rounded-full bg-[#2D6A3E] px-2 py-0.5 text-[11px] font-bold text-surface">
                      {t.bestBadge}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-xl font-extrabold text-[#1E4D2B] tabular-nums">
                  ₹{fmtDigits(storeNet.toLocaleString('en-IN'), language)}
                </div>
              </div>
            </div>

            {saveError && (
              <div className="mt-3 rounded-[10px] border border-brick bg-brick-tint px-4 py-2.5 text-sm font-semibold text-brick">
                {saveError}
              </div>
            )}

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <button
                  type="button"
                  disabled={savingPlan || !selectedBuyer || sellNowBlocked}
                  onClick={() => void handleProceed('sell_now')}
                  className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full px-5 text-base font-extrabold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    !bestIsStore && !sellNowBlocked
                      ? 'bg-[#2D6A3E] text-surface hover:bg-[#1E4D2B]'
                      : 'border-2 border-[#2D6A3E] bg-surface text-[#1E4D2B] hover:bg-moss-tint'
                  }`}
                >
                  <Icon name="truck" className="h-5 w-5" />
                  <span>{t.sellNowArrangeTransportBtn}</span>
                  {!bestIsStore && !sellNowBlocked && (
                    <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-bold text-[#1E4D2B]">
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
                  disabled={savingPlan || !selectedBuyer || storeBlocked}
                  onClick={() => void handleProceed('store_then_sell')}
                  className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full px-5 text-base font-extrabold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    bestIsStore && !storeBlocked
                      ? 'bg-[#2D6A3E] text-surface hover:bg-[#1E4D2B]'
                      : 'border-2 border-[#2D6A3E] bg-surface text-[#1E4D2B] hover:bg-moss-tint'
                  }`}
                >
                  <Icon name="warehouse" className="h-5 w-5" />
                  <span>{t.storeFirstFindStorageBtn}</span>
                  {bestIsStore && !storeBlocked && (
                    <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-bold text-[#1E4D2B]">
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

      <MyActivity refreshKey={activityRefreshKey} />
    </div>
  );
};

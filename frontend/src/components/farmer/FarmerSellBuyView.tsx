import React, { useEffect, useMemo, useState } from 'react';
import { MarketRiskCard } from '../ml/MarketRiskCard';
import { useNavigate } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { Icon } from '../ui/Icon';
import { useFarmerActions, useLotDecisions, useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { CropType, DecisionOption, StorageChamber } from '../../types/shelfzero';
import { cropName, FARMER_T, fmtDigits, storageTierName } from '../../utils/farmerTranslations';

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

const CROP_CHOICES: { id: CropType; emoji: string }[] = [
  { id: 'tomato', emoji: '🍅' },
  { id: 'onion', emoji: '🧅' },
  { id: 'potato', emoji: '🥔' },
];

function mapMandiMarketId(marketName: string): string | null {
  const lower = marketName.toLowerCase();
  if (lower.includes('pune')) return 'APMC-PUNE';
  if (lower.includes('mumbai') || lower.includes('vashi') || lower.includes('panvel')) return 'APMC-MUM';
  if (lower.includes('lasalgaon')) return 'APMC-LSG';
  if (lower.includes('nashik') || lower.includes('pimpalgaon')) return 'APMC-NSK';
  return null;
}

export const FarmerSellBuyView: React.FC = () => {
  const { lots, hubs, secondaryBuyers, activeFarmerId, activeFarmer, refreshState } =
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
  const [customQtyQ, setCustomQtyQ] = useState<number>(6);
  const [holdDays, setHoldDays] = useState<number>(2);

  // Interactive selections made by the farmer
  const [buyerSourceTab, setBuyerSourceTab] = useState<'mandi' | 'buyer'>('mandi');
  const [buyerFilter, setBuyerFilter] = useState<'all' | 2 | 3 | 4>('all');
  const [selectedBuyer, setSelectedBuyer] = useState<SelectedBuyerChoice | null>(null);
  const [selectedChamberId, setSelectedChamberId] = useState<string | null>(null); // null = no storage / sell today
  const [transportMode, setTransportMode] = useState<'shared' | 'solo' | 'self'>('shared');

  const [quotes, setQuotes] = useState<CorridorQuote[]>([]);
  const [loadingQuotes, setLoadingQuotes] = useState<boolean>(true);
  const [savingPlan, setSavingPlan] = useState<boolean>(false);
  const [savedLotId, setSavedLotId] = useState<string | null>(null);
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
        setSelectedChamberId(next.chamber_id ?? null);
      }
    }
  }, [myBatches, selectedLotId, crop]);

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

  const allChambers = useMemo(
    () =>
      hubs.flatMap((h) =>
        h.chambers.map((c) => ({
          ...c,
          hubName: h.name,
          freeQ: Math.max(0, Number((c.capacity_q - c.occupied_q).toFixed(1))),
        })),
      ),
    [hubs],
  );

  const selectedChamber: (StorageChamber & { hubName: string; freeQ: number }) | null = useMemo(
    () => allChambers.find((c) => c.chamber_id === selectedChamberId) ?? null,
    [allChambers, selectedChamberId],
  );

  const buyersForCrop = useMemo(() => {
    return secondaryBuyers.filter((b) => {
      const acceptsCrop = b.accepted_crops.includes(crop);
      const matchesTier = buyerFilter === 'all' || b.tier === buyerFilter;
      return acceptsCrop && matchesTier;
    });
  }, [secondaryBuyers, crop, buyerFilter]);

  const tierCostPerDayMap: Record<string, number> = {
    ambient: 0,
    zecc: 5,
    evaporative: 8.5,
    solar: 18,
    cold: 36,
    reefer: 22,
  };

  const storageCostPerQ = selectedChamber
    ? (tierCostPerDayMap[selectedChamber.storage_tier] ?? 8.5) * holdDays
    : 0;
  const transportCostPerQ = transportMode === 'shared' ? 200 : transportMode === 'solo' ? 316 : 0;
  const buyerRatePerQ = selectedBuyer?.offer_inr_per_q ?? quotes[0]?.modal_price_inr_q ?? 1800;
  const estimatedNetInr = Math.max(
    0,
    Math.round((buyerRatePerQ - storageCostPerQ - transportCostPerQ) * effectiveQtyQ),
  );

  const buyerTypeLabel = (tier: number) => {
    if (tier === 2) return t.filterLocalBuyers;
    if (tier === 3) return t.filterFactories;
    return t.filterFoodBanks;
  };

  const handleConfirmPlan = async () => {
    if (savingPlan || !selectedBuyer) return;
    setSaveError(null);
    setSavedLotId(null);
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
          storage_tier: selectedChamber?.storage_tier ?? 'ambient',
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
        storage_chamber_id: selectedChamberId,
        transport_mode: transportMode,
      });
      await refreshState();
      setSavedLotId(targetLotId);

      const spoken =
        language === 'mr'
          ? `तुमची योजना जतन झाली. खरेदीदार ${selectedBuyer.buyer_name}. अंदाजे मिळकत ₹${estimatedNetInr}.`
          : language === 'hi'
            ? `आपकी योजना सहेजी गई। खरीदार ${selectedBuyer.buyer_name}। अनुमानित कमाई ₹${estimatedNetInr}।`
            : `Plan saved. Buyer ${selectedBuyer.buyer_name}. Expected ₹${estimatedNetInr}.`;
      speakText(spoken);
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Could not save plan');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleReadSummary = () => {
    const cLabel = cropName(crop, language);
    const buyerText = selectedBuyer?.buyer_name ?? '';
    const storageText = selectedChamber
      ? storageTierName(selectedChamber.storage_tier, language)
      : t.noStorageSellToday;
    const msg =
      language === 'mr'
        ? `${fmtDigits(effectiveQtyQ, 'mr')} क्विंटल ${cLabel}. खरेदीदार: ${buyerText}. साठवणूक: ${storageText}. अंदाजे पैसे: ₹${fmtDigits(estimatedNetInr, 'mr')}.`
        : language === 'hi'
          ? `${fmtDigits(effectiveQtyQ, 'hi')} क्विंटल ${cLabel}। खरीदार: ${buyerText}। स्टोरेज: ${storageText}। अनुमानित रकम: ₹${fmtDigits(estimatedNetInr, 'hi')}।`
          : `${effectiveQtyQ} quintals ${cLabel}. Buyer: ${buyerText}. Storage: ${storageText}. Estimated return: ₹${estimatedNetInr}.`;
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

      {/* STEP 1: CHOOSE CROP & YOUR BATCH */}
      <section className="rounded-[18px] border border-border bg-surface p-5 shadow-sm">
        <h2 className="font-heading text-lg font-bold text-[#1E4D2B] sm:text-xl">
          {t.step1ChooseCropTitle}
        </h2>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          {CROP_CHOICES.map((c) => {
            const active = crop === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCrop(c.id);
                  setSavedLotId(null);
                  const matchingLot = myBatches.find((b) => b.crop === c.id);
                  if (matchingLot) {
                    setSelectedLotId(matchingLot.lot_id);
                  } else {
                    setSelectedLotId('');
                  }
                }}
                className={`inline-flex min-h-[48px] items-center gap-2 rounded-full border-2 px-5 py-2 text-base font-bold transition-colors ${
                  active
                    ? 'border-[#2D6A3E] bg-[#2D6A3E] text-surface shadow-sm'
                    : 'border-border bg-bg text-ink hover:border-[#2D6A3E]'
                }`}
              >
                <span className="text-xl">{c.emoji}</span>
                <span>{cropName(c.id, language)}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          {myBatches.length > 0 ? (
            <label className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
              <span>{t.selectBatchLabel}:</span>
              <select
                value={selectedLotId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedLotId(id);
                  setSavedLotId(null);
                  const found = myBatches.find((b) => b.lot_id === id);
                  if (found) {
                    setCrop(found.crop);
                    setSelectedChamberId(found.chamber_id ?? null);
                  }
                }}
                className="min-h-[46px] rounded-[10px] border border-border bg-bg px-3.5 text-sm font-bold text-ink"
              >
                {myBatches.map((l) => (
                  <option key={l.lot_id} value={l.lot_id}>
                    {cropName(l.crop, language)} • {fmtDigits(l.quantity_q, language)} {t.quintalsUnit} (
                    {fmtDigits(l.rsl_hours.toFixed(0), language)}h)
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5 text-sm font-bold text-ink">
              <span>{t.quantityPreviewLabel}:</span>
              <button
                type="button"
                onClick={() => setCustomQtyQ((q) => Math.max(1, q - 1))}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-bg hover:border-[#2D6A3E]"
              >
                <Icon name="minus" className="h-4 w-4" />
              </button>
              <span className="min-w-[80px] text-center text-base font-extrabold text-[#1E4D2B] tabular-nums">
                {fmtDigits(customQtyQ, language)} {t.quintalsUnit}
              </span>
              <button
                type="button"
                onClick={() => setCustomQtyQ((q) => Math.min(100, q + 1))}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-bg hover:border-[#2D6A3E]"
              >
                <Icon name="plus" className="h-4 w-4" />
              </button>
            </div>
          )}

          {recommendedOpt && (
            <div className="rounded-full border border-[#2D6A3E]/30 bg-moss-tint px-3.5 py-1.5 text-xs font-bold text-[#1E4D2B]">
              💡 {t.bestAdviceLabel}:{' '}
              {recommendedOpt.action === 'SELL_NOW'
                ? t.actionSellNow
                : recommendedOpt.action === 'STORE_THEN_SELL'
                  ? t.actionStoreSell
                  : t.actionProcess}{' '}
              → {recommendedOpt.target_market} (₹
              {fmtDigits(Math.round(recommendedOpt.net_value_median_inr).toLocaleString('en-IN'), language)})
            </div>
          )}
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

          <div className="flex rounded-full border border-border bg-bg p-1">
            <button
              type="button"
              onClick={() => setBuyerSourceTab('mandi')}
              className={`min-h-[38px] rounded-full px-4 text-sm font-bold ${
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
              className={`min-h-[38px] rounded-full px-4 text-sm font-bold ${
                buyerSourceTab === 'buyer'
                  ? 'bg-[#2D6A3E] text-surface'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.directBuyerTabLabel}
            </button>
          </div>
        </div>

        {buyerSourceTab === 'mandi' ? (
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
                      setSavedLotId(null);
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
                        setSavedLotId(null);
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

      {/* STEP 3: SELECT STORAGE ROOM */}
      <section className="rounded-[18px] border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-lg font-bold text-[#1E4D2B] sm:text-xl">
            {t.step3ChooseStorageTitle}
          </h2>

          {selectedChamberId && (
            <label className="flex items-center gap-2 text-sm font-bold text-ink">
              <span>{t.waitDaysLabel}:</span>
              <select
                value={holdDays}
                onChange={(e) => setHoldDays(Number(e.target.value))}
                className="min-h-[40px] rounded-[10px] border border-border bg-bg px-3 text-sm font-bold text-ink"
              >
                {[1, 2, 3, 4].map((d) => (
                  <option key={d} value={d}>
                    {fmtDigits(d, language)} {d === 1 ? t.dayUnit : t.daysUnit}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {/* Option 0: Sell Today / No Storage */}
          <div
            onClick={() => {
              setSavedLotId(null);
              setSelectedChamberId(null);
            }}
            className={`flex cursor-pointer flex-col justify-between rounded-[14px] border-2 p-4 transition-all ${
              selectedChamberId === null
                ? 'border-[#2D6A3E] bg-moss-tint/70 shadow-sm'
                : 'border-border bg-bg hover:border-[#2D6A3E]/50'
            }`}
          >
            <div>
              <div className="text-base font-bold text-ink">{t.noStorageSellToday}</div>
              <p className="mt-1 text-xs text-ink-muted">{t.noStorageDesc}</p>
            </div>
            <button
              type="button"
              className={`mt-3 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-full text-sm font-bold ${
                selectedChamberId === null
                  ? 'bg-[#2D6A3E] text-surface'
                  : 'border border-border bg-surface text-ink'
              }`}
            >
              {selectedChamberId === null && <Icon name="check" className="h-4 w-4" />}
              <span>{selectedChamberId === null ? t.selectedBtn : t.selectBtn}</span>
            </button>
          </div>

          {allChambers.map((ch) => {
            const hasEnoughSpace = ch.freeQ >= effectiveQtyQ || selectedBatch?.chamber_id === ch.chamber_id;
            const isSelected = selectedChamberId === ch.chamber_id;
            const costDay = tierCostPerDayMap[ch.storage_tier] ?? 8.5;
            return (
              <div
                key={ch.chamber_id}
                onClick={() => {
                  if (!hasEnoughSpace) return;
                  setSavedLotId(null);
                  setSelectedChamberId(ch.chamber_id);
                }}
                className={`flex flex-col justify-between rounded-[14px] border-2 p-4 transition-all ${
                  !hasEnoughSpace
                    ? 'cursor-not-allowed border-border bg-bg/50 opacity-60'
                    : isSelected
                      ? 'cursor-pointer border-[#2D6A3E] bg-moss-tint/70 shadow-sm'
                      : 'cursor-pointer border-border bg-bg hover:border-[#2D6A3E]/50'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-base font-bold text-ink">{ch.name}</div>
                    <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[11px] font-bold text-ink-muted">
                      {fmtDigits(ch.temp_c, language)}°C
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs font-semibold text-soil">
                    {storageTierName(ch.storage_tier, language)}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-ink-muted tabular-nums">
                    <span>
                      ₹{fmtDigits(costDay, language)}
                      {t.perDayShort}
                    </span>
                    <span className="font-bold text-[#1E4D2B]">
                      {hasEnoughSpace
                        ? `${fmtDigits(ch.freeQ, language)}q ${t.freeSpaceLabel}`
                        : t.chamberFullLabel}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!hasEnoughSpace}
                  className={`mt-3 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-full text-sm font-bold ${
                    isSelected
                      ? 'bg-[#2D6A3E] text-surface'
                      : 'border border-border bg-surface text-ink disabled:opacity-50'
                  }`}
                >
                  {isSelected && <Icon name="check" className="h-4 w-4" />}
                  <span>
                    {!hasEnoughSpace ? t.chamberFullLabel : isSelected ? t.selectedBtn : t.selectBtn}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* STEP 4: SELECT TRANSPORT */}
      <section className="rounded-[18px] border border-border bg-surface p-5 shadow-sm">
        <h2 className="font-heading text-lg font-bold text-[#1E4D2B] sm:text-xl">
          {t.step4ChooseTransportTitle}
        </h2>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {(
            [
              ['shared', t.transportSharedTitle, t.transportSharedDesc],
              ['solo', t.transportSoloTitle, t.transportSoloDesc],
              ['self', t.transportSelfTitle, t.transportSelfDesc],
            ] as const
          ).map(([mode, title, desc]) => {
            const isSelected = transportMode === mode;
            return (
              <div
                key={mode}
                onClick={() => {
                  setSavedLotId(null);
                  setTransportMode(mode);
                }}
                className={`flex cursor-pointer flex-col justify-between rounded-[14px] border-2 p-4 transition-all ${
                  isSelected
                    ? 'border-[#2D6A3E] bg-moss-tint/70 shadow-sm'
                    : 'border-border bg-bg hover:border-[#2D6A3E]/50'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2 text-base font-bold text-ink">
                    <Icon name="truck" className="h-5 w-5 text-[#2D6A3E]" />
                    <span>{title}</span>
                  </div>
                  <p className="mt-1.5 text-xs text-ink-muted">{desc}</p>
                </div>

                <button
                  type="button"
                  className={`mt-3 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-full text-sm font-bold ${
                    isSelected
                      ? 'bg-[#2D6A3E] text-surface'
                      : 'border border-border bg-surface text-ink'
                  }`}
                >
                  {isSelected && <Icon name="check" className="h-4 w-4" />}
                  <span>{isSelected ? t.selectedBtn : t.selectBtn}</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* STEP 5: SELECTED PLAN SUMMARY & CONFIRM */}
      <section className="rounded-[18px] border-2 border-[#2D6A3E] bg-gradient-to-br from-[#FFFDF8] to-[#E6F1E2] p-5 shadow-md">
        <h2 className="font-heading text-xl font-bold text-[#1E4D2B]">
          {t.step5PlanSummaryTitle}
        </h2>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-[12px] border border-border bg-surface p-3.5">
            <div className="text-xs font-semibold text-ink-muted">{t.colCrop}</div>
            <div className="mt-1 text-base font-bold text-ink">
              {cropName(crop, language)} • {fmtDigits(effectiveQtyQ, language)} {t.quintalsUnit}
            </div>
          </div>

          <div className="rounded-[12px] border border-border bg-surface p-3.5">
            <div className="text-xs font-semibold text-ink-muted">{t.selectedBuyerLabel}</div>
            <div className="mt-1 truncate text-base font-bold text-ink">
              {selectedBuyer?.buyer_name ?? '—'}
            </div>
            <div className="text-xs font-bold text-[#2D6A3E] tabular-nums">
              ₹{fmtDigits(Math.round(buyerRatePerQ), language)} {t.perQuintal}
            </div>
          </div>

          <div className="rounded-[12px] border border-border bg-surface p-3.5">
            <div className="text-xs font-semibold text-ink-muted">{t.selectedStorageLabel}</div>
            <div className="mt-1 truncate text-base font-bold text-ink">
              {selectedChamber ? selectedChamber.name : t.noStorageSellToday}
            </div>
            <div className="text-xs text-ink-muted tabular-nums">
              {selectedChamber
                ? `${fmtDigits(holdDays, language)} ${holdDays === 1 ? t.dayUnit : t.daysUnit}`
                : t.freeLabel}
            </div>
          </div>

          <div className="rounded-[12px] border border-[#2D6A3E]/30 bg-surface p-3.5">
            <div className="text-xs font-semibold text-ink-muted">{t.expectedProfitLabel}</div>
            <div className="mt-1 text-2xl font-extrabold text-[#1E4D2B] tabular-nums">
              ₹{fmtDigits(estimatedNetInr.toLocaleString('en-IN'), language)}
            </div>
            <div className="text-xs text-ink-muted">
              {transportMode === 'shared'
                ? t.transportSharedTitle
                : transportMode === 'solo'
                  ? t.transportSoloTitle
                  : t.transportSelfTitle}
            </div>
          </div>
        </div>

        {saveError && (
          <div className="mt-3 rounded-[10px] border border-brick bg-brick-tint px-4 py-2.5 text-sm font-semibold text-brick">
            {saveError}
          </div>
        )}

        {savedLotId ? (
          <div className="mt-4 rounded-[14px] border border-[#2D6A3E] bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-base font-extrabold text-[#1E4D2B]">✅ {t.planSavedTitle}</div>
                <p className="mt-0.5 text-sm text-ink-muted">{t.planSavedSub}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/passport/${savedLotId}`)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#2D6A3E] px-5 text-sm font-bold text-surface hover:bg-[#1E4D2B]"
                >
                  <Icon name="shield" className="h-4 w-4" />
                  <span>{t.viewPassportBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/storage')}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-bg px-4 text-sm font-bold text-ink hover:border-[#2D6A3E]"
                >
                  <Icon name="warehouse" className="h-4 w-4" />
                  <span>{t.navStorage}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/dispatch')}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-bg px-4 text-sm font-bold text-ink hover:border-[#2D6A3E]"
                >
                  <Icon name="truck" className="h-4 w-4" />
                  <span>{t.navTransport}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <button
              type="button"
              disabled={savingPlan || !selectedBuyer}
              onClick={() => void handleConfirmPlan()}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[#2D6A3E] px-6 text-base font-extrabold text-surface shadow-sm hover:bg-[#1E4D2B] disabled:opacity-60"
            >
              <Icon name="check" className="h-5 w-5" />
              <span>{savingPlan ? t.savingPlanBtn : t.confirmPlanBtn}</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
};

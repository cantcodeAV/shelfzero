import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  IndianRupee,
  MessageCircle,
  Send,
  Sparkles,
  Sprout,
  Truck,
  Volume2,
} from 'lucide-react';
import { useFarmerActions } from '../hooks';
import type { CropType, FarmerLanguage, GradeType, StorageTierType } from '../types/shelfzero';

const UI_COPY: Record<
  FarmerLanguage,
  {
    title: string;
    subtitle: string;
    tileHarvest: string;
    tileBestAction: string;
    tileShareTruck: string;
    tileSaved: string;
    submitBtn: string;
    readAloud: string;
  }
> = {
  mr: {
    title: 'किसान लाईट (Kisan Lite)',
    subtitle: 'नाशिक कॉरिडॉर शेतकरी पोर्टल — साध्या मराठीत बाजार व साठवणूक सल्ला',
    tileHarvest: 'काढणी नोंदवा',
    tileBestAction: 'सर्वोत्तम बाजार सल्ला',
    tileShareTruck: 'शेअर्ड ट्रक (₹200/क्विं.)',
    tileSaved: 'वाचलेले उत्पन्न',
    submitBtn: 'काढणी नोंदवा व सल्ला मिळवा',
    readAloud: 'आवाजात ऐका',
  },
  hi: {
    title: 'किसान लाइट (Kisan Lite)',
    subtitle: 'नाशिक कॉरिडोर किसान पोर्टल — सरल हिंदी में मंडी और स्टोरेज सलाह',
    tileHarvest: 'फसल दर्ज करें',
    tileBestAction: 'सर्वोत्तम मंडी सलाह',
    tileShareTruck: 'साझा ट्रक (₹200/क्विं.)',
    tileSaved: 'बचाया गया मुनाफ़ा',
    submitBtn: 'फसल दर्ज करें व सलाह पाएं',
    readAloud: 'आवाज़ में सुनें',
  },
  en: {
    title: 'Farmer Home',
    subtitle: 'Simple market price, freshness, storage & shared truck guide',
    tileHarvest: 'Log my harvest',
    tileBestAction: 'Where should I sell?',
    tileShareTruck: 'Share a truck (₹200/q)',
    tileSaved: 'Extra money saved',
    submitBtn: 'Log Harvest & Get Advice',
    readAloud: 'Read aloud',
  },
};

export const FarmerLitePage: React.FC = () => {
  const {
    language,
    setLanguage,
    lots,
    whatsappMessages,
    kpis,
    submitting,
    logHarvest,
    logPresetSmallholders,
    approveWhatsAppRescue,
    speakText,
  } = useFarmerActions();
  const navigate = useNavigate();

  const [farmerName, setFarmerName] = useState('Ramesh Patil');
  const [crop, setCrop] = useState<CropType>('tomato');
  const [quantityQ, setQuantityQ] = useState<number>(6);
  const [grade, setGrade] = useState<GradeType>('A');
  const [storageTier, setStorageTier] = useState<StorageTierType>('evaporative');
  const [destinationId, setDestinationId] = useState<string>('APMC-PUNE');
  const [chatReply, setChatReply] = useState('');
  const [chatNotice, setChatNotice] = useState<string | null>(null);
  const [lastCreatedLotId, setLastCreatedLotId] = useState<string | null>(null);

  const copy = UI_COPY[language];
  const featuredLot =
    lots.find((l) => l.lot_id === lastCreatedLotId) ??
    lots.find((l) => l.lot_id === 'LOT-NSK-101') ??
    lots[0];

  const handleHarvestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await logHarvest({
      farmer_name: farmerName,
      crop,
      quantity_q: quantityQ,
      grade,
      storage_tier: storageTier,
      destination_id: destinationId,
    });
    if (created) {
      setLastCreatedLotId(created.lot_id);
    }
  };

  const handleChatSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatReply.trim();
    if (!trimmed) return;
    setChatNotice(null);
    if (trimmed === '1') {
      const pending = whatsappMessages.find((m) => m.direction === 'OUTBOUND' && !m.approved);
      const targetLot = pending?.lot_id ?? 'LOT-NSK-104';
      const targetTier = pending?.recommended_tier ?? 1;
      const res = await approveWhatsAppRescue(targetLot, targetTier);
      if (!res) {
        setChatNotice(`Could not approve Option ${targetTier} for ${targetLot}. Open Save My Crop for other options.`);
      }
    } else {
      setChatNotice("Reply '1' to approve the active alert, or use the harvest form on the left.");
    }
    setChatReply('');
  };

  const getMsgBody = (m: (typeof whatsappMessages)[number]) =>
    language === 'mr' ? m.message_mr : language === 'hi' ? m.message_hi : m.message_en;

  const handleSpeakLatest = () => {
    if (whatsappMessages.length > 0) {
      speakText(getMsgBody(whatsappMessages[0]));
    } else if (featuredLot?.recommended_action) {
      speakText(featuredLot.recommended_action.reason_code);
    }
  };

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 p-4 sm:p-6 xl:grid-cols-12">
      {/* LEFT: Farmer Home & Intake */}
      <div className="space-y-5 rounded-lg border border-border bg-surface p-5 shadow-sm sm:p-6 xl:col-span-7">
        {/* Language Picker + Voice Read-Aloud */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <h1 className="font-heading text-2xl font-bold text-soil sm:text-[28px]">{copy.title}</h1>
            <p className="mt-1 text-base text-ink-muted">{copy.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md border border-border bg-bg p-1">
              {(
                [
                  ['mr', 'मराठी'],
                  ['hi', 'हिंदी'],
                  ['en', 'English'],
                ] as [FarmerLanguage, string][]
              ).map(([code, lbl]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLanguage(code)}
                  className={`min-h-[44px] rounded-md px-3.5 text-base font-semibold transition-colors ${
                    language === code
                      ? 'bg-moss text-surface'
                      : 'bg-surface text-soil hover:bg-soil-tint'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleSpeakLatest}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-md border border-soil bg-surface px-4 text-base font-semibold text-soil hover:bg-soil-tint"
            >
              <Volume2 className="h-5 w-5 text-soil" />
              <span>{copy.readAloud}</span>
            </button>
          </div>
        </div>

        {/* 4 Clear Action & Summary Cards */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-bg p-4">
            <div className="flex items-center gap-2 text-base font-semibold text-soil">
              <Sprout className="h-5 w-5 text-soil" />
              <span>{copy.tileHarvest}</span>
            </div>
            <div className="mt-1.5 text-xl font-bold text-ink">
              {lots.length} Active Crop Batches
            </div>
            <p className="mt-1 text-sm text-ink-muted">Freshness days &amp; safe crop record</p>
          </div>

          <div className="rounded-lg border border-moss/30 bg-moss-tint p-4">
            <div className="flex items-center gap-2 text-base font-semibold text-moss">
              <Sparkles className="h-5 w-5 text-moss" />
              <span>{copy.tileBestAction}</span>
            </div>
            <div className="mt-1.5 text-base font-bold text-ink">
              {featuredLot?.recommended_action?.reason_code ??
                'Keep 3 days in Cool Storage (+₹6,500)'}
            </div>
            {featuredLot?.recommended_action && (
              <p className="mt-1 tabular-nums text-sm font-semibold text-moss">
                Expected: ₹{featuredLot.recommended_action.net_value_low_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} – ₹
                {featuredLot.recommended_action.net_value_high_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => navigate('/dispatch')}
            className="flex min-h-[84px] items-center justify-between rounded-lg border border-border bg-surface p-4 text-left transition-colors hover:border-soil hover:bg-soil-tint/40"
          >
            <div>
              <div className="flex items-center gap-2 text-base font-semibold text-soil">
                <Truck className="h-5 w-5 text-soil" />
                <span>{copy.tileShareTruck}</span>
              </div>
              <div className="mt-1 text-base font-bold text-ink">
                Save 37% with shared truck (₹316 → ₹200/q)
              </div>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 text-soil" />
          </button>

          <div className="rounded-lg border border-border bg-soil-tint p-4">
            <div className="flex items-center gap-2 text-base font-semibold text-soil">
              <IndianRupee className="h-5 w-5 text-soil" />
              <span>{copy.tileSaved}</span>
            </div>
            <div className="mt-1.5 tabular-nums text-2xl font-bold text-moss">
              ₹{(kpis?.loss_avoided_inr ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              {(kpis?.loss_avoided_kg ?? 0).toLocaleString('en-IN')} kg crop saved from spoiling
            </p>
          </div>
        </div>

        {/* Quick-Fill Sample Batches Helper */}
        <div className="rounded-lg border border-border bg-bg p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-base font-semibold text-soil">Quick Sample Batches</div>
              <p className="text-sm text-ink-muted">
                Add three nearby farmer batches (6q + 8q + 5q = 19q) for shared truck planning:
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  await logPresetSmallholders('tomato_cluster');
                }}
                className="min-h-[48px] rounded-md border border-soil bg-surface px-4 py-2 text-sm font-semibold text-soil hover:bg-soil-tint disabled:opacity-50"
              >
                + 6q + 8q + 5q Tomato
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  await logPresetSmallholders('mixed_corridor');
                }}
                className="min-h-[48px] rounded-md border border-soil bg-surface px-4 py-2 text-sm font-semibold text-soil hover:bg-soil-tint disabled:opacity-50"
              >
                + Tomato / Potato / Onion
              </button>
            </div>
          </div>
        </div>

        {/* Manual Harvest Intake Form */}
        <form onSubmit={(e) => void handleHarvestSubmit(e)} className="space-y-4 rounded-lg border border-border bg-surface p-5">
          <h2 className="font-heading text-xl font-bold text-soil">Log Your Harvest</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-base font-medium text-ink">
              Farmer Name
              <input
                type="text"
                required
                value={farmerName}
                onChange={(e) => setFarmerName(e.target.value)}
                className="mt-1.5 min-h-[48px] w-full rounded-md border border-border bg-bg px-3.5 text-base text-ink"
              />
            </label>

            <label className="block text-base font-medium text-ink">
              Crop
              <select
                value={crop}
                onChange={(e) => setCrop(e.target.value as CropType)}
                className="mt-1.5 min-h-[48px] w-full rounded-md border border-border bg-bg px-3.5 text-base text-ink"
              >
                <option value="tomato">Tomato (टोमॅटो / टमाटर)</option>
                <option value="onion">Onion (कांदा / प्याज़)</option>
                <option value="potato">Potato (बटाटा / आलू)</option>
              </select>
            </label>

            <label className="block text-base font-medium text-ink">
              Quantity (Quintals)
              <input
                type="number"
                min={1}
                max={200}
                step={0.5}
                value={quantityQ}
                onChange={(e) => setQuantityQ(Number(e.target.value))}
                className="mt-1.5 min-h-[48px] w-full rounded-md border border-border bg-bg px-3.5 text-base text-ink"
              />
            </label>

            <label className="block text-base font-medium text-ink">
              Quality Grade
              <select
                value={grade}
                onChange={(e) => setGrade(e.target.value as GradeType)}
                className="mt-1.5 min-h-[48px] w-full rounded-md border border-border bg-bg px-3.5 text-base text-ink"
              >
                <option value="A">Grade A (Best quality)</option>
                <option value="B">Grade B (Regular market)</option>
                <option value="C">Grade C (Processing)</option>
              </select>
            </label>

            <label className="block text-base font-medium text-ink">
              Storage Place
              <select
                value={storageTier}
                onChange={(e) => setStorageTier(e.target.value as StorageTierType)}
                className="mt-1.5 min-h-[48px] w-full rounded-md border border-border bg-bg px-3.5 text-base text-ink"
              >
                <option value="evaporative">Cool Water Store (₹8.5/q/day)</option>
                <option value="zecc">Farm Brick Cooler (₹5/q/day)</option>
                <option value="ambient">Open Farm Shade (₹0)</option>
                <option value="solar">Solar Cool Room (₹18/q/day)</option>
                <option value="cold">Cold Storage (₹36/q/day)</option>
              </select>
            </label>

            <label className="block text-base font-medium text-ink">
              Preferred Market
              <select
                value={destinationId}
                onChange={(e) => setDestinationId(e.target.value)}
                className="mt-1.5 min-h-[48px] w-full rounded-md border border-border bg-bg px-3.5 text-base text-ink"
              >
                <option value="APMC-PUNE">Pune Gultekdi APMC</option>
                <option value="APMC-MUM">Mumbai Vashi APMC</option>
                <option value="APMC-NSK">Nashik APMC</option>
                <option value="APMC-LSG">Lasalgaon APMC</option>
              </select>
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-md bg-moss px-5 text-lg font-semibold text-surface transition-colors hover:bg-moss-dark disabled:opacity-50"
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>{copy.submitBtn}</span>
          </button>
        </form>
      </div>

      {/* RIGHT: Vernacular Advisory Messages */}
      <div className="flex flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-sm xl:col-span-5">
        <div className="flex items-center justify-between border-b border-border bg-soil px-5 py-4 text-surface">
          <div className="flex items-center gap-3">
            <MessageCircle className="h-6 w-6" />
            <div>
              <div className="text-lg font-bold">Farmer Messages</div>
              <div className="text-sm text-soil-tint">
                Instant crop advice &amp; 1-tap approval
              </div>
            </div>
          </div>
          <span className="rounded-md bg-soil-dark px-2.5 py-1 tabular-nums text-sm font-semibold uppercase text-surface">
            {language.toUpperCase()}
          </span>
        </div>

        {/* Message Stream */}
        <div className="max-h-[560px] min-h-[400px] flex-1 space-y-3 overflow-y-auto bg-bg p-4">
          {whatsappMessages.length === 0 ? (
            <div className="my-10 rounded-lg border border-border bg-surface p-5 text-center text-base text-ink-muted">
              <p className="font-semibold text-soil">No messages yet.</p>
              <p className="mt-1">
                Log your harvest on the left, or test an alert in the top bar to see your Marathi/Hindi advice here.
              </p>
            </div>
          ) : (
            whatsappMessages.map((msg) => {
              const isInbound = msg.direction === 'INBOUND';
              return (
                <div
                  key={msg.msg_id}
                  className={`flex flex-col ${isInbound ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-lg border px-4 py-3 text-base leading-relaxed ${
                      isInbound
                        ? 'border-moss/30 bg-moss-tint text-ink'
                        : 'border-border bg-surface text-ink'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-sm font-semibold text-soil">
                      <span>{msg.farmer_name} ({msg.lot_id})</span>
                      <button
                        type="button"
                        onClick={() => speakText(getMsgBody(msg))}
                        aria-label="Read message aloud"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-bg text-soil hover:bg-soil-tint"
                        title="Read message aloud"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    </div>
                    <p>{getMsgBody(msg)}</p>

                    {!isInbound && !msg.approved && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void approveWhatsAppRescue(msg.lot_id, msg.recommended_tier ?? 1)}
                        className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-moss px-4 py-2 text-base font-semibold text-surface hover:bg-moss-dark disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-5 w-5" />
                        <span>
                          Tap &apos;1&apos; — Confirm Option {msg.recommended_tier ?? 1}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Reply Input Box */}
        {chatNotice && (
          <div className="border-t border-border bg-ochre-tint px-4 py-2.5 text-sm font-medium text-ink">
            {chatNotice}
          </div>
        )}
        <form
          onSubmit={(e) => void handleChatSend(e)}
          className="flex items-center gap-2 border-t border-border bg-surface p-3.5"
        >
          <input
            type="text"
            aria-label="Reply to message"
            value={chatReply}
            onChange={(e) => setChatReply(e.target.value)}
            placeholder="Type '1' to confirm active advice..."
            className="min-h-[48px] flex-1 rounded-md border border-border bg-bg px-3.5 text-base text-ink placeholder-ink-muted"
          />
          <button
            type="submit"
            aria-label="Send reply"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-moss text-surface hover:bg-moss-dark"
            title="Send reply"
          >
            <Send className="h-5 w-5" />
          </button>
        </form>
      </div>
    </div>
  );
};

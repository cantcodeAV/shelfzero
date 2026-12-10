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
    title: 'किसान लाईट (Kisan Lite PWA)',
    subtitle: 'नाशिक कॉरिडॉर शेतकरी पोर्टल — साध्या मराठीत बाजार व साठवणूक सल्ला',
    tileHarvest: '१. काढणी नोंदवा',
    tileBestAction: '२. सर्वोत्तम बाजार सल्ला',
    tileShareTruck: '३. शेअर्ड ट्रक (₹200/क्विं.)',
    tileSaved: '४. वाचलेले उत्पन्न',
    submitBtn: 'काढणी लॉट नोंदवा (Log Harvest)',
    readAloud: 'आवाजात ऐका (Read Aloud)',
  },
  hi: {
    title: 'किसान लाइट (Kisan Lite PWA)',
    subtitle: 'नाशिक कॉरिडोर किसान पोर्टल — सरल हिंदी में मंडी और स्टोरेज सलाह',
    tileHarvest: '1. फसल दर्ज करें',
    tileBestAction: '2. सर्वोत्तम मंडी सलाह',
    tileShareTruck: '3. साझा ट्रक (₹200/क्विं.)',
    tileSaved: '4. बचाया गया मुनाफ़ा',
    submitBtn: 'फसल लॉट दर्ज करें (Log Harvest)',
    readAloud: 'आवाज़ में सुनें (Read Aloud)',
  },
  en: {
    title: 'Kisan Lite Daylight PWA',
    subtitle: 'High-contrast vernacular smallholder intake, rupee-band advice & 1-tap approvals',
    tileHarvest: '1. Log Harvest',
    tileBestAction: '2. Best Action',
    tileShareTruck: '3. Share Truck (₹200/q)',
    tileSaved: '4. Money Saved',
    submitBtn: 'Log Harvest Batch & Compute Advice',
    readAloud: 'Read Advisory Aloud',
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
        setChatNotice(`Could not approve Tier ${targetTier} for ${targetLot}. Open Rescue Modal for other tiers.`);
      }
    } else {
      setChatNotice("Bot: Reply '1' to approve the active rescue alert, or use the harvest form on the left.");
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
    <div className="grid grid-cols-1 gap-5 p-4 xl:grid-cols-12">
      {/* LEFT: High-Contrast Daylight Farmer Lite PWA (Spec §6: bg-stone-50, #14532d text, >=48px touch targets) */}
      <div className="rounded-2xl border-2 border-emerald-900/20 bg-stone-50 p-5 text-[#14532d] shadow-xl xl:col-span-7">
        {/* Language Picker + Voice Read-Aloud */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4">
          <div>
            <h1 className="text-xl font-extrabold text-[#14532d]">{copy.title}</h1>
            <p className="text-xs font-medium text-stone-600">{copy.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-emerald-800/25 bg-white p-1 shadow-sm">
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
                  className={`min-h-[40px] rounded-lg px-3.5 text-xs font-extrabold transition ${
                    language === code
                      ? 'bg-[#14532d] text-white'
                      : 'text-[#14532d] hover:bg-emerald-50'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleSpeakLatest}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-800/30 bg-emerald-100 px-3.5 text-xs font-extrabold text-[#14532d] hover:bg-emerald-200"
            >
              <Volume2 className="h-4 w-4" />
              <span>{copy.readAloud}</span>
            </button>
          </div>
        </div>

        {/* 4 Large Touch Tiles (>= 48px height) */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-emerald-900/20 bg-white p-3.5 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase text-emerald-800">
              <Sprout className="h-4 w-4" />
              <span>{copy.tileHarvest}</span>
            </div>
            <div className="mt-1 text-lg font-black text-[#14532d]">
              {lots.length} Active Corridor Batches
            </div>
            <p className="text-xs text-stone-600">Instant Q10 shelf-life & SHA-256 passport</p>
          </div>

          <div className="rounded-xl border border-emerald-900/20 bg-emerald-900 p-3.5 text-white shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold uppercase text-emerald-200">
              <Sparkles className="h-4 w-4" />
              <span>{copy.tileBestAction}</span>
            </div>
            <div className="mt-1 text-sm font-extrabold">
              {featuredLot?.recommended_action?.reason_code ??
                'Hold 3d in Evaporative Cooling (+Rs 6,500)'}
            </div>
            {featuredLot?.recommended_action && (
              <p className="mt-0.5 font-mono text-xs text-emerald-200">
                Band: ₹{featuredLot.recommended_action.net_value_low_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} – ₹
                {featuredLot.recommended_action.net_value_high_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => navigate('/dispatch')}
            className="flex min-h-[72px] items-center justify-between rounded-xl border border-emerald-900/25 bg-white p-3.5 text-left shadow-sm transition hover:border-emerald-700 hover:bg-emerald-50/50"
          >
            <div>
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase text-emerald-800">
                <Truck className="h-4 w-4" />
                <span>{copy.tileShareTruck}</span>
              </div>
              <div className="mt-1 text-sm font-black text-[#14532d]">
                Save 37% vs Solo Mini-Truck (₹316 → ₹200/q)
              </div>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 text-emerald-800" />
          </button>

          <div className="rounded-xl border border-emerald-900/20 bg-amber-50 p-3.5 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase text-amber-900">
              <IndianRupee className="h-4 w-4" />
              <span>{copy.tileSaved}</span>
            </div>
            <div className="mt-1 font-mono text-xl font-black text-[#14532d]">
              ₹{(kpis?.loss_avoided_inr ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </div>
            <p className="text-xs text-stone-700">
              {(kpis?.loss_avoided_kg ?? 0).toLocaleString('en-IN')} kg produce rescued from spoilage
            </p>
          </div>
        </div>

        {/* Judge Demo Helper: 1-Click Preset Smallholder Intake */}
        <div className="mt-4 rounded-xl border-2 border-dashed border-emerald-700/40 bg-emerald-50/80 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#14532d]">
                ⚡ Live Demo Quick-Fill Helper
              </span>
              <p className="text-xs text-stone-700">
                Log three smallholder batches (6q + 8q + 5q = 19q) in 1 click for OR-Tools pooling:
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  await logPresetSmallholders('tomato_cluster');
                }}
                className="min-h-[48px] rounded-xl bg-[#14532d] px-4 py-2 text-xs font-extrabold text-white shadow hover:bg-emerald-800 disabled:opacity-50"
              >
                + Auto-Fill 6q + 8q + 5q Tomato Lots
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  await logPresetSmallholders('mixed_corridor');
                }}
                className="min-h-[48px] rounded-xl border border-[#14532d] bg-white px-3.5 py-2 text-xs font-extrabold text-[#14532d] hover:bg-emerald-100 disabled:opacity-50"
              >
                + 6q Tomato / 8q Potato / 5q Onion
              </button>
            </div>
          </div>
        </div>

        {/* Manual Farmer Harvest Lot Intake Form */}
        <form onSubmit={(e) => void handleHarvestSubmit(e)} className="mt-4 space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-sm font-extrabold text-[#14532d]">Log Individual Harvest Batch</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block text-xs font-bold text-stone-700">
              Farmer Name
              <input
                type="text"
                required
                value={farmerName}
                onChange={(e) => setFarmerName(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-semibold text-stone-900"
              />
            </label>

            <label className="block text-xs font-bold text-stone-700">
              Crop
              <select
                value={crop}
                onChange={(e) => setCrop(e.target.value as CropType)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-semibold text-stone-900"
              >
                <option value="tomato">Tomato (टोमॅटो / टमाटर)</option>
                <option value="onion">Onion (कांदा / प्याज़)</option>
                <option value="potato">Potato (बटाटा / आलू)</option>
              </select>
            </label>

            <label className="block text-xs font-bold text-stone-700">
              Quantity (Quintals)
              <input
                type="number"
                min={1}
                max={200}
                step={0.5}
                value={quantityQ}
                onChange={(e) => setQuantityQ(Number(e.target.value))}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-semibold text-stone-900"
              />
            </label>

            <label className="block text-xs font-bold text-stone-700">
              Grade
              <select
                value={grade}
                onChange={(e) => setGrade(e.target.value as GradeType)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-semibold text-stone-900"
              >
                <option value="A">Grade A (Export / Prime)</option>
                <option value="B">Grade B (Standard Mandi)</option>
                <option value="C">Grade C (Processing)</option>
              </select>
            </label>

            <label className="block text-xs font-bold text-stone-700">
              Initial Storage Tier
              <select
                value={storageTier}
                onChange={(e) => setStorageTier(e.target.value as StorageTierType)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-semibold text-stone-900"
              >
                <option value="evaporative">Evaporative Store (₹8.5/q/d)</option>
                <option value="zecc">ZECC Brick Chamber (₹5/q/d)</option>
                <option value="ambient">Ambient Farm Shade (₹0)</option>
                <option value="solar">Solar Cooling Hub (₹18/q/d)</option>
                <option value="cold">Cold Storage (₹36/q/d)</option>
              </select>
            </label>

            <label className="block text-xs font-bold text-stone-700">
              Target Mandi
              <select
                value={destinationId}
                onChange={(e) => setDestinationId(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm font-semibold text-stone-900"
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
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#14532d] px-5 text-sm font-extrabold text-white shadow-md transition hover:bg-emerald-800 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{copy.submitBtn}</span>
          </button>
        </form>
      </div>

      {/* RIGHT: Live Vernacular WhatsApp Bot Simulator */}
      <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl xl:col-span-5">
        <div className="flex items-center justify-between border-b border-emerald-900/50 bg-[#075e54] px-4 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-400/20">
              <MessageCircle className="h-5 w-5 text-emerald-200" />
            </div>
            <div>
              <div className="text-sm font-extrabold">ShelfZero Kisan WhatsApp Bot</div>
              <div className="text-[11px] text-emerald-100">
                Online • Real-Time Crisis Alerts &amp; 1-Tap Rescue Approval
              </div>
            </div>
          </div>
          <span className="rounded-full bg-emerald-950/60 px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-emerald-200">
            {language.toUpperCase()}
          </span>
        </div>

        {/* Chat Stream */}
        <div className="flex-1 space-y-3 overflow-y-auto bg-[#0b141a] p-4 max-h-[540px] min-h-[420px]">
          {whatsappMessages.length === 0 ? (
            <div className="my-12 rounded-xl border border-slate-800 bg-slate-900/80 p-4 text-center text-xs text-slate-400">
              <p className="font-semibold text-slate-200">No messages yet in this session.</p>
              <p className="mt-1">
                Log a harvest on the left OR click <strong>⚡ Compressor +12°C</strong> in the Top Bar to receive an instant Marathi/Hindi rescue alert here!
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
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow ${
                      isInbound
                        ? 'rounded-br-none bg-[#005c4b] text-emerald-50'
                        : 'rounded-bl-none border border-slate-800 bg-[#202c33] text-slate-100'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-3 font-mono text-[10px] text-emerald-300/90">
                      <span>{msg.farmer_name} ({msg.lot_id})</span>
                      <button
                        type="button"
                        onClick={() => speakText(getMsgBody(msg))}
                        className="text-slate-300 hover:text-white"
                        title="Read message aloud"
                      >
                        🔊
                      </button>
                    </div>
                    <p>{getMsgBody(msg)}</p>

                    {!isInbound && !msg.approved && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void approveWhatsAppRescue(msg.lot_id, msg.recommended_tier ?? 1)}
                        className="mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950 shadow hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          Tap &apos;1&apos; — Approve Tier {msg.recommended_tier ?? 1} Rescue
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
          <div className="border-t border-slate-800 bg-slate-900/95 px-3.5 py-2 text-[11px] text-amber-300">
            {chatNotice}
          </div>
        )}
        <form
          onSubmit={(e) => void handleChatSend(e)}
          className="flex items-center gap-2 border-t border-slate-800 bg-[#1f2c34] p-3"
        >
          <input
            type="text"
            value={chatReply}
            onChange={(e) => setChatReply(e.target.value)}
            placeholder="Type '1' and press Enter to approve active rescue..."
            className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-[#2a3942] px-3.5 text-xs text-white placeholder-slate-400 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 hover:bg-emerald-400"
            title="Send Bot Reply"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
};

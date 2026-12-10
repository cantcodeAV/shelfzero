import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Building2,
  Clock,
  Flame,
  QrCode,
  Scale,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { KpiStrip } from '../components/judge/KpiStrip';
import { ColdChainHeatMap } from '../components/map/ColdChainHeatMap';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { HorizonLedgerResponse } from '../types/shelfzero';

const HORIZONS = [
  { h: 0, label: 'Now (Live)' },
  { h: 12, label: '+12 Hours' },
  { h: 24, label: '+24 Hours' },
  { h: 48, label: '+48 Hours' },
];

export const VerifyPage: React.FC = () => {
  const {
    lots,
    kpis: liveKpis,
    counterfactualLedger,
    gapHeatmap,
    secondaryBuyers,
  } = useShelfZeroState();
  const navigate = useNavigate();

  const [horizonH, setHorizonH] = useState<number>(0);
  const [horizonData, setHorizonData] = useState<HorizonLedgerResponse | null>(null);
  const [buyerTierFilter, setBuyerTierFilter] = useState<number | 'all'>('all');

  // Refetch horizon ledger when horizon changes or corridor KPIs/lot count mutate (not on every 2s tick)
  useEffect(() => {
    void shelfZeroApi
      .getHorizonLedger(horizonH)
      .then((res) => setHorizonData(res))
      .catch(() => {
        // fallback gracefully to live snapshot
      });
  }, [horizonH, lots.length, liveKpis?.loss_avoided_inr, liveKpis?.transport_cost_per_q]);

  const activeKpis = horizonData?.kpis ?? liveKpis;
  const rows = horizonData?.rows ?? counterfactualLedger;
  const filteredBuyers =
    buyerTierFilter === 'all'
      ? secondaryBuyers
      : secondaryBuyers.filter((b) => b.tier === buyerTierFilter);

  return (
    <div className="space-y-5 p-4">
      {/* TOP BAR: WHAT-IF TIME SCRUBBER (Now -> +12h -> +24h -> +48h) */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-emerald-400" />
              <h1 className="text-base font-extrabold text-white">
                Counterfactual What-If Time Scrubber &amp; 7-KPI Impact Ledger
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Compares Shadow Naive Baseline (ambient shade + solo ₹316/q trips + unmanaged faults) vs. ShelfZero across the corridor
            </p>
          </div>

          <div className="flex rounded-xl border border-slate-700 bg-slate-950 p-1">
            {HORIZONS.map((item) => (
              <button
                key={item.h}
                onClick={() => setHorizonH(item.h)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-extrabold transition ${
                  horizonH === item.h
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <KpiStrip kpis={activeKpis} />
        </div>

        {/* Naive vs ShelfZero Horizon Divergence Chart */}
        {horizonData && (
          <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="h-56 rounded-xl border border-slate-800 bg-slate-950 p-3 xl:col-span-8">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={horizonData.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={10}
                    tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      fontSize: '11px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="naive_net_inr"
                    name="Shadow Naive Baseline (₹)"
                    fill="#64748b"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="shelfzero_net_inr"
                    name="ShelfZero Realization (₹)"
                    fill="#10b981"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-4 xl:col-span-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  Corridor Net Gain @ {horizonH === 0 ? 'Now' : `+${horizonH}h`}
                </span>
                <div className="mt-1 font-mono text-2xl font-black text-emerald-400">
                  +₹
                  {Math.max(
                    0,
                    horizonData.shelfzero_total_inr - horizonData.naive_total_inr,
                  ).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  ShelfZero preserves{' '}
                  <strong className="text-white">
                    ₹{horizonData.shelfzero_total_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </strong>{' '}
                  vs.{' '}
                  <strong className="text-slate-400">
                    ₹{horizonData.naive_total_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </strong>{' '}
                  under uncoordinated ambient baseline.
                </p>
              </div>
              <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-xs text-slate-300">
                <div className="flex justify-between">
                  <span>Food Rescued from Waste:</span>
                  <strong className="font-mono text-emerald-300">
                    {horizonData.kpis.loss_avoided_kg.toLocaleString('en-IN')} kg
                  </strong>
                </div>
                <div className="mt-1 flex justify-between">
                  <span>Projected Spoilage Rate:</span>
                  <strong className="font-mono text-sky-300">
                    {horizonData.kpis.spoilage_rate_pct.toFixed(1)}%
                  </strong>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* MIDDLE: LOT-BY-LOT COUNTERFACTUAL LOSS-AVOIDED LEDGER */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scale className="h-5 w-5 text-sky-400" />
            <h2 className="text-sm font-extrabold text-white">
              Lot-by-Lot Counterfactual Loss-Avoided Ledger ({rows.length} Batches)
            </h2>
          </div>
          <span className="text-xs text-slate-400">Click any lot to verify SHA-256 QR Passport</span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/70 text-[10px] font-bold uppercase text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Lot ID</th>
                <th className="px-3 py-2.5">Farmer &amp; Crop</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Naive Spoilage</th>
                <th className="px-3 py-2.5">ShelfZero Spoilage</th>
                <th className="px-3 py-2.5">Naive Net (₹)</th>
                <th className="px-3 py-2.5">ShelfZero Net (₹)</th>
                <th className="px-3 py-2.5">Loss Avoided</th>
                <th className="px-3 py-2.5">QR Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {rows.map((r) => (
                <tr key={r.lot_id} className="hover:bg-slate-900/60">
                  <td className="px-3 py-2.5 font-bold text-white">{r.lot_id}</td>
                  <td className="px-3 py-2.5 font-sans">
                    <span className="text-slate-200">{r.farmer_name}</span> •{' '}
                    <span className="capitalize text-slate-400">
                      {r.crop} ({r.quantity_q}q)
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        r.status === 'RESCUED'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : r.risk_status === 'RED'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-rose-300">{r.baseline_spoilage_pct.toFixed(1)}%</td>
                  <td className="px-3 py-2.5 text-emerald-300">{r.shelfzero_spoilage_pct.toFixed(1)}%</td>
                  <td className="px-3 py-2.5 text-slate-400">
                    ₹{r.baseline_net_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </td>
                  <td className="px-3 py-2.5 font-bold text-white">
                    ₹{r.shelfzero_net_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </td>
                  <td className="px-3 py-2.5 font-bold text-emerald-400">
                    +₹{Math.max(0, r.delta_inr).toLocaleString('en-IN', { maximumFractionDigits: 0 })} ({r.kg_saved}kg)
                  </td>
                  <td className="px-3 py-2.5">
                    <button
                      onClick={() => navigate(`/passport/${r.lot_id}`)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 font-sans text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <QrCode className="h-3 w-3" />
                      <span>Verify</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* BOTTOM SPLIT: NASHIK COLD-CHAIN GAP HEAT MAP + SECONDARY SALVAGE DIRECTORY */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left 6 cols: Surplus vs Cold-Chain Capacity Gap Heat Map */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 xl:col-span-6">
          <div className="mb-3 flex items-center gap-2">
            <Flame className="h-5 w-5 text-rose-400" />
            <div>
              <h2 className="text-sm font-extrabold text-white">
                Nashik District Surplus vs. Cold-Chain Gap Heat Map
              </h2>
              <p className="text-xs text-slate-400">
                Pinpoints underserved production talukas requiring decentralized ZECC / Evaporative hubs
              </p>
            </div>
          </div>

          <ColdChainHeatMap blocks={gapHeatmap} buyers={secondaryBuyers} />

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {gapHeatmap.map((g) => (
              <div key={g.block} className="rounded-xl border border-slate-800 bg-slate-950 p-2.5 text-xs">
                <div className="flex items-center justify-between font-bold text-white">
                  <span className="truncate">{g.block}</span>
                  <span
                    className={`rounded px-1.5 py-0.2 text-[9px] font-extrabold ${
                      g.gap_severity === 'CRITICAL'
                        ? 'bg-rose-500/20 text-rose-300'
                        : g.gap_severity === 'HIGH'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-sky-500/20 text-sky-300'
                    }`}
                  >
                    {g.gap_severity}
                  </span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">
                  Gap: <strong className="text-rose-300">{g.gap_q}q/d</strong> ({g.primary_crop})
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Right 6 cols: Verified Secondary-Channel Salvage Directory */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 xl:col-span-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-emerald-400" />
              <div>
                <h2 className="text-sm font-extrabold text-white">
                  Secondary-Channel Salvage Directory ({filteredBuyers.length})
                </h2>
                <p className="text-xs text-slate-400">
                  Pre-contracted hyperlocal kitchens (&lt;30 km), pulp/dehydration plants &amp; zero-waste food banks
                </p>
              </div>
            </div>

            <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px] font-bold">
              {(
                [
                  ['all', 'All'],
                  [2, 'Tier 2 (<30km)'],
                  [3, 'Tier 3 (Process)'],
                  [4, 'Tier 4 (FoodBank)'],
                ] as const
              ).map(([t, lbl]) => (
                <button
                  key={String(t)}
                  onClick={() => setBuyerTierFilter(t)}
                  className={`rounded px-2 py-1 ${
                    buyerTierFilter === t
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
            {filteredBuyers.map((b) => (
              <div
                key={b.buyer_id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                      TIER {b.tier}
                    </span>
                    <span className="font-bold text-white">{b.name}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Category: <span className="capitalize text-slate-200">{b.category.replace('_', ' ')}</span> •
                    Intake: <strong className="text-white">{b.intake_capacity_q}q</strong> • Contact:{' '}
                    <span className="font-mono">{b.contact}</span>
                  </div>
                </div>

                <div className="text-right font-mono text-[11px]">
                  {Object.entries(b.offer_inr_per_q).map(([crop, price]) => (
                    <div key={crop} className="text-emerald-300">
                      <span className="capitalize text-slate-400">{crop}:</span> ₹{price}/q
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

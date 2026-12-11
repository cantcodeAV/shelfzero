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
    <div className="w-full space-y-4 p-4 sm:p-5">
      {/* TOP: TIME SCRUBBER & EARNINGS IMPACT */}
      <section className="rounded-sm border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-soil" />
              <h1 className="font-heading text-2xl font-semibold tracking-tight text-soil">
                Earnings Saved &amp; Corridor Impact
              </h1>
            </div>
            <p className="mt-1 text-base text-ink-muted">
              Compares usual open-shade selling + solo ₹316/q trips against ShelfZero guidance
            </p>
          </div>

          <div className="flex flex-wrap rounded-sm border border-border bg-bg p-1">
            {HORIZONS.map((item) => (
              <button
                key={item.h}
                type="button"
                onClick={() => setHorizonH(item.h)}
                className={`min-h-[44px] rounded-sm px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                  horizonH === item.h
                    ? 'bg-moss text-surface'
                    : 'bg-surface text-soil hover:bg-soil-tint'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5">
          <KpiStrip kpis={activeKpis} />
        </div>

        {horizonData && (
          <div className="mt-4 grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
            <div className="h-64 rounded-sm border border-border bg-bg p-3 xl:col-span-8">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={horizonData.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DCE7D3" />
                  <XAxis dataKey="label" stroke="#4E6454" fontSize={13} />
                  <YAxis
                    stroke="#4E6454"
                    fontSize={12}
                    tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#DCE7D3',
                      fontSize: '13px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '13px' }} />
                  <Bar
                    dataKey="naive_net_inr"
                    name="Usual Baseline (₹)"
                    fill="#4E6454"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="shelfzero_net_inr"
                    name="With ShelfZero (₹)"
                    fill="#356B3D"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="flex flex-col justify-between rounded-sm border border-moss/30 bg-moss-tint p-5 xl:col-span-4">
              <div>
                <span className="text-sm font-semibold text-moss">
                  Extra Earnings ({horizonH === 0 ? 'Now' : `+${horizonH}h`})
                </span>
                <div className="mt-1 tabular-nums text-2xl font-semibold text-moss">
                  +₹
                  {Math.max(
                    0,
                    horizonData.shelfzero_total_inr - horizonData.naive_total_inr,
                  ).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </div>
                <p className="mt-2 text-base text-ink">
                  ShelfZero keeps{' '}
                  <strong>
                    ₹{horizonData.shelfzero_total_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </strong>{' '}
                  vs{' '}
                  <strong className="text-ink-muted">
                    ₹{horizonData.naive_total_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </strong>{' '}
                  without planning.
                </p>
              </div>
              <div className="mt-4 space-y-1.5 rounded-sm border border-border bg-surface p-3.5 text-sm text-ink">
                <div className="flex justify-between">
                  <span className="text-ink-muted">Crop saved from waste:</span>
                  <strong className="tabular-nums text-moss">
                    {horizonData.kpis.loss_avoided_kg.toLocaleString('en-IN')} kg
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Projected spoilage:</span>
                  <strong className="tabular-nums text-brick">
                    {horizonData.kpis.spoilage_rate_pct.toFixed(1)}%
                  </strong>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* MIDDLE: BATCH-BY-BATCH SAVINGS TABLE */}
      <section className="rounded-sm border border-border bg-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Scale className="h-5 w-5 text-soil" />
            <h2 className="font-heading text-lg font-semibold text-soil">
              Batch-by-Batch Savings ({rows.length} Batches)
            </h2>
          </div>
          <span className="text-sm text-ink-muted">Tap Verify to open the safe crop record</span>
        </div>

        <div className="overflow-x-auto rounded-sm border border-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-soil-tint font-semibold text-soil">
              <tr>
                <th className="px-3 py-2.5">Batch</th>
                <th className="px-3 py-2.5">Farmer &amp; Crop</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Usual Loss</th>
                <th className="px-3 py-2.5">ShelfZero Loss</th>
                <th className="px-3 py-2.5">Usual ₹</th>
                <th className="px-3 py-2.5">ShelfZero ₹</th>
                <th className="px-3 py-2.5">Extra Earned</th>
                <th className="px-3 py-2.5">Record</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums text-ink">
              {rows.map((r) => (
                <tr key={r.lot_id} className="hover:bg-bg">
                  <td className="px-3 py-3 font-bold">{r.lot_id}</td>
                  <td className="px-3 py-3 font-sans">
                    <span className="font-medium text-ink">{r.farmer_name}</span> •{' '}
                    <span className="capitalize text-ink-muted">
                      {r.crop} ({r.quantity_q}q)
                    </span>
                  </td>
                  <td className="px-3 py-3 font-sans">
                    <span
                      className={`rounded-sm px-2 py-0.5 text-sm font-semibold ${
                        r.status === 'RESCUED'
                          ? 'bg-moss-tint text-moss'
                          : r.risk_status === 'RED'
                          ? 'bg-brick-tint text-brick'
                          : 'bg-soil-tint text-soil'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-brick">{r.baseline_spoilage_pct.toFixed(1)}%</td>
                  <td className="px-3 py-3 text-moss">{r.shelfzero_spoilage_pct.toFixed(1)}%</td>
                  <td className="px-3 py-3 text-ink-muted">
                    ₹{r.baseline_net_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </td>
                  <td className="px-3 py-3 font-bold text-ink">
                    ₹{r.shelfzero_net_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </td>
                  <td className="px-3 py-3 font-bold text-moss">
                    +₹{Math.max(0, r.delta_inr).toLocaleString('en-IN', { maximumFractionDigits: 0 })} ({r.kg_saved}kg)
                  </td>
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => navigate(`/passport/${r.lot_id}`)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm border border-soil bg-surface px-3 py-1 font-sans text-sm font-semibold text-soil hover:bg-soil-tint"
                    >
                      <QrCode className="h-4 w-4" />
                      <span>Verify</span>
                      <ArrowUpRight className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* BOTTOM SPLIT: STORAGE SHORTAGE MAP + BACKUP BUYERS */}
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
        <section className="flex flex-col rounded-sm border border-border bg-surface p-4 sm:p-5 xl:col-span-6">
          <div className="mb-3 flex items-center gap-2">
            <Flame className="h-5 w-5 text-ochre" />
            <div>
              <h2 className="font-heading text-lg font-semibold text-soil">
                Nashik Storage Shortage Map
              </h2>
              <p className="text-sm text-ink-muted">
                Areas where daily harvest exceeds local cooling capacity
              </p>
            </div>
          </div>

          <ColdChainHeatMap blocks={gapHeatmap} buyers={secondaryBuyers} />

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {gapHeatmap.map((g) => (
              <div key={g.block} className="rounded-sm border border-border bg-bg p-3 text-sm">
                <div className="flex items-center justify-between gap-1 font-bold text-ink">
                  <span className="truncate">{g.block}</span>
                  <span
                    className={`rounded-sm px-2 py-0.5 text-sm font-semibold ${
                      g.gap_severity === 'CRITICAL'
                        ? 'bg-brick-tint text-brick'
                        : g.gap_severity === 'HIGH'
                        ? 'bg-ochre-tint text-ochre'
                        : 'bg-moss-tint text-moss'
                    }`}
                  >
                    {g.gap_severity}
                  </span>
                </div>
                <div className="mt-1 tabular-nums text-sm text-ink-muted">
                  Gap: <strong className="text-brick">{g.gap_q}q/d</strong> ({g.primary_crop})
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col rounded-sm border border-border bg-surface p-4 sm:p-5 xl:col-span-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-soil" />
              <div>
                <h2 className="font-heading text-lg font-semibold text-soil">
                  Backup Buyers &amp; Processing Plants ({filteredBuyers.length})
                </h2>
                <p className="text-sm text-ink-muted">
                  Nearby buyers (&lt;30 km), processing plants &amp; food banks
                </p>
              </div>
            </div>

            <div className="flex flex-wrap rounded-sm border border-border bg-bg p-1 text-sm font-semibold">
              {(
                [
                  ['all', 'All'],
                  [2, 'Nearby (<30km)'],
                  [3, 'Processing'],
                  [4, 'Food Bank'],
                ] as const
              ).map(([t, lbl]) => (
                <button
                  key={String(t)}
                  type="button"
                  onClick={() => setBuyerTierFilter(t)}
                  className={`min-h-[38px] rounded-sm px-2.5 py-1 transition-colors ${
                    buyerTierFilter === t
                      ? 'bg-moss text-surface'
                      : 'bg-surface text-soil hover:bg-soil-tint'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-[380px] flex-1 space-y-2.5 overflow-y-auto pr-1">
            {filteredBuyers.map((b) => (
              <div
                key={b.buyer_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-bg p-3.5 text-sm"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-sm bg-soil-tint px-2 py-0.5 tabular-nums text-sm font-semibold text-soil">
                      Option {b.tier}
                    </span>
                    <span className="text-base font-bold text-ink">{b.name}</span>
                  </div>
                  <div className="mt-1 text-sm text-ink-muted">
                    <span className="capitalize text-ink">{b.category.replace('_', ' ')}</span> • Capacity:{' '}
                    <strong className="text-ink">{b.intake_capacity_q}q</strong> • Contact:{' '}
                    <span className="tabular-nums">{b.contact}</span>
                  </div>
                </div>

                <div className="text-right tabular-nums text-sm">
                  {Object.entries(b.offer_inr_per_q).map(([crop, price]) => (
                    <div key={crop} className="font-semibold text-moss">
                      <span className="capitalize font-normal text-ink-muted">{crop}:</span> ₹{price}/q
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

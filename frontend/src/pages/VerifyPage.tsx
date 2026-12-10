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
    <div className="space-y-6 p-4 sm:p-6">
      {/* TOP: TIME SCRUBBER & EARNINGS IMPACT */}
      <section className="rounded-lg border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-brand" />
              <h1 className="text-xl font-bold text-ink sm:text-2xl">
                Earnings Saved &amp; Corridor Impact
              </h1>
            </div>
            <p className="mt-1 text-base text-ink-muted">
              Compares usual open-shade selling + solo ₹316/q trips against ShelfZero guidance
            </p>
          </div>

          <div className="flex flex-wrap rounded-md border border-line bg-canvas p-1">
            {HORIZONS.map((item) => (
              <button
                key={item.h}
                type="button"
                onClick={() => setHorizonH(item.h)}
                className={`min-h-[44px] rounded-md px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                  horizonH === item.h
                    ? 'bg-brand text-white'
                    : 'text-ink-muted hover:text-ink'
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
          <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="h-60 rounded-lg border border-line bg-canvas p-3 xl:col-span-8">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={horizonData.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E0D8" />
                  <XAxis dataKey="label" stroke="#57554E" fontSize={13} />
                  <YAxis
                    stroke="#57554E"
                    fontSize={12}
                    tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E0D8',
                      fontSize: '13px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '13px' }} />
                  <Bar
                    dataKey="naive_net_inr"
                    name="Usual Baseline (₹)"
                    fill="#A9A497"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="shelfzero_net_inr"
                    name="With ShelfZero (₹)"
                    fill="#1F4D3A"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="flex flex-col justify-between rounded-lg border border-brand-border bg-brand-tint p-5 xl:col-span-4">
              <div>
                <span className="text-sm font-semibold text-brand">
                  Extra Earnings ({horizonH === 0 ? 'Now' : `+${horizonH}h`})
                </span>
                <div className="mt-1 font-mono text-3xl font-bold text-brand">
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
              <div className="mt-4 space-y-1.5 rounded-md border border-brand-border bg-surface p-3.5 text-sm text-ink">
                <div className="flex justify-between">
                  <span className="text-ink-muted">Crop saved from waste:</span>
                  <strong className="font-mono text-brand">
                    {horizonData.kpis.loss_avoided_kg.toLocaleString('en-IN')} kg
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Projected spoilage:</span>
                  <strong className="font-mono text-ink">
                    {horizonData.kpis.spoilage_rate_pct.toFixed(1)}%
                  </strong>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* MIDDLE: BATCH-BY-BATCH SAVINGS TABLE */}
      <section className="rounded-lg border border-line bg-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Scale className="h-5 w-5 text-brand" />
            <h2 className="text-lg font-bold text-ink">
              Batch-by-Batch Savings ({rows.length} Batches)
            </h2>
          </div>
          <span className="text-sm text-ink-muted">Tap Verify to open the safe crop record</span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-canvas font-semibold text-ink-muted">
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
            <tbody className="divide-y divide-line font-mono text-ink">
              {rows.map((r) => (
                <tr key={r.lot_id} className="hover:bg-canvas/60">
                  <td className="px-3 py-3 font-bold">{r.lot_id}</td>
                  <td className="px-3 py-3 font-sans">
                    <span className="font-medium text-ink">{r.farmer_name}</span> •{' '}
                    <span className="capitalize text-ink-muted">
                      {r.crop} ({r.quantity_q}q)
                    </span>
                  </td>
                  <td className="px-3 py-3 font-sans">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-sm font-semibold ${
                        r.status === 'RESCUED'
                          ? 'border-brand-border bg-brand-tint text-brand'
                          : r.risk_status === 'RED'
                          ? 'border-danger-border bg-danger-tint text-danger'
                          : 'border-line bg-canvas text-ink'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-danger">{r.baseline_spoilage_pct.toFixed(1)}%</td>
                  <td className="px-3 py-3 text-brand">{r.shelfzero_spoilage_pct.toFixed(1)}%</td>
                  <td className="px-3 py-3 text-ink-muted">
                    ₹{r.baseline_net_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </td>
                  <td className="px-3 py-3 font-bold text-ink">
                    ₹{r.shelfzero_net_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </td>
                  <td className="px-3 py-3 font-bold text-brand">
                    +₹{Math.max(0, r.delta_inr).toLocaleString('en-IN', { maximumFractionDigits: 0 })} ({r.kg_saved}kg)
                  </td>
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => navigate(`/passport/${r.lot_id}`)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-brand-border bg-brand-tint px-3 py-1 font-sans text-sm font-semibold text-brand hover:bg-brand hover:text-white"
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
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="rounded-lg border border-line bg-surface p-5 xl:col-span-6">
          <div className="mb-3 flex items-center gap-2">
            <Flame className="h-5 w-5 text-warn" />
            <div>
              <h2 className="text-lg font-bold text-ink">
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
              <div key={g.block} className="rounded-md border border-line bg-canvas p-3 text-sm">
                <div className="flex items-center justify-between gap-1 font-bold text-ink">
                  <span className="truncate">{g.block}</span>
                  <span
                    className={`rounded px-2 py-0.5 text-sm font-semibold ${
                      g.gap_severity === 'CRITICAL'
                        ? 'bg-danger-tint text-danger'
                        : g.gap_severity === 'HIGH'
                        ? 'bg-warn-tint text-warn'
                        : 'bg-brand-tint text-brand'
                    }`}
                  >
                    {g.gap_severity}
                  </span>
                </div>
                <div className="mt-1 font-mono text-sm text-ink-muted">
                  Gap: <strong className="text-danger">{g.gap_q}q/d</strong> ({g.primary_crop})
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-lg border border-line bg-surface p-5 xl:col-span-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-brand" />
              <div>
                <h2 className="text-lg font-bold text-ink">
                  Backup Buyers &amp; Processing Plants ({filteredBuyers.length})
                </h2>
                <p className="text-sm text-ink-muted">
                  Nearby buyers (&lt;30 km), processing plants &amp; food banks
                </p>
              </div>
            </div>

            <div className="flex flex-wrap rounded-md border border-line bg-canvas p-1 text-sm font-semibold">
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
                  className={`min-h-[38px] rounded-md px-2.5 py-1 transition-colors ${
                    buyerTierFilter === t
                      ? 'bg-brand text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[440px] space-y-2.5 overflow-y-auto pr-1">
            {filteredBuyers.map((b) => (
              <div
                key={b.buyer_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-canvas p-3.5 text-sm"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-brand-border bg-brand-tint px-2 py-0.5 font-mono text-sm font-semibold text-brand">
                      Option {b.tier}
                    </span>
                    <span className="text-base font-bold text-ink">{b.name}</span>
                  </div>
                  <div className="mt-1 text-sm text-ink-muted">
                    <span className="capitalize text-ink">{b.category.replace('_', ' ')}</span> • Capacity:{' '}
                    <strong className="text-ink">{b.intake_capacity_q}q</strong> • Contact:{' '}
                    <span className="font-mono">{b.contact}</span>
                  </div>
                </div>

                <div className="text-right font-mono text-sm">
                  {Object.entries(b.offer_inr_per_q).map(([crop, price]) => (
                    <div key={crop} className="font-semibold text-brand">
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

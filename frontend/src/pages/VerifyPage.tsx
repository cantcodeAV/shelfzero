import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { HorizonLedgerResponse } from '../types/shelfzero';
import { friendlyStatus } from '../utils/friendlyNames';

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
  } = useShelfZeroState();
  const navigate = useNavigate();

  const [horizonH, setHorizonH] = useState<number>(0);
  const [horizonData, setHorizonData] = useState<HorizonLedgerResponse | null>(null);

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

  return (
    <div className="w-full space-y-4 p-4 sm:p-5">
      {/* TOP: TIME SCRUBBER & EARNINGS IMPACT */}
      <section className="rounded-lg border border-border/80 bg-surface p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-ochre-tint px-2.5 py-0.5 font-mono text-xs font-bold text-ochre">
              An estimate: without and with ShelfZero
            </div>
            <h1 className="sz-display text-2xl font-bold text-soil sm:text-3xl">
              Food and money saved
            </h1>
          </div>

          <select
            aria-label="How far ahead"
            value={horizonH}
            onChange={(e) => setHorizonH(Number(e.target.value))}
            className="min-h-[44px] rounded-full border border-border bg-bg px-4 py-1.5 text-sm font-semibold text-soil"
          >
            {HORIZONS.map((item) => (
              <option key={item.h} value={item.h}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-5">
          <KpiStrip kpis={activeKpis} />
        </div>

        {horizonData && (
          <div className="mt-4 space-y-2 rounded-md border border-border/80 bg-bg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
              <span className="font-semibold text-ink">
                Money left if you wait
              </span>
              <span>
                ₹0 means the whole crop would spoil by then without cooling.
              </span>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
              <BarChart data={horizonData.timeline}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--sz-border))" />
                <XAxis dataKey="label" stroke="rgb(var(--sz-ink-muted))" fontSize={13} />
                <YAxis
                  stroke="rgb(var(--sz-ink-muted))"
                  fontSize={12}
                  tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgb(var(--sz-surface))',
                    borderColor: 'rgb(var(--sz-border))',
                    color: 'rgb(var(--sz-ink))',
                    fontSize: '13px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '13px', color: 'rgb(var(--sz-ink))' }} />
                <Bar isAnimationActive={false}
                  dataKey="naive_net_inr"
                  name="Without ShelfZero (₹)"
                  fill="rgb(var(--sz-ink-muted))"
                  radius={[4, 4, 0, 0]}
                />
                <Bar isAnimationActive={false}
                  dataKey="shelfzero_net_inr"
                  name="With ShelfZero (₹)"
                  fill="rgb(var(--sz-moss))"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
            </div>
          </div>
        )}
      </section>

      {/* MIDDLE: BATCH-BY-BATCH SAVINGS TABLE */}
      <section className="rounded-lg border border-border/80 bg-surface p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-semibold text-soil">
            Each crop ({rows.length} crops)
          </h2>
          <span className="text-sm text-ink-muted">Tap Verify to open the safe crop record</span>
        </div>

        <div className="overflow-x-auto rounded-sm border border-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-soil-tint font-semibold text-soil">
              <tr>
                <th className="px-3 py-2.5">Farmer and crop</th>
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
                  <td className="px-3 py-3 font-sans">
                    <span className="font-semibold text-ink">{r.farmer_name}</span> •{' '}
                    <span className="capitalize text-ink-muted">
                      {r.crop} ({r.quantity_q}q)
                    </span>
                  </td>
                  <td className="px-3 py-3 font-sans">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.status === 'RESCUED'
                          ? 'bg-moss-tint text-moss'
                          : r.risk_status === 'RED'
                            ? 'bg-brick-tint text-brick'
                            : 'bg-soil-tint text-soil'
                        }`}
                    >
                      {friendlyStatus(r.status)}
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
                      className="inline-flex min-h-[40px] items-center rounded-full border border-soil bg-surface px-4 py-1 font-sans text-sm font-semibold text-soil hover:bg-soil-tint"
                    >
                      <span>Verify</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

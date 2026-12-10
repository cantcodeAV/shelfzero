import React from 'react';
import {
  CheckCircle2,
  Clock,
  IndianRupee,
  PackageCheck,
  ShieldCheck,
  TrendingDown,
  Truck,
} from 'lucide-react';
import type { KPIs } from '../../types/shelfzero';

export const KpiStrip: React.FC<{ kpis: KPIs | null }> = ({ kpis }) => {
  if (!kpis) return null;

  const cards = [
    {
      label: 'Loss Avoided (vs Naive)',
      value: `₹${kpis.loss_avoided_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      sub: `${kpis.loss_avoided_kg.toLocaleString('en-IN')} kg food saved`,
      icon: ShieldCheck,
      accent: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/5',
    },
    {
      label: 'Corridor Spoilage Rate',
      value: `${kpis.spoilage_rate_pct.toFixed(1)}%`,
      sub: 'Baseline ~17.5% ambient',
      icon: TrendingDown,
      accent: 'text-sky-400 border-slate-800 bg-slate-900/90',
    },
    {
      label: 'Net Realization',
      value: `₹${kpis.net_realization_inr_per_q.toLocaleString('en-IN', { maximumFractionDigits: 0 })}/q`,
      sub: 'Risk-adjusted net payout',
      icon: IndianRupee,
      accent: 'text-emerald-300 border-slate-800 bg-slate-900/90',
    },
    {
      label: 'Pooled Freight Cost',
      value: `₹${kpis.transport_cost_per_q.toFixed(0)}/q`,
      sub: kpis.transport_cost_per_q <= 210 ? '−37% OR-Tools active' : 'Solo baseline ₹316/q',
      icon: Truck,
      accent:
        kpis.transport_cost_per_q <= 210
          ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/5'
          : 'text-amber-300 border-slate-800 bg-slate-900/90',
    },
    {
      label: 'Vehicle Fill Rate',
      value: `${kpis.vehicle_fill_rate_pct.toFixed(0)}%`,
      sub: 'Active LCV fleet util',
      icon: PackageCheck,
      accent: 'text-indigo-300 border-slate-800 bg-slate-900/90',
    },
    {
      label: 'On-Time Within RSL',
      value: `${kpis.on_time_within_rsl_pct.toFixed(0)}%`,
      sub: 'RSL > Arrival ETA',
      icon: CheckCircle2,
      accent:
        kpis.on_time_within_rsl_pct >= 95
          ? 'text-emerald-400 border-slate-800 bg-slate-900/90'
          : 'text-rose-400 border-rose-500/40 bg-rose-500/10',
    },
    {
      label: 'Alert-to-Action Latency',
      value: kpis.alert_to_action_sec > 0 ? `${kpis.alert_to_action_sec.toFixed(1)}s` : 'Ready',
      sub: 'Autonomous cascade SLA',
      icon: Clock,
      accent: 'text-amber-300 border-slate-800 bg-slate-900/90',
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <div
            key={c.label}
            className={`rounded-xl border px-3 py-2 transition ${c.accent}`}
          >
            <div className="flex items-center justify-between">
              <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {c.label}
              </span>
              <Icon className="h-3.5 w-3.5 shrink-0 opacity-85" />
            </div>
            <div className="mt-0.5 font-mono text-base font-extrabold text-white">{c.value}</div>
            <div className="truncate text-[10px] text-slate-400">{c.sub}</div>
          </div>
        );
      })}
    </div>
  );
};

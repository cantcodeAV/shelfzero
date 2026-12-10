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
      label: 'Extra Earnings Saved',
      value: `₹${kpis.loss_avoided_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      sub: `${kpis.loss_avoided_kg.toLocaleString('en-IN')} kg crop saved`,
      icon: ShieldCheck,
      highlight: true,
    },
    {
      label: 'Spoilage Rate',
      value: `${kpis.spoilage_rate_pct.toFixed(1)}%`,
      sub: 'Usual loss ~17.5%',
      icon: TrendingDown,
      highlight: false,
    },
    {
      label: 'Average Net Price',
      value: `₹${kpis.net_realization_inr_per_q.toLocaleString('en-IN', { maximumFractionDigits: 0 })}/q`,
      sub: 'After transport & fees',
      icon: IndianRupee,
      highlight: false,
    },
    {
      label: 'Shared Truck Cost',
      value: `₹${kpis.transport_cost_per_q.toFixed(0)}/q`,
      sub: kpis.transport_cost_per_q <= 210 ? 'Shared truck active' : 'Solo truck ₹316/q',
      icon: Truck,
      highlight: kpis.transport_cost_per_q <= 210,
    },
    {
      label: 'Truck Fill Rate',
      value: `${kpis.vehicle_fill_rate_pct.toFixed(0)}%`,
      sub: 'Active truck load',
      icon: PackageCheck,
      highlight: false,
    },
    {
      label: 'Arriving Fresh',
      value: `${kpis.on_time_within_rsl_pct.toFixed(0)}%`,
      sub: 'Freshness > travel time',
      icon: CheckCircle2,
      warn: kpis.on_time_within_rsl_pct < 95,
    },
    {
      label: 'Alert Response',
      value: kpis.alert_to_action_sec > 0 ? `${kpis.alert_to_action_sec.toFixed(1)}s` : 'Ready',
      sub: 'Time to act on alert',
      icon: Clock,
      highlight: false,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
      {cards.map((c) => {
        const Icon = c.icon;
        const borderClass = c.warn
          ? 'border-danger-border bg-danger-tint'
          : c.highlight
          ? 'border-brand-border bg-brand-tint/60'
          : 'border-line bg-surface';
        return (
          <div key={c.label} className={`rounded-lg border px-4 py-3 ${borderClass}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium text-ink-muted">{c.label}</span>
              <Icon className={`h-4 w-4 shrink-0 ${c.warn ? 'text-danger' : 'text-brand'}`} />
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-ink">{c.value}</div>
            <div className="truncate text-sm text-ink-muted">{c.sub}</div>
          </div>
        );
      })}
    </div>
  );
};

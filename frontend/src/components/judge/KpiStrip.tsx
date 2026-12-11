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
      valueColor: 'text-moss',
    },
    {
      label: 'Spoilage Rate',
      value: `${kpis.spoilage_rate_pct.toFixed(1)}%`,
      sub: 'Usual loss ~17.5%',
      icon: TrendingDown,
      valueColor: 'text-brick',
    },
    {
      label: 'Average Net Price',
      value: `₹${kpis.net_realization_inr_per_q.toLocaleString('en-IN', { maximumFractionDigits: 0 })}/q`,
      sub: 'After transport & fees',
      icon: IndianRupee,
      valueColor: 'text-ink',
    },
    {
      label: 'Shared Truck Cost',
      value: `₹${kpis.transport_cost_per_q.toFixed(0)}/q`,
      sub: kpis.transport_cost_per_q <= 210 ? 'Shared truck active' : 'Solo truck ₹316/q',
      icon: Truck,
      valueColor: kpis.transport_cost_per_q <= 210 ? 'text-moss' : 'text-ink',
    },
    {
      label: 'Truck Fill Rate',
      value: `${kpis.vehicle_fill_rate_pct.toFixed(0)}%`,
      sub: 'Active truck load',
      icon: PackageCheck,
      valueColor: 'text-ink',
    },
    {
      label: 'Arriving Fresh',
      value: `${kpis.on_time_within_rsl_pct.toFixed(0)}%`,
      sub: 'Freshness > travel time',
      icon: CheckCircle2,
      valueColor: kpis.on_time_within_rsl_pct >= 95 ? 'text-moss' : 'text-brick',
    },
    {
      label: 'Alert Response',
      value: kpis.alert_to_action_sec > 0 ? `${kpis.alert_to_action_sec.toFixed(1)}s` : 'Ready',
      sub: 'Time to act on alert',
      icon: Clock,
      valueColor: 'text-ink',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((c, idx) => {
        const Icon = c.icon;
        return (
          <div
            key={c.label}
            className={`rounded-sm border border-border bg-surface px-4 py-3 ${
              idx === 0 ? 'sm:col-span-2 lg:col-span-2 bg-moss-tint/35' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-ink-muted">{c.label}</span>
              <Icon className="h-4 w-4 shrink-0 text-moss" />
            </div>
            <div className={`mt-1.5 tabular-nums text-xl font-semibold ${c.valueColor}`}>{c.value}</div>
            <div className="mt-0.5 text-sm text-ink-muted">{c.sub}</div>
          </div>
        );
      })}
    </div>
  );
};

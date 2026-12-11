import React from 'react';
import type { KPIs } from '../../types/shelfzero';

export const KpiStrip: React.FC<{ kpis: KPIs | null }> = ({ kpis }) => {
  if (!kpis) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3, 4, 5, 6].map((idx) => (
          <div
            key={idx}
            className={`rounded-sm border border-border bg-surface px-4 py-3 ${idx === 0 ? 'sm:col-span-2 lg:col-span-2' : ''
              }`}
          >
            <div className="skeleton-bar h-4 w-28" />
            <div className="skeleton-bar mt-2 h-6 w-20" />
            <div className="skeleton-bar mt-1.5 h-3.5 w-32" />
          </div>
        ))}
      </div>
    );
  }

  const cards = [
    {
      label: 'Extra Earnings Saved',
      value: `₹${kpis.loss_avoided_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      sub: `${kpis.loss_avoided_kg.toLocaleString('en-IN')} kg crop saved`,
      valueColor: 'text-moss',
    },
    {
      label: 'Spoilage Rate',
      value: `${kpis.spoilage_rate_pct.toFixed(1)}%`,
      sub: 'Usual loss ~17.5%',
      valueColor: 'text-brick',
    },
    {
      label: 'Average Net Price',
      value: `₹${kpis.net_realization_inr_per_q.toLocaleString('en-IN', { maximumFractionDigits: 0 })}/q`,
      sub: 'After transport & fees',
      valueColor: 'text-ink',
    },
    {
      label: 'Shared Truck Cost',
      value: `₹${kpis.transport_cost_per_q.toFixed(0)}/q`,
      sub: kpis.transport_cost_per_q <= 210 ? 'Shared truck active' : 'Solo truck ₹316/q',
      valueColor: kpis.transport_cost_per_q <= 210 ? 'text-moss' : 'text-ink',
    },
    {
      label: 'Truck Fill Rate',
      value: `${kpis.vehicle_fill_rate_pct.toFixed(0)}%`,
      sub: 'Active truck load',
      valueColor: 'text-ink',
    },
    {
      label: 'Arriving Fresh',
      value: `${kpis.on_time_within_rsl_pct.toFixed(0)}%`,
      sub: 'Freshness > travel time',
      valueColor: kpis.on_time_within_rsl_pct >= 95 ? 'text-moss' : 'text-brick',
    },
    {
      label: 'Alert Response',
      value: kpis.alert_to_action_sec > 0 ? `${kpis.alert_to_action_sec.toFixed(1)}s` : 'Ready',
      sub: 'Time to act on alert',
      valueColor: 'text-ink',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((c, idx) => (
        <div
          key={c.label}
          className={`rounded-sm border border-border bg-surface px-4 py-3 ${idx === 0 ? 'sm:col-span-2 lg:col-span-2 border-moss' : ''
            }`}
        >
          <div className="text-sm font-medium text-ink-muted">{c.label}</div>
          <div className={`mt-1.5 tabular-nums text-xl font-semibold ${c.valueColor}`}>{c.value}</div>
          <div className="mt-0.5 text-sm text-ink-muted">{c.sub}</div>
        </div>
      ))}
    </div>
  );
};

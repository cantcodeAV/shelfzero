import React from 'react';

export type ProvenanceKind =
  | 'LIVE_API'
  | 'LIVE_OBSERVED'
  | 'ACTUAL_LEDGER'
  | 'OFFLINE_SNAPSHOT'
  | 'HISTORICAL'
  | 'FORECAST'
  | 'MODELED_Q10'
  | 'HYPOTHETICAL'
  | 'REAL_WAVEFORM_REPLAY'
  | 'OSRM_ROUTING'
  | 'VERIFIED_CONFIG'
  | 'AUTHORIZED_DEMO_INPUT';

const STYLES: Record<ProvenanceKind, { bg: string; label: string }> = {
  LIVE_API: {
    bg: 'border-moss/35 bg-moss-tint text-moss',
    label: 'Live API Observed',
  },
  LIVE_OBSERVED: {
    bg: 'border-moss/35 bg-moss-tint text-moss',
    label: 'Recent market data',
  },
  ACTUAL_LEDGER: {
    bg: 'border-moss/35 bg-moss-tint text-moss',
    label: 'Actual ledger record',
  },
  OFFLINE_SNAPSHOT: {
    bg: 'border-ochre/40 bg-ochre-tint text-ochre',
    label: 'Offline snapshot',
  },
  HISTORICAL: {
    bg: 'border-border bg-soil-tint text-soil',
    label: 'Historical data',
  },
  FORECAST: {
    bg: 'border-moss/30 bg-moss-tint text-moss',
    label: 'Modeled forecast',
  },
  MODELED_Q10: {
    bg: 'border-ochre/35 bg-ochre-tint text-ochre',
    label: 'Modeled estimate',
  },
  HYPOTHETICAL: {
    bg: 'border-ochre/40 bg-ochre-tint text-ochre',
    label: 'Hypothetical non-mutating',
  },
  REAL_WAVEFORM_REPLAY: {
    bg: 'border-ochre/30 bg-ochre-tint text-ochre',
    label: 'Sensor replay',
  },
  OSRM_ROUTING: {
    bg: 'border-border bg-soil-tint text-soil',
    label: 'Road route estimate',
  },
  VERIFIED_CONFIG: {
    bg: 'border-moss/30 bg-moss-tint text-moss',
    label: 'Verified config',
  },
  AUTHORIZED_DEMO_INPUT: {
    bg: 'border-border bg-bg text-ink-muted',
    label: 'Seeded demo data',
  },
};

export const ProvenanceBadge: React.FC<{
  kind: ProvenanceKind;
  text?: string;
  className?: string;
}> = ({ kind, text, className = '' }) => {
  const cfg = STYLES[kind] ?? STYLES.HISTORICAL;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-semibold ${cfg.bg} ${className}`}
    >
      {text ?? cfg.label}
    </span>
  );
};

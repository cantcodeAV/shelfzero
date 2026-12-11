import React from 'react';

export type ProvenanceKind =
  | 'HISTORICAL'
  | 'FORECAST'
  | 'LIVE_OBSERVED'
  | 'REAL_WAVEFORM_REPLAY'
  | 'OSRM_ROUTING'
  | 'VERIFIED_CONFIG'
  | 'AUTHORIZED_DEMO_INPUT';

const STYLES: Record<ProvenanceKind, { bg: string; label: string }> = {
  HISTORICAL: {
    bg: 'border-border bg-soil-tint text-soil',
    label: 'Historical data',
  },
  FORECAST: {
    bg: 'border-moss/30 bg-moss-tint text-moss',
    label: 'Price forecast',
  },
  LIVE_OBSERVED: {
    bg: 'border-moss/30 bg-moss-tint text-moss',
    label: 'Recent market data',
  },
  REAL_WAVEFORM_REPLAY: {
    bg: 'border-ochre/30 bg-ochre-tint text-ochre',
    label: 'Sensor replay',
  },
  OSRM_ROUTING: {
    bg: 'border-border bg-soil-tint text-soil',
    label: 'Road route data',
  },
  VERIFIED_CONFIG: {
    bg: 'border-moss/30 bg-moss-tint text-moss',
    label: 'Verified data',
  },
  AUTHORIZED_DEMO_INPUT: {
    bg: 'border-border bg-bg text-ink-muted',
    label: 'Demo input',
  },
};

export const ProvenanceBadge: React.FC<{
  kind: ProvenanceKind;
  text?: string;
}> = ({ kind, text }) => {
  const cfg = STYLES[kind];
  return (
    <span
      className={`inline-flex items-center rounded-sm border px-2.5 py-0.5 text-sm font-medium ${cfg.bg}`}
    >
      {text ?? cfg.label}
    </span>
  );
};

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
    bg: 'border-line bg-canvas text-ink-muted',
    label: 'Historical data',
  },
  FORECAST: {
    bg: 'border-brand-border bg-brand-tint text-brand',
    label: 'Price forecast',
  },
  LIVE_OBSERVED: {
    bg: 'border-brand-border bg-brand-tint text-brand',
    label: 'Recent market data',
  },
  REAL_WAVEFORM_REPLAY: {
    bg: 'border-warn-border bg-warn-tint text-warn',
    label: 'Sensor replay',
  },
  OSRM_ROUTING: {
    bg: 'border-line bg-canvas text-ink',
    label: 'Road route data',
  },
  VERIFIED_CONFIG: {
    bg: 'border-brand-border bg-brand-tint text-brand',
    label: 'Verified data',
  },
  AUTHORIZED_DEMO_INPUT: {
    bg: 'border-line bg-canvas text-ink-muted',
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
      className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-sm font-medium ${cfg.bg}`}
    >
      {text ?? cfg.label}
    </span>
  );
};

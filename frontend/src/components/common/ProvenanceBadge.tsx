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
    bg: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
    label: 'HISTORICAL OBSERVED',
  },
  FORECAST: {
    bg: 'border-violet-500/40 bg-violet-500/10 text-violet-300',
    label: 'CQR FORECAST',
  },
  LIVE_OBSERVED: {
    bg: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    label: 'OBSERVED DEC 2026',
  },
  REAL_WAVEFORM_REPLAY: {
    bg: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    label: 'REAL WAVEFORM REPLAY',
  },
  OSRM_ROUTING: {
    bg: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
    label: 'OSRM 15×15 ROAD',
  },
  VERIFIED_CONFIG: {
    bg: 'border-teal-500/40 bg-teal-500/10 text-teal-300',
    label: 'VERIFIED GROUND TRUTH',
  },
  AUTHORIZED_DEMO_INPUT: {
    bg: 'border-slate-500/40 bg-slate-500/10 text-slate-300',
    label: 'DEMO INPUT',
  },
};

export const ProvenanceBadge: React.FC<{
  kind: ProvenanceKind;
  text?: string;
}> = ({ kind, text }) => {
  const cfg = STYLES[kind];
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide ${cfg.bg}`}
    >
      {text ?? cfg.label}
    </span>
  );
};


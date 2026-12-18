import React from 'react';
import { ProvenanceBadge, type ProvenanceKind } from '../common/ProvenanceBadge';

export interface MetricItem {
  label: React.ReactNode;
  value: React.ReactNode;
  sublabel?: React.ReactNode;
  tone?: 'default' | 'moss' | 'ochre' | 'brick' | 'info';
  provenance?: ProvenanceKind;
}

export interface MetricStripProps {
  items: MetricItem[];
  columns?: 2 | 3 | 4 | 5 | 6;
  className?: string;
}

const TONE_CLASSES: Record<NonNullable<MetricItem['tone']>, string> = {
  default: 'text-ink',
  moss: 'text-moss',
  ochre: 'text-ochre',
  brick: 'text-brick',
  info: 'text-info',
};

const COL_CLASSES: Record<NonNullable<MetricStripProps['columns']>, string> = {
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-3',
  4: 'grid-cols-2 lg:grid-cols-4',
  5: 'grid-cols-2 lg:grid-cols-5',
  6: 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-6',
};

export const MetricStrip: React.FC<MetricStripProps> = ({ items, columns = 4, className = '' }) => (
  <div
    className={`grid gap-px overflow-hidden rounded-lg border border-border/80 bg-border/80 shadow-xs ${COL_CLASSES[columns]} ${className}`}
  >
    {items.map((item, idx) => (
      <div key={idx} className="flex flex-col justify-between bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            {item.label}
          </span>
          {item.provenance && <ProvenanceBadge kind={item.provenance} />}
        </div>
        <div className={`mt-1.5 font-heading text-xl font-bold tabular-nums sm:text-2xl ${TONE_CLASSES[item.tone ?? 'default']}`}>
          {item.value}
        </div>
        {item.sublabel && (
          <div className="mt-1 text-xs leading-snug text-ink-muted tabular-nums">{item.sublabel}</div>
        )}
      </div>
    ))}
  </div>
);

import React from 'react';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface StatusBadgeProps {
  tone?: BadgeTone;
  label: React.ReactNode;
  dot?: boolean;
  className?: string;
}

const TONE_MAP: Record<BadgeTone, { dot: string; classes: string }> = {
  success: { dot: 'bg-moss', classes: 'bg-moss-tint text-moss-dark' },
  warning: { dot: 'bg-ochre', classes: 'bg-ochre-tint text-ochre' },
  danger: { dot: 'bg-brick', classes: 'bg-brick-tint text-brick' },
  info: { dot: 'bg-info', classes: 'bg-info-tint text-info' },
  neutral: { dot: 'bg-ink-muted', classes: 'bg-soil-tint text-soil' },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ tone = 'neutral', label, dot = true, className = '' }) => {
  const cfg = TONE_MAP[tone] ?? TONE_MAP.neutral;
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${cfg.classes} ${className}`}
    >
      {dot && <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${cfg.dot}`} />}
      <span className="truncate">{label}</span>
    </span>
  );
};

import React from 'react';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface StatusBadgeProps {
  tone?: BadgeTone;
  label: React.ReactNode;
  dot?: boolean;
  className?: string;
}

const TONE_MAP: Record<BadgeTone, { dot: string; classes: string }> = {
  success: {
    dot: 'bg-moss',
    classes: 'border-moss/25 bg-moss-tint text-moss-dark',
  },
  warning: {
    dot: 'bg-ochre',
    classes: 'border-ochre/30 bg-ochre-tint text-ochre',
  },
  danger: {
    dot: 'bg-brick',
    classes: 'border-brick/30 bg-brick-tint text-brick',
  },
  info: {
    dot: 'bg-info',
    classes: 'border-info/30 bg-info-tint text-info',
  },
  neutral: {
    dot: 'bg-ink-muted',
    classes: 'border-border bg-soil-tint text-soil',
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  tone = 'neutral',
  label,
  dot = true,
  className = '',
}) => {
  const cfg = TONE_MAP[tone] ?? TONE_MAP.neutral;
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-snug ${cfg.classes} ${className}`}
    >
      {dot && <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${cfg.dot}`} />}
      <span className="truncate">{label}</span>
    </span>
  );
};

import React from 'react';
import type { RiskStatusType } from '../../types/shelfzero';

interface StatusPillProps {
  status: RiskStatusType;
  label?: string;
}

const STATUS_MAP: Record<RiskStatusType, { text: string; dot: string; classes: string }> = {
  GREEN: {
    text: 'Safe',
    dot: 'bg-moss',
    classes: 'bg-moss-tint text-moss-dark',
  },
  AMBER: {
    text: 'Watch',
    dot: 'bg-ochre',
    classes: 'bg-ochre-tint text-ochre',
  },
  RED: {
    text: 'Urgent',
    dot: 'bg-brick',
    classes: 'bg-brick-tint text-brick',
  },
};

export const StatusPill: React.FC<StatusPillProps> = ({ status, label }) => {
  const cfg = STATUS_MAP[status] ?? STATUS_MAP.GREEN;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-xs font-semibold ${cfg.classes}`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      <span>{label ?? cfg.text}</span>
    </span>
  );
};

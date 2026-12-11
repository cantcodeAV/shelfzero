import React from 'react';
import type { RiskStatusType } from '../../types/shelfzero';

interface StatusPillProps {
  status: RiskStatusType;
  label?: string;
}

const STATUS_MAP: Record<RiskStatusType, { text: string; classes: string }> = {
  GREEN: {
    text: 'Safe',
    classes: 'border-moss bg-moss-tint text-moss',
  },
  AMBER: {
    text: 'Watch',
    classes: 'border-ochre bg-ochre-tint text-ochre',
  },
  RED: {
    text: 'Spoiling',
    classes: 'border-brick bg-brick-tint text-brick',
  },
};

export const StatusPill: React.FC<StatusPillProps> = ({ status, label }) => {
  const cfg = STATUS_MAP[status] ?? STATUS_MAP.GREEN;
  return (
    <span
      className={`inline-flex items-center rounded-sm border px-2.5 py-0.5 text-sm font-semibold ${cfg.classes}`}
    >
      {label ?? cfg.text}
    </span>
  );
};

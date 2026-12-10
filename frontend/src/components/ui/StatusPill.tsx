import React from 'react';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import type { RiskStatusType } from '../../types/shelfzero';

interface StatusPillProps {
  status: RiskStatusType;
  label?: string;
}

const STATUS_MAP: Record<
  RiskStatusType,
  { text: string; classes: string; icon: React.ReactNode }
> = {
  GREEN: {
    text: 'Safe',
    classes: 'border-brand-border bg-brand-tint text-brand',
    icon: <CheckCircle2 className="h-4 w-4 shrink-0" />,
  },
  AMBER: {
    text: 'Sell soon',
    classes: 'border-warn-border bg-warn-tint text-warn',
    icon: <Clock className="h-4 w-4 shrink-0" />,
  },
  RED: {
    text: 'Spoiling risk',
    classes: 'border-danger-border bg-danger-tint text-danger',
    icon: <AlertTriangle className="h-4 w-4 shrink-0" />,
  },
};

export const StatusPill: React.FC<StatusPillProps> = ({ status, label }) => {
  const cfg = STATUS_MAP[status] ?? STATUS_MAP.GREEN;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm font-semibold ${cfg.classes}`}
    >
      {cfg.icon}
      <span>{label ?? cfg.text}</span>
    </span>
  );
};

import React from 'react';
import type { RiskStatusType } from '../../types/shelfzero';
import { StatusBadge, type BadgeTone } from './StatusBadge';

interface StatusPillProps {
  status: RiskStatusType;
  label?: string;
}

const RISK_TONE: Record<RiskStatusType, { tone: BadgeTone; fallback: string }> = {
  GREEN: { tone: 'success', fallback: 'Safe' },
  AMBER: { tone: 'warning', fallback: 'Watch' },
  RED: { tone: 'danger', fallback: 'Urgent' },
};

export const StatusPill: React.FC<StatusPillProps> = ({ status, label }) => {
  const cfg = RISK_TONE[status] ?? RISK_TONE.GREEN;
  return <StatusBadge tone={cfg.tone} label={label ?? cfg.fallback} />;
};

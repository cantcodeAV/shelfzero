import React from 'react';
import { CropFaceShape } from './CropFace';

interface FreshnessGaugeProps {
  hoursLeft: number;
  baseHours?: number;
  riskStatus: 'GREEN' | 'AMBER' | 'RED' | string;
  size?: number;
  label?: string;
  crop?: string;
}

const CIRC = 2 * Math.PI * 25;
const RING: Record<string, string> = { GREEN: '#4f9a2f', AMBER: '#ffb12b', RED: '#e0341d' };

/** Freshness dial from the landing page: the ring empties as the crop loses freshness. */
export const FreshnessGauge: React.FC<FreshnessGaugeProps> = ({
  hoursLeft,
  baseHours = 120,
  riskStatus,
  size = 64,
  label,
  crop = 'tomato',
}) => {
  const share = Math.max(0.04, Math.min(1, hoursLeft / Math.max(24, baseHours)));
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className="shrink-0"
      role="img"
      aria-label={label ?? `${Math.max(0, Math.round(hoursLeft))} hours of freshness left`}
    >
      <circle cx="32" cy="32" r="25" fill="none" className="stroke-border" strokeWidth="7" />
      <circle
        cx="32"
        cy="32"
        r="25"
        fill="none"
        stroke={RING[riskStatus] ?? RING.GREEN}
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={`${share * CIRC} ${CIRC}`}
        transform="rotate(-90 32 32)"
      />
      <g transform="translate(32 33) scale(.92) translate(-32 -34)">
        <CropFaceShape crop={crop.toLowerCase()} />
      </g>
    </svg>
  );
};

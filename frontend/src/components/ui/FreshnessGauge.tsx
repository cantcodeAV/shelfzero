import React from 'react';
import { l3, useWords } from '../../lib/words';

interface FreshnessGaugeProps {
  hoursLeft: number;
  baseHours?: number;
  riskStatus: 'GREEN' | 'AMBER' | 'RED' | string;
  size?: number;
  label?: string;
  crop?: string;
}

const CIRC = 2 * Math.PI * 25;
const RING: Record<string, string> = { GREEN: 'rgb(var(--sz-moss))', AMBER: 'rgb(var(--sz-marigold))', RED: 'rgb(var(--sz-brick))' };

/** Freshness dial: the ring empties as time runs out, and the time left is written inside. */
export const FreshnessGauge: React.FC<FreshnessGaugeProps> = ({
  hoursLeft,
  baseHours = 120,
  riskStatus,
  size = 64,
  label,
}) => {
  const { w, num, lang } = useWords();
  const h = Math.max(0, hoursLeft);
  const short =
    h < 48
      ? w(l3('{n}h', '{n} ता', '{n} घं'), { n: num(Math.round(h)) })
      : w(l3('{n}d', '{n} दि', '{n} दि'), { n: num(Math.round(h / 24)) });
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
      <text
        x="32"
        y="33"
        textAnchor="middle"
        dominantBaseline="central"
        className="fill-ink font-sans font-extrabold"
        fontSize={lang === 'en' ? 18 : 15}
        data-no-translate="true"
      >
        {short}
      </text>
    </svg>
  );
};

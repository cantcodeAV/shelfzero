import React from 'react';

interface FreshnessGaugeProps {
  hoursLeft: number;
  baseHours?: number;
  riskStatus: 'GREEN' | 'AMBER' | 'RED' | string;
  size?: number;
  label?: string;
}

export const FreshnessGauge: React.FC<FreshnessGaugeProps> = ({
  hoursLeft,
  baseHours = 120,
  riskStatus,
  size = 56,
  label,
}) => {
  const pct = Math.max(4, Math.min(100, Math.round((hoursLeft / Math.max(24, baseHours)) * 100)));
  const radius = (size - 8) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  const strokeClass =
    riskStatus === 'RED'
      ? 'stroke-brick'
      : riskStatus === 'AMBER'
        ? 'stroke-ochre'
        : 'stroke-moss';

  const textClass =
    riskStatus === 'RED'
      ? 'text-brick'
      : riskStatus === 'AMBER'
        ? 'text-ochre'
        : 'text-moss';

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={label ?? `${hoursLeft.toFixed(0)} hours remaining`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth="4.5"
          className="stroke-border/60"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={`${strokeClass} transition-[stroke-dashoffset] duration-500 ease-out`}
        />
      </svg>
      <span className={`pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[11px] font-bold tabular-nums ${textClass}`}>
        {hoursLeft <= 0 ? '0h' : `${Math.round(hoursLeft)}h`}
      </span>
    </div>
  );
};

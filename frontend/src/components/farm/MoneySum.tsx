import React from 'react';
import { l3, useWords, type L3 } from '../../lib/words';

export interface SumLine {
  label: string;
  inr: number;
  /** Taken away from the total. */
  minus?: boolean;
}

interface MoneySumProps {
  lines: SumLine[];
  total: number;
  totalLabel?: L3;
  note?: string;
  className?: string;
}

/** The sum, written out. A farmer can check every number. */
export const MoneySum: React.FC<MoneySumProps> = ({ lines, total, totalLabel, note, className = '' }) => {
  const { w, money } = useWords();
  return (
    <div className={`rounded-md bg-moss-tint p-4 ${className}`}>
      <dl className="space-y-1.5 text-base">
        {lines.map((l) => (
          <div key={l.label} className="flex items-baseline justify-between gap-4">
            <dt className="text-ink-muted">{l.label}</dt>
            <dd className="shrink-0 font-semibold tabular-nums">{l.minus ? `− ${money(l.inr)}` : money(l.inr)}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4 border-t border-moss/25 pt-2">
          <dt className="font-bold">{w(totalLabel ?? l3('In your hand, about', 'तुमच्या हातात, सुमारे', 'आपके हाथ में, लगभग'))}</dt>
          <dd className="shrink-0 text-2xl font-extrabold tabular-nums text-moss">{money(total)}</dd>
        </div>
      </dl>
      {note && <p className="mt-2 text-sm text-ink-muted">{note}</p>}
    </div>
  );
};

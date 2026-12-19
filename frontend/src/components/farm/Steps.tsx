import React from 'react';
import { Link } from 'react-router-dom';
import { l3, useWords } from '../../lib/words';
import { Icon, type IconName } from '../ui/Icon';

/** "Step 2 of 5" with dots, so a person always knows how much is left. */
export const StepBar: React.FC<{ at: number; of: number; onBack?: () => void; backTo?: string }> = ({ at, of, onBack, backTo }) => {
  const { w, num } = useWords();
  const back = (
    <>
      <Icon name="arrow-left" className="h-5 w-5" />
      {w(l3('Back', 'मागे', 'पीछे'))}
    </>
  );
  const cls = '-ml-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-sm px-2 text-sm font-semibold text-ink-muted hover:text-ink';
  return (
    <div className="flex items-center justify-between gap-4">
      {backTo ? (
        <Link to={backTo} className={cls}>{back}</Link>
      ) : (
        <button type="button" onClick={onBack} className={cls}>{back}</button>
      )}
      <div className="flex items-center gap-3">
        <div className="flex gap-1.5" aria-hidden="true">
          {Array.from({ length: of }, (_, i) => (
            <span key={i} className={`h-2 rounded-full ${i + 1 === at ? 'w-6 bg-moss' : i + 1 < at ? 'w-2 bg-moss' : 'w-2 bg-border-strong'}`} />
          ))}
        </div>
        <span className="text-sm font-semibold text-ink-muted">
          {w(l3('Step {a} of {b}', '{b} पैकी पायरी {a}', '{b} में से चरण {a}'), { a: num(at), b: num(of) })}
        </span>
      </div>
    </div>
  );
};

interface ChoiceTileProps {
  title: string;
  note?: React.ReactNode;
  icon?: IconName;
  art?: React.ReactNode;
  right?: React.ReactNode;
  selected?: boolean;
  disabled?: boolean;
  /** tall: picture above the words, for a row of tiles. */
  tall?: boolean;
  onClick: () => void;
}

/** A big tap target for one answer. */
export const ChoiceTile: React.FC<ChoiceTileProps> = ({ title, note, icon, art, right, selected = false, disabled, tall, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-pressed={selected}
    className={`flex w-full items-center gap-4 rounded-lg border-2 bg-surface p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
      selected ? 'border-moss bg-moss-tint' : 'border-border hover:border-border-strong'
    } ${tall ? 'flex-col justify-center gap-2 py-5 text-center' : ''}`}
  >
    {art ?? (icon && (
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-soil-tint text-soil">
        <Icon name={icon} className="h-6 w-6" />
      </span>
    ))}
    <span className={tall ? '' : 'min-w-0 flex-1'}>
      <span className="block text-lg font-bold leading-snug">{title}</span>
      {note && <span className="mt-0.5 block text-sm text-ink-muted">{note}</span>}
    </span>
    {right}
    {selected && !tall && <Icon name="check" className="h-6 w-6 shrink-0 text-moss" />}
  </button>
);

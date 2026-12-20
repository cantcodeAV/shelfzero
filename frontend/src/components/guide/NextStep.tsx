import React from 'react';
import { Link } from 'react-router-dom';
import { l3, useWords } from '../../lib/words';
import { buttonClass } from '../ui/Button';
import { Icon, type IconName } from '../ui/Icon';
import { Listen } from '../ui/Listen';

export interface NextStepProps {
  icon: IconName;
  title: string;
  text?: string;
  /** Someone is waiting, or a crop is spoiling. */
  urgent?: boolean;
  action?: { label: string; to?: string; onClick?: () => void };
}

/** The one thing to do now. Every home page starts with it. */
export const NextStep: React.FC<NextStepProps> = ({ icon, title, text, urgent, action }) => {
  const { w } = useWords();
  const kicker = w(l3('Do this next', 'आता हे करा', 'अब यह करें'));
  const cls = `${buttonClass({ variant: 'next', size: 'lg' })} w-full shrink-0 sm:w-auto`;
  const face = action && (
    <>
      {action.label}
      <Icon name="arrow-right" className="h-5 w-5 shrink-0" />
    </>
  );
  return (
    <section
      data-no-translate="true"
      aria-label={kicker}
      className={`flex flex-col gap-4 rounded-lg border-2 bg-surface p-4 shadow-sm md:flex-row md:items-center sm:p-5 ${
        urgent ? 'border-marigold' : 'border-border'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
        <span
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full sm:h-14 sm:w-14 ${
            urgent ? 'bg-marigold text-on-marigold' : 'bg-moss-tint text-moss'
          }`}
        >
          <Icon name={icon} className="h-6 w-6 sm:h-7 sm:w-7" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-ink-muted">{kicker}</p>
          <p className="text-lg font-extrabold leading-snug text-ink sm:text-xl">{title}</p>
          {text && <p className="text-sm text-ink-muted">{text}</p>}
        </div>
        <Listen compact text={`${title}. ${text ?? ''}`} />
      </div>
      {action &&
        (action.to ? (
          <Link to={action.to} className={cls}>
            {face}
          </Link>
        ) : (
          <button type="button" onClick={action.onClick} className={cls}>
            {face}
          </button>
        ))}
    </section>
  );
};

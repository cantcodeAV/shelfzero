import React from 'react';
import { l3, useWords } from '../../lib/words';
import { Icon, type IconName } from './Icon';
import { buttonClass } from './Button';

interface CallCardProps {
  name: string;
  /** Who this is: "Truck driver", "Farmer company near you". */
  role: React.ReactNode;
  phone?: string | null;
  icon?: IconName;
  className?: string;
}

/** A real person with a real number. Shown wherever a farmer may want to ask someone. */
export const CallCard: React.FC<CallCardProps> = ({ name, role, phone, icon = 'user', className = '' }) => {
  const { w } = useWords();
  const dial = phone?.replace(/[^\d+]/g, '');
  return (
    <div className={`flex items-center gap-3 rounded-md border border-border bg-surface p-3.5 ${className}`}>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-soil-tint text-soil">
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-base font-bold leading-snug">{name}</div>
        <div className="text-sm text-ink-muted">{role}</div>
        {phone && <div className="whitespace-nowrap text-sm tabular-nums text-ink-muted">{phone}</div>}
      </div>
      {dial && (
        <a href={`tel:${dial}`} className={buttonClass({ variant: 'primary' })}>
          <Icon name="phone" className="h-5 w-5" />
          {w(l3('Call', 'फोन करा', 'फ़ोन करें'))}
        </a>
      )}
    </div>
  );
};

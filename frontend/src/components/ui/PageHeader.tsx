import React from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';

interface PageHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  /** Where the back arrow goes. Leave out on home pages. */
  backTo?: string;
  backLabel?: string;
  action?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, backTo, backLabel = 'Back', action }) => (
  <header>
    {backTo && (
      <Link
        to={backTo}
        className="-ml-2 mb-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-sm px-2 text-sm font-semibold text-ink-muted hover:text-ink"
      >
        <Icon name="arrow-left" className="h-5 w-5" />
        {backLabel}
      </Link>
    )}
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 flex-1 basis-72">
        <h1 className="sz-display text-3xl text-ink sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-2 max-w-prose text-base text-ink-muted">{subtitle}</p>}
      </div>
      {action && <div className="flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-2.5">{action}</div>}
    </div>
  </header>
);

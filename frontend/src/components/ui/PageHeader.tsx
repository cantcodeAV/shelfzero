import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useShelfZeroState } from '../../hooks';
import { useWords } from '../../lib/words';
import { PageGuide } from '../guide/PageGuide';
import { navItemFor, ROLE_NAV, SERVICES_ITEM } from '../layout/nav';
import { Icon } from './Icon';

interface PageHeaderProps {
  /** Leave out to use the same name as the menu button. */
  title?: string;
  /** Leave out to use the same line as the menu button. */
  subtitle?: React.ReactNode;
  /** Where the back arrow goes. Tools go back to More tools on their own. */
  backTo?: string;
  backLabel?: string;
  action?: React.ReactNode;
}

/** Back to More tools, on every page that lives there. */
export const ToolsBackLink: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { pathname } = useLocation();
  const { productRole } = useShelfZeroState();
  const { w } = useWords();
  const item = navItemFor(pathname, productRole);
  if (!item || ROLE_NAV[productRole].main.includes(item)) return null;
  return (
    <Link
      to={SERVICES_ITEM.to}
      data-no-translate="true"
      className={`-ml-2 mb-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-sm px-2 text-sm font-semibold text-ink-muted hover:text-ink ${className}`}
    >
      <Icon name="arrow-left" className="h-5 w-5" />
      {w(SERVICES_ITEM.label)}
    </Link>
  );
};

export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, backTo, backLabel = 'Back', action }) => {
  const { pathname } = useLocation();
  const { productRole } = useShelfZeroState();
  const { w } = useWords();
  const item = navItemFor(pathname, productRole);
  const name = title ?? (item ? w(item.label) : '');
  const about = subtitle ?? (item ? w(item.about) : null);

  return (
    <header>
      {backTo ? (
        <Link
          to={backTo}
          className="-ml-2 mb-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-sm px-2 text-sm font-semibold text-ink-muted hover:text-ink"
        >
          <Icon name="arrow-left" className="h-5 w-5" />
          {backLabel}
        </Link>
      ) : (
        <ToolsBackLink />
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-72" data-no-translate={title ? undefined : 'true'}>
          <h1 className="sz-display text-3xl text-ink sm:text-4xl">{name}</h1>
          {about && <p className="mt-2 max-w-prose text-base text-ink-muted">{about}</p>}
        </div>
        {action && <div className="flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-2.5">{action}</div>}
      </div>
      <PageGuide />
    </header>
  );
};

import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useShelfZeroState } from '../../hooks';
import { l3, useWords } from '../../lib/words';
import { Icon } from '../ui/Icon';
import { ROLE_NAV, SERVICES_ITEM, toolsByGroup, type NavItem } from './nav';

const NavRow: React.FC<{ item: NavItem; small?: boolean }> = ({ item, small }) => {
  const { w } = useWords();
  return (
    <NavLink
      to={item.to}
      end={item.to === '/transport'}
      className={({ isActive }) =>
        `flex items-center gap-3 rounded-sm px-3.5 text-sm leading-tight transition-colors ${small ? 'min-h-[42px] py-1.5' : 'min-h-[48px] py-2 font-semibold'} ${
          isActive ? 'bg-moss font-semibold text-on-moss shadow-xs' : 'text-ink hover:bg-soil-tint'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon name={item.icon} className={`h-5 w-5 shrink-0 ${isActive ? 'text-marigold' : 'text-moss'}`} />
          <span>{w(item.label)}</span>
        </>
      )}
    </NavLink>
  );
};

/** Desktop menu: daily work on top, then every other tool sorted by what it helps with. */
export const SideNav: React.FC = () => {
  const { productRole } = useShelfZeroState();
  const { w } = useWords();
  const nav = ROLE_NAV[productRole];

  return (
    <aside className="hidden w-rail shrink-0 border-r border-border bg-surface lg:block">
      <nav
        data-no-translate="true"
        aria-label={w(l3('Main menu', 'मुख्य मेनू', 'मुख्य मेनू'))}
        className="sticky top-nav max-h-[calc(100vh-4.5rem)] overflow-y-auto px-3 pb-6 pt-4"
      >
        <div className="space-y-1">
          {nav.main.map((i) => (
            <NavRow key={i.to} item={i} />
          ))}
        </div>

        <Link
          to={SERVICES_ITEM.to}
          className="mt-4 flex min-h-[48px] items-center gap-3 border-t border-border px-3.5 pt-3 text-sm font-bold text-ink hover:text-moss"
        >
          {w(SERVICES_ITEM.label)}
          <Icon name="chevron-right" className="ml-auto h-4 w-4 text-ink-muted" />
        </Link>
        {toolsByGroup(nav.more).map((g) => (
          <div key={g.id} className="mb-2.5">
            <p className="px-3.5 pb-0.5 pt-1 text-xs font-semibold text-ink-muted">{w(g.label)}</p>
            {g.items.map((i) => (
              <NavRow key={i.to} item={i} small />
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );
};

/** Phone menu: the daily work, then More tools. Help sits in the top bar on every screen. */
export const BottomNav: React.FC = () => {
  const { productRole } = useShelfZeroState();
  const { w } = useWords();
  const nav = ROLE_NAV[productRole];

  return (
    <nav
      data-no-translate="true"
      aria-label={w(l3('Main menu', 'मुख्य मेनू', 'मुख्य मेनू'))}
      className="fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-border bg-surface px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {[...nav.main, SERVICES_ITEM].map((i) => (
        <NavLink
          key={i.to}
          to={i.to}
          className={({ isActive }) =>
            `flex min-h-[64px] flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-center text-xs leading-tight ${
              isActive ? 'font-bold text-moss' : 'font-medium text-ink'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <span className={`flex h-8 w-12 items-center justify-center rounded-full transition-colors ${isActive ? 'bg-moss text-marigold' : 'text-ink-muted'}`}>
                <Icon name={i.icon} className="h-[22px] w-[22px]" />
              </span>
              <span className="line-clamp-1">{w(i.short ?? i.label)}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
};

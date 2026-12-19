import React from 'react';
import { NavLink } from 'react-router-dom';
import { useShelfZeroState } from '../../hooks';
import { l3, useWords } from '../../lib/words';
import { Icon } from '../ui/Icon';
import { ROLE_NAV, SERVICES_ITEM, type NavItem } from './nav';

const NavRow: React.FC<{ item: NavItem; quiet?: boolean }> = ({ item, quiet }) => {
  const { w } = useWords();
  return (
    <NavLink
      to={item.to}
      className={({ isActive }) =>
        `flex items-center gap-3 rounded-md px-3.5 text-sm transition-colors ${quiet ? 'min-h-[42px]' : 'min-h-[50px] font-semibold'} ${
          isActive ? 'bg-soil font-semibold text-bg' : `${quiet ? 'text-ink-muted' : 'text-ink'} hover:bg-soil-tint hover:text-ink`
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            name={item.icon}
            className={`shrink-0 ${quiet ? 'h-5 w-5' : 'h-6 w-6'} ${isActive ? 'text-marigold' : quiet ? 'text-ink-muted' : 'text-moss'}`}
          />
          <span>{w(item.label)}</span>
        </>
      )}
    </NavLink>
  );
};

/** Laptop menu. Same shape for every role: today's work first, everything else below. */
export const SideNav: React.FC = () => {
  const { productRole } = useShelfZeroState();
  const { w } = useWords();
  const nav = ROLE_NAV[productRole];
  const farmer = productRole === 'farmer';

  return (
    <aside className="hidden w-rail shrink-0 border-r border-border bg-surface lg:block">
      <nav
        data-no-translate="true"
        aria-label={w(l3('Main menu', 'मुख्य मेनू', 'मुख्य मेनू'))}
        className="sticky top-nav max-h-[calc(100vh-4.5rem)] space-y-1 overflow-y-auto px-3 py-5"
      >
        {nav.main.map((i) => (
          <NavRow key={i.to} item={i} />
        ))}
        {farmer ? (
          <NavRow item={SERVICES_ITEM} />
        ) : (
          <>
            <div className="px-3.5 pb-1 pt-5 text-xs font-semibold text-ink-muted">
              {w(l3('More tools', 'इतर साधने', 'और टूल'))}
            </div>
            {nav.more.map((i) => (
              <NavRow key={i.to} item={i} quiet />
            ))}
          </>
        )}
      </nav>
    </aside>
  );
};

/** Phone menu at the bottom of the screen, in reach of the thumb. */
export const BottomNav: React.FC<{ onOpenHelp: () => void }> = ({ onOpenHelp }) => {
  const { productRole } = useShelfZeroState();
  const { w } = useWords();
  const nav = ROLE_NAV[productRole];
  const farmer = productRole === 'farmer';
  const items = farmer ? nav.main.filter((i) => i.short || i.to === nav.home) : nav.main.slice(0, 4);
  const all = [...items, SERVICES_ITEM];

  const cell = 'flex min-h-[60px] flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-center text-xs leading-tight';
  const pill = 'flex h-8 w-14 items-center justify-center rounded-full transition-colors';

  const link = (i: NavItem) => (
    <NavLink key={i.to} to={i.to} className={({ isActive }) => `${cell} ${isActive ? 'font-bold text-ink' : 'font-medium text-ink-muted'}`}>
      {({ isActive }) => (
        <>
          <span className={`${pill} ${isActive ? 'bg-soil text-marigold' : ''}`}>
            <Icon name={i.icon} className="h-6 w-6" />
          </span>
          <span className="line-clamp-1">{w(i.short ?? i.label)}</span>
        </>
      )}
    </NavLink>
  );

  return (
    <nav
      data-no-translate="true"
      aria-label={w(l3('Main menu', 'मुख्य मेनू', 'मुख्य मेनू'))}
      className="fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-border bg-surface px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {farmer ? (
        <>
          {all.slice(0, 2).map(link)}
          <button type="button" onClick={onOpenHelp} className={`${cell} font-medium text-ink-muted`}>
            <span className={`${pill} bg-moss-tint text-moss`}>
              <Icon name="mic" className="h-6 w-6" />
            </span>
            <span>{w(l3('Help', 'मदत', 'मदद'))}</span>
          </button>
          {all.slice(2).map(link)}
        </>
      ) : (
        all.map(link)
      )}
    </nav>
  );
};

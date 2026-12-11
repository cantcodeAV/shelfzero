import React from 'react';
import { NavLink } from 'react-router-dom';
import { useShelfZeroState } from '../../hooks';

const NAV_ITEMS = [
  { to: '/', label: 'Home & Corridor', sub: 'Live crops & map' },
  { to: '/farmer', label: 'Farmer Home', sub: 'Log harvest' },
  { to: '/decisions', label: 'Prices & Sharing', sub: 'Best market & truck' },
  { to: '/storage', label: 'Storage', sub: 'Keep crop fresh' },
  { to: '/impact', label: 'Earnings & Impact', sub: 'Savings report' },
  { to: '/passport/LOT-NSK-104', label: 'Crop Record', sub: 'Safe QR record' },
];

export const RoleSidebar: React.FC = () => {
  const { lots } = useShelfZeroState();
  const redCount = lots.filter((l) => l.risk_status === 'RED').length;

  return (
    <aside className="flex w-full shrink-0 flex-row items-center justify-between border-b border-border bg-soil-tint px-3 py-2 lg:w-64 lg:flex-col lg:items-stretch lg:justify-start lg:border-b-0 lg:border-r lg:px-4 lg:py-5">
      {/* Primary Navigation */}
      <nav aria-label="Main navigation" className="flex flex-1 items-center gap-1.5 overflow-x-auto lg:flex-col lg:items-stretch lg:gap-1.5">
        <div className="mb-1 hidden border-b border-border px-2 pb-2 text-sm font-semibold text-soil lg:block">
          Menu
        </div>
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex min-h-[48px] items-center rounded-sm px-3 py-2.5 text-base font-medium whitespace-nowrap ${
                isActive
                  ? 'bg-moss font-semibold text-surface'
                  : 'text-ink hover:bg-border/60'
              }`
            }
          >
            {({ isActive }) => (
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{item.label}</span>
                  {item.to === '/' && redCount > 0 && (
                    <span
                      className={`rounded-sm px-2 py-0.5 text-sm font-semibold ${
                        isActive ? 'bg-surface text-brick' : 'bg-brick text-surface'
                      }`}
                    >
                      {redCount}
                    </span>
                  )}
                </div>
                <p
                  className={`hidden truncate text-sm font-normal lg:block ${
                    isActive ? 'text-moss-tint' : 'text-ink-muted'
                  }`}
                >
                  {item.sub}
                </p>
              </div>
            )}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
};

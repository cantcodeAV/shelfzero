import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  Bot,
  QrCode,
  Radar,
  Truck,
  Warehouse,
} from 'lucide-react';
import { useShelfZeroState } from '../../hooks';

const NAV_ITEMS = [
  { to: '/', label: 'Home & Corridor', icon: Radar, sub: 'Live crops & map' },
  { to: '/farmer', label: 'Farmer Home', icon: Bot, sub: 'Log harvest' },
  { to: '/decisions', label: 'Prices & Sharing', icon: Truck, sub: 'Best market & truck' },
  { to: '/storage', label: 'Storage', icon: Warehouse, sub: 'Keep crop fresh' },
  { to: '/impact', label: 'Earnings & Impact', icon: BarChart3, sub: 'Savings report' },
  { to: '/passport/LOT-NSK-104', label: 'Crop Record', icon: QrCode, sub: 'Safe QR record' },
];

export const RoleSidebar: React.FC = () => {
  const { lots } = useShelfZeroState();
  const redCount = lots.filter((l) => l.risk_status === 'RED').length;

  return (
    <aside className="flex w-full shrink-0 flex-row items-center justify-between border-b border-border bg-soil-tint px-3 py-2 lg:w-64 lg:flex-col lg:items-stretch lg:justify-start lg:border-b-0 lg:border-r lg:px-4 lg:py-5">
      {/* Primary Navigation */}
      <nav aria-label="Main navigation" className="flex flex-1 items-center gap-1.5 overflow-x-auto lg:flex-col lg:items-stretch lg:gap-1.5">
        <div className="mb-1 hidden px-2 text-sm font-semibold text-soil lg:block">
          Menu
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex min-h-[48px] items-center gap-3 rounded-sm px-3 py-2.5 text-base font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-l-[3px] border-l-moss bg-moss-tint font-semibold text-moss'
                    : 'border-l-[3px] border-l-transparent text-ink hover:bg-border/60'
                }`
              }
            >
              <Icon className="h-5 w-5 shrink-0 text-soil" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{item.label}</span>
                  {item.to === '/' && redCount > 0 && (
                    <span className="rounded-sm bg-brick px-2 py-0.5 text-sm font-semibold text-surface">
                      {redCount}
                    </span>
                  )}
                </div>
                <p className="hidden truncate text-sm font-normal text-ink-muted lg:block">
                  {item.sub}
                </p>
              </div>
            </NavLink>
          );
        })}
      </nav>
    </aside>
  );
};

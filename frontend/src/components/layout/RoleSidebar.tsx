import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bot,
  QrCode,
  Radar,
  Truck,
  UserCheck,
  Warehouse,
} from 'lucide-react';
import { useShelfZeroState } from '../../hooks';
import type { UserRole } from '../../types/shelfzero';

const NAV_ITEMS = [
  { to: '/', label: 'Home & Corridor', icon: Radar, sub: 'Live crops & map' },
  { to: '/farmer', label: 'Farmer Home', icon: Bot, sub: 'Log harvest (मराठी)' },
  { to: '/decisions', label: 'Prices & Sharing', icon: Truck, sub: 'Best market & truck' },
  { to: '/storage', label: 'Storage', icon: Warehouse, sub: 'Keep crop fresh' },
  { to: '/impact', label: 'Earnings & Impact', icon: BarChart3, sub: 'Savings report' },
  { to: '/passport/LOT-NSK-104', label: 'Crop Record', icon: QrCode, sub: 'Safe QR record' },
];

const ROLES: { id: UserRole; label: string; routeHint?: string }[] = [
  { id: 'command_operator', label: 'Operator View', routeHint: '/' },
  { id: 'farmer', label: 'Farmer / किसान (मराठी)', routeHint: '/farmer' },
  { id: 'dispatcher', label: 'Truck Coordinator', routeHint: '/decisions' },
  { id: 'hub_manager', label: 'Storage Operator', routeHint: '/storage' },
  { id: 'auditor', label: 'Buyer / Record Check', routeHint: '/passport/LOT-NSK-104' },
];

export const RoleSidebar: React.FC = () => {
  const { role, setRole, lots } = useShelfZeroState();
  const navigate = useNavigate();
  const redCount = lots.filter((l) => l.risk_status === 'RED').length;

  return (
    <aside className="flex w-full shrink-0 flex-row items-center justify-between border-b border-line bg-surface px-3 py-2 lg:w-64 lg:flex-col lg:items-stretch lg:justify-between lg:border-b-0 lg:border-r lg:px-4 lg:py-5">
      {/* Primary Navigation */}
      <nav aria-label="Main navigation" className="flex flex-1 items-center gap-1.5 overflow-x-auto lg:flex-col lg:items-stretch lg:gap-1.5">
        <div className="mb-1 hidden px-2 text-sm font-semibold text-ink-muted lg:block">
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
                `flex min-h-[48px] items-center gap-3 rounded-md border px-3 py-2.5 text-base font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-brand-border bg-brand-tint font-semibold text-brand'
                    : 'border-transparent text-ink hover:bg-canvas'
                }`
              }
            >
              <Icon className="h-5 w-5 shrink-0 text-brand" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{item.label}</span>
                  {item.to === '/' && redCount > 0 && (
                    <span className="rounded-md border border-danger-border bg-danger-tint px-2 py-0.5 text-sm font-semibold text-danger">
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

      {/* Role Switcher */}
      <div className="hidden rounded-lg border border-line bg-canvas p-3 lg:mt-6 lg:block">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink-muted">
          <UserCheck className="h-4 w-4 text-brand" />
          <span>Switch View</span>
        </div>
        <div className="space-y-1">
          {ROLES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setRole(r.id);
                if (r.routeHint) navigate(r.routeHint);
              }}
              className={`flex min-h-[44px] w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm font-medium transition-colors ${
                role === r.id
                  ? 'border border-brand-border bg-brand-tint font-semibold text-brand'
                  : 'text-ink-muted hover:bg-surface hover:text-ink'
              }`}
            >
              <span className="truncate">{r.label}</span>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
};

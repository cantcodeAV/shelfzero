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
  { to: '/', label: 'Command Center', badge: '1', icon: Radar, sub: 'Agri-Radar & Lots' },
  { to: '/farmer', label: 'Farmer Bot & PWA', badge: '2', icon: Bot, sub: 'Marathi/Hindi Intake' },
  { to: '/decisions', label: 'Advisor & Pooling', badge: '3', icon: Truck, sub: 'Real-Data + OR-Tools' },
  { to: '/storage', label: 'Storage Console', badge: '4', icon: Warehouse, sub: 'FEFO & Telemetry' },
  { to: '/impact', label: 'Impact Ledger', badge: '5', icon: BarChart3, sub: '7-KPIs & Scrubber' },
  { to: '/passport/LOT-NSK-104', label: 'QR Passport', badge: '6', icon: QrCode, sub: 'SHA-256 Chain' },
];

const ROLES: { id: UserRole; label: string; routeHint?: string }[] = [
  { id: 'command_operator', label: 'Aggregator / FPO Ops', routeHint: '/' },
  { id: 'farmer', label: 'Farmer / Kisan (मराठी)', routeHint: '/farmer' },
  { id: 'dispatcher', label: 'Dispatch Coordinator', routeHint: '/decisions' },
  { id: 'hub_manager', label: 'Storage Hub Operator', routeHint: '/storage' },
  { id: 'auditor', label: 'Buyer / QR Auditor', routeHint: '/passport/LOT-NSK-104' },
];

export const RoleSidebar: React.FC = () => {
  const { role, setRole, lots } = useShelfZeroState();
  const navigate = useNavigate();
  const redCount = lots.filter((l) => l.risk_status === 'RED').length;

  return (
    <aside className="flex w-full shrink-0 flex-row items-center justify-between border-b border-slate-800 bg-slate-900/75 px-3 py-2 lg:w-60 lg:flex-col lg:items-stretch lg:justify-between lg:border-b-0 lg:border-r lg:px-3 lg:py-4">
      {/* Primary 6-Page Navigation */}
      <nav className="flex flex-1 items-center gap-1 overflow-x-auto lg:flex-col lg:items-stretch lg:gap-1.5">
        <div className="mb-1 hidden px-2 text-[10px] font-bold uppercase tracking-widest text-slate-500 lg:block">
          Corridor Workspaces
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `group flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition whitespace-nowrap ${
                  isActive
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 shadow-sm'
                    : 'border-transparent text-slate-300 hover:border-slate-800 hover:bg-slate-800/60 hover:text-white'
                }`
              }
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-800/90 font-mono text-[10px] text-slate-400 group-hover:text-emerald-300">
                {item.badge}
              </span>
              <Icon className="h-4 w-4 shrink-0 text-emerald-400/90" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate">{item.label}</span>
                  {item.to === '/' && redCount > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                      {redCount}
                    </span>
                  )}
                </div>
                <p className="hidden truncate text-[10px] font-normal text-slate-400 lg:block">
                  {item.sub}
                </p>
              </div>
            </NavLink>
          );
        })}
      </nav>

      {/* 1-Click Persona Switcher */}
      <div className="hidden rounded-xl border border-slate-800 bg-slate-950/80 p-3 lg:block">
        <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>1-Click Role Persona</span>
        </div>
        <div className="space-y-1">
          {ROLES.map((r) => (
            <button
              key={r.id}
              onClick={() => {
                setRole(r.id);
                if (r.routeHint) navigate(r.routeHint);
              }}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium transition ${
                role === r.id
                  ? 'bg-emerald-500/20 font-semibold text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
              }`}
            >
              <span className="truncate">{r.label}</span>
              {role === r.id && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
};

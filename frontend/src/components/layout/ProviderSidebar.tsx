import React, { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { Icon, type IconName } from '../ui/Icon';
import { useShelfZeroState } from '../../hooks';

interface ProviderSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface ProviderGroup {
  heading: string;
  items: { to: string; label: string; icon: IconName }[];
}

const PROVIDER_NAV: Record<'aggregator' | 'buyer' | 'storage' | 'transport', ProviderGroup[]> = {
  aggregator: [
    {
      heading: 'Collection & Consolidation',
      items: [
        { to: '/agg/listings', label: 'Farmer Listings', icon: 'store' },
        { to: '/agg/stock', label: 'My Stock & Sales', icon: 'chart' },
        { to: '/aggregator', label: 'Consignments & Payouts', icon: 'check-box' },
      ],
    },
    {
      heading: 'Markets & Network',
      items: [
        { to: '/together', label: 'Sell Together ★', icon: 'sprout' },
        { to: '/matching', label: 'Buyer Matching', icon: 'chart' },
        { to: '/collectives', label: 'Collective Pooling', icon: 'truck' },
        { to: '/rescue', label: 'Surplus Rescue', icon: 'alert' },
        { to: '/intelligence', label: 'Lot Intelligence', icon: 'eye' },
      ],
    },
    {
      heading: 'Analytics & Alerts',
      items: [
        { to: '/analytics', label: 'Operations KPIs', icon: 'chart' },
        { to: '/weather', label: 'Weather Warnings', icon: 'globe' },
        { to: '/advisor', label: 'Decision Support', icon: 'bot' },
        { to: '/notifications', label: 'Alerts & Governance', icon: 'bell' },
        { to: '/twin', label: 'Live Twin Map', icon: 'globe' },
      ],
    },
  ],
  buyer: [
    {
      heading: 'Procurement',
      items: [
        { to: '/buyer', label: 'Procurement & Orders', icon: 'store' },
        { to: '/matching', label: 'Supply Matching', icon: 'chart' },
        { to: '/rescue', label: 'Surplus Recovery', icon: 'alert' },
      ],
    },
    {
      heading: 'Insights & Disputes',
      items: [
        { to: '/analytics', label: 'Procurement KPIs', icon: 'chart' },
        { to: '/notifications', label: 'Alerts & Disputes', icon: 'bell' },
        { to: '/twin', label: 'Corridor Twin Map', icon: 'globe' },
      ],
    },
  ],
  storage: [
    {
      heading: 'Facility Management',
      items: [
        { to: '/store/details', label: 'Capacity & Rates', icon: 'warehouse' },
        { to: '/store/bookings', label: 'Storage Bookings', icon: 'check-box' },
      ],
    },
    {
      heading: 'Chamber Monitoring',
      items: [
        { to: '/intelligence', label: 'Lot Health & Safety', icon: 'eye' },
        { to: '/weather', label: 'Chamber Weather Risk', icon: 'globe' },
        { to: '/simulator', label: 'Crisis & What-If', icon: 'sliders' },
        { to: '/analytics', label: 'Utilization KPIs', icon: 'chart' },
        { to: '/notifications', label: 'Alerts & IoT Logs', icon: 'bell' },
        { to: '/twin', label: 'Live Twin Map', icon: 'globe' },
      ],
    },
  ],
  transport: [
    {
      heading: 'Fleet & Deliveries',
      items: [
        { to: '/transport/trips', label: 'My Trips & Fleet', icon: 'truck' },
        { to: '/transport/bookings', label: 'Bookings & Delivery', icon: 'send' },
      ],
    },
    {
      heading: 'Route Intelligence',
      items: [
        { to: '/collectives', label: 'Collective Pickups', icon: 'sliders' },
        { to: '/weather', label: 'Corridor Weather', icon: 'globe' },
        { to: '/simulator', label: 'Route What-If', icon: 'sliders' },
        { to: '/notifications', label: 'Alerts & Audit', icon: 'bell' },
        { to: '/twin', label: 'Live Twin Map', icon: 'globe' },
      ],
    },
  ],
};

const ROLE_TITLE: Record<'aggregator' | 'buyer' | 'storage' | 'transport', string> = {
  aggregator: 'FPO / Aggregator',
  buyer: 'Commercial Buyer',
  storage: 'Storage Facility',
  transport: 'Transporter Fleet',
};

export const ProviderSidebar: React.FC<ProviderSidebarProps> = ({
  mobileOpen,
  onCloseMobile,
}) => {
  const { productRole } = useShelfZeroState();
  const key =
    productRole === 'aggregator' ||
    productRole === 'buyer' ||
    productRole === 'storage' ||
    productRole === 'transport'
      ? productRole
      : 'aggregator';
  const groups = PROVIDER_NAV[key];

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  const navContent = (
    <div
      className="flex h-full w-64 flex-col justify-between overflow-y-auto border-r border-border/80 bg-surface px-3.5 py-5 text-ink"
    >
      <div className="space-y-5">
        <div className="border-b border-border/70 px-3 pb-3 text-[11px] font-bold uppercase tracking-widest text-moss">
          {ROLE_TITLE[key]}
        </div>
        {groups.map((grp) => (
          <div key={grp.heading} className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              {grp.heading}
            </div>
            <nav aria-label={grp.heading} className="space-y-0.5">
              {grp.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onCloseMobile}
                  className={({ isActive }) =>
                    `flex min-h-[44px] items-center gap-3 rounded-[10px] px-3 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-moss-tint font-semibold text-moss ring-1 ring-inset ring-moss/25'
                        : 'text-ink-muted hover:bg-soil-tint/70 hover:text-ink'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        name={item.icon}
                        className={`h-4 w-4 shrink-0 ${isActive ? 'text-moss' : 'text-ink-muted'}`}
                      />
                      <span className="leading-snug">{item.label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden shrink-0 lg:block">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Workspace navigation">
          <div className="fixed inset-0 bg-backdrop/45" aria-hidden="true" onClick={onCloseMobile} />
          <div className="relative z-10 flex h-full">
            {navContent}
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close workspace navigation"
              className="m-3 flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink shadow"
            >
              <Icon name="close" className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};

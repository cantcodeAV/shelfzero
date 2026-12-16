import React from 'react';
import { NavLink } from 'react-router-dom';
import { Icon, type IconName } from '../ui/Icon';
import { useShelfZeroState } from '../../hooks';

interface ProviderSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const PROVIDER_NAV: Record<'aggregator' | 'storage' | 'transport', { to: string; label: string; icon: IconName }[]> = {
  aggregator: [
    { to: '/agg/listings', label: 'Farmer Listings', icon: 'store' },
    { to: '/agg/stock', label: 'My Stock & Sales', icon: 'chart' },
  ],
  storage: [
    { to: '/store/details', label: 'Storage Details', icon: 'warehouse' },
    { to: '/store/bookings', label: 'Bookings', icon: 'check-box' },
  ],
  transport: [
    { to: '/transport/trips', label: 'My Trips', icon: 'truck' },
    { to: '/transport/bookings', label: 'Bookings & Delivery', icon: 'send' },
  ],
};

export const ProviderSidebar: React.FC<ProviderSidebarProps> = ({
  mobileOpen,
  onCloseMobile,
}) => {
  const { productRole } = useShelfZeroState();
  const key =
    productRole === 'aggregator' || productRole === 'storage' || productRole === 'transport'
      ? productRole
      : 'aggregator';
  const items = PROVIDER_NAV[key];

  const navContent = (
    <div
      data-no-translate="true"
      className="flex h-full w-60 flex-col justify-between border-r border-border bg-soil-tint px-3 py-5 text-ink"
    >
      <nav aria-label="Provider navigation" className="space-y-1.5">
        <div className="mb-2 border-b border-border px-3 pb-2 text-xs font-bold uppercase tracking-wider text-soil">
          {key === 'aggregator'
            ? 'Aggregator'
            : key === 'storage'
              ? 'Storage Owner'
              : 'Transporter'}
        </div>
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex min-h-[48px] items-center gap-3 rounded-[12px] px-3.5 py-2.5 text-base font-medium ${
                isActive
                  ? 'bg-moss font-bold text-surface'
                  : 'text-ink hover:bg-border/60'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  name={item.icon}
                  className={`h-5 w-5 shrink-0 ${isActive ? 'text-surface' : 'text-moss'}`}
                />
                <span className="truncate">{item.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );

  return (
    <>
      <aside className="hidden shrink-0 lg:block">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
};

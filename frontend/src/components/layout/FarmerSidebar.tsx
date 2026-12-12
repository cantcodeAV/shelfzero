import React from 'react';
import { NavLink } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { FARMER_T } from '../../utils/farmerTranslations';
import { Icon, type IconName } from '../ui/Icon';

interface FarmerSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const FarmerSidebar: React.FC<FarmerSidebarProps> = ({
  mobileOpen,
  onCloseMobile,
}) => {
  const { language } = useSiteLanguage();
  const t = FARMER_T[language];

  const items: { to: string; label: string; icon: IconName }[] = [
    { to: '/', label: t.navHome, icon: 'home' },
    { to: '/decisions', label: t.navSellBuy, icon: 'store' },
    { to: '/storage', label: t.navStorage, icon: 'warehouse' },
    { to: '/dispatch', label: t.navTransport, icon: 'truck' },
    { to: '/impact', label: t.navReports, icon: 'chart' },
    { to: '/passport', label: t.navPassport, icon: 'shield' },
  ];

  const navContent = (
    <div
      data-no-translate="true"
      className="relative flex h-full w-60 flex-col justify-between overflow-hidden bg-gradient-to-b from-[#1E4D2B] via-[#1B4526] to-[#14371D] px-3 py-5 text-[#F4F8F4]"
    >
      <nav aria-label="Farmer navigation" className="relative z-10 space-y-1.5">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex min-h-[48px] items-center gap-3 rounded-[12px] px-3.5 py-2.5 text-base font-medium transition-colors ${
                isActive
                  ? 'bg-surface font-bold text-[#1B4A2A] shadow-sm'
                  : 'text-[#E8F2E8] hover:bg-white/10'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  name={item.icon}
                  className={`h-5 w-5 shrink-0 ${isActive ? 'text-[#2D6A3E]' : 'text-[#CFE3D1]'}`}
                />
                <span className="truncate">{item.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Subtle farm horizon silhouette at bottom of sidebar */}
      <svg
        viewBox="0 0 240 120"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 w-full opacity-20"
      >
        <path d="M0 95 Q60 55 130 85 T240 72 L240 120 L0 120 Z" fill="#8CC084" />
        <path d="M0 108 Q90 78 175 102 T240 94 L240 120 L0 120 Z" fill="#5A965E" />
      </svg>
    </div>
  );

  return (
    <>
      {/* Desktop persistent left sidebar */}
      <aside className="hidden shrink-0 lg:block">{navContent}</aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-ink/40" onClick={onCloseMobile} />
          <div className="relative z-10 flex h-full">
            {navContent}
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close menu"
              className="m-3 flex h-10 w-10 items-center justify-center rounded-full bg-surface text-ink shadow"
            >
              <Icon name="close" className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};

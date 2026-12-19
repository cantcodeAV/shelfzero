import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { Icon, type IconName } from '../ui/Icon';
import { TOGETHER_T } from '../clearing/clearingText';
import type { FarmerLanguage } from '../../types/shelfzero';

interface FarmerSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavEntry {
  to: string;
  icon: IconName;
  labels: Record<FarmerLanguage, string>;
  shortLabels?: Record<FarmerLanguage, string>;
}

const PRIMARY_FARMER_NAV: NavEntry[] = [
  {
    to: '/farmer',
    icon: 'home',
    labels: { en: 'Home', mr: 'मुख्य पान', hi: 'होम' },
    shortLabels: { en: 'Home', mr: 'मुख्य', hi: 'होम' },
  },
  {
    to: '/decisions',
    icon: 'store',
    labels: { en: 'Sell My Crop', mr: 'पीक विक्री', hi: 'फसल बेचें' },
    shortLabels: { en: 'Sell', mr: 'विक्री', hi: 'बेचें' },
  },
  {
    to: '/storage',
    icon: 'warehouse',
    labels: { en: 'Storage', mr: 'साठवणूक', hi: 'भंडारण' },
    shortLabels: { en: 'Storage', mr: 'साठा', hi: 'भंडार' },
  },
  {
    to: '/dispatch',
    icon: 'truck',
    labels: { en: 'Transport', mr: 'वाहतूक', hi: 'परिवहन' },
    shortLabels: { en: 'Transport', mr: 'वाहतूक', hi: 'परिवहन' },
  },
  {
    to: '/passport',
    icon: 'shield',
    labels: { en: 'Payments & Record', mr: 'पैसे व नोंद', hi: 'भुगतान व रिकॉर्ड' },
    shortLabels: { en: 'Record', mr: 'नोंद', hi: 'रिकॉर्ड' },
  },
];

const MORE_HELP_NAV: NavEntry[] = [
  {
    to: '/advisor',
    icon: 'bot',
    labels: { en: 'Ask Advisor', mr: 'मदत विचारा', hi: 'सलाह पूछें' },
  },
  {
    to: '/weather',
    icon: 'globe',
    labels: { en: 'Weather Alerts', mr: 'हवामान इशारे', hi: 'मौसम चेतावनी' },
  },
  {
    to: '/collectives',
    icon: 'sprout',
    labels: { en: 'Group Selling', mr: 'गट विक्री', hi: 'समूह बिक्री' },
  },
  {
    to: '/intelligence',
    icon: 'eye',
    labels: { en: 'Batch Health', mr: 'बॅच आरोग्य', hi: 'फसल स्थिति' },
  },
  {
    to: '/rescue',
    icon: 'alert',
    labels: { en: 'Quick Crop Rescue', mr: 'तातडीची विक्री', hi: 'आपात बिक्री' },
  },
  {
    to: '/notifications',
    icon: 'bell',
    labels: { en: 'Alerts & Privacy', mr: 'सूचना व गोपनीयता', hi: 'सूचना व गोपनीयता' },
  },
  {
    to: '/simulator',
    icon: 'sliders',
    labels: { en: 'Try What-If Options', mr: 'पर्याय तपासा', hi: 'विकल्प जांचें' },
  },
];

const MORE_HELP_LABEL: Record<FarmerLanguage, string> = {
  en: 'More Help',
  mr: 'इतर मदत',
  hi: 'अन्य मदद',
};

export const FarmerSidebar: React.FC<FarmerSidebarProps> = ({
  mobileOpen,
  onCloseMobile,
}) => {
  const { language } = useSiteLanguage();
  const location = useLocation();
  const isSecondaryActive = MORE_HELP_NAV.some((item) => location.pathname.startsWith(item.to));
  const [moreOpen, setMoreOpen] = useState<boolean>(isSecondaryActive);

  useEffect(() => {
    if (isSecondaryActive) setMoreOpen(true);
  }, [isSecondaryActive]);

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
      data-no-translate="true"
      className="relative flex h-full w-64 flex-col justify-between overflow-y-auto border-r border-border/80 bg-surface px-3.5 py-5 text-ink"
    >
      <div className="relative z-10 space-y-5">
        <nav aria-label="Farmer primary navigation" className="space-y-1">
          {PRIMARY_FARMER_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/farmer'}
              onClick={onCloseMobile}
              className={({ isActive }) =>
                `flex min-h-[46px] items-center gap-3 rounded-sm px-3.5 py-2 text-[15px] font-medium transition-colors ${
                  isActive
                    ? 'border border-moss/15 bg-moss-tint font-bold text-moss'
                    : 'text-ink-muted hover:bg-bg hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    name={item.icon}
                    className={`h-5 w-5 shrink-0 ${isActive ? 'text-moss' : 'text-ink-muted'}`}
                  />
                  <span>{item.labels[language]}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Sell Together (Corridor Clearing) — highlighted entry */}
        <NavLink
          to="/together"
          onClick={onCloseMobile}
          className={({ isActive }) =>
            `flex min-h-[46px] items-center gap-3 rounded-sm border px-3.5 py-2 text-[15px] font-semibold transition-colors ${
              isActive
                ? 'border-moss/30 bg-moss-tint font-bold text-moss'
                : 'border-moss/20 bg-moss-tint/40 text-moss hover:bg-moss-tint'
            }`
          }
        >
          <Icon name="sprout" className="h-5 w-5 shrink-0 text-moss" />
          <span className="flex-1">{TOGETHER_T.navLabel[language]}</span>
        </NavLink>

        {/* Collapsible Progressive Disclosure: More Help */}
        <div className="border-t border-border/70 pt-3">
          <button
            type="button"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
            className="flex min-h-[44px] w-full items-center justify-between rounded-sm px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-ink-muted hover:bg-bg hover:text-ink"
          >
            <span>{MORE_HELP_LABEL[language]}</span>
            <Icon
              name="chevron-down"
              className={`h-4 w-4 transition-transform duration-150 ${moreOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {moreOpen && (
            <nav aria-label="More farmer help" className="mt-1.5 space-y-1">
              {MORE_HELP_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onCloseMobile}
                  className={({ isActive }) =>
                    `flex min-h-[42px] items-center gap-3 rounded-[10px] px-3.5 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? 'border border-moss/15 bg-moss-tint font-bold text-moss'
                        : 'text-ink-muted hover:bg-bg hover:text-ink'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        name={item.icon}
                        className={`h-4 w-4 shrink-0 ${isActive ? 'text-moss' : 'text-ink-muted'}`}
                      />
                      <span>{item.labels[language]}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          )}
        </div>
      </div>

      {/* Clean Public Site Return Link */}
      <div className="border-t border-border/70 pt-3">
        <Link
          to="/"
          onClick={onCloseMobile}
          className="flex min-h-[40px] items-center gap-2 rounded-[10px] px-3 text-xs font-semibold text-ink-muted transition-colors hover:bg-bg hover:text-moss"
        >
          <span>←</span>
          <span>
            {language === 'mr' ? 'ShelfZero मुख्य पृष्ठ' : language === 'hi' ? 'ShelfZero मुख्य पृष्ठ' : 'ShelfZero Overview'}
          </span>
        </Link>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent left sidebar */}
      <aside className="hidden shrink-0 lg:block">{navContent}</aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Farmer navigation menu">
          <div className="fixed inset-0 bg-backdrop/50" aria-hidden="true" onClick={onCloseMobile} />
          <div className="relative z-10 flex h-full">
            {navContent}
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close menu"
              className="m-3 flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink shadow"
            >
              <Icon name="close" className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Dock (Quick 1-thumb Farmer Access) */}
      <nav
        data-no-translate="true"
        aria-label="Farmer quick mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-border bg-surface/95 px-1 py-1 backdrop-blur-sm lg:hidden"
      >
        {PRIMARY_FARMER_NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/farmer'}
            className={({ isActive }) =>
              `flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 text-[11px] font-semibold transition-colors ${
                isActive ? 'bg-moss-tint font-bold text-moss-dark' : 'text-ink-muted hover:text-ink'
              }`
            }
          >
            <Icon name={item.icon} className="h-5 w-5" />
            <span className="max-w-[70px] truncate leading-tight">
              {item.shortLabels?.[language] ?? item.labels[language]}
            </span>
          </NavLink>
        ))}
      </nav>
    </>
  );
};

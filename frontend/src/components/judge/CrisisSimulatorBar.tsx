import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { DemoExplorerPanel } from '../auth/DemoExplorerPanel';
import { Icon } from '../ui/Icon';
import { Modal, ModalCloseButton } from '../ui/Modal';
import { useFarmerActions, useShelfZeroState } from '../../hooks';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { FARMER_T, fmtDigits } from '../../utils/farmerTranslations';
import type { FarmerLanguage } from '../../types/shelfzero';

const OPERATOR_PRIMARY = [
  { to: '/command', label: 'Control Tower' },
  { to: '/together', label: 'Sell Together' },
  { to: '/twin', label: 'Digital Twin' },
  { to: '/analytics', label: 'Analytics' },
  { to: '/weather', label: 'Weather' },
];

const OPERATOR_INTELLIGENCE = [
  { to: '/intelligence', label: 'Lot Intelligence' },
  { to: '/matching', label: 'Market Matching' },
  { to: '/collectives', label: 'Collectives' },
  { to: '/rescue', label: 'Surplus Rescue' },
];

const OPERATOR_GOVERNANCE = [
  { to: '/simulator', label: 'What-If & Crisis' },
  { to: '/advisor', label: 'AI Decision Support' },
  { to: '/notifications', label: 'Alerts & Audit' },
  { to: '/passport/LOT-NSK-104', label: 'Crop Record' },
  { to: '/impact', label: 'Corridor Impact' },
];

const LANGUAGES: { code: FarmerLanguage; label: string; short: string }[] = [
  { code: 'en', label: 'English', short: 'English' },
  { code: 'mr', label: 'मराठी', short: 'मराठी' },
  { code: 'hi', label: 'हिंदी', short: 'हिंदी' },
];

interface CrisisSimulatorBarProps {
  onToggleMobileMenu?: () => void;
}

export const CrisisSimulatorBar: React.FC<CrisisSimulatorBarProps> = ({
  onToggleMobileMenu,
}) => {
  const {
    lots,
    alerts,
    productRole,
    activeFarmerId,
    activeFarmer,
    authSession,
    authConfig,
    logoutFarmer,
    setSelectedLotId,
    openRescueModalForLot,
  } = useShelfZeroState();
  const { language, setLanguage } = useSiteLanguage();
  const { speakText } = useFarmerActions();

  const location = useLocation();
  const [bellOpen, setBellOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [switchDemoOpen, setSwitchDemoOpen] = useState(false);
  const [opGroupOpen, setOpGroupOpen] = useState<'intel' | 'gov' | null>(null);

  const isFarmerMode = productRole === 'farmer';
  const isDemoActive = Boolean(authSession?.is_demo);
  const t = FARMER_T[language];
  const displayFarmerName = authSession?.farmer_name ?? activeFarmer?.farmer_name ?? t.farmerProfileName;
  const displayActorId = authSession?.farmer_id || activeFarmerId || 'FRM';
  const unresolvedAlerts = alerts.filter((a) => !a.resolved);
  const redLots = lots.filter((l) => l.risk_status === 'RED');
  const redCount = redLots.length;
  const currentLangShort = LANGUAGES.find((l) => l.code === language)?.short ?? 'English';

  const closeAllMenus = () => {
    setBellOpen(false);
    setLangMenuOpen(false);
    setProfileMenuOpen(false);
    setOpGroupOpen(null);
  };

  const renderSwitchDemoModal = () => (
    <Modal
      open={switchDemoOpen}
      onClose={() => setSwitchDemoOpen(false)}
      title="Switch Demo Account"
      maxWidthClass="max-w-2xl"
    >
      <div className="relative overflow-y-auto">
        <div className="absolute right-3 top-3 z-10">
          <ModalCloseButton onClick={() => setSwitchDemoOpen(false)} label="Close demo switcher" />
        </div>
        <DemoExplorerPanel
          title="Switch Demo Account"
          onSuccess={() => setSwitchDemoOpen(false)}
        />
      </div>
    </Modal>
  );

  const handleHeaderReadAloud = () => {
    const hello = `${t.greetingPrefix}, ${displayFarmerName}!`;
    if (redLots.length > 0) {
      const top = redLots[0];
      const msg =
        language === 'mr'
          ? `${hello} ${top.quantity_q} क्विंटल ${top.crop} बाबत तातडीची सूचना आहे.`
          : language === 'hi'
            ? `${hello} ${top.quantity_q} क्विंटल ${top.crop} के लिए तत्काल सूचना है।`
            : `${hello} Urgent alert on ${top.quantity_q} quintals of ${top.crop}.`;
      speakText(msg);
      return;
    }
    speakText(`${hello} ${t.greetingSub}`);
  };

  const renderOperatorNavLinks = () => {
    if (productRole !== 'operator') return null;
    const intelActive = OPERATOR_INTELLIGENCE.some((i) => location.pathname.startsWith(i.to));
    const govActive = OPERATOR_GOVERNANCE.some((i) => location.pathname.startsWith(i.to.split('/LOT-')[0]));
    return (
      <nav
        aria-label="Operator navigation"
        className="relative flex flex-wrap items-center justify-center gap-1 rounded-[12px] border border-border/70 bg-elevated px-1.5 py-1 xl:flex-nowrap"
      >
        {OPERATOR_PRIMARY.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={closeAllMenus}
            className={({ isActive }) =>
              `inline-flex min-h-[38px] items-center gap-1.5 rounded-[8px] px-3 text-xs font-medium whitespace-nowrap transition-colors sm:text-sm ${
                isActive
                  ? 'bg-moss/15 font-semibold text-moss ring-1 ring-inset ring-moss/30'
                  : 'text-ink-muted hover:bg-soil-tint hover:text-ink'
              }`
            }
          >
            <span>{item.label}</span>
            {item.to === '/command' && redCount > 0 && (
              <span className="rounded-[6px] bg-brick/20 px-1.5 py-0.5 text-[11px] font-bold leading-none text-brick">
                {redCount}
              </span>
            )}
          </NavLink>
        ))}

        {/* Grouped Intelligence Dropdown */}
        <div className="relative">
          <button
            type="button"
            aria-expanded={opGroupOpen === 'intel'}
            onClick={() => setOpGroupOpen((p) => (p === 'intel' ? null : 'intel'))}
            className={`inline-flex min-h-[38px] items-center gap-1 rounded-[8px] px-3 text-sm font-medium whitespace-nowrap transition-colors ${
              intelActive
                ? 'bg-moss/15 font-semibold text-moss ring-1 ring-inset ring-moss/30'
                : 'text-ink-muted hover:bg-soil-tint hover:text-ink'
            }`}
          >
            <span>Intelligence</span>
            <Icon name="chevron-down" className="h-3.5 w-3.5" />
          </button>
          {opGroupOpen === 'intel' && (
            <div className="absolute left-0 z-50 mt-2 w-52 rounded-sm border border-border bg-surface p-1.5 shadow-lg">
              {OPERATOR_INTELLIGENCE.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={closeAllMenus}
                  className={({ isActive }) =>
                    `block rounded-sm px-3 py-2 text-sm font-medium ${
                      isActive ? 'bg-moss text-on-moss font-semibold' : 'text-ink hover:bg-soil-tint'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          )}
        </div>

        {/* Grouped Simulators & Governance Dropdown */}
        <div className="relative">
          <button
            type="button"
            aria-expanded={opGroupOpen === 'gov'}
            onClick={() => setOpGroupOpen((p) => (p === 'gov' ? null : 'gov'))}
            className={`inline-flex min-h-[38px] items-center gap-1 rounded-[8px] px-3 text-sm font-medium whitespace-nowrap transition-colors ${
              govActive
                ? 'bg-moss/15 font-semibold text-moss ring-1 ring-inset ring-moss/30'
                : 'text-ink-muted hover:bg-soil-tint hover:text-ink'
            }`}
          >
            <span>Tools &amp; Audit</span>
            <Icon name="chevron-down" className="h-3.5 w-3.5" />
          </button>
          {opGroupOpen === 'gov' && (
            <div className="absolute right-0 z-50 mt-2 w-56 rounded-sm border border-border bg-surface p-1.5 shadow-lg">
              {OPERATOR_GOVERNANCE.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={closeAllMenus}
                  className={({ isActive }) =>
                    `block rounded-sm px-3 py-2 text-sm font-medium ${
                      isActive ? 'bg-moss text-on-moss font-semibold' : 'text-ink hover:bg-soil-tint'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          )}
        </div>
      </nav>
    );
  };

  // Farmer Mode Top Bar (mobile-safe spacing & >=44px touch targets)
  if (isFarmerMode) {
    return (
      <header
        data-no-translate="true"
        className="sticky top-0 z-40 border-b border-border bg-surface text-ink"
      >
        <div className="flex min-h-[68px] items-center justify-between gap-1 px-2.5 py-2 sm:gap-2 sm:px-6 sm:py-2.5">
          {/* Left: Mobile Menu + Brand */}
          <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-3">
            {onToggleMobileMenu && (
              <button
                type="button"
                onClick={onToggleMobileMenu}
                aria-label="Open menu"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-bg text-ink lg:hidden sm:h-11 sm:w-11"
              >
                <Icon name="menu" className="h-5 w-5" />
              </button>
            )}

            <svg
              viewBox="0 0 32 32"
              className="h-6 w-6 shrink-0 sm:h-8 sm:w-8"
              aria-hidden="true"
            >
              <path d="M6 25C6 15.5 11.5 8 20 5C19 14.5 14 21.5 6 25Z" fill="#2D6A3E" />
              <path d="M14.5 10.5C21.5 13.5 25.5 20 26 27.5C19 24.5 14.5 18.5 14.5 10.5Z" fill="#7B5329" />
            </svg>
            <div className="min-w-0">
              <span className="block whitespace-nowrap font-heading text-[15px] font-bold tracking-tight sm:text-2xl">
                <span className="text-moss-dark">Shelf</span>
                <span className="text-ochre">Zero</span>
              </span>
              <p className="hidden truncate text-xs text-ink-muted sm:block">
                {t.brandSub}
              </p>
            </div>
          </div>

          {/* Right: Compact Mobile Controls -> Clean Desktop Controls */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {isDemoActive && (
              <>
                <span className="hidden items-center gap-1.5 rounded-[8px] bg-ochre-tint px-2.5 py-1 text-[11px] font-bold tracking-wide text-ochre lg:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-ochre" />
                  <span>{language === 'mr' || language === 'hi' ? 'डेमो' : 'DEMO'}</span>
                </span>
                {Boolean(authConfig?.demo_mode_enabled) && (
                  <button
                    type="button"
                    onClick={() => {
                      closeAllMenus();
                      setSwitchDemoOpen(true);
                    }}
                    aria-label="Switch Demo Account"
                    className="hidden h-10 items-center gap-1.5 rounded-[10px] border border-moss/30 bg-moss-tint/70 px-3 text-xs font-bold text-moss-dark transition-colors hover:bg-moss hover:text-surface lg:inline-flex"
                  >
                    <Icon name="refresh" className="h-3.5 w-3.5 shrink-0" />
                    <span>{language === 'mr' ? 'डेमो खाते बदला' : language === 'hi' ? 'डेमो खाता बदलें' : 'Switch Demo Account'}</span>
                  </button>
                )}
              </>
            )}
            {/* Language Switcher */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={langMenuOpen}
                onClick={() => {
                  const next = !langMenuOpen;
                  closeAllMenus();
                  setLangMenuOpen(next);
                }}
                aria-label="Select language"
                className="inline-flex h-10 items-center gap-1 rounded-[10px] border border-border bg-bg/70 px-2 text-xs font-semibold text-ink transition-colors hover:border-soil/40 hover:bg-surface sm:gap-1.5 sm:px-3.5 sm:text-sm"
              >
                <Icon name="globe" className="h-4 w-4 text-moss" />
                <span className="hidden sm:inline">{currentLangShort}</span>
                <span className="uppercase sm:hidden">{language}</span>
                <Icon name="chevron-down" className="h-3.5 w-3.5 text-ink-muted" />
              </button>

              {langMenuOpen && (
                <div className="absolute right-0 mt-2 w-44 rounded-sm border border-border bg-surface p-1.5 shadow-md">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => {
                        setLanguage(l.code);
                        setLangMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-sm px-3 py-2 text-left text-sm font-semibold ${language === l.code
                        ? 'bg-moss text-on-moss'
                        : 'text-ink hover:bg-soil-tint'
                        }`}
                    >
                      <span>{l.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Read Aloud Button */}
            <button
              type="button"
              onClick={handleHeaderReadAloud}
              className="hidden h-10 items-center gap-1.5 rounded-[10px] border border-border bg-bg/70 px-3 text-xs font-semibold text-ink transition-colors hover:border-moss/50 hover:bg-moss-tint/60 lg:inline-flex sm:text-sm"
            >
              <Icon name="speaker" className="h-4 w-4 text-moss" />
              <span>{t.readAloud}</span>
            </button>

            {/* Bell */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={bellOpen}
                onClick={() => {
                  const next = !bellOpen;
                  closeAllMenus();
                  setBellOpen(next);
                }}
                aria-label={t.alertsTitle}
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-border bg-bg/70 text-ink transition-colors hover:border-soil/40 hover:bg-surface"
              >
                <Icon name="bell" className="h-4 w-4" />
                {(unresolvedAlerts.length > 0 || redCount > 0) && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brick px-1 text-xs font-bold text-surface">
                    {fmtDigits(Math.max(unresolvedAlerts.length, redCount), language)}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-sm border border-border bg-surface p-4 shadow-md">
                  <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
                    <span className="text-base font-bold text-soil">{t.alertsTitle}</span>
                    <button
                      type="button"
                      onClick={() => setBellOpen(false)}
                      className="text-sm font-semibold text-moss hover:underline"
                    >
                      {t.close}
                    </button>
                  </div>
                  {alerts.length === 0 && redLots.length === 0 ? (
                    <p className="py-4 text-center text-sm text-ink-muted">{t.noAlerts}</p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto">
                      {redLots.slice(0, 4).map((l) => (
                        <div
                          key={l.lot_id}
                          className="rounded-sm border border-brick bg-brick-tint p-3 text-sm"
                        >
                          <div className="font-bold text-brick">
                            {l.farmer_name} • {fmtDigits(l.quantity_q, language)} {t.quintalsUnit}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              void openRescueModalForLot(l.lot_id);
                              setBellOpen(false);
                            }}
                            className="mt-2 rounded-full bg-brick px-3.5 py-1 text-xs font-bold text-surface"
                          >
                            {t.sellNowBtn}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <NavLink
                    to="/notifications"
                    onClick={() => setBellOpen(false)}
                    className="mt-3 block w-full rounded-sm border border-border bg-bg py-2 text-center text-xs font-bold text-moss hover:bg-moss-tint"
                  >
                    Open Notification & Governance Center →
                  </NavLink>
                </div>
              )}
            </div>

            {/* Farmer Profile Pill */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={profileMenuOpen}
                onClick={() => {
                  const next = !profileMenuOpen;
                  closeAllMenus();
                  setProfileMenuOpen(next);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-border bg-bg/70 pl-1.5 pr-2.5 text-sm font-semibold text-ink transition-colors hover:border-moss/40 hover:bg-surface sm:gap-2 sm:pr-3"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-moss text-surface">
                  <Icon name="user" className="h-4 w-4" />
                </span>
                <span className="hidden md:inline">{displayFarmerName}</span>
                <span className="hidden rounded-full bg-moss-tint px-2 py-0.5 font-mono text-[11px] font-bold text-moss-dark sm:inline">
                  {activeFarmerId}
                </span>
                <Icon name="chevron-down" className="h-4 w-4 text-ink-muted" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-sm border border-border bg-surface p-2.5 shadow-md">
                  <div className="mb-2 border-b border-border px-2 pb-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      {t.farmerIdLabel}: {activeFarmerId}
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-[#1E4D2B]">
                      {displayFarmerName}
                      {activeFarmer?.village ? ` • ${activeFarmer.village}` : ''}
                    </div>
                    {activeFarmer?.email && (
                      <div className="truncate text-xs text-ink-muted">{activeFarmer.email}</div>
                    )}
                  </div>

                  {isDemoActive && Boolean(authConfig?.demo_mode_enabled) && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setSwitchDemoOpen(true);
                      }}
                      className="mb-2 flex w-full items-center gap-2 rounded-sm bg-[#2D6A3E] px-3 py-2 text-left text-sm font-bold text-surface hover:bg-[#1E4D2B]"
                    >
                      <Icon name="refresh" className="h-4 w-4" />
                      <span>Switch Demo Account</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      logoutFarmer();
                      setProfileMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-sm border border-brick/40 bg-brick-tint/60 px-3 py-2 text-left text-sm font-bold text-brick hover:bg-brick-tint"
                  >
                    <Icon name="user" className="h-4 w-4" />
                    <span>{t.logoutBtn}</span>
                  </button>

                </div>
              )}
            </div>
          </div>
        </div>
        {renderSwitchDemoModal()}
      </header>
    );
  }

  // Business Providers & Dark-Mode Operator Header
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 text-ink backdrop-blur-sm">
        {/* Top Row: Brand (Left) + Utilities & Profile (Right) — mobile & tablet safe */}
        <div className="relative z-20 flex min-h-[68px] items-center justify-between gap-1 px-2.5 py-2 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2.5">
            {onToggleMobileMenu && productRole !== 'operator' && (
              <button
                type="button"
                onClick={onToggleMobileMenu}
                aria-label="Open menu"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-bg text-ink lg:hidden sm:h-11 sm:w-11"
              >
                <Icon name="menu" className="h-5 w-5" />
              </button>
            )}
            <svg
              viewBox="0 0 32 32"
              className="h-6 w-6 shrink-0 sm:h-8 sm:w-8"
              aria-hidden="true"
            >
              <path
                d="M6 25C6 15.5 11.5 8 20 5C19 14.5 14 21.5 6 25Z"
                className="fill-moss"
              />
              <path
                d="M14.5 10.5C21.5 13.5 25.5 20 26 27.5C19 24.5 14.5 18.5 14.5 10.5Z"
                className="fill-ochre"
              />
            </svg>
            <div className="min-w-0">
              <span className="block whitespace-nowrap font-heading text-[15px] font-bold tracking-tight sm:text-2xl">
                <span className="text-ink">Shelf</span>
                <span className="text-moss">Zero</span>
              </span>
              <p className="hidden truncate text-xs text-ink-muted xl:block">
                Harvest freshness, market prices &amp; shared transport
              </p>
            </div>
          </div>

          {/* Right: Language + Bell + Demo + Profile */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {/* Language Switcher Dropdown (English default/first) */}
          <div data-no-translate="true" className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !langMenuOpen;
                closeAllMenus();
                setLangMenuOpen(next);
              }}
              aria-label="Select language"
              className="inline-flex h-10 items-center gap-1 rounded-[10px] border border-border/80 bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:border-soil/40 hover:bg-soil-tint sm:gap-2 sm:px-3.5 sm:text-sm"
            >
              <Icon name="globe" className="h-4 w-4 text-soil" />
              <span className="hidden sm:inline">{currentLangShort}</span>
              <span className="uppercase sm:hidden">{language}</span>
              <Icon name="chevron-down" className="h-3.5 w-3.5 text-ink-muted sm:h-4 sm:w-4" />
            </button>

            {langMenuOpen && (
              <div className="absolute right-0 z-50 mt-2 w-48 rounded-sm border border-border bg-surface p-2 shadow-lg">
                <div className="space-y-1">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => {
                        setLanguage(l.code);
                        setLangMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-left text-sm font-medium ${language === l.code
                        ? 'bg-moss font-semibold text-on-moss'
                        : 'text-ink hover:bg-soil-tint'
                        }`}
                    >
                      <span>{l.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !bellOpen;
                closeAllMenus();
                setBellOpen(next);
              }}
              aria-label="Open alerts feed"
              className={`relative inline-flex h-10 w-10 items-center justify-center rounded-[10px] border transition-colors ${unresolvedAlerts.length > 0
                ? 'border-brick/40 bg-brick-tint text-brick'
                : 'border-border/80 bg-surface text-ink hover:border-soil/40 hover:bg-soil-tint'
                }`}
              title="Live alerts"
            >
              <Icon name="bell" className="h-4 w-4" />
              {unresolvedAlerts.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-[9999px] bg-brick px-1 text-sm font-semibold text-surface">
                  {unresolvedAlerts.length}
                </span>
              )}
            </button>

            {bellOpen && (
              <div className="absolute right-0 z-50 mt-2 w-80 rounded-sm border border-border bg-surface p-4 shadow-lg sm:w-96">
                <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
                  <span className="text-base font-semibold text-soil">Alerts</span>
                  <button
                    type="button"
                    onClick={() => setBellOpen(false)}
                    className="text-sm font-medium text-moss hover:underline"
                  >
                    Close
                  </button>
                </div>
                {alerts.length === 0 ? (
                  <p className="py-4 text-center text-base text-ink-muted">
                    No active alerts right now.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-2.5 overflow-y-auto">
                    {alerts.slice(0, 6).map((a) => (
                      <div
                        key={a.alert_id}
                        className={`rounded-sm border p-3 text-sm ${a.resolved
                          ? 'border-border bg-bg text-ink-muted'
                          : 'border-brick bg-brick-tint text-ink'
                          }`}
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span className="flex items-center gap-1.5">
                            <Icon name="alert" className="h-4 w-4 text-brick" />
                            {a.lot_id ?? a.node_id}
                          </span>
                          <span className={a.resolved ? 'text-ink-muted' : 'text-brick'}>
                            {a.resolved ? 'Resolved' : 'Spoiling'}
                          </span>
                        </div>
                        <p className="mt-1 text-sm leading-snug">{a.message}</p>
                        {a.lot_id && (
                          <div className="mt-2 flex gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedLotId(a.lot_id!);
                                setBellOpen(false);
                              }}
                              className="text-sm font-semibold text-moss hover:underline"
                            >
                              View details
                            </button>
                            {!a.resolved && (
                              <button
                                type="button"
                                onClick={() => {
                                  void openRescueModalForLot(a.lot_id!);
                                  setBellOpen(false);
                                }}
                                className="text-sm font-semibold text-brick hover:underline"
                              >
                                Save my crop →
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <NavLink
                  to="/notifications"
                  onClick={() => setBellOpen(false)}
                  className="mt-3 block w-full rounded-sm border border-border bg-bg py-2 text-center text-xs font-bold text-moss hover:bg-moss-tint"
                >
                  Open Notification & Governance Center →
                </NavLink>
              </div>
            )}
          </div>

          {isDemoActive && (
            <span className="hidden items-center gap-1.5 rounded-[8px] bg-ochre-tint px-2.5 py-1 text-[11px] font-bold tracking-wide text-ochre xl:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-ochre" />
              <span>DEMO</span>
            </span>
          )}

          {isDemoActive && Boolean(authConfig?.demo_mode_enabled) && (
            <button
              type="button"
              onClick={() => {
                closeAllMenus();
                setSwitchDemoOpen(true);
              }}
              className="hidden h-10 items-center gap-1.5 rounded-[10px] border border-moss/35 bg-moss-tint/60 px-3 text-xs font-semibold text-moss transition-colors hover:bg-moss hover:text-surface lg:inline-flex"
            >
              <Icon name="refresh" className="h-3.5 w-3.5" />
              <span>Switch Demo Account</span>
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !profileMenuOpen;
                closeAllMenus();
                setProfileMenuOpen(next);
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-border/80 bg-surface pl-1.5 pr-2.5 text-sm font-semibold text-ink transition-colors hover:border-moss/40 sm:gap-2 sm:pl-2 sm:pr-3"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-moss text-on-moss">
                <Icon name="user" className="h-4 w-4" />
              </span>
              <span className="hidden max-w-[140px] truncate md:inline">{displayFarmerName}</span>
              <span className="hidden rounded-[6px] bg-moss-tint px-2 py-0.5 font-mono text-[11px] font-bold text-moss xl:inline">
                {displayActorId}
              </span>
              <Icon name="chevron-down" className="h-4 w-4 text-ink-muted" />
            </button>

            {profileMenuOpen && (
              <div className="absolute right-0 z-50 mt-2 w-72 rounded-sm border border-border bg-surface p-3 shadow-lg">
                <div className="mb-2 border-b border-border pb-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    {productRole.toUpperCase()} • {displayActorId}
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-moss">{displayFarmerName}</div>
                  {authSession?.email && (
                    <div className="truncate text-xs text-ink-muted">{authSession.email}</div>
                  )}
                </div>
                {isDemoActive && Boolean(authConfig?.demo_mode_enabled) && (
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setSwitchDemoOpen(true);
                    }}
                    className="mb-2 flex w-full items-center gap-2 rounded-sm bg-moss px-3 py-2 text-left text-sm font-bold text-surface hover:bg-moss-dark"
                  >
                    <Icon name="refresh" className="h-4 w-4" />
                    <span>Switch Demo Account</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    logoutFarmer();
                    setProfileMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-sm border border-brick/40 bg-brick-tint/60 px-3 py-2 text-left text-sm font-bold text-brick hover:bg-brick-tint"
                >
                  <Icon name="user" className="h-4 w-4" />
                  <span>{t.logoutBtn}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {productRole === 'operator' && (
        <div className="relative z-10 flex justify-center border-t border-border/70 bg-bg/50 px-4 py-2 sm:px-6">
          {renderOperatorNavLinks()}
        </div>
      )}
      {renderSwitchDemoModal()}
    </header>
  );
};

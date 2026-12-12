import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { useCrisisRescue, useFarmerActions, useShelfZeroState } from '../../hooks';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { FARMER_T, fmtDigits } from '../../utils/farmerTranslations';
import type { FarmerLanguage } from '../../types/shelfzero';

const OPERATOR_NAV_ITEMS = [
  { to: '/farmer', label: 'Log Harvest' },
  { to: '/decisions', label: 'Prices & Sharing' },
  { to: '/storage', label: 'Storage' },
  { to: '/', label: 'Live Map' },
  { to: '/passport/LOT-NSK-104', label: 'Crop Record' },
  { to: '/impact', label: 'Earnings & Impact' },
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
    virtualMode,
    alerts,
    role,
    setRole,
    activeFarmerId,
    activeFarmer,
    isGuestSession,
    setLoginModalOpen,
    logoutFarmer,
    toggleSensorMode,
    setSelectedLotId,
    openRescueModalForLot,
  } = useShelfZeroState();
  const { language, setLanguage } = useSiteLanguage();
  const { speakText } = useFarmerActions();
  const { busy, triggerCrisis, reset } = useCrisisRescue();

  const [bellOpen, setBellOpen] = useState(false);
  const [simMenuOpen, setSimMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const isFarmerMode = role === 'farmer';
  const t = FARMER_T[language];
  const displayFarmerName = activeFarmer?.farmer_name ?? t.farmerProfileName;
  const unresolvedAlerts = alerts.filter((a) => !a.resolved);
  const redLots = lots.filter((l) => l.risk_status === 'RED');
  const redCount = redLots.length;
  const currentLangShort = LANGUAGES.find((l) => l.code === language)?.short ?? 'English';

  const closeAllMenus = () => {
    setBellOpen(false);
    setSimMenuOpen(false);
    setLangMenuOpen(false);
    setProfileMenuOpen(false);
  };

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

  const renderOperatorNavLinks = () => (
    <nav
      aria-label="Main navigation"
      className="flex items-center gap-1 overflow-x-auto rounded-[9999px] border border-border bg-surface p-1.5"
    >
      {OPERATOR_NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          className={({ isActive }) =>
            `inline-flex h-10 items-center gap-1.5 rounded-[9999px] px-4 text-sm font-medium whitespace-nowrap ${isActive
              ? 'bg-moss-tint font-semibold text-ink'
              : 'text-ink-muted hover:bg-bg hover:text-ink'
            }`
          }
        >
          <>
            <span>{item.label}</span>
            {item.to === '/' && redCount > 0 && (
              <span className="rounded-[9999px] bg-brick px-2 py-0.5 text-sm font-semibold leading-none text-surface">
                {redCount}
              </span>
            )}
          </>
        </NavLink>
      ))}
    </nav>
  );

  // Farmer Mode Top Bar (matching mockup header)
  if (isFarmerMode) {
    return (
      <header
        data-no-translate="true"
        className="sticky top-0 z-40 border-b border-border bg-surface text-ink"
      >
        <div className="flex min-h-[72px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          {/* Left: Mobile Menu + Brand */}
          <div className="flex items-center gap-3">
            {onToggleMobileMenu && (
              <button
                type="button"
                onClick={onToggleMobileMenu}
                aria-label="Open menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-bg text-ink lg:hidden"
              >
                <Icon name="menu" className="h-5 w-5" />
              </button>
            )}

            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#2D6A3E] text-surface">
              <Icon name="sprout" className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="font-heading text-xl font-bold tracking-tight text-[#1E4D2B] sm:text-2xl">
                ShelfZero
              </span>
              <p className="hidden truncate text-xs text-ink-muted sm:block">
                {t.brandSub}
              </p>
            </div>
          </div>

          {/* Right: Language + Read Aloud + Bell + Farmer Profile */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            {/* Language Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !langMenuOpen;
                  closeAllMenus();
                  setLangMenuOpen(next);
                }}
                aria-label="Select language"
                className="inline-flex h-10 items-center gap-1.5 rounded-[9999px] border border-border bg-bg px-3.5 text-sm font-semibold text-ink hover:border-soil sm:px-4"
              >
                <Icon name="globe" className="h-4 w-4 text-moss" />
                <span>{currentLangShort}</span>
                <Icon name="chevron-down" className="h-4 w-4 text-ink-muted" />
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
                        ? 'bg-moss text-surface'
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
              className="hidden h-10 items-center gap-2 rounded-[9999px] border border-border bg-bg px-4 text-sm font-semibold text-ink hover:border-moss hover:bg-moss-tint sm:inline-flex"
            >
              <Icon name="speaker" className="h-4 w-4 text-moss" />
              <span>{t.readAloud}</span>
            </button>

            {/* Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !bellOpen;
                  closeAllMenus();
                  setBellOpen(next);
                }}
                aria-label={t.alertsTitle}
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-[9999px] border border-border bg-bg text-ink hover:border-soil"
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
                </div>
              )}
            </div>

            {/* Farmer Profile Pill (Farmer ID switcher, New ID registration & Operator View) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !profileMenuOpen;
                  closeAllMenus();
                  setProfileMenuOpen(next);
                }}
                className="inline-flex h-10 items-center gap-2 rounded-[9999px] border border-border bg-bg pl-1.5 pr-3 text-sm font-semibold text-ink hover:border-moss"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#2D6A3E] text-surface">
                  <Icon name="user" className="h-4 w-4" />
                </span>
                <span className="hidden md:inline">{displayFarmerName}</span>
                <span className="rounded-full bg-moss-tint px-2 py-0.5 font-mono text-[11px] font-bold text-[#1E4D2B]">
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

                  {isGuestSession ? (
                    <button
                      type="button"
                      onClick={() => {
                        setLoginModalOpen(true);
                        setProfileMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-sm bg-[#2D6A3E] px-3 py-2 text-left text-sm font-bold text-surface hover:bg-[#1E4D2B]"
                    >
                      <Icon name="shield" className="h-4 w-4" />
                      <span>{t.signInAccountBtn}</span>
                    </button>
                  ) : (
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
                  )}

                  <div className="mt-2 border-t border-border pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRole('command_operator');
                        setProfileMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm font-semibold text-ink hover:bg-soil-tint"
                    >
                      <Icon name="sliders" className="h-4 w-4 text-soil" />
                      <span>{t.switchOperator}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        void reset();
                        setProfileMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm font-medium text-ink-muted hover:bg-soil-tint hover:text-ink"
                    >
                      <Icon name="refresh" className="h-4 w-4" />
                      <span>{t.resetDemo}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
    );
  }

  // Operator / Demo Mode Header (Full existing controls + switch back to Farmer View)
  return (
    <header className="sticky top-0 z-40 bg-bg text-ink">
      <div className="flex min-h-[80px] items-center justify-between gap-4 px-5 py-3 sm:px-7">
        {/* Left: Brand */}
        <div className="flex shrink-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-moss text-surface">
            <Icon name="sprout" className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <span className="font-heading text-2xl font-bold tracking-tight text-ink">
              ShelfZero
            </span>
            <p className="hidden truncate text-sm text-ink-muted 2xl:block">
              Harvest freshness, market prices &amp; shared transport
            </p>
          </div>
        </div>

        {/* Center: Horizontal Navigation Bar (Desktop) */}
        <div className="hidden min-w-0 flex-1 justify-center xl:flex">
          {renderOperatorNavLinks()}
        </div>

        {/* Right: Test Alerts + Language + Bell + Farmer View */}
        <div className="flex shrink-0 items-center gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !simMenuOpen;
                closeAllMenus();
                setSimMenuOpen(next);
              }}
              className="inline-flex h-11 items-center gap-2 rounded-[9999px] border border-border bg-surface px-4 text-sm font-medium text-ink hover:border-soil hover:bg-soil-tint"
            >
              <Icon name="sliders" className="h-4 w-4 text-soil" />
              <span className="hidden lg:inline">Test Alerts</span>
              <Icon name="chevron-down" className="h-4 w-4 text-ink-muted" />
            </button>

            {simMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-sm border border-border bg-surface p-2 shadow-sm">
                <div className="border-b border-border px-2.5 py-1.5 text-sm font-semibold text-soil">
                  Simulate Corridor Faults
                </div>
                <div className="mt-1 space-y-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void triggerCrisis('compressor_fail', 'TRK-01');
                      setSimMenuOpen(false);
                    }}
                    className="flex w-full items-center rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink hover:bg-moss-tint hover:text-moss disabled:opacity-50"
                  >
                    <span>Heat spike (TRK-01)</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void triggerCrisis('door_open', 'CHM-PMP-EVAP1');
                      setSimMenuOpen(false);
                    }}
                    className="flex w-full items-center rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink hover:bg-moss-tint hover:text-moss disabled:opacity-50"
                  >
                    <span>Door open (Storage)</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void triggerCrisis('highway_jam', 'TRK-01');
                      setSimMenuOpen(false);
                    }}
                    className="flex w-full items-center rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink hover:bg-moss-tint hover:text-moss disabled:opacity-50"
                  >
                    <span>6h Road jam (NH-160)</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void triggerCrisis('ethylene_alert', 'CHM-PMP-EVAP1');
                      setSimMenuOpen(false);
                    }}
                    className="flex w-full items-center rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink hover:bg-moss-tint hover:text-moss disabled:opacity-50"
                  >
                    <span>Gas alert (Mixed room)</span>
                  </button>
                </div>

                <div className="my-2 border-t border-border" />

                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      void toggleSensorMode();
                      setSimMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink hover:bg-moss-tint"
                  >
                    <span>{virtualMode ? 'Mode: Virtual Sim' : 'Mode: ESP32 Live'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void reset();
                      setSimMenuOpen(false);
                    }}
                    className="flex w-full items-center rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink-muted hover:bg-soil-tint hover:text-ink disabled:opacity-50"
                  >
                    <span>Reset demo state</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div data-no-translate="true" className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !langMenuOpen;
                closeAllMenus();
                setLangMenuOpen(next);
              }}
              aria-label="Select language"
              className="inline-flex h-11 items-center gap-2 rounded-[9999px] border border-border bg-surface px-4 text-sm font-medium text-ink hover:border-soil hover:bg-soil-tint"
            >
              <Icon name="globe" className="h-4 w-4 text-soil" />
              <span>{currentLangShort}</span>
              <Icon name="chevron-down" className="h-4 w-4 text-ink-muted" />
            </button>

            {langMenuOpen && (
              <div className="absolute right-0 mt-2 w-48 rounded-sm border border-border bg-surface p-2 shadow-sm">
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
                        ? 'bg-moss font-semibold text-surface'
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
              className={`relative inline-flex h-11 w-11 items-center justify-center rounded-[9999px] border ${unresolvedAlerts.length > 0
                ? 'border-brick bg-brick-tint text-brick'
                : 'border-border bg-surface text-ink hover:border-soil hover:bg-soil-tint'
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
              <div className="absolute right-0 mt-2 w-80 rounded-sm border border-border bg-surface p-4 sm:w-96">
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
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              closeAllMenus();
              setRole('farmer');
            }}
            className="inline-flex h-11 items-center gap-1.5 rounded-[9999px] border border-moss bg-moss-tint px-4 text-sm font-semibold text-moss hover:bg-moss hover:text-surface"
          >
            <Icon name="user" className="h-4 w-4" />
            <span>Farmer View</span>
          </button>
        </div>
      </div>

      <div className="px-4 pb-3 xl:hidden">{renderOperatorNavLinks()}</div>
    </header>
  );
};

import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { useCrisisRescue, useShelfZeroState } from '../../hooks';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import type { FarmerLanguage } from '../../types/shelfzero';

const NAV_ITEMS = [
  { to: '/farmer', label: 'Log Harvest' },
  { to: '/decisions', label: 'Prices & Sharing' },
  { to: '/storage', label: 'Storage' },
  { to: '/', label: 'Live Map' },
  { to: '/passport/LOT-NSK-104', label: 'Crop Record' },
  { to: '/impact', label: 'Earnings & Impact' },
];

const LANGUAGES: { code: FarmerLanguage; label: string; short: string }[] = [
  { code: 'en', label: 'English', short: 'English' },
  { code: 'mr', label: 'मराठी (Marathi)', short: 'मराठी' },
  { code: 'hi', label: 'हिंदी (Hindi)', short: 'हिंदी' },
];

export const CrisisSimulatorBar: React.FC = () => {
  const {
    lots,
    virtualMode,
    alerts,
    toggleSensorMode,
    setSelectedLotId,
    openRescueModalForLot,
  } = useShelfZeroState();
  const { language, setLanguage } = useSiteLanguage();
  const { busy, triggerCrisis, reset } = useCrisisRescue();

  const [bellOpen, setBellOpen] = useState(false);
  const [simMenuOpen, setSimMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  const unresolvedAlerts = alerts.filter((a) => !a.resolved);
  const redCount = lots.filter((l) => l.risk_status === 'RED').length;
  const currentLangShort = LANGUAGES.find((l) => l.code === language)?.short ?? 'English';

  const closeAllMenus = () => {
    setBellOpen(false);
    setSimMenuOpen(false);
    setLangMenuOpen(false);
  };

  const renderNavLinks = () => (
    <nav
      aria-label="Main navigation"
      className="flex items-center gap-1 overflow-x-auto rounded-[9999px] border border-border bg-surface p-1.5"
    >
      {NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          className={({ isActive }) =>
            `inline-flex h-10 items-center gap-1.5 rounded-[9999px] px-4 text-sm font-medium whitespace-nowrap ${
              isActive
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
          {renderNavLinks()}
        </div>

        {/* Right: Test Alerts + Language + Bell */}
        <div className="flex shrink-0 items-center gap-2.5">
          {/* Compact Simulator & Sensor Controls Dropdown */}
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
              <div className="absolute right-0 mt-2 w-64 rounded-sm border border-border bg-surface p-2">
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
              className="inline-flex h-11 items-center gap-2 rounded-[9999px] border border-border bg-surface px-4 text-sm font-medium text-ink hover:border-soil hover:bg-soil-tint"
            >
              <Icon name="globe" className="h-4 w-4 text-soil" />
              <span>{currentLangShort}</span>
              <Icon name="chevron-down" className="h-4 w-4 text-ink-muted" />
            </button>

            {langMenuOpen && (
              <div className="absolute right-0 mt-2 w-48 rounded-sm border border-border bg-surface p-2">
                <div className="space-y-1">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => {
                        setLanguage(l.code);
                        setLangMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-left text-sm font-medium ${
                        language === l.code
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

          {/* Live Alerts Bell (after Language switcher) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !bellOpen;
                closeAllMenus();
                setBellOpen(next);
              }}
              aria-label="Open alerts feed"
              className={`relative inline-flex h-11 w-11 items-center justify-center rounded-[9999px] border ${
                unresolvedAlerts.length > 0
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
                        className={`rounded-sm border p-3 text-sm ${
                          a.resolved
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
        </div>
      </div>

      {/* Responsive Horizontal Navigation Row (< xl screens) */}
      <div className="px-4 pb-3 xl:hidden">
        {renderNavLinks()}
      </div>
    </header>
  );
};

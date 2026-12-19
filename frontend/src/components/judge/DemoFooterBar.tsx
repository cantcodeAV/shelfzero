import React, { useState } from 'react';
import { Icon } from '../ui/Icon';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { useCrisisRescue, useShelfZeroState } from '../../hooks';

export const DemoFooterBar: React.FC = () => {
  const { virtualMode, toggleSensorMode, setAssumptionsOpen } = useShelfZeroState();
  const { language } = useSiteLanguage();
  const { busy, triggerCrisis, reset } = useCrisisRescue();
  const [open, setOpen] = useState(false);

  return (
    <footer data-no-translate="true" className="border-t border-border/70 bg-surface/60 px-5 py-2.5 text-xs text-ink-muted sm:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-medium tracking-tight">
          {language === 'mr'
            ? 'ShelfZero · महाराष्ट्र काढणी-पश्चात नेटवर्क'
            : language === 'hi'
              ? 'ShelfZero · महाराष्ट्र कटाई-पश्चात नेटवर्क'
              : 'ShelfZero · Maharashtra Post-Harvest Corridor'}
        </span>

        <div className="relative flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAssumptionsOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-border/80 bg-surface px-3 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-soil/40 hover:text-ink"
          >
            <Icon name="info" className="h-3.5 w-3.5 text-moss" />
            <span>
              {language === 'mr' ? 'डेटा व ताजेपणा माहिती' : language === 'hi' ? 'डेटा व ताज़गी जानकारी' : 'Data & Freshness Notes'}
            </span>
          </button>

          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((prev) => !prev)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-border/80 bg-surface px-3 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-soil/40 hover:text-ink"
          >
            <Icon name="sliders" className="h-3.5 w-3.5 text-soil" />
            <span>{language === 'mr' ? 'डेमो सिम्युलेटर' : language === 'hi' ? 'डेमो सिम्युलेटर' : 'Demo Simulator'}</span>
          </button>

          {open && (
            <div className="absolute bottom-full right-0 z-40 mb-2 w-64 rounded-sm border border-border bg-surface p-2">
              <div className="border-b border-border px-2.5 py-1.5 text-sm font-semibold text-soil">
                Simulate Corridor Faults
              </div>
              <div className="mt-1 space-y-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void triggerCrisis('compressor_fail', 'TRK-01');
                    setOpen(false);
                  }}
                  className="flex w-full items-center rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink hover:bg-moss-tint hover:text-moss disabled:opacity-50"
                >
                  <span>Heat spike (Truck 1)</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void triggerCrisis('door_open', 'CHM-PMP-EVAP1');
                    setOpen(false);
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
                    setOpen(false);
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
                    setOpen(false);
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
                    setOpen(false);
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
                    setOpen(false);
                  }}
                  className="flex w-full items-center rounded-sm px-2.5 py-2 text-left text-sm font-medium text-ink-muted hover:bg-soil-tint hover:text-ink disabled:opacity-50"
                >
                  <span>Reset demo state</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </footer>
  );
};

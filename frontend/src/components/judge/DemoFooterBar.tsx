import React, { useState } from 'react';
import { Icon } from '../ui/Icon';
import { useCrisisRescue, useShelfZeroState } from '../../hooks';

export const DemoFooterBar: React.FC = () => {
  const { virtualMode, toggleSensorMode } = useShelfZeroState();
  const { busy, triggerCrisis, reset } = useCrisisRescue();
  const [open, setOpen] = useState(false);

  return (
    <footer className="border-t border-border bg-bg px-5 py-3 text-sm text-ink-muted sm:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>ShelfZero: Nashik Corridor Farmer Advisory</span>

        <div className="relative">
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1 text-sm font-medium text-ink-muted hover:border-soil hover:text-ink"
          >
            <Icon name="sliders" className="h-4 w-4 text-soil" />
            <span>Demo Simulator</span>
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

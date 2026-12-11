import React, { useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { KpiStrip } from '../components/judge/KpiStrip';
import { AgriRadarMap } from '../components/map/AgriRadarMap';
import { StatusPill } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import type { CropType } from '../types/shelfzero';

export const CommandCenter: React.FC = () => {
  const {
    lots,
    hubs,
    markets,
    trucks,
    secondaryBuyers,
    kpis,
    setSelectedLotId,
    openRescueModalForLot,
  } = useShelfZeroState();
  const [cropFilter, setCropFilter] = useState<CropType | 'all'>('all');

  const filteredLots =
    cropFilter === 'all' ? lots : lots.filter((l) => l.crop === cropFilter);
  const redLots = lots.filter((l) => l.risk_status === 'RED');

  return (
    <div className="w-full space-y-4 p-4 sm:p-5">
      {/* Page Title */}
      <div className="border-b border-border pb-2.5">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-soil">
          Corridor Overview
        </h1>
        <p className="mt-1 text-base text-ink-muted">
          Live crop freshness, active trucks, and storage hubs across the Nashik–Pune–Mumbai corridor
        </p>
      </div>

      {/* Top KPI Summary Strip */}
      <KpiStrip kpis={kpis} />

      {/* Clean Single-Line Urgent Alert Banner */}
      {redLots.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-brick bg-brick-tint px-4 py-3 text-base text-ink">
          <div className="flex items-center gap-3">
            <Icon name="alert" className="h-5 w-5 shrink-0 text-brick" />
            <div>
              <strong className="text-brick">
                {redLots.length} {redLots.length === 1 ? 'crop batch needs' : 'crop batches need'} urgent action
              </strong>
              <span className="ml-2 text-sm text-ink-muted">
                Most urgent: {redLots[0].lot_id} ({redLots[0].crop}, {redLots[0].effective_rsl_hours}h freshness left vs {redLots[0].eta_hours}h travel)
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void openRescueModalForLot(redLots[0].lot_id)}
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-sm bg-moss px-4 py-2 text-sm font-semibold text-surface hover:bg-moss-dark"
          >
            <span>Save my crop</span>
          </button>
        </div>
      )}

      {/* Corridor Map + Active Crop Batches */}
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
        <div className="h-[520px] xl:col-span-7 xl:h-[580px] 2xl:col-span-8">
          <AgriRadarMap
            lots={lots}
            hubs={hubs}
            markets={markets}
            trucks={trucks}
            secondaryBuyers={secondaryBuyers}
            onSelectLot={(id) => setSelectedLotId(id)}
          />
        </div>

        <div className="flex flex-col xl:col-span-5 xl:h-[580px] 2xl:col-span-4">
          <div className="flex h-full flex-col rounded-sm border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <h2 className="font-heading text-lg font-semibold text-soil">
                  Active Crop Batches ({filteredLots.length})
                </h2>
                <p className="text-sm text-ink-muted">
                  Most urgent freshness first • Tap any crop for advice
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-sm border border-border bg-bg p-1 text-sm font-semibold">
                {(['all', 'tomato', 'onion', 'potato'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCropFilter(c)}
                    className={`min-h-[34px] rounded-sm px-2.5 py-1 capitalize ${
                      cropFilter === c
                        ? 'bg-moss text-surface'
                        : 'bg-surface text-soil hover:bg-soil-tint'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 max-h-[520px] flex-1 space-y-2.5 overflow-y-auto pr-1">
              {filteredLots.map((lot) => (
                <button
                  key={lot.lot_id}
                  type="button"
                  onClick={() => setSelectedLotId(lot.lot_id)}
                  className={`group block w-full rounded-sm border p-3.5 text-left ${
                    lot.risk_status === 'RED'
                      ? 'border-brick bg-brick-tint'
                      : 'border-border bg-bg hover:border-moss hover:bg-soil-tint'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular-nums text-base font-semibold text-ink group-hover:text-moss">
                        {lot.lot_id}
                      </span>
                      <span className="rounded-sm border border-border bg-surface px-2 py-0.5 text-sm font-medium capitalize text-soil">
                        {lot.crop}, {lot.quantity_q}q
                      </span>
                    </div>

                    <StatusPill status={lot.risk_status} />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted">
                    <span className="flex items-center gap-3">
                      <span className="font-medium text-ink">
                        {lot.rsl_hours.toFixed(1)}h fresh
                      </span>
                      <span>
                        {lot.temp_c.toFixed(1)}°C
                      </span>
                    </span>
                    <span className="tabular-nums">
                      {lot.location.node_id} to <strong className="text-ink">{lot.destination_id}</strong> ({lot.eta_hours.toFixed(1)}h)
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

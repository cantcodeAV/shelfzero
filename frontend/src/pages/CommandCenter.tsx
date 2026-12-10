import React, { useState } from 'react';
import { AlertOctagon, ArrowUpRight, Clock, Filter, LifeBuoy, Thermometer } from 'lucide-react';
import { KpiStrip } from '../components/judge/KpiStrip';
import { AgriRadarMap } from '../components/map/AgriRadarMap';
import { AvailabilityChart } from '../components/twin/AvailabilityChart';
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
    <div className="space-y-5 p-4 sm:p-6">
      {/* Top KPI Summary Strip */}
      <KpiStrip kpis={kpis} />

      {/* Active Spoiling Risk Alert Ribbon */}
      {redLots.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger-border bg-danger-tint px-4 py-3 text-base text-ink">
          <div className="flex items-center gap-2.5">
            <AlertOctagon className="h-5 w-5 shrink-0 text-danger" />
            <span>
              <strong className="text-danger">Spoiling risk:</strong>{' '}
              {redLots
                .map((l) => `${l.lot_id} (${l.crop}, ${l.effective_rsl_hours}h freshness left vs ${l.eta_hours}h travel)`)
                .join(' • ')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void openRescueModalForLot(redLots[0].lot_id)}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-md bg-brand px-4 py-2 text-base font-semibold text-white hover:bg-brand-hover"
          >
            <LifeBuoy className="h-4 w-4" />
            <span>Save my crop</span>
          </button>
        </div>
      )}

      {/* Corridor Map + Forecast & Active Crop List */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="h-[520px] xl:col-span-7 xl:h-[680px] 2xl:col-span-8">
          <AgriRadarMap
            lots={lots}
            hubs={hubs}
            markets={markets}
            trucks={trucks}
            secondaryBuyers={secondaryBuyers}
            onSelectLot={(id) => setSelectedLotId(id)}
          />
        </div>

        <div className="flex flex-col gap-5 xl:col-span-5 2xl:col-span-4">
          <AvailabilityChart compact />

          {/* Active Crops List */}
          <div className="flex flex-1 flex-col rounded-lg border border-line bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <div>
                <h2 className="text-lg font-bold text-ink">
                  Active Crop Batches ({filteredLots.length})
                </h2>
                <p className="text-sm text-ink-muted">
                  Most urgent freshness first • Tap any crop to view advice
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-md border border-line bg-canvas p-1 text-sm font-medium">
                <Filter className="ml-1.5 h-4 w-4 text-ink-muted" />
                {(['all', 'tomato', 'onion', 'potato'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCropFilter(c)}
                    className={`min-h-[36px] rounded-md px-2.5 py-1 capitalize transition-colors ${
                      cropFilter === c
                        ? 'bg-brand font-semibold text-white'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
              {filteredLots.map((lot) => (
                <button
                  key={lot.lot_id}
                  type="button"
                  onClick={() => setSelectedLotId(lot.lot_id)}
                  className={`group block w-full rounded-lg border p-3.5 text-left transition-colors ${
                    lot.risk_status === 'RED'
                      ? 'border-danger-border bg-danger-tint/60 hover:border-danger'
                      : 'border-line bg-canvas/50 hover:border-brand hover:bg-surface'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-bold text-ink group-hover:text-brand">
                        {lot.lot_id}
                      </span>
                      <span className="rounded-md border border-line bg-surface px-2 py-0.5 text-sm font-medium capitalize text-ink">
                        {lot.crop} • {lot.quantity_q}q
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <StatusPill status={lot.risk_status} />
                      <ArrowUpRight className="h-4 w-4 text-ink-muted group-hover:text-brand" />
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted">
                    <span className="flex items-center gap-3">
                      <span className="flex items-center gap-1 font-medium text-ink">
                        <Clock className="h-4 w-4 text-brand" />
                        {lot.rsl_hours.toFixed(1)}h fresh
                      </span>
                      <span className="flex items-center gap-1">
                        <Thermometer className="h-4 w-4 text-warn" />
                        {lot.temp_c.toFixed(1)}°C
                      </span>
                    </span>
                    <span className="font-mono">
                      {lot.location.node_id} → <strong className="text-ink">{lot.destination_id}</strong> ({lot.eta_hours.toFixed(1)}h)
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

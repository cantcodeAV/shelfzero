import React, { useState } from 'react';
import { AlertOctagon, ArrowUpRight, Clock, Filter, LifeBuoy, Thermometer } from 'lucide-react';
import { KpiStrip } from '../components/judge/KpiStrip';
import { AgriRadarMap } from '../components/map/AgriRadarMap';
import { AvailabilityChart } from '../components/twin/AvailabilityChart';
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
    <div className="space-y-4 p-4">
      {/* Top 7-KPI Counterfactual Strip */}
      <KpiStrip kpis={kpis} />

      {/* Active RED Alert Ribbon (if modal minimized while a RED lot exists) */}
      {redLots.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/60 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-100">
          <div className="flex items-center gap-2">
            <AlertOctagon className="h-4 w-4 animate-pulse text-rose-400" />
            <span>
              <strong>CRITICAL BIOLOGICAL EXCURSION:</strong>{' '}
              {redLots.map((l) => `${l.lot_id} (${l.crop}, eff. RSL ${l.effective_rsl_hours}h vs ETA ${l.eta_hours}h)`).join(' • ')}
            </span>
          </div>
          <button
            onClick={() => void openRescueModalForLot(redLots[0].lot_id)}
            className="flex items-center gap-1.5 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-extrabold text-white shadow hover:bg-rose-400"
          >
            <LifeBuoy className="h-3.5 w-3.5" />
            <span>Open 4-Tier Rescue Cascade</span>
          </button>
        </div>
      )}

      {/* Main 65% Agri-Radar Map + 35% Right Intelligence Column */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* 65% Width Center Map (8/12 cols on XL) */}
        <div className="h-[540px] xl:col-span-7 2xl:col-span-8 xl:h-[670px]">
          <AgriRadarMap
            lots={lots}
            hubs={hubs}
            markets={markets}
            trucks={trucks}
            secondaryBuyers={secondaryBuyers}
            onSelectLot={(id) => setSelectedLotId(id)}
          />
        </div>

        {/* 35% Width Right Stack: 3-7d Forecast + FEFO Active Lot Registry */}
        <div className="flex flex-col gap-4 xl:col-span-5 2xl:col-span-4">
          <AvailabilityChart compact />

          {/* Live FEFO Active Lot Registry */}
          <div className="flex flex-1 flex-col rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div>
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">
                  FEFO Active Lot Registry ({filteredLots.length})
                </h2>
                <p className="text-[11px] text-slate-400">
                  Sorted by urgency (lowest remaining shelf life first) • Click to open Twin
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[10px] font-semibold">
                <Filter className="ml-1.5 h-3 w-3 text-slate-500" />
                {(['all', 'tomato', 'onion', 'potato'] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => setCropFilter(c)}
                    className={`rounded px-2 py-0.5 capitalize ${
                      cropFilter === c
                        ? 'bg-slate-800 text-emerald-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-2.5 max-h-[330px] space-y-2 overflow-y-auto pr-1">
              {filteredLots.map((lot) => {
                const badge =
                  lot.risk_status === 'RED'
                    ? 'border-rose-500/60 bg-rose-500/20 text-rose-200 sz-pulse-red'
                    : lot.risk_status === 'AMBER'
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';

                return (
                  <div
                    key={lot.lot_id}
                    onClick={() => setSelectedLotId(lot.lot_id)}
                    className={`group cursor-pointer rounded-xl border p-2.5 transition ${
                      lot.risk_status === 'RED'
                        ? 'border-rose-500/50 bg-rose-950/25 hover:border-rose-400'
                        : 'border-slate-800 bg-slate-950/80 hover:border-emerald-500/40 hover:bg-slate-950'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-white group-hover:text-emerald-300">
                          {lot.lot_id}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold capitalize text-slate-300">
                          {lot.crop} • {lot.quantity_q}q
                        </span>
                        <span className="hidden font-mono text-[10px] text-slate-400 sm:inline">
                          [{lot.storage_tier}]
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${badge}`}>
                          {lot.risk_status}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-emerald-400" />
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-slate-400">
                      <span className="flex items-center gap-2">
                        <span className="flex items-center gap-1 text-slate-200">
                          <Clock className="h-3 w-3 text-emerald-400" />
                          RSL {lot.rsl_hours.toFixed(1)}h
                        </span>
                        <span className="flex items-center gap-0.5">
                          <Thermometer className="h-3 w-3 text-rose-400" />
                          {lot.temp_c.toFixed(1)}°C
                        </span>
                      </span>
                      <span>
                        {lot.location.node_id} → <strong className="text-slate-200">{lot.destination_id}</strong> ({lot.eta_hours.toFixed(1)}h)
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

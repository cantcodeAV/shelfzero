import React from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import type { GapHeatmapBlock, SecondaryBuyer } from '../../types/shelfzero';

interface ColdChainHeatMapProps {
  blocks: GapHeatmapBlock[];
  buyers: SecondaryBuyer[];
}

export const ColdChainHeatMap: React.FC<ColdChainHeatMapProps> = ({ blocks, buyers }) => {
  return (
    <div className="relative h-80 w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
      <MapContainer
        center={[20.06, 73.96]}
        zoom={9}
        scrollWheelZoom={false}
        className="h-full w-full z-0"
      >
        <TileLayer
          attribution='&copy; <a href="https://carto.com/">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        />

        {blocks.map((blk) => {
          const color =
            blk.gap_severity === 'CRITICAL'
              ? '#f43f5e'
              : blk.gap_severity === 'HIGH'
              ? '#f59e0b'
              : '#38bdf8';
          const radius = Math.max(14, Math.min(32, blk.gap_q / 32));

          return (
            <CircleMarker
              key={blk.block}
              center={[blk.lat, blk.lng]}
              radius={radius}
              pathOptions={{
                color,
                fillColor: color,
                fillOpacity: 0.42,
                weight: 2,
              }}
            >
              <Popup>
                <div className="min-w-[185px] text-xs">
                  <div className="font-bold text-white">{blk.block} Taluka</div>
                  <div className="mt-1 font-mono text-[11px] text-slate-300">
                    Primary Crop: <span className="capitalize text-emerald-300">{blk.primary_crop}</span>
                    <br />
                    Daily Surplus: {blk.daily_surplus_q} q/day
                    <br />
                    Cold-Chain Cap: {blk.cold_chain_capacity_q} q/day
                    <br />
                    <strong className="text-rose-300">Deficit Gap: {blk.gap_q} q/day ({blk.gap_severity})</strong>
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}

        {buyers.map((b) => (
          <CircleMarker
            key={b.buyer_id}
            center={[b.lat, b.lng]}
            radius={5}
            pathOptions={{
              color: '#10b981',
              fillColor: '#10b981',
              fillOpacity: 0.9,
              weight: 1.5,
            }}
          >
            <Popup>
              <div className="text-xs">
                <strong className="text-emerald-300">Tier {b.tier}: {b.name}</strong>
                <div className="text-[11px] text-slate-300">
                  Intake: {b.intake_capacity_q}q • {b.accepted_crops.join(', ')}
                </div>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>

      <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-[400] flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-[10px] font-semibold text-slate-300">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Critical Gap (&gt;800q)
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> High Gap (500–800q)
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Secondary Salvage Node
        </span>
      </div>
    </div>
  );
};

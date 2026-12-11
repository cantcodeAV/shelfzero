import React from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import type { GapHeatmapBlock, SecondaryBuyer } from '../../types/shelfzero';

interface ColdChainHeatMapProps {
  blocks: GapHeatmapBlock[];
  buyers: SecondaryBuyer[];
}

export const ColdChainHeatMap: React.FC<ColdChainHeatMapProps> = ({ blocks, buyers }) => {
  return (
    <div className="relative h-80 w-full overflow-hidden rounded-sm border border-border bg-surface">
      <MapContainer
        center={[20.06, 73.96]}
        zoom={9}
        scrollWheelZoom={false}
        className="z-0 h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {blocks.map((blk) => {
          const color =
            blk.gap_severity === 'CRITICAL'
              ? '#A83B2D'
              : blk.gap_severity === 'HIGH'
              ? '#8F6518'
              : '#356B3D';
          const radius = Math.max(14, Math.min(32, blk.gap_q / 32));

          return (
            <CircleMarker
              key={blk.block}
              center={[blk.lat, blk.lng]}
              radius={radius}
              pathOptions={{
                color,
                fillColor: color,
                fillOpacity: 0.35,
                weight: 2,
              }}
            >
              <Popup>
                <div className="min-w-[195px] text-sm">
                  <div className="font-bold text-soil">{blk.block} Taluka</div>
                  <div className="mt-1 text-sm text-ink-muted">
                    Main Crop: <span className="capitalize font-semibold text-moss">{blk.primary_crop}</span>
                    <br />
                    Daily Harvest: {blk.daily_surplus_q} q/day
                    <br />
                    Storage Space: {blk.cold_chain_capacity_q} q/day
                    <br />
                    <strong className="text-brick">Shortage: {blk.gap_q} q/day ({blk.gap_severity})</strong>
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
              color: '#356B3D',
              fillColor: '#356B3D',
              fillOpacity: 0.9,
              weight: 1.5,
            }}
          >
            <Popup>
              <div className="text-sm">
                <strong className="text-moss">Option {b.tier}: {b.name}</strong>
                <div className="text-sm text-ink-muted">
                  Capacity: {b.intake_capacity_q}q • {b.accepted_crops.join(', ')}
                </div>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>

      <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-[400] flex flex-wrap items-center gap-3 rounded-sm border border-border bg-surface/95 px-3 py-1.5 text-sm font-medium text-ink">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-brick" /> High Shortage (&gt;800q)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-ochre" /> Medium (500–800q)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-moss" /> Backup Buyer
        </span>
      </div>
    </div>
  );
};

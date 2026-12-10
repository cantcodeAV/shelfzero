import React, { useMemo, useRef } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Polyline, Popup, TileLayer } from 'react-leaflet';
import type { Lot, MarketNode, SecondaryBuyer, StorageHub, Truck } from '../../types/shelfzero';

interface AgriRadarMapProps {
  lots: Lot[];
  hubs: StorageHub[];
  markets: MarketNode[];
  trucks: Truck[];
  secondaryBuyers: SecondaryBuyer[];
  onSelectLot: (lotId: string) => void;
}

function makeDivIcon(html: string, size: [number, number] = [34, 34]) {
  return L.divIcon({
    html,
    className: 'sz-custom-div-icon',
    iconSize: size,
    iconAnchor: [size[0] / 2, size[1] / 2],
  });
}

export const AgriRadarMap: React.FC<AgriRadarMapProps> = ({
  lots,
  hubs,
  markets,
  trucks,
  secondaryBuyers,
  onSelectLot,
}) => {
  const lotsById = useMemo(() => {
    const map: Record<string, Lot> = {};
    for (const l of lots) map[l.lot_id] = l;
    return map;
  }, [lots]);

  const hubIcon = useMemo(
    () =>
      makeDivIcon(
        `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:10px;background:#0f172a;border:2px solid #38bdf8;color:#38bdf8;font-weight:800;font-size:11px;box-shadow:0 0 12px rgba(56,189,248,0.45);">HUB</div>`,
        [30, 30],
      ),
    [],
  );

  const marketIcon = useMemo(
    () =>
      makeDivIcon(
        `<div style="display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:999px;background:#1e1b4b;border:2px solid #a78bfa;color:#e9d5ff;font-weight:800;font-size:10px;box-shadow:0 0 14px rgba(167,139,250,0.45);">APMC</div>`,
        [34, 34],
      ),
    [],
  );

  const buyerIcon = useMemo(
    () =>
      makeDivIcon(
        `<div style="display:flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:6px;background:#022c22;border:1.5px solid #14b8a6;color:#5eead4;font-weight:700;font-size:9px;">B</div>`,
        [20, 20],
      ),
    [],
  );

  // Cache truck L.DivIcon instances by visual signature to avoid DOM churn & popup flicker on 2s ticks
  const truckIconCacheRef = useRef<Map<string, L.DivIcon>>(new Map());
  const getTruckIcon = (
    truckId: string,
    worstRisk: 'RED' | 'AMBER' | 'GREEN',
    tempC: number,
    etaH: number,
  ): L.DivIcon => {
    const key = `${truckId}|${worstRisk}|${tempC.toFixed(1)}|${etaH.toFixed(1)}`;
    const existing = truckIconCacheRef.current.get(key);
    if (existing) return existing;
    const bg =
      worstRisk === 'RED' ? '#e11d48' : worstRisk === 'AMBER' ? '#d97706' : '#059669';
    const pulseClass = worstRisk === 'RED' ? 'sz-pulse-red' : '';
    const icon = makeDivIcon(
      `<div class="${pulseClass}" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:3px 7px;border-radius:10px;background:${bg};border:2px solid #ffffff;color:#ffffff;font-weight:800;font-size:10px;white-space:nowrap;box-shadow:0 6px 16px rgba(0,0,0,0.65);">
        <span>🚚 ${truckId}</span>
        <span style="font-size:9px;font-family:monospace;">${tempC.toFixed(1)}°C • ${etaH.toFixed(1)}h</span>
      </div>`,
      [82, 38],
    );
    if (truckIconCacheRef.current.size > 60) {
      truckIconCacheRef.current.clear();
    }
    truckIconCacheRef.current.set(key, icon);
    return icon;
  };

  return (
    <div className="relative h-full min-h-[430px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-xl">
      <MapContainer
        center={[19.52, 73.72]}
        zoom={8}
        scrollWheelZoom={true}
        className="h-full min-h-[430px] w-full z-0"
      >
        <TileLayer
          attribution='&copy; <a href="https://carto.com/">CARTO</a> &copy; OpenStreetMap'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        />

        {/* Active Truck Route Polylines */}
        {trucks
          .filter((t) => t.waypoints.length >= 2 && (t.status === 'IN_TRANSIT' || t.load_q > 0))
          .map((trk) => {
            const trkLots = trk.lot_ids.map((id) => lotsById[id]).filter(Boolean);
            const hasRed = trkLots.some((l) => l.risk_status === 'RED');
            const color = hasRed
              ? '#f43f5e'
              : trk.rerouted
              ? '#10b981'
              : '#38bdf8';

            return (
              <Polyline
                key={`route-${trk.truck_id}-${trk.destination_id}-${String(trk.rerouted)}`}
                positions={trk.waypoints}
                pathOptions={{
                  color,
                  weight: trk.rerouted || hasRed ? 4 : 2.8,
                  opacity: 0.9,
                  dashArray: '10 6',
                  className: 'sz-animated-route',
                }}
              />
            );
          })}

        {/* Storage Hubs */}
        {hubs.map((hub) => {
          const totalCap = hub.chambers.reduce((s, c) => s + c.capacity_q, 0);
          const totalOcc = hub.chambers.reduce((s, c) => s + c.occupied_q, 0);
          const firstLotId = hub.chambers.flatMap((c) => c.lot_ids)[0];

          return (
            <Marker key={hub.hub_id} position={[hub.lat, hub.lng]} icon={hubIcon}>
              <Popup>
                <div className="min-w-[190px] text-xs">
                  <div className="font-bold text-sky-300">{hub.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-300">
                    Block: {hub.block} • Load: {totalOcc}q / {totalCap}q
                  </div>
                  <div className="mt-1.5 space-y-1">
                    {hub.chambers.map((c) => (
                      <div key={c.chamber_id} className="rounded bg-slate-800/80 px-2 py-1 text-[10px]">
                        <span className="font-semibold text-white">{c.name}</span>: {c.temp_c}°C /{' '}
                        {c.rh_pct}% RH
                      </div>
                    ))}
                  </div>
                  {firstLotId && (
                    <button
                      onClick={() => onSelectLot(firstLotId)}
                      className="mt-2 w-full rounded bg-sky-500/20 px-2 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/30"
                    >
                      Inspect Stored Lot ({firstLotId})
                    </button>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* APMC Markets */}
        {markets.map((mkt) => (
          <Marker key={mkt.market_id} position={[mkt.lat, mkt.lng]} icon={marketIcon}>
            <Popup>
              <div className="min-w-[175px] text-xs">
                <div className="font-bold text-purple-300">{mkt.name}</div>
                <div className="mt-1 font-mono text-[11px] text-slate-300">
                  ID: {mkt.market_id}
                  <br />
                  Corridor Dist: {mkt.distance_from_nashik_km} km
                  <br />
                  Base Haul: ₹{mkt.transport_cost_per_q}/q ({mkt.base_eta_hours}h)
                </div>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Secondary Rescue Buyers (Tier 2/3/4) */}
        {secondaryBuyers.map((b) => (
          <Marker key={b.buyer_id} position={[b.lat, b.lng]} icon={buyerIcon}>
            <Popup>
              <div className="min-w-[175px] text-xs">
                <div className="font-bold text-teal-300">
                  Tier {b.tier}: {b.name}
                </div>
                <div className="mt-1 text-[11px] text-slate-300">
                  Category: <span className="capitalize">{b.category.replace('_', ' ')}</span>
                  <br />
                  Intake Capacity: {b.intake_capacity_q} q
                  <br />
                  Crops: {b.accepted_crops.join(', ')}
                </div>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Live Transit Trucks */}
        {trucks
          .filter((t) => t.status === 'IN_TRANSIT' || t.load_q > 0)
          .map((trk) => {
            const trkLots = trk.lot_ids.map((id) => lotsById[id]).filter(Boolean);
            const primaryLot = trkLots[0];
            const worstRisk = trkLots.some((l) => l.risk_status === 'RED')
              ? 'RED'
              : trkLots.some((l) => l.risk_status === 'AMBER')
              ? 'AMBER'
              : 'GREEN';

            const trkIcon = getTruckIcon(trk.truck_id, worstRisk, trk.temp_c, trk.eta_hours);

            return (
              <Marker
                key={trk.truck_id}
                position={[trk.lat, trk.lng]}
                icon={trkIcon}
              >
                <Popup>
                  <div className="min-w-[195px] text-xs">
                    <div className="flex items-center justify-between font-bold text-white">
                      <span>{trk.truck_id}</span>
                      {trk.rerouted && (
                        <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950">
                          REROUTED
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-300">
                      {trk.vehicle_type}
                      <br />
                      Dest: <strong className="text-emerald-300">{trk.destination_id}</strong> (ETA{' '}
                      {trk.eta_hours}h)
                      <br />
                      Telemetry: {trk.temp_c}°C / {trk.rh_pct}% RH
                    </div>
                    {primaryLot && (
                      <button
                        onClick={() => onSelectLot(primaryLot.lot_id)}
                        className="mt-2 w-full rounded bg-emerald-500 px-2 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400"
                      >
                        Open Digital Twin ({primaryLot.lot_id})
                      </button>
                    )}
                  </div>
                </Popup>
              </Marker>
            );
          })}
      </MapContainer>

      {/* Floating Map Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/90 px-3 py-2 text-[10px] font-semibold text-slate-300 backdrop-blur-md">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Safe (&gt;48h)
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Watch (12–48h)
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Critical (&lt;12h / Rescue)
        </span>
        <span className="flex items-center gap-1 text-sky-300">■ Hub</span>
        <span className="flex items-center gap-1 text-purple-300">● APMC</span>
        <span className="flex items-center gap-1 text-teal-300">◆ Salvage Buyer</span>
      </div>
    </div>
  );
};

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
        `<div style="display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:4px;background:#FCFBF7;border:2px solid #3F5531;color:#3F5531;font-weight:700;font-size:11px;">HUB</div>`,
        [32, 32],
      ),
    [],
  );

  const marketIcon = useMemo(
    () =>
      makeDivIcon(
        `<div style="display:flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:4px;background:#3B4D2E;border:2px solid #FCFBF7;color:#FCFBF7;font-weight:700;font-size:10px;">APMC</div>`,
        [38, 38],
      ),
    [],
  );

  const buyerIcon = useMemo(
    () =>
      makeDivIcon(
        `<div style="display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:4px;background:#E3F2DE;border:2px solid #3F5531;color:#232B1E;font-weight:700;font-size:10px;">B</div>`,
        [22, 22],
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
      worstRisk === 'RED' ? '#B84A32' : worstRisk === 'AMBER' ? '#9A6B16' : '#3F5531';
    const pulseClass = worstRisk === 'RED' ? 'sz-pulse-red' : '';
    const icon = makeDivIcon(
      `<div class="${pulseClass}" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:4px 8px;border-radius:4px;background:${bg};border:2px solid #FCFBF7;color:#FCFBF7;font-weight:700;font-size:11px;white-space:nowrap;">
        <span>${truckId}</span>
        <span style="font-size:10px;font-variant-numeric:tabular-nums;">${tempC.toFixed(1)}°C · ${etaH.toFixed(1)}h</span>
      </div>`,
      [88, 40],
    );
    if (truckIconCacheRef.current.size > 60) {
      truckIconCacheRef.current.clear();
    }
    truckIconCacheRef.current.set(key, icon);
    return icon;
  };

  return (
    <div className="relative h-full min-h-[430px] w-full overflow-hidden rounded-sm border border-border bg-surface">
      <MapContainer
        center={[19.52, 73.72]}
        zoom={8}
        scrollWheelZoom={true}
        className="z-0 h-full min-h-[430px] w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {/* Active Truck Route Polylines */}
        {trucks
          .filter((t) => t.waypoints.length >= 2 && (t.status === 'IN_TRANSIT' || t.load_q > 0))
          .map((trk) => {
            const trkLots = trk.lot_ids.map((id) => lotsById[id]).filter(Boolean);
            const hasRed = trkLots.some((l) => l.risk_status === 'RED');
            const color = hasRed
              ? '#A83B2D'
              : trk.rerouted
              ? '#356B3D'
              : '#4E6454';

            return (
              <Polyline
                key={`route-${trk.truck_id}-${trk.destination_id}-${String(trk.rerouted)}`}
                positions={trk.waypoints}
                pathOptions={{
                  color,
                  weight: trk.rerouted || hasRed ? 4 : 3,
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
                <div className="min-w-[200px] text-sm">
                  <div className="font-bold text-soil">{hub.name}</div>
                  <div className="mt-0.5 text-sm text-ink-muted">
                    Block: {hub.block} • Load: {totalOcc}q / {totalCap}q
                  </div>
                  <div className="mt-2 space-y-1">
                    {hub.chambers.map((c) => (
                      <div key={c.chamber_id} className="rounded bg-bg px-2 py-1 text-sm text-ink">
                        <span className="font-semibold">{c.name}</span>: {c.temp_c}°C / {c.rh_pct}% RH
                      </div>
                    ))}
                  </div>
                  {firstLotId && (
                    <button
                      type="button"
                      onClick={() => onSelectLot(firstLotId)}
                      className="mt-2 w-full rounded-sm bg-moss px-3 py-1.5 text-sm font-semibold text-surface hover:bg-moss-dark"
                    >
                      View Stored Crop ({firstLotId})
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
              <div className="min-w-[185px] text-sm">
                <div className="font-bold text-soil">{mkt.name}</div>
                <div className="mt-1 tabular-nums text-sm text-ink-muted">
                  ID: {mkt.market_id}
                  <br />
                  Distance: {mkt.distance_from_nashik_km} km
                  <br />
                  Transport: ₹{mkt.transport_cost_per_q}/q ({mkt.base_eta_hours}h)
                </div>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Secondary Rescue Buyers (Tier 2/3/4) */}
        {secondaryBuyers.map((b) => (
          <Marker key={b.buyer_id} position={[b.lat, b.lng]} icon={buyerIcon}>
            <Popup>
              <div className="min-w-[185px] text-sm">
                <div className="font-bold text-soil">
                  Option {b.tier}: {b.name}
                </div>
                <div className="mt-1 text-sm text-ink-muted">
                  Type: <span className="capitalize">{b.category.replace('_', ' ')}</span>
                  <br />
                  Capacity: {b.intake_capacity_q} q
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
                  <div className="min-w-[205px] text-sm">
                    <div className="flex items-center justify-between font-bold text-ink">
                      <span>{trk.truck_id}</span>
                      {trk.rerouted && (
                        <span className="rounded bg-moss px-2 py-0.5 text-sm font-semibold text-surface">
                          Rerouted
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-sm text-ink-muted">
                      {trk.vehicle_type}
                      <br />
                      To: <strong className="text-ink">{trk.destination_id}</strong> (ETA{' '}
                      {trk.eta_hours}h)
                      <br />
                      Temp: {trk.temp_c}°C / {trk.rh_pct}% RH
                    </div>
                    {primaryLot && (
                      <button
                        type="button"
                        onClick={() => onSelectLot(primaryLot.lot_id)}
                        className="mt-2 w-full rounded-sm bg-moss px-3 py-1.5 text-sm font-semibold text-surface hover:bg-moss-dark"
                      >
                        View Crop ({primaryLot.lot_id})
                      </button>
                    )}
                  </div>
                </Popup>
              </Marker>
            );
          })}
      </MapContainer>

      {/* Map Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-3 rounded-sm border border-border bg-surface/95 px-3 py-2 text-xs font-medium text-ink shadow-sm sm:text-sm">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-moss" /> Safe
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-ochre" /> Watch
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-brick" /> Spoiling
        </span>
        <span className="flex items-center gap-1.5 text-soil">
          <span className="inline-block rounded border border-[#3F5531] bg-[#FCFBF7] px-1 text-[9px] font-bold text-[#3F5531]">
            HUB
          </span>{' '}
          Storage
        </span>
        <span className="flex items-center gap-1.5 text-soil">
          <span className="inline-block rounded bg-[#3B4D2E] px-1 text-[9px] font-bold text-[#FCFBF7]">
            APMC
          </span>{' '}
          Market
        </span>
        <span className="flex items-center gap-1.5 text-soil">
          <span className="inline-block rounded border border-[#3F5531] bg-[#E3F2DE] px-1 text-[9px] font-bold text-[#232B1E]">
            B
          </span>{' '}
          Rescue Buyer
        </span>
      </div>
    </div>
  );
};

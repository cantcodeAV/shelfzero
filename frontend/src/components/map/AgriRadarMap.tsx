import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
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

function jitterCoordinate(lat: number, lng: number, seenCounts: Map<string, number>): [number, number] {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const idx = seenCounts.get(key) ?? 0;
  seenCounts.set(key, idx + 1);
  if (idx === 0) return [lat, lng];
  const angle = (idx * 65 * Math.PI) / 180;
  const radius = 0.008 * (1 + Math.floor((idx - 1) / 6) * 0.65);
  return [Number((lat + Math.sin(angle) * radius).toFixed(5)), Number((lng + Math.cos(angle) * radius).toFixed(5))];
}

const MapViewportController: React.FC<{
  points: [number, number][];
  boundsKey: string;
  fitNonce: number;
}> = ({ points, boundsKey, fitNonce }) => {
  const map = useMap();
  const lastKeyRef = useRef<string>('');

  useEffect(() => {
    const container = map.getContainer();
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [map]);

  useEffect(() => {
    map.invalidateSize({ animate: false });
    if (points.length === 0) return;
    const compositeKey = `${boundsKey}|${fitNonce}`;
    if (lastKeyRef.current === compositeKey) return;
    lastKeyRef.current = compositeKey;
    const valid = points.filter(
      ([la, ln]) => Number.isFinite(la) && Number.isFinite(ln) && la >= 14.5 && la <= 23.5 && ln >= 70.0 && ln <= 81.5,
    );
    if (valid.length === 0) return;
    const bounds = L.latLngBounds(valid.map(([la, ln]) => L.latLng(la, ln)));
    map.fitBounds(bounds, {
      paddingTopLeft: [28, 28],
      paddingBottomRight: [28, 62],
      maxZoom: 11,
      animate: false,
    });
  }, [map, points, boundsKey, fitNonce]);

  return null;
};

export const AgriRadarMap: React.FC<AgriRadarMapProps> = ({
  lots,
  hubs,
  markets,
  trucks,
  secondaryBuyers,
  onSelectLot,
}) => {
  const [tileErrorCount, setTileErrorCount] = useState(0);
  const [fitNonce, setFitNonce] = useState(0);

  const lotsById = useMemo(() => {
    const map: Record<string, Lot> = {};
    for (const l of lots) map[l.lot_id] = l;
    return map;
  }, [lots]);

  const activeTrucks = useMemo(
    () => trucks.filter((t) => t.status === 'IN_TRANSIT' || t.load_q > 0),
    [trucks],
  );

  const truckLotIds = useMemo(() => {
    const s = new Set<string>();
    for (const t of activeTrucks) {
      for (const lid of t.lot_ids) s.add(lid);
    }
    return s;
  }, [activeTrucks]);

  const standaloneLots = useMemo(
    () =>
      lots.filter(
        (l) =>
          !truckLotIds.has(l.lot_id) &&
          l.location &&
          Number.isFinite(l.location.lat) &&
          Number.isFinite(l.location.lng) &&
          l.location.lat >= 14.5 &&
          l.location.lat <= 23.5 &&
          l.location.lng >= 70.0 &&
          l.location.lng <= 81.5,
      ),
    [lots, truckLotIds],
  );

  const coordSeen = new Map<string, number>();
  const plottedHubs = hubs.map((h) => ({ hub: h, pos: jitterCoordinate(h.lat, h.lng, coordSeen) }));
  const plottedMarkets = markets.map((m) => ({ mkt: m, pos: jitterCoordinate(m.lat, m.lng, coordSeen) }));
  const plottedBuyers = secondaryBuyers.map((b) => ({ buyer: b, pos: jitterCoordinate(b.lat, b.lng, coordSeen) }));
  const plottedLots = standaloneLots.map((l) => ({
    lot: l,
    pos: jitterCoordinate(l.location.lat, l.location.lng, coordSeen),
  }));
  const plottedTrucks = activeTrucks.map((t) => ({ trk: t, pos: jitterCoordinate(t.lat, t.lng, coordSeen) }));

  const allPoints: [number, number][] = [
    ...plottedHubs.map((x) => x.pos),
    ...plottedMarkets.map((x) => x.pos),
    ...plottedBuyers.map((x) => x.pos),
    ...plottedLots.map((x) => x.pos),
    ...plottedTrucks.map((x) => x.pos),
  ];
  const boundsKey = [
    hubs.map((h) => h.hub_id).join(','),
    markets.map((m) => m.market_id).join(','),
    secondaryBuyers.map((b) => b.buyer_id).join(','),
    standaloneLots.map((l) => l.lot_id).join(','),
  ].join('|');

  const lotIconCacheRef = useRef<Map<string, L.DivIcon>>(new Map());
  const getLotIcon = (risk: 'RED' | 'AMBER' | 'GREEN', crop: string): L.DivIcon => {
    const key = `${risk}|${crop}`;
    const existing = lotIconCacheRef.current.get(key);
    if (existing) return existing;
    const bg = risk === 'RED' ? '#B84A32' : risk === 'AMBER' ? '#9A6B16' : '#2D6A3E';
    const tag = crop.slice(0, 3).toUpperCase();
    const icon = makeDivIcon(
      `<div style="display:flex;align-items:center;justify-content:center;padding:2px 6px;border-radius:999px;background:${bg};border:2px solid #FCFBF7;color:#FCFBF7;font-weight:700;font-size:10px;box-shadow:0 1px 3px rgba(0,0,0,.25);">${tag}</div>`,
      [34, 22],
    );
    lotIconCacheRef.current.set(key, icon);
    return icon;
  };

  const hubIcon = useMemo(
    () =>
      makeDivIcon(
        `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:8px;background:#FFFFFF;border:2px solid #134E2E;color:#134E2E;font-weight:800;font-size:10px;box-shadow:0 2px 6px rgba(0,0,0,0.28);">HUB</div>`,
        [30, 30],
      ),
    [],
  );

  const marketIcon = useMemo(
    () =>
      makeDivIcon(
        `<div style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:9px;background:#134E2E;border:2px solid #F8F7F2;color:#FFFFFF;font-weight:800;font-size:9px;box-shadow:0 2px 8px rgba(0,0,0,0.32);">APMC</div>`,
        [36, 36],
      ),
    [],
  );

  const buyerIcon = useMemo(
    () =>
      makeDivIcon(
        `<div style="display:flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:9999px;background:#D1FAE5;border:2px solid #065F46;color:#065F46;font-weight:800;font-size:9px;box-shadow:0 1px 4px rgba(0,0,0,0.22);">B</div>`,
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
      worstRisk === 'RED' ? '#B91C1C' : worstRisk === 'AMBER' ? '#B45309' : '#134E2E';
    const pulseClass = worstRisk === 'RED' ? 'sz-pulse-red' : '';
    const icon = makeDivIcon(
      `<div class="${pulseClass}" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:3px 7px;border-radius:8px;background:${bg};border:1.5px solid #FFFFFF;color:#FFFFFF;font-weight:700;font-size:10px;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.38);">
        <span>${truckId}</span>
        <span style="font-size:9px;font-variant-numeric:tabular-nums;opacity:0.95;">${tempC.toFixed(1)}°C · ${etaH.toFixed(1)}h</span>
      </div>`,
      [84, 36],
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
        center={[19.45, 73.78]}
        zoom={8}
        minZoom={7}
        maxBounds={[
          [15.2, 70.2],
          [23.2, 80.5],
        ]}
        scrollWheelZoom={true}
        className="z-0 h-full min-h-[430px] w-full"
      >
        <MapViewportController points={allPoints} boundsKey={boundsKey} fitNonce={fitNonce} />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{
            tileerror: () => setTileErrorCount((c) => c + 1),
            tileload: () => setTileErrorCount(0),
          }}
        />

        {/* Active Truck Route Polylines */}
        {activeTrucks
          .filter((t) => t.waypoints.length >= 2)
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
        {plottedHubs.map(({ hub, pos }) => {
          const totalCap = hub.chambers.reduce((s, c) => s + c.capacity_q, 0);
          const totalOcc = hub.chambers.reduce((s, c) => s + c.occupied_q, 0);
          const firstLotId = hub.chambers.flatMap((c) => c.lot_ids)[0];

          return (
            <Marker key={hub.hub_id} position={pos} icon={hubIcon} zIndexOffset={200}>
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
        {plottedMarkets.map(({ mkt, pos }) => (
          <Marker key={mkt.market_id} position={pos} icon={marketIcon} zIndexOffset={220}>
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
        {plottedBuyers.map(({ buyer: b, pos }) => (
          <Marker key={b.buyer_id} position={pos} icon={buyerIcon} zIndexOffset={40}>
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

        {/* Standalone Unmounted / Farm / Storage Harvest Lots */}
        {plottedLots.map(({ lot, pos }) => (
          <Marker key={`lot-${lot.lot_id}`} position={pos} icon={getLotIcon(lot.risk_status, lot.crop)} zIndexOffset={450}>
            <Popup>
              <div className="min-w-[195px] text-sm">
                <div className="font-bold text-ink">
                  {lot.lot_id} · <span className="capitalize">{lot.crop}</span> ({lot.quantity_q}q)
                </div>
                <div className="mt-1 text-xs text-ink-muted">
                  Farmer: {lot.farmer_name}
                  <br />
                  Node: {lot.location.node_id} · {lot.temp_c.toFixed(1)}°C
                  <br />
                  RSL: {Math.round(lot.effective_rsl_hours)}h · Status: {lot.status}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectLot(lot.lot_id)}
                  className="mt-2 w-full rounded-sm bg-moss px-3 py-1.5 text-xs font-semibold text-surface hover:bg-moss-dark"
                >
                  Inspect Lot Intelligence
                </button>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Live Transit Trucks */}
        {plottedTrucks.map(({ trk, pos }) => {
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
                position={pos}
                icon={trkIcon}
                zIndexOffset={700}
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

      {/* Fit Corridor Control & Offline Tile Fallback Notice (top-left beside zoom to clear Nashik pins) */}
      <div className="absolute left-14 top-3 z-[400] flex flex-col items-start gap-2">
        <button
          type="button"
          onClick={() => setFitNonce((n) => n + 1)}
          className="rounded-sm border border-border bg-surface/95 px-3 py-1.5 text-xs font-semibold text-ink shadow-sm backdrop-blur-sm hover:border-moss hover:text-moss"
        >
          Fit Corridor
        </button>
        {tileErrorCount > 0 && (
          <div className="max-w-xs rounded-sm border border-ochre bg-ochre-tint/95 px-3 py-2 text-xs text-ink shadow-sm">
            <strong>Map tiles unavailable offline:</strong> Showing verified corridor GPS pins ({plottedHubs.length} hubs,{' '}
            {plottedMarkets.length} APMCs, {plottedLots.length} standalone lots).
          </div>
        )}
      </div>

      {/* Compact Map Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-[400] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm border border-border/80 bg-surface/92 px-3 py-1.5 text-[11px] font-medium text-ink shadow-sm backdrop-blur-sm">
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

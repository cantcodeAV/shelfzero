import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AgriRadarMap } from '../components/map/AgriRadarMap';
import { Button, Card, PageHeader, SkeletonCard, StatusPill } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { CrisisType, DigitalTwinSnapshot } from '../types/shelfzero';
import { friendlyCrop, friendlyDateTime } from '../utils/friendlyNames';

export const DigitalTwinPage: React.FC = () => {
  const navigate = useNavigate();
  const { productRole, markets, injectCrisis, resetDemo, setSelectedLotId, tickCount } = useShelfZeroState();

  const [cropFilter, setCropFilter] = useState('all');
  const [riskFilter, setRiskFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [twin, setTwin] = useState<DigitalTwinSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTwin = useCallback(async () => {
    try {
      const data = await shelfZeroApi.getDigitalTwinSnapshot({
        crop: cropFilter,
        risk: riskFilter,
        status: statusFilter,
        location: locationFilter,
      });
      setTwin(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load Digital Twin snapshot');
    } finally {
      setLoading(false);
    }
  }, [cropFilter, riskFilter, statusFilter, locationFilter]);

  useEffect(() => {
    void loadTwin();
  }, [loadTwin, tickCount]);

  const handleSimScenario = async (scenario: CrisisType) => {
    try {
      await injectCrisis(scenario);
      await loadTwin();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Scenario trigger failed');
    }
  };

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        title="Live Agricultural Digital Twin"
        subtitle="Geospatial network map, storage utilization, active trips, supply vs matched demand, operational bottlenecks, and transparent data provenance."
        action={
          <Button variant="secondary" onClick={() => void loadTwin()}>
            Refresh Twin
          </Button>
        }
      />

      {error && (
        <div className="rounded-[14px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}

      {/* Filter Bar & Scenario Controls */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <select aria-label="Filter by crop" value={cropFilter} onChange={(e) => setCropFilter(e.target.value)} className="h-10 rounded-full border border-border bg-bg px-3 font-semibold text-soil">
              <option value="all">All Crops</option>
              <option value="tomato">Tomato</option>
              <option value="onion">Onion</option>
              <option value="potato">Potato</option>
            </select>
            <select aria-label="Filter by risk" value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} className="h-10 rounded-full border border-border bg-bg px-3 font-semibold text-soil">
              <option value="all">All Risk Tiers</option>
              <option value="GREEN">GREEN (Safe)</option>
              <option value="AMBER">AMBER (Watch)</option>
              <option value="RED">RED (Urgent)</option>
            </select>
            <select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-10 rounded-full border border-border bg-bg px-3 font-semibold text-soil">
              <option value="all">All Statuses</option>
              <option value="HARVESTED">HARVESTED</option>
              <option value="IN_STORAGE">IN_STORAGE</option>
              <option value="READY_FOR_DISPATCH">READY_FOR_DISPATCH</option>
              <option value="IN_TRANSIT">IN_TRANSIT</option>
              <option value="RESCUED">RESCUED</option>
            </select>
            <select aria-label="Filter by location" value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)} className="h-10 rounded-full border border-border bg-bg px-3 font-semibold text-soil">
              <option value="all">All Locations</option>
              <option value="PMP">Pimpalgaon (PMP)</option>
              <option value="LSG">Lasalgaon (LSG)</option>
              <option value="SNR">Sinnar (SNR)</option>
              {markets.map((m) => (
                <option key={m.market_id} value={m.market_id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          {productRole === 'operator' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-soil">Scenario Sim:</span>
              <Button variant="secondary" onClick={() => void handleSimScenario('compressor_fail')}>
                Compressor Fault
              </Button>
              <Button variant="secondary" onClick={() => void handleSimScenario('highway_jam')}>
                Highway Jam
              </Button>
              <Button variant="warn" onClick={() => void resetDemo().then(loadTwin)}>
                Reset Sim
              </Button>
            </div>
          )}
        </div>

        {/* Unmistakable Data Provenance Banner */}
        <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3 text-xs">
          <span className="rounded-full bg-moss-tint px-2.5 py-1 font-semibold text-moss">
            LIVE_REAL: User Batches, Orders &amp; Demands
          </span>
          <span className="rounded-full bg-soil-tint px-2.5 py-1 font-semibold text-soil">
            HISTORICAL_AND_OSRM_GEO: Road Matrix &amp; APMC Tariffs
          </span>
          <span className="rounded-full bg-ochre-tint px-2.5 py-1 font-semibold text-ochre">
            {twin?.virtual_mode ? 'SIMULATED: Virtual Telemetry Mode' : 'LIVE_IOT: Sensor Webhook Active'}
          </span>
          <span className="rounded-full border border-border bg-bg px-2.5 py-1 font-semibold text-ink-muted">
            MODELED_PREDICTION: Q10 RSL &amp; CQR Prices (Estimates Only)
          </span>
        </div>
      </Card>

      {loading || !twin ? (
        <SkeletonCard rows={6} />
      ) : (
        <>
          {/* Geospatial Map + Bottlenecks */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="h-[500px] overflow-hidden rounded-[16px] border border-border/80 bg-surface shadow-md xl:col-span-8">
              <AgriRadarMap
                lots={twin.lots}
                hubs={twin.hubs}
                markets={twin.markets}
                trucks={twin.trucks}
                secondaryBuyers={twin.buyers}
                onSelectLot={(id) => {
                  setSelectedLotId(id);
                  navigate(`/intelligence/${encodeURIComponent(id)}`);
                }}
              />
            </div>

            <Card className="flex flex-col justify-between xl:col-span-4">
              <div>
                <h2 className="mb-3 border-b border-border pb-2 font-heading text-base font-semibold text-soil">
                  Bottlenecks &amp; Risk Hotspots ({twin.bottlenecks.length})
                </h2>
                {twin.bottlenecks.length === 0 ? (
                  <p className="text-sm text-ink-muted">No active congestion or spoilage hotspots under current filters.</p>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                    {twin.bottlenecks.map((b, idx) => (
                      <div key={`${b.target_id}-${idx}`} className="rounded-[10px] border border-brick/40 bg-brick-tint p-2.5">
                        <div className="font-bold text-brick">{b.kind} ({b.severity})</div>
                        <div className="mt-0.5 text-ink">{b.message}</div>
                      </div>
                    ))}
                  </div>
                )}

                <h3 className="mb-2 mt-4 border-b border-border pb-1 font-heading text-sm font-semibold text-soil">
                  Supply Availability vs Open Buyer Demand
                </h3>
                <div className="space-y-1.5 text-xs">
                  {twin.supply_vs_demand.map((row) => (
                    <div key={row.crop} className="flex items-center justify-between rounded-[8px] border border-border bg-bg px-2.5 py-1.5">
                      <span className="font-semibold capitalize text-ink">{friendlyCrop(row.crop)}</span>
                      <span className="tabular-nums text-ink-muted">
                        Supply <strong className="text-moss">{row.available_supply_q}q</strong> · Demand <strong className="text-soil">{row.open_buyer_demand_q}q</strong>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          </div>

          {/* Filtered Lot Inventory + Hub Utilization */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
                Tracked Network Lots ({twin.lots.length})
              </h2>
              <div className="max-h-64 space-y-2 overflow-y-auto text-xs">
                {twin.lots.map((l) => (
                  <div
                    key={l.lot_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border bg-bg px-3 py-2"
                  >
                    <div>
                      <span className="font-bold text-ink">{l.lot_id}</span> · {l.farmer_name} ·{' '}
                      <span className="capitalize">{l.crop}</span> ({l.available_qty_q}q avail / {l.quantity_q}q)
                      <span className="ml-2 rounded bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                        {l.data_origin}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPill status={l.risk_status} />
                      <button
                        type="button"
                        onClick={() => navigate(`/intelligence/${encodeURIComponent(l.lot_id)}`)}
                        className="font-semibold text-moss hover:underline"
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="lg:col-span-5">
              <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
                Storage Utilization &amp; Event Timeline
              </h2>
              <div className="space-y-2 text-xs">
                {twin.hubs.map((h) => (
                  <div key={h.hub_id} className="rounded-[10px] border border-border bg-bg p-2.5">
                    <div className="flex justify-between font-semibold text-ink">
                      <span>{h.name}</span>
                      <span className="tabular-nums text-moss">{h.utilization_pct}% ({h.occupied_q + h.reserved_q}q / {h.capacity_q}q)</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                      <div className="h-full bg-moss" style={{ width: `${Math.min(100, h.utilization_pct)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 max-h-40 space-y-1.5 overflow-y-auto border-t border-border pt-2 text-xs">
                {twin.timeline.slice(0, 12).map((ev) => (
                  <div key={ev.event_id} className="flex justify-between gap-2 text-ink-muted">
                    <span className="truncate"><strong className="text-soil">{ev.event_type}</strong>: {ev.details}</span>
                    <span className="shrink-0">{friendlyDateTime(ev.ts)}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AgriRadarMap } from '../components/map/AgriRadarMap';
import { Breadcrumbs, Button, Drawer, ErrorState, Icon, ModalCloseButton, PageHeader, Select, SkeletonCard, StatusPill, Tabs } from '../components/ui';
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
  const [detailTab, setDetailTab] = useState<'lots' | 'hubs' | 'timeline'>('lots');
  const [provOpen, setProvOpen] = useState(false);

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
    <div className="sz-shell">
      <Breadcrumbs items={[{ label: 'Intelligence', to: '/' }, { label: 'Live Digital Twin' }]} />
      <PageHeader
        eyebrow={twin?.virtual_mode ? 'Corridor Twin · Simulated Sensors' : 'Corridor Twin · Live Telemetry'}
        title="Live Agricultural Digital Twin"
        subtitle="Corridor map, real-time storage load, bottlenecks, and supply-demand balance."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setProvOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] border border-border bg-surface px-3.5 text-xs font-semibold text-ink-muted hover:border-moss hover:text-ink"
            >
              <Icon name="info" className="h-3.5 w-3.5" />
              <span>Data Sources</span>
            </button>
            <Button variant="secondary" onClick={() => void loadTwin()}>
              Refresh Twin
            </Button>
          </div>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadTwin()} />}

      {/* Compact Single Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-surface px-4 py-3 shadow-xs ring-1 ring-inset ring-border/75">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Select
            aria-label="Filter by crop"
            value={cropFilter}
            onChange={(e) => setCropFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Crops' },
              { value: 'tomato', label: 'Tomato' },
              { value: 'onion', label: 'Onion' },
              { value: 'potato', label: 'Potato' },
            ]}
          />
          <Select
            aria-label="Filter by risk"
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Risk Tiers' },
              { value: 'GREEN', label: 'Safe' },
              { value: 'AMBER', label: 'Watch' },
              { value: 'RED', label: 'Urgent' },
            ]}
          />
          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Statuses' },
              { value: 'HARVESTED', label: 'Harvested' },
              { value: 'IN_STORAGE', label: 'In Storage' },
              { value: 'READY_FOR_DISPATCH', label: 'Ready Dispatch' },
              { value: 'IN_TRANSIT', label: 'In Transit' },
              { value: 'RESCUED', label: 'Rescued' },
            ]}
          />
          <Select
            aria-label="Filter by location"
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Locations' },
              { value: 'PMP', label: 'Pimpalgaon' },
              { value: 'LSG', label: 'Lasalgaon' },
              { value: 'SNR', label: 'Sinnar' },
              ...markets.map((m) => ({ value: m.market_id, label: m.name })),
            ]}
          />
        </div>

        {productRole === 'operator' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-ink-muted">Scenario:</span>
            <Button variant="secondary" size="sm" onClick={() => void handleSimScenario('compressor_fail')}>
              Compressor Fault
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void handleSimScenario('highway_jam')}>
              Highway Jam
            </Button>
            <Button variant="warn" size="sm" onClick={() => void resetDemo().then(loadTwin)}>
              Reset Sim
            </Button>
          </div>
        )}
      </div>

      {loading || !twin ? (
        <SkeletonCard rows={6} />
      ) : (
        <>
          {/* Map + Quiet Bottleneck & Supply-Demand Rail */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="h-[520px] overflow-hidden rounded-[20px] bg-surface shadow-sm ring-1 ring-inset ring-border/75 xl:col-span-8">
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

            <aside className="flex flex-col divide-y divide-border/70 overflow-hidden rounded-[20px] bg-surface shadow-xs ring-1 ring-inset ring-border/75 xl:col-span-4 xl:h-[520px]">
              <div className="flex-1 overflow-y-auto p-5">
                <h2 className="font-heading text-sm font-bold uppercase tracking-wider text-ink-muted">
                  Bottlenecks &amp; Hotspots ({twin.bottlenecks.length})
                </h2>
                {twin.bottlenecks.length === 0 ? (
                  <p className="mt-2 text-sm text-ink-muted">No congestion or spoilage hotspots under current filters.</p>
                ) : (
                  <div className="mt-3 divide-y divide-border/60 text-xs">
                    {twin.bottlenecks.map((b, idx) => (
                      <div key={`${b.target_id}-${idx}`} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="font-bold text-brick">
                          {b.kind.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())} ({b.severity})
                        </div>
                        <div className="mt-0.5 text-ink">{b.message}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-bg/35 p-5">
                <h3 className="font-heading text-xs font-bold uppercase tracking-wider text-ink-muted">
                  Supply vs Buyer Demand
                </h3>
                <div className="mt-2.5 divide-y divide-border/60 text-xs">
                  {twin.supply_vs_demand.map((row) => (
                    <div key={row.crop} className="flex items-center justify-between py-2 first:pt-0 last:pb-0">
                      <span className="font-bold capitalize text-ink">{friendlyCrop(row.crop)}</span>
                      <span className="sz-num text-ink-muted">
                        Supply <strong className="text-moss-dark">{row.available_supply_q} q</strong> · Demand{' '}
                        <strong className="text-ink">{row.open_buyer_demand_q} q</strong>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          </div>

          {/* Segmented Bottom Network Inspector */}
          <section className="overflow-hidden rounded-[20px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
            <div className="border-b border-border/70 px-5 py-3.5">
              <Tabs
                variant="segmented"
                ariaLabel="Digital twin inventory views"
                activeId={detailTab}
                onChange={(id) => setDetailTab(id as typeof detailTab)}
                items={[
                  { id: 'lots', label: 'Tracked Lots', badge: twin.lots.length },
                  { id: 'hubs', label: 'Storage Utilization', badge: twin.hubs.length },
                  { id: 'timeline', label: 'Corridor Events', badge: twin.timeline.length },
                ]}
              />
            </div>

            {detailTab === 'lots' && (
              <div className="divide-y divide-border/70">
                {twin.lots.map((l) => (
                  <div key={l.lot_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs">
                    <div>
                      <span className="font-mono font-bold text-ink">{l.lot_id}</span> · {l.farmer_name} ·{' '}
                      <span className="capitalize">{l.crop}</span> (<span className="sz-num">{l.available_qty_q} q avail / {l.quantity_q} q</span>)
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusPill status={l.risk_status} />
                      <button
                        type="button"
                        onClick={() => navigate(`/intelligence/${encodeURIComponent(l.lot_id)}`)}
                        className="font-bold text-moss hover:underline"
                      >
                        Inspect →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {detailTab === 'hubs' && (
              <div className="divide-y divide-border/70">
                {twin.hubs.map((h) => (
                  <div key={h.hub_id} className="space-y-2 px-5 py-4 text-xs">
                    <div className="flex justify-between font-bold text-ink">
                      <span>{h.name}</span>
                      <span className="sz-num text-moss-dark">
                        {h.utilization_pct}% ({h.occupied_q + h.reserved_q} q / {h.capacity_q} q)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-bg">
                      <div className="h-full rounded-full bg-moss" style={{ width: `${Math.min(100, h.utilization_pct)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {detailTab === 'timeline' && (
              <div className="divide-y divide-border/70 text-xs">
                {twin.timeline.slice(0, 15).map((ev) => (
                  <div key={ev.event_id} className="flex items-center justify-between gap-3 px-5 py-3 text-ink-muted">
                    <span>
                      <strong className="text-ink">{ev.event_type}</strong>: {ev.details}
                    </span>
                    <span className="shrink-0 font-mono">{friendlyDateTime(ev.ts)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <Drawer open={provOpen} onClose={() => setProvOpen(false)} title="Digital Twin Data Sources" maxWidthClass="max-w-md">
            <div className="flex h-full flex-col overflow-y-auto bg-surface p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <h2 className="font-heading text-lg font-bold text-ink">Data Provenance</h2>
                <ModalCloseButton onClick={() => setProvOpen(false)} />
              </div>
              <div className="mt-4 space-y-3 text-xs text-ink-muted">
                <div className="rounded-[12px] bg-wash p-3">
                  <strong className="text-moss-dark">LIVE REAL:</strong> User Harvest Batches, Buyer Orders &amp; Contract Demands
                </div>
                <div className="rounded-[12px] bg-wash p-3">
                  <strong className="text-ink">GEO &amp; TARIFFS:</strong> Historical APMC rates &amp; OSRM corridor distances
                </div>
                <div className="rounded-[12px] bg-wash p-3">
                  <strong className="text-ochre">{twin.virtual_mode ? 'SIMULATED TELEMETRY:' : 'LIVE IOT:'}</strong>{' '}
                  {twin.virtual_mode ? 'Virtual chamber/vehicle thermal telemetry mode active' : 'Live sensor webhooks active'}
                </div>
                <div className="rounded-[12px] bg-wash p-3">
                  <strong className="text-ink">MODELED PREDICTIONS:</strong> Q10 shelf-life &amp; CQR price ranges (estimates only)
                </div>
              </div>
            </div>
          </Drawer>
        </>
      )}
    </div>
  );
};

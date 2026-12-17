import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { AgriRadarMap } from '../components/map/AgriRadarMap';
import { StatusPill, ProvenanceBadge, CropVisual } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import { friendlyDateTime, friendlyPlace, friendlyStage, friendlyStatus } from '../utils/friendlyNames';
import type {
  CropType,
  OperatorIncidentRecord,
  OperatorOverviewResponse,
  ProductRole,
} from '../types/shelfzero';

const ROLE_WORKSPACE_ROUTE: Record<string, string> = {
  farmer: '/farmer',
  aggregator: '/aggregator',
  buyer: '/buyer',
  storage: '/store/bookings',
  transport: '/transport/trips',
  operator: '/command',
};

export const CommandCenter: React.FC = () => {
  const navigate = useNavigate();
  const {
    lots,
    hubs,
    markets,
    trucks,
    secondaryBuyers,
    productRole,
    refreshState,
    setSelectedLotId,
    openRescueModalForLot,
  } = useShelfZeroState();
  const [cropFilter, setCropFilter] = useState<CropType | 'all'>('all');
  const [overview, setOverview] = useState<OperatorOverviewResponse | null>(null);
  const [incidents, setIncidents] = useState<OperatorIncidentRecord[]>([]);
  const [assignRoleMap, setAssignRoleMap] = useState<Record<string, ProductRole>>({});
  const [rescueNotice, setRescueNotice] = useState<string | null>(null);
  const [railTab, setRailTab] = useState<'batches' | 'queue' | 'incidents' | 'activity'>('batches');
  const [showExtraKpis, setShowExtraKpis] = useState(false);

  const loadOperatorDesk = useCallback(async () => {
    if (productRole !== 'operator') return;
    try {
      const [ov, incs] = await Promise.all([
        shelfZeroApi.getOperatorOverview(),
        shelfZeroApi.listIncidents(),
      ]);
      setOverview(ov);
      setIncidents(incs);
    } catch {
      // ignore if switching role
    }
  }, [productRole]);

  useEffect(() => {
    void loadOperatorDesk();
  }, [loadOperatorDesk, lots.length]);

  const handleAssignIncident = async (
    inc: OperatorIncidentRecord,
    status: 'TASK_ASSIGNED' | 'RESOLVED',
    rescueTier?: number,
  ) => {
    const targetRole = assignRoleMap[inc.incident_id] ?? 'aggregator';
    try {
      await shelfZeroApi.actOnIncident(inc.incident_id, {
        status,
        assigned_role: targetRole,
        assigned_action:
          status === 'RESOLVED'
            ? 'Incident resolved and verified by operator'
            : `Assigned to ${targetRole} for immediate handling`,
        rescue_tier: rescueTier,
        outcome: status === 'RESOLVED' ? 'Resolved' : '',
      });
      setRescueNotice(`Incident ${inc.incident_id} updated (${status}).`);
      await Promise.all([loadOperatorDesk(), refreshState()]);
    } catch (e) {
      setRescueNotice(e instanceof Error ? e.message : 'Could not update incident');
    }
  };

  const filteredLots =
    cropFilter === 'all' ? lots : lots.filter((l) => l.crop === cropFilter);
  const redLots = lots.filter((l) => l.risk_status === 'RED');

  return (
    <div className="w-full space-y-4 p-4 sm:p-5">
      {/* Control Tower Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-widest text-moss">
              Corridor Control Tower
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-ink">
              Live Maharashtra Post-Harvest Network
            </h1>
          </div>
          <ProvenanceBadge kind="MODELED_Q10" text="Corridor Digital Twin" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {overview && productRole === 'operator' && (
            <button
              type="button"
              onClick={() => setShowExtraKpis((v) => !v)}
              className="min-h-[38px] rounded-[10px] border border-border bg-surface px-3.5 text-xs font-semibold text-ink-muted transition-colors hover:border-moss hover:text-ink"
            >
              {showExtraKpis ? 'Compact Telemetry ▲' : 'All 10 Metrics ▼'}
            </button>
          )}
          {productRole === 'operator' && (
            <button
              type="button"
              onClick={() => void loadOperatorDesk()}
              className="min-h-[38px] rounded-[10px] border border-border bg-surface px-4 text-xs font-semibold text-ink transition-colors hover:border-moss hover:bg-moss-tint/40"
            >
              Refresh Control Tower
            </button>
          )}
        </div>
      </div>

      {rescueNotice && (
        <div className="rounded-[12px] border border-moss/40 bg-moss-tint px-4 py-2.5 text-sm font-medium text-moss">
          {rescueNotice}
        </div>
      )}

      {/* Compact Translucent HUD Telemetry Band (keeps Map dominant) */}
      {overview && productRole === 'operator' && (
        <div className="overflow-hidden rounded-[16px] border border-border/80 bg-surface/90 shadow-sm backdrop-blur-md">
          <div className="grid grid-cols-2 divide-y divide-border/60 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">Active Lots</div>
              <div className="mt-0.5 tabular-nums text-xl font-extrabold text-ink">{overview.counts.active_lots}</div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">Collections Pending</div>
              <div className="mt-0.5 tabular-nums text-xl font-extrabold text-ochre">{overview.counts.pending_collections}</div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">Storage Used</div>
              <div className="mt-0.5 tabular-nums text-xl font-extrabold text-moss">{overview.counts.storage_utilization_pct}%</div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">Active Trips</div>
              <div className="mt-0.5 tabular-nums text-xl font-extrabold text-ink">{overview.counts.active_trips}</div>
            </div>
            <div className="col-span-2 px-4 py-3 sm:col-span-1">
              <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">Open Incidents</div>
              <div className="mt-0.5 tabular-nums text-xl font-extrabold text-brick">{overview.counts.open_incidents}</div>
            </div>
          </div>
          {showExtraKpis && (
            <div className="grid grid-cols-2 divide-y divide-border/60 border-t border-border/60 bg-bg/50 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
              <div className="px-4 py-2.5">
                <div className="text-[11px] text-ink-muted">Consignments</div>
                <div className="mt-0.5 tabular-nums text-lg font-bold text-ink">{overview.counts.active_consignments}</div>
              </div>
              <div className="px-4 py-2.5">
                <div className="text-[11px] text-ink-muted">Storage Pending</div>
                <div className="mt-0.5 tabular-nums text-lg font-bold text-ochre">{overview.counts.pending_storage_bookings}</div>
              </div>
              <div className="px-4 py-2.5">
                <div className="text-[11px] text-ink-muted">Settlements Due</div>
                <div className="mt-0.5 tabular-nums text-lg font-bold text-soil">
                  ₹{overview.counts.pending_settlements_inr.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="px-4 py-2.5">
                <div className="text-[11px] text-ink-muted">Open Buyer Demands</div>
                <div className="mt-0.5 tabular-nums text-lg font-bold text-moss">{overview.counts.open_buyer_demands ?? 0}</div>
              </div>
              <div className="px-4 py-2.5">
                <div className="text-[11px] text-ink-muted">Active Listings</div>
                <div className="mt-0.5 tabular-nums text-lg font-bold text-ink">{overview.counts.active_listings ?? 0}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Priority Corridor Alert Ribbon */}
      {redLots.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-brick/45 bg-brick-tint/80 px-4 py-3 text-sm text-ink shadow-xs">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-brick/15 text-brick">
              <Icon name="alert" className="h-4 w-4" />
            </span>
            <div>
              <strong className="text-brick">
                {redLots.length} {redLots.length === 1 ? 'crop batch needs' : 'crop batches need'} urgent intervention
              </strong>
              <span className="ml-2 text-xs text-ink-muted">
                Priority: {redLots[0].farmer_name} ({redLots[0].crop}, {redLots[0].effective_rsl_hours}h fresh left vs {redLots[0].eta_hours}h transit)
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void openRescueModalForLot(redLots[0].lot_id)}
            className="inline-flex min-h-[40px] shrink-0 items-center rounded-[10px] bg-moss px-4 py-2 text-xs font-bold text-surface shadow-xs transition-colors hover:bg-moss-dark"
          >
            <span>Open Rescue Cascade</span>
          </button>
        </div>
      )}

      {/* Dominant Map Showcase (Left 8 cols) + Command Rail (Right 4 cols) */}
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
        <div className="h-[520px] overflow-hidden rounded-[16px] border border-border/80 bg-surface shadow-md xl:col-span-7 xl:h-[640px] 2xl:col-span-8">
          <AgriRadarMap
            lots={lots}
            hubs={hubs}
            markets={markets}
            trucks={trucks}
            secondaryBuyers={secondaryBuyers}
            onSelectLot={(id) => setSelectedLotId(id)}
          />
        </div>

        <div className="flex flex-col xl:col-span-5 xl:h-[640px] 2xl:col-span-4">
          <div className="flex h-full flex-col rounded-[16px] border border-border/80 bg-surface p-4 shadow-sm">
            {/* Underline Rail Tabs */}
            <div className="mb-3 flex flex-wrap gap-1 border-b border-border/70">
              <button
                type="button"
                onClick={() => setRailTab('batches')}
                className={`min-h-[38px] border-b-2 px-3 text-xs font-semibold transition-colors ${
                  railTab === 'batches' ? 'border-moss text-ink' : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                Batches ({filteredLots.length})
              </button>
              {productRole === 'operator' && overview && (
                <>
                  <button
                    type="button"
                    onClick={() => setRailTab('queue')}
                    className={`min-h-[38px] border-b-2 px-3 text-xs font-semibold transition-colors ${
                      railTab === 'queue' ? 'border-moss text-ink' : 'border-transparent text-ink-muted hover:text-ink'
                    }`}
                  >
                    Queue ({overview.action_queue.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRailTab('incidents')}
                    className={`min-h-[38px] border-b-2 px-3 text-xs font-semibold transition-colors ${
                      railTab === 'incidents' ? 'border-brick text-brick' : 'border-transparent text-ink-muted hover:text-ink'
                    }`}
                  >
                    Incidents ({incidents.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRailTab('activity')}
                    className={`min-h-[38px] border-b-2 px-3 text-xs font-semibold transition-colors ${
                      railTab === 'activity' ? 'border-moss text-ink' : 'border-transparent text-ink-muted hover:text-ink'
                    }`}
                  >
                    Activity ({overview.recent_events?.length ?? 0})
                  </button>
                </>
              )}
            </div>

            {railTab === 'batches' && (
              <>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-heading text-sm font-bold uppercase tracking-wider text-ink-muted">
                    Active Crop Batches ({filteredLots.length})
                  </h2>
                  <select
                    aria-label="Filter crop batches"
                    value={cropFilter}
                    onChange={(e) => setCropFilter(e.target.value as CropType | 'all')}
                    className="min-h-[36px] rounded-[10px] border border-border bg-bg px-3 py-1 text-xs font-semibold text-ink"
                  >
                    <option value="all">All Crops</option>
                    <option value="tomato">Tomato</option>
                    <option value="onion">Onion</option>
                    <option value="potato">Potato</option>
                  </select>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                  {filteredLots.map((lot) => (
                    <button
                      key={lot.lot_id}
                      type="button"
                      onClick={() => setSelectedLotId(lot.lot_id)}
                      className={`group block w-full rounded-[12px] border p-3 text-left transition-all ${
                        lot.risk_status === 'RED'
                          ? 'border-brick/50 bg-brick-tint/60 hover:border-brick'
                          : 'border-border/75 bg-bg/60 hover:border-moss/60 hover:bg-bg'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <CropVisual crop={lot.crop} size="sm" />
                          <div>
                            <div className="text-sm font-bold text-ink group-hover:text-moss">
                              {lot.farmer_name}
                            </div>
                            <div className="text-[11px] font-medium capitalize text-ink-muted">
                              {lot.crop} · {lot.quantity_q}q · <span className="font-mono">{lot.lot_id}</span>
                            </div>
                          </div>
                        </div>
                        <StatusPill status={lot.risk_status} />
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                        <span className="flex items-center gap-3 tabular-nums">
                          <span className="font-semibold text-ink">
                            {lot.rsl_hours.toFixed(1)}h fresh
                          </span>
                          <span>{lot.temp_c.toFixed(1)}°C</span>
                        </span>
                        <span className="tabular-nums">
                          {friendlyPlace(lot.location.node_id)} → <strong className="text-ink">{friendlyPlace(lot.destination_id)}</strong> ({lot.eta_hours.toFixed(1)}h)
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}

            {railTab === 'queue' && overview && (
              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                {overview.action_queue.length === 0 ? (
                  <p className="py-4 text-sm text-ink-muted">All hand-offs are currently up to date.</p>
                ) : (
                  overview.action_queue.map((q) => (
                    <div
                      key={`${q.category}-${q.id}`}
                      className="space-y-2 rounded-[12px] border border-border/75 bg-bg/60 p-3 text-sm"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-[6px] bg-soil-tint px-2 py-0.5 text-[11px] font-semibold text-soil">
                          {q.category}
                        </span>
                        <span className="font-medium text-ink">{q.title}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {q.lot_id && (
                          <button
                            type="button"
                            onClick={() => setSelectedLotId(q.lot_id!)}
                            className="text-xs font-semibold text-moss hover:underline"
                          >
                            Open Lot
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => navigate(ROLE_WORKSPACE_ROUTE[q.target_role] ?? '/command')}
                          className="rounded-[8px] border border-border bg-surface px-3 py-1 text-xs font-semibold text-soil hover:border-moss hover:bg-soil-tint"
                        >
                          Inspect {q.target_role} desk →
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {railTab === 'incidents' && (
              <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                {incidents.length === 0 ? (
                  <p className="py-4 text-sm text-ink-muted">
                    No open incidents. Use the Demo Simulator in the footer to test a storage or transport crisis.
                  </p>
                ) : (
                  incidents.map((inc) => (
                    <div key={inc.incident_id} className="rounded-[12px] border border-border/75 bg-bg/60 p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-ink">
                        <span>{inc.title}</span>
                        <span
                          className={`rounded-[6px] px-2 py-0.5 text-xs font-semibold ${
                            inc.status === 'RESOLVED' ? 'bg-moss-tint text-moss' : 'bg-brick-tint text-brick'
                          }`}
                        >
                          {friendlyStatus(inc.status)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">
                        {inc.summary} · {friendlyDateTime(inc.created_at)}
                      </p>
                      {inc.status !== 'RESOLVED' && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <select
                            value={assignRoleMap[inc.incident_id] ?? 'aggregator'}
                            onChange={(e) =>
                              setAssignRoleMap((p) => ({
                                ...p,
                                [inc.incident_id]: e.target.value as ProductRole,
                              }))
                            }
                            className="min-h-[34px] rounded-[8px] border border-border bg-surface px-2 text-xs text-ink"
                          >
                            <option value="aggregator">Assign: Aggregator</option>
                            <option value="storage">Assign: Storage</option>
                            <option value="transport">Assign: Transport</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => void handleAssignIncident(inc, 'TASK_ASSIGNED', 2)}
                            className="min-h-[34px] rounded-[8px] bg-ochre px-3 text-xs font-semibold text-surface"
                          >
                            Assign Task
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAssignIncident(inc, 'RESOLVED')}
                            className="min-h-[34px] rounded-[8px] bg-moss px-3 text-xs font-semibold text-surface"
                          >
                            Resolve
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {railTab === 'activity' && overview && (
              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                {(overview.recent_events ?? []).slice(0, 25).map((ev) => (
                  <div
                    key={ev.event_id}
                    className="rounded-[12px] border border-border/75 bg-bg/60 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-[6px] bg-soil-tint px-2 py-0.5 font-semibold text-soil">
                        {ev.actor_role} · {friendlyStage(ev.event_type)}
                      </span>
                      <span className="text-ink-muted">{friendlyDateTime(ev.ts)}</span>
                    </div>
                    <p className="mt-1 text-ink">{ev.details}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

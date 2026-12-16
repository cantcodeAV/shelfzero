import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../components/ui/Icon';
import { AgriRadarMap } from '../components/map/AgriRadarMap';
import { StatusPill } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import { friendlyDateTime, friendlyPlace } from '../utils/friendlyNames';
import type {
  CropType,
  OperatorIncidentRecord,
  OperatorOverviewResponse,
  ProductRole,
} from '../types/shelfzero';

export const CommandCenter: React.FC = () => {
  const {
    lots,
    hubs,
    markets,
    trucks,
    secondaryBuyers,
    productRole,
    setRole,
    refreshState,
    setSelectedLotId,
    openRescueModalForLot,
  } = useShelfZeroState();
  const [cropFilter, setCropFilter] = useState<CropType | 'all'>('all');
  const [overview, setOverview] = useState<OperatorOverviewResponse | null>(null);
  const [incidents, setIncidents] = useState<OperatorIncidentRecord[]>([]);
  const [assignRoleMap, setAssignRoleMap] = useState<Record<string, ProductRole>>({});
  const [rescueNotice, setRescueNotice] = useState<string | null>(null);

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
      {/* Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2.5">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-soil">
          Unified Corridor Control Tower
        </h1>
        {productRole === 'operator' && (
          <button
            type="button"
            onClick={() => void loadOperatorDesk()}
            className="min-h-[38px] rounded-full border border-border bg-surface px-4 text-sm font-semibold text-soil hover:bg-soil-tint"
          >
            Refresh Control Tower
          </button>
        )}
      </div>

      {rescueNotice && (
        <div className="rounded-sm border border-moss bg-moss-tint px-4 py-2.5 text-sm font-medium text-moss">
          {rescueNotice}
        </div>
      )}

      {/* Operator 5-Role Operational Summary & Action Queue */}
      {overview && productRole === 'operator' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-sm border border-border bg-surface sm:grid-cols-4 lg:grid-cols-8 sm:divide-x lg:divide-y-0">
            <div className="p-3">
              <div className="text-xs text-ink-muted">Active Lots</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-ink">{overview.counts.active_lots}</div>
            </div>
            <div className="p-3">
              <div className="text-xs text-ink-muted">Collections Pending</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-ochre">{overview.counts.pending_collections}</div>
            </div>
            <div className="p-3">
              <div className="text-xs text-ink-muted">Consignments</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-ink">{overview.counts.active_consignments}</div>
            </div>
            <div className="p-3">
              <div className="text-xs text-ink-muted">Storage Pending</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-ochre">{overview.counts.pending_storage_bookings}</div>
            </div>
            <div className="p-3">
              <div className="text-xs text-ink-muted">Storage Used</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-moss">{overview.counts.storage_utilization_pct}%</div>
            </div>
            <div className="p-3">
              <div className="text-xs text-ink-muted">Active Trips</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-ink">{overview.counts.active_trips}</div>
            </div>
            <div className="p-3">
              <div className="text-xs text-ink-muted">Open Incidents</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-brick">{overview.counts.open_incidents}</div>
            </div>
            <div className="p-3">
              <div className="text-xs text-ink-muted">Settlements Due</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-soil">
                ₹{overview.counts.pending_settlements_inr.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Action Queue */}
            <section className="rounded-sm border border-border bg-surface p-4">
              <h2 className="mb-3 border-b border-border pb-2 font-heading text-base font-semibold text-soil">
                Action Queue Across Roles ({overview.action_queue.length})
              </h2>
              {overview.action_queue.length === 0 ? (
                <p className="py-3 text-sm text-ink-muted">All hand-offs are currently up to date.</p>
              ) : (
                <div className="max-h-64 space-y-2 overflow-y-auto">
                  {overview.action_queue.map((q) => (
                    <div
                      key={`${q.category}-${q.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-bg px-3 py-2 text-sm"
                    >
                      <div>
                        <span className="mr-2 rounded-full bg-soil-tint px-2 py-0.5 text-xs font-semibold text-soil">
                          {q.category}
                        </span>
                        <span className="font-medium text-ink">{q.title}</span>
                      </div>
                      <div className="flex items-center gap-2">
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
                          onClick={() => setRole(q.target_role as ProductRole)}
                          className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-semibold text-soil hover:bg-soil-tint"
                        >
                          Switch to {q.target_role}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Emergency Rescue & Coordination Desk */}
            <section className="rounded-sm border border-border bg-surface p-4">
              <h2 className="mb-3 border-b border-border pb-2 font-heading text-base font-semibold text-soil">
                Emergency Rescue &amp; Incident Desk ({incidents.length})
              </h2>
              {incidents.length === 0 ? (
                <p className="py-3 text-sm text-ink-muted">
                  No open incidents. Use the Demo Simulator in the footer to test a storage or transport crisis.
                </p>
              ) : (
                <div className="max-h-64 space-y-2.5 overflow-y-auto">
                  {incidents.map((inc) => (
                    <div key={inc.incident_id} className="rounded-sm border border-border bg-bg p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-ink">
                        <span>{inc.title}</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            inc.status === 'RESOLVED'
                              ? 'bg-moss-tint text-moss'
                              : 'bg-brick-tint text-brick'
                          }`}
                        >
                          {inc.status}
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
                            className="min-h-[34px] rounded-sm border border-border bg-surface px-2 text-xs"
                          >
                            <option value="aggregator">Assign: Aggregator</option>
                            <option value="storage">Assign: Storage</option>
                            <option value="transport">Assign: Transport</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => void handleAssignIncident(inc, 'TASK_ASSIGNED', 2)}
                            className="min-h-[34px] rounded-full bg-ochre px-3 text-xs font-semibold text-surface"
                          >
                            Assign Rescue Task
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAssignIncident(inc, 'RESOLVED')}
                            className="min-h-[34px] rounded-full bg-moss px-3 text-xs font-semibold text-surface"
                          >
                            Resolve
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Clean Single-Line Urgent Alert Banner */}
      {redLots.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-brick bg-brick-tint px-4 py-3 text-base text-ink">
          <div className="flex items-center gap-3">
            <Icon name="alert" className="h-5 w-5 shrink-0 text-brick" />
            <div>
              <strong className="text-brick">
                {redLots.length} {redLots.length === 1 ? 'crop batch needs' : 'crop batches need'} urgent action
              </strong>
              <span className="ml-2 text-sm text-ink-muted">
                Most urgent: {redLots[0].farmer_name} ({redLots[0].crop}, {redLots[0].effective_rsl_hours}h freshness left vs {redLots[0].eta_hours}h travel)
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void openRescueModalForLot(redLots[0].lot_id)}
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-full bg-moss px-5 py-2 text-sm font-semibold text-surface hover:bg-moss-dark"
          >
            <span>Save my crop</span>
          </button>
        </div>
      )}

      {/* Corridor Map + Active Crop Batches */}
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
        <div className="h-[520px] xl:col-span-7 xl:h-[580px] 2xl:col-span-8">
          <AgriRadarMap
            lots={lots}
            hubs={hubs}
            markets={markets}
            trucks={trucks}
            secondaryBuyers={secondaryBuyers}
            onSelectLot={(id) => setSelectedLotId(id)}
          />
        </div>

        <div className="flex flex-col xl:col-span-5 xl:h-[580px] 2xl:col-span-4">
          <div className="flex h-full flex-col rounded-sm border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <h2 className="font-heading text-lg font-semibold text-soil">
                  Active Crop Batches ({filteredLots.length})
                </h2>
              </div>
              <select
                aria-label="Filter crop batches"
                value={cropFilter}
                onChange={(e) => setCropFilter(e.target.value as CropType | 'all')}
                className="min-h-[40px] rounded-full border border-border bg-bg px-4 py-1 text-sm font-semibold text-soil"
              >
                <option value="all">All</option>
                <option value="tomato">Tomato</option>
                <option value="onion">Onion</option>
                <option value="potato">Potato</option>
              </select>
            </div>

            <div className="mt-3 max-h-[520px] flex-1 space-y-2.5 overflow-y-auto pr-1">
              {filteredLots.map((lot) => (
                <button
                  key={lot.lot_id}
                  type="button"
                  onClick={() => setSelectedLotId(lot.lot_id)}
                  className={`group block w-full rounded-sm border p-3.5 text-left ${
                    lot.risk_status === 'RED'
                      ? 'border-brick bg-brick-tint'
                      : 'border-border bg-bg hover:border-moss hover:bg-soil-tint'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-ink group-hover:text-moss">
                        {lot.farmer_name}
                      </span>
                      <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-sm font-medium capitalize text-soil">
                        {lot.crop}, {lot.quantity_q}q
                      </span>
                    </div>

                    <StatusPill status={lot.risk_status} />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted">
                    <span className="flex items-center gap-3">
                      <span className="font-medium text-ink">
                        {lot.rsl_hours.toFixed(1)}h fresh
                      </span>
                      <span>
                        {lot.temp_c.toFixed(1)}°C
                      </span>
                    </span>
                    <span className="tabular-nums">
                      {friendlyPlace(lot.location.node_id)} to <strong className="text-ink">{friendlyPlace(lot.destination_id)}</strong> ({lot.eta_hours.toFixed(1)}h)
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

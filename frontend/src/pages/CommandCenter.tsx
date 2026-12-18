import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { AgriRadarMap } from '../components/map/AgriRadarMap';
import { Breadcrumbs, Button, ConfirmationDialog, CropVisual, ProvenanceBadge, Select, StatusPill, ToastBanner } from '../components/ui';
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
    tickCount,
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
  const [incidentFilter, setIncidentFilter] = useState<'open' | 'all'>('open');
  const [resolveConfirm, setResolveConfirm] = useState<OperatorIncidentRecord | null>(null);
  const [showExtraKpis, setShowExtraKpis] = useState(false);
  const [showSignalLegend, setShowSignalLegend] = useState(false);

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
  }, [loadOperatorDesk, lots.length, tickCount]);

  const openIncidentsList = incidents.filter((i) => i.status !== 'RESOLVED');
  const visibleIncidents = incidentFilter === 'open' ? openIncidentsList : incidents;

  const findLinkedIncidentForLot = (lotId: string): OperatorIncidentRecord | undefined =>
    openIncidentsList.find((i) => i.target_id === lotId || i.affected_lot_ids.includes(lotId));

  const handleEscalateLotToIncident = async (lot: (typeof lots)[number]) => {
    try {
      const created = await shelfZeroApi.createIncident({
        target_id: lot.lot_id,
        entity_kind: 'lot',
        crisis_type: 'SPOILAGE_RISK_ESCALATION',
        severity: lot.risk_status === 'RED' ? 'HIGH' : 'MEDIUM',
        title: `Freshness escalation: ${lot.lot_id} (${lot.crop})`,
        summary: `${lot.farmer_name}'s ${lot.quantity_q}q ${lot.crop} has ${lot.effective_rsl_hours}h remaining vs ${lot.eta_hours}h transit at ${friendlyPlace(lot.location.node_id)}.`,
        source: 'OPERATOR_ESCALATION',
        status_reason: `Operator escalated ${lot.risk_status} crop-risk alert into trackable incident.`,
        affected_lot_ids: [lot.lot_id],
        chamber_id: lot.chamber_id ?? null,
        assigned_role: 'aggregator',
      });
      setRescueNotice(`Escalated ${lot.lot_id} to operational incident ${created.incident_id}.`);
      setRailTab('incidents');
      await loadOperatorDesk();
    } catch (e) {
      setRescueNotice(e instanceof Error ? e.message : 'Could not escalate alert to incident');
    }
  };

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
      <Breadcrumbs items={[{ label: 'Network Operator', to: '/command' }, { label: 'Command Center' }]} />

      {/* Unified Obsidian Mission Control Bar (Header + Hairline Telemetry in One Surface) */}
      <div className="overflow-hidden rounded-[16px] border border-border/80 bg-surface shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-moss" />
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-moss">
                Obsidian Corridor Mission Control
              </span>
              <ProvenanceBadge kind="MODELED_Q10" text="Corridor Digital Twin" />
            </div>
            <h1 className="mt-0.5 font-heading text-xl font-bold tracking-tight text-ink sm:text-2xl">
              Live Maharashtra Post-Harvest Network
            </h1>
          </div>

          {overview && productRole === 'operator' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowExtraKpis((v) => !v)}
                className="min-h-[38px] rounded-[10px] border border-border bg-elevated px-3 text-xs font-semibold text-ink-muted transition-colors hover:border-moss hover:text-ink"
              >
                {showExtraKpis ? 'Compact ▲' : 'Metrics & Legend ▼'}
              </button>
              <Button variant="secondary" size="sm" onClick={() => void loadOperatorDesk()}>
                Refresh
              </Button>
            </div>
          )}
        </div>

        {overview && productRole === 'operator' && (
          <div className="grid grid-cols-2 divide-x divide-y divide-border/70 border-t border-border/70 bg-bg/35 sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
            <div className="px-4 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">Active Lots</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-ink tabular-nums">{overview.counts.active_lots}</div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">Freshness Alerts</div>
              <div className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${(overview.counts.freshness_risk_alerts ?? redLots.length) > 0 ? 'text-brick' : 'text-moss'}`}>
                {overview.counts.freshness_risk_alerts ?? redLots.length}
                <span className="ml-1.5 font-sans text-[10px] font-normal text-ink-muted">Q10 red</span>
              </div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">Weather Warnings</div>
              <div className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${(overview.counts.weather_warnings ?? 0) > 0 ? 'text-ochre' : 'text-ink'}`}>
                {overview.counts.weather_warnings ?? 0}
              </div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">Open Incidents</div>
              <div className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${overview.counts.open_incidents > 0 ? 'text-brick' : 'text-ink'}`}>
                {overview.counts.open_incidents}
              </div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">Storage Used</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-moss tabular-nums">{overview.counts.storage_utilization_pct}%</div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">Active Trips</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-sky-400 tabular-nums">{overview.counts.active_trips}</div>
            </div>
          </div>
        )}
      </div>

      {rescueNotice && (
        <ToastBanner tone="success" message={rescueNotice} onDismiss={() => setRescueNotice(null)} />
      )}

      {/* Expandable Secondary KPIs & Signal Definitions Drawer */}
      {overview && productRole === 'operator' && showExtraKpis && (
        <div className="overflow-hidden rounded-[16px] border border-border/80 bg-surface shadow-sm">
          <div className="grid grid-cols-2 divide-y divide-border/60 bg-bg/50 sm:grid-cols-6 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-2.5">
              <div className="text-[11px] text-ink-muted">Watch (Amber)</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-ochre">{overview.counts.freshness_watch_lots ?? 0}</div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[11px] text-ink-muted">Collections Pending</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-ochre">{overview.counts.pending_collections}</div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[11px] text-ink-muted">Consignments</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-ink">{overview.counts.active_consignments}</div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[11px] text-ink-muted">Storage Pending</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-ochre">{overview.counts.pending_storage_bookings}</div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[11px] text-ink-muted">Settlements Due</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-soil">
                ₹{overview.counts.pending_settlements_inr.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[11px] text-ink-muted">Open Buyer Demands</div>
              <div className="mt-0.5 font-mono text-lg font-bold text-moss">{overview.counts.open_buyer_demands ?? 0}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-bg/40 px-4 py-2 text-[11px] text-ink-muted">
            <span>
              Crop freshness alerts show modeled Q10 spoilage urgency; Operational Incidents track verified faults, disputes, or operator-escalated disruptions.
            </span>
            <button
              type="button"
              onClick={() => setShowSignalLegend((v) => !v)}
              className="font-semibold text-moss hover:underline"
            >
              {showSignalLegend ? 'Hide Signal Definitions ▲' : 'Signal Definitions ▼'}
            </button>
          </div>
          {showSignalLegend && overview.definitions && (
            <div className="grid gap-2 border-t border-border/60 bg-bg/60 px-4 py-3 text-xs text-ink-muted sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(overview.definitions).map(([k, desc]) => (
                <div key={k} className="rounded-[8px] border border-border/60 bg-surface/70 p-2.5">
                  <div className="font-bold capitalize text-ink">{k.replace(/_/g, ' ')}</div>
                  <div className="mt-0.5 text-[11px]">{desc}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Priority Corridor Alert Ribbon (Freshness Risk vs Linked Operational Incident) */}
      {redLots.length > 0 && (() => {
        const primaryRed = redLots[0];
        const linkedInc = findLinkedIncidentForLot(primaryRed.lot_id);
        return (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-brick/45 bg-brick-tint/80 px-4 py-3 text-sm text-ink shadow-xs">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-brick/15 text-brick">
                <Icon name="alert" className="h-4 w-4" />
              </span>
              <div>
                <strong className="text-brick">
                  Freshness Risk Alert: {redLots.length} {redLots.length === 1 ? 'crop batch needs' : 'crop batches need'} attention
                </strong>
                <span className="ml-2 text-xs text-ink-muted">
                  Priority: {primaryRed.farmer_name} ({primaryRed.crop}, {primaryRed.effective_rsl_hours}h fresh left vs {primaryRed.eta_hours}h transit)
                  {linkedInc ? ` · Linked Incident: ${linkedInc.incident_id} (${friendlyStatus(linkedInc.status)})` : ' · No operational incident opened'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {productRole === 'operator' && (
                linkedInc ? (
                  <button
                    type="button"
                    onClick={() => setRailTab('incidents')}
                    className="inline-flex min-h-[40px] shrink-0 items-center rounded-[10px] border border-brick/50 bg-surface px-3.5 py-2 text-xs font-bold text-brick shadow-xs transition-colors hover:bg-brick-tint"
                  >
                    View Incident {linkedInc.incident_id}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleEscalateLotToIncident(primaryRed)}
                    className="inline-flex min-h-[40px] shrink-0 items-center rounded-[10px] border border-brick/50 bg-surface px-3.5 py-2 text-xs font-bold text-brick shadow-xs transition-colors hover:bg-brick-tint"
                  >
                    Escalate to Incident
                  </button>
                )
              )}
              <Button
                type="button"
                variant="primary"
                onClick={() => void openRescueModalForLot(primaryRed.lot_id)}
              >
                Open Rescue Cascade
              </Button>
            </div>
          </div>
        );
      })()}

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
            {/* Single-Row Compact Rail Tabs (never wraps Activity onto 2nd line) */}
            <div
              role="tablist"
              aria-label="Command rail views"
              className="mb-3 grid grid-cols-4 gap-1 border-b border-border/70 pb-2"
            >
              {[
                { id: 'batches', label: 'Batches', badge: filteredLots.length },
                ...(productRole === 'operator' && overview
                  ? [
                      { id: 'queue', label: 'Queue', badge: overview.action_queue.length },
                      { id: 'incidents', label: 'Incidents', badge: openIncidentsList.length },
                      { id: 'activity', label: 'Activity', badge: overview.recent_events?.length ?? 0 },
                    ]
                  : []),
              ].map((tab) => {
                const active = railTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRailTab(tab.id as typeof railTab)}
                    className={`flex min-h-[36px] items-center justify-center gap-1 whitespace-nowrap rounded-[8px] px-1.5 text-[11px] font-bold transition-colors ${
                      active
                        ? 'bg-moss/20 text-moss ring-1 ring-inset ring-moss/40'
                        : 'text-ink-muted hover:bg-elevated hover:text-ink'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="rounded-full bg-bg/70 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                      {tab.badge}
                    </span>
                  </button>
                );
              })}
            </div>

            {railTab === 'batches' && (
              <>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-heading text-sm font-bold uppercase tracking-wider text-ink-muted">
                    Active Crop Batches ({filteredLots.length})
                  </h2>
                  <Select
                    aria-label="Filter crop batches"
                    value={cropFilter}
                    onChange={(e) => setCropFilter(e.target.value as CropType | 'all')}
                    options={[
                      { value: 'all', label: 'All Crops' },
                      { value: 'tomato', label: 'Tomato' },
                      { value: 'onion', label: 'Onion' },
                      { value: 'potato', label: 'Potato' },
                    ]}
                    wrapperClassName="min-w-[130px]"
                  />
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
                        {q.linked_incident_id && (
                          <button
                            type="button"
                            onClick={() => setRailTab('incidents')}
                            className="rounded-[6px] bg-brick-tint px-2 py-0.5 text-[11px] font-semibold text-brick hover:underline"
                          >
                            Incident {q.linked_incident_id}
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
                <div className="flex items-center justify-between gap-2 pb-1">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIncidentFilter('open')}
                      className={`rounded-[8px] px-2.5 py-1 text-xs font-semibold ${
                        incidentFilter === 'open' ? 'bg-brick text-surface' : 'border border-border bg-bg text-ink-muted'
                      }`}
                    >
                      Open ({openIncidentsList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setIncidentFilter('all')}
                      className={`rounded-[8px] px-2.5 py-1 text-xs font-semibold ${
                        incidentFilter === 'all' ? 'bg-ink text-surface' : 'border border-border bg-bg text-ink-muted'
                      }`}
                    >
                      All ({incidents.length})
                    </button>
                  </div>
                </div>
                {visibleIncidents.length === 0 ? (
                  <p className="py-4 text-sm text-ink-muted">
                    No {incidentFilter === 'open' ? 'open' : 'recorded'} operational incidents. Crop freshness alerts stay separate until escalated or triggered by a verified storage/transport fault.
                  </p>
                ) : (
                  visibleIncidents.map((inc) => (
                    <div key={inc.incident_id} className="rounded-[12px] border border-border/75 bg-bg/60 p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-ink">
                        <span>{inc.title}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-[6px] border border-border px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink-muted">
                            {inc.severity}
                          </span>
                          <span
                            className={`rounded-[6px] px-2 py-0.5 text-xs font-semibold ${
                              inc.status === 'RESOLVED' ? 'bg-moss-tint text-moss' : 'bg-brick-tint text-brick'
                            }`}
                          >
                            {friendlyStatus(inc.status)}
                          </span>
                        </div>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                        <span className="font-mono font-semibold text-ink">{inc.incident_id}</span>
                        {inc.source && <span>· Source: {inc.source}</span>}
                        <span>· {friendlyDateTime(inc.updated_at || inc.created_at)}</span>
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">{inc.summary}</p>
                      {inc.status_reason && (
                        <p className="mt-1 rounded-[6px] bg-surface/80 px-2 py-1 text-[11px] text-ink">
                          <strong>{inc.status === 'RESOLVED' ? 'Resolved reason:' : 'Status reason:'}</strong> {inc.status_reason}
                        </p>
                      )}
                      {(inc.affected_lot_ids.length > 0 || inc.trip_id || inc.chamber_id) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                          {inc.affected_lot_ids.slice(0, 3).map((lid) => (
                            <button
                              key={lid}
                              type="button"
                              onClick={() => setSelectedLotId(lid)}
                              className="font-mono font-semibold text-moss hover:underline"
                            >
                              {lid}
                            </button>
                          ))}
                          {inc.chamber_id && (
                            <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-ink-muted">Chamber {inc.chamber_id}</span>
                          )}
                          {inc.trip_id && (
                            <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-ink-muted">Trip {inc.trip_id}</span>
                          )}
                        </div>
                      )}
                      {inc.status !== 'RESOLVED' && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <Select
                            aria-label="Assign incident task role"
                            value={assignRoleMap[inc.incident_id] ?? 'aggregator'}
                            onChange={(e) =>
                              setAssignRoleMap((p) => ({
                                ...p,
                                [inc.incident_id]: e.target.value as ProductRole,
                              }))
                            }
                            options={[
                              { value: 'aggregator', label: 'Assign: Aggregator' },
                              { value: 'storage', label: 'Assign: Storage' },
                              { value: 'transport', label: 'Assign: Transport' },
                            ]}
                            wrapperClassName="min-w-[160px]"
                          />
                          <Button
                            type="button"
                            variant="warn"
                            onClick={() => void handleAssignIncident(inc, 'TASK_ASSIGNED', 2)}
                          >
                            Assign Task
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            onClick={() => setResolveConfirm(inc)}
                          >
                            Resolve
                          </Button>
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

      <ConfirmationDialog
        open={Boolean(resolveConfirm)}
        onClose={() => setResolveConfirm(null)}
        onConfirm={async () => {
          if (!resolveConfirm) return;
          const inc = resolveConfirm;
          setResolveConfirm(null);
          await handleAssignIncident(inc, 'RESOLVED');
        }}
        title="Resolve operational incident?"
        message={
          resolveConfirm
            ? `Mark incident ${resolveConfirm.incident_id} (${resolveConfirm.title}) as RESOLVED? This logs the resolution in the corridor audit trail.`
            : ''
        }
        confirmLabel="Confirm Resolution"
        variant="primary"
      />
    </div>
  );
};

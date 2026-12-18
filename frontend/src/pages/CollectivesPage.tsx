import React, { useCallback, useEffect, useState } from 'react';
import { Breadcrumbs, Button, Card, EmptyState, ErrorState, Input, PageHeader, Select, SkeletonCard, StatusPill, ToastBanner } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import type { BuyerDemandRecord, CollectiveRecord, TransportVehicleRecord } from '../types/shelfzero';
import { friendlyCrop, friendlyPlace, friendlyStatus } from '../utils/friendlyNames';

export const CollectivesPage: React.FC = () => {
  const { productRole, activeFarmerId, markets, refreshState, tickCount } = useShelfZeroState();

  const [discovery, setDiscovery] = useState<{
    compatible_groups: {
      crop: string;
      lot_count: number;
      total_available_q: number;
      lots: {
        lot_id: string;
        farmer_id: string;
        farmer_name: string;
        village: string;
        crop: string;
        grade: string;
        available_qty_q: number;
        destination_id: string;
        effective_rsl_hours: number;
        risk_status: string;
        storage_tier?: string;
      }[];
    }[];
    excluded_lots?: {
      lot_id: string;
      farmer_name: string;
      crop: string;
      grade: string;
      status: string;
      available_qty_q: number;
      reason: string;
    }[];
    open_buyer_demands: BuyerDemandRecord[];
    available_vehicles: TransportVehicleRecord[];
  } | null>(null);
  const [collectives, setCollectives] = useState<CollectiveRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedLots, setSelectedLots] = useState<Record<string, boolean>>({});
  const [title, setTitle] = useState('Nashik Smallholder Tomato Pool');
  const [destId, setDestId] = useState('APMC-PUNE');
  const [demandId, setDemandId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [disc, list] = await Promise.all([
        shelfZeroApi.discoverCollectives(),
        shelfZeroApi.listCollectives(),
      ]);
      setDiscovery(disc);
      setCollectives(list);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load collective engine');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll, tickCount]);

  const handleCreateCollective = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = Object.entries(selectedLots)
      .filter(([, ok]) => ok)
      .map(([lot_id]) => ({ lot_id }));
    if (chosen.length === 0) {
      setError('Select at least one compatible farmer lot to form a collective.');
      return;
    }
    const chosenDem = discovery?.open_buyer_demands.find((d) => d.demand_id === demandId);
    setBusyKey('create');
    setError(null);
    setNotice(null);
    try {
      const created = await shelfZeroApi.createCollective({
        title,
        destination_id: chosenDem?.destination_id || destId,
        buyer_demand_id: chosenDem?.demand_id,
        buyer_id: chosenDem?.buyer_id,
        vehicle_id: vehicleId || undefined,
        members: chosen,
      });
      setSelectedLots({});
      setNotice(`Created voluntary collective ${created.collective_id}. Waiting for individual farmer consents before reservation.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create collective');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConsent = async (collectiveId: string, lotId: string, consent_status: 'CONSENTED' | 'DECLINED' | 'WITHDRAWN') => {
    setBusyKey(`${collectiveId}-${lotId}`);
    setError(null);
    try {
      await shelfZeroApi.consentCollective(collectiveId, { lot_id: lotId, consent_status });
      setNotice(`Updated consent for ${lotId}: ${consent_status}.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Consent update rejected');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePlanTransport = async (collectiveId: string) => {
    setBusyKey(`plan-${collectiveId}`);
    setError(null);
    try {
      const upd = await shelfZeroApi.planCollectiveTransport(collectiveId, {
        vehicle_id: vehicleId || undefined,
      });
      setNotice(
        `Planned OR-Tools route on ${upd.route_plan.vehicle_name ?? 'assigned vehicle'} (₹${upd.route_plan.pooled_cost_per_q ?? 200}/q, ${upd.route_plan.freight_savings_pct ?? 0}% freight savings vs solo).`,
      );
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not plan collective route');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConvertConsignment = async (collectiveId: string) => {
    setBusyKey(`conv-${collectiveId}`);
    setError(null);
    try {
      await shelfZeroApi.convertCollectiveToConsignment(collectiveId);
      setNotice(`Converted ${collectiveId} into a unified consignment & dispatched transport trip.`);
      await Promise.all([loadAll(), refreshState()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Conversion failed');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <Breadcrumbs items={[{ label: 'Coordination', to: '/' }, { label: 'Collective Transport & Selling Engine' }]} />
      <PageHeader
        title="Collective Transport & Selling Engine"
        subtitle="Discover compatible farmer batches, collect explicit farmer consent, optimize pooled routes with OR-Tools CVRPTW, and inspect per-farmer expected expenses before committing."
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadAll()} />}
      {notice && (
        <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      {loading && !discovery && collectives.length === 0 && <SkeletonCard rows={4} />}

      {/* Discover & Create Voluntary Collective */}
      {discovery && (productRole === 'farmer' || productRole === 'aggregator' || productRole === 'operator') && (
        <Card>
          <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
            Discover Compatible Farmer Lots &amp; Form Voluntary Collective
          </h2>
          <form onSubmit={(e) => void handleCreateCollective(e)} className="space-y-4 text-sm">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                label="Collective Title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <Select
                label="Destination Mandi / Hub"
                value={destId}
                onChange={(e) => setDestId(e.target.value)}
                options={markets.map((m) => ({
                  value: m.market_id,
                  label: m.name,
                }))}
              />
              <Select
                label="Optional Buyer Demand"
                value={demandId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setDemandId(nextId);
                  const foundDem = discovery.open_buyer_demands.find((d) => d.demand_id === nextId);
                  if (foundDem?.destination_id) {
                    setDestId(foundDem.destination_id);
                  }
                }}
                options={[
                  { value: '', label: 'Open corridor destination' },
                  ...discovery.open_buyer_demands.map((d) => ({
                    value: d.demand_id,
                    label: `${d.buyer_name} (${friendlyCrop(d.crop)} ${d.qty_q}q ≤ ₹${d.max_price_inr_q}/q)`,
                  })),
                ]}
              />
              <Select
                label="Preferred Available Vehicle"
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                options={[
                  { value: '', label: 'Auto-select fitting truck' },
                  ...discovery.available_vehicles.map((v) => ({
                    value: v.vehicle_id,
                    label: `${v.name} (${v.capacity_q}q cap)`,
                  })),
                ]}
              />
            </div>

            <div className="space-y-3">
              {discovery.compatible_groups.map((grp) => (
                <div key={grp.crop} className="rounded-[12px] border border-border bg-bg p-3">
                  <div className="mb-2 text-xs font-bold uppercase text-soil">
                    {friendlyCrop(grp.crop)} · {grp.lot_count} lot(s) · {grp.total_available_q}q available
                  </div>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {grp.lots.map((l) => (
                      <label
                        key={l.lot_id}
                        className="flex cursor-pointer items-center justify-between rounded-[10px] border border-border bg-surface px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedLots[l.lot_id])}
                            onChange={(e) =>
                              setSelectedLots((p) => ({ ...p, [l.lot_id]: e.target.checked }))
                            }
                          />
                          <span>
                            <strong>{l.lot_id}</strong> · {l.farmer_name} ({l.village || 'Village unrecorded'}) ·{' '}
                            {l.available_qty_q}q Grade {l.grade} → {friendlyPlace(l.destination_id)}
                          </span>
                        </div>
                        <StatusPill status={l.risk_status as 'GREEN' | 'AMBER' | 'RED'} label={`${l.effective_rsl_hours}h`} />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Live Pre-Proposal Selection Summary */}
            {(() => {
              const allDiscLots = discovery.compatible_groups.flatMap((g) => g.lots);
              const picked = allDiscLots.filter((l) => selectedLots[l.lot_id]);
              const pickedQty = picked.reduce((acc, l) => acc + l.available_qty_q, 0);
              const cropsSet = Array.from(new Set(picked.map((l) => l.crop)));
              const gradesSet = Array.from(new Set(picked.map((l) => l.grade)));
              const gradeConflict = gradesSet.includes('C') && (gradesSet.includes('A') || gradesSet.includes('B'));
              const cropConflict = cropsSet.length > 1;
              const pickedVeh = discovery.available_vehicles.find((v) => v.vehicle_id === vehicleId);
              const vehOverCap = pickedVeh ? pickedQty > pickedVeh.capacity_q + 1e-6 : false;
              return (
                <div className="rounded-[12px] border border-border/80 bg-bg/70 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-ink">
                      Selected for Pool: {picked.length} lot(s) · {pickedQty.toFixed(1)} q
                      {cropsSet.length === 1 ? ` · ${friendlyCrop(cropsSet[0])}` : ''}
                      {gradesSet.length > 0 ? ` · Grade ${gradesSet.join('/')}` : ''}
                    </span>
                    <span className="text-ink-muted">
                      Destination: <strong className="text-ink">{friendlyPlace(destId)}</strong>
                      {pickedVeh ? ` · Vehicle: ${pickedVeh.name} (${pickedVeh.capacity_q}q cap)` : ''}
                    </span>
                  </div>
                  {(cropConflict || gradeConflict || vehOverCap) && (
                    <div className="mt-1.5 font-semibold text-brick">
                      {cropConflict && 'Mixed crops cannot be pooled together. '}
                      {gradeConflict && 'Grade C processing stock cannot be pooled with fresh Grade A/B stock. '}
                      {vehOverCap && `Selected load (${pickedQty.toFixed(1)}q) exceeds chosen vehicle capacity (${pickedVeh?.capacity_q}q).`}
                    </div>
                  )}
                </div>
              );
            })()}

            {discovery.excluded_lots && discovery.excluded_lots.length > 0 && (
              <details className="rounded-[12px] border border-border/70 bg-bg/50 px-3 py-2 text-xs text-ink-muted">
                <summary className="cursor-pointer font-semibold text-ink">
                  Excluded Ineligible Lots ({discovery.excluded_lots.length})
                </summary>
                <div className="mt-2 space-y-1">
                  {discovery.excluded_lots.map((ex) => (
                    <div key={ex.lot_id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-1 last:border-b-0">
                      <span><strong>{ex.lot_id}</strong> ({ex.farmer_name} · {friendlyCrop(ex.crop)} Grade {ex.grade})</span>
                      <span className="text-brick">{ex.reason}</span>
                    </div>
                  ))}
                </div>
              </details>
            )}

            <Button type="submit" variant="primary" disabled={busyKey === 'create'}>
              Propose Voluntary Collective
            </Button>
          </form>
        </Card>
      )}

      {/* Active Collectives */}
      <Card>
        <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
          Active Collectives &amp; Member Economics ({collectives.length})
        </h2>
        {collectives.length === 0 ? (
          <EmptyState
            title="No collectives formed yet"
            description="Group same-crop farmer lots above to plan OR-Tools shared transport and split costs transparently."
          />
        ) : (
          <div className="space-y-4">
            {collectives.map((colv) => (
              <div key={colv.collective_id} className="rounded-[14px] border border-border bg-bg p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-heading text-base font-bold text-ink">
                        {colv.title} ({colv.collective_id})
                      </span>
                      <StatusPill status={colv.status === 'COMMITTED' ? 'GREEN' : 'AMBER'} label={friendlyStatus(colv.status)} />
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Crop: <strong className="capitalize">{colv.crop}</strong> · Destination: {friendlyPlace(colv.destination_id)} · Total Proposed: {colv.target_qty_q}q
                      {colv.route_plan?.vehicle_name && ` · Vehicle: ${colv.route_plan.vehicle_name} (${colv.route_plan.fill_rate_pct}% fill, ${colv.route_plan.solver_used})`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {colv.status !== 'COMMITTED' && (
                      <Button
                        variant="secondary"
                        disabled={busyKey === `plan-${colv.collective_id}`}
                        onClick={() => void handlePlanTransport(colv.collective_id)}
                      >
                        Plan OR-Tools Route
                      </Button>
                    )}
                    {colv.status !== 'COMMITTED' && (productRole === 'aggregator' || productRole === 'operator') && (
                      <Button
                        variant="primary"
                        disabled={busyKey === `conv-${colv.collective_id}`}
                        onClick={() => void handleConvertConsignment(colv.collective_id)}
                      >
                        Convert Consented Lots to Consignment
                      </Button>
                    )}
                  </div>
                </div>

                {/* Collective 7-stage lifecycle progression */}
                {(() => {
                  const allConsented = colv.members.length > 0 && colv.members.every((m) => m.consent_status === 'CONSENTED');
                  const hasPlan = Boolean(colv.route_plan?.vehicle_name);
                  const activeStepIdx =
                    colv.status === 'SETTLED' ? 6 :
                    colv.status === 'COMMITTED' ? 3 :
                    hasPlan && !colv.route_plan?.requires_reconsent ? 2 :
                    allConsented ? 2 : 1;
                  const stages = ['Proposed', 'Consent Pending', 'Route Planned', 'Committed', 'Dispatched', 'Delivered', 'Settled'];
                  return (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                      {stages.map((st, idx) => (
                        <span
                          key={st}
                          className={`rounded-full px-2 py-0.5 font-semibold ${
                            idx <= activeStepIdx ? 'bg-moss-tint text-moss-dark border border-moss/35' : 'bg-surface text-ink-muted border border-border/60'
                          }`}
                        >
                          {idx + 1}. {st}
                        </span>
                      ))}
                    </div>
                  );
                })()}

                {colv.route_plan?.requires_reconsent && (
                  <div className="mt-2.5 rounded-[10px] border border-ochre bg-ochre-tint/40 px-3 py-2 text-xs font-semibold text-ochre-dark">
                    Re-consent Required: {colv.route_plan.reconsent_reason || 'Plan, vehicle, or cost split changed — farmers must re-consent before conversion.'}
                  </div>
                )}

                {colv.route_plan?.unpooled_cost_per_q !== undefined && colv.route_plan?.pooled_cost_per_q !== undefined && (
                  <div className="mt-2 flex flex-wrap gap-3 text-xs text-ink-muted">
                    <span>Solo Freight Est.: <strong className="text-ink">₹{colv.route_plan.unpooled_cost_per_q}/q</strong></span>
                    <span>Pooled Freight Est.: <strong className="text-moss-dark">₹{colv.route_plan.pooled_cost_per_q}/q</strong></span>
                    <span>Estimated Freight Savings: <strong className="text-moss-dark">{colv.route_plan.freight_savings_pct ?? 0}%</strong></span>
                  </div>
                )}

                {colv.route_plan?.is_estimate_disclaimer && (
                  <p className="mt-1.5 text-xs text-ink-muted">{colv.route_plan.is_estimate_disclaimer}</p>
                )}

                <div className="mt-3 space-y-2">
                  {colv.members.map((m) => {
                    const isOwnerFarmer = productRole === 'farmer' && m.farmer_id === activeFarmerId;
                    const canConsent = isOwnerFarmer && colv.status !== 'COMMITTED' && colv.status !== 'SETTLED' && colv.status !== 'CANCELLED';
                    const stop = colv.route_plan?.stops?.find((st) => st.lot_id === m.lot_id);
                    return (
                      <div
                        key={m.member_id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border bg-surface px-3 py-2 text-xs"
                      >
                        <div>
                          <strong>{m.farmer_name}</strong> ({m.lot_id}, {m.contributed_qty_q}q from {m.village || 'Village unrecorded'})
                          {m.expected_net_inr > 0 && (
                            <span className="ml-2 text-ink-muted">
                              · Est Gross ₹{m.expected_gross_inr.toLocaleString('en-IN')} − Transport ₹{m.expected_transport_inr.toLocaleString('en-IN')} − Fees ₹{m.expected_other_fees_inr.toLocaleString('en-IN')} ={' '}
                              <strong className="text-moss">Est Net ₹{m.expected_net_inr.toLocaleString('en-IN')}</strong>
                            </span>
                          )}
                          {stop && stop.freight_savings_inr > 0 && (
                            <span className="ml-2 text-moss-dark font-semibold">
                              (Saves ₹{stop.freight_savings_inr.toLocaleString('en-IN')} vs solo ₹{stop.unpooled_freight_inr.toLocaleString('en-IN')})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusPill
                            status={
                              m.consent_status === 'CONSENTED'
                                ? 'GREEN'
                                : m.consent_status === 'PENDING'
                                  ? 'AMBER'
                                  : 'RED'
                            }
                            label={friendlyStatus(m.consent_status)}
                          />
                          {canConsent && m.consent_status !== 'CONSENTED' && (
                            <Button
                              variant="primary"
                              disabled={busyKey === `${colv.collective_id}-${m.lot_id}`}
                              onClick={() => void handleConsent(colv.collective_id, m.lot_id, 'CONSENTED')}
                            >
                              Consent
                            </Button>
                          )}
                          {canConsent && m.consent_status === 'CONSENTED' && (
                            <Button
                              variant="warn"
                              disabled={busyKey === `${colv.collective_id}-${m.lot_id}`}
                              onClick={() => void handleConsent(colv.collective_id, m.lot_id, 'WITHDRAWN')}
                            >
                              Withdraw
                            </Button>
                          )}
                          {canConsent && m.consent_status === 'PENDING' && (
                            <Button
                              variant="warn"
                              disabled={busyKey === `${colv.collective_id}-${m.lot_id}`}
                              onClick={() => void handleConsent(colv.collective_id, m.lot_id, 'DECLINED')}
                            >
                              Decline
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};

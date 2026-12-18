import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Breadcrumbs, Button, EmptyState, ErrorState, Input, PageHeader, Select, SkeletonCard, StatusPill, Tabs, ToastBanner } from '../components/ui';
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
  const [viewTab, setViewTab] = useState<'active' | 'compose'>('active');
  const autoSwitchedRef = useRef(false);

  const loadAll = useCallback(async () => {
    try {
      const [disc, list] = await Promise.all([
        shelfZeroApi.discoverCollectives(),
        shelfZeroApi.listCollectives(),
      ]);
      setDiscovery(disc);
      setCollectives(list);
      if (!autoSwitchedRef.current) {
        autoSwitchedRef.current = true;
        if (list.length === 0 && disc.compatible_groups.length > 0 && (productRole === 'farmer' || productRole === 'aggregator' || productRole === 'operator')) {
          setViewTab('compose');
        }
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load collective engine');
    } finally {
      setLoading(false);
    }
  }, [productRole]);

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
      <div className="sz-shell">
        <Breadcrumbs items={[{ label: 'Coordination', to: '/' }, { label: 'Group Selling' }]} />
        <PageHeader
          eyebrow="Farmer Collectives"
          title="Group Selling & Pooled Transport"
          subtitle="Pool same-crop harvests with nearby farmers to lower freight cost per quintal — each farmer explicitly consents before commitment."
          action={
            <Tabs
              variant="segmented"
              ariaLabel="Collective workspace views"
              activeId={viewTab}
              onChange={(id) => setViewTab(id as 'active' | 'compose')}
              items={[
                { id: 'active', label: 'Active Collectives', badge: collectives.length },
                ...(productRole === 'farmer' || productRole === 'aggregator' || productRole === 'operator'
                  ? [{ id: 'compose', label: 'Propose New Pool', badge: discovery?.compatible_groups.length ?? 0 }]
                  : []),
              ]}
            />
          }
        />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadAll()} />}
      {notice && (
        <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      {loading && !discovery && collectives.length === 0 && <SkeletonCard rows={4} />}

      {/* Active Collectives (Default View) */}
      {viewTab === 'active' && (
        collectives.length === 0 ? (
          <EmptyState
            title="No collectives formed yet"
            description="Switch to Propose New Pool above to combine compatible harvests and save on shared truck freight."
          />
        ) : (
          <div className="space-y-5">
            {collectives.map((colv) => {
              const allConsented = colv.members.length > 0 && colv.members.every((m) => m.consent_status === 'CONSENTED');
              const hasPlan = Boolean(colv.route_plan?.vehicle_name);
              const activeStepIdx =
                colv.status === 'SETTLED' ? 6 :
                colv.status === 'COMMITTED' ? 3 :
                hasPlan && !colv.route_plan?.requires_reconsent ? 2 :
                allConsented ? 2 : 1;
              const stages = ['Proposed', 'Consent Pending', 'Route Planned', 'Committed', 'Dispatched', 'Delivered', 'Settled'];
              const progressPct = Math.round(((activeStepIdx + 1) / stages.length) * 100);

              return (
                <section key={colv.collective_id} className="overflow-hidden rounded-[22px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-6 py-5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-heading text-lg font-extrabold text-ink">{colv.title}</h2>
                        <span className="font-mono text-xs text-ink-muted">{colv.collective_id}</span>
                        <StatusPill status={colv.status === 'COMMITTED' ? 'GREEN' : 'AMBER'} label={friendlyStatus(colv.status)} />
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">
                        <strong className="capitalize text-ink">{colv.crop}</strong> · {colv.target_qty_q}q total →{' '}
                        <strong className="text-ink">{friendlyPlace(colv.destination_id)}</strong>
                        {colv.route_plan?.vehicle_name && ` · ${colv.route_plan.vehicle_name} (${colv.route_plan.fill_rate_pct}% full)`}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {colv.status !== 'COMMITTED' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busyKey === `plan-${colv.collective_id}`}
                          onClick={() => void handlePlanTransport(colv.collective_id)}
                        >
                          Plan Shared Route
                        </Button>
                      )}
                      {colv.status !== 'COMMITTED' && (productRole === 'aggregator' || productRole === 'operator') && (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={busyKey === `conv-${colv.collective_id}`}
                          onClick={() => void handleConvertConsignment(colv.collective_id)}
                        >
                          Convert to Consignment
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Sleek Horizontal Stage Progress Bar (Replaces 7 floating pills) */}
                  <div className="border-b border-border/60 bg-bg/35 px-6 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-moss-dark">
                        Stage {activeStepIdx + 1} of {stages.length} · {stages[activeStepIdx]}
                      </span>
                      {colv.route_plan?.unpooled_cost_per_q !== undefined && colv.route_plan?.pooled_cost_per_q !== undefined && (
                        <span className="sz-num text-ink-muted">
                          Solo ₹{colv.route_plan.unpooled_cost_per_q}/q → Pooled{' '}
                          <strong className="text-moss-dark">₹{colv.route_plan.pooled_cost_per_q}/q</strong>{' '}
                          ({colv.route_plan.freight_savings_pct ?? 0}% saved)
                        </span>
                      )}
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border/60">
                      <div className="h-full rounded-full bg-moss transition-all duration-300" style={{ width: `${progressPct}%` }} />
                    </div>
                    {colv.route_plan?.requires_reconsent && (
                      <div className="mt-2 text-xs font-semibold text-ochre-dark">
                        Re-consent required: {colv.route_plan.reconsent_reason || 'Route or split updated — farmers must confirm again.'}
                      </div>
                    )}
                  </div>

                  {/* Member Farmers as Clean Hairline Rows */}
                  <div className="divide-y divide-border/70">
                    {colv.members.map((m) => {
                      const isOwnerFarmer = productRole === 'farmer' && m.farmer_id === activeFarmerId;
                      const canConsent = isOwnerFarmer && colv.status !== 'COMMITTED' && colv.status !== 'SETTLED' && colv.status !== 'CANCELLED';
                      const stop = colv.route_plan?.stops?.find((st) => st.lot_id === m.lot_id);
                      return (
                        <div key={m.member_id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 text-xs">
                          <div>
                            <div className="font-bold text-ink">
                              {m.farmer_name}{' '}
                              <span className="font-mono font-normal text-ink-muted">
                                ({m.lot_id} · {m.contributed_qty_q}q · {m.village || 'Corridor'})
                              </span>
                            </div>
                            {m.expected_net_inr > 0 && (
                              <div className="mt-0.5 text-ink-muted tabular-nums">
                                Gross ₹{m.expected_gross_inr.toLocaleString('en-IN')} − Transport ₹{m.expected_transport_inr.toLocaleString('en-IN')} − Fees ₹{m.expected_other_fees_inr.toLocaleString('en-IN')} ={' '}
                                <strong className="text-moss-dark">Est. Net ₹{m.expected_net_inr.toLocaleString('en-IN')}</strong>
                                {stop && stop.freight_savings_inr > 0 && (
                                  <span className="ml-2 font-semibold text-moss-dark">
                                    (Saves ₹{stop.freight_savings_inr.toLocaleString('en-IN')})
                                  </span>
                                )}
                              </div>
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
                                size="sm"
                                disabled={busyKey === `${colv.collective_id}-${m.lot_id}`}
                                onClick={() => void handleConsent(colv.collective_id, m.lot_id, 'CONSENTED')}
                              >
                                Consent
                              </Button>
                            )}
                            {canConsent && m.consent_status === 'CONSENTED' && (
                              <Button
                                variant="warn"
                                size="sm"
                                disabled={busyKey === `${colv.collective_id}-${m.lot_id}`}
                                onClick={() => void handleConsent(colv.collective_id, m.lot_id, 'WITHDRAWN')}
                              >
                                Withdraw
                              </Button>
                            )}
                            {canConsent && m.consent_status === 'PENDING' && (
                              <Button
                                variant="warn"
                                size="sm"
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
                </section>
              );
            })}
          </div>
        )
      )}

      {/* Discover & Create Voluntary Collective */}
      {viewTab === 'compose' && discovery && (productRole === 'farmer' || productRole === 'aggregator' || productRole === 'operator') && (
        <section className="rounded-[22px] bg-surface p-6 shadow-xs ring-1 ring-inset ring-border/75">
          <h2 className="border-b border-border/70 pb-3 font-heading text-lg font-bold text-ink">
            Select Compatible Farmer Lots to Pool
          </h2>
          <form onSubmit={(e) => void handleCreateCollective(e)} className="mt-4 space-y-5 text-sm">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                label="Pool Name"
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
                label="Preferred Truck"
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

            <div className="space-y-4">
              {discovery.compatible_groups.map((grp) => (
                <div key={grp.crop} className="overflow-hidden rounded-[16px] border border-border/75 bg-bg/40">
                  <div className="border-b border-border/60 bg-wash/65 px-4 py-2.5 text-xs font-bold tracking-wide text-ink">
                    <span className="capitalize">{friendlyCrop(grp.crop)}</span> · <span className="sz-num">{grp.lot_count} lot(s) · {grp.total_available_q} q open</span>
                  </div>
                  <div className="divide-y divide-border/60">
                    {grp.lots.map((l) => (
                      <label
                        key={l.lot_id}
                        className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 text-xs transition-colors hover:bg-surface"
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedLots[l.lot_id])}
                            onChange={(e) =>
                              setSelectedLots((p) => ({ ...p, [l.lot_id]: e.target.checked }))
                            }
                          />
                          <span>
                            <strong className="font-mono">{l.lot_id}</strong> · {l.farmer_name} ({l.village || 'Corridor'}) ·{' '}
                            {l.available_qty_q}q Grade {l.grade} → {friendlyPlace(l.destination_id)}
                          </span>
                        </div>
                        <StatusPill status={l.risk_status as 'GREEN' | 'AMBER' | 'RED'} label={`~${Math.round(l.effective_rsl_hours)}h fresh`} />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>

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
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-wash px-4 py-3 text-xs">
                  <div>
                    <span className="font-bold text-ink">
                      Selected: {picked.length} lot(s) · {pickedQty.toFixed(1)} q → {friendlyPlace(destId)}
                    </span>
                    {(cropConflict || gradeConflict || vehOverCap) && (
                      <div className="mt-1 font-semibold text-brick">
                        {cropConflict && 'Mixed crops cannot be pooled together. '}
                        {gradeConflict && 'Grade C processing stock cannot mix with fresh Grade A/B stock. '}
                        {vehOverCap && `Load (${pickedQty.toFixed(1)}q) exceeds truck capacity (${pickedVeh?.capacity_q}q).`}
                      </div>
                    )}
                  </div>
                  <Button type="submit" variant="primary" disabled={busyKey === 'create'}>
                    Propose Voluntary Collective
                  </Button>
                </div>
              );
            })()}

            {discovery.excluded_lots && discovery.excluded_lots.length > 0 && (
              <details className="text-xs text-ink-muted">
                <summary className="cursor-pointer font-semibold text-ink">
                  Excluded Lots ({discovery.excluded_lots.length})
                </summary>
                <div className="mt-2 space-y-1">
                  {discovery.excluded_lots.map((ex) => (
                    <div key={ex.lot_id} className="flex flex-wrap justify-between gap-2 border-b border-border/40 pb-1">
                      <span><strong>{ex.lot_id}</strong> ({ex.farmer_name} · {friendlyCrop(ex.crop)})</span>
                      <span className="text-brick">{ex.reason}</span>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </form>
        </section>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Breadcrumbs, Button, Drawer, EmptyState, Icon, ModalCloseButton, PageHeader, SkeletonCard, StatusPill, Tabs } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';
import { friendlyCrop } from '../utils/friendlyNames';

export const OperationalAnalyticsPage: React.FC = () => {
  const { tickCount } = useShelfZeroState();
  const [days, setDays] = useState<number>(30);
  const [crop, setCrop] = useState<string>('');
  const [location, setLocation] = useState<string>('');
  const [data, setData] = useState<Record<string, any> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [catalogOpen, setCatalogOpen] = useState<boolean>(false);
  const [detailTab, setDetailTab] = useState<'chart' | 'ledger'>('chart');

  const load = useCallback(async () => {
    try {
      const res = await shelfZeroApi.getOperationalAnalytics({
        days,
        crop: crop || undefined,
        location: location || undefined,
      });
      setData(res);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load analytics');
    }
  }, [days, crop, location]);

  useEffect(() => {
    void load();
  }, [load, tickCount]);

  const k = data?.kpis ?? {};
  const risk = data?.freshness_risk_distribution ?? {};

  return (
    <div className="sz-shell">
      <Breadcrumbs items={[{ label: 'Operations', to: '/' }, { label: 'Analytics' }]} />
      <PageHeader
        eyebrow="Ledger & Performance"
        title="Operational Analytics"
        subtitle="Unified inventory accounting, net farmer payouts, rescue recovery, and facility utilization."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {(data?.kpi_catalog ?? []).length > 0 && (
              <button
                type="button"
                onClick={() => setCatalogOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] border border-border bg-surface px-3.5 text-xs font-semibold text-ink-muted hover:border-moss hover:text-ink"
              >
                <Icon name="info" className="h-3.5 w-3.5" />
                <span>Formulas &amp; Dictionary ({(data?.kpi_catalog ?? []).length})</span>
              </button>
            )}
            <Button variant="secondary" onClick={() => void load()}>
              Refresh
            </Button>
          </div>
        }
      />

      {error && (
        <div className="rounded-[14px] bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}

      {/* Compact Single-Row Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-surface px-4 py-3 shadow-xs ring-1 ring-inset ring-border/75">
        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          <select
            aria-label="Analytics time range"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="min-h-[38px] rounded-[10px] border border-border bg-bg px-3 text-xs font-semibold text-ink"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last 365 days</option>
          </select>
          <select
            aria-label="Analytics crop filter"
            value={crop}
            onChange={(e) => setCrop(e.target.value)}
            className="min-h-[38px] rounded-[10px] border border-border bg-bg px-3 text-xs font-semibold text-ink"
          >
            <option value="">All Crops</option>
            <option value="tomato">Tomato</option>
            <option value="onion">Onion</option>
            <option value="potato">Potato</option>
          </select>
          <input
            type="text"
            placeholder="Location filter (e.g. HUB, PUNE)"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="min-h-[38px] rounded-[10px] border border-border bg-bg px-3 text-xs text-ink"
          />
        </div>
        {data?.reconciliation && (
          <StatusPill
            status={data.reconciliation.is_reconciled ? 'GREEN' : 'RED'}
            label={
              data.reconciliation.is_reconciled
                ? 'Ledger Reconciled (0.0q delta)'
                : `Variance: ${data.reconciliation.delta_q}q`
            }
          />
        )}
      </div>

      {!data && !error ? (
        <SkeletonCard rows={5} />
      ) : (
        <>
          {/* UNIFIED 2-ROW HAIRLINE LEDGER BAR */}
          <section className="divide-y divide-border/70 overflow-hidden rounded-[22px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
            <div className="grid grid-cols-2 divide-x divide-y divide-border/70 sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
              <div className="px-5 py-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Harvested</div>
                <div className="mt-1 sz-num text-2xl font-extrabold text-ink">{k.harvested_q ?? 0} q</div>
              </div>
              <div className="px-5 py-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Available Open</div>
                <div className="mt-1 sz-num text-2xl font-extrabold text-moss-dark">{k.available_q ?? 0} q</div>
              </div>
              <div className="px-5 py-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Reserved / Alloc</div>
                <div className="mt-1 sz-num text-2xl font-extrabold text-ochre">{k.reserved_and_allocated_q ?? 0} q</div>
              </div>
              <div className="px-5 py-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">In Transit</div>
                <div className="mt-1 sz-num text-2xl font-extrabold text-ink">{k.dispatched_q ?? 0} q</div>
              </div>
              <div className="px-5 py-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Sold / Rescued</div>
                <div className="mt-1 sz-num text-2xl font-extrabold text-moss-dark">
                  {k.sold_q ?? 0} / {k.rescued_q ?? 0} q
                </div>
              </div>
              <div className="px-5 py-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Spoilage</div>
                <div className={`mt-1 sz-num text-2xl font-extrabold ${(k.spoilage_q ?? 0) > 0 ? 'text-brick' : 'text-ink'}`}>
                  {k.spoilage_q ?? 0} q
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-y divide-border/70 bg-bg/35 sm:grid-cols-5 sm:divide-y-0">
              <div className="px-5 py-3.5">
                <div className="text-[11px] font-semibold text-ink-muted">Farmer Net Paid</div>
                <div className="mt-0.5 sz-num text-lg font-extrabold text-moss-dark">
                  ₹{Number(k.farmer_net_paid_inr ?? k.farmer_net_realization_inr ?? 0).toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-ink-muted">Pending ₹{Number(k.farmer_net_pending_inr ?? 0).toLocaleString('en-IN')}</div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-[11px] font-semibold text-ink-muted">Rescue Recovered</div>
                <div className="mt-0.5 sz-num text-lg font-extrabold text-ochre">
                  ₹{Number(k.confirmed_value_recovered_inr ?? 0).toLocaleString('en-IN')}
                </div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-[11px] font-semibold text-ink-muted">Storage Utilization</div>
                <div className="mt-0.5 sz-num text-lg font-bold text-ink">{k.storage_utilization_pct ?? 0}%</div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-[11px] font-semibold text-ink-muted">Demand Fulfilment</div>
                <div className="mt-0.5 sz-num text-lg font-bold text-ink">{k.buyer_demand_fulfilment_pct ?? 0}%</div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-[11px] font-semibold text-ink-muted">Freshness Risk Mix</div>
                <div className="mt-0.5 sz-num text-sm font-bold">
                  <span className="text-moss-dark">{risk.GREEN ?? 0}G</span> · <span className="text-ochre">{risk.AMBER ?? 0}A</span> · <span className="text-brick">{risk.RED ?? 0}R</span>
                </div>
              </div>
            </div>
          </section>

          {/* TABBED CHART VS DRILLDOWN WORKBENCH */}
          <section className="overflow-hidden rounded-[22px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3.5">
              <Tabs
                variant="segmented"
                ariaLabel="Analytics data view"
                activeId={detailTab}
                onChange={(id) => setDetailTab(id as typeof detailTab)}
                items={[
                  { id: 'chart', label: 'Crop Breakdown Chart' },
                  { id: 'ledger', label: 'Source Ledger Rows', badge: (data?.drilldown_records ?? []).length },
                ]}
              />
              <span className="text-xs text-ink-muted">
                On-time SLA:{' '}
                <strong className="text-ink">
                  {k.delivery_on_time_pct !== null && k.delivery_on_time_pct !== undefined
                    ? `${k.delivery_on_time_pct}%`
                    : 'No SLA set'}
                </strong>
              </span>
            </div>

            {detailTab === 'chart' ? (
              <div className="p-6">
                {(data?.crop_breakdown ?? []).length === 0 ? (
                  <EmptyState title="No ledger data for filters" description="Widen filters or log batches to inspect trends." />
                ) : (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={(data?.crop_breakdown ?? []).map((row: Record<string, any>) => ({ ...row, cropLabel: friendlyCrop(String(row.crop || '')) }))}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--sz-border))" />
                        <XAxis dataKey="cropLabel" stroke="rgb(var(--sz-ink-muted))" fontSize={12} />
                        <YAxis stroke="rgb(var(--sz-ink-muted))" fontSize={12} unit=" q" />
                        <Tooltip
                          formatter={(val: any, name: any) => [`${val} q`, name]}
                          contentStyle={{
                            backgroundColor: 'rgb(var(--sz-surface))',
                            borderColor: 'rgb(var(--sz-border))',
                            color: 'rgb(var(--sz-ink))',
                            fontSize: '12px',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px', color: 'rgb(var(--sz-ink))' }} />
                        <Bar dataKey="harvested_q" name="Harvested (q)" fill="#10B981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="available_q" name="Available (q)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="reserved_allocated_q" name="Reserved/Alloc (q)" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="dispatched_q" name="Dispatched (q)" fill="#6366F1" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="sold_q" name="Comm. Sold (q)" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="rescued_q" name="Rescued (q)" fill="#0D9488" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="spoilage_q" name="Spoilage (q)" fill="#EF4444" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto p-5">
                {(data?.drilldown_records ?? []).length === 0 ? (
                  <EmptyState title="No source records match filters" description="Adjust filters to inspect underlying inventory rows." />
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border text-ink-muted">
                      <tr>
                        <th className="py-2 pr-3">Lot ID</th>
                        <th className="py-2 pr-3">Crop / Grade</th>
                        <th className="py-2 pr-3">Harvested</th>
                        <th className="py-2 pr-3">Available</th>
                        <th className="py-2 pr-3">Reserved/Alloc</th>
                        <th className="py-2 pr-3">Comm. Sold</th>
                        <th className="py-2 pr-3">Rescued</th>
                        <th className="py-2 pr-3">Location</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data?.drilldown_records ?? []).map((r: Record<string, any>) => (
                        <tr key={r.lot_id} className="border-b border-border/50">
                          <td className="py-2.5 pr-3 font-mono font-bold">{r.lot_id}</td>
                          <td className="py-2.5 pr-3">{r.crop} ({r.grade})</td>
                          <td className="py-2.5 pr-3">{r.harvested_q} q</td>
                          <td className="py-2.5 pr-3 font-semibold text-moss-dark">{r.available_q} q</td>
                          <td className="py-2.5 pr-3">{Number(r.reserved_q) + Number(r.allocated_q)} q</td>
                          <td className="py-2.5 pr-3">{r.sold_q} q</td>
                          <td className="py-2.5 pr-3 font-semibold text-moss-dark">{r.rescued_q ?? 0} q</td>
                          <td className="py-2.5 pr-3">{r.location}</td>
                          <td className="py-2.5 font-mono">{r.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </section>

          <Drawer open={catalogOpen} onClose={() => setCatalogOpen(false)} title="Analytics Formulas & Data Dictionary" maxWidthClass="max-w-2xl">
            <div className="flex h-full flex-col overflow-y-auto bg-surface p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <h2 className="font-heading text-lg font-bold text-ink">KPI Formulas &amp; Conservation Equation</h2>
                <ModalCloseButton onClick={() => setCatalogOpen(false)} />
              </div>
              {data?.reconciliation && (
                <div className="mt-4 rounded-[12px] bg-wash p-3.5 text-xs text-ink">
                  <strong>Conservation Equation:</strong> Harvested ({data.reconciliation.harvested_q}q) = Available ({data.reconciliation.available_q}q) + Reserved ({data.reconciliation.reserved_q}q) + Allocated ({data.reconciliation.allocated_q}q) + Dispatched ({data.reconciliation.dispatched_q}q) + Sold ({data.reconciliation.sold_q}q) + Rescued ({data.reconciliation.rescued_q ?? 0}q) + Spoilage ({data.reconciliation.spoilage_q}q). Returned flow: {data.reconciliation.returned_q ?? 0}q.
                </div>
              )}
              <div className="mt-4 divide-y divide-border/70 text-xs">
                {(data?.kpi_catalog ?? []).map((item: Record<string, any>) => (
                  <div key={item.key} className="py-3">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-ink">{item.name} ({item.unit})</strong>
                      <span className="rounded bg-wash px-2 py-0.5 text-[10px] font-bold uppercase text-ink-muted">{item.classification}</span>
                    </div>
                    <div className="mt-0.5 text-ink-muted">{item.definition}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-ink">{item.formula}</div>
                    <div className="mt-0.5 text-[11px] text-ink-muted">{item.source} · {item.missing_data_behaviour}</div>
                  </div>
                ))}
              </div>
            </div>
          </Drawer>
        </>
      )}
    </div>
  );
};

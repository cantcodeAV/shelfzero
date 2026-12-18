import React, { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Breadcrumbs, Button, Card, EmptyState, MetricStrip, PageHeader, SkeletonCard, StatusPill } from '../components/ui';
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
  const [showCatalog, setShowCatalog] = useState<boolean>(false);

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
    <div className="w-full space-y-5 p-4 sm:p-6">
      <Breadcrumbs items={[{ label: 'Operations', to: '/' }, { label: 'Operational Analytics' }]} />
      <PageHeader
        title="Operational Analytics & Ledger KPIs"
        subtitle="Computed directly from unified inventory ledger, workflow transactions, and settlement tables (zero double counting)."
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Refresh Metrics
          </Button>
        }
      />

      {error && (
        <div className="rounded-sm border border-brick bg-brick-tint p-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}

      {/* Filters */}
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="text-xs font-bold text-ink-muted">Time Range</span>
            <select
              aria-label="Analytics time range"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="mt-1 block min-h-[38px] rounded border border-border bg-bg px-3 text-sm text-ink"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={365}>Last 365 days</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-bold text-ink-muted">Crop</span>
            <select
              aria-label="Analytics crop filter"
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
              className="mt-1 block min-h-[38px] rounded border border-border bg-bg px-3 text-sm text-ink"
            >
              <option value="">All Crops</option>
              <option value="tomato">Tomato</option>
              <option value="onion">Onion</option>
              <option value="potato">Potato</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-bold text-ink-muted">Location Filter</span>
            <input
              type="text"
              placeholder="e.g. HUB, FARM, PUNE"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="mt-1 block min-h-[38px] rounded border border-border bg-bg px-3 text-sm text-ink"
            />
          </label>
          <StatusPill
            status="GREEN"
            label={`Double-Count Guard: Active • Scope: ${data?.scope?.role ?? '-'}`}
          />
        </div>
      </Card>

      {/* Authoritative Ledger KPIs (Two Clean Hairline Strips) */}
      {!data && !error ? (
        <SkeletonCard rows={5} />
      ) : (
        <div className="space-y-4">
          <MetricStrip
            columns={6}
            items={[
              { label: 'Harvested (Actual)', value: `${k.harvested_q ?? 0} q`, provenance: 'ACTUAL_LEDGER' },
              { label: 'Available Open', value: `${k.available_q ?? 0} q`, tone: 'moss' },
              { label: 'Reserved / Allocated', value: `${k.reserved_and_allocated_q ?? 0} q`, tone: 'ochre' },
              { label: 'Dispatched (In Transit)', value: `${k.dispatched_q ?? 0} q`, tone: 'info' },
              {
                label: 'Comm. Sold / Rescued',
                value: `${k.sold_q ?? 0} q / ${k.rescued_q ?? 0} q`,
                sublabel: `Committed: ${k.quantity_rescued_q ?? 0} q · Returned: ${k.returned_q ?? 0} q`,
                tone: 'moss',
              },
              {
                label: 'Spoilage / Avg Age',
                value: `${k.spoilage_q ?? 0} q · ${k.avg_lot_age_hours ?? 0}h`,
                tone: (k.spoilage_q ?? 0) > 0 ? 'brick' : 'default',
              },
            ]}
          />

          {data?.reconciliation && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-border/75 bg-surface px-4 py-2.5 text-xs">
              <span className="text-ink-muted">
                <strong className="text-ink">Ledger Equation:</strong> Harvested ({data.reconciliation.harvested_q}q) = Available ({data.reconciliation.available_q}q) + Reserved ({data.reconciliation.reserved_q}q) + Allocated ({data.reconciliation.allocated_q}q) + Dispatched ({data.reconciliation.dispatched_q}q) + Sold ({data.reconciliation.sold_q}q) + Rescued ({data.reconciliation.rescued_q ?? 0}q) + Spoilage ({data.reconciliation.spoilage_q}q)
                {' · '}
                <span title="Returned cargo is re-credited directly into Available; shown separately as cumulative return flow.">
                  Returned Flow: {data.reconciliation.returned_q ?? 0}q
                </span>
              </span>
              <StatusPill
                status={data.reconciliation.is_reconciled ? 'GREEN' : 'RED'}
                label={
                  data.reconciliation.is_reconciled
                    ? 'Ledger Reconciled (0.0q delta)'
                    : `Variance: ${data.reconciliation.delta_q}q`
                }
              />
            </div>
          )}

          <MetricStrip
            columns={5}
            items={[
              { label: 'Storage Utilization', value: `${k.storage_utilization_pct ?? 0}%` },
              { label: 'Transport Utilization', value: `${k.transport_utilization_pct ?? 0}%` },
              { label: 'Demand Fulfilment', value: `${k.buyer_demand_fulfilment_pct ?? 0}%` },
              {
                label: 'Farmer Net Paid (Actual)',
                value: `₹${Number(k.farmer_net_paid_inr ?? k.farmer_net_realization_inr ?? 0).toLocaleString()}`,
                sublabel: `Pending Receivables: ₹${Number(k.farmer_net_pending_inr ?? 0).toLocaleString()}`,
                tone: 'moss',
              },
              {
                label: 'Rescue Recovered',
                value: `₹${Number(k.confirmed_value_recovered_inr ?? 0).toLocaleString()}`,
                sublabel: `Committed Potential: ₹${Number(k.estimated_value_recovered_inr ?? 0).toLocaleString()}`,
                tone: 'ochre',
                provenance: 'MODELED_Q10',
              },
            ]}
          />
        </div>
      )}

      {/* Charts + Risk */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Crop Inventory Breakdown (Quintals)">
          {(data?.crop_breakdown ?? []).length === 0 ? (
            <EmptyState title="No ledger data for filters" description="Widen filters or log batches to inspect trends." />
          ) : (
            <div className="h-64 w-full">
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
        </Card>

        <Card title="Freshness Risk & Settlement Status">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded border border-moss bg-moss-tint/40 p-3">
              <div className="text-xs font-bold text-moss">GREEN (Safe)</div>
              <div className="text-2xl font-bold">{risk.GREEN ?? 0}</div>
            </div>
            <div className="rounded border border-ochre bg-ochre-tint/40 p-3">
              <div className="text-xs font-bold text-ochre">AMBER (Watch)</div>
              <div className="text-2xl font-bold">{risk.AMBER ?? 0}</div>
            </div>
            <div className="rounded border border-brick bg-brick-tint/40 p-3">
              <div className="text-xs font-bold text-brick">RED (Urgent)</div>
              <div className="text-2xl font-bold">{risk.RED ?? 0}</div>
            </div>
          </div>
          <div className="mt-4 text-xs text-ink-muted">
            <b>Settlements:</b>{' '}
            {Object.keys(data?.settlement_status ?? {}).length === 0
              ? 'None recorded yet'
              : Object.entries(data?.settlement_status ?? {})
                  .map(([st, cnt]) => `${st}: ${cnt}`)
                  .join(' • ')}
          </div>
          <div className="mt-2 space-y-1 text-xs text-ink-muted">
            <div>
              <b>Trip Completion Rate:</b>{' '}
              {k.delivery_completion_pct !== null && k.delivery_completion_pct !== undefined
                ? `${k.delivery_completion_pct}%`
                : 'No trips in scope'}{' '}
              • <b>Delivery On-Time (vs ETA SLA):</b>{' '}
              {k.delivery_on_time_pct !== null && k.delivery_on_time_pct !== undefined
                ? `${k.delivery_on_time_pct}% (${k.sla_tracked_trips ?? 0} SLA trips)`
                : 'No ETA SLA target set'}
            </div>
            <div>{data?.metric_provenance?.double_counting_guard}</div>
          </div>
        </Card>
      </div>

      {/* KPI Definitions, Formulas & Provenance Catalog (SZ-15) */}
      {(data?.kpi_catalog ?? []).length > 0 && (
        <section className="rounded-[18px] border border-border/80 bg-surface p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-base font-bold text-ink">
                KPI Definitions, Formulas &amp; Data Provenance ({(data?.kpi_catalog ?? []).length})
              </h2>
              <p className="text-xs text-ink-muted">
                Inspect exact SQLite/engine source tables, aggregation formulas, and missing-data rules.
              </p>
            </div>
            <Button variant="secondary" onClick={() => setShowCatalog((v) => !v)}>
              {showCatalog ? 'Hide Data Dictionary ▲' : 'Inspect Formulas & Sources ▼'}
            </Button>
          </div>
          {showCatalog && (
          <div className="mt-4 overflow-x-auto border-t border-border/60 pt-3">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-ink-muted">
                <tr>
                  <th className="py-2 pr-3">Metric</th>
                  <th className="py-2 pr-3">Classification</th>
                  <th className="py-2 pr-3">Formula &amp; Definition</th>
                  <th className="py-2 pr-3">Source &amp; Range</th>
                  <th className="py-2">Missing-Data Behaviour</th>
                </tr>
              </thead>
              <tbody>
                {(data?.kpi_catalog ?? []).map((item: Record<string, any>) => (
                  <tr key={item.key} className="border-b border-border/50 align-top">
                    <td className="py-2 pr-3 font-semibold text-ink">
                      {item.name}
                      <div className="font-mono text-[10px] text-ink-muted">Unit: {item.unit}</div>
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded-[6px] px-2 py-0.5 text-[10px] font-bold uppercase ${
                          item.classification === 'LIVE'
                            ? 'bg-moss-tint text-moss'
                            : item.classification === 'MODELED' || item.classification === 'SIMULATED'
                              ? 'bg-ochre-tint text-ochre'
                              : 'bg-soil-tint text-soil'
                        }`}
                      >
                        {item.classification}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-ink-muted">
                      <div className="text-ink">{item.definition}</div>
                      <div className="mt-0.5 font-mono text-[11px]">{item.formula}</div>
                    </td>
                    <td className="py-2 pr-3 text-ink-muted">
                      <div>{item.source}</div>
                      <div className="text-[11px]">{item.time_range}</div>
                    </td>
                    <td className="py-2 text-ink-muted">{item.missing_data_behaviour}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </section>
      )}

      {/* Drill-down Source Ledger Records */}
      <Card title={`Drill-Down Ledger Records (${(data?.drilldown_records ?? []).length})`}>
        {(data?.drilldown_records ?? []).length === 0 ? (
          <EmptyState title="No source records match filters" description="Adjust filters to inspect underlying inventory rows." />
        ) : (
          <div className="overflow-x-auto">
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
                    <td className="py-2 pr-3 font-mono font-bold">{r.lot_id}</td>
                    <td className="py-2 pr-3">{r.crop} ({r.grade})</td>
                    <td className="py-2 pr-3">{r.harvested_q} q</td>
                    <td className="py-2 pr-3 font-semibold text-moss">{r.available_q} q</td>
                    <td className="py-2 pr-3">{Number(r.reserved_q) + Number(r.allocated_q)} q</td>
                    <td className="py-2 pr-3">{r.sold_q} q</td>
                    <td className="py-2 pr-3 font-semibold text-moss">{r.rescued_q ?? 0} q</td>
                    <td className="py-2 pr-3">{r.location}</td>
                    <td className="py-2 font-mono">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};

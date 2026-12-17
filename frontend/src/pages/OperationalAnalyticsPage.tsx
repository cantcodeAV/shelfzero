import React, { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button, Card, EmptyState, PageHeader, SkeletonCard, StatusPill } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';

export const OperationalAnalyticsPage: React.FC = () => {
  const { tickCount } = useShelfZeroState();
  const [days, setDays] = useState<number>(30);
  const [crop, setCrop] = useState<string>('');
  const [location, setLocation] = useState<string>('');
  const [data, setData] = useState<Record<string, any> | null>(null);
  const [error, setError] = useState<string | null>(null);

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
          <div className="grid grid-cols-2 divide-y divide-border/70 rounded-[16px] border border-border/75 bg-surface shadow-xs lg:grid-cols-5 lg:divide-x lg:divide-y-0">
            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Harvested (Actual)</div>
              <div className="mt-1 font-heading text-2xl font-bold text-ink tabular-nums">{k.harvested_q ?? 0} q</div>
            </div>
            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Available Stock</div>
              <div className="mt-1 font-heading text-2xl font-bold text-moss tabular-nums">{k.available_q ?? 0} q</div>
            </div>
            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Reserved / Allocated</div>
              <div className="mt-1 font-heading text-2xl font-bold text-ochre tabular-nums">{k.reserved_and_allocated_q ?? 0} q</div>
            </div>
            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Sold / Rescued</div>
              <div className="mt-1 font-heading text-2xl font-bold text-ink tabular-nums">
                {k.sold_q ?? 0} q <span className="text-sm font-semibold text-moss">/ {k.quantity_rescued_q ?? 0} q</span>
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Spoilage / Avg Age</div>
              <div className="mt-1 font-heading text-2xl font-bold text-brick tabular-nums">
                {k.spoilage_q ?? 0} q <span className="text-sm font-semibold text-ink-muted">· {k.avg_lot_age_hours ?? 0}h</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 divide-y divide-border/70 rounded-[16px] border border-border/75 bg-surface shadow-xs lg:grid-cols-5 lg:divide-x lg:divide-y-0">
            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Storage Utilization</div>
              <div className="mt-1 font-heading text-xl font-bold text-ink tabular-nums">{k.storage_utilization_pct ?? 0}%</div>
            </div>
            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Transport Utilization</div>
              <div className="mt-1 font-heading text-xl font-bold text-ink tabular-nums">{k.transport_utilization_pct ?? 0}%</div>
            </div>
            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Demand Fulfilment</div>
              <div className="mt-1 font-heading text-xl font-bold text-ink tabular-nums">{k.buyer_demand_fulfilment_pct ?? 0}%</div>
            </div>
            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Farmer Net (Actual)</div>
              <div className="mt-1 font-heading text-xl font-bold text-moss tabular-nums">
                ₹{Number(k.farmer_net_realization_inr ?? 0).toLocaleString()}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Value Recovered (Est.)</div>
              <div className="mt-1 font-heading text-xl font-bold text-ochre tabular-nums">
                ₹{Number(k.estimated_value_recovered_inr ?? 0).toLocaleString()}
              </div>
            </div>
          </div>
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
                <BarChart data={data?.crop_breakdown ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--sz-border))" />
                  <XAxis dataKey="crop" stroke="rgb(var(--sz-ink-muted))" fontSize={12} />
                  <YAxis stroke="rgb(var(--sz-ink-muted))" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgb(var(--sz-surface))',
                      borderColor: 'rgb(var(--sz-border))',
                      color: 'rgb(var(--sz-ink))',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: 'rgb(var(--sz-ink))' }} />
                  <Bar dataKey="harvested_q" name="Harvested (q)" fill="rgb(var(--sz-moss))" />
                  <Bar dataKey="available_q" name="Available (q)" fill="rgb(var(--sz-ochre))" />
                  <Bar dataKey="sold_q" name="Sold (q)" fill="rgb(var(--sz-moss-dark))" />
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
          <div className="mt-2 text-xs text-ink-muted">
            <b>Delivery On-Time:</b> {k.delivery_on_time_pct ?? 0}% •{' '}
            {data?.metric_provenance?.double_counting_guard}
          </div>
        </Card>
      </div>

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
                  <th className="py-2 pr-3">Sold</th>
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

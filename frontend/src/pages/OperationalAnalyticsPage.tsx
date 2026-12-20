import React, { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button, Drawer, EmptyState, Icon, ModalCloseButton, PageHeader, SkeletonCard, StatusPill, Tabs } from '../components/ui';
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
      setError(e instanceof Error ? e.message : 'Could not load the reports. Try again.');
    }
  }, [days, crop, location]);

  useEffect(() => {
    void load();
  }, [load, tickCount]);

  const k = data?.kpis ?? {};
  const risk = data?.freshness_risk_distribution ?? {};

  return (
    <div className="sz-shell">
      <PageHeader
        action={
          <div className="flex flex-wrap items-center gap-2">
            {(data?.kpi_catalog ?? []).length > 0 && (
              <button
                type="button"
                onClick={() => setCatalogOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border bg-surface px-3.5 text-xs font-semibold text-ink-muted hover:border-moss hover:text-ink"
              >
                <Icon name="info" className="h-3.5 w-3.5" />
                <span>What the numbers mean ({(data?.kpi_catalog ?? []).length})</span>
              </button>
            )}
            <Button variant="secondary" onClick={() => void load()}>
              Refresh
            </Button>
          </div>
        }
      />

      {error && (
        <div className="rounded-md bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}

      {/* Compact Single-Row Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface px-4 py-3 shadow-xs ring-1 ring-inset ring-border/75">
        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          <select
            aria-label="Which days"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="min-h-[38px] rounded-sm border border-border bg-bg px-3 text-xs font-semibold text-ink"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last one year</option>
          </select>
          <select
            aria-label="Which crop"
            value={crop}
            onChange={(e) => setCrop(e.target.value)}
            className="min-h-[38px] rounded-sm border border-border bg-bg px-3 text-xs font-semibold text-ink"
          >
            <option value="">All crops</option>
            <option value="tomato">Tomato</option>
            <option value="onion">Onion</option>
            <option value="potato">Potato</option>
          </select>
          <input
            type="text"
            placeholder="Place (for example, Pune)"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="min-h-[38px] rounded-sm border border-border bg-bg px-3 text-xs text-ink"
          />
        </div>
        {data?.reconciliation && (
          <StatusPill
            status={data.reconciliation.is_reconciled ? 'GREEN' : 'RED'}
            label={
              data.reconciliation.is_reconciled
                ? 'All weights add up'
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
          <section className="divide-y divide-border/70 overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75">
            <div className="grid grid-cols-2 divide-x divide-y divide-border/70 sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
              <div className="px-5 py-4">
                <div className="text-xs font-semibold text-ink-muted">Harvested</div>
                <div className="mt-1 sz-num text-2xl font-extrabold text-ink">{k.harvested_q ?? 0} q</div>
              </div>
              <div className="px-5 py-4">
                <div className="text-xs font-semibold text-ink-muted">Left to sell</div>
                <div className="mt-1 sz-num text-2xl font-extrabold text-moss-dark">{k.available_q ?? 0} q</div>
              </div>
              <div className="px-5 py-4">
                <div className="text-xs font-semibold text-ink-muted">Kept for a buyer</div>
                <div className="mt-1 sz-num text-2xl font-extrabold text-ochre">{k.reserved_and_allocated_q ?? 0} q</div>
              </div>
              <div className="px-5 py-4">
                <div className="text-xs font-semibold text-ink-muted">On the road</div>
                <div className="mt-1 sz-num text-2xl font-extrabold text-ink">{k.dispatched_q ?? 0} q</div>
              </div>
              <div className="px-5 py-4">
                <div className="text-xs font-semibold text-ink-muted">Sold or saved</div>
                <div className="mt-1 sz-num text-2xl font-extrabold text-moss-dark">
                  {k.sold_q ?? 0} / {k.rescued_q ?? 0} q
                </div>
              </div>
              <div className="px-5 py-4">
                <div className="text-xs font-semibold text-ink-muted">Spoiled</div>
                <div className={`mt-1 sz-num text-2xl font-extrabold ${(k.spoilage_q ?? 0) > 0 ? 'text-brick' : 'text-ink'}`}>
                  {k.spoilage_q ?? 0} q
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-y divide-border/70 bg-bg/35 sm:grid-cols-5 sm:divide-y-0">
              <div className="px-5 py-3.5">
                <div className="text-xs font-semibold text-ink-muted">Paid to farmers</div>
                <div className="mt-0.5 sz-num text-lg font-extrabold text-moss-dark">
                  ₹{Number(k.farmer_net_paid_inr ?? k.farmer_net_realization_inr ?? 0).toLocaleString('en-IN')}
                </div>
                <div className="text-xs text-ink-muted">Still to pay ₹{Number(k.farmer_net_pending_inr ?? 0).toLocaleString('en-IN')}</div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-xs font-semibold text-ink-muted">Money saved by quick sale</div>
                <div className="mt-0.5 sz-num text-lg font-extrabold text-ochre">
                  ₹{Number(k.confirmed_value_recovered_inr ?? 0).toLocaleString('en-IN')}
                </div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-xs font-semibold text-ink-muted">Storage space used</div>
                <div className="mt-0.5 sz-num text-lg font-bold text-ink">{k.storage_utilization_pct ?? 0}%</div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-xs font-semibold text-ink-muted">Buyer requests met</div>
                <div className="mt-0.5 sz-num text-lg font-bold text-ink">{k.buyer_demand_fulfilment_pct ?? 0}%</div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-xs font-semibold text-ink-muted">How fresh the crops are</div>
                <div className="mt-0.5 sz-num text-sm font-bold">
                  <span className="text-moss-dark">{risk.GREEN ?? 0} safe</span> · <span className="text-ochre">{risk.AMBER ?? 0} soon</span> · <span className="text-brick">{risk.RED ?? 0} urgent</span>
                </div>
              </div>
            </div>
          </section>

          {/* TABBED CHART VS DRILLDOWN WORKBENCH */}
          <section className="overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3.5">
              <Tabs
                variant="segmented"
                ariaLabel="Chart or table"
                activeId={detailTab}
                onChange={(id) => setDetailTab(id as typeof detailTab)}
                items={[
                  { id: 'chart', label: 'Chart' },
                  { id: 'ledger', label: 'Table', badge: (data?.drilldown_records ?? []).length },
                ]}
              />
              <span className="text-xs text-ink-muted">
                Reached on time:{' '}
                <strong className="text-ink">
                  {k.delivery_on_time_pct !== null && k.delivery_on_time_pct !== undefined
                    ? `${k.delivery_on_time_pct}%`
                    : 'Not known'}
                </strong>
              </span>
            </div>

            {detailTab === 'chart' ? (
              <div className="p-6">
                {(data?.crop_breakdown ?? []).length === 0 ? (
                  <EmptyState title="Nothing to show" description="Choose more days or all crops." />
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
                        <Bar isAnimationActive={false} dataKey="harvested_q" name="Harvested" fill="rgb(var(--sz-moss))" radius={[4, 4, 0, 0]} />
                        <Bar isAnimationActive={false} dataKey="available_q" name="Left to sell" fill="rgb(var(--sz-marigold))" radius={[4, 4, 0, 0]} />
                        <Bar isAnimationActive={false} dataKey="reserved_allocated_q" name="Kept for a buyer" fill="rgb(var(--sz-soil))" radius={[4, 4, 0, 0]} />
                        <Bar isAnimationActive={false} dataKey="dispatched_q" name="On the road" fill="rgb(var(--sz-info))" radius={[4, 4, 0, 0]} />
                        <Bar isAnimationActive={false} dataKey="sold_q" name="Sold" fill="rgb(var(--sz-marigold-deep))" radius={[4, 4, 0, 0]} />
                        <Bar isAnimationActive={false} dataKey="rescued_q" name="Saved by quick sale" fill="rgb(var(--sz-sand))" radius={[4, 4, 0, 0]} />
                        <Bar isAnimationActive={false} dataKey="spoilage_q" name="Spoiled" fill="rgb(var(--sz-brick))" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto p-5">
                {(data?.drilldown_records ?? []).length === 0 ? (
                  <EmptyState title="Nothing to show" description="Choose more days or all crops." />
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border text-ink-muted">
                      <tr>
                        <th className="py-2 pr-3">Crop number</th>
                        <th className="py-2 pr-3">Crop and quality</th>
                        <th className="py-2 pr-3">Harvested</th>
                        <th className="py-2 pr-3">Left to sell</th>
                        <th className="py-2 pr-3">Kept</th>
                        <th className="py-2 pr-3">Sold</th>
                        <th className="py-2 pr-3">Saved</th>
                        <th className="py-2 pr-3">Place</th>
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

          <Drawer open={catalogOpen} onClose={() => setCatalogOpen(false)} title="What the numbers mean" maxWidthClass="max-w-2xl">
            <div className="flex h-full flex-col overflow-y-auto bg-surface p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <h2 className="font-heading text-lg font-bold text-ink">How each number is worked out</h2>
                <ModalCloseButton onClick={() => setCatalogOpen(false)} />
              </div>
              {data?.reconciliation && (
                <div className="mt-4 rounded-md bg-wash p-3.5 text-xs text-ink">
                  <strong>Every quintal is counted once:</strong> Harvested ({data.reconciliation.harvested_q}q) = left to sell ({data.reconciliation.available_q}q) + kept ({data.reconciliation.reserved_q}q) + given to a buyer ({data.reconciliation.allocated_q}q) + on the road ({data.reconciliation.dispatched_q}q) + sold ({data.reconciliation.sold_q}q) + saved ({data.reconciliation.rescued_q ?? 0}q) + spoiled ({data.reconciliation.spoilage_q}q). Sent back: {data.reconciliation.returned_q ?? 0}q.
                </div>
              )}
              <div className="mt-4 divide-y divide-border/70 text-xs">
                {(data?.kpi_catalog ?? []).map((item: Record<string, any>) => (
                  <div key={item.key} className="py-3">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-ink">{item.name} ({item.unit})</strong>
                      <span className="rounded bg-wash px-2 py-0.5 text-xs font-bold text-ink-muted">{item.classification}</span>
                    </div>
                    <div className="mt-0.5 text-ink-muted">{item.definition}</div>
                    <div className="mt-0.5 font-mono text-xs text-ink">{item.formula}</div>
                    <div className="mt-0.5 text-xs text-ink-muted">{item.source} · {item.missing_data_behaviour}</div>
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

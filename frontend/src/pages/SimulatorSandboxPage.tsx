import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Breadcrumbs, Button, EmptyState, ErrorState, Input, PageHeader, Select, StatusPill, Tabs } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';

const CRISIS_OPTIONS = [
  { id: 'compressor_fail', label: 'Cold Storage Compressor Failure' },
  { id: 'door_open', label: 'Storage Door Left Open' },
  { id: 'excessive_humidity', label: 'Excessive Humidity (>90% RH)' },
  { id: 'ethylene_exposure', label: 'Ethylene Contamination Exposure' },
  { id: 'highway_closure', label: 'Highway / NH-60 Closure (+7.5h)' },
  { id: 'vehicle_breakdown', label: 'Vehicle Breakdown Mid-Route' },
  { id: 'delayed_pickup', label: 'Delayed Farm-Gate Pickup' },
  { id: 'heavy_rainfall', label: 'Heavy Monsoon Rainfall' },
  { id: 'buyer_cancellation', label: 'Sudden Buyer Cancellation' },
];

export const SimulatorSandboxPage: React.FC = () => {
  const { lots, markets } = useShelfZeroState();
  const [tab, setTab] = useState<'whatif' | 'crisis'>('whatif');

  const [lotId, setLotId] = useState<string>('');
  const [holdDays, setHoldDays] = useState<number>(3);
  const [targetMarketId, setTargetMarketId] = useState<string>('');
  const [storageTier, setStorageTier] = useState<string>('');
  const [includeWeather, setIncludeWeather] = useState<boolean>(false);
  const [whatIfRes, setWhatIfRes] = useState<Record<string, any> | null>(null);

  const [scenario, setScenario] = useState<string>('compressor_fail');
  const [crisisRes, setCrisisRes] = useState<Record<string, any> | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoRanRef = useRef(false);

  useEffect(() => {
    if (!lotId && lots.length > 0) {
      setLotId(lots[0].lot_id);
    }
  }, [lotId, lots]);

  const runWhatIf = useCallback(
    async (overrideOpts?: { holdDays?: number; targetMarketId?: string; storageTier?: string; includeWeather?: boolean }) => {
      if (!lotId) return;
      setBusy(true);
      setError(null);
      try {
        const res = await shelfZeroApi.simulateWhatIf({
          lot_id: lotId,
          hold_days: overrideOpts?.holdDays ?? holdDays,
          target_market_id: (overrideOpts?.targetMarketId ?? targetMarketId) || undefined,
          storage_tier: (overrideOpts?.storageTier ?? storageTier) || undefined,
          include_weather_disruption: overrideOpts?.includeWeather ?? includeWeather,
        });
        setWhatIfRes(res);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to run What-If simulation');
      } finally {
        setBusy(false);
      }
    },
    [lotId, holdDays, targetMarketId, storageTier, includeWeather],
  );

  useEffect(() => {
    if (!autoRanRef.current && lotId) {
      autoRanRef.current = true;
      void runWhatIf();
    }
  }, [lotId, runWhatIf]);

  const runCrisisSandbox = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await shelfZeroApi.simulateCrisisSandbox({ scenario });
      setCrisisRes(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to run Crisis Sandbox');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sz-shell">
      <Breadcrumbs items={[{ label: 'Planning', to: '/' }, { label: 'What-If Simulator' }]} />
      <PageHeader
        eyebrow="Safe Sandbox · Real Data Untouched"
        title="Try What-If Options"
        subtitle="Test storing longer, choosing another market, or weather delays — real inventory never changes."
        action={
          <Tabs
            variant="segmented"
            ariaLabel="Simulation workbench modes"
            activeId={tab}
            onChange={(id) => setTab(id as typeof tab)}
            items={[
              { id: 'whatif', label: 'What-If Options (7)' },
              { id: 'crisis', label: 'Crisis Stress Test (9)' },
            ]}
          />
        }
      />

      {error && <ErrorState variant="inline" message={error} />}

      {tab === 'whatif' && (
        <section className="overflow-hidden rounded-[22px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
          <div className="flex flex-wrap items-end gap-3 border-b border-border/70 bg-bg/35 p-5">
            <Select
              label="Crop Batch"
              value={lotId}
              onChange={(e) => setLotId(e.target.value)}
              options={lots.map((l) => ({
                value: l.lot_id,
                label: `${l.lot_id} • ${l.crop} (${l.quantity_q}q)`,
              }))}
              wrapperClassName="min-w-[220px]"
            />
            <Input
              label="Hold Days"
              type="number"
              min={1}
              max={14}
              value={holdDays}
              onChange={(e) => setHoldDays(Number(e.target.value) || 3)}
              wrapperClassName="w-28"
            />
            <Select
              label="Target Mandi"
              value={targetMarketId}
              onChange={(e) => setTargetMarketId(e.target.value)}
              options={[
                { value: '', label: 'Batch default market' },
                ...markets.map((m) => ({ value: m.market_id, label: m.name })),
              ]}
              wrapperClassName="min-w-[175px]"
            />
            <Select
              label="Storage Option"
              value={storageTier}
              onChange={(e) => setStorageTier(e.target.value)}
              options={[
                { value: '', label: 'Crop-safe default' },
                { value: 'solar', label: 'Solar Cooling Hub' },
                { value: 'evaporative', label: 'Evaporative Store' },
                { value: 'zecc', label: 'ZECC Clay Vault' },
                { value: 'cold', label: 'Cold Room (4C)' },
              ]}
              wrapperClassName="min-w-[170px]"
            />
            <label className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-[10px] border border-border bg-surface px-3 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={includeWeather}
                onChange={(e) => setIncludeWeather(e.target.checked)}
              />
              <span>Weather Delay</span>
            </label>
            <Button variant="primary" onClick={() => void runWhatIf()} disabled={busy || !lotId}>
              {busy ? 'Running...' : 'Compare'}
            </Button>
            <Button
              variant="secondary"
              disabled={busy || !lotId}
              onClick={() => {
                setHoldDays(3);
                setTargetMarketId('');
                setStorageTier('');
                setIncludeWeather(false);
                void runWhatIf({ holdDays: 3, targetMarketId: '', storageTier: '', includeWeather: false });
              }}
            >
              Reset
            </Button>
          </div>

          {!whatIfRes ? (
            <div className="p-6">
              <EmptyState title="Select a batch and click Compare" description="Tests sell today, store longer, alternative mandis, pooled trucks, and weather risk." />
            </div>
          ) : (
            <div>
              {whatIfRes.baseline_summary && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-wash/75 px-6 py-3 text-xs">
                  <span className="font-semibold text-ink-muted">
                    Baseline Sell Now: <strong className="sz-num text-ink">₹{Number(whatIfRes.baseline_summary.baseline_net_inr).toLocaleString('en-IN')}</strong> · Freshness Left:{' '}
                    <strong className="sz-num text-ink">{whatIfRes.current_rsl_hours}h</strong>
                  </span>
                  <span className="text-[11px] text-ink-muted">Modeled comparison only</span>
                </div>
              )}

              <div className="divide-y divide-border/70">
                {(whatIfRes.scenarios ?? []).map((sc: Record<string, any>) => {
                  const isRec = sc.scenario_id === whatIfRes.recommended_scenario_id;
                  return (
                    <div
                      key={sc.scenario_id}
                      className={`flex flex-col gap-3 px-6 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                        isRec ? 'bg-moss-tint/40' : !sc.feasible ? 'opacity-65' : 'hover:bg-bg/45'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-heading text-sm font-bold text-ink">{sc.title}</span>
                          {isRec && <StatusPill status="GREEN" label="Best Modeled" />}
                          {!sc.feasible && <StatusPill status="RED" label="Not Safe" />}
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {sc.trade_offs} {sc.infeasibility_reason && <span className="font-bold text-brick">· {sc.infeasibility_reason}</span>}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 sz-num text-[11px] text-ink-muted">
                          <span>Costs: ₹{Number((sc.storage_cost_inr || 0) + (sc.transport_cost_inr || 0) + (sc.handling_cost_inr || 0)).toLocaleString('en-IN')}</span>
                          <span>Loss: {sc.deterioration_pct}%</span>
                          <span>Fresh Left: {sc.projected_rsl_hours}h</span>
                          <span>Range: ₹{Number(sc.uncertainty_band_inr?.low ?? 0).toLocaleString('en-IN')}–₹{Number(sc.uncertainty_band_inr?.high ?? 0).toLocaleString('en-IN')}</span>
                        </div>
                      </div>

                      <div className="text-right tabular-nums">
                        <div className="sz-num text-lg font-extrabold text-moss-dark">
                          ₹{Number(sc.net_realization_inr).toLocaleString('en-IN')}
                        </div>
                        {sc.delta_vs_sell_now_inr !== undefined && sc.scenario_id !== 'SELL_NOW' && (
                          <div className={`sz-num text-xs font-bold ${sc.delta_vs_sell_now_inr >= 0 ? 'text-moss' : 'text-brick'}`}>
                            {sc.delta_vs_sell_now_inr >= 0 ? '+' : ''}₹{Number(sc.delta_vs_sell_now_inr).toLocaleString('en-IN')} vs today
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === 'crisis' && (
        <section className="overflow-hidden rounded-[22px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
          <div className="flex flex-wrap items-end gap-3 border-b border-border/70 bg-bg/35 p-5">
            <Select
              label="Disruption Scenario"
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
              options={CRISIS_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
              wrapperClassName="min-w-[260px]"
            />
            <Button variant="primary" onClick={() => void runCrisisSandbox()} disabled={busy}>
              {busy ? 'Simulating...' : 'Run Stress Test'}
            </Button>
          </div>

          {!crisisRes ? (
            <div className="p-6">
              <EmptyState title="Choose a disruption to stress test" description="Predicts affected batches, delays, and salvage recovery safely in memory." />
            </div>
          ) : (
            <div>
              <div className="grid grid-cols-2 divide-x divide-y divide-border/70 border-b border-border/70 sm:grid-cols-4 sm:divide-y-0">
                <div className="px-5 py-4">
                  <div className="text-[11px] font-semibold uppercase text-ink-muted">Affected Batches</div>
                  <div className="sz-num text-2xl font-extrabold text-ink">{crisisRes.affected_lots_count}</div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-[11px] font-semibold uppercase text-ink-muted">Capacity Impact</div>
                  <div className="sz-num text-2xl font-extrabold text-ink">{crisisRes.capacity_impact_q} q</div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-[11px] font-semibold uppercase text-ink-muted">Delay Added</div>
                  <div className="sz-num text-2xl font-extrabold text-ochre">+{crisisRes.delivery_delay_hours} h</div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-[11px] font-semibold uppercase text-ink-muted">Est. Recovery</div>
                  <div className="sz-num text-2xl font-extrabold text-moss-dark">₹{Number(crisisRes.expected_recovery_inr).toLocaleString('en-IN')}</div>
                </div>
              </div>

              <div className="border-b border-border/60 px-6 py-4">
                <p className="text-sm font-bold text-ink">{crisisRes.predicted_consequences}</p>
                <p className="mt-1 text-xs text-ink-muted">{crisisRes.uncertainty_note}</p>
              </div>

              <div className="divide-y divide-border/70">
                {(crisisRes.affected_lots ?? []).map((a: Record<string, any>) => (
                  <div key={a.lot_id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-xs">
                    <span>
                      <b className="font-mono text-ink">{a.lot_id}</b> ({a.crop}, {a.quantity_q} q) — {a.consequence}
                    </span>
                    <span className="sz-num">
                      Freshness: {a.baseline_rsl_hours}h → <b>{a.simulated_rsl_hours}h</b> ({a.simulated_risk})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

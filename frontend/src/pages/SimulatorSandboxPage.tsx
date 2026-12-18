import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Card, EmptyState, ErrorState, Input, PageHeader, Select, StatusPill, Tabs } from '../components/ui';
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
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        title="What-If & Crisis Simulation Sandbox"
        subtitle="Test non-mutating post-harvest decisions and disruption stress scenarios safely without touching real inventory or bookings."
      />

      <div className="rounded-[12px] border border-ochre/70 bg-ochre-tint/45 px-4 py-3 text-xs font-bold text-ink">
        HYPOTHETICAL SANDBOX ONLY: Simulations run against isolated in-memory copies and NEVER modify real lots, reservations, bookings, or settlements.
      </div>

      {error && <ErrorState variant="inline" message={error} />}

      <Tabs
        variant="segmented"
        ariaLabel="Simulation workbench modes"
        activeId={tab}
        onChange={(id) => setTab(id as typeof tab)}
        items={[
          { id: 'whatif', label: 'What-If Decision Simulator (7 Scenarios)' },
          { id: 'crisis', label: 'Crisis & Disruption Sandbox (9 Scenarios)' },
        ]}
      />

      {tab === 'whatif' && (
        <Card title="Compare Post-Harvest Scenarios">
          <div className="flex flex-wrap items-end gap-3">
            <Select
              label="Target Lot"
              value={lotId}
              onChange={(e) => setLotId(e.target.value)}
              options={lots.map((l) => ({
                value: l.lot_id,
                label: `${l.lot_id} • ${l.crop} (${l.quantity_q}q)`,
              }))}
              wrapperClassName="min-w-[240px]"
            />
            <Input
              label="Hold Days (if storing)"
              type="number"
              min={1}
              max={14}
              value={holdDays}
              onChange={(e) => setHoldDays(Number(e.target.value) || 3)}
              wrapperClassName="w-32"
            />
            <Select
              label="Target Market"
              value={targetMarketId}
              onChange={(e) => setTargetMarketId(e.target.value)}
              options={[
                { value: '', label: 'Lot default destination' },
                ...markets.map((m) => ({ value: m.market_id, label: m.name })),
              ]}
              wrapperClassName="min-w-[180px]"
            />
            <Select
              label="Storage Tier"
              value={storageTier}
              onChange={(e) => setStorageTier(e.target.value)}
              options={[
                { value: '', label: 'Crop-recommended tier' },
                { value: 'solar', label: 'Solar Cooling Hub' },
                { value: 'evaporative', label: 'Evaporative Fan-Pad' },
                { value: 'zecc', label: 'ZECC Clay Store' },
                { value: 'cold', label: 'Cold Room (4C)' },
              ]}
              wrapperClassName="min-w-[180px]"
            />
            <label className="flex min-h-[40px] items-center gap-2 rounded-[10px] border border-border bg-bg px-3 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={includeWeather}
                onChange={(e) => setIncludeWeather(e.target.checked)}
              />
              <span>Stress Weather Delay</span>
            </label>
            <Button onClick={() => void runWhatIf()} disabled={busy || !lotId}>
              {busy ? 'Simulating...' : 'Run Hypothetical Comparison'}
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
              Reset Baseline
            </Button>
          </div>

          {!whatIfRes ? (
            <div className="mt-4">
              <EmptyState title="Select a lot and run comparison" description="Compares sell now, store N days, alternative mandi, pooled vs direct transport, processor, and weather disruption." />
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-ink-muted">
                <span>{whatIfRes.hypothetical_notice}</span>
                {whatIfRes.baseline_summary && (
                  <span className="rounded-full border border-border bg-bg px-3 py-1 text-ink">
                    Baseline (Sell Now): ₹{Number(whatIfRes.baseline_summary.baseline_net_inr).toLocaleString('en-IN')} · Est. RSL {whatIfRes.current_rsl_hours}h
                  </span>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {(whatIfRes.scenarios ?? []).map((sc: Record<string, any>) => (
                  <div
                    key={sc.scenario_id}
                    className={`rounded-[14px] border p-4 ${
                      sc.scenario_id === whatIfRes.recommended_scenario_id
                        ? 'border-moss bg-moss-tint/30'
                        : 'border-border/80 bg-bg/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-ink">{sc.title}</div>
                        <div className="mt-0.5 text-[11px] font-semibold text-ink-muted">
                          {sc.simulation_mode}
                        </div>
                      </div>
                      <StatusPill
                        status={!sc.feasible ? 'RED' : sc.scenario_id === whatIfRes.recommended_scenario_id ? 'GREEN' : 'AMBER'}
                        label={!sc.feasible ? 'Not Safe' : `₹${Number(sc.net_realization_inr).toLocaleString()} Net`}
                      />
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                      <div>Rev: <b>₹{sc.revenue_inr}</b></div>
                      <div>Storage: <b>₹{sc.storage_cost_inr}</b></div>
                      <div>Freight: <b>₹{sc.transport_cost_inr}</b></div>
                      <div>Handling: <b>₹{sc.handling_cost_inr}</b></div>
                      <div>Loss Est: <b>{sc.deterioration_pct}%</b></div>
                      <div>RSL Left: <b>{sc.projected_rsl_hours}h</b></div>
                    </div>
                    <p className="mt-2 text-xs text-ink-muted">
                      Range: ₹{sc.uncertainty_band_inr?.low}–₹{sc.uncertainty_band_inr?.high}
                      {sc.delta_vs_sell_now_inr !== undefined && sc.scenario_id !== 'SELL_NOW'
                        ? ` · Δ vs Sell Now: ${sc.delta_vs_sell_now_inr >= 0 ? '+' : ''}₹${Number(sc.delta_vs_sell_now_inr).toLocaleString('en-IN')}`
                        : ''}
                      . {sc.trade_offs}
                    </p>
                    {sc.changed_assumptions && sc.scenario_id !== 'SELL_NOW' && (
                      <div className="mt-1 text-[11px] text-ink-muted">
                        Assumptions: {sc.assumptions?.temp_c}°C ({sc.changed_assumptions.temp_delta_c >= 0 ? '+' : ''}{sc.changed_assumptions.temp_delta_c}°C) · Hold {sc.assumptions?.hold_hours}h ({sc.changed_assumptions.hold_delta_h >= 0 ? '+' : ''}{sc.changed_assumptions.hold_delta_h}h)
                      </div>
                    )}
                    {sc.infeasibility_reason && (
                      <p className="mt-1 text-xs font-bold text-brick">{sc.infeasibility_reason}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {tab === 'crisis' && (
        <Card title="Disruption Stress Test (Non-Mutating Sandbox)">
          <div className="flex flex-wrap items-end gap-3">
            <Select
              label="Disruption Scenario"
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
              options={CRISIS_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
              wrapperClassName="min-w-[260px]"
            />
            <Button onClick={() => void runCrisisSandbox()} disabled={busy}>
              {busy ? 'Simulating...' : 'Run Sandbox Stress Test'}
            </Button>
          </div>

          {!crisisRes ? (
            <div className="mt-4">
              <EmptyState title="Choose a disruption to stress test" description="Predicts affected lots, delivery delays, capacity impacts, and recovery alternatives safely." />
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded border border-border bg-bg p-3">
                  <div className="text-xs text-ink-muted">Affected Lots</div>
                  <div className="text-xl font-bold text-ink">{crisisRes.affected_lots_count}</div>
                </div>
                <div className="rounded border border-border bg-bg p-3">
                  <div className="text-xs text-ink-muted">Capacity Impact</div>
                  <div className="text-xl font-bold text-ink">{crisisRes.capacity_impact_q} q</div>
                </div>
                <div className="rounded border border-border bg-bg p-3">
                  <div className="text-xs text-ink-muted">Delivery Delay</div>
                  <div className="text-xl font-bold text-ochre">+{crisisRes.delivery_delay_hours} h</div>
                </div>
                <div className="rounded border border-border bg-bg p-3">
                  <div className="text-xs text-ink-muted">Expected Recovery (Est.)</div>
                  <div className="text-xl font-bold text-moss">₹{Number(crisisRes.expected_recovery_inr).toLocaleString()}</div>
                </div>
              </div>
              <p className="text-sm font-semibold text-ink">{crisisRes.predicted_consequences}</p>
              <div className="text-xs text-ink-muted">{crisisRes.uncertainty_note}</div>
              <div className="space-y-2">
                {(crisisRes.affected_lots ?? []).map((a: Record<string, any>) => (
                  <div key={a.lot_id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-bg p-2.5 text-xs">
                    <span>
                      <b className="font-mono">{a.lot_id}</b> ({a.crop}, {a.quantity_q}q) — {a.consequence}
                    </span>
                    <span>
                      RSL: {a.baseline_rsl_hours}h → <b>{a.simulated_rsl_hours}h</b> ({a.simulated_risk})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
};

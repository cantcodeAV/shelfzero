import React, { useEffect, useState } from 'react';
import { Button, Card, EmptyState, PageHeader, StatusPill } from '../components/ui';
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
  const { lots } = useShelfZeroState();
  const [tab, setTab] = useState<'whatif' | 'crisis'>('whatif');

  const [lotId, setLotId] = useState<string>('');
  const [holdDays, setHoldDays] = useState<number>(3);
  const [whatIfRes, setWhatIfRes] = useState<Record<string, any> | null>(null);

  const [scenario, setScenario] = useState<string>('compressor_fail');
  const [crisisRes, setCrisisRes] = useState<Record<string, any> | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!lotId && lots.length > 0) {
      setLotId(lots[0].lot_id);
    }
  }, [lotId, lots]);

  const runWhatIf = async () => {
    if (!lotId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await shelfZeroApi.simulateWhatIf({ lot_id: lotId, hold_days: holdDays });
      setWhatIfRes(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to run What-If simulation');
    } finally {
      setBusy(false);
    }
  };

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

      {error && (
        <div className="rounded-sm border border-brick bg-brick-tint p-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('whatif')}
          className={`rounded-full px-4 py-2 text-sm font-bold ${
            tab === 'whatif' ? 'bg-moss text-surface' : 'border border-border bg-surface text-ink'
          }`}
        >
          What-If Decision Simulator (7 Scenarios)
        </button>
        <button
          type="button"
          onClick={() => setTab('crisis')}
          className={`rounded-full px-4 py-2 text-sm font-bold ${
            tab === 'crisis' ? 'bg-moss text-surface' : 'border border-border bg-surface text-ink'
          }`}
        >
          Crisis & Disruption Sandbox (9 Scenarios)
        </button>
      </div>

      {tab === 'whatif' && (
        <Card title="Compare Post-Harvest Scenarios">
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="text-xs font-bold text-ink-muted">Target Lot</span>
              <select
                value={lotId}
                onChange={(e) => setLotId(e.target.value)}
                className="mt-1 block min-h-[40px] rounded border border-border bg-bg px-3 text-sm font-semibold text-ink"
              >
                {lots.map((l) => (
                  <option key={l.lot_id} value={l.lot_id}>
                    {l.lot_id} • {l.crop} ({l.quantity_q}q)
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-bold text-ink-muted">Hold Days (if storing)</span>
              <input
                type="number"
                min={1}
                max={14}
                value={holdDays}
                onChange={(e) => setHoldDays(Number(e.target.value) || 3)}
                className="mt-1 block min-h-[40px] w-24 rounded border border-border bg-bg px-3 text-sm font-semibold text-ink"
              />
            </label>
            <Button onClick={() => void runWhatIf()} disabled={busy || !lotId}>
              {busy ? 'Simulating...' : 'Run Hypothetical Comparison'}
            </Button>
          </div>

          {!whatIfRes ? (
            <div className="mt-4">
              <EmptyState title="Select a lot and run comparison" description="Compares sell now, store N days, alternative mandi, pooled vs direct transport, processor, and weather disruption." />
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              <div className="text-xs font-semibold text-ink-muted">
                {whatIfRes.hypothetical_notice}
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
                      Range: ₹{sc.uncertainty_band_inr?.low}–₹{sc.uncertainty_band_inr?.high}. {sc.trade_offs}
                    </p>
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
            <label className="block min-w-[260px]">
              <span className="text-xs font-bold text-ink-muted">Disruption Scenario</span>
              <select
                value={scenario}
                onChange={(e) => setScenario(e.target.value)}
                className="mt-1 block min-h-[40px] w-full rounded border border-border bg-bg px-3 text-sm font-semibold text-ink"
              >
                {CRISIS_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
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

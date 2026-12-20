import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MostLikelyCard } from '../components/guide/MostLikelyCard';
import { Button, EmptyState, ErrorState, Input, PageHeader, Select, StatusPill, Tabs } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { useWords } from '../lib/words';
import { shelfZeroApi } from '../services/api';

const CRISIS_OPTIONS = [
  { id: 'compressor_fail', label: 'The cold room stops working' },
  { id: 'door_open', label: 'The cold room door stays open' },
  { id: 'excessive_humidity', label: 'The air gets too damp' },
  { id: 'ethylene_exposure', label: 'Ripe fruit is kept next to the crop' },
  { id: 'highway_closure', label: 'The highway is closed' },
  { id: 'vehicle_breakdown', label: 'The truck breaks down' },
  { id: 'delayed_pickup', label: 'The truck comes late to the farm' },
  { id: 'heavy_rainfall', label: 'Heavy rain' },
  { id: 'buyer_cancellation', label: 'The buyer cancels' },
];

export const SimulatorSandboxPage: React.FC = () => {
  const { lots, markets } = useShelfZeroState();
  const { money, num, weight, cropWeight } = useWords();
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
        setError(e instanceof Error ? e.message : 'Could not compare. Try again.');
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
      setError(e instanceof Error ? e.message : 'Could not test this. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sz-shell">
      <PageHeader
        action={
          <Tabs
            variant="segmented"
            ariaLabel="Choose what to try"
            activeId={tab}
            onChange={(id) => setTab(id as typeof tab)}
            items={[
              { id: 'whatif', label: 'Compare my choices' },
              { id: 'crisis', label: 'If something goes wrong' },
            ]}
          />
        }
      />

      <MostLikelyCard />

      {error && <ErrorState variant="inline" message={error} />}

      {tab === 'whatif' && (
        <section className="overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75">
          <div className="flex flex-wrap items-end gap-3 border-b border-border/70 bg-bg/35 p-5">
            <Select
              label="Crop"
              value={lotId}
              onChange={(e) => setLotId(e.target.value)}
              options={lots.map((l) => ({
                value: l.lot_id,
                label: `${cropWeight(l.crop, l.quantity_q)}, ${l.farmer_name}`,
              }))}
              wrapperClassName="min-w-[220px]"
            />
            <Input
              label="Wait how many days"
              type="number"
              min={1}
              max={14}
              value={holdDays}
              onChange={(e) => setHoldDays(Number(e.target.value) || 3)}
              wrapperClassName="w-28"
            />
            <Select
              label="Mandi"
              value={targetMarketId}
              onChange={(e) => setTargetMarketId(e.target.value)}
              options={[
                { value: '', label: 'The usual mandi' },
                ...markets.map((m) => ({ value: m.market_id, label: m.name })),
              ]}
              wrapperClassName="min-w-[175px]"
            />
            <Select
              label="Where to keep it"
              value={storageTier}
              onChange={(e) => setStorageTier(e.target.value)}
              options={[
                { value: '', label: 'Best for this crop' },
                { value: 'solar', label: 'Solar cool room' },
                { value: 'evaporative', label: 'Water-cooled room' },
                { value: 'zecc', label: 'Brick cool room' },
                { value: 'cold', label: 'Cold storage' },
              ]}
              wrapperClassName="min-w-[170px]"
            />
            <label className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-sm border border-border bg-surface px-3 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={includeWeather}
                onChange={(e) => setIncludeWeather(e.target.checked)}
              />
              <span>Add bad weather</span>
            </label>
            <Button variant="primary" onClick={() => void runWhatIf()} disabled={busy || !lotId}>
              {busy ? 'Working it out...' : 'Compare'}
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
              Start again
            </Button>
          </div>

          {!whatIfRes ? (
            <div className="p-6">
              <EmptyState title="Choose a crop and press Compare" description="See what you get if you sell today, wait, go to another mandi or share a truck." />
            </div>
          ) : (
            <div>
              {whatIfRes.baseline_summary && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-wash/75 px-6 py-3 text-xs">
                  <span className="font-semibold text-ink-muted">
                    If you sell today: <strong className="sz-num text-ink">{money(Number(whatIfRes.baseline_summary.baseline_net_inr))}</strong> · Stays fresh for (hours):{' '}
                    <strong className="sz-num text-ink">{whatIfRes.current_rsl_hours}</strong>
                  </span>
                  <span className="text-xs text-ink-muted">Only an estimate</span>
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
                          {isRec && <StatusPill status="GREEN" label="Best for you" />}
                          {!sc.feasible && <StatusPill status="RED" label="Not possible" />}
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {sc.trade_offs} {sc.infeasibility_reason && <span className="font-bold text-brick">· {sc.infeasibility_reason}</span>}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 sz-num text-xs text-ink-muted">
                          <span>Costs: {money((sc.storage_cost_inr || 0) + (sc.transport_cost_inr || 0) + (sc.handling_cost_inr || 0))}</span>
                          <span>Spoils: {sc.deterioration_pct}%</span>
                          <span>Then fresh for (hours): {sc.projected_rsl_hours}</span>
                          <span>Between: {money(sc.uncertainty_band_inr?.low ?? 0)} – {money(sc.uncertainty_band_inr?.high ?? 0)}</span>
                        </div>
                      </div>

                      <div className="text-right tabular-nums">
                        <div className="sz-num text-lg font-extrabold text-moss-dark">
                          {money(Number(sc.net_realization_inr))}
                        </div>
                        {sc.delta_vs_sell_now_inr !== undefined && sc.scenario_id !== 'SELL_NOW' && (
                          <div className={`sz-num text-xs font-bold ${sc.delta_vs_sell_now_inr >= 0 ? 'text-moss' : 'text-brick'}`}>
                            {sc.delta_vs_sell_now_inr >= 0 ? '+' : ''}{money(Number(sc.delta_vs_sell_now_inr))} <span>compared to today</span>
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
        <section className="overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75">
          <div className="flex flex-wrap items-end gap-3 border-b border-border/70 bg-bg/35 p-5">
            <Select
              label="What goes wrong?"
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
              options={CRISIS_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
              wrapperClassName="min-w-[260px]"
            />
            <Button variant="primary" onClick={() => void runCrisisSandbox()} disabled={busy}>
              {busy ? 'Working it out...' : 'Show me'}
            </Button>
          </div>

          {!crisisRes ? (
            <div className="p-6">
              <EmptyState title="Choose a problem" description="See which crops it would hurt and how much money can be saved. Nothing changes for real." />
            </div>
          ) : (
            <div>
              <div className="grid grid-cols-2 divide-x divide-y divide-border/70 border-b border-border/70 sm:grid-cols-4 sm:divide-y-0">
                <div className="px-5 py-4">
                  <div className="text-xs font-semibold text-ink-muted">Crops hurt</div>
                  <div className="sz-num text-2xl font-extrabold text-ink">{crisisRes.affected_lots_count}</div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-xs font-semibold text-ink-muted">Weight hurt</div>
                  <div className="sz-num text-2xl font-extrabold text-ink">{weight(Number(crisisRes.capacity_impact_q))}</div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-xs font-semibold text-ink-muted">Extra hours</div>
                  <div className="sz-num text-2xl font-extrabold text-ochre">+{num(crisisRes.delivery_delay_hours)}</div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-xs font-semibold text-ink-muted">Money that can be saved</div>
                  <div className="sz-num text-2xl font-extrabold text-moss-dark">{money(Number(crisisRes.expected_recovery_inr))}</div>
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
                      <b className="text-ink">{cropWeight(a.crop, a.quantity_q)}</b> ({a.lot_id}). <span>{a.consequence}</span>
                    </span>
                    <span className="sz-num">
                      Hours fresh: {a.baseline_rsl_hours} → <b>{a.simulated_rsl_hours}</b>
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

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Layers,
  Package,
  ShieldCheck,
  Sparkles,
  Truck,
} from 'lucide-react';
import { useDispatchPooling, useLotDecisions, useShelfZeroState } from '../hooks';

export const DispatchPage: React.FC = () => {
  const { lots } = useShelfZeroState();
  const [selectedLotId, setSelectedLotId] = useState<string>('LOT-NSK-101');
  const [holdDays, setHoldDays] = useState<number>(3);
  const [lambdaRisk, setLambdaRisk] = useState<number>(0.35);

  const { report, loading: decisionLoading } = useLotDecisions(
    selectedLotId,
    holdDays,
    lambdaRisk,
  );

  const {
    comparison,
    pooledView,
    setPooledView,
    loading: poolLoading,
    previewPooling,
    commitPooling,
  } = useDispatchPooling(true);

  const candidateLots = lots.filter(
    (l) => l.status === 'READY_FOR_DISPATCH' || l.status === 'HARVESTED' || l.lot_id.startsWith('LOT-NSK-20'),
  );
  const [checkedIds, setCheckedIds] = useState<string[]>(['LOT-NSK-201', 'LOT-NSK-202', 'LOT-NSK-203']);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState<number>(0);

  // Sync checkedIds only when the set of READY_FOR_DISPATCH lot IDs actually changes (not on 2s ticks)
  const readyIdsSignature = lots
    .filter((l) => l.status === 'READY_FOR_DISPATCH')
    .map((l) => l.lot_id)
    .sort()
    .join(',');

  useEffect(() => {
    if (readyIdsSignature) {
      setCheckedIds(readyIdsSignature.split(','));
    }
  }, [readyIdsSignature]);

  useEffect(() => {
    setSelectedRouteIdx(0);
  }, [comparison?.routes?.length]);

  const toggleLotCheck = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const routes = comparison?.routes ?? [];
  const primaryRoute = routes[selectedRouteIdx] ?? routes[0];

  return (
    <div className="space-y-6 p-4">
      {/* SECTION 1: 6-TIER STORAGE ADVISOR & SELL / STORE / PROCESS RANKER */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-emerald-400" />
              <h1 className="text-base font-extrabold text-white">
                6-Tier Storage Advisor &amp; Risk-Adjusted Sell / Store / Process Engine
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Cheapest-feasible biological preservation tier + quantile Option Score = Median − λ·(Median − P10)
            </p>
          </div>

          {/* Interactive Controls */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 font-semibold text-slate-300">
              <span>Lot:</span>
              <select
                value={selectedLotId}
                onChange={(e) => setSelectedLotId(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
              >
                {lots.map((l) => (
                  <option key={l.lot_id} value={l.lot_id}>
                    {l.lot_id} ({l.crop}, {l.quantity_q}q, RSL {l.rsl_hours.toFixed(0)}h)
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 font-semibold text-slate-300">
              <span>Hold Window:</span>
              <select
                value={holdDays}
                onChange={(e) => setHoldDays(Number(e.target.value))}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
              >
                {[1, 2, 3, 4, 5].map((d) => (
                  <option key={d} value={d}>
                    {d} {d === 1 ? 'Day' : 'Days'} ({d * 24}h)
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 font-semibold text-slate-300">
              <span>Risk λ ({lambdaRisk.toFixed(2)}):</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={lambdaRisk}
                onChange={(e) => setLambdaRisk(Number(e.target.value))}
                className="w-20 accent-emerald-500"
              />
            </label>
          </div>
        </div>

        {/* 2-Column Split: 6-Tier Comparison Table (Left) + Sell/Store/Process Ranked Cards (Right) */}
        <div className="mt-4 grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Left 7 cols: 6-Tier Storage Advisor Table */}
          <div className="xl:col-span-7">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                6 Indian Storage Tiers — Feasibility &amp; Savings vs. Ambient
              </span>
              {decisionLoading && <span className="text-xs text-emerald-400">Simulating Q10...</span>}
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-900/70 text-[10px] font-bold uppercase text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">Storage Tier</th>
                    <th className="px-2.5 py-2.5">Tariff</th>
                    <th className="px-2.5 py-2.5">Temp / RH</th>
                    <th className="px-2.5 py-2.5">AF</th>
                    <th className="px-2.5 py-2.5">End RSL</th>
                    <th className="px-2.5 py-2.5">vs Ambient</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {(report?.storage_tiers ?? []).map((t) => (
                    <tr
                      key={t.tier_id}
                      className={
                        t.recommended
                          ? 'bg-emerald-500/10 font-medium text-white'
                          : t.feasible
                          ? 'text-slate-200'
                          : 'text-slate-500'
                      }
                    >
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5 font-bold">
                          <span>{t.name}</span>
                          {t.recommended && (
                            <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950">
                              CHEAPEST FEASIBLE
                            </span>
                          )}
                        </div>
                        {t.warnings.length > 0 && (
                          <div className="mt-0.5 flex items-center gap-1 text-[10px] text-amber-400">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span>{t.warnings[0]}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 font-mono">
                        {t.billing_mode === 'per_km'
                          ? `₹${t.cost_inr_per_km}/km`
                          : `₹${t.cost_inr_per_q_day}/q/d`}
                      </td>
                      <td className="px-2.5 py-2.5 font-mono">
                        {t.projected_temp_c}°C / {t.projected_rh_pct}%
                      </td>
                      <td className="px-2.5 py-2.5 font-mono">{t.acceleration_factor.toFixed(2)}×</td>
                      <td className="px-2.5 py-2.5 font-mono font-bold">
                        {t.rsl_end_hours.toFixed(1)}h
                      </td>
                      <td className="px-2.5 py-2.5 font-mono">
                        <span
                          className={
                            t.savings_vs_ambient_inr_per_q > 0 ? 'text-emerald-400 font-bold' : 'text-slate-400'
                          }
                        >
                          {t.savings_vs_ambient_inr_per_q >= 0 ? '+' : ''}₹
                          {t.savings_vs_ambient_inr_per_q.toFixed(0)}/q
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {t.recommended ? (
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-400">
                            <Award className="h-3.5 w-3.5" /> Winner
                          </span>
                        ) : t.feasible ? (
                          <span className="text-sky-300">Feasible</span>
                        ) : (
                          <span className="text-rose-400/80">Infeasible</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right 5 cols: Ranked Sell / Store / Process Decision Cards */}
          <div className="xl:col-span-5">
            <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              Ranked Action Recommendations (P10–P90 Rupee Bands)
            </div>
            <div className="max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
              {(report?.options ?? []).map((opt) => (
                <div
                  key={opt.option_id}
                  className={`rounded-xl border p-3.5 transition ${
                    opt.blocked
                      ? 'border-slate-800 bg-slate-950/40 opacity-55'
                      : opt.recommended
                      ? 'border-emerald-500/60 bg-emerald-950/25 ring-1 ring-emerald-500/30'
                      : 'border-slate-800 bg-slate-950/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-white">{opt.label}</span>
                    {opt.recommended ? (
                      <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                        RECOMMENDED
                      </span>
                    ) : opt.blocked ? (
                      <span className="rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                        HARD-BLOCKED (RSL≤0)
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-slate-400">
                        Score ₹{opt.option_score_inr_q.toFixed(0)}/q
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-300">{opt.block_reason ?? opt.reason_code}</p>

                  {!opt.blocked && (
                    <div className="mt-2 flex items-center justify-between rounded-lg bg-slate-900 px-3 py-1.5 font-mono text-xs">
                      <span className="text-[11px] text-slate-400">
                        Band: ₹{opt.net_value_low_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} – ₹
                        {opt.net_value_high_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </span>
                      <span className="font-extrabold text-emerald-400">
                        ₹{opt.net_value_median_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: GOOGLE OR-TOOLS CVRPTW SMALLHOLDER POOLED DISPATCH */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Truck className="h-5 w-5 text-sky-400" />
              <h2 className="text-base font-extrabold text-white">
                Google OR-Tools CVRPTW Smallholder Pooled Dispatch Planner
              </h2>
              {comparison && (
                <span className="rounded border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                  Solver: {comparison.solver_used}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Consolidates fragmented 5–8q smallholder lots into shared milk-run trucks with crush, ethylene, and odor zoning + exact quintal-km freight split.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Unpooled vs Pooled Toggle */}
            <div className="flex rounded-xl border border-slate-700 bg-slate-950 p-1 text-xs font-bold">
              <button
                onClick={() => setPooledView(false)}
                className={`rounded-lg px-3 py-1.5 transition ${
                  !pooledView ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Unpooled Solo (₹{comparison?.unpooled_cost_per_q.toFixed(0) ?? 316}/q)
              </button>
              <button
                onClick={() => setPooledView(true)}
                className={`rounded-lg px-3 py-1.5 transition ${
                  pooledView ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                OR-Tools Pooled (₹{comparison?.pooled_cost_per_q.toFixed(0) ?? 200}/q)
              </button>
            </div>

            <button
              disabled={poolLoading || checkedIds.length === 0}
              onClick={() => void previewPooling(checkedIds)}
              className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              Re-Solve Preview
            </button>

            <button
              disabled={poolLoading || checkedIds.length === 0}
              onClick={() => void commitPooling(checkedIds)}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Commit Pooled Manifest</span>
            </button>
          </div>
        </div>

        {/* Selectable Smallholder Candidate Lots */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-400">Select Lots to Pool:</span>
          {candidateLots.map((l) => {
            const active = checkedIds.includes(l.lot_id);
            return (
              <button
                key={l.lot_id}
                type="button"
                onClick={() => toggleLotCheck(l.lot_id)}
                className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition ${
                  active
                    ? 'border-emerald-500/60 bg-emerald-500/15 font-bold text-emerald-200'
                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                }`}
              >
                {active ? '☑ ' : '☐ '}
                {l.lot_id} ({l.crop} {l.quantity_q}q)
              </button>
            );
          })}
        </div>

        {/* Comparison Summary Cards */}
        {comparison && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-400">Trips Required</div>
              <div className="mt-1 font-mono text-xl font-extrabold text-white">
                {pooledView
                  ? `${comparison.pooled_trip_count} Shared Truck`
                  : `${comparison.unpooled_trip_count} Solo Mini-Trucks`}
              </div>
              <div className="text-[11px] text-slate-400">Total load: {comparison.total_quantity_q} q</div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-400">Freight Cost / Quintal</div>
              <div className="mt-1 font-mono text-xl font-extrabold text-emerald-400">
                ₹{pooledView ? comparison.pooled_cost_per_q.toFixed(0) : comparison.unpooled_cost_per_q.toFixed(0)}/q
              </div>
              <div className="text-[11px] text-slate-400">
                Solo ₹{comparison.unpooled_cost_per_q.toFixed(0)}/q → Pooled ₹{comparison.pooled_cost_per_q.toFixed(0)}/q
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
              <div className="text-[10px] font-bold uppercase text-emerald-300">Smallholder Savings</div>
              <div className="mt-1 font-mono text-xl font-extrabold text-emerald-400">
                {comparison.freight_savings_pct.toFixed(1)}% Saved
              </div>
              <div className="text-[11px] text-emerald-200/80">
                ₹{comparison.total_savings_inr.toLocaleString('en-IN')} total freight cut
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5">
              <div className="text-[10px] font-bold uppercase text-slate-400">Vehicle Fill Rate</div>
              <div className="mt-1 font-mono text-xl font-extrabold text-sky-300">
                {pooledView
                  ? `${comparison.pooled_avg_fill_rate_pct.toFixed(0)}%`
                  : `${comparison.unpooled_avg_fill_rate_pct.toFixed(0)}%`}
              </div>
              <div className="text-[11px] text-slate-400">20q LCV capacity utilization</div>
            </div>
          </div>
        )}

        {/* Multi-Truck Route Selector Tabs (when OR-Tools splits load across >1 truck) */}
        {routes.length > 1 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-400">Pooled Trucks ({routes.length}):</span>
            {routes.map((rt, idx) => (
              <button
                key={rt.route_id}
                type="button"
                onClick={() => setSelectedRouteIdx(idx)}
                className={`rounded-lg border px-3 py-1 font-mono text-xs font-bold transition ${
                  idx === selectedRouteIdx
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                }`}
              >
                {rt.truck_id} → {rt.destination_id} ({rt.total_load_q}q / {rt.capacity_q}q)
              </button>
            ))}
          </div>
        )}

        {/* Visual Cargo Compatibility Deck Diagram + FEFO Quintal-km Split Table */}
        {primaryRoute && (
          <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Left 5 cols: Physical Cargo Compatibility & Truck Load Diagram */}
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 xl:col-span-5">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
                <Layers className="h-4 w-4 text-emerald-400" />
                <span>Physical Cargo Zoning &amp; Compatibility Diagram</span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Truck {primaryRoute.truck_id} ({primaryRoute.total_load_q}q / {primaryRoute.capacity_q}q) →{' '}
                {primaryRoute.destination_id}
              </p>

              {/* Visual 3-Compartment Truck Schematic */}
              <div className="mt-3 space-y-2 rounded-xl border-2 border-slate-700 bg-slate-900 p-3">
                <div className="rounded-lg border border-purple-500/40 bg-purple-950/30 p-2.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-purple-300">
                    <span>FRONT ISOLATED PARTITION (Sealed Odor Bulkhead)</span>
                    <span>Strong Odor</span>
                  </div>
                  <div className="mt-1 font-mono text-xs text-white">
                    {primaryRoute.fefo_manifest
                      .filter((s) => s.deck_zone === 'ISOLATED_PARTITION')
                      .map((s) => `${s.lot_id} (${s.crop} ${s.quantity_q}q)`)
                      .join(', ') || 'Empty (No odor-producing onions in batch)'}
                  </div>
                </div>

                <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-2.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-rose-300">
                    <span>TOP DECK CRATED + ETHYLENE VENT BAFFLE</span>
                    <span>Crush-Safe</span>
                  </div>
                  <div className="mt-1 font-mono text-xs text-white">
                    {primaryRoute.fefo_manifest
                      .filter((s) => s.deck_zone === 'TOP_DECK_CRATED')
                      .map((s) => `${s.lot_id} (${s.crop} ${s.quantity_q}q, FEFO #${s.fefo_unload_order})`)
                      .join(', ') || 'Empty'}
                  </div>
                </div>

                <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-2.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-amber-300">
                    <span>BOTTOM HEAVY DECK (Load-Bearing Base)</span>
                    <span>Heavy Sacks</span>
                  </div>
                  <div className="mt-1 font-mono text-xs text-white">
                    {primaryRoute.fefo_manifest
                      .filter((s) => s.deck_zone === 'BOTTOM_DECK')
                      .map((s) => `${s.lot_id} (${s.crop} ${s.quantity_q}q, FEFO #${s.fefo_unload_order})`)
                      .join(', ') || 'Empty'}
                  </div>
                </div>
              </div>

              <div className="mt-3 space-y-1.5">
                {primaryRoute.compatibility_checks.map((chk, idx) => (
                  <div key={idx} className="flex items-start gap-1.5 text-[11px] text-emerald-300">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span>{chk}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Right 7 cols: FEFO Unload Manifest & Exact Quintal-km Split */}
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 xl:col-span-7">
              <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
                  <Package className="h-4 w-4 text-sky-400" />
                  <span>FEFO Unloading Sequence &amp; Quintal-km Freight Split</span>
                </div>
                {comparison?.applied && (
                  <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    DISPATCHED &amp; HASH-LOGGED
                  </span>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-[10px] font-bold uppercase text-slate-400">
                    <tr>
                      <th className="py-2">FEFO #</th>
                      <th className="py-2">Lot / Farmer</th>
                      <th className="py-2">Crop &amp; Qty</th>
                      <th className="py-2">RSL</th>
                      <th className="py-2">q × km</th>
                      <th className="py-2">Solo ₹/q</th>
                      <th className="py-2">Pooled ₹/q</th>
                      <th className="py-2">Saved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono">
                    {primaryRoute.fefo_manifest.map((slot) => (
                      <tr key={slot.lot_id} className="text-slate-200">
                        <td className="py-2.5">
                          <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-bold text-emerald-300">
                            #{slot.fefo_unload_order}
                          </span>
                        </td>
                        <td className="py-2.5 font-sans">
                          <div className="font-mono font-bold text-white">{slot.lot_id}</div>
                          <div className="text-[11px] text-slate-400">{slot.farmer_name}</div>
                        </td>
                        <td className="py-2.5 capitalize">
                          {slot.crop} ({slot.quantity_q}q)
                        </td>
                        <td className="py-2.5 text-amber-300">{slot.rsl_hours.toFixed(1)}h</td>
                        <td className="py-2.5 text-slate-400">{slot.quintal_km.toFixed(0)}</td>
                        <td className="py-2.5 text-slate-400 line-through">
                          ₹{slot.unpooled_cost_per_q.toFixed(0)}
                        </td>
                        <td className="py-2.5 font-bold text-emerald-400">
                          ₹{slot.pooled_cost_per_q.toFixed(0)}
                        </td>
                        <td className="py-2.5 font-bold text-emerald-300">
                          −{slot.savings_pct.toFixed(0)}% (₹{slot.savings_inr.toFixed(0)})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

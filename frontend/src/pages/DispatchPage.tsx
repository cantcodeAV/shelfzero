import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  CheckSquare,
  Layers,
  Package,
  ShieldCheck,
  Sparkles,
  Square,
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
    <div className="w-full space-y-4 p-4 sm:p-5">
      {/* SECTION 1: STORAGE & SELL / STORE / PROCESS ADVICE */}
      <section className="rounded-sm border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-soil" />
              <h2 className="font-heading text-lg font-semibold text-soil">
                Best Place to Keep or Sell Your Crop
              </h2>
            </div>
            <p className="mt-1 text-base text-ink-muted">
              Compare 6 storage options and expected rupee earnings before selling
            </p>
          </div>

          {/* Interactive Controls */}
          <div className="flex flex-wrap items-center gap-3 text-base">
            <label className="flex items-center gap-2 font-medium text-ink">
              <span>Crop batch:</span>
              <select
                value={selectedLotId}
                onChange={(e) => setSelectedLotId(e.target.value)}
                className="min-h-[48px] rounded-sm border border-border bg-bg px-3 py-2 tabular-nums text-sm text-ink"
              >
                {lots.map((l) => (
                  <option key={l.lot_id} value={l.lot_id}>
                    {l.lot_id} ({l.crop}, {l.quantity_q}q, {l.rsl_hours.toFixed(0)}h fresh)
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 font-medium text-ink">
              <span>Keep for:</span>
              <select
                value={holdDays}
                onChange={(e) => setHoldDays(Number(e.target.value))}
                className="min-h-[48px] rounded-sm border border-border bg-bg px-3 py-2 text-base text-ink"
              >
                {[1, 2, 3, 4, 5].map((d) => (
                  <option key={d} value={d}>
                    {d} {d === 1 ? 'Day' : 'Days'}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 text-sm font-medium text-ink-muted">
              <span>Safety ({lambdaRisk.toFixed(2)}):</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={lambdaRisk}
                onChange={(e) => setLambdaRisk(Number(e.target.value))}
                className="w-24 accent-moss"
              />
            </label>
          </div>
        </div>

        {/* 2-Column Split: 6-Tier Comparison Table (Left) + Ranked Actions (Right) */}
        <div className="mt-4 grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
          <div className="flex flex-col xl:col-span-7">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-base font-semibold text-soil">
                Storage Options &amp; Savings vs Open Shade
              </span>
              {decisionLoading && <span className="text-sm text-moss">Checking freshness...</span>}
            </div>

            <div className="overflow-x-auto rounded-sm border border-border bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-soil-tint font-semibold text-soil">
                  <tr>
                    <th className="px-3 py-2.5">Storage Type</th>
                    <th className="px-2.5 py-2.5">Cost</th>
                    <th className="px-2.5 py-2.5">Temp / RH</th>
                    <th className="px-2.5 py-2.5">Rate</th>
                    <th className="px-2.5 py-2.5">Fresh Left</th>
                    <th className="px-2.5 py-2.5">Extra Earned</th>
                    <th className="px-3 py-2.5">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(report?.storage_tiers ?? []).map((t) => (
                    <tr
                      key={t.tier_id}
                      className={
                        t.recommended
                          ? 'bg-moss-tint font-medium text-ink'
                          : t.feasible
                          ? 'text-ink'
                          : 'text-ink-muted opacity-70'
                      }
                    >
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-2 font-semibold">
                          <span>{t.name}</span>
                          {t.recommended && (
                            <span className="rounded-sm bg-moss px-2 py-0.5 text-sm font-semibold text-surface">
                              Best value
                            </span>
                          )}
                        </div>
                        {t.warnings.length > 0 && (
                          <div className="mt-1 flex items-center gap-1.5 text-sm text-ochre">
                            <AlertTriangle className="h-4 w-4 shrink-0 text-ochre" />
                            <span>{t.warnings[0]}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-3 tabular-nums">
                        {t.billing_mode === 'per_km'
                          ? `₹${t.cost_inr_per_km}/km`
                          : `₹${t.cost_inr_per_q_day}/q/d`}
                      </td>
                      <td className="px-2.5 py-3 tabular-nums">
                        {t.projected_temp_c}°C / {t.projected_rh_pct}%
                      </td>
                      <td className="px-2.5 py-3 tabular-nums">{t.acceleration_factor.toFixed(2)}×</td>
                      <td className="px-2.5 py-3 tabular-nums font-bold">
                        {t.rsl_end_hours.toFixed(1)}h
                      </td>
                      <td className="px-2.5 py-3 tabular-nums">
                        <span
                          className={
                            t.savings_vs_ambient_inr_per_q > 0 ? 'font-bold text-moss' : 'text-ink-muted'
                          }
                        >
                          {t.savings_vs_ambient_inr_per_q >= 0 ? '+' : ''}₹
                          {t.savings_vs_ambient_inr_per_q.toFixed(0)}/q
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        {t.recommended ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-moss">
                            <Award className="h-4 w-4" /> Best
                          </span>
                        ) : t.feasible ? (
                          <span className="text-ink">Works</span>
                        ) : (
                          <span className="text-brick">Not safe</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-col xl:col-span-5">
            <div className="mb-2.5 text-base font-semibold text-soil">
              Recommended Actions (Expected Rupees)
            </div>
            <div className="max-h-[460px] flex-1 space-y-2.5 overflow-y-auto pr-1">
              {(report?.options ?? []).map((opt) => (
                <div
                  key={opt.option_id}
                  className={`rounded-sm border p-4 ${
                    opt.blocked
                      ? 'border-border bg-bg opacity-65'
                      : opt.recommended
                      ? 'border-moss bg-moss-tint'
                      : 'border-border bg-surface'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-base font-bold text-ink">{opt.label}</span>
                    {opt.recommended ? (
                      <span className="rounded-sm bg-moss px-2.5 py-0.5 text-sm font-semibold text-surface">
                        Recommended
                      </span>
                    ) : opt.blocked ? (
                      <span className="rounded-sm bg-brick-tint px-2.5 py-0.5 text-sm font-semibold text-brick">
                        Spoils before arrival
                      </span>
                    ) : (
                      <span className="tabular-nums text-sm text-ink-muted">
                        Score ₹{opt.option_score_inr_q.toFixed(0)}/q
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm text-ink-muted">{opt.block_reason ?? opt.reason_code}</p>

                  {!opt.blocked && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface px-3 py-2 tabular-nums text-sm">
                      <span className="text-ink-muted">
                        Range: ₹{opt.net_value_low_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} – ₹
                        {opt.net_value_high_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </span>
                      <span className="text-base font-bold text-moss">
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

      {/* SECTION 2: SHARE A TRUCK WITH NEARBY FARMERS */}
      <section className="rounded-sm border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Truck className="h-5 w-5 text-soil" />
              <h2 className="font-heading text-lg font-semibold text-soil">
                Share a Truck with Nearby Farmers
              </h2>
              {comparison && (
                <span className="rounded-sm border border-border bg-soil-tint px-2.5 py-0.5 tabular-nums text-sm text-soil">
                  Planner: {comparison.solver_used}
                </span>
              )}
            </div>
            <p className="mt-1 text-base text-ink-muted">
              Combine nearby 5–8 quintal batches into one truck to cut transport cost per quintal
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Solo vs Shared Toggle */}
            <div className="flex rounded-sm border border-border bg-bg p-1 text-sm font-semibold">
              <button
                type="button"
                onClick={() => setPooledView(false)}
                className={`min-h-[44px] rounded-sm px-3.5 py-1.5 transition-colors ${
                  !pooledView ? 'bg-soil text-surface' : 'bg-surface text-soil hover:bg-soil-tint'
                }`}
              >
                Solo Truck (₹{comparison?.unpooled_cost_per_q.toFixed(0) ?? 316}/q)
              </button>
              <button
                type="button"
                onClick={() => setPooledView(true)}
                className={`min-h-[44px] rounded-sm px-3.5 py-1.5 transition-colors ${
                  pooledView ? 'bg-moss text-surface' : 'bg-surface text-soil hover:bg-soil-tint'
                }`}
              >
                Shared Truck (₹{comparison?.pooled_cost_per_q.toFixed(0) ?? 200}/q)
              </button>
            </div>

            <button
              type="button"
              disabled={poolLoading || checkedIds.length === 0}
              onClick={() => void previewPooling(checkedIds)}
              className="min-h-[48px] rounded-sm border border-soil bg-surface px-4 py-2 text-base font-semibold text-soil hover:bg-soil-tint disabled:opacity-50"
            >
              Recalculate
            </button>

            <button
              type="button"
              disabled={poolLoading || checkedIds.length === 0}
              onClick={() => void commitPooling(checkedIds)}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-sm bg-moss px-5 py-2 text-base font-semibold text-surface hover:bg-moss-dark disabled:opacity-50"
            >
              <CheckCircle2 className="h-5 w-5" />
              <span>Confirm Shared Truck</span>
            </button>
          </div>
        </div>

        {/* Selectable Candidate Batches */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-base font-semibold text-soil">Select batches to share:</span>
          {candidateLots.map((l) => {
            const active = checkedIds.includes(l.lot_id);
            return (
              <button
                key={l.lot_id}
                type="button"
                onClick={() => toggleLotCheck(l.lot_id)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border px-3 py-1.5 tabular-nums text-sm transition-colors ${
                  active
                    ? 'border-moss bg-moss-tint font-semibold text-moss'
                    : 'border-border bg-surface text-soil hover:bg-soil-tint'
                }`}
              >
                {active ? (
                  <CheckSquare className="h-4 w-4 shrink-0 text-moss" />
                ) : (
                  <Square className="h-4 w-4 shrink-0 text-ink-muted" />
                )}
                <span>
                  {l.lot_id} ({l.crop} {l.quantity_q}q)
                </span>
              </button>
            );
          })}
        </div>

        {/* Comparison Summary Cards */}
        {comparison && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-sm border border-border bg-bg p-4">
              <div className="text-sm font-medium text-ink-muted">Trucks Needed</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-ink">
                {pooledView
                  ? `${comparison.pooled_trip_count} Shared Truck`
                  : `${comparison.unpooled_trip_count} Solo Trucks`}
              </div>
              <div className="text-sm text-ink-muted">Total load: {comparison.total_quantity_q} q</div>
            </div>

            <div className="rounded-sm border border-border bg-bg p-4">
              <div className="text-sm font-medium text-ink-muted">Cost per Quintal</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-moss">
                ₹{pooledView ? comparison.pooled_cost_per_q.toFixed(0) : comparison.unpooled_cost_per_q.toFixed(0)}/q
              </div>
              <div className="text-sm text-ink-muted">
                Solo ₹{comparison.unpooled_cost_per_q.toFixed(0)}/q → Shared ₹{comparison.pooled_cost_per_q.toFixed(0)}/q
              </div>
            </div>

            <div className="rounded-sm border border-moss/30 bg-moss-tint p-4">
              <div className="text-sm font-semibold text-moss">You Save</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-moss">
                {comparison.freight_savings_pct.toFixed(1)}% Saved
              </div>
              <div className="text-sm text-ink">
                ₹{comparison.total_savings_inr.toLocaleString('en-IN')} total saved
              </div>
            </div>

            <div className="rounded-sm border border-border bg-bg p-4">
              <div className="text-sm font-medium text-ink-muted">Truck Space Used</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-ink">
                {pooledView
                  ? `${comparison.pooled_avg_fill_rate_pct.toFixed(0)}%`
                  : `${comparison.unpooled_avg_fill_rate_pct.toFixed(0)}%`}
              </div>
              <div className="text-sm text-ink-muted">20 quintal truck capacity</div>
            </div>
          </div>
        )}

        {/* Multi-Truck Tabs */}
        {routes.length > 1 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-ink-muted">Shared Trucks ({routes.length}):</span>
            {routes.map((rt, idx) => (
              <button
                key={rt.route_id}
                type="button"
                onClick={() => setSelectedRouteIdx(idx)}
                className={`min-h-[44px] rounded-sm border px-3 py-1.5 tabular-nums text-sm font-semibold transition-colors ${
                  idx === selectedRouteIdx
                    ? 'border-moss bg-moss text-surface'
                    : 'border-border bg-surface text-soil hover:bg-soil-tint'
                }`}
              >
                {rt.truck_id} → {rt.destination_id} ({rt.total_load_q}q / {rt.capacity_q}q)
              </button>
            ))}
          </div>
        )}

        {/* Cargo Loading Plan & Cost Split Table */}
        {primaryRoute && (
          <div className="mt-4 grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
            <div className="flex flex-col rounded-sm border border-border bg-bg p-4 xl:col-span-5">
              <div className="flex items-center gap-2 text-base font-bold text-soil">
                <Layers className="h-5 w-5 text-soil" />
                <span>Safe Truck Loading Plan</span>
              </div>
              <p className="mt-1 text-sm text-ink-muted">
                Truck {primaryRoute.truck_id} ({primaryRoute.total_load_q}q / {primaryRoute.capacity_q}q) →{' '}
                {primaryRoute.destination_id}
              </p>

              <div className="mt-3 space-y-2.5 rounded-sm border border-border bg-surface p-3">
                <div className="rounded-sm border border-border bg-soil-tint p-3">
                  <div className="flex items-center justify-between text-sm font-semibold text-soil">
                    <span>Front Separate Section</span>
                    <span className="text-ink-muted">Strong odor</span>
                  </div>
                  <div className="mt-1 tabular-nums text-sm text-ink">
                    {primaryRoute.fefo_manifest
                      .filter((s) => s.deck_zone === 'ISOLATED_PARTITION')
                      .map((s) => `${s.lot_id} (${s.crop} ${s.quantity_q}q)`)
                      .join(', ') || 'Empty'}
                  </div>
                </div>

                <div className="rounded-sm border border-moss/30 bg-moss-tint p-3">
                  <div className="flex items-center justify-between text-sm font-semibold text-moss">
                    <span>Top Crate Shelf</span>
                    <span>Crush-safe</span>
                  </div>
                  <div className="mt-1 tabular-nums text-sm text-ink">
                    {primaryRoute.fefo_manifest
                      .filter((s) => s.deck_zone === 'TOP_DECK_CRATED')
                      .map((s) => `${s.lot_id} (${s.crop} ${s.quantity_q}q, Unload #${s.fefo_unload_order})`)
                      .join(', ') || 'Empty'}
                  </div>
                </div>

                <div className="rounded-sm border border-ochre/30 bg-ochre-tint p-3">
                  <div className="flex items-center justify-between text-sm font-semibold text-ochre">
                    <span>Bottom Heavy Deck</span>
                    <span>Heavy sacks</span>
                  </div>
                  <div className="mt-1 tabular-nums text-sm text-ink">
                    {primaryRoute.fefo_manifest
                      .filter((s) => s.deck_zone === 'BOTTOM_DECK')
                      .map((s) => `${s.lot_id} (${s.crop} ${s.quantity_q}q, Unload #${s.fefo_unload_order})`)
                      .join(', ') || 'Empty'}
                  </div>
                </div>
              </div>

              <div className="mt-3 space-y-1.5">
                {primaryRoute.compatibility_checks.map((chk, idx) => (
                  <div key={idx} className="flex items-start gap-2 text-sm text-moss">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{chk}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-sm border border-border bg-surface p-4 xl:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-base font-bold text-soil">
                  <Package className="h-5 w-5 text-soil" />
                  <span>Unloading Order &amp; Fair Cost Split</span>
                </div>
                {comparison?.applied && (
                  <span className="rounded-sm bg-moss-tint px-2.5 py-0.5 text-sm font-semibold text-moss">
                    Confirmed &amp; saved
                  </span>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-soil-tint font-semibold text-soil">
                    <tr>
                      <th className="px-2 py-2">Order</th>
                      <th className="px-2 py-2">Farmer</th>
                      <th className="px-2 py-2">Crop</th>
                      <th className="px-2 py-2">Freshness</th>
                      <th className="px-2 py-2">q × km</th>
                      <th className="px-2 py-2">Solo ₹/q</th>
                      <th className="px-2 py-2">Shared ₹/q</th>
                      <th className="px-2 py-2">Saved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border tabular-nums text-ink">
                    {primaryRoute.fefo_manifest.map((slot) => (
                      <tr key={slot.lot_id}>
                        <td className="px-2 py-3">
                          <span className="rounded-sm bg-moss-tint px-2 py-0.5 font-bold text-moss">
                            #{slot.fefo_unload_order}
                          </span>
                        </td>
                        <td className="px-2 py-3 font-sans">
                          <div className="tabular-nums font-bold text-ink">{slot.lot_id}</div>
                          <div className="text-sm text-ink-muted">{slot.farmer_name}</div>
                        </td>
                        <td className="px-2 py-3 font-sans capitalize">
                          {slot.crop} ({slot.quantity_q}q)
                        </td>
                        <td className="px-2 py-3 text-ochre">{slot.rsl_hours.toFixed(1)}h</td>
                        <td className="px-2 py-3 text-ink-muted">{slot.quintal_km.toFixed(0)}</td>
                        <td className="px-2 py-3 text-ink-muted line-through">
                          ₹{slot.unpooled_cost_per_q.toFixed(0)}
                        </td>
                        <td className="px-2 py-3 font-bold text-moss">
                          ₹{slot.pooled_cost_per_q.toFixed(0)}
                        </td>
                        <td className="px-2 py-3 font-bold text-moss">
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

import React, { useEffect, useState } from 'react';
import { FarmerTransportView } from '../components/farmer/FarmerTransportView';
import { Icon } from '../components/ui/Icon';
import { useDispatchPooling, useLotDecisions, useShelfZeroState } from '../hooks';
import { friendlyCrop, friendlyPlace } from '../utils/friendlyNames';

export const DispatchPage: React.FC = () => {
  const { productRole } = useShelfZeroState();
  if (productRole === 'farmer') {
    return <FarmerTransportView />;
  }
  return <DispatchOperationsView />;
};

const DispatchOperationsView: React.FC = () => {
  const { lots } = useShelfZeroState();
  const [selectedLotId, setSelectedLotId] = useState<string>(lots[0]?.lot_id ?? '');
  const [holdDays, setHoldDays] = useState<number>(3);
  const [showUnsafeOptions, setShowUnsafeOptions] = useState<boolean>(false);
  const lambdaRisk = 0.35;

  useEffect(() => {
    if (!lots.some((l) => l.lot_id === selectedLotId)) {
      setSelectedLotId(lots[0]?.lot_id ?? '');
    }
  }, [lots, selectedLotId]);

  const { report, loading: decisionLoading } = useLotDecisions(
    selectedLotId || null,
    holdDays,
    lambdaRisk,
  );

  const {
    comparison,
    loading: poolLoading,
    previewPooling,
    commitPooling,
  } = useDispatchPooling(true);

  const candidateLots = lots.filter(
    (l) => l.status === 'READY_FOR_DISPATCH' || l.status === 'HARVESTED' || l.lot_id.startsWith('LOT-NSK-20'),
  );
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState<number>(0);
  const [showLoadingPlan, setShowLoadingPlan] = useState<boolean>(false);

  // Sync checkedIds only when the set of READY_FOR_DISPATCH lot IDs actually changes (not on 2s ticks)
  const readyIdsSignature = lots
    .filter((l) => l.status === 'READY_FOR_DISPATCH')
    .map((l) => l.lot_id)
    .sort()
    .join(',');

  useEffect(() => {
    setCheckedIds(readyIdsSignature ? readyIdsSignature.split(',') : []);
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
            <h2 className="font-heading text-lg font-semibold text-soil">
              Best Place to Keep or Sell Your Crop
            </h2>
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
                    {l.farmer_name} ({friendlyCrop(l.crop)}, {l.quantity_q}q, {l.rsl_hours.toFixed(0)}h fresh)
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
          </div>
        </div>

        {/* Ranked Sell / Keep / Process Actions (Ultra-Simple Farmer View) */}
        {(() => {
          const allOptions = report?.options ?? [];
          const safeOptions = allOptions.filter((o) => !o.blocked);
          const unsafeOptions = allOptions.filter((o) => o.blocked);
          const topOption = safeOptions.find((o) => o.recommended) ?? safeOptions[0];
          const otherSafeOptions = safeOptions.filter((o) => o.option_id !== topOption?.option_id);

          const cleanLabel = (s: string) =>
            s
              .replace(/\s*->\s*/g, ', then sell at ')
              .replace(/Hold (\d+)d in /gi, 'Keep $1 days in ')
              .replace(/Zero-Energy Cool Chamber \(ZECC\)/gi, 'Farm Brick Cooler')
              .replace(/Solar Community Cooling Hub/gi, 'Solar Cool Room')
              .replace(/Evaporative \/ Clay-Pot Store/gi, 'Water Cool Store')
              .replace(/APMC Mandi/g, 'Mandi')
              .replace(/ APMC\b/g, ' Mandi');

          const cleanNote = (s: string) => {
            const cleaned = s
              .replace(/Hard-blocked:\s*/gi, '')
              .replace(/depletes RSL to 0h before delivery\.?/gi, 'Crop will spoil before reaching market.')
              .replace(/^Hold \d+d in [^(]+\(([^)]+)\)$/i, '$1')
              .replace(/^Immediate dispatch to [^(]+\(([^)]+)\)$/i, '$1')
              .replace(/,\s*median\s*₹[\d,]+/gi, '')
              .replace(/low variance,\s*/gi, '')
              .replace(/ETA\s*/gi, 'Travel ')
              .replace(/\+(\₹[\d,]+)\s*vs today/gi, 'Earn $1 more than today');
            return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
          };

          return (
            <div className="mt-4 space-y-4">
              {topOption && (
                <div className="rounded-sm border border-moss bg-moss-tint p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <span className="inline-block rounded-full bg-moss px-3 py-0.5 text-sm font-semibold text-surface">
                        Best Choice
                      </span>
                      <div className="text-lg font-bold text-ink">{cleanLabel(topOption.label)}</div>
                      <div className="text-sm text-ink-muted">{cleanNote(topOption.reason_code)}</div>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-sm text-ink-muted">Expected Earnings</div>
                      <div className="tabular-nums text-2xl font-bold text-moss">
                        ₹{topOption.net_value_median_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </div>
                      <div className="tabular-nums text-sm text-ink-muted">
                        ₹{topOption.net_value_low_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} to ₹
                        {topOption.net_value_high_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {otherSafeOptions.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-base font-semibold text-soil">Other Safe Options</span>
                    {decisionLoading && <span className="text-sm text-moss">Checking freshness...</span>}
                  </div>
                  <div className="overflow-x-auto rounded-sm border border-border bg-surface">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-border bg-soil-tint font-semibold text-soil">
                        <tr>
                          <th className="px-3 py-2.5">Option</th>
                          <th className="px-3 py-2.5">Expected</th>
                          <th className="px-3 py-2.5">Range</th>
                          <th className="px-3 py-2.5">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-ink">
                        {otherSafeOptions.map((opt) => (
                          <tr key={opt.option_id} className="hover:bg-bg">
                            <td className="px-3 py-3 font-semibold text-ink">
                              {cleanLabel(opt.label)}
                            </td>
                            <td className="px-3 py-3 tabular-nums font-bold text-moss">
                              ₹{opt.net_value_median_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                            </td>
                            <td className="px-3 py-3 tabular-nums text-ink-muted">
                              ₹{opt.net_value_low_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} to ₹
                              {opt.net_value_high_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                            </td>
                            <td className="px-3 py-3 text-ink-muted">
                              {cleanNote(opt.reason_code)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {unsafeOptions.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowUnsafeOptions((prev) => !prev)}
                    className="text-sm font-semibold text-soil hover:underline"
                  >
                    {showUnsafeOptions
                      ? 'Hide unsafe options'
                      : `Show ${unsafeOptions.length} unsafe ${unsafeOptions.length === 1 ? 'option' : 'options'} (spoils before arrival)`}
                  </button>

                  {showUnsafeOptions && (
                    <div className="mt-2.5 space-y-2">
                      {unsafeOptions.map((opt) => (
                        <div
                          key={opt.option_id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-bg px-4 py-3 text-sm"
                        >
                          <div>
                            <span className="font-semibold text-ink">{cleanLabel(opt.label)}</span>
                            <span className="ml-2 text-ink-muted">
                              {cleanNote(opt.block_reason ?? opt.reason_code)}
                            </span>
                          </div>
                          <span className="rounded-full bg-brick-tint px-3 py-0.5 text-sm font-semibold text-brick">
                            Spoils before arrival
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </section>

      {/* SECTION 2: SHARE A TRUCK WITH NEARBY FARMERS */}
      <section className="rounded-sm border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <h2 className="font-heading text-lg font-semibold text-soil">
            Share a Truck with Nearby Farmers
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={poolLoading || checkedIds.length === 0}
              onClick={() => void previewPooling(checkedIds)}
              className="min-h-[44px] rounded-full border border-soil bg-surface px-4 py-2 text-sm font-semibold text-soil hover:bg-soil-tint disabled:opacity-50"
            >
              Recalculate
            </button>

            <button
              type="button"
              disabled={poolLoading || checkedIds.length === 0}
              onClick={() => void commitPooling(checkedIds)}
              className="inline-flex min-h-[44px] items-center rounded-full bg-moss px-5 py-2 text-sm font-semibold text-surface hover:bg-moss-dark disabled:opacity-50"
            >
              <span>Confirm Shared Truck</span>
            </button>
          </div>
        </div>

        {/* Step 1: Selectable Candidate Batches */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-soil">Choose farmers sharing this truck:</span>
          {candidateLots.map((l) => {
            const active = checkedIds.includes(l.lot_id);
            return (
              <button
                key={l.lot_id}
                type="button"
                onClick={() => toggleLotCheck(l.lot_id)}
                className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 tabular-nums text-sm ${
                  active
                    ? 'border-moss bg-moss-tint font-semibold text-moss'
                    : 'border-border bg-surface text-soil hover:bg-soil-tint'
                }`}
              >
                {active ? (
                  <Icon name="check-box" className="h-4 w-4 shrink-0 text-moss" />
                ) : (
                  <Icon name="square-box" className="h-4 w-4 shrink-0 text-ink-muted" />
                )}
                <span>
                  {l.farmer_name} ({friendlyCrop(l.crop)} {l.quantity_q}q)
                </span>
              </button>
            );
          })}
        </div>

        {/* Step 2: Single Unified Savings Strip */}
        {comparison && (
          <div className="mt-4 grid grid-cols-2 divide-y divide-border rounded-sm border border-border bg-bg sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <div className="text-sm text-ink-muted">Trucks Needed</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-ink">
                {comparison.pooled_trip_count} Shared Truck
              </div>
              <div className="text-sm text-ink-muted">{comparison.total_quantity_q}q total load</div>
            </div>

            <div className="p-4">
              <div className="text-sm text-ink-muted">Shared Cost</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-moss">
                ₹{comparison.pooled_cost_per_q.toFixed(0)}/q
              </div>
              <div className="text-sm text-ink-muted">
                Solo was ₹{comparison.unpooled_cost_per_q.toFixed(0)}/q
              </div>
            </div>

            <div className="bg-moss-tint p-4">
              <div className="text-sm font-semibold text-moss">Total Saved</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-moss">
                ₹{comparison.total_savings_inr.toLocaleString('en-IN')}
              </div>
              <div className="text-sm text-ink">
                {comparison.freight_savings_pct.toFixed(0)}% cheaper transport
              </div>
            </div>

            <div className="p-4">
              <div className="text-sm text-ink-muted">Truck Space Used</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-ink">
                {comparison.pooled_avg_fill_rate_pct.toFixed(0)}%
              </div>
              <div className="text-sm text-ink-muted">20q truck capacity</div>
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
                className={`min-h-[42px] rounded-full border px-4 py-1.5 tabular-nums text-sm font-semibold ${
                  idx === selectedRouteIdx
                    ? 'border-moss bg-moss text-surface'
                    : 'border-border bg-surface text-soil hover:bg-soil-tint'
                }`}
              >
                {friendlyPlace(rt.truck_id)} to {friendlyPlace(rt.destination_id)} ({rt.total_load_q}q / {rt.capacity_q}q)
              </button>
            ))}
          </div>
        )}

        {/* Step 3: Full-Width Farmer Cost Split Table */}
        {primaryRoute && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-base font-semibold text-soil">
                Each Farmer&apos;s Share &amp; Unloading Order
              </span>
              {comparison?.applied && (
                <span className="rounded-full bg-moss-tint px-3 py-0.5 text-sm font-semibold text-moss">
                  Confirmed &amp; saved
                </span>
              )}
            </div>

            <div className="overflow-x-auto rounded-sm border border-border bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-soil-tint font-semibold text-soil">
                  <tr>
                    <th className="px-3 py-2.5">Unload Order</th>
                    <th className="px-3 py-2.5">Farmer</th>
                    <th className="px-3 py-2.5">Crop</th>
                    <th className="px-3 py-2.5">Freshness</th>
                    <th className="px-3 py-2.5">Solo ₹/q</th>
                    <th className="px-3 py-2.5">Shared ₹/q</th>
                    <th className="px-3 py-2.5">Saved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums text-ink">
                  {primaryRoute.fefo_manifest.map((slot) => (
                    <tr key={slot.lot_id} className="hover:bg-bg">
                      <td className="px-3 py-3">
                        <span className="rounded-full bg-moss-tint px-2.5 py-0.5 font-bold text-moss">
                          #{slot.fefo_unload_order}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-sans font-bold text-ink">
                        {slot.farmer_name}
                      </td>
                      <td className="px-3 py-3 font-sans capitalize">
                        {slot.crop} ({slot.quantity_q}q)
                      </td>
                      <td className="px-3 py-3 text-ochre">{slot.rsl_hours.toFixed(1)}h</td>
                      <td className="px-3 py-3 text-ink-muted line-through">
                        ₹{slot.unpooled_cost_per_q.toFixed(0)}
                      </td>
                      <td className="px-3 py-3 font-bold text-moss">
                        ₹{slot.pooled_cost_per_q.toFixed(0)}
                      </td>
                      <td className="px-3 py-3 font-bold text-moss">
                        −{slot.savings_pct.toFixed(0)}% (₹{slot.savings_inr.toFixed(0)})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Optional Collapsible Truck Loading Plan */}
            <div>
              <button
                type="button"
                onClick={() => setShowLoadingPlan((prev) => !prev)}
                className="text-sm font-semibold text-soil hover:underline"
              >
                {showLoadingPlan ? 'Hide truck loading plan' : 'View safe truck loading plan (for driver)'}
              </button>

              {showLoadingPlan && (
                <div className="mt-2.5 grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="rounded-sm border border-border bg-bg p-3.5">
                    <div className="flex items-center justify-between text-sm font-semibold text-soil">
                      <span>Front Separate Section</span>
                      <span className="text-ink-muted">Strong odor</span>
                    </div>
                    <div className="mt-1 tabular-nums text-sm text-ink">
                      {primaryRoute.fefo_manifest
                        .filter((s) => s.deck_zone === 'ISOLATED_PARTITION')
                        .map((s) => `${s.farmer_name} (${friendlyCrop(s.crop)} ${s.quantity_q}q)`)
                        .join(', ') || 'Empty'}
                    </div>
                  </div>

                  <div className="rounded-sm border border-moss bg-bg p-3.5">
                    <div className="flex items-center justify-between text-sm font-semibold text-moss">
                      <span>Top Crate Shelf</span>
                      <span>Crush-safe</span>
                    </div>
                    <div className="mt-1 tabular-nums text-sm text-ink">
                      {primaryRoute.fefo_manifest
                        .filter((s) => s.deck_zone === 'TOP_DECK_CRATED')
                        .map((s) => `${s.farmer_name} (${friendlyCrop(s.crop)} ${s.quantity_q}q, Unload #${s.fefo_unload_order})`)
                        .join(', ') || 'Empty'}
                    </div>
                  </div>

                  <div className="rounded-sm border border-ochre bg-bg p-3.5">
                    <div className="flex items-center justify-between text-sm font-semibold text-ochre">
                      <span>Bottom Heavy Deck</span>
                      <span>Heavy sacks</span>
                    </div>
                    <div className="mt-1 tabular-nums text-sm text-ink">
                      {primaryRoute.fefo_manifest
                        .filter((s) => s.deck_zone === 'BOTTOM_DECK')
                        .map((s) => `${s.farmer_name} (${friendlyCrop(s.crop)} ${s.quantity_q}q, Unload #${s.fefo_unload_order})`)
                        .join(', ') || 'Empty'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

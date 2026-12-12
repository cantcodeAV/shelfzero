import React, { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ColdChainHeatMap } from '../components/map/ColdChainHeatMap';
import { RealDataIntelligencePanel } from '../components/twin/RealDataIntelligencePanel';
import { useLotDecisions, useShelfZeroState } from '../hooks';
import { friendlyCrop } from '../utils/friendlyNames';

export const StoragePage: React.FC = () => {
  const {
    hubs,
    lots,
    gapHeatmap,
    secondaryBuyers,
    virtualMode,
    toggleSensorMode,
    bookStorageSlot,
    setSelectedLotId,
  } = useShelfZeroState();

  const [selectedHubId, setSelectedHubId] = useState<string>(
    hubs[0]?.hub_id ?? 'HUB-PMP-01',
  );
  const selectedHub = hubs.find((h) => h.hub_id === selectedHubId) ?? hubs[0];

  const allChambers = hubs.flatMap((h) =>
    h.chambers.map((c) => ({ ...c, hubName: h.name, hubBlock: h.block })),
  );
  const [activeChamberId, setActiveChamberId] = useState<string>(
    allChambers[0]?.chamber_id ?? 'CHM-PMP-EVAP1',
  );
  const activeChamber =
    allChambers.find((c) => c.chamber_id === activeChamberId) ?? allChambers[0];

  // Micro-storage booking controls
  const bookableLots = lots.filter(
    (l) => l.status === 'HARVESTED' || l.status === 'READY_FOR_DISPATCH' || l.status === 'IN_STORAGE',
  );
  const [bookLotId, setBookLotId] = useState<string>(bookableLots[0]?.lot_id ?? '');
  const [bookStatus, setBookStatus] = useState<string | null>(null);

  // 6-tier storage comparison state
  const [compareLotId, setCompareLotId] = useState<string>(lots[0]?.lot_id ?? '');
  const [holdDays, setHoldDays] = useState<number>(3);
  const { report: storageReport, loading: storageEvalLoading } = useLotDecisions(
    compareLotId || null,
    holdDays,
    0.35,
  );

  useEffect(() => {
    if (!bookableLots.some((l) => l.lot_id === bookLotId)) {
      setBookLotId(bookableLots[0]?.lot_id ?? '');
    }
  }, [bookableLots, bookLotId]);

  useEffect(() => {
    if (!lots.some((l) => l.lot_id === compareLotId)) {
      setCompareLotId(lots[0]?.lot_id ?? '');
    }
  }, [lots, compareLotId]);

  const handleBookSlot = async () => {
    if (!activeChamber || !bookLotId) return;
    try {
      await bookStorageSlot(bookLotId, activeChamber.chamber_id);
      setBookStatus(`Space reserved in ${activeChamber.name} and saved to crop record.`);
    } catch (err: unknown) {
      setBookStatus(err instanceof Error ? err.message : 'Could not reserve space right now');
    }
  };

  // Build telemetry history from lots inside the selected chamber
  const chamberLots = lots
    .filter((l) => activeChamber?.lot_ids.includes(l.lot_id))
    .sort((a, b) => a.effective_rsl_hours - b.effective_rsl_hours);

  const primaryChamberLot = chamberLots[0];
  const telemetryData =
    primaryChamberLot && primaryChamberLot.telemetry_history.length > 1
      ? primaryChamberLot.telemetry_history.map((pt, idx) => ({
          t: `T-${primaryChamberLot.telemetry_history.length - idx}`,
          temp_c: pt.temp_c,
          rh_pct: pt.rh_pct,
        }))
      : [
          { t: 'T-4', temp_c: (activeChamber?.temp_c ?? 14) - 0.3, rh_pct: (activeChamber?.rh_pct ?? 88) + 0.5 },
          { t: 'T-3', temp_c: (activeChamber?.temp_c ?? 14) - 0.1, rh_pct: (activeChamber?.rh_pct ?? 88) + 0.2 },
          { t: 'T-2', temp_c: activeChamber?.temp_c ?? 14, rh_pct: activeChamber?.rh_pct ?? 88 },
          { t: 'Now', temp_c: activeChamber?.temp_c ?? 14, rh_pct: activeChamber?.rh_pct ?? 88 },
        ];

  return (
    <div className="w-full space-y-4 p-4 sm:p-5">
      {/* UNIFIED STORAGE WORKSPACE: Rooms + Live Conditions + Request Space in ONE Card */}
      <section className="rounded-sm border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-2xl font-semibold tracking-tight text-soil">
              Nearby Storage Rooms &amp; Space
            </h1>

            {hubs.length > 0 && (
              <select
                aria-label="Select storage hub"
                value={selectedHub?.hub_id ?? ''}
                onChange={(e) => {
                  const nextHubId = e.target.value;
                  setSelectedHubId(nextHubId);
                  const nextHub = hubs.find((h) => h.hub_id === nextHubId);
                  if (nextHub?.chambers[0]) {
                    setActiveChamberId(nextHub.chambers[0].chamber_id);
                  }
                }}
                className="min-h-[44px] max-w-[360px] rounded-full border border-border bg-bg px-4 py-1.5 text-sm font-semibold text-soil"
              >
                {hubs.map((h) => (
                  <option key={h.hub_id} value={h.hub_id}>
                    {h.name} ({h.block})
                  </option>
                ))}
              </select>
            )}
          </div>

          <button
            type="button"
            onClick={() => void toggleSensorMode()}
            className={`inline-flex min-h-[44px] items-center rounded-full border px-4 py-2 text-sm font-semibold ${
              virtualMode
                ? 'border-soil bg-surface text-soil hover:bg-soil-tint'
                : 'border-moss bg-moss-tint text-moss'
            }`}
          >
            <span>{virtualMode ? 'Virtual Sim' : 'ESP32 Live'}</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
          {/* LEFT: Selected Hub Chambers + Request Storage Space */}
          <div className="flex flex-col justify-between space-y-4 xl:col-span-7">
            {selectedHub && (
              <div className={`grid flex-1 grid-cols-1 gap-3 ${selectedHub.chambers.length > 1 ? 'md:grid-cols-2' : ''}`}>
                {selectedHub.chambers.map((ch) => {
                  const isSelected = ch.chamber_id === activeChamber?.chamber_id;
                  const utilPct = Math.min(100, Math.round((ch.occupied_q / ch.capacity_q) * 100));
                  const chLots = lots
                    .filter((l) => ch.lot_ids.includes(l.lot_id))
                    .sort((a, b) => a.effective_rsl_hours - b.effective_rsl_hours);

                  return (
                    <div
                      key={ch.chamber_id}
                      onClick={() => setActiveChamberId(ch.chamber_id)}
                      className={`cursor-pointer rounded-sm border p-4 ${
                        isSelected
                          ? 'border-moss bg-moss-tint/50'
                          : 'border-border bg-bg hover:border-soil'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-base font-bold text-ink">{ch.name}</div>
                          <span className="tabular-nums text-sm text-ink-muted">
                            {ch.storage_tier} • {ch.occupied_q}q / {ch.capacity_q}q ({utilPct}%)
                          </span>
                        </div>

                        <div className="text-right tabular-nums text-sm">
                          <div className="font-bold text-ink">{ch.temp_c}°C</div>
                          <div className="text-ink-muted">{ch.rh_pct}% RH</div>
                        </div>
                      </div>

                      {ch.door_open_sec > 0 && (
                        <div
                          className={`mt-2.5 rounded-sm border px-3 py-1.5 text-sm font-semibold ${
                            ch.door_open_sec > 120
                              ? 'border-brick bg-brick-tint text-brick'
                              : 'border-ochre bg-ochre-tint text-ochre'
                          }`}
                        >
                          Door open {ch.door_open_sec}s
                          {ch.door_open_sec > 120 ? ' (too long)' : ' (ok)'}
                        </div>
                      )}

                      {ch.compatibility_warnings.length > 0 && (
                        <div className="mt-2.5 space-y-1.5">
                          {ch.compatibility_warnings.map((w, i) => (
                            <div
                              key={i}
                              className="rounded-sm border border-ochre bg-ochre-tint px-3 py-2 text-sm text-ink"
                            >
                              Warning: {w}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Stored Crops Sorted by Urgency */}
                      <div className="mt-3 space-y-2">
                        <div className="text-sm font-semibold text-ink-muted">
                          Stored Crops (Sell first to last)
                        </div>
                        {chLots.length === 0 ? (
                          <div className="rounded-sm border border-dashed border-border py-2.5 text-center text-sm text-ink-muted">
                            Space available: ready to book
                          </div>
                        ) : (
                          chLots.map((l, idx) => (
                            <button
                              key={l.lot_id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedLotId(l.lot_id);
                              }}
                              className="flex min-h-[44px] w-full items-center justify-between rounded-sm border border-border bg-surface px-3 py-2 text-left text-sm hover:border-soil"
                            >
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="rounded-full bg-moss-tint px-2 py-0.5 tabular-nums font-semibold text-moss">
                                  #{idx + 1}
                                </span>
                                <span className="font-bold text-ink">{l.farmer_name}</span>
                                <span className="capitalize text-ink-muted">
                                  ({l.crop} {l.quantity_q}q)
                                </span>
                              </span>
                              <span
                                className={`tabular-nums font-bold ${
                                  l.risk_status === 'RED'
                                    ? 'text-brick'
                                    : l.risk_status === 'AMBER'
                                    ? 'text-ochre'
                                    : 'text-moss'
                                }`}
                              >
                                {l.rsl_hours.toFixed(0)}h
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Request Storage Space Bar (Integrated inside unified card) */}
            <div className="space-y-3 rounded-sm border border-border bg-bg p-4">
              <div className="font-heading text-base font-semibold text-soil">
                Request Storage Space
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Select crop batch to store"
                  value={bookLotId}
                  onChange={(e) => setBookLotId(e.target.value)}
                  className="min-h-[44px] min-w-[200px] flex-1 rounded-full border border-border bg-surface px-4 py-1.5 text-sm text-ink"
                >
                  {bookableLots.map((l) => (
                    <option key={l.lot_id} value={l.lot_id}>
                      {l.farmer_name} ({l.crop}, {l.quantity_q}q)
                    </option>
                  ))}
                </select>
                <span className="text-sm text-ink-muted">into</span>
                <span className="rounded-full border border-border bg-soil-tint px-4 py-2 text-sm font-semibold text-soil">
                  {activeChamber?.name}
                </span>
                <button
                  type="button"
                  onClick={() => void handleBookSlot()}
                  className="min-h-[44px] shrink-0 rounded-full bg-moss px-5 py-2 text-sm font-semibold text-surface hover:bg-moss-dark"
                >
                  Request space
                </button>
              </div>
              {bookStatus && <p className="text-sm font-medium text-moss">{bookStatus}</p>}
            </div>
          </div>

          {/* RIGHT: Live Room Conditions & Trend Chart */}
          <div className="flex flex-col space-y-3 border-t border-border pt-4 xl:col-span-5 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-heading text-lg font-semibold text-soil">
                Room Conditions: {activeChamber?.name}
              </h2>
              <span className="text-sm text-ink-muted">
                {virtualMode ? 'Virtual Simulator' : 'Live ESP32 Sensor'}
              </span>
            </div>

            {activeChamber && (
              <div className="grid grid-cols-3 divide-x divide-border rounded-sm border border-border bg-bg">
                <div className="p-3">
                  <div className="text-sm text-ink-muted">Temp</div>
                  <div className="mt-0.5 tabular-nums text-xl font-bold text-ink">
                    {activeChamber.temp_c}°C
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-sm text-ink-muted">Humidity</div>
                  <div className="mt-0.5 tabular-nums text-xl font-bold text-ink">
                    {activeChamber.rh_pct}%
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-sm text-ink-muted">Door Open</div>
                  <div className="mt-0.5 tabular-nums text-xl font-bold text-ink">
                    {activeChamber.door_open_sec}s
                  </div>
                </div>
              </div>
            )}

            <div className="min-h-[260px] flex-1 w-full rounded-sm border border-border bg-bg p-3">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={telemetryData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E1D8C5" />
                  <XAxis dataKey="t" stroke="#6B5B4B" fontSize={12} />
                  <YAxis yAxisId="left" stroke="#6B5B4B" fontSize={12} />
                  <YAxis yAxisId="right" orientation="right" stroke="#3F5D3A" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFDF8',
                      borderColor: '#E1D8C5',
                      fontSize: '13px',
                    }}
                  />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="temp_c"
                    name="Temp (°C)"
                    stroke="#6B4A2F"
                    strokeWidth={2.2}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="rh_pct"
                    name="RH (%)"
                    stroke="#3F5D3A"
                    strokeWidth={2.2}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* Storage Options & Savings vs Open Shade (moved from Decisions/Dispatch) */}
      <section className="rounded-sm border border-border bg-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="font-heading text-lg font-semibold text-soil">
              Storage Options &amp; Savings vs Open Shade
            </h2>
            {storageEvalLoading && <span className="text-sm text-moss">Checking freshness...</span>}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2 font-medium text-ink">
              <span>Crop batch:</span>
              <select
                value={compareLotId}
                onChange={(e) => setCompareLotId(e.target.value)}
                className="min-h-[42px] rounded-sm border border-border bg-bg px-3 py-1.5 tabular-nums text-sm text-ink"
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
                className="min-h-[42px] rounded-sm border border-border bg-bg px-3 py-1.5 text-sm text-ink"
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
              {(storageReport?.storage_tiers ?? []).map((t) => (
                <tr
                  key={t.tier_id}
                  className={t.recommended ? 'bg-moss-tint font-medium text-ink' : 'text-ink'}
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
                      <div className="mt-1 text-sm text-ochre">Note: {t.warnings[0]}</div>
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
                      <span className="font-semibold text-moss">Best</span>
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
      </section>

      {/* Nashik Storage Shortage Map (sorted into Storage) */}
      <section className="rounded-sm border border-border bg-surface p-5">
        <div className="mb-3">
          <h2 className="font-heading text-lg font-semibold text-soil">
            Nashik Storage Shortage Map
          </h2>
        </div>

        <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
          <div className="xl:col-span-7">
            <ColdChainHeatMap blocks={gapHeatmap} buyers={secondaryBuyers} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:col-span-5">
            {gapHeatmap.map((g) => (
              <div key={g.block} className="flex flex-col justify-between rounded-sm border border-border bg-bg p-3.5 text-sm">
                <div className="flex items-center justify-between gap-2 font-bold text-ink">
                  <span className="truncate">{g.block}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${
                      g.gap_severity === 'CRITICAL'
                        ? 'bg-brick-tint text-brick'
                        : g.gap_severity === 'HIGH'
                        ? 'bg-ochre-tint text-ochre'
                        : 'bg-moss-tint text-moss'
                    }`}
                  >
                    {g.gap_severity}
                  </span>
                </div>
                <div className="mt-2 tabular-nums text-sm text-ink-muted">
                  Gap: <strong className="text-brick">{g.gap_q}q/d</strong> ({g.primary_crop})
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Weather, NASA Solar & Real Cold-Room Sensor Archives (sorted into Storage) */}
      <RealDataIntelligencePanel mode="storage" />
    </div>
  );
};

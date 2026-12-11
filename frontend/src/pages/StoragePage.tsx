import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  DoorOpen,
  Droplets,
  PlusCircle,
  Radio,
  Thermometer,
  Warehouse,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RealDataIntelligencePanel } from '../components/twin/RealDataIntelligencePanel';
import { useShelfZeroState } from '../hooks';

export const StoragePage: React.FC = () => {
  const {
    hubs,
    lots,
    virtualMode,
    toggleSensorMode,
    bookStorageSlot,
    sendIotTelemetry,
    setSelectedLotId,
  } = useShelfZeroState();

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
  const [bookLotId, setBookLotId] = useState<string>(bookableLots[0]?.lot_id ?? 'LOT-NSK-101');
  const [bookStatus, setBookStatus] = useState<string | null>(null);

  // Live ESP32 / Sensor Test Bench controls
  const [simNodeId, setSimNodeId] = useState<string>('CHM-PMP-EVAP1');
  const [simTemp, setSimTemp] = useState<number>(27.5);
  const [simRh, setSimRh] = useState<number>(58);
  const [simDoorSec, setSimDoorSec] = useState<number>(180);
  const [iotMsg, setIotMsg] = useState<string | null>(null);

  const handleBookSlot = async () => {
    if (!activeChamber || !bookLotId) return;
    try {
      await bookStorageSlot(bookLotId, activeChamber.chamber_id);
      setBookStatus(`Space reserved for ${bookLotId} in ${activeChamber.name} and saved to crop record.`);
    } catch (err: unknown) {
      setBookStatus(err instanceof Error ? err.message : 'Could not reserve space right now');
    }
  };

  const handlePushEsp32Packet = async () => {
    const res = await sendIotTelemetry({
      node_id: simNodeId,
      temp_c: simTemp,
      rh_pct: simRh,
      door_open_sec: simDoorSec,
      force: !virtualMode,
    });
    if (!res.accepted) {
      setIotMsg(res.reason ?? 'Switch to ESP32 Live mode first to accept external sensor packets.');
    } else {
      setIotMsg(
        `Sensor update received for ${simNodeId} (${simTemp}°C, ${simRh}% RH). Updated batches: ${
          res.affected_lot_ids.join(', ') || 'none'
        }`,
      );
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
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
      {/* LEFT: Nearby Storage Hubs */}
      <div className="flex flex-col space-y-4 xl:col-span-7">
        <div className="flex-1 rounded-sm border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div>
              <div className="flex items-center gap-2">
                <Warehouse className="h-5 w-5 text-soil" />
                <h1 className="font-heading text-2xl font-semibold tracking-tight text-soil">
                  Nearby Storage Rooms &amp; Space
                </h1>
              </div>
              <p className="mt-1 text-base text-ink-muted">
                Check temperature, free space, and reserve room for your crop
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {hubs.map((hub) => (
              <div key={hub.hub_id} className="rounded-sm border border-border bg-bg p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-base font-bold text-soil">
                    {hub.name} ({hub.block})
                  </span>
                  <span className="tabular-nums text-sm text-ink-muted">{hub.hub_id}</span>
                </div>

                <div className={`mt-3 grid grid-cols-1 gap-3 ${hub.chambers.length > 1 ? 'md:grid-cols-2' : ''}`}>
                  {hub.chambers.map((ch) => {
                    const isSelected = ch.chamber_id === activeChamber?.chamber_id;
                    const utilPct = Math.min(100, Math.round((ch.occupied_q / ch.capacity_q) * 100));
                    const chLots = lots
                      .filter((l) => ch.lot_ids.includes(l.lot_id))
                      .sort((a, b) => a.effective_rsl_hours - b.effective_rsl_hours);

                    return (
                      <div
                        key={ch.chamber_id}
                        onClick={() => {
                          setActiveChamberId(ch.chamber_id);
                          setSimNodeId(ch.chamber_id);
                        }}
                        className={`cursor-pointer rounded-sm border bg-surface p-4 transition-colors ${
                          isSelected
                            ? 'border-moss bg-moss-tint/40'
                            : 'border-border hover:border-soil'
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
                            className={`mt-2.5 flex items-center gap-2 rounded-sm border border-l-4 px-3 py-1.5 text-sm font-semibold ${
                              ch.door_open_sec > 120
                                ? 'border-border border-l-brick bg-brick-tint text-brick'
                                : 'border-border border-l-ochre bg-ochre-tint text-ochre'
                            }`}
                          >
                            <DoorOpen className="h-4 w-4 shrink-0" />
                            <span>
                              Door open {ch.door_open_sec}s
                              {ch.door_open_sec > 120 ? ' (too long)' : ' (ok)'}
                            </span>
                          </div>
                        )}

                        {ch.compatibility_warnings.length > 0 && (
                          <div className="mt-2.5 space-y-1.5">
                            {ch.compatibility_warnings.map((w, i) => (
                              <div
                                key={i}
                                className="flex items-start gap-2 rounded-sm border border-border border-l-4 border-l-ochre bg-ochre-tint px-3 py-2 text-sm text-ink"
                              >
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-ochre" />
                                <span>{w}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Stored Crops Sorted by Urgency */}
                        <div className="mt-3 space-y-2">
                          <div className="text-sm font-semibold text-ink-muted">
                            Stored Crops (Sell first → last)
                          </div>
                          {chLots.length === 0 ? (
                            <div className="rounded-sm border border-dashed border-border py-2.5 text-center text-sm text-ink-muted">
                              Space available — ready to book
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
                                className="flex min-h-[44px] w-full items-center justify-between rounded-sm border border-border bg-bg px-3 py-2 text-left text-sm hover:border-soil"
                              >
                                <span className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-sm bg-moss-tint px-2 py-0.5 tabular-nums font-semibold text-moss">
                                    #{idx + 1}
                                  </span>
                                  <span className="tabular-nums font-bold text-ink">{l.lot_id}</span>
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
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* RIGHT: Chamber Telemetry, Sensor Bench & Micro-Storage Booking */}
      <div className="flex flex-col space-y-4 xl:col-span-5">
        <div className="rounded-sm border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h2 className="font-heading text-lg font-semibold text-soil">
                Room Conditions: {activeChamber?.name}
              </h2>
              <p className="text-sm text-ink-muted">
                Source: {virtualMode ? 'Virtual Simulator' : 'Live ESP32 + DHT22 Sensor'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void toggleSensorMode()}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-sm border px-3.5 py-2 text-sm font-semibold ${
                virtualMode
                  ? 'border-soil bg-surface text-soil hover:bg-soil-tint'
                  : 'border-moss bg-moss-tint text-moss'
              }`}
            >
              {virtualMode ? <Radio className="h-4 w-4 text-soil" /> : <Cpu className="h-4 w-4 text-moss" />}
              <span>{virtualMode ? 'Virtual Sim' : 'ESP32 Live'}</span>
            </button>
          </div>

          {activeChamber && (
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className="rounded-sm border border-border bg-bg p-3">
                <div className="flex items-center gap-1.5 text-sm text-ink-muted">
                  <Thermometer className="h-4 w-4 text-soil" /> Temp
                </div>
                <div className="mt-1 tabular-nums text-xl font-bold text-ink">
                  {activeChamber.temp_c}°C
                </div>
              </div>
              <div className="rounded-sm border border-border bg-bg p-3">
                <div className="flex items-center gap-1.5 text-sm text-ink-muted">
                  <Droplets className="h-4 w-4 text-soil" /> Humidity
                </div>
                <div className="mt-1 tabular-nums text-xl font-bold text-ink">
                  {activeChamber.rh_pct}%
                </div>
              </div>
              <div className="rounded-sm border border-border bg-bg p-3">
                <div className="flex items-center gap-1.5 text-sm text-ink-muted">
                  <DoorOpen className="h-4 w-4 text-soil" /> Door Open
                </div>
                <div className="mt-1 tabular-nums text-xl font-bold text-ink">
                  {activeChamber.door_open_sec}s
                </div>
              </div>
            </div>
          )}

          <div className="mt-4 h-56 w-full rounded-sm border border-border bg-bg p-3">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={telemetryData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DCE7D3" />
                <XAxis dataKey="t" stroke="#4E6454" fontSize={12} />
                <YAxis yAxisId="left" stroke="#4E6454" fontSize={12} />
                <YAxis yAxisId="right" orientation="right" stroke="#356B3D" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#DCE7D3',
                    fontSize: '13px',
                  }}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="temp_c"
                  name="Temp (°C)"
                  stroke="#4E6454"
                  strokeWidth={2.2}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="rh_pct"
                  name="RH (%)"
                  stroke="#356B3D"
                  strokeWidth={2.2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* ESP32 Sensor Test Bench */}
        <div className="rounded-sm border border-border bg-surface p-5">
          <div className="flex items-center gap-2 text-lg font-semibold text-soil">
            <Cpu className="h-5 w-5 text-soil" />
            <span>Sensor Test Bench (ESP32 + DHT22)</span>
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            Send a test reading to <code className="tabular-nums text-soil">POST /api/telemetry/ingest</code>.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3 text-base">
            <label className="col-span-2 block font-medium text-ink">
              Sensor Location
              <select
                value={simNodeId}
                onChange={(e) => setSimNodeId(e.target.value)}
                className="mt-1.5 min-h-[48px] w-full rounded-sm border border-border bg-bg px-3 tabular-nums text-sm text-ink"
              >
                <option value="CHM-PMP-EVAP1">CHM-PMP-EVAP1 (Pimpalgaon Evaporative)</option>
                <option value="CHM-PMP-ZECC1">CHM-PMP-ZECC1 (Pimpalgaon ZECC)</option>
                <option value="TRK-01">TRK-01 (Transit Truck — LOT-NSK-104)</option>
                <option value="CHM-LSG-SOL1">CHM-LSG-SOL1 (Lasalgaon Solar Hub)</option>
                <option value="CHM-LSG-AMB1">CHM-LSG-AMB1 (Lasalgaon Onion Chawl)</option>
                <option value="CHM-SNR-COLD1">CHM-SNR-COLD1 (Sinnar Cold Store)</option>
              </select>
            </label>

            <label className="block font-medium text-ink">
              Temp (°C)
              <input
                type="number"
                step={0.5}
                value={simTemp}
                onChange={(e) => setSimTemp(Number(e.target.value))}
                className="mt-1.5 min-h-[48px] w-full rounded-sm border border-border bg-bg px-3 tabular-nums text-base text-ink"
              />
            </label>

            <label className="block font-medium text-ink">
              Humidity (%)
              <input
                type="number"
                step={1}
                value={simRh}
                onChange={(e) => setSimRh(Number(e.target.value))}
                className="mt-1.5 min-h-[48px] w-full rounded-sm border border-border bg-bg px-3 tabular-nums text-base text-ink"
              />
            </label>

            <label className="col-span-2 block font-medium text-ink">
              Door Open Duration (seconds)
              <input
                type="number"
                min={0}
                step={15}
                value={simDoorSec}
                onChange={(e) => setSimDoorSec(Number(e.target.value))}
                className="mt-1.5 min-h-[48px] w-full rounded-sm border border-border bg-bg px-3 tabular-nums text-base text-ink"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {virtualMode && (
              <button
                type="button"
                onClick={() => void toggleSensorMode(false)}
                className="min-h-[48px] rounded-sm border border-soil bg-surface px-4 py-2 text-sm font-semibold text-soil hover:bg-soil-tint"
              >
                1. Enable ESP32 Live Mode
              </button>
            )}
            <button
              type="button"
              onClick={() => void handlePushEsp32Packet()}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-sm bg-moss px-4 py-2 text-base font-semibold text-surface hover:bg-moss-dark"
            >
              <CheckCircle2 className="h-5 w-5" />
              <span>Send Sensor Reading</span>
            </button>
          </div>

          {iotMsg && (
            <div className="mt-3 rounded-sm border border-border bg-moss-tint px-3.5 py-2.5 text-sm font-medium text-moss">
              {iotMsg}
            </div>
          )}
        </div>

        {/* Request Storage Space Card */}
        <div className="flex-1 rounded-sm border border-border bg-surface p-5">
          <div className="flex items-center gap-2 text-lg font-semibold text-soil">
            <PlusCircle className="h-5 w-5 text-soil" />
            <span>Request Storage Space</span>
          </div>
          <div className="mt-3 space-y-3 text-base">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Select crop batch to store"
                value={bookLotId}
                onChange={(e) => setBookLotId(e.target.value)}
                className="min-h-[48px] flex-1 rounded-sm border border-border bg-bg px-3 py-2 tabular-nums text-sm text-ink"
              >
                {bookableLots.map((l) => (
                  <option key={l.lot_id} value={l.lot_id}>
                    {l.lot_id} ({l.crop}, {l.quantity_q}q)
                  </option>
                ))}
              </select>
              <span className="text-sm text-ink-muted">into</span>
              <span className="rounded-sm border border-border bg-soil-tint px-3 py-2.5 tabular-nums text-sm font-semibold text-soil">
                {activeChamber?.name} ({activeChamber?.chamber_id})
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleBookSlot()}
              className="min-h-[48px] w-full rounded-sm bg-moss px-5 py-2 text-base font-semibold text-surface hover:bg-moss-dark"
            >
              Request space
            </button>
          </div>
          {bookStatus && <p className="mt-3 text-base font-medium text-moss">{bookStatus}</p>}
        </div>
      </div>
      </div>

      {/* Weather, NASA Solar & Real Cold-Room Sensor Archives (sorted into Storage) */}
      <RealDataIntelligencePanel mode="storage" />
    </div>
  );
};

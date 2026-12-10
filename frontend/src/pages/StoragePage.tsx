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
      setBookStatus(`Booked ${bookLotId} into ${activeChamber.name} & logged SHA-256 block.`);
    } catch (err: unknown) {
      setBookStatus(err instanceof Error ? err.message : 'Booking failed');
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
      setIotMsg(res.reason ?? 'Switch to ESP32 Live mode first to accept external packets.');
    } else {
      setIotMsg(
        `ESP32 packet ingested on ${simNodeId} (${simTemp}°C, ${simRh}% RH). Affected: ${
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
    <div className="grid grid-cols-1 gap-5 p-4 xl:grid-cols-12">
      {/* LEFT 60% (7 cols): FEFO Chamber Crate Grid + Micro-Storage Sharing */}
      <div className="space-y-4 xl:col-span-7">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
            <div>
              <div className="flex items-center gap-2">
                <Warehouse className="h-5 w-5 text-emerald-400" />
                <h1 className="text-base font-extrabold text-white">
                  Storage Operator FEFO Chamber Console
                </h1>
              </div>
              <p className="text-xs text-slate-400">
                Crate-level FEFO expiry ordering, ethylene/odor conflict diagnostics &amp; village micro-storage sharing
              </p>
            </div>
          </div>

          {/* Hub & Chamber Cards */}
          <div className="mt-4 space-y-4">
            {hubs.map((hub) => (
              <div key={hub.hub_id} className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-sky-300">
                    {hub.name} ({hub.block} Block)
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">{hub.hub_id}</span>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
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
                        className={`cursor-pointer rounded-xl border p-3.5 transition ${
                          isSelected
                            ? 'border-emerald-500/60 bg-emerald-950/20 ring-1 ring-emerald-500/30'
                            : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-extrabold text-white">{ch.name}</div>
                            <span className="font-mono text-[10px] uppercase text-emerald-300">
                              Tier: {ch.storage_tier} • {ch.occupied_q}q / {ch.capacity_q}q ({utilPct}%)
                            </span>
                          </div>

                          <div className="text-right font-mono text-xs">
                            <div className="font-bold text-white">{ch.temp_c}°C</div>
                            <div className="text-[10px] text-sky-300">{ch.rh_pct}% RH</div>
                          </div>
                        </div>

                        {ch.door_open_sec > 0 && (
                          <div
                            className={`mt-2 flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                              ch.door_open_sec > 120
                                ? 'border-rose-500/40 bg-rose-950/40 text-rose-300'
                                : 'border-amber-500/40 bg-amber-950/30 text-amber-300'
                            }`}
                          >
                            <DoorOpen className="h-3.5 w-3.5" />
                            <span>
                              Door Open {ch.door_open_sec}s
                              {ch.door_open_sec > 120 ? ' (>120s limit)' : ' (within 120s limit)'}
                            </span>
                          </div>
                        )}

                        {/* Compatibility Warnings */}
                        {ch.compatibility_warnings.length > 0 && (
                          <div className="mt-2 space-y-1">
                            {ch.compatibility_warnings.map((w, i) => (
                              <div
                                key={i}
                                className="flex items-start gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200"
                              >
                                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
                                <span>{w}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Visual Crate Slots Sorted by FEFO */}
                        <div className="mt-3 space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            FEFO Crate Slots (Dispatch First → Last)
                          </div>
                          {chLots.length === 0 ? (
                            <div className="rounded border border-dashed border-slate-800 py-2 text-center text-[11px] text-slate-500">
                              Empty chamber — ready for micro-storage booking
                            </div>
                          ) : (
                            chLots.map((l, idx) => (
                              <div
                                key={l.lot_id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedLotId(l.lot_id);
                                }}
                                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-[11px] hover:border-emerald-500/40"
                              >
                                <span className="flex items-center gap-1.5">
                                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.2 font-mono text-[10px] font-bold text-emerald-300">
                                    FEFO #{idx + 1}
                                  </span>
                                  <span className="font-mono font-bold text-white">{l.lot_id}</span>
                                  <span className="capitalize text-slate-400">
                                    ({l.crop} {l.quantity_q}q)
                                  </span>
                                </span>
                                <span
                                  className={`font-mono font-bold ${
                                    l.risk_status === 'RED'
                                      ? 'text-rose-400'
                                      : l.risk_status === 'AMBER'
                                      ? 'text-amber-300'
                                      : 'text-emerald-400'
                                  }`}
                                >
                                  {l.rsl_hours.toFixed(0)}h
                                </span>
                              </div>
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

        {/* Micro-Storage Sharing Booking Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-300">
            <PlusCircle className="h-4 w-4" />
            <span>Community Micro-Storage Sharing Booking</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            <select
              value={bookLotId}
              onChange={(e) => setBookLotId(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
            >
              {bookableLots.map((l) => (
                <option key={l.lot_id} value={l.lot_id}>
                  {l.lot_id} ({l.crop}, {l.quantity_q}q)
                </option>
              ))}
            </select>
            <span className="text-slate-400">into selected chamber</span>
            <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 font-mono font-bold text-emerald-300">
              {activeChamber?.name} ({activeChamber?.chamber_id})
            </span>
            <button
              onClick={() => void handleBookSlot()}
              className="rounded-xl bg-emerald-500 px-4 py-2 font-extrabold text-slate-950 hover:bg-emerald-400"
            >
              Book Micro-Storage Slot
            </button>
          </div>
          {bookStatus && <p className="mt-2 text-xs text-emerald-300">{bookStatus}</p>}
        </div>
      </div>

      {/* RIGHT 40% (5 cols): Live Chamber Telemetry Charts + ESP32 Sensor Bench */}
      <div className="space-y-4 xl:col-span-5">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-extrabold text-white">
                Live Chamber Telemetry: {activeChamber?.name}
              </h2>
              <p className="text-[11px] text-slate-400">
                Source: {virtualMode ? 'Deterministic Q10 Virtual Simulator' : 'Live ESP32 + DHT22 Hardware Stream'}
              </p>
            </div>
            <button
              onClick={() => void toggleSensorMode()}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                virtualMode
                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                  : 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
              }`}
            >
              {virtualMode ? <Radio className="h-3.5 w-3.5" /> : <Cpu className="h-3.5 w-3.5 animate-pulse" />}
              <span>{virtualMode ? 'Virtual Sim' : 'ESP32 Live'}</span>
            </button>
          </div>

          {activeChamber && (
            <div className="mt-3 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                <div className="flex items-center gap-1 text-[10px] text-slate-400">
                  <Thermometer className="h-3.5 w-3.5 text-rose-400" /> Temp
                </div>
                <div className="mt-1 font-mono text-lg font-extrabold text-white">
                  {activeChamber.temp_c}°C
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                <div className="flex items-center gap-1 text-[10px] text-slate-400">
                  <Droplets className="h-3.5 w-3.5 text-sky-400" /> Humidity
                </div>
                <div className="mt-1 font-mono text-lg font-extrabold text-white">
                  {activeChamber.rh_pct}%
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                <div className="flex items-center gap-1 text-[10px] text-slate-400">
                  <DoorOpen className="h-3.5 w-3.5 text-amber-400" /> Door Open
                </div>
                <div className="mt-1 font-mono text-lg font-extrabold text-white">
                  {activeChamber.door_open_sec}s
                </div>
              </div>
            </div>
          )}

          <div className="mt-4 h-56 w-full rounded-xl border border-slate-800 bg-slate-950 p-3">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={telemetryData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="t" stroke="#64748b" fontSize={10} />
                <YAxis yAxisId="left" stroke="#f43f5e" fontSize={10} />
                <YAxis yAxisId="right" orientation="right" stroke="#38bdf8" fontSize={10} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    fontSize: '11px',
                  }}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="temp_c"
                  name="Temp (°C)"
                  stroke="#f43f5e"
                  strokeWidth={2.2}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="rh_pct"
                  name="RH (%)"
                  stroke="#38bdf8"
                  strokeWidth={2.2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Interactive ESP32 + DHT22 Webhook Simulator Bench */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
            <Cpu className="h-4 w-4 text-emerald-400" />
            <span>ESP32 + DHT22 Live Webhook Test Bench</span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Test physical sensor payloads against <code className="text-emerald-300">POST /api/telemetry/ingest</code>{' '}
            (firmware included in <code className="text-sky-300">iot_optional/esp32_dht22_node.ino</code>).
          </p>

          <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <label className="col-span-2 block font-semibold text-slate-300">
              Target Sensor Node
              <select
                value={simNodeId}
                onChange={(e) => setSimNodeId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
              >
                <option value="CHM-PMP-EVAP1">CHM-PMP-EVAP1 (Pimpalgaon Evaporative)</option>
                <option value="CHM-PMP-ZECC1">CHM-PMP-ZECC1 (Pimpalgaon ZECC)</option>
                <option value="TRK-01">TRK-01 (Transit Truck — LOT-NSK-104)</option>
                <option value="CHM-LSG-SOL1">CHM-LSG-SOL1 (Lasalgaon Solar Hub)</option>
                <option value="CHM-LSG-AMB1">CHM-LSG-AMB1 (Lasalgaon Onion Chawl)</option>
                <option value="CHM-SNR-COLD1">CHM-SNR-COLD1 (Sinnar Cold Store)</option>
              </select>
            </label>

            <label className="block font-semibold text-slate-300">
              DHT22 Temp (°C)
              <input
                type="number"
                step={0.5}
                value={simTemp}
                onChange={(e) => setSimTemp(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
              />
            </label>

            <label className="block font-semibold text-slate-300">
              DHT22 RH (%)
              <input
                type="number"
                step={1}
                value={simRh}
                onChange={(e) => setSimRh(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
              />
            </label>

            <label className="col-span-2 block font-semibold text-slate-300">
              Reed Switch Door-Open Duration (sec)
              <input
                type="number"
                min={0}
                step={15}
                value={simDoorSec}
                onChange={(e) => setSimDoorSec(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
              />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {virtualMode && (
              <button
                onClick={() => void toggleSensorMode(false)}
                className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
              >
                1. Enable ESP32 Live Mode
              </button>
            )}
            <button
              onClick={() => void handlePushEsp32Packet()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Send ESP32 DHT22 Telemetry Packet</span>
            </button>
          </div>

          {iotMsg && (
            <div className="mt-2.5 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-[11px] text-emerald-300">
              {iotMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowRight,
  Clock,
  Droplets,
  LifeBuoy,
  QrCode,
  Thermometer,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLotDecisions, useShelfZeroState } from '../../hooks';

export const LotDigitalTwinDrawer: React.FC = () => {
  const { lots, selectedLotId, setSelectedLotId, openRescueModalForLot } = useShelfZeroState();
  const navigate = useNavigate();
  const lot = lots.find((l) => l.lot_id === selectedLotId) ?? null;
  const { report, loading } = useLotDecisions(lot?.lot_id ?? null, lot && lot.rsl_hours >= 90 ? 3 : 2);

  if (!lot) return null;

  const margin = lot.effective_rsl_hours - lot.eta_hours;
  const riskColors =
    lot.risk_status === 'RED'
      ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
      : lot.risk_status === 'AMBER'
      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
      : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300';

  const chartData =
    lot.telemetry_history.length > 1
      ? lot.telemetry_history.map((pt, idx) => ({
          tick: `T-${lot.telemetry_history.length - idx}`,
          temp: pt.temp_c,
          rh: pt.rh_pct,
          rsl: pt.rsl_hours,
        }))
      : [
          { tick: 'T-3', temp: lot.temp_c - 0.3, rh: lot.rh_pct + 0.5, rsl: lot.rsl_hours + 0.6 },
          { tick: 'T-2', temp: lot.temp_c - 0.1, rh: lot.rh_pct + 0.2, rsl: lot.rsl_hours + 0.3 },
          { tick: 'Now', temp: lot.temp_c, rh: lot.rh_pct, rsl: lot.rsl_hours },
        ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-slate-800 bg-slate-900 shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-start justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-lg font-extrabold text-white">{lot.lot_id}</span>
              <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${riskColors}`}>
                {lot.risk_status}
              </span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-300">
                Grade {lot.grade}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              {lot.farmer_name} • <span className="capitalize text-slate-200">{lot.crop}</span> •{' '}
              <strong className="text-white">{lot.quantity_q} q</strong> ({lot.quantity_q * 100} kg) •{' '}
              Node: <span className="font-mono text-emerald-300">{lot.location.node_id}</span>
            </p>
          </div>
          <button
            onClick={() => setSelectedLotId(null)}
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Twin Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Live Q10 Biological Clock Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                <Clock className="h-3.5 w-3.5 text-emerald-400" />
                <span>Q10 Bio RSL</span>
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-white">
                {lot.rsl_hours.toFixed(1)}h
              </div>
              <div className="text-[10px] text-slate-400">
                Wall-clock: <strong className="text-slate-200">{lot.effective_rsl_hours.toFixed(1)}h</strong>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                <Thermometer className="h-3.5 w-3.5 text-rose-400" />
                <span>Temp & AF</span>
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-white">
                {lot.temp_c.toFixed(1)}°C
              </div>
              <div className="text-[10px] text-slate-400">
                Decay AF: <strong className="text-amber-300">{lot.acceleration_factor.toFixed(2)}×</strong>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                <Droplets className="h-3.5 w-3.5 text-sky-400" />
                <span>RH & Spoilage</span>
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-white">
                {lot.rh_pct.toFixed(0)}%
              </div>
              <div className="text-[10px] text-slate-400">
                Loss: <strong className="text-rose-300">{lot.spoilage_pct.toFixed(1)}%</strong>
              </div>
            </div>
          </div>

          {/* Survival Margin Bar */}
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">
                Destination: <strong className="text-white">{lot.destination_id}</strong> (ETA{' '}
                {lot.eta_hours.toFixed(1)}h)
              </span>
              <span
                className={`font-mono font-bold ${
                  margin < 12 ? 'text-rose-400' : margin <= 48 ? 'text-amber-300' : 'text-emerald-400'
                }`}
              >
                Margin: {margin >= 0 ? `+${margin.toFixed(1)}h` : `${margin.toFixed(1)}h`}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${
                  lot.risk_status === 'RED'
                    ? 'bg-rose-500'
                    : lot.risk_status === 'AMBER'
                    ? 'bg-amber-400'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.max(8, Math.min(100, (lot.effective_rsl_hours / 72) * 100))}%` }}
              />
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <button
                onClick={() => void openRescueModalForLot(lot.lot_id)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25"
              >
                <LifeBuoy className="h-4 w-4 text-rose-400" />
                <span>Open 4-Tier Rescue Cascade</span>
              </button>
              <button
                onClick={() => {
                  setSelectedLotId(null);
                  navigate(`/passport/${lot.lot_id}`);
                }}
                className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25"
              >
                <QrCode className="h-4 w-4 text-emerald-400" />
                <span>QR Passport</span>
              </button>
            </div>
          </div>

          {/* Live Telemetry Curve */}
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Telemetry & RSL Decay Curve
              </span>
              <span className="font-mono text-[10px] text-slate-500">Tier: {lot.storage_tier}</span>
            </div>
            <div className="h-40 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="tick" stroke="#64748b" fontSize={10} />
                  <YAxis yAxisId="left" stroke="#f43f5e" fontSize={10} />
                  <YAxis yAxisId="right" orientation="right" stroke="#10b981" fontSize={10} />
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
                    dataKey="temp"
                    name="Temp (°C)"
                    stroke="#f43f5e"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="rsl"
                    name="RSL (h)"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Ranked Sell / Store / Process Options */}
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Risk-Adjusted Sell / Store / Process Options (λ=0.35)
              </span>
              {loading && <span className="text-[10px] text-emerald-400">Scoring...</span>}
            </div>
            <div className="space-y-2">
              {(report?.options ?? []).slice(0, 4).map((opt) => (
                <div
                  key={opt.option_id}
                  className={`rounded-lg border p-2.5 text-xs ${
                    opt.blocked
                      ? 'border-slate-800 bg-slate-900/40 opacity-55'
                      : opt.recommended
                      ? 'border-emerald-500/50 bg-emerald-500/10'
                      : 'border-slate-800 bg-slate-900/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">{opt.label}</span>
                    {opt.recommended && (
                      <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                        BEST
                      </span>
                    )}
                    {opt.blocked && (
                      <span className="flex items-center gap-1 text-[10px] font-bold text-rose-400">
                        <AlertOctagon className="h-3 w-3" /> BLOCKED
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">{opt.block_reason ?? opt.reason_code}</p>
                  {!opt.blocked && (
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[11px]">
                      <span className="text-slate-400">
                        P10–P90: ₹{opt.net_value_low_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} – ₹
                        {opt.net_value_high_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </span>
                      <span className="font-bold text-emerald-400">
                        Median ₹{opt.net_value_median_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Inline Scannable QR Preview */}
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 p-3.5">
            <div className="pr-3">
              <div className="text-xs font-bold text-white">SHA-256 Traceability Passport</div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Scan or open full tamper-evident cryptographic chain for buyer & transporter audit.
              </p>
              <button
                onClick={() => {
                  setSelectedLotId(null);
                  navigate(`/passport/${lot.lot_id}`);
                }}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:underline"
              >
                <span>Inspect Full Hash Chain</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="rounded-lg bg-white p-2">
              <QRCodeSVG value={`${window.location.origin}/passport/${lot.lot_id}`} size={72} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

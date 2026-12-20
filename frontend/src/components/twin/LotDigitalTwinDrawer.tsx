import React from 'react';
import { useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLotDecisions, useShelfZeroState } from '../../hooks';
import { Drawer, ModalCloseButton, StatusPill } from '../ui';
import { Icon } from '../ui/Icon';

export const LotDigitalTwinDrawer: React.FC = () => {
  const { lots, selectedLotId, setSelectedLotId, openRescueModalForLot } = useShelfZeroState();
  const navigate = useNavigate();
  const lot = lots.find((l) => l.lot_id === selectedLotId) ?? null;
  const { report, loading, error } = useLotDecisions(lot?.lot_id ?? null, lot && lot.rsl_hours >= 90 ? 3 : 2);

  if (!lot) return null;

  const margin = lot.effective_rsl_hours - lot.eta_hours;
  const hasRealSeries = lot.telemetry_history.length > 1;

  const chartData = hasRealSeries
    ? lot.telemetry_history.map((pt, idx) => ({
        tick: `T-${lot.telemetry_history.length - idx}`,
        temp: pt.temp_c,
        rh: pt.rh_pct,
        rsl: pt.rsl_hours,
      }))
    : [
        { tick: 'Logged', temp: lot.temp_c, rh: lot.rh_pct, rsl: lot.rsl_hours },
      ];

  return (
    <Drawer
      open={Boolean(lot)}
      onClose={() => setSelectedLotId(null)}
      title={`Lot ${lot.lot_id} details`}
    >
      {/* Drawer Header */}
      <div className="flex items-start justify-between border-b border-border px-5 py-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums text-lg font-semibold text-soil">{lot.lot_id}</span>
            <StatusPill status={lot.risk_status} />
            <span className="rounded-sm border border-border bg-soil-tint px-2.5 py-0.5 text-sm font-medium text-soil">
              Grade {lot.grade}
            </span>
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            {lot.farmer_name} • <span className="capitalize text-ink">{lot.crop}</span> •{' '}
            <strong className="text-ink">{lot.quantity_q} q</strong> ({lot.quantity_q * 100} kg) •{' '}
            <span className="tabular-nums text-moss">{lot.location.node_id}</span>
          </p>
        </div>
        <ModalCloseButton onClick={() => setSelectedLotId(null)} label="Close crop details" />
      </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto bg-bg p-5">
          {/* Freshness & Condition Strip */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-sm border border-border bg-surface p-3">
              <div className="text-sm font-medium text-ink-muted">Freshness</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-ink">
                {lot.rsl_hours.toFixed(1)}h
              </div>
              <div className="text-sm text-ink-muted">
                Safe: <strong className="text-ink">{lot.effective_rsl_hours.toFixed(1)}h</strong>
              </div>
            </div>

            <div className="rounded-sm border border-border bg-surface p-3">
              <div className="text-sm font-medium text-ink-muted">Temp</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-ink">
                {lot.temp_c.toFixed(1)}°C
              </div>
              <div className="text-sm text-ink-muted">
                Rate: <strong className="text-ink">{lot.acceleration_factor.toFixed(2)}×</strong>
              </div>
            </div>

            <div className="rounded-sm border border-border bg-surface p-3">
              <div className="text-sm font-medium text-ink-muted">Humidity</div>
              <div className="mt-1 tabular-nums text-xl font-bold text-ink">
                {lot.rh_pct.toFixed(0)}%
              </div>
              <div className="text-sm text-ink-muted">
                Loss: <strong className="text-brick">{lot.spoilage_pct.toFixed(1)}%</strong>
              </div>
            </div>
          </div>

          {/* Survival Margin Bar */}
          <div className="rounded-sm border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-medium text-ink-muted">
                Destination: <strong className="text-ink">{lot.destination_id}</strong> (ETA{' '}
                {lot.eta_hours.toFixed(1)}h)
              </span>
              <span
                className={`tabular-nums font-bold ${
                  margin < 12 ? 'text-brick' : margin <= 48 ? 'text-ochre' : 'text-moss'
                }`}
              >
                Buffer: {margin >= 0 ? `+${margin.toFixed(1)}h` : `${margin.toFixed(1)}h`}
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-sm bg-soil-tint">
              <div
                className={`h-full rounded-sm ${
                  lot.risk_status === 'RED'
                    ? 'bg-brick'
                    : lot.risk_status === 'AMBER'
                    ? 'bg-ochre'
                    : 'bg-moss'
                }`}
                style={{ width: `${Math.max(8, Math.min(100, (lot.effective_rsl_hours / 72) * 100))}%` }}
              />
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void openRescueModalForLot(lot.lot_id)}
                className="flex min-h-[48px] flex-1 items-center justify-center rounded-sm bg-brick px-4 py-2 text-sm font-semibold text-surface hover:bg-soil-dark"
              >
                <span>Save my crop</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedLotId(null);
                  navigate(`/passport/${lot.lot_id}`);
                }}
                className="flex min-h-[48px] items-center rounded-sm border border-soil bg-surface px-4 py-2 text-sm font-semibold text-soil hover:bg-soil-tint"
              >
                <span>Crop record</span>
              </button>
            </div>
          </div>

          {/* Telemetry Curve */}
          <div className="rounded-sm border border-border bg-surface p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-base font-semibold text-soil">
                Temperature &amp; Freshness Trend
              </span>
              <span className="tabular-nums text-xs text-ink-muted">
                {hasRealSeries ? `Storage: ${lot.storage_tier}` : `Single reading · ${lot.storage_tier}`}
              </span>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--sz-border))" />
                  <XAxis dataKey="tick" stroke="rgb(var(--sz-ink-muted))" fontSize={12} />
                  <YAxis yAxisId="left" stroke="rgb(var(--sz-sand))" fontSize={12} unit="°C" />
                  <YAxis yAxisId="right" orientation="right" stroke="rgb(var(--sz-moss))" fontSize={12} unit="h" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgb(var(--sz-surface))',
                      borderColor: 'rgb(var(--sz-border))',
                      color: 'rgb(var(--sz-ink))',
                      fontSize: '13px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line isAnimationActive={false}
                    yAxisId="left"
                    type="monotone"
                    dataKey="temp"
                    name="Temp (°C)"
                    stroke="rgb(var(--sz-sand))"
                    strokeWidth={2}
                    dot={!hasRealSeries}
                  />
                  <Line isAnimationActive={false}
                    yAxisId="right"
                    type="monotone"
                    dataKey="rsl"
                    name="Freshness (h)"
                    stroke="rgb(var(--sz-moss))"
                    strokeWidth={2.5}
                    dot={!hasRealSeries}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Ranked Sell / Store / Process Options */}
          <div className="rounded-sm border border-border bg-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-base font-semibold text-soil">
                Best Sell, Store &amp; Processing Options
              </span>
              {loading && <span className="text-sm text-moss">Checking...</span>}
            </div>
            <div className="space-y-2.5">
              {(report?.options ?? []).slice(0, 4).map((opt) => (
                <div
                  key={opt.option_id}
                  className={`rounded-sm border p-3 text-sm ${
                    opt.blocked
                      ? 'border-border bg-bg opacity-65'
                      : opt.recommended
                      ? 'border-moss bg-moss-tint'
                      : 'border-border bg-surface'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{opt.label}</span>
                    {opt.recommended && (
                      <span className="rounded-sm bg-moss px-2 py-0.5 text-sm font-semibold text-surface">
                        Best
                      </span>
                    )}
                    {opt.blocked && (
                      <span className="text-sm font-semibold text-brick">
                        Not safe
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-ink-muted">{opt.block_reason ?? opt.reason_code}</p>
                  {!opt.blocked && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 tabular-nums text-sm">
                      <span className="text-ink-muted">
                        Range: ₹{opt.net_value_low_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} – ₹
                        {opt.net_value_high_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </span>
                      <span className="font-bold text-moss">
                        Likely ₹{opt.net_value_median_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Inline Scannable QR Preview */}
          <div className="flex items-center justify-between rounded-sm border border-border bg-surface p-4">
            <div className="pr-3">
              <div className="text-base font-semibold text-soil">Safe Record of Your Crop</div>
              <p className="mt-1 text-sm text-ink-muted">
                Scan or open the verified record for buyer and transporter check.
              </p>
              <div className="mt-2 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedLotId(null);
                    navigate(`/intelligence/${lot.lot_id}`);
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-soil hover:underline"
                >
                  <span>Full lot intelligence</span>
                  <Icon name="eye" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedLotId(null);
                    navigate(`/passport/${lot.lot_id}`);
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-moss hover:underline"
                >
                  <span>Open full crop record</span>
                  <Icon name="arrow-right" className="h-4 w-4" />
                </button>
              </div>
            </div>
          {error && (
            <div className="rounded-sm border border-brick bg-brick-tint px-3.5 py-2 text-xs font-semibold text-brick">
              {error}
            </div>
          )}
          <div className="rounded-sm border border-border bg-surface p-2">
            <QRCodeSVG value={`${window.location.origin}/public/verify/${lot.lot_id}`} size={76} />
          </div>
        </div>
      </div>
    </Drawer>
  );
};

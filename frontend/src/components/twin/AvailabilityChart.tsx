import React, { useEffect, useState } from 'react';
import { AlertTriangle, TrendingUp } from 'lucide-react';
import {
  Area,
  ComposedChart,
  CartesianGrid,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useForecast, useShelfZeroState } from '../../hooks';
import type { CropType } from '../../types/shelfzero';

export const AvailabilityChart: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [selectedCrop, setSelectedCrop] = useState<CropType>('tomato');
  const { lots } = useShelfZeroState();
  const { forecast, refetch } = useForecast('all');
  const cropData = forecast?.crops?.[selectedCrop];

  // Refresh availability forecast whenever harvest count changes (new lot logged or demo reset)
  useEffect(() => {
    void refetch();
  }, [lots.length, refetch]);

  const chartRows = (cropData?.days ?? []).map((d) => ({
    date: d.date.slice(5),
    supply_q: d.total_supply_q,
    p10: d.price_low_inr_q,
    p50: d.price_median_inr_q,
    p90: d.price_high_inr_q,
    glut: d.is_glut_day,
  }));

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
            <TrendingUp className="h-4 w-4 text-emerald-400" />
            <span>3–7 Day Supply & P10/P50/P90 Price Forecast</span>
          </div>
          <p className="text-[11px] text-slate-400">
            Agmarknet baseline + live logged harvests + FEFO expiring inventory
          </p>
        </div>

        <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px] font-semibold">
          {(['tomato', 'onion', 'potato'] as CropType[]).map((c) => (
            <button
              key={c}
              onClick={() => setSelectedCrop(c)}
              className={`rounded-md px-2.5 py-1 capitalize transition ${
                selectedCrop === c
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {cropData && cropData.glut_days.length > 0 && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>{cropData.advisory}</span>
        </div>
      )}

      <div className={`mt-3 w-full ${compact ? 'h-44' : 'h-60'}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartRows}>
            <defs>
              <linearGradient id="supplyGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey="date" stroke="#64748b" fontSize={10} />
            <YAxis
              yAxisId="left"
              stroke="#38bdf8"
              fontSize={10}
              tickFormatter={(v: number) => `${v}q`}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              stroke="#10b981"
              fontSize={10}
              tickFormatter={(v: number) => `₹${v}`}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0f172a',
                borderColor: '#334155',
                fontSize: '11px',
                borderRadius: '10px',
              }}
            />
            {cropData && (
              <ReferenceLine
                yAxisId="left"
                y={cropData.glut_threshold_q}
                stroke="#f59e0b"
                strokeDasharray="4 4"
              />
            )}
            <Area
              yAxisId="left"
              type="monotone"
              dataKey="supply_q"
              name="Incoming Supply (q)"
              stroke="#38bdf8"
              fill="url(#supplyGrad)"
              strokeWidth={2}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="p50"
              name="P50 Median (₹/q)"
              stroke="#10b981"
              strokeWidth={2.5}
              dot={{ r: 3 }}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="p90"
              name="P90 High (₹/q)"
              stroke="#34d399"
              strokeDasharray="3 3"
              strokeWidth={1.3}
              dot={false}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="p10"
              name="P10 Low (₹/q)"
              stroke="#f59e0b"
              strokeDasharray="3 3"
              strokeWidth={1.3}
              dot={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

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
    <div className="rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-lg font-bold text-ink">
            <TrendingUp className="h-5 w-5 text-brand" />
            <span>7-Day Supply &amp; Price Outlook</span>
          </div>
          <p className="text-sm text-ink-muted">
            Expected market arrivals and likely price range per quintal
          </p>
        </div>

        <div className="flex rounded-md border border-line bg-canvas p-1 text-sm font-semibold">
          {(['tomato', 'onion', 'potato'] as CropType[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setSelectedCrop(c)}
              className={`min-h-[40px] rounded-md px-3.5 py-1.5 capitalize transition-colors ${
                selectedCrop === c
                  ? 'bg-brand text-white'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {cropData && cropData.glut_days.length > 0 && (
        <div className="mt-3 flex items-start gap-2.5 rounded-md border border-warn-border bg-warn-tint px-4 py-3 text-sm text-warn">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{cropData.advisory}</span>
        </div>
      )}

      <div className={`mt-4 w-full ${compact ? 'h-48' : 'h-64'}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartRows}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E0D8" />
            <XAxis dataKey="date" stroke="#57554E" fontSize={13} />
            <YAxis
              yAxisId="left"
              stroke="#57554E"
              fontSize={13}
              tickFormatter={(v: number) => `${v}q`}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              stroke="#1F4D3A"
              fontSize={13}
              tickFormatter={(v: number) => `₹${v}`}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                borderColor: '#E2E0D8',
                color: '#1C1C19',
                fontSize: '14px',
                borderRadius: '8px',
              }}
            />
            {cropData && (
              <ReferenceLine
                yAxisId="left"
                y={cropData.glut_threshold_q}
                stroke="#8A5A12"
                strokeDasharray="4 4"
              />
            )}
            <Area
              yAxisId="left"
              type="monotone"
              dataKey="supply_q"
              name="Incoming Supply (q)"
              stroke="#57554E"
              fill="#E2E0D8"
              fillOpacity={0.5}
              strokeWidth={2}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="p50"
              name="Likely Price (₹/q)"
              stroke="#1F4D3A"
              strokeWidth={2.5}
              dot={{ r: 3 }}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="p90"
              name="High Price (₹/q)"
              stroke="#4A7C67"
              strokeDasharray="3 3"
              strokeWidth={1.5}
              dot={false}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="p10"
              name="Low Price (₹/q)"
              stroke="#8A5A12"
              strokeDasharray="3 3"
              strokeWidth={1.5}
              dot={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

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
    <div className="rounded-lg border border-border bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-lg font-bold text-soil">
            <TrendingUp className="h-5 w-5 text-soil" />
            <span>7-Day Supply &amp; Price Outlook</span>
          </div>
          <p className="text-sm text-ink-muted">
            Expected market arrivals and likely price range per quintal
          </p>
        </div>

        <div className="flex rounded-md border border-border bg-bg p-1 text-sm font-semibold">
          {(['tomato', 'onion', 'potato'] as CropType[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setSelectedCrop(c)}
              className={`min-h-[40px] rounded-md px-3.5 py-1.5 capitalize transition-colors ${
                selectedCrop === c
                  ? 'bg-moss text-surface'
                  : 'bg-surface text-soil hover:bg-soil-tint'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {cropData && cropData.glut_days.length > 0 && (
        <div className="mt-3 flex items-start gap-2.5 rounded-md border border-border border-l-4 border-l-ochre bg-ochre-tint px-4 py-3 text-sm text-ink">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-ochre" />
          <span>{cropData.advisory}</span>
        </div>
      )}

      <div className={`mt-4 w-full ${compact ? 'h-48' : 'h-64'}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartRows}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E1D8C5" />
            <XAxis dataKey="date" stroke="#6B5B4B" fontSize={13} />
            <YAxis
              yAxisId="left"
              stroke="#6B4A2F"
              fontSize={13}
              tickFormatter={(v: number) => `${v}q`}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              stroke="#3F5D3A"
              fontSize={13}
              tickFormatter={(v: number) => `₹${v}`}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFDF8',
                borderColor: '#E1D8C5',
                color: '#2B2118',
                fontSize: '14px',
                borderRadius: '8px',
              }}
            />
            {cropData && (
              <ReferenceLine
                yAxisId="left"
                y={cropData.glut_threshold_q}
                stroke="#A56A1B"
                strokeDasharray="4 4"
              />
            )}
            <Area
              yAxisId="left"
              type="monotone"
              dataKey="supply_q"
              name="Incoming Supply (q)"
              stroke="#6B4A2F"
              fill="#F0E4D3"
              fillOpacity={0.7}
              strokeWidth={2}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="p50"
              name="Likely Price (₹/q)"
              stroke="#3F5D3A"
              strokeWidth={2.5}
              dot={{ r: 3 }}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="p90"
              name="High Price (₹/q)"
              stroke="#C9A97A"
              strokeDasharray="3 3"
              strokeWidth={1.8}
              dot={false}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="p10"
              name="Low Price (₹/q)"
              stroke="#A56A1B"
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

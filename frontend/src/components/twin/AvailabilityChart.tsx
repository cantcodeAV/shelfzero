import React, { useEffect, useState } from 'react';
import {
  Area,
  ComposedChart,
  CartesianGrid,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState, SkeletonCard } from '../ui';
import { useForecast, useShelfZeroState } from '../../hooks';
import type { CropType } from '../../types/shelfzero';

export const AvailabilityChart: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [selectedCrop, setSelectedCrop] = useState<CropType>('tomato');
  const { lots } = useShelfZeroState();
  const { forecast, loading, error, refetch } = useForecast('all');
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
    <div className="rounded-sm border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold text-soil">
            7-Day Supply &amp; Price Outlook
          </h2>
        </div>

        <div className="flex rounded-full border border-border bg-bg p-1 text-sm font-semibold">
          {(['tomato', 'onion', 'potato'] as CropType[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setSelectedCrop(c)}
              className={`min-h-[40px] rounded-full px-4 py-1.5 capitalize ${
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
        <div className="mt-3 rounded-sm border border-ochre bg-ochre-tint px-4 py-3 text-sm text-ink">
          <strong className="text-ochre">Notice:</strong> {cropData.advisory}
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-sm border border-brick bg-brick-tint px-4 py-2 text-xs font-semibold text-brick">
          {error}
        </div>
      )}

      {loading && chartRows.length === 0 ? (
        <div className="mt-4">
          <SkeletonCard rows={3} />
        </div>
      ) : chartRows.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title="Forecast outlook unavailable"
            description="Select another crop or click refresh to query the 7-day corridor outlook."
          />
        </div>
      ) : (
        <div className={`mt-4 w-full ${compact ? 'h-48' : 'h-64'}`}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartRows}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--sz-border))" />
              <XAxis dataKey="date" stroke="rgb(var(--sz-ink-muted))" fontSize={12} />
              <YAxis
                yAxisId="left"
                stroke="rgb(var(--sz-soil))"
                fontSize={12}
                tickFormatter={(v: number) => `${v}q`}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                stroke="rgb(var(--sz-moss))"
                fontSize={12}
                tickFormatter={(v: number) => `₹${v}`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'rgb(var(--sz-surface))',
                  borderColor: 'rgb(var(--sz-border))',
                  color: 'rgb(var(--sz-ink))',
                  fontSize: '13px',
                  borderRadius: '4px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', color: 'rgb(var(--sz-ink))' }} />
              {cropData && (
                <ReferenceLine
                  yAxisId="left"
                  y={cropData.glut_threshold_q}
                  stroke="#A56A1B"
                  strokeDasharray="4 4"
                  label={{
                    value: `Glut (${cropData.glut_threshold_q}q)`,
                    position: 'insideTopLeft',
                    fill: '#A56A1B',
                    fontSize: 11,
                  }}
                />
              )}
              <Area isAnimationActive={false}
                yAxisId="left"
                type="monotone"
                dataKey="supply_q"
                name="Incoming Supply (q)"
                stroke="rgb(var(--sz-soil))"
                fill="rgb(var(--sz-soil-tint))"
                fillOpacity={0.65}
                strokeWidth={2}
              />
              <Line isAnimationActive={false}
                yAxisId="right"
                type="monotone"
                dataKey="p50"
                name="Likely Price (₹/q)"
                stroke="rgb(var(--sz-moss))"
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
              <Line isAnimationActive={false}
                yAxisId="right"
                type="monotone"
                dataKey="p90"
                name="High Price (₹/q)"
                stroke="#C9A97A"
                strokeDasharray="3 3"
                strokeWidth={1.8}
                dot={false}
              />
              <Line isAnimationActive={false}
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
      )}
    </div>
  );
};

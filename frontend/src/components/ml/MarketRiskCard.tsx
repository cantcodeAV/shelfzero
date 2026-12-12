import React, { useEffect, useMemo, useState } from 'react';
import { shelfZeroApi } from '../../services/api';
import type { CropType, MarketOutlookResponse, MarketOutlookSeries } from '../../types/shelfzero';

/* Price range and risk card backed by the market-r2-v2 models (GET /api/ml/market/outlook).
   Ranges are 80% calibrated ranges (right about 8 times in 10 on past test data).
   The middle value is shown only as a guide: it was not better enough than simple rules to be promoted. */

function friendlyDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function shortDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function marketLabel(s: MarketOutlookSeries): string {
  return s.market === 'MH_STATE' ? 'All Maharashtra (average)' : s.district && s.district !== s.market ? `${s.market} (${s.district})` : s.market;
}

function riskLevel(p: number | null): { label: string; cls: string } {
  if (p === null || Number.isNaN(p)) return { label: 'Not known', cls: 'bg-soil-tint text-soil' };
  if (p >= 0.45) return { label: 'High', cls: 'bg-brick-tint text-brick' };
  if (p >= 0.2) return { label: 'Medium', cls: 'bg-ochre-tint text-ochre' };
  return { label: 'Low', cls: 'bg-moss-tint text-moss' };
}

const inr = (v: number) => `₹${Math.round(v).toLocaleString('en-IN')}`;

export const MarketRiskCard: React.FC<{ crop: CropType }> = ({ crop }) => {
  const [data, setData] = useState<MarketOutlookResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [seriesId, setSeriesId] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    shelfZeroApi
      .getMarketOutlook(crop)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        const list = res.series ?? [];
        const preferred = list.find((s) => s.market === 'Lasalgaon') ?? list.find((s) => s.market === 'MH_STATE') ?? list[0];
        setSeriesId(preferred?.series ?? '');
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [crop]);

  const series = useMemo(() => (data?.series ?? []).find((s) => s.series === seriesId), [data, seriesId]);

  if (failed || (data && !data.available)) {
    return (
      <div className="rounded-sm border border-border bg-surface p-4 text-sm text-ink-muted">
        Price range and risk check is not available right now.
      </div>
    );
  }
  if (!data || !series) return null;

  const crash = riskLevel(series.p_crash_7d);
  const glut = riskLevel(series.p_glut_7d);
  const last = series.days[series.days.length - 1];

  return (
    <div className="rounded-sm border border-border bg-surface p-4" data-testid="market-risk-card">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-soil">Safe Price Range &amp; Risk This Week</h3>
          <p className="mt-0.5 text-sm text-ink-muted">
            Price was {inr(series.price_today_inr_q)}/q on {friendlyDate(series.as_of)}. In 7 days it will most likely be
            between <span className="font-semibold text-ink tabular-nums">{inr(last.p10)}</span> and{' '}
            <span className="font-semibold text-ink tabular-nums">{inr(last.p90)}</span> per quintal.
          </p>
        </div>
        <select
          value={seriesId}
          onChange={(e) => setSeriesId(e.target.value)}
          className="min-h-[44px] rounded-full border border-border bg-bg px-4 text-sm font-semibold text-soil"
          aria-label="Choose market"
        >
          {(data.series ?? []).map((s) => (
            <option key={s.series} value={s.series}>
              {marketLabel(s)}
            </option>
          ))}
        </select>
      </div>

      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex items-center justify-between rounded-sm border border-border bg-bg px-4 py-3">
          <span className="text-sm font-semibold text-soil">Chance of a big price drop (15% or more)</span>
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${crash.cls}`}>{crash.label}</span>
        </div>
        <div className="flex items-center justify-between rounded-sm border border-border bg-bg px-4 py-3">
          <span className="text-sm font-semibold text-soil">Chance of too much crop arriving at market</span>
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${glut.cls}`}>{glut.label}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-sm border border-border bg-bg sm:grid-cols-4 sm:divide-x lg:grid-cols-7 lg:divide-y-0">
        {series.days.map((d) => (
          <div key={d.date} className="flex flex-col p-3">
            <span className="text-sm font-semibold text-soil">{shortDate(d.date)}</span>
            <span className="mt-1 tabular-nums text-sm font-semibold text-ink">
              {inr(d.p10)} to {inr(d.p90)}
            </span>
          </div>
        ))}
      </div>

      <p className="mt-3 text-xs text-ink-muted">
        Based on market records up to {friendlyDate(series.as_of)}. These ranges were right about 8 times in 10 on past
        data. Use them as a guide, not a promise.
      </p>
    </div>
  );
};

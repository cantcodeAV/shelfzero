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
    <div className="rounded-[16px] bg-moss-tint/55 p-5" data-testid="market-risk-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-heading text-base font-bold text-ink">Price &amp; Risk Guide (Next 7 Days)</h3>
            {data.is_stale !== false && (
              <span className="rounded-[6px] border border-ochre/40 bg-ochre-tint px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ochre">
                Historical Archive ({friendlyDate(series.as_of)})
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            {data.is_stale !== false ? 'Archive baseline' : 'Observed'} {inr(series.price_today_inr_q)}/q on {friendlyDate(series.as_of)} · Expected week range:{' '}
            <strong className="text-ink tabular-nums">{inr(last.p10)} – {inr(last.p90)}/q</strong>
          </p>
        </div>
        <select
          value={seriesId}
          onChange={(e) => setSeriesId(e.target.value)}
          className="min-h-[40px] rounded-[10px] border border-border/80 bg-surface px-3.5 text-xs font-semibold text-ink shadow-xs"
          aria-label="Choose market"
        >
          {(data.series ?? []).map((s) => (
            <option key={s.series} value={s.series}>
              {marketLabel(s)}
            </option>
          ))}
        </select>
      </div>

      {/* Quiet Horizontal Risk Strip */}
      <div className="mt-3.5 flex flex-wrap items-center gap-3 text-xs">
        <span className="inline-flex items-center gap-2 rounded-[8px] bg-surface px-3 py-1.5 font-medium text-ink shadow-xs">
          <span>Price Drop Risk (15%+):</span>
          <strong className={`rounded-[6px] px-2 py-0.5 ${crash.cls}`}>{crash.label}</strong>
        </span>
        <span className="inline-flex items-center gap-2 rounded-[8px] bg-surface px-3 py-1.5 font-medium text-ink shadow-xs">
          <span>Heavy Arrival Risk:</span>
          <strong className={`rounded-[6px] px-2 py-0.5 ${glut.cls}`}>{glut.label}</strong>
        </span>
      </div>

      {/* Progressive Disclosure: 7-Day Daily Breakdown */}
      <details className="mt-3 text-xs">
        <summary className="cursor-pointer font-semibold text-moss hover:text-moss-dark">
          View 7-day expected price range breakdown ▼
        </summary>
        <div className="mt-2.5 grid grid-cols-2 divide-y divide-border/60 overflow-hidden rounded-[12px] border border-border/75 bg-surface sm:grid-cols-4 sm:divide-x lg:grid-cols-7 lg:divide-y-0">
          {series.days.map((d) => (
            <div key={d.date} className="flex flex-col p-2.5">
              <span className="font-semibold text-soil">{shortDate(d.date)}</span>
              <span className="mt-0.5 tabular-nums font-semibold text-ink">
                {inr(d.p10)}–{inr(d.p90)}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-ink-muted">
          Based on historical market records up to {friendlyDate(series.as_of)} (modeled CQR estimate ~80% historical coverage — guide only, not a guarantee).
        </p>
      </details>
    </div>
  );
};

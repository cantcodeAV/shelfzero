import React, { useCallback, useEffect, useState } from 'react';
import { Breadcrumbs, Button, Card, EmptyState, ErrorState, PageHeader, SkeletonCard, StatusPill } from '../components/ui';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';

export const WeatherIntelligencePage: React.FC = () => {
  const { tickCount } = useShelfZeroState();
  const { language } = useSiteLanguage();
  const [data, setData] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRetry = false) => {
    if (isRetry) {
      setRetrying(true);
    }
    try {
      const res = await shelfZeroApi.getWeatherIntelligence();
      setData(res);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load weather intelligence');
    } finally {
      setLoading(false);
      setRetrying(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load, tickCount]);

  if (loading && !data) {
    return (
      <div className="w-full space-y-5 p-4 sm:p-6">
        <PageHeader title="Weather Intelligence & Early Warnings" subtitle="Loading corridor weather observations..." />
        <SkeletonCard rows={3} />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <SkeletonCard rows={4} />
          <SkeletonCard rows={4} />
          <SkeletonCard rows={4} />
        </div>
      </div>
    );
  }

  if (!loading && !data && error) {
    return (
      <div className="w-full space-y-5 p-4 sm:p-6">
        <PageHeader
          title="Weather Intelligence & Early Warnings"
          subtitle="Real-time Open-Meteo & NASA POWER conditions mapped to farmer lots, hubs, and transport routes."
          action={
            <Button variant="primary" disabled={retrying} onClick={() => void load(true)}>
              {retrying ? 'Retrying...' : 'Retry Weather Check'}
            </Button>
          }
        />
        <ErrorState
          variant="card"
          title="Weather service request failed — hazard status unknown"
          message={`${error}. No weather observations are currently loaded; do not assume routes or crops are hazard-free until weather connectivity recovers.`}
          onRetry={() => void load(true)}
          retryLabel={retrying ? 'Retrying...' : 'Retry Weather Request'}
        />
      </div>
    );
  }

  const hubs: Record<string, any>[] = data?.hubs ?? [];
  const warnings: Record<string, any>[] = data?.warnings ?? [];
  const lotImpacts: Record<string, any>[] = data?.lot_impacts ?? [];
  const storageImpacts: Record<string, any>[] = data?.storage_impacts ?? [];
  const tripImpacts: Record<string, any>[] = data?.trip_impacts ?? [];

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <Breadcrumbs items={[{ label: 'Intelligence', to: '/' }, { label: 'Weather Intelligence & Early Warnings' }]} />
      <PageHeader
        title="Weather Intelligence & Early Warnings"
        subtitle="Real-time Open-Meteo & NASA POWER conditions mapped to farmer lots, hubs, and transport routes."
        action={
          <Button variant="secondary" disabled={retrying} onClick={() => void load(true)}>
            {retrying ? 'Refreshing...' : 'Refresh Weather'}
          </Button>
        }
      />

      {error && data && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-brick bg-brick-tint p-3 text-sm font-semibold text-brick"
        >
          <span>
            Live weather refresh failed ({error}) — showing last fetched conditions below.
          </span>
          <Button variant="secondary" disabled={retrying} onClick={() => void load(true)}>
            {retrying ? 'Retrying...' : 'Retry'}
          </Button>
        </div>
      )}

      {/* Honest Data Provenance & Live vs Offline Snapshot Banner */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill
              status={data?.has_live_api_data ? 'GREEN' : 'AMBER'}
              label={data?.has_live_api_data ? 'LIVE_OPEN_METEO_API' : 'OFFLINE_PACK_SNAPSHOT (2026-12-10 · STALE FALLBACK)'}
            />
            <span className="text-xs font-semibold text-ink-muted">
              Generated: {data?.generated_at_utc ? new Date(String(data.generated_at_utc)).toLocaleString() : '-'}
            </span>
          </div>
          <p className="text-xs text-ink-muted">{data?.provenance_note}</p>
        </div>
      </Card>

      {/* Active Early Warnings */}
      <Card title={`Active Early Warnings (${warnings.length})`}>
        {warnings.length === 0 ? (
          <EmptyState
            title="No severe weather hazards detected"
            description="All monitored lots and corridor routes are within nominal temperature, rainfall, and wind thresholds."
          />
        ) : (
          <div className="space-y-3">
            {warnings.map((w) => (
              <div
                key={w.warning_id}
                className="rounded-[12px] border border-ochre/70 bg-ochre-tint/40 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StatusPill
                      status={w.severity === 'HIGH' ? 'RED' : 'AMBER'}
                      label={`${w.scope} • ${w.severity}`}
                    />
                    <span className="text-sm font-bold text-ink">{w.location_name}</span>
                    <span className="font-mono text-xs text-ink-muted">{w.entity_id}</span>
                  </div>
                  <span className="text-xs text-ink-muted">
                    {w.data_type} • Age: {Math.round((w.freshness_seconds ?? 0) / 60)}m • {w.source}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-medium text-ink">
                  {language === 'mr' && w.summary_mr
                    ? w.summary_mr
                    : language === 'hi' && w.summary_hi
                      ? w.summary_hi
                      : w.summary}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Corridor Hubs Weather & Wet-Bulb Cooling */}
      <Card title={`Corridor Weather Stations (${hubs.length})`}>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {hubs.map((h) => {
            const c = h.current ?? {};
            const s = h.short_term_summary ?? {};
            const sol = h.solar_intelligence ?? {};
            return (
              <div key={h.hub_key} className="space-y-2.5 rounded-[14px] border border-border/80 bg-bg/60 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-ink">{h.name}</div>
                    <div className="text-xs text-ink-muted">
                      {h.district} • ({h.lat}, {h.lon})
                    </div>
                  </div>
                  <StatusPill
                    status={h.is_live_api ? 'GREEN' : 'AMBER'}
                    label={h.is_live_api ? 'OBSERVED LIVE' : 'SNAPSHOT'}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded bg-surface p-2">
                    <div className="text-ink-muted">Temp / RH</div>
                    <div className="font-bold text-ink">
                      {c.temp_c}°C • {c.rh_pct}%
                    </div>
                  </div>
                  <div className="rounded bg-surface p-2">
                    <div className="text-ink-muted">Wind / Rain</div>
                    <div className="font-bold text-ink">
                      {c.wind_kmh} km/h • {c.precip_mm} mm
                    </div>
                  </div>
                  <div className="rounded bg-surface p-2">
                    <div className="text-ink-muted">ZECC / Dew Pt</div>
                    <div className="font-bold text-ink">
                      {c.zecc_temp_c}°C • {c.dew_point_c}°C
                    </div>
                  </div>
                  <div className="rounded bg-surface p-2">
                    <div className="text-ink-muted">Solar (NASA POWER)</div>
                    <div className="font-bold text-ink">
                      {sol.recent_30d_kwh_m2_day ?? '-'} kWh/m2
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-ink-muted">
                  Observed: {h.observed_at} • Next 48h Rain: {s.next_48h_precip_mm} mm • Source: {h.source}
                </div>
                {h.stale_disclosure && (
                  <div className="text-[11px] font-medium text-ochre">{h.stale_disclosure}</div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Lot Impact & Transport / Storage Links */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={`Weather Impact on Active Lots (${lotImpacts.length})`}>
          {lotImpacts.length === 0 ? (
            <EmptyState title="No lots in scope" description="Log a batch to see ambient weather impact on freshness." />
          ) : (
            <div className="space-y-2">
              {lotImpacts.map((l) => (
                <div key={l.lot_id} className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-bg p-2.5 text-sm">
                  <div>
                    <span className="font-mono font-bold text-ink">{l.lot_id}</span>
                    <span className="ml-2 text-xs text-ink-muted">{l.location_name}</span>
                  </div>
                  <div className="text-xs font-semibold">
                    Exposure {l.effective_exposure_temp_c}°C • Freshness Δ{' '}
                    <span className={l.weather_rsl_delta_hours < 0 ? 'text-brick' : 'text-moss'}>
                      {l.weather_rsl_delta_hours > 0 ? `+${l.weather_rsl_delta_hours}` : l.weather_rsl_delta_hours}h
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title={`Facilities (${storageImpacts.length}) & Trips (${tripImpacts.length})`}>
          <div className="space-y-2 text-xs">
            {storageImpacts.map((s) => (
              <div key={s.hub_id} className="flex items-center justify-between rounded-sm border border-border bg-bg p-2.5">
                <span className="font-bold text-ink">{s.hub_name}</span>
                <span className="text-ink-muted">
                  Ambient {s.ambient_temp_c}°C / {s.ambient_rh_pct}% • ZECC Limit {s.zecc_limit_temp_c}°C
                </span>
              </div>
            ))}
            {tripImpacts.map((t) => (
              <div key={t.truck_id} className="flex items-center justify-between rounded-sm border border-border bg-bg p-2.5">
                <span className="font-mono font-bold text-ink">
                  {t.truck_id} → {t.destination_id}
                </span>
                <span className="text-ink-muted">
                  48h Rain: {t.precip_48h_mm}mm • Wind: {t.wind_kmh} km/h
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};

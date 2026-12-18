import React, { useCallback, useEffect, useState } from 'react';
import { Breadcrumbs, Button, Drawer, EmptyState, ErrorState, Icon, ModalCloseButton, PageHeader, SkeletonCard, StatusPill } from '../components/ui';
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
  const [techOpen, setTechOpen] = useState(false);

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
      <div className="sz-shell">
        <PageHeader title="Corridor Weather" subtitle="Checking Nashik, Niphad & Pune forecasts..." />
        <SkeletonCard rows={3} />
      </div>
    );
  }

  if (!loading && !data && error) {
    return (
      <div className="sz-shell">
        <PageHeader
          title="Corridor Weather"
          subtitle="Crop heat & transport disruption outlook along your harvest corridor."
          action={
            <Button variant="primary" disabled={retrying} onClick={() => void load(true)}>
              {retrying ? 'Retrying...' : 'Retry Weather Check'}
            </Button>
          }
        />
        <ErrorState
          variant="card"
          title="Weather check unavailable"
          message={`${error}. No weather observations are currently loaded; check conditions again before dispatch.`}
          onRetry={() => void load(true)}
          retryLabel={retrying ? 'Retrying...' : 'Retry'}
        />
      </div>
    );
  }

  const hubs: Record<string, any>[] = data?.hubs ?? [];
  const warnings: Record<string, any>[] = data?.warnings ?? [];
  const lotImpacts: Record<string, any>[] = data?.lot_impacts ?? [];
  const storageImpacts: Record<string, any>[] = data?.storage_impacts ?? [];
  const tripImpacts: Record<string, any>[] = data?.trip_impacts ?? [];
  const leadWarning = warnings[0];

  return (
    <div className="sz-shell">
      <Breadcrumbs items={[{ label: 'Intelligence', to: '/' }, { label: 'Corridor Weather' }]} />
      <PageHeader
        eyebrow={data?.has_live_api_data ? 'Live Weather Feed' : 'Cached Weather Snapshot'}
        title="Corridor Weather & Early Warnings"
        subtitle="See heat exposure on your crops, evaporative cooling limits, and rain risks before dispatch."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill
              status={data?.has_live_api_data ? 'GREEN' : 'AMBER'}
              label={data?.has_live_api_data ? 'Live Open-Meteo' : 'Offline Snapshot'}
            />
            <button
              type="button"
              onClick={() => setTechOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] border border-border bg-surface px-3.5 text-xs font-semibold text-ink-muted hover:border-moss hover:text-ink"
            >
              <Icon name="info" className="h-3.5 w-3.5" />
              <span>Sources &amp; Timestamps</span>
            </button>
            <Button variant="secondary" disabled={retrying} onClick={() => void load(true)}>
              {retrying ? 'Refreshing...' : 'Refresh'}
            </Button>
          </div>
        }
      />

      {error && data && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-[14px] bg-brick-tint px-4 py-3 text-xs font-semibold text-brick">
          <span>Live refresh failed ({error}) — showing cached observations below.</span>
          <Button variant="secondary" size="sm" disabled={retrying} onClick={() => void load(true)}>
            Retry
          </Button>
        </div>
      )}

      {/* ONE FOCAL WEATHER HAZARD STAGE */}
      {leadWarning ? (
        <section className="overflow-hidden rounded-[22px] bg-ochre-tint/45 ring-1 ring-inset ring-ochre/45">
          <div className="flex flex-col gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <StatusPill status={leadWarning.severity === 'HIGH' ? 'RED' : 'AMBER'} label={`${leadWarning.severity} RISK · ${leadWarning.location_name}`} />
                <span className="font-mono text-xs text-ink-muted">{leadWarning.entity_id}</span>
              </div>
              <h2 className="font-heading text-lg font-extrabold text-ink sm:text-xl">
                {language === 'mr' && leadWarning.summary_mr
                  ? leadWarning.summary_mr
                  : language === 'hi' && leadWarning.summary_hi
                    ? leadWarning.summary_hi
                    : leadWarning.summary}
              </h2>
            </div>
            <span className="shrink-0 font-mono text-xs font-bold text-ink-muted">
              {warnings.length} active alert{warnings.length === 1 ? '' : 's'}
            </span>
          </div>
          {warnings.length > 1 && (
            <div className="divide-y divide-ochre/25 border-t border-ochre/25 bg-surface/65">
              {warnings.slice(1).map((w) => (
                <div key={w.warning_id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-ink">{w.location_name}:</span>
                    <span className="text-ink-muted">
                      {language === 'mr' && w.summary_mr ? w.summary_mr : language === 'hi' && w.summary_hi ? w.summary_hi : w.summary}
                    </span>
                  </div>
                  <StatusPill status={w.severity === 'HIGH' ? 'RED' : 'AMBER'} label={w.severity} />
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="flex items-center justify-between rounded-[20px] bg-moss-tint/50 px-6 py-4 ring-1 ring-inset ring-moss/25">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-moss-dark">Corridor Outlook Clear</div>
            <div className="mt-0.5 font-heading text-lg font-bold text-ink">
              No severe heat, rain, or wind disruptions active along farm routes.
            </div>
          </div>
          <StatusPill status="GREEN" label="Clear" />
        </section>
      )}

      {/* CARDLESS HAIRLINE CORRIDOR STATIONS STRIP */}
      <section className="overflow-hidden rounded-[22px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
        <div className="flex items-center justify-between border-b border-border/70 px-6 py-4">
          <h3 className="font-heading text-base font-bold text-ink">Corridor Hubs ({hubs.length})</h3>
          <span className="text-xs text-ink-muted">Temperature, humidity &amp; 48-hour rainfall</span>
        </div>
        <div className="grid grid-cols-1 divide-y divide-border/70 md:grid-cols-3 md:divide-x md:divide-y-0">
          {hubs.map((h) => {
            const c = h.current ?? {};
            const s = h.short_term_summary ?? {};
            return (
              <div key={h.hub_key} className="space-y-3 p-6">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-heading text-base font-bold text-ink">{h.name}</div>
                    <div className="text-xs text-ink-muted">{h.district}</div>
                  </div>
                  <StatusPill status={h.is_live_api ? 'GREEN' : 'AMBER'} label={h.is_live_api ? 'Live' : 'Snapshot'} />
                </div>

                <div className="flex items-baseline gap-3">
                  <span className="sz-num text-4xl font-extrabold text-ink">{c.temp_c}°C</span>
                  <span className="sz-num text-lg font-bold text-moss-dark">{c.rh_pct}% RH</span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/60 pt-3 text-xs text-ink-muted tabular-nums">
                  <span>Wind <strong className="text-ink">{c.wind_kmh} km/h</strong></span>
                  <span>Rain 48h <strong className="text-ink">{s.next_48h_precip_mm} mm</strong></span>
                  <span>ZECC <strong className="text-ink">{c.zecc_temp_c}°C</strong></span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* QUIET 2-COLUMN CROP & ROUTE IMPACTS */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="overflow-hidden rounded-[20px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
          <div className="border-b border-border/70 px-5 py-4">
            <h3 className="font-heading text-base font-bold text-ink">Impact on Harvest Batches ({lotImpacts.length})</h3>
          </div>
          {lotImpacts.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No active batches in scope" description="Log a crop batch to see temperature impact." />
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {lotImpacts.map((l) => (
                <div key={l.lot_id} className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm">
                  <div>
                    <span className="font-mono font-bold text-ink">{l.lot_id}</span>
                    <span className="ml-2 text-xs text-ink-muted">{l.location_name}</span>
                  </div>
                  <div className="sz-num text-xs font-bold">
                    <span className="mr-2 text-ink-muted">{l.effective_exposure_temp_c}°C</span>
                    <span className={l.weather_rsl_delta_hours < 0 ? 'text-brick' : 'text-moss'}>
                      {l.weather_rsl_delta_hours > 0 ? `+${l.weather_rsl_delta_hours}` : l.weather_rsl_delta_hours}h
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-[20px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
          <div className="border-b border-border/70 px-5 py-4">
            <h3 className="font-heading text-base font-bold text-ink">
              Cooling Hubs ({storageImpacts.length}) &amp; Dispatch Routes ({tripImpacts.length})
            </h3>
          </div>
          <div className="divide-y divide-border/70 text-xs">
            {storageImpacts.map((s) => (
              <div key={s.hub_id} className="flex items-center justify-between px-5 py-3.5">
                <span className="font-bold text-ink">{s.hub_name}</span>
                <span className="sz-num text-ink-muted">
                  {s.ambient_temp_c}°C / {s.ambient_rh_pct}% · ZECC limit {s.zecc_limit_temp_c}°C
                </span>
              </div>
            ))}
            {tripImpacts.map((t) => (
              <div key={t.truck_id} className="flex items-center justify-between px-5 py-3.5">
                <span className="font-mono font-bold text-ink">{t.truck_id} → {t.destination_id}</span>
                <span className="sz-num text-ink-muted">
                  Rain {t.precip_48h_mm}mm · Wind {t.wind_kmh} km/h
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* PROVENANCE & TECHNICAL METADATA DRAWER */}
      <Drawer open={techOpen} onClose={() => setTechOpen(false)} title="Weather Sources & Station Details" maxWidthClass="max-w-lg">
        <div className="flex h-full flex-col overflow-y-auto bg-surface p-5 sm:p-6">
          <div className="flex items-center justify-between border-b border-border/70 pb-3">
            <h2 className="font-heading text-lg font-bold text-ink">Weather Provenance &amp; Logs</h2>
            <ModalCloseButton onClick={() => setTechOpen(false)} />
          </div>
          <div className="mt-4 space-y-4 text-xs text-ink-muted">
            <div className="rounded-[12px] bg-wash p-3.5 text-ink">
              <div className="font-bold">Feed Status: {data?.has_live_api_data ? 'LIVE_OPEN_METEO_API' : 'OFFLINE_PACK_SNAPSHOT'}</div>
              <div className="mt-1">Generated: {data?.generated_at_utc ? new Date(String(data.generated_at_utc)).toLocaleString() : '-'}</div>
              {data?.provenance_note && <div className="mt-1 text-ink-muted">{data.provenance_note}</div>}
            </div>
            {hubs.map((h) => (
              <div key={h.hub_key} className="rounded-[12px] border border-border/75 p-3">
                <div className="font-bold text-ink">{h.name} ({h.lat}, {h.lon})</div>
                <div className="mt-1">Observed: {h.observed_at} · Source: {h.source}</div>
                <div>Dew Pt: {h.current?.dew_point_c}°C · Solar 30d: {h.solar_intelligence?.recent_30d_kwh_m2_day ?? '-'} kWh/m2</div>
                {h.stale_disclosure && <div className="mt-1 text-ochre">{h.stale_disclosure}</div>}
              </div>
            ))}
          </div>
        </div>
      </Drawer>
    </div>
  );
};

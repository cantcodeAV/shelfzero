import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { Breadcrumbs, Button, Card, CropVisual, ErrorState, Input, MetricStrip, PageHeader, Select, StatusBadge, StatusPill, ToastBanner } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { ChamberHealthResponse, StorageCropSetting } from '../../types/shelfzero';

const CROP_BIO_RULES: Record<string, string> = {
  tomato: 'Keep >= 10°C (chilling injury below 10°C) · Isolate from ethylene producers',
  onion: 'Keep dry (60–75% RH optimal) · Store separately from odor-sensitive crops',
  potato: '8–14°C cool ventilated vault · Keep away from ripe tomato ethylene',
};

export const StorageDetailsPage: React.FC = () => {
  const { authSession, hubs, providerIds, setProviderId, tickCount } = useShelfZeroState();
  const activeHubId =
    authSession?.role === 'storage' && authSession?.org_id ? authSession.org_id : providerIds.hubId;
  const hub = hubs.find((h) => h.hub_id === activeHubId) ?? hubs[0];

  const isLockedOrg = Boolean(authSession?.role === 'storage' && authSession?.org_id);
  const [settings, setSettings] = useState<StorageCropSetting[]>([]);
  const [dirtyHubId, setDirtyHubId] = useState<string | null>(null);
  const [selectedChamberId, setSelectedChamberId] = useState<string>('');
  const [chamberHealth, setChamberHealth] = useState<ChamberHealthResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isDirty = Boolean(hub && dirtyHubId === hub.hub_id);

  const loadSettings = useCallback(async (force = false) => {
    if (!hub) return;
    if (!force && dirtyHubId === hub.hub_id) return;
    try {
      const data = await shelfZeroApi.getHubSettings(hub.hub_id);
      setSettings(data);
      if (force) setDirtyHubId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load hub settings');
    }
  }, [hub, dirtyHubId]);

  useEffect(() => {
    void loadSettings(false);
  }, [loadSettings, tickCount]);

  const activeChamberId =
    (hub && hub.chambers.some((c) => c.chamber_id === selectedChamberId)
      ? selectedChamberId
      : hub?.chambers[0]?.chamber_id) ?? '';

  useEffect(() => {
    if (!activeChamberId) {
      setChamberHealth(null);
      return;
    }
    let cancelled = false;
    shelfZeroApi
      .getChamberHealth(activeChamberId)
      .then((res) => {
        if (!cancelled) setChamberHealth(res);
      })
      .catch(() => {
        if (!cancelled) setChamberHealth(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeChamberId, tickCount]);

  if (!hub) return null;

  const totalCapacity = hub.chambers.reduce((s, c) => s + c.capacity_q, 0);
  const totalOccupied = hub.chambers.reduce((s, c) => s + c.occupied_q, 0);
  const totalReserved = hub.chambers.reduce((s, c) => s + (c.reserved_q ?? 0), 0);
  const totalFree = Math.max(
    0,
    Number((totalCapacity - totalOccupied - totalReserved).toFixed(1)),
  );
  const avgTemp = hub.chambers.length
    ? (hub.chambers.reduce((s, c) => s + c.temp_c, 0) / hub.chambers.length).toFixed(1)
    : '14.0';
  const avgRh = hub.chambers.length
    ? Math.round(hub.chambers.reduce((s, c) => s + c.rh_pct, 0) / hub.chambers.length)
    : 85;
  const storageTypes = Array.from(new Set(hub.chambers.map((c) => c.storage_tier))).join(', ');

  const handleToggle = (crop: string) => {
    setDirtyHubId(hub.hub_id);
    setSettings((prev) =>
      prev.map((s) => (s.crop === crop ? { ...s, accepted: !s.accepted } : s)),
    );
  };

  const handlePriceChange = (crop: string, val: string) => {
    const num = Number(val);
    setDirtyHubId(hub.hub_id);
    setSettings((prev) =>
      prev.map((s) =>
        s.crop === crop ? { ...s, price_inr_per_q: Number.isNaN(num) ? 0 : num } : s,
      ),
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await shelfZeroApi.updateHubSettings(hub.hub_id, settings);
      setSettings(updated);
      setDirtyHubId(null);
      setNotice('Crop acceptance and tariff settings saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <Breadcrumbs items={[{ label: 'Storage Facility', to: '/store/details' }, { label: 'Capacity & Rates' }]} />
      <PageHeader
        eyebrow="Facility Operations"
        title="Storage Details"
        subtitle="Proportional capacity allocation, simulated chamber conditions, and crop tariff management."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/store/bookings"
              className="inline-flex min-h-[40px] items-center rounded-[10px] border border-moss/40 bg-moss-tint px-3.5 text-sm font-semibold text-moss-dark transition-colors hover:bg-moss hover:text-surface"
            >
              Manage Bookings →
            </Link>
            {isLockedOrg ? (
              <span className="inline-flex min-h-[40px] items-center gap-2 rounded-[10px] border border-border bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs">
                <span>{hub.name} ({hub.block})</span>
                {isDirty && <StatusBadge tone="warning" label="Unsaved" />}
              </span>
            ) : (
              <Select
                aria-label="Viewing as storage hub"
                value={hub.hub_id}
                onChange={(e) => {
                  setDirtyHubId(null);
                  setProviderId('hubId', e.target.value);
                }}
                wrapperClassName="min-w-[230px]"
                options={hubs.map((h) => ({ value: h.hub_id, label: `${h.name} (${h.block})` }))}
              />
            )}
          </div>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadSettings(true)} />}
      {notice && (
        <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      <MetricStrip
        columns={4}
        items={[
          { label: 'Total Capacity', value: `${totalCapacity} q`, sublabel: `${hub.chambers.length} cooling chamber(s)` },
          { label: 'Occupied', value: `${totalOccupied} q`, sublabel: 'Checked-in stock', tone: 'moss' },
          { label: 'Reserved', value: `${totalReserved} q`, sublabel: 'Pending intake holds', tone: totalReserved > 0 ? 'ochre' : 'default' },
          { label: 'Free Capacity', value: `${totalFree} q`, sublabel: `${avgTemp}°C · ${avgRh}% RH avg`, tone: 'moss', provenance: 'REAL_WAVEFORM_REPLAY' },
        ]}
      />

      {/* Warehouse Twin Architectural Blueprint Stage */}
      <section className="overflow-hidden rounded-[22px] bg-surface shadow-xs ring-1 ring-inset ring-border/75">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[#0F3D24] to-[#175534] px-6 py-5 text-white">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/80">
              Cold-Chain Spatial Blueprint
            </div>
            <h2 className="mt-0.5 font-heading text-xl font-bold sm:text-2xl">{hub.name}</h2>
            <p className="mt-0.5 text-xs text-emerald-100/85">
              {hub.block} · {storageTypes} · Avg Climate (Simulated):{' '}
              <strong className="font-mono text-white tabular-nums">{avgTemp}°C · {avgRh}% RH</strong>
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-emerald-100 backdrop-blur-sm">
            <span className="h-2 w-2 rounded-full bg-emerald-300" />
            Simulated telemetry
          </span>
        </div>

        <div className="p-5 sm:p-6">
          {/* Proportional Facility Capacity Meter + Legend */}
          {(() => {
            const cap = Math.max(1, totalCapacity);
            const occPct = Math.round((totalOccupied / cap) * 100);
            const resPct = Math.round((totalReserved / cap) * 100);
            return (
              <div className="rounded-[16px] bg-wash p-4 sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div className="flex flex-wrap items-baseline gap-4">
                    <div>
                      <span className="font-mono text-3xl font-extrabold text-moss tabular-nums">{totalFree} q</span>{' '}
                      <span className="text-xs font-semibold text-ink-muted">open of {totalCapacity} q total</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-ink-muted tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-[3px] bg-moss" />
                        Occupied <strong className="text-ink">{totalOccupied} q</strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-[3px] bg-ochre" />
                        Reserved <strong className="text-ochre">{totalReserved} q</strong>
                      </span>
                    </div>
                  </div>
                  <span className="rounded-full bg-surface px-3 py-1 font-mono text-xs font-bold text-ink shadow-xs tabular-nums">
                    {Math.min(100, occPct + resPct)}% allocated
                  </span>
                </div>
                <div className="mt-3 flex h-3.5 w-full overflow-hidden rounded-full bg-surface ring-1 ring-inset ring-border/70">
                  <div className="h-full bg-moss transition-all duration-500" style={{ width: `${occPct}%` }} title={`Occupied ${totalOccupied}q`} />
                  <div className="h-full bg-ochre transition-all duration-500" style={{ width: `${resPct}%` }} title={`Reserved ${totalReserved}q`} />
                </div>
              </div>
            );
          })()}

          {/* Physical Chamber Rooms — Visual Thermal Gauges & Bay Allocation */}
          <div className="mt-6">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Chamber Room Twins ({hub.chambers.length} rooms)
              </h3>
              <span className="text-[11px] text-ink-muted">Click a room to inspect sensor log below</span>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {hub.chambers.map((ch) => {
                const reserved = Number(ch.reserved_q ?? 0);
                const occ = Number(ch.occupied_q ?? 0);
                const used = occ + reserved;
                const free = ch.available_q ?? Math.max(0, ch.capacity_q - used);
                const occRatio = Math.min(100, Math.round((occ / Math.max(1, ch.capacity_q)) * 100));
                const resRatio = Math.min(100 - occRatio, Math.round((reserved / Math.max(1, ch.capacity_q)) * 100));
                const thermalRatio = Math.max(6, Math.min(94, Math.round(((ch.temp_c - 2) / 28) * 100)));
                const isInspected = activeChamberId === ch.chamber_id;

                return (
                  <div
                    key={ch.chamber_id}
                    onClick={() => setSelectedChamberId(ch.chamber_id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedChamberId(ch.chamber_id);
                      }
                    }}
                    className={`sz-spotlight-lift cursor-pointer rounded-[18px] p-5 text-sm ring-1 transition-all ${
                      isInspected
                        ? 'bg-surface ring-2 ring-moss shadow-sm'
                        : 'bg-bg/50 ring-border/75 hover:bg-surface'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-heading text-base font-bold text-ink">{ch.name}</span>
                          <span className="rounded-[6px] bg-wash px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-soil">
                            {ch.storage_tier}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-ink-muted">{ch.chamber_id}</div>
                      </div>
                      <div className="text-right font-mono">
                        <div className="text-base font-bold text-ink tabular-nums">{ch.temp_c}°C</div>
                        <div className="text-[11px] text-ink-muted tabular-nums">{ch.rh_pct}% RH</div>
                      </div>
                    </div>

                    {/* Thermal Comfort Band Visual Gauge (4°C -> 30°C) */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-[11px] font-semibold">
                        <span className={ch.temp_c < 10 ? 'text-ochre' : 'text-moss'}>
                          {ch.temp_c < 10
                            ? `Cold zone (${ch.temp_c}°C): Tomato restricted`
                            : `Crop-safe cool envelope (${ch.temp_c}°C)`}
                        </span>
                        <span className="text-ink-muted">{ch.rh_pct > 85 ? 'High RH' : 'Optimal RH'}</span>
                      </div>
                      <div className="relative mt-1.5 h-2 w-full rounded-full bg-gradient-to-r from-info/35 via-moss/35 to-ochre/40">
                        <span
                          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink shadow-xs"
                          style={{ left: `${thermalRatio}%` }}
                        />
                      </div>
                    </div>

                    {/* Multi-Bay Capacity Bar */}
                    <div className="mt-4 flex items-center justify-between text-xs">
                      <span className="text-ink-muted">
                        Used: <strong className="font-mono text-ink">{used.toFixed(1)} q</strong> ({occ} stored
                        {reserved > 0 ? ` + ${reserved} reserved` : ''})
                      </span>
                      <span className="font-mono font-bold text-moss tabular-nums">{free.toFixed(1)} q free</span>
                    </div>
                    <div className="mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-wash">
                      <div className="h-full bg-moss" style={{ width: `${occRatio}%` }} />
                      <div className="h-full bg-ochre" style={{ width: `${resRatio}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Bottom 5/7 Operational Split: Telemetry Inspector + Accepted Crop Tariffs */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
            <div>
              <h2 className="font-heading text-base font-bold text-ink">
                Chamber Telemetry History
              </h2>
              <p className="text-[11px] text-ink-muted">
                Plots strictly when &gt;= 2 readings exist in <code className="text-ink">iot_readings</code>.
              </p>
            </div>
            {hub.chambers.length > 0 && (
              <Select
                aria-label="Inspect chamber telemetry"
                value={activeChamberId}
                onChange={(e) => setSelectedChamberId(e.target.value)}
                wrapperClassName="w-full"
                options={hub.chambers.map((c) => ({
                  value: c.chamber_id,
                  label: `${c.name} (${c.chamber_id})`,
                }))}
              />
            )}
          </div>

          {chamberHealth ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-wash/80 p-3.5 text-sm">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Current Reading
                  </div>
                  <div className="font-mono text-lg font-bold text-ink tabular-nums">
                    {chamberHealth.chamber.temp_c}°C · {chamberHealth.chamber.rh_pct}% RH
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-muted">
                    Door Open: <strong>{chamberHealth.chamber.door_open_sec}s</strong> · Points:{' '}
                    <strong className="font-mono">{chamberHealth.history_count}</strong>
                  </div>
                </div>
                <StatusPill
                  status={chamberHealth.reading_mode === 'PHYSICAL_SENSOR' ? 'GREEN' : 'AMBER'}
                  label={chamberHealth.reading_mode.replace(/_/g, ' ')}
                />
              </div>

              {chamberHealth.has_historical_series && chamberHealth.history.length >= 2 ? (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={chamberHealth.history.map((r) => ({
                        time: r.reading_ts.slice(11, 16) || r.reading_ts,
                        temp: r.temp_c,
                        rh: r.rh_pct,
                      }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--sz-border))" />
                      <XAxis dataKey="time" stroke="rgb(var(--sz-ink-muted))" tick={{ fontSize: 11 }} />
                      <YAxis yAxisId="temp" stroke="rgb(var(--sz-brick))" tick={{ fontSize: 11 }} />
                      <YAxis yAxisId="rh" orientation="right" stroke="rgb(var(--sz-moss))" tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line yAxisId="temp" type="monotone" dataKey="temp" name="Temp (°C)" stroke="rgb(var(--sz-brick))" strokeWidth={2} />
                      <Line yAxisId="rh" type="monotone" dataKey="rh" name="RH (%)" stroke="rgb(var(--sz-moss))" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="rounded-[12px] bg-bg p-3.5 text-xs leading-relaxed text-ink-muted">
                  <strong>Historical series unavailable:</strong>{' '}
                  {chamberHealth.history_unavailable_reason ??
                    'At least 2 persisted readings are required to plot historical trends.'}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">Select a chamber room to inspect telemetry.</p>
          )}
        </Card>

        {/* Per-Crop Acceptance & Tariff Table */}
        <Card className="lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-lg font-bold text-ink">
              Accepted Crops &amp; Storage Rates
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {dirtyHubId === hub.hub_id && (
                <Button
                  variant="secondary"
                  disabled={saving}
                  onClick={() => {
                    setDirtyHubId(null);
                    void loadSettings(true);
                  }}
                >
                  Discard
                </Button>
              )}
              <Button variant="primary" disabled={saving} onClick={() => void handleSave()}>
                {saving ? 'Saving...' : 'Save Rates'}
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-[14px] ring-1 ring-inset ring-border/75">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-wash font-semibold text-soil">
                <tr>
                  <th className="px-4 py-2.5">Crop</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Price (₹/q)</th>
                  <th className="px-4 py-2.5">Unit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-surface text-ink">
                {settings.map((s) => (
                  <tr key={s.crop}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <CropVisual crop={s.crop} size="sm" />
                        <div>
                          <div className="font-bold capitalize text-ink">{s.crop}</div>
                          <div className="text-[11px] font-normal text-ink-muted">
                            {CROP_BIO_RULES[s.crop] ?? 'Standard storage conditions'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggle(s.crop)}
                        className={`inline-flex min-h-[38px] items-center gap-2 rounded-[10px] border px-3 text-xs font-semibold transition-colors ${
                          s.accepted
                            ? 'border-moss/40 bg-moss-tint text-moss-dark'
                            : 'border-border bg-bg text-ink-muted'
                        }`}
                      >
                        <span className={`h-2 w-2 rounded-full ${s.accepted ? 'bg-moss' : 'bg-ink-muted'}`} />
                        <span>{s.accepted ? 'Accepted' : 'Paused'}</span>
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <Input
                        type="number"
                        min={0}
                        step="0.5"
                        aria-label={`${s.crop} price`}
                        value={s.price_inr_per_q}
                        onChange={(e) => handlePriceChange(s.crop, e.target.value)}
                        wrapperClassName="w-28"
                      />
                    </td>
                    <td className="px-4 py-3 text-ink-muted">per {s.price_unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
};

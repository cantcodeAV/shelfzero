import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CropVisual, PageHeader, StatusPill } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { StorageCropSetting } from '../../types/shelfzero';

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
                {isDirty && (
                  <span className="rounded-[6px] bg-ochre-tint px-2 py-0.5 text-xs font-bold text-ochre">
                    Unsaved
                  </span>
                )}
              </span>
            ) : (
              <label className="inline-flex min-h-[40px] items-center gap-2 rounded-[10px] border border-border bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs">
                <span className="text-ink-muted">Facility:</span>
                <select
                  aria-label="Viewing as storage hub"
                  value={hub.hub_id}
                  onChange={(e) => {
                    setDirtyHubId(null);
                    setProviderId('hubId', e.target.value);
                  }}
                  className="bg-transparent text-ink outline-none"
                >
                  {hubs.map((h) => (
                    <option key={h.hub_id} value={h.hub_id}>
                      {h.name} ({h.block})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        }
      />

      {error && (
        <div className="rounded-[12px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-[12px] border border-moss/40 bg-moss-tint px-4 py-3 text-sm font-semibold text-moss-dark">
          {notice}
        </div>
      )}

      {/* Visual Facility Allocation Overview */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-4">
          <div>
            <h2 className="font-heading text-xl font-bold text-ink">{hub.name}</h2>
            <p className="text-xs text-ink-muted">
              {hub.block} · {storageTypes} · Avg Climate (Simulated):{' '}
              <strong className="text-ink tabular-nums">{avgTemp}°C · {avgRh}% RH</strong>
            </p>
          </div>
          <StatusPill status="GREEN" label="Simulated telemetry" />
        </div>

        {/* Proportional Capacity Allocation Bar */}
        {(() => {
          const cap = Math.max(1, totalCapacity);
          const occPct = Math.round((totalOccupied / cap) * 100);
          const resPct = Math.round((totalReserved / cap) * 100);
          return (
            <div className="mt-4 space-y-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <div className="flex flex-wrap items-center gap-4">
                  <span>
                    <strong className="text-2xl font-extrabold text-moss-dark tabular-nums">{totalFree} q</strong>{' '}
                    <span className="text-xs text-ink-muted">available of {totalCapacity} q</span>
                  </span>
                  <span className="text-xs text-ink-muted tabular-nums">
                    Occupied: <strong className="text-ink">{totalOccupied} q</strong> · Reserved: <strong className="text-ochre">{totalReserved} q</strong>
                  </span>
                </div>
                <span className="text-xs font-semibold text-ink-muted tabular-nums">
                  {Math.min(100, occPct + resPct)}% allocated
                </span>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-bg">
                <div className="h-full bg-soil transition-all" style={{ width: `${occPct}%` }} title={`Occupied ${totalOccupied}q`} />
                <div className="h-full bg-ochre transition-all" style={{ width: `${resPct}%` }} title={`Reserved ${totalReserved}q`} />
              </div>
            </div>
          );
        })()}

        {/* Visual Per-Chamber Capacity & Environment Breakdown */}
        <div className="mt-5 border-t border-border/60 pt-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-ink-muted">
            Chamber Capacity &amp; Conditions ({hub.chambers.length} rooms)
          </h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {hub.chambers.map((ch) => {
              const reserved = Number(ch.reserved_q ?? 0);
              const used = ch.occupied_q + reserved;
              const free = ch.available_q ?? Math.max(0, ch.capacity_q - used);
              const usedPct = Math.min(100, Math.max(0, Math.round((used / Math.max(1, ch.capacity_q)) * 100)));
              return (
                <div
                  key={ch.chamber_id}
                  className="rounded-[12px] border border-border/75 bg-bg/50 p-3.5 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-ink">{ch.name}</span>
                      <span className="ml-2 rounded-[6px] border border-border bg-surface px-2 py-0.5 text-[11px] font-semibold uppercase text-ink-muted">
                        {ch.storage_tier}
                      </span>
                    </div>
                    <span className="tabular-nums text-xs font-semibold text-ink">
                      {ch.temp_c}°C · {ch.rh_pct}% RH
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-ink-muted">
                    <span>
                      Used: <strong className="text-ink">{used.toFixed(1)} q</strong> ({reserved > 0 ? `${ch.occupied_q}q stored + ${reserved}q reserved` : `${ch.occupied_q}q stored`})
                    </span>
                    <span className="font-bold text-moss-dark tabular-nums">{free.toFixed(1)} q free</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-border/50">
                    <div
                      className={`h-full rounded-full transition-all ${usedPct > 85 ? 'bg-brick' : usedPct > 60 ? 'bg-ochre' : 'bg-moss'}`}
                      style={{ width: `${usedPct}%` }}
                    />
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span
                      className={`rounded-[6px] px-2 py-0.5 font-semibold ${
                        ch.temp_c < 10
                          ? 'bg-ochre-tint/60 text-ochre'
                          : 'bg-moss-tint text-moss-dark'
                      }`}
                    >
                      {ch.temp_c < 10
                        ? `Cold room (${ch.temp_c}°C): Tomato restricted`
                        : `Safe thermal range (${ch.temp_c}°C)`}
                    </span>
                    <span className="text-ink-muted">
                      {ch.rh_pct > 85 ? 'High RH' : 'Balanced RH'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Per-Crop Acceptance & Tariff Table */}
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-semibold text-soil">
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
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-[12px] border border-border">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-soil-tint font-semibold text-soil">
              <tr>
                <th className="px-4 py-2.5">Crop</th>
                <th className="px-4 py-2.5">Accepted</th>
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
                    <input
                      type="number"
                      min={0}
                      step="1"
                      aria-label={`${s.crop} price`}
                      value={s.price_inr_per_q}
                      onChange={(e) => handlePriceChange(s.crop, e.target.value)}
                      className="min-h-[44px] w-28 rounded-[12px] border border-border bg-bg px-3 font-semibold text-ink"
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
  );
};

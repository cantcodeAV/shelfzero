import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, PageHeader, StatusPill } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { StorageCropSetting } from '../../types/shelfzero';

export const StorageDetailsPage: React.FC = () => {
  const { hubs, providerIds, setProviderId, tickCount } = useShelfZeroState();
  const activeHubId = providerIds.hubId;
  const hub = hubs.find((h) => h.hub_id === activeHubId) ?? hubs[0];

  const [settings, setSettings] = useState<StorageCropSetting[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    if (!hub) return;
    try {
      const data = await shelfZeroApi.getHubSettings(hub.hub_id);
      setSettings(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load hub settings');
    }
  }, [hub]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings, tickCount]);

  if (!hub) return null;

  const totalCapacity = hub.chambers.reduce((s, c) => s + c.capacity_q, 0);
  const totalOccupied = hub.chambers.reduce((s, c) => s + c.occupied_q, 0);
  const totalFree = Math.max(0, Number((totalCapacity - totalOccupied).toFixed(1)));
  const avgTemp = hub.chambers.length
    ? (hub.chambers.reduce((s, c) => s + c.temp_c, 0) / hub.chambers.length).toFixed(1)
    : '14.0';
  const avgRh = hub.chambers.length
    ? Math.round(hub.chambers.reduce((s, c) => s + c.rh_pct, 0) / hub.chambers.length)
    : 85;
  const storageTypes = Array.from(new Set(hub.chambers.map((c) => c.storage_tier))).join(', ');

  const handleToggle = (crop: string) => {
    setSettings((prev) =>
      prev.map((s) => (s.crop === crop ? { ...s, accepted: !s.accepted } : s)),
    );
  };

  const handlePriceChange = (crop: string, val: string) => {
    const num = Number(val);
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
        title="Storage Details"
        subtitle="Review facility capacity, simulated chamber conditions, and manage accepted crops and rates."
        action={
          <label className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-semibold text-soil">
            <span>Viewing as:</span>
            <select
              aria-label="Viewing as storage hub"
              value={hub.hub_id}
              onChange={(e) => setProviderId('hubId', e.target.value)}
              className="bg-transparent text-ink outline-none"
            >
              {hubs.map((h) => (
                <option key={h.hub_id} value={h.hub_id}>
                  {h.name} ({h.block})
                </option>
              ))}
            </select>
          </label>
        }
      />

      {error && (
        <div className="rounded-[14px] border border-brick bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-[14px] border border-moss bg-moss-tint px-4 py-3 text-sm font-semibold text-moss">
          {notice}
        </div>
      )}

      {/* Hub Summary */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div>
            <h2 className="font-heading text-xl font-bold text-ink">{hub.name}</h2>
            <p className="text-sm text-ink-muted">
              Location: {hub.block} · Type: <span className="capitalize">{storageTypes}</span>
            </p>
          </div>
          <StatusPill status="GREEN" label="Simulated telemetry" />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-[12px] border border-border bg-bg p-3">
            <div className="text-xs text-ink-muted">Total Capacity</div>
            <div className="mt-1 tabular-nums text-xl font-bold text-ink">{totalCapacity} q</div>
          </div>
          <div className="rounded-[12px] border border-border bg-bg p-3">
            <div className="text-xs text-ink-muted">Occupied</div>
            <div className="mt-1 tabular-nums text-xl font-bold text-soil">{totalOccupied} q</div>
          </div>
          <div className="rounded-[12px] border border-border bg-moss-tint p-3">
            <div className="text-xs text-moss">Available Space</div>
            <div className="mt-1 tabular-nums text-xl font-bold text-moss">{totalFree} q</div>
          </div>
          <div className="rounded-[12px] border border-border bg-bg p-3">
            <div className="text-xs text-ink-muted">Temp (Sim)</div>
            <div className="mt-1 tabular-nums text-xl font-bold text-ink">{avgTemp}°C</div>
          </div>
          <div className="rounded-[12px] border border-border bg-bg p-3">
            <div className="text-xs text-ink-muted">Humidity (Sim)</div>
            <div className="mt-1 tabular-nums text-xl font-bold text-ink">{avgRh}%</div>
          </div>
        </div>
      </Card>

      {/* Per-Crop Acceptance & Tariff Table */}
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-semibold text-soil">
            Accepted Crops &amp; Storage Rates
          </h2>
          <Button variant="primary" disabled={saving} onClick={() => void handleSave()}>
            {saving ? 'Saving...' : 'Save'}
          </Button>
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
                  <td className="px-4 py-3 font-bold capitalize">{s.crop}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggle(s.crop)}
                      className={`min-h-[40px] rounded-full px-4 text-xs font-bold ${
                        s.accepted
                          ? 'bg-moss text-surface'
                          : 'border border-border bg-bg text-ink-muted'
                      }`}
                    >
                      {s.accepted ? 'Accepted' : 'Paused'}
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

import React, { useEffect, useState } from 'react';
import { Icon } from '../ui/Icon';
import { shelfZeroApi } from '../../services/api';
import { ProvenanceBadge } from '../common/ProvenanceBadge';
import { MarketRiskCard } from '../ml/MarketRiskCard';

type CropKey = 'tomato' | 'onion' | 'potato';
type TabKey = 'mandi' | 'logistics' | 'weather' | 'iot_geo';

function formatShortDate(iso: string, index: number): string {
  if (index === 0) return 'Today';
  if (index === 1) return 'Tomorrow';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const RealDataIntelligencePanel: React.FC<{ mode?: 'all' | 'market' | 'storage' }> = ({
  mode = 'all',
}) => {
  const [tab, setTab] = useState<TabKey>(mode === 'storage' ? 'weather' : 'mandi');
  const [crop, setCrop] = useState<CropKey>('tomato');
  const [origin, setOrigin] = useState('apmc_lasalgaon');
  const [qtyQ, setQtyQ] = useState(10);
  const [dayOfWeek, setDayOfWeek] = useState('Thursday');

  const [mandiData, setMandiData] = useState<any>(null);
  const [routeData, setRouteData] = useState<any>(null);
  const [weatherData, setWeatherData] = useState<any>(null);
  const [iotData, setIotData] = useState<any>(null);
  const [geoData, setGeoData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null);

  const handleRefreshLive = async () => {
    setRefreshing(true);
    setRefreshMsg(null);
    try {
      const res = await shelfZeroApi.refreshRealData();
      if (res.refreshed) {
        setRefreshMsg(`Updated live market prices (${res.count} records)`);
        const m = await shelfZeroApi.getMandiIntelligence(crop);
        setMandiData(m);
      } else {
        setRefreshMsg(res.reason ?? 'Refresh skipped');
      }
    } catch {
      setRefreshMsg('Refresh failed: using saved prices');
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      shelfZeroApi.getMandiIntelligence(crop),
      shelfZeroApi.getLogisticsRoutes(origin, crop, qtyQ, dayOfWeek),
    ])
      .then(([m, r]) => {
        if (!cancelled) {
          setMandiData(m);
          setRouteData(r);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [crop, origin, qtyQ, dayOfWeek]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      shelfZeroApi.getCorridorWeather(),
      shelfZeroApi.getIotWaveforms(),
      shelfZeroApi.getGeoInfrastructure(),
    ])
      .then(([w, i, g]) => {
        if (!cancelled) {
          setWeatherData(w);
          setIotData(i);
          setGeoData(g);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const allTabs: { id: TabKey; label: string }[] = [
    { id: 'mandi', label: 'Market Prices' },
    { id: 'logistics', label: 'Routes & Costs' },
    { id: 'weather', label: 'Weather & Solar' },
    { id: 'iot_geo', label: 'Sensors & Places' },
  ];
  const tabs =
    mode === 'market'
      ? allTabs.filter((t) => t.id === 'mandi' || t.id === 'logistics')
      : mode === 'storage'
      ? []
      : allTabs;

  return (
    <section className="rounded-sm border border-border bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-lg font-semibold text-soil">
              {mode === 'storage'
                ? 'Local Weather & Cooling Guide'
                : mode === 'market'
                ? 'Market Prices & Route Economics'
                : 'Market Prices, Routes & Weather'}
            </h2>
            {mode !== 'storage' && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleRefreshLive()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 py-1.5 text-sm font-medium text-soil hover:border-moss hover:bg-moss-tint disabled:opacity-50"
                title="Fetch latest Maharashtra Agmarknet records from data.gov.in"
              >
                <Icon name="refresh" className="h-4 w-4 text-moss" />
                <span>{refreshing ? 'Updating...' : 'Update live prices'}</span>
              </button>
            )}
            {loading && <span className="text-sm text-ink-muted">Loading...</span>}
            {refreshMsg && <span className="text-sm font-medium text-moss">{refreshMsg}</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex min-h-[44px] items-center rounded-full border px-4 py-2 text-sm font-semibold ${
                tab === t.id
                  ? 'border-moss bg-moss text-surface'
                  : 'border-soil bg-surface text-soil hover:bg-soil-tint'
              }`}
            >
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: MANDI INTELLIGENCE & PRICE FORECAST */}
      {tab === 'mandi' && mandiData && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {(['tomato', 'onion', 'potato'] as CropKey[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCrop(c)}
                className={`min-h-[44px] rounded-full border px-4 py-2 text-base font-semibold capitalize ${
                  crop === c
                    ? 'border-moss bg-moss text-surface'
                    : 'border-border bg-surface text-soil hover:bg-soil-tint'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          {/* Simple 7-Day Price Outlook */}
          {(() => {
            const days: any[] = mandiData.forecast_7d?.days ?? [];
            const firstPrice = Math.round(days[0]?.price_p50 ?? mandiData.forecast_7d?.anchor_median_price_inr_q ?? 0);
            const lastPrice = Math.round(days[days.length - 1]?.price_p50 ?? firstPrice);
            const diff = lastPrice - firstPrice;
            const bestIdx = days.reduce(
              (best, d, i) => ((d.price_p50 ?? 0) > (days[best]?.price_p50 ?? 0) ? i : best),
              0
            );
            const trendLabel =
              diff > 30
                ? 'Rising'
                : diff < -30
                ? 'Falling'
                : 'Steady';
            const trendClass =
              diff > 30
                ? 'bg-moss-tint text-moss'
                : diff < -30
                ? 'bg-ochre-tint text-ochre'
                : 'bg-soil-tint text-soil';
            const headline =
              diff > 30
                ? `Prices expected to rise: ₹${firstPrice.toLocaleString('en-IN')}/q today to ₹${lastPrice.toLocaleString('en-IN')}/q in 7 days`
                : diff < -30
                ? `Prices expected to dip: ₹${firstPrice.toLocaleString('en-IN')}/q today to ₹${lastPrice.toLocaleString('en-IN')}/q in 7 days`
                : `Prices expected to stay steady around ₹${firstPrice.toLocaleString('en-IN')}/q this week`;

            return (
              <div className="rounded-sm border border-border bg-bg p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-soil">
                      Next 7 Days Price Outlook (₹ per quintal)
                    </h3>
                    <p className="mt-0.5 text-sm font-medium text-ink">{headline}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-sm font-semibold ${trendClass}`}>
                    {trendLabel}
                  </span>
                </div>

                {days.length > 0 && (
                  <div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-sm border border-border bg-surface sm:grid-cols-4 sm:divide-x lg:grid-cols-7 lg:divide-y-0">
                    {days.slice(0, 7).map((d: any, idx: number) => {
                      const isBest = idx === bestIdx && days.length > 1;
                      const likely = Math.round(d.price_p50 ?? 0);
                      return (
                        <div
                          key={d.date ?? idx}
                          className={`flex flex-col justify-between p-3 ${isBest ? 'bg-moss-tint' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-sm font-semibold text-soil">
                              {formatShortDate(String(d.date ?? ''), idx)}
                            </span>
                            {isBest && (
                              <span className="rounded-full bg-moss px-2 py-0.5 text-xs font-semibold text-surface">
                                Best
                              </span>
                            )}
                          </div>
                          <div className={`mt-2 tabular-nums text-xl font-bold ${isBest ? 'text-moss' : 'text-ink'}`}>
                            ₹{likely.toLocaleString('en-IN')}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ML price range and risk (market-r2-v2) */}
          <MarketRiskCard crop={crop} />

          {/* Market Comparisons Table */}
          <div className="rounded-sm border border-border bg-surface p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-base font-semibold text-soil">
                Nearby &amp; Maharashtra Market Prices (₹ per quintal)
              </span>
              <ProvenanceBadge kind="LIVE_OBSERVED" />
            </div>
            <div className="max-h-60 overflow-x-auto overflow-y-auto">
              <table className="w-full text-left text-base">
                <thead className="sticky top-0 border-b border-border bg-soil-tint text-sm font-semibold text-soil">
                  <tr>
                    <th className="px-3 py-2">Market</th>
                    <th className="px-3 py-2">District</th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2 text-right">Low</th>
                    <th className="px-3 py-2 text-right">Usual Price</th>
                    <th className="px-3 py-2 text-right">High</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-ink">
                  {(mandiData.corridor_markets?.length ? mandiData.corridor_markets : mandiData.market_comparisons ?? [])
                    .slice(0, 10)
                    .map((m: any) => (
                      <tr key={`${m.market}-${m.arrival_date}`} className="hover:bg-bg">
                        <td className="px-3 py-2.5 font-medium">{m.market}</td>
                        <td className="px-3 py-2.5 text-ink-muted">{m.district}</td>
                        <td className="px-3 py-2.5 tabular-nums text-sm text-ink-muted">{m.arrival_date}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">₹{m.min_price_inr_q}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums font-bold text-moss">₹{m.modal_price_inr_q}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">₹{m.max_price_inr_q}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: OSRM LOGISTICS & TARIFFS */}
      {tab === 'logistics' && routeData && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-base">
            <select
              aria-label="Origin market"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              className="min-h-[48px] rounded-sm border border-border bg-surface px-3 py-2 text-base text-ink"
            >
              <option value="apmc_lasalgaon">From: Lasalgaon APMC</option>
              <option value="apmc_pimpalgaon">From: Pimpalgaon Baswant</option>
              <option value="apmc_nashik">From: Nashik City</option>
              <option value="apmc_sinnar">From: Sinnar</option>
            </select>
            <select
              aria-label="Crop"
              value={crop}
              onChange={(e) => setCrop(e.target.value as CropKey)}
              className="min-h-[48px] rounded-sm border border-border bg-surface px-3 py-2 text-base text-ink"
            >
              <option value="tomato">Tomato (6% fee)</option>
              <option value="onion">Onion (4% fee)</option>
              <option value="potato">Potato (6% fee)</option>
            </select>
            <div className="flex items-center gap-2">
              <input
                aria-label="Quantity in quintals"
                type="number"
                min={2}
                max={100}
                value={qtyQ}
                onChange={(e) => setQtyQ(Math.max(1, Number(e.target.value) || 10))}
                className="min-h-[48px] w-24 rounded-sm border border-border bg-surface px-3 py-2 text-base text-ink"
              />
              <span className="text-sm text-ink-muted">quintal</span>
            </div>
            <select
              aria-label="Dispatch day"
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(e.target.value)}
              className="min-h-[48px] rounded-sm border border-border bg-surface px-3 py-2 text-base text-ink"
            >
              {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => (
                <option key={d} value={d}>
                  Day: {d}
                </option>
              ))}
            </select>
            <ProvenanceBadge kind="OSRM_ROUTING" />
          </div>

          <div className="overflow-x-auto rounded-sm border border-border bg-surface">
            <table className="w-full text-left text-base">
              <thead className="border-b border-border bg-soil-tint text-sm font-semibold text-soil">
                <tr>
                  <th className="px-3 py-2.5">Market / Buyer</th>
                  <th className="px-3 py-2.5 text-right">Road &amp; Time</th>
                  <th className="px-3 py-2.5 text-right">Price ₹/q</th>
                  <th className="px-3 py-2.5 text-right">Truck + Toll</th>
                  <th className="px-3 py-2.5 text-right">Market Fee</th>
                  <th className="px-3 py-2.5 text-right">Net ₹/q</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-ink">
                {(routeData.routes ?? []).map((r: any, idx: number) => (
                  <tr key={r.dest_id} className={idx === 0 && !r.closed_on_selected_day ? 'bg-moss-tint/60' : ''}>
                    <td className="px-3 py-3 font-medium">
                      {r.dest_name}
                      <div className="text-sm text-ink-muted">{r.price_source}</div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-sm">
                      {r.distance_km} km · {r.duration_hours}h
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">₹{r.gross_price_inr_q}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ochre">
                      ₹{r.freight_inr_q}/q
                      {r.fastag_toll_inr > 0 && (
                        <div className="text-sm text-ink-muted">Toll ₹{r.fastag_toll_inr}</div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink-muted">
                      ₹{r.apmc_deduction_inr_q}/q ({r.adat_pct}%)
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums font-bold text-moss">
                      ₹{r.net_realization_inr_q}
                    </td>
                    <td className="px-3 py-3">
                      {r.closed_on_selected_day ? (
                        <span className="rounded-sm bg-brick-tint px-2.5 py-1 text-sm font-semibold text-brick">
                          Closed ({r.weekly_closed_day})
                        </span>
                      ) : idx === 0 ? (
                        <span className="rounded-sm bg-moss-tint px-2.5 py-1 text-sm font-semibold text-moss">
                          Best net
                        </span>
                      ) : (
                        <span className="text-sm text-ink-muted">Open</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: LOCAL WEATHER & COOLING GUIDE */}
      {tab === 'weather' && weatherData && (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
          {(weatherData.hubs ?? []).map((h: any) => (
            <div key={h.hub_id} className="rounded-sm border border-border bg-bg p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-base font-bold text-soil">{h.name}</span>
                <span className="tabular-nums text-base font-semibold text-moss">
                  {h.current.temp_c}°C
                </span>
              </div>
              <div className="mt-2.5 space-y-1.5 text-sm text-ink-muted">
                <div className="flex justify-between">
                  <span>Humidity:</span>
                  <strong className="tabular-nums text-ink">{h.current.rh_pct}%</strong>
                </div>
                <div className="flex justify-between">
                  <span>Cool room temp:</span>
                  <strong className="tabular-nums text-moss">{h.current.zecc_projected_temp_c}°C</strong>
                </div>
                <div className="flex justify-between">
                  <span>Solar cooling:</span>
                  <strong className="tabular-nums text-moss">
                    {h.solar_intelligence.solar_cold_room_charge_pct >= 80
                      ? `Ready (${h.solar_intelligence.solar_cold_room_charge_pct}%)`
                      : `Low (${h.solar_intelligence.solar_cold_room_charge_pct}%)`}
                  </strong>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 4: REAL IOT WAVEFORMS & GEO INFRASTRUCTURE */}
      {tab === 'iot_geo' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {iotData && (
            <div className="space-y-3 rounded-sm border border-border bg-bg p-4">
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-soil">Real Cold-Room Sensor Recordings</span>
                <ProvenanceBadge kind="REAL_WAVEFORM_REPLAY" />
              </div>
              <div className="space-y-2.5 text-sm text-ink">
                <div className="rounded-sm border border-border bg-surface p-3">
                  <div className="font-semibold text-ink">{iotData.door_open_waveform?.dataset}</div>
                  <div className="mt-0.5 text-ink-muted">
                    {iotData.door_open_waveform?.door_events_logged} door open/close events recorded · replays on Door Open test.
                  </div>
                </div>
                <div className="rounded-sm border border-border bg-surface p-3">
                  <div className="font-semibold text-ink">{iotData.compressor_fail_waveform?.dataset}</div>
                  <div className="mt-0.5 text-ink-muted">
                    {iotData.compressor_fail_waveform?.total_raw_samples} sensor readings · peak {iotData.compressor_fail_waveform?.peak_temp_c}°C.
                  </div>
                </div>
                <div className="rounded-sm border border-border bg-surface p-3">
                  <div className="font-semibold text-ink">{iotData.tomato_co2_spoilage_profile?.dataset}</div>
                  <div className="mt-0.5 text-ink-muted">
                    Fresh tomato CO2: {iotData.tomato_co2_spoilage_profile?.tomato_good?.mean_co2_ppm} ppm vs spoiled: {iotData.tomato_co2_spoilage_profile?.tomato_bad?.mean_co2_ppm} ppm.
                  </div>
                </div>
              </div>
            </div>
          )}

          {geoData && (
            <div className="space-y-3 rounded-sm border border-border bg-bg p-4">
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-soil">
                  Verified Maharashtra Facilities
                </span>
                <ProvenanceBadge kind="VERIFIED_CONFIG" />
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-sm border border-border bg-surface p-3">
                  <div className="text-ink-muted">Verified Markets</div>
                  <div className="tabular-nums text-xl font-bold text-moss">{geoData.counts?.verified_maharashtra_apmcs}</div>
                </div>
                <div className="rounded-sm border border-border bg-surface p-3">
                  <div className="text-ink-muted">Mapped Facilities</div>
                  <div className="tabular-nums text-xl font-bold text-ink">{geoData.counts?.osm_corridor_facilities_total}</div>
                </div>
                <div className="rounded-sm border border-border bg-surface p-3">
                  <div className="text-ink-muted">Cold-Chain Units</div>
                  <div className="tabular-nums text-xl font-bold text-ink">{geoData.counts?.mofpi_mh_cold_chains}</div>
                </div>
                <div className="rounded-sm border border-border bg-surface p-3">
                  <div className="text-ink-muted">Govt Godowns</div>
                  <div className="tabular-nums text-xl font-bold text-ink">{geoData.counts?.mahamarkfed_godowns}</div>
                </div>
              </div>
              <p className="text-sm text-ink-muted">
                Includes zero-fee processing plants (Sahyadri Farms, Ambrosia, Shivar Dehydrated) and food rescue partners (Mumbai Roti Bank, Robin Hood Army, Feeding India).
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

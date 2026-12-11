import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CloudSun, Cpu, MapPin, RefreshCw, TrendingUp, Truck } from 'lucide-react';
import { shelfZeroApi } from '../../services/api';
import { ProvenanceBadge } from '../common/ProvenanceBadge';

type CropKey = 'tomato' | 'onion' | 'potato';
type TabKey = 'mandi' | 'logistics' | 'weather' | 'iot_geo';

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
      setRefreshMsg('Refresh failed — using saved prices');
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

  const allTabs: { id: TabKey; label: string; icon: React.ReactNode }[] = [
    { id: 'mandi', label: 'Market Prices', icon: <TrendingUp className="h-4 w-4" /> },
    { id: 'logistics', label: 'Routes & Costs', icon: <Truck className="h-4 w-4" /> },
    { id: 'weather', label: 'Weather & Solar', icon: <CloudSun className="h-4 w-4" /> },
    { id: 'iot_geo', label: 'Sensors & Places', icon: <Cpu className="h-4 w-4" /> },
  ];
  const tabs =
    mode === 'market'
      ? allTabs.filter((t) => t.id === 'mandi' || t.id === 'logistics')
      : mode === 'storage'
      ? allTabs.filter((t) => t.id === 'weather' || t.id === 'iot_geo')
      : allTabs;

  return (
    <section className="rounded-sm border border-border bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-lg font-semibold text-soil">
              {mode === 'storage'
                ? 'Corridor Weather, Solar & Sensor Archives'
                : mode === 'market'
                ? 'Market Prices & Route Economics'
                : 'Market Prices, Routes & Weather'}
            </h2>
            {mode !== 'storage' && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleRefreshLive()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm border border-border bg-surface px-3 py-1.5 text-sm font-medium text-soil hover:border-moss hover:bg-moss-tint disabled:opacity-50"
                title="Fetch latest Maharashtra Agmarknet records from data.gov.in"
              >
                <RefreshCw className={`h-4 w-4 text-moss ${refreshing ? 'animate-spin' : ''}`} />
                <span>{refreshing ? 'Updating...' : 'Update live prices'}</span>
              </button>
            )}
            {loading && <span className="text-sm text-ink-muted">Loading...</span>}
            {refreshMsg && <span className="text-sm font-medium text-moss">{refreshMsg}</span>}
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            {mode === 'storage'
              ? 'Open-Meteo weather, NASA solar cooling charge, real sensor recordings & verified cold stores'
              : 'Real Maharashtra market prices, 7-day forecast, and road transport costs'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-sm border px-3.5 py-2 text-sm font-semibold transition-colors ${
                tab === t.id
                  ? 'border-moss bg-moss text-surface'
                  : 'border-soil bg-surface text-soil hover:bg-soil-tint'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: MANDI INTELLIGENCE & PRICE FORECAST */}
      {tab === 'mandi' && mandiData && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(['tomato', 'onion', 'potato'] as CropKey[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCrop(c)}
                  className={`min-h-[44px] rounded-sm border px-4 py-2 text-base font-semibold capitalize transition-colors ${
                    crop === c
                      ? 'border-moss bg-moss text-surface'
                      : 'border-border bg-surface text-soil hover:bg-soil-tint'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ProvenanceBadge kind="HISTORICAL" text={`${mandiData.summary?.ceda_observations ?? 0} past days`} />
              <ProvenanceBadge kind="LIVE_OBSERVED" text={`${mandiData.summary?.live_markets_count ?? 0} markets`} />
              <ProvenanceBadge kind="FORECAST" text={`±₹${mandiData.forecast_7d?.mean_calibration_mae_inr_q ?? 0}/q`} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* 7-Day Forecast */}
            <div className="rounded-sm border border-border bg-bg p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-base font-semibold text-soil">
                  Next 7 Days Price Outlook (₹/quintal)
                </span>
                <ProvenanceBadge kind="FORECAST" />
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={mandiData.forecast_7d?.days ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE7D3" />
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#4E6454' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#4E6454' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#DCE7D3', fontSize: 13 }}
                    />
                    <Area type="monotone" dataKey="price_p90" stroke="#7CB359" fill="#DCEFD4" fillOpacity={0.5} name="High (₹/q)" />
                    <Area type="monotone" dataKey="price_p50" stroke="#356B3D" fill="#DCEFD4" fillOpacity={0.55} name="Likely (₹/q)" />
                    <Area type="monotone" dataKey="price_p10" stroke="#4E6454" fill="#FDF6E3" fillOpacity={0.4} name="Low (₹/q)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-2 text-sm text-ink-muted">
                Current Maharashtra median: ₹{mandiData.forecast_7d?.anchor_median_price_inr_q}/q (based on {mandiData.forecast_7d?.training_date_range?.[0]} to {mandiData.forecast_7d?.training_date_range?.[1]} data).
              </p>
            </div>

            {/* Historical Monthly Trend */}
            <div className="rounded-sm border border-border bg-bg p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-base font-semibold text-soil">
                  Past Monthly Price Trend
                </span>
                <ProvenanceBadge kind="HISTORICAL" />
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={mandiData.historical_monthly_trend ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE7D3" />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#4E6454' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#4E6454' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#DCE7D3', fontSize: 13 }}
                    />
                    <Line type="monotone" dataKey="avg_modal_price_inr_q" stroke="#356B3D" strokeWidth={2.5} dot={false} name="Avg Price ₹/q" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-2 text-sm text-ink-muted">
                Support scheme: {mandiData.msp_or_mis_benchmark?.mechanism ?? 'Open wholesale market price'}
              </p>
            </div>
          </div>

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

      {/* TAB 3: CORRIDOR WEATHER & SOLAR */}
      {tab === 'weather' && weatherData && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <ProvenanceBadge kind="LIVE_OBSERVED" text="7-day weather forecast" />
            <ProvenanceBadge kind="HISTORICAL" text="Solar & climate archive" />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {(weatherData.hubs ?? []).map((h: any) => (
              <div key={h.hub_id} className="rounded-sm border border-border bg-bg p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-bold text-soil">{h.name}</span>
                  <span className="tabular-nums text-base font-semibold text-moss">
                    {h.current.temp_c}°C · {h.current.rh_pct}% RH
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm text-ink-muted">
                  <div>Wet-bulb: <strong className="tabular-nums text-ink">{h.current.wet_bulb_c}°C</strong></div>
                  <div>Dew point: <strong className="tabular-nums text-ink">{h.current.dew_point_c}°C</strong></div>
                  <div>Cool chamber: <strong className="tabular-nums text-moss">{h.current.zecc_projected_temp_c}°C</strong></div>
                  <div>Dryness: <strong className="tabular-nums text-ink">{h.current.vpd_kpa} kPa</strong></div>
                </div>
                <div className="mt-3 rounded-sm border border-border bg-surface px-3 py-2 text-sm">
                  <span className="font-semibold text-soil">Solar cooling charge:</span>{' '}
                  <span className="tabular-nums font-bold text-moss">{h.solar_intelligence.solar_cold_room_charge_pct}%</span>{' '}
                  <span className="text-ink-muted">({h.solar_intelligence.recent_30d_kwh_m2_day} kWh/m²/d)</span>
                </div>
              </div>
            ))}
          </div>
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
                <span className="flex items-center gap-2 text-base font-bold text-soil">
                  <MapPin className="h-4 w-4 text-soil" />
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

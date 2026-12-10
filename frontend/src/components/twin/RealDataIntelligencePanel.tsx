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
export const RealDataIntelligencePanel: React.FC = () => {
  const [tab, setTab] = useState<TabKey>('mandi');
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
        setRefreshMsg(`Live data.gov.in refreshed (${res.count} records)`);
        const m = await shelfZeroApi.getMandiIntelligence(crop);
        setMandiData(m);
      } else {
        setRefreshMsg(res.reason ?? 'Refresh skipped');
      }
    } catch {
      setRefreshMsg('Refresh failed');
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

  const tabs: { id: TabKey; label: string; icon: React.ReactNode }[] = [
    { id: 'mandi', label: 'Mandi & CQR Forecast', icon: <TrendingUp className="h-3.5 w-3.5" /> },
    { id: 'logistics', label: 'OSRM Routes & Tariffs', icon: <Truck className="h-3.5 w-3.5" /> },
    { id: 'weather', label: 'Weather & NASA Solar', icon: <CloudSun className="h-3.5 w-3.5" /> },
    { id: 'iot_geo', label: 'IoT Waveforms & Geo Infra', icon: <Cpu className="h-3.5 w-3.5" /> },
  ];

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-white">
              Verified Real-Data Intelligence Hub
            </h2>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleRefreshLive()}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
              title="Fetch latest Maharashtra Agmarknet records from data.gov.in"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Fetching...' : 'Refresh Live Prices'}</span>
            </button>
            {refreshMsg && <span className="text-[10px] text-emerald-300">{refreshMsg}</span>}
            <ProvenanceBadge kind="VERIFIED_CONFIG" text="ZERO FAKE DATA PACK" />
            {loading && (
              <span className="font-mono text-[10px] text-slate-400">Refreshing…</span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            CEDA 2019–2025 daily prices + Dec 2026 MH spreads + Open-Meteo ERA5 &amp; NASA POWER + Zenodo/Mendeley IoT + OSRM 15×15
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                tab === t.id
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:border-slate-600'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: MANDI INTELLIGENCE & CQR PRICE FORECAST */}
      {tab === 'mandi' && mandiData && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(['tomato', 'onion', 'potato'] as CropKey[]).map((c) => (
                <button
                  key={c}
                  onClick={() => setCrop(c)}
                  className={`rounded-lg border px-3 py-1 text-xs font-bold capitalize transition ${
                    crop === c
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-slate-700 bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <ProvenanceBadge kind="HISTORICAL" text={`CEDA ${mandiData.summary?.ceda_observations ?? 0} DAYS`} />
              <ProvenanceBadge kind="LIVE_OBSERVED" text={`${mandiData.summary?.live_markets_count ?? 0} MH MARKETS`} />
              <ProvenanceBadge
                kind="FORECAST"
                text={`CQR MAE ₹${mandiData.forecast_7d?.mean_calibration_mae_inr_q ?? 0}/q`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* 7-Day Split-Conformal Forecast */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-200">
                  7-Day Split-Conformal Price Forecast (P10 / P50 / P90 ₹/q)
                </span>
                <ProvenanceBadge kind="FORECAST" />
              </div>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={mandiData.forecast_7d?.days ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 11 }}
                    />
                    <Area type="monotone" dataKey="price_p90" stroke="#a78bfa" fill="#7c3aed" fillOpacity={0.15} name="P90 (High)" />
                    <Area type="monotone" dataKey="price_p50" stroke="#34d399" fill="#10b981" fillOpacity={0.2} name="P50 (Median)" />
                    <Area type="monotone" dataKey="price_p10" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.08} name="P10 (Low)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                Anchored to Dec 2026 observed MH median ₹{mandiData.forecast_7d?.anchor_median_price_inr_q}/q · Trained on CEDA {mandiData.forecast_7d?.training_date_range?.[0]} to {mandiData.forecast_7d?.training_date_range?.[1]}.
              </p>
            </div>

            {/* Historical CEDA Monthly Trend */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-200">
                  Historical CEDA Monthly Modal Price Trend (Last 24 Obs. Months)
                </span>
                <ProvenanceBadge kind="HISTORICAL" />
              </div>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={mandiData.historical_monthly_trend ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 11 }}
                    />
                    <Line type="monotone" dataKey="avg_modal_price_inr_q" stroke="#38bdf8" strokeWidth={2} dot={false} name="Avg Modal ₹/q" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                MIS / Scheme: {mandiData.msp_or_mis_benchmark?.mechanism ?? 'Open APMC Wholesale Discovery'}
              </p>
            </div>
          </div>

          {/* Live Market Comparisons Table */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">
                Top Maharashtra Corridor &amp; State APMC Markets (Observed Dec 2026)
              </span>
              <ProvenanceBadge kind="LIVE_OBSERVED" />
            </div>
            <div className="max-h-44 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-900 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="px-2 py-1.5">Market</th>
                    <th className="px-2 py-1.5">District</th>
                    <th className="px-2 py-1.5">Date</th>
                    <th className="px-2 py-1.5 text-right">Min ₹/q</th>
                    <th className="px-2 py-1.5 text-right">Modal ₹/q</th>
                    <th className="px-2 py-1.5 text-right">Max ₹/q</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-slate-200">
                  {(mandiData.corridor_markets?.length ? mandiData.corridor_markets : mandiData.market_comparisons ?? [])
                    .slice(0, 10)
                    .map((m: any) => (
                      <tr key={`${m.market}-${m.arrival_date}`} className="hover:bg-slate-800/40">
                        <td className="px-2 py-1.5 font-medium">{m.market}</td>
                        <td className="px-2 py-1.5 text-slate-400">{m.district}</td>
                        <td className="px-2 py-1.5 font-mono text-[11px] text-slate-400">{m.arrival_date}</td>
                        <td className="px-2 py-1.5 text-right font-mono">₹{m.min_price_inr_q}</td>
                        <td className="px-2 py-1.5 text-right font-mono font-bold text-emerald-300">₹{m.modal_price_inr_q}</td>
                        <td className="px-2 py-1.5 text-right font-mono">₹{m.max_price_inr_q}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: OSRM LOGISTICS & DEC 2026 TARIFFS */}
      {tab === 'logistics' && routeData && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="apmc_lasalgaon">Origin: Lasalgaon APMC</option>
              <option value="apmc_pimpalgaon">Origin: Pimpalgaon Baswant</option>
              <option value="apmc_nashik">Origin: Nashik City</option>
              <option value="apmc_sinnar">Origin: Sinnar</option>
            </select>
            <select
              value={crop}
              onChange={(e) => setCrop(e.target.value as CropKey)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="tomato">Tomato (6% Adat)</option>
              <option value="onion">Onion (4% Adat)</option>
              <option value="potato">Potato (6% Adat)</option>
            </select>
            <input
              type="number"
              min={2}
              max={100}
              value={qtyQ}
              onChange={(e) => setQtyQ(Math.max(1, Number(e.target.value) || 10))}
              className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
              title="Quantity in Quintals"
            />
            <span className="text-slate-400">q</span>
            <select
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => (
                <option key={d} value={d}>
                  Dispatch Day: {d}
                </option>
              ))}
            </select>
            <ProvenanceBadge kind="OSRM_ROUTING" />
            <ProvenanceBadge kind="VERIFIED_CONFIG" text="DEC 2026 DIESEL ₹98.98/L + FASTAG" />
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="px-2.5 py-2">Destination</th>
                  <th className="px-2.5 py-2 text-right">OSRM km / ETA</th>
                  <th className="px-2.5 py-2 text-right">Gross ₹/q</th>
                  <th className="px-2.5 py-2 text-right">Freight + Toll</th>
                  <th className="px-2.5 py-2 text-right">APMC Fees</th>
                  <th className="px-2.5 py-2 text-right">Net ₹/q</th>
                  <th className="px-2.5 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-slate-200">
                {(routeData.routes ?? []).map((r: any, idx: number) => (
                  <tr key={r.dest_id} className={idx === 0 && !r.closed_on_selected_day ? 'bg-emerald-500/10' : ''}>
                    <td className="px-2.5 py-2 font-medium">
                      {r.dest_name}
                      <div className="text-[10px] text-slate-400">{r.price_source}</div>
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono">
                      {r.distance_km} km · {r.duration_hours}h
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono">₹{r.gross_price_inr_q}</td>
                    <td className="px-2.5 py-2 text-right font-mono text-amber-300">
                      ₹{r.freight_inr_q}/q
                      {r.fastag_toll_inr > 0 && (
                        <div className="text-[10px] text-slate-400">Toll ₹{r.fastag_toll_inr}</div>
                      )}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono text-slate-300">
                      ₹{r.apmc_deduction_inr_q}/q ({r.adat_pct}%)
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono font-bold text-emerald-300">
                      ₹{r.net_realization_inr_q}
                    </td>
                    <td className="px-2.5 py-2">
                      {r.closed_on_selected_day ? (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                          CLOSED ({r.weekly_closed_day})
                        </span>
                      ) : idx === 0 ? (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          BEST NET
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400">Open</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: CORRIDOR WEATHER & NASA POWER SOLAR */}
      {tab === 'weather' && weatherData && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <ProvenanceBadge kind="LIVE_OBSERVED" text="OPEN-METEO 7D FORECAST" />
            <ProvenanceBadge kind="HISTORICAL" text="ERA5 + NASA POWER 2024–2026" />
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {(weatherData.hubs ?? []).map((h: any) => (
              <div key={h.hub_id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">{h.name}</span>
                  <span className="font-mono text-xs font-bold text-sky-300">
                    {h.current.temp_c}°C · {h.current.rh_pct}% RH
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-slate-300">
                  <div>Wet-Bulb: <span className="font-mono text-cyan-300">{h.current.wet_bulb_c}°C</span></div>
                  <div>Dew Point: <span className="font-mono text-cyan-300">{h.current.dew_point_c}°C</span></div>
                  <div>ZECC (η=0.75): <span className="font-mono text-emerald-300">{h.current.zecc_projected_temp_c}°C</span></div>
                  <div>VPD: <span className="font-mono text-amber-300">{h.current.vpd_kpa} kPa</span></div>
                </div>
                <div className="mt-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-2 py-1.5 text-[11px]">
                  <span className="font-semibold text-amber-300">NASA Solar:</span>{' '}
                  <span className="font-mono text-white">{h.solar_intelligence.recent_30d_kwh_m2_day} kWh/m²/d</span>{' '}
                  · PCM Charge <span className="font-mono text-emerald-300">{h.solar_intelligence.solar_cold_room_charge_pct}%</span>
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
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">Real Physical IoT Fault Waveforms</span>
                <ProvenanceBadge kind="REAL_WAVEFORM_REPLAY" />
              </div>
              <div className="grid grid-cols-1 gap-2 text-xs text-slate-300">
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                  <div className="font-semibold text-amber-300">{iotData.door_open_waveform?.dataset}</div>
                  <div className="text-[11px] text-slate-400">
                    DOI: {iotData.door_open_waveform?.doi} · {iotData.door_open_waveform?.door_events_logged} door open/close events logged · 40-step replay active on Door Open trigger.
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                  <div className="font-semibold text-rose-300">{iotData.compressor_fail_waveform?.dataset}</div>
                  <div className="text-[11px] text-slate-400">
                    DOI: {iotData.compressor_fail_waveform?.doi} · {iotData.compressor_fail_waveform?.total_raw_samples} DHT22 samples · Peak {iotData.compressor_fail_waveform?.peak_temp_c}°C.
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                  <div className="font-semibold text-emerald-300">{iotData.tomato_co2_spoilage_profile?.dataset}</div>
                  <div className="text-[11px] text-slate-400">
                    Good Tomato mean CO2: {iotData.tomato_co2_spoilage_profile?.tomato_good?.mean_co2_ppm} ppm vs Bad Tomato mean CO2: {iotData.tomato_co2_spoilage_profile?.tomato_bad?.mean_co2_ppm} ppm ({iotData.tomato_co2_spoilage_profile?.total_dataset_rows} rows).
                  </div>
                </div>
              </div>
            </div>
          )}

          {geoData && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                  Verified Maharashtra Corridor Infrastructure
                </span>
                <ProvenanceBadge kind="VERIFIED_CONFIG" />
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2">
                  <div className="text-[10px] text-slate-400">Verified MH APMCs</div>
                  <div className="font-mono text-base font-bold text-emerald-300">{geoData.counts?.verified_maharashtra_apmcs}</div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2">
                  <div className="text-[10px] text-slate-400">OSM Corridor Facilities</div>
                  <div className="font-mono text-base font-bold text-sky-300">{geoData.counts?.osm_corridor_facilities_total}</div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2">
                  <div className="text-[10px] text-slate-400">MoFPI MH Cold Chains</div>
                  <div className="font-mono text-base font-bold text-cyan-300">{geoData.counts?.mofpi_mh_cold_chains}</div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2">
                  <div className="text-[10px] text-slate-400">MahaMARKFED / WDRA</div>
                  <div className="font-mono text-base font-bold text-amber-300">{geoData.counts?.mahamarkfed_godowns}</div>
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                Includes Tier-3 zero-fee processors (Sahyadri Farms, Ambrosia, Shivar Dehydrated, Foods &amp; Inns) and Tier-4 food rescue (Mumbai Roti Bank, Robin Hood Army, Feeding India, APMC Vashi Biogas).
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
};


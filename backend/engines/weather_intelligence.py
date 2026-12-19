"""P3.1 Weather Intelligence & Early Warning Engine grounded in Open-Meteo & NASA POWER."""
from __future__ import annotations

import json
import os
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from engines.decay_engine import compute_acceleration_factor, compute_effective_rsl
from engines.pooling_planner import haversine_km
from engines.weather_service import (
    CORRIDOR_HUBS,
    compute_dew_point_c,
    compute_evaporative_cooled_conditions,
    compute_stull_wet_bulb_c,
    compute_vpd_kpa,
    get_hub_weather_detail,
)

_LIVE_WEATHER_V2_CACHE: Dict[str, tuple[float, Dict[str, Any]]] = {}
_CACHE_TTL_SECONDS = 900.0
# After a failed fetch, use the offline data for a while instead of making every page wait again.
_FETCH_FAILED_AT: Dict[str, float] = {}
_FAILURE_RETRY_SECONDS = 60.0

# Hub node mapping without fabricating arbitrary coordinates
_NODE_PREFIX_TO_HUB = {
    "PMP": "pimpalgaon_baswant",
    "LSG": "lasalgaon",
    "SNR": "nashik_city",
    "NSK": "nashik_city",
    "JNR": "junnar_narayangaon",
    "PUNE": "pune_gultekdi",
    "MUM": "navi_mumbai_vashi",
}


def resolve_hub_key_and_distance(
    node_id: Optional[str] = None,
    lat: Optional[float] = None,
    lng: Optional[float] = None,
) -> tuple[Optional[str], Optional[float]]:
    """Map verified coordinates (first) or known node IDs to nearest corridor weather hub; never invent locations."""
    if lat is not None and lng is not None and (abs(lat) > 0.01 or abs(lng) > 0.01):
        best_key: Optional[str] = None
        best_km = float("inf")
        for key, meta in CORRIDOR_HUBS.items():
            km = haversine_km(float(lat), float(lng), float(meta["lat"]), float(meta["lon"]))
            if km < best_km:
                best_km = km
                best_key = key
        return best_key, round(best_km, 1)
    if node_id:
        upper = node_id.upper()
        for token, hub_key in _NODE_PREFIX_TO_HUB.items():
            if token in upper:
                return hub_key, None
    return None, None


def resolve_hub_key_for_location(
    node_id: Optional[str] = None,
    lat: Optional[float] = None,
    lng: Optional[float] = None,
) -> Optional[str]:
    hub_key, _ = resolve_hub_key_and_distance(node_id=node_id, lat=lat, lng=lng)
    return hub_key


def _fetch_live_open_meteo_extended(hub_key: str) -> Optional[Dict[str, Any]]:
    """Fetch live Open-Meteo current conditions (temp, RH, precip, wind) + short forecast."""
    if "PYTEST_CURRENT_TEST" in os.environ or os.environ.get("SHELFZERO_OFFLINE_ONLY", "0") == "1":
        return None
    now = time.time()
    cached = _LIVE_WEATHER_V2_CACHE.get(hub_key)
    if cached and (now - cached[0]) < _CACHE_TTL_SECONDS:
        return cached[1]
    if now - _FETCH_FAILED_AT.get(hub_key, 0.0) < _FAILURE_RETRY_SECONDS:
        return None
    meta = CORRIDOR_HUBS.get(hub_key)
    if not meta:
        return None
    url = (
        f"https://api.open-meteo.com/v1/forecast?latitude={meta['lat']}&longitude={meta['lon']}"
        "&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_gusts_10m"
        "&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max"
        "&forecast_days=7&timezone=Asia%2FKolkata"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "ShelfZero/2.0"})
    try:
        with urllib.request.urlopen(req, timeout=2.5) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        cur = payload.get("current", {})
        daily = payload.get("daily", {})
        if cur.get("temperature_2m") is None:
            return None
        parsed = {
            "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
            "observed_at": cur.get("time") or datetime.now(timezone.utc).isoformat(),
            "temp_c": round(float(cur["temperature_2m"]), 1),
            "rh_pct": round(float(cur.get("relative_humidity_2m") or 60.0), 1),
            "precip_mm": round(float(cur.get("precipitation") or 0.0), 1),
            "wind_kmh": round(float(cur.get("wind_speed_10m") or 0.0), 1),
            "wind_gust_kmh": round(float(cur.get("wind_gusts_10m") or 0.0), 1),
            "daily": daily,
            "is_live_api": True,
            "source": "Open-Meteo Live Forecast API",
        }
        _LIVE_WEATHER_V2_CACHE[hub_key] = (now, parsed)
        return parsed
    except Exception:
        _FETCH_FAILED_AT[hub_key] = time.time()
        return None


def _compute_age_seconds(ts_str: str) -> int:
    try:
        clean = str(ts_str).replace("Z", "+00:00")
        if len(clean) == 10:
            clean = f"{clean}T12:00:00+00:00"
        elif "+" not in clean and "-" not in clean[10:]:
            clean = f"{clean}+05:30"
        dt = datetime.fromisoformat(clean)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return max(0, int((datetime.now(timezone.utc) - dt).total_seconds()))
    except Exception:
        return 999999


def build_hub_weather_intelligence(hub_key: str) -> Dict[str, Any]:
    """Build honest timestamped weather + forecast + storage physics intelligence for a corridor hub."""
    detail = get_hub_weather_detail(hub_key)
    live = _fetch_live_open_meteo_extended(hub_key)

    if live is not None:
        temp_c = float(live["temp_c"])
        rh_pct = float(live["rh_pct"])
        precip_mm = float(live["precip_mm"])
        wind_kmh = float(live["wind_kmh"])
        wind_gust_kmh = float(live["wind_gust_kmh"])
        observed_at = str(live["observed_at"])
        freshness_sec = _compute_age_seconds(str(live["fetched_at_utc"]))
        source_mode = "LIVE_OPEN_METEO_API"
        is_live = True
        source_label = "Open-Meteo Live Current & 7d Forecast API"

        d = live.get("daily") or {}
        d_times = d.get("time", [])
        forecast_days: List[Dict[str, Any]] = []
        for idx, d_str in enumerate(d_times):
            forecast_days.append(
                {
                    "date": d_str,
                    "temp_max_c": d.get("temperature_2m_max", [None] * len(d_times))[idx],
                    "temp_min_c": d.get("temperature_2m_min", [None] * len(d_times))[idx],
                    "precipitation_mm": float((d.get("precipitation_sum", [0.0] * len(d_times))[idx]) or 0.0),
                    "precip_prob_pct": int((d.get("precipitation_probability_max", [0] * len(d_times))[idx]) or 0),
                    "wind_max_kmh": float((d.get("wind_speed_10m_max", [0.0] * len(d_times))[idx]) or 0.0),
                    "data_type": "FORECAST",
                }
            )
    else:
        cur = detail["current"]
        temp_c = float(cur["temp_c"])
        rh_pct = float(cur["rh_pct"])
        precip_mm = 0.0
        wind_kmh = 11.5
        wind_gust_kmh = 18.0
        observed_at = str(cur.get("observed_at") or "2026-12-10T12:00:00Z")
        freshness_sec = _compute_age_seconds(observed_at)
        source_mode = "OFFLINE_PACK_SNAPSHOT"
        is_live = False
        source_label = "ShelfZero Offline Weather Snapshot (Open-Meteo captured 2026-12-10; live fetch unavailable/offline)"
        forecast_days = [
            {**fd, "wind_max_kmh": None, "data_type": "FORECAST"}
            for fd in detail.get("forecast_7d", [])
        ]

    zecc_t, zecc_rh, zecc_demoted = compute_evaporative_cooled_conditions(temp_c, rh_pct, eta=0.75)
    fanpad_t, fanpad_rh, fanpad_demoted = compute_evaporative_cooled_conditions(temp_c, rh_pct, eta=0.85)
    vpd = compute_vpd_kpa(temp_c, rh_pct)
    dew_pt = compute_dew_point_c(temp_c, rh_pct)
    wet_bulb = compute_stull_wet_bulb_c(temp_c, rh_pct)

    next_24h_precip = round(sum(float(fd.get("precipitation_mm") or 0.0) for fd in forecast_days[:2]), 1)
    max_fc_temp = max(
        [float(fd["temp_max_c"]) for fd in forecast_days[:3] if fd.get("temp_max_c") is not None] or [temp_c]
    )
    max_fc_wind = max(
        [float(fd["wind_max_kmh"]) for fd in forecast_days[:2] if fd.get("wind_max_kmh") is not None] or [wind_kmh]
    )

    return {
        "hub_key": hub_key,
        "name": detail["name"],
        "district": detail["district"],
        "lat": detail["lat"],
        "lon": detail["lon"],
        "data_type": "OBSERVED" if is_live else "OFFLINE_SNAPSHOT",
        "is_live_api": is_live,
        "source_mode": source_mode,
        "source": source_label,
        "observed_at": observed_at,
        "freshness_seconds": freshness_sec,
        "stale_disclosure": None if is_live else "Using offline Open-Meteo snapshot (2026-12-10); verify field conditions before scheduling high-risk operations.",
        "current": {
            "temp_c": temp_c,
            "rh_pct": rh_pct,
            "precip_mm": precip_mm,
            "wind_kmh": wind_kmh,
            "wind_gust_kmh": wind_gust_kmh,
            "vpd_kpa": vpd,
            "dew_point_c": dew_pt,
            "wet_bulb_c": wet_bulb,
            "zecc_temp_c": zecc_t,
            "zecc_rh_pct": zecc_rh,
            "zecc_monsoon_demoted": zecc_demoted,
            "fanpad_temp_c": fanpad_t,
            "fanpad_rh_pct": fanpad_rh,
            "fanpad_monsoon_demoted": fanpad_demoted,
        },
        "short_term_summary": {
            "next_48h_precip_mm": next_24h_precip,
            "next_72h_max_temp_c": round(max_fc_temp, 1),
            "next_48h_max_wind_kmh": round(max_fc_wind, 1),
        },
        "solar_intelligence": detail.get("solar_intelligence", {}),
        "forecast_7d": forecast_days,
    }


def evaluate_corridor_weather_warnings(
    state_mgr: Any,
    farmer_ctx_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Generate location-specific weather intelligence & early warnings tied to actual lots, hubs, and trips."""
    keys = list(CORRIDOR_HUBS.keys())
    with ThreadPoolExecutor(max_workers=min(6, max(1, len(keys)))) as pool:
        reports_list = list(pool.map(build_hub_weather_intelligence, keys))
    hub_reports = dict(zip(keys, reports_list))
    warnings: List[Dict[str, Any]] = []

    lots = [
        lot for lot in state_mgr.lots.values()
        if not farmer_ctx_id or (lot.is_real_batch and lot.farmer_id == farmer_ctx_id)
    ]

    # Map real lots & evaluate Q10 freshness & harvest impact from weather
    lot_impacts: List[Dict[str, Any]] = []
    for lot in lots:
        loc = getattr(lot, "location", None)
        hub_key, dist_km = resolve_hub_key_and_distance(
            node_id=getattr(loc, "node_id", None),
            lat=getattr(loc, "lat", None),
            lng=getattr(loc, "lng", None),
        )
        if not hub_key:
            continue
        w = hub_reports[hub_key]
        cur = w["current"]
        crop_cfg = state_mgr.crops_cfg.get(lot.crop, {})
        af_lot = compute_acceleration_factor(lot.temp_c, lot.rh_pct, crop_cfg, lot.ethylene_exposure)
        exposure_temp = (
            cur["temp_c"]
            if lot.storage_tier == "ambient"
            else (
                cur["zecc_temp_c"]
                if lot.storage_tier == "zecc"
                else (cur["fanpad_temp_c"] if lot.storage_tier == "evaporative" else lot.temp_c)
            )
        )
        exposure_rh = (
            cur["rh_pct"]
            if lot.storage_tier == "ambient"
            else (
                cur["zecc_rh_pct"]
                if lot.storage_tier == "zecc"
                else (cur["fanpad_rh_pct"] if lot.storage_tier == "evaporative" else lot.rh_pct)
            )
        )
        af_exp = compute_acceleration_factor(exposure_temp, exposure_rh, crop_cfg, lot.ethylene_exposure)
        eff_current = compute_effective_rsl(lot.rsl_hours, af_lot)
        eff_under_weather = compute_effective_rsl(lot.rsl_hours, af_exp)
        delta_h = round(eff_under_weather - eff_current, 1)

        lot_warnings: List[str] = []
        if cur["temp_c"] >= 33.0 or (w["short_term_summary"]["next_72h_max_temp_c"] >= 34.0 and lot.storage_tier == "ambient"):
            lot_warnings.append("HEAT_STRESS_HARVEST_COOLING_NEEDED")
        if cur["precip_mm"] >= 8.0 or w["short_term_summary"]["next_48h_precip_mm"] >= 15.0:
            lot_warnings.append("HEAVY_RAIN_MOISTURE_AND_HARVEST_RISK")
        if cur["rh_pct"] >= 75.0 and lot.storage_tier in ("zecc", "evaporative"):
            lot_warnings.append("HIGH_RH_EVAPORATIVE_DEMOTION")
        if lot.crop == "onion" and cur["rh_pct"] >= 78.0:
            lot_warnings.append("ONION_HUMIDITY_SPROUT_ROT_RISK")

        if lot_warnings:
            warnings.append(
                {
                    "warning_id": f"WX-LOT-{lot.lot_id}",
                    "scope": "LOT",
                    "severity": "HIGH" if lot.risk_status == "RED" or delta_h < -6.0 else "MEDIUM",
                    "codes": lot_warnings,
                    "hub_key": hub_key,
                    "location_name": w["name"],
                    "entity_id": lot.lot_id,
                    "farmer_id": lot.farmer_id,
                    "crop": lot.crop,
                    "summary": (
                        f"{lot.crop.title()} batch {lot.lot_id} ({lot.quantity_q}q) at {w['name']}: "
                        f"{', '.join(lot_warnings)} ({cur['temp_c']}°C, {cur['rh_pct']}% RH)."
                    ),
                    "summary_mr": (
                        f"{lot.crop.title()} बॅच {lot.lot_id} ({lot.quantity_q} क्विंटल) — {w['name']} येथे हवामान इशारा "
                        f"({cur['temp_c']}°C, {cur['rh_pct']}% आर्द्रता): त्वरित थंड साठवण किंवा विक्री तपासा."
                    ),
                    "summary_hi": (
                        f"{lot.crop.title()} बैच {lot.lot_id} ({lot.quantity_q} क्विंटल) — {w['name']} मौसम चेतावनी "
                        f"({cur['temp_c']}°C, {cur['rh_pct']}% नमी): ठंडे भंडारण या शीघ्र बिक्री की जांच करें।"
                    ),
                    "source": w["source"],
                    "observed_at": w["observed_at"],
                    "data_type": w["data_type"],
                    "freshness_seconds": w["freshness_seconds"],
                }
            )

        lot_impacts.append(
            {
                "lot_id": lot.lot_id,
                "hub_key": hub_key,
                "location_name": w["name"],
                "station_distance_km": dist_km,
                "observed_at": w["observed_at"],
                "ambient_temp_c": cur["temp_c"],
                "ambient_rh_pct": cur["rh_pct"],
                "effective_exposure_temp_c": round(exposure_temp, 1),
                "weather_rsl_delta_hours": delta_h,
                "warnings": lot_warnings,
                "data_type": w["data_type"],
                "source": w["source"],
            }
        )

    # Storage facility weather & condensation warnings
    storage_impacts: List[Dict[str, Any]] = []
    for hub in state_mgr.hubs:
        hub_key, hub_dist_km = resolve_hub_key_and_distance(node_id=hub.hub_id, lat=hub.lat, lng=hub.lng)
        if not hub_key:
            continue
        w = hub_reports[hub_key]
        cur = w["current"]
        fac_warnings: List[str] = []
        if cur["zecc_monsoon_demoted"] and any(ch.storage_tier in ("zecc", "evaporative") for ch in hub.chambers):
            fac_warnings.append("EVAPORATIVE_EFFICIENCY_DROP_HIGH_RH")
        for ch in hub.chambers:
            dp = compute_dew_point_c(cur["temp_c"], cur["rh_pct"])
            if ch.storage_tier in ("cold", "solar") and abs(ch.temp_c - dp) <= 1.5 and ch.door_open_sec > 0:
                fac_warnings.append("COLD_ROOM_CONDENSATION_RISK")
        if w["solar_intelligence"].get("charging_status") == "LOW_SOLAR_GRID_ASSIST":
            fac_warnings.append("LOW_SOLAR_PCM_GRID_ASSIST")

        if fac_warnings and not farmer_ctx_id:
            warnings.append(
                {
                    "warning_id": f"WX-HUB-{hub.hub_id}",
                    "scope": "STORAGE",
                    "severity": "MEDIUM",
                    "codes": fac_warnings,
                    "hub_key": hub_key,
                    "location_name": hub.name,
                    "entity_id": hub.hub_id,
                    "summary": (
                        f"Storage {hub.name}: ambient {cur['temp_c']}°C / {cur['rh_pct']}% RH -> "
                        f"{', '.join(fac_warnings)} (ZECC cooled limit ~{cur['zecc_temp_c']}°C)."
                    ),
                    "source": w["source"],
                    "observed_at": w["observed_at"],
                    "data_type": w["data_type"],
                    "freshness_seconds": w["freshness_seconds"],
                }
            )
        storage_impacts.append(
            {
                "hub_id": hub.hub_id,
                "hub_name": hub.name,
                "hub_key": hub_key,
                "station_distance_km": hub_dist_km,
                "observed_at": w["observed_at"],
                "ambient_temp_c": cur["temp_c"],
                "ambient_rh_pct": cur["rh_pct"],
                "zecc_limit_temp_c": cur["zecc_temp_c"],
                "warnings": fac_warnings,
            }
        )

    # Transport corridor trip disruption indicators (trucks + persisted workflow trips + shared trips)
    import workflow_store as ws

    trip_impacts: List[Dict[str, Any]] = []
    seen_trip_keys: set[str] = set()
    transport_targets: List[Dict[str, Any]] = []
    for trk in state_mgr.trucks.values():
        transport_targets.append({
            "trip_ref": trk.truck_id,
            "destination_id": trk.destination_id,
            "lat": trk.lat,
            "lng": trk.lng,
            "cooling": trk.storage_tier,
            "owner_id": "",
        })
    for wt in ws.list_trips():
        if wt.status in ("COMPLETED", "CANCELLED"):
            continue
        transport_targets.append({
            "trip_ref": wt.trip_id,
            "destination_id": wt.destination_id,
            "lat": None,
            "lng": None,
            "cooling": "ambient",
            "owner_id": wt.owner_id,
        })
    for st in state_mgr.shared_trips:
        if str(st.get("status", "")) in ("COMPLETED", "CANCELLED"):
            continue
        transport_targets.append({
            "trip_ref": str(st.get("trip_id", "")),
            "destination_id": str(st.get("destination_id", "")),
            "lat": None,
            "lng": None,
            "cooling": str(st.get("cooling_type", "ambient")),
            "owner_id": str(st.get("owner_id", "")),
        })

    for tt in transport_targets:
        tref = str(tt["trip_ref"])
        if not tref or tref in seen_trip_keys:
            continue
        seen_trip_keys.add(tref)
        dest_key, trk_dist_km = resolve_hub_key_and_distance(
            node_id=str(tt["destination_id"]), lat=tt["lat"], lng=tt["lng"]
        )
        if not dest_key:
            continue
        w = hub_reports[dest_key]
        cur = w["current"]
        fc_rain = w["short_term_summary"]["next_48h_precip_mm"]
        fc_wind = w["short_term_summary"]["next_48h_max_wind_kmh"]
        disruption_codes: List[str] = []
        if fc_rain >= 15.0 or cur["precip_mm"] >= 8.0:
            disruption_codes.append("RAIN_DELAY_CORRIDOR_RISK")
        if fc_wind >= 40.0 or cur["wind_gust_kmh"] >= 45.0:
            disruption_codes.append("HIGH_WIND_TRANSIT_ADVISORY")
        if cur["temp_c"] >= 33.0 and tt["cooling"] == "ambient":
            disruption_codes.append("AMBIENT_TRUCK_HEAT_SPOILAGE_RISK")
        if disruption_codes and not farmer_ctx_id:
            warnings.append(
                {
                    "warning_id": f"WX-TRIP-{tref}",
                    "scope": "TRANSPORT",
                    "severity": "MEDIUM",
                    "codes": disruption_codes,
                    "hub_key": dest_key,
                    "location_name": w["name"],
                    "entity_id": tref,
                    "owner_id": tt["owner_id"],
                    "summary": f"Route {tref} -> {tt['destination_id']}: {', '.join(disruption_codes)}",
                    "source": w["source"],
                    "observed_at": w["observed_at"],
                    "data_type": w["data_type"],
                    "freshness_seconds": w["freshness_seconds"],
                }
            )
        trip_impacts.append(
            {
                "truck_id": tref,
                "destination_id": tt["destination_id"],
                "hub_key": dest_key,
                "station_distance_km": trk_dist_km,
                "observed_at": w["observed_at"],
                "disruption_indicators": disruption_codes,
                "precip_48h_mm": fc_rain,
                "wind_kmh": cur["wind_kmh"],
            }
        )

    return {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "hubs": list(hub_reports.values()),
        "warnings": warnings,
        "lot_impacts": lot_impacts,
        "storage_impacts": storage_impacts,
        "trip_impacts": trip_impacts,
        "has_live_api_data": any(h["is_live_api"] for h in hub_reports.values()),
        "provenance_note": (
            "Weather mixes Open-Meteo Live Current & 7d Forecast API when reachable, "
            "or explicitly labeled Offline Snapshot (captured 2026-12-10) + Historical NASA POWER Solar Irradiance."
        ),
    }

from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional

import pandas as pd


_REPO_ROOT = Path(__file__).resolve().parent.parent


def get_data_pack_root() -> Optional[Path]:
    """Locate ShelfZero_Real_Data_Pack directory (env override or workspace sibling)."""
    env_dir = os.environ.get("SHELFZERO_DATA_PACK_DIR")
    candidates = []
    if env_dir:
        candidates.append(Path(env_dir))
    candidates.extend(
        [
            _REPO_ROOT / "ShelfZero_Real_Data_Pack",
            _REPO_ROOT / "ShelfZero_Real_Data_Pack" / "ShelfZero_Real_Data_Pack",
        ]
    )
    for path in candidates:
        if path.exists() and (path / "MANIFEST.json").exists():
            return path
    return None


def is_data_pack_available() -> bool:
    return get_data_pack_root() is not None


def _read_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=1)
def load_manifest() -> Dict[str, Any]:
    root = get_data_pack_root()
    if not root:
        return {}
    return _read_json(root / "MANIFEST.json")


def get_api_key_status() -> Dict[str, Any]:
    """Report availability of optional external API keys without exposing secrets."""
    ceda_set = bool(os.environ.get("CEDA_API_KEY", "").strip())
    ogd_set = bool(os.environ.get("DATA_GOV_IN_API_KEY", "").strip())
    bhashini_set = bool(
        os.environ.get("BHASHINI_USER_ID", "").strip()
        and os.environ.get("BHASHINI_ULCA_API_KEY", "").strip()
    )
    return {
        "ceda_live_key_configured": ceda_set,
        "data_gov_in_key_configured": ogd_set,
        "bhashini_voice_key_configured": bhashini_set,
        "offline_pack_ready": is_data_pack_available(),
    }


@lru_cache(maxsize=1)
def get_provenance_summary() -> Dict[str, Any]:
    manifest = load_manifest()
    files = manifest.get("files", [])
    tier_counts: Dict[str, int] = {}
    for entry in files:
        prov = entry.get("provenance", "UNKNOWN")
        tier_counts[prov] = tier_counts.get(prov, 0) + 1
    return {
        "pack_available": bool(manifest),
        "pack_name": manifest.get("pack_name", "unavailable"),
        "generated_at_utc": manifest.get("generated_at_utc"),
        "zero_fake_data_certified": bool(manifest.get("zero_fake_data_certified", False)),
        "corridor": manifest.get("corridor", "Nashik -> Pune & Mumbai (NH-60 / NH-160)"),
        "target_crops": manifest.get("target_crops", ["Tomato", "Onion", "Potato"]),
        "total_files": manifest.get("total_files", 0),
        "provenance_tiers": tier_counts,
        "api_keys": get_api_key_status(),
    }


@lru_cache(maxsize=32)
def load_domain_config(filename: str) -> Dict[str, Any]:
    root = get_data_pack_root()
    if not root:
        return {}
    path = root / "05_verified_domain_configs" / filename
    if not path.exists():
        return {}
    return _read_json(path)


@lru_cache(maxsize=1)
def get_freight_economics_dec2026() -> Dict[str, Any]:
    """
    Load freight_vehicle_economics_sic2.json and strictly apply the README §3.4
    Dec 2026 tariff override from maharashtra_tariffs_and_tolls_dec2026.json.
    """
    base = json.loads(json.dumps(load_domain_config("freight_vehicle_economics_sic2.json")))
    dec2026 = load_domain_config("maharashtra_tariffs_and_tolls_dec2026.json")
    if not base:
        return {}
    diesel_range = dec2026.get("diesel_prices_dec_2026_inr_per_litre", {}).get("nashik_range")
    if diesel_range and len(diesel_range) == 2:
        diesel_mid = round((float(diesel_range[0]) + float(diesel_range[1])) / 2.0, 2)
        base["legacy_sept_2026_diesel_price"] = base.get("state_average_diesel_price")
        base["state_average_diesel_price"] = diesel_mid
        base["effective_date"] = "2026-12-10"
        base["tariff_override_applied"] = True
        base["tariff_override_source"] = "maharashtra_tariffs_and_tolls_dec2026.json"
    return base


@lru_cache(maxsize=1)
def get_verified_domain_bundle() -> Dict[str, Any]:
    """Consolidated verified domain configurations for backend engines and UI display."""
    return {
        "provenance": get_provenance_summary(),
        "crop_biology": load_domain_config("crop_biology_usda_ucdavis.json"),
        "storage_tiers_calibrated": load_domain_config("storage_tiers_calibrated.json"),
        "tariffs_and_tolls_dec2026": load_domain_config("maharashtra_tariffs_and_tolls_dec2026.json"),
        "freight_economics": get_freight_economics_dec2026(),
        "corridor_nodes": load_domain_config("corridor_nodes_verified.json"),
        "nabcons_and_wdra": load_domain_config("nabcons_and_wdra_baselines.json"),
        "msp_reference_rates": load_domain_config("msp_reference_rates.json"),
        "mandi_arrival_seasonality": load_domain_config("mandi_arrival_seasonality.json"),
        "state_apmc_rates": load_domain_config("state_apmc_rates_sic2.json"),
        "voice_i18n_templates": load_domain_config("voice_i18n_templates.json"),
    }


@lru_cache(maxsize=8)
def load_ceda_daily_df(crop: str) -> pd.DataFrame:
    """Load observed CEDA 2019-2025 daily Maharashtra prices & arrival tonnage."""
    root = get_data_pack_root()
    if not root:
        return pd.DataFrame()
    crop_key = crop.lower().strip()
    path = (
        root
        / "01_mandi_prices_and_arrivals"
        / "ceda_observed"
        / f"ceda_{crop_key}_maharashtra_state_2019_2025.csv"
    )
    if not path.exists():
        return pd.DataFrame()
    df = pd.read_csv(path)
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    for col in ("min_price_inr_q", "max_price_inr_q", "modal_price_inr_q", "arrival_quantity_tonnes"):
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")
    df = df.dropna(subset=["date"]).sort_values("date").reset_index(drop=True)
    return df


@lru_cache(maxsize=8)
def load_live_mandi_records(crop: str) -> Dict[str, Any]:
    """Load Dec 10, 2026 keyless Maharashtra market-level records."""
    root = get_data_pack_root()
    if not root:
        return {"records": [], "provenance": "UNAVAILABLE"}
    crop_key = crop.lower().strip()
    path = (
        root
        / "01_mandi_prices_and_arrivals"
        / "live_keyless_fallback"
        / f"mandi_api_mh_{crop_key}.json"
    )
    if not path.exists():
        return {"records": [], "provenance": "UNAVAILABLE"}
    payload = _read_json(path)
    records = payload.get("data") or payload.get("records") or []
    return {
        "records": records,
        "meta": payload.get("meta", {}),
        "provenance": "LIVE_API_FETCHED_2026_12_10",
        "source": "https://mandi-api.onrender.com/v1/prices",
    }


@lru_cache(maxsize=16)
def load_ogd_snapshot(filename: str) -> Dict[str, Any]:
    root = get_data_pack_root()
    if not root:
        return {}
    path = root / "01_mandi_prices_and_arrivals" / "data_gov_in_snapshots" / filename
    if not path.exists():
        return {}
    return _read_json(path)


@lru_cache(maxsize=1)
def load_osrm_matrix() -> Dict[str, Any]:
    root = get_data_pack_root()
    if not root:
        return {}
    path = root / "04_corridor_geo_routing_and_infra" / "osrm_corridor_matrix" / "corridor_15x15_osrm_matrix.json"
    if not path.exists():
        return {}
    return _read_json(path)


@lru_cache(maxsize=16)
def load_geo_json(rel_path: str) -> Any:
    root = get_data_pack_root()
    if not root:
        return None
    path = root / "04_corridor_geo_routing_and_infra" / rel_path
    if not path.exists():
        return None
    return _read_json(path)


@lru_cache(maxsize=32)
def load_weather_json(rel_path: str) -> Dict[str, Any]:
    root = get_data_pack_root()
    if not root:
        return {}
    path = root / "02_weather_and_solar" / rel_path
    if not path.exists():
        return {}
    return _read_json(path)


def clear_all_caches() -> None:
    """Helper for tests or runtime reloads."""
    for fn in (
        load_manifest,
        get_provenance_summary,
        load_domain_config,
        get_freight_economics_dec2026,
        get_verified_domain_bundle,
        load_ceda_daily_df,
        load_live_mandi_records,
        load_ogd_snapshot,
        load_osrm_matrix,
        load_geo_json,
        load_weather_json,
    ):
        fn.cache_clear()


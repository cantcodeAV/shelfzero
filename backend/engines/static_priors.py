"""Clean loader for verified static domain priors (ICAR-DOGR, MSAMB, NHB, NABCONS, NSO 587)."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List

_CFG_DIR = Path(__file__).resolve().parents[2] / "ShelfZero_Real_Data_Pack" / "05_verified_domain_configs"

NSO_587_PRIOR: Dict[str, Any] = {
    "source": "MoSPI NSO Report No. 587 (NSS 77th Round, Situation Assessment of Agricultural Households, 2018-19)",
    "scope": "static_context_prior",
    "note": "Used only for smallholder lot-size and cash-constraint context; never treated as live telemetry.",
    "smallholder_share_pct_approx": 86.0,
}


def _load_json(filename: str) -> Dict[str, Any]:
    path = _CFG_DIR / filename
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def load_static_priors() -> Dict[str, Any]:
    biology = _load_json("crop_biology_usda_ucdavis.json")
    seasonality = _load_json("mandi_arrival_seasonality.json")
    nabcons = _load_json("nabcons_and_wdra_baselines.json")
    return {
        "biology": biology,
        "seasonality": seasonality,
        "nabcons": nabcons,
        "nso_587": NSO_587_PRIOR,
    }


def get_seasonal_congestion_prior(crop: str, month: int) -> Dict[str, Any]:
    """Return agronomic calendar congestion prior (peak/shoulder/off_peak) from DMI/NHB/ICAR-DOGR/MSAMB."""
    priors = load_static_priors()
    commodities = (priors.get("seasonality") or {}).get("arrival_season_calendar", {}).get("commodities", {})
    key = crop.strip().capitalize()
    entry = commodities.get(key, {})
    peak: List[int] = entry.get("peakMonths", [])
    shoulder: List[int] = entry.get("shoulderMonths", [])

    if month in peak:
        regime, mult = "peak", 1.35
    elif month in shoulder:
        regime, mult = "shoulder", 1.10
    else:
        regime, mult = "off_peak", 0.85

    return {
        "crop": crop.lower(),
        "month": month,
        "regime": regime,
        "arrival_pressure_multiplier": mult,
        "note": entry.get("note", "Agronomic calendar prior; not live daily tonnage."),
        "provenance": "static_agronomic_calendar_prior",
    }


def get_static_priors_summary() -> Dict[str, Any]:
    priors = load_static_priors()
    bio = priors.get("biology", {})
    onion = (bio.get("crops") or {}).get("onion", {})
    nab = priors.get("nabcons", {})
    return {
        "provenance": "STATIC_VERIFIED_PRIORS",
        "sources": {
            "biology": bio.get("sources", []),
            "seasonality": (priors.get("seasonality") or {}).get("sources", []),
            "post_harvest_and_storage": (nab.get("post_harvest_losses_pct") or {}).get("sources", []),
            "smallholder_context": NSO_587_PRIOR,
        },
        "d05_onion_dormancy_bounds": {
            "u_shaped_sprouting_danger_zone_c": (onion.get("non_monotonic_hazards") or {}).get(
                "u_shaped_sprouting_danger_zone_c", [5.0, 25.0]
            ),
            "icar_dogr_kanda_chawl": (onion.get("optimal_conditions") or {}).get("icar_dogr_kanda_chawl", {}),
            "cold_store_pungent": (onion.get("optimal_conditions") or {}).get("cold_store_pungent", {}),
            "note": "Onion shelf-life is non-monotonic (dormancy + U-shaped sprouting); Q10 alone is restricted.",
        },
        "maharashtra_nabcons_loss_pct": (nab.get("post_harvest_losses_pct") or {}).get("crops", {}),
        "cold_storage_infra": nab.get("cold_storage_infrastructure", {}),
    }

from __future__ import annotations

from functools import lru_cache
from typing import Any, Dict, List, Optional, Tuple

from data_loader import (
    get_freight_economics_dec2026,
    load_domain_config,
    load_geo_json,
    load_osrm_matrix,
)
from engines.price_forecaster import get_mandi_intelligence


# Canonical mapping from ShelfZero corridor IDs to OSRM 15x15 matrix node IDs
SHELFZERO_TO_OSRM_NODE: Dict[str, str] = {
    "APMC-NSK": "apmc_nashik",
    "APMC-LSG": "apmc_lasalgaon",
    "APMC-PUNE": "apmc_pune_gultekdi",
    "APMC-MUM": "apmc_vashi",
    "HUB-PMP": "apmc_pimpalgaon",
    "HUB-PMP-01": "apmc_pimpalgaon",
    "HUB-LSG": "apmc_lasalgaon",
    "HUB-LSG-02": "apmc_lasalgaon",
    "HUB-SNR": "apmc_sinnar",
    "HUB-SNR-03": "apmc_sinnar",
    "CHM-PMP-EVAP1": "apmc_pimpalgaon",
    "CHM-PMP-ZECC1": "apmc_pimpalgaon",
    "CHM-LSG-SOL1": "apmc_lasalgaon",
    "CHM-LSG-AMB1": "apmc_lasalgaon",
    "CHM-SNR-COLD1": "apmc_sinnar",
}


def resolve_osrm_node_id(node_or_name: str) -> Optional[str]:
    if not node_or_name:
        return None
    if node_or_name in SHELFZERO_TO_OSRM_NODE:
        return SHELFZERO_TO_OSRM_NODE[node_or_name]
    low = node_or_name.lower()
    if low.startswith(("apmc_", "fpo_", "wh_")):
        return low
    keyword_map = {
        "lasalgaon": "apmc_lasalgaon",
        "pimpalgaon": "apmc_pimpalgaon",
        "niphad": "apmc_pimpalgaon",
        "nashik": "apmc_nashik",
        "sinnar": "apmc_sinnar",
        "yeola": "apmc_yeola",
        "sahyadri": "fpo_sahyadri",
        "dindori": "fpo_sahyadri",
        "ambad": "wh_ambad_mahamarkfed",
        "manmad": "wh_manmad_mahamarkfed",
        "narayangaon": "apmc_narayangaon",
        "junnar": "apmc_narayangaon",
        "manchar": "apmc_manchar",
        "chakan": "apmc_chakan",
        "gultekdi": "apmc_pune_gultekdi",
        "pune": "apmc_pune_gultekdi",
        "moshi": "apmc_moshi",
        "kalamboli": "wh_kalamboli_mahamarkfed",
        "vashi": "apmc_vashi",
        "mumbai": "apmc_vashi",
    }
    for kw, target in keyword_map.items():
        if kw in low:
            return target
    return None


@lru_cache(maxsize=1)
def _osrm_index() -> Tuple[Dict[str, int], List[List[float]], List[List[float]], List[Dict[str, Any]]]:
    data = load_osrm_matrix()
    nodes = data.get("nodes", [])
    idx_map = {n["id"]: i for i, n in enumerate(nodes) if isinstance(n, dict) and "id" in n}
    return idx_map, data.get("distances_meters", []), data.get("durations_seconds", []), nodes


def lookup_osrm_leg(origin_ref: str, dest_ref: str) -> Optional[Dict[str, Any]]:
    """Return exact OSRM road distance (km) and driving duration (hours) between two corridor nodes."""
    o_id = resolve_osrm_node_id(origin_ref)
    d_id = resolve_osrm_node_id(dest_ref)
    if not o_id or not d_id:
        return None
    idx_map, dist_m, dur_s, _ = _osrm_index()
    if o_id not in idx_map or d_id not in idx_map:
        return None
    i, j = idx_map[o_id], idx_map[d_id]
    try:
        meters = float(dist_m[i][j])
        seconds = float(dur_s[i][j])
    except (IndexError, TypeError, ValueError):
        return None
    return {
        "origin_osrm_id": o_id,
        "dest_osrm_id": d_id,
        "distance_km": round(meters / 1000.0, 2),
        "duration_hours": round(seconds / 3600.0, 2),
        "routing_source": "OSRM_15X15_ROAD_MATRIX",
    }


def _corridor_toll_inr(dest_osrm_id: str, vehicle_id: str) -> float:
    tariffs = load_domain_config("maharashtra_tariffs_and_tolls_dec2026.json")
    tolls = tariffs.get("corridor_tolls_inr", {})
    is_heavy = vehicle_id == "medium_truck"
    if dest_osrm_id in ("apmc_pune_gultekdi", "apmc_moshi", "apmc_chakan", "apmc_manchar"):
        nh60 = tolls.get("nh60_nashik_to_pune", {})
        return float(nh60.get("combined_2_axle_truck_rs", 835) if is_heavy else nh60.get("combined_lcv_rs", 400))
    if dest_osrm_id in ("apmc_vashi", "wh_kalamboli_mahamarkfed"):
        nh160 = tolls.get("nh160_nashik_to_mumbai", {})
        rng = nh160.get("combined_2_axle_range_rs", [505, 965]) if is_heavy else nh160.get("combined_lcv_range_rs", [240, 485])
        return round((float(rng[0]) + float(rng[1])) / 2.0, 0)
    return 0.0


def compute_vehicle_trip_cost(
    distance_km: float,
    quantity_q: float,
    vehicle_id: str = "pickup_1t",
    dest_osrm_id: str = "",
) -> Dict[str, Any]:
    """
    Diesel-indexed vehicle cost model using Dec 2026 Nashik diesel override (₹98.98/L)
    + NH-60 / NH-160 FASTag tolls.
    """
    econ = get_freight_economics_dec2026()
    diesel = float(econ.get("state_average_diesel_price", 98.98))
    fuel_share = float(econ.get("fuel_cost_share_pct", 58.0)) / 100.0
    rt_factor = float(econ.get("round_trip_factor", 2.0))
    vehicles = {v["id"]: v for v in econ.get("vehicles", [])}
    v = vehicles.get(vehicle_id) or next(iter(vehicles.values()), None)
    if not v:
        return {"total_trip_inr": round(distance_km * 22.0, 2), "cost_per_q": round((distance_km * 22.0) / max(quantity_q, 1.0), 2)}

    rate_per_km = (diesel / float(v["mileageKmPerLitre"])) / fuel_share * rt_factor
    raw_trip = (
        float(v["fixedVehicleBaseRs"])
        + distance_km * rate_per_km
        + quantity_q * distance_km * float(v["incrementalPerQtlKmRs"])
    )
    toll_inr = _corridor_toll_inr(dest_osrm_id, vehicle_id)
    total_trip = max(float(v["minTripChargeRs"]), raw_trip) + toll_inr
    return {
        "vehicle_id": v["id"],
        "vehicle_name": v["name"],
        "capacity_q": float(v["capacityQuintals"]),
        "diesel_inr_per_l": diesel,
        "derived_rate_inr_per_km": round(rate_per_km, 2),
        "fastag_toll_inr": toll_inr,
        "total_trip_inr": round(total_trip, 2),
        "cost_per_q": round(total_trip / max(quantity_q, 1.0), 2),
        "tariff_period": econ.get("effective_date", "2026-12-10"),
    }


def compute_apmc_deductions_per_q(
    crop: str,
    modal_price_inr_q: float,
    is_off_yard_processor: bool = False,
) -> Dict[str, float]:
    """Lasalgaon / Maharashtra APMC statutory fees vs 0% off-yard processor deregulation."""
    if is_off_yard_processor:
        return {
            "commission_adat_inr_q": 0.0,
            "tolai_hamali_inr_q": 0.0,
            "total_apmc_deduction_inr_q": 0.0,
            "adat_pct": 0.0,
        }
    tariffs = load_domain_config("maharashtra_tariffs_and_tolls_dec2026.json")
    las = tariffs.get("apmc_fees", {}).get("lasalgaon_apmc", {})
    adat_map = las.get("commission_adat_pct_seller_paid", {})
    adat_pct = float(adat_map.get("onion", 4.0) if crop.lower() == "onion" else adat_map.get("tomato_and_vegetables", 6.0))
    adat_inr = modal_price_inr_q * (adat_pct / 100.0)
    tolai = float(
        las.get("tolai_weighment_rs_per_quintal", {}).get(
            "onion_per_q_rs" if crop.lower() == "onion" else "tomato_per_q_rs", 2.5
        )
    )
    hamali = float(
        las.get("hamali_handling_rs_per_quintal", {}).get(
            "onion_hamali_per_q_rs" if crop.lower() == "onion" else "tomato_per_q_rs", 2.75
        )
    )
    return {
        "commission_adat_inr_q": round(adat_inr, 2),
        "tolai_hamali_inr_q": round(tolai + hamali, 2),
        "total_apmc_deduction_inr_q": round(adat_inr + tolai + hamali, 2),
        "adat_pct": adat_pct,
    }


def get_apmc_schedule_info(dest_osrm_id: str) -> Dict[str, Any]:
    cfg = load_domain_config("corridor_nodes_verified.json")
    for m in cfg.get("apmc_markets_and_timetables", []):
        if m.get("id") == dest_osrm_id:
            return m
    return {}


def compare_corridor_routes(
    origin_ref: str = "apmc_lasalgaon",
    crop: str = "tomato",
    quantity_q: float = 10.0,
    day_of_week: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Compare real OSRM routes from origin to major corridor APMCs and Tier-3 processor hubs
    using observed Dec 2026 prices, Dec 2026 diesel/tolls, APMC fees, and auction closures.
    """
    mandi_intel = get_mandi_intelligence(crop)
    base_price = float(mandi_intel.get("summary", {}).get("live_median_modal_inr_q") or 1400.0)
    live_markets = mandi_intel.get("market_comparisons", [])

    def _match_live_price(keywords: List[str], fallback_mult: float) -> Tuple[float, str]:
        for m in live_markets:
            name_low = f"{m['market']} {m['district']}".lower()
            if any(k in name_low for k in keywords) and m["modal_price_inr_q"] > 0:
                return float(m["modal_price_inr_q"]), f"OBSERVED ({m['market']}, {m['arrival_date']})"
        return round(base_price * fallback_mult, 1), "MH_MEDIAN_BENCHMARK"

    vehicle_id = "chhota_hathi" if quantity_q <= 12.0 else ("pickup_1t" if quantity_q <= 25.0 else "medium_truck")

    candidates = [
        ("apmc_lasalgaon", "Lasalgaon APMC", ["lasalgaon"], 0.96, False),
        ("apmc_pimpalgaon", "Pimpalgaon Baswant APMC", ["pimpalgaon"], 0.98, False),
        ("apmc_nashik", "Nashik APMC", ["nashik"], 1.00, False),
        ("apmc_pune_gultekdi", "Pune Gultekdi APMC", ["pune", "gultekdi"], 1.12, False),
        ("apmc_moshi", "Pune Moshi Sub-Yard", ["moshi", "pune"], 1.10, False),
        ("apmc_vashi", "Mumbai Vashi APMC", ["mumbai", "vashi"], 1.18, False),
        ("fpo_sahyadri", "Sahyadri Farms (Direct Tier-3 Processor, 0% APMC Fee)", [], 0.72, True),
    ]

    routes: List[Dict[str, Any]] = []
    for dest_id, label, kws, mult, is_proc in candidates:
        leg = lookup_osrm_leg(origin_ref, dest_id)
        if not leg:
            continue
        gross_price, price_source = _match_live_price(kws, mult)
        trip = compute_vehicle_trip_cost(leg["distance_km"], quantity_q, vehicle_id=vehicle_id, dest_osrm_id=dest_id)
        fees = compute_apmc_deductions_per_q(crop, gross_price, is_off_yard_processor=is_proc)
        sched = get_apmc_schedule_info(dest_id)
        closed_day = sched.get("weekly_closed_day")
        is_closed = bool(day_of_week and closed_day and day_of_week.lower() == str(closed_day).lower())
        net_per_q = round(gross_price - trip["cost_per_q"] - fees["total_apmc_deduction_inr_q"], 2)
        routes.append(
            {
                "dest_id": dest_id,
                "dest_name": label,
                "is_off_yard_processor": is_proc,
                "distance_km": leg["distance_km"],
                "duration_hours": leg["duration_hours"],
                "routing_source": leg["routing_source"],
                "gross_price_inr_q": gross_price,
                "price_source": price_source,
                "vehicle_name": trip["vehicle_name"],
                "freight_inr_q": trip["cost_per_q"],
                "fastag_toll_inr": trip["fastag_toll_inr"],
                "apmc_deduction_inr_q": fees["total_apmc_deduction_inr_q"],
                "adat_pct": fees["adat_pct"],
                "net_realization_inr_q": net_per_q,
                "weekly_closed_day": closed_day,
                "closed_on_selected_day": is_closed,
                "auction_windows": sched.get("auction_windows") or ([sched["veg_peak_arrival_window"]] if sched.get("veg_peak_arrival_window") else []),
            }
        )

    routes.sort(key=lambda r: (r["closed_on_selected_day"], -r["net_realization_inr_q"]))
    return {
        "origin_osrm_id": resolve_osrm_node_id(origin_ref) or origin_ref,
        "crop": crop,
        "quantity_q": quantity_q,
        "recommended_dest": routes[0]["dest_name"] if routes else None,
        "routes": routes,
        "provenance": "OSRM_15X15_AND_DEC2026_TARIFFS",
    }


@lru_cache(maxsize=1)
def get_geo_infrastructure_summary() -> Dict[str, Any]:
    """
    Verified geographical intelligence combining:
    - 82 Maharashtra APMCs (mandi_locations_all.json)
    - 8 WDRA/MSAMB warehouses (warehouses_and_cold_storage_sic2.json)
    - Verified corridor nodes (APMC timetables, FPOs, MahaMARKFED godowns, 77 MoFPI cold chains, Tier-3/4)
    - OSM Overpass corridor cold-storage/warehouse/marketplace POIs (corridor_osm_facilities.json)
    """
    mandis_raw = load_geo_json("sic2_verified_geo/mandi_locations_all.json") or {}
    warehouses_raw = load_geo_json("sic2_verified_geo/warehouses_and_cold_storage_sic2.json") or {}
    osm_raw = load_geo_json("osm_overpass_maharashtra/corridor_osm_facilities.json") or {}
    corridor_cfg = load_domain_config("corridor_nodes_verified.json")

    mandis = mandis_raw.get("mandis", mandis_raw) if isinstance(mandis_raw, dict) else mandis_raw
    if not isinstance(mandis, list):
        mandis = []

    warehouses = warehouses_raw.get("warehouses", warehouses_raw) if isinstance(warehouses_raw, dict) else warehouses_raw
    if not isinstance(warehouses, list):
        warehouses = []

    osm_elements = osm_raw.get("elements", []) if isinstance(osm_raw, dict) else []
    osm_points: List[Dict[str, Any]] = []
    osm_category_counts: Dict[str, int] = {}
    for el in osm_elements:
        tags = el.get("tags", {}) or {}
        lat = el.get("lat") or (el.get("center") or {}).get("lat")
        lon = el.get("lon") or (el.get("center") or {}).get("lon")
        if lat is None or lon is None:
            continue
        cat = (
            "cold_storage"
            if ("cold" in str(tags.get("name", "")).lower() or tags.get("building") == "cold_storage" or tags.get("industrial") == "cold_storage")
            else ("marketplace" if tags.get("amenity") == "marketplace" else "warehouse")
        )
        osm_category_counts[cat] = osm_category_counts.get(cat, 0) + 1
        name = tags.get("name") or tags.get("name:en") or f"OSM {cat.replace('_', ' ').title()}"
        if len(osm_points) < 120:
            osm_points.append(
                {
                    "id": f"osm-{el.get('id')}",
                    "name": name,
                    "category": cat,
                    "lat": round(float(lat), 5),
                    "lon": round(float(lon), 5),
                }
            )

    return {
        "counts": {
            "verified_maharashtra_apmcs": len(mandis),
            "wdra_msamb_warehouses": len(warehouses),
            "mahamarkfed_godowns": len(corridor_cfg.get("mahamarkfed_and_wdra_warehouses", [])),
            "msamb_fpo_aggregators": len(corridor_cfg.get("msamb_verified_fpo_aggregators", [])),
            "mofpi_mh_cold_chains": corridor_cfg.get("mofpi_completed_cold_chain_projects_mh_sample", {}).get("state_total_projects", 77),
            "osm_corridor_facilities_total": len(osm_elements),
            "osm_by_category": osm_category_counts,
        },
        "corridor_apmcs_with_timetables": corridor_cfg.get("apmc_markets_and_timetables", []),
        "mahamarkfed_and_wdra_warehouses": corridor_cfg.get("mahamarkfed_and_wdra_warehouses", []),
        "msamb_fpo_aggregators": corridor_cfg.get("msamb_verified_fpo_aggregators", []),
        "mofpi_cold_chains": corridor_cfg.get("mofpi_completed_cold_chain_projects_mh_sample", {}),
        "tier3_processors_zero_fee": corridor_cfg.get("tier3_secondary_processors_zero_apmc_fee", []),
        "tier4_zero_waste_floor": corridor_cfg.get("tier4_zero_waste_floor", []),
        "maharashtra_apmcs_sample": mandis[:40],
        "osm_facilities_sample": osm_points,
        "provenance": "VERIFIED_OSM_OSRM_AND_PUBLIC_REGISTRIES",
    }


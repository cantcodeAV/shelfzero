from __future__ import annotations

import csv
import io
import zipfile
from functools import lru_cache
from typing import Any, Dict, List, Optional

from data_loader import get_data_pack_root


@lru_cache(maxsize=1)
def _load_zenodo_door_open_trace() -> Dict[str, Any]:
    """
    Load a real 40-point physical cold-room door-open thermal trace from
    Zenodo 15130001 (Henrichs et al., IEEE ACSOS-C 2025, CC BY 4.0).
    """
    root = get_data_pack_root()
    if not root:
        return {"available": False, "points": []}
    z_dir = root / "03_iot_cold_room_and_transit_waveforms" / "zenodo_15130001_cold_room"
    zip_path = z_dir / "Preprocessed.zip"
    actions_path = z_dir / "experiment_actions.csv"
    if not zip_path.exists():
        return {"available": False, "points": []}

    door_events: List[Dict[str, str]] = []
    if actions_path.exists():
        with actions_path.open("r", encoding="latin-1") as f:
            reader = csv.DictReader(f, delimiter=";")
            for row in reader:
                action = (row.get("Action") or "").strip()
                if "Door" in action:
                    door_events.append(
                        {
                            "date": (row.get("Date") or "").strip(),
                            "action": action,
                            "start_time": (row.get("Start Time") or "").strip(),
                            "end_time": (row.get("End Time") or "").strip(),
                        }
                    )

    raw_rows: List[Dict[str, Any]] = []
    with zipfile.ZipFile(zip_path) as zf:
        target_member = "SENSOR01_preprocessed.csv"
        if target_member not in zf.namelist():
            target_member = zf.namelist()[0]
        with zf.open(target_member) as fh:
            text_stream = io.TextIOWrapper(fh, encoding="latin-1")
            reader = csv.DictReader(text_stream, delimiter=";")
            # Sample first 1,200 rows (covering the first Door opened/closed experiment window)
            for idx, row in enumerate(reader):
                if idx >= 1200:
                    break
                try:
                    temp_c = float(str(row.get("Temperature", "")).replace(",", "."))
                    rh_pct = float(str(row.get("Humidity", "")).replace(",", "."))
                except ValueError:
                    continue
                raw_rows.append(
                    {
                        "date": (row.get("Date") or "").strip(),
                        "time": (row.get("Time") or "").strip(),
                        "temp_c": round(temp_c, 2),
                        "rh_pct": round(rh_pct, 1),
                    }
                )

    # Pick the segment with maximum temperature excursion (real door-open thermal rise)
    if len(raw_rows) >= 40:
        best_start = 0
        best_delta = -1.0
        for i in range(0, len(raw_rows) - 40, 10):
            window = raw_rows[i : i + 40]
            delta = max(p["temp_c"] for p in window) - min(p["temp_c"] for p in window)
            if delta > best_delta:
                best_delta = delta
                best_start = i
        points = raw_rows[best_start : best_start + 40]
    else:
        points = raw_rows

    return {
        "available": bool(points),
        "scenario": "door_open",
        "dataset": "Zenodo 15130001 Cold Room DHT22 (SENSOR01)",
        "doi": "10.5281/zenodo.15130001",
        "license": "CC BY 4.0",
        "provenance": "REAL_WAVEFORM_REPLAY",
        "sampling_interval_sec": 5,
        "door_events_logged": len(door_events),
        "sample_door_events": door_events[:6],
        "points": points,
    }


@lru_cache(maxsize=1)
def _load_mendeley_heat_spike_trace() -> Dict[str, Any]:
    """
    Load a real 40-point DHT22 controlled heat-spike trace from Mendeley Data
    (DOI 10.17632/pdsjz2wjw7.4) for Compressor Failure waveform replay.
    """
    root = get_data_pack_root()
    if not root:
        return {"available": False, "points": []}
    csv_path = (
        root
        / "03_iot_cold_room_and_transit_waveforms"
        / "mendeley_iot_datasets"
        / "dht22_heat_spikes"
        / "data_3hrs.csv"
    )
    if not csv_path.exists():
        return {"available": False, "points": []}

    rows: List[Dict[str, Any]] = []
    with csv_path.open("r", encoding="latin-1") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        for row in reader:
            if len(row) < 4:
                continue
            try:
                ts_ms = int(float(row[0]))
                rh_pct = float(row[1])
                temp_c = float(row[3])
            except ValueError:
                continue
            rows.append(
                {
                    "offset_sec": round(ts_ms / 1000.0, 1),
                    "temp_c": round(temp_c, 2),
                    "rh_pct": round(rh_pct, 1),
                }
            )

    if not rows:
        return {"available": False, "points": []}

    # Locate peak temperature index and extract a 40-point window capturing the real thermal spike
    peak_idx = max(range(len(rows)), key=lambda i: rows[i]["temp_c"])
    start_idx = max(0, peak_idx - 200)
    end_idx = min(len(rows), peak_idx + 200)
    window = rows[start_idx:end_idx]
    step = max(1, len(window) // 40)
    points = window[::step][:40]

    return {
        "available": bool(points),
        "scenario": "compressor_fail",
        "dataset": "Mendeley DHT22 Controlled Heat Spikes (3-Hour Recording)",
        "doi": "10.17632/pdsjz2wjw7.4",
        "provenance": "REAL_WAVEFORM_REPLAY",
        "total_raw_samples": len(rows),
        "peak_temp_c": max(p["temp_c"] for p in points),
        "min_temp_c": min(p["temp_c"] for p in points),
        "points": points,
    }


@lru_cache(maxsize=1)
def _load_mendeley_tomato_co2_profile() -> Dict[str, Any]:
    """
    Summarize real Mendeley Tomato Temp/RH/CO2 spoilage classification dataset
    (DOI 10.17632/czz68d9fwj.1, 10,995 rows).
    """
    root = get_data_pack_root()
    if not root:
        return {"available": False}
    csv_path = (
        root
        / "03_iot_cold_room_and_transit_waveforms"
        / "mendeley_iot_datasets"
        / "fruit_tomato_temp_rh_co2"
        / "Dataset.csv"
    )
    if not csv_path.exists():
        return {"available": False}

    stats: Dict[str, Dict[str, List[float]]] = {
        "Good": {"temp": [], "rh": [], "co2": []},
        "Bad": {"temp": [], "rh": [], "co2": []},
    }
    total_rows = 0
    with csv_path.open("r", encoding="latin-1") as f:
        reader = csv.DictReader(f)
        for row in reader:
            total_rows += 1
            if (row.get("Fruit") or "").strip().lower() != "tomato":
                continue
            cls = (row.get("Class") or "").strip()
            if cls not in stats:
                continue
            try:
                stats[cls]["temp"].append(float(row["Temp"]))
                stats[cls]["rh"].append(float(row["Humid (%)"]))
                stats[cls]["co2"].append(float(row["CO2 (pmm)"]))
            except (ValueError, KeyError):
                continue

    def _summarize(bucket: Dict[str, List[float]]) -> Dict[str, Any]:
        n = len(bucket["temp"])
        if n == 0:
            return {"count": 0}
        return {
            "count": n,
            "mean_temp_c": round(sum(bucket["temp"]) / n, 1),
            "mean_rh_pct": round(sum(bucket["rh"]) / n, 1),
            "mean_co2_ppm": round(sum(bucket["co2"]) / n, 1),
            "max_co2_ppm": round(max(bucket["co2"]), 1),
        }

    return {
        "available": True,
        "dataset": "Mendeley Fruit/Tomato Temp-RH-CO2 Spoilage Dataset",
        "doi": "10.17632/czz68d9fwj.1",
        "license": "CC BY 4.0",
        "provenance": "VERIFIED_OPEN_IOT_ARCHIVE",
        "total_dataset_rows": total_rows,
        "tomato_good": _summarize(stats["Good"]),
        "tomato_bad": _summarize(stats["Bad"]),
    }


def get_waveform_trace(scenario: str) -> Dict[str, Any]:
    if scenario == "door_open":
        return _load_zenodo_door_open_trace()
    if scenario == "compressor_fail":
        return _load_mendeley_heat_spike_trace()
    return {"available": False, "scenario": scenario, "points": []}


def get_replay_step(scenario: str, step_idx: int) -> Optional[Dict[str, Any]]:
    trace = get_waveform_trace(scenario)
    points = trace.get("points", [])
    if not points:
        return None
    idx = min(max(0, step_idx), len(points) - 1)
    pt = dict(points[idx])
    pt["step_index"] = idx
    pt["total_steps"] = len(points)
    pt["dataset"] = trace.get("dataset")
    pt["doi"] = trace.get("doi")
    pt["provenance"] = "REAL_WAVEFORM_REPLAY"
    return pt


def get_all_waveforms_summary() -> Dict[str, Any]:
    return {
        "door_open_waveform": _load_zenodo_door_open_trace(),
        "compressor_fail_waveform": _load_mendeley_heat_spike_trace(),
        "tomato_co2_spoilage_profile": _load_mendeley_tomato_co2_profile(),
        "provenance": "REAL_WAVEFORM_REPLAY",
    }


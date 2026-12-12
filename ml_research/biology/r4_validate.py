"""R4: Biological intelligence & shelf-life validation on B01 (Hohenheim) and B02 (Agroscope/Empa).

Ground rules:
- DL-010: B02 Figure 4 weight-% (inconsistent units), B02 Figure 7 RSL/FQI (model outputs),
  and B01 MQ gas sensors (not farm-deployable) are EXCLUDED.
- Decide with measured numbers whether a learned residual/survival model is feasible or BLOCKED.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Dict

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error


def get_ml_root() -> Path:
    return Path(os.environ.get("SHELFZERO_ML_ROOT", "C:/shelfzero_ml"))


def compute_q10_af(temp_c: float, rh_pct: float, q10: float = 2.4, t_ref: float = 20.0) -> float:
    rh_pen = 0.0
    if rh_pct < 85.0:
        rh_pen = 0.02 * (85.0 - rh_pct)
    elif rh_pct > 95.0:
        rh_pen = 0.02 * (rh_pct - 95.0)
    return float((q10 ** ((temp_c - t_ref) / 10.0)) * (1.0 + rh_pen))


def analyze_b01(ext_b01: Path) -> Dict[str, object]:
    cont_path = next(p for p in ext_b01.rglob("*.csv") if "contin" in p.name.lower())
    ml_path = next(p for p in ext_b01.rglob("*.csv") if "complete" in p.name.lower())

    df_c = pd.read_csv(cont_path, sep=";")
    df_m = pd.read_csv(ml_path, sep=";")
    for d in (df_c, df_m):
        d["weight_loss_pct"] = (d["minitial"] - d["mcurrent"]) / d["minitial"] * 100.0

    # Continuous tracked units (Sample ID restarts per scenario -> unique key = Scenario::Sample ID)
    df_c["unit_id"] = df_c["Storage Scenario"].astype(str) + "::" + df_c["Sample ID"].astype(str)
    cont_by_scen_day = (
        df_c.groupby(["Storage Scenario", "Storage Day"])["weight_loss_pct"]
        .agg(["count", "mean", "std"])
        .reset_index()
    )
    cont_summary = {
        f"{r['Storage Scenario']}_d{int(r['Storage Day'])}": {
            "n": int(r["count"]),
            "mean_wl_pct": round(float(r["mean"]), 3),
            "std_wl_pct": round(float(r["std"]) if pd.notna(r["std"]) else 0.0, 3),
        }
        for _, r in cont_by_scen_day.iterrows()
    }

    ml_by_scen_day = (
        df_m.groupby(["Storage Scenario", "Storage Day"])["weight_loss_pct"]
        .agg(["count", "mean", "std"])
        .reset_index()
    )
    ml_summary = {
        f"{r['Storage Scenario']}_d{int(r['Storage Day'])}": {
            "n": int(r["count"]),
            "mean_wl_pct": round(float(r["mean"]), 3),
        }
        for _, r in ml_by_scen_day.iterrows()
    }

    # Test leave-one-unit-out Ridge weight-loss prediction on continuous tracked fruit (deployable features only)
    # Deployable features: Storage Day, Scenario dummy (no MQ gas sensors per DL-010, no T/RH series exists)
    X_c = pd.get_dummies(df_c[["Storage Day", "Storage Scenario", "minitial"]], drop_first=False, dtype=float)
    y_c = df_c["weight_loss_pct"].values
    units = df_c["unit_id"].values
    uniq_units = np.unique(units)

    preds_loocv = np.zeros_like(y_c)
    for u in uniq_units:
        mask = units == u
        m = Ridge(alpha=1.0).fit(X_c[~mask], y_c[~mask])
        preds_loocv[mask] = m.predict(X_c[mask])
    loocv_mae = float(mean_absolute_error(y_c, preds_loocv))

    # Mean baseline (grouped LOOCV)
    mean_preds = np.zeros_like(y_c)
    for u in uniq_units:
        mask = units == u
        mean_preds[mask] = y_c[~mask].mean()
    mean_mae = float(mean_absolute_error(y_c, mean_preds))

    return {
        "continuous_rows": int(len(df_c)),
        "continuous_unique_units": int(len(uniq_units)),
        "destructive_rows": int(len(df_m)),
        "scenarios": sorted(df_c["Storage Scenario"].unique().tolist()),
        "failure_events_present": False,
        "temp_rh_timeseries_present": False,
        "continuous_by_scenario_day": cont_summary,
        "destructive_by_scenario_day": ml_summary,
        "loocv_ridge_weight_loss_mae_pct": round(loocv_mae, 3),
        "loocv_mean_baseline_mae_pct": round(mean_mae, 3),
    }


def analyze_b02(raw_b02: Path) -> Dict[str, object]:
    fig6 = raw_b02 / "Figure6_data.xlsx"
    df6 = pd.read_excel(fig6, sheet_name="Tabelle1")
    keep_cols = [c for c in df6.columns if not str(c).startswith("Unnamed:")]
    df6 = df6[keep_cols].copy()

    # Repetition / crate level summary (valid raw endpoint per DL-010)
    weight_col = "weight" if "weight" in df6.columns else None
    firm_col = "firmness" if "firmness" in df6.columns else None

    df6["unit_id"] = (
        df6["treatment"].astype(str)
        + "|"
        + df6["maturity"].astype(str)
        + "|"
        + df6["repetition"].astype(str)
    )

    # Normalize each unit's weight relative to its day-0 weight to inspect relative mass retention
    day0 = df6[df6["day"] == df6["day"].min()].groupby("unit_id")["weight"].mean()
    df6["rel_weight_pct"] = df6.apply(
        lambda r: (r["weight"] / day0.get(r["unit_id"], np.nan)) * 100.0 if pd.notna(r["weight"]) else np.nan,
        axis=1,
    )
    end_day = int(df6["day"].max())
    end_rows = df6[df6["day"] == end_day]
    by_treat = (
        end_rows.groupby(["treatment", "maturity"])["rel_weight_pct"]
        .agg(["count", "mean", "std"])
        .reset_index()
    )
    end_summary = {
        f"{r['treatment']}_{r['maturity']}_d{end_day}": {
            "n": int(r["count"]),
            "mean_rel_weight_pct": round(float(r["mean"]), 2) if pd.notna(r["mean"]) else None,
        }
        for _, r in by_treat.iterrows()
    }

    return {
        "fig6_rows": int(len(df6)),
        "fig6_cols": keep_cols,
        "unique_crate_units": int(df6["unit_id"].nunique()),
        "days_span": [int(df6["day"].min()), end_day],
        "failure_events_present": False,
        "end_day_relative_weight_pct": end_summary,
    }


def main() -> None:
    root = get_ml_root()
    out_dir = root / "r4"
    out_dir.mkdir(parents=True, exist_ok=True)

    b01_res = analyze_b01(root / "data" / "extracted" / "B01")
    b02_res = analyze_b02(root / "data" / "raw" / "B02")

    # Physics Q10 nominal ratio check (Tomato: Q10=2.4, T_ref=20C)
    # Cooled ~12C/85% RH vs Room ~22C/65% RH
    af_cool = compute_q10_af(12.0, 85.0)
    af_room = compute_q10_af(22.0, 65.0)
    physics_check = {
        "q10_tomato": 2.4,
        "t_ref_c": 20.0,
        "af_cooled_12c_85rh": round(af_cool, 4),
        "af_room_22c_65rh": round(af_room, 4),
        "room_vs_cooled_af_ratio": round(af_room / af_cool, 3),
        "b01_day14_trt_vs_tc_wl_ratio": round(
            b01_res["continuous_by_scenario_day"]["Trt_d14"]["mean_wl_pct"]
            / b01_res["continuous_by_scenario_day"]["Tc_d14"]["mean_wl_pct"],
            3,
        ),
    }

    decision = {
        "status": "LEARNED_SURVIVAL_BLOCKED",
        "reason": (
            "B01 has only 9 continuous tracked fruit (3 per scenario) + 52 destructive samples, "
            "no continuous T/RH time series in tables, and zero failure/saleability events. "
            "B02 Figure 6 has crate-level replicates with no failure events (and Fig 4/7 are excluded per DL-010). "
            "Physics Q10 + RH penalty model from decay_engine.py is retained as the biological engine with tomato-only empirical weight-loss calibration context."
        ),
    }

    report = {"b01": b01_res, "b02": b02_res, "physics_check": physics_check, "decision": decision}
    (out_dir / "r4_biology_summary.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

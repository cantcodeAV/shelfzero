"""R5: Cold-room thermal forecasting on T01 (Hohenheim DHT22, 9 sensors, 1 room, ~9 days).

Ground rules:
- Parse DD.MM.YYYY + HH:MM:SS explicitly (dayfirst=True).
- Split chronologically by day block, NEVER by sensor (all 9 sensors are in one room).
- Mandatory baselines: Persistence, Linear slope, and 1st-order RC thermal model before ML.
- Safe artifacts only (LightGBM .txt, Ridge .json). No pickle.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
from typing import Dict, List

import lightgbm as lgb
import numpy as np
import pandas as pd
from scipy.optimize import minimize
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error


def get_ml_root() -> Path:
    return Path(os.environ.get("SHELFZERO_ML_ROOT", "C:/shelfzero_ml"))


def load_t01_room(root: Path) -> pd.DataFrame:
    ext = root / "data" / "extracted" / "T01"
    raw = root / "data" / "raw" / "T01"

    temp_frames = []
    rh_frames = []
    for csv_path in sorted(ext.rglob("*.csv")):
        df = pd.read_csv(csv_path, sep=None, engine="python")
        df["ts"] = pd.to_datetime(
            df["Date"].astype(str) + " " + df["Time"].astype(str),
            format="%d.%m.%Y %H:%M:%S",
            errors="coerce",
        )
        df = df.dropna(subset=["ts"]).set_index("ts").sort_index()
        s_t = df["Temperature"].astype(float).resample("5min").mean().rename(csv_path.stem)
        s_h = df["Humidity"].astype(float).resample("5min").mean().rename(csv_path.stem)
        temp_frames.append(s_t)
        rh_frames.append(s_h)

    t_mat = pd.concat(temp_frames, axis=1)
    h_mat = pd.concat(rh_frames, axis=1)
    room = pd.DataFrame({
        "temp_c": t_mat.mean(axis=1),
        "rh_pct": h_mat.mean(axis=1),
        "n_sensors": t_mat.notna().sum(axis=1),
    }).dropna(subset=["temp_c", "rh_pct"])

    # Align door-open events causally
    actions_path = raw / "experiment_actions.csv"
    room["door_open"] = 0.0
    if actions_path.exists():
        act = pd.read_csv(actions_path, sep=None, engine="python")
        # Parse start/end timestamps if present
        cols_low = {c.lower(): c for c in act.columns}
        if "action" in cols_low:
            door_rows = act[act[cols_low["action"]].astype(str).str.lower().str.contains("door", na=False)]
            for _, r in door_rows.iterrows():
                vals = [str(v) for v in r.values]
                ts_found = []
                for v in vals:
                    parsed = pd.to_datetime(v, dayfirst=True, errors="coerce")
                    if pd.notna(parsed):
                        ts_found.append(parsed)
                if len(ts_found) >= 2:
                    t0, t1 = min(ts_found), max(ts_found)
                    room.loc[(room.index >= t0) & (room.index <= t1), "door_open"] = 1.0
                elif len(ts_found) == 1:
                    t0 = ts_found[0]
                    room.loc[(room.index >= t0) & (room.index <= t0 + pd.Timedelta(minutes=15)), "door_open"] = 1.0

    return room


def fit_rc_model(tr: pd.DataFrame) -> Dict[str, float]:
    """Fit 1st-order RC thermal step: T[t+1] = T[t] + alpha*(T_eq - T[t]) + beta*door_open[t]."""
    t_vals = tr["temp_c"].values
    d_vals = tr["door_open"].values
    y_next = t_vals[1:]
    t_cur = t_vals[:-1]
    d_cur = d_vals[:-1]

    def loss_fn(params):
        alpha, t_eq, beta = params
        pred = t_cur + alpha * (t_eq - t_cur) + beta * d_cur
        return float(np.mean((y_next - pred) ** 2))

    res = minimize(loss_fn, x0=[0.05, float(np.median(t_cur)), 0.1], bounds=[(1e-4, 0.9), (-5.0, 35.0), (-2.0, 5.0)])
    alpha, t_eq, beta = [float(v) for v in res.x]
    return {"alpha": alpha, "t_eq": t_eq, "beta": beta}


def predict_rc(df: pd.DataFrame, rc: Dict[str, float], steps: int) -> np.ndarray:
    t = df["temp_c"].values.copy()
    d = df["door_open"].values
    alpha, t_eq, beta = rc["alpha"], rc["t_eq"], rc["beta"]
    for _ in range(steps):
        t = t + alpha * (t_eq - t) + beta * d
    return t


def main() -> None:
    root = get_ml_root()
    out_dir = root / "r5"
    out_dir.mkdir(parents=True, exist_ok=True)
    art_dir = root / "artifacts" / "thermal" / "thermal-r5-v1"
    art_dir.mkdir(parents=True, exist_ok=True)

    room = load_t01_room(root)
    df = room.copy()
    for lag in (1, 2, 3, 6, 12):
        df[f"temp_lag_{lag}"] = df["temp_c"].shift(lag)
        df[f"rh_lag_{lag}"] = df["rh_pct"].shift(lag)
    df["slope_15m"] = (df["temp_c"] - df["temp_lag_3"]) / 3.0
    df["temp_std_30m"] = df["temp_c"].rolling(6).std()
    df["hour_sin"] = np.sin(2 * np.pi * df.index.hour / 24.0)
    df["hour_cos"] = np.cos(2 * np.pi * df.index.hour / 24.0)

    feat_cols = [
        "temp_c", "rh_pct", "door_open",
        "temp_lag_1", "temp_lag_2", "temp_lag_3", "temp_lag_6", "temp_lag_12",
        "rh_lag_1", "rh_lag_3", "rh_lag_6",
        "slope_15m", "temp_std_30m", "hour_sin", "hour_cos",
    ]

    horizons = [(3, "15m"), (6, "30m"), (12, "60m")]
    metrics = {
        "dataset": "T01_Hohenheim_cold_room",
        "span_start": str(room.index.min()),
        "span_end": str(room.index.max()),
        "total_5min_rows": int(len(room)),
        "horizons": {},
    }

    exported_models = {}
    for steps, label in horizons:
        work = df.copy()
        work["y"] = work["temp_c"].shift(-steps)
        work = work.dropna()

        n = len(work)
        i1 = int(0.60 * n)
        i2 = int(0.80 * n)
        tr, va, te = work.iloc[:i1], work.iloc[i1:i2], work.iloc[i2:]

        rc_params = fit_rc_model(tr)

        y_va = va["y"].values
        y_te = te["y"].values

        p_persist_va = va["temp_c"].values
        p_persist_te = te["temp_c"].values
        p_slope_va = va["temp_c"].values + steps * va["slope_15m"].values
        p_slope_te = te["temp_c"].values + steps * te["slope_15m"].values
        p_rc_va = predict_rc(va, rc_params, steps)
        p_rc_te = predict_rc(te, rc_params, steps)

        ridge = Ridge(alpha=5.0).fit(tr[feat_cols], tr["y"].values)
        p_ridge_va = ridge.predict(va[feat_cols])
        p_ridge_te = ridge.predict(te[feat_cols])

        lgb_p50 = lgb.LGBMRegressor(
            objective="quantile", alpha=0.5, n_estimators=150, learning_rate=0.05,
            num_leaves=15, min_child_samples=20, random_state=42, n_jobs=4, verbose=-1
        ).fit(tr[feat_cols], tr["y"].values)
        lgb_p10 = lgb.LGBMRegressor(
            objective="quantile", alpha=0.1, n_estimators=150, learning_rate=0.05,
            num_leaves=15, min_child_samples=20, random_state=42, n_jobs=4, verbose=-1
        ).fit(tr[feat_cols], tr["y"].values)
        lgb_p90 = lgb.LGBMRegressor(
            objective="quantile", alpha=0.9, n_estimators=150, learning_rate=0.05,
            num_leaves=15, min_child_samples=20, random_state=42, n_jobs=4, verbose=-1
        ).fit(tr[feat_cols], tr["y"].values)

        p_lgb_va = lgb_p50.predict(va[feat_cols])
        p_lgb_te = lgb_p50.predict(te[feat_cols])
        q10_te = lgb_p10.predict(te[feat_cols])
        q90_te = lgb_p90.predict(te[feat_cols])
        cov80_te = float(np.mean((y_te >= q10_te) & (y_te <= q90_te)))

        # Export safe native models
        lgb_p50.booster_.save_model(str(art_dir / f"lgb_p50_{label}.txt"))
        lgb_p10.booster_.save_model(str(art_dir / f"lgb_p10_{label}.txt"))
        lgb_p90.booster_.save_model(str(art_dir / f"lgb_p90_{label}.txt"))
        exported_models[label] = {
            "rc_params": rc_params,
            "ridge": {"coef": [float(c) for c in ridge.coef_], "intercept": float(ridge.intercept_), "features": feat_cols},
        }

        def eval_row(pred):
            return {
                "mae": round(float(mean_absolute_error(y_te, pred)), 4),
                "rmse": round(float(np.sqrt(mean_squared_error(y_te, pred))), 4),
            }

        metrics["horizons"][label] = {
            "n_train": int(len(tr)),
            "n_val": int(len(va)),
            "n_test": int(len(te)),
            "val_mae": {
                "persistence": round(float(mean_absolute_error(y_va, p_persist_va)), 4),
                "linear_slope": round(float(mean_absolute_error(y_va, p_slope_va)), 4),
                "rc_model": round(float(mean_absolute_error(y_va, p_rc_va)), 4),
                "ridge": round(float(mean_absolute_error(y_va, p_ridge_va)), 4),
                "lightgbm_p50": round(float(mean_absolute_error(y_va, p_lgb_va)), 4),
            },
            "test": {
                "persistence": eval_row(p_persist_te),
                "linear_slope": eval_row(p_slope_te),
                "rc_model": eval_row(p_rc_te),
                "ridge": eval_row(p_ridge_te),
                "lightgbm_p50": eval_row(p_lgb_te),
                "lightgbm_cov80": round(cov80_te, 4),
                "lightgbm_width80": round(float(np.mean(q90_te - q10_te)), 4),
            },
        }

    # Selection on VAL only (DL-027). A learned model is deployed only if it is the VAL winner, beats persistence on
    # VAL, and is confirmed (not chosen) on TEST; otherwise persistence is deployed.
    selection = {}
    for label, hm in metrics["horizons"].items():
        v = hm["val_mae"]; val_best = min(v, key=v.get)
        t = hm["test"]
        confirmed = val_best != "persistence" and v[val_best] < v["persistence"] and t[val_best]["mae"] < t["persistence"]["mae"]
        selection[label] = {"val_winner": val_best, "confirmed_on_test": bool(confirmed),
                            "deployed": val_best if confirmed else "persistence"}
    metrics["selection"] = selection
    exported_models["selection"] = selection
    (art_dir / "linear_and_rc_models.json").write_text(json.dumps(exported_models, indent=2), encoding="utf-8")
    (out_dir / "r5_thermal_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()

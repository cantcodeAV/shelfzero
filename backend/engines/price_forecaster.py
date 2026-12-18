from __future__ import annotations

import math
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from data_loader import (
    clear_all_caches,
    load_ceda_daily_df,
    load_domain_config,
    load_live_mandi_records,
    load_ogd_snapshot,
)


def _compute_date_freshness(
    obs_date_str: Optional[str],
    stale_threshold_days: int = 2,
) -> Dict[str, Any]:
    """Evaluate age and staleness of an observed market date against today."""
    raw = str(obs_date_str or "").strip()
    parsed: Optional[date] = None
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%Y/%m/%d"):
        try:
            parsed = datetime.strptime(raw[:10], fmt).date()
            break
        except ValueError:
            continue
    if parsed is None:
        return {
            "arrival_date": raw or "UNKNOWN",
            "age_days": None,
            "is_stale": True,
            "freshness_status": "UNVERIFIED_DATE",
        }
    today_d = datetime.now(timezone.utc).date()
    age_days = max(0, (today_d - parsed).days)
    is_stale = age_days > stale_threshold_days
    return {
        "arrival_date": parsed.strftime("%Y-%m-%d"),
        "age_days": age_days,
        "is_stale": is_stale,
        "freshness_status": "STALE_SNAPSHOT" if is_stale else "LIVE_RECENT",
    }


def invalidate_market_caches() -> None:
    """Clear data_loader, price_forecaster, and ML market outlook caches after refresh."""
    clear_all_caches()
    train_and_forecast_crop.cache_clear()
    get_mandi_intelligence.cache_clear()
    try:
        from engines.ml_inference import _load_market_outlook

        _load_market_outlook.cache_clear()
    except Exception:
        pass


def _build_feature_frame(df: pd.DataFrame) -> pd.DataFrame:
    """Build strictly causal lag, rolling, arrival, and cyclical seasonality features."""
    work = df.copy()
    work["modal_price_inr_q"] = work["modal_price_inr_q"].interpolate(limit=5).ffill().bfill()
    work["arrival_quantity_tonnes"] = work["arrival_quantity_tonnes"].fillna(work["arrival_quantity_tonnes"].median())

    p = work["modal_price_inr_q"]
    a = work["arrival_quantity_tonnes"]
    doy = work["date"].dt.day_of_year.astype(float)

    feats = pd.DataFrame(index=work.index)
    feats["bias"] = 1.0
    feats["p_lag0"] = p
    feats["p_lag1"] = p.shift(1)
    feats["p_lag3"] = p.shift(3)
    feats["p_lag7"] = p.shift(7)
    feats["p_lag14"] = p.shift(14)
    feats["p_roll7"] = p.rolling(7, min_periods=1).mean()
    feats["p_roll14"] = p.rolling(14, min_periods=1).mean()
    feats["p_std14"] = p.rolling(14, min_periods=2).std().fillna(0.0)
    feats["a_roll7_log"] = np.log1p(a.rolling(7, min_periods=1).mean().clip(lower=0.0))
    feats["sin_doy"] = np.sin(2.0 * math.pi * doy / 365.25)
    feats["cos_doy"] = np.cos(2.0 * math.pi * doy / 365.25)
    feats["sin_2doy"] = np.sin(4.0 * math.pi * doy / 365.25)
    feats["cos_2doy"] = np.cos(4.0 * math.pi * doy / 365.25)
    return feats


def _fit_ridge_and_cqr(
    X_train: np.ndarray,
    y_train: np.ndarray,
    X_cal: np.ndarray,
    y_cal: np.ndarray,
    alpha: float = 10.0,
) -> Dict[str, Any]:
    """Closed-form Ridge regression + Split-Conformal Quantile Regression (P10/P90)."""
    mean = X_train[:, 1:].mean(axis=0)
    std = X_train[:, 1:].std(axis=0)
    std = np.where(std < 1e-6, 1.0, std)

    def scale(X: np.ndarray) -> np.ndarray:
        Xs = X.copy()
        Xs[:, 1:] = (Xs[:, 1:] - mean) / std
        return Xs

    Xtr = scale(X_train)
    Xca = scale(X_cal)

    n_feat = Xtr.shape[1]
    reg = np.eye(n_feat) * alpha
    reg[0, 0] = 0.0  # do not regularize bias
    weights = np.linalg.solve(Xtr.T @ Xtr + reg, Xtr.T @ y_train)

    cal_preds = Xca @ weights
    residuals = y_cal - cal_preds  # signed residuals for asymmetric P10/P90 conformal bounds
    q10_res = float(np.quantile(residuals, 0.10))
    q90_res = float(np.quantile(residuals, 0.90))
    mae = float(np.mean(np.abs(residuals)))
    rmse = float(np.sqrt(np.mean(residuals ** 2)))

    return {
        "weights": weights,
        "mean": mean,
        "std": std,
        "q10_res": q10_res,
        "q90_res": q90_res,
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "train_n": int(len(y_train)),
        "cal_n": int(len(y_cal)),
    }


def _predict_ridge(model: Dict[str, Any], x_row: np.ndarray) -> tuple[float, float, float]:
    xs = x_row.copy()
    xs[1:] = (xs[1:] - model["mean"]) / model["std"]
    p50 = float(xs @ model["weights"])
    p10 = max(150.0, p50 + model["q10_res"])
    p90 = max(p50 + 30.0, p50 + model["q90_res"])
    return round(p10, 1), round(max(150.0, p50), 1), round(p90, 1)


@lru_cache(maxsize=4)
def train_and_forecast_crop(crop: str, horizon_days: int = 7) -> Dict[str, Any]:
    """
    Train chronological Ridge + Split-Conformal Quantile Regression (CQR) models on
    observed 2019-2025 CEDA daily data and anchor the 7-day forecast to the latest
    observed Dec 2026 Maharashtra live market spread.
    """
    crop_key = crop.lower().strip()
    df = load_ceda_daily_df(crop_key)
    live = load_live_mandi_records(crop_key)
    live_recs = live.get("records", [])

    # Compute live Maharashtra anchor median price (Dec 2026)
    live_modals = [
        float(r["modal_price"])
        for r in live_recs
        if r.get("modal_price") is not None and float(r["modal_price"]) > 0
    ]
    anchor_price = float(np.median(live_modals)) if live_modals else None
    latest_live_date = max(
        (str(r.get("arrival_date", "")) for r in live_recs if r.get("arrival_date")),
        default="2026-12-09",
    )
    live_provenance = str(live.get("provenance") or ("OBSERVED_CEDA_ARCHIVE" if not anchor_price else "UNAVAILABLE"))
    live_meta = live.get("meta") if isinstance(live.get("meta"), dict) else {}
    fetched_at = str(live_meta.get("fetched_at") or "")
    anchor_fresh = _compute_date_freshness(latest_live_date if anchor_price else None)

    if df.empty or len(df) < 120:
        return {
            "crop": crop_key,
            "model_available": False,
            "days": [],
            "provenance": "UNAVAILABLE",
        }

    feats = _build_feature_frame(df)
    target_series = df["modal_price_inr_q"].interpolate(limit=5).ffill().bfill()
    arrivals_series = df["arrival_quantity_tonnes"].fillna(df["arrival_quantity_tonnes"].median())

    last_ceda_price = float(target_series.iloc[-1])
    last_ceda_date = df["date"].iloc[-1].strftime("%Y-%m-%d")
    base_scale = (anchor_price / last_ceda_price) if (anchor_price and last_ceda_price > 0) else 1.0

    # Prepare latest feature vector (scaled to current anchor level if live anchor is present)
    latest_row = feats.iloc[-1].to_numpy(dtype=float).copy()
    if anchor_price is not None:
        # Preserve relative momentum ratios from CEDA while anchoring level to Dec 2026 observed price
        for idx in (1, 2, 3, 4, 5, 6, 7):
            latest_row[idx] *= base_scale
        latest_row[8] *= base_scale

    # Forecast start date = day after latest live date (2026-12-10)
    try:
        start_dt = datetime.strptime(latest_live_date, "%Y-%m-%d") + timedelta(days=1)
    except ValueError:
        start_dt = datetime(2026, 12, 10)

    # Monthly historical arrival mean for December (or forecast month)
    df_month = df[df["date"].dt.month == start_dt.month]
    month_avg_arrivals_t = float(df_month["arrival_quantity_tonnes"].mean()) if not df_month.empty else float(arrivals_series.mean())
    month_p75_arrivals_t = float(df_month["arrival_quantity_tonnes"].quantile(0.75)) if not df_month.empty else month_avg_arrivals_t * 1.15

    forecast_rows: List[Dict[str, Any]] = []
    maes: List[float] = []
    rmses: List[float] = []

    for h in range(1, horizon_days + 1):
        y_h = target_series.shift(-h)
        valid_mask = feats.notna().all(axis=1) & y_h.notna()
        X_all = feats.loc[valid_mask].to_numpy(dtype=float)
        y_all = y_h.loc[valid_mask].to_numpy(dtype=float)

        split_idx = int(len(X_all) * 0.80)
        model = _fit_ridge_and_cqr(X_all[:split_idx], y_all[:split_idx], X_all[split_idx:], y_all[split_idx:])
        p10, p50, p90 = _predict_ridge(model, latest_row)
        maes.append(model["mae"])
        rmses.append(model["rmse"])

        f_dt = start_dt + timedelta(days=h - 1)
        forecast_rows.append(
            {
                "date": f_dt.strftime("%Y-%m-%d"),
                "horizon_day": h,
                "price_p10": p10,
                "price_p50": p50,
                "price_p90": p90,
                "expected_state_arrivals_tonnes": round(month_avg_arrivals_t, 1),
                "high_arrival_threshold_tonnes": round(month_p75_arrivals_t, 1),
                "calibration_mae_inr_q": model["mae"],
                "data_type": "FORECAST",
            }
        )

    return {
        "crop": crop_key,
        "model_available": True,
        "model_name": "Ridge + Split-Conformal Quantile Regression (CQR)",
        "training_source": f"ceda_{crop_key}_maharashtra_state_2019_2025.csv",
        "training_observations": int(len(df)),
        "training_date_range": [df["date"].iloc[0].strftime("%Y-%m-%d"), last_ceda_date],
        "anchor_source": live_provenance if anchor_price else "OBSERVED_CEDA_ARCHIVE",
        "anchor_date": latest_live_date if anchor_price else last_ceda_date,
        "anchor_fetched_at": fetched_at or None,
        "anchor_age_days": anchor_fresh["age_days"],
        "anchor_is_stale": anchor_fresh["is_stale"] if anchor_price else True,
        "anchor_freshness_status": anchor_fresh["freshness_status"] if anchor_price else "STALE_ARCHIVE",
        "anchor_median_price_inr_q": round(anchor_price, 1) if anchor_price else round(last_ceda_price, 1),
        "mean_calibration_mae_inr_q": round(float(np.mean(maes)), 2),
        "mean_calibration_rmse_inr_q": round(float(np.mean(rmses)), 2),
        "days": forecast_rows,
        "provenance": "CQR_MODEL_TRAINED_ON_OBSERVED_CEDA",
    }


@lru_cache(maxsize=4)
def get_mandi_intelligence(crop: str = "tomato") -> Dict[str, Any]:
    """
    Comprehensive Mandi Intelligence payload combining:
    1. Historical CEDA 2019-2025 monthly trend & seasonal indices
    2. Dec 2026 live keyless Maharashtra market comparisons
    3. Sept 2026 OGD data.gov.in national arbitrage snapshot
    4. Short-term 7-day Split-Conformal P10/P50/P90 price forecast
    5. Statutory MSP / MIS benchmarks
    """
    crop_key = crop.lower().strip()
    if crop_key not in ("tomato", "onion", "potato"):
        crop_key = "tomato"

    df = load_ceda_daily_df(crop_key)
    live = load_live_mandi_records(crop_key)
    live_recs = live.get("records", [])
    ogd_mh = load_ogd_snapshot(f"{crop_key}_maharashtra_2026-09-03.json")
    ogd_nat = load_ogd_snapshot(f"national_{crop_key}_arbitrage_2026-09-03.json")
    seasonality_cfg = load_domain_config("mandi_arrival_seasonality.json")
    msp_cfg = load_domain_config("msp_reference_rates.json")
    forecast = train_and_forecast_crop(crop_key, horizon_days=7)

    # 1) Historical monthly trend (last 24 observed months from CEDA)
    monthly_history: List[Dict[str, Any]] = []
    seasonal_profile: List[Dict[str, Any]] = []
    if not df.empty:
        work = df.copy()
        work["ym"] = work["date"].dt.to_period("M").astype(str)
        work["month"] = work["date"].dt.month
        m_grp = (
            work.groupby("ym", as_index=False)
            .agg(
                modal_avg=("modal_price_inr_q", "mean"),
                min_avg=("min_price_inr_q", "mean"),
                max_avg=("max_price_inr_q", "mean"),
                arrivals_tonnes=("arrival_quantity_tonnes", "sum"),
                obs_days=("date", "count"),
            )
            .tail(24)
        )
        for _, row in m_grp.iterrows():
            monthly_history.append(
                {
                    "month": str(row["ym"]),
                    "avg_modal_price_inr_q": round(float(row["modal_avg"]), 1) if pd.notna(row["modal_avg"]) else None,
                    "avg_min_price_inr_q": round(float(row["min_avg"]), 1) if pd.notna(row["min_avg"]) else None,
                    "avg_max_price_inr_q": round(float(row["max_avg"]), 1) if pd.notna(row["max_avg"]) else None,
                    "total_arrivals_tonnes": round(float(row["arrivals_tonnes"]), 1) if pd.notna(row["arrivals_tonnes"]) else 0.0,
                    "obs_days": int(row["obs_days"]),
                    "data_type": "HISTORICAL",
                }
            )

        month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
        s_grp = work.groupby("month", as_index=False).agg(
            avg_price=("modal_price_inr_q", "mean"),
            avg_daily_arrivals=("arrival_quantity_tonnes", "mean"),
        )
        overall_arr = float(work["arrival_quantity_tonnes"].mean()) or 1.0
        for _, row in s_grp.iterrows():
            m_idx = int(row["month"])
            seasonal_profile.append(
                {
                    "month_num": m_idx,
                    "month_label": month_names[m_idx - 1],
                    "avg_modal_price_inr_q": round(float(row["avg_price"]), 1),
                    "avg_daily_arrivals_tonnes": round(float(row["avg_daily_arrivals"]), 1),
                    "arrival_index": round(float(row["avg_daily_arrivals"]) / overall_arr, 2),
                }
            )

    # 2) Live market comparisons (group by market, take most recent arrival_date)
    live_provenance = str(live.get("provenance") or "UNAVAILABLE")
    live_source_url = str(live.get("source") or "local_snapshot")
    live_meta = live.get("meta") if isinstance(live.get("meta"), dict) else {}
    fetched_at = str(live_meta.get("fetched_at") or "")
    by_market: Dict[str, Dict[str, Any]] = {}
    for rec in live_recs:
        mkt = str(rec.get("market") or "").strip()
        if not mkt:
            continue
        dt_str = str(rec.get("arrival_date") or "")
        fresh_info = _compute_date_freshness(dt_str)
        norm_dt = fresh_info["arrival_date"] if fresh_info["arrival_date"] != "UNKNOWN" else dt_str
        prev = by_market.get(mkt)
        if prev is None or norm_dt >= prev["arrival_date"]:
            by_market[mkt] = {
                "market": mkt,
                "district": str(rec.get("district") or ""),
                "variety": str(rec.get("variety") or "Unrecorded"),
                "arrival_date": norm_dt,
                "age_days": fresh_info["age_days"],
                "is_stale": fresh_info["is_stale"],
                "freshness_status": fresh_info["freshness_status"],
                "min_price_inr_q": float(rec.get("min_price") or 0),
                "max_price_inr_q": float(rec.get("max_price") or 0),
                "modal_price_inr_q": float(rec.get("modal_price") or 0),
                "data_type": "OBSERVED_RECENT" if not fresh_info["is_stale"] else "STALE_SNAPSHOT",
                "provenance": live_provenance,
            }
    market_comparisons = sorted(
        by_market.values(),
        key=lambda x: x["modal_price_inr_q"],
        reverse=True,
    )

    # Corridor markets highlight (Nashik, Pune, Mumbai, Thane, Ahilyanagar)
    corridor_districts = {"nashik", "pune", "mumbai", "thane", "raigad", "ahilyanagar", "ahmednagar"}
    corridor_markets = [
        m for m in market_comparisons if m["district"].lower() in corridor_districts
    ]

    latest_mkt_date = max((m["arrival_date"] for m in market_comparisons if m.get("arrival_date")), default=None)
    overall_fresh = _compute_date_freshness(latest_mkt_date or forecast.get("anchor_date"))

    # 3) OGD Sept 2026 snapshot summary
    ogd_mh_recs = ogd_mh.get("records") if isinstance(ogd_mh, dict) else (ogd_mh if isinstance(ogd_mh, list) else [])
    ogd_nat_recs = ogd_nat.get("records") if isinstance(ogd_nat, dict) else (ogd_nat if isinstance(ogd_nat, list) else [])

    # 4) MSP / MIS reference
    crop_title = crop_key.capitalize()
    mis_info = msp_cfg.get("market_intervention_scheme_crops", {}).get(crop_title)

    return {
        "crop": crop_key,
        "summary": {
            "ceda_observations": int(len(df)),
            "ceda_date_range": [
                df["date"].iloc[0].strftime("%Y-%m-%d"),
                df["date"].iloc[-1].strftime("%Y-%m-%d"),
            ]
            if not df.empty
            else [],
            "live_markets_count": len(market_comparisons),
            "corridor_markets_count": len(corridor_markets),
            "live_median_modal_inr_q": forecast.get("anchor_median_price_inr_q"),
            "live_min_market_inr_q": market_comparisons[-1]["modal_price_inr_q"] if market_comparisons else None,
            "live_max_market_inr_q": market_comparisons[0]["modal_price_inr_q"] if market_comparisons else None,
            "ogd_snapshot_mh_count": len(ogd_mh_recs) if isinstance(ogd_mh_recs, list) else 0,
            "ogd_snapshot_national_count": len(ogd_nat_recs) if isinstance(ogd_nat_recs, list) else 0,
            "ogd_snapshot_date": "2026-09-03",
            "latest_arrival_date": overall_fresh["arrival_date"],
            "is_stale": overall_fresh["is_stale"],
            "freshness_status": overall_fresh["freshness_status"],
        },
        "data_freshness": {
            "latest_arrival_date": overall_fresh["arrival_date"],
            "fetched_at": fetched_at or None,
            "age_days": overall_fresh["age_days"],
            "is_stale": overall_fresh["is_stale"],
            "freshness_status": overall_fresh["freshness_status"],
            "source": live_source_url,
            "provenance_code": live_provenance,
            "warning": (
                f"Observed market snapshot from {overall_fresh['arrival_date']} "
                f"({overall_fresh['age_days']}d old — stale historical snapshot, not live today)."
                if overall_fresh["is_stale"] and overall_fresh["age_days"] is not None
                else (
                    "Market arrival timestamp unavailable — treat as unverified snapshot."
                    if overall_fresh["is_stale"]
                    else None
                )
            ),
        },
        "forecast_7d": forecast,
        "market_comparisons": market_comparisons[:25],
        "corridor_markets": corridor_markets[:15],
        "historical_monthly_trend": monthly_history,
        "seasonal_profile": seasonal_profile,
        "msp_or_mis_benchmark": mis_info or {
            "mechanism": "Open Wholesale APMC Discovery (Non-MSP Horticulture Crop)",
            "reference_year": msp_cfg.get("reference_year", "2025-2026"),
        },
        "seasonality_config_source": seasonality_cfg.get("source", "mandi_arrival_seasonality.json"),
        "provenance": {
            "historical_series": "OBSERVED_CEDA_ARCHIVE (2019-2025)",
            "recent_market_spreads": f"{live_provenance} ({live_source_url})",
            "gov_snapshot": "OBSERVED_GOV_SNAPSHOT_2026_09_03 (data.gov.in)",
            "short_term_forecast": "CQR_MODEL_TRAINED_ON_OBSERVED_CEDA",
        },
    }


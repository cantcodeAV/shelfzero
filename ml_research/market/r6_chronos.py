"""R6: Zero-shot Chronos-2 benchmarking on the frozen R2_SPEC market split.

Compares amazon/chronos-2 against R2 baselines and LightGBM+ACI on the exact same
r2_price_eval_rows.parquet (VAL + TEST) using ml_research/market/metrics.py.
"""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np
import pandas as pd
import torch
from chronos import BaseChronosPipeline

from metrics import block_bootstrap_diff, price_metrics


def get_ml_root() -> Path:
    return Path(os.environ.get("SHELFZERO_ML_ROOT", "C:/shelfzero_ml"))


def _to_numpy_quantiles(q) -> np.ndarray:
    if isinstance(q, list):
        arrs = []
        for t in q:
            a = t.detach().float().cpu().numpy()
            if a.ndim == 3:
                a = a[0]
            arrs.append(a)
        return np.stack(arrs, axis=0)
    return q.detach().float().cpu().numpy()


def main() -> None:
    root = get_ml_root()
    out_dir = root / "r6"
    out_dir.mkdir(parents=True, exist_ok=True)

    panel = pd.read_parquet(root / "r2" / "panel.parquet")
    eval_df = pd.read_parquet(root / "r2" / "price" / "r2_price_eval_rows.parquet")

    # Build strictly causal price history per series (using observed origin price p0)
    orig_prices = (
        panel[["series", "origin", "p0"]]
        .drop_duplicates()
        .sort_values(["series", "origin"])
    )
    series_hist = {
        s: grp.set_index("origin")["p0"].astype(np.float32)
        for s, grp in orig_prices.groupby("series")
    }

    model_id = "amazon/chronos-2"
    print(f"Loading {model_id} on CUDA (bfloat16)...", flush=True)
    pipe = BaseChronosPipeline.from_pretrained(
        model_id, device_map="cuda", torch_dtype=torch.bfloat16
    )

    uniq_origins = (
        eval_df[["series", "origin"]]
        .drop_duplicates()
        .sort_values(["series", "origin"])
    )
    items = list(uniq_origins.itertuples(index=False))
    batch_size = 64
    rows = []

    torch.cuda.reset_peak_memory_stats()
    t0 = time.perf_counter()
    for i in range(0, len(items), batch_size):
        batch = items[i : i + batch_size]
        ctx_list = [
            torch.tensor(
                series_hist[b.series].loc[: b.origin].tail(256).values,
                dtype=torch.float32,
            )
            for b in batch
        ]
        q, _ = pipe.predict_quantiles(
            ctx_list, prediction_length=7, quantile_levels=[0.1, 0.5, 0.9]
        )
        q_np = _to_numpy_quantiles(q)  # (B, 7, 3)
        for bi, b in enumerate(batch):
            for h in range(1, 8):
                rows.append((
                    b.series,
                    b.origin,
                    h,
                    float(q_np[bi, h - 1, 0]),
                    float(q_np[bi, h - 1, 1]),
                    float(q_np[bi, h - 1, 2]),
                ))
    elapsed = round(time.perf_counter() - t0, 2)
    peak_vram_gb = round(torch.cuda.max_memory_allocated() / (2**30), 2)

    pred_df = pd.DataFrame(
        rows, columns=["series", "origin", "h", "chr_q10", "chr_q50", "chr_q90"]
    )
    merged = eval_df.merge(pred_df, on=["series", "origin", "h"], how="inner")
    # R2 q50/baseline point columns are log-returns; convert to INR/q via p0 * exp(ret)
    merged["persist_inr"] = merged["p0"] * np.exp(merged["b_persist"])
    merged["lgb_inr"] = merged["p0"] * np.exp(merged["lgb_q50"])
    merged.to_parquet(out_dir / "r6_chronos_eval_rows.parquet", index=False)

    val_df = merged[merged["segment"] == "val"]
    test_df = merged[merged["segment"] == "test"]

    val_m = price_metrics(val_df, pcol="chr_q50", lo="chr_q10", hi="chr_q90", y="y_price")
    test_m = price_metrics(test_df, pcol="chr_q50", lo="chr_q10", hi="chr_q90", y="y_price")

    # Compare vs persistence and LightGBM+ACI on exact same test rows
    test_persist_m = price_metrics(test_df, pcol="persist_inr", lo="b_persist_p10", hi="b_persist_p90", y="y_price")
    test_lgb_aci_m = price_metrics(test_df, pcol="lgb_inr", lo="lgb_aci_lo", hi="lgb_aci_hi", y="y_price")

    diff_vs_persist, ci_vs_persist = block_bootstrap_diff(
        (test_df["chr_q50"] - test_df["y_price"]).values,
        (test_df["persist_inr"] - test_df["y_price"]).values,
        test_df["origin"].values,
    )
    diff_vs_lgb, ci_vs_lgb = block_bootstrap_diff(
        (test_df["chr_q50"] - test_df["y_price"]).values,
        (test_df["lgb_inr"] - test_df["y_price"]).values,
        test_df["origin"].values,
    )

    by_scope = {}
    for sc, grp in test_df.groupby("scope"):
        m_chr = price_metrics(grp, pcol="chr_q50", lo="chr_q10", hi="chr_q90", y="y_price")
        m_per = price_metrics(grp, pcol="persist_inr", lo="b_persist_p10", hi="b_persist_p90", y="y_price")
        m_lgb = price_metrics(grp, pcol="lgb_inr", lo="lgb_aci_lo", hi="lgb_aci_hi", y="y_price")
        by_scope[str(sc)] = {
            "n": m_chr["n"],
            "chronos2_mae": round(m_chr["MAE"], 2),
            "chronos2_cov80": round(m_chr["coverage80"], 4),
            "persist_mae": round(m_per["MAE"], 2),
            "lgb_mae": round(m_lgb["MAE"], 2),
        }

    gain_vs_persist_pct = round((test_persist_m["MAE"] - test_m["MAE"]) / test_persist_m["MAE"] * 100.0, 2)
    report = {
        "model_id": model_id,
        "license": "Apache-2.0",
        "zero_shot": True,
        "elapsed_sec": elapsed,
        "peak_vram_gb": peak_vram_gb,
        "n_unique_origins": int(len(items)),
        "val": {k: round(v, 4) if isinstance(v, float) else v for k, v in val_m.items()},
        "test": {k: round(v, 4) if isinstance(v, float) else v for k, v in test_m.items()},
        "test_ref_persistence": {k: round(v, 4) if isinstance(v, float) else v for k, v in test_persist_m.items()},
        "test_ref_lgb_aci": {k: round(v, 4) if isinstance(v, float) else v for k, v in test_lgb_aci_m.items()},
        "test_mae_diff_vs_persist": round(diff_vs_persist, 2),
        "test_mae_diff_vs_persist_ci95": [round(x, 2) for x in ci_vs_persist],
        "test_mae_gain_vs_persist_pct": gain_vs_persist_pct,
        "test_mae_diff_vs_lgb": round(diff_vs_lgb, 2),
        "test_mae_diff_vs_lgb_ci95": [round(x, 2) for x in ci_vs_lgb],
        "by_scope": by_scope,
    }
    (out_dir / "r6_chronos_metrics.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

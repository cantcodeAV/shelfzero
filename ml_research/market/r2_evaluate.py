"""R2 price evaluation: point accuracy vs strongest R1 baseline (per scope, paired block bootstrap),
interval calibration (raw GBM quantiles vs split-CQR on VAL vs online ACI) overall and by regime.
ACI (Gibbs & Candes 2021) per horizon h: a forecast's conformity score enters the score pool and the alpha update
only when its target date has been reached (label observable)."""
import os, sys, json, bisect, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pipeline as pl
from metrics import price_metrics, block_bootstrap_diff, pinball

R2 = os.path.join(pl.ROOT, "r2")
G = pd.read_parquet(os.path.join(R2, "price", "r2_preds.parquet"))
B = pd.read_parquet(os.path.join(R2, "r1_baseline_preds.parquet"))
key = ["series", "h", "origin"]
D = G.merge(B[key + ["b_persist", "b_seasonal7", "b_rollmed7", "b_ridge_causal", "b_legacy_ridge"] + [c for c in B if c.endswith("_p10") or c.endswith("_p90")]], on=key, how="left")
FAMS = [f for f in ("lgb", "xgb", "cb") if f"{f}_q50" in D]
BASES = ["b_persist", "b_seasonal7", "b_rollmed7", "b_ridge_causal", "b_legacy_ridge"]
SPEC = pl.SPEC; ALPHA = SPEC["aci"]["alpha"]; GAMMA = SPEC["aci"]["gamma"]
D["scope"] = np.where(D.is_state == 1, "STATE_", "MANDI_") + D.crop.astype(str)

# ---------- family selection on VAL (P50 MAE, all rows)
val = D[D.segment == "val"]
val_mae = {f: float(np.mean(np.abs(val.p0 * np.exp(val[f"{f}_q50"]) - val.y_price))) for f in FAMS}
best_fam = min(val_mae, key=val_mae.get)

# ---------- conformal: scores in log space (CQR)
def score(df, f): return np.maximum(df[f"{f}_q10"] - df.y_p, df.y_p - df[f"{f}_q90"])
out_int = {}
for f in FAMS:
    D[f"{f}_s"] = score(D, f)
    # static split-CQR from VAL scores per horizon
    Q = D[D.segment == "val"].groupby("h")[f"{f}_s"].quantile(1 - ALPHA)
    D[f"{f}_cqr_lo"] = D[f"{f}_q10"] - D.h.map(Q); D[f"{f}_cqr_hi"] = D[f"{f}_q90"] + D.h.map(Q)
    # ACI online through TEST, warm-started with VAL scores
    lo = np.full(len(D), np.nan); hi = lo.copy(); alpha_trace = []
    for h, g in D[D.segment == "test"].groupby("h"):
        pool = sorted(D.loc[(D.segment == "val") & (D.h == h), f"{f}_s"].tolist())
        a_t = ALPHA
        g = g.sort_values("origin")
        pending = []  # (label_date, score, covered_flag_index)
        by_day = g.groupby("origin")
        for day, rows in by_day:
            # release labels observable by `day` (target_date <= day): update pool and alpha in label-date order
            pending.sort(key=lambda x: x[0])
            while pending and pending[0][0] <= day:
                _, s, err = pending.pop(0)
                bisect.insort(pool, s)
                a_t = a_t + GAMMA * (ALPHA - err)
            lvl = min(max(1 - a_t, 0.0), 1.0)
            qhat = pool[min(int(np.ceil(lvl * (len(pool) + 1))) - 1, len(pool) - 1)] if lvl < 1 else max(pool) * 1.5
            for i, r in rows.iterrows():
                lo[D.index.get_loc(i)] = r[f"{f}_q10"] - qhat; hi[D.index.get_loc(i)] = r[f"{f}_q90"] + qhat
                pending.append((r.target_date, r[f"{f}_s"], float(r[f"{f}_s"] > qhat)))
            alpha_trace.append((str(day.date()), int(h), a_t))
        out_int[f] = alpha_trace
    D[f"{f}_aci_lo"], D[f"{f}_aci_hi"] = lo, hi

# ---------- regimes (thresholds from TRAIN)
P2 = pd.read_parquet(os.path.join(R2, "panel.parquet")); P2["segment"] = pl.assign_segment(P2.origin, P2.target_date)
shock_thr = P2[(P2.segment == "train") & P2.y_p.notna()].groupby("crop").y_p.apply(lambda s: s.abs().quantile(.9))
O = pd.read_parquet(os.path.join(R2, "origins.parquet"))[["series", "origin", "y_glut"]]
D = D.merge(O, on=["series", "origin"], how="left")
D["regime"] = "normal"
D.loc[D.target_date.dt.month.isin([6, 7, 8, 9]), "regime"] = "monsoon"
D.loc[D.y_glut == 1, "regime"] = "glut"
D.loc[D.y_p.abs() >= D.crop.astype(str).map(shock_thr), "regime"] = "shock"

def to_price(df, lo, mid, hi):
    x = df[["y_price", "p0"]].copy(); x["p10"] = df.p0 * np.exp(df[lo]); x["p50"] = df.p0 * np.exp(df[mid]); x["p90"] = df.p0 * np.exp(df[hi]); return x

rows = []
for seg in ("val", "test"):
    S = D[D.segment == seg]
    for scope, Gs in [("ALL", S)] + list(S.groupby("scope")) + [(f"regime:{r}", g) for r, g in S.groupby("regime")] + [(f"h={h}", g) for h, g in S.groupby("h")]:
        for f in FAMS:
            for meth, (lo, hi) in {"raw": (f"{f}_q10", f"{f}_q90"), "cqr": (f"{f}_cqr_lo", f"{f}_cqr_hi"), "aci": (f"{f}_aci_lo", f"{f}_aci_hi")}.items():
                if Gs[lo].isna().all(): continue
                rows.append({"segment": seg, "scope": scope, "model": f"{f}_{meth}", **price_metrics(to_price(Gs, lo, f"{f}_q50", hi))})
        for b in BASES:
            g2 = Gs[Gs[b].notna()]
            if len(g2) == 0: continue
            x = g2[["y_price", "p0"]].copy(); x["p50"] = g2.p0 * np.exp(g2[b]); x["p10"] = g2[f"{b}_p10"]; x["p90"] = g2[f"{b}_p90"]
            rows.append({"segment": seg, "scope": scope, "model": b, **price_metrics(x)})
M = pd.DataFrame(rows); M.to_csv(os.path.join(R2, "price", "r2_price_metrics.csv"), index=False)

# ---------- promotion test: best family P50 vs strongest baseline per scope on TEST (baseline chosen by TEST MAE = conservative)
prom = []
T = D[D.segment == "test"]
for scope, g in [("ALL", T)] + list(T.groupby("scope")):
    cands = {b: np.mean(np.abs(g.p0 * np.exp(g[b]) - g.y_price)) for b in BASES if g[b].notna().all()}
    sb = min(cands, key=cands.get)
    em = g.p0 * np.exp(g[f"{best_fam}_q50"]) - g.y_price; eb = g.p0 * np.exp(g[sb]) - g.y_price
    diff, ci = block_bootstrap_diff(em.values, eb.values, g.origin.values)
    prom.append(dict(scope=scope, n=len(g), model=best_fam, model_MAE=float(em.abs().mean()), strongest_baseline=sb, baseline_MAE=float(eb.abs().mean()),
                     rel_gain_pct=float(100 * (1 - em.abs().mean() / eb.abs().mean())), diff_MAE=diff, diff_CI95=ci))
json.dump({"val_mae_by_family": val_mae, "selected_family": best_fam, "promotion_rows": prom}, open(os.path.join(R2, "price", "r2_selection.json"), "w"), indent=1, default=str)
D.to_parquet(os.path.join(R2, "price", "r2_price_eval_rows.parquet"))
pd.set_option("display.width", 250); pd.set_option("display.max_columns", 30)
print("VAL MAE by family", {k: round(v, 1) for k, v in val_mae.items()}, "-> selected", best_fam)
print(pd.DataFrame(prom).round(3).to_string(index=False))
sel = M[(M.segment == "test") & (M.model.str.startswith(best_fam) | M.model.isin(["b_persist", "b_ridge_causal"]))]
print(sel.pivot_table(index="scope", columns="model", values="coverage80").round(3).to_string())
print(sel.pivot_table(index="scope", columns="model", values="rel_width80").round(3).to_string())
print(sel[sel.scope == "ALL"][["model", "MAE", "RMSE", "wql", "coverage80", "width80", "interval_score"]].round(2).to_string(index=False))

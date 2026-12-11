"""R1 baselines on the frozen R2 spec panel. Outputs predictions (val+test) for every baseline.
Baselines: persistence, seasonal-naive(7d), rolling median(7 reported days), legacy Ridge AS-IS (state only,
reproduces backend/engines/price_forecaster.py preprocessing incl. its interpolate/bfill), corrected causal Ridge.
Static P10/P90 for baselines = train residual quantiles per (crop, h) (log-return space)."""
import os, sys, json, math, time, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pipeline as pl
from metrics import price_metrics
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler

OUT = os.path.join(pl.ROOT, "r2"); os.makedirs(OUT, exist_ok=True)
P = pd.read_parquet(os.path.join(OUT, "panel.parquet"))
P["segment"] = pl.assign_segment(P.origin, P.target_date)
S, meta = pl.load_series()

# ---- naive baselines in log-return space
lpf = {sid: np.log(df.p).ffill() for sid, df in S.items()}
lmed7 = {sid: np.log(df.p).rolling(7, min_periods=1).median() for sid, df in S.items()}
def seasonal(row_series, origin, h):
    s = lpf[row_series]; return s.reindex(origin + pd.to_timedelta(h - 7, "D")).values
P["b_persist"] = 0.0
sn = np.full(len(P), np.nan)
for sid, g in P.groupby("series"):
    sn[g.index] = lpf[sid].reindex(g.origin + pd.to_timedelta(g.h - 7, "D")).values - g.lp0.values
P["b_seasonal7"] = sn
P["b_seasonal7"] = P.b_seasonal7.fillna(0.0)
rm = np.full(len(P), np.nan)
for sid, g in P.groupby("series"):
    rm[g.index] = lmed7[sid].reindex(g.origin).values - g.lp0.values
P["b_rollmed7"] = rm

# ---- corrected causal Ridge (pooled, features imputed with TRAIN medians + missing flags)
FEATS = [c for c in pl.feature_columns(P) if c not in pl.CAT]
tr = P[(P.segment == "train") & P.y_p.notna()]
med = tr[FEATS].median()
def design(D):
    X = D[FEATS].copy(); M = X.isna().astype(float).add_suffix("_na")
    X = X.fillna(med)
    X = pd.concat([X, M[[c + "_na" for c in FEATS if tr[c].isna().any()]],
                   pd.get_dummies(D.crop, prefix="crop").reindex(columns=["crop_onion", "crop_potato", "crop_tomato"], fill_value=0).astype(float),
                   pd.get_dummies(D.h, prefix="h").reindex(columns=[f"h_{h}" for h in pl.H], fill_value=0).astype(float)], axis=1)
    return X
sc = StandardScaler().fit(design(tr))
va = P[(P.segment == "val") & P.y_p.notna()]
best = None
for alpha in (0.1, 1, 10, 100, 1000):
    m = Ridge(alpha=alpha).fit(sc.transform(design(tr)), tr.y_p)
    mae = np.mean(np.abs(va.p0 * np.exp(m.predict(sc.transform(design(va)))) - va.p0 * np.exp(va.y_p)))
    if best is None or mae < best[0]: best = (mae, alpha, m)
ridge_alpha, ridge = best[1], best[2]
mask = P.segment.isin(["train", "val", "test"])
P["b_ridge_causal"] = np.nan
P.loc[mask, "b_ridge_causal"] = ridge.predict(sc.transform(design(P[mask])))

# ---- legacy Ridge AS-IS (state series only; per crop, per horizon, price-level target, legacy features)
sys.path.insert(0, os.path.join(pl.REPO, "backend"))
P["b_legacy_ridge"] = np.nan
for crop in ("tomato", "onion", "potato"):
    sid = f"{crop}|MH_STATE"
    raw = pd.read_csv(os.path.join(pl.CEDA_STATE, f"ceda_{crop}_maharashtra_state_2019_2025.csv"), parse_dates=["date"])
    from engines.price_forecaster import _build_feature_frame, _fit_ridge_and_cqr  # verbatim legacy code
    feats = _build_feature_frame(raw)
    tgt = raw.modal_price_inr_q.interpolate(limit=5).ffill().bfill()
    dates = raw.date
    for h in pl.H:
        y = tgt.shift(-h); ok = feats.notna().all(axis=1) & y.notna()
        trm = ok & (dates <= "2023-12-31") & (dates + pd.Timedelta(days=h) <= "2023-12-31")
        Xtr, ytr = feats[trm].to_numpy(float), y[trm].to_numpy(float)
        k = int(len(Xtr) * .8)
        mdl = _fit_ridge_and_cqr(Xtr[:k], ytr[:k], Xtr[k:], ytr[k:])
        Xs = feats.to_numpy(float).copy(); Xs[:, 1:] = (Xs[:, 1:] - mdl["mean"]) / mdl["std"]
        pred = pd.Series(Xs @ mdl["weights"], index=dates)
        g = P[(P.series == sid) & (P.h == h)]
        P.loc[g.index, "b_legacy_ridge"] = np.log(np.maximum(pred.reindex(g.origin).values, 1.0)) - g.lp0.values

# ---- static intervals from train residual quantiles per (crop,h)
BASE = ["b_persist", "b_seasonal7", "b_rollmed7", "b_ridge_causal", "b_legacy_ridge"]
P["y_price"] = P.p0 * np.exp(P.y_p)
res = {}
rows = []
for b in BASE:
    trb = P[(P.segment == "train") & P.y_p.notna() & P[b].notna()]
    q = (trb.y_p - trb[b]).groupby([trb.crop, trb.h]).quantile([.1, .9]).unstack()
    for seg in ("val", "test"):
        D = P[(P.segment == seg) & P.y_p.notna() & P[b].notna()].copy()
        qq = q.reindex(pd.MultiIndex.from_arrays([D.crop, D.h])).values
        D["p50"] = D.p0 * np.exp(D[b]); D["p10"] = D.p0 * np.exp(D[b] + qq[:, 0]); D["p90"] = D.p0 * np.exp(D[b] + qq[:, 1])
        for scope, G in [("ALL", D), ("STATE", D[D.is_state == 1])] + [(c, D[D.crop == c]) for c in ("tomato", "onion", "potato")]:
            if len(G): rows.append({"model": b, "segment": seg, "scope": scope, **price_metrics(G)})
        P.loc[D.index, f"{b}_p10"] = D.p10; P.loc[D.index, f"{b}_p90"] = D.p90
R = pd.DataFrame(rows)
R.to_csv(os.path.join(OUT, "r1_baseline_metrics.csv"), index=False)
P[[c for c in P.columns if c.startswith("b_")] + ["series", "crop", "h", "origin", "target_date", "segment", "y_p", "y_price", "p0", "is_state"]].to_parquet(os.path.join(OUT, "r1_baseline_preds.parquet"))
json.dump({"ridge_alpha": ridge_alpha, "n_features": len(FEATS)}, open(os.path.join(OUT, "r1_ridge.json"), "w"))
pd.set_option("display.width", 250)
print("ridge alpha", ridge_alpha)
print(R[R.scope.isin(["ALL", "STATE", "tomato", "onion", "potato"])].pivot_table(index=["segment", "scope"], columns="model", values="MAE").round(1))
print(R[(R.scope == "ALL")][["model", "segment", "MAE", "coverage80", "width80"]].round(3))

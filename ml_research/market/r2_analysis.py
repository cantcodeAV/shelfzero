"""R2 diagnostics for the price P50 head: feature-group ablations (LightGBM, tuned params, refit on TRAIN),
SHAP (selected family), robustness (missing reports, arrival noise, leave-one-mandi-out).
Diagnostics only: the selected model was frozen on VAL before these runs; TEST numbers are reported, not used to choose."""
import os, sys, json, numpy as np, pandas as pd, lightgbm as lgb, shap, xgboost as xgb
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pipeline as pl

R2 = os.path.join(pl.ROOT, "r2"); OUT = os.path.join(R2, "price")
P = pd.read_parquet(os.path.join(R2, "panel.parquet")); P["segment"] = pl.assign_segment(P.origin, P.target_date)
P = P[P.y_p.notna() & P.segment.isin(["train", "val", "test"])].reset_index(drop=True)
for c in pl.CAT: P[c] = P[c].astype("category")
FE = pl.feature_columns(P)
log = json.load(open(os.path.join(OUT, "r2_train_log.json")))
lp = log["families"]["lgb"]; bp = lp["best_params"]; NIT = lp["final_iters"]
PARAMS = dict(objective="quantile", alpha=.5, learning_rate=bp["lr"], num_leaves=bp["leaves"], min_data_in_leaf=bp["mdl"], feature_fraction=bp["ff"],
              bagging_fraction=bp["bf"], bagging_freq=1, lambda_l2=bp["l2"], num_threads=14, verbose=-1, seed=0, deterministic=True, force_row_wise=True)
y_price = P.p0 * np.exp(P.y_p)


def fit_eval(feats, train_mask, eval_masks, data=P):
    cats = [c for c in pl.CAT if c in feats]
    m = lgb.train(PARAMS, lgb.Dataset(data.loc[train_mask, feats], data.loc[train_mask, "y_p"], categorical_feature=cats or "auto"), NIT)
    return m, {k: float(np.mean(np.abs(data.loc[v, "p0"] * np.exp(m.predict(data.loc[v, feats])) - data.loc[v, "p0"] * np.exp(data.loc[v, "y_p"])))) for k, v in eval_masks.items()}


TRm, VAm, TEm = P.segment == "train", P.segment == "val", P.segment == "test"
GROUPS = {
    "weather": [c for c in FE if c in ("rain_7", "rain_30", "tmean_7", "rh_7")],
    "arrivals": [c for c in FE if c.startswith("la") or c == "n_arr_14"],
    "state_spillover": [c for c in FE if c.startswith("st_")],
    "calendar": [c for c in FE if c.startswith("tgt_") or c == "origin_dow"],
    "series_identity": ["series"],
    "price_history": [c for c in FE if c.startswith("ret_") or c.startswith("lp_") or c in ("yoy", "spread", "lp0")],
}
abl = []
_, full = fit_eval(FE, TRm, {"val": VAm, "test": TEm}); abl.append({"variant": "full", **full})
for g, cols in GROUPS.items():
    _, r = fit_eval([c for c in FE if c not in cols], TRm, {"val": VAm, "test": TEm}); abl.append({"variant": f"minus_{g}", **r})
_, r = fit_eval(["h", "crop"] + GROUPS["price_history"], TRm, {"val": VAm, "test": TEm}); abl.append({"variant": "price_history_only", **r})
A = pd.DataFrame(abl); A["val_delta_vs_full"] = A.val - full["val"]; A["test_delta_vs_full"] = A.test - full["test"]
A.to_csv(os.path.join(OUT, "r2_ablation.csv"), index=False); print(A.round(2).to_string(index=False))

# SHAP on the full LightGBM P50 (TreeExplainer, 4000 TEST rows)
m_full, _ = fit_eval(FE, TRm, {"val": VAm})
smp = P[TEm].sample(min(4000, int(TEm.sum())), random_state=0)
sv = shap.TreeExplainer(m_full).shap_values(smp[FE])
imp = pd.DataFrame({"feature": FE, "mean_abs_shap": np.abs(sv).mean(0), "gain": m_full.feature_importance("gain")}).sort_values("mean_abs_shap", ascending=False)
imp.to_csv(os.path.join(OUT, "r2_shap_importance.csv"), index=False); print(imp.head(15).round(5).to_string(index=False))

# Robustness 1: drop 20% of past reports / 2: +-20% arrival noise -> recompute features for TEST origins
S, meta = pl.load_series(); wx = pl.load_weather(); rng = np.random.default_rng(0)
def perturbed_eval(kind):
    S2 = {}
    for sid, df in S.items():
        d = df.copy()
        if kind == "drop20":
            drop = (rng.random(len(d)) < .2) & (d.index >= "2024-06-01")
            d.loc[drop, ["p", "pmin", "pmax"]] = np.nan
        if kind == "arrival_noise20":
            d["a"] = d.a * rng.uniform(.8, 1.2, len(d))
        S2[sid] = d
    P2, _ = pl.build_panel(S2, meta, wx); P2["segment"] = pl.assign_segment(P2.origin, P2.target_date)
    T = P2[(P2.segment == "test")]
    T = T.merge(P[TEm][["series", "origin", "h", "y_p", "p0"]].astype({"series": str}).rename(columns={"y_p": "y_true", "p0": "p0_true"}), on=["series", "origin", "h"], how="inner")
    T = T[T.lp0.notna()]
    for c in pl.CAT: T[c] = pd.Categorical(T[c].astype(str), categories=P[c].cat.categories)
    pred = T.p0_true * np.exp(np.log(T.p0) - np.log(T.p0_true) + m_full.predict(T[FE]))
    return float(np.mean(np.abs(pred - T.p0_true * np.exp(T.y_true)))), len(T)
rob = [{"test": "clean", "MAE": full["test"], "n": int(TEm.sum())}]
for k in ("drop20", "arrival_noise20"):
    mae, n = perturbed_eval(k); rob.append({"test": k, "MAE": mae, "n": n})
# Robustness 3: leave-one-mandi-out (train without that series, evaluate on its TEST rows)
for sid in [s for s in P.series.cat.categories if not s.endswith("MH_STATE")]:
    fe2 = [c for c in FE if c != "series"]
    _, r = fit_eval(fe2, TRm & (P.series != sid), {"test": TEm & (P.series == sid)})
    _, r_in = fit_eval(fe2, TRm, {"test": TEm & (P.series == sid)})
    rob.append({"test": f"leave_out:{sid}", "MAE": r["test"], "MAE_if_included": r_in["test"], "n": int((TEm & (P.series == sid)).sum())})
Rb = pd.DataFrame(rob); Rb.to_csv(os.path.join(OUT, "r2_robustness.csv"), index=False); print(Rb.round(2).to_string(index=False))

"""R2 simulated economic decision replay — HYPOTHETICAL STANDARDIZED-COST REPLAY on TEST origins.
Question: lot of Q quintals available at origin t (series' market): sell today or store k=1..7 days then sell there?
Identical assumptions for every policy: app's backend/config crops.json + storage_tiers.json, app's Q10 acceleration
factor (backend/engines/decay_engine.py), fixed storage tier per crop, lot fresh at t (full base RSL), same market.
Realised outcome uses OBSERVED modal price on the sale day; if the chosen day is unreported, the lot waits (and pays)
until the next reported day (<= t+10); if RSL is exhausted before sale, only processing_recovery_ratio of value is realised.
Prices and arrivals are observed; decisions, storage costs and outcomes are simulated. NOT real-world savings."""
import os, sys, json, numpy as np, pandas as pd, lightgbm as lgb, xgboost as xgb, catboost as cb
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pipeline as pl
sys.path.insert(0, os.path.join(pl.REPO, "backend"))
from engines.decay_engine import compute_acceleration_factor

R2 = os.path.join(pl.ROOT, "r2"); Q = 10.0; LAMBDA = 0.35
crops = json.load(open(os.path.join(pl.REPO, "backend", "config", "crops.json")))["crops"]
tiers = {t["tier_id"]: t for t in json.load(open(os.path.join(pl.REPO, "backend", "config", "storage_tiers.json")))["tiers"]}
amb = json.load(open(os.path.join(pl.REPO, "backend", "config", "storage_tiers.json")))["metadata"]
TIER = {"tomato": "evaporative", "onion": "ambient", "potato": "cold"}  # one fixed, plausible tier per crop for all policies


def tier_conditions(tid):
    t = tiers[tid]
    if t["mode"] == "controlled": return t["controlled_temp_c"], t["controlled_rh_pct"]
    return amb["ambient_temp_c"] + t["temp_delta_c"], min(100.0, amb["ambient_rh_pct"] + t["rh_delta_pct"])


import inspect
AF, COST, RSL = {}, {}, {}
for c in crops:
    T, RH = tier_conditions(TIER[c])
    sig = inspect.signature(compute_acceleration_factor).parameters
    kw = {k: v for k, v in dict(temp_c=T, rh_pct=RH, crop_cfg=crops[c], ethylene_exposure=False).items() if k in sig}
    try: AF[c] = float(compute_acceleration_factor(**kw))
    except TypeError: AF[c] = float(compute_acceleration_factor(T, RH, crops[c]))
    COST[c] = tiers[TIER[c]]["cost_inr_per_q_day"]; RSL[c] = crops[c]["base_rsl_hours"]

sel = json.load(open(os.path.join(R2, "price", "r2_selection.json")))["selected_family"]
P = pd.read_parquet(os.path.join(R2, "panel.parquet")); P["segment"] = pl.assign_segment(P.origin, P.origin)  # origin-in-test (targets may be unreported)
P = P[P.segment == "test"].copy()
FE = pl.feature_columns(pd.read_parquet(os.path.join(R2, "panel.parquet")).head(1))
X = P[FE].copy()
for c in pl.CAT: X[c] = X[c].astype("category")
tr_cats = pd.read_parquet(os.path.join(R2, "panel.parquet"), columns=pl.CAT)
for c in pl.CAT: X[c] = pd.Categorical(X[c].astype(str), categories=sorted(tr_cats[c].astype(str).unique()))
for qn in (10, 50, 90):
    if sel == "lgb": P[f"m_q{qn}"] = lgb.Booster(model_file=os.path.join(R2, "price", f"lgb_q{qn}.txt")).predict(X)
    elif sel == "xgb":
        b = xgb.Booster(); b.load_model(os.path.join(R2, "price", f"xgb_q{qn}.json")); P[f"m_q{qn}"] = b.predict(xgb.DMatrix(X, enable_categorical=True))
    else:
        m = cb.CatBoostRegressor(); m.load_model(os.path.join(R2, "price", f"cb_q{qn}.cbm")); Xc = X.copy(); Xc[pl.CAT] = Xc[pl.CAT].astype(str); P[f"m_q{qn}"] = m.predict(Xc)
P[["m_q10", "m_q50", "m_q90"]] = np.sort(P[["m_q10", "m_q50", "m_q90"]].values, axis=1)
B = pd.read_parquet(os.path.join(R2, "r1_baseline_preds.parquet"))[["series", "h", "origin", "b_persist", "b_ridge_causal", "b_seasonal7"]]
P = P.merge(B, on=["series", "h", "origin"], how="left")
S, meta = pl.load_series()

policies = {"A_sell_today": None, "B_persistence": "b_persist", "B_ridge_causal": "b_ridge_causal", "C_ml_p50": "m_q50", "C_ml_riskaware": "risk"}
out = []
for (sid, t), g in P.groupby(["series", "origin"]):
    crop = str(g.crop.iloc[0]); g = g.set_index("h").sort_index()
    if len(g) < 7: continue
    px = S[sid].p; p0 = float(g.p0.iloc[0])
    hours_per_day = 24 * AF[crop]
    def realise(k):
        if k == 0: return p0 * Q, 0
        for d in range(k, 11):
            pd_ = px.get(t + pd.Timedelta(days=d), np.nan)
            if not np.isnan(pd_):
                frac = 1.0 if d * hours_per_day <= RSL[crop] else crops[crop]["processing_recovery_ratio"]
                return pd_ * Q * frac - COST[crop] * Q * d, d
        return None, None
    feas = [k for k in range(1, 8) if k * hours_per_day <= RSL[crop]]
    oracle_vals = [realise(k)[0] for k in [0] + feas]
    if any(v is None for v in oracle_vals): continue
    rec = {"series": sid, "crop": crop, "origin": t, "is_state": int(g.is_state.iloc[0])}
    for name, col in policies.items():
        if col is None: k = 0
        else:
            if col == "risk": f = p0 * np.exp(g.m_q50) - LAMBDA * (p0 * np.exp(g.m_q50) - p0 * np.exp(g.m_q10))
            else: f = p0 * np.exp(g[col])
            vals = {0: p0 * Q}; vals.update({k: f.loc[k] * Q - COST[crop] * Q * k for k in feas})
            k = max(vals, key=vals.get)
        rec[name], rec[name + "_k"] = realise(k)[0], k
    rec["oracle"] = max(oracle_vals)
    out.append(rec)
R = pd.DataFrame(out)
pols = list(policies) + ["oracle"]
summ = []
for scope, g in [("ALL", R)] + [(c, R[R.crop == c]) for c in ("tomato", "onion", "potato")] + [("STATE", R[R.is_state == 1]), ("MANDI", R[R.is_state == 0])]:
    if len(g) == 0: continue
    base = g["A_sell_today"]
    row = {"scope": scope, "n_lots": len(g)}
    for p in pols:
        d = g[p] - base
        row[f"{p}_mean_inr_per_q_vs_sell_today"] = float(d.mean() / Q)
        if p not in ("A_sell_today", "oracle"):
            row[f"{p}_pct_hold"] = float((g[p + "_k"] > 0).mean())
            row[f"{p}_pct_worse_than_today"] = float((d < 0).mean())
            row[f"{p}_p05_inr_per_q"] = float(np.percentile(d, 5) / Q)
    summ.append(row)
S_ = pd.DataFrame(summ)
R.to_parquet(os.path.join(R2, "price", "r2_replay_rows.parquet")); S_.to_csv(os.path.join(R2, "price", "r2_replay_summary.csv"), index=False)
json.dump({"assumptions": {"lot_q": Q, "tiers": TIER, "acceleration_factor": AF, "storage_cost_inr_q_day": COST, "base_rsl_h": RSL, "risk_lambda": LAMBDA,
           "max_wait_days": 10, "selected_family": sel}}, open(os.path.join(R2, "price", "r2_replay_assumptions.json"), "w"), indent=1)
pd.set_option("display.width", 250); pd.set_option("display.max_columns", 40)
print("AF", AF, "feasible hold days", {c: int(RSL[c] // (24 * AF[c])) for c in AF})
print(S_.set_index("scope").T.round(2).to_string())

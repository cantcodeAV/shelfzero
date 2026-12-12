"""Batch-score the latest market outlook with the exported market-r2-v2 artifacts (no retraining).
For each of the 73 series, at its latest origin that has all 7 horizons in the panel:
  * price P10/P50/P90 for +1..+7 days from the LightGBM quantile models, widened by static split-CQR offsets
    computed on VAL only (the calibration that held 81% coverage on TEST; ACI is NOT used, see R2 v2 report);
  * P(crash: >=15% drop within 7 d) from xgb_crash.json, P(glut: supply pressure) from lgb_glut.txt.
Writes <artifact>/calibration_cqr.json and <artifact>/outlook_latest.json (copied into the repo artifact by --copy)."""
import os, sys, json, shutil, hashlib, numpy as np, pandas as pd, lightgbm as lgb, xgboost as xgb
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pipeline as pl

ROOT = pl.ROOT
ART = os.path.join(ROOT, "artifacts", "market", "market-r2-v2")
ALPHA = 0.2

# --- static split-CQR offsets per horizon from VAL rows only
E = pd.read_parquet(os.path.join(ROOT, "r2", "price", "r2_price_eval_rows.parquet"))
V = E[E.segment == "val"]
s = np.maximum(V.lgb_q10 - V.y_p, V.y_p - V.lgb_q90)
cqr = {int(h): float(q) for h, q in s.groupby(V.h).quantile(1 - ALPHA).items()}
json.dump({"method": "static split-CQR in log-price-ratio space, VAL only", "alpha": ALPHA, "offset_by_h": cqr},
          open(os.path.join(ART, "calibration_cqr.json"), "w"), indent=1)

# --- latest complete origin per series
P = pd.read_parquet(os.path.join(ROOT, "r2", "panel.parquet"))
FEATS = json.load(open(os.path.join(ART, "preprocessing_schema.json")))["feature_order"]
full = P.groupby(["series", "origin"]).h.nunique().reset_index()
full = full[full.h == 7].groupby("series").origin.max()
L = P.merge(full.rename("o_last"), left_on="series", right_index=True)
L = L[L.origin == L.o_last].sort_values(["series", "h"]).copy()
for c in pl.CAT: L[c] = pd.Categorical(L[c], categories=P[c].cat.categories if hasattr(P[c], "cat") else sorted(P[c].unique()))
q = {k: lgb.Booster(model_file=os.path.join(ART, f"price_lgb_{k}.txt")).predict(L[FEATS]) for k in ("q10", "q50", "q90")}
L["p10"] = L.p0 * np.exp(q["q10"] - L.h.map(cqr)); L["p50"] = L.p0 * np.exp(q["q50"]); L["p90"] = L.p0 * np.exp(q["q90"] + L.h.map(cqr))

# --- event classifiers at the same origins
O = pd.read_parquet(os.path.join(ROOT, "r2", "origins.parquet"))
CF = [c for c in pl.feature_columns(O) if c not in ("y_crash", "y_glut")]
Oc = O.merge(full.rename("o_last"), left_on="series", right_index=True); Oc = Oc[Oc.origin == Oc.o_last].copy(); Oc.index = Oc.series.astype(str)
for c in pl.CAT:
    if c in Oc.columns: Oc[c] = pd.Categorical(Oc[c].astype(str), categories=O[c].cat.categories if hasattr(O[c], "cat") else sorted(O[c].astype(str).unique()))
bx = xgb.Booster(); bx.load_model(os.path.join(ART, "xgb_crash.json"))
p_crash = pd.Series(bx.predict(xgb.DMatrix(Oc[CF], enable_categorical=True)), index=Oc.index)
p_glut = pd.Series(lgb.Booster(model_file=os.path.join(ART, "lgb_glut.txt")).predict(Oc[CF]), index=Oc.index)

meta = json.load(open(os.path.join(ROOT, "r2", "series_meta.json")))
out = {"model_version": "market-r2-v2", "as_of_note": "Scored offline on the latest data in the panel; refresh by re-running r2_score_latest.py.",
       "point_forecast_promoted": False,
       "point_forecast_note": "P50 is shown for reference only: it did not beat the strongest simple baseline by the 5% promotion bar.",
       "interval_coverage_test": 0.81, "event_thresholds": {"crash": "price drop >= 15% within 7 days", "glut": "arrivals far above normal (supply pressure, not demand)"},
       "series": {}}
for sid, g in L.groupby("series", observed=True):
    sid = str(sid); m = meta.get(sid, {})
    out["series"][sid] = {"crop": m.get("crop", g.crop.iloc[0]), "market": m.get("market", sid.split("|")[1]), "district": m.get("district"),
                          "as_of": str(pd.Timestamp(g.origin.iloc[0]).date()), "price_today_inr_q": round(float(g.p0.iloc[0]), 1),
                          "days": [{"h": int(r.h), "date": str(pd.Timestamp(r.target_date).date()), "p10": round(float(r.p10), 1),
                                    "p50": round(float(r.p50), 1), "p90": round(float(r.p90), 1)} for r in g.itertuples()],
                          "p_crash_7d": round(float(p_crash.get(sid, np.nan)), 3) if sid in p_crash.index else None,
                          "p_glut_7d": round(float(p_glut.get(sid, np.nan)), 3) if sid in p_glut.index else None}
path = os.path.join(ART, "outlook_latest.json")
json.dump(out, open(path, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print(len(out["series"]), "series;", "cqr", {k: round(v, 3) for k, v in cqr.items()})
if "--copy" in sys.argv:
    dst = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "artifacts", "market", "market-r2-v2")
    os.makedirs(dst, exist_ok=True)
    for f in os.listdir(ART): shutil.copy2(os.path.join(ART, f), os.path.join(dst, f))
    print("copied to", dst)

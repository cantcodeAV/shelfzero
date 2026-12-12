"""R4b: B03 (Dryad doi:10.5061/dryad.5mkkwh772, CC0) — tomato coating trial, 16 treatments x 3 reps.
Question: do early measurements (day 4 / day 8) predict a unit's observed shelf-life (days)?
0.0 values after a unit's end are 'discarded' sentinels -> NaN. CV: leave-one-TREATMENT-out (16 folds), so a
treatment is never in both train and test. Baseline: mean shelf-life of the training treatments."""
import os, re, glob, json, numpy as np, pandas as pd
from sklearn.linear_model import RidgeCV
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ROOT = os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml")
B = os.path.join(ROOT, "data", "raw", "B03"); OUT = os.path.join(ROOT, "r4"); os.makedirs(OUT, exist_ok=True)
KEY = ["Treatments", "rep"]
base = pd.read_excel(os.path.join(B, "Shelflife_Tomato_NLED_BWC.xlsx"))
base = base.rename(columns={"shelf-life": "shelf_life"})[KEY + ["shelf_life", "Neem leaf extract dipping", "Beeswax coating"]]
base["nled"] = base["Neem leaf extract dipping"].str.extract(r"(\d+)").astype(float)
base["bwc"] = base["Beeswax coating"].str.extract(r"(\d+)").astype(float)
long = []
for f in glob.glob(os.path.join(B, "*_Tomato_NLED_BWC.xlsx")):
    trait = os.path.basename(f).split("_")[0]
    if trait == "Shelflife": continue
    d = pd.read_excel(f)
    for c in d.columns:
        m = re.search(r"(\d+)thD", str(c))
        if m:
            day = int(m.group(1))
            v = d[c].astype(float).where(d[c] != 0)  # sentinel 0 after discard -> NaN
            long.append(pd.DataFrame({"Treatments": d.Treatments, "rep": d.rep, "trait": trait, "day": day, "value": v}))
L = pd.concat(long)
# sanity: is the last non-missing day consistent with recorded shelf-life?
last = L.dropna().groupby(KEY).day.max().rename("last_measured_day")
W = L[L.day.isin([4, 8])].pivot_table(index=KEY, columns=["trait", "day"], values="value")
W.columns = [f"{t}_d{d}" for t, d in W.columns]
D = base.merge(W, left_on=KEY, right_index=True, how="left").merge(last, left_on=KEY, right_index=True, how="left")
early = [c for c in W.columns if D[c].notna().mean() > .9]
variants = {"early_traits": early, "early_traits+dose": early + ["nled", "bwc"], "dose_only": ["nled", "bwc"]}
res = {"n_units": len(D), "n_treatments": int(D.Treatments.nunique()), "shelf_life_days": D.shelf_life.describe().round(2).to_dict(),
       "early_features": early, "cv": "leave-one-treatment-out", "results": {}}
y = D.shelf_life.values.astype(float); groups = D.Treatments.values
for name, cols in variants.items():
    pred_m, pred_b = np.zeros(len(D)), np.zeros(len(D))
    for t in np.unique(groups):
        tr, te = groups != t, groups == t
        X = D[cols].fillna(D.loc[tr, cols].median())
        mdl = make_pipeline(StandardScaler(), RidgeCV(alphas=np.logspace(-2, 3, 20))).fit(X[tr], y[tr])
        pred_m[te] = mdl.predict(X[te]); pred_b[te] = y[tr].mean()
    rng = np.random.default_rng(0); ts = np.unique(groups); diffs = []
    for _ in range(2000):
        s = rng.choice(ts, len(ts)); idx = np.concatenate([np.where(groups == t)[0] for t in s])
        diffs.append(np.abs(pred_m[idx] - y[idx]).mean() - np.abs(pred_b[idx] - y[idx]).mean())
    res["results"][name] = {"MAE_model_days": round(float(np.abs(pred_m - y).mean()), 3), "MAE_baseline_days": round(float(np.abs(pred_b - y).mean()), 3),
                            "diff_CI95_treatment_bootstrap": [round(float(np.percentile(diffs, 2.5)), 3), round(float(np.percentile(diffs, 97.5)), 3)]}
res["control_NLED0_BWC0_shelf_life"] = D[D.Treatments == "NLED0*BWC0"].shelf_life.tolist()
res["app_comparison_note"] = "App tomato base RSL = 96 h at 12 C; B03 storage temperature not in files, so no Q10 calibration is possible."
json.dump(res, open(os.path.join(OUT, "r4_b03_metrics.json"), "w"), indent=1, default=str)
print(json.dumps(res, indent=1, default=str))

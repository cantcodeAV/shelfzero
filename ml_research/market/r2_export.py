"""Export versioned R2 market artifacts (safe native formats only: LightGBM .txt / XGBoost .json / CatBoost .cbm / JSON;
no pickle/joblib) + preprocessing schema + calibration (ACI) state + metadata with hashes; benchmark CPU latency/memory."""
import os, sys, json, time, shutil, hashlib, platform, subprocess, tracemalloc, numpy as np, pandas as pd
import lightgbm as lgb, xgboost as xgb, catboost as cb, psutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pipeline as pl

VERSION = sys.argv[1] if len(sys.argv) > 1 else "market-r2-v1"
R2 = os.path.join(pl.ROOT, "r2"); ART = os.path.join(pl.ROOT, "artifacts", "market", VERSION); os.makedirs(ART, exist_ok=True)
sel = json.load(open(os.path.join(R2, "price", "r2_selection.json")))
fam = sel["selected_family"]
ext = {"lgb": "txt", "xgb": "json", "cb": "cbm"}[fam]
files = {}
for q in (10, 50, 90):
    src = os.path.join(R2, "price", f"{fam}_q{q}.{ext}"); dst = os.path.join(ART, f"price_{fam}_q{q}.{ext}"); shutil.copy2(src, dst); files[f"price_q{q}"] = dst
CLF_SEL = {}
for ev in ("crash", "glut"):  # family chosen on VAL PR-AUC (calibrated), ALL scope
    Mv = pd.read_csv(os.path.join(R2, ev, f"{ev}_metrics.csv")); Mv = Mv[(Mv.segment == "val") & (Mv.scope == "ALL") & Mv.model.str.endswith("_cal")]
    f = Mv.sort_values("PR_AUC", ascending=False).model.iloc[0].split("_")[0]; CLF_SEL[ev] = f
    s = os.path.join(R2, ev, f"{f}_{ev}.{ {'lgb':'txt','xgb':'json','cb':'cbm'}[f] }")
    d = os.path.join(ART, os.path.basename(s)); shutil.copy2(s, d); files[ev] = d
arr = os.path.join(R2, "arrival", f"{fam}_q50.{ext}")
if os.path.exists(arr): d = os.path.join(ART, f"arrival_{fam}_q50.{ext}"); shutil.copy2(arr, d); files["arrival_q50"] = d

P = pd.read_parquet(os.path.join(R2, "panel.parquet"))
FE = pl.feature_columns(P)
schema = {"feature_order": FE, "categorical": {c: sorted(P[c].astype(str).unique().tolist()) for c in pl.CAT},
          "target_transform": "y = log(price_{t+h}) - log(price_t); price_hat = p_t * exp(y_hat)",
          "feature_builder": "ml_research/market/pipeline.py::series_features (+ state spillover, target-date calendar)",
          "as_of": "features use records <= origin t; weather <= t-5", "horizons": pl.H}
json.dump(schema, open(os.path.join(ART, "preprocessing_schema.json"), "w"), indent=1)
# ACI end-of-test state per horizon (alpha_t and the conformity-score pool quantiles) for warm start in serving
E = pd.read_parquet(os.path.join(R2, "price", "r2_price_eval_rows.parquet"))
aci = {}
for h, g in E[E.segment.isin(["val", "test"])].groupby("h"):
    s = g[f"{fam}_s"].dropna().values
    aci[int(h)] = {"alpha_nominal": pl.SPEC["aci"]["alpha"], "gamma": pl.SPEC["aci"]["gamma"], "n_scores": int(len(s)),
                   "score_quantiles": {str(q): float(np.quantile(s, q)) for q in (0.5, 0.7, 0.8, 0.85, 0.9, 0.95)}}
json.dump(aci, open(os.path.join(ART, "calibration_aci_state.json"), "w"), indent=1)

# latency / memory benchmark on CPU (single origin = 7 horizon rows; batch = 1000 rows)
X = P[FE].iloc[:1000].copy()
for c in pl.CAT: X[c] = pd.Categorical(X[c].astype(str), categories=schema["categorical"][c])
proc = psutil.Process(); rss0 = proc.memory_info().rss
tracemalloc.start(); t0 = time.perf_counter()
if fam == "lgb":
    models = [lgb.Booster(model_file=files[f"price_q{q}"]) for q in (10, 50, 90)]
    predict = lambda D: [m.predict(D, num_threads=1) for m in models]
elif fam == "xgb":
    models = []
    for q in (10, 50, 90):
        b = xgb.Booster(); b.load_model(files[f"price_q{q}"]); b.set_param({"nthread": 1}); models.append(b)
    predict = lambda D: [m.predict(xgb.DMatrix(D, enable_categorical=True)) for m in models]
else:
    models = []
    for q in (10, 50, 90):
        m = cb.CatBoostRegressor(); m.load_model(files[f"price_q{q}"]); models.append(m)
    def predict(D):
        D = D.copy(); D[pl.CAT] = D[pl.CAT].astype(str); return [m.predict(D, thread_count=1) for m in models]
load_s = time.perf_counter() - t0; _, peak_load = tracemalloc.get_traced_memory()
lat1 = []
for i in range(200):
    t = time.perf_counter(); predict(X.iloc[(i * 7) % 990:(i * 7) % 990 + 7]); lat1.append(time.perf_counter() - t)
t = time.perf_counter(); predict(X); batch = time.perf_counter() - t
_, peak = tracemalloc.get_traced_memory(); tracemalloc.stop()
bench = {"family": fam, "load_seconds": load_s, "single_origin_7h_ms_p50": 1000 * float(np.median(lat1)), "single_origin_7h_ms_p95": 1000 * float(np.percentile(lat1, 95)),
         "batch_1000_rows_ms": 1000 * batch, "python_peak_alloc_mb": peak / 2 ** 20, "rss_delta_mb": (proc.memory_info().rss - rss0) / 2 ** 20,
         "artifact_bytes": {k: os.path.getsize(v) for k, v in files.items()}, "threads": 1, "device": "CPU",
         "cpu": platform.processor(), "python": platform.python_version()}
json.dump(bench, open(os.path.join(ART, "latency_benchmark.json"), "w"), indent=1)
sha = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()
code_version = subprocess.run(["git", "-C", pl.REPO, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
meta = {"model_id": "shelfzero-market", "model_version": VERSION, "created_utc": pd.Timestamp.utcnow().isoformat(), "code_version": code_version,
        "spec": "ml_research/market/R2_SPEC.json", "spec_sha256": sha(os.path.join(os.path.dirname(__file__), "R2_SPEC.json")),
        "panel_sha256": sha(os.path.join(R2, "panel.parquet")), "selected_family": fam, "selection": sel, "classifier_families": CLF_SEL,
        "series": json.load(open(os.path.join(R2, "series_meta.json"))), "files": {k: {"path": os.path.basename(v), "sha256": sha(v)} for k, v in files.items()},
        "runtime_versions": {"lightgbm": lgb.__version__, "xgboost": xgb.__version__, "catboost": cb.__version__, "numpy": np.__version__, "pandas": pd.__version__},
        "seed": 0, "status": "see MODEL_CARD promotion decision"}
json.dump(meta, open(os.path.join(ART, "metadata.json"), "w"), indent=1, default=str)
print(json.dumps(bench, indent=1)); print("artifact dir", ART)

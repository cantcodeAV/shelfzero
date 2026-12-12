"""R2 event classifiers (spec R2_market_v1): price crash (>=15% drop within 7 d) and glut (supply pressure, NOT demand).
Families LightGBM / XGBoost / CatBoost, Optuna on purged inner folds within train (log-loss), early stopping.
Baselines: per-series train climatology, 3-feature logistic regression. Platt calibration fitted on VAL; TEST once."""
import os, sys, json, time, warnings, numpy as np, pandas as pd, optuna
import lightgbm as lgb, xgboost as xgb, catboost as cb
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import log_loss
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pipeline as pl
from metrics import clf_metrics
warnings.filterwarnings("ignore"); optuna.logging.set_verbosity(optuna.logging.WARNING)
EV = sys.argv[1] if len(sys.argv) > 1 else "crash"
YC = "y_" + EV
OUT = os.path.join(pl.ROOT, "r2", EV); os.makedirs(OUT, exist_ok=True)
O = pd.read_parquet(os.path.join(pl.ROOT, "r2", "origins.parquet"))
O["segment"] = pl.assign_segment(O.origin, O.target_date)
O = O[O[YC].notna()].reset_index(drop=True)
FEATS = [c for c in pl.feature_columns(O) if c not in ("y_crash", "y_glut")]
for c in pl.CAT: O[c] = O[c].astype("category")
TR = O[O.segment == "train"]; VA = O.index[O.segment == "val"]; TE = O.index[O.segment == "test"]
FOLDS = [(TR.index[TR.target_date < pd.Timestamp(f"{Y}-01-01")], TR.index[(TR.origin >= pd.Timestamp(f"{Y}-01-01")) & (TR.target_date <= pd.Timestamp(f"{Y}-12-31"))]) for Y in (2021, 2022, 2023)]
T = 14


def fit(fam, prm, tri, vai=None, n=None):
    y = O.loc[tri, YC]
    if fam == "lgb":
        p = dict(objective="binary", learning_rate=prm["lr"], num_leaves=prm["leaves"], min_data_in_leaf=prm["mdl"], feature_fraction=prm["ff"],
                 lambda_l2=prm["l2"], num_threads=T, verbose=-1, seed=0, deterministic=True, force_row_wise=True)
        d = lgb.Dataset(O.loc[tri, FEATS], y, categorical_feature=pl.CAT)
        if n: return lgb.train(p, d, n)
        return lgb.train(p, d, 2000, valid_sets=[lgb.Dataset(O.loc[vai, FEATS], O.loc[vai, YC], reference=d)], callbacks=[lgb.early_stopping(100, verbose=False)])
    if fam == "xgb":
        p = dict(objective="binary:logistic", eta=prm["lr"], max_depth=prm["depth"], min_child_weight=prm["mcw"], colsample_bytree=prm["cs"],
                 reg_lambda=prm["l2"], tree_method="hist", nthread=T, seed=0, max_cat_to_onehot=1, eval_metric="logloss")
        d = xgb.DMatrix(O.loc[tri, FEATS], y, enable_categorical=True)
        if n: return xgb.train(p, d, n)
        return xgb.train(p, d, 2000, evals=[(xgb.DMatrix(O.loc[vai, FEATS], O.loc[vai, YC], enable_categorical=True), "v")], early_stopping_rounds=100, verbose_eval=False)
    X = O.loc[tri, FEATS].copy(); X[pl.CAT] = X[pl.CAT].astype(str)
    p = dict(loss_function="Logloss", learning_rate=prm["lr"], depth=prm["depth"], l2_leaf_reg=prm["l2"], thread_count=T, random_seed=0, verbose=False, allow_writing_files=False, cat_features=pl.CAT)
    if n: return cb.CatBoostClassifier(iterations=n, **p).fit(X, y)
    Xv = O.loc[vai, FEATS].copy(); Xv[pl.CAT] = Xv[pl.CAT].astype(str)
    return cb.CatBoostClassifier(iterations=2000, od_type="Iter", od_wait=100, use_best_model=True, **p).fit(X, y, eval_set=(Xv, O.loc[vai, YC]))


def predict(fam, m, idx):
    if fam == "lgb": return m.predict(O.loc[idx, FEATS], num_iteration=m.best_iteration or None)
    if fam == "xgb":
        d = xgb.DMatrix(O.loc[idx, FEATS], enable_categorical=True)
        bi = getattr(m, "best_iteration", None)
        return m.predict(d, iteration_range=(0, bi + 1)) if bi is not None and m.num_boosted_rounds() > bi + 1 else m.predict(d)
    X = O.loc[idx, FEATS].copy(); X[pl.CAT] = X[pl.CAT].astype(str); return m.predict_proba(X)[:, 1]


def n_iter(fam, m):
    return m.best_iteration if fam == "lgb" else (m.best_iteration + 1 if fam == "xgb" else m.get_best_iteration() + 1)


SP = {"lgb": lambda t: dict(lr=t.suggest_float("lr", .01, .1, log=True), leaves=t.suggest_int("leaves", 4, 31, log=True), mdl=t.suggest_int("mdl", 30, 300, log=True), ff=t.suggest_float("ff", .5, 1.), l2=t.suggest_float("l2", 1e-2, 50, log=True)),
      "xgb": lambda t: dict(lr=t.suggest_float("lr", .01, .1, log=True), depth=t.suggest_int("depth", 2, 6), mcw=t.suggest_float("mcw", 1, 100, log=True), cs=t.suggest_float("cs", .5, 1.), l2=t.suggest_float("l2", 1e-2, 50, log=True)),
      "cb": lambda t: dict(lr=t.suggest_float("lr", .02, .15, log=True), depth=t.suggest_int("depth", 3, 7), l2=t.suggest_float("l2", 1, 50, log=True))}
NT = {"lgb": 25, "xgb": 20, "cb": 8}
res = O.loc[list(VA) + list(TE), ["series", "crop", "is_state", "origin", "segment", YC]].copy()
# baselines
clim = TR.groupby("series", observed=True)[YC].mean()
res["clim"] = res.series.map(clim).astype(float).fillna(TR[YC].mean())
LF = ["ret_7", "lp_std_14", "la_ratio_7_28"]
lr_ = LogisticRegression(max_iter=1000).fit(TR[LF].fillna(TR[LF].median()), TR[YC])
res["logit3"] = lr_.predict_proba(O.loc[res.index, LF].fillna(TR[LF].median()))[:, 1]
log = {"event": EV, "n_train": int(len(TR)), "train_prevalence": float(TR[YC].mean()), "families": {}}
for fam in ("lgb", "xgb", "cb"):
    t0 = time.time(); its = {}
    def obj(trial):
        prm = SP[fam](trial); ls, ii = [], []
        for tri, vai in FOLDS:
            if O.loc[vai, YC].nunique() < 2 or O.loc[tri, YC].nunique() < 2: continue
            m = fit(fam, prm, tri, vai); ls.append(log_loss(O.loc[vai, YC], np.clip(predict(fam, m, vai), 1e-6, 1 - 1e-6))); ii.append(n_iter(fam, m))
        its[trial.number] = ii; return float(np.mean(ls))
    st = optuna.create_study(sampler=optuna.samplers.TPESampler(seed=0)); st.optimize(obj, n_trials=NT[fam])
    nf = max(10, int(np.mean(its[st.best_trial.number]) * 1.1))
    m = fit(fam, SP[fam](optuna.trial.FixedTrial(st.best_params)), TR.index, n=nf)
    raw = pd.Series(predict(fam, m, res.index), index=res.index)
    res[f"{fam}_raw"] = raw
    # Platt on VAL (logit of raw prob)
    lg = lambda p: np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6)))
    if O.loc[VA, YC].nunique() == 2:
        pc = LogisticRegression().fit(lg(raw[VA]).values.reshape(-1, 1), O.loc[VA, YC])
        res[f"{fam}_cal"] = pc.predict_proba(lg(raw).values.reshape(-1, 1))[:, 1]
    else:
        res[f"{fam}_cal"] = raw
    if fam == "lgb": m.save_model(os.path.join(OUT, f"lgb_{EV}.txt"))
    if fam == "xgb": m.save_model(os.path.join(OUT, f"xgb_{EV}.json"))
    if fam == "cb": m.save_model(os.path.join(OUT, f"cb_{EV}.cbm"))
    log["families"][fam] = dict(best=st.best_params, cv_logloss=st.best_value, iters=nf, seconds=round(time.time() - t0, 1))
    print(fam, log["families"][fam], flush=True)
rows = []
for seg in ("val", "test"):
    for scope, G in [("ALL", res[res.segment == seg])] + [(c, res[(res.segment == seg) & (res.crop == c)]) for c in ("tomato", "onion", "potato")] + [("STATE", res[(res.segment == seg) & (res.is_state == 1)]), ("MANDI", res[(res.segment == seg) & (res.is_state == 0)])]:
        if len(G) == 0: continue
        for mcol in ["clim", "logit3"] + [f"{f}_{k}" for f in ("lgb", "xgb", "cb") for k in ("raw", "cal")]:
            rows.append({"segment": seg, "scope": scope, "model": mcol, **clf_metrics(G[YC], G[mcol])})
R = pd.DataFrame(rows); R.to_csv(os.path.join(OUT, f"{EV}_metrics.csv"), index=False); res.to_parquet(os.path.join(OUT, f"{EV}_preds.parquet"))
json.dump(log, open(os.path.join(OUT, f"{EV}_train_log.json"), "w"), indent=1, default=str)
pd.set_option("display.width", 220)
print(R[R.scope.isin(["ALL", "tomato", "onion", "potato"])].pivot_table(index=["segment", "scope"], columns="model", values="PR_AUC").round(3).to_string())
print(R[R.scope == "ALL"].pivot_table(index="segment", columns="model", values=["Brier", "ECE"]).round(3).T.to_string())

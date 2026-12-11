"""R2: GBM families (LightGBM / CatBoost / XGBoost) for price (P10/P50/P90) and arrivals, with Optuna HPO on
purged expanding-window folds INSIDE train (validate 2021, 2022, 2023), early stopping on fold validation.
Final models refit on all train with fixed iterations; VAL used for family selection only; TEST predicted once.
Usage: python -I r2_train.py [target=price|arrival] [trials_lgb] [trials_xgb] [trials_cb]"""
import os, sys, json, time, warnings, numpy as np, pandas as pd, optuna
import lightgbm as lgb, xgboost as xgb, catboost as cb
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pipeline as pl
warnings.filterwarnings("ignore"); optuna.logging.set_verbosity(optuna.logging.WARNING)

TARGET = sys.argv[1] if len(sys.argv) > 1 else "price"
NT = dict(lgb=int(sys.argv[2]) if len(sys.argv) > 2 else 40, xgb=int(sys.argv[3]) if len(sys.argv) > 3 else 25, cb=int(sys.argv[4]) if len(sys.argv) > 4 else 15)
OUT = os.path.join(pl.ROOT, "r2", TARGET); os.makedirs(OUT, exist_ok=True)
THREADS = 24
YCOL = "y_p" if TARGET == "price" else "y_a"
P = pd.read_parquet(os.path.join(pl.ROOT, "r2", "panel.parquet"))
P["segment"] = pl.assign_segment(P.origin, P.target_date)
P = P[P[YCOL].notna()].reset_index(drop=True)
FEATS = pl.feature_columns(P)
for c in pl.CAT: P[c] = P[c].astype("category")
P["y_price"] = P.p0 * np.exp(P.y_p)
TR = P[P.segment == "train"]
FOLDS = []
for Y in (2021, 2022, 2023):
    lo = pd.Timestamp(f"{Y}-01-01"); hi = pd.Timestamp(f"{Y}-12-31")
    FOLDS.append((TR.index[TR.target_date < lo], TR.index[(TR.origin >= lo) & (TR.target_date <= hi)]))


def err_metric(idx, pred):
    """price: MAE in INR/q;  arrival: MAE in log1p space."""
    D = P.loc[idx]
    if TARGET == "price":
        return float(np.mean(np.abs(D.p0 * np.exp(pred) - D.y_price)))
    return float(np.mean(np.abs(pred - D[YCOL])))


# ---------------- family wrappers (alpha = quantile level) ----------------
def fit_lgb(prm, tri, vai, alpha, n_iter=None):
    params = dict(objective="quantile", alpha=alpha, learning_rate=prm["lr"], num_leaves=prm["leaves"], min_data_in_leaf=prm["mdl"],
                  feature_fraction=prm["ff"], bagging_fraction=prm["bf"], bagging_freq=1, lambda_l2=prm["l2"], max_depth=-1,
                  num_threads=THREADS, verbose=-1, seed=0, deterministic=True, force_row_wise=True)
    dtr = lgb.Dataset(P.loc[tri, FEATS], P.loc[tri, YCOL], categorical_feature=pl.CAT, free_raw_data=False)
    if n_iter:
        return lgb.train(params, dtr, n_iter)
    dva = lgb.Dataset(P.loc[vai, FEATS], P.loc[vai, YCOL], reference=dtr)
    return lgb.train(params, dtr, 3000, valid_sets=[dva], callbacks=[lgb.early_stopping(100, verbose=False)])


def pred_lgb(m, idx): return m.predict(P.loc[idx, FEATS], num_iteration=m.best_iteration or None)
def iters_lgb(m): return m.best_iteration


def fit_xgb(prm, tri, vai, alpha, n_iter=None):
    params = dict(objective="reg:quantileerror", quantile_alpha=alpha, eta=prm["lr"], max_depth=prm["depth"], min_child_weight=prm["mcw"],
                  subsample=prm["ss"], colsample_bytree=prm["cs"], reg_lambda=prm["l2"], tree_method="hist", nthread=THREADS, seed=0, max_cat_to_onehot=1)
    dtr = xgb.DMatrix(P.loc[tri, FEATS], P.loc[tri, YCOL], enable_categorical=True)
    if n_iter:
        return xgb.train(params, dtr, n_iter)
    dva = xgb.DMatrix(P.loc[vai, FEATS], P.loc[vai, YCOL], enable_categorical=True)
    return xgb.train(params, dtr, 3000, evals=[(dva, "v")], early_stopping_rounds=100, verbose_eval=False)


def pred_xgb(m, idx):
    d = xgb.DMatrix(P.loc[idx, FEATS], enable_categorical=True)
    return m.predict(d, iteration_range=(0, m.best_iteration + 1)) if hasattr(m, "best_iteration") and m.best_iteration is not None and m.num_boosted_rounds() > m.best_iteration + 1 else m.predict(d)
def iters_xgb(m): return m.best_iteration + 1


def fit_cb(prm, tri, vai, alpha, n_iter=None):
    params = dict(loss_function=f"Quantile:alpha={alpha}", learning_rate=prm["lr"], depth=prm["depth"], l2_leaf_reg=prm["l2"],
                  rsm=prm["rsm"], subsample=prm["ss"], bootstrap_type="Bernoulli", thread_count=THREADS, random_seed=0, verbose=False,
                  allow_writing_files=False, cat_features=pl.CAT)
    Xtr = P.loc[tri, FEATS].copy(); Xtr[pl.CAT] = Xtr[pl.CAT].astype(str)
    if n_iter:
        return cb.CatBoostRegressor(iterations=n_iter, **params).fit(Xtr, P.loc[tri, YCOL])
    Xva = P.loc[vai, FEATS].copy(); Xva[pl.CAT] = Xva[pl.CAT].astype(str)
    return cb.CatBoostRegressor(iterations=3000, od_type="Iter", od_wait=100, use_best_model=True, **params).fit(Xtr, P.loc[tri, YCOL], eval_set=(Xva, P.loc[vai, YCOL]))


def pred_cb(m, idx):
    X = P.loc[idx, FEATS].copy(); X[pl.CAT] = X[pl.CAT].astype(str); return m.predict(X)
def iters_cb(m): return m.get_best_iteration() + 1


SPACE = {
    "lgb": lambda t: dict(lr=t.suggest_float("lr", .02, .1, log=True), leaves=t.suggest_int("leaves", 8, 63, log=True), mdl=t.suggest_int("mdl", 20, 200, log=True),
                          ff=t.suggest_float("ff", .5, 1.), bf=t.suggest_float("bf", .6, 1.), l2=t.suggest_float("l2", 1e-3, 30, log=True)),
    "xgb": lambda t: dict(lr=t.suggest_float("lr", .02, .1, log=True), depth=t.suggest_int("depth", 3, 8), mcw=t.suggest_float("mcw", 1, 50, log=True),
                          ss=t.suggest_float("ss", .6, 1.), cs=t.suggest_float("cs", .5, 1.), l2=t.suggest_float("l2", 1e-3, 30, log=True)),
    "cb": lambda t: dict(lr=t.suggest_float("lr", .03, .15, log=True), depth=t.suggest_int("depth", 4, 8), l2=t.suggest_float("l2", 1, 30, log=True),
                         rsm=t.suggest_float("rsm", .5, 1.), ss=t.suggest_float("ss", .6, 1.)),
}
FAM = {"lgb": (fit_lgb, pred_lgb, iters_lgb), "xgb": (fit_xgb, pred_xgb, iters_xgb), "cb": (fit_cb, pred_cb, iters_cb)}

log = {"target": TARGET, "n_train": int(len(TR)), "features": FEATS, "folds": [[int(len(a)), int(len(b))] for a, b in FOLDS], "families": {}}
VA = P.index[P.segment == "val"]; TE = P.index[P.segment == "test"]
preds = P.loc[P.segment.isin(["val", "test"]), ["series", "crop", "is_state", "h", "origin", "target_date", "segment", "p0", YCOL, "y_price"]].copy()
for fam, (fit, pred, iters) in FAM.items():
    t0 = time.time(); fold_iters = {}
    def objective(trial):
        prm = SPACE[fam](trial); errs, its = [], []
        for tri, vai in FOLDS:
            m = fit(prm, tri, vai, 0.5); errs.append(err_metric(vai, pred(m, vai))); its.append(iters(m))
        fold_iters[trial.number] = its
        return float(np.mean(errs))
    st = optuna.create_study(direction="minimize", sampler=optuna.samplers.TPESampler(seed=0))
    st.optimize(objective, n_trials=NT[fam])
    bp, n_final = SPACE[fam](optuna.trial.FixedTrial(st.best_params)), int(np.mean(fold_iters[st.best_trial.number]) * 1.1) + 1
    hpo_s = time.time() - t0; t1 = time.time()
    for a in (0.1, 0.5, 0.9):
        m = fit(bp, TR.index, None, a, n_iter=n_final)
        preds.loc[VA, f"{fam}_q{int(a*100)}"] = pred(m, VA); preds.loc[TE, f"{fam}_q{int(a*100)}"] = pred(m, TE)
        if a == 0.5 and fam == "lgb":
            m.save_model(os.path.join(OUT, "lgb_q50.txt"))
        if fam == "lgb": m.save_model(os.path.join(OUT, f"lgb_q{int(a*100)}.txt"))
        if fam == "xgb": m.save_model(os.path.join(OUT, f"xgb_q{int(a*100)}.json"))
        if fam == "cb": m.save_model(os.path.join(OUT, f"cb_q{int(a*100)}.cbm"))
    # non-crossing: sort quantiles per row
    q = np.sort(preds[[f"{fam}_q10", f"{fam}_q50", f"{fam}_q90"]].values, axis=1)
    crossing = float((preds[f"{fam}_q10"] > preds[f"{fam}_q90"]).mean())
    preds[[f"{fam}_q10", f"{fam}_q50", f"{fam}_q90"]] = q
    log["families"][fam] = dict(best_params=st.best_params, best_cv_mae=st.best_value, n_trials=len(st.trials), final_iters=n_final,
                                hpo_seconds=round(hpo_s, 1), final_fit_seconds=round(time.time() - t1, 1), crossing_rate_before_sort=crossing,
                                val_mae=err_metric(VA, preds.loc[VA, f"{fam}_q50"]))
    print(fam, json.dumps(log["families"][fam]), flush=True)
preds.to_parquet(os.path.join(OUT, "r2_preds.parquet"))
json.dump(log, open(os.path.join(OUT, "r2_train_log.json"), "w"), indent=1, default=str)

"""R5b: cold-room air-temperature forecasting on T02 (Mendeley h4sghvyjyt v2, CC BY 4.0; apple cold room, 4 trials).
Per sensor: 5-min resample of calibrated T_Air. Horizons +15/+30/+60 min. Chronological split per trial
(first 60% train / next 20% val / last 20% test, by time, never by sensor), pooled over sensors and trials.
Selection on VAL only; a learned model is deployed only if it beats persistence on VAL and is then confirmed on TEST.
Also scores the T01-fitted Ridge (transfer) for reference."""
import os, glob, json, numpy as np, pandas as pd, lightgbm as lgb
from sklearn.linear_model import Ridge

ROOT = os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml")
BASE = os.path.join(ROOT, "data", "extracted", "T02", "TTH_ColdRoom")
OUT = os.path.join(ROOT, "r5"); os.makedirs(OUT, exist_ok=True)
H = {"15m": 3, "30m": 6, "60m": 12}


def load():
    frames = []
    for f in sorted(glob.glob(os.path.join(BASE, "t*", "t*.Lora*.txt"))):
        trial = os.path.basename(os.path.dirname(f)); sensor = os.path.basename(f).split(".")[1]
        d = pd.read_csv(f, sep=r"\s*\t\s*", comment="%", engine="python")
        d.columns = [c.strip() for c in d.columns]
        if "T_Air" not in d: continue
        d["t"] = pd.to_datetime(d["seconds1970"], unit="s")
        s = d.set_index("t")["T_Air"].astype(float).resample("5min").mean()
        s = s.interpolate(limit=2)  # only fill gaps <= 10 min; longer gaps stay NaN
        frames.append(pd.DataFrame({"trial": trial, "sensor": sensor, "T": s}))
    return frames


def feats(g):
    T = g["T"]
    X = pd.DataFrame(index=g.index)
    X["T0"] = T
    for k in (1, 2, 3, 6, 12): X[f"d{k}"] = T - T.shift(k)
    X["m12"] = T.rolling(12).mean() - T; X["s12"] = T.rolling(12).std(); X["m72"] = T.rolling(72).mean() - T
    X["hod_s"] = np.sin(2 * np.pi * g.index.hour / 24); X["hod_c"] = np.cos(2 * np.pi * g.index.hour / 24)
    return X


rows = []
for g in load():
    X = feats(g); n = len(g); i1, i2 = int(.6 * n), int(.8 * n)
    seg = np.array(["train"] * i1 + ["val"] * (i2 - i1) + ["test"] * (n - i2))
    for lab, st in H.items():
        y = g["T"].shift(-st)
        segy = pd.Series(seg, index=g.index); segy_end = segy.shift(-st)
        d = X.copy(); d["y"] = y; d["h"] = lab; d["seg"] = np.where(segy == segy_end, segy, "none")
        d["trial"] = g.trial.iloc[0]; d["sensor"] = g.sensor.iloc[0]
        rows.append(d.dropna())
D = pd.concat(rows)
FE = ["T0", "d1", "d2", "d3", "d6", "d12", "m12", "s12", "m72", "hod_s", "hod_c"]
res, sel = {}, {}
for lab in H:
    A = D[D.h == lab]; tr, va, te = A[A.seg == "train"], A[A.seg == "val"], A[A.seg == "test"]
    P = {"persistence": (va.T0, te.T0),
         "linear_slope": (va.T0 + H[lab] * va.d1, te.T0 + H[lab] * te.d1)}
    r = Ridge(alpha=5).fit(tr[FE], tr.y - tr.T0); P["ridge_delta"] = (va.T0 + r.predict(va[FE]), te.T0 + r.predict(te[FE]))
    m = lgb.LGBMRegressor(objective="l1", n_estimators=400, learning_rate=.05, num_leaves=31, min_child_samples=200, subsample=.8, subsample_freq=1,
                          colsample_bytree=.8, n_jobs=8, random_state=0, verbose=-1)
    m.fit(tr[FE], tr.y - tr.T0, eval_set=[(va[FE], va.y - va.T0)], callbacks=[lgb.early_stopping(50, verbose=False)])
    P["lightgbm_delta"] = (va.T0 + m.predict(va[FE]), te.T0 + m.predict(te[FE]))
    v = {k: float(np.mean(np.abs(p[0] - va.y))) for k, p in P.items()}
    t = {k: float(np.mean(np.abs(p[1] - te.y))) for k, p in P.items()}
    best = min(v, key=v.get); ok = best != "persistence" and v[best] < v["persistence"] and t[best] < t["persistence"]
    sel[lab] = {"val_winner": best, "confirmed_on_test": bool(ok), "deployed": best if ok else "persistence",
                "test_gain_vs_persistence_pct": round(100 * (1 - t[best] / t["persistence"]), 2)}
    res[lab] = {"n_train": len(tr), "n_val": len(va), "n_test": len(te), "val_MAE": v, "test_MAE": t}
    if ok and best == "lightgbm_delta": m.booster_.save_model(os.path.join(OUT, f"t02_lgb_delta_{lab}.txt"))
summary = {"dataset": "T02 TTH_ColdRoom (apples)", "sensors_series": int(D.groupby(["trial", "sensor"]).ngroups), "results": res, "selection": sel}
json.dump(summary, open(os.path.join(OUT, "r5_t02_metrics.json"), "w"), indent=1)
print(json.dumps(summary, indent=1))

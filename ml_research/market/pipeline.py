"""R1/R2 market data + causal feature pipeline (spec: R2_SPEC.json).

Every feature at origin t uses only records dated <= t (weather <= t-5, ERA5 publication lag).
Missing market reports stay NaN; nothing is interpolated or back-filled.
"""
from __future__ import annotations
import os, json, glob, hashlib
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
ROOT = os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml")
SPEC = json.load(open(os.path.join(HERE, "R2_SPEC.json"), encoding="utf-8"))
CEDA_STATE = os.path.join(REPO, "ShelfZero_Real_Data_Pack", "01_mandi_prices_and_arrivals", "ceda_observed")
MANDI_PARQUET = os.path.join(ROOT, "data", "derived", "M01_mandi", "ceda_mandi_daily.parquet")
WEATHER_DIR = os.path.join(ROOT, "data", "raw", "M04")
H = SPEC["horizons_days"]
# nearest ERA5 point per district (state series uses the mean of all points)
DIST_WX = {"Nashik": "nashik", "Pune": "pune", "Mumbai": "pune", "Thane": "pune", "Ahmadnagar": "nashik", "Solapur": "solapur", "Satara": "pune"}


def sha256_file(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""): h.update(b)
    return h.hexdigest()


def load_weather():
    out = {}
    for f in glob.glob(os.path.join(WEATHER_DIR, "era5_daily_*.json")):
        name = os.path.basename(f).split("_")[2]
        d = json.load(open(f))["daily"]
        w = pd.DataFrame(d); w["date"] = pd.to_datetime(w["time"]); out[name] = w.set_index("date").drop(columns="time")
    out["state"] = sum(out[k] for k in list(out)) / len(out)
    return out


def load_series():
    """Return dict series_id -> daily DataFrame [p, pmin, pmax, a] and metadata."""
    S, meta = {}, {}
    for crop in ("tomato", "onion", "potato"):
        f = os.path.join(CEDA_STATE, f"ceda_{crop}_maharashtra_state_2019_2025.csv")
        d = pd.read_csv(f, parse_dates=["date"]).set_index("date")
        df = pd.DataFrame({"p": d.modal_price_inr_q, "pmin": d.min_price_inr_q, "pmax": d.max_price_inr_q, "a": d.arrival_quantity_tonnes})
        sid = f"{crop}|MH_STATE"; S[sid] = df.asfreq("D"); meta[sid] = dict(crop=crop, market="MH_STATE", district="STATE", wx="state", sha=sha256_file(f))
    if os.path.exists(MANDI_PARQUET):
        m = pd.read_parquet(MANDI_PARQUET)
        m = m.drop_duplicates(["crop", "market_id", "date"], keep="first")  # 2 known dup rows; flagged in audit
        lo, hi = SPEC["segments"]["train"]
        for (crop, mid), g in m.groupby(["crop", "market_id"]):
            g = g.set_index("date").sort_index()
            ntrain = int(g.loc[lo:hi, "modal_price"].notna().sum())
            if ntrain < 700:
                continue
            df = pd.DataFrame({"p": g.modal_price, "pmin": g.min_price, "pmax": g.max_price, "a": g.quantity})
            df = df[df.index >= "2018-01-01"].asfreq("D")
            df.loc[df.p <= 0, "p"] = np.nan
            sid = f"{crop}|{mid}"; S[sid] = df
            meta[sid] = dict(crop=crop, market=str(g.market_name.iloc[0]), market_id=int(mid), district=str(g.district.iloc[0]),
                             wx=DIST_WX.get(str(g.district.iloc[0]), "state"), train_price_days=ntrain)
    return S, meta


def _roll(x, w, fn, minp):
    return getattr(x.rolling(w, min_periods=minp), fn)()


def series_features(df: pd.DataFrame, wx: pd.DataFrame) -> pd.DataFrame:
    """Causal features indexed by origin date (all calendar days; filter to reported origins later)."""
    lp = np.log(df.p)
    lpf = lp.ffill()  # last reported value AS OF each day (forward only)
    la = np.log1p(df.a)
    F = pd.DataFrame(index=df.index)
    F["lp0"] = lp
    for k in (1, 2, 3, 7, 14, 28, 56):
        F[f"ret_{k}"] = lp - lpf.shift(k)
    for w in (7, 14, 28, 56):
        F[f"lp_mean_{w}"] = _roll(lp, w, "mean", 2) - lp
        F[f"lp_std_{w}"] = _roll(lp, w, "std", 3)
    F["lp_max_28_gap"] = _roll(lp, 28, "max", 2) - lp
    F["lp_min_28_gap"] = lp - _roll(lp, 28, "min", 2)
    F["spread"] = np.log(df.pmax / df.pmin)
    rep = df.p.notna().astype(float)
    F["n_rep_14"] = rep.rolling(14, min_periods=1).sum()
    last_rep = pd.Series(np.where(df.p.notna(), np.arange(len(df)), np.nan), index=df.index).ffill()
    F["days_since_prev_rep"] = np.arange(len(df)) - last_rep.shift(1)
    F["yoy"] = lp - _roll(lp, 15, "mean", 3).shift(358)
    F["la0"] = la
    F["la_mean_7"] = _roll(la, 7, "mean", 1)
    F["la_mean_28"] = _roll(la, 28, "mean", 3)
    F["la_ratio_7_28"] = F.la_mean_7 - F.la_mean_28
    m365, s365 = _roll(la, 365, "mean", 60), _roll(la, 365, "std", 60)
    F["la_z365"] = (F.la_mean_7 - m365) / s365
    F["la_yoy"] = F.la_mean_7 - _roll(la, 15, "mean", 3).shift(358)
    F["n_arr_14"] = df.a.notna().astype(float).rolling(14, min_periods=1).sum()
    w = wx.reindex(df.index)
    lagwx = 5
    F["rain_7"] = w.precipitation_sum.rolling(7, min_periods=5).sum().shift(lagwx)
    F["rain_30"] = w.precipitation_sum.rolling(30, min_periods=20).sum().shift(lagwx)
    F["tmean_7"] = w.temperature_2m_mean.rolling(7, min_periods=5).mean().shift(lagwx)
    F["rh_7"] = w.relative_humidity_2m_mean.rolling(7, min_periods=5).mean().shift(lagwx)
    F["origin_dow"] = df.index.dayofweek
    return F


def targets(df: pd.DataFrame) -> pd.DataFrame:
    lp = np.log(df.p); la = np.log1p(df.a)
    T = pd.DataFrame(index=df.index)
    for h in H:
        T[f"y_p_{h}"] = lp.shift(-h) - lp
        T[f"y_a_{h}"] = la.shift(-h) - la.rolling(7, min_periods=1).mean()
    fut = pd.concat([df.p.shift(-h) for h in H], axis=1)
    nrep = fut.notna().sum(1)
    crash = (fut.le(0.85 * df.p.values[:, None])).any(axis=1).astype(float)
    T["y_crash"] = crash.where(nrep >= 4)
    futa = pd.concat([df.a.shift(-h) for h in H], axis=1)
    med28 = df.a.rolling(28, min_periods=10).median()
    glut = (futa.mean(1) >= 1.5 * med28).astype(float)
    T["y_glut"] = glut.where((futa.notna().sum(1) >= 4) & med28.notna())
    return T


def build_panel(S, meta, wxs, state_feats=True):
    """Long table: one row per (series, origin t, horizon h) for regression; plus origin-level table for classifiers."""
    rows, orows = [], []
    stF = {}
    for sid, df in S.items():
        if meta[sid]["market"] == "MH_STATE":
            stF[meta[sid]["crop"]] = series_features(df, wxs["state"])[["ret_1", "ret_7", "la_ratio_7_28", "la_z365"]].add_prefix("st_")
    for sid, df in S.items():
        md = meta[sid]
        F = series_features(df, wxs[md["wx"]])
        if state_feats and md["crop"] in stF:
            F = F.join(stF[md["crop"]], how="left")
        T = targets(df)
        X = F.join(T)
        X = X[df.p.notna()]  # origins = reported days
        X["series"], X["crop"], X["is_state"] = sid, md["crop"], int(md["market"] == "MH_STATE")
        X["origin"] = X.index
        X["p0"] = df.p[df.p.notna()]
        X["a_mean7"] = df.a.rolling(7, min_periods=1).mean()[df.p.notna()]
        orows.append(X.drop(columns=[c for c in X if c.startswith("y_p_") or c.startswith("y_a_")]))
        for h in H:
            R = X.drop(columns=[c for c in X if c.startswith("y_")]).copy()
            R["h"] = h
            R["y_p"] = X[f"y_p_{h}"]; R["y_a"] = X[f"y_a_{h}"]
            R["target_date"] = R.origin + pd.Timedelta(days=h)
            td = R.target_date
            R["tgt_doy_sin"] = np.sin(2 * np.pi * td.dt.dayofyear / 365.25)
            R["tgt_doy_cos"] = np.cos(2 * np.pi * td.dt.dayofyear / 365.25)
            R["tgt_dow"] = td.dt.dayofweek
            R["tgt_month"] = td.dt.month
            rows.append(R)
    P = pd.concat(rows, ignore_index=True)
    O = pd.concat(orows, ignore_index=True)
    O["target_date"] = O.origin + pd.Timedelta(days=7)
    return P, O


def assign_segment(origin: pd.Series, target_date: pd.Series) -> pd.Series:
    seg = pd.Series("none", index=origin.index)
    for name, (lo, hi) in SPEC["segments"].items():
        lo, hi = pd.Timestamp(lo), pd.Timestamp(hi)
        seg[(origin >= lo) & (origin <= hi) & (target_date >= lo) & (target_date <= hi)] = name
    return seg


CAT = ["crop", "series"]
EXCLUDE = {"y_p", "y_a", "y_crash", "y_glut", "origin", "target_date", "segment", "p0", "a_mean7"}


def feature_columns(P):
    return [c for c in P.columns if c not in EXCLUDE]

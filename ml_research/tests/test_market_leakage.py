"""Causality tests: changing any record after cutoff t0 must not change features at origins <= t0,
and targets must equal the realised future value exactly."""
import os, sys, numpy as np, pandas as pd
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "market"))
import pipeline as pl


def _toy(n=900, seed=0):
    r = np.random.default_rng(seed)
    idx = pd.date_range("2019-01-01", periods=n, freq="D")
    p = np.exp(7 + np.cumsum(r.normal(0, .05, n))); p[r.random(n) < .15] = np.nan
    a = np.abs(r.normal(500, 100, n)); a[r.random(n) < .2] = np.nan
    df = pd.DataFrame({"p": p, "pmin": p * .8, "pmax": p * 1.2, "a": a}, index=idx)
    wx = pd.DataFrame({"precipitation_sum": r.random(n + 10), "temperature_2m_mean": r.random(n + 10), "relative_humidity_2m_mean": r.random(n + 10)},
                      index=pd.date_range("2018-12-22", periods=n + 10, freq="D"))
    return df, wx


def test_future_perturbation_does_not_change_past_features():
    df, wx = _toy()
    t0 = df.index[600]
    F1 = pl.series_features(df, wx)
    df2, wx2 = df.copy(), wx.copy()
    df2.loc[df2.index > t0, ["p", "pmin", "pmax", "a"]] *= 3.7
    wx2.loc[wx2.index > t0] += 99
    F2 = pl.series_features(df2, wx2)
    pd.testing.assert_frame_equal(F1.loc[:t0], F2.loc[:t0])


def test_weather_lagged_five_days():
    df, wx = _toy()
    t0 = df.index[600]
    wx2 = wx.copy(); wx2.loc[wx2.index > t0 - pd.Timedelta(days=5)] += 50
    a, b = pl.series_features(df, wx), pl.series_features(df, wx2)
    pd.testing.assert_frame_equal(a.loc[:t0, ["rain_7", "rain_30", "tmean_7", "rh_7"]], b.loc[:t0, ["rain_7", "rain_30", "tmean_7", "rh_7"]])


def test_targets_are_realised_values_and_missing_stays_missing():
    df, _ = _toy()
    T = pl.targets(df)
    lp = np.log(df.p)
    for h in pl.H:
        exp = lp.shift(-h) - lp
        assert np.allclose(T[f"y_p_{h}"].dropna(), exp.dropna())
        assert T[f"y_p_{h}"].isna().sum() == exp.isna().sum()


def test_segments_do_not_straddle():
    o = pd.Series(pd.to_datetime(["2023-12-28", "2023-12-31", "2024-01-08", "2024-06-30"]))
    t = o + pd.Timedelta(days=3)
    seg = pl.assign_segment(o, t)
    assert list(seg) == ["train", "none", "val", "none"]

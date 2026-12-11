import numpy as np, pandas as pd
from sklearn.metrics import average_precision_score, brier_score_loss


def pinball(y, q, tau):
    d = y - q
    return float(np.mean(np.maximum(tau * d, (tau - 1) * d)))


def price_metrics(df, pcol="p50", lo="p10", hi="p90", y="y_price"):
    """df rows: one forecast; prices in INR/q."""
    e = df[pcol] - df[y]
    out = {"n": int(len(df)), "MAE": float(e.abs().mean()), "RMSE": float(np.sqrt((e ** 2).mean())),
           "WAPE": float(e.abs().sum() / df[y].abs().sum()), "pinball50": pinball(df[y].values, df[pcol].values, .5)}
    if lo in df and hi in df and df[lo].notna().all():
        cov = ((df[y] >= df[lo]) & (df[y] <= df[hi]))
        w = df[hi] - df[lo]
        a = 0.2
        iscore = w + (2 / a) * (df[lo] - df[y]).clip(lower=0) + (2 / a) * (df[y] - df[hi]).clip(lower=0)
        out.update(coverage80=float(cov.mean()), width80=float(w.mean()), rel_width80=float((w / df[y]).median()),
                   interval_score=float(iscore.mean()), pinball10=pinball(df[y].values, df[lo].values, .1),
                   pinball90=pinball(df[y].values, df[hi].values, .9))
        out["wql"] = (out["pinball10"] + out["pinball50"] + out["pinball90"]) / 3
    return out


def ece(y, p, bins=10):
    y, p = np.asarray(y), np.asarray(p)
    edges = np.linspace(0, 1, bins + 1); idx = np.clip(np.digitize(p, edges) - 1, 0, bins - 1)
    return float(sum(abs(y[idx == b].mean() - p[idx == b].mean()) * (idx == b).mean() for b in range(bins) if (idx == b).any()))


def clf_metrics(y, p):
    y, p = np.asarray(y, float), np.asarray(p, float)
    if y.sum() == 0 or y.sum() == len(y):
        return {"n": int(len(y)), "events": int(y.sum()), "PR_AUC": None, "prevalence": float(y.mean()), "note": "single class"}
    return {"n": int(len(y)), "events": int(y.sum()), "prevalence": float(y.mean()), "PR_AUC": float(average_precision_score(y, p)),
            "Brier": float(brier_score_loss(y, p)), "Brier_climatology": float(brier_score_loss(y, np.full_like(p, y.mean()))), "ECE": ece(y, p)}


def block_bootstrap_diff(err_a, err_b, dates, block_days=14, n=1000, seed=0):
    """Paired moving-block bootstrap (blocks of origin dates) of mean(|err_a|) - mean(|err_b|)."""
    r = np.random.default_rng(seed)
    d = pd.DataFrame({"a": np.abs(err_a), "b": np.abs(err_b), "blk": (pd.to_datetime(dates) - pd.Timestamp("2019-01-01")).days // block_days})
    g = d.groupby("blk")[["a", "b"]].agg(["sum", "count"])
    sa, sb, c = g[("a", "sum")].values, g[("b", "sum")].values, g[("a", "count")].values
    k = len(c); stats = []
    for _ in range(n):
        i = r.integers(0, k, k)
        stats.append(sa[i].sum() / c[i].sum() - sb[i].sum() / c[i].sum())
    return float(np.mean(np.abs(err_a)) - np.mean(np.abs(err_b))), [float(np.percentile(stats, 2.5)), float(np.percentile(stats, 97.5))]

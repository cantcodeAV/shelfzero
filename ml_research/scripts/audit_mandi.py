"""Audit CEDA market-level raw responses -> per-market coverage table + tidy parquet (derived, not raw).
Usage: python -I audit_mandi.py <raw_dir> <out_dir>
Rules: no imputation; missing report != zero; duplicate (market,date) rows are flagged, not averaged silently."""
import os, sys, json, glob, hashlib, pandas as pd, numpy as np

RAW, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
frames = []
for f in sorted(glob.glob(os.path.join(RAW, "*_prices_*.json")) + glob.glob(os.path.join(RAW, "*_quantities_*.json"))):
    rec = json.load(open(f, encoding="utf-8"))
    crop, dist, ind = os.path.basename(f).split("_")[:3]
    names = {m["market_id"]: m["market_name"] for m in rec["markets"]}
    d = pd.DataFrame(rec["response"]["output"]["data"] or [])
    if d.empty:
        continue
    d["crop"], d["district"], d["indicator"] = crop, dist, ind
    d["market_name"] = d["market_id"].map(names)
    d["date"] = pd.to_datetime(d["date"], utc=True).dt.tz_convert(None).dt.normalize()
    frames.append(d)
A = pd.concat(frames, ignore_index=True)
P = A[A.indicator == "prices"][["crop", "district", "market_id", "market_name", "date", "min_price", "max_price", "modal_price"]]
Q = A[A.indicator == "quantities"][["crop", "district", "market_id", "market_name", "date", "quantity"]]
key = ["crop", "district", "market_id", "market_name", "date"]
dupP, dupQ = int(P.duplicated(key).sum()), int(Q.duplicated(key).sum())
M = P.merge(Q, on=key, how="outer")
M["price_reported"] = M.modal_price.notna()
M["qty_reported"] = M.quantity.notna()
M["modal_outside_minmax"] = (M.modal_price < M.min_price - 1e-6) | (M.modal_price > M.max_price + 1e-6)
M = M.sort_values(key)
M.to_parquet(os.path.join(OUT, "ceda_mandi_daily.parquet"), index=False)
rows = []
for (c, mid, mn, dist), g in M.groupby(["crop", "market_id", "market_name", "district"]):
    gp = g[g.price_reported]
    if gp.empty:
        continue
    span = (gp.date.max() - gp.date.min()).days + 1
    lr = np.log(gp.modal_price.clip(lower=1)).diff().abs()
    yrs = gp.date.dt.year
    rows.append(dict(crop=c, district=dist, market_id=mid, market=mn, first=gp.date.min().date(), last=gp.date.max().date(),
                     price_days=len(gp), qty_days=int(g.qty_reported.sum()), coverage_pct=round(100 * len(gp) / span, 1),
                     days_2019_2025=int(((yrs >= 2019) & (yrs <= 2025)).sum()), max_gap_d=int(pd.Series(gp.date.diff().dt.days).fillna(0).max()),
                     zero_or_neg_price=int((gp.modal_price <= 0).sum()), modal_outside_minmax=int(g.modal_outside_minmax.sum()),
                     jumps_gt_0_7=int((lr > 0.7).sum()), qty_zero=int((g.quantity == 0).sum())))
S = pd.DataFrame(rows).sort_values(["crop", "days_2019_2025"], ascending=[True, False])
S.to_csv(os.path.join(OUT, "ceda_mandi_coverage.csv"), index=False)
summ = {"rows": len(M), "markets": int(S.shape[0]), "dup_price_rows": dupP, "dup_qty_rows": dupQ,
        "date_min": str(M.date.min().date()), "date_max": str(M.date.max().date()),
        "parquet_sha256": hashlib.sha256(open(os.path.join(OUT, "ceda_mandi_daily.parquet"), "rb").read()).hexdigest()}
json.dump(summ, open(os.path.join(OUT, "ceda_mandi_summary.json"), "w"), indent=1)
print(json.dumps(summ, indent=1))
print(S.to_string(index=False))

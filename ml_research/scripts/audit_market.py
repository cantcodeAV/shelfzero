import sys, json, glob, os, hashlib, pandas as pd, numpy as np
D = sys.argv[1]; out = {}
def sha(p): return hashlib.sha256(open(p,'rb').read()).hexdigest()
for f in sorted(glob.glob(os.path.join(D, "*.csv"))):
    df = pd.read_csv(f); n = len(df)
    d = pd.to_datetime(df["date"], errors="coerce")
    rec = {"rows": n, "sha256": sha(f), "bad_dates": int(d.isna().sum()),
           "start": str(d.min().date()), "end": str(d.max().date()),
           "dup_dates": int(d.duplicated().sum()),
           "calendar_days": int((d.max()-d.min()).days+1)}
    rec["coverage_pct_of_calendar"] = round(100*d.nunique()/rec["calendar_days"],1)
    for c in df.columns:
        if df[c].dtype.kind in "fi":
            s = df[c]; rec[c] = {"missing": int(s.isna().sum()), "zeros": int((s==0).sum()),
                "min": None if s.dropna().empty else float(s.min()), "median": None if s.dropna().empty else float(s.median()),
                "max": None if s.dropna().empty else float(s.max())}
    if {"min_price_inr_q","max_price_inr_q","modal_price_inr_q"} <= set(df.columns):
        rec["modal_outside_min_max"] = int(((df.modal_price_inr_q < df.min_price_inr_q-1e-6)|(df.modal_price_inr_q > df.max_price_inr_q+1e-6)).sum())
        rec["fractional_prices_pct"] = round(100*float((df.modal_price_inr_q % 1 != 0).mean()),1)
        dd = d.sort_values().diff().dt.days
        rec["gaps_gt_3d"] = int((dd>3).sum()); rec["max_gap_days"] = int(dd.max())
        rec["weekday_counts"] = d.dt.day_name().value_counts().to_dict()
        rec["rows_per_year"] = d.dt.year.value_counts().sort_index().to_dict()
        r = np.log(df.sort_values("date").modal_price_inr_q).diff().abs()
        rec["abs_logret_gt_0.5"] = int((r>0.5).sum())
        # arrival / price same-day both present
        rec["both_price_and_qty"] = int(df[["modal_price_inr_q","arrival_quantity_tonnes"]].notna().all(1).sum())
    out[os.path.basename(f)] = rec
print(json.dumps(out, indent=1, default=str))

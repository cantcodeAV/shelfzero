"""Build the R2 panel: <ROOT>/r2/panel.parquet, origins.parquet, series_meta.json (run audit_mandi.py first)."""
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pipeline as pl
out = os.path.join(pl.ROOT, "r2"); os.makedirs(out, exist_ok=True)
S, meta = pl.load_series(); wx = pl.load_weather()
P, O = pl.build_panel(S, meta, wx)
P.to_parquet(os.path.join(out, "panel.parquet")); O.to_parquet(os.path.join(out, "origins.parquet"))
json.dump(meta, open(os.path.join(out, "series_meta.json"), "w"), indent=1)
print("series", list(meta), "rows", len(P), "origins", len(O))

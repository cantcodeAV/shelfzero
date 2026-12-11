"""Frozen chronological split for CEDA Maharashtra state-level daily series (R1/R2). Defined in R0 before any model fit."""
import json, hashlib, sys, pandas as pd
D = sys.argv[1]; OUT = sys.argv[2]
spec = {
 "scope": "CEDA Maharashtra STATE-level aggregate daily series (tomato, onion, potato). NOT mandi-level.",
 "horizon_days_max": 7, "embargo_days": 7, "calendar": "calendar days; missing report != zero; no imputation of targets",
 "segments": {"train_dev": ["2019-01-01", "2023-12-31"], "val_calibration": ["2024-01-08", "2024-06-30"],
              "test_untouched": ["2024-07-08", "2025-10-30"]},
 "embargo_rule": "first 7 days after each boundary excluded as forecast ORIGINS so no h<=7 target window straddles segments",
 "crash_event": "modal price at any t+1..t+7 <= 0.85 * last observable modal price at origin t (>=15% drop); origins with <4 observed target days in window are excluded",
 "price_target": "modal_price_inr_q at t+h if reported; else target missing (not filled)",
 "arrival_target": "arrival_quantity_tonnes at t+h if reported; missing != zero",
 "as_of_rule": "features use only records dated <= t (origin); assumption: day-t aggregate is available at end of day t",
 "frozen_at_utc": "2026-12-11", "test_access_policy": "test segment metrics computed once per frozen candidate; no tuning on test"}
counts = {}
for c in ("tomato", "onion", "potato"):
    df = pd.read_csv(f"{D}/ceda_{c}_maharashtra_state_2019_2025.csv", parse_dates=["date"])
    counts[c] = {k: int(((df.date >= v[0]) & (df.date <= v[1])).sum()) for k, v in spec["segments"].items()}
    counts[c]["file_sha256"] = hashlib.sha256(open(f"{D}/ceda_{c}_maharashtra_state_2019_2025.csv", "rb").read()).hexdigest()
spec["rows_per_segment"] = counts
blob = json.dumps(spec, sort_keys=True, indent=1).encode()
spec_hash = hashlib.sha256(json.dumps({k: v for k, v in spec.items()}, sort_keys=True).encode()).hexdigest()
open(OUT, "wb").write(blob); print(blob.decode()); print("split_sha256", hashlib.sha256(blob).hexdigest())

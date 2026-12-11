# ShelfZero ML — Execution Plan (post-R0, evidence-adjusted)

The controlling plan is `CLAUDE_HANDOFF.md` (R0–R9). This file records how R0 evidence changes it. Gates and promotion rules are unchanged.

| Phase | Status | Data basis (verified) | Adjustments from R0 evidence |
|---|---|---|---|
| R0 | **Complete** (see `R0_COMPLETION_REPORT.md`) | — | — |
| R1 market baselines + causal pipeline | Ready | M01 state-level ×3 crops + M01-mandi market-level (acquiring); M04 ERA5 (lagged only) | Scope = pilot mandis (Pimpalgaon, Nasik, Lasalgaon, Pune, Mumbai/Vashi) where coverage permits, state aggregate as fallback. A per-market split freeze is needed once acquisition completes. Baselines: persistence, seasonal-naive (7/365), rolling median, legacy Ridge reproduced faithfully, corrected causal Ridge. Leakage unit tests (mutating future rows must not change past predictions). The split is frozen. |
| R2 market LightGBM quantile/crash | Ready after R1 | same | Crash prevalence counts in val/test are to be reported before model fit. Expect few events, so report PR-AUC with prevalence and block bootstrap. Promotion is per head. |
| R3 tomato vision | Ready | V01 `V01_grouped_v2` | Maturity classifier first (HSV + logistic → frozen ImageNet probe → fine-tuned MobileNetV3/EfficientNetV2-S/ConvNeXt-T). External claim limited to `srt` leave-source-out. Farmer-phone validity stays **unproven** until V02 or local photos arrive. Detection only with a permissive licence. |
| R4 biology | Conditional | B01 (weight/colour, n=52+9), B02 Fig 6 replicates | Expected outcome: physics-vs-observed weight-loss comparison only. Learned residual/survival is likely **BLOCKED** for lack of independent units and failure events, to be decided at R4 with numbers. |
| R5 thermal | Ready (case-study scale) | T01 (1 room, 56 door events) | Split by day blocks. Persistence/slope/RC baselines are mandatory. External test with T02 only after the version issue is resolved. |
| R6 Chronos-2 | Optional | M01 | Verify checkpoint and licence first. |
| R7 speech | Optional | S01 gated | Needs owner acceptance of gated corpora; deterministic parser eval first. |
| R8 integration | After any promotion | — | Shadow mode by default; D07 abstention guard. |
| R9 replay | Last | — | Separate fair replay; never the D06 KPIs. |

## Owner actions that would unblock more data (none required to start R1/R3/R5)
1. ~~CEDA API key~~ — **done 2026-12-11** (owner supplied; in git-ignored `.env`). Market-level acquisition running (DL-014).
2. Optional: download in a browser and place the files as-is (hashes will be verified against the manifest):
   - M02 `preprocessed_onion_2014_2024_prices_weather_events.parquet` → `L:\shelfzero_ml\data\raw\M02\`
   - V02 `Dataset.rar` → `...\raw\V02\`
   - T02 v2 `TTH_ColdRoom_June19.zip` → `...\raw\T02\`
3. Optional: authorized local tomato photos from the pilot (consented) for a true in-domain test.

## Next exact command (R1 start)
```powershell
$env:SHELFZERO_ML_ROOT = "L:\shelfzero_ml"
L:\shelfzero_ml\envs\train\Scripts\python.exe -I ml_research\scripts\<r1_market_baselines.py>   # to be written in R1
```

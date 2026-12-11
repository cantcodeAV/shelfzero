# R2 — Market Intelligence ML: Training & Calibration (completion report)

Date: 2026-12-11 · Branch `feature/shelfzero-ml-intelligence` · Spec frozen before training: `ml_research/market/R2_SPEC.json` (commit b276e58).
All numbers below were produced by the scripts in `ml_research/market/`; raw outputs are in `L:/shelfzero_ml/r2/`.

## 0. Scope actually executed
- R1 had never been run; its baselines were built here first (`r1_baselines.py`).
- Data: 3 Maharashtra **state** daily series (tomato/onion/potato, CEDA, 2019-01..2025-10) + 5 eligible **Nashik/Thane/Mumbai tomato mandi** series (Mumbai 162, Nasik 168, Pimpalgaon 170, Kalyan 177, Chandvad 574). Only 6 of ~42 CEDA mandi files had arrived (API limit ≈ 6–8 requests / 50 min). **Onion/potato mandi series are absent** — every mandi-level claim below is tomato-only.
- Frozen chronological split: train 2019-01-01..2023-12-31 · val 2024-01-08..2024-06-30 · test 2024-07-08..2025-10-30 (both origin and target date inside the segment).
- Leakage: 4 causality unit tests pass (`ml_research/tests/test_market_leakage.py`: future perturbation leaves past features unchanged; weather lagged 5 d; targets exact; segments do not straddle). HPO used only purged expanding folds inside train (validate 2021/2022/2023). Family selection on VAL. TEST was evaluated once per model.
- Arrivals are **supply arriving at the mandi**, not buyer demand. "Glut" = supply pressure.

## 1. Price forecasting (1–7 d, target = log return)
VAL P50 MAE (INR/q): LightGBM 172.8 · XGBoost 173.8 · CatBoost 174.5 → **LightGBM selected**.

TEST, all 16,933 rows:

| model | MAE | RMSE | WQL | cov80 | width80 | interval score |
|---|---|---|---|---|---|---|
| LightGBM + ACI | **230.1** | 440.6 | 78.2 | **0.797** | 674 | 1194 |
| LightGBM + split-CQR | 230.1 | 440.6 | 77.8 | 0.805 | 662 | **1184** |
| LightGBM raw quantiles | 230.1 | 440.6 | 78.3 | 0.839 | 714 | 1197 |
| Persistence | 238.3 | 463.1 | 84.5 | 0.864 | 848 | 1344 |
| Causal Ridge (corrected) | 239.0 | **426.0** | 81.8 | 0.841 | 780 | 1259 |
| Legacy app Ridge (state only, leaky preprocessing) | see per-scope | | | | | |

Gain over the strongest baseline, with a 14-day paired block bootstrap (95% CI on the MAE difference):

| scope | LGB MAE | strongest baseline | baseline MAE | gain | CI |
|---|---|---|---|---|---|
| ALL | 230.1 | persistence | 238.3 | +3.5 % | [−11.2, −5.6] |
| Mandi tomato | 354.1 | causal Ridge | 354.2 | 0.0 % | [−11.2, +10.9] |
| State onion | 121.8 | persistence | 121.4 | −0.3 % | includes 0 |
| State potato | 63.4 | legacy Ridge | 60.1 | **−5.4 %** | [−0.6, +7.1] |
| State tomato | 206.3 | causal Ridge | 203.6 | −1.4 % | includes 0 |

**Promotion decision (pre-registered rule): NOT PROMOTED as a point forecaster.** The gain is 3.5%, below the 5% bar, and potato is more than 5% worse. The point forecast is statistically better overall but not practically better.

**The interval forecaster is the real gain.** ACI holds nominal 80% coverage with intervals about 20% narrower than persistence and about 14% narrower than causal Ridge.

### Calibration by regime (TEST coverage80, LightGBM + ACI)
| regime | coverage | relative width |
|---|---|---|
| normal | 0.849 | 0.31 |
| monsoon (Jun–Sep target) | 0.852 | 0.29 |
| glut | 0.825 | 0.48 |
| shock (top 10% of train moves) | **0.074** | 0.56 |

Coverage by horizon: 0.796–0.798 for every h. Notes:
- The shock regime is the tail by definition, so no 80% interval covers it. The 80% bands give **no protection against price shocks**; the crash classifier exists for that.
- State tomato is under-covered at 0.78, against 0.94 for the baselines.

## 2. Arrivals (1–7 d, target = log1p(a_{t+h}) − mean log1p(a) over the last 7 days)
| | baseline (=trailing mean) | LGB | XGB | CB |
|---|---|---|---|---|
| VAL MAE | 0.399 | 0.333 | **0.327** | 0.337 |
| TEST MAE | 0.455 | **0.354** | 0.358 | 0.371 |
| TEST cov80 (raw) | – | 0.725 | 0.733 | 0.751 |

Test MAE is 22% better than the baseline. Raw intervals under-cover on test and need ACI before use. LightGBM is exported for runtime uniformity; XGBoost won VAL by 0.006.

## 3. Event classifiers (horizon 7 d, origin level)
Crash = any reported price in t+1..t+7 at or below 0.85·p_t. TEST PR-AUC / Brier:

| | ALL PR-AUC | Brier | Brier climatology |
|---|---|---|---|
| CatBoost | 0.627 | 0.155 | 0.173 |
| LightGBM | 0.617 | 0.156 | |
| logistic (3 features) | lower | 0.183 | |
| climatology | 0.459 (prevalence) | 0.173 | |

Glut = mean arrivals over t+1..t+7 at least 1.5× the 28-day median. Test PR-AUC is 0.53–0.54 for the GBMs against 0.23 prevalence; Brier is 0.075 against 0.095. **VAL contains only 34 glut events and 0 potato events**, so this is weak evidence for selection.

Both classifiers beat prevalence PR-AUC and climatology Brier, which passes the promotion rule. Exported:
- `xgb_crash.json`
- `cb_glut.cbm`

Both families were picked by VAL calibrated PR-AUC. Platt coefficients were not exported, so **use raw probabilities**. Raw ECE on test is 0.03–0.04.

## 4. Diagnostics (LightGBM P50)
- **Ablation (TEST MAE change when a feature group is removed):**
  - price history +6.2
  - state spillover +0.3, series identity +0.3
  - weather −0.3, arrivals −0.3, calendar −0.1
  - Price history alone: 230.9 vs 230.1 full.
  - **Weather and arrivals add nothing measurable to price accuracy at 1–7 days.**
- **SHAP top features:** ret_1, lp0, lp_mean_7, yoy, st_ret_7, ret_2, tmean_7.
- **Robustness:**
  - Dropping 20% of reports: 230.1 → 230.1.
  - ±20% arrival noise: 230.1 → 230.1.
  - Leave-one-mandi-out matches the in-sample MAE within 1–5 INR/q, so the model transfers to unseen tomato mandis.
  - Kalyan (177) is very noisy: MAE 606.

## 5. Simulated decision replay (HYPOTHETICAL standardized-cost replay, TEST)
Setup:
- Decision: sell today, or hold 1–7 days at the same market.
- Same costs for every policy: the app's `crops.json` / `storage_tiers.json` plus the Q10 acceleration factor.
- Storage tier: tomato evaporative, onion ambient, potato cold.
- Outcome: the observed modal price on the sale day.

INR/q gained against selling today, 2,733 lots:

| policy | mean | % lots worse than today | 5th percentile |
|---|---|---|---|
| persistence | 0 (never holds) | 0 | 0 |
| causal Ridge | +19.0 | 21 % | −117 |
| **LightGBM P50** | +17.8 | 18 % | **−101** |
| LightGBM risk-aware (P50 − 0.35·(P50−P10)) | +3.7 | 1 % | 0 |
| oracle | +144.7 | – | – |

The ML policy is no more profitable than Ridge but has a smaller downside. Both capture about 12% of the oracle's gain. This is **not a real-world savings claim**.

## 6. Artifacts — `L:/shelfzero_ml/artifacts/market/market-r2-v1/`
All in native safe formats: LightGBM txt, XGBoost json, CatBoost cbm. No pickle.
- Price quantile models: `price_lgb_q{10,50,90}.txt`
- Event and arrival models: `xgb_crash.json`, `cb_glut.cbm`, `arrival_lgb_q50.txt`
- Supporting files: `preprocessing_schema.json`, `calibration_aci_state.json`, `metadata.json` (sha256 hashes, git sha, versions), `latency_benchmark.json`

Latency (i9-13900K, one CPU thread):
- 7-horizon forecast for one origin: **7.7 ms p50**, 8.6 ms p95.
- Batch of 1,000 rows: 14 ms.
- Memory: under 5 MB RSS delta; models total about 2.3 MB.

Deployment on CPU is trivially feasible.

**GPU:** XGBoost on CUDA was **slower** than CPU for this data size (1.24 s vs 1.12 s for 300 rounds), and LightGBM on CPU took 0.87 s. The GPU is not needed for R2.

## 7. Failed / negative findings
- The point-forecast promotion failed at 3.5% gain, and potato regressed by 5.4%.
- Shock coverage collapses to about 7%.
- The app's legacy Ridge is competitive on state potato but uses leaky interpolate/bfill preprocessing (D04), so its numbers are optimistic.
- Weather and arrival features do not help price at 1–7 days.
- The glut VAL set is too small for reliable selection.
- A replay policy driven by the risk-aware lower quantile almost never holds.

## 8. Limitations
- Only 6 of ~42 mandi files were available: tomato only, Nashik/Thane/Mumbai only.
- CEDA data ends 2025-10-30.
- data.gov.in was down (HTTP 502) throughout.
- Single seed.
- HPO budget: 40 / 25 / 15 trials.

## 9. R3 readiness
The pipeline is ready to re-run unchanged once the full mandi set lands: `audit_mandi.py` → panel → `r1_baselines.py` → `r2_train.py` → `r2_classify.py` → `r2_evaluate.py` → `r2_analysis.py` → `r2_replay.py` → `r2_export.py`.

Recommendations:
- Ship intervals (ACI) and classifiers as advisory.
- Keep persistence or causal Ridge as the point anchor until a re-run with full mandi data passes the 5% rule.
- CV fine-tuning (R3) is independent of this work and can start.

# ShelfZero — Freshness & Price-Model Assumptions, Evidence & Limitations

**Branch:** `shelfzero/platform-upgrade`  
**Audit Date:** 2026-12-18  
**Policy:** All biological shelf-life and market/price forecasts are **modeled estimates**, never guarantees of laboratory shelf-life or empirical prediction accuracy outside documented validation scope.

---

## 1. Deterministic Biological Freshness Engine (`decay_engine.py`)

**Implementation:** [decay_engine.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/decay_engine.py) (`Q10_physics_decay_engine`)  
**Epistemic Classification:** `MODELED_Q10_ESTIMATE` (`biology_r4` learned ML survival model blocked in [ml_inference.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/ml_inference.py) (`LEARNED_SURVIVAL_BLOCKED`)).

### Model Equations & Parameters
1. **Relative Humidity Penalty:**  
   `RH_Penalty = 0.0` if `rh_min <= rh_pct <= rh_max`, else `0.02 * abs(rh_pct - nearest_bound)`.
2. **Thermal Acceleration Factor (`AF`):**  
   `AF = Q10 ^ ((T - T_ref) / 10.0) * (1 + RH_Penalty)`
   - Below crop `chilling_injury_temp_c` (e.g., tomato `< 10°C`): multiplied by `(1 + 0.18 * (chill_temp - T))`.
   - Under `ethylene_exposure > 0`: multiplied by `(1 + ethylene_exposure)`.
3. **Shelf-Life Depletion:**  
   `RSL(t + dt) = max(0, RSL(t) - dt * AF)` and `effective_rsl_hours = round(RSL / max(AF, 0.1), 2)`.
4. **Spoilage Curve (`compute_spoilage_pct`):**  
   `8.5 * (life_used ^ 1.3)` plus late-cliff penalty `((6.0 - rsl_hours) / 6.0)^2 * 45.0` when `rsl_hours < 6.0`.

### Supported Inputs, Missing Data & Limitations
- **Supported Crops & Environmental Inputs:** Configured crop profiles (`crops_cfg`: tomato, onion, potato, etc.) with `temp_c`, `rh_pct`, `ethylene_exposure`, `door_open_sec`.
- **Missing-Data Behavior:** When live ESP32 IoT readings are unavailable, chambers/lots fall back cleanly to Open-Meteo ambient weather snapshots (`SIMULATED` / `FALLBACK_CACHED`) or configured nominal storage tier parameters, surfaced explicitly in `LotIntelligencePage` (`Telemetry: SIMULATED` badge and `RSL: MODELED_Q10_ESTIMATE (unvalidated biological model; not a laboratory guarantee)`).
- **Biological Validation Limitation:** Zero empirical post-harvest laboratory trial dataset exists in this repository calibrating `compute_spoilage_pct` or `Q10` constants against physical Brix/firmness measurements. Therefore, outputs must be treated strictly as **comparative physics-based urgency indicators**, not biological or contractual shelf-life guarantees.

---

## 2. Commodity Price & Market Risk Engine (`price_forecaster.py` & `market-r2-v2`)

**Implementations:**
- Runtime forecaster: [price_forecaster.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/price_forecaster.py) (per-crop closed-form Ridge delta predictor + 80/20 split-conformal quantile calibration (`split-CQR`) on CEDA Maharashtra mandi daily series `2019–2025`, anchored to December 2026 Agmarknet/live snapshot).
- Offline benchmark registry: [ml_inference.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/ml_inference.py), `ml_research/artifacts/market/market-r2-v2/metadata.json`, `outlook_latest.json`.

### Observed Backtest & Calibration Evidence (`market-r2-v2/metadata.json`)
Evaluated on temporal holdout (`n = 122,345` observations across tracked mandis/states):

| Scope | Candidate (`lgb` MAE INR/q) | Causal Ridge Baseline (`b_ridge_causal` MAE INR/q) | Relative Gain vs. Baseline | Promotion Status |
|---|---|---|---|---|
| `ALL` (overall) | `229.78` | `234.93` | `+2.19%` | **Not promoted** (< 5% bar) |
| `MANDI_onion` | `221.36` | `233.21` | `+5.08%` | Scope-only gain |
| `MANDI_potato` | `117.99` | `113.84` | `-3.64%` | Worse than baseline |
| `MANDI_tomato` | `328.76` | `321.82` | `-2.16%` | Worse than baseline |
| `STATE_onion` | `122.60` | `121.37` | `-1.01%` | Worse than baseline |
| `STATE_potato` | `63.12` | `60.11` | `-5.02%` | Worse than baseline |
| `STATE_tomato` | `203.11` | `202.21` | `-0.44%` | Worse than baseline |

- **Empirical Interval Coverage (`market-r2-v2`):** Reported test interval coverage is `0.81` (`81%`, vs. `80%` nominal target) — **point forecasts were NOT promoted**, and risk cards surface 7-day glut/crash hazard classifiers (`glut` via LightGBM, `crash` via XGBoost) plus calibrated residual intervals rather than uncalibrated point certainty.
- **Unpromoted Research Candidates:** `thermal_r5_rc` and `market_r6_chronos2` failed to beat persistence baselines and remain disabled (`not promoted`).
- **Missing-Data / Staleness Behavior:** `price_forecaster.py` marks anchor quotes `anchor_is_stale = True` when observation age exceeds `2` days (`>48h`). When live quotes fail or age out, stale quotes carry explicit staleness metadata and fallback caveats.

---

## 3. Vision Quality Screening (`tomato-r3b-v1`)

**Artifact:** `ml_research/artifacts/vision/tomato-r3b-v1/metadata.json` (`efficientnet_b0`, classes: `["unripe", "ripe", "reject"]`)

| Split / Domain | Sample Count (`n`) | Macro F1 | Observed Limitation |
|---|---|---|---|
| `V02_test` (in-distribution) | `455` | `0.9157` | Small test sample (`n=455`). |
| `V01_test_in_domain_3cls` | `6,449` | `0.7955` | Moderate accuracy drop on larger validation set. |
| `V01_srt_out_of_source_3cls` | `576` | `0.5660` | Severe domain-shift degradation (`0.5660`) on out-of-source farm/market photos; `rotten_detection_usable: False`. |

**UI Enforcement:** All predictions in [LotIntelligencePage.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/pages/LotIntelligencePage.tsx), [MarketRiskCard.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ml/MarketRiskCard.tsx), [MarketMatchingPage.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/pages/MarketMatchingPage.tsx), and [ai_advisor.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/ai_advisor.py) carry explicit `MODELED` / `ESTIMATED` / `SIMULATED` badges, CQR interval caveats, and non-binding advisor disclaimers.

# R4–R7 Completion Report (Biology, Thermal, Chronos-2, Speech)

Date: 2026-12-11 · Executed locally on RTX 4050 6 GB / i7-13620H / 16 GB RAM.
All numbers come directly from scripts in `ml_research/`; raw outputs live in `C:/shelfzero_ml/r{4,5,6,7}/`.

---

## R4 — Biological Intelligence & Shelf-Life Validation (`ml_research/biology/r4_validate.py`)
- **Data:** `B01` (`Dataframe_continous.csv`: 90 rows / 9 unique units; `Dataframe_ML_complete.csv`: 52 destructive rows) and `B02` (`Figure6_data.xlsx`: 893 rows / 15 unique crate units, days 0–14).
- **Exclusions applied (DL-010):** B02 Fig 4 weight-% (inconsistent units), B02 Fig 7 RSL/FQI (model outputs), B01 MQ gas ratios (not farm-deployable).
- **Measured findings:**
  - `B01` continuous Day 14 weight loss: `Tc` (cooled) **`6.948%`** (±1.002), `Trt` (room) **`16.370%`** (±8.043), `Trtd` (room+damaged) **`12.752%`** (±2.010). `Trt / Tc` ratio = `2.356` vs. `Q10` (`2.4`) room/cooled AF ratio `3.36` (22 °C/65% RH vs. 12 °C/85% RH).
  - Leave-one-unit-out Ridge weight-loss MAE: `2.35%` vs. mean baseline `3.487%` (using scenario/day only; no T/RH series exists in `B01`).
  - `B02` Fig 6 Day 14 mean relative weight retention: `C1_green 86.69%`, `C2_green 94.11%`, `T1_green 74.65%`, `T2_green 81.72%`, `T3_green 94.92%`.
- **Decision:** **`LEARNED_SURVIVAL_BLOCKED`**. Neither `B01` nor `B02` has enough independent units, continuous T/RH tables, or failure/saleability events. The existing `Q10` + RH penalty model in `backend/engines/decay_engine.py` is retained honestly with tomato-only empirical context.

---

## R5 — Cold-Room Thermal Forecasting (`ml_research/thermal/r5_train.py`)
- **Data:** `T01` Hohenheim cold room (9 DHT22 sensors, 1 room, `2024-09-02 09:35 .. 2024-09-11 11:20`, `2,614` 5-min rows, `dayfirst=True`).
- **Split:** Strictly chronological day-block split (`60%` train / `20%` val / `20%` test; never split by sensor).
- **TEST MAE (°C) across horizons:**

| Horizon | Persistence | Linear Slope | **1st-Order RC Model** | Ridge | LightGBM P50 (VAL → TEST) |
|---|---|---|---|---|---|
| `+15m` | `0.2240` | `0.3211` | **`0.2213`** (`RMSE 0.3617`) | `0.2673` | `0.2206 → 0.2991` (`cov80 0.8038`) |
| `+30m` | `0.3323` | `0.5598` | **`0.3231`** (`RMSE 0.5528`) | `0.4248` | `0.3104 → 0.5680` (`cov80 0.7327`) |
| `+60m` | `0.5197` | `1.0360` | **`0.4947`** (`RMSE 0.7737`) | `0.6742` | `0.4181 → 1.0297` (`cov80 0.6680`) |

- **Correction (2026-12-12 verification, DL-027): the original decision below selected on TEST and is withdrawn.**
  - VAL MAE: persistence 0.2222 / 0.3202 / 0.4670 vs RC 0.2259 / 0.3337 / 0.4956. RC loses to persistence on validation at every horizon.
  - The VAL winner at every horizon is LightGBM (0.2206 / 0.3104 / 0.4181), but it fails on TEST.
  - The fitted RC door coefficient is about −0.002 °C per step: door-open *cools* the room, which is physically wrong.
  - **Deployed model: persistence** (`selection` block in `linear_and_rc_models.json`, written by `r5_train.py`). Door-open is not modelled.
- ~~Original decision:~~ Promote 1st-Order RC Physics Model (`C:/shelfzero_ml/artifacts/thermal/thermal-r5-v1/linear_and_rc_models.json`). LightGBM overfit the 5.4-day training block and degraded on test days 7–9, whereas the RC model achieved the lowest test MAE and RMSE on every horizon. *(Choosing by test MAE is test-set selection; superseded above.)*

---

## R6 — Chronos-2 Zero-Shot Benchmark (`ml_research/market/r6_chronos.py`)
- **Model & Hardware:** `amazon/chronos-2` (`Apache-2.0`), zero-shot on RTX 4050 6 GB (`bfloat16`), `3.0s` total across `3,734` unique origins (`0.25 GB` peak VRAM).
- **Exact Frozen Split Comparison (`TEST`, `16,933` rows, INR/quintal):**

| Model | TEST MAE | TEST RMSE | `cov80` | `width80` | `interval_score` |
|---|---|---|---|---|---|
| **`amazon/chronos-2` (zero-shot)** | `240.80` | `441.97` | `0.7744` | `761.83` | `1215.16` |
| `Persistence` (R2 baseline) | `238.32` | `463.09` | `0.8643` | `847.82` | `1343.65` |
| `LightGBM + ACI` (R2) | **`230.09`** | **`440.55`** | **`0.797`** | **`674`** | **`1194`** |

- **14-day paired block bootstrap MAE diff:** `Chronos-2 - Persistence = +2.49` INR/q (`95% CI [-3.74, +8.56]`, `-1.04%` gain); `Chronos-2 - LightGBM = +10.72` INR/q (`95% CI [+3.83, +17.78]`).
- **Scope breakdown (TEST MAE):** `MANDI_tomato 372.00` (vs LGB `354.14`), `STATE_onion 130.13` (vs LGB `121.79`), `STATE_potato 62.32` (vs LGB `63.37`), `STATE_tomato 213.98` (vs LGB `206.35`).
- **Decision:** **`NOT_PROMOTED` (and fine-tuning not justified)**. Keep R2 `LightGBM + ACI` as the advisory interval forecaster and persistence/causal Ridge as the point anchor.

---

## R7 — Marathi / Hindi Speech & Parser Evaluation (`ml_research/speech/`)
- **Deterministic parser (`voice_parser.py` + `r7_parser_eval.py`):** Evaluated on 12 Marathi, Hindi, Hinglish, spoken-word-number, and agrarian unit-conversion (`Bags=0.5q`, `Crates=0.25q`, `Tempo=12q`, `Trolley=40q`) utterances:
  - Exact utterance match: **`1.000`** (`12/12`)
  - Slot accuracy (`crop`, `qty_quintals`, `mandi`, `intent`): **`1.000`** on all 4 slots.
- **Gated Audio ASR (`IndicVoices` S01):** **`BLOCKED_GATED_NO_HF_TOKEN`** (no `HF_TOKEN` configured; deterministic parser promoted for offline/text-slot intake without audio claims).

# R8–R9 Completion Report (Application Integration, Fair Replay & Final Verification)

Date: 2026-12-11 · Verified on `main` + local R3–R9 additions.

## R8 — Application Integration & Backlog Fixes
1. **ML Inference Bridge (`backend/engines/ml_inference.py` + `backend/main.py`):**
   - `GET /api/ml/status`: Reports availability and scope caveats for R2 (advisory intervals + crash/glut), R3 (`tomato-r3-v1` ONNX with phone-photo domain warning), R4 (`LEARNED_SURVIVAL_BLOCKED`, Q10 active), R5 (`thermal-r5-v1` RC model), R6 (`amazon/chronos-2` not promoted), and R7 (`speech-r7-deterministic-parser`).
   - `GET /api/ml/thermal/predict`: Forecasts `+15m`, `+30m`, `+60m` cold-room temperatures using the promoted R5 1st-order RC physics parameters.
   - `POST /api/ml/voice/parse`: Parses Marathi/Hindi/English agrarian voice/text utterances into `{crop, raw_qty, unit, qty_quintals, mandi, intent}` using R7 `voice_parser.py`.
   - `POST /api/ml/vision/assess`: Runs `tomato-r3-v1` ONNX inference when `onnxruntime` and the artifact are present, with explicit out-of-domain caveat.
   - Zero pickle/joblib files loaded anywhere.
2. **Deferred Backlog Items Fixed:**
   - **D03 (`backend/engines/logistics_economics.py`):** Added `HUB-PMP-01`, `HUB-LSG-02`, and `HUB-SNR-03` mappings to `SHELFZERO_TO_OSRM_NODE` so seed hubs resolve to real OSRM road nodes instead of falling back to Haversine.
   - **D04 minor fix (`backend/engines/price_forecaster.py`):** Fixed Pandas `dayofyear` → `day_of_year` deprecation warning.
   - **D07 (`backend/engines/decision_engine.py`):** Added explicit abstention guard (`action="ABSTAIN"`, `target_market="NONE"`) when all candidate options are hard-blocked (`RSL <= 0`), instead of recommending a blocked option.
   - Remaining backlog items (`D01, D02, D05, D06, D08–D12`) remain documented in `docs/ml/DEFERRED_BACKLOG.md` without overclaiming.

## R9 — Fair Replay & Final Verification
- **Fair Replay Verification (`ml_research/scripts/r9_fair_replay.py`, `C:/shelfzero_ml/r9/r9_verification_report.json`):**
  - Confirmed `d06_fake_kpis_used: false` — uses only the standardized-cost R2 replay (`2,733` lots: `C_ml_p50` `+17.83` INR/q mean gain vs sell today, `17.8%` worse than today, `p05 = -101.41` INR/q; `B_ridge_causal` `+19.03` INR/q, `p05 = -117.00` INR/q; `oracle` `+144.66` INR/q).
  - Verified `tomato-r3-v1` ONNX end-to-end smoke inference on a real `test_in_domain` crop (`true_label: "ripe"`, `pred_label: "ripe"`, `match: true`).
- **All Automated Checks Passing After Final Edits:**
  - **Backend (`backend/.venv/Scripts/python.exe -m pytest tests -v`):** **`37 passed, 0 failed, 0 skipped`** (includes `tests/test_r8_integration.py` covering D03, D07, and `/api/ml/*` endpoints).
  - **Frontend (`npm.cmd run build`: `tsc -b && vite build`):** **PASS** (`529 modules transformed`, `built in 9.37s`).
  - **ML Leakage Suite (`pytest ml_research/tests -v`):** **`6 passed, 0 failed`** (`4` market causality tests + `2` vision grouped-split tests).

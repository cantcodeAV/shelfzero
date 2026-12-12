# ShelfZero ML — Session Context (resume from here)

**Last update:** 2026-12-11, end of R0. **Current phase:** R0 complete; R1 not started (owner asked to stop after R0).

## Locations
| What | Where |
|---|---|
| Active repo | `C:\Users\autocad\Desktop\PICT\shelfzero`. Branch `feature/shelfzero-ml-intelligence`, created from `main@78c6fa7`. Not pushed. |
| ML root (outside Git) | `L:\shelfzero_ml` (`$env:SHELFZERO_ML_ROOT`) |
| Raw downloads | `L:\shelfzero_ml\data\raw\<ID>\` (treat as read-only) |
| Extracted / audit / splits | `L:\shelfzero_ml\data\{extracted,audit,splits}\` |
| Training env | `L:\shelfzero_ml\envs\train` (Py 3.12.14, torch 2.11.0+cu128). Lock: `ml_research/env/train.lock.txt` |
| Backend runtime env | `backend\.venv` (Py 3.12.14, git-ignored). Lock: `ml_research/env/backend_runtime.lock.txt` |
| Handoff extract | `L:\shelfzero_ml\handoff\` (snapshot, report_text.md) |
| Logs | `L:\shelfzero_ml\logs\` and copies in `ml_research/experiments/` |

## Verified workstation (R0)
- Windows 11 Pro 26300.
- i9-13900K (24C/32T), 63.7 GB RAM.
- RTX 4090 23.99 GB, driver 610.88 (CUDA UMD 13.3), CUDA wheel 12.8, cuDNN 9.19.
- Python 3.14.7 is the system Python; the venvs use 3.12.14 via uv 0.12.20.
- Node 26.2.0, npm 11.13.0, git 2.54.
- No WSL distro.
- Free disk: C: 38 GB, L: ~388 GB.

## Baseline (code at 78c6fa7)
- Backend: 34 passed / 0 failed / 0 skipped (`backend\.venv\Scripts\python.exe -m pytest tests -q`), with OR-Tools 9.15 installed.
- Frontend: `npm ci`, `npm run typecheck` and `npm run build` all pass (948 kB chunk warning).
- No application code was changed in R0.

## Frozen artefacts
| Artefact | Hash |
|---|---|
| `V01_grouped_v2` split (`L:\shelfzero_ml\data\splits\V01_grouped_v2.jsonl`; summary in repo) | sha256 `6feaf2de96c08c8d343cb5ed395e1177079f27d720a65f820a291310f9919f47` |
| `M01_state_chrono_v1` split (`ml_research/splits/`) | sha256 `ea3e4403013968a442bb66c0b57fea78e6da2757d0225f8003020f452a7ee9ba` |
| Dataset manifest with file hashes | `ml_research/datasets/manifest.json` |

## Open items / blockers
1. Mendeley downloads (M02, V02, T02-v2) return HTTP 403 → owner manual download (optional).
2. CEDA API 401 → mandi-level market data needs an owner key (optional). Until then, the market scope is state aggregate.
3. Dryad B03 returns 401 (optional, off-scope).
4. The B01 image archive (1.39 GB) from Zenodo kept being cut off. A bounded resumable curl loop was started in the background in this session. Check `L:\shelfzero_ml\data\raw\B01\Image Data.zip.part`. Expected md5 `a789306ae6958279d075f0a9c803d4c9`. When complete, rename to `Image Data.zip` and re-run `build_manifest.py`. To resume manually:
   ```powershell
   curl.exe -L -C - -o "L:\shelfzero_ml\data\raw\B01\Image Data.zip.part" "https://zenodo.org/api/records/15469472/files/Image%20Data.zip/content"
   ```

## Next exact steps (R1)
1. `$env:SHELFZERO_ML_ROOT="L:\shelfzero_ml"`
2. Write `ml_research/scripts/r1_market_baselines.py`: causal feature builder, leakage unit tests, baselines (persistence, seasonal naive, rolling median, legacy Ridge reproduced, corrected Ridge) on the `M01_state_chrono_v1` origins/horizons 1–7.
3. Report crash-event counts per segment **before** fitting any LightGBM.

## Update 2026-12-11 — API keys
- The CEDA and data.gov.in keys are in `ShelfZero_Real_Data_Pack/.env`. That file is Git-ignored, so **never commit it**. The backend loads it automatically.
- CEDA key verified (HTTP 200). Market-level acquisition is running in the background:
  `python -I ml_research/scripts/acquire_ceda_mandi.py` → `L:\shelfzero_ml\data\raw\M01_mandi\`. It is resumable; re-run the same command if interrupted. Log: `L:\shelfzero_ml\logs\acquire_ceda_mandi.log`. The API is rate-limited, so expect several hours for all 42 files.
- After acquisition: `python -I ml_research/scripts/audit_mandi.py L:\shelfzero_ml\data\raw\M01_mandi L:\shelfzero_ml\data\derived\M01_mandi`, then rebuild the manifest and freeze a per-market split.
- data.gov.in: the key is stored, but the API returned HTTP 502 (server-side) today. Recheck later.

## Update 2026-12-11 (afternoon) — R2 done, paused at 16:00, handed off
- R2 is complete. See `docs/ml/R2_COMPLETION_REPORT.md`. Artifacts are in `L:/shelfzero_ml/artifacts/market/market-r2-v1/`.
- R1 baselines were built inside R2 (DL-016). Price P50 was not promoted; intervals and classifiers are advisory (DL-017).
- At 16:00 the owner paused the work for a handoff to a friend's laptop (RTX 4050 6 GB / 16 GB RAM): `docs/ml/HANDOFF_FOR_NEW_MACHINE.md`. Data bundle: `L:/shelfzero_ml/handoff/shelfzero_ml_market_bundle.zip`.
- Stopped partway:
  - CEDA mandi acquisition at 6 of ~42 files.
  - B01 Zenodo image download at ~100 MB of 1.39 GB.
- Next phase: R3 tomato vision. It awaits the owner's instruction block. Not started.

## Update 2026-12-11 (evening, RTX 4050 laptop) — R3 complete
- New machine setup: `SHELFZERO_ML_ROOT=C:/shelfzero_ml`, `C:/shelfzero_ml/envs/train` (Python 3.12.16, `torch 2.11.0+cu128`, RTX 4050 6 GB VRAM, 16 GB RAM).
- `V01` downloaded via `acquire.py V01` and `V01_grouped_v2.jsonl` reproduced bit-for-bit (`sha256: 6feaf2de96c08c8d343cb5ed395e1177079f27d720a65f820a291310f9919f47`). `test_market_leakage.py` (4/4) and `test_vision_leakage.py` (2/2) pass.
- R3 complete (`docs/ml/R3_COMPLETION_REPORT.md`):
  - Baselines (`r3_baselines.py`): `majority_class` VAL `0.1798`, `hsv_logistic` VAL `0.6732` (test-ID `0.6694`), `frozen_mobilenetv3_probe` VAL `0.7752` (test-ID `0.7854`, `srt` `0.5411`).
  - Fine-tuned AMP (`r3_train.py`): `efficientnet_b0` selected on VAL macro-F1 (**`0.8793`**), `test_in_domain` macro-F1 **`0.8866`** (95% CI `[0.8647, 0.9055]`), `rotten` F1 **`0.8739`**, ECE `0.0133`.
  - Out-of-source `srt` (3-class): **`0.5246`** (`efficientnet_b0`) / `0.5610` (`mobilenetv3_large_100`) — domain shift persists; farmer smartphone validity remains unproven.
  - Exported to `C:/shelfzero_ml/artifacts/vision/tomato-r3-v1/` (`model.safetensors`, `model.onnx` `15.28 MB`, ONNX CPU p50 `6.93 ms`, p95 `10.74 ms`).
- Next phase: awaits owner instruction (R4 biology or R5 thermal). Not started.

## Update 2026-12-11 (night) — R4–R9 complete
- **R4 (`ml_research/biology/r4_validate.py`):** `B01s` + `B02` Fig 6 validated; decision **`LEARNED_SURVIVAL_BLOCKED`** (9 continuous units, no T/RH series, zero failure events). Physics Q10 retained.
- **R5 (`ml_research/thermal/r5_train.py`):** `T01` chronological day-block evaluation; **1st-order RC physics model promoted** (`0.2213 / 0.3231 / 0.4947 °C` test MAE at `15m / 30m / 60m`, beating persistence, slope, Ridge, and LightGBM). Exported `C:/shelfzero_ml/artifacts/thermal/thermal-r5-v1/linear_and_rc_models.json`.
- **R6 (`ml_research/market/r6_chronos.py`):** `amazon/chronos-2` zero-shot on RTX 4050 (`3.0s`, `0.25 GB` VRAM): TEST MAE `240.80` (`cov80 0.7744`) vs persistence `238.32` and R2 LightGBM+ACI `230.09` (`cov80 0.797`). **`NOT_PROMOTED`**.
- **R7 (`ml_research/speech/`):** Deterministic Marathi/Hindi/English parser `1.000` (`12/12` exact match). Gated `IndicVoices` ASR `BLOCKED_GATED_NO_HF_TOKEN`.
- **R8 (`backend/engines/ml_inference.py`, `backend/main.py`):** Wired `/api/ml/{status,thermal/predict,voice/parse,vision/assess}` and fixed **D03** (hub OSRM IDs), **D04** (`day_of_year`), and **D07** (`ABSTAIN` when all options blocked).
- **R9 (`ml_research/scripts/r9_fair_replay.py`):** Fair replay verified (`d06_fake_kpis_used: false`), R3 ONNX smoke passed, backend `37/37` tests pass, frontend `tsc -b && vite build` passes, ML leakage `6/6` tests pass. See `docs/ml/R4_R7_COMPLETION_REPORT.md` and `docs/ml/R8_R9_COMPLETION_REPORT.md`.

## Update 2026-12-12 — verification of R3–R9 (branch fix/r3-r5-verification)
- **Reproduced:** backend 37/37 and ML 6/6 tests pass (with `SHELFZERO_ML_ROOT` set), R2 artifacts identical, R3 in-domain 0.8868, R5 numbers, and the R6 protocol is causal.
- **Fixed:**
  - R5 test-set selection: persistence is now deployed (DL-027).
  - The `/api/ml/thermal/predict` wrong-sign door effect and invented fallback were removed.
  - Out-of-domain rotten failure is flagged in the API and the R3 report (DL-028).
  - R7 evidence caveat added (DL-029).
  - Artifact line endings fixed (DL-030).
- **Still open:** R7 needs an independent test set. Scripts default to `C:/shelfzero_ml`, so set `SHELFZERO_ML_ROOT`.

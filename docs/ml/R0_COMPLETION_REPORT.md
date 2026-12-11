# R0 Completion Report — ShelfZero ML Intelligence

**Date:** 2026-12-11 · **Branch:** `feature/shelfzero-ml-intelligence` (local, from `main@78c6fa7`) · **Training:** not started, as instructed.

## 1. Gate checklist (handoff §6 / §14)

| R0 exit requirement | Result | Evidence |
|---|---|---|
| Current checkout baseline recorded | ✅ Backend 34/34 pass (OR-Tools 9.15 installed, so the solver path ran, not the fallback). Frontend typecheck and build pass. | `ml_research/experiments/r0_*_baseline_*.log`, ledger R0-001/002 |
| Protected user changes | ✅ The tree was clean. The supplied snapshot ZIP equals HEAD (0 diffs ignoring CRLF). Nothing was reset, stashed or overwritten. Work is on a new local branch. Nothing was pushed. | DL-001 |
| GPU/env smoke | ✅ See §2 | `ml_research/env/gpu_smoke_result.json` |
| Verified local data manifests for market and initial vision | ✅ M01 (state level) and V01, SHA-256 hashed | `ml_research/datasets/manifest.json` |
| Licence/split audit | ✅ | `docs/ml/DATASET_AUDIT.md` |
| Deterministic split manifests with hash | ✅ V01 `6feaf2de…` (reproduced bit-for-bit), M01 `ea3e4403…` | `ml_research/splits/` |
| Experiment ledger | ✅ | `ml_research/experiments/ledger.csv` |
| Decision log, backlog, plan, session context | ✅ | `docs/ml/` |
| No secrets / no external uploads | ✅ No keys found or used. Nothing was uploaded. Only public metadata and file GETs were made. | — |

**R0 gate: PASSED for market (state scope) and tomato vision (grouped, with documented domain limits).** The missing datasets are recorded as explicit blockers.

## 2. Workstation (measured, not assumed)
- **GPU:** NVIDIA GeForce RTX 4090, 23.99 GB, compute 8.9, BF16 supported. Driver 610.88 (CUDA UMD 13.3, WDDM). About 1.3 GB VRAM is already used by desktop apps.
- **CPU/RAM:** Intel i9-13900K, 24 cores / 32 threads; 63.7 GB RAM. OS: Windows 11 Pro build 26300.
- **Disk:** C: 38 GB free (94% used), so all data and environments went to L: (~388 GB free).
- **Stack:** Python 3.12.14 · torch 2.11.0+cu128 · CUDA 12.8 · cuDNN 9.19 · torchvision 0.26 · timm 1.0.32 · LightGBM 4.7.0 · scikit-learn 1.10 · NumPy 2.5.4 · pandas 3.1.2 · pyarrow 26.0.1 · onnxruntime 1.32 · OR-Tools 9.15.6755.
- **Smoke test (real GPU work):**
  - 8192² matmul: FP16 autocast 94.3 TFLOPS (relative error 3.6e-4); BF16 98.6 TFLOPS (relative error 3.1e-3).
  - MobileNetV3-L AMP training step at batch 64 / 224 px: finite loss, peak 2.33 GB VRAM.
  - LightGBM quantile objective on 16 threads: OK.
- No system CUDA toolkit or driver was installed or changed.

## 3. Datasets: what was actually verified
Full detail is in `DATASET_AUDIT.md`. Headline findings that differ from the inherited research:

1. **Market data is state-aggregate only.** The "Lasalgaon / Pimpalgaon / Vashi / Gultekdi" CEDA files have **11 rows each** over two years, with empty arrivals. The usable series are three Maharashtra-aggregate daily series (2,444–2,478 rows; 2019-01-01 → 2025-10-30; 98–99% coverage; no duplicate dates). Their fractional prices show they are averages over a varying set of markets. The CEDA API needs a key (HTTP 401).
2. **The V01 tomato dataset's "leakage-free" splits leak.**
   - 464 original photos have augmented copies in more than one split. This was confirmed visually: rotations, flips and cutouts of the same photo appear in train, valid and test.
   - The official crop test set comes entirely from one lab-chamber source.
   - Our grouped split removes all cross-split groups and MD5 duplicates, and leaves 0 residual near-duplicate detection images.
   - The whole post-harvest tabletop source (`srt`) is held out as an external-domain test.
   - **No source resembles Indian farmer phone photos.** Most images are greenhouse on-vine, lab chamber, studio or conveyor.
3. **The pack's IoT zips were re-compressed after the pack manifest was written.** 102/104 files match the pack's own `MANIFEST.json`. T01's contents were proven identical to Zenodo. T02's contents cannot be verified against Mendeley v2.
4. **The Hohenheim cold room (T01)** is one room over 9 days with 9 co-located sensors and **56 door events**. That is case-study scale, not a population of independent events. Its `DD.MM.YYYY` timestamps silently misparse if read month-first.
5. **The biology datasets are thin.**
   - B01: 52 destructively sampled tomatoes plus 9 tracked ones, with no failure event and no temperature series.
   - B02: the Figure 4 "weight loss %" values (22–133) are unit-inconsistent, so the report's "7% vs 19%" claim was **not verified**. B02's RSL sheet is model output and was excluded as circular.
   - The R4 learned residual / survival model is likely to be blocked, pending R4 numbers.
6. **T04 is excluded**: 26% exact duplicate rows, no timestamps or IDs, inconsistent labels.

## 4. Blockers (unresolved) and what would unblock them
| Blocker | Impact | Unblock (owner's choice; none needed to start R1) |
|---|---|---|
| CEDA API 401 (no key) | No mandi-level daily price/arrivals, so corridor-market-specific forecasts cannot be claimed | Owner registers a key and puts it in `.env` (never committed) |
| Mendeley download 403 (M02, V02, T02-v2) | No market panel alternative, no external smartphone tomato test, T02 unverifiable | Owner downloads in a browser into `L:\shelfzero_ml\data\raw\<ID>\`; hashes will be checked against the manifest |
| Dryad 401 (B03) | Minor; off-scope treatments | Optional |
| B01 image archive (1.39 GB) | Zenodo throttles/drops the connection. A bounded resumable background retry was running at the end of R0 (~30 MB done). | Re-run the resume command in `SESSION_CONTEXT.md` |
| No local/authorized farmer photos | Vision cannot be claimed valid for pilot farmers | Consented local photo collection (owner/FPO) |

## 5. Scientific limitations to carry forward
- Arrivals are **marketed supply**, not demand. A state aggregate cannot drive a specific-mandi dispatch choice without being labelled as a proxy.
- ERA5 weather is realised reanalysis and may be used only lagged. Archived forecasts exist only from 2022.
- Vision labels are visible maturity/decay classes from heterogeneous sources (curator's label mapping). They carry no food-safety or internal-quality information. Rotten has only 54–67 crops in val/test, so wide CIs are expected.
- Thermal events are few and come from one room. Alarm statistics will have wide uncertainty.

## 6. R1 readiness
- **R1 (market baselines): READY.** Data, frozen split, environment and crash definition are in place. Scope: Maharashtra aggregate, 3 crops, horizons 1–7 days.
- **R3 (tomato vision): READY** to start in parallel with R1 under the documented domain limits. External validity rests on the `srt` leave-source-out test until V02 or local photos exist.
- **R5 (thermal): READY** at case-study scale.
- **R4: CONDITIONAL. R6/R7: optional and deferred.**

## 7. Changes made in R0
- New: `docs/ml/*` (6 files), `ml_research/{scripts,datasets,splits,env,experiments}/*`, `.gitignore` additions (artefact/weight/partial-download patterns).
- **No application code was modified.** The deferred backlog is untouched. Three backlog items (D03, D06, D08) and part of D04 were confirmed by code inspection only.
- Outside Git: `L:\shelfzero_ml\` (measured: 845 MB raw, 988 MB extracted, 4.9 GB environments).

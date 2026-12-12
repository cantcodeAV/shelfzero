# ShelfZero ML — Dataset Audit (R0)

Audit date: 2026-12-11. Machine-readable manifest with SHA-256 of every local file: `ml_research/datasets/manifest.json` (spec: `manifest_spec.json`). Raw data lives outside Git under `$SHELFZERO_ML_ROOT/data/raw` (this workstation: `L:\shelfzero_ml`). Everything below was **measured locally** unless marked *(metadata only)*. Claims in the Antigravity report and the handoff were treated as hypotheses.

## Summary

| ID | Dataset | Status | One-line reason |
|---|---|---|---|
| M01 | CEDA Maharashtra **state-level** daily price + arrivals (T/O/P) | USABLE_WITH_SCOPE | 2019-01-01..2025-10-30, 98–99% calendar coverage, 0 dup dates. Aggregate only. |
| M01-mandi | CEDA mandi-level onion files (Lasalgaon, Pimpalgaon, Vashi, Gultekdi…) | **BLOCKED** | 11 rows each (1.5% coverage), arrivals empty; CEDA API = HTTP 401 without key. |
| M02 | Mendeley onion price/weather/event panel 2014–2024 | **BLOCKED** | Metadata verified; file download HTTP 403 (bot protection, not bypassed). |
| M03 | data.gov.in snapshots | CONDITIONAL | Point-in-time snapshots only; no key; not a training history. |
| M04 | Open-Meteo ERA5 daily, 4 corridor points, 2018-12..2025-10 | USABLE_WITH_SCOPE | Fetched keyless; 2,527 days, 0 missing. Reanalysis → lagged features only. |
| V01 | HF Unified Tomato Detection & Ripeness | USABLE_WITH_SCOPE | **Published splits leak**; re-split by group. Domain mostly greenhouse/lab. |
| V02 | Mendeley Egyptian tomato (external test) | **BLOCKED** | HTTP 403 on download. |
| V03 | Pune onion bulbs/leaves (Zenodo = Mendeley alias) | DEFERRED | Metadata audited; image zip deferred until tomato passes. |
| V04 | Diamant potato defects | DEFERRED | Description verified; files not listable/downloadable via API. |
| B01 | Hohenheim tomato shelf-life (lab + images) | CONDITIONAL | 52 destructive + 9 tracked tomatoes; no failure event; no T series in tables. |
| B02 | Agroscope/Empa tomato cooling blanket | CONDITIONAL | Usable raw replicate endpoints (Fig 6); Fig 4 units inconsistent; Fig 7 RSL is model output. |
| B03 | Dryad tomato coating shelf-life | **BLOCKED** | Dryad API download HTTP 401. Off-scope treatments anyway. |
| T01 | Hohenheim cold-room DHT22 | USABLE_WITH_SCOPE | Verified identical to Zenodo; 1 room, 9 days, 56 door events. |
| T02 | Jedermann apple cold room | CONDITIONAL | Repo zip re-compressed after packaging (pack MANIFEST lists the v2 hash); contents unverifiable; v2 download 403. |
| T03 | DHT22 heat-spike 3 h | USABLE_WITH_SCOPE (stress test only) | Hash matches Mendeley v4. |
| T04 | Fruit spoilage Good/Bad IoT | **EXCLUDED** | 26% exact duplicate rows, no timestamps/IDs, inconsistent labels. |
| S01, F01 | IndicVoices / Chronos-2 | DEFERRED | Optional R6/R7; verify at phase start. |

## M01 — CEDA market series

Measured (`ml_research/datasets/M01_audit.json`):

| Crop | Rows | Calendar coverage | Gaps >3 d (max) | Rows with price+qty | |Δlog price|>0.5 |
|---|---|---|---|---|---|
| Tomato | 2,478 | 99.3% | 1 (4 d) | 2,389 | 7 |
| Onion | 2,444 | 98.0% | 5 (15 d) | 2,351 | 4 |
| Potato | 2,467 | 98.9% | 2 (5 d) | 2,377 | 10 |

- Prices are INR/quintal and 83–96% are fractional → the series is an **average across reporting markets**, not one APMC. The set of reporting markets varies by day (unknown composition) → level shifts can come from composition, not supply. Arrivals are in tonnes.
- 2025 has ~300 rows (ends 2025-10-30).
- The 9 market-level onion CSVs (Lasalgaon etc.) hold **11 rows each** spanning 2 years. They are unusable for daily mandi forecasting. The pack's own coverage note says district queries timed out. The CEDA API now returns HTTP 401 without a key, and no key is configured in `.env`.
- **Implication for R1/R2:** the market model can only be trained and claimed at **Maharashtra state-aggregate** scope for all three crops. Pune Gultekdi/Mumbai Vashi/Lasalgaon-specific forecasts need either a CEDA key (owner registration) or M02 (manual download).
- Frozen split `ml_research/splits/M01_state_chrono_v1.json` (sha256 `ea3e4403…`): train_dev 2019–2023; val/calibration 2024-01-08..2024-06-30; untouched test 2024-07-08..2025-10-30. There is a 7-day origin embargo at each boundary. The crash event (≥15% drop within 7 days vs. last observed) and the missing-target rules were defined before any modelling.

## M04 — Weather

- The pack's ERA5 covers only 2024–2026 and does not overlap most of the 2019–2023 training period. Daily ERA5 for Nashik, Pune, Lasalgaon and Solapur (2018-12-01..2025-10-31) was fetched keyless from `archive-api.open-meteo.com`.
- ERA5 is **realised reanalysis**, not what a farmer could know at the forecast origin. Only lagged weather can be a feature. Archived forecasts (Open-Meteo historical-forecast API) exist only from 2022, so a forecast-vintage feature cannot cover the training years.
- The weather points are corridor proxies for a **state-level** price aggregate. Expect a weak signal, and ablate it in R1.

## V01 — Unified tomato ripeness (primary vision candidate)

Pinned to HF revision `95fdcbfb…`; LFS SHA-256 verified. The zips contain no unsafe paths. Uncompressed size is about 0.8 GB.

Counts match the card: 8,497 detection images (74,486 boxes) and 60,123 160×160 crops (50,776/8,579/768).

**Critical findings (the card's "leakage-free" claim does not hold at group level):**
1. **Augmented copies cross splits.** Roboflow export names (`<stem>.rf.<hash>`) identify 3,746 original photos. 464 of them have copies in more than one of train/valid/test. Visual inspection confirmed that these are rotation/flip/cutout augmentations of the same photo, and test images themselves contain cutout augmentations.
2. **The official crop test set comes from one source only.** All 768 test crops are from `def`, a dark lab sorting chamber with small, distant fruit. In-domain rotten test crops are few.
3. **Domains** (verified by contact sheets):
   - `pap`: on-vine greenhouse, most images.
   - `def`: lab chamber.
   - `cls`: studio white background.
   - `cnv`: conveyor video frames.
   - `srt`: post-harvest tabletop, the closest to a farmer's phone photo.
   - `sx`: mixed.
   No source is an Indian farmer smartphone image.
4. Label mapping across sources is the curator's (e.g. `Fresh → ripe`) and was not re-verified per source. The `rotten` class is a visible-decay label only and not a safety label.
5. Exact MD5 duplicate files: 101 (det) and 961 (crops). None of them cross splits.

**Our split `V01_grouped_v2`** (sha256 `6feaf2de96c08c8d343cb5ed395e1177079f27d720a65f820a291310f9919f47`, reproducible bit-for-bit by `ml_research/scripts/make_splits_v01.py`):
- The group key is source::original stem. Groups are merged by union-find across exact-MD5 duplicates and detection images with dHash Hamming ≤2. Crops inherit their parent group.
- The README holdout images are forced into the test set. The **whole `srt` source is held out** as `test_out_of_source`. Offline-augmented crops are removed outside train.
- Result: 0 groups and 0 MD5s cross splits. Residual detection near-duplicates against train: **0**. Residual crop near-duplicates (h≤2) are about 2.3–2.6% of val/test (small single-fruit crops; accepted and reported).
- Crop counts:

| Split | raw | half_ripe | ripe | rotten |
|---|---|---|---|---|
| train | 21,259 | 9,853 | 9,472 | 3,825 |
| val | 4,436 | 1,616 | 1,781 | **67** |
| test_in_domain | 3,589 | 1,308 | 1,498 | **54** |
| test_out_of_source (srt) | 199 | — | 165 | 212 |

- The rotten class is thin in val/test (few groups), and srt has no half_ripe label. Rotten metrics therefore need group-bootstrap CIs, and srt can only test 3 classes.

**Suitability:** adequate for a *tomato maturity* classifier with honest grouped evaluation. It is **not** evidence of performance on Indian farmer phone photos. V02 (blocked) or local authorized photos are still needed for that claim.

## V02 / V03 / V04
- V02: Mendeley metadata verified (CC BY 4.0, `Dataset.rar` 163.98 MB, sha256 `0b1bea7b…`). Scripted download returns HTTP 403. **Owner action: manual browser download to `data/raw/V02/`**, after which the hash will be verified.
- V03: `All Metadata.xlsx` audited. 16,300 images from a single phone model. Bulbs: 12,260 (8,220 healthy / 4,040 unhealthy). Leaves: 4,040. Variety is red/white. Zenodo 20254934 and Mendeley 42bcyncfhy v2 share title and creators, and their zip sizes differ by 0.1 MB, so they are treated as aliases. Health is binary, with no defect taxonomy. Image zip deferred.
- V04: description verified (Dhaka markets; ROI 2,386 + defect 1,724 images; pre-split). Files are not reachable via the public API.

## B01 — Hohenheim tomato shelf-life
- `Dataframe_ML_complete.csv`: 52 tomatoes, each measured once (destructive or random sampling). There are 3 scenarios (Tc cooled, Trt room, Trtd room+damaged) × days {3,5,7,10,12,14} × about 3 tomatoes.
- `Dataframe_continous.csv`: 9 tomatoes (3 per scenario) tracked over 10 days.
- Endpoints: weight (g), L*a*b* colour, and 12 MQ gas ratios. The gas sensors are not deployable on farms, so they are excluded from deployable models.
- Mean weight loss at day 14 (tracked fruit): Tc 6.95%, Trt 16.4%.
- Gaps: no temperature/RH time series in the tables (scenario labels only), no saleability/failure event, and Sample IDs restart per scenario.
- **Implication:** at most a small physics-vs-observed weight-loss comparison. There are not enough independent units for a learned residual or survival model.
- The image archive (1.39 GB) download kept being dropped by Zenodo. Bounded resumable retries ran during R0 (status in SESSION_CONTEXT).

## B02 — Agroscope/Empa cooling blanket (Uganda)
- Contains continuous ambient/crate/blanket T/RH and core temperatures, plus replicate endpoints by maturity (green/breaker/red) × treatment (control/blanket).
- Figure 4 "Weight loss %" values range from 22 to 133. That is physically inconsistent with percent fruit mass loss, so it is **excluded** until the units are clarified. The report's "7% vs 19%" claim was therefore **not verified**.
- Figure 7 `RSL_data`/`FQI` are **model outputs** and excluded as labels (circular).
- Figure 6 has raw per-repetition weight/firmness/colour/brix by day (893-row sheet), which is the candidate endpoint for R4. The independent units are crates/repetitions, not fruit.

## T01 — Hohenheim cold room (primary thermal)
- Zenodo MD5-verified. The repo `Preprocessed.zip` is **content-identical** (all 9 CRCs match; only recompressed). `experiment_actions.csv`, `overview.csv` and the `.ino` file are byte-identical.
- Timestamps are `DD.MM.YYYY` + `HH:MM:SS`. A naive month-first parse silently produces Feb–Nov 2024; the correct span is **2024-09-02 09:35 → 2024-09-11 11:25**.
- Cadence is 5 s. There are no duplicate or non-monotonic timestamps. Sensor 01 has one 1.3 h gap.
- Sensors 03/05/09 start late (Sep 6 / Sep 9).
- All 9 sensors are in **one room** and are correlated, so they are not independent experiments.
- Events: 56 door openings (60–1,800 s, median 900 s), 9 product in/out cycles, all over 8 working days.
- **Implication:** thermal evaluation is case-study scale. It must be split by day/event block, not by sensor, and alarm statistics will have wide uncertainty.

## T02 / T03 / T04
- T02: repo zip (10.31 MB, 101 files, sha256 `ce570bf4…`) ≠ Mendeley v2 published file (16.38 MB, `06f2a85c…`). The pack's own `MANIFEST.json` lists the v2 size/hash, so the zip was **re-compressed after packaging**. The same happened to T01, but T01's contents were proven identical; T02's cannot be checked without the original (v2 download 403). Use only as an apple-room domain-shift case study.
- **Pack integrity overall:** 102/104 files match the pack `MANIFEST.json` (CRLF-normalised). The 2 mismatches are the re-compressed zips (T01 `Preprocessed.zip`, T02). Git blob = working tree = supplied snapshot for both, so Git did not corrupt them.
- T03: SHA-256 matches the Mendeley v4 published hash. 5,400 rows @2 s, one sensor, 3 h. Stress test only.
- T04: SHA-256 matches Mendeley v1. **Excluded**: 2,880/10,995 exact duplicate rows, no time/ID, label case inconsistency, mixed fruits, weak Good/Bad label.

## Licences and redistribution
- Everything acquired is CC BY 4.0 except B03 (CC0) and CEDA (CEDA-AMD terms; attribution required, redistribution not verified).
- Attribution must accompany any model card. Third-party corpora are **not** committed to Git or redistributed.
- V01 component licences are as stated by the curator and were not individually re-verified. Pretrained Ultralytics YOLO weights mentioned on the card are AGPL-3.0 and were **not** downloaded.

## Privacy
No personal data was acquired. V03/T01 contain no people. No owner photos or voice were used.

## Addendum 2026-12-12 — previously blocked datasets acquired
These files were downloaded through Mendeley's official public API, which publishes per-file download links. The sha256 of each file matched the published value. Provenance is in `<file>.provenance.json` next to each file. They are **not audited yet**: run the audit before any use.

| id | file | size | licence | path |
|---|---|---|---|---|
| M02 | preprocessed_onion_2014_2024_prices_weather_events.parquet (the CSV twin was skipped) | 113 MB | CC BY 4.0 | raw/M02 |
| V02 | Dataset.rar (tomato fruits, binary + multiclass) | 164 MB | CC BY 4.0 | raw/V02 |
| T02 | TTH_ColdRoom_June19.zip (v2) | 16 MB | CC BY 4.0 | raw/T02 |

- **B03 (Dryad):** still blocked. The Dryad API reports the version as `submitted`, meaning not publicly released, and the download returns HTTP 401. It needs a manual browser download, or it is not yet public.
- **S01 (IndicVoices):** gated on Hugging Face. It needs the owner's accepted terms and an `HF_TOKEN`.

### B03 — acquired 2026-12-12 (manual browser download by the owner from Dryad)
- **Files:** 8 xlsx files in `raw/B03`, with `SHA256SUMS`: AA, Decay, Marketability, pH, Shelflife, TA, TSS, WL.
- **Licence:** CC0 (Dryad).
- **Design:** 48 rows = 16 treatments (neem-leaf-extract dip NLED × beeswax coating BWC) × 3 replicates. Quality traits are measured every 4 days. `Shelflife` gives an end-of-life day for each unit.
- **Importance for R4:** this is the first dataset with **observed end-of-life per unit**, which B01 and B02 lacked.
- **Caveats:**
  - Values of `0.0` after a unit's end are **"discarded" sentinels, not measurements**. They must be set to missing.
  - There is a single storage condition and no T/RH series, so the data cannot calibrate Q10 temperature dependence.
  - Treatments are coatings, which the app does not model.
  - Not yet audited.

### S01 — IndicVoices (gated), acquiring 2026-12-12
- **Access:** the owner accepted the terms and supplied `HF_TOKEN` in the git-ignored `.env`.
- **Subset:** `ml_research/scripts/acquire_indicvoices.py` downloads, for Marathi and Hindi, the full `valid` split plus the first 6 train shards, about 7 GB, verified against LFS sha256.
- **Full size:** Marathi 72 shards (~37 GB), Hindi 82 shards (~52 GB). Increase the shard count with the script's first argument.
- **Licence:** check the dataset card before any redistribution.

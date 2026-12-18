# SHELFZERO P6.7 — WAVE 2 IMPLEMENTATION REPORT (WAVE 2A & WAVE 2B)

**Date:** 2026-12-18  
**Branch:** `shelfzero/platform-upgrade`  
**Scope Executed:** **WAVE 2A** (`SZ-02`, `SZ-03`, `SZ-04`, `SZ-10`, `SZ-13`) and **WAVE 2B** (`SZ-05`, `SZ-06`, `SZ-09`, `SZ-11`)  
**Preservation Verified:** All Wave 1 changes, `P6_7_WAVE1_IMPLEMENTATION_REPORT.md`, all six `P6_6_*.md` audit reports, `SHELFZERO_PROJECT_HANDOVER.md`, demo credentials, and main databases (`shelfzero.db`, `shelfzero_demo.db`, `shelfzero_pre_p2_backup.db`) remain intact and untouched. No commits, pushes, merges, deployments, or ML training runs were performed.

---

## Executive Task Scorecard

| Wave | Finding ID | Area | Classification | Key Verification Outcome |
|---|---|---|---|---|
| **2A** | **`SZ-02`** | Storage Recommendation Ranking | **PASS** | Separated `BEST_NEAREST`, `BEST_OVERALL`, `NEAREST_COMPATIBLE`, and `NEAREST_INELIGIBLE` tags with lot coordinate routing & capacity/crop-safety explanations; stopped promoting `options[0]` when no facility fits safely. |
| **2A** | **`SZ-03`** | Market Data Freshness & Caches | **PASS** | Fixed `/api/real-data/refresh` to call `invalidate_market_caches()` (including `get_mandi_intelligence.cache_clear()` and `_load_market_outlook.cache_clear()`); surfaced dynamic `arrival_date`, `is_stale`, `freshness_status`, and warning pills on Public Home, Farmer Decisions, and MarketRiskCard. |
| **2A** | **`SZ-04`** | Harvest Wizard State Consistency | **PASS** | Added `resetHarvestWizard()` on fresh open & post-save, preserved selections across Steps 1–4, added `harvest_date` UI + backend validation (400 on future/bad format), synced Grade & Harvest Date into Step 4 summary, added `saveInFlightRef` duplicate-submit guard, and blocked silent old-crop reuse when voice transcript lacks a crop keyword. |
| **2A** | **`SZ-10`** | Collective Compatibility & Atomic Rollback | **PASS** | Enforced single-crop homogeneity, Grade C processing separation from fresh Grade A/B lots, lot destination alignment, buyer demand crop/destination/minimum-`GRADE_RANK` validation, RSL/safety checks, fresh convert-time capacity validation, and full compensating rollback on partial failures (`consignments`, `reservations`, `transport_trips`, `buyer_orders`, lot state). |
| **2A** | **`SZ-13`** | Quality Passport Accuracy & Public Verify | **PASS** | Stopped fabricating `"Nashik Corridor"` and unlabeled default cultivar names when unrecorded; labeled category cultivar guides separately; fixed `chainValid` null/pending initialization in `QrPassportPage`; rendered full `inspections`, `storage_events`, `transport_events`, `buyer_delivery_status`, and empty-timeline states in `PublicVerifyPage`. |
| **2B** | **`SZ-05`** | Weather Error Handling & Concurrency | **PASS** | Added `SkeletonCard` loading states, dedicated failure state with Retry button (never displaying `"No severe weather hazards detected"` when request fails), failed-refresh cached-data warning, offline snapshot stale disclosure, and 6-worker parallel TTL-cached Open-Meteo fetching. |
| **2B** | **`SZ-06`** | Transport Booking Modal Feedback | **PASS** | Added `closeDisabled` lock to `Modal.tsx` (blocking backdrop/Esc dismiss during submit), rendered inline errors inside `Confirm Shared Transport Booking`, added `bookInFlightRef` double-submit lock, disabled Cancel while busy, isolated open modal from background `tickCount` refreshes, and surfaced persisted `booking_id` & `status` on success. |
| **2B** | **`SZ-09`** | Corridor Map Rendering | **PASS** | Added `MapViewportController` (`invalidateSize` + `fitBounds` with `[44, 44]` padding + `"Fit All Pins"` button), coordinate overlap jitter (`jitterCoordinate`), standalone unmounted `lot` markers with inspect popups, and OSM `tileerror` offline fallback overlay. |
| **2B** | **`SZ-11`** | Environmental Telemetry History | **PASS** | Connected `iot_readings` SQLite queries (`ws.list_iot_readings`, `GET /api/storage/chambers/{id}/health` & `/history`); removed fabricated `'Now'` chart fallback in `LotIntelligencePage`; added Current Condition + History chart gating (`>= 2` persisted readings) with explicit `PHYSICAL_SENSOR` / `SIMULATED_BASELINE` / `MANUAL_ENTRY` / `HISTORICAL_REPLAY` labels and unavailable explanations on `StorageDetailsPage` & `LotIntelligencePage`. |

---

## Wave 2A — Data and Business Correctness

### `SZ-02` — Storage Recommendation Ranking
- **Root Cause:** `state.py:get_storage_options` hardcoded `(20.1670, 73.9810)` instead of resolving lot coordinates when `lot_id` is passed; `StorageOptionView` exposed only `recommended: bool`; `farmerTranslations.ts` labelled the recommended card `"Best Nearest Storage"` regardless of distance; and `FarmerStorageView.tsx` fell back to `options[0]` when `recommended === false` across all options.
- **Files Modified:**
  - `backend/models.py`: Added `is_nearest_facility`, `is_nearest_compatible`, `recommendation_tag`, and `recommendation_reason` to `StorageOptionView`.
  - `backend/state.py`: Added `lot_id: Optional[str] = None` to `get_storage_options`, used `lot.location` when available, computed `min_dist_all` & `min_dist_compat`, emitted honest reasons on capacity shortfall vs crop incompatibility, and tagged `BEST_NEAREST`, `BEST_OVERALL`, `NEAREST_COMPATIBLE`, and `NEAREST_INELIGIBLE`.
  - `backend/main.py`: Added optional `lot_id` query parameter to `GET /api/storage/options`.
  - `frontend/src/types/shelfzero.ts`, `frontend/src/services/api.ts`, `frontend/src/utils/farmerTranslations.ts`, `frontend/src/components/farmer/FarmerStorageView.tsx`: Passed `selectedBatch.lot_id`, updated EN/MR/HI labels to `"Recommended Storage Match"` / `"Best Overall Match"` vs `"Best Match · Nearest Compatible Facility"`, added `"Nearest Compatible"` & `"Nearest Facility (Ineligible)"` badges, and removed the `options[0]` fallback when no chamber fits safely.
- **API & Database Changes:** Additive optional query param `lot_id` and additive response fields on `StorageOptionView`. Zero DB schema changes.
- **Regression Tests:** `test_wave2a_sz02_storage_recommendation_ranking` (`backend/tests/test_p6_7_wave2_regression.py`).

### `SZ-03` — Market Data Freshness & Caches
- **Root Cause:** `POST /api/real-data/refresh` cleared `train_and_forecast_crop` and `data_loader` caches, leaving `@lru_cache(maxsize=4)` on `get_mandi_intelligence` stale; `price_forecaster.py` hardcoded `"LIVE_API_FETCHED_2026_12_10"` in multiple fields; and `PublicHomePage`, `FarmerSellBuyView`, and `MarketRiskCard` omitted `arrival_date` / `STALE_SNAPSHOT` indicators.
- **Files Modified:**
  - `backend/engines/price_forecaster.py`: Added `_compute_date_freshness` (>2 days = `STALE_SNAPSHOT`), `invalidate_market_caches()`, dynamic `live.get("provenance")` and `fetched_at` propagation, per-market `is_stale`/`age_days`, and top-level `data_freshness` metadata.
  - `backend/engines/ml_inference.py`: Added `latest_as_of`, `is_stale`, and `freshness_status` to `get_market_outlook()`.
  - `backend/main.py`: Updated `/api/real-data/refresh` to invoke `invalidate_market_caches()` and return `cache_invalidated`.
  - `frontend/src/pages/PublicHomePage.tsx`, `frontend/src/components/farmer/FarmerSellBuyView.tsx`, `frontend/src/components/ml/MarketRiskCard.tsx`, `frontend/src/types/shelfzero.ts`: Displayed `arrival_date` & explicit stale-snapshot badges across ticker, corridor rate table, mandi quote cards, and CQR forecast card.
- **Regression Tests:** `test_wave2a_sz03_market_freshness_and_cache_invalidation`.

### `SZ-04` — Harvest Wizard State Consistency
- **Root Cause:** Opening or completing the wizard in `FarmerHomePage.tsx` left prior `crop`, `unitCount`, `grade`, `storageTier`, and `destinationId` state dirty; `queueVoiceConfirmation` / `confirmPendingVoice` silently carried over stale `crop` and jumped to Step 4 when `slots.crop === null`; `harvest_date` was not exposed or validated; Step 4 summary omitted `grade` and `harvest_date`; and double-clicks were only guarded by React state `submitting` rather than an immediate ref lock.
- **Files Modified:**
  - `backend/models.py`, `backend/state.py`, `backend/main.py`: Added optional validated `harvest_date` (`YYYY-MM-DD`, non-future) on `LotCreateRequest`, returning HTTP 400 cleanly on `ValueError`.
  - `frontend/src/types/shelfzero.ts`: Added `harvest_date?: string` on `LotCreateRequest`.
  - `frontend/src/pages/FarmerHomePage.tsx`: Added `resetHarvestWizard()`, `harvestDate` input + Step 1–4 client validation, `saveInFlightRef`, Step 4 summary alignment (`grade`, `harvest_date`, `village`), and manual crop selection enforcement on Step 1 when `slots.crop` is unrecognized by voice parsing.
  - `frontend/src/components/farmer/FarmerSellBuyView.tsx`: Guarded `myBatches` sync `useEffect` so valid crop/batch state isn't unexpectedly mutated during background updates.
- **Regression Tests:** `test_wave2a_sz04_harvest_date_validation` + Playwright Step 1–4 & reset check (`p6_7_wave2_wizard_step4_1440.png`).

### `SZ-10` — Collective Compatibility & Atomic Rollback
- **Root Cause:** `create_collective_proposal` validated only same crop and positive available quantity, omitting grade tier separation, destination alignment, buyer demand crop/grade/destination matching, safety/RSL checks, and vehicle capacity checks; `convert_collective_to_consignment` reused stale route plans without fresh member/capacity validation and had no rollback if `assign_transport_trip` or `create_order_for_consignment` failed mid-conversion. Additionally, rollback verification uncovered that `inv.transition_reservation(..., new_status="CANCELLED")` on a `consignment` kept `inventory_status="ALLOCATED"` even after `allocated_qty_q` restored to `0`.
- **Files Modified:**
  - `backend/workflow_service.py`: Added `_validate_collective_compatibility`, enforced full checks on `create_collective_proposal` and `convert_collective_to_consignment`, added rollback of `reservations` + `consignments` inside `create_consignment_from_lots` on inner failure, and wrapped `convert_collective_to_consignment` in full compensating rollback (`order` cancelled, `trip` cancelled + `transport_trip` reservations cancelled, `consignment` cancelled + `consignment` reservations cancelled, `lot.status` & `lot.destination_id` restored).
  - `backend/inventory_service.py`: Updated `transition_reservation` cancellation path for `consignment` so `inventory_status` resets cleanly to `RESERVED` or `HARVESTED` when `allocated_qty_q`, `dispatched_qty_q`, and `sold_qty_q` are zero.
  - `backend/engines/collective_engine.py`: Tightened `discover_collective_candidates` (no fallback to `lot.quantity_q` when inventory record is absent; filter expired RSL) and validated destination match during OR-Tools pooling.
  - `frontend/src/pages/CollectivesPage.tsx`: Displayed lot `destination_id` and unrecorded village placeholder cleanly, and auto-aligned `destId` when selecting an open buyer demand.
- **Unresolved Business-Rule Decision Documented:** Grade C (processing/salvage tier) is blocked from pooling with fresh-market Grade A/B lots, and buyer-demand-linked collectives strictly enforce `GRADE_RANK[lot.grade] >= GRADE_RANK[dem.grade]`. For open collectives with *no* buyer demand attached, pooling adjacent fresh grades (`Grade A + Grade B` → `"Mixed"` consignment matching existing `create_consignment_from_lots` behaviour) remains permitted; confirmation is requested on whether open pools should also restrict A+B mixing.
- **Regression Tests:** `test_wave2a_sz10_collective_compatibility_and_atomic_rollback` (grade mismatch 409, destination mismatch 409, buyer demand grade mismatch 409, simulated trip failure rollback leaving 0 leaked reservations/consignments & valid inventory invariants).

### `SZ-13` — Quality Passport Accuracy & Public Verify
- **Root Cause:** `workflow_service.py:build_enriched_passport_view` fabricated `"Nashik Corridor"` (or `"Nashik District"`) when `lot.village` was blank and reported `DEFAULT_VARIETY_BY_CROP[crop]` directly as `variety`; `QrPassportPage.tsx` initialized `chainValid` to `true` before passport data loaded; `PublicVerifyPage.tsx` omitted `inspections`, `storage_events`, `transport_events`, `buyer_delivery_status`, and empty-timeline states.
- **Files Modified:**
  - `backend/workflow_service.py`: Returned `village: "Not recorded"` (`village_recorded: false`) when blank, `"Redacted (Private by farmer preference)"` when public consent is off, `variety: "Not recorded"` (`variety_recorded: false`) with separate `category_reference_variety`, and explicit `observation_mode` + `telemetry_source` in `observations`.
  - `frontend/src/types/shelfzero.ts`, `frontend/src/pages/QrPassportPage.tsx`, `frontend/src/pages/PublicVerifyPage.tsx`: Showed `"Verification pending..."` when `chainValid === null`, explicitly labeled unverified/category-guide variety, and rendered `Quality Inspections`, `Storage, Transport & Delivery`, and `Structured Provenance & Custody Events` with empty states.
- **Regression Tests:** `test_wave2a_sz13_quality_passport_non_fabrication` + isolated `WF7` + Playwright `/public/verify/LOT-DEMO-101`.

---

## Wave 2B — Operational Reliability

### `SZ-05` — Weather Error Handling & Concurrency
- **Root Cause:** `WeatherIntelligencePage.tsx` showed no skeleton cards during initial load and fell through to render `EmptyState("No severe weather hazards detected")` even when `getWeatherIntelligence()` threw an error (`data === null`); `weather_service.py` used permanent `@lru_cache(maxsize=1)` with sequential synchronous Open-Meteo HTTP calls.
- **Files Modified:**
  - `backend/engines/weather_service.py`: Replaced permanent `@lru_cache(maxsize=1)` on `get_corridor_weather_summary` with 900s TTL cache (`force_refresh` supported) and 6-worker `ThreadPoolExecutor` concurrent hub fetching.
  - `backend/engines/weather_intelligence.py`: Parallelized `build_hub_weather_intelligence` across the 6 corridor hubs via `ThreadPoolExecutor`.
  - `frontend/src/pages/WeatherIntelligencePage.tsx`: Added `SkeletonCard` loading state, dedicated Error-with-Retry view when `!loading && !data && error` (preventing false `"No severe weather hazards detected"` rendering), failed-refresh warning when cached data exists, and explicit `OFFLINE_PACK_SNAPSHOT (STALE FALLBACK)` disclosure.
- **Regression Tests:** `test_wave2b_sz05_weather_intelligence_provenance_and_parallel_summary` + Playwright intercepted 500 error capture (`p6_7_wave2_weather_err_1440.png`).

### `SZ-06` — Transport Booking Modal Feedback
- **Root Cause:** `FarmerTransportView.tsx` wrote errors only to the page-level banner occluded by the open modal backdrop, allowed Escape/backdrop/Cancel closing while requests were in-flight, lacked a synchronous ref guard against rapid double clicks, and let background `tickCount` refreshes run while the confirm dialog was open.
- **Files Modified:**
  - `frontend/src/components/ui/Modal.tsx`: Added `closeDisabled?: boolean` to `Modal` and `Drawer` to block backdrop clicks and Escape key while submitting.
  - `frontend/src/components/farmer/FarmerTransportView.tsx`: Added `modalError` displayed prominently inside the confirm modal, `bookInFlightRef`, disabled Cancel/Close while `bookingBusy !== null`, suppressed background `tickCount` refetch while `confirmTrip` is open, and displayed persisted `booking_id` & `status` on success.
- **Regression Tests:** `test_wave2b_sz06_transport_booking_persistence_and_error_guards` + Playwright intercepted 409 modal capture (`p6_7_wave2_transport_modal_err_1440.png`).

### `SZ-09` — Corridor Map Rendering
- **Root Cause:** `AgriRadarMap.tsx` fixed `center={[19.52, 73.72]} zoom={8}` without `fitBounds` or `invalidateSize()`, clipping southern `Pune Gultekdi APMC`; omitted standalone lots not attached to trucks; stacked markers sharing exact coordinates; and provided no fallback when OSM tiles fail.
- **Files Modified:**
  - `frontend/src/components/map/AgriRadarMap.tsx`: Added `MapViewportController` (`map.invalidateSize()` + bounded `fitBounds` across all plotted hubs, markets, buyers, trucks, and standalone lots + manual `"Fit All Pins"` button), radial overlap jitter (`jitterCoordinate`), color-coded standalone `lot` markers with popups, and `TileLayer` `tileerror` offline fallback notice.
- **Verification:** Playwright verification on Buyer `/twin` (`markerCount: 16`, `fitBtnVisible: true`, `p6_7_wave2_twin_map_1440.png`).

### `SZ-11` — Environmental Telemetry History
- **Root Cause:** `GET /api/storage/chambers/{id}/health` never read `iot_readings`, `StorageDetailsPage` had no telemetry history panel, and `LotIntelligencePage` fabricated a 1-point synthetic `[{ step: 'Now', ... }]` Recharts line chart whenever `telemetry_history` was empty.
- **Files Modified:**
  - `backend/workflow_store.py`: Added `list_iot_readings` and `get_latest_iot_for_chamber`.
  - `backend/main.py`: Updated `GET /api/storage/chambers/{chamber_id}/health` and added `GET /api/storage/chambers/{chamber_id}/history` exposing real `iot_readings`, `reading_mode`, `has_historical_series` (`>= 2`), and `history_unavailable_reason`.
  - `backend/engines/lot_intelligence.py`: Merged persisted `iot_readings` alongside in-memory ticks with explicit `source` / `is_live` labels, exposing `has_historical_series` and `condition_origin` without inventing points.
  - `frontend/src/types/shelfzero.ts`, `frontend/src/services/api.ts`, `frontend/src/pages/provider/StorageDetailsPage.tsx`, `frontend/src/pages/LotIntelligencePage.tsx`: Added per-chamber telemetry panel + chart gating (`>= 2` persisted readings) in `StorageDetailsPage`; removed synthetic `'Now'` fallback chart in `LotIntelligencePage`, showing Current Conditions + honest unavailable history panel when `< 2` readings exist.
- **Regression Tests:** `test_wave2b_sz11_telemetry_history_and_provenance` + Playwright captures (`p6_7_wave2_storage_details_1440.png`, `p6_7_wave2_lot_intel_1440.png`).

---

## Full Verification Evidence

| Check | Command | Outcome |
|---|---|---|
| **Full Backend Test Suite** | `cd backend; .\.venv\Scripts\python.exe -m pytest -q` | **PASSED — `100 passed, 3 warnings in 85.62s`** (includes 8 new Wave 2 tests in `backend/tests/test_p6_7_wave2_regression.py` across isolated DBs) |
| **Frontend TypeScript Check** | `cd frontend; npx tsc --noEmit` | **PASSED — Exit code `0`** |
| **Frontend Production Build** | `cd frontend; npm run build` (`tsc -b && vite build`) | **PASSED — `567 modules transformed`, built in `4.48s`** |
| **Cross-Role 8-Workflow Suite** | `cd backend; .\.venv\Scripts\python.exe .../scratch/p6_6_isolated_workflows.py` | **PASSED — `WF1` through `WF8` ALL PASS (`WF_EXIT=0`)** including `WF7` (`village=None, variety='Not recorded', valid=True`) |
| **Focused Playwright Verification (Isolated DB)** | `p6_7_wave2_verify.mjs` & `p6_7_wave2_sz02_sz06_check.mjs` | **PASSED — `PW_EXIT=0`, `CHECK_EXIT=0`**; visually inspected all 10 screenshots (`p6_7_wave2_*.png`) |

### Visual Evidence Artifacts (Artifacts Directory)
- `p6_7_wave2_public_1440.png` (`SZ-03` Public Home ticker stale snapshot timestamp)
- `p6_7_wave2_storage_1440.png` (`SZ-02` `BEST MATCH · NEAREST COMPATIBLE FACILITY` & `"Nearest Compatible"` badges)
- `p6_7_wave2_decisions_1440.png` (`SZ-03` `HISTORICAL ARCHIVE (30 OCT 2025)` & quote snapshot dates)
- `p6_7_wave2_wizard_step4_1440.png` (`SZ-04` Step 4 summary with `Grade A` & `Harvest: YYYY-MM-DD`)
- `p6_7_wave2_weather_err_1440.png` (`SZ-05` Failed API error state with Retry & no false hazard-free banner)
- `p6_7_wave2_transport_modal_err_1440.png` (`SZ-06` Inline 409 error inside Confirm Shared Transport Booking modal)
- `p6_7_wave2_twin_map_1440.png` (`SZ-09` Bounded corridor map showing Mumbai + Southern Pune + jittered markers + `"Fit All Pins"`)
- `p6_7_wave2_storage_details_1440.png` (`SZ-11` Chamber Current Condition `SIMULATED BASELINE` + honest unavailable time-series notice)
- `p6_7_wave2_lot_intel_1440.png` (`SZ-11` Lot Current Conditions + no fabricated 1-point chart)
- `p6_7_wave2_public_verify_1440.png` (`SZ-13` `Variety: Not recorded (Unverified)`, inspections & delivery panels)

---

## Remaining Risks & Next Scope Note
- **Remaining Risks:** Live external Open-Meteo and OGD (`data.gov.in`) network paths were exercised via TTL/mock/fallback paths in automated tests when offline or without live external keys; external API outages fall back gracefully to disclosed snapshots. OSM map tile failures were handled via `tileerror` listeners and offline overlay fallback.
- **Next Phases Deferred by Approval Gate:** Remaining audit items (`SZ-14` Operator Risk vs Incidents, `SZ-15` Analytics KPI Provenance, Design System unification, UI cleanup, and state durability) await explicit approval for Wave 3 / visual redesign.

**Wave 2 Complete — Stopped for review prior to Wave 3 / Unified Design System.**

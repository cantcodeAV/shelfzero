# SHELFZERO P6.6 — MASTER TECHNICAL & PRODUCT AUDIT

**Audit Date:** 2026-12-18  
**Repository:** `https://github.com/cantcodeAV/shelfzero`  
**Branch / Commit:** `shelfzero/platform-upgrade` @ `7447871` (clean working tree prior to P6.6 audit docs)  
**Scope:** Investigation-only technical, workflow, UI/design-system, and ML readiness audit prior to P6.7 implementation. No application code, schemas, databases, demo credentials, or `SHELFZERO_PROJECT_HANDOVER.md` were modified.

---

## 1. Executive Summary & Environment Baseline

- **Backend tests (`pytest -q`):** `87 passed, 3 warnings in 51.71s` (isolated via `conftest.py`).
- **Frontend typecheck (`npx tsc --noEmit`):** Exit code `0`.
- **Frontend production build (`npm run build`):** `tsc -b && vite build` passed in `3.15s` (`567 modules transformed`).
- **Frontend lint:** No `lint` script configured in [frontend/package.json](frontend/package.json).
- **15 Video-Review Hypotheses (`SZ-01..SZ-15`):**
  - **CONFIRMED (10):** `SZ-01`, `SZ-02`, `SZ-03`, `SZ-07`, `SZ-08`, `SZ-10`, `SZ-11`, `SZ-12`, `SZ-14`, `SZ-15`
  - **PARTIAL (4):** `SZ-04`, `SZ-06`, `SZ-09`, `SZ-13`
  - **PARTIAL / TRANSIENT ERROR PATH (1):** `SZ-05` (renders cleanly on live/happy-path test, but falls through to misleading "No hazards detected" state on API error)
- **Additional Critical Bugs Found During P6.6 Isolated Workflow Run:**
  - **WF1-SEC-01 (Critical):** `PATCH /api/buyer-orders/{order_id}` (`workflow_service.py:630-664`) allows a `buyer` to transition their own `OFFER_PENDING` order directly to `ACCEPTED` or `COMPLETED` (`HTTP 200`) without aggregator acceptance or trip delivery verification, and does not isolate aggregators by `con.aggregator_id`.
  - **WF1-ACCT-01 (High):** In our isolated test (`10q` `LOT-DEMO-401`, `6q` collection-request accepted & consigned -> delivered -> settled), remaining `available_qty_q` became `0.0q` (`sold_qty_q = 6.0q`), blocking subsequent storage booking of the unconsigned `4.0q`. Also, settlement deductions left `transport_fee_inr = 0.0` despite a linked delivered trip unless supplied manually.

---

## 2. Complete Route-to-Component Inventory (`App.tsx:152-203`)

| Route | Role(s) | React Component | Key Child Components | Backend Endpoints / State | Persistence |
|---|---|---|---|---|---|
| `/` | Public | `PublicHomePage` | Hero, Corridor Ticker strip, APMC snapshot table, 6-role showcase | `/api/mandi/intelligence`, `/api/geo/infrastructure`, `/api/auth/config` | Seeded JSON / CEDA + cached forecast |
| `/login` | Public | `LoginPage` | Email/password sign-in, register, 6-role 13-account Demo Explorer, `Continue as Demo` | `/api/auth/login`, `/api/auth/register`, `/api/auth/demo-accounts`, `/api/auth/demo-continue`, `/api/auth/demo-session` | `farmer_profiles`, `farmer_auth` (`shelfzero.db` / `shelfzero_demo.db`) |
| `/verify/:lotId`, `/public/verify/:lotId` | Public | `PublicVerifyPage` | QR code, provenance badge, custody timeline | `GET /api/public/verify/{lot_id}` | `traceability_blocks`, `workflow_events`, `passport_consents` |
| `/farmer` | Farmer, Operator | `FarmerHomePage` | 4-step harvest modal wizard, Crop story cards, AI advisor drawer, WhatsApp fallback, `TomatoPhotoCheck`, `MyActivity` | `GET /api/state`, `POST /api/lots`, `GET /api/ml/market/outlook`, `/api/ml/voice/*`, `/api/ml/vision/assess` | `farmer_batches`, `inventory_lots`, `whatsapp_messages` (in-memory) |
| `/decisions` | Farmer, Operator | `DecisionsPage` → `FarmerSellBuyView` | Crop/batch selector, `MarketRiskCard`, APMC/Buyer/Aggregator selector, Hold-vs-Sell comparison, Confirm modal | `/api/mandi/intelligence`, `/api/decisions/{lot_id}`, `POST /api/lots/{id}/confirm-plan`, `POST /api/listings` | `farmer_plans`, `listings`, `inventory_reservations` |
| `/storage` | Farmer, Agg, Buyer, Storage, Operator | `StoragePage` (`farmer` → `FarmerStorageView`; others → `StorageMonitor`) | Duration selector, Ranked storage cards, Confirm modal, `MyActivity` / chamber monitor | `GET /api/storage/options`, `POST /api/bookings/storage`, `GET /api/storage/chambers/{id}/health`, `POST /api/iot/telemetry` | `farmer_bookings`, `storage_bookings`, `inventory_reservations`, `iot_readings` |
| `/dispatch` | Farmer, Agg, Transport, Operator | `DispatchPage` (`farmer` → `FarmerTransportView`; others → OR-Tools pooling UI) | Shared/Solo toggle, Shared truck cards, `OR-Tools` pool planner, confirm modal | `GET /api/trips`, `POST /api/bookings/transport`, `POST /api/dispatch/pool`, `GET /api/logistics/routes` | `shared_trips`, `transport_bookings`, in-memory `latest_pooling` & `trucks` |
| `/passport` | Farmer, Buyer, Agg, Storage, Operator | `QrPassportPage` | Crop batch selector, 10-milestone journey, privacy consent toggles, QR share card, tamper/audit logs | `GET /api/lots/{id}/passport-full`, `PATCH /api/lots/{id}/passport-consent`, `GET /api/passport/{id}/audit` | `traceability_blocks`, `workflow_events`, `passport_consents`, `lot_inspections` |
| `/aggregator` | Aggregator, Operator | `AggregatorPage` | Collection request desk, lot consolidation into consignments, buyer order approval, settlement creation & payout | `/api/collection-requests`, `/api/consignments`, `/api/buyer-orders`, `/api/settlements` | `collection_requests`, `consignments`, `consignment_items`, `buyer_orders`, `settlements*` |
| `/aggregator/listings` | Aggregator, Operator | `AggregatorListingsPage` | Incoming farmer listings inbox (accept/reject/collect/sale) | `GET /api/aggregator/listings`, `/api/listings/{id}/{accept,reject,collect,sale}` | `listings` (System A) |
| `/aggregator/stock` | Aggregator, Operator | `AggregatorStockPage` | Consignment & stock inventory breakdown | `/api/inventory/lots`, `/api/consignments` | `inventory_lots`, `consignments` |
| `/buyer` | Buyer, Operator | `BuyerPortalPage` | Pooled consignments catalogue, bid modal, open buyer orders (accept/dispute receipt), buyer demands form | `/api/consignments`, `/api/consignments/{id}/buyer-orders`, `/api/buyer/demands`, `/api/buyer-orders/{id}` | `consignments`, `buyer_orders`, `buyer_demands`, `buyer_capacity_settings` |
| `/storage/bookings` | Storage, Operator | `StorageBookingsPage` | Storage booking approvals/receive/release + farmer legacy bookings | `/api/storage/bookings`, `GET /api/storage/hubs/{id}/bookings`, `PATCH /api/storage/bookings/{id}` | `storage_bookings`, `farmer_bookings` |
| `/storage/details` | Storage, Operator | `StorageDetailsPage` | Facility capacity allocation bar, chamber condition cards, accepted crop tariff settings | `GET /api/storage/hubs/{id}/settings`, `PUT /api/storage/hubs/{id}/settings`, `GET /api/storage/chambers/{id}/health` | `storage_crop_settings`, in-memory `hubs[*].chambers` |
| `/transporter/trips` | Transport, Operator | `TransporterTripsPage` | Vehicle fleet registration, transport request pool, trip creation & status progression (`PICKUP_STARTED`→`DELIVERED`) | `/api/transport/vehicles`, `/api/transport/requests`, `/api/transport/trips`, `/api/transport/owner-trips` | `transport_vehicles`, `transport_trips`, `shared_trips` |
| `/transporter/bookings` | Transport, Operator | `TransporterBookingsPage` | Incoming farmer transport space bookings | `GET /api/transport/bookings`, `PATCH /api/bookings/{id}/status` | `farmer_bookings` |
| `/operator` | Operator | `CommandCenter` | Map (`AgriRadarMap`), Priority alert ribbon, Action queue, Open incidents rail, Ledger KPI bar | `/api/operator/overview`, `/api/operator/incidents`, `POST /api/operator/incidents/{id}/actions` | `operator_incidents` + `state.py` |
| `/lot-intelligence` | All roles | `LotIntelligencePage` | Lot dossier selector, FEFO & Q10 breakdown, 1-point telemetry chart fallback, lot inspections | `/api/intelligence/lots/{lot_id}`, `GET/POST /api/lots/{id}/inspections` | `inventory_lots`, `lot_inspections`, in-memory `lot.telemetry_history` |
| `/market-matching` | All roles | `MarketMatchingPage` | Lot selector, Sell-Now vs Store comparison, matched buyer demands, rejected demand reasons | `/api/matching/lots/{lot_id}`, `POST /api/matching/lots/{id}/confirm-offer` | `buyer_demands`, `inventory_lots`, `inventory_reservations` |
| `/collectives` | Farmer, Agg, Transport, Operator | `CollectivesPage` | Compatible lot discovery, collective builder, consent buttons, OR-Tools plan & convert-to-consignment | `/api/collectives/discover`, `/api/collectives`, `/{id}/consent`, `/{id}/plan-transport`, `/{id}/convert-consignment` | `collectives`, `collective_members`, `consignments` |
| `/rescue` | Farmer, Agg, Buyer, Storage, Operator | `RescueNetworkPage` | 4-tier spoilage rescue queue, execute salvage/food-bank/compost dispatch, recovery tracker | `GET /api/rescue/surplus`, `POST /api/rescue/lots/{id}/execute`, `PATCH /api/rescue/operations/{id}` | `rescue_operations` |
| `/twin` | Agg, Buyer, Storage, Transport, Operator | `DigitalTwinPage` | `AgriRadarMap`, corridor filters, bottleneck alerts, supply-vs-demand table | `GET /api/digital-twin/snapshot` | Aggregate snapshot from `state_mgr`, `wf_store`, `inventory_service` |
| `/weather` | All roles | `WeatherIntelligencePage` | Corridor weather warnings & 6-hub Open-Meteo telemetry cards | `GET /api/weather/intelligence`, `GET /api/weather/warnings` | Live Open-Meteo / offline fallback JSON |
| `/analytics` | All roles | `OperationalAnalyticsPage` | Filter bar (`days`, `crop`, `location`), KPI summary cards, crop breakdown, drilldown | `GET /api/analytics/operations` | `inventory_lots`, `settlements`, `rescue_operations`, `transport_trips` |
| `/notifications` | All roles | `NotificationsGovernancePage` | Notifications center, channel prefs, audit logs, dispute tracker, consent registry | `/api/notifications*`, `/api/governance/{audit-logs,disputes,consents}` | `notifications`, `notification_preferences`, `audit_logs`, `dispute_records` |
| `/simulator` | Farmer, Agg, Operator | `SimulatorSandboxPage` | What-If scenario builder & Crisis sandbox | `POST /api/simulations/what-if`, `POST /api/simulations/crisis-sandbox` | Read-only non-mutating simulation |
| `/advisor` | All roles | `AiAdvisorPage` | Multilingual crop/decision Q&A assistant | `POST /api/advisor/query` | Rules + Q10/market services |

*(Legacy/compatibility routes also mounted in `App.tsx:167-202`: `/transport` → `<Navigate to="/dispatch" />`, `/farmer-lite` → `FarmerLitePage`, `/rescue-center`, `/activity` → `MyActivity`.)*

---

## 3. Detailed Findings for All 15 Video-Review Hypotheses (`SZ-01` – `SZ-15`)

### SZ-01 — Storage Billing Calculation
- **Status:** `CONFIRMED`
- **Severity:** `CRITICAL`
- **Observed Symptom:** Selecting `20q` at `₹70/week/quintal` for `2 days` bills `₹1,400` (`70 × 20`, full-week charge ignoring 2-day duration); switching from a `9q` tomato batch (`₹98/week × 9q = ₹882`) or holding `₹882` during batch switch mismatches quantity/duration.
- **Root Cause:**
  1. `backend/state.py:2539-2603` (`get_storage_options`): `total_batch_price = round(unit_price * quantity_q, 2)` never receives or multiplies by `duration_days`.
  2. `backend/main.py:2335-2342` (`/api/storage/options`) and `FarmerStorageView.tsx:71-74` do not pass `duration_days` when fetching options.
  3. `FarmerStorageView.tsx:63-86` does not clear stale `options` while loading a newly selected batch, flashing previous `total_batch_price` (`₹882`) alongside new batch metadata until resolved.
  4. `state.py:2493` (`update_hub_settings`) overwrites submitted `price_unit` (`"week" if tomato else "month"`), diverging from `workflow_service.py:849-850` (flat daily tier tariffs `₹0–₹36/q/day`) used by `StoragePage.tsx`.
- **Affected Files & Symbols:** `backend/state.py` (`get_storage_options`, `update_hub_settings`), `backend/main.py` (`list_storage_options_api`), `backend/workflow_service.py` (`request_storage_booking`), `frontend/src/components/farmer/FarmerStorageView.tsx`, `frontend/src/pages/provider/StorageDetailsPage.tsx`.
- **Reproduction:** Open `/storage` as farmer -> select a `20q` onion batch + `2 days` -> `Total for batch` shows `₹1,400` (`70 × 20`). Select `LOT-DEMO-102` (`9q` tomato) -> Sinnar Solar shows `₹882` (`98 × 9`).
- **Expected Behaviour:** Compute exact prorated or documented minimum-block cost `unit_price / unit_days * duration_days * quantity_q` consistently across options, preview modal, and confirmed booking invoice, and clear stale options on batch switch.
- **Recommended Fix:** Pass `duration_days` to `/api/storage/options`, prorate cost server-side using canonical rate contract, show explicit rate breakdown (`₹/q/day × q × days`), and reset `options` while fetching.

### SZ-02 — Storage Recommendation Ranking
- **Status:** `CONFIRMED`
- **Severity:** `HIGH`
- **Observed Symptom:** A facility `43.0 km` away (`Sinnar Cold Chain`) was promoted under the header `"BEST NEAREST STORAGE"` while a chamber `1.5 km` away (`Pimpalgaon`) appeared below under "Other Storage Options" (when local chambers were full or thermally incompatible).
- **Root Cause:**
  1. `backend/state.py:2547-2554` hardcodes farm coordinates `(20.1670, 73.9810)` rather than the lot/farmer coordinates.
  2. `state.py:2565-2571, 2598-2602` sorts by `(-fit_score, distance_km)` where compatibility (`+40` vs `-80`) and capacity (`+100` vs `+20`) outweigh `-dist_km * 0.8`.
  3. `FarmerStorageView.tsx:212` (`farmerTranslations.ts:501`) hardcodes `"BEST NEAREST STORAGE"` for whichever option wins `recommended`, regardless of actual distance.
- **Affected Files & Symbols:** `backend/state.py` (`get_storage_options`), `frontend/src/components/farmer/FarmerStorageView.tsx`, `frontend/src/utils/farmerTranslations.ts`.
- **Expected Behaviour:** Use lot coordinates when available; separate badges truthfully into **"Best Match (Safe & Available)"** vs **"Nearest Facility"** (and surface why closer facilities were disqualified, e.g. `"Too cold for Tomato"` or `"Insufficient space"`).
- **Recommended Fix:** Pass `lot_id` / lot coordinates to `/api/storage/options`; emit explicit `recommendation_tag` (`BEST_OVERALL`, `NEAREST_COMPATIBLE`, `ONLY_COMPATIBLE`) so the UI never labels a `43 km` option `"Best Nearest"`.

### SZ-03 — Market Price Freshness
- **Status:** `CONFIRMED`
- **Severity:** `HIGH`
- **Observed Symptom:** Live UI on `/decisions` displays `Observed ₹1,359/q on 30 Oct 2025` alongside 7-day forecast dates `"2026-12-10".."2026-12-16"`; `/api/real-data/refresh` leaves stale mandi intelligence cached; public ticker & quote cards omit observation dates.
- **Root Cause:**
  1. `backend/engines/price_forecaster.py:208` caches `get_mandi_intelligence` with `@lru_cache(maxsize=4)` permanently, and `backend/main.py:1407-1408` only clears `train_and_forecast_crop.cache_clear()` on `/api/real-data/refresh` — leaving `get_mandi_intelligence` stale!
  2. Static artifacts (`ml_research/artifacts/market/outlook_latest.json` as of `2025-10-30`, `data_gov_in_snapshots` / `live_keyless_fallback` from `2026-12-10`) are surfaced without uniform `is_stale` badges.
  3. `PublicHomePage.tsx:534-546, 751-764` and `FarmerSellBuyView.tsx:531-594` hide `arrival_date` on corridor quotes.
- **Expected Behaviour:** Every displayed quote/forecast clearly shows its exact `as_of` / `arrival_date`, flags observations older than 48h as `HISTORICAL / STALE SNAPSHOT`, and `/api/real-data/refresh` clears all forecaster caches.

### SZ-04 — Harvest Wizard State Consistency
- **Status:** `PARTIAL`
- **Severity:** `MEDIUM`
- **Observed Symptom:** Standard step clicks Tomato -> Step 4 preserved `"Tomato • 6 q"`, **however** state persists across modal open/close cycles and cross-page batch resets.
- **Root Cause:**
  1. `FarmerHomePage.tsx:305-307, 529-532`: Opening or completing the wizard never resets `crop`, `unitMode`, `unitCount`, `grade`, `storageTier`, or `destinationId` back to defaults.
  2. `FarmerHomePage.tsx:322-339` (`confirmPendingVoice`): If voice transcript lacks a crop keyword (`slots.crop == null`), `crop` keeps its stale selection and immediately skips to `setStep(4)`.
  3. `FarmerSellBuyView.tsx:79-88`: When `myBatches` refreshes and `selectedLotId` is absent, `useEffect` switches `selectedLotId` to `myBatches[0]` and calls `setCrop(next.crop)`, switching a Tomato view to Onion if the user's first batch is Onion.
- **Recommended Fix:** Reset wizard state on fresh open/submission, require explicit crop selection on voice confirmation when `slots.crop` is null, and guard cross-page batch auto-selection.

### SZ-05 — Weather Loading & Error Fallback
- **Status:** `PARTIAL` (Transient Error Path Defect)
- **Severity:** `MEDIUM`
- **Observed Symptom:** Live screenshot `/weather` loaded 6 Open-Meteo hubs cleanly, **but** under transient API failure `WeatherIntelligencePage` renders an alarming `"No severe weather hazards detected"` empty state alongside the error banner.
- **Root Cause:** `WeatherIntelligencePage.tsx:14-43, 79-85` only short-circuits on `if (loading && !data)`. When `load()` fails with `data === null`, `loading` becomes `false` and renders the error alert PLUS `0` hubs and `<EmptyState title="No severe weather hazards detected" />`. Also `weather_service.py:243` caches `@lru_cache(maxsize=1)` indefinitely with sequential synchronous HTTP calls (`timeout=2.5` × 6 hubs).
- **Recommended Fix:** Render dedicated error-with-retry state when `!loading && !data && error`; replace permanent `lru_cache(maxsize=1)` with TTL cache + parallel/async fetch.

### SZ-06 — Transport Confirmation
- **Status:** `PARTIAL`
- **Severity:** `MEDIUM`
- **Observed Symptom:** Confirmation modal gives no visible error feedback inside the modal on 409/500 failure and allows closing mid-flight.
- **Root Cause:** `FarmerTransportView.tsx:72-91, 181-185, 331, 370`: Errors go to main page banner behind modal backdrop (`L181`), while `Modal.onClose` and Cancel button stay clickable while `bookingBusy !== null`. Background `tickCount` refreshes can also change trip capacity under an open confirm dialog.
- **Recommended Fix:** Show inline errors inside the confirmation `<Modal>`, lock close/cancel while submitting, and support idempotency keys / disable double clicks.

### SZ-07 — Buyer Settled vs Available Consignment
- **Status:** `CONFIRMED`
- **Severity:** `CRITICAL`
- **Observed Symptom:** `CON-DEMO-01` (`status: DELIVERED` in seeded DB; and `CON-43DEA806` with `status: SETTLED` in isolated `WF1` test) appears inside `"Available Pooled Consignments"` on `/buyer` (`BuyerPortalPage`) with `"4 q ready to bid"` and an active `Inspect & Offer →` button (`canBid === true` for `SETTLED`!).
- **Root Cause:**
  1. `backend/main.py:1602-1610` (`list_consignments_api`) returns historical consignments (`ordered_cids`, `buyer_id`) without separating settled/delivered archive records or supporting a status filter.
  2. `BuyerPortalPage.tsx:196-200, 250-256, 317`: Applies **zero status filter** to `"Available Pooled Consignments"` (`filteredConsignments` filters by `cropFilter` only!), sums delivered/settled consignments into `"q ready to bid"`, and checks `canBid = !['COMPLETED', 'CANCELLED', 'DELIVERED'].includes(con.status)` — omitting `'SETTLED'`, `'ORDER_PENDING'`, `'ORDER_ACCEPTED'`, `'IN_TRANSIT'`.
- **Recommended Fix:** Filter Buyer Portal "Available Pooled Consignments" strictly to `OPEN` / `READY_FOR_BUYER` / `PARTIALLY_ACCEPTED` with `remaining_qty_q > 0`; move `DELIVERED`/`SETTLED` consignments to a "Past / Settled Consignments" tab; enforce backend rejection for bidding on non-open consignments.

### SZ-08 — Buyer Selected Lot vs Zero Available Quantity
- **Status:** `CONFIRMED`
- **Severity:** `HIGH`
- **Observed Symptom:** On `/market-matching`, dropdown lists `LOT-DEMO-102 · Ramesh Patil (Demo) (Tomato, 9q Grade B)` (`l.quantity_q = 9.0`), while the immediately adjacent heading states `(Tomato · 0q Available)` (`report.available_qty_q = 0`), yet APMC matching cards still calculate full `9.0q` (`feasible: true`).
- **Root Cause:** `backend/engines/market_matcher.py:48, 249-255` computes `qty_for_match = inv_lot.available_qty_q if inv_lot.available_qty_q > 0 else lot.quantity_q`, computing mandi revenues for `9q` even when `available_qty_q == 0.0`. `MarketMatchingPage.tsx:96-100` renders `l.quantity_q` instead of available qty.
- **Recommended Fix:** Surface `available_qty_q` (`inv_lots`) consistently across lot selectors and Market Matching; mark lots with `available_qty_q <= 0` as `"Fully Allocated / Reserved"` with disabled offer actions (never falling back to `lot.quantity_q` for actionable offers).

### SZ-09 — Buyer Corridor Twin Map
- **Status:** `PARTIAL`
- **Severity:** `MEDIUM`
- **Observed Symptom:** Leaflet OSM tiles load cleanly (`12` tiles on Chromium headless), **but** southern `Pune Gultekdi APMC` marker is clipped at the bottom edge of the fixed `500px` frame, rescue buyer pins stack in Nashik, standalone lots without trucks are not plotted, and offline mode leaves blank canvas (`#F2F7F3` background).
- **Root Cause:** `AgriRadarMap.tsx:32-36, 95-105` hardcodes `center={[19.52, 73.72]} zoom={8}` without `fitBounds`, `invalidateSize()`, or clustering/jitter; omits standalone lot markers from `lots` prop; lacks offline tile fallback banner.
- **Recommended Fix:** Add `fitBounds` over active markers with padding, plot filtered `lots` markers cleanly, jitter/cluster overlapping pins, and display an explicit offline map fallback if OSM tiles fail.

### SZ-10 — Collective Pooling Compatibility
- **Status:** `CONFIRMED`
- **Severity:** `HIGH`
- **Observed Symptom:** Collectives can pool mismatched grades (Grade A + Grade C), mismatched lot destinations, and mismatched `buyer_demand_id` crops without validation; `convert-consignment` reuses stale `route_plan` without rollback if transport assignment fails.
- **Root Cause:** `workflow_service.py:1646-1648` validates only `len(crops) > 1` and `available_qty_q > 0` during creation; `workflow_service.py:1765-1803` (`convert_collective_to_consignment`) skips re-verifying vehicle capacity/RSL against current consented members and runs `create_consignment_from_lots` + `assign_transport_trip` non-atomically.
- **Recommended Fix:** Validate grade compatibility, destination alignment, `buyer_demand` crop/grade match, and remaining RSL window; re-validate capacity on convert inside an atomic transaction/rollback boundary.

### SZ-11 — Storage Environmental History
- **Status:** `CONFIRMED`
- **Severity:** `HIGH`
- **Observed Symptom:** Storage Details renders zero time-series environmental charts; Lot Intelligence chart falls back to a 1-point synthetic `'Now'` reading.
- **Root Cause:** `GET /api/storage/chambers/{id}/health` (`main.py:1919-1940`) returns only current state (`chamber` dict); `workflow_store.py` table `iot_readings` is never queried by `/health`, `StorageDetailsPage`, or `LotIntelligencePage`; `main.py:368` disables simulation tick by default (`SHELFZERO_SIMULATION_TICK=0`), calling `sync_real_time_decay` with `record_history=False` (`state.py:597`), leaving `lot.telemetry_history = []`.
- **Recommended Fix:** Persist real sensor/replay chamber readings into `iot_readings` and expose `/api/storage/chambers/{id}/history` + `/api/lots/{id}/telemetry` returning strictly observed readings (honest `"Insufficient history (< 2 readings)"` state instead of fabricated flat curves).

### SZ-12 — Storage Capacity Calculations
- **Status:** `CONFIRMED`
- **Severity:** `CRITICAL`
- **Observed Symptom:** Free capacity for `CHM-DEMO-1A` disagrees across Farmer Storage (`inv.get_chamber_reserved_qty`), Storage Monitor (`StoragePage.tsx:124` ignoring `reserved_q`), and Chamber Health (`wf_store.get_reserved_qty_for_chamber`).
- **Root Cause:** Three inconsistent computations:
  - `inventory_service.py:1357-1372` sums `inventory_reservations`.
  - `workflow_store.py:1270-1305` sums `inventory_reservations` + unlinked `storage_bookings`.
  - `workflow_store.py:1326-1350` checks `storage_bookings` alone.
  - `demo_seed.py:807-876` seeds `storage_bookings` without matching `inventory_reservations`, and seeds `FarmerBookingRecord` with hub IDs (`HUB-DEMO-01`) instead of chamber IDs (`CHM-DEMO-1A`).
- **Recommended Fix:** Route ALL storage reads/writes through `inventory_service` as single source of truth for `occupied_q`, `reserved_q`, and `available_q = capacity_q - occupied_q - reserved_q`; fix `demo_seed.py` chamber alignment and UI free-space calculation in `StoragePage.tsx`.

### SZ-13 — Quality Passport Empty and Missing Values
- **Status:** `PARTIAL`
- **Severity:** `HIGH`
- **Observed Symptom:** Missing village falls back to `"Nashik Corridor"` and missing variety falls back to `"Hybrid Roma / Pusa Ruby (Nashik Belt)"` even when neither was recorded (`WF7` isolated check returned `variety='Hybrid Roma / Pusa Ruby (Nashik Belt)'` automatically); `PublicVerifyPage` omits empty-timeline state, inspections, storage/transport events, and delivery status returned by API.
- **Root Cause:** `workflow_service.py:1899, 1908` silently supplies `"Nashik Corridor"` and `DEFAULT_VARIETY_BY_CROP[crop]`; `QrPassportPage.tsx:84` initializes `chainValid` to `true`; `PublicVerifyPage.tsx:130-150` drops `inspections`, `storage_events`, `transport_events`, and `buyer_delivery_status`.
- **Recommended Fix:** Display `Not recorded` / `Unverified` for missing metadata; label default cultivar info explicitly as `"Crop category default (variety unrecorded)"`; render full `PublicVerifyPage` sections with explicit empty states.

### SZ-14 — Operator Risk vs Incidents
- **Status:** `CONFIRMED`
- **Severity:** `MEDIUM`
- **Observed Symptom:** Command Center displays `"0 Open Incidents"` KPI right above the red alert banner `"1 crop batch needs urgent intervention"` (`LOT-DEMO-102` `RED` risk), while the `Incidents (N)` tab badge counts `RESOLVED` incidents too.
- **Root Cause:** `CommandCenter.tsx:156-212, 259`: `overview.counts.open_incidents` counts only `operator_incidents WHERE status != 'RESOLVED'`, `RED` lots only push into `action_queue` (`workflow_service.py:1305-1315`) without creating incident rows, and the tab badge uses total `incidents.length`.
- **Recommended Fix:** Distinguish **"Open Incidents (Ops)"** vs **"At-Risk Batches (Biological RED)"** clearly, auto-create or link incident escalation options cleanly, and count only unresolved rows on the Open Incidents badge.

### SZ-15 — Analytics KPI Provenance
- **Status:** `CONFIRMED`
- **Severity:** `HIGH`
- **Observed Symptom:** Changing `days`, `crop`, or `location` filters on `/analytics` leaves Delivery On-Time %, Storage/Transport Utilization %, Buyer Demand Fulfilment %, and Farmer Net unchanged; `"Farmer Net (Actual)"` sums unpaid `PENDING` settlements; `"Delivery On-Time"` does not check ETA/RSL.
- **Root Cause:**
  1. `analytics_engine.py:41-55` applies `days`, `crop`, `location` only to `inventory_lots` (`L41-55`), skipping storage, transport, demands, settlements, and non-farmer rescue ops.
  2. `analytics_engine.py:109-112` computes `delivery_on_time_pct = len(DELIVERED) / len(all_trips) * 100` (completion ratio, not on-time vs SLA/RSL).
  3. `analytics_engine.py:132-140` sums `net_due_inr` across `PENDING` + `PAID` settlements while `OperationalAnalyticsPage.tsx:148` calls it `"Farmer Net (Actual)"`.
- **Recommended Fix:** Apply uniform `(days, crop, location)` filtering across all aggregations; rename `"Delivery Completion Rate"` (until scheduled ETA vs delivered timestamp comparison is computed); separate `"Settled / Paid Payouts"` from `"Pending Receivables"`.

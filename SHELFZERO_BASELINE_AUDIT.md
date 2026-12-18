# SHELFZERO — STAGE 1 BASELINE AUDIT

**Branch:** `shelfzero/platform-upgrade`  
**Commits:** `7447871` (Phase 6.3–6.5), `238be57` (Phase 6.1–6.2), `e7ccebb` (ShelfZero 2.0 P0–P5)  
**Baseline Captures:** `hardening_before_01_passport.png` through `hardening_before_10_analytics.png`

---

## 1. Source-of-Truth Tables & Calculation Paths

- **Inventory Ledger:** `inventory_lots`, `reservations`, `inventory_movements` in `backend/inventory_service.py` (with `_TX_LOCK` + `BEGIN IMMEDIATE`).
- **Workflow Store:** `collection_requests`, `consignments`, `consignment_items`, `buyer_demands`, `buyer_orders`, `storage_bookings`, `transport_trips`, `settlements`, `settlement_farmer_shares`, `lot_inspections`, `iot_readings`, `rescue_operations`, `collectives`, `collective_members`, `notifications`, `workflow_events` in `backend/workflow_store.py`.
- **State & Engines:** `ShelfZeroStateManager` (`backend/state.py`), `decay_engine.py`, `market_matcher.py`, `rescue_cascade.py`, `collective_engine.py`, `pooling_planner.py`, `lot_intelligence.py`, `weather_intelligence.py`, `weather_service.py`, `ai_advisor.py`, `simulator_engine.py`, `analytics_engine.py`, `traceability.py`.

---

## 2. Confirmed Baseline Defects by Page & Module

1. **Traceability Passport (`/passport/:lotId`):** `QrPassportPage.tsx:582-588` renders `"Currently at () waiting for dispatch to ."` when `lot` is undefined or dispatched via workflow trips; timeline reads only `passport.blocks` ignoring `structured_events`/`inspections`/`storage_events`/`transport_events`; `demo_seed.py` seeds zero workflow events/blocks; `state.reset()` drops persisted batches/chains on `/api/crisis/reset`; `build_enriched_passport_view` leaves non-`HARVEST_LOGGED` events unredacted in public mode; `integrity_disclaimer` starts collapsed.
2. **Notifications (`/notifications`):** `notification_service.py:381-424` emits two alerts (`lot_risk` + `rescue_opp`) simultaneously for `LOT-DEMO-102`; repeats `external: not_configured` on every card; lacks explicit `ACTIVE`/`ACKNOWLEDGED`/`RESOLVED`/`EXPIRED` lifecycle status column and auto-resolution on lot completion; lacks `action_url` deep links; leaks cross-actor notifications to operator despite scoped subtitle.
3. **Explainable AI Advisor (`/advisor`):** Initial panel is blank; `ai_advisor.py` reads non-existent dict keys (`opportunities`, `clusters`, `compatible_chambers`) returning 0 candidates on buyer/vehicle/storage queries; unrecognized queries default silently instead of rejecting unsupported questions; lacks `alternatives` comparison and `/intelligence/:lotId` path routing.
4. **What-If Simulator (`/simulator`):** Initial panel is blank with no baseline comparison or scenario assumption diffs; `simulator_engine.py:102-105, 370` multiplies biological `lot.rsl_hours` by `current_af`, inflating Q10 shelf life; reads wrong crop config key (`chilling_threshold_c` instead of `chilling_injury_temp_c`).
5. **Surplus Rescue (`/rescue`):** `totals.recovered_qty_q` and `value_recovered_inr` count `APPROVED` rescues before delivery receipt; `update_rescue_operation_svc` skips `IN_TRANSIT` & receipt confirmation and hardcodes 100% received; `execute_rescue_operation` computes gross instead of net salvage value, allows `target_id` bypasses across tiers/crops, ignores capacity locking atomicity, blocks partial multi-rescue, and Tier 3/4 hardcode `feasible=True`; UI shows enabled `Approve Rescue` buttons on ₹0 unreachable routes.
6. **Collectives (`/collectives`):** Consent precedes route planning while expected fees equal ₹0; changing vehicle/rate/fees/members never sets `requires_reconsent`; `convert_collective_to_consignment` validates `full_lot_qty` against vehicle capacity instead of `contributed_qty_q`; UI lacks pre-submit live selection summary, exclusion reasons, and per-farmer unpooled-vs-pooled savings.
7. **Market Matching (`/matching`):** Mixes verified buyer demands, seeded secondary buyers, and APMC mandi supply benchmarks in one flat list; sets `₹0` Est. Net on infeasible destinations with non-zero deductions; duplicates `BUY-DEMO-01`/`02` across `buyer_demands` & `secondary_buyers` and clashes with `decision_engine` on same APMCs; lacks `gross_value_inr`, `spoilage_loss_inr`, and offer expiry in breakdown; ignores `buyer_capacities` & `crisis_af_floor`.
8. **Lot Intelligence & Storage (`/intelligence`, `/store/bookings`):** `compute_spoilage_pct` starts at 1% at 0h and jumps at depletion; `sync_real_time_decay` overwrites IoT telemetry on `IN_STORAGE` lots; `iot_readings` mix biological vs effective RSL; `LotInspectionCreateRequest` and UI default `edible_ok=True`; `apply_farmer_plan`, `update_booking_status`, `request_storage_booking`, and `act_on_storage_booking` have compatibility/lock gaps and `book_storage_slot` checks `lot.quantity_q` instead of `requested_qty_q`; `check_crop_chamber_compatibility_issue` omits potato `< 4°C`, onion `> 75% RH`, and pending chamber reservations.
9. **Weather Intelligence (`/weather`):** `weather_rsl_delta_hours` multiplies biological `rsl_hours` by `af_lot/af_amb` causing inflated `-6.9h` / `-94.5h` swings while forcing `0.0h` on non-ambient lots; `weather_service.py` lacks `PYTEST_CURRENT_TEST` guard and disagrees with `weather_intelligence.py` on `"SNR"` hub mapping & prefix priority; misses `distance_km` and `observed_at` per impact; ignores SQLite trips.
10. **Operational Analytics & Cross-Role (`/analytics`, `/agg/stock`, `/twin`):** No `/api/analytics` root route; omits `dispatched_q` & `returned_qty_q` reconciliation in UI/breakdown; filters `days` by DB `created_at` instead of `harvest_ts`; `buyer_orders` can double-drain a second consignment's allocation or ignore buyer receipt changes after trip delivery; `aggregator` `lst1` status stays `COLLECTED` despite completed buyer sale; `/twin` lacks role/crop/location filtering across hubs/trucks/bottlenecks and jitters overlapping markers.

---

## 3. Behaviors to Preserve Unchanged

- Q10 core biological exponent formula, OR-Tools CVRPTW solver structure, 4-tier rescue conceptual hierarchy, SHA-256 tamper-evident ledger linkage, JWT 13-account demo isolation (`Continue as Demo -> farmer.demo1@shelfzero.local`), and all `110` passing backend tests.
- `SHELFZERO_PROJECT_HANDOVER.md`, `backend/data/shelfzero.db`, and `backend/data/shelfzero_pre_p2_backup.db`.

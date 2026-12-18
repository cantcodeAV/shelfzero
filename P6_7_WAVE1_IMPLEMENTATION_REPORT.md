# SHELFZERO P6.7 — WAVE 1 CRITICAL REMEDIATION IMPLEMENTATION REPORT

**Date:** 2026-12-18  
**Branch:** `shelfzero/platform-upgrade`  
**Base Commit:** `7447871`  
**Scope Executed:** **WAVE 1 ONLY** (`WF1-SEC-01`, `SZ-01`, `SZ-12`, `SZ-07`, `SZ-08`)  
**Preservation Verified:** Zero modifications to `SHELFZERO_PROJECT_HANDOVER.md`, all six `P6_6_*.md` audit reports preserved, main databases (`shelfzero.db`, `shelfzero_demo.db`) untouched during tests, no ML training started, no commits/pushes made.

---

## Executive Task Scorecard

| Task ID | Summary | Classification | Key Outcome |
|---|---|---|---|
| **TASK 1 (`WF1-SEC-01`)** | Buyer Authorization & Order State Machine | **PASS** | Enforced strict role/ownership/state transitions on `PATCH /api/buyer-orders/{order_id}`; buyer self-approval & skipped receipt return HTTP 403/409; Buyer UI hides receipt actions while `OFFER_PENDING`. |
| **TASK 2 (`SZ-01`)** | Storage Pricing Formula & UI Consistency | **PASS** | Added authoritative prorated billing helper `(unit_price / unit_days) * duration_days * quantity_q`, propagated `duration_days` cleanly across `/api/storage/options` & `/api/storage/bookings`, cleared stale UI state on batch switches. |
| **TASK 3 (`SZ-12`)** | Unified Storage Capacity & Atomic Reservations | **PASS** | Unified `occupied_q`, `reserved_q`, and `available_q` around `inventory_service`; added `BEGIN IMMEDIATE` + atomic chamber reassignment & booking state-transition guards; fixed demo seed & `StoragePage.tsx` utilization. |
| **TASK 4 (`SZ-07`)** | Buyer Consignment Eligibility & Duplicate Prevention | **PASS** | Computed `remaining_qty_q` and `procurement_eligible`; excluded `DELIVERED`, `SETTLED`, `ORDER_ACCEPTED`, `IN_TRANSIT`, `CANCELLED`, and full bids cleanly in API & `BuyerPortalPage`; backend rejects duplicate/invalid bids inside `BEGIN IMMEDIATE`. |
| **TASK 5 (`SZ-08`)** | Market Matcher Zero / Missing / Partial Inventory | **PASS** | Removed `lot.quantity_q` fallback when `available_qty_q == 0` or inventory ledger is missing; distinguished missing vs reserved vs allocated vs depleted vs partial lots cleanly on API & UI. |

---

## TASK 1 — `WF1-SEC-01`: Buyer Authorization (`PATCH /api/buyer-orders/{order_id}`)

- **Original Defect:** A commercial buyer could call `PATCH /api/buyer-orders/{order_id}` with `status="ACCEPTED"` or `"COMPLETED"` directly on their own `OFFER_PENDING` bid (HTTP 200), bypassing aggregator approval, while `aggregator` role had no consignment-org ownership check. In addition, `BuyerPortalPage.tsx` rendered `"Confirm Full Receipt"` even while orders were still `OFFER_PENDING`.
- **Root Cause:** `act_on_buyer_order` (`backend/workflow_service.py`) lacked a formal `BUYER_ORDER_TRANSITIONS` state machine and lacked target-state role checks for `ACCEPTED`/`REJECTED`/`DISPUTED` plus `con.aggregator_id` matching. `BuyerPortalPage.tsx` checked `!['COMPLETED', 'DISPUTED', 'CANCELLED'].includes(ord.status)`.
- **Files Changed:**
  - `backend/workflow_service.py`: Added `BUYER_ORDER_TRANSITIONS`, `actor_org_aliases` ownership checks for aggregators, strict HTTP `403` guard forbidding `buyer` from setting `ACCEPTED`/`REJECTED` or resolving `DISPUTED`, and HTTP `409` guard rejecting invalid/skipped state transitions.
  - `backend/workflow_store.py`: When `REJECTED` or `CANCELLED` leaves 0 active orders on a consignment in `ORDER_PENDING`/`ORDER_ACCEPTED`, restored consignment status to `READY_FOR_BUYER`.
  - `backend/main.py`: Passed `actor_org_aliases` into `create_order_for_consignment` & `act_on_buyer_order`; enforced aggregator org check on `get_consignment_api`.
  - `frontend/src/pages/provider/BuyerPortalPage.tsx`: Replaced premature receipt buttons on `OFFER_PENDING` with `"Awaiting Aggregator Approval"` badge + `"Withdraw Offer"` (`CANCELLED`), keeping receipt actions gated to `ACCEPTED` / `PARTIALLY_FULFILLED`.
  - `backend/tests/test_p1_unified_platform.py`, `backend/tests/test_p2_flagship.py`: Updated 4 legacy test sequences to include required aggregator `ACCEPTED` approval prior to buyer completion.
- **Database Implications:** Zero schema changes. Idempotent status restoration when an offer is rejected/cancelled keeps `consignments` state accurate.
- **Tests Added:** `test_wave1_task1_buyer_order_authorization_and_state_machine` in `backend/tests/test_p6_7_wave1_regression.py` (buyer self-accept `403`, buyer reject `403`, skipped completion `409`, unauthorized roles `403`, valid aggregator approval `200`, backward transition `409`, buyer dispute resolve `403`, aggregator dispute resolve `200`).
- **Before / After Behaviour:**
  - *Before:* Buyer self-accept returned `200 OK`; `OFFER_PENDING -> COMPLETED` returned `200 OK`.
  - *After:* Buyer self-accept returns `403 Forbidden`; skipping `ACCEPTED` returns `409 Conflict`; Buyer UI shows `"Awaiting Aggregator Approval"`.
- **Remaining Risks / Unresolved Business-Rule Ambiguity:** In `convert-consignment` or buyer-targeted offers, both aggregator and buyer still follow `OFFER_PENDING -> ACCEPTED -> COMPLETED`. Note that `act_on_buyer_order` continues to allow `aggregator` (`Mark Delivered` in `AggregatorPage.tsx`) or `buyer` to confirm receipt once `ACCEPTED`; requiring strictly delivered physical trip confirmation prior to buyer receipt remains governed by dispatch progression where a trip exists.

---

## TASK 2 — `SZ-01`: Storage Pricing

- **Original Defect:** `GET /api/storage/options` omitted `duration_days` and multiplied quoted weekly/monthly rates flatly by `quantity_q` (`total_batch_price = unit_price * quantity_q`), billing `₹1,400` for `20q × ₹70/week × 2 days` instead of `₹400`, while `FarmerStorageView.tsx` did not clear stale options on batch switch (flashing `₹882` temporarily when switching batches). `update_hub_settings` also silently overwrote `"week"` to `"month"` for onion/potato.
- **Root Cause:** `state.py:get_storage_options` lacked a `duration_days` parameter and daily proration step; `workflow_service.request_storage_booking` bypassed hub `storage_crop_settings` in favor of static tier tariffs; `FarmerStorageView.tsx` omitted `duration_days` and retained prior `options` during async fetches.
- **Unresolved Business-Rule Ambiguity Documented Prior to Implementation:** Existing domain configs use `per_q_day` tariffs (`storage_tiers.json`, `StorageBookingRecord.tariff_inr_q_day`) while facility crop settings store rates labelled `per week` (`7` days) or `per month` (`30` days) with no explicit "minimum full-week lock-in" policy. Consistent with the codebase's `daily_rate = unit_price / (7 or 30)` pattern (`state.py:2036-2043`), **strict daily proration** rounded to 2 decimals (`round(daily_rate * duration_days * quantity_q, 2)`) reconciles facility settings, storage options preview, and `StorageBookingRecord` daily tariffs cleanly.
- **Files Changed:**
  - `backend/models.py`: Added `daily_rate_inr_q` (`float`) and `duration_days` (`int`) to `StorageOptionView`.
  - `backend/state.py`: Added `ShelfZeroStateManager.compute_storage_billing`, updated `get_storage_options(..., duration_days)` with prorated calculation, and updated `update_hub_settings` to preserve `price_unit`.
  - `backend/main.py`: Added `duration_days` query parameter (`default=7, ge=1, le=180`) on `GET /api/storage/options`.
  - `backend/workflow_service.py`: Updated `request_storage_booking` to derive `tariff_inr_q_day` from facility `storage_crop_settings` before tier fallback.
  - `frontend/src/types/shelfzero.ts`, `frontend/src/services/api.ts`, `frontend/src/components/farmer/FarmerStorageView.tsx`: Propagated `durationDays` (`1, 2, 3, 7, 14, 30` selectable), cleared stale `options` & guarded async sequence races via `loadSeqRef`, and displayed explicit `Rate / daily equivalent × Quantity × Duration` on cards and confirmation modal.
- **Database Implications:** Zero schema changes.
- **Tests Added:** `test_wave1_task2_storage_pricing_proration_and_consistency` verifying `₹70/week × 20q × 2d = ₹400.0`, `7d = ₹1,400.0`, `₹98/week × 9q × 2d = ₹252.0` vs `7d = ₹882.0`, and `₹300/month × 10q × 6d = ₹600.0`.
- **Before / After Behaviour:**
  - *Before:* Changing duration in Farmer Storage View kept totals static (`₹1,400` or `₹882`); Playwright `2d` capture showed `₹98/week` ignoring `2d`.
  - *After:* Selecting `2 days` immediately queries backend with `duration_days=2`, rendering `₹66.5 / week / q (₹9.5/q/day) → ₹171` for `9q` (`₹252` on Sinnar `₹98/week`) cleanly in card & modal (`p6_7_wave1_storage_2d_1440.png`).

---

## TASK 3 — `SZ-12`: Storage Capacity

- **Original Defect:** `occupied_q`, `reserved_q`, and `free_q` disagreed across `inventory_service`, `workflow_store`, `state.py`, `StoragePage.tsx`, and `demo_seed.py`. Partial storage bookings (e.g. `4q` of `10q`) added `lot.quantity_q` (`10q`) into `occupied_q` upon check-in, chamber reassignment on approval ignored destination capacity/compatibility & left orphaned reservations, `workflow_store.create_storage_booking` lacked `BEGIN IMMEDIATE` & ignored `reservations`, and `StoragePage.tsx` omitted `reserved_q` from free space & utilization.
- **Files Changed:**
  - `backend/inventory_service.py`: Added unified `_chamber_reserved_qty_in_conn`, `get_chamber_reserved_qty`, `get_chamber_active_lot_quantities`, `get_chamber_capacity_summary`, and atomic `reassign_storage_reservation_chamber`; enforced `_chamber_reserved_qty_in_conn` inside `BEGIN IMMEDIATE` during `reserve_inventory_resource`.
  - `backend/workflow_store.py`: Delegated `get_reserved_qty_for_chamber` to `inventory_service`; added `STORAGE_BOOKING_TRANSITIONS`, `get_storage_booking`, `BEGIN IMMEDIATE` capacity check inside `create_storage_booking`, and post-terminal transition guards in `update_storage_booking` (preserving idempotent duplicate cancel).
  - `backend/workflow_service.py`: Re-ordered `request_storage_booking` to reserve atomically with pre-generated `booking_id` + rollback guard; updated `act_on_storage_booking` to verify compatibility & capacity via `reassign_storage_reservation_chamber` when switching chambers.
  - `backend/state.py`: Updated `_refresh_chamber_diagnostics` to compute `occupied_q` using `get_chamber_active_lot_quantities` (handling partial bookings cleanly) and `get_chamber_capacity_summary`.
  - `backend/main.py`: Reconciled `GET /api/storage/chambers/{id}/health` with `inv.get_chamber_capacity_summary`.
  - `backend/demo_seed.py`: Aligned seeded `STB-DEMO-01`/`02` and workflow storage bookings (`RECEIVED_IN_STORAGE` + `ACTIVE` reservations + chamber IDs) to eliminate startup double-counting.
  - `frontend/src/pages/StoragePage.tsx`: Updated summary strip, chamber list, and detail pane to include `reserved_q` in `used_q` and `free_q`.
- **Database Implications:** Additive/backward-compatible usage of existing `reservations` & `storage_bookings` tables inside SQLite `BEGIN IMMEDIATE` transactions under `inv._TX_LOCK`.
- **Tests Added:** `test_wave1_task3_storage_capacity_lifecycle_and_concurrency` covering partial booking (`4q` of `10q`), check-in (`occupied_q += 4q`), checkout (`RELEASED`), post-release rejection (`409`), cancel release (`available_q` restored), and 4-thread `ThreadPoolExecutor` concurrent booking race (`1 × 201`, `3 × 409`, `reserved + occupied <= capacity`).

---

## TASK 4 — `SZ-07`: Buyer Procurement Eligibility

- **Original Defect:** `DELIVERED` (`CON-DEMO-01`) and `SETTLED` (`CON-43DEA806`) consignments appeared inside `"Available Pooled Consignments"` in `BuyerPortalPage.tsx`, and `canBid` allowed bids on `'SETTLED'` / `'ORDER_PENDING'` while backend `create_order_for_consignment` only rejected `'CANCELLED'`, allowing duplicate overlapping bids on committed consignments.
- **Files Changed:**
  - `backend/workflow_models.py`: Added `remaining_qty_q` and `procurement_eligible` fields to `ConsignmentRecord`.
  - `backend/workflow_store.py`: Defined `INELIGIBLE_PROCUREMENT_CONSIGNMENT_STATUSES` and `_build_consignment_record` computing `remaining_qty_q` (`total_qty_q - SUM(non-rejected/cancelled buyer_orders)`) and `procurement_eligible`; enforced `BEGIN IMMEDIATE` remaining-quantity & eligibility checks in `create_buyer_order`.
  - `backend/workflow_service.py`: Enforced `con.procurement_eligible` and remaining quantity caps in `create_order_for_consignment` (HTTP `409`).
  - `backend/main.py`: Updated `GET /api/consignments` (`available_only`, `include_closed`, buyer org scoping) and `GET /api/consignments/{id}` (committed buyer isolation check).
  - `frontend/src/types/shelfzero.ts`, `frontend/src/services/api.ts`, `frontend/src/pages/provider/BuyerPortalPage.tsx`: Updated `listConsignments` to pass `available_only: true`, filtered strictly to eligible open consignments (`remaining_qty_q > 0`), and aligned KPI counts & modal qty caps cleanly.
- **Tests Added:** `test_wave1_task4_consignment_procurement_eligibility` covering open (`READY_FOR_BUYER`), committed/full (`ORDER_PENDING` `remaining_qty_q == 0`), `DELIVERED`, `SETTLED`, and `CANCELLED` consignments + duplicate bid rejection (`409`).

---

## TASK 5 — `SZ-08`: Market Matcher Zero / Missing / Partial Inventory Fallback

- **Original Defect:** `backend/engines/market_matcher.py:48` called `inv.ensure_inventory_lot(...)` and substituted `lot.quantity_q` whenever `available_qty_q <= 0`, displaying feasible buyer/mandi matches for `9.0q` on `0q Available` lots. Frontend dropdowns (`MarketMatchingPage.tsx`, `FarmerSellBuyView.tsx`) displayed `l.quantity_q` without showing `available_qty_q`.
- **Files Changed:**
  - `backend/engines/market_matcher.py`: Used read-only `inv.get_inventory_lot(lot.lot_id)`, distinguished `MISSING_INVENTORY_RECORD`, `FULLY_RESERVED`, `FULLY_ALLOCATED`, `DEPLETED`, `ZERO_AVAILABLE`, `PARTIAL_AVAILABLE`, and `AVAILABLE`; forced `matched_qty_q = 0.0`, `feasible = False`, `can_confirm_offer = False`, and cleared `sell_now_vs_store` recommendations when inventory is missing or `<= 0`, while preserving partial availability cleanly.
  - `backend/workflow_service.py`: Rejected `confirm_buyer_offer_for_lot` when `inv.get_inventory_lot(lot_id)` is missing (`avail = 0.0` instead of `lot.quantity_q`).
  - `frontend/src/types/shelfzero.ts`, `frontend/src/pages/MarketMatchingPage.tsx`, `frontend/src/components/farmer/FarmerSellBuyView.tsx`: Populated authoritative `available_qty_q` maps from `/api/matching/opportunities` & `/api/inventory/lots`, displayed `{availQ}q / {totalQ}q avail` in selectors/pills, rendered explicit unavailable banners, and disabled sell/offer actions when `available_qty_q <= 0`.
- **Tests Added:** `test_wave1_task5_market_matcher_zero_missing_and_partial_inventory` covering `AVAILABLE` (`10q`), `PARTIAL_AVAILABLE` (`4q` of `10q`), `FULLY_RESERVED`/`FULLY_ALLOCATED` (`0q`), `DEPLETED` (`0q` via spoilage), and `MISSING_INVENTORY_RECORD`.

---

## Verification Evidence Executed After Final Wave 1 Code Edits

| Check | Command | Result |
|---|---|---|
| **Full Backend Suite (Isolated DB)** | `.\.venv\Scripts\python.exe -m pytest -q` | **PASSED — `92 passed, 3 warnings in 58.25s`** (includes 5 new multi-case tests in `test_p6_7_wave1_regression.py`) |
| **Isolated 8-Workflow Cross-Role Suite** | `.\.venv\Scripts\python.exe .../p6_6_isolated_workflows.py` | **PASSED — All 8 workflows (`WF1..WF8`) PASS**, `buyer_self_accept_code=403`, `settled_in_buyer_cons=False`, `overcap=400`, `premature=409`, `cross_consent=403` |
| **Frontend TypeScript Check** | `npx tsc --noEmit` | **PASSED — Exit code `0`** |
| **Frontend Production Build** | `npm run build` (`tsc -b && vite build`) | **PASSED — `567 modules transformed`, built in `2.87s`** |
| **Focused Playwright Verification (Isolated DB)** | `p6_7_wave1_verify.mjs` & `p6_7_verify_matching_route.mjs` | **PASSED** — Verified `9q × 2d = ₹171` & `₹252` on `/storage` (`p6_7_wave1_storage_2d_1440.png`), `0` settled/in-transit consignments on `/buyer` (`p6_7_wave1_buyer_1440.png`), `"Awaiting Aggregator Approval"` on `BUY-DEMO-02` (`p6_7_wave1_buyer2_1440.png`), and `10q / 14q avail` + `9q / 9q avail` on `/matching` (`p6_7_wave1_matching_fixed_1440.png`). |

---

**Wave 1 Complete — Stopped for review prior to Wave 2.**

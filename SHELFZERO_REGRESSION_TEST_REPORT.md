# ShelfZero — Regression Test Report

**Branch:** `shelfzero/platform-upgrade`  
**Date:** 2026-12-18

---

## 1. New Hardening Regression Suite (`backend/tests/test_final_hardening_regression.py`)

All **15 required end-to-end regression scenarios** were implemented against FastAPI `TestClient` with isolated temporary SQLite databases:

| # | Test Name | Coverage | Outcome |
|---|---|---|---|
| 1 | `test_01_duplicate_notifications_deduped_and_lifecycle` | Notification dedupe (`lot_priority:{lot_id}` upsert AMBER -> RED), `ACTIVE -> ACKNOWLEDGED -> RESOLVED` transitions, `action_url` | PASSED |
| 2 | `test_02_concurrent_rescue_approval_race` | 4-thread `ThreadPoolExecutor` rescue execution on single lot -> `1 x 201`, `3 x 409` | PASSED |
| 3 | `test_03_concurrent_storage_reservation_race` | Concurrent tight solar chamber reservation (12q free, two 8q lots) -> `1 x 201`, `1 x 409` | PASSED |
| 4 | `test_04_expired_buyer_demand_window_excluded` | Past ISO `needed_by` buyer demand excluded from `verified_buyer_demands` with explicit expiration reason | PASSED |
| 5 | `test_05_collective_quantity_changes_and_partial_conversion` | Partial lot `contributed_qty_q` (10q of 22q) fits 15q truck; rejects 409 when available drops `< 10q`; preserves remaining 12q | PASSED |
| 6 | `test_06_collective_route_or_cost_change_requires_reconsent` | Blocks operator consent (`403`); resets `CONSENTED -> PENDING` (`requires_reconsent=True`) on vehicle/rate update until re-consent | PASSED |
| 7 | `test_07_missing_sensor_history_honest_disclosure` | Empty `telemetry_history` returns `has_historical_series=False`, `inspection=UNKNOWN`, `MODELED` RSL label | PASSED |
| 8 | `test_08_unavailable_live_weather_station_offline_disclosure` | Offline guard triggers `OFFLINE_SNAPSHOT`, explicit `stale_disclosure`, and `observed_at` timestamps | PASSED |
| 9 | `test_09_mandi_supply_without_buyer_demand_fallback` | Cancelling open buyer demands leaves `verified_buyer_demands=[]` while returning `MARKET_SUPPLY_BENCHMARK_NOT_DEMAND` | PASSED |
| 10 | `test_10_incomplete_passport_explicit_state_and_no_blank_custody` | Zero blocks -> `verification_state="NOT_VERIFIED"`, `UNVERIFIED`, `"Not recorded"` variety/village, zero `"Currently at  ()"` | PASSED |
| 11 | `test_11_partial_delivery_and_receipt_discrepancy` | Pre-receipt `received_q=0.0`; `DISPATCHED -> COMPLETED` with `8.5q` received + `1.5q` spoilage updates `sold_qty_q`, `spoilage_loss_q`, and `recovered_value_inr` | PASSED |
| 12 | `test_12_rescue_destination_safety_tier_crop_rejection` | Rejects mismatched destination tier (`409`) and unsupported crop at target buyer (`409`) | PASSED |
| 13 | `test_13_cross_organization_access_blocked` | Cross-farmer/cross-role checks (`intelligence`, `passport-full`, `rescue`, `operator/overview`) return `403 Forbidden` | PASSED |
| 14 | `test_14_inventory_conservation_across_partial_splits_and_rescue` | Mixed consignment delivery discrepancy + rescue completion yields `delta_q <= 0.05` and `is_reconciled=True` | PASSED |
| 15 | `test_15_all_13_demo_accounts_and_6_roles_isolated` | Authenticates all 13 `@shelfzero.local` demo accounts across all 6 roles with strict `role`, `org_id`, and `is_demo` verification | PASSED |

---

## 2. Full Verification Run Outputs (Executed After Final Code Edit)

1. **Focused Suite (`test_final_hardening_regression.py`):**
   - Command: `.\.venv\Scripts\python.exe -m pytest tests/test_final_hardening_regression.py -v`
   - Result: **15 passed, 0 failed** in `16.59s`.
2. **Complete Backend Suite (`backend/tests/`):**
   - Command: `.\.venv\Scripts\python.exe -m pytest -q`
   - Result: **125 passed, 0 failed** in `100.64s (0:01:40)`.
3. **Frontend TypeScript + Production Bundle:**
   - Command: `npx tsc --noEmit` & `npm run build`
   - Result: **Exited 0**, `tsc -b` + `vite build` built `577 modules` cleanly in `2.90s`.
4. **Playwright Isolated Browser QA (`verify_final_hardening.mjs` against isolated `pw_hardening.db`):**
   - Passed all scripted UI assertions (`passport_102_no_blank_custody`, `passport_101_hash_verified`, `advisor_interactive_and_refusal`, `simulator_baseline_and_deltas`, `captured_all_10_after_screenshots`, `digital_twin_map_ok(markers=20)`, `multilingual_switch_checked`, `all_6_viewports_zero_overflow`), **zero console errors, zero page errors, zero HTTP 5xx** in `1m5s`.

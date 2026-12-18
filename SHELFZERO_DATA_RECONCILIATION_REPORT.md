# ShelfZero — Data Reconciliation & Integrity Report

**Branch:** `shelfzero/platform-upgrade`  
**Date:** 2026-12-18

---

## 1. Authoritative Inventory Conservation Equation

All quantity mutations across farmer lots, storage reservations, aggregator consignments, partial deliveries, returned cargo, surplus rescue completions, and Tier-5 disposals reconcile through SQLite `inventory_lots` (`backend/inventory_service.py`) and `analytics_engine.py`:

$$\text{Harvested} + \text{Returned} = \text{Available} + \text{Reserved} + \text{Allocated} + \text{Dispatched} + \text{Sold} + \text{Spoilage}$$

- **Verified UI & API Parity (`hardening_after_10_analytics.png` & `test_14`):**  
  Observed on seeded demo state: `Harvested (93.5q) = Available (79.5q) + Reserved (0q) + Allocated (10q) + Dispatched (0q) + Sold (4q) + Spoilage (0q)` with `Ledger Reconciled (0.0q delta)`.
- **Verified Multi-Split Conservation (`test_14_inventory_conservation_across_partial_splits_and_rescue`):**  
  15.0q Tomato -> 9.0q consignment -> 8.0q buyer receipt + 1.0q spoilage discrepancy -> 6.0q completed Tier-3 rescue yields exact conservation `available=0, sold=14.0, spoilage=1.0`, `delta_q <= 0.05`, `is_reconciled=True`.

## 2. Rescue Funnel & Settlement Financial Separation

- **Confirmed vs Potential Recovery (`workflow_service.py`, `RescueNetworkPage.tsx`, `analytics_engine.py`):**  
  Approving a rescue operation reserves lot inventory and deducts buyer capacity (`APPROVED`), incrementing **Committed / In Transit** (`committed_qty_q`, `potential_recovery_value_inr`) ONLY. **Confirmed Recovered (`received_q`, `confirmed_value_recovered_inr`)** remains `₹0` / `0.0 q` until `DISPATCHED` -> `COMPLETED` receipt confirmation records actual `received_qty_q` and transit shrinkage `spoilage_loss_q` (`test_11_partial_delivery_and_receipt_discrepancy`).
- **Settled Consignments & Paid Shares (`workflow_store.py`):**  
  Fixed `record_settlement_payment` to wrap settlement updates inside `_WF_LOCK` + `BEGIN IMMEDIATE`, compute open consignment quantity dynamically from `consignments.total_qty_q - SUM(agreed_qty_q)` across active/completed orders, and gate `consignments.status = 'SETTLED'` on zero remaining open quantity and zero open unfulfilled orders.

## 3. Concurrency & Race-Condition Locking

- **Buyer Intake Capacity (`workflow_store.adjust_buyer_capacity`):** Guarded with `_WF_LOCK`, SQLite `BEGIN IMMEDIATE`, and bounded conditional SQL `UPDATE` (`used_capacity_q <= total_capacity_q + 1e-6`), plus compensating capacity release inside `execute_rescue_operation` if downstream ledger/DB calls raise.
- **Storage Capacity (`state.py`, `inventory_service.py`):** Concurrent booking tests (`test_03_concurrent_storage_reservation_race` and `test_p6_7_wave1_regression.py`) confirmed atomic reservation rejects overbooking with `409 Conflict` under `ThreadPoolExecutor`.
- **Rescue Repeat Prevention (`test_02_concurrent_rescue_approval_race`):** Verified 4 concurrent `execute` calls yield exactly `1 x 201 Created` and `3 x 409 Conflict`.

## 4. Protected Databases Integrity Check

Verified via PowerShell `Get-FileHash -Algorithm SHA256` after full pytest and Playwright execution:
- `backend/data/shelfzero.db`: `5F3A4228424073CBD9B0BA28A6C949A3960A96348DCC1F24DB33AF48FB1264A3` (untouched).
- `backend/data/shelfzero_pre_p2_backup.db`: `748FE0BC28EBBE11ECB6021B85CD89648CBC58EFE294B497670051E3CDE64CCD` (untouched).
- `SHELFZERO_PROJECT_HANDOVER.md`: `AB218308C3045AAFF032711AAF76C72CDE0660851658E75515BED08A7F68A5D2` (untouched).

# ShelfZero — Final Accounting & Inventory Conservation Acceptance Report

**Branch:** `shelfzero/platform-upgrade`  
**Audit Date:** 2026-12-18  
**Scope:** Separation of rescue vs. commercial sales accounting, `returned_qty_q` reconciliation, UI-to-backend formula parity, and multi-channel lot accounting.

---

## 1. Root Cause Resolved

Prior to this acceptance gate:
1. `inventory_service.record_dispatch_and_delivery(..., phase="DELIVERED")` wrote all delivered produce into `inventory_lots.sold_qty_q`. Completed Tier 1–4 surplus rescue deliveries (`execute_rescue_operation` with `action="COMPLETE"` and `update_rescue_operation_svc` with `status="COMPLETED"`) therefore inflated `sold_qty_q` alongside commercial buyer sales.
2. Previous regression assertions tested `accounted_q == harvested_qty_q + returned_qty_q`, which was mathematically inconsistent whenever non-zero returns occurred because `record_dispatch_and_delivery(..., phase="RETURNED" | returned_qty_q > 0)` and `transition_reservation(..., new_status="CANCELLED")` already restore returned cargo into `available_qty_q` while treating `returned_qty_q` as a cumulative return-flow audit counter.

---

## 2. Independent Accounting Semantics

Implemented in [inventory_service.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/inventory_service.py), [analytics_engine.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/analytics_engine.py), [workflow_service.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/workflow_service.py), and [market_matcher.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/market_matcher.py):

| Bucket | Disjoint Ledger Column | Authoritative Meaning |
|---|---|---|
| **Harvested** | `harvested_qty_q` | Total lot quantity registered at harvest (or remaining parent share after split). |
| **Available** | `available_qty_q` | Uncommitted open stock eligible for listing, collection, storage/rescue, or consignment allocation. |
| **Reserved** | `reserved_qty_q` | Stock held by open farmer/aggregator listings or collection requests (`REQUESTED` / `CONFIRMED`). |
| **Allocated** | `allocated_qty_q` | Stock committed to confirmed consignments, accepted buyer orders, or approved rescue allocations. |
| **Dispatched** | `dispatched_qty_q` | Stock physically in transit awaiting receipt confirmation. |
| **Commercially Sold** | `sold_qty_q` | Confirmed commercial buyer/mandi deliveries (`delivery_outcome="SOLD"`). Strictly excludes Tier 1–4 rescues. |
| **Successfully Rescued** | `rescued_qty_q` | Confirmed Tier 1–4 rescue deliveries (`delivery_outcome="RESCUED"`). Sets `inventory_status` to `RESCUED` or `PARTIALLY_RESCUED` once finalized. |
| **Spoiled** | `spoilage_loss_q` | Confirmed transit shrinkage, arrival rejections not returned to open stock, or Tier-5 disposal. |
| **Returned (Flow Counter)** | `returned_qty_q` | Cumulative return-flow counter tracking cargo restored back into `available_qty_q`. **Not added to `harvested_qty_q` or RHS.** |

Idempotent SQLite schema additions in `inventory_service.init_inventory_tables()` add `rescued_qty_q` on `inventory_lots` and `before_rescued_q` / `after_rescued_q` on `inventory_movements` without altering or resetting existing production or demo database files.

---

## 3. Authoritative Conservation Equation & UI Parity

**Backend & UI Authoritative Formula:**
```text
harvested_q = available_q + reserved_q + allocated_q + dispatched_q + sold_q + rescued_q + spoilage_q
```

Checked across:
- [inventory_service.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/inventory_service.py) (`_assert_lot_balance` and `audit_inventory_invariants`)
- [analytics_engine.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/analytics_engine.py) (`reconciliation.formula`, `kpis.sold_q`, `kpis.rescued_q`, `crop_breakdown`, `drilldown_records`, and `kpi_catalog`)
- [OperationalAnalyticsPage.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/pages/OperationalAnalyticsPage.tsx) (KPI banner, `Ledger Equation`, `crop_breakdown` grouped bar chart, and drill-down ledger table)
- [LotIntelligencePage.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/pages/LotIntelligencePage.tsx) and [QrPassportPage.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/pages/QrPassportPage.tsx) (`Comm. Sold` vs `Rescued` tiles)

---

## 4. Verification Evidence

- `test_acceptance_gate.py::test_01_rescue_never_inflates_commercial_sold_and_reconciles`: **PASS** — Tier-3 immediate completed rescue sets `rescued_qty_q == 10.0`, `sold_qty_q == 0.0`, and Analytics `reconciliation.is_reconciled == True` (`delta_q <= 0.01`).
- `test_acceptance_gate.py::test_02_returned_cargo_maintains_zero_delta_conservation`: **PASS** — Partial delivery (`7.0q` sold + `2.0q` returned + `1.0q` spoilage out of `12.0q` harvested) yields `available_qty_q == 4.0`, `returned_qty_q == 2.0`, `delta_q <= 0.01`.
- `test_final_hardening_regression.py::test_11_rescue_dispatch_and_partial_receipt_accounting`: **PASS** — Partial rescue receipt confirms `rescued_qty_q == 8.5`, `sold_qty_q == 0.0`, `spoilage_loss_q == 1.5`.
- `test_final_hardening_regression.py::test_14_inventory_conservation_across_partial_splits_and_rescue`: **PASS** — Combined `8.0q` commercial sale + `6.0q` completed rescue + `1.0q` spoilage reconciles cleanly (`sold_qty_q == 8.0`, `rescued_qty_q == 6.0`).
- Playwright browser check (`operator_analytics_ledger_equation_parity` & `farmer_lot_intelligence_rescued_and_modeled`): **PASS** — Observed `Ledger Equation: Harvested (275.5q) = Available (261.5q) + Reserved (0q) + Allocated (10q) + Dispatched (0q) + Sold (4q) + Rescued (0q) + Spoilage (0q) · Returned Flow: 0q` and `Ledger Reconciled (0.0q delta)` in Chromium.

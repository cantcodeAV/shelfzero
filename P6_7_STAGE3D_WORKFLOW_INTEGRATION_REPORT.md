# Stage 3D.2 — Six-Role End-to-End Workflow Integration Report

**Date:** 2026-12-18  
**Branch:** `shelfzero/platform-upgrade`  
**Overall Classification:** **PASS**

---

## 1. Test Suites Executed (Isolated Ephemeral SQLite DBs)

| Suite / Command | Scope | Result | Count / Details |
|---|---|---|---|
| `.\.venv\Scripts\python.exe -m pytest -q` | Full backend regression (`tests/test_p6_7_stage3d_release_gate.py` + `test_p1..3` + `test_connected_workflow.py` + Wave 1/2/3A regressions) | **PASS** | `106 passed, 3 warnings` |
| `.\.venv\Scripts\python.exe .../p6_6_isolated_workflows.py` | End-to-end WF1–WF8 workflows across all 6 roles | **PASS** | 8/8 workflows passed (`WF1`–`WF8`) |

---

## 2. End-to-End Cross-Role Workflows Verified

### A. Farmer → Aggregator → Buyer → Settlement (`PASS`)
- **Path Verified (`test_stage3d2_cross_role_workflows_and_db_persistence`, `WF1`):**
  1. Farmer (`FRM-DEMO-01`) registers a 10q onion Grade-A harvest lot (`POST /api/lots`) and publishes a listing to `AGG-DEMO-01` (`POST /api/listings`).
  2. Aggregator (`AGG-DEMO-01`) accepts listing (`PATCH /api/listings/{id}/accept`), records physical intake (`POST /api/listings/{id}/collect`), and pools into a consignment (`POST /api/consignments`).
  3. Buyer (`BUY-DEMO-01`) submits an initial offer (`POST /api/consignments/{cid}/buyer-orders`), which the Aggregator rejects (`REJECTED`), returning the consignment to procurement eligibility.
  4. Buyer submits an improved ₹2,450/q offer; duplicate concurrent `OFFER_PENDING` submission returns `409 Conflict`; Aggregator accepts (`ACCEPTED`); Buyer confirms delivery (`COMPLETED`, `10.0q`).
  5. Aggregator creates settlement (`POST /api/settlements`) and records full UPI payout (`POST /api/settlements/{sid}/payments`), transitioning settlement to `PAID`.
- **DB & Role State Assertions:** Verified SQLite `inventory_lots` ledger reflects `sold_qty_q == 10.0`, `available_qty_q == 0.0`, and Farmer `GET /api/settlements` shows `status == "PAID"`.

### B. Farmer → Storage Owner Lifecycle & Capacity Safety (`PASS`)
- **Path Verified (`test_stage3d2_cross_role_workflows_and_db_persistence`, `WF2`, `test_wave1_task3`):**
  1. Farmer requests 6q in `CHM-DEMO-1A` (`POST /api/storage/bookings`); chamber health endpoint reports `unreserved_free_q` decremented by `6.0q`.
  2. Storage Owner (`HUB-DEMO-01`) rejects request (`REJECTED`); capacity immediately restores to baseline (`unreserved_free_q == free0`).
  3. Second request progresses `REQUESTED` → `APPROVED` → `RECEIVED_IN_STORAGE` (`occupied_q` rises cleanly by `6.0q`, never double-deducted) → `RELEASED` (`occupied_q` restores to `0` added load; lot status advances to `READY_FOR_DISPATCH`).
- **Post-fix Finding Fixed During 3D:** Updated `_storage_hub_allowed_for_actor` in `backend/main.py` so demo org isolation (`HUB-DEMO-01` vs `HUB-DEMO-02`) stays airtight while legacy unowned production-mode chambers remain accessible in earlier unit tests (`test_connected_workflow.py`, `test_wave1_task3`).

### C. Farmer / Aggregator → Transporter & Shortage Discrepancy (`PASS`)
- **Path Verified (`test_stage3d2_cross_role_workflows_and_db_persistence`, `WF3`, `WF4_5`):**
  1. Transporter (`TRN-DEMO-01`) publishes 10q shared trip (`POST /api/trips`); Farmer books 6q; Transporter rejects booking -> truck `free_q` restores to `10.0q`.
  2. Pooled dispatch trip (`POST /api/transport/trips`) advances `ASSIGNED` → `DRIVER_ACCEPTED` → `PICKUP_STARTED` → `PICKED_UP` → `IN_TRANSIT` → `ARRIVED` → `DELIVERED` with `5.5q` received vs `6.0q` dispatched (`discrepancy_qty_q == 0.5`).
  3. Collective pooling (`WF4_5`) enforces crop/grade/destination matching, farmer consent before conversion (`409` on premature conversion, `403` on cross-farmer consent), and OR-Tools / greedy pooling fallback.

### D. Operator Oversight & Risk vs Incident Separation (`PASS`)
- **Path Verified (`test_stage3d2_cross_role_workflows_and_db_persistence`, `WF8`, `test_sz14`):**
  1. Biological RED freshness alerts do NOT automatically inflate `open_incidents`.
  2. Non-operators attempting to escalate operational incidents (`POST /api/operator/incidents`) receive `403 Forbidden`.
  3. Operator (`OPR-DEMO-01`) escalates delivery shortage (`POST /api/operator/incidents`) -> `open_incidents` increments `+1` -> resolves incident with explicit `status_reason` -> terminal reopen returns `409 Conflict`.

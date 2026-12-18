# SHELFZERO — PHASE 1 CROP JOURNEY AUDIT

**Branch:** `shelfzero/platform-upgrade`  
**Phase Status:** Phase 1 Verification Gates Passed  
**Subject Lot:** `LOT-DEMO-101` (`14.0q` Grade-A Tomato, `FRM-DEMO-01`) + fresh E2E `14.0q` Tomato lifecycle regression

---

## 1. Root-Cause Findings Resolved in Phase 1

1. **Consignment Hold Conversion Double-Deduction (`backend/inventory_service.py`)**
   - In `reserve_inventory_resource(..., resource_type="consignment", convert_from_collections=True)`, `need_from_res` previously used `max(0.0, qty - avail)`, leaving `4.0q` stuck in `reserved_qty_q` and subtracting another `4.0q` from `available_qty_q` whenever `avail >= qty`.
   - Resolution: Partitioned convertible holds into accepted/collected holds (`APPROVED`, `CONFIRMED`, `ACTIVE`) vs unaccepted `REQUESTED` holds so accepted/collected holds convert into consignment allocations before touching open stock, while unaccepted `REQUESTED` holds are only consumed if open stock cannot cover the remainder.

2. **Full-Lot Over-Dispatch & Storage Auto-Release on Consignment Trips (`backend/workflow_service.py`)**
   - Added `_resolve_trip_lot_qty_map` so `assign_transport_trip` and `update_transport_trip_status` operate on exact consignment item allocations (`4.0q`) rather than full lot quantity (`14.0q`).
   - Added automatic `STORAGE_RELEASED` release on consignment storage bookings when an assigned transport trip transitions into pickup/transit (`PICKED_UP`, `IN_TRANSIT`, `ARRIVED`), preventing stale `RECEIVED_IN_STORAGE` state after transport pickup.
   - Updated `get_lot_journey` to report truthful per-stage states (`completed`, `in_progress`, `pending`, `skipped`), `inventory_breakdown`, and `settlement_summary`, and exposed `inventory_breakdown` in `build_enriched_passport_view`.

3. **Pre-Delivery Settlement Over-Settlement Block (`backend/workflow_store.py`)**
   - Blocked `create_settlement` on unaccepted/rejected/cancelled buyer orders (`OFFER_PENDING`, `REJECTED`, `CANCELLED`).
   - Blocked `record_settlement_payment` from transitioning a settlement to `PAID` prior to buyer order delivery confirmation (`COMPLETED` or `PARTIALLY_FULFILLED`).

4. **Open-Stock Valuation & UI Display Consistency (`backend/state.py`, `frontend/src/pages/FarmerHomePage.tsx`, `frontend/src/components/farmer/FarmerSellBuyView.tsx`, `frontend/src/pages/QrPassportPage.tsx`)**
   - Extracted `_ensure_and_evaluate_lot` in `backend/state.py` so startup, live calibration, and `get_lot_decisions` evaluate `recommended_action` using `available_qty_q`.
   - Added `openQtyOf` and `openEstNetInr` in `FarmerHomePage.tsx` so hero totals (`19.0q` open / `₹53,214`) and lot cards (`10/14 q` open / `₹29,714` on `LOT-DEMO-101` + `9 q` / `₹23,500` on `LOT-DEMO-102`) agree across every view.
   - Rebuilt `LOT-DEMO-101` in `backend/demo_seed.py` around a physically conserved split (`10.0q` active in `CHM-DEMO-1A` + `4.0q` pooled/delivered via `CON-DEMO-01` -> `BUY-DEMO-01` with `STL-DEMO-01` pending `₹11,188` net due).

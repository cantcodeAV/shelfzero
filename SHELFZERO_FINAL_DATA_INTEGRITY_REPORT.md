# SHELFZERO — FINAL DATA INTEGRITY REPORT

**Branch:** `shelfzero/platform-upgrade`  
**Audit Date:** 2026-12-18

---

## 1. Unified Inventory & Lifecycle Fixes Verified

1. **`backend/inventory_service.py`:** Fixed `reserve_inventory_resource(..., resource_type="consignment")` when `convert_from_collections=True` so accepted/collected holds (`APPROVED`, `CONFIRMED`, `ACTIVE`) convert before touching `available_qty_q`, while unaccepted `REQUESTED` holds are only drawn when `available_qty_q` cannot cover the remainder. Preserved `PARTIALLY_DELIVERED` inventory status when active open stock remains (`> 0`).
2. **`backend/workflow_service.py`:** Added `_resolve_trip_lot_qty_map` so consignment transport dispatch/delivery mutates exact allocated consignment quantities (`4.0q`) rather than full lot quantity (`14.0q`); auto-releases storage holds upon pickup/transit (`STORAGE_RELEASED`); upgraded `get_lot_journey` (`stages`, `inventory_breakdown`, `settlement_summary`) and `build_enriched_passport_view` (`inventory_breakdown`).
3. **`backend/workflow_store.py`:** Blocked settlement creation on unaccepted/rejected/cancelled orders and blocked `PAID` settlement transition before buyer delivery confirmation (`COMPLETED` / `PARTIALLY_FULFILLED`).
4. **`backend/state.py` & `frontend/src/pages/FarmerHomePage.tsx`:** Extracted `_ensure_and_evaluate_lot` in `state.py` and `openQtyOf` / `openEstNetInr` in `FarmerHomePage.tsx` so remaining-stock valuation matches `available_qty_q` (`10/14 q` -> `₹29,714` on `LOT-DEMO-101`, `9 q` -> `₹23,500` on `LOT-DEMO-102`, total open stock `19.0 q` -> `₹53,214`).
5. **`backend/demo_seed.py`:** Rebuilt `LOT-DEMO-101` (`14.0q`) with conserved ledger accounting (`10.0q` in `CHM-DEMO-1A` open + `4.0q` pooled/delivered via `CON-DEMO-01`, `STL-DEMO-01` pending `₹11,188`).

---

## 2. Database Integrity & Protection

SHA-256 verification before and after resetting demo data (`shelfzero_demo.db`):
- `backend/data/shelfzero.db`: `5F3A4228424073CBD9B0BA28A6C949A3960A96348DCC1F24DB33AF48FB1264A3` (preserved untouched)
- `backend/data/shelfzero_pre_p2_backup.db`: `748FE0BC28EBBE11ECB6021B85CD89648CBC58EFE294B497670051E3CDE64CCD` (preserved untouched)
- `backend/data/shelfzero_demo.db`: `8FE33BCE4A2F010D5F720C4848CA39A281807E4EB525973D5FA3B2D73EB54BEF` (cleanly seeded; Playwright verification used isolated scratch DB copies)

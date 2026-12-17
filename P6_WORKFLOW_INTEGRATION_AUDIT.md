# SHELFZERO FINAL CROSS-ROLE WORKFLOW & USER-DECISION AUDIT

**Audit Date:** 2026-12-18  
**Branch:** `shelfzero/platform-upgrade`  
**Audit Scope:** Post-P6.3–P6.5 live integration testing across all 6 roles (13 isolated demo accounts), Workflows A–E, RBAC, persistence, EN/MR/HI parity, and 4 viewports.

---

## 1. Confirmed Defects Found & Fixed During Final Audit

1. **[HIGH — Inventory / Lot State Desync] `act_on_buyer_order()` (`backend/workflow_service.py:668-696`)**
   - **Defect:** Completing a Buyer Order updated `inventory_lots` (`sold_qty_q`) and traceability events, but left `state_mgr.lots[lot_id].status` as `'READY_FOR_DISPATCH'` instead of updating `'SOLD'` / `'PARTIALLY_SOLD'`.
   - **Fix:** Updated `act_on_buyer_order()` to compute remaining unsettled quantity and persist `lot_obj.status = "SOLD"` (or `"PARTIALLY_SOLD"`). **Verified live:** `LOT-DEMO-401` transitions cleanly to `SOLD`.

2. **[HIGH — Missing Farmer Booking Cancellation Control] (`backend/models.py:825`, `backend/state.py:3089`, `MyActivity.tsx`)**
   - **Defect:** Backend supported `PATCH /api/bookings/{booking_id}/status` (`REJECTED`) to cancel pending Farmer bookings and release reserved storage/transport capacity, but `FarmerActivityItem` omitted the booking ID (`ref_id`) and `MyActivity.tsx` exposed no cancellation button.
   - **Fix:** Added `ref_id: Optional[str] = None` to `FarmerActivityItem`, populated `ref_id=bkg.booking_id` for storage/transport entries, and added a localized `"Cancel"` button in `MyActivity.tsx` for `REQUESTED` bookings. **Verified live in Playwright.**

3. **[MEDIUM — Missing Pre-Commit User Confirmation Dialogs] (`FarmerStorageView.tsx`, `FarmerTransportView.tsx`, `MarketMatchingPage.tsx`, `StorageBookingsPage.tsx`)**
   - **Defect:** Clicking `"Book Storage"`, `"Book Shared Truck"`, or `"Confirm Offer"` immediately executed backend allocations without an intermediate confirmation summary, and Storage Owners could not re-assign a chamber upon approving workflow bookings.
   - **Fix:** Added confirmation `<Modal>` dialogs showing itemized cost, weight, duration/schedule, and editable allocation qty (`MarketMatchingPage`), plus chamber selection `<select>` in `StorageBookingsPage.tsx`. **Verified live (`storageModalShown: true`, `storageBookedOk: true`).**

4. **[MEDIUM — Collective Fleet Pool Exhausted in Demo Seed] (`backend/demo_seed.py:899-907`)**
   - **Defect:** Both demo vehicles (`v1`, `v2`) were pre-assigned to active trips at seed time (`available=False`), causing `POST /api/collectives/{id}/plan-transport` to reject all multi-farmer collectives with HTTP `409`.
   - **Fix:** Seeded an available 30q cooperative multi-drop vehicle (`Sahyadri Pooled Express MH-15-TR-103`, `available=True`, `TRN-DEMO-01`). **Verified live:** `routePlannedOk: true` and `convert-consignment` created a 12q pooled consignment across 2 consented farmers.

5. **[MEDIUM — Multilingual Language Context Lost Across Reloads] (`GlobalLanguageTranslator.tsx`)**
   - **Defect:** Choosing Marathi or Hindi reset to English (`useState('en')`) after full page reloads or hard URL navigation.
   - **Fix:** Persisted `shelfzero_language` in `localStorage` inside `SiteLanguageProvider` and expanded `i18n.ts` with confirmation modal and `QrPassportPage` timeline translations.

---

## 2. Live Cross-Role Workflow Verification Results (Isolated Demo DB)

| Workflow | Steps Executed & Verified Live | Result |
| :--- | :--- | :--- |
| **A. Farmer -> Buyer** | Harvest `LOT-DEMO-401` (6q) -> Buyer demand `DEM-7B33EA5D` -> Farmer `confirm-offer` (`COLLECTION_REQUESTED`) -> Aggregator collect & pool `CON-*` -> Buyer order -> Aggregator accept -> Buyer receipt (`COMPLETED`) -> Lot `SOLD` -> Settlement `SET-F004E25D` paid -> Public QR `HASH CHAIN VERIFIED` | **PASS** |
| **B. Farmer -> Storage -> Farmer** | Harvest `LOT-DEMO-402` (8q Potato) -> Storage options (`capBefore: 25q`) -> Booking (`capDuringReq: 17q` reserved) -> Storage Owner check-in (`STORED`, loc `CHM-DEMO-1B`, status `IN_STORAGE`) -> Check-out (`TAKEN_OUT`, status `READY_FOR_DISPATCH`, `capAfterRel: 25q`) | **PASS** |
| **C. Collective + Shared Transport** | 2 Farmers (`farmer.demo1` 5q + `farmer.demo2` 7q) -> Voluntary Collective -> Cross-farmer consent blocked (`403`) -> Both consent -> OR-Tools route planned (`30q` truck) -> Converted (`12q`, `2` farmer lots intact) + Standalone shared trip booking -> Accept -> Deliver | **PASS** |
| **D. Surplus Rescue** | At-risk lot `4q` -> Tier 2 rescue executed -> Repeat rescue blocked (`409`) | **PASS** |
| **E. Operator Oversight & RBAC** | Unauthenticated (`401`), forged `X-ShelfZero-Role` (`401`), cross-farmer lot plan (`403`), cross-storage hub edit (`403`), farmer accessing `/api/operator/incidents` (`403`), finalized order cancel (`409`), Operator incident queue accessible | **PASS** |

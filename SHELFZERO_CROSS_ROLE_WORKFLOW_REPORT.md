# SHELFZERO — PHASE 1 CROSS-ROLE WORKFLOW REPORT

**Branch:** `shelfzero/platform-upgrade`  
**Isolated Browser Verification (`scratch/phase1_verify.mjs`):** `19/19 PASS`, `0` runtime/console/5xx errors.

---

## 1. Cross-Role Verification Summary (`14q` Tomato Trace)

1. **Farmer (`FRM-DEMO-01`)**
   - `/farmer` (`phase1_farmer_home_1440.png`): Displays `2 batches · 19.0 q` open (`23.0q harvested · 4.0q sold/in-progress`), `Est. Net Return ₹53,214`, `LOT-DEMO-101` (`10/14 q`, `₹29,714`), `LOT-DEMO-102` (`9 q`, `₹23,500`).
   - `/decisions` (`phase1_farmer_sell_1440.png`): Displays `Tomato · 10/14 q` batch selector and open/harvested/pooled pills.
   - `/passport/LOT-DEMO-101` (`phase1_farmer_passport_1440.png`): Displays `9 of 10 milestones completed`, `Harvested 14 q`, `Available Open 10 q`, `Reserved / Pooled 0.0 q`, `In Transit 0 q`, `Delivered / Sold 4 q`, and `Payment & Deductions`: `Gross ₹12,600 · Net Due ₹11,188 · Balance Due ₹11,188 · Paid ₹0 (Pending Approval)`.
2. **FPO / Aggregator (`AGG-DEMO-01`)**
   - `/agg/listings` (`phase1_agg_1440.png`), `/agg/stock`, `/aggregator` (`phase1_agg_consignments_1440.png`): Shows collected `4.0 q` Tomato on `LOT-DEMO-101` and consignment `CON-DEMO-01` with settlement pending.
3. **Commercial Buyer (`BUY-DEMO-01`)**
   - `/buyer` (`phase1_buyer_1440.png`): Displays `Available Pooled Consignments (0)` (preventing duplicate bidding) and `Latest Contract Orders (1): Tomato · 4 q @ ₹3,150/q [Completed] Value ₹12,600`.
4. **Storage Owner (`HUB-DEMO-01`)**
   - `/store/details` & `/storage/bookings` (`phase1_storage_1440.png`): Displays `CHM-DEMO-1A` (`Used: 10.0 q`, `30.0 q free`, `55 q open of 65 q total`), matching the unreleased `10q` slice while `4q` booking shows released.
5. **Transporter (`TRN-DEMO-01`)**
   - `/transport/trips` (`phase1_transport_1440.png`): Displays `4.0 / 40.0 q` load (`Tomato 4q` manifest) with delivered trip history.
6. **Network Operator (`OPR-DEMO-01`) & Public QR**
   - `/command` (`phase1_operator_1440.png`): Displays live corridor map, active crop batches (`LOT-DEMO-101`, `LOT-DEMO-102`), and separates freshness risk alerts from open incidents.
   - `/public/verify/LOT-DEMO-101` (`phase1_public_verify_1440.png`): Displays `Hash Chain Verified`, redacted producer (`Verified Smallholder (Private)`), quality inspection, storage/transport/order receipts, and cryptographic scope notice.

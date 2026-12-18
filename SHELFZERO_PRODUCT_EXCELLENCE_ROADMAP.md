# ShelfZero — Product Excellence Roadmap

**Target:** Elevate every route and cross-role workflow from baseline visual redesign (~7/10) to competition-grade operational & UX excellence.

## Execution Waves

### Wave 1 — P0 & P1 Functional & Integrity Fixes (Highest Priority)
1. **PEI-P0-01 (`FarmerStorageView.tsx` + backend guard check):** Prevent accidental booking of biologically unsafe chambers (chilling injury `< 10°C` for tomatoes, ethylene/odor incompatibility) with explicit UI gating + distinct danger callout.
2. **PEI-P0-02 (`RescueNetworkPage.tsx` + `CropVisual.tsx`):** Add `ConfirmationDialog` before executing rescue/disposal actions and fix `/images/potato.jpg` eager load reliability on `/rescue`.
3. **PEI-P1-01 (`TransporterBookingsPage.tsx`):** Unify System A (`listTransportBookings`) and System B (`getOwnerTransportBookings`) transport requests so `TRN-DEMO-01` immediately sees and manages pooled consignment/farmer trips (`BOOKED` → `IN_TRANSIT` → `DELIVERED`).
4. **PEI-P1-02 (`AggregatorStockPage.tsx`):** Surface `COLLECTED` batches on `My Stock & Sales` so FPOs can seamlessly act on freshly collected farmer lots without hitting a false empty state.
5. **PEI-P1-03 (`FarmerSellBuyView.tsx`):** Sync Step 3 `Compare & Decide` explanation with the farmer's selected destination buyer/mandi (eliminate false `"Lasalgaon"` text when Panvel/Pune/Buyer is chosen) and explain `₹0` hold-and-sell spoilage risks clearly.
6. **PEI-P1-04 & PEI-P1-05 (`VerifyPage.tsx` & `QrPassportPage.tsx`):** Replace misleading chart empty baselines with annotated modeled callouts, separate cryptographic `"Hash Chain Verified"` wording from physical safety claims, and label modeled counterfactual savings honestly.

### Wave 2 — Farmer Inner Workflow Streamlining & Experience Elevation
- **PEI-P2-01 & PEI-P2-02:** Collapse redundant bottom `MyActivity` logs by default across `/decisions`, `/storage`, `/dispatch` (`humanize` raw `AT_RISK`/`AT_HUB` badges), and sort transport shared trucks by compatibility (`Compatible` first).
- Visual polish pass across `DecisionsPage`, `StoragePage`, `DispatchPage`, `VerifyPage`, and `QrPassportPage` using our warm `#F8F7F2` / `#134E2E` editorial & `JetBrains Mono` numerical grammar.

### Wave 3 — Business Inner Workspaces & Operator Sub-Pages
- **PEI-P2-03 (`AggregatorPage.tsx`):** Rebuild Section 3 Buyer Offer composer with full labels, clean `₹/q` width, live total amount preview, and confirmation dialog.
- **PEI-P2-04 (`OperationalAnalyticsPage.tsx`):** Make the 15-row SQL provenance dictionary expandable/collapsible on demand and assign high-contrast chart series colors (`Harvested`, `Available`, `Sold`).
- **PEI-P3 (`FarmerLoginPage.tsx`, `AggregatorStockPage.tsx`):** Typography alignment & FPO pipeline telemetry parity.

### Wave 4 — Adversarial 15-Category QA, Independent Critique Loop & Final Deliverables
- Run adversarial Playwright & pytest suites covering negative inputs, cross-role isolation, concurrency, 13 demo accounts, EN/MR/HI, keyboard/focus navigation, and 6 responsive viewports (`360×800` → `1920×1080`).
- Capture BEFORE/AFTER screenshots of all modified inner workflows, perform visual critique, publish `SHELFZERO_VISUAL_QUALITY_SCORECARD.md`, role reports, and `SHELFZERO_PRODUCT_EXCELLENCE_MASTER_REPORT.md`, and leave continuous localhost healthy.

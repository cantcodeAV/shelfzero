# ShelfZero — Final Role UX & Responsive Acceptance Report (Stage 4)

**Branch:** `shelfzero/platform-upgrade`  
**Audit Date:** 2026-12-18  

---

## 1. Inspected Screenshots & Role Acceptance

All 15 screenshots were captured from the live Playwright Chromium session (`pw_closure.db` isolated copy on `:8000` / `:5173`) with **0 console errors**, **0 page errors**, and **0 HTTP 5xx responses**:

| Role / Screen | Closure Screenshot | Baseline Reference | Observed Visual & Functional Verification |
|---|---|---|---|
| **Farmer Home (Desktop)** | `closure_01_farmer_home.png` | `phase2_after_01_farmer_home_1440.png` | Clean forest-green hero (`5 batches · 24.0 q`, `Est. Net ₹70,230`), urgency triage banner (`Sell Immediately` / `Find Storage`), 5 primary sidebar links, visual crop cards with temperature & freshness rings. |
| **Farmer Sell My Crop (Desktop)** | `closure_02_farmer_sell.png` | `phase2_after_04_farmer_sell_1440.png` | Visual crop + batch selector (`Harvested: 9q · Available Open: 9q · Reserved / Pooled: 0.0q`), 7-day risk guide explicitly labeled `HISTORICAL ARCHIVE (30 OCT 2025)`, explicit `Stale Snapshot` disclaimer separating corridor reference quotes from committed buyer offers. |
| **Farmer Payments & Record** | `closure_03_farmer_passport.png` | `phase2_after_05_farmer_passport_1440.png` | Shows **10 of 10 milestones completed** (`Harvest registered` -> `Paid in full`) for `LOT-DEMO-402`, clean QR card, and exact disjoint ledger strip (`Harvested 14 q | Available Open 4 q | Comm. Sold 10 q | Rescued 0 q`). |
| **Market Matching** | `closure_04_market_matching.png` | `hardening_after_07_matching.png` | Explicit `Mandi quotes != buyer demand · No auto-allocation` pill, `Verified Buyer Demands (0)` separated cleanly from `Alternative Commercial & Processing Channels`, transparent gross/transport/handling/spoilage-loss deductions (`Est. Net`). |
| **Digital Twin** | `closure_05_digital_twin.png` | — | Dark Operator shell, filter bar, explicit provenance bar (`LIVE_REAL`, `HISTORICAL_AND_OSRM_GEO`, `SIMULATED`, `MODELED_PREDICTION`), fitted Leaflet corridor map, separate bottlenecks/hotspots vs supply-vs-demand counts. |
| **Surplus Rescue Network** | `closure_06_rescue_network.png`, `closure_06b_rescue_safety_queue.png` | `hardening_after_05_rescue.png` | Truthful totals (`At-Risk: 49.5q`, `Confirmed Recovered: 7.0q`, `₹12,797.75`, `Audited Spoilage: 1q`), 13 capacity cards (`BUY-T3-01` showing `112q free / Used 8q / 120q`), lot cards showing `Permitted:` states, inspection attribution, blocked infeasible reasons, and conditional Tier 5 disposal actions. |
| **Aggregator Workbench** | `closure_07_aggregator.png` | `phase2_after_06_aggregator_1440.png` | Role-specific workflow header (`1. Incoming Listings` -> `2. Collected Stock` -> `3. Consignments & Payouts`) and live corridor rate card. |
| **Commercial Buyer Portal** | `closure_08_buyer.png` | `phase2_after_07_buyer_1440.png` | Role-specific procurement tabs, open requirements, direct requirement creation form, and confirmed delivery receipts (`ORD-A77D6942 · Tomato · 10 q @ ₹2,550/q · Completed`). |
| **Storage Owner Bookings** | `closure_09_storage.png` | `phase2_after_08_storage_1440.png` | Shows facility load (`11.0 / 65.0 q`), pending request action (`Confirm stored` / `Reject`), and historical `Released` / `Received In Storage` consignment bookings including `BKG-6A139E81 (4q)`. |
| **Transporter Workspace** | `closure_10_transporter.png` | `phase2_after_09_transport_1440.png` | Route map + active fleet load utilization (`10%`, `4.0 / 40.0 q`), trip pickup window, tariff breakdown, and produce manifest. |
| **Operator Analytics** | `closure_11_analytics.png` | `hardening_after_10_analytics.png` | Reconciled equation parity (`Harvested (298.5q) = Available (266.5q) + Reserved (0q) + Allocated (10q) + Dispatched (0q) + Sold (14q) + Rescued (7q) + Spoilage (1q) · Returned Flow: 0q`), `Ledger Reconciled (0.0q delta)`, separated Commercial Paid (`₹23,190`) vs Rescue Recovered (`₹12,797.75`). |
| **Public QR Verification** | `closure_12_public_verify.png` | — | Privacy redaction active (`Verified Smallholder (Private)`), explicit cryptographic-vs-physical verification scope notice, 27 traceable events for `LOT-DEMO-402`. |
| **Mobile Farmer (`390×844`)** | `closure_m1_farmer_home.png`, `closure_m2_farmer_sell.png` | — | Clean single-column layout, bottom 5-tab bar (`Home`, `Sell`, `Storage`, `Transport`, `Record`), readable touch targets, zero horizontal clipping. |

---

## 2. Responsive, Multilingual, Performance & Accessibility Checks

- **6-Viewport Overflow Matrix (`/farmer`):** `360×800`, `390×844`, `768×1024`, `1024×768`, `1440×900`, `1920×1080` -> **All 6 Verified PASS** (`scrollWidth === innerWidth` at every viewport, 0px overflow).
- **Multilingual Switching (`390×844` via header dropdown):**
  - Marathi (`mr`): **Verified PASS** (`scrollW=390, innerW=390`, Devanagari rendered cleanly: `१ मुख्य विक्री साठा वाहतूक नोंद शेतकरी ओळखपत्र`).
  - Hindi (`hi`): **Verified PASS** (`scrollW=390, innerW=390`, Devanagari rendered cleanly: `१ होम बेचें भंडार परिवहन रिकॉर्ड किसान पहचान`).
  - English (`en`): **Verified PASS**.
- **TomatoPhotoCheck Safeguard UI (`TomatoPhotoCheck.tsx`):** Verified live in browser wizard (`photoSafeguard=true`, `"Experimental · Model-Assisted Only"` and `"Manual inspection required"` visible).
- **Image & Route Loading (`/`):** Verified `1` eager above-the-fold hero image + `3` lazy below-the-fold images (`broken=0`); React `lazy()` route splitting active (`vite` chunks verified).
- **Keyboard & Dialog Spot Checks:** Verified `Tab` focus activation and `Escape` dismissal cleanly; full assistive-technology screen-reader walkthrough (NVDA/JAWS) was **Not tested**.

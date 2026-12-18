# ShelfZero — Milestone 2 Cross-Role Acceptance Report

**Branch:** `shelfzero/platform-upgrade`  
**Isolated Test Database:** `scratch/pw_m2.db` (copied from `shelfzero_demo.db`; protected workspace DBs untouched)  
**Verified Accounts:** All 13 isolated demo accounts (`FRM-DEMO-01..03`, `AGG-DEMO-01..02`, `BUY-DEMO-01..02`, `HUB-DEMO-01..02`, `TRN-DEMO-01..02`, `OPR-DEMO-01..02`)

---

## 1. Role-by-Role Acceptance Summary

| Role | Primary Routes Inspected | Visual & Workflow Verification | Evidence |
|---|---|---|---|
| **Farmer (`FRM-DEMO-01`)** | `/farmer`, `/decisions`, `/storage`, `/dispatch`, `/passport` | Editorial forest hero displays open stock, estimated net return, and live paid/due settlements; active unsold batches separated from completed/rescued lots; risk pills carry non-color icons (`alert`/`info`/`check`); Sell Step 3 shows explicit gross-to-net fee math; Storage & Transport display `MetricStrip` economics & shared vs solo savings; Passport displays 6-bucket ledger `MetricStrip` + QR verification | `m2_wave1_farmer_home_mobile.png`, `m2_wave1_farmer_home_mr_mobile.png`, `m2_wave1_farmer_sell.png`, `m2_wave1_farmer_storage.png`, `m2_wave1_farmer_transport.png`, `m2_wave1_farmer_passport.png` |
| **FPO / Aggregator (`AGG-DEMO-01`)** | `/agg/listings`, `/agg/stock`, `/aggregator` | Removed `data-no-translate="true"` blocker on `ProviderSidebar`; full EN/MR/HI sidebar translation verified; added `MetricStrip` across Listings, Stock & Sales, and Consignments & Payouts; explicit `All Stock \| Ready to Sell \| Sold` segmented filter reconciles active vs sold quintals | `m2_wave0_provider_mr.png`, `m2_wave0_provider_hi.png`, `m2_wave2_agg_listings.png`, `m2_wave2_agg_stock.png`, `m2_wave2_agg_workbench.png` |
| **Commercial Buyer (`BUY-DEMO-01`)** | `/buyer`, `/matching` | Replaced dark green header strip with Hybrid Light `MetricStrip` matching stakeholder visual system; added `Cards \| Compare Table` (`DataTable`) view toggle for side-by-side pooled consignment evaluation; upgraded Procurement Ledger Feed to sortable paginated `DataTable` | `m2_wave2_buyer_cards.png`, `m2_wave2_buyer_table.png`, `m2_wave2_buyer_mobile.png` |
| **Storage Owner (`HUB-DEMO-01`)** | `/store/details`, `/store/bookings` | Added facility `MetricStrip` (`Total`, `Occupied`, `Reserved`, `Free` with `REAL_WAVEFORM_REPLAY` telemetry provenance), proportional occupancy bar, interactive chamber cards, and `SegmentedControl` status filtering on Bookings | `m2_wave3_storage_details.png`, `m2_wave3_storage_bookings.png` |
| **Transporter (`TRN-DEMO-01`)** | `/transport/trips`, `/transport/bookings` | Added light-precision `MetricStrip`, sticky Nashik-Pune/Mumbai route map beside trip manifests, and 360px-safe `PageHeader` wrapping for org pill + back link | `m2_wave3_transport_trips.png`, `m2_wave3_transport_bookings.png`, `m2_final_transport_mobile_fixed.png` |
| **Network Operator (`OPR-DEMO-01`)** | `/command`, `/analytics`, `/notifications`, `/twin`, `/rescue` | Obsidian dark cockpit `MetricStrip` distinguishes `Freshness Alerts` (`Modeled estimate`) from `Open Incidents`; dominant interactive `AgriRadarMap` + 4-tab Command Rail; Analytics ledger `MetricStrip` reconciles `0.0q delta` across commercial sold & rescued buckets | `m2_final_operator_command.png`, `m2_final_operator_analytics.png`, `m2_final_digital_twin.png`, `m2_final_rescue.png`, `m2_final_operator_mobile.png` |

---

## 2. End-to-End & Security Rehearsal Verification

- **Commercial Workflow Rehearsal (`verify_m2_final.mjs` on isolated `pw_m2.db`):** Created `LOT-DEMO-403` (12q Tomato) as `FRM-DEMO-01` -> collected 8q as `AGG-DEMO-01` -> pooled `CON-25A39B62` -> placed & accepted `ORD-4F3F8DA1` -> confirmed completion as `BUY-DEMO-01` -> verified unauthenticated public QR page `/public/verify/LOT-DEMO-403`.
- **RBAC Cross-Role Isolation:** Verified `403 Forbidden` responses on `/api/operator/overview` for all 5 non-operator demo roles (`FRM-DEMO-01`, `AGG-DEMO-01`, `BUY-DEMO-01`, `HUB-DEMO-01`, `TRN-DEMO-01`).
- **Human Confirmation Preservation:** All consequential operations retain explicit modal confirmation (`ConfirmationDialog`) or multi-step review controls (`AI recommends; user decides`).

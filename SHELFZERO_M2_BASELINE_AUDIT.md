# ShelfZero — Milestone 2 Baseline Product & UX Audit (Wave 0)

**Branch:** `shelfzero/platform-upgrade`  
**Audit Date:** 2026-12-18  
**Scope:** Complete internal application inventory across all 6 roles, flagship experiences, navigation, typography, responsive behaviour, localization, and baseline screenshots (`closure_*.png`).

---

## 1. Discovered Routes & Component Inventory

| Workspace / Route | Primary Component | Current Responsibilities |
|---|---|---|
| `/` | `PublicHomePage` | Public landing showcase (preserved intact per scope) |
| `/login` | `FarmerLoginPage` + `DemoExplorerPanel` | Authentication + 13 isolated demo account switcher |
| `/public/verify`, `/public/verify/:lotId` | `PublicVerifyPage` | Unauthenticated QR hash-chain & redacted custody verification |
| **Farmer (`/farmer`)** | `FarmerHomePage` / `FarmerLitePage` | Farmer home, Next Best Action, harvest registration wizard (`TomatoPhotoCheck`), active batches |
| **Farmer Sell (`/decisions`)** | `DecisionsPage` -> `FarmerSellBuyView` | Crop/batch selector, 7-day MarketRiskCard, mandi/buyer/aggregator comparison |
| **Farmer Storage (`/storage`)** | `StoragePage` -> `FarmerStorageView` | Facility comparison, compatibility, duration pricing, storage booking |
| **Farmer Transport (`/dispatch`)** | `DispatchPage` -> `FarmerTransportView` | Shared vs solo truck comparison & transport booking |
| **Farmer Payments & Record (`/passport`, `/passport/:lotId`)** | `QrPassportPage` + `MyActivity` | 10-stage journey tracker, consent controls, QR code, settlement balance |
| **Aggregator (`/agg/listings`, `/agg/stock`, `/aggregator`)** | `AggregatorListingsPage`, `AggregatorStockPage`, `AggregatorPage` | Incoming farmer requests, stock/mandi reference, consignments, buyer orders & settlements |
| **Buyer (`/buyer`)** | `BuyerPortalPage` | Consignment catalog, direct demand bench, orders & receipts, procurement ledger |
| **Storage (`/store/details`, `/store/bookings`)** | `StorageDetailsPage`, `StorageBookingsPage` | Facility overview, chamber temperature/capacity, booking accept/receive/release |
| **Transporter (`/transport`, `/transport/trips`, `/transport/bookings`)** | `TransportPage`, `TransporterTripsPage`, `TransporterBookingsPage` | Shared trips, vehicle management, dispatch & delivery receipt confirmation |
| **Operator (`/command`, `/twin`, `/analytics`, `/weather`, `/simulator`, `/notifications`, `/impact`)** | `CommandCenter`, `DigitalTwinPage`, `OperationalAnalyticsPage`, `WeatherIntelligencePage`, `SimulatorSandboxPage`, `NotificationsGovernancePage`, `VerifyPage` | Map-first control tower, digital twin, KPIs, weather, simulator, incident lifecycle |
| **Cross-Role Flagships (`/intelligence`, `/matching`, `/collectives`, `/rescue`, `/advisor`)** | `LotIntelligencePage`, `MarketMatchingPage`, `CollectivesPage`, `RescueNetworkPage`, `AiAdvisorPage` | Q10 intelligence, market matching, OR-Tools pooling, 4-tier + disposal rescue, explainable advisor |

---

## 2. Baseline Visual, Functional & Localization Findings

1. **Fragmented Shared Primitives & Hand-Rolled KPI Strips:**
   - Nearly every role page (`OperationalAnalyticsPage`, `RescueNetworkPage`, `BuyerPortalPage`, `AggregatorPage`, `StorageBookingsPage`) hand-rolls bordered `grid-cols-... divide-x` containers, inline alert boxes (`rounded-[14px] border border-brick...`), and unpaginated tables instead of shared `MetricStrip`, `ToastBanner`, `Breadcrumbs`, and `Pagination` components.
2. **Localization Gap Across Provider & Operator Shells:**
   - `ProviderSidebar.tsx` explicitly set `data-no-translate="true"`, preventing Marathi (`mr`) and Hindi (`hi`) translation across Aggregator, Buyer, Storage, and Transporter navigation rails.
   - `utils/i18n.ts` lacked phrase coverage for Milestone 2 role workbenches (e.g., Buyer Demand Bench, Consignments & Payouts, Facility Management, Operator Control Tower, Surplus Rescue safety states).
3. **Farmer Workflow Clarity & Pending Financial Visibility (`closure_01`, `closure_02`, `closure_03`):**
   - `FarmerHomePage` hero displays Open Stock & Estimated Net Return, but lacks an immediate at-a-glance **Pending / Received Payout** indicator and mixes `0/8q` settled/rescued lots (`LOT-DEMO-403` showing `EST. NET ₹0`) directly into active harvest priority cards without clear disposition badges.
   - `FarmerSellBuyView` ("Today's Rates & Where to Sell") renders long comparison lists (`APMC Mandis | Direct Buyers | Aggregators`) without clear top "Recommended Choice" vs "Other Options" visual separation or inline expected deduction breakdown before confirmation.
   - `FarmerHomePage` inline harvest/batches lack progressive step orientation and concise status summaries on mobile (`closure_m1`).
4. **Aggregator Information Overload (`ProviderSidebar` + `AggregatorPage` + `AggregatorStockPage`):**
   - `ProviderSidebar` renders 12 navigation items in 3 groups for Aggregator (excessive cognitive load for daily consolidation work), and `AggregatorStockPage` displayed `"0 active · 0.0q (1 sold)"` while missing quick linkage to FPO consignments & farmer settlements on a single operational flow.
5. **Buyer Workspace (`closure_08_buyer.png`):**
   - Procurement Ledger Feed (`13`+ rows) lacks pagination; supply comparison tables vs card grids can be elevated into scannable comparison rows showing asking/offered rate, grade, distance/location, seller org, and remaining qty side-by-side.
6. **Storage & Transporter Field Usability (`closure_09_storage.png`, `closure_10_transporter.png`):**
   - Storage bookings uses unstyled summary strip & inline status buttons without chamber temperature/capacity context right beside each pending booking.
   - Transporter split across `/transport` (fleet assignment + dispatch), `/transport/trips` (shared corridor trips), and `/transport/bookings` (mobile acceptance & POD); mobile field-driver ergonomics (one-tap step progression + proof capture + earnings summary) need stronger hierarchy and consistency.
7. **Operator Command Center (`CommandCenter.tsx` & `closure_05_digital_twin.png`):**
   - Two overlapping map experiences (`/command` vs `/twin`) exist; `/command` should clearly lead with an operational dark map-first cockpit, crisp incident/risk separation (`Risk Alerts` vs `Confirmed Open Incidents`), and unified action triage, while `/twin` serves as deep inventory-to-demand network state inspection.
8. **Accessibility & Interactive States:**
   - Missing `<nav aria-label="Breadcrumb">` on multi-depth pages (`/intelligence/:lotId`, `/passport/:lotId`, `/agg/stock`, `/store/bookings`, `/transport/trips`).
   - Full assistive-technology screen-reader walkthrough remains untested (keyboard `Tab`/`Escape`/focus rings verified in Wave 0 baseline).

---

## 3. Baseline Component Reuse Plan

- **Retain & Polish:** `Button`, `Card`, `ConfirmationDialog`, `CropVisual`, `DataTable` (upgrade with pagination), `EmptyState`, `ErrorState`, `Field`, `FreshnessGauge`, `Icon`, `Input`, `Modal`/`Drawer`, `PageHeader`, `ProvenanceBadge`, `SearchableSelect`, `Select`, `Skeleton`, `StatusBadge`, `StatusPill`, `Tabs`, `Tooltip`, `AgriRadarMap`, `MarketRiskCard`, `TomatoPhotoCheck`.
- **Add New Shared Primitives:** `Breadcrumbs`, `MetricStrip`, `Pagination`, `ToastBanner`, `SegmentedControl`.

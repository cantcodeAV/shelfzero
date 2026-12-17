# ShelfZero P4.0 — Comprehensive Frontend Audit & Redesign Blueprint

**Branch:** `shelfzero/platform-upgrade`  
**Audit Date:** 2026-12-17  
**Scope:** Read-only code + live Playwright browser baseline audit (`1440x900` desktop + `390x844` mobile) across all 26 page files, 31 component modules, routing, state/auth context, styling tokens, charts, maps, i18n, and P2/P3 screens.  
**Preserved Handover:** `SHELFZERO_PROJECT_HANDOVER.md` untouched. Zero UI code edits made during P4.0.

---

## 1. Executive Summary & Top Critical Defects Found

Visual pixel inspection and static analysis revealed **8 critical usability, functional, and architectural issues** that P4.1–P4.5 must resolve alongside visual transformation:

1. **Operator Top-Bar Navigation Severely Clipped (`CrisisSimulatorBar.tsx`):** On a standard `1440x900` desktop viewport, the pill container in the Operator header clips `OPERATOR_NAV_ITEMS` after 2.5 items (`Control Tower | Analytics | Wea...`). All 10 remaining operator screens (`/simulator`, `/advisor`, `/notifications`, `/twin`, `/intelligence`, `/matching`, `/collectives`, `/rescue`, `/passport`, `/impact`) are hidden inside an overflow scroll box with no scrollbar cue. Also contains dead code (`item.to === '/'` red-badge check) since `/` is not in `OPERATOR_NAV_ITEMS`.
2. **Broken `<Card title="...">` Prop Across 4 P3 Pages (`components/ui/Card.tsx`):** `Card` spreads `...rest` onto `<div>`, so passing `title="..."` renders a native HTML hover tooltip instead of a visible section heading. Section headings are completely invisible on `WeatherIntelligencePage`, `SimulatorSandboxPage`, `OperationalAnalyticsPage`, and `AiAdvisorPage`.
3. **Rules-of-Hooks Crash Risks (`StoragePage.tsx:21`, `DispatchPage.tsx:10`):** Both pages return early (`if (productRole === 'farmer') return ...;`) *before* calling `useState`, `useEffect`, `useLotDecisions`, and `useDispatchPooling`. Switching roles on `/storage` or `/dispatch` crashes React with a hook-order mismatch.
4. **Farmer `/decisions` Missing Step 1 Selector (`FarmerSellBuyView.tsx`):** Renders `"2. Where to Sell (Mandi / Buyers / Aggregators)"` directly with zero batch/crop switcher in JSX, locking multi-crop farmers onto `myBatches[0]`.
5. **Broken Role & Org Switcher Traps:**
   - All 4 provider workspaces render a `"Viewing as"` `<select>` whose selection is silently overridden by `authSession.org_id` when signed in (`dead/no-op UI`).
   - `CommandCenter`'s Action Queue buttons (`"Switch to aggregator"`, `"Switch to storage"`) call `setRole()`, which is ignored when `authSession.role` takes precedence in `ShelfZeroContext.tsx`.
   - `StorageBookingsPage.tsx` keeps an `"Accept"` toggle (`acceptedIds`) only in volatile React state (lost on refresh) and reports `(0q free)` on `FarmerBookingRecord` cards while `StorageDetailsPage` shows `51 q` available.
   - `StorageDetailsPage.tsx` refetches `loadSettings()` on every 2-second WebSocket `tickCount`, silently overwriting unsaved tariff/crop edits.
6. **Farmer Mobile Header Clipping & Crowded 13-Link Sidebar:**
   - At `390x844`, the Farmer mobile greeting banner top is clipped behind the sticky header bar, and the 4 quick-action buttons tighten horizontally.
   - `FarmerSidebar.tsx` lists 13 routes, 9 of which are hardcoded English (`Lot Intelligence`, `What-If Simulator`, `Surplus Rescue`, `Buyer Matching`, `Collectives`, `Alert & Trust Center`) inside a `data-no-translate="true"` sidebar, exposing engineering concepts cleanly unsuitable for farmers.
7. **Farmer Jargon Leaks & Unexplained Visualizations:**
   - `QrPassportPage` shows farmers `"Cryptographic Verification Scope: SHA-256..."`, `"Root Lot"`, `AT_RISK (RED)`, `NOT_SETTLED`.
   - `AvailabilityChart.tsx` lacks `<Legend />`, lacks a label on its glut `ReferenceLine`, and omits loading/error/empty states.
   - `LotDigitalTwinDrawer.tsx` silently synthesizes fake `T-3`/`T-2` telemetry points without any estimated badge, and `LotIntelligencePage.tsx` plots °C temperature on the same Y-axis scale as 300h+ shelf life (flattening temperature curves).
   - `AgriRadarMap.tsx` legend marks Markets as `●` whereas rendered markers are squares (`APMC`), and omits Secondary Buyer (`B`) markers.
8. **Zero Dark-Theme Architecture (`tailwind.config.js`, `index.css`):** Hardcoded light olive-cream colors (`#F7F5E9`, `#FCFBF7`, `#E4E2D5`, `#2D6A3E`, `#1E4D2B`) are scattered across JSX, Leaflet `.leaflet-*` rules, and inline HTML strings (`DivIcon`s) rather than semantic CSS custom properties capable of Hybrid Dark (Operator) + Light (Farmer/Business) theming.

---

## 2. Complete Route & Page Inventory (26 Pages, 30 Routes)

| Route | Component | Intended User | Actual Purpose & Data Sources | Visual / UX / Functional Issues |
|---|---|---|---|---|
| `/` (role-switched) | `FarmerHomePage` / `AggregatorListingsPage` / `BuyerPortalPage` / `StorageDetailsPage` / `TransporterTripsPage` / `CommandCenter` | Active role home | Switches home workspace by `productRole` (`App.tsx:54`) | Unauthenticated demo/non-demo users see `FarmerLoginPage`. |
| `/farmer` | Redirect -> `/` (farmer) or `FarmerLitePage` | Legacy farmer view | Legacy intake + `TomatoPhotoCheck` + WhatsApp messages (`useFarmerActions`) | **Duplicate** of `/` harvest intake, yet holds `TomatoPhotoCheck` which is missing from `FarmerHomePage`! `logHarvest` errors unshown. |
| `/decisions` | `DecisionsPage` -> `FarmerSellBuyView` or operator market desk | Farmer / Operator | Farmer: mandi/buyer compare + `MarketRiskCard`. Operator: `RealDataIntelligencePanel` + embedded `DispatchPage` | Farmer view **missing Step 1 crop/batch selector**; hardcoded `- 200` transport math. Operator view embeds entire `DispatchPage` inline creating massive density. Checks `role` instead of `productRole`. |
| `/storage` | `StoragePage` -> `FarmerStorageView` or operator/provider view | Farmer / Storage / Operator | Farmer: `getStorageOptions`, `createFarmerStorageBooking`. Business: chambers, bookings, 6-tier Q10 compare, `ColdChainHeatMap` | **Hooks order crash bug** on early return (`L21`). Exposes `zecc`/raw status enums (`RECEIVED_IN_STORAGE`), swallows booking fetch errors. |
| `/dispatch` | `DispatchPage` -> `FarmerTransportView` or pooling desk | Farmer / Operator | Farmer: shared trips + solo estimator. Operator: `useDispatchPooling` CVRPTW optimizer | **Hooks order crash bug** (`L10`). Exposes `FEFO` jargon, ignores pooling errors, no empty states. Also **embedded inside `/decisions`**. |
| `/transport` | `TransportPage` | Transporter / Operator | Vehicle planner, trips lifecycle, delivery receipt (`listTrips`, `createTrip`, `createVehicle`) | **Duplicate** of `/transport/trips` & `/transport/bookings`; **unreachable** from all sidebars (`Farmer`, `Provider`, `Operator`). |
| `/passport`, `/passport/:lotId` | `QrPassportPage` | Farmer / Operator | 10-stage journey, QR preview, privacy consent, hash audit (`usePassport`, `getLotJourney`, `getEnrichedPassport`) | Exposes SHA-256 cryptography notice, `AT_RISK (RED)`, `NOT_SETTLED` to farmers. Checks `role` instead of `productRole`. |
| `/impact`, `/verify` | `VerifyPage` | Operator / Impact viewer | Horizon counterfactual (`KpiStrip`, Recharts `BarChart`, ledger table) (`getHorizonLedger`) | **Duplicate routes** (`/impact` & `/verify`). Raw `AT_RISK` status; reachable from Farmer home fallback tile. |
| `/command` | `CommandCenter` | Network Operator | Cross-role counts, action queue, incident desk, `AgriRadarMap`, lots (`getOperatorOverview`, `listIncidents`) | **Light-only** (needs P4.1 Dark Theme). 10 tiles in `lg:grid-cols-8` leaves 6 empty cells. `"Switch to ..."` buttons are **dead no-ops** under demo/auth tokens. `KpiStrip` unmounted. |
| `/agg/listings` | `AggregatorListingsPage` | Aggregator | Accept/reject/collect farmer `ListingRecord`s (`getAggregatorListings`) | `"Viewing as"` dropdown is dead when authenticated as org. Missing initial loading state. |
| `/agg/stock` | `AggregatorStockPage` | Aggregator | Sell stock, check mandi benchmarks, book storage/transport | Parallel model vs `/aggregator`. Storage/transport modal lacks loading/empty/a11y dialog attrs, hardcodes `duration_days: 7`. |
| `/aggregator` | `AggregatorPage` | Aggregator | Collection Requests -> Consignments -> Buyer Orders -> Settlements (`/api/collection-requests`, `/api/consignments`, `/api/settlements`) | **741-line monolithic duplicate/parallel system** vs `/agg/listings`+`/agg/stock`. Truncated sidebar label (`Consignments & S...`). Consignment lot picker silently slices to `.slice(0, 9)` and uses non-keyboard `<div>`s. |
| `/buyer` | `BuyerPortalPage` | Buyer | Browse consignments, place offers, confirm receipt/dispute, post/manage demands (`listConsignments`, `listBuyerOrders`, `listBuyerDemands`) | Sidebar label truncates (`Buyer Portal & Or...`). `PARTIALLY_FULFILLED` status handler has no UI button. Tight inline order inputs on mobile. |
| `/store/details` | `StorageDetailsPage` | Storage Owner | Hub capacity overview & per-crop settings (`getHubSettings`, `updateHubSettings`) | **2s WS `tickCount` overwrites unsaved tariff/crop edits!** Dead `"Viewing as"` select when org-authenticated. |
| `/store/bookings` | `StorageBookingsPage` | Storage Owner | Review `FarmerBookingRecord` & `StorageBookingRecord` (`getHubBookings`, `listStorageBookings`) | Two booking lists cleanly split, but `Accept` button only updates volatile React state; `EmptyState` shows above non-empty second list; ignores `reserved_q` on card free-capacity check. |
| `/transport/trips` | `TransporterTripsPage` | Transporter | Create & edit shared/solo trips (`getOwnerTrips`, `createSharedTrip`) | Hardcodes default trip date `'2026-12-17T07:00'`, driver `'Raju Shinde'`, and 4 static APMCs. Allows double submit (no `busy` flag). |
| `/transport/bookings` | `TransporterBookingsPage` | Transporter | Accept/reject transport bookings & update transit state (`getOwnerTransportBookings`, `updateBookingStatus`) | Dead `"Viewing as"` dropdown under auth org. Clean list otherwise. |
| `/intelligence`, `/intelligence/:lotId` | `LotIntelligencePage` | Farmer / Aggregator / Storage / Operator | Unified inventory, Q10 risk, FEFO rank, inspections, candidate actions (`getLotIntelligence`, `recordLotInspection`) | Single Y-axis chart squashes temp; inspection form visible to unsupported roles (`buyer`/`transport` get 403); English-only. |
| `/matching` | `MarketMatchingPage` | Farmer / Aggregator / Buyer / Operator | Real buyer demands vs mandi supply compare & confirm offer (`getMarketMatchesForLot`, `confirmMarketOffer`) | `searchParams.get('lotId')` read only on initial mount; Buyer sees read-only cards with no `"Post Demand"` CTA; English-only. |
| `/collectives` | `CollectivesPage` | Farmer / Aggregator / Transport / Operator | Pool multi-farmer lots, collect consent, run OR-Tools CVRPTW, convert consignment | No initial loading state; discovery error swallowed silently; demand destination silently overrides dropdown without visual sync; English-only. |
| `/rescue` | `RescueNetworkPage` | Farmer / Aggregator / Buyer / Operator | 4-tier salvage + Tier 5 compost, buyer capacity tracker (`listRescueSurplus`, `executeRescueOperation`) | Displays raw `BUY-PROC-01` IDs instead of buyer names in capacity cards; English-only. |
| `/twin` | `DigitalTwinPage` | Aggregator / Buyer / Storage / Transport / Operator | Map + hotspots + supply/demand + hub bars + events + operator scenario triggers (`getDigitalTwinSnapshot`) | Light-only Leaflet map & UI (`h-[480px]`); hardcoded `'PMP'/'LSG'/'SNR'` options instead of dynamic hubs; raw provenance strings (`LIVE_REAL:`) instead of `ProvenanceBadge`; no empty state on 0 filtered lots. |
| `/public/verify`, `/public/verify/:lotId` | `PublicVerifyPage` | Public / Unauthenticated | Redacted public QR verification (`getPublicVerifyPassport`) | Visiting `/public/verify` without `:lotId` shows dead-end error with **no Lot ID lookup input**. `"Back to ShelfZero"` sends visitors to Login page. |
| `/weather` | `WeatherIntelligencePage` | Farmer / Providers / Operator | Open-Meteo & NASA POWER conditions, early warnings, lot/storage/trip impacts (`getWeatherIntelligence`) | Missing visible card titles (`<Card title=>` bug); loading check hides initial error banner. |
| `/notifications` | `NotificationsGovernancePage` | All 6 roles | In-app notifications, preferences, dispute tracker, consent registry, org audit log | Missing initial loading state; cannot edit `min_priority` or `consignment_id`/`against_org_id` supported by API; truncates consents (`5`) and audit logs (`20`) silently; category slugs (`lot_freshness_risk`) unformatted. |
| `/simulator` | `SimulatorSandboxPage` | Farmer / Storage / Transport / Operator | 7-scenario What-If & 9-scenario non-mutating Crisis Sandbox (`simulateWhatIf`, `simulateCrisisSandbox`) | Missing visible card titles (`<Card title=>` bug); omits `target_market_id`, `storage_tier`, `include_weather_disruption` What-If controls exposed by backend. |
| `/analytics` | `OperationalAnalyticsPage` | Aggregator / Buyer / Storage / Operator | Ledger KPIs (double-count safe), crop bar chart, risk distribution, drill-down (`getOperationalAnalytics`) | Missing visible card titles (`<Card title=>` bug); missing loading state (`0 q` flashes); BarChart lacks `<Legend />`; light-only. |
| `/advisor` | `AiAdvisorPage` | Farmer / Aggregator / Operator | 7-question explainable deterministic advisor (`queryAiAdvisor`) | Missing visible card titles (`<Card title=>` bug); input lacks `<form>` Enter submit; `<Link>` drops `lot_id` query/path param on follow-up navigation! |

---

## 3. Orphaned / Unused Code Inventory
- `src/components/layout/RoleSidebar.tsx` — **Unused** legacy sidebar.
- `src/components/judge/AssumptionsModal.tsx` — **Orphaned** modal mounted in `App.tsx`, but `setAssumptionsOpen(true)` is never called anywhere.
- `src/components/ui/ActionCard.tsx` — **Unused** UI primitive.
- `src/components/ui/Field.tsx` — **Unused** UI primitive.
- `src/components/common/ProvenanceBadge.tsx` — **Unused** across all pages (screens hand-roll raw provenance strings instead).
- `shelfZeroApi.listMatchingOpportunities` & `shelfZeroApi.getWeatherWarnings` — Defined in `api.ts`, unused by UI.

---

## 4. Visual, Theme, Motion & Accessibility Audit
- **Design Tokens:** Current `tailwind.config.js` mixes named tokens with hardcoded colors (`#1E4D2B`, `#2D6A3E`, `#14371D`, `#FFFDF8`, `#F7F4EA`, `#EFF7EF`) across `FarmerHomePage`, `FarmerLoginPage`, `DemoExplorerPanel`, `FarmerSidebar`, `CrisisSimulatorBar`, and charts. P4.1 must replace these with semantic CSS variable tokens (`--sz-bg`, `--sz-surface`, `--sz-surface-elevated`, `--sz-border`, `--sz-text`, `--sz-muted`, `--sz-accent`, `--sz-accent-contrast`, `--sz-warn`, `--sz-danger`) switched via `[data-theme="dark"]` (Operator) vs default Light theme (Farmer, Aggregator, Buyer, Storage, Transporter).
- **Typography & Micro-Controls:** Base body `18px` collides with `text-[11px]`/`py-1` buttons inside `FarmerHomePage` (`View` table btn, draft sync btn, voice search chips) and `<40px` icon controls (`CrisisSimulatorBar` `h-10`, `DemoFooterBar` `min-h-[38px]`). Farmer workflows require `>= 44px–48px` touch targets everywhere.
- **Modals & Drawers A11y:** `LotDigitalTwinDrawer`, `RescueCascadeModal`, `AssumptionsModal`, and `AggregatorStockPage` storage/transport modal lack `role="dialog"`, `aria-modal="true"`, Escape-key handling, and backdrop dismiss. Dropdowns in `CrisisSimulatorBar` lack `aria-expanded` and outside-click handlers.
- **i18n Coverage Gap:** `FARMER_T` & `PHRASE_DICT` cover P1 Farmer screens well, **but 0% of P2/P3 screens and Farmer P2/P3 nav links are localized**, and `GlobalLanguageTranslator`'s `toDevanagariDigits` converts digits inside lot IDs (`LOT-NSK-104`) unless isolated with `data-no-translate`.
- **Animation:** Currently almost zero UI motion (`index.css` `.sz-animated-route` is static dasharray without keyframes, no page entrance transitions, no tab/drawer/skeleton shimmer animations, while `@media (prefers-reduced-motion: reduce)` already exists as a base guard).

---

## 5. Baseline Screenshots Captured (Live Chromium Verification)

Baseline verification via Playwright (`1440x900` desktop + `390x844` mobile) ran across all 6 authenticated demo roles with **`0` console errors and `0` HTTP 4xx/5xx errors**. Screenshots stored in the artifact directory:
- Auth & Demo Explorer: `p4_base_login.png`
- Farmer Desktop & Mobile: `p4_base_farmer_home.png`, `p4_base_farmer_mobile.png`, `p4_base_farmer_decisions.png`, `p4_base_farmer_storage.png`, `p4_base_farmer_dispatch.png`, `p4_base_farmer_passport.png`
- Aggregator: `p4_base_agg_listings.png`, `p4_base_agg_stock.png`, `p4_base_agg_consignments.png`
- Buyer: `p4_base_buyer.png`
- Storage Owner: `p4_base_storage_details.png`, `p4_base_storage_bookings.png`
- Transporter: `p4_base_transport_trips.png`, `p4_base_transport_bookings.png`
- Network Operator: `p4_base_operator_command.png`, `p4_base_operator_impact.png`
- Plus P2 & P3 baselines captured prior to P4.0: `p2_lot_intelligence.png`, `p2_market_matching.png`, `p2_collectives.png`, `p2_rescue_network.png`, `p2_digital_twin.png`, `p2_public_verify.png`, `p3_weather_intelligence.png`, `p3_simulator_sandbox.png`, `p3_crisis_sandbox.png`, `p3_operational_analytics.png`, `p3_ai_advisor.png`, `p3_notifications_governance.png`, `p3_governance_audit.png`.

---

## 6. Recommended P4.1–P4.5 Execution Sequence (Awaiting Approval)

1. **P4.1 — Hybrid Design System & Core Fix Foundation:**
   - Refactor `index.css` & `tailwind.config.js` into CSS custom properties (`light` default + `[data-theme="dark"]` for Operator Command Center, Dark Leaflet styling, Recharts theme palette).
   - Fix shared `<Card>` (add optional `title`, `subtitle`, `action` header support so P3 section headers render visibly), add semantic `<Modal>`/`<Drawer>` with Escape & `role="dialog"`, upgrade `<Button>`, `<StatusPill>`, `<Skeleton>`, `ProvenanceBadge`, and motion utility classes respecting `prefers-reduced-motion`.
   - Fix React Hooks violations (`StoragePage`, `DispatchPage`) and dead `CrisisSimulatorBar` badge / `AssumptionsModal` entry point (wire "Assumptions & Crop Limits" button cleanly in footer/help).
2. **P4.2 — Six-Role Information Architecture & Clean Topbar/Sidebar Navigation:**
   - Fix Operator topbar overflow: move from a clipped 13-pill horizontal bar to a clean dark sidebar + compact command header, grouped by intent (`Operations Map`, `Supply & Risk`, `Analytics & Simulators`, `Governance & Settings`).
   - Simplify **Farmer Navigation** to **5 plain-language primary destinations** (`Home`, `Sell My Crop`, `Storage`, `Transport`, `Payments & Record`) + progressive "More Help" drawer/menu for Advisor, Weather, Collective Selling, Alerts (`100%` localized in EN/MR/HI).
   - Unify or clearly pair duplicate screens (`FarmerLitePage` photo quality check integrated cleanly into Farmer Harvest Wizard / Sell screen; clarify `/agg/listings`, `/agg/stock`, `/aggregator` under clean Aggregator sub-tabs or sidebar links; remove dead `"Viewing as"` dropdowns when org-locked).
3. **P4.3 — Six Role-Specific Experiences (One Role at a Time + Browser QA per Role):**
   - **Role 1: Farmer (Highest Simplicity, Mobile-First)** — Summary-first card layout answering *"What needs attention today?"*, plain Marathi/Hindi/English copy (strip `Q10`/`FEFO`/`SHA-256` from primary surface), Step 1 crop/batch picker restored on `/decisions`, phone tomato quality check integrated cleanly, large `>=48px` cards/buttons, mobile sticky header padding fixed, offline draft banner polished.
   - **Role 2: FPO / Aggregator** — Cohesive light operations workspace linking Farmer Collections -> Stock & Consolidation -> Bulk Buyer Sales -> Farmer Payouts cleanly without 741-line scrolling fatigue.
   - **Role 3: Buyer** — Clean procurement desk distinguishing **Direct Demands** from **Mandi Supply**, consignment comparison cards, receipt confirmation (`COMPLETED` & `PARTIALLY_FULFILLED`), and quality dispute flow.
   - **Role 4: Storage Owner** — Visual chamber capacity bars (`Occupied + Reserved vs Free`), fix `2s` WS settings overwrite bug, persist booking decisions accurately across both booking views, and surface chamber weather warnings cleanly.
   - **Role 5: Transporter** — Immediate active-trip timeline hero card, dynamic fleet/APMC form defaults (replacing hardcoded dates/drivers), double-submit protection, and collective pickup manifest view.
   - **Role 6: Network Operator / Admin (Dark-Theme Showcase)** — Immersive deep forest/charcoal Command Center featuring dominant interactive `AgriRadarMap` (dark styling, accurate marker legend) + tabbed drill-down side rail for Action Queue, Incidents, Hotspots, Analytics, and Audit/Governance.
4. **P4.4 — Flagship P2 & P3 Screens Polish:**
   - Plain-language titles & 1-sentence explanations + honest data badges (`ProvenanceBadge`) on all 11 flagship/intelligence screens; fix dual-axis temperature chart in `LotIntelligencePage`; fix legend/labels in `AvailabilityChart` & `OperationalAnalyticsPage`; add Lot ID search box on `/public/verify`; expose full What-If/Dispute/Preferences controls cleanly without dense forms.
5. **P4.5 — Rich Motion, Accessibility & Full Desktop/Mobile/Backend Regression:**
   - Smooth route fade transitions, animated drawer/modal entrances, animated SVG/Leaflet corridor routes, skeleton loaders, keyboard/screen-reader audit, and full `pytest` + `tsc` + Vite build + multi-viewport Playwright verification.

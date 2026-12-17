# SHELFZERO P6.3–P6.5 PRODUCT & EXPERIENCE AUDIT

**Branch:** `shelfzero/platform-upgrade`  
**Audit Scope:** Full inspection of remaining business portals, dark operator tower, 11 flagship P2/P3 modules, end-to-end multi-role workflows, localization, and runtime error/bundle bottlenecks after P6.1/P6.2.

---

## 1. Visual & Architectural Gaps Identified by Role

### A. Farmer (`/farmer`, `/decisions`, `/storage`, `/dispatch`, `/passport`)
- **Resolved in P6.1/P6.2:** `/` public landing page (`PublicHomePage`), `/farmer` crop story cards + progressive assistant drawer, and clean sidebar rail (`Home | Sell My Crop | Storage | Transport | Payments & Record`).
- **Critical Defect Found on `/decisions` (`FarmerSellBuyView.tsx`):**
  - Sending `hold_days: 0` when `intent === 'sell_now'` violates `FarmerPlanRequest.hold_days` (`ge=1, le=30`), returning FastAPI HTTP 422 (`[{ loc: ['body','hold_days'], msg: '...' }]`).
  - `frontend/src/services/api.ts` assigns `body.detail` directly into `new Error(detail)`, producing `"[object Object]"` in the red alert banner instead of readable error feedback.
- **Decision Control Gap:** Farmer needs crystal-clear comparison between **Direct Mandi**, **Commercial Buyer**, **FPO Aggregator**, **Store & Sell Later**, and **Voluntary Collective**, with live recalculated net payout (`Gross - Transport - Storage/Handling`) and explicit override confirmation.

### B. FPO / Aggregator (`/agg/listings`, `/agg/stock`, `/aggregator`)
- **Observed Baseline (`p6_base_aggregator_1440.png`):**
  - Three step boxes -> 4-card KPI grid -> stacked rounded bordered containers.
  - Inline collection actions (`[10q] [Accept Full] [Accept Partial] [Reject reason] [Reject]`) crowd horizontally inside each listing row and force form aesthetics over operational flow.
  - Consolidation section below (`Create Consignment (0 selected)`) could show clearer compatible lot compatibility guards (crop, destination window, FEFO urgency) and transparent per-farmer payout shares before committing.
- **P6.3 Direction:** Transform into an editorial light operations workbench with step-connected collection -> graded stock -> multi-farmer consignment builder -> settlement payout transparency.

### C. Commercial Buyer (`/buyer`)
- **Observed Baseline (`p6_base_buyer_1440.png`):**
  - Displays raw backend enum codes (`ORDER_PENDING`, `OFFER_PENDING`) directly on procurement badges.
  - `My Orders & Delivery Receipt` crowds `[Received (q)] [Quality/shortage note...] [Confirm Receipt] [Partial Receipt] [Raise Quality Dispute] [Cancel Order]` horizontally, causing clipped placeholder text inside the input.
  - `Available Pooled Consignments` lacks comparative landed-cost breakdown, farmer-provenance links (`/public/verify/:lotId`), and guided offer customization (quantity, offered ₹/q, delivery terms) prior to placing an order.
- **P6.3 Direction:** Studio produce procurement showcase, clear status wording, structured offer/order negotiation drawer, and clean delivery/dispute confirmation flows.

### D. Storage Owner (`/store/details`, `/store/bookings`)
- **Observed Baseline (`p6_base_storage_1440.png`):**
  - Clean layout showing capacity (`51 q available of 65 q`, `22% allocated`), chamber breakdown (`Evaporative Cool Chamber E1`, `ZECC Clay Vault Z1`), and tariff table.
  - **Missing Visual & Decision Features:** Static `• Accepted` status pills in the crop tariff table lack clear interactive accept/pause toggles and biological guardrail labels (e.g., tomato chilling-injury floor `>= 10°C`); chambers lack thermal/humidity safety gauge indicators against stored crops and direct chamber assignment controls on incoming bookings.
- **P6.3 Direction:** Interactive chamber cards with biological compatibility badges, crop tariff & acceptance controls, and a clear `Approve / Reject / Check-In / Check-Out` bookings desk.

### E. Transporter (`/transport/trips`, `/transport/bookings`)
- **Observed Baseline (`p6_base_transporter_1440.png`):**
  - Clean top fleet summary, but single-column half-width trip cards leave large empty canvas space and offer no visual corridor route timeline, load manifest, or easy status progression (`SCHEDULED -> EN_ROUTE -> DELIVERED`).
  - Lacks contextual pooled pickup discovery (farmers waiting along the route corridor) directly linked from fleet view.
- **P6.3 Direction:** Route-first corridor cards with interactive stop timeline, visual capacity utilization bar, driver/vehicle details, load breakdown drawer, and quick `+ Schedule New Trip` modal.

### F. Network Operator (`/command`, `/twin`, `/intelligence`, `/matching`, `/collectives`, `/rescue`, `/weather`, `/analytics`, `/advisor`, `/simulator`, `/notifications`)
- **Observed Baseline (`p6_base_operator_1440.png`):**
  - Obsidian-Emerald dark command theme renders crisply, but stacked markers near Pimpalgaon/Nashik overlap on `AgriRadarMap`, and secondary pages (`OperationalAnalyticsPage`, `CollectivesPage`, `WeatherIntelligencePage`, `NotificationsGovernancePage`, `SimulatorSandboxPage`, `AiAdvisorPage`) use dense form-like card borders rather than progressive-disclosure executive views.
- **P6.4 Direction:** Clean dark command tower with slide-over lot inspector & explicit operator intervention authorization, plus cohesive visual storytelling and override/comparison UX across all 11 P2/P3 flagship pages.

---

## 2. Performance & Localization Audit

- **Initial JS Bundle Bloat:** `App.tsx` statically imports all ~30 pages (Recharts, Leaflet, QRCodeSVG, Heavy Simulators, Command Center), yielding an ~1.41 MB monolithic initial chunk. **Fix (P6.5):** Introduce `React.lazy()` route code-splitting + `Suspense` skeleton loader and `vite.config.ts` `manualChunks`.
- **Route Parity Discovery:** Verified canonical routes in `App.tsx`: `/decisions` (Farmer Sell), `/storage`, `/dispatch`, `/passport`, `/agg/listings`, `/agg/stock`, `/aggregator`, `/buyer`, `/store/details`, `/store/bookings`, `/transport/trips`, `/transport/bookings`, `/command`, `/twin`, `/intelligence`, `/matching`, `/collectives`, `/rescue`, `/weather`, `/analytics`, `/advisor`, `/simulator`, `/notifications`.
- **Multilingual (EN/MR/HI) Gaps:** Business portals, modal confirmations, and FastAPI validation/HTTP error strings need translated user-facing messaging while preserving IDs (`LOT-*`, `CON-*`, `ORD-*`, `FRM-*`, hashes, emails).

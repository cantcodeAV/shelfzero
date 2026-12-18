# SHELFZERO P6.6 — DESIGN SYSTEM & PRODUCT UI/UX AUDIT

**Audit Date:** 2026-12-18  
**Design Direction Target:** One Unified Design System + Six Purpose-Built Role Experiences (Premium Light Brand for Public/Farmer/Business; Map-First Dark Command Center for Network Operator).

---

## 1. Visual Token & Primitive System Findings (`frontend/src/index.css`, `tailwind.config.js`, `components/ui/`)

1. **Inverted Tailwind `borderRadius` Scale (`frontend/tailwind.config.js`):**
   - `sm: '12px'`, `DEFAULT: '14px'`, `md: '10px'` (inverted: `rounded-md` is smaller than `rounded-sm`!). Components bypass this via hardcoded inline values (`rounded-[16px]`, `rounded-[20px]`, `rounded-full`).
   - **Fix:** Normalize to semantic scale (`xs: 6px`, `sm: 8px`, `md: 12px`, `lg: 16px`, `xl: 20px`, `pill: 9999px`) and migrate hardcoded classes.
2. **Dark Mode Theme Inconsistencies (`index.css` vs `AppShell.tsx`):**
   - Light theme uses semantic cream/porcelain (`--sz-bg: #F6F7F2`, `--sz-surface: #FFFFFF`, `--sz-moss: #155734` / `#2D6A3E`, `--sz-ink: #111C14`), whereas Dark Operator mode toggles `[data-theme="dark"]` with Tailwind color tokens plus custom CSS filter inversion on `.leaflet-tile-pane` (`index.css:103-105`), degrading contrast and unreadable popups when dark theme tokens leak into shared primitives.
   - Public homepage uses raw hex classes (`#155734`, `#4B5E50`, `#E5E9E2`) instead of semantic `--sz-*` CSS custom properties.
3. **Missing Core UI Primitives (`components/ui/`):**
   - Present: `Button`, `Card`, `Modal`, `Drawer`, `PageHeader`, `StatusPill`, `EmptyState`, `Skeleton`, `CropVisual`, `ProvenanceBadge`, `DecisionCompareTable`, `ConfidenceRangeBar`, `LossCostBreakdown`, `RecommendationDrawer`, `StatusTimeline`.
   - **Missing:** Shared `<Input>`, `<Select>`, `<Textarea>`, `<DataTable>`, `<FilterBar>`, and `<ErrorState>` (inline error + retry), causing every page to hand-roll different border radii (`10px`, `12px`, `14px`, `full`), heights (`36px`–`48px`), focus rings, and alert banners.
4. **Modal & Accessibility Gaps (`Modal.tsx`, `FarmerStorageView.tsx`, `FarmerTransportView.tsx`):**
   - `Modal.tsx` lacks a focus trap (`Tab` escapes to background page behind backdrop), lacks body scroll lock in some nested views, and confirmation modals show duplicate headings or hide inline errors behind the modal backdrop (`SZ-06`).
   - Several compact buttons/filter tabs (`h-9` / `min-h-[36px]`, table action links) fall below `44×44px` minimum mobile touch target.
5. **Typography & Localization Issues:**
   - Headings mix `Plus Jakarta Sans` + `Inter` + `Noto Sans Devanagari` nicely, **but** long Marathi/Hindi labels inside `FarmerHomePage` and `FarmerSellBuyView` overflow/clip in 390px containers (`16–20px` badges) and technical strings (`CON-DEMO-01`, `DELIVERED`, `TIER_1`, `APMC-PUNE`) leak into business/farmer tables instead of uniform `friendlyNames` + localized dictionaries.
6. **Card Nesting & Layout Repetitiveness:**
   - Business and flagship pages (`LotIntelligencePage`, `MarketMatchingPage`, `OperationalAnalyticsPage`, `BuyerPortalPage`) stack cards-inside-cards with dense borders (`border-border/75 bg-bg/50` inside `Card` `bg-surface`), heavy rounded pills (`StatusPill` + ID badges + tier tags), and static KPI grids without visual hierarchy.
   - `PublicVerifyPage` and `DigitalTwinPage` omit proper `<EmptyState>`/`<ErrorState>` guards.

---

## 2. Role-by-Role UX & Navigation Audit

| Surface / Role | Primary Flow Assessment | Top Visual & Usability Issues |
|---|---|---|
| **Public Homepage (`/`) & `/login`** | Strong editorial hero & 6-role / 13-account Demo Explorer (`LoginPage`). | Ticker omits observation date (`SZ-03`); `/` uses inline hex colors instead of shared tokens; missing inline live provenance breakdown modal on rate table. |
| **Farmer (`/farmer`, `/decisions`, `/storage`, `/dispatch`, `/passport`)** | Simplified 5-tab nav (`FarmerSidebar`) + `More Help` drawer works much better than P4. | Storage card mislabels `43 km` hub `"BEST NEAREST STORAGE"` (`SZ-02`) & shows flat weekly bill regardless of duration (`SZ-01`); Harvest Wizard doesn't reset state on reopen (`SZ-04`); `DemoFooterBar` exposes operator crisis/fault controls during Farmer demo sessions; mobile modal buttons lack inline error feedback (`SZ-06`). |
| **FPO / Aggregator (`/aggregator*`, `/collectives`)** | Functional desk for collection, consolidation, order acceptance, settlement. | Heavy stacked tables; dual legacy `/aggregator/listings` vs `/aggregator` collection workflow confuses users (`WF1` lock conflict); Collective creator lacks compatibility indicators (`grade`/`dest`/`demand`) before submit (`SZ-10`). |
| **Commercial Buyer (`/buyer`, `/market-matching`)** | Clear offer modal & demand posting, good lot provenance chips. | `"Available Pooled Consignments"` mixes `DELIVERED`/`SETTLED` lots with open lots and keeps `Inspect & Offer` active on `SETTLED` (`SZ-07`); Market Matching selector (`9q`) contradicts `0q Available` header (`SZ-08`). |
| **Storage Owner (`/storage/bookings`, `/storage/details`)** | Chamber allocation progress bar & temperature status badges are readable. | No historical climate chart (`SZ-11`); free capacity omits `reserved_q` on monitor view (`SZ-12`); forced `"week"`/`"month"` price units override inputs on Save (`SZ-01`). |
| **Transporter (`/transporter/trips`, `/transporter/bookings`)** | Linear dispatch progression works cleanly once assigned. | Fleet capacity & shared-vs-committed trip booking pages sit separate from map route visualization; limited stop-by-stop timeline. |
| **Network Operator (`/operator`, `/twin`, `/analytics`, `/notifications`)** | Dark map-first aesthetic stands out cleanly. | Top header / rail tab badges confuse `"0 Open Incidents"` KPI with active `"1 crop batch needs urgent intervention"` (`RED` alert ribbon) (`SZ-14`); Leaflet twin map clips bottom marker (`Pune Gultekdi APMC`) and lacks standalone lot markers (`SZ-09`); Analytics filters skip utilization/delivery/net KPIs (`SZ-15`). |
| **Orphaned / Secondary Code** | `/transport` → redirect to `/dispatch`; `RoleSidebar.tsx` orphaned. | Clean up orphaned sidebar/components in P6.7 after confirming zero routes/imports depend on them. |

# ShelfZero — Brand Identity & Visual Design System (`SHELFZERO_VISUAL_SYSTEM.md`)

**Core Positioning:** *Sophisticated post-harvest intelligence underneath. Effortless, calm agricultural clarity on top.*

---

## 1. ShelfZero Brand Identity

### Brand Promise
**"Every Hour Counts. Every Harvest Earns More."**  
ShelfZero empowers smallholder farmers, FPOs, buyers, cold-storage operators, and transporters across Maharashtra's Nashik–Pune–Mumbai agri-corridors to prevent post-harvest spoilage, store smartly, pool transport, and capture fair value.

### Brand Mark & Tone
- **Wordmark:** `ShelfZero` with custom geometric sprout/shield leaf mark (`#14532D` Forest Green + warm Harvest Amber sprout accent `#D97706`).
- **Voice:** Confident, grounded, warm, plain-spoken. Never academic or bureaucratic. Translates seamlessly across **English, मराठी (Marathi), and हिंदी (Hindi)**.

---

## 2. Color & Surface Architecture

### Light Editorial Surfaces (Public Site, Farmer, Aggregator, Buyer, Storage, Transporter)
- **Canvas Background (`--sz-canvas`):** Warm Porcelain Ivory `#FAFAF7` (`250 250 247`) — crisp, sunlit, higher contrast than muddy beige.
- **Pure White Showcase Surface (`--sz-surface`):** `#FFFFFF` (`255 255 255`) for studio produce cards, comparison panels, and navigation header.
- **Sage Wash Band (`--sz-wash`):** `#F2F7F3` (`242 247 243`) for alternating full-bleed trust ribbons, market sections, and featured collections **without heavy border lines**.
- **Deep Forest Green (`--sz-forest`):** `#155734` (`21 87 52`) primary actions, headlines emphasize-words, active states; hover `#0F3F25`.
- **Crisp Harvest Amber (`--sz-amber`):** `#D97706` (`217 119 6`) buyer procurement CTAs, watch-carefully freshness state, best-value badges.
- **Coral Brick (`--sz-coral`):** `#DC2626` (`220 38 38`) urgent spoilage alerts ONLY.
- **Typography Ink:** Charcoal Espresso `#111C14` (primary), Slate Leaf `#4B5E50` (secondary), Muted Sage `#748779` (metadata).
- **Hairline Borders:** `rgba(21, 87, 52, 0.10)` (subtle sage-grey hairlines instead of heavy `1px` boxy strokes).

### Obsidian-Emerald Surfaces (Network Operator Command Center `/command`)
- **Deep Obsidian Canvas:** `#080E0A`
- **Floating Glass Panels:** `rgba(14, 24, 18, 0.86)` with `backdrop-filter: blur(14px)` and `1px solid rgba(52, 211, 153, 0.14)`
- **Emerald Telemetry Accent:** `#34D399` | **Amber Attention:** `#F59E0B` | **Critical Signal:** `#F87171`

---

## 3. Typography System

- **Display / Editorial Headlines:** `'Plus Jakarta Sans'`, weights `700`–`800`, tight tracking (`-0.025em`), confident large scale (`48px–56px` desktop public hero with intentional 2-tone split: charcoal primary phrase + deep forest green closing phrase).
- **Body & Workspace UI:** `'Inter'` + `'Noto Sans Devanagari'` (native script clarity for Marathi & Hindi), `15px` base / `1.6` line-height.
- **Numeric Precision:** `font-variant-numeric: tabular-nums` on every price (`₹/q`, `₹/kg`), weight (`quintals`), temperature (`°C`), and remaining freshness hours.

---

## 4. Layout Rhythm & Visual Rules

1. **Zero "Card-in-Card" Nesting:** Never place bordered grey boxes inside bordered white cards. Use whitespace (`gap-6`, `py-12` section breathing room), subtle background tint contrast (`#FFFFFF` on `#FAFAF7` or `#F2F7F3`), and hairline dividers (`divide-y` / `divide-x`).
2. **Maximum 1 Dominant Focal Anchor Per Viewport:**
   - **Public Home Hero:** Photographic farmer/harvest composition + 2-line headline + dual CTA (`I'm a Farmer ->` / `Sign in / Explore Platform ->`).
   - **Farmer Home:** Visual Crop Story Cards + single most-urgent Assistant guidance.
   - **Operator Control Tower:** Full-bleed dark AgriRadar Map surrounded by translucent HUD strip + collapsible command rail.
3. **Purposeful Photography & Studio Produce Visuals:**
   - Bright, cleanly cropped real agricultural photography for hero & corridor scenes (never muted behind muddy white washes).
   - Pure-white or soft-neutral studio produce photography (`Tomatoes`, `Onions`, `Potatoes`, plus seasonal visual cards) matching commercial AgriTech standards.

---

## 5. Architectural Visual Direction Across the 4 Pillars

### 1) Public ShelfZero Homepage (`/`)
Accessible directly at `/` when not signed in (with `/login` preserved cleanly as the dedicated sign-in & 13-account Demo Explorer gateway, plus header link back to `/`):
- **A. Crisp Top Navigation Bar (`#FFFFFF` sticky):** Brand mark + clean horizontal links (`Overview`, `How It Works`, `Stakeholders`, `Live Rates`), Language selector (`EN | मराठी | हिंदी`), plus prominent `Demo Walkthrough` & `Sign In` CTAs.
- **B. Live Corridor Price Ticker (`#155734` thin emerald bar):** Scrolling/concise strip populated dynamically from live/seeded backend `/api/state` & `/api/mandi/quotes` (showing real corridor mandi modal rates & active cooling hubs — transparently labeled!).
- **C. Edge-to-Edge Photographic Hero (`min-h-[540px]`):** Left column with bold 2-line editorial headline (`"Protect Every Harvest."` / `"Profit at Every Mile."`), concise plain-language subtitle, dual CTA buttons (`Start Selling / Log Harvest` + `Explore Platform`), and a **borderless horizontal proof row** below grounded strictly in real capabilities (`3 Core Corridor Crops`, `4 Storage Cooling Tiers`, `6 Connected Roles`, `EN · MR · HI`). Right column showcases a rich generated hero agricultural photograph (Indian farmer smiling with vibrant harvest crate in golden sunlit field).
- **D. Dual Audience Split (`For Farmers & FPOs` vs `For Commercial Buyers & Storage`):** Two spacious value cards (Forest Green CTA vs Harvest Amber CTA) cleanly introducing who benefits and how.
- **E. Sage Trust & Preservation Ribbon (`#F2F7F3`):** Full-width 4-pillar bar (`Real Weather Biology`, `Zero Double-Allocation`, `Shared Route Optimization`, `QR Batch Integrity`).
- **F. Live Market Snapshot + Produce Showcase (`Today's Corridor Rates` + `Fresh Crop Intelligence Cards`):** Left minimal elevated table showing live backend crop modal prices (`₹/q` & `₹/kg`); right studio crop showcase grid connecting straight into Demo Walkthrough / Role Portals.
- **G. 7-Step Harvest-to-Buyer Visual Flow + 6 Stakeholder Experience Grid:** Horizontal visual journey (`Harvest -> Collection -> Freshness -> Cooling -> Market Match -> Pooled Truck -> Verified Payout`) + clean visual cards for all 6 ShelfZero roles (Farmer, FPO/Aggregator, Commercial Buyer, Storage Owner, Transporter, Network Operator) and a dedicated Showcase for the 8 flagship engines (`Digital Twin`, `Lot Intelligence`, `Market Matching`, `Collectives`, `Rescue Network`, `Quality Passport`, `Weather Warnings`, `What-If & Crisis`).
- **H. Clean Editorial Footer CTA:** Direct path into `Try Interactive Demo (13 Accounts)` or `Sign In`.

### 2) Farmer Homepage (`/`) — Maximum Simplicity
- **Navigation Shell Redesign:** Replace heavy dark solid green left slab on desktop with a **refined light-cream floating rail** (`#FFFFFF` / `#F2F7F3` hover, deep forest `#155734` active indicator pill) matching the airy open whitespace of commercial apps, keeping exact 5 primary destinations (`Home`, `Sell My Crop`, `Storage`, `Transport`, `Payments & Record`) + collapsible `More Help`. Keep fixed mobile bottom bar for `390x844`.
- **Cleaner Hero Strip:** Warm editorial greeting (`Namaskar, Ramesh जी`) set cleanly against a bright unobstructed photographic strip (`farm-sunrise.jpg` cleanly framed on the right without fading into fog), with big high-contrast primary `+ Log Harvest` CTA and subtle inline harvest summary (`3 batches · 33q total`).
- **Single Urgent Recommendation Banner (Only When Needed):** Replaces the permanent right-column chatbot box on load! If a crop needs attention, show a clean warm-tinted priority banner (`"Your 9q Tomatoes are getting less fresh — Sell first or cool today"` with 1-click `[Sell Now]` & `[Find Storage]`); Voice Input floats cleanly as a friendly bar/button without crowding crop cards.
- **Lush Studio Crop Story Cards (2-Column Editorial Grid):** Tall pure studio photo area (`aspect-[4/3]` white-studio background lighting), bold crop name & quintals, plain color dot (`Fresh & Safe` / `Sell First`), single freshness progress bar, clear net return (`₹41,600`), and **one primary CTA button** (`Find Best Buyer ->` or `Book Cool Room ->`) + subtle icon action for Batch Record.

### 3) Business Portal Design Language (Aggregator, Buyer, Storage, Transporter)
- Eliminate stacked bordered gray boxes. Adopt a **Split Workbench Layout**:
  - Clean editorial top header + unified **borderless horizontal workflow bar** (pipeline steps with hairline dividers).
  - **Aggregator:** Left incoming farmer batch stream with studio crop thumbnails; right slide-over consignment consolidation tray.
  - **Commercial Buyer:** Marketplace catalog aesthetic matching Farmgate Mandi's fresh produce showcase — bright studio crop cards (`Available Pooled Lots` + `My Demands`) where clicking `Make Offer` opens a calm slide-over drawer.
  - **Storage Owner:** Thermal floor-map aesthetic — proportional horizontal capacity gauge bar + room telemetry tiles (`Temp`, `RH`, crop safety badge) + clean toggle switches for accepted crop rates.
  - **Transporter:** Route-first cards (`Nashik -> Pune APMC`) showing corridor load bar, cargo mix tags, driver contact, and on-demand `+ Schedule New Trip` modal.

### 4) Dark Operator Command Center (`/command`)
- Obsidian-emerald **Control Tower (`#09100C`)** framed cleanly around a **75% viewport-height interactive `AgriRadarMap`**:
  - Floating translucent top-edge HUD bar displaying live active lots, freshness alerts, weather warnings, open incidents, cooling utilization, and active trips.
  - Sleek collapsible right Inspector Drawer (`Batches | Queue | Incidents | Activity`) with crisp glow accents for urgent red alerts (`#F87171`).
  - Zero square boxed clutter; honest `MODELED Q10` / `LIVE_REAL` provenance badges unobtrusively docked.

---

## 6. Stage 3B Token Specification (`tailwind.config.js` & `frontend/src/index.css`)

### Monotonic Radius Scale (Fixed Inverted Scale)
| Tailwind Class | Value | Usage |
|---|---|---|
| `rounded-xs` | `4px` | Micro tags / compact inline pills |
| `rounded-sm` | `8px` | Buttons, inputs, selects, tabs, inline alerts, tooltips |
| `rounded` / `rounded-md` | `12px` | Searchable dropdowns, action cards, crop media frames |
| `rounded-lg` | `16px` | Primary content cards, data tables, error/empty state panels |
| `rounded-xl` | `20px` | Dialogs and showcase feature panels |
| `rounded-2xl` | `24px` | Marketing/hero frames |
| `rounded-full` | `9999px` | Circular dots, icon badges, segmented pill chips |

### Semantic Color & State Tokens (Light & Dark Themes)
- **Theme Synchronization:** `ShelfZeroShell` synchronizes `document.documentElement.setAttribute('data-theme', 'dark' | 'light')` so `Modal`, `Drawer`, and `ConfirmationDialog` portals in `document.body` always inherit active Operator dark or Farmer/Business light tokens.
- **Core Palette Variables (`rgb(var(--sz-*) / <alpha-value>)`):**
  - Canvas & Surfaces: `bg` (`#FAFAF7` / `#09100C`), `surface` (`#FFFFFF` / `#0F1A14`), `elevated` (`#FFFFFF` / `#15241B`), `wash` (`--sz-soil-tint`), `backdrop` (`--sz-backdrop`).
  - Typography & Borders: `ink` (`#111C14` / `#EEF6F0`), `ink-muted` (`#475B4D` / `#9CB5A4`), `border`, `border-strong`, `disabled`, `disabled-ink`, `focus`.
  - Brand & Semantic States:
    - Primary Brand / Success: `moss` (`#155734` light / `#34D399` dark), `moss-dark`, `moss-tint`, `on-moss` (`#FFFFFF` light / `#09100C` dark)
    - Warning: `ochre` (`#B45309` light for >= 4.5:1 AA contrast / `#FBBF24` dark), `ochre-tint`
    - Danger / Critical: `brick` (`#B91C1C` light / `#F87171` dark), `brick-tint`
    - Informational: `info` (`#0E7490` light / `#38BDF8` dark), `info-tint`

### Typography Roles & Layout Utilities (`@layer components`)
- `.sz-type-display`, `.sz-type-h1`, `.sz-type-h2`, `.sz-type-body`, `.sz-type-secondary`, `.sz-type-label`, `.sz-type-kpi`
- `.sz-page` (`max-w-content`, consistent `px-4 py-4 sm:px-6 sm:py-6` page rhythm)
- Reduced motion guard: `@media (prefers-reduced-motion: reduce)` collapses transitions and keyframe durations to `0.01ms`.

---

## 7. Standardized UI Primitive Inventory (`frontend/src/components/ui/`)

| Component | Accessibility & Localization Behavior | Key Variants / Props |
|---|---|---|
| `Button` | `type="button"` default, `aria-busy`, focus-visible ring, min `40–48px` touch targets, Devanagari-safe flex text wrap | `variant`: `primary \| secondary \| ghost \| warn \| danger \| info`; `size`: `sm \| md \| lg`; `loading`, `fullWidth` |
| `Input` & `Textarea` | Auto-linked `useId()` labels, `aria-invalid`, `aria-describedby`, `role="alert"` error text, min `44px` height | `label`, `hint`, `error`, `required`, `leftAdornment`, `rightAdornment` |
| `Select` | Accessible native `<select>` with `useId()` label, error/hint linking, `44px` touch height | `options`, `label`, `hint`, `error`, `required` |
| `SearchableSelect` | `role="combobox"` + `role="listbox"`, ArrowUp/Down/Home/End/Enter/Escape keyboard nav, customizable search/empty text | `options`, `value`, `onChange`, `clearable`, `searchPlaceholder`, `noResultsText`, `clearLabel` |
| `DataTable` | Semantic `<table>` + `<th scope="col">`, `aria-sort` keyboard buttons, horizontal overflow wrapper, loading/empty delegation | `columns`, `rows`, `rowKey`, `loading`, `loadingLabel`, `emptyTitle`, `emptyDescription` |
| `Modal` & `Drawer` | Portal focus trap (`Tab` / `Shift+Tab`), body scroll lock (nested safe), Escape close, focus restoration, `bg-backdrop/60` scrim | `open`, `onClose`, `title`, `maxWidthClass`, `closeDisabled` |
| `Tabs` | WAI-ARIA `role="tablist"` / `role="tab"` / `aria-selected`, Left/Right/Home/End keyboard nav, wrapping/scroll safe for Marathi & Hindi | `items` (with `badge`, `disabled`), `variant`: `underline \| segmented` |
| `StatusBadge` & `StatusPill` | Semantic status pill wrapping long text cleanly without breaking layout | `tone`: `success \| warning \| danger \| info \| neutral`; legacy `StatusPill` preserved |
| `EmptyState` | Clean centered card/panel with optional icon, heading, description, action CTA | `title`, `description`, `icon`, `action` |
| `ErrorState` | `role="alert"` banner or card with optional retry action and localized retry label | `variant`: `inline \| card`; `title`, `message`, `onRetry`, `retryLabel` |
| `SkeletonLine` & `SkeletonCard` | `role="status"` + customizable `ariaLabel` (no locked English strings) | `rows`, `ariaLabel`, `className` |
| `Tooltip` | Triggerable by hover AND keyboard `:focus`, Escape dismiss, `role="tooltip"` | `content`, `placement`: `top \| bottom` |
| `ConfirmationDialog` | Built on focus-trapped `Modal`, disables backdrop close while pending, displays inline error if API fails | `variant`: `primary \| warn \| danger`; `confirmLabel`, `cancelLabel`, `loading`, `error` |
| `Card`, `ActionCard`, `Field`, `PageHeader`, `CropVisual`, `ProvenanceBadge` | Zero-nested-card surface tokens (`default \| elevated \| muted \| accent`), media fallback, provenance badges | Full backward compatibility maintained |

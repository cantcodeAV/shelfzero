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
- Obsidian-emerald **Control Tower (`#080E0A`)** framed cleanly around a **75% viewport-height interactive `AgriRadarMap`**:
  - Floating translucent top-edge HUD bar (`backdrop-blur-md`) displaying live active lots, cooling utilization, fleet active, open incidents.
  - Sleek collapsible right Inspector Drawer (`Batches | Queue | Incidents | Activity`) with crisp glow accents for urgent red alerts (`#F87171`).
  - Zero square boxed clutter; honest `MODELED Q10` / `LIVE_REAL` provenance badges unobtrusively docked.

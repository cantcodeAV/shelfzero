# ShelfZero — Visual Excellence Design System

**Version:** 2.0 (Global Design Competition Edition)  
**Scope:** Typography, Surface Layering, Color Hierarchy, Motion & Six Role Architectural Grammars

---

## 1. Typographic Voice & Hierarchy

| Token Role | Font Stack | Use Cases |
|---|---|---|
| `--font-editorial` (`font-editorial`) | `'Fraunces', 'Noto Sans Devanagari', Georgia, serif` | Public hero headlines, Farmer welcoming salutation & crop storytelling titles (warm, authoritative human craft) |
| `--font-display` (`font-heading`) | `'Plus Jakarta Sans', 'Noto Sans Devanagari', sans-serif` | Business & Operator headings, crisp navigation, section locks, primary action labels |
| `--font-sans` (`font-sans`) | `'Inter', 'Noto Sans Devanagari', sans-serif` | Dense tabular data, instructions, forms, multi-language body copy (`15px`, `1.55` leading) |
| `--font-mono` (`font-mono`) | `'JetBrains Mono', ui-monospace, monospace` | Tabular lot IDs, quintal weights, ₹ payouts, timestamps, SHA-256 ledger prefixes (`font-variant-numeric: tabular-nums`) |

---

## 2. Intentional Color & Surface Architecture (Anti-Card Fatigue)

Instead of uniform `white border-gray` cards everywhere, surfaces layer across **band rhythm** and **recessed tonal panels**:

- **Daylight Agricultural Canvas (Farmer, Aggregator, Buyer, Storage, Transporter, Public):**
  - `--sz-bg`: `#F8F7F2` (Warm Harvest Parchment)
  - `--sz-wash` / `--sz-soil-tint`: `#EEF3EE` (Botanical Mist Band for alternating editorial sections & recessed sub-panels without borders)
  - `--sz-surface`: `#FFFFFF` (Elevated Focal Layer)
  - `--sz-moss`: `#134E2E` (Deep Sahyadri Canopy Green — `9.4:1` contrast on white)
  - `--sz-ochre`: `#B45309` (Harvest Saffron / Caution)
  - `--sz-brick`: `#B91C1C` (Spoilage Urgency Red)
- **Obsidian Mission Control (Network Operator):**
  - `--sz-bg`: `#070D0A` (Matte Obsidian Field)
  - `--sz-surface`: `#0C1510` (Layered Charcoal Rail)
  - `--sz-elevated`: `#122019` (Active Telemetry Plane)
  - `--sz-moss`: `#34D399` (Precision Emerald Signal, with `#070D0A` `--sz-on-moss` ink = `10.4:1` contrast)

---

## 3. Six Distinct Spatial Grammars

1. **Farmer — Crop-First Visual Story (`/` Desktop & `390px` Mobile):**  
   - Seamless single-row crop greeting banner + immediate **"Your Harvest Crops"** spotlight cards with circular freshness rings, live chamber/farm environment badge, one clear action CTA, and one progressive collapsible activity/tool drawer — eliminating duplicate middle shortcut strips.
   - Mobile (`< lg`) places a clean translucent dock bar safely (`fixed` outside scroll clip) and brings crops straight into the upper scroll fold.
2. **FPO / Aggregator — Horizontal Consolidation Pipeline (`Collector Flow`):**  
   - Full-width visual 3-phase flow header (`Step 1: Farmer Intake -> Step 2: FPO Stock Pool -> Step 3: Buyer Consignments & Settlements`) + asymmetric 2-column inspector (`7/5`) so active listings & stock never strand on an empty left column.
3. **Commercial Buyer — Wholesale Market Catalog + Demand Bench:**  
   - Dark-forest condensed market header band + structured supply comparison grid & clean tabbed procurement orders (`Active Offers & Receipts`, `Post & Track Demands`) removing vertical dead space.
4. **Storage Owner — Chamber Thermal Blueprint:**  
   - Interactive chamber room schematics with stacked proportional utilization gauges (`Occupied` solid canopy green, `Reserved` warm amber stripes, `Open` botanical mist), thermal comfort corridor pills (`13–15°C safe`), and inline crop tariff switches.
5. **Transporter — Map-Anchored Corridor Fleet Workbench:**  
   - Left sticky Leaflet corridor map showing live origin/hub/mandi markers & active route lines (`Nashik <-> Pimpalgaon <-> Pune/Mumbai`) alongside right fleet capacity cards, corridor timeline ribbons, and quick trip scheduler.
6. **Network Operator — Obsidian Map-First Telemetry Deck:**  
   - Single compact unified HUD bar + expandable signal drawer -> Full-height (`~72vh`) interactive Leaflet Digital Twin with clean zoomed pin clarity + high-density obsidian command rail (`Batches`, `Queue`, `Incidents`, `Audit`).
7. **Public Website (`/`) — Alternating Editorial Showcase:**  
   - Seamless borderless band alternation: Serif/Sans Hero + Market Snapshot strip -> Split Role Story (Farmer vs Buyer) -> Embedded Live Market & Crop Matrix -> Connected SVG Route Timeline (`01`..`07`) -> Interactive Role Preview Switcher (`6` roles explored inside 1 interactive showcase stage!) -> Deep Forest Closing Callout.

---

## 4. Purposeful Motion & Reduced-Motion Safety

- Page entry choreography (`.sz-animate-enter`), smooth segmented indicator slides, subtle hover lift on interactive crop/lot focal cards (`transition-transform duration-200`), animated capacity bars, and clean modal/drawer focus transitions.
- Strictly wrapped in `@media (prefers-reduced-motion: reduce)` fallbacks disabling transforms/durations for motion-sensitive users.

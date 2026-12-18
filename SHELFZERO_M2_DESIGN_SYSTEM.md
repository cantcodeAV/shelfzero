# ShelfZero — Milestone 2 Unified Design System

**Branch:** `shelfzero/platform-upgrade`  
**Theme Strategy:** Hybrid Precision System — Warm Porcelain Light Surfaces for Farmer & Business Roles (`Farmer`, `Aggregator`, `Buyer`, `Storage`, `Transporter`); Restrained Deep Forest Dark Command Surface for `Network Operator`.

---

## 1. Visual Identity & Semantic Tokens (`frontend/src/index.css`, `tailwind.config.js`)

| Token Role | Light Mode RGB (`data-theme="light"`) | Dark Mode RGB (`data-theme="dark"`) | Usage Rule |
|---|---|---|---|
| `--sz-bg` | `248 247 242` (Warm Porcelain) | `7 13 10` (Deep Obsidian Forest) | Canvas backdrop; zero harsh pure white glare |
| `--sz-surface` | `255 255 255` | `12 21 16` | Primary cards, forms, data tables |
| `--sz-surface-elevated` | `255 255 255` | `18 32 25` | Sticky toolbars, dropdowns, modals, drawers |
| `--sz-soil-tint` (`wash`) | `238 243 238` | `16 29 22` | Table headers, secondary panels, subtle hover wash |
| `--sz-border` / `strong` | `222 228 218` / `188 202 184` | `29 50 39` / `48 80 62` | Hairline 1px separators instead of heavy box shadows |
| `--sz-ink` / `--sz-ink-muted` | `15 28 20` / `71 91 77` | `240 247 242` / `156 181 164` | Measured WCAG contrast: light `16.36–17.55:1` (`ink`), `6.51–7.31:1` (`ink-muted`); dark `17.07–18.01:1` (`ink`), `7.90–8.93:1` (`ink-muted`). Lowest semantic pair is light `ochre` on `ochre-tint` at `4.71:1` (all pairs pass WCAG AA ≥ 4.5:1 normal text). |
| `--sz-moss` / `dark` / `tint` | `19 78 46` / `13 58 34` / `238 246 240` | `52 211 153` / `16 185 129` / `16 44 31` | Primary brand actions, active navigation, safe states |
| `--sz-ochre` / `tint` | `180 83 9` / `254 247 232` | `251 191 36` / `48 33 10` | Watch / amber urgency, modeled/advisory cautions |
| `--sz-brick` / `tint` | `185 28 28` / `254 242 242` | `248 113 113` / `51 21 21` | Urgent spoilage, blocked safety gates, destructive confirmations |
| `--sz-info` / `tint` | `14 116 144` / `236 254 255` | `56 189 248` / `12 45 64` | In-transit logistics, verification notices |

---

## 2. Typography Hierarchy (EN / MR / HI)

- **Display (`.sz-editorial-title`, `.sz-type-display`):** `Fraunces` + `Noto Sans Devanagari`, tight tracking `-0.025em`, `1.06–1.12` line height (hero headlines).
- **Page Heading (`.sz-type-h1`):** `Plus Jakarta Sans` + `Noto Sans Devanagari`, `24px–28px` bold, crisp negative tracking `-0.015em`.
- **Section Heading (`.sz-type-h2`):** `Plus Jakarta Sans` + `Noto Sans Devanagari`, `16px–17px` bold.
- **Body & Supporting:** `Inter` + `Noto Sans` + `Noto Sans Devanagari`, `15px` (`line-height: 1.55`), generous Devanagari ascender/descender clearance (`leading-relaxed` on Marathi/Hindi spans).
- **Numeric KPI & Identifiers:** `font-heading tabular-nums` for rupee & quintal metrics; `font-mono` strictly for machine lot/order IDs (`LOT-DEMO-101`, `ORD-...`).

---

## 3. Layout, Spacing & Primitives

- **Page Rhythm (`.sz-page`):** `max-w-content` (`90rem`), `px-4 py-4 sm:px-6 sm:py-6`, consistent `space-y-5` vertical cadence.
- **Hairline Hierarchy Over Card Soup:** Use `MetricStrip` (single rounded container with `divide-y` / `divide-x` architectural dividers) and clean `DataTable` rows instead of repeating 6 isolated rounded boxes.
- **Touch & Focus Discipline:** Minimum `44px` interactive height (`48px` for field/farmer primary actions), explicit `2px` `--sz-focus` outline (`:focus-visible`), `prefers-reduced-motion` bypass for all transitions/shimmers/route animations.
- **Shared Primitives (`frontend/src/components/ui/`):** `ActionCard`, `Breadcrumbs`, `Button`, `Card`, `ConfirmationDialog`, `CropVisual`, `DataTable` (with built-in `Pagination`), `EmptyState`, `ErrorState`, `Field`, `FreshnessGauge`, `Icon`, `Input`/`Textarea`, `MetricStrip`, `Modal`/`Drawer`, `PageHeader`, `Pagination`, `ProvenanceBadge`, `SearchableSelect`, `SegmentedControl`, `Select`, `Skeleton`, `StatusBadge`, `StatusPill`, `Tabs`, `ToastBanner`, `Tooltip`.

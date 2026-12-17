# ShelfZero P5.0 — Visual Design System Specification

**Theme Strategy:** **Hybrid Editorial AgriTech** (`light` for Farmer, FPO/Aggregator, Buyer, Storage Owner, Transporter, and Login/Public Verify; immersive obsidian-emerald `dark` for Network Operator).

---

## 1. Color & Surface Tokens

### Light Theme (Field & Commercial Roles)
- **Canvas (`--sz-bg`):** `248 247 242` (`#F8F7F2`) — Warm linen paper background that eliminates clinical white glare outdoors.
- **Elevated Surface (`--sz-surface`):** `255 255 255` (`#FFFFFF`) — Pure crisp cards separated via whisper shadows (`shadow-card`) and hairline borders (`226 229 221` / `1px`) instead of thick earthy frames.
- **Muted / Strip Surface (`--sz-soil-tint`):** `241 242 235` (`#F1F2EB`) — Subtle neutral contrast bands for tables and summary strips.
- **Brand Primary (`--sz-moss` / `--sz-moss-dark`):** `29 94 53` (`#1D5E35`) / `19 68 38` (`#134426`) — Deep forest emerald conveying trust, crop vitality, and modern SaaS craft.
- **Brand Accent Tint (`--sz-moss-tint`):** `232 245 236` (`#E8F5EC`) — Restrained botanical highlight.
- **Semantic Warning (`--sz-ochre`):** `180 105 14` (`#B4690E`) with soft tint `254 246 227`.
- **Semantic Urgent / Coral (`--sz-brick`):** `196 56 44` (`#C4382C`) with soft tint `254 238 235`.
- **Typography (`--sz-ink` / `--sz-ink-muted`):** `20 31 22` (`#141F16`) deep pine-charcoal primary text; `86 100 88` (`#566458`) secondary text.

### Dark Theme (`[data-theme="dark"]` — Network Operator Command Tower)
- **Obsidian Void (`--sz-bg`):** `9 16 12` (`#09100C`).
- **Command Surface (`--sz-surface`):** `15 26 20` (`#0F1A14`).
- **Elevated Panel (`--sz-surface-elevated`):** `21 36 27` (`#15241B`).
- **Hairline Grid (`--sz-border`):** `34 56 44` (`#22382C`).
- **Luminous Emerald (`--sz-moss`):** `34 197 94` / `52 211 153` (`#34D399`) with restrained ambient glow.
- **HUD Translucent Glass:** `bg-surface/85 backdrop-blur-md border border-border/80`.

---

## 2. Typography & Hierarchy

- **Display & Headings:** `'Plus Jakarta Sans', 'Noto Sans Devanagari', sans-serif` — Clean architectural geometry for crisp `PageHeader`, editorial numbers, and scannable hierarchy.
- **Body & Multilingual UI:** `'Inter', 'Noto Sans', 'Noto Sans Devanagari', sans-serif` — High legibility at small mobile sizes and across English, Marathi, and Hindi Devanagari scripts.
- **Numeric Precision:** Universal `tabular-nums` on prices (`₹`), quantities (`q`), temperatures (`°C`), and remaining freshness hours.
- **Editorial Scale:**
  - Hero Page Heading: `24px–30px` (`font-bold tracking-tight`)
  - Section Title: `17px–18px` (`font-semibold`)
  - Micro Eyebrow Label: `11px uppercase tracking-wider font-semibold text-ink-muted`

---

## 3. Component & Radius Grammar

- **Architectural SaaS Radii:**
  - Cards & Panels: `rounded-[16px]` (`1rem`) with `shadow-sm` and `border-border/80` (eliminates harsh boxy borders).
  - Primary Action Buttons (`Button`): `rounded-[10px]` (`min-h-[44px]`/`48px`) — crisp rectangular SaaS affordances instead of oval pills. Reserve `rounded-full` strictly for compact inline status chips and circular icon triggers.
  - Status Indicators (`StatusPill`): Compact subtle tint chip with a `6px` semantic status dot and crisp sentence/title text (never oversized `border-2` badges).
  - Form Controls: `rounded-[10px]`, `min-h-[44px]`, subtle recessed background (`bg-bg/70 focus:bg-surface`), crisp emerald focus ring.

---

## 4. Visual Storytelling & Progressive Disclosure Rules

1. **Every Screen Answers 3 Questions Immediately:** *Where am I?* (clean PageHeader + role nav) · *What matters here?* (visual focal card/map/pipeline, max 3–4 signals visible at once) · *What do I do next?* (1 clear primary CTA button).
2. **Guided Wizards & Drawers Over Permanent Wall-of-Forms:** Farmer harvest entry opens in a clean guided modal/drawer; Transporter "+ Schedule New Trip" opens in a clean slide-over drawer; Buyer "Place Offer" expands smoothly on demand.
3. **Human First, Engineering Second:** Farmers never see Q10/FEFO/Telemetry/RSL/SHA-256 on top-level cards. Technical inspection logs, calibration notes, and ledger hashes live inside expandable "Details" sections.
4. **Refined Motion (`prefers-reduced-motion` compliant):** Subtle `180ms` cubic-bezier fade/slide entrances, smooth SVG route flow on active logistics, zero continuous bouncing/distracting loops.

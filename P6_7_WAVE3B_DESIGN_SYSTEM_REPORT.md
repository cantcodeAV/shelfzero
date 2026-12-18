# ShelfZero P6.7 — Stage 3B Design System Report

**Branch:** `shelfzero/platform-upgrade`  
**Stage:** Wave 3 — Stage 3B ONLY (Unified Design System Engineering)  
**Stage 3C / 3D Status:** **NOT STARTED** (awaiting Stage 3B review & authorization)

---

## 1. Objective & Preservation Compliance

Stage 3B establishes **one unified, accessible, token-driven design system** powering ShelfZero's light agricultural workspaces (Public Homepage, Farmer, FPO/Aggregator, Commercial Buyer, Storage Owner, Transporter) and obsidian-emerald dark Command Center (Network Operator) without redesigning individual role pages yet (Stage 3C scope).

- Preserved `SHELFZERO_PROJECT_HANDOVER.md`, all Stage 3A / Wave 1 / Wave 2 backend and workflow code, all P6.6 audit reports, demo credentials, and all main databases (`shelfzero.db`, `shelfzero_demo.db`, `shelfzero_pre_p2_backup.db`).

---

## 2. Design-System Defects Resolved

1. **Inverted Tailwind `borderRadius` Scale (`frontend/tailwind.config.js`):**
   - Previously `sm: '12px'` was larger than `md: '10px'`, breaking component hierarchy.
   - Normalized monotonically: `none: 0px`, `xs: 4px`, `sm: 8px`, `DEFAULT/md: 12px`, `lg: 16px`, `xl: 20px`, `2xl: 24px`, `full: 9999px`.
2. **Dark-Mode Portal Inheritance & Scrim Contrast Bug (`frontend/src/App.tsx` + `Modal.tsx`):**
   - Previously `data-theme="dark"` lived only on an inner container inside `#root`, while `Modal` and `Drawer` portaled to `document.body`. Additionally, overlays used `bg-ink/50` where `--sz-ink` turns pale (`238 246 240`) in dark mode, turning dark-mode modals into white panels over a pale washed scrim.
   - Synced `document.documentElement.setAttribute('data-theme', activeTheme)` via `useEffect` in `ShelfZeroShell` and introduced semantic `--sz-backdrop` (`bg-backdrop/60`), `--sz-on-moss`, `--sz-border-strong`, `--sz-disabled`, `--sz-disabled-ink`, `--sz-info`, `--sz-info-tint`, and `--sz-focus`.
3. **Warning Token AA Contrast (`frontend/src/index.css`):**
   - Adjusted light-theme `--sz-ochre` from `217 119 6` (`~3.2:1` on white) to `180 83 9` (`#B45309`, verified **`5.02:1`** against white in headless Chrome) while keeping dark-theme amber (`251 191 36`, `#FBBF24`) high-contrast on obsidian surfaces.

---

## 3. Token & Theme Architecture

Full token specification is documented in [SHELFZERO_VISUAL_SYSTEM.md](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/SHELFZERO_VISUAL_SYSTEM.md) (Sections 6–7):

- **Light Theme (`:root`, `[data-theme='light']`):** Canvas `#FAFAF7`, Surface `#FFFFFF`, Moss `#155734` (`8.59:1` on `#FFFFFF` `--sz-on-moss`), Ink `#111C14` (`16.73:1` on canvas), Muted `#475B4D`, Ochre `#B45309`, Brick `#B91C1C`, Info `#0E7490`.
- **Dark Theme (`[data-theme='dark']` for Network Operator):** Canvas `#09100C`, Surface `#0F1A14`, Elevated `#15241B`, Moss `#34D399` (`10.01:1` on `#09100C` `--sz-on-moss`), Ink `#EEF6F0` (`17.48:1` on canvas), Muted `#9CB5A4`, Ochre `#FBBF24`, Brick `#F87171`, Info `#38BDF8`.
- **Typography & Layout Utilities (`frontend/src/index.css`):** `.sz-type-display`, `.sz-type-h1`, `.sz-type-h2`, `.sz-type-body`, `.sz-type-secondary`, `.sz-type-label`, `.sz-type-kpi`, `.sz-page`, plus `@media (prefers-reduced-motion: reduce)` safeguard.

---

## 4. Standardized Shared UI Component Inventory (`frontend/src/components/ui/`)

| Component | Status | Accessibility, Localization & Behavior |
|---|---|---|
| [Button.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/Button.tsx) | Upgraded | Semantic `on-moss` foreground, `disabled`/`disabled-ink` tokens, `aria-busy`, `40–48px` min heights, Devanagari flex wrapping, `info` variant added |
| [Input.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/Input.tsx) | **Added** | `Input` + `Textarea` with `useId()` label linking, `aria-invalid`, `aria-describedby`, `role="alert"` errors, adornments, `>=44px` height |
| [Select.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/Select.tsx) | **Added** | Accessible native select with `useId()`, custom chevron, error/hint linking, `>=44px` height |
| [SearchableSelect.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/SearchableSelect.tsx) | **Added** | `role="combobox"` + `role="listbox"`, `ArrowUp`/`ArrowDown`/`Home`/`End`/`Enter`/`Escape`, clearable, customizable placeholders |
| [DataTable.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/DataTable.tsx) | **Added** | Sortable `<th scope="col" aria-sort>`, horizontal overflow wrapper, integrated `SkeletonCard` loading and `EmptyState` |
| [Modal.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/Modal.tsx) | Upgraded | Focus trap (`Tab` / `Shift+Tab`), nested-safe `document.body` scroll lock, Escape dismiss, previous-focus restoration, `bg-backdrop/60` dark scrim |
| [Tabs.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/Tabs.tsx) | **Added** | `role="tablist"` / `role="tab"` / `aria-selected`, ArrowLeft/Right/Home/End keyboard navigation, `underline` & `segmented` variants |
| [StatusBadge.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/StatusBadge.tsx) & [StatusPill.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/StatusPill.tsx) | Standardized | Unified `success \| warning \| danger \| info \| neutral` status badge; `StatusPill` preserved as thin wrapper |
| [EmptyState.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/EmptyState.tsx) | Upgraded | Monotonic `rounded-lg`, optional icon slot, localized props |
| [ErrorState.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/ErrorState.tsx) | **Added** | `role="alert"` inline banner and card variants with customizable `retryLabel` and `onRetry` |
| [Skeleton.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/Skeleton.tsx) | Upgraded | Customizable `ariaLabel` (removes locked English loading text) + monotonic radius |
| [Tooltip.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/Tooltip.tsx) | **Added** | Hover + keyboard `:focus` trigger, `role="tooltip"`, Escape dismiss |
| [ConfirmationDialog.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/ConfirmationDialog.tsx) | **Added** | Focus-trapped confirm dialog built on `Modal`, inline API error display, loading lock |
| [Card.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/Card.tsx), [ActionCard.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/ActionCard.tsx), [Field.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/Field.tsx), [CropVisual.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/CropVisual.tsx), [PageHeader.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/PageHeader.tsx), [index.ts](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/components/ui/index.ts) | Standardized | Consistent tokens, error/required field states, and barrel exports |

---

## 5. Verification Results (Run After Final Code Edit)

1. **Frontend TypeScript & Production Build:**
   - Command: `npx tsc --noEmit; npm run build` (`tsc -b && vite build`)
   - Result: **PASSED in 22s**, exit code `0`, `✓ 576 modules transformed`, `✓ built in 6.27s`.
2. **Playwright Cross-Role & Design-System QA** (`p6_7_wave3b_verify.mjs`, isolated temporary demo DBs):
   - **Errors:** `0` console errors, `0` uncaught page errors, `0` HTTP 5xx responses.
   - **Radius Monotonicity:** Computed `borderRadius` verified: `sm: 8px < md: 12px < lg: 16px < xl: 20px`.
   - **WCAG Contrast Verification (Computed in Chrome):**
     - Light Theme text/bg: **`16.73:1`** | Light primary CTA (`moss` / `on-moss`): **`8.59:1`** | Warning `ochre` on white: **`5.02:1`**
     - Dark Theme text/bg: **`17.48:1`** | Dark primary CTA (`moss` / `on-moss`): **`10.01:1`** | Dark Portal Drawer surface/ink: **`16.19:1`**
   - **Keyboard & Portal Accessibility:** Verified `Tab` navigation focus on `/login`, Portal `Drawer` opens in Operator dark mode with `focusInsideDialog: true`, `bodyOverflowLocked: true`, `Tab` trapped inside `[role="dialog"]` (`trappedAfterTab: true`), and `Escape` closes and restores scroll (`closedAfterEscape: true`).
   - **Responsive Overflow (`scrollWidth <= innerWidth`):** `overflowX: false` across Public (`1440×900`), Farmer (`1440×900` & `390×844`), Aggregator (`768×1024`), Buyer (`1440×900`), Storage (`1440×900`), Transporter (`1440×900`), and Operator (`1440×900`).
   - **Screenshots:**
     - [p6_7_wave3b_public_1440.png](file:///C:/Users/Nishit%20Rathod/.gemini/antigravity/brain/7c91caa6-48cb-4de2-9141-0ee2dd8caf8b/p6_7_wave3b_public_1440.png)
     - [p6_7_wave3b_farmer_1440.png](file:///C:/Users/Nishit%20Rathod/.gemini/antigravity/brain/7c91caa6-48cb-4de2-9141-0ee2dd8caf8b/p6_7_wave3b_farmer_1440.png)
     - [p6_7_wave3b_farmer_mr_390.png](file:///C:/Users/Nishit%20Rathod/.gemini/antigravity/brain/7c91caa6-48cb-4de2-9141-0ee2dd8caf8b/p6_7_wave3b_farmer_mr_390.png)
     - [p6_7_wave3b_aggregator_768.png](file:///C:/Users/Nishit%20Rathod/.gemini/antigravity/brain/7c91caa6-48cb-4de2-9141-0ee2dd8caf8b/p6_7_wave3b_aggregator_768.png)
     - [p6_7_wave3b_buyer_1440.png](file:///C:/Users/Nishit%20Rathod/.gemini/antigravity/brain/7c91caa6-48cb-4de2-9141-0ee2dd8caf8b/p6_7_wave3b_buyer_1440.png)
     - [p6_7_wave3b_storage_1440.png](file:///C:/Users/Nishit%20Rathod/.gemini/antigravity/brain/7c91caa6-48cb-4de2-9141-0ee2dd8caf8b/p6_7_wave3b_storage_1440.png)
     - [p6_7_wave3b_transport_1440.png](file:///C:/Users/Nishit%20Rathod/.gemini/antigravity/brain/7c91caa6-48cb-4de2-9141-0ee2dd8caf8b/p6_7_wave3b_transport_1440.png)
     - [p6_7_wave3b_operator_drawer_1440.png](file:///C:/Users/Nishit%20Rathod/.gemini/antigravity/brain/7c91caa6-48cb-4de2-9141-0ee2dd8caf8b/p6_7_wave3b_operator_drawer_1440.png)

---

## 6. Known Limitations / Stage 3C Handoff

- Existing role pages still contain inline Tailwind `<input>` / `<select>` / ad-hoc filter tabs / nested `rounded-sm` panels from pre-Stage 3B code. Per authorization rules, bulk migration of all six role pages onto the new `Input`, `Select`, `SearchableSelect`, `DataTable`, `Tabs`, `ErrorState`, and `ConfirmationDialog` primitives is deferred to **Stage 3C**.
- `frontend/package.json` has no standalone Vitest unit runner configured (`typecheck` and `build` only); component behavior was verified at runtime via TypeScript strict checking and Playwright DOM assertions.
- Note on `p6_7_wave3b_farmer_mr_390.png`: the mobile viewport check (`390×844`) verified layout and zero overflow cleanly, while the language selector remained in `EN` because Farmer topbar language switching uses the custom language control rather than a bare `<select>`.

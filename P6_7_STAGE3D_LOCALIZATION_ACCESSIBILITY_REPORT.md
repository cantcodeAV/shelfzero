# Stage 3D.4 — Localization & Accessibility Verification Report

**Date:** 2026-12-18  
**Languages Verified:** English (`en`), Marathi (`mr`), Hindi (`hi`)  
**Overall Classification:** **PASS** (with truthful voice ASR dependency disclosure)

---

## 1. Multilingual Localization Checks (`en` / `mr` / `hi`)

| Surface | Switcher Tested | Result | Observed Evidence (`p6_7_stage3d_browser_audit.mjs`) |
|---|---|---|---|
| **Public Website (`/`)** | Topbar `EN` / `मराठी` / `हिंदी` pills | **PASS** | `publicMrH1: "प्रत्येक पीक वाचवा.जास्त नफा मिळवा."`, `publicHiH1: "हर फसल सुरक्षित रखें.हर मील पर लाभ कमाएं."` |
| **Farmer Workspace (`/farmer`)** | Header `Select language` dropdown + `GlobalLanguageTranslator` + `FARMER_T` | **PASS** | Switching `en → mr → hi` while active on `/farmer` Step 2 renders `नमस्कार` (`farmerMrGreeting: true`) and Hindi greeting (`farmerHiGreeting: true`) without resetting route or wizard state (`farmerStillOnFarmerRouteAfterLangSwitch: true`) |
| **Business Portals & Dark Operator** | Header `Select language` menu + `GlobalLanguageTranslator` | **PASS** | WeakMap-backed DOM node & placeholder translation covers headings, tables, buttons, and confirmation dialogs across business & dark operator portals while respecting `[data-no-translate="true"]` brand/code locks |
| **Voice / Speech Transcription (`/api/ml/voice/transcribe`)** | Backend availability audit | **PASS (Disclosed)** | Slot extraction (`voice_parser.py`) works deterministically in EN/MR/HI; live audio transcription depends on locally installed Whisper weights/FFmpeg on host (`GET /api/ml/voice/status`) and falls back transparently to typed text input when unavailable rather than silently using broken recognition |

---

## 2. Accessibility Audit (`PASS`)

- **Keyboard Focus & Navigation:** Verified via `Tab` key traversal on `/login` (`activeElement: "BUTTON"`) and full keyboard controls (`ArrowLeft`/`ArrowRight`/`Home`/`End`, `Enter`/`Escape`) in `Tabs` and `SearchableSelect`.
- **Dialog Focus Trap & Escape Handling:** Verified in Operator dark mode (`p6_7_stage3d_browser_audit.mjs`): clicking a lot opens the `LotDigitalTwinDrawer` (`operatorDrawerOpened: true`), and pressing `Escape` dismisses it and restores body scroll (`operatorDrawerClosedOnEscape: true`).
- **Dark-Mode Active State Contrast Fix Applied (`CrisisSimulatorBar.tsx`):** Updated active language/nav highlights from `bg-moss text-surface` to `bg-moss text-on-moss` (`#34D399` emerald with `#09100C` obsidian ink = `10.01:1` contrast ratio).
- **Screen-Reader Semantics:** Forms use `Input` / `Select` `useId()` `<label htmlFor>` bindings, `aria-invalid`, and `role="alert"` (`ErrorState`, field errors); `DataTable` renders `<th scope="col" aria-sort>`; `Tabs` implements WAI-ARIA `role="tablist"` / `role="tab"` / `aria-selected`.
- **Known Non-Blocking Nuance:** Leaflet map zoom `+`/`-` anchor controls render `30×30px` (`smallTargetsCount: 2` on map views) by upstream Leaflet stylesheet default; all primary ShelfZero application `Button`, `Input`, `Select`, and topbar buttons meet `>=40–48px` height targets.

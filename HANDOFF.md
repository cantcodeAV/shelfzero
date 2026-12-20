# ShelfZero — Detailed Project Handoff (Branch: `Tanmay`)

> **For the next PC / assistant:** Pull the `Tanmay` branch from `https://github.com/cantcodeAV/shelfzero.git` before making any edits:
> ```bash
> git fetch origin
> git checkout Tanmay
> git pull origin Tanmay
> ```

---

## 1. Repository & Current Git State
- **Remote:** `https://github.com/cantcodeAV/shelfzero.git`
- **Branch:** `Tanmay` (tracks `origin/Tanmay`)
- **Author used on commits:** `Tomeseto <tanmaypadwal08@gmail.com>`
- **Commit chain:**
  1. `fed320b` — `Merge remote-tracking branch 'origin/main' into shelfzero/platform-upgrade` *(pre-Claude baseline; source for restored full pages)*
  2. `d00efd4` — `wip: switch ASR to asr-r7-v2, farmer consent, crop tracking, and phase 1 farmer UI redesign` *(all prior Claude Code work, 146 files)*
  3. **This commit** — Phone+PIN sign-in, provider EN/MR/HI upgrades, restoration of full feature-rich farmer pages, `CropJourneyBar`, destination/consent clarity on `/farmer`, `/decisions`, `/rescue`, `/agg/listings`, `/aggregator`, `/command`, `/rescue` EN/MR/HI localization, UI polish, and this updated `HANDOFF.md`.
- **Large ML files NOT in git (`.gitignore`):**
  - Oversized Whisper weights were zipped locally to `L:\TanmayPadwal\shelfzero_large_models.zip` (outside GitHub; ~1.80 GB) containing `ml_research/artifacts/speech/asr-r7-v1/model.safetensors` and `asr-r7-v2/model.safetensors`.
  - Copy that zip manually if transferring to another PC that needs local ASR inference. Its config/tokenizer metadata (`asr-r7-v2/*.json`) IS committed in `d00efd4`.

---

## 2. Locked-In Product & Design Rules (Do Not Break)
1. **Color Scheme (`frontend/src/index.css` — landing page tokens):**
   - Light mode (default):
     - `--sz-bg`: `251 246 233` (`#FBF6E9` warm cream)
     - `--sz-surface`: `255 255 255`
     - `--sz-border`: `235 225 204` (`#EBE1CC`), `--sz-border-strong`: `206 191 160`
     - `--sz-ink`: `34 21 43` (`#22152B` plum ink), `--sz-ink-muted`: `92 78 102`
     - `--sz-moss`: `21 87 52` (`#155734` deep forest), `--sz-moss-dark`: `15 66 39` (`#0F4227`), `--sz-moss-tint`: `230 242 233`
     - `--sz-marigold`: `255 177 43` (`#FFB12B`), `--sz-marigold-light`: `255 194 81`, `--sz-marigold-deep`: `200 105 10`
     - `--sz-ochre`: `160 76 5`, `--sz-brick`: `190 33 16`, `--sz-info`: `31 88 132`
   - Optional dark control-room theme exists in `index.css` for `operator` role only (`darkScreen` toggle).
   - **Do NOT change the color scheme.**
2. **Visual tone:** Sleek, modern, welcoming, respectful, adult, NOT flashy, NOT generic AI-looking, and **NOT toddler/cartoonish** (do NOT bring back `PipSays` or `CropFace` smiley SVGs).
3. **Zero lost functionality:** Keep every existing feature, chart, map, QR record, ML check, voice tool, booking, collective, clearing round, rescue tier, simulator, advisor, and dispute. **Never strip full pages down or hide them behind `?full=1`.**
4. **Core UX decisions confirmed by the user:**
   - **Price shown to farmers:** Real price minus truck (net realization).
   - **Who decides allocation:** Farmer says yes first (no silent moves/donations/rescues).
   - **Farmer sign-in:** Mobile number (`+91` + 10 digits) + 6-digit PIN (email/password & Supabase kept as secondary option).
   - **Help button phone number:** Their nearest FPO.
5. **Trust & destination visibility:** Whenever produce goes to a food bank, donation org, processor, buyer, FPO, cold storage, or truck, clearly show **where it is going**, **who has it**, **honest money (`₹0` for donations)**, **contact phone**, **current step**, and **what happens next**.
6. **Photography:** Real images live in `frontend/public/images/` (`farm-sunrise.jpg`, `hero-farmer.jpg`, `mandi-market-corridor.jpg`, `cold-storage-hub.jpg`, `reefer-freight-corridor.jpg`, `wholesale-buyer-crates.jpg`, `fpo-collection-center.jpg`, `tomato.jpg`, `onion.jpg`, `potato.jpg`).
7. **Storage / paths:** Keep project work and caches on `L:\` drive when on the original machine.

---

## 3. What Claude Code Did (Commit `d00efd4`)
### Backend (Kept & Active)
- `backend/crop_track.py` (+627) — Full harvest-to-money tracking model powering `/crop/:lotId` and `useMyCrops()`.
- `backend/farmer_consent.py` (+530) — Farmer yes/no consent workflow before off-plan allocations, redirects, or rescues.
- `backend/farmer_messages.py` (+99) — Farmer-facing plain message/notification layer.
- `backend/sell_options.py` (+204) — Net-after-truck selling options helper.
- `backend/workflow_service.py` (+239/-42), `backend/workflow_store.py` (+160/-20), `backend/workflow_models.py` (+23/-10) — Consent integration and **`_strip_private` public QR redaction** (verified zero leaks of real phone, money, or `farmer_id` across all 12 lots).
- `backend/main.py` (+200/-36), `backend/state.py` (+137/-18), `backend/models.py`, `backend/clearing_service.py`, `backend/inventory_service.py`, `backend/notification_service.py`, `backend/demo_seed.py`, `backend/db_store.py`.
- `backend/engines/ml_inference.py` (+27/-15) & `ml_research/artifacts/speech/asr-r7-v2/*.json` — Switched Whisper ASR to **`asr-r7-v2`** (HI+MR avg error improved from 17.8% → 16.9%). Updated `docs/ml/ML_WIRING.md`.
- `backend/engines/weather_intelligence.py` (+6).
- Backend tests added/updated: `backend/tests/farmer_yes.py`, `test_farmer_decides.py`, `test_role_feature_audit.py`, plus updates to `test_acceptance_gate.py`, `test_final_hardening_regression.py`, `test_final_release_closure.py`, `test_p1_unified_platform.py`, `test_p2_flagship.py`, `test_p3_intelligence_automation.py`, `test_p6_7_stage3d_release_gate.py`, `test_p6_7_wave1_regression.py`, `test_p6_7_wave3a_regression.py`.

### Frontend (Commit `d00efd4` — Mixed: Good Foundation vs Rejected Minimalism)
- **Palette & theme:** `frontend/index.html`, `frontend/tailwind.config.js`, `frontend/src/index.css` switched to landing-page palette (cream/forest/marigold/plum).
- **Layout & navigation:** `Brand.tsx`, `DemoTools.tsx`, `SideNav.tsx`, `TopBar.tsx`, `nav.ts` (replaced `FarmerSidebar.tsx`, `ProviderSidebar.tsx`, `CrisisSimulatorBar.tsx`, `DemoFooterBar.tsx`).
- **Help & voice:** `HelpDrawer.tsx`, `VoiceAssistant.tsx`, `howItWorks.ts`, `useNearestFpo.ts`.
- **Shared crop/i18n libs:** `lib/crops.ts`, `lib/cropWords.ts`, `lib/drafts.ts`, `lib/places.ts`, `lib/speech.ts`, `lib/voiceRoutes.ts`, `lib/words.ts`, `components/ui/Listen.tsx`, `components/ui/CallCard.tsx`.
- **Farm tracking components:** `components/farm/MoneySum.tsx`, `PartCard.tsx`, `PickCrop.tsx`, `Steps.tsx`.
- **Minimalist pages added in `frontend/src/pages/farmer/` (15 files):** `AddHarvestPage.tsx`, `AskPage.tsx`, `CropPage.tsx`, `GroupsPage.tsx`, `HealthPage.tsx`, `HomePage.tsx`, `MessagesPage.tsx`, `MoneyPage.tsx`, `RecordPage.tsx`, `SavePage.tsx`, `SellPage.tsx`, `StorePage.tsx`, `TruckPage.tsx`, `WaitPage.tsx`, `WeatherPage.tsx`, plus `pages/ServicesPage.tsx`.
- **Cartoon UI components added:** `components/ui/CropFace.tsx`, `components/ui/PipSays.tsx`.
- **Full pages deleted by Claude in `d00efd4`:** `FarmerHomePage.tsx` (−2,016 lines), `FarmerSellBuyView.tsx` (−1,067 lines), `CrisisSimulatorBar.tsx` (−757), `DemoFooterBar.tsx` (−128), `FarmerSidebar.tsx` (−280), `ProviderSidebar.tsx` (−202).
- **Problem with Claude's Phase 1 UI:** The user rejected the stripped-down `pages/farmer/*` views and `PipSays`/`CropFace` cartoons as empty and toddler-like ("why is everything gone... looks like a website for a toddler to play with").

---

## 4. What Was Kept vs Restored vs Removed / Superseded

| Area | Status | Details |
| --- | --- | --- |
| Backend consent, tracking, `_strip_private`, `sell_options`, `asr-r7-v2` | **KEPT** | Untouched and verified working with pytest + live UI |
| Landing-page palette (`index.css`, `tailwind.config.js`) | **KEPT** | Cream `#FBF6E9`, forest `#155734`, marigold `#FFB12B`, plum `#22152B` |
| `TopBar`, `SideNav`, `DemoTools`, `HelpDrawer`, `VoiceAssistant`, `Listen`, `CallCard`, `lib/*` | **KEPT & ENHANCED** | `SideNav` now shows all main + more tools for farmers; active state uses `bg-moss text-on-moss` + `text-marigold` icon |
| `pages/farmer/CropPage.tsx` & `components/farm/PartCard.tsx` (`/crop/:lotId`) | **KEPT & DE-CARTOONED** | Removed `PipSays`/`CropFace` cartoons; replaced with crisp status card + `CropVisual` photo |
| `pages/farmer/AddHarvestPage.tsx` (`/add`) | **KEPT** | Still routed at `/add` for farmer mode |
| `FarmerHomePage.tsx` (2,016 lines) | **RESTORED** (from `fed320b`) + **ENHANCED** | Wired `CropJourneyBar` below hero + added `Track` (`/crop/:lotId`) buttons on batch cards |
| `FarmerSellBuyView.tsx` (1,067 lines) | **RESTORED** (from `fed320b`) + **ENHANCED** | Added EN/MR/HI **Before you confirm** net-price & trust note |
| `DecisionsPage.tsx`, `StoragePage.tsx`, `DispatchPage.tsx` | **RESTORED** to full views | Use `FarmerSellBuyView`, `FarmerStorageView`, `FarmerTransportView` |
| `App.tsx` route gating (`?full=1` toggle) | **REMOVED** | Full pages now render directly: `FarmerHomePage`, `QrPassportPage`, `LotIntelligencePage`, `CollectivesPage`, `RescueNetworkPage`, `WeatherIntelligencePage`, `NotificationsGovernancePage`, `SimulatorSandboxPage`, `AiAdvisorPage`, plus `<RescueCascadeModal />` for all roles |
| `FarmerSidebar.tsx`, `ProviderSidebar.tsx`, `CrisisSimulatorBar.tsx`, `DemoFooterBar.tsx` | **STILL REMOVED** | Replaced by unified `SideNav.tsx`, `TopBar.tsx`, and `DemoTools.tsx` (no regression; demo tools accessible via top bar) |
| `pages/farmer/{HomePage,SellPage,StorePage,TruckPage,MoneyPage,RecordPage,GroupsPage,HealthPage,WeatherPage,AskPage,MessagesPage,SavePage,WaitPage}.tsx` & `ServicesPage.tsx` | **UNROUTED / LEGACY** | Still exist in repo from `d00efd4` (not deleted so nothing is lost), but no longer rendered on primary farmer routes; `MessagesPage.tsx` also holds an unused `PinCard` since live Mobile+PIN management moved to `TopBar.tsx` |
| `components/ui/{PipSays,CropFace}.tsx` | **NOT USED on active farmer pages** | Files remain on disk from `d00efd4` (`CropFace` still imported only if unused/legacy — do not re-introduce on farmer views) |

---

## 5. What We (Antigravity) Added & Fixed in This Commit

### Phase 2 — Mobile Number + 6-Digit PIN Sign-In (DONE & TESTED)
- **`backend/db_store.py`:** Added SQLite migrations for `phone_norm` (unique partial index), `pin_hash` (salted `scrypt`), `pin_attempts`, `pin_locked_until`; added `PinLockedError`, `normalize_phone`, `_format_phone`, `validate_pin`, `_next_farmer_id`, `register_local_farmer_phone`, `authenticate_local_farmer_phone` (5 wrong tries → 15-min lockout), `set_farmer_pin`.
- **`backend/models.py`:** Added `FarmerPhoneRegisterRequest`, `FarmerPhoneLoginRequest`, `FarmerSetPinRequest`; `FarmerAuthResponse.email` defaults to `""` + `phone_last4: str = ""`; `AuthConfigResponse.phone_pin_enabled: bool = True`.
- **`backend/main.py`:** Added `POST /api/auth/register-phone` (201), `POST /api/auth/login-phone` (200 / 401 / 429), `POST /api/auth/pin` (uses `actor["actor_id"]` and `actor["user"].get("is_demo")`). Email/password, Supabase, and demo logins untouched.
- **`backend/tests/test_phone_pin_auth.py`:** New 5-test suite covering register, login, lockout, existing email user setting PIN, and validation.
- **`frontend/src/types/shelfzero.ts`, `services/api.ts`, `context/ShelfZeroContext.tsx`:** Added `loginFarmerPhone`, `registerFarmerPhone`, `setFarmerPin`.
- **`frontend/src/pages/FarmerLoginPage.tsx`:** Default `+91` 10-digit Mobile + 6-digit PIN flow (Sign in / New account with confirm PIN), EN/MR/HI with `Listen`, plain anti-scam safety copy (removed `scrypt`/`SQLite`/`encrypted in database` jargon), red `*` on Mobile number, `"Create a free account"` subtitle, `min-h-[44px]` touch targets, email/password toggle kept.
- **`frontend/src/components/layout/TopBar.tsx`:** Added **Mobile & PIN sign-in** menu item + modal wired to `shelfZeroApi.setFarmerPin` (hidden on demo accounts), direct **Demo tools** button (`xl:inline-flex` when `canSwitchDemo`), **Switch account** button, and sign-out redirect (`navigate('/login', { replace: true })`).
- **`frontend/src/pages/farmer/MessagesPage.tsx`:** Contains `PinCard` on Settings tab (fallback copy; primary PIN flow is now in `TopBar.tsx`).

### Phase 3 — Transporter, Storage, Buyer + Shared UI Fixes (DONE & LIVE-VERIFIED)
- **`frontend/src/lib/providerWords.ts` (new):** EN/MR/HI helpers: `statusText`, `readingModeText`, `unitText`, `stageText`, `gradeText`, `storageTierText`.
- **`TransporterBookingsPage.tsx`:** EN/MR/HI (`useWords` + `data-no-translate="true"`), plain next-step lines, tap-to-call, larger action buttons.
- **`TransporterTripsPage.tsx`:** Restored deep-forest/marigold editorial banner (`reefer-freight-corridor.jpg`), removed fake defaults (`Raju Shinde` / `+91-90000-00001`), restored modal header + `ModalCloseButton`, 2-col modal grid, localized units/money/dates/places, tap-to-call driver phone, `h-[520px]` map.
- **`StorageBookingsPage.tsx`:** EN/MR/HI, fixed raw `b.status` → `statusText`, localized load digits/units/rooms, clear next-step lines.
- **`StorageDetailsPage.tsx`:** Restored editorial banner (`cold-storage-hub.jpg`), replaced raw `iot_readings`/`CHM-DEMO-2A` error with friendly localized message, shortened room dropdown label, localized tier/moisture/door/readings/`per week`, tightened rates table (no horizontal scrollbar at `1440px`).
- **`BuyerPortalPage.tsx`:** Restored editorial banner (`wholesale-buyer-crates.jpg`), translated all 54 hardcoded English strings, removed fake `'2600'` offer rate and `'Within 24 hours'` defaults, removed directional `"on the right"`/`"उजवीकडे"` copy, restored modal header + `ModalCloseButton`, routed offer errors into modal (`setModalError`), added next-step line per order.
- **Shared UI fixes:**
  - `CropVisual.tsx`: added `shrink-0` to prevent squished thumbnails.
  - `Select.tsx`: removed double caret (`chevron-down` overlay + `appearance-none`).
  - `PageHeader.tsx`: `min-w-0 flex-1 basis-72` + `shrink-0` (fixed button wrapping on `/buyer`).
  - `AgriRadarMap.tsx`: tighter bottom legend spacing (fixed clipping).
  - `DemoExplorerPanel.tsx`: added `loading` state while fetching `/api/auth/demo-accounts` (stopped flashing `"Demo farmer"` on non-farmer roles).

### Farmer Journey, Destination Clarity & Consent Cues (DONE & LIVE-VERIFIED)
- **`frontend/src/components/farmer/CropJourneyBar.tsx` (new):** Grounded, non-flashy section rendered below the `/farmer` hero:
  1. **4-step linear workflow bar** (`Add harvest` → `Compare & choose` → `Store or transport` → `Track & get paid`), auto-highlighting current step from live `useMyCrops()`.
  2. **Your approval needed** marigold-bordered consent cards (`state === 'your_answer'`) showing destination type (Food Bank / Donation / Buyer / FPO / Factory), honest amount (`₹0 · Donation` or net estimate), requester, `Listen`, and `Review & decide → /crop/:lotId`.
  3. **Where your harvest is going** live custody cards (`held` / `moving`) with `CropVisual`, destination badge/place, next-step line, `Call` `tel:` link, `Listen`, and `Track details → /crop/:lotId`.
  4. **3-point anti-scam trust strip** (no sale/donation without approval, free to list/compare, real local FPO help).
- **`FarmerHomePage.tsx`:** Imported & mounted `<CropJourneyBar />` and added **`Track`** (`/crop/:lotId`) buttons on spotlight and list batch cards.
- **`FarmerSellBuyView.tsx`:** Added EN/MR/HI **Before you confirm** note in sticky right rail.
- **`RescueNetworkPage.tsx`:** Added EN/MR/HI approval & `₹0` food-bank/donation banner, `Track destination` / `Track lot` links (`/crop/:lotId`), and full `useWords()` + `data-no-translate="true"` localization (eliminated mixed Hinglish word-swaps in Marathi/Hindi).
- **`AggregatorListingsPage.tsx`:** Added **Farmer consent rule** banner above 3-step intake stepper.
- **`AggregatorPage.tsx`:** Added **Provenance & consent** banner above telemetry strip.
- **`CommandCenter.tsx`:** Added `· Farmer approves before rescue dispatch` to the freshness risk alert banner.
- **`SideNav.tsx` & `nav.ts`:** Show all `nav.main` + `nav.more` items for farmers with plain respectful EN/MR/HI labels (`Dashboard`, `Sell & Compare`, `Cold Storage`, `Shared Transport`, `Payments & QR`, `Sell Together`, `Farmer Groups`, `Quick Sale & Rescue`, `Crop Health & ML`, `Weather & Roads`, `AI Advisor`, `What-If Simulator`, `Alerts & Complaints`).

---

## 6. Verification Results
- **Frontend type-check & production build:** `npx.cmd tsc --noEmit` + `npx.cmd vite build` → **PASS** (`3.33s`, 0 errors).
- **Backend pytest** (no backend changes since): **27 passed** across `test_phone_pin_auth.py`, `test_farmer_decides.py`, `test_provider_views_e2e.py`, `test_connected_workflow.py`, `test_multi_account_demo.py`, `test_phase1_crop_journey_integrity.py`. Earlier run (`test_db_isolation.py`, `test_api_and_ws.py`, `test_phone_pin_auth.py`): **12 passed**.
- **Public QR privacy audit:** Checked all 12 lots via `build_enriched_passport_view(..., public_mode=True)` — 0 real phone, money, or `farmer_id` leaks.
- **Live browser verification (`1440×900`, 0 HTTP `>= 400` errors):**
  - **PASS:** `/farmer` (hero + `CropJourneyBar` + custody cards + trust strip + batch `Track` buttons), `/crop/LOT-DEMO-101`, `/crop/LOT-DEMO-102`, `/decisions` (`Before you confirm` note), `/rescue` (EN + Marathi cleanly localized in Devanagari, `₹0 · दान` banner, `Track destination`), `/agg/listings`, `/aggregator`, `/command`, `/transport/trips`, `/store/details`, `/buyer`, `/storage`, `/dispatch`, `/passport`, `/intelligence`.

---

## 7. Phase Checklist — What Is Done vs Remaining

Original phases from Claude Code's plan:
1. **New look, tracking, home, add, sell pages** — **DONE** (Claude `d00efd4` foundation; Antigravity restored full pages and added `CropJourneyBar` + `Track` links + `Before you confirm` trust note).
2. **Phase 1: Finish the farmer pages** — **MOSTLY DONE**
   - Done: `/farmer`, `/crop/:lotId`, `/decisions`, `/storage`, `/dispatch`, `/rescue`, `/passport`, `/intelligence`, full nav access, linear journey bar, trust strip, destination/custody cards.
   - Remaining polish (optional):
     - On `/crop/:lotId` (`CropPage.tsx`), `FreshnessGauge` renders a stylized tomato circle on farm-only lots with no timeline yet — replace or tone down only if user finds it distracting.
     - Audit `CollectivesPage.tsx`, `SellTogetherPage.tsx`, `QrPassportPage.tsx`, `LotIntelligencePage.tsx`, `WeatherIntelligencePage.tsx`, `NotificationsGovernancePage.tsx`, `SimulatorSandboxPage.tsx`, `AiAdvisorPage.tsx` for any remaining jargon, confusing next steps, or weak MR/HI translations (functionality is already live and intact).
     - Test the `Your approval needed` consent card on `/farmer` with a live pending rescue/redirection request (seeded demo farmer currently had 0 pending consent requests).
     - Optionally clean up unused legacy `pages/farmer/*` files (except `CropPage.tsx`, `AddHarvestPage.tsx`) once user confirms they won't be needed.
3. **Phase 2: Mobile number and PIN sign-in** — **DONE & TESTED** (backend + `FarmerLoginPage` + `TopBar` modal + `test_phone_pin_auth.py`).
4. **Phase 3: Transporter, storage and buyer pages** — **DONE & LIVE-VERIFIED**
   - Remaining minor gaps:
     - Demo data has `0` ready crop bundles for Buyers initially, so the buyer `"Make offer"` modal could not be exercised live without first creating a bundle as FPO.
     - Demo drivers share placeholder phone numbers (`+91-91111-50001` / `50002`).
     - `/buyer`'s `"Find crops"` button routes to `/matching` (`MarketMatchingPage.tsx`), which has a `"Post Buyer Demand -> /buyer"` button for buyers, but is still primarily a Farmer selling view (no direct buyer bid action on that page).
     - Server-generated buyer event details (`"Rs 12,600"`, `"Settlement pending payout"`) and ASCII digits inside `Tabs` badges stay English when Marathi is selected.
5. **Phase 4: Farmer company (FPO) and operator pages** — **PARTIAL**
   - Done: Added farmer-consent / provenance cues on `AggregatorListingsPage.tsx`, `AggregatorPage.tsx`, and `CommandCenter.tsx`.
   - Remaining:
     - Full EN/MR/HI localization (`useWords()` + `data-no-translate="true"`) on `AggregatorListingsPage.tsx`, `AggregatorStockPage.tsx`, `AggregatorPage.tsx`, `CommandCenter.tsx`, `OperationalAnalyticsPage.tsx`, `DigitalTwinPage.tsx`, and `VerifyPage.tsx` (currently mostly English / rely on DOM word-swapper).
     - Review `AggregatorStockPage.tsx` in detail for any raw IDs or unclear next-step copy.
     - Confirm operator incident escalation / rescue cascade modal explicitly shows farmer-approval status inside the modal flow itself.
6. **Phase 5: Languages and final check** — **REMAINING**
   - Run a systematic EN / Marathi (`मराठी`) / Hindi (`हिंदी`) sweep across **all** routes (checking for mixed Hinglish from `GlobalLanguageTranslator`, raw DB IDs, backend English `opt.reason` strings on `/rescue`, and Devanagari digit consistency in `Tabs` badges).
   - Check mobile viewport (`390×844` / `360×800`) across key farmer & provider flows (recent audit verified desktop `1440×900` only).
   - Test unauthenticated redirect UX: visiting `/farmer` while signed out currently renders `FarmerLoginPage` in-place at URL `/farmer` instead of redirecting URL to `/login` (`App.tsx:126-132`).
   - Run full backend pytest suite and final end-to-end smoke test (farmer logs harvest → FPO accepts/pools → storage/transport booking → buyer offer → rescue consent Yes/No → public QR scan).

---

## 8. Commands & Known Gotchas on Windows
- **Frontend type-check & build** (use `npx.cmd` — PowerShell execution policy blocks `npx.ps1`):
  ```powershell
  Set-Location frontend
  npx.cmd tsc --noEmit
  npx.cmd vite build
  ```
- **Run Backend (FastAPI):**
  ```powershell
  backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
  ```
- **Run Frontend (Vite):**
  ```powershell
  npm.cmd run dev --prefix frontend
  ```
- **Run Backend Tests:**
  ```powershell
  backend\.venv\Scripts\python.exe -m pytest backend/tests/test_phone_pin_auth.py backend/tests/test_farmer_decides.py backend/tests/test_provider_views_e2e.py backend/tests/test_connected_workflow.py backend/tests/test_multi_account_demo.py backend/tests/test_phase1_crop_journey_integrity.py
  ```
- **Note on `Listen.tsx`:** Uses browser Web Speech API (`speechSynthesis`); it hides itself when the OS/browser has no TTS voice for the selected language (e.g., headless Chromium lacks `mr-IN`).
- **Note on PowerShell encoding:** Always pass `-Encoding UTF8` when inspecting Devanagari files with `Get-Content` to avoid mojibake display; actual repo files are clean UTF-8.
- **Note on backend `_require_actor()`:** Returns `actor["actor_id"]` and `actor["user"]` (NOT `actor["farmer_id"]` / `actor["is_demo"]`).

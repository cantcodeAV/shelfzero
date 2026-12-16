# ShelfZero — Project Handoff Context

> **For the incoming assistant:** Start by pulling the latest `main` branch from `https://github.com/cantcodeAV/shelfzero.git` before making any edits:
> ```bash
> git pull origin main
> ```

---

## 1. Repository & Current Git State
- **Remote:** `https://github.com/cantcodeAV/shelfzero.git`
- **Branch:** `main` (in sync with `origin/main`)
- **Latest Commits:**
  - `eb7d5c3` — `Merge remote-tracking branch 'origin/main'` (resolved UI + farmer-auth/voice-intake merge cleanly)
  - `23771a1` — `Farmer-first UI redesign, KisanMitra palette, simplified tables and charts`
  - `b910d42` — `Per-farmer isolation, encrypted Supabase Auth/RLS login, and interactive Farmer Sell/Buy flow`
  - `302581c` — `Move Storage Options & Savings vs Open Shade table to Storage page`
  - `2ff7491` — `Farmer-first Home UI, strict EN/MR/HI localization, SQLite real-data persistence, and OpenAI Whisper voice intake`

---

## 2. Strict Scope & Design Rules (Must Preserve)
Unless the user explicitly asks to change backend logic or state management:
1. **UI-ONLY changes:** Do not touch `backend/`, `frontend/src/hooks/`, `frontend/src/services/`, `frontend/src/context/`, or `frontend/src/types/`.
2. **Color Palette (`frontend/tailwind.config.js` & `frontend/src/index.css`):**
   - `bg`: `#F7F5E9` (warm cream page background)
   - `surface`: `#FCFBF7` (card surface)
   - `border`: `#E4E2D5`
   - `ink`: `#232B1E`, `ink-muted`: `#5E6656`
   - `moss`: `#3F5531`, `moss-dark`: `#2F4224`, `moss-tint`: `#E3F2DE`
   - `soil`: `#3B4D2E`, `soil-dark`: `#2B3A21`, `soil-tint`: `#EFECE0`
   - `sand`: `#7E9A68`, `ochre`: `#9A6B16` (`ochre-tint`: `#FEF3D7`), `brick`: `#B84A32` (`brick-tint`: `#FCE8DF`)
   - **No** gradients, pure `#FFFFFF`/`#000000` backgrounds/text, purple, neon, glassmorphism, or drop shadows.
3. **Typography:**
   - Headings & `ShelfZero` wordmark: `Poppins` (`font-heading`) — **do not** switch to `Playfair Display`, `Inter`, `Geist`, or `Space Grotesk`.
   - Body: `Noto Sans` + `Noto Sans Devanagari` (`font-sans`), `tabular-nums` for numbers/prices.
4. **Shape & Icons:**
   - Smooth rounded cards (`14px` / `rounded-sm` in Tailwind config) and `rounded-full` pill buttons/tabs/nav.
   - **No** `lucide-react` — all UI icons are 1.5px-stroke inline SVGs in `frontend/src/components/ui/Icon.tsx`.
   - **No** emojis, `border-l-` stripes, hover scale/translate animations, or em dashes (`—`).
5. **Farmer-First Language & Tone:**
   - Plain, direct farmer-friendly wording across English, Marathi (`मराठी`), and Hindi (`हिंदी`).
   - Use `frontend/src/utils/friendlyNames.ts` (`friendlyPlace`, `friendlyCrop`, `friendlyStage`, `friendlyWarning`, `friendlyDateTime`, `friendlyMessage`) instead of raw DB IDs (`APMC-PUNE`, `CHM-PMP-EVAP1`, `LOT-NSK-104`), UTC timestamps, or scientific/ML jargon.
   - All numerals convert to Devanagari (`०–९`) when `मराठी` or `हिंदी` is selected via `frontend/src/utils/i18n.ts` and `frontend/src/utils/farmerTranslations.ts`.

---

## 3. UI Structure & Key Files
- **Header & Navigation (`frontend/src/components/judge/CrisisSimulatorBar.tsx`, `frontend/src/App.tsx`):**
  - Seamless `bg-bg` top bar with the two-leaf green/brown SVG emblem and two-tone `Shelf` (`#243B1B`) + `Zero` (`#7B5329`) wordmark.
  - Operator/Demo Mode uses a centered pill nav in farmer-first order:
    1. **Log Harvest** (`/farmer` -> `FarmerLitePage.tsx`)
    2. **Prices & Sharing** (`/decisions` -> `DecisionsPage.tsx` + `DispatchPage.tsx`)
    3. **Storage** (`/storage` -> `StoragePage.tsx`)
    4. **Live Map** (`/command` or `/` -> `CommandCenter.tsx`)
    5. **Crop Record** (`/passport/:lotId` -> `QrPassportPage.tsx`)
    6. **Earnings & Impact** (`/impact` -> `VerifyPage.tsx`)
  - Farmer Mode (`role === 'farmer'`) renders `FarmerSidebar.tsx`, `FarmerHomePage.tsx`, `FarmerSellBuyView.tsx`, and `FarmerLoginPage.tsx` (merged from teammates' `origin/main` commits).
  - Top-right controls: Language dropdown (`English` default, `मराठी`, `हिंदी`), Alerts Bell, and `Farmer View` switch.
  - **Demo Simulator (`frontend/src/components/judge/DemoFooterBar.tsx`):** Moved out of the main header into a subtle bottom footer bar (`Heat spike`, `Door open`, `6h Road jam`, `Gas alert`, `Virtual Sim / ESP32 Live`, `Reset demo state`).

- **Recent Simplifications Completed on Each Section:**
  - **7-Day Price Outlook (`frontend/src/components/twin/RealDataIntelligencePanel.tsx`):** Removed the 2-year Past Monthly Price Trend chart, technical stat badges (`past days`, `markets`, `±₹/q`), and low-to-high range subtext. Now displays a single full-width 7-day strip (`Today`, `Tomorrow`, `12 Dec`...) with a plain headline, `Rising`/`Falling`/`Steady` pill, and the **Best** day highlighted.
  - **Best Place to Keep or Sell Your Crop (`frontend/src/pages/DispatchPage.tsx`):** Shows one green **Best Choice** card, a 4-column **Other Safe Options** table, and a collapsible toggle for unsafe options.
  - **Share a Truck with Nearby Farmers (`frontend/src/pages/DispatchPage.tsx`):** Single unified 4-column savings strip (`Trucks Needed` | `Shared Cost` | `Total Saved` | `Truck Space Used`), full-width **Each Farmer's Share & Unloading Order** table (no `q × km` column), and a collapsible driver loading plan (`View safe truck loading plan (for driver)`).
  - **Backup Buyers & Processing Plants (`frontend/src/pages/DecisionsPage.tsx`):** Clean 7-column table with tap-to-call `tel:` links and filter pills (`All`, `Nearby (<30km)`, `Processing`, `Food Bank`).
  - **Storage (`frontend/src/pages/StoragePage.tsx`):** Unified room selection + live status + **Request Storage Space** in one card with a hub dropdown; moved **Storage Options & Savings vs Open Shade** (without `Rate` column) and **Nashik Storage Shortage Map** here; simplified `RealDataIntelligencePanel` (`mode="storage"`) to **Local Weather & Cooling Guide**.
  - **Crop Record (`frontend/src/pages/QrPassportPage.tsx`):** Removed `Test tamper check` button and raw SHA-256 `prev:`/`seal:` strings; uses `friendlyDateTime` and `friendlyStage`.
  - **Earnings & Impact (`frontend/src/pages/VerifyPage.tsx`):** Time horizon pill dropdown (`Now (Live)` default), 6-card KPI strip, full-width bar chart.

---

## 4. Local Development & Verification
- **Frontend build check:**
  ```bash
  npm.cmd run build --prefix frontend
  ```
  (Last verified clean after merge commit `eb7d5c3` in `3.16s`, 0 TypeScript/Vite errors.)
- **Run Backend (FastAPI):**
  ```bash
  backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
  ```
  *(Note: `python-multipart` and `python-dotenv` are required for the `/api/ml/voice/transcribe` endpoint and are installed in `backend\.venv`.)*
- **Run Frontend (Vite):**
  ```bash
  npm.cmd run dev --prefix frontend
  ```
  Served at `http://localhost:5173/`.

# Stage 3C.7 — Public Website, Login & QR Verification Report

**Routes Covered:** `/`, `/login`, `/public/verify`, `/public/verify/:lotId`  
**Status:** Complete & Verified

## 1. Visual & UI Primitive Standardization

- **`frontend/src/pages/FarmerLoginPage.tsx`**
  - Upgraded Sign In / Create Account switcher to Stage 3B `<Tabs variant="segmented" />`.
  - Upgraded email, password, farmer name, and village inputs to standardized `<Input>` primitives with accessible focus rings and inline show/hide password toggle.
  - Replaced plain inline error box with `<ErrorState variant="inline" />` and upgraded the primary submit button onto `<Button variant="primary" size="lg" loading={busy} />`.
  - Preserved Supabase + local backend authentication, EN/MR/HI language toggle, and the gated 13-account Explore Demo + `CONTINUE AS DEMO` panel.
- **`frontend/src/pages/PublicVerifyPage.tsx`**
  - Replaced loading plain text with `<SkeletonCard rows={4} />`.
  - Upgraded public Lot ID search field onto standardized `<Input>` (`wrapperClassName="min-w-[220px] flex-1"`).
  - Replaced plain error paragraph with `<ErrorState variant="card" title="Public record not found" />`.
  - Preserved SHA-256 hash-chain status, privacy redaction notice (`Privacy Redacted: Active`), unverified variety disclosure, QR label generation, and structured custody timeline.
- **`frontend/src/pages/PublicHomePage.tsx`**
  - Verified public landing experience with editorial farmland photography, honest Maharashtra infrastructure counts (`82` APMCs, `77` Cold Chains, `6` Connected Roles, `3` Crops), snapshot market rate feed (`Snapshot ... Not live today`), 7-step harvest-to-settlement walkthrough, EN/MR/HI localization, and responsive 390px mobile layout.

## 2. Browser QA & Verification Results

- **TypeScript & Vite Build (`npm run build`):** Passed (`tsc -b && vite build`, `576 modules transformed`, exit code `0`, built in `2.66s`).
- **Playwright Script:** `p6_7_wave3c_public_verify.mjs` against isolated workspace server.
  - `consoleErrors`: `[]`
  - `pageErrors`: `[]`
  - `failedHttp`: `[]`
  - `publicHeroVisible`: `true`
  - `loginTabCount`: `2`
  - `qrChainVerified`: `true`
  - Mobile `390x844` overflow check: `{ overflowX: false, scrollWidth: 390, innerWidth: 390 }`
- **Visual Inspection (`read_file`):**
  - `p6_7_wave3c7_public_home_1440.png` & `p6_7_wave3c7_public_home_390.png`: Verified crisp hero alignment, honest snapshot market banner, and zero horizontal overflow on mobile.
  - `p6_7_wave3c7_public_login_1440.png`: Verified segmented `Sign In / Create Account` tabs, `<Input>` fields, `<Button>` CTA, and 13-account Explore Demo panel.
  - `p6_7_wave3c7_public_verify_1440.png`: Verified `LOT-DEMO-101 · HASH CHAIN VERIFIED`, QR render, privacy redaction notice, quality inspections, and custody events.

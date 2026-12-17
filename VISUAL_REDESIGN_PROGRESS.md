# ShelfZero — Visual Redesign & Product Transformation Progress (`VISUAL_REDESIGN_PROGRESS.md`)

**Branch:** `shelfzero/platform-upgrade`  
**Base Reference Commit:** `e7ccebb` (P0–P5 completed & pushed)  
**Current Stage:** **Phase 6.1 & Phase 6.2 Completed & Visually Verified — Awaiting User Review Before Phase 6.3–6.4**

---

## Rollout Plan & Approval Gate

### Phase 6.0 — Visual Quality Audit & Creative Direction *(Completed)*
- [x] Inspected P5 browser screenshots (`Farmer Home`, `Sell My Crop`, `Storage`, `Buyer Portal`, `Operator Control Tower`) alongside Farmgate Mandi visual references.
- [x] Audited routing entry (`App.tsx` previously routed unauthenticated `/` directly to `FarmerLoginPage`).
- [x] Authored `PREMIUM_DESIGN_AUDIT.md`, `SHELFZERO_VISUAL_SYSTEM.md`, and `VISUAL_REDESIGN_PROGRESS.md`.

### Phase 6.1 — Public ShelfZero Homepage (`/`) & Hero Asset Creation *(Completed & Verified)*
- [x] Generated bespoke editorial hero photograph (`hero-farmer.jpg` copied to `frontend/public/images/hero-farmer.jpg`).
- [x] Built `PublicHomePage.tsx` with sticky nav (`Overview`, `Market Rates`, `How It Works`, `Six Roles`, `EN/मराठी/हिंदी`, `Sign In`, `Interactive Demo`), slim Corridor Feed price bar, split editorial hero, borderless verified infrastructure stats from `/api/geo/infrastructure` (`82 APMCs`, `77 Cold Chain Projects`, `6 Roles`, `3 Crops`), dual Farmers/FPO vs Buyers/Storage cards, 4-pillar sage trust strip, live modal rate table (`/api/mandi/intelligence`), studio produce showcase, 7-step journey, 6 role cards, 8 flagship capabilities, and CTA footer.
- [x] Updated routing in `App.tsx`, `DemoExplorerPanel.tsx`, `FarmerLoginPage.tsx`, and `FarmerSidebar.tsx`: `/` -> `PublicHomePage`, `/login` -> `FarmerLoginPage`, `/farmer` -> `FarmerHomePage`, `/public/verify` -> `PublicVerifyPage`.
- [x] Verified zero console errors, zero HTTP >=400 errors, and zero horizontal overflow across `1440×900`, `1366×768`, `768×1024`, `390×844` + Marathi rendering (`p6_public_hero_*`).

### Phase 6.2 — Farmer Experience Elevation *(Completed & Verified)*
- [x] Redesigned `FarmerSidebar.tsx` to an airy porcelain-and-sage workspace rail (`#FFFFFF` + `#F2F7F3` active highlight) with 5 primary items, collapsible `More Help`, and return link to `/`.
- [x] Redesigned `FarmerHomePage.tsx` with unobstructed `farm-sunrise.jpg` welcome framing, single top priority guidance strip (`flex-col sm:flex-row` preventing mobile text overlap), full-width 3-column studio Crop Story Cards, progressive on-demand `AI Farmer Assistant & Voice` `<Drawer>`, and on-demand `+ Log Harvest` 4-step `<Modal>`.
- [x] Simplified `MarketRiskCard.tsx` (`Sell My Crop`) into a calm sage-wash risk summary with collapsible `<details>` 7-day forecast breakdown and fixed 390px `<CropVisual>` crop-tile layout in `FarmerSellBuyView.tsx`.
- [x] Re-verified across `1440×900`, `1366×768`, `768×1024`, `390×844` (EN / मराठी / हिंदी) (`p6_farmer_*`).

### Phase 6.3 — Business Portals Visual Elevation *(Awaiting Phase 6.1/6.2 Visual Sign-Off)*
- [ ] Upgrade FPO / Aggregator collection-to-consignment board, Commercial Buyer curated produce marketplace & offer slide-over drawer, Storage Owner proportional thermal floor-map, and Transporter route-manifest workspace.

### Phase 6.4 — Operator Command Center & Flagship P2/P3 Capabilities *(Awaiting Phase 6.3)*
- [ ] Polish obsidian-emerald Dark Operator Command Tower (floating HUD telemetry + crisp map focus) and elevate P2/P3 flagship interfaces (`LotIntelligencePage`, `MarketMatchingPage`, `CollectivesPage`, `RescueNetworkPage`, `DigitalTwinPage`, `WeatherIntelligencePage`, `OperationalAnalyticsPage`, `AiAdvisorPage`).

### Phase 6.5 — Final Comprehensive Verification & Regression Gate
- [ ] Playwright verification across all routes, roles, dialogs, EN/MR/HI toggles, and 4 viewports (`0` console errors, `0` HTTP `>= 400`, `0` overflow).
- [ ] Full backend `pytest -q` suite (`87+` tests) and frontend `tsc --noEmit && npm run build` verification.

---

## Functional & Data Integrity Guardrails
- Preserve all backend APIs, Q10 / OR-Tools / Rescue Cascade / SHA-256 Passport engines, RBAC, org isolation, demo password policy (`SHELFZERO_DEMO_ACCOUNT_PASSWORD`), and offline drafts.
- Never alter `SHELFZERO_PROJECT_HANDOVER.md`.
- Never fabricate farmer counts, revenue totals, or partnership metrics on public screens.
- Do not push, merge, or deploy without explicit permission.

# ShelfZero — Role UX & Visual Verification Audit

**Branch:** `shelfzero/platform-upgrade`  
**Date:** 2026-12-18

---

## 1. Before vs After Visual Verification (10 Mandatory Screens)

All 10 baseline screenshots (`hardening_before_01_passport.png` through `hardening_before_10_analytics.png`) were compared against freshly captured post-fix screenshots (`hardening_after_01_passport.png` through `hardening_after_10_analytics.png`) in the artifact directory (`C:\Users\Nishit Rathod\.gemini\antigravity\brain\7c91caa6-48cb-4de2-9141-0ee2dd8caf8b`):

1. **`/passport/:lotId` (`01_passport`):** Eliminated `"Currently at () waiting for dispatch to ."`, separated hash integrity (`Verified (2 custody entries)`) from physical inspection (`Physical Inspection: Recorded (1)`), and surfaced explicit milestone & custody timeline details without blank placeholders.
2. **`/notifications` (`02_notifications`):** Collapsed repeated `external: not_configured` strings into a single top disclosure banner, added explicit state badges (`ACTIVE`), lifecycle actions (`Acknowledge`, `Resolve`, `Archive`), `Open Record ->` deep links, and deduplicated lot priority alerts.
3. **`/advisor` (`03_advisor`):** Eliminated blank initial state by auto-loading FEFO priority recommendation on mount, added structured `Reasoning` and `Alternatives Evaluated`, fixed `/intelligence/:lotId` links, and added `unsupported_query` scope refusal.
4. **`/simulator` (`04_simulator`):** Auto-loaded What-If scenarios on mount, exposed `Target Market`, `Storage Tier`, `Stress Weather Delay`, and `Reset Baseline` controls, fixed Q10 RSL inflation (`Est. RSL 4.3h` on `LOT-DEMO-102`), and displayed `Baseline (Sell Now)` + `Δ vs Sell Now`.
5. **`/rescue` (`05_rescue`):** Upgraded KPI strip to explicit 4-stage funnel (`At-Risk / Eligible Surplus`, `Committed / In Transit`, `Confirmed Recovered (Delivered)`, `Audited Spoilage / Disposal`), added receipt discrepancy modal (`received_qty_q`, `spoilage_loss_q`, `receiver_name`, `proof_note`), and gated infeasible/₹0 options.
6. **`/collectives` (`06_collectives`):** Added live `Selected for Pool` pre-proposal summary, collapsible `Excluded Ineligible Lots`, 7-stage collective progression pills, individual-vs-pooled savings display, `Re-consent Required` warning banner, and `Withdraw` button for consented farmers.
7. **`/matching` (`07_matching`):** Separated `Verified Buyer Demands`, `Alternative Commercial & Processing Channels`, uncommitted `APMC Mandi Benchmarks`, and `Excluded / Infeasible` channels with gross-to-net deduction transparency.
8. **`/intelligence` (`08_intelligence`):** Re-ordered plain-language Freshness & Safety summary above collapsed `<details>` technical Q10/inventory ledger, added RH (%) to historical chart, conservative `false` defaults on new inspection form, and explicit snapshot disclosure when history points `< 2`.
9. **`/weather` (`09_weather`):** Preserved last fetched weather cards during transient refresh failures under a warning alert banner instead of clearing data; clearly distinguished `OBSERVED LIVE` vs `OFFLINE_PACK_SNAPSHOT`.
10. **`/analytics` (`10_analytics`):** Added `Dispatched (In Transit)`, `Confirmed vs Committed` rescue distinction, complete `Ledger Equation` (`Harvested = Available + Reserved + Allocated + Dispatched + Sold + Spoilage` with `0.0q delta`), friendly crop X-axis labels, and explicit `Pending Receivables` separate from actual `Farmer Net Paid`.

## 2. Six-Role Experience, Multilingual & Multi-Viewport Coverage

- **Digital Twin (`/twin`):** Verified Leaflet map `.leaflet-container` renders cleanly with `20` plotted markers (`digital_twin_map_ok(markers=20)`), side panel aligns at `xl:h-[500px] xl:overflow-y-auto`, and filters scope trucks/trips/hubs cleanly.
- **Aggregator (`/agg/stock`) & Storage Owner (`/store/bookings`):** Fixed `LST-DEMO-01` seed status (`"SOLD"`) on `/agg/stock` and filtered duplicate legacy/workflow booking cards for the same `STORED` batch on `/store/bookings`.
- **Responsive Viewports:** Playwright verified zero horizontal overflow (`scrollWidth <= clientWidth + 6`) across **`360x800`, `390x844`, `768x1024`, `1024x768`, `1440x900`, and `1920x1080`**.
- **Multilingual (EN / MR / HI):** Verified language switching across `en`, `mr`, and `hi` with localized backend alert messages (`message_mr`, `message_hi`, `summary_mr`, `summary_hi`) and `GlobalLanguageTranslator`.

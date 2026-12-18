# ShelfZero — World-Class Visual Audit (Honest Baseline Critique)

**Date:** 2026-12-18  
**Branch:** `shelfzero/platform-upgrade`  
**Audit Method:** Full-page headless Chrome (`1440×900` desktop and `390×844` mobile) inspection of all six role experiences and the public homepage using live isolated demo sessions (`FRM-DEMO-01`, `AGG-DEMO-01`, `BUY-DEMO-01`, `HUB-DEMO-01`, `TRN-DEMO-01`, `OPR-DEMO-01`).

---

## 1. Baseline Screenshots Inspected

- Public Homepage: `wcv_base_public_1440_full.png`
- Farmer Flagship (`1440×900` & `390×844`): `wcv_base_farmer_1440_full.png`, `wcv_base_farmer_390_full.png`
- FPO / Aggregator: `wcv_base_aggregator_1440_full.png`
- Commercial Buyer: `wcv_base_buyer_1440_full.png`
- Storage Owner: `wcv_base_storage_1440_full.png`
- Transporter: `wcv_base_transporter_1440_full.png`
- Network Operator (Dark): `wcv_base_operator_1440_full.png`

---

## 2. Structural & Systemic Visual Weaknesses

1. **Template Sameness Across All Six Business Roles:**  
   Aggregator, Buyer, Storage, and Transporter share an identical chrome layout: white sidebar -> uppercase micro-eyebrow -> bold title -> subtitle -> horizontal summary strip -> stacked `rounded-[16px] border border-border bg-surface p-5` containers. Switching roles changes words rather than giving each stakeholder a purpose-built tool aesthetic.
2. **Endless Boxed Card Fatigue (Public & Business Pages):**  
   On `wcv_base_public_1440_full.png`, 7 of 8 vertical sections render rounded bordered cards (2 audience cards -> 4 trust pills -> 2 market boxes containing 3 crop cards -> 7 numbered mini cards -> 6 role cards -> 8 engine cards). This lacks editorial pacing, alternating surface bands, and strong typographic rhythm.
3. **Typography Monotony:**  
   Using `Plus Jakarta Sans` + `Inter` across every role without optical editorial contrast makes storytelling headlines look administrative and telemetry metrics lack high-precision numeric gravitas.
4. **Weak Data Visualization & Underused Spatial Maps:**  
   - **Transporter (`wcv_base_transporter_1440_full.png`)** lacks a route/corridor map completely, relying on dashed CSS borders inside two cards.  
   - **Storage Owner (`wcv_base_storage_1440_full.png`)** presents chamber capacity as thin 8px bars and spends ~180px on an empty telemetry block.  
   - **Operator (`wcv_base_operator_1440_full.png`)** pushes its flagship Leaflet map down below three stacked horizontal chrome strips, and Nashik/Hub/Truck pins overlap visually near `19.99°N, 73.78°E`.

---

## 3. Role-by-Role Honest Findings

| Role | Specific Visual & UX Defects Observed in Baseline Captures |
|---|---|
| **Farmer (Flagship)** | 1) Redundant navigation: four middle action pills (`Find Buyers`, `Find Storage`, `Book Transport`, `View Payments`) duplicate the left sidebar and bottom mobile nav.<br>2) Both Urgent Alert banner (`Sell Immediately`) and two identical Tomato photo cards scream for attention simultaneously before the crop state reads clearly.<br>3) Mobile (`390×844`): Actual harvest crops are pushed below Hero + Alert + 4-pill shortcut grid; `fullPage` sticky bottom bar also sits visually across mid-page content (`pb` / sticky vs fixed stacking). |
| **FPO / Aggregator** | Massive dead whitespace (~65% blank canvas on right) when viewing `Farmer Listings` with 1 item; step strip (`1 -> 2 -> 3`) is flattened into a tiny toolbar rather than a live pipeline workspace. |
| **Commercial Buyer** | Tall vertical cascade of boxy white sections; `Available Pooled Consignments (0)` leaves an oversized empty card; `Post Produce Requirement` & `My Posted Requirements` sit cramped side-by-side at the bottom. |
| **Storage Owner** | Facility overview reads like nested settings tables rather than physical cool-room twins; crop-safe thermal comfort bands (`10–15°C` vs chill zone) are buried as muted text lines instead of visual chamber gauges. |
| **Transporter** | Zero geographic map context on the main trips workspace; 2 trips appear as wide flat boxes with plain text schedules rather than an interactive Maharashtra corridor fleet board. |
| **Network Operator (Dark)** | 3 stacked chrome bands (`Top Bar` + `Control Tower Title` + `6-cell KPI bar` + `Red Alert Strip`) consume ~310px above the map; map markers cluster over each other around Nashik without clean layer spacing. |
| **Public Homepage** | Card grid stacked over card grid (`2 -> 4 -> 2(3) -> 7 -> 6 -> 8`) fails to showcase authentic interactive ShelfZero UI previews and lacks bold editorial band alternation. |

---

## 4. Acceptance Target for Visual Transformation

Every redesigned role must:
1. Break out of generic bordered-card monotony using purposeful layout architecture tailored to that role's real workflow.
2. Preserve 100% of verified Stage 3D backend contracts, auth, RBAC, 13 demo accounts, EN/MR/HI localization, and truthful provenance badges.
3. Demonstrate visible, dramatic visual improvement in side-by-side before-and-after full-page captures across desktop (`1440×900`, `1920×1080`) and mobile (`390×844`, `360×800`).

# ShelfZero — Final Demo Acceptance Gate Report

**Branch:** `shelfzero/platform-upgrade`  
**Audit Date:** 2026-12-18  
**Git Remote Action:** None committed, pushed, merged, or deployed (repository working tree preserved).

---

## 1. Automated Verification Results

| Check Suite | Exact Command | Observed Result |
|---|---|---|
| **Full Backend Suite** | `.venv\Scripts\python.exe -m pytest -q` (isolated temp SQLite via `conftest.py`) | **130 passed**, 0 failed, 0 skipped (`106.43s`) |
| **TypeScript & Vite Production Build** | `npx tsc --noEmit` & `npm run build` | **0 TypeScript errors**, **577 modules transformed**, Vite production build exited `0` (`3.14s`) |
| **6-Role Playwright Browser Audit** | `node scratch/verify_acceptance_gate.mjs` (against isolated `pw_acceptance.db` copy on `:8000` / `:5173`) | **PASS (10/10 checks)**, **0 console errors**, **0 pageerrors**, **0 HTTP 5xx responses** |

### Six-Role Browser Checks Passed
- Public QR Verification: `public_verify_101` (`/public/verify/LOT-DEMO-101`)
- Farmer: `farmer_lot_intelligence_rescued_and_modeled` (`/intelligence`), `farmer_market_matching_honest_labels` (`/matching`), `decisions_market_risk_card_honest` (`/decisions`)
- FPO / Aggregator: `aggregator_stock` (`/agg`, `/agg/stock`)
- Commercial Buyer: `buyer_orders` (`/buyer`, `/buyer/orders`)
- Storage Owner: `storage_bookings` (`/store`, `/store/bookings`)
- Transporter: `transporter_trips` (`/transport`, `/transport/trips`)
- Network Operator: `operator_analytics_ledger_equation_parity` (`/analytics`), `operator_rescue_network` (`/rescue`)

Screenshots saved in conversation artifacts:
- `acceptance_gate_analytics.png` — Confirmed `COMMERCIAL SOLD / RESCUED: 4 q / 0 q`, `Ledger Equation: Harvested (275.5q) = Available (261.5q) + Reserved (0q) + Allocated (10q) + Dispatched (0q) + Sold (4q) + Rescued (0q) + Spoilage (0q) · Returned Flow: 0q`, `Ledger Reconciled (0.0q delta)`.
- `acceptance_gate_intelligence.png` — Confirmed `Comm. Sold 0 q | Rescued 0 q | Spoilage 0 q | Returned Flow 0 q` and `MODELED_Q10_ESTIMATE (unvalidated biological model; not a laboratory guarantee)`.
- `acceptance_gate_rescue.png` — Confirmed dark-mode Rescue Network queues and 13 buyer capacity monitors.

---

## 2. Protected Assets Preservation

Verified unchanged via SHA-256 checksums:
- `backend\data\shelfzero.db`: `1D1E9DDB6812958521FE6569B503A97B903D771C7691F923A9E0469B7F1E8742`
- `backend\data\shelfzero_pre_p2_backup.db`: `748FE0BC28EBBE11ECB6021B85CD89648CBC58EFE294B497670051E3CDE64CCD`
- `SHELFZERO_PROJECT_HANDOVER.md`: `AB218308C3045AAFF032711AAF76C72CDE0660851658E75515BED08A7F68A5D2`

All 13 isolated demo accounts and 6 role portals remain active. Continuous local servers verified running (`BACKEND_READY=True` on `http://127.0.0.1:8000`, `FRONTEND_HTTP=200` on `http://127.0.0.1:5173`).

---

## 3. Remaining Known Limitations

1. **Biological Q10 Validation:** `Q10_physics_decay_engine` uses literature/configured parameters (`tomato`, `onion`, `potato`, etc.) rather than empirical lab shelf-life trials (`biology_r4` remains blocked).
2. **Market Benchmark Generalization:** `market-r2-v2` point forecasts improved over `b_ridge_causal` only on overall aggregate (`+2.19%`) and `MANDI_onion` (`+5.08%`), underperforming on `MANDI_potato` (`-3.64%`), `STATE_potato` (`-5.02%`), and tomato scopes, and therefore remain non-promoted in favor of split-CQR intervals (`0.81` test coverage) + hazard alerts.
3. **Vision Out-of-Source Domain Shift:** `tomato-r3b-v1` degrades from `0.9157` (`V02_test`) to `0.5660` (`V01_srt_out_of_source_3cls`) with `rotten_detection_usable: False`.
4. **Live IoT / External Messaging:** ESP32 sensor feeds default to simulated replay streams unless hardware pushes to the telemetry endpoint; external WhatsApp/SMS API dispatch remains disabled (`external_whatsapp_enabled: false`, persisted in-app notification logs only).
5. **Working Tree Cleanliness:** New edits and acceptance reports remain uncommitted in the local branch (`shelfzero/platform-upgrade`) pending explicit user push/commit instructions.

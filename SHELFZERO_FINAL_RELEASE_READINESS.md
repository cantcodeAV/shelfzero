# ShelfZero — Final Release Readiness Decision Gate

**Repository:** ShelfZero (`shelfzero/platform-upgrade`)  
**Assessment Date:** 2026-12-18  
**Release Recommendation:** **READY FOR HACKATHON DEMO** (Subject to disclosed ML & offline external-messaging caveats below)

---

## 1. Automated Verification Summary (Exact Commands & Latest Results)

| Gate | Command Executed | Latest Result |
|---|---|---|
| **Complete Backend Test Suite** | `.venv\Scripts\python.exe -m pytest -q` (isolated temp SQLite via `conftest.py`) | **Verified PASS** — `134 passed`, `0 failed`, `0 skipped` (`118.28s`) |
| **TypeScript Typecheck & Production Build** | `npx tsc --noEmit` & `npm run build` | **Verified PASS** — `0` TS errors, `577 modules transformed`, Vite build exited `0` (`30.09s`) |
| **6-Role E2E Demo Rehearsal + Stage 4 UI Audit** | `node scratch/verify_final_closure.mjs` (against isolated `pw_closure.db` copy on `:8000` / `:5173`) | **Verified PASS** — `13/13` demo accounts, Scenario A (`LOT-DEMO-402`), Scenario B (`LOT-DEMO-403`), `6/6` responsive viewports (`0px` overflow), `14` desktop/mobile screenshots, `0` console/page/HTTP-5xx errors |
| **Multilingual, Vision UI & Rescue Queue Check** | `node scratch/verify_lang_and_photo.mjs` (against isolated `pw_closure.db` copy) | **Verified PASS** — `mr`/`hi`/`en` Devanagari switching (`0px` overflow), `TomatoPhotoCheck` safeguard badges rendered, `Escape` dismissal verified, `/rescue` safety card screenshot verified |

---

## 2. Acceptance Checklist

1. **Unsafe disposal & recovery paths blocked:** **Verified PASS** — Contaminated/toxic produce fails closed (`409` on Tiers 1–4 + ordinary compost, `403` on unauthorized operators); uninspected expired batches require inspection or quarantine; no unsafe fallback (`NONE_SAFE`).
2. **Vision model output cannot authorize safety decisions:** **Verified PASS** — `tomato-r3b-v1` stays `rotten_detection_usable=False`, `safety_authorized=False`, `quality_grade_verified=False`, uncertainty `<0.70` flagged, vision-sourced inspection submissions rejected (`400`).
3. **Rescue failure recovery & idempotency:** **Verified PASS** — All 9 transaction failure boundaries, optimistic snapshot version checks, idempotent key conflict checks, duplicate receipt blocking, and concurrency tests pass.
4. **Returned, sold, rescued, dispatched & spoiled quantities reconcile:** **Verified PASS** — `Harvested = Available + Reserved + Allocated + Dispatched + Sold + Rescued + Spoilage`, `returned_qty_q` non-additive, UI-backend parity verified (`0.0q delta`).
5. **Financial calculations match underlying transactions:** **Verified PASS** — Disjoint settlement & payment tracking, partial payments, duplicate payment reference blocking, concurrent payment locking, commercial sales isolated from rescue recovery.
6. **All six roles consistent:** **Verified PASS** across Farmer, Aggregator, Buyer, Storage, Transporter, Operator, and Public QR.
7. **Complete commercial & rescue demo scenarios succeed:** **Verified PASS** (`LOT-DEMO-402` & `LOT-DEMO-403`).
8. **Flagship UI screenshots inspected:** **Verified PASS** (`15` closure screenshots visually inspected).
9. **Responsive & multilingual checks pass:** **Verified PASS** (`360×800`..`1920×1080` + `en`/`mr`/`hi`). Full assistive screen-reader audit (NVDA/JAWS): **Not tested**.
10. **Complete backend & frontend regression checks pass:** **Verified PASS** (`134 passed`, `tsc` + `vite build` `0`).
11. **Database preservation documented:** **Verified PASS** (`shelfzero.db`, `shelfzero_pre_p2_backup.db`, `shelfzero_demo.db`, `SHELFZERO_PROJECT_HANDOVER.md` checksum-identical before/after closure).
12. **Known limitations clearly disclosed:** **Verified PASS** (see Section 3).

---

## 3. Disclosed Remaining Limitations

- **Simulated / Model-Estimated Scope:** `Q10_physics_decay_engine` (`MODELED_Q10_ESTIMATE`) is not validated against laboratory shelf-life datasets (`biology_r4` blocked); `market-r2-v2` point forecasts are **not promoted** (split-CQR `0.81` test coverage & hazard alerts used with stale-quote banners); `tomato-r3b-v1` out-of-source macro-F1 is `0.5660` (`rotten_detection_usable=False`); ESP32 sensors default to `SIMULATED` replay when physical hardware is absent.
- **External Dependencies Unavailable:** Live WhatsApp/SMS dispatch is disabled (`external_whatsapp_enabled: false`, persisted in-app notification logs used instead).
- **Accessibility Screen Reader:** Keyboard Tab/Escape verified, while full manual screen-reader (NVDA/JAWS) walkthrough remains **Not tested**.
- **Git Working Tree:** Intentionally left uncommitted on `shelfzero/platform-upgrade` pending user release approval.

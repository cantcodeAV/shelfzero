# SHELFZERO — FINAL TEST EVIDENCE

**Branch:** `shelfzero/platform-upgrade`  
**All checks listed below were executed directly after the final edits.**

---

## 1. Backend Test Suite (`pytest`)

- **Command:** `cd shelfzero/backend && .\.venv\Scripts\python.exe -m pytest -q`
- **Outcome:** **`110 passed, 3 warnings in 90.67s`** (`0` failed, `0` skipped, exit code `0`).
- **New Phase 1 Lifecycle Regression Tests (`backend/tests/test_phase1_crop_journey_integrity.py`):**
  - `test_phase1_14q_tomato_full_six_role_lifecycle_conservation`: End-to-end 14q Tomato creation, 4q collection request/accept/collect, 4q consignment pooling with 10.0q untouched farmer open stock, 10.0q Decisions scaling, 4.0q storage booking/approval/receipt, buyer order bid, self-approve `403` & over-bid `409` guards, premature pre-delivery full settlement `400` block, exact 4.0q trip assignment + canonical transitions (`ASSIGNED -> PICKUP_STARTED -> PICKED_UP -> IN_TRANSIT -> DELIVERED`), auto storage release, buyer receipt confirmation (`PARTIALLY_DELIVERED`, `available_qty_q == 10.0`, `sold_qty_q == 4.0`), post-delivery settlement `PAID` (`balance_due_inr == 0.0`), 10/10 journey milestones complete, and public QR redaction/chain validity.
  - `test_demo_seed_canonical_14q_lot_conservation`: Verifies `demo_seed.reset_demo_database()` produces conserved `LOT-DEMO-101` quantities (`14.0 = 10.0 + 4.0`).

---

## 2. Frontend Compile & Production Bundle (`tsc` + `Vite`)

- **Command:** `cd shelfzero/frontend && npx tsc --noEmit && npm run build`
- **Outcome:** **Exit code `0`**, `577 modules transformed`, zero TypeScript or bundler errors.

---

## 3. Isolated Playwright Cross-Role & UI/UX Verification

- **Phase 1 Cross-Role Lifecycle Suite (`node scratch/phase1_verify.mjs`):** **`19/19 PASS`**, `Errors count: 0` across all 6 authenticated demo roles + `/public/verify/LOT-DEMO-101`.
- **Phase 2 Multi-Viewport, Localization, ARIA & Visual Suite (`node scratch/phase2_audit.mjs --after`):** **`Passes: 92 | Defects: 0 | Errors: 0`** (covering 6 viewports `360×800` to `1920×1080`, `EN/MR/HI` switching, keyboard `Tab`, button labels, image loading, and 0 console/5xx runtime errors).

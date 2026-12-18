# SHELFZERO — PHASE 1 DATA INTEGRITY REPORT

**Branch:** `shelfzero/platform-upgrade`  
**Conservation Law Verified:**  
`harvested_qty_q = available_qty_q + reserved_qty_q + allocated_qty_q + dispatched_qty_q + sold_qty_q + spoilage_loss_q`

---

## 1. Quantity & Status Accounting Verification

| Scope | Harvested | Available Open | Reserved | Allocated | Dispatched | Sold / Delivered | Inventory Status |
|---|---:|---:|---:|---:|---:|---:|---|
| Fresh E2E `14q` Tomato (`test_phase1_14q_tomato_full_six_role_lifecycle_conservation`) | 14.0q | 10.0q | 0.0q | 0.0q | 0.0q | 4.0q | `PARTIALLY_DELIVERED` |
| Seeded Demo `LOT-DEMO-101` (`test_demo_seed_canonical_14q_lot_conservation`) | 14.0q | 10.0q | 0.0q | 0.0q | 0.0q | 4.0q | `PARTIALLY_DELIVERED` |
| Farmer Home Combined Open Balance (`FRM-DEMO-01`: `LOT-DEMO-101` + `LOT-DEMO-102`) | 23.0q | 19.0q | 0.0q | 0.0q | 0.0q | 4.0q | Open + `10/14 q` & `9 q` |

---

## 2. Automated Verification Results

- **Full Backend Test Suite (`backend/.venv/Scripts/python.exe -m pytest -q`):** `110 passed, 3 warnings in 91.46s` (0 failed, 0 skipped).
- **Phase 1 Lifecycle Suite (`tests/test_phase1_crop_journey_integrity.py`):** `2 passed` covering:
  - `test_phase1_14q_tomato_full_six_role_lifecycle_conservation`: Farmer creates `14q`, requests `4q` collection, Aggregator accepts/collects & pools `4q` leaving `10.0q` open (`Decisions` scaled to `10.0q`), Storage approves/receives `4.0q`, Buyer self-approval blocked (`403`), over-bid blocked (`409`), pre-delivery `PAID` settlement blocked (`400`), Transporter dispatches exact `4.0q`, pickup releases storage booking cleanly, delivery & buyer receipt conserve `10.0q` open + `4.0q` sold (`PARTIALLY_DELIVERED`), post-delivery payment marks `PAID` with `balance_due_inr == 0.0`, and Public QR verifies `chain_valid is True` with farmer identity redacted.
  - `test_demo_seed_canonical_14q_lot_conservation`: Verifies `demo_seed.reset_demo_database()` produces conserved `LOT-DEMO-101` balance (`14.0 = 10.0 + 4.0`).
- **Frontend Compile & Build (`npx tsc --noEmit && npm run build`):** Passed cleanly (`577 modules transformed`).

---

## 3. Production & Backup Database Protection

SHA-256 verification before and after `demo_seed.reset_demo_database()`:
- `backend/data/shelfzero.db`: `5F3A4228424073CBD9B0BA28A6C949A3960A96348DCC1F24DB33AF48FB1264A3` (unchanged)
- `backend/data/shelfzero_pre_p2_backup.db`: `748FE0BC28EBBE11ECB6021B85CD89648CBC58EFE294B497670051E3CDE64CCD` (unchanged)
- `backend/data/shelfzero_demo.db`: Reset cleanly to `8FE33BCE4A2F010D5F720C4848CA39A281807E4EB525973D5FA3B2D73EB54BEF`. Browser verification ran exclusively against isolated DB copies (`pw_main_phase1.db`, `pw_demo_phase1.db`).

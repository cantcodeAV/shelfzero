# ShelfZero P6.7 — Stage 3D Repository & System Baseline

**Date:** 2026-12-18  
**Branch:** `shelfzero/platform-upgrade`  
**HEAD Commit:** `7447871` (`Phase 6.3-6.5: Business portals, Operator tower, user-decision controls & E2E integration fixes`)

---

## 1. Documentation & Architecture Reviewed

Prior to Stage 3D execution, the following governance and design documents were inspected:
- [SHELFZERO_PROJECT_HANDOVER.md](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/SHELFZERO_PROJECT_HANDOVER.md) — preserved unmodified.
- [SHELFZERO_VISUAL_SYSTEM.md](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/SHELFZERO_VISUAL_SYSTEM.md) — canonical light/dark tokens, typography, surfaces, and accessibility rules.
- [P6_7_WAVE3B_DESIGN_SYSTEM_REPORT.md](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/P6_7_WAVE3B_DESIGN_SYSTEM_REPORT.md) — 14 UI primitives, contrast measurements, and Portal dark-mode fix.
- [P6_7_WAVE3C_MASTER_PROGRESS.md](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/P6_7_WAVE3C_MASTER_PROGRESS.md) and all seven role/public Wave 3C reports (`3C.1`–`3C.7`).

---

## 2. Git Working Tree Baseline

- **Current Branch:** `shelfzero/platform-upgrade`
- **Modified Tracked Files (`git status --short`):** Uncommitted P6.6/P6.7 Wave 1–3C work across `SHELFZERO_VISUAL_SYSTEM.md`, backend (`main.py`, `state.py`, `models.py`, `demo_seed.py`, `inventory_service.py`, `workflow_models.py`, `workflow_service.py`, `workflow_store.py`, `engines/*`, `tests/test_p1_unified_platform.py`, `tests/test_p2_flagship.py`), and frontend (`tailwind.config.js`, `src/index.css`, `src/App.tsx`, `src/components/ui/*`, role pages, `services/api.ts`, `types/shelfzero.ts`, `utils/farmerTranslations.ts`).
- **Untracked Files:** All `P6_6_*.md` audits, `P6_7_*.md` Wave 1–3C reports, `backend/tests/test_p6_7_wave1_regression.py`, `test_p6_7_wave2_regression.py`, `test_p6_7_wave3a_regression.py`, and nine Stage 3B UI primitive modules under `frontend/src/components/ui/`.
- **Preservation Rule Verified:** `SHELFZERO_PROJECT_HANDOVER.md` is unmodified.

---

## 3. All 13 Demo Accounts & Role / Ownership Matrix

Defined in `backend/demo_seed.py` (`DEMO_ACCOUNTS`, 3 Farmers + 2 Aggregators + 2 Buyers + 2 Storage Owners + 2 Transporters + 2 Network Operators = **13 accounts**), authenticating against shared `SHELFZERO_DEMO_ACCOUNT_PASSWORD` via `POST /api/auth/login` (plus signed primary farmer demo login `POST /api/auth/demo`):

| Role | Actor / Org ID | Display Name | Email | Permitted Workspace Routes |
|---|---|---|---|---|
| `farmer` | `FRM-DEMO-01` | Ramesh Patil (Demo) | `farmer.demo1@shelfzero.local` | `/farmer`, `/decisions`, `/storage`, `/transport`, `/dispatch`, `/impact`, `/passport`, `/advisor`, `/collectives`, `/intelligence`, `/rescue`, `/weather`, `/notifications` |
| `farmer` | `FRM-DEMO-02` | Sunita Deshmukh (Demo) | `farmer.demo2@shelfzero.local` | Same farmer routes, isolated to `FRM-DEMO-02` |
| `farmer` | `FRM-DEMO-03` | Vitthal Shinde (Demo) | `farmer.demo3@shelfzero.local` | Same farmer routes, isolated to `FRM-DEMO-03` |
| `aggregator` | `AGG-DEMO-01` | Sahyadri FPO Collective | `aggregator.demo1@shelfzero.local` | `/aggregator`, `/aggregator/listings`, `/aggregator/stock`, `/collectives`, `/dispatch`, `/decisions`, `/matching`, `/intelligence`, `/passport`, `/rescue`, `/weather`, `/notifications` |
| `aggregator` | `AGG-DEMO-02` | Lasalgaon Kisan FPO | `aggregator.demo2@shelfzero.local` | Same aggregator routes, isolated to `AGG-DEMO-02` |
| `buyer` | `BUY-DEMO-01` | Pune FreshMart & Hospitality | `buyer.demo1@shelfzero.local` | `/buyer`, `/matching`, `/passport`, `/rescue`, `/weather`, `/notifications` |
| `buyer` | `BUY-DEMO-02` | Mumbai Metro Foods & Exports | `buyer.demo2@shelfzero.local` | Same buyer routes, isolated to `BUY-DEMO-02` |
| `storage` | `HUB-DEMO-01` | Pimpalgaon Cool & Evaporative Hub | `storage.demo1@shelfzero.local` | `/store/details`, `/store/bookings`, `/storage`, `/intelligence`, `/weather`, `/simulator`, `/analytics`, `/notifications`, `/twin` |
| `storage` | `HUB-DEMO-02` | Sinnar Cold Chain & Solar Vault | `storage.demo2@shelfzero.local` | Same storage routes, isolated to `HUB-DEMO-02` |
| `transport` | `TRN-DEMO-01` | Sahyadri Reefer Freight | `transporter.demo1@shelfzero.local` | `/transport/trips`, `/transport/bookings`, `/transport`, `/collectives`, `/weather`, `/simulator`, `/notifications`, `/twin` |
| `transport` | `TRN-DEMO-02` | Godavari Express Agri Logistics | `transporter.demo2@shelfzero.local` | Same transporter routes, isolated to `TRN-DEMO-02` |
| `operator` | `OPR-DEMO-01` | Ananya Kulkarni (Corridor Lead) | `operator.demo1@shelfzero.local` | `/command`, `/twin`, `/analytics`, `/weather`, `/intelligence`, `/matching`, `/collectives`, `/rescue`, `/passport`, `/simulator`, `/notifications` (Obsidian Dark) |
| `operator` | `OPR-DEMO-02` | Rajesh Sawant (Risk & Ops Auditor) | `operator.demo2@shelfzero.local` | Same operator routes (Obsidian Dark) |
| *Public* | `—` | Unauthenticated | `—` | `/`, `/login`, `/public/verify`, `/public/verify/:lotId` |

---

## 4. Database Configuration, Isolation & Backup State

- **Default Production/Local SQLite Path:** `backend/data/shelfzero.db` (`430,080` bytes, untouched during testing).
- **Isolated Demo Context DB:** `backend/data/shelfzero_demo.db` (`499,712` bytes, switched via `is_demo_db_active()` / `resolve_demo_db_path()`).
- **Pre-P2 Snapshot Backup:** `backend/data/shelfzero_pre_p2_backup.db` (`282,624` bytes, `2026-12-17 02:37:26`).
- **Automated Test DB Isolation (`backend/tests/conftest.py`):** Sets `SHELFZERO_DB_PATH`, `SHELFZERO_DEMO_DB_PATH`, and `SHELFZERO_AUTH_SECRET_PATH` to an ephemeral `tempfile.mkdtemp(prefix="shelfzero_pytest_db_")` before module imports and enforces `assert DB_PATH.resolve() != PROD_DB_PATH` in session teardown.

---

## 5. Reproducible Baseline Run Results

| Check | Command | Result | Details |
|---|---|---|---|
| **Frontend TypeCheck & Build** | `npx tsc --noEmit; npm run build` | **PASS** | `✓ 576 modules transformed`, `✓ built in 2.61s` |
| **Backend Pytest Suite** | `.\.venv\Scripts\python.exe -m pytest -q` | **PASS** | `103 passed, 3 warnings in 69.29s` (isolated `tempfile` DB) |
| **Isolated Cross-Role Workflows (`WF1`–`WF8`)** | `.\.venv\Scripts\python.exe .../p6_6_isolated_workflows.py` | **PASS** | All 8 workflows (`WF1`..`WF8`) passed in `13s` on ephemeral SQLite |
| **Continuous Localhost Health** | `GET :8000/api/auth/config` & `GET :5173/` | **PASS** | `BACKEND=200 FRONTEND=200` |

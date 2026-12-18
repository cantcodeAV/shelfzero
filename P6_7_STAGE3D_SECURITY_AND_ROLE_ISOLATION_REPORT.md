# Stage 3D.3 — 13 Demo Accounts & Role Security Isolation Report

**Date:** 2026-12-18  
**Branch:** `shelfzero/platform-upgrade`  
**Overall Classification:** **PASS**

---

## 1. All 13 Demo Accounts Verified End-to-End (API + Browser Login)

| # | Role | Actor / Org ID | Route After Login | Theme | API + Browser QA |
|---:|---|---|---|---|---|
| 1 | `farmer` | `FRM-DEMO-01` | `/farmer` | `light` | **PASS** |
| 2 | `farmer` | `FRM-DEMO-02` | `/farmer` | `light` | **PASS** |
| 3 | `farmer` | `FRM-DEMO-03` | `/farmer` | `light` | **PASS** |
| 4 | `aggregator` | `AGG-DEMO-01` | `/agg/listings` | `light` | **PASS** |
| 5 | `aggregator` | `AGG-DEMO-02` | `/agg/listings` | `light` | **PASS** |
| 6 | `buyer` | `BUY-DEMO-01` | `/buyer` | `light` | **PASS** |
| 7 | `buyer` | `BUY-DEMO-02` | `/buyer` | `light` | **PASS** |
| 8 | `storage` | `HUB-DEMO-01` | `/store/details` | `light` | **PASS** |
| 9 | `storage` | `HUB-DEMO-02` | `/store/details` | `light` | **PASS** |
| 10 | `transport` | `TRN-DEMO-01` | `/transport/trips` | `light` | **PASS** |
| 11 | `transport` | `TRN-DEMO-02` | `/transport/trips` | `light` | **PASS** |
| 12 | `operator` | `OPR-DEMO-01` | `/command` | `dark` | **PASS** |
| 13 | `operator` | `OPR-DEMO-02` | `/command` | `dark` | **PASS** |

- Tested in headless Chrome (`p6_7_stage3d_browser_audit.mjs`, sequential login switching across all 13 identities in one session) and backend (`test_multi_account_demo.py` + `test_stage3d3_13_demo_accounts_strict_horizontal_and_vertical_security`):
  - Every account displays its own `actor_id` badge immediately after login and resets prior account context (`ShelfZeroContext.loginFarmer` overwrites session & fetches freshly scoped `/api/state`).
  - `CONTINUE AS DEMO` authenticates strictly via server-signed session as `farmer.demo1@shelfzero.local` (`FRM-DEMO-01`).

---

## 2. Authorization Hardening Applied & Negative Tests Verified

### Server-Side Fixes Applied During Stage 3D.3 (`backend/main.py`)
Previously, four list/action endpoints checked role only and lacked organization-level horizontal scoping:
1. `GET /api/buyer-orders`: Scoped `aggregator` callers strictly to orders belonging to consignments owned by `actor["org_id"]` / `actor["actor_id"]`.
2. `GET /api/settlements`, `POST /api/settlements`, `GET /api/settlements/{settlement_id}`, `POST /api/settlements/{settlement_id}/payments`: Scoped `aggregator` access strictly to settlements linked to consignments owned by the caller's aggregator org (`403` on cross-org settlement read, create, or payout).
3. `GET /api/storage/bookings` & `PATCH /api/storage/bookings/{booking_id}`: Enforced hub ownership check (`_storage_hub_allowed_for_actor`) so `HUB-DEMO-01` and `HUB-DEMO-02` cannot view or mutate each other's workflow storage bookings or target chambers.

### Verified Negative Authorization Matrix (`PASS`)
- **Unauthenticated / Header Spoofing:** Sending `X-ShelfZero-Role: operator` & `X-ShelfZero-Actor: OPR-DEMO-01` without a Bearer token returns `401`; with a valid Farmer Bearer token returns `403` on `/api/operator/overview` and `/api/demo/reset`.
- **Cross-Farmer Manipulation:** `FRM-DEMO-01` blocked (`403`) on `/api/lots/LOT-DEMO-201/passport-full`, `/api/lots/LOT-DEMO-201/passport-consent`, and `/api/intelligence/lots/LOT-DEMO-201`.
- **Cross-Aggregator Manipulation:** `AGG-DEMO-01` vs `AGG-DEMO-02` filtered cleanly on `GET /api/buyer-orders`, `GET /api/settlements`, `GET /api/aggregator/listings`, and blocked (`403`) on `GET /api/settlements/{sid}` and cross-org listing queries.
- **Cross-Buyer Manipulation:** `BUY-DEMO-02` blocked (`403`) from cancelling `BUY-DEMO-01` demand (`/api/buyer/demands/{id}`) or acting on `BUY-DEMO-02` orders from `BUY-DEMO-01`; buyers cannot self-accept their own pending offers (`403`).
- **Cross-Storage Manipulation:** `HUB-DEMO-02` blocked (`403`) on `HUB-DEMO-01` bookings (`PATCH /api/storage/bookings/{id}` & `/api/storage/hubs/HUB-DEMO-01/bookings`).
- **Cross-Transporter Manipulation:** `TRN-DEMO-02` blocked (`403`) on `TRN-DEMO-01` trips (`PATCH /api/trips/{id}` & `owner-trips`).
- **Public QR Redaction (`GET /api/public/verify/LOT-DEMO-101`):** Returns `public_redacted: true`, `"Verified Smallholder (Private)"` for producer name, and redacted village message unless farmer explicitly grants passport consent.

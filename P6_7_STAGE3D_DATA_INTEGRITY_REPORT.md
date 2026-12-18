# Stage 3D.6 — Data Integrity, Reliability & Provenance Report

**Date:** 2026-12-18  
**Branch:** `shelfzero/platform-upgrade`  
**Overall Classification:** **PASS**

---

## 1. Concurrency & Ledger Invariants Verified (`test_stage3d6` + Wave 1/3A)

| Domain | Invariant / Test | Verification Result |
|---|---|---|
| **Inventory Quantity Conservation** | `available + reserved + allocated + dispatched + sold + spoilage_loss <= harvested_qty_q` and `available >= 0` across all demo & created lots | **PASS** (`test_stage3d6_concurrency_ledger_conservation_and_provenance`) |
| **Concurrent Storage Capacity Race** | 4 parallel requests for `>50%` of remaining `CHM-PMP-ZECC1` free capacity -> strictly 1 `201`, 3 `409`, `reserved + occupied <= capacity` | **PASS** (`test_wave1_task3_storage_capacity_lifecycle_and_concurrency`) |
| **Concurrent Tight Transport Race** | 3 parallel 6q booking requests on 10q shared trip -> strictly 1 `201`, 2 `409` under SQLite transactional lock | **PASS** (`test_stage3d6_concurrency_ledger_conservation_and_provenance`) |
| **Storage Pricing & Cancellation Release** | Prorated rate formula agrees between UI and backend; `CANCELLED` / `REJECTED` / `RELEASED` restores free capacity cleanly once | **PASS** (`test_stage3d2`, `test_wave1_task2_prorated_storage_pricing`) |
| **Collective Compatibility & Atomic Rollback** | Mixed crop / grade / destination rejected (`409`); simulated partial conversion failure rolls back all intermediate allocations atomically | **PASS** (`test_wave2a_sz10_collective_compatibility_and_atomic_rollback`) |
| **Settlement Financial Accuracy** | `net_distributable_inr` excludes unpaid `PENDING` shares from `farmer_net_paid_inr` until recorded payment marks settlement `PAID` | **PASS** (`test_sz15_analytics_provenance_paid_vs_pending_sla_and_filters`) |
| **QR Traceability Hash Chain & Tamper Test** | `GET /api/public/verify/LOT-DEMO-101` validates SHA-256 chain integrity without leaking farmer PII by default; tamper simulation detected cleanly | **PASS** (`WF7_quality_passport_public_qr`, `test_stage3d3`, `p6_7_wave3c7_public_verify_1440.png`) |

---

## 2. Truthful Data Provenance & External Integration Boundaries

Verified against live API payloads (`/api/data/provenance`, `/api/notifications`, `/api/weather/intelligence`, `/api/mandi/intelligence`):
- **`LIVE` vs `SNAPSHOT`:** Corridor market ticker and matching views surface exact Agmarknet/OGD observation dates (`is_stale: true` disclosed transparently when dates precede today; `/api/real-data/refresh` invalidates cached mandi responses).
- **`SIMULATED` Telemetry:** Storage chamber thermal cards clearly label baseline simulated conditions (`SIMULATED BASELINE`) and refuse to render fabricated charts when fewer than 2 persisted rows exist in `iot_readings`.
- **`MODELED` Estimates:** Q10 Remaining Shelf Life (`rsl_hours`), Value Recovered, and CQR market price intervals explicitly carry `ESTIMATED` / `MODELED` provenance metadata and are never conflated with realized cash payouts.
- **External Channel Integrations (Not Configured):**
  - **WhatsApp / SMS Alerts:** `external_whatsapp_enabled: false` disclosed directly in UI (`/notifications`) and API; notifications operate reliably in-app only unless external BSP credentials are configured.
  - **Live ESP32 Hardware:** Supported via webhook `/api/telemetry/ingest` (`iot_optional/esp32_dht22_node.ino`), running deterministically in `virtual_mode` for demo until physical sensors push live payloads.
  - **Supabase Auth:** Optional cloud persistence; falls back cleanly to local encrypted SQLite (`scrypt` + HMAC JWT) without credential dependencies.

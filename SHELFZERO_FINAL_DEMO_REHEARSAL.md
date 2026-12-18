# ShelfZero — Final End-to-End 6-Role Demo Rehearsal Report (Stage 5)

**Branch:** `shelfzero/platform-upgrade`  
**Audit Date:** 2026-12-18  
**Environment:** Isolated `pw_closure.db` copy on `http://127.0.0.1:8000` + `http://127.0.0.1:5173` (no direct database edits; all state created strictly through authenticated endpoints & UI).

---

## 1. Demo Accounts & Isolation Matrix (13/13 Verified PASS)

- **Farmers (3):** `farmer.demo1@shelfzero.local` (`FRM-DEMO-01`), `farmer.demo2@shelfzero.local` (`FRM-DEMO-02`), `farmer.demo3@shelfzero.local` (`FRM-DEMO-03`)
- **FPO / Aggregators (2):** `aggregator.demo1@shelfzero.local` (`AGG-DEMO-01`), `aggregator.demo2@shelfzero.local` (`AGG-DEMO-02`)
- **Buyers (2):** `buyer.demo1@shelfzero.local` (`BUY-DEMO-01`), `buyer.demo2@shelfzero.local` (`BUY-DEMO-02`)
- **Storage Owners (2):** `storage.demo1@shelfzero.local` (`HUB-DEMO-01`), `storage.demo2@shelfzero.local` (`HUB-DEMO-02`)
- **Transporters (2):** `transporter.demo1@shelfzero.local` (`TRN-DEMO-01`), `transporter.demo2@shelfzero.local` (`TRN-DEMO-02`)
- **Operators (2):** `operator.demo1@shelfzero.local` (`OPR-DEMO-01`), `operator.demo2@shelfzero.local` (`OPR-DEMO-02`)
- **Unauthorized Cross-Role Check:** `BUY-DEMO-01` and `FRM-DEMO-01` denied `HTTP 403` on `/api/operator/overview`.

---

## 2. Scenario A — 14q Commercial Tomato Lifecycle (`LOT-DEMO-402`) — Verified PASS

1. **Harvest Registration (`FRM-DEMO-01`):** Registered `14.0q` Grade A tomatoes (`APMC-PUNE`, Pimpalgaon Baswant).
2. **Intelligence & Market Matching (`FRM-DEMO-01`):** Verified live Q10 freshness & market matching report.
3. **Partial Collection (`FRM-DEMO-01` -> `AGG-DEMO-01`):** Farmer requested `10.0q` collection; Aggregator accepted & marked `COLLECTED`.
4. **Storage Lifecycle (`FRM-DEMO-01` <-> `HUB-DEMO-01`):** Remaining `4.0q` booked in `CHM-DEMO-1B` (`3 days`) -> Approved -> `RECEIVED_IN_STORAGE` (`4q`) -> `RELEASED` (`4q`).
5. **Consignment & Buyer Order (`AGG-DEMO-01` <-> `BUY-DEMO-01`):** Pooled `10.0q` into consignment -> Buyer bid `10.0q @ ₹2,550/q` -> Aggregator accepted.
6. **Transport Lifecycle (`TRN-DEMO-01`):** Assigned corridor vehicle -> `PICKUP_STARTED` -> `PICKED_UP` -> `IN_TRANSIT` -> `DELIVERED` (`10.0q`).
7. **Buyer Receipt & Settlement (`BUY-DEMO-01` -> `AGG-DEMO-01`):** Order `COMPLETED` (`₹25,500` gross); Settlement created (`₹2,310` deductions -> `₹23,190` net payable) & `PAID` in full via `NEFT`.
8. **Farmer & Public Verification:** Journey summary (`balance_due_inr == 0`, `paid_inr == 23,190`), `closure_03_farmer_passport.png` (`10 of 10 milestones completed`, `Harvested 14q | Available Open 4q | Comm. Sold 10q | Rescued 0q`), Public QR `public_redacted=true`, `chain_valid=true`, `27` structured events (`closure_12_public_verify.png`).

---

## 3. Scenario B — 8q Surplus Rescue Lifecycle (`LOT-DEMO-403`) — Verified PASS

1. **Risk & Inspection (`OPR-DEMO-01`):** Heat fault injected on `LOT-DEMO-403` (`37.5°C`), followed by verified inspection blocking retail human food (`edible_ok=false`, `processing_ok=true`, defects: `heat softening, skin blistering`) -> `operational_state == "PROCESSING_ELIGIBLE"`.
2. **Unsafe Destination Blocking:** Executed rescue attempts for Tier 1, Tier 2, and Tier 4 `food_bank` (`BUY-T4-01`) — **all rejected (`HTTP 409`)**.
3. **Human-Approved Tier 3 Rescue (`OPR-DEMO-01`):** Approved `8.0q` to `BUY-T3-01`; `BUY-T3-01` remaining capacity decreased atomically by `8.0q` (`120q -> 112q`, confirmed in `closure_06b_rescue_safety_queue.png`).
4. **Dispatch & Partial Receipt Confirmation:** Marked `DISPATCHED`, confirmed `COMPLETED` with `7.0q` received & `1.0q` transit spoilage (`RSC-32CC4401`).
5. **Cross-Role Accounting Verification:** `LOT-DEMO-403` ledger shows `rescued_qty_q == 7.0`, `sold_qty_q == 0.0`, `spoilage_loss_q == 1.0`. Analytics (`closure_11_analytics.png`) shows `Sold 14q`, `Rescued 7q`, `Spoilage 1q`, `delta_q == 0.0` (`Ledger Reconciled`), Farmer Commercial Net Paid (`₹23,190`) untouched by Rescue Recovered (`₹12,797.75`), and rescue events recorded in Public QR traceability.

---

## 4. Demo Offline / Fallback Readiness

- **WhatsApp / SMS Alerts:** Persisted in-app notification logs (`external_whatsapp_enabled: false` disclosed truthfully — external SMS/WhatsApp provider **Not connected / External dependency unavailable**).
- **Physical ESP32 IoT Hardware:** Not required; demo falls back cleanly to simulated corridor telemetry (`SIMULATED` badge) and Open-Meteo / cached fallback snapshots.

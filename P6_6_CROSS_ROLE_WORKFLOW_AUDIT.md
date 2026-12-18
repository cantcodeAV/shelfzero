# SHELFZERO P6.6 — CROSS-ROLE WORKFLOW VERIFICATION AUDIT

**Audit Date:** 2026-12-18  
**Verification Method:** Executed end-to-end FastAPI `TestClient` workflow harness (`scratch/p6_6_isolated_workflows.py`) inside a throwaway `TemporaryDirectory` (`SHELFZERO_DB_PATH=tmp/p6_6_test.db`, `SHELFZERO_DEMO_MODE=1`, `SHELFZERO_DISABLE_BACKGROUND_LOOP=1`), preserving production (`shelfzero.db`) and demo (`shelfzero_demo.db`) databases 100% untouched.

---

## 1. Execution Summary Across 8 End-to-End Workflows

| Workflow | Actors Verified | Execution Outcome | Persistence & Accounting Check | Security / Edge Findings Discovered |
|---|---|---|---|---|
| **1. Farmer → Buyer → Order → Delivery → Settlement** | `farmer.demo1`, `aggregator.demo1`, `buyer.demo1`, `transporter.demo1` | **COMPLETED WITH CRITICAL BUGS** (`CON-43DEA806`, `ORD-9860A0CC`, `TRP-43D9DD03`, `SET-F8BB8FA5`) | Settlement balanced (`gross ₹16,800`, `commission ₹672`, `net_due ₹16,128`, `status=PAID`). **HOWEVER**, `LOT-DEMO-401` (`10q` harvested, `6q` consigned) finished with `available_qty_q = 0.0q` (`sold_qty_q = 6.0q`) — locking the unconsigned `4.0q`! | **CRITICAL (`WF1-SEC-01`):** `buyer.demo1` called `PATCH /api/buyer-orders/{id}` with `{"status":"ACCEPTED"}` and got **HTTP 200** (self-accepted own offer!). **CRITICAL (`SZ-07`):** Settled `CON-43DEA806` (`status=SETTLED`) still returned in `GET /api/consignments` for `buyer.demo1`. Also `transport_fee_inr=0.0` in auto settlement despite trip `TRP-43D9DD03`. |
| **2. Farmer → Storage Booking → Receive → Release** | `farmer.demo1`, `storage.demo1` | **PASS (API Lifecycle)** (`BKG-6C67EA9D`) | Transitions `REQUESTED → APPROVED → RECEIVED_IN_STORAGE → RELEASED` persisted; over-capacity `50q` request rejected (`HTTP 400`). | Same `LOT-DEMO-401` after `WF1` partial `6q` sale rejected `3q` storage booking with `"only has 0.00q unbooked"`. Also `/api/storage/options` billing ignores `duration_days` (`SZ-01`), and `reserved_q` differs across endpoints (`SZ-12`). |
| **3. Farmer → Transporter Shared Trip Booking** | `farmer.demo1` | **PASS** (`TRP-SHD-DEMO-02`, `FBK-101`) | Shared trip capacity queried via `free_q >= 2.0`; booking persisted in `farmer_bookings` (`FBK-101`). | In UI (`FarmerTransportView`), modal errors render behind backdrop (`SZ-06`), and trip state mixes `db_store.shared_trips` vs `workflow_store.transport_trips`. |
| **4. Farmer → Aggregator → Collective Consolidation** | `farmer.demo1`, `farmer.demo2`, `aggregator.demo1` | **PASS (Consent Guards Work)** (`COLV-91192289`) | Premature convert before farmer consent blocked (`HTTP 409`); cross-farmer consent forgery (`farmer.demo1` consenting `farmer.demo2`'s lot) blocked (`HTTP 403`). | Collective creation allows Grade A + Grade C mixing, mismatched destinations, and mismatched `buyer_demand` crops (`SZ-10`). |
| **5. Collective OR-Tools Vehicle Pooling & Dispatch** | `aggregator.demo1` | **PASS** | `POST /api/collectives/{id}/plan-transport` ran OR-Tools CVRPTW and `convert-consignment` generated consignment + assigned trip cleanly. | `convert-consignment` reuses pre-planned `route_plan` without re-validating drifted capacity/RSL and lacks rollback if trip assignment fails (`SZ-10`). |
| **6. Surplus Rescue Cascade Execution** | `farmer.demo1` | **PASS** (`RSC-121BF1C6`) | 4q Tier-3 processing rescue persisted to `rescue_operations` and inventory deducted cleanly. | WhatsApp/SMS rescue notifications are simulated in-memory only (`state.whatsapp_messages`); `analytics_engine` counts `tier < 5` only. |
| **7. Quality Passport + Public QR Verification** | `farmer.demo1` + unauthenticated `/api/public/verify` | **PASS (Privacy Works) / PARTIAL (Truthfulness)** | `chain_valid=True`, `events=7`, PII redacted (`farmer_name=None`, `village=None` by default). | When non-public or consent enabled without village, backend fabricates `"Nashik Corridor"`, and `variety` silently returns `"Hybrid Roma / Pusa Ruby (Nashik Belt)"` (`SZ-13`). |
| **8. Operator Incident Management & RBAC** | `operator.demo1`, `farmer.demo1` | **PASS** | Operator listed incidents (`incidents=1`); Farmer blocked cleanly (`HTTP 403`). | Biological `RED` lots populate `action_queue` without creating `operator_incidents`, creating `"0 Open Incidents"` vs red urgent banner contradiction (`SZ-14`). |

---

## 2. Role Boundary & Cross-Workflow Integrity Notes

1. **Buyer Order Authorization Gap (`workflow_service.py:630-664`, `main.py:1702-1712`):**  
   `update_buyer_order_api` permits `("aggregator", "buyer", "operator")` into `act_on_buyer_order`. Inside `act_on_buyer_order`, there is **no state-transition-by-role matrix**:
   - A `buyer` can pass `status="ACCEPTED"` or `"REJECTED"` on their own offer, bypassing the aggregator/seller.
   - A `buyer` can pass `status="COMPLETED"` even while the linked trip is still `ASSIGNED` / not delivered.
   - An `aggregator` is not checked against `con.aggregator_id == actor["org_id"]` (cross-aggregator horizontal gap).
2. **Legacy Listing vs Collection Request Conflict (`WF1` initial probe):**  
   Creating a System A listing (`POST /api/listings`) reserves `100%` of the lot's available quantity in `inventory_service`. Subsequent `POST /api/consignments` fails with `0.00q available` unless the aggregator acts exclusively through `/api/listings/{id}/collect` or avoids `POST /api/listings` in favor of `/api/collection-requests`. Farmers using `"Post to FPO"` on Sell My Crop (`FarmerSellBuyView`) create `listings` that lock them out of Buyer Demand Matching & Collectives until accepted/rejected/cancelled!
3. **Database Isolation Confirmed:**  
   Full automated backend suite (`pytest -q`: `87 passed, 3 warnings in 51.71s`) and all 8 cross-role tests ran strictly against temporary SQLite databases without altering `backend/data/shelfzero.db` or `shelfzero_demo.db`.

# ShelfZero — Rescue Safety & Atomicity Validation Report

**Branch:** `shelfzero/platform-upgrade`  
**Audit Date:** 2026-12-18  
**Scope:** Independent safety eligibility across human food, processing, animal feed, and disposal; removal of unsafe rescue fallbacks; failure-injection rollback; duplicate retries and concurrency protection.

---

## 1. Independent Destination Safety Eligibility (No Unsafe Fallback)

### Prior Defects Eliminated
1. `lot_intelligence.assess_lot_safety_eligibility()` defaulted `feed_ok = True` whenever no negative inspection explicitly disallowed animal feed — even when `status == "SPOILED"`, `spoilage_pct >= 90%`, `effective_rsl_hours <= 0.0` uninspected, or toxic/contaminated defect tokens existed.
2. `rescue_cascade.compute_rescue_cascade_options()` previously fell back to `t4_buyers[0]` (`BUY-T4-01`, `food_bank`) when `allow_human_food=False` and no `animal_feed` buyer matched `lot.crop`.

### Enforced Independent Checks
Implemented in [lot_intelligence.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/lot_intelligence.py), [rescue_cascade.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/rescue_cascade.py), [workflow_service.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/workflow_service.py), [state.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/state.py), and [ai_advisor.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/ai_advisor.py):

- **Toxic / Contamination & Severe Spoilage Tokens:** Any inspection defect matching toxic/contaminated markers (`mycotoxin`, `aflatoxin`, `pesticide`, `chemical`, `contaminat`, `toxic`, `sewage`, `diesel`, `heavy_metal`) or severe rot/spoilage markers (`rot`, `rotten`, `mold`, `mould`, `fungal`, `fungus`, `decay`, `putrid`, `ferment`, `slime`, `spoiled`, `spoilt`, `magot`, `insect`), or `lot.status in ("SPOILED", "CONTAMINATED", "DISPOSED")`, or `spoilage_pct >= 90.0` **unconditionally sets**:
  - `human_edible_eligible = False`
  - `processing_eligible = False`
  - `feed_eligible = False`
  - `disposal_eligible = True`
  Even if an inspection form sets `feed_ok = True` on contaminated produce, toxic/severe spoilage gates override it (`fail-closed`).
- **Expired Uninspected Produce (`effective_rsl_hours <= 0.0` without inspection):** `feed_eligible = False` unless explicitly inspected and cleared with no toxic/severe defects; defaults safely to Tier-5 composting/disposal.
- **No Tier-4 Unsafe Fallback:** `compute_rescue_cascade_options(..., allow_human_food, allow_processing, allow_feed)` evaluates `food_bank` strictly under `allow_human_food`, `animal_feed` strictly under `allow_feed`, and emits `target_id="NONE_SAFE"` with `feasible=False` if neither category is safe + crop-compatible.

---

## 2. Rescue Boundary Atomicity, Rollback & Idempotent Retries

Implemented in [workflow_models.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/workflow_models.py), [workflow_store.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/workflow_store.py), [inventory_service.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/inventory_service.py), and [workflow_service.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/workflow_service.py):

1. **Idempotent Retries (`idempotency_key`):**
   - `RescueExecuteRequest` and `rescue_operations` accept an optional `idempotency_key` backed by unique partial index `idx_rescue_ops_idem`.
   - Duplicate or network-timeout retries with the same `idempotency_key` return the committed `RescueOperationRecord` without double-deducting `buyer_capacities` or re-reserving inventory (and reject cross-lot key reuse with HTTP `409`).
2. **Failure-Injection Rollback Coverage:**
   - Before mutating state, `execute_rescue_operation` and `update_rescue_operation_svc` snapshot `InventoryLotRecord` (`inv_snapshot`), `RescueOperationRecord`, and `Lot` status fields.
   - Compensating rollback restores buyer capacity, restores `inventory_lots` bucket balances via `inv.restore_lot_snapshot(...)` (and cancels `RSC-HOLD-{lot_id}`), restores/deletes `rescue_operations`, and restores `Lot` state if an exception occurs at **any** boundary (`adjust_buyer_capacity`, `reserve_inventory_resource`, `record_dispatch_and_delivery`, `create_rescue_operation`, `update_rescue_operation_status`, or `_record_lot_and_workflow_event`).
3. **Concurrency Lock:** `inv._TX_LOCK` + SQLite `BEGIN IMMEDIATE` serialize competing requests so concurrent rescues on the same lot allow exactly 1 winner (`201`) and return `409 Conflict` to losing requests.

---

## 3. Verification Evidence

- `test_acceptance_gate.py::test_03_destination_safety_independent_checks_no_unsafe_fallback`: **PASS** — Verified contaminated (`mycotoxin`, `pesticide residue` even with `feed_ok=True`) and `0h` RSL / `94%` spoiled batches fail closed across Tiers 1–4 (all return `409`), produce `NONE_SAFE` in cascade options, and accept Tier-5 disposal (`201`).
- `test_acceptance_gate.py::test_04_rescue_failure_injection_boundaries_roll_back_cleanly`: **PASS** — Injected failures at `inv.reserve_inventory_resource`, `ws.create_rescue_operation`, and `wf_svc._record_lot_and_workflow_event` during both execution and receipt confirmation; verified complete rollback of `buyer_capacities`, `inventory_lots`, `rescue_operations`, and `Lot` status.
- `test_acceptance_gate.py::test_05_rescue_idempotent_retry_and_concurrent_safety`: **PASS** — Duplicate retry with `idempotency_key` returns identical `rescue_id` with single capacity deduction; 3 concurrent workers yield `[201, 409, 409]`.
- `test_p2_flagship.py::test_p2_5_surplus_rescue_safety_capacity_and_repeat_prevention`: **PASS**.

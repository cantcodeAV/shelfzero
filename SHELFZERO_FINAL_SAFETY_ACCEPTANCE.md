# ShelfZero — Final Safety Acceptance Report (Stage 1.1 – 1.3)

**Branch:** `shelfzero/platform-upgrade`  
**Audit Date:** 2026-12-18  

---

## 1. Destination-Specific Disposal & Safety Gating (`lot_intelligence.py`, `workflow_service.py`)

**Verification Status: Verified PASS** (`test_s1_1_destination_specific_disposal_and_safety_states`, `test_03_destination_safety_independent_checks_no_unsafe_fallback`, `test_p2_5_surplus_rescue_safety_capacity_and_repeat_prevention`).

All 8 operational safety states are implemented and deterministically enforced in [lot_intelligence.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/lot_intelligence.py) and `execute_rescue_operation` in [workflow_service.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/workflow_service.py):

| Safety State / Route | Independent Condition | Enforcement Outcome |
|---|---|---|
| `INSPECTION_REQUIRED` | Missing physical inspection (`latest_insp is None`) when `effective_rsl_hours <= 0` or `spoilage_pct >= 60%` or `status in ("SPOILED", "QUARANTINED")` | Blocks Tiers 1–4 AND ordinary `COMPOST` (`409`); never equates expired modeled RSL to physical contamination; requires verified inspection or `QUARANTINE` (`201`). |
| `QUARANTINED` | `lot.status == "QUARANTINED"` or unverified contaminated/expired hold | Blocks Tiers 1–4 & ordinary compost; holds stock safely awaiting operator hazardous manifest or physical inspection. |
| `HUMAN_FOOD_ELIGIBLE` | No contamination/rot, `effective_rsl_hours > 0`, `spoilage_pct < 60%`, `edible_ok=True` (if inspected) | Permits Tiers 1, 2, and Tier 4 `food_bank`. |
| `PROCESSING_ELIGIBLE` | No chemical contamination/severe rot, `spoilage_pct < 80%`, `processing_ok=True` | Permits Tier 3 food processing even if human fresh sale is rejected (`409` on Tier 1/2). |
| `ANIMAL_FEED_ELIGIBLE` | No contamination/severe rot, `spoilage_pct < 90%`, `feed_ok=True` (explicitly verified if expired) | Permits Tier 4 `animal_feed` only (`BUY-T4-02`), still blocks Tier 4 `food_bank` (`BUY-T4-01`) (`409`). |
| `COMPOST_ELIGIBLE` | `not has_chemical_or_toxin`, `status != "CONTAMINATED"`, not `inspection_required` | Permits Tier 5 `disposal_mode="COMPOST"` (`disposal_eligible=True`). |
| `AUTHORIZED_DISPOSAL_REQUIRED` | Toxic/pesticide/chemical/mycotoxin defect or `status == "CONTAMINATED"` | Blocks Tiers 1–4 AND ordinary `COMPOST` (`409`). Requires `actor_role == "operator"` (`403` for farmer/buyer/etc.) + non-empty `authorized_disposal_ref` (`>= 4` chars, else `409`). |
| `NO_SAFE_DESTINATION` | No food/processing/feed/compost/authorized route applies | Emits `NONE_SAFE` (`feasible=False`) on rescue cascade; no fallback destination. |

**Deterministic Non-Override Guarantee:** Verified in `test_s1_1_destination_specific_disposal_and_safety_states` that even when an inspection supplies `edible_ok=True, processing_ok=True, feed_ok=True` alongside `["pesticide residue", "chemical odor"]`, deterministic chemical restrictions keep all four destination flags `False`. Duplicate disposal (`POST /execute` or `PATCH /operations/{id}`) rejects with `409 Conflict`.

---

## 2. Tomato Vision Model (`tomato-r3b-v1`) Safeguards (`ml_inference.py`, `TomatoPhotoCheck.tsx`)

**Verification Status: Verified PASS** (`test_s1_2_tomato_vision_safeguards`, `test_r8_integration.py`, Playwright UI toggle verification `photoSafeguard=true`).

- `tomato-r3b-v1` benchmark performance (`V02_test` n=455 macro-F1=`0.9157`, `V01_test_in_domain_3cls` n=6449 macro-F1=`0.7955`, `V01_srt_out_of_source_3cls` n=576 macro-F1=`0.5660`, `rotten_detection_usable=False`) remains strictly confined to experimental visual hints.
- `/api/ml/vision/assess` always returns `experimental_assisted_only=True`, `safety_authorized=False`, `quality_grade_verified=False`, `inspection_required=True`, and flags predictions below `0.70` confidence as `uncertain=True` (`UNCERTAIN_MANUAL_INSPECTION_REQUIRED`).
- Missing images or unavailable ONNX sessions return `available=False, inspection_required=True, safety_authorized=False`.
- Unsafe lot inspection (`edible_ok=False`) overrides visually positive predictions (`inspection_override_active=True`).
- `POST /api/lots/{lot_id}/inspections` rejects `source` containing `vision`, `tomato-r3`, or `ml_auto` (`HTTP 400`).

---

## 3. Rescue Boundary Failure Injection, Idempotency & Concurrency (`workflow_service.py`, `inventory_service.py`)

**Verification Status: Verified PASS** (`test_s1_3_rescue_failure_boundaries_idempotency_and_concurrency`, `test_04_rescue_failure_injection_boundaries_roll_back_cleanly`, `test_05_rescue_idempotent_retry_and_concurrent_safety`).

Tested failure injection across **all 9 boundaries**:
1. Buyer capacity deduction (`ws.adjust_buyer_capacity`) — rolls back cleanly.
2. Inventory reservation (`inv.reserve_inventory_resource`) — restores buyer capacity & lot.
3. Inventory movement recording (`inv._record_movement`) — rolls back capacity, reservation & lot.
4. Rescue operation creation (`ws.create_rescue_operation`) — rolls back capacity, reservation & inventory buckets.
5. Dispatch recording (`inv.record_dispatch_and_delivery`, `DISPATCHED`) — restores `APPROVED` & inventory.
6. Rescue status update (`ws.update_rescue_operation_status`) — restores inventory buckets via versioned snapshot rollback.
7. Receipt confirmation delivery recording (`inv.record_dispatch_and_delivery`, `DELIVERED`) — rolls back rescue row & capacity.
8. Workflow & traceability event persistence (`wf_svc._record_lot_and_workflow_event`) — deletes uncommitted rescue row or restores prior status + inventory/capacity.
9. Stale snapshot rollback protection (`inv.restore_lot_snapshot(..., expected_updated_at=...)`) — raises `ValueError` on `updated_at` mismatch instead of clobbering newer concurrent commits.

Cross-system SQLite note: `workflow_store` (`BEGIN IMMEDIATE`), `inventory_service` (`_TX_LOCK` + `BEGIN IMMEDIATE`), and JSON/in-memory state share `inv._TX_LOCK` serialization inside service calls and apply compensating rollbacks guarded by `expected_updated_at` if any boundary throws.

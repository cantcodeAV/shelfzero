# ShelfZero — Final Data & Financial Consistency Acceptance Report (Stage 2 & Stage 3 Boundary Summary)

**Branch:** `shelfzero/platform-upgrade`  
**Audit Date:** 2026-12-18  

---

## 1. Unified Quantity Conservation Model

**Verification Status: Verified PASS** (`test_acceptance_gate.py`, `test_final_release_closure.py`, `test_p1_unified_platform.py`, `test_p6_7_stage3d_release_gate.py`, live Playwright `closure_11_analytics.png`).

Authoritative Ledger Conservation Equation across [inventory_service.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/inventory_service.py), [analytics_engine.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/analytics_engine.py), [OperationalAnalyticsPage.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/pages/OperationalAnalyticsPage.tsx), [LotIntelligencePage.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/pages/LotIntelligencePage.tsx), and [QrPassportPage.tsx](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/frontend/src/pages/QrPassportPage.tsx):

```text
Harvested = Available + Reserved + Allocated + Dispatched + Sold + Rescued + Spoilage
```

- All 7 RHS buckets are **mutually exclusive**.
- `returned_qty_q` is strictly a **cumulative return-flow counter** recording cargo returned back into `available_qty_q` (never added to `harvested_qty_q` or RHS).
- Rescued stock increments `rescued_qty_q` (`RESCUED` / `PARTIALLY_RESCUED`), never commercial `sold_qty_q`.

---

## 2. Financial & Settlement Consistency

**Verification Status: Verified PASS** (`test_s2_financial_settlements_multi_consignment_and_duplicate_guards` and Scenario A live rehearsal).

Tested & confirmed:
- **Multi-Consignment Splits:** Splitting `14.0q` (`LOT-DEMO-402` or test lot) into separate consignments (`6q` completed vs `5q` disputed + `3q` rescued) tracks each slice cleanly without cross-contaminating `sold_qty_q`, `rescued_qty_q`, `allocated_qty_q`, or `available_qty_q`.
- **Distinct Financial Fields Preserved:** Gross (`agreed_qty * agreed_rate`), explicit deductions (`transport_fee_inr`, `storage_fee_inr`, `handling_fee_inr`, `aggregator_commission_inr`, `other_deductions_inr`), net distributable due (`net_due_inr`), paid (`paid_inr`), balance due (`net_due - paid`), modeled counterfactual savings, and confirmed rescue recovery value (`confirmed_value_recovered_inr` — never mixed into `farmer_net_paid_inr`).
- **Partial Settlements, Duplicate Payment Reference & Concurrent Payment Guards:** Verified partial payments move status `PENDING` -> `PARTIALLY_PAID` -> `PAID`; duplicate bank references fail `400`; overpayments fail `400`; 3 concurrent payment requests allow exactly `1` success (`200`) and block `2` (`400`).

---

## 3. Algorithm Honesty Review (Stage 3)

| Algorithm | Implementation | Classification | Verified Safeguards & Limitations |
|---|---|---|---|
| **Q10 Biological Decay** | [decay_engine.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/decay_engine.py) | `MODELED_Q10_ESTIMATE` | Separate biological `rsl_hours` vs wall-clock `effective_rsl_hours = rsl / max(af, 0.1)`; no Q10/weather double-scaling; telemetry missingness uses honest `SIMULATED` badge; **no repository lab shelf-life trials exist**. |
| **Market Price & CQR Risk** | [price_forecaster.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/price_forecaster.py), `market-r2-v2` | `MODELED` (`point_forecast_promoted=False`) | Temporal holdout (`n=122,345`), CEDA 2019–2025 + Dec 2026 anchor; `ALL` lgb MAE `229.78` vs `b_ridge_causal` `234.93` (`+2.19%`, below 5% bar); `81%` CQR test interval coverage; `anchor_is_stale` (>48h) flagged; market benchmarks kept separate from verified buyer offers. |
| **Tomato Vision Screening** | [ml_inference.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/ml_inference.py) (`tomato-r3b-v1`) | **Blocked for safety** (`rotten_detection_usable=False`) | Out-of-source macro-F1 drops to `0.5660`; `safety_authorized=False`, `quality_grade_verified=False`, uncertainty `<0.70` flagged. |
| **Collective Route Optimization** | [collective_engine.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/collective_engine.py), [pooling_planner.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/pooling_planner.py) | Deterministic OR-Tools CVRPTW + Economics | Enforces single-vehicle capacity, pickup service time (+15m/stop), 1.25x road detour, chilling compatibility (`cold` + `potato` blocked), delivery RSL cutoff, per-farmer transport split, and explicit farmer consent (`CONSENTED`) before route commit. |
| **Explainable AI Advisor** | [ai_advisor.py](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/backend/engines/ai_advisor.py) | Deterministic Engine Composition | Grounded exclusively in live engines; exposes `evidence`, `data_sources`, `assumptions`, `alternatives`, `uncertainty`, and `suggested_next_step`; refuses unsupported questions honestly (`unsupported_query`). |

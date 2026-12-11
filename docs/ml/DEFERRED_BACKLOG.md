# ShelfZero — Deferred Backlog (not in ML scope)

These issues are **deferred** to the owner. R0 changed no application code. Status meanings:
- **Inherited**: reported by the Neon review or the handoff, not re-tested here.
- **Confirmed (inspection)**: seen in code at `78c6fa7`, but not reproduced by test.
- **Reproduced**: shown by a test.

| ID | Issue | Status | Affected files | ML relevance / boundary | Owner |
|---|---|---|---|---|---|
| D01 | Seed-forecast world vs real-data forecast world; `RealDataIntelligencePanel` stacked above seeded decisions | Inherited | `decision_engine.py`, `price_forecaster.py`, `DecisionsPage.tsx` | A new market model must drive the same decision forecast or stay in shadow mode. | Owner/R8 |
| D02 | Static storage physics/tariffs; constant 24.2 °C/76% RH; wet-bulb warning not used in calculation | Inherited | `storage_advisor.py`, `config/storage_tiers.json` | Freeze common physics in evaluation; don't credit ML. | Owner |
| D03 | Hub ID mismatch `HUB-PMP` vs `HUB-PMP-01` (also LSG/SNR) → OSRM falls back to Haversine | **Confirmed (inspection)**: `logistics_economics.py:21-23` vs `seed_corridor.json` | `logistics_economics.py`, `pooling_planner.py` | Keep routing fixed in replay; make no routing-accuracy claims. | Owner |
| D04 | Ridge anchor rescaling of lag features only; seasonal features frozen; DD/MM/YYYY vs ISO dates; provenance mislabel | **Confirmed (inspection)** for anchor rescale (`price_forecaster.py:139-144`); rest inherited | `price_forecaster.py`, `data_loader.py` | R1 rebuilds a causal pipeline and reproduces the legacy Ridge faithfully as a baseline. | R1 (baseline only) |
| D05 | Monotonic onion Q10 vs non-monotonic dormancy; unwired hazard/VPD functions | Inherited | `decay_engine.py`, `storage_advisor.py` | Biology work restricted to tomato; no universal RSL claim. | Owner/R4 |
| D06 | +14.5% counterfactual spoilage penalty; 0.72 net floor; 22% spoilage cap | **Confirmed (inspection)**: `traceability.py:204`, `state.py:1035,1051,1065` | `traceability.py`, `state.py` | R9 uses a separate fair replay and never these KPIs. | Owner |
| D07 | Infeasible option may be recommended when all are blocked; incompatible storage booking succeeds | Inherited | `decision_engine.py`, `StoragePage.tsx` | ML endpoints must abstain on an infeasible set. | R8 guard / Owner |
| D08 | `RLock` created but never acquired; rescue approval clears all waveform replays; ~90× accelerated clock; in-memory state | **Confirmed (inspection)**: `_lock` defined at `state.py:80`, never used; `active_waveform_replays = {}` at `state.py:819` | `state.py`, `main.py` | Models use explicit sample timestamps and snapshot inputs. | Owner |
| D09 | PostGIS is DDL only; roles are not auth; hash chain is rewritable by a privileged actor | Inherited | `database/`, `traceability.py` | No production persistence/auth/blockchain claims. | Owner |
| D10 | Harvested lots not on radar; manual vs preset status mismatch; farmer errors not rendered | Inherited | `AgriRadarMap.tsx`, `FarmerLitePage.tsx` | Only minimal new-workflow error states. | Owner |
| D11 | QR localhost trap; solo/pooled deck mismatch; hardcoded assumptions; PWA/WhatsApp simulated | Inherited | `QrPassportPage.tsx`, `DispatchPage.tsx`, `AssumptionsModal.tsx` | Label simulated features as simulated. | Owner |
| D12 | Demand forecast / buyer lifecycle partial; seeded buyers | Inherited | `decision_engine.py`, `rescue_cascade.py` | Never relabel arrivals as demand. | Owner |
| D13 | Voice intake not established | Inherited | `06_reusable_sic2_engines/voice-extraction.ts` | R7 scope only. | R7 |

Additional R0 observations (not fixed):
- Frontend bundle is 948 kB (Vite chunk-size warning).
- Pandas 3.1 deprecation warning in `price_forecaster.py:27` (`dayofyear`).
- `recharts@2` is deprecated upstream.

**Scoped prerequisite exceptions applied in R0:** none.

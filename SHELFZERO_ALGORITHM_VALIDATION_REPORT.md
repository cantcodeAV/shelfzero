# ShelfZero — Algorithm Validation Report

**Branch:** `shelfzero/platform-upgrade`  
**Date:** 2026-12-18

---

## 1. Q10 Biological Decay Engine (`backend/engines/decay_engine.py`, `backend/state.py`)

- **Fixed Defect (0% Harvest Baseline):** Previously `compute_spoilage_pct` initialized `base_loss = 1.0 + 7.5 * (life_used ** 1.3)`, producing `1.0%` baseline spoilage even at `rsl_hours >= base_rsl_hours` (`0h` harvest age). Updated so `life_used <= 0.0` yields `0.0%`, rising monotonically to `8.5%` plus late-stage expiry cliff to `100.0%`.
- **Fixed Defect (`sync_real_time_decay` Telemetry Preservation):** `ShelfZeroStateManager.sync_real_time_decay` previously fell back unconditionally to ambient/weather tier defaults (`_resolve_real_tier_conditions`). Updated to prefer live chamber telemetry (`ws.get_latest_iot_for_chamber(lot.chamber_id)`), then chamber setpoints (`ch.temp_c`, `ch.rh_pct`), before ambient weather fallback, and skip terminal statuses (`DISPOSED`, `SOLD`, `SETTLED`, `PAID`).
- **Lot Intelligence Units & Safety (`backend/engines/lot_intelligence.py`, `backend/workflow_models.py`):** Separated biological `rsl_hours` from wall-clock `effective_rsl_hours` on `persisted_iot` points; exported `compatible_chambers` for Advisor queries; changed `LotInspectionCreateRequest` boolean flags (`edible_ok`, `processing_ok`, `feed_ok`) and UI form defaults to conservative `False` until explicitly verified.

## 2. What-If & Crisis Sandbox Simulation (`backend/engines/simulator_engine.py`)

- **Fixed Critical Q10 Inflation Bug:** Both `run_what_if_simulation` and `run_crisis_sandbox_simulation` previously scaled `lot.rsl_hours` by `current_af / target_af` (`lot.rsl_hours * current_af / af`), multiplying remaining wall-clock hours by `current_af` (inflating e.g. a 48h harvest at 3.5x AF to >160h when cooled to 1.0x AF!). Replaced with exact Q10 inversion `compute_effective_rsl(float(lot.rsl_hours), af)` = `rsl_hours / max(af, 0.1)`, and updated crisis triage to evaluate `evaluate_risk_status(sim_bio_rsl, lot.eta_hours + extra_delay, af=new_af)` alongside `baseline_effective_rsl_hours`.
- **Chilling Key Alignment:** Corrected `crop_cfg.get("chilling_threshold_c")` -> `crop_cfg.get("chilling_injury_temp_c") or crop_cfg.get("chilling_threshold_c")` covering both tomato (`<10°C`) and potato (`<4°C`).
- **Baseline Delta Provenance:** Added explicit `baseline_summary`, `delta_vs_sell_now_inr`, and `changed_assumptions` per scenario (observed live in `hardening_after_04_simulator.png`, e.g., `LOT-DEMO-102`: `Est. RSL 4.3h`, `Baseline (Sell Now): ₹3,084.71`).

## 3. Weather Intelligence & Early Warnings (`backend/engines/weather_intelligence.py`, `weather_service.py`)

- **Offline Test/Sandbox Parity:** Added `PYTEST_CURRENT_TEST` and `SHELFZERO_OFFLINE_ONLY` guards to `fetch_live_open_meteo_current` (previously only present on extended weather fetches).
- **Coordinate-First Station Mapping:** Updated `resolve_hub_key_and_distance` to match verified GPS `(lat, lng)` nearest via Haversine (`station_distance_km` reported on `lot_impacts`, `storage_impacts`, and `trip_impacts`) before falling back to `_NODE_PREFIX_TO_HUB`, eliminating incorrect token prefix overrides.
- **Physical Delta Metric & Persisted Trips:** Fixed `weather_rsl_delta_hours` to compute `compute_effective_rsl(lot.rsl_hours, af_exp) - compute_effective_rsl(lot.rsl_hours, af_lot)` in consistent wall-clock hours, and included active `ws.list_trips()` and `state_mgr.shared_trips` alongside `state_mgr.trucks` in corridor transit warnings.

## 4. Intelligent Market Matching & Rescue Cascade (`market_matcher.py`, `rescue_cascade.py`)

- **Expired Window Exclusion & Demand/Supply Separation:** Added `_is_demand_expired(d.needed_by)` in `market_matcher.py`, deduplicated seeded `SecondaryBuyer` entries matching active `buyer_demands`, unified OSRM freight estimates via `compute_vehicle_trip_cost`, and split output cleanly into verified demands, alternative channels, uncommitted APMC mandi supply benchmarks, and excluded infeasible rows.
- **Rescue Cascade Feasibility Bounds:** Fixed Tier 3 (Secondary Processing) and Tier 4 (Food Bank / Feed) in `compute_rescue_cascade_options` (previously hardcoded `feasible=True`) to verify `eta_h < effective_rsl` and arrival RSL thresholds, and select `animal_feed` automatically when `allow_human_food=False`.

## 5. Collective Pooling & OR-Tools CVRPTW (`collective_engine.py`, `workflow_service.py`)

- Enforced single-vehicle route check (`len(comparison.routes) > 1` rejected when a single `vehicle_id` is pinned), route ETA vs minimum `effective_rsl_hours`, potato cold-vehicle chilling guard, `contributed_qty_q` alignment during consignment conversion, strict farmer-only consent (`403` for operator spoof), and `plan_version` / `requires_reconsent` invalidation when plan economics or membership change.

## 6. Explainable AI Decision Support (`ai_advisor.py`)

- Fixed broken integration keys for `suitable_buyer` (`matches` / `verified_buyer_demands`) and `share_vehicle` (`compatible_groups` / `available_qty_q`), scoped `highway_closure` crisis simulation to `target_id=lot_id` when specified, added structured `reasoning` and `alternatives`, and introduced `unsupported_query` with explicit scope refusal instead of silently defaulting unrelated prompts to `attention_first`.

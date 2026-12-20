# ShelfZero — Bio-Cooperative Clearing Network (BCCN)

**Master project context and flagship innovation handoff**  
**Prepared:** 12 December 2026  
**Baseline:** `shelfzero-main(2).zip`  
**Status:** R0–R9 ML research completed with limitations; BCCN selected as the proposed next major feature, not yet implemented or validated.  
**Audience:** Project teammate and their Antigravity coding/research agent.

## 0. Read this first — instructions for Antigravity

You are receiving the consolidated project context from our ShelfZero research and development conversations. You may not have access to the originating conversations or training workstation. This document is intended to establish continuity, not to substitute for inspecting the actual repository.

1. Read this document completely. Locate the active ShelfZero checkout, inspect Git status, branch, commits, local modifications and repository structure. Do not overwrite the teammate's work or assume the checkout matches the ZIP.
2. Read the repository documentation, relevant source files, model metadata and evaluation reports. The latest December 12 verification decisions supersede earlier model-promotion claims. Check whether any additional teammate changes supersede this handoff.
3. Understand the existing application, R0–R9 research, known limitations, three independent innovation reports, and the selected BCCN design below.
4. Treat BCCN as the proposed design direction. Names, module boundaries and phase sequencing are recommendations, not implemented facts. Challenge inconsistencies and report blockers. Do not restart R0–R9 or retrain models merely because a new session has begun.
5. **This is a context handoff, not authorization to implement.** First acknowledge your understanding, report differences from the active repository, and wait for the project owner's explicit next instruction. Do not modify, install, commit, push, download restricted datasets, or initiate a new research/training run on receipt alone.

## 1. Original problem and project objective

**AG-06 — Agricultural Supply Chain, Storage & Waste Reduction.** Post-harvest losses arise from poor storage, delayed transport, inadequate demand visibility and weak coordination between farmers, aggregators, storage providers, transporters and buyers. Build a platform that forecasts short-term availability, coordinates storage and transport, and identifies actions to reduce spoilage and avoidable waste.

Expected prototype capabilities:

- Harvest and inventory tracking.
- Remaining shelf-life/spoilage-risk indicators.
- Storage-condition monitoring (simulated sensor data is permitted).
- Demand and dispatch planning; buyer/seller coordination.
- Transport and route planning.
- Traceability dashboard.
- End-to-end demonstration: inputs, processing, decision logic, outputs, representative open/synthetic/authorized data, measurable results and explicit assumptions/limitations.

Our objective is a technically rigorous, practically useful Indian agricultural system, not a generic LLM wrapper. Farmer workflows must remain extremely simple, multilingual and accessible. Use real ML when evidence justifies it; operations research, deterministic rules and validated physical models are equally legitimate. Training is local whenever applicable.

## 2. Existing ShelfZero baseline

### 2.1 Application scope

- Pilot geography: Nashik–Pune–Mumbai corridor, initially tomato, onion and potato (TOP).
- Original seeded demo: 12 lots totaling 18,200 kg, 4 APMCs, 3 hubs/5 chambers, 3 vehicles, 11 secondary buyers; 6 storage alternatives, 4 rescue tiers and 7-day advisory horizon. These are original scenario counts, not guarantees about the current runtime state.
- Stakeholders: farmers, FPOs/aggregators, storage operators, transporters, buyers/processors. APMC operators are also relevant. Full role authentication and real multi-party commitment are not established.
- Backend: Python FastAPI, REST/WebSocket, `ShelfZeroStateManager`, primarily in-memory state.
- Frontend: React 18, TypeScript, Vite, Tailwind, Leaflet, Recharts; Farmer Lite, Command Center, decision/advisory, dispatch/pooling, storage console, impact ledger, QR passport and crisis simulation workflows. Inspect actual routes rather than relying on page-name descriptions.
- Updated frontend: reusable components (`ActionCard`, `Button`, `Card`, `EmptyState`, `Field`, `Icon`, `PageHeader`, `StatusPill`); EN/MR/HI language context and global translation, including `GlobalLanguageTranslator.tsx` and `i18n.ts`.

### 2.2 Existing engines to preserve and reuse

| Engine / file | Responsibility | Important boundary |
|---|---|---|
| `backend/engines/decay_engine.py` | Q10 temperature-dependent biological clock, RH, chilling, ethylene and additional hazard/VPD functions | Model estimates, not measured shelf life or food-safety guarantees; verify which functions actually run in live state. |
| `decision_engine.py` | Lot-level sell/store/dispatch/process scoring, risk-adjusted economics | Seeded recommendation path and real-data path remain disconnected; lot allocations not globally coupled. |
| `storage_advisor.py` | Six storage alternatives, economic and biological advice | Booking constraints and environmental assumptions require verification. |
| `pooling_planner.py` | OR-Tools CVRPTW pooled dispatch, FEFO, fallback | Existing routing happens after destination selection; validate capacity/time windows in new workflows. |
| `rescue_cascade.py` | Four-tier rescue alternatives including local liquidation, processors, donation/feed where appropriate | Capacity and acceptance must be confirmed; never treat spoiled/unsafe produce as acceptable food. |
| `price_forecaster.py` | CEDA-based Ridge/conformal forecasting | Separate from seed-world decisions; legacy preprocessing issues remain. |
| `logistics_economics.py` | OSRM routes, costs and tariffs | Hub aliases fixed; check fallback provenance and cost assumptions. |
| `weather_service.py` | Weather and related environmental inputs | Forecast availability, source, timestamp and missing-data behavior matter. |
| `iot_replay.py` | Simulated/replayed sensor streams | Not proof of live deployed IoT. |
| `traceability.py` | SHA-256 linked event records and QR passport | Tamper-evident under assumptions, not immutable blockchain or proof of physical truth. |
| `ml_inference.py` | New ML status, vision, thermal and text-parser bridge | Mostly standalone endpoints, not a fully operational ML decision pipeline. |

### 2.3 Data and research assets

`ShelfZero_Real_Data_Pack/` contains CEDA/Agmarknet prices and arrivals, Maharashtra APMC historical data, weather (ERA5, NASA POWER, Open-Meteo), sensor recordings, OSM/OSRM routes and nodes, crop physiology references/configs, tariffs, and reusable SIC2 TypeScript modules. Relevant legacy modules include `mandi-rush.ts`, `bhed-vivek.ts`, `nirnay-kawach.ts`, `asli-daam.ts` and voice extraction. Audit before reusing; do not assume legacy heuristics are empirically validated or new.

`ml_research/` contains acquisition/audit scripts, split definitions, feature/training/evaluation scripts, experiments, leakage tests and exported artifacts. `docs/ml/` contains decisions, completion reports and the deferred backlog. Raw external training data and full experiment outputs may be outside Git; a fresh clone does not imply full training reproducibility.

## 3. What we did before BCCN: R0–R9

### 3.1 Development history and machines

Original local training workstation: i9-13900K, 64 GB RAM, RTX 4090 24 GB VRAM, Windows, Python 3.12 training/runtime environments (CUDA 12.8 PyTorch wheels). R0–R2 used the workstation; the work was transferred to a teammate's RTX 4050 6 GB / 16 GB RAM laptop for later stages. Do not assume the receiving machine has either environment. `SHELFZERO_ML_ROOT` was used to locate external ML data/artifacts (`L:/shelfzero_ml` then `C:/shelfzero_ml`). Verify actual paths and artifact hashes. Do not copy or expose secrets, API keys, tokens or `.env` contents.

| Phase | What was actually achieved |
|---|---|
| R0 | Dataset acquisition/audit, environment and reproducibility setup. Some sources blocked or incomplete. |
| R1 | Baselines built within R2, not separately completed beforehand. |
| R2 | LightGBM/XGBoost/CatBoost market models trained; point-price model not promoted; intervals and event classifiers advisory. |
| R3 | EfficientNet-B0 tomato classifier fine-tuned and exported. Serious external-domain limitations. |
| R4 | Biological validation; learned survival/RSL model blocked by inadequate independent units and failure labels. Q10 retained. |
| R5 | Thermal models benchmarked; later verification withdrew RC promotion. Persistence is the deployed endpoint. |
| R6 | Chronos-2 zero-shot benchmark; not promoted and no fine-tuning. |
| R7 | Deterministic Marathi/Hindi/English text parser. Gated ASR training not completed. |
| R8 | Standalone `/api/ml/*` endpoints and scoped fixes. Main decision integration remains incomplete. |
| R9 | Separate hypothetical fair replay, model smoke checks and automated tests. Not a field trial. |

### 3.2 Numerical evidence and promotion boundaries

**Market (R2):** 3 Maharashtra state daily series (2019–Oct 2025) plus five eligible short tomato mandi series; only six of approximately 42 market files had arrived. No daily onion/potato mandi series in R2. Frozen chronological split: train 2019–2023, validation 2024 H1, test 2024-07-08 to 2025-10-30, 7-day embargo. Price MAE LightGBM 230.1 INR/q vs persistence 238.3 and causal Ridge 239.0; ~3.5% improvement below the preregistered 5% gate, with potato regression of 5.4%. ACI nominal 80% coverage achieved 79.7% overall, only 7.4% on shock subset. Arrival MAE 0.354 vs 0.455 trailing mean (~22% gain on transformed target, not raw kg). Raw arrival intervals under-cover. Crash PR-AUC ~0.63; glut ~0.53–0.54; validation glut events only 34 and zero for potato. Classifier Platt coefficients not exported. Artifacts advisory, not real buyer demand, guaranteed price or mandi capacity.

**Vision (R3):** EfficientNet-B0 tomato maturity classifier; raw, half-ripe, ripe, rotten. In-domain macro-F1 0.8866 (0.8868 reproduced), external `srt` three-class macro-F1 0.5246. December 12 verification: **210/212 external rotten examples classified ripe**, rotten F1 0.018. ONNX 15.28 MB, reported CPU median 6.93 ms. Restrict to supported in-domain maturity research; no real-photo spoilage triage, food-safety inference, internal-quality or whole-lot RSL claims. Onion/potato vision not established.

**Biology (R4):** B01: nine continuous units, no temperature/RH series, no failure events; B02 Fig. 6: fifteen crate units, no failure events. Excluded inconsistent/model-derived labels. `LEARNED_SURVIVAL_BLOCKED`. No learned shelf-life prediction can be promoted from these data.

**Thermal (R5):** RC initially reported test MAE 0.2213/0.3231/0.4947 °C at 15/30/60 min; later withdrawn because selection used test outcomes and door coefficient had wrong sign. Persistence now serves T(t+h)=T(t). No door-open effect or invented fallback parameters. Trained challengers retained for research only.

**Chronos-2 (R6):** zero-shot test MAE 240.80, coverage 0.7744; trails persistence 238.32 and LightGBM 230.09. `NOT_PROMOTED`.

**Speech (R7):** parser 12/12 on author-written phrases, not independent field evidence; unseen phrases failed. Actual audio ASR training `BLOCKED_GATED_NO_HF_TOKEN`. Confirm quantities and units with users; never imply speech training was completed.

**Integration (R8):** `GET /api/ml/status`, `GET /api/ml/thermal/predict`, `POST /api/ml/voice/parse`, `POST /api/ml/vision/assess`. Thermal is persistence; vision requires artifact/runtime and warnings; voice is text parsing. Prior audit found frontend did not call these endpoints and main decision engine did not use new market models. Reverify current checkout.

**Evaluation (R9):** hypothetical same-market hold/sell replay, 2,733 lots: ML P50 +17.83 INR/q mean vs sell today, 17.8% worse, p05 −101.41; causal Ridge +19.03, p05 −117; oracle +144.66. No real savings claim. Reported workstation: backend 37/37, ML leakage 6/6, frontend build pass. ChatGPT's earlier archive review reported 36/37 backend tests (OR-Tools absent in its environment), six market artifact hashes/native loading checked, vision hashes checked; GPU retraining, frontend build and full external data not independently reproduced there. These are historical results, not new tests performed for this handoff.

### 3.3 Source of truth inside the repository

Read in this order:

1. `docs/ml/DECISION_LOG.md` — especially DL-027–030, dated December 12.
2. `docs/ml/SESSION_CONTEXT.md` — read all appended updates; opening header is stale.
3. `docs/ml/DEFERRED_BACKLOG.md`.
4. `docs/ml/R0_COMPLETION_REPORT.md`, `R2_COMPLETION_REPORT.md`, `R3_COMPLETION_REPORT.md`, `R4_R7_COMPLETION_REPORT.md`, `R8_R9_COMPLETION_REPORT.md`.
5. `docs/ml/DATASET_AUDIT.md`, `EXECUTION_PLAN.md`, `HANDOFF_FOR_NEW_MACHINE.md`.
6. `ml_research/artifacts/` metadata, preprocessing schemas, experiment outputs, splits and tests.

Earlier R5 and R8 report text may still describe the RC model as promoted; DL-027 and the current implementation take precedence.

## 4. Known backlog — separate from the innovation

The project owner previously deferred general bugs. Preserve that scope boundary. Exceptions are limited to essential prerequisites for BCCN correctness and scientific evaluation, with explicit documentation/approval.

- D01: seed forecasts vs real-data forecasts; no coherent market inference path.
- D02: static storage physics/tariffs and unused live environmental inputs.
- D03: hub identifier mismatch for OSRM fixed in R8.
- D04: Pandas `dayofyear` compatibility fixed, but broader date parsing/leaky legacy preprocessing issues remain to audit.
- D05: onion dormancy/sprouting and inappropriate shelf-life clock; crop-specific biology needs correction.
- D06: optimistic hardcoded impact/counterfactual assumptions; do not use them to claim BCCN gains.
- D07: all-infeasible `ABSTAIN` guard fixed, but storage booking compatibility and capacity constraints still need verification.
- D08: in-memory state, unused lock, accelerated simulation clock, rescue clearing all waveform replays.
- D09: database DDL not operational persistence; roles not authentication; privileged rewrite of hash chain possible.
- D10: map registration/visibility and farmer error handling inconsistencies.
- D11: QR localhost, dispatch visualization discrepancies, simulated WhatsApp/PWA features.
- D12: incomplete demand and buyer lifecycle; static seeded buyer capacities.
- D13: voice intake partial, text parser only.
- Additional Sonnet findings: identical Grade A/C lot examples yielded same biology/value/recommendation; no delivery/acceptance/spoilage outcome loop. Sonnet reported an ambient onion estimate of ~3.6 days from current config, inconsistent with long-term rabi onion storage. Verify against crop/cultivar and storage guidance before changing parameters.

## 5. Independent innovation discovery — three reports

We asked ChatGPT Deep Research, Claude Sonnet and Antigravity/Neon independently to discover a genuinely differentiated flagship feature, with no suggested solutions or mandatory technologies. All were instructed to consider all stakeholders, India-specific constraints, adoption, evidence, prior art, feasibility, end-to-end demonstration and scientific limitations. None was authorized to implement.

### 5.1 Claude Sonnet: Witness Crate (साक्षी पेटी)

**Source:** `ShelfZero flagship feature the Witness Crate.docx`, 12 Dec 2026.

Core insight: two lots exposed to the same storage environment may have different hidden initial quality (infection, curing, bruising, weather history). Environmental sensing alone cannot resolve this.

Proposal: representative matched samples linked to each lot, observed over time, with expert-supervised research into accelerated deterioration signals where appropriate. Manual observations via a phone; relative risk rankings first, calibrated estimates only after enough longitudinal bulk outcomes. Request a sample test only if there is time for its result to change a decision. Useful particularly for stored onions/potatoes and cooled tomato, not same-day sales.

Alternatives: two-key handover ledger; harvest release conditional on buyer/truck/storage commitments. Report rejected these as the standalone flagship due to existing prior art, objective-condition gaps and adoption requirements.

Prior art: hot-box/incubation testing, sample bags, accelerated fruit samples, scanner-based prediction and retention sampling (e.g. WO2019094085A1). Sonnet did not establish patent novelty or universal uniqueness. The combination of per-lot smallholder sampling, operational decisions, value-of-information and calibration is the proposed differentiator. Whole-bulb onion stress protocol remains unvalidated. No handling or deliberate deterioration procedure is prescribed in this handoff; any physical study requires qualified agricultural supervision, hygienic isolation, disposal and a preregistered validation plan.

**Keep:** initial-condition evidence, optional sampling, actual outcome collection. **Do not keep as established:** exact shelf-life prediction or reliable accelerated test accuracy.

### 5.2 Antigravity: Corridor Bio-Equilibrium Engine (CBEE)

**Source:** `shelfzero_flagship_innovation_research.md`, Dec 2026.

Core insight: independent recommendations ignore their collective effects. If everyone follows the same seemingly best mandi recommendation, excess arrivals could contribute to congestion, longer waiting, worse realization and deterioration. The mechanism needs evidence; exact causal magnitudes are not established.

Proposal: supply pipeline visibility, endogenous arrival/price and queue scenarios, biological-risk-aware allocation across storage, vehicles, markets and buyers, and budget-balanced compensation for participants asked to cooperate.

Alternatives: BioCustody Ledger/thermal budget attribution, and salvage-floored perishable micro-liquidity/e-NWR. These have prior art or major legal, capital and adoption dependencies. Do not add lending in MVP.

**Keep:** coupled corridor allocation, capacity constraints, external arrivals and internal commitments, queue exposure, integration with existing OR-Tools and storage engines, liquidity/preferences as constraints. **Reject unsupported claims:** 40–150 ms global optimality; guaranteed extra income, no cheating or zero queues; causal market-specific elasticity estimated from state-level data; fixed percentage benefits; automatic liability attribution; price coordination or supply withholding intended to manipulate prices.

### 5.3 ChatGPT Deep Research: Perishability-Aware Cooperative Clearing

**Source:** `ShelfZero Flagship Innovation Research: Perishability-Aware Cooperative Clearing` (Deep Research report, 12 Dec 2026; also called ShelfZero Coalition Clearing).

Core insight: a technically optimal plan can leave individual participants worse off. They will not necessarily accept a route change, storage displacement, extra handling or delivery adjustment unless there is an acceptable individual benefit.

Proposal: generate feasible cross-role coalitions of produce, farmer/FPO, storage slot, vehicle capacity, buyer commitment and optional rescue outlet. Compare with credible independent alternatives; solve a participation-constrained surplus allocation; obtain explicit consent; reserve resources; verify execution and outcomes. If no fundable mutually acceptable deal exists, abstain or replan.

The report's weighted judgments: Coalition Clearing 91/100, Freshness Budget & Custody SLA 83/100, Glut-Smoothing Harvest/Dispatch Exchange 80/100. These are research judgments, not measured scores. Prior art includes perishability-aware auctions, cooperative-game logistics cost allocation, in-transit marketplaces and quality-linked payments. Its claim is a differentiated integration, not invention of cooperative game theory.

**Keep:** all-role participation constraints, explicit funded transfers, credible alternatives, voluntary offers, verification and safeguards against manipulation. **Reject:** guaranteed realized gains, truthfulness or stability solely from individual rationality.

## 6. Final combined feature: ShelfZero BCCN

**Bio-Cooperative Clearing Network (BCCN)**  
*Predict deterioration. Coordinate supply. Reward cooperation.*

This is the selected synthesis from the three research reports, not three disconnected dashboards or a completed implementation.

ShelfZero currently asks: **What should this farmer do with their produce?**

BCCN asks: **What can farmers, aggregators, storage providers, transporters and buyers do together that they cannot achieve independently, and how can the additional value be shared so cooperation is acceptable?**

Four connected layers:

```mermaid
flowchart TD
    A[Harvest, lot state, optional witness observations] --> B[Biological risk estimator]
    C[Forecasts, buyer orders, capacities, weather, routing] --> D[Corridor allocation]
    B --> D
    D --> E[Coalition clearing and cooperation dividend]
    E --> F[Voluntary multi-party commitments]
    F --> G[Storage, pooled dispatch, rescue, traceability]
    G --> H[Verified delivery and economic outcomes]
    H --> B
    H --> D
```

### 6.1 Layer 1 — Witness Crate: biological intelligence

Record representative sample observations and their provenance, lot identity, crop, variety, harvest/curing information, observation timestamps, quantities, observed defects and later bulk outcomes. Start with non-predictive observation logging and an optional research mode. Do not rely on the failed R3 external rot classifier. No automatic rank-to-hours mapping. Use independent lot-level validation and compare added predictive value against environmental/metadata baselines before integrating sample-derived risk into operational scoring.

Illustrative scenario: two 1,000 kg onion lots enter identical storage. One later exhibits higher observed deterioration risk than the other. If validated, this signal could inform inspection priority and selling order. Same-day sales skip sampling where it cannot affect a decision. The platform must function normally without witness observations.

### 6.2 Layer 2 — Corridor Bio-Equilibrium: network intelligence

Jointly choose destination, dispatch time, compatible storage and transport resources for participating lots rather than optimizing each lot independently. Inputs include external expected arrivals (separate from internal commitments to avoid double counting), actual confirmed buyer orders/intake windows, market capacity scenarios, storage capacities and occupancy over time, truck capacities/time windows, closures, weather, biological estimates with uncertainty, tariffs, participant constraints and urgent cash needs.

Use bounded and explicitly labelled congestion/price/queue scenarios until local evidence exists. Historical prices and arrivals are correlated with supply/demand/weather/policy and do not alone identify causal inverse demand or queue functions. Never use state arrivals as exact mandi demand. Distinguish public APMC estimated flow capacity from confirmed individual buyer intake. R2 state forecasts and limited tomato mandi models retain their scope and uncertainty.

Optimization concept:

- Decision variables assign participating lots to feasible channel/time/storage/vehicle combinations.
- Hard constraints: mass conservation, one active assignment or explicit split, inventory conservation, storage crop compatibility and overlapping occupancy, transport/route/time windows, buyer capacity/appointments, closures, participant choices, and conservative biological/quality feasibility. Estimates are not safety certificates. Include `UNASSIGNED`/abstention when necessary.
- Objective: expected net economic value and physical waste reduction, under risk and legitimate constraints. Use consistent units and avoid double counting deterioration costs or internal payments. Explicitly report trade-offs; do not optimize collective price manipulation.
- Candidate methods: OR-Tools CP-SAT/MILP with precomputed scenario costs or a correctly linearized coupled formulation. Verify nonlinearity, capacity buckets, feasible status, solver gap/timeouts, and scale. Routing feasibility must be checked before final commitment (iterate if needed).
- Replan on actual disruption, expiry or withdrawn commitment. Never silently change an accepted agreement.

Illustration: 100 farmers, independent advice sends 80 toward Pune, 10 Mumbai, 5 local buyers, 5 storage. A hypothetical balanced plan might distribute 30/25/15/30. These are explanatory allocations, not a computed solution or a measured benefit.

### 6.3 Layer 3 — Coalition Clearing & Cooperation Dividend: economic intelligence

A coalition is an executable combination of cooperating stakeholders/resources, not merely a route. Compute each actor's credible alternative utility `u_i^0` (net payoff or negative cost, using consistent accounting), coordinated utility `u_i(P)`, and transfer `t_i`.

```text
S(P) = sum_i [u_i(P) - u_i^0]
Choose a feasible plan P and transfers t_i such that:
    u_i(P) + t_i >= u_i^0    for every required participant i
    sum_i t_i = 0            for internally funded transfers
    all resource, consent, and funding constraints hold
```

External funding, if any, must be explicit, committed and separately accounted for. If no feasible positive-surplus agreement exists, do not promise compensation: return an alternative or abstain. Jointly solve physical and economic feasibility (or search multiple physical plans) rather than assuming the highest aggregate value plan is acceptable to all. Use explicit reservation values and audited costs, risk/scenario analysis and voluntary decisions. Individual rationality relative to a stated baseline is **not** proof of strategy-proofness, Nash/correlated equilibrium, coalition stability or guaranteed realized profit.

Illustrative dividend: ₹6,000 gross extra value minus ₹2,500 extra cooperation costs = ₹3,500 net incremental value. A purely illustrative split of remaining surplus: farmer 35% (₹1,225), FPO 15% (₹525), storage 15% (₹525), transporter 20% (₹700), buyer 15% (₹525). Extra costs reimbursed separately if funded. This is not a final allocation rule. Select a transparent rule, test rounding/budget balance and record the source of each rupee. Do not duplicate benefits or pay from hypothetical market savings that cannot be collected.

### 6.4 Layer 4 — Outcome Intelligence & Two-Key Handover

Create an actual closed-loop lifecycle: harvest -> plan proposed -> all required parties accept -> reservations committed -> check-in -> dispatch -> custody handover -> delivery -> buyer acceptance/rejection -> actual payment/loss/outcome. Record both parties' independent confirmations, discrepancies, quantity/condition/time and reason codes. Store missingness and disputes instead of silently overwriting. Use QR/event records as evidence pointers, not proof of causation. Do not automatically assign financial liability from temperature or a model alone.

Use validated and appropriately consented outcome data to assess predictions, economics, waste, acceptance and biological calibration. Prevent future information leaking into prior forecasts. Record model version, input provenance and scenario assumptions per decision.

## 7. Stakeholder workflows and product experience

| Stakeholder | Inputs / commitments | BCCN output and potential benefit |
|---|---|---|
| Farmer | Lot, quantity, quality observations, timing and minimum acceptable terms | One simple offer: estimated net proceeds, destination, pickup time, storage need, agreed charges; accept/reject; less avoidable distress selling. |
| FPO / aggregator | Member lots, handling capacity, availability and costs | Joint allocation, feasible cooperative groups, approval/exception view, explicit handling compensation. |
| Storage provider | Compatible chamber space by time, tariffs, conditions, reservation acceptance | Confirmed reservations, planned release and potentially better utilization, compensation where justified. |
| Transporter | Vehicle capacity, available windows, rates and route constraints | Feasible pooled manifests, pickup/delivery windows, accepted route-change compensation. |
| Buyer / processor | Actual demand/order, quantity, quality requirements, price or terms, receiving windows | Confirmed compatible arrivals and explicit accept/reject lifecycle; no unsafe-food routing. |
| APMC operator | Optional queue and gate data / receiving schedule | Better arrival visibility; estimated congestion where data supports it, not invented appointments. |

Farmer UI must preserve Marathi/Hindi/English and avoid game-theory terminology. Example card (illustrative, not a live transaction): 800 kg tomatoes, independent net estimate ₹14,400; coordinated estimate ₹16,200; difference +₹1,800; Nashik destination; pooled transport; proposed evening dispatch; **Accept proposal / See alternatives**. Show uncertainty, actual confirmed vs estimated terms, expiry, who still needs to accept, any cost or delay, and errors clearly. Offer read-aloud where available; do not claim production WhatsApp or ASR integration. Offline/reconnect should not create duplicate commitments.

Other interfaces: FPO corridor allocation and baseline comparison, buyer order/intake commitments, storage calendar/compatibility and reservations, transporter acceptance/manifests, handover and outcome forms. Do not add dashboards that duplicate existing pages. Preserve existing workflows when BCCN is off or unable to produce a feasible offer.

## 8. Suggested technical architecture (not final file layout)

```text
Existing lot/state data + optional physical observations
   + supported market forecasts + buyer commitments
   + weather, chamber and vehicle availability, routing and tariffs
       -> biological risk estimator (validated scope, uncertainty)
       -> corridor assignment and feasible logistics
       -> coalition offer and surplus allocator
       -> multi-party consent and atomic resource reservation
       -> existing storage / pooling / rescue / traceability engines
       -> delivery, payment, loss and acceptance outcomes
       -> evaluation and future model calibration
```

Suggested new backend modules, subject to review of current code:

| Proposed file | Purpose |
|---|---|
| `backend/engines/witness_engine.py` | Sample/observation records, optional experimental scoring. |
| `backend/engines/congestion_model.py` | External arrival scenarios, capacity and queue-risk models. |
| `backend/engines/corridor_equilibrium.py` | Coupled allocation across lots/time/resources. |
| `backend/engines/coalition_engine.py` | Candidate cooperative plans and participation feasibility. |
| `backend/engines/surplus_allocator.py` | Individual rationality and balanced, auditable compensation. |
| `backend/engines/commitment_manager.py` | Offer versions, consent, expiry, holds, atomic commit/release and replanning. |
| `backend/engines/outcome_engine.py` | Delivery, rejection, physical losses, costs, actual settlement and disputes. |
| `backend/engines/evaluation_engine.py` | Fair scenario replay and metrics (could live in research tooling instead). |

Design data contracts for `LotObservation`, `BuyerOrder`, `ResourceAvailability`, `PlanCandidate`, `ParticipantAlternative`, `Transfer`, `CoalitionOffer`, `Acceptance`, `Reservation`, `Handover`, `Outcome` (names illustrative). Record IDs, quantity units, timestamps/timezone, version, source/provenance, observed vs estimated/synthetic status, uncertainty and reason for abstention. Do not leak participant-private costs or reservation values to other users.

Consider state transitions `PROPOSED -> PENDING_ACCEPTANCE -> RESERVED/COMMITTED -> IN_EXECUTION -> DELIVERED -> ACCEPTED/REJECTED -> SETTLED/CLOSED`, with `EXPIRED`, `CANCELLED`, `DISPUTED`, `REPLAN_REQUIRED` as appropriate. Resolve consistency between reservations and all-party acceptance; expiring soft holds must release cleanly. Use idempotency, snapshot/version checks, atomic capacity updates, and concurrency tests. No double bookings, negative inventory, or double-counted buyer intake. If persistent auth/authorization is not yet implemented, clearly label the local multi-role demo as such; production needs real identities and durable transactions.

Potential APIs (names are suggestions): `POST /api/corridor/equilibrium/simulate`, offer generation/preview, participant acceptance/rejection, commit/cancel, handover confirmation, outcome recording, status and evaluation. Simulate must be read-only. Commit must revalidate all resources/consents and fail atomically. WebSocket events should report state changes, not replace transaction consistency.

## 9. Use existing ML responsibly

- Arrival LightGBM: advisory external supply pressure only within supported crop/geographic/time scope; validate preprocessing and transformed units, and prevent double counting internal lots.
- CatBoost glut / XGBoost crash: advisory risk signals, not buyer demand or shock guarantees. Exported probabilities have caveats; revalidate calibration before using in decision thresholds.
- Probabilistic prices: scenarios/uncertainty where supported; P50 model failed promotion, shock coverage is extremely poor. Retain credible baseline anchor or abstain; no guaranteed returns.
- Vision: limited in-domain maturity research only. Do not use as rotten/food-safety triage or Witness Crate reader in field conditions.
- Q10/VPD/crop biology: verify crop-specific assumptions, distinguish reference-equivalent time from clock time, uncertainty and validation. Do not claim learned RSL.
- Thermal: persistence is current promoted baseline; not withdrawn RC.
- OR-Tools: reuse constrained optimization; benchmark rather than assume latency or optimality.
- Multilingual parser: confirm quantities/units; no field ASR accuracy claim.
- Witness/outcome data: future research path, not permission to train on simulation labels and call them real validation.

BCCN must not require a new LLM or GPU model to function. The heavy ML work already done is useful only when it meets evidence gates. New training is conditional and requires a separate approved plan.

## 10. Scientific, economic and deployment guardrails

1. **Biological validity:** no same-grade assumption without evidence; onion dormancy and storage suitability need expert-informed treatment. No exact remaining days from physical sample observations until validated. Sample research is optional and supervised, and must not compromise food hygiene.
2. **Congestion validity:** state aggregate data cannot identify individual mandi curves; collect gate entry/unload time, actual arrivals, orders, closures and local capacity. Treat assumed effects as scenarios; avoid causal claims from simple regression.
3. **Economic validity:** every internal rupee must reconcile. Separate gross value, net value, costs, transfers, actual settlement and risk. No subsidy from imagined avoided losses. Make uncertainty explicit; a modeled participation constraint does not guarantee realized gains.
4. **Voluntary cooperation:** no collective price fixing, withholding supply to manipulate prices, coerced agreements or forced compensation. Seek appropriate competition-law and market governance review before field deployment. Focus on legitimate resource sharing, waste reduction and independent choices.
5. **Operational reliability:** handle rejection, no-shows, cancelled buyer orders, sensor failures, market shocks, capacity changes, partial adoption, urgent cash needs, network outages and stale snapshots. Replan with renewed consent where terms change. No automatic punishment or liability based on unverified data.
6. **Privacy and trust:** minimize personal data, separate private valuations from shared offers, verify identities/permissions before production, allow disputes. Hash chains alone cannot prove truth or enforce settlement.
7. **No fabricated claims:** proposed targets, synthetic examples, replay results, actual observations and field outcomes must be visibly distinguished. No patentability, worldwide-first, food-safety or production-ready claims without evidence.

## 11. Evaluation and demonstration plan

### 11.1 Fair evaluation

Freeze evaluation scenarios and assumptions before tuning. Compare the current individual ShelfZero policy, a simple capacity-aware heuristic, BCCN allocation without dividend, and full BCCN (with participation constraints). Evaluate optional Witness signals separately only when supported by actual independent observations or explicitly synthetic test scenarios. Include opt-outs, missing data and no feasible coalition; avoid cherry-picking. Do not use D06 hardcoded impact floors or the proposed demo's illustrative numbers as measured outcomes.

All policies must use identical available information, initial inventory, physiology, weather, costs, external arrivals, capacities, travel assumptions and simulation timing. Separate historical replay (where observable) from counterfactual simulation of changed behavior. Realized market effects under unobserved alternative decisions cannot be read directly from historical prices. Test multiple scenario seeds, participation rates, uncertain congestion elasticities, failure events and demand/capacity shocks; report sensitivity and confidence intervals when appropriate.

| Metric | Definition / reporting rule |
|---|---|
| Physical waste | kg and proportion of initial edible inventory lost; record weight loss separately from rejected/spoiled quantity; avoid double counting. |
| Farmer economics | Net INR/kg or INR/lot after documented costs; median, lower-tail outcomes and fraction worse off. |
| Network value | Sum of consistently defined participant utilities excluding duplicated internal transfers. |
| Participation | Offer rate, accept/reject, completion; modeled individual rationality versus actual realized outcomes. |
| Transfer validity | Exact budget balance, committed funding, actual settlements, unpaid amounts and disputes. |
| Transport | Fill rate, distance, cost, wait time, missed time windows. |
| Storage | Occupancy over time, compatible capacity utilization, actual release delays and failures. |
| Buyer | Order fulfilment, acceptance/rejection, condition and delay; no 'RSL-certified' claims. |
| Congestion | Queue time/overflow under stated measured or synthetic assumptions. |
| Biological research | Independent lot-level ranking performance, lead time, false alerts, incremental signal over baseline, uncertainty. |
| Solver | p50/p95 latency, feasible status, objective/gap, scale, timeouts and fallback rates. |

Predefine go/no-go gates, particularly hard constraints (zero overselling/double booking, no invalid transfers, no consent bypass). Measure benefit targets after establishing a baseline; no predetermined 12–28% income or 60–85% queue reductions. Use an agricultural expert and an approved protocol for any real physical study, including sampling design, controls, blinded outcome assessment and stopping rules. A software simulation can demonstrate mechanics but cannot validate the biological test or prove actual waste reduction.

### 11.2 Competition demo (proposed, not yet run)

1. Generate a representative harvest wave (e.g. 15 lots from Nashik) with different ages/conditions and explicit synthetic capacities, orders and vehicles.
2. Run existing independent advice. Show concentration risk, potential congestion and economic/biological consequences calculated from the same simulator.
3. Show optional sample-observation evidence or a clearly simulated risk signal; demonstrate that apparently similar lots can need different inspection priorities. Do not imply validated stress-test predictions.
4. Run corridor allocation. Show alternate destinations, compatible storage reservations and pooled routes, with reason codes.
5. Show a proposed plan that requires extra cost or changed timing for at least one stakeholder. Compute funded cooperation dividend and obtain explicit acceptances. Demonstrate rejection and alternative generation when an actor opts out or surplus is insufficient.
6. Commit accepted resources, execute simulated handovers, record buyer acceptance and actual simulated outcomes. Inject a simulated compressor fault; replan and request renewed consent for changed terms.
7. Compare calculated waste, net realization, utilization, waiting, fulfilment, participant outcomes and runtime. Label all scenario inputs/outputs and show limitations.

## 12. Proposed phased execution roadmap

These are proposed phases for later instructions, not an authorization to start. Each phase should be independently testable, maintain persistent session logs and stop with evidence and blockers. Preserve the existing application and defer unrelated bugs.

| Phase | Scope | Completion evidence |
|---|---|---|
| F0 | Scientific and architectural prerequisites | Actual checkout audit; corrected essential assumptions or restricted scope; data contracts, accounting rules, state/locking/reservation design; frozen baseline and test cases. |
| F1 | Corridor Bio-Equilibrium | Joint solver, explicit scenario inputs, feasibility constraints, baseline comparison, tests and solver benchmarks. |
| F2 | Coalition Clearing | Credible alternatives, participation constraints, auditable surplus/transfer allocation, abstention, property tests. |
| F3 | Commitment/execution | Multi-party consent, versioned offers, atomic capacity reservations, expiry/cancellation/replan, concurrency and lifecycle tests. |
| F4 | Witness Crate research integration | Optional observations and provenance, expert-approved validation plan; no operational learned RSL without independent evidence. Can run as a parallel research track. |
| F5 | Outcome Intelligence | Two-key handovers, delivery/acceptance/loss/settlement and dispute records; leakage-safe outcome exports. Define schema earlier in F0. |
| F6 | Unified stakeholder experience | Farmer Lite multilingual offers, FPO, buyer, storage and transport interfaces; errors and realistic demo status. |
| F7 | Scientific evaluation and demo | Fair replay, stress tests, ablations, reproducibility, full regression suite, measured results, explicit limitations and functional end-to-end demo. |

After each authorized phase: list changed files, exact reproduction commands, actual tests/metrics, failed experiments, assumptions, blockers, next-phase readiness and updated decision/session logs. Do not claim completion if a required gate is missing. No unrelated rewrites or push/merge without instruction.

## 13. Novelty positioning and source trail

**Defensible proposed differentiation:** ShelfZero integrates lot-specific biological evidence, congestion-aware agricultural allocation and individually acceptable multi-stakeholder economic agreements into a closed-loop system that learns from verified post-harvest outcomes.

The components have precedent. Sample-based quality assessment, FEFO, shelf-life-aware optimization, cooperative-game surplus allocation, auctions, in-transit rerouting, freshness contracts, digital twins and agricultural marketplaces already exist. The differentiator under investigation is their operational integration across smallholder stakeholders, not invention of each component. No complete worldwide or patent claim search has established uniqueness. Do not use "world's first" or "patentable" without professional verification.

Relevant prior-art starting points from the research reports (re-open and verify before using in final claims):

- Fafchamps & Minten (2012), *Impact of SMS-Based Agricultural Information on Indian Farmers*, World Bank Economic Review, 26(3), 383–414: Maharashtra information-service RCT; no significant average price gain for the tested service. Does not prove advice-induced herding.
- MoFPI/NABCONS (2022), *Study to Determine Post-Harvest Losses of Agri-Produce in India*: sector-loss context, not evidence of BCCN benefits.
- Perishable double auctions: https://doi.org/10.1016/j.tre.2016.05.009
- Agricultural profit-allocation game: https://link.springer.com/article/10.1007/s11750-024-00692-w
- Collaborative perishable transport cost allocation: https://doi.org/10.1007/s00291-015-0424-9
- Fresh-produce logistics collaboration: https://www.sciencedirect.com/science/article/pii/S0957417424013885
- In-transit perishable exchange patent application: https://patents.google.com/patent/US20210279676A1/en
- Retention sampling and shelf-life modelling patent application: https://patents.google.com/patent/WO2019094085A1/en
- Existing product comparisons to investigate: e-NAM, Agmarknet, Ninjacart, DeHaat, Cropin, AgNext, Coldtivate, Godaam, OneThird, Strella and AgroFresh. Product capability statements require current primary-source verification.

These links are source leads inherited from research, not a fresh patent clearance or literature verification performed for this handoff. Full reports should be retained for citation details and independent review.

## 14. Recommended files to share with your teammate

This Markdown is self-contained for context. For code-level work also provide the current repository (or its verified branch/commit) and, if available, these separate source files:

- `shelfzero-main(2).zip` — updated 280-file archive, snapshot for this handoff.
- `ShelfZero flagship feature the Witness Crate.docx` — Sonnet independent report.
- `shelfzero_flagship_innovation_research.md` — Antigravity independent report.
- `ShelfZero Flagship Innovation Research: Perishability-Aware Cooperative Clearing` — ChatGPT Deep Research report (export/share separately if needed).
- Optional historical context: `ShelfZero_Claude_Code_Handoff.zip` / `CLAUDE_HANDOFF.md` and `ShelfZero ML Integration Strategy.docx`. These predate the updated implementation; latest repository decisions supersede them.

No external raw dataset, secret, credential, report attachment or repository binary is embedded in this Markdown. The prior archive review was not a complete manual line-by-line correctness audit; this handoff incorporates its findings and rechecked key repository reports, rather than asserting a new exhaustive audit. File paths and architectural details may differ in your active checkout. Reconcile explicitly before execution.

## 15. Final project decision

**Selected feature:** ShelfZero Bio-Cooperative Clearing Network (BCCN).

**Core MVP:** capacity-aware joint corridor allocation + funded, voluntary coalition clearing + reliable commitments and actual outcome logging. Witness Crate is a complementary optional research track, not a dependency or unvalidated production claim. The combination retains the strongest insights from all three independent reports while controlling scope and evidence risk.

**Current state:** Existing ShelfZero and R0–R9 research are our baseline. BCCN is the selected proposed feature, not yet implemented. No new implementation or training has been authorized by this handoff. Await the owner’s next instruction.

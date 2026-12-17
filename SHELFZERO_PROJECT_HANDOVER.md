# ShelfZero (`KisanMitra`) — Complete Project Handover & Engineering Bible

**Repository:** `https://github.com/cantcodeAV/shelfzero.git`  
**Verified Snapshot Commit:** `ef850f91fb14ee31e81f596c307d7f52e5ec7960` (`origin/main`)  
**Corridor:** Nashik District (Pimpalgaon Baswant, Lasalgaon, Niphad, Sinnar) -> Pune Gultekdi APMC & Navi Mumbai Vashi APMC  
**Supported Crops:** Tomato, Onion, Potato  
**Languages Supported:** English (`en`), Marathi (`mr`), Hindi (`hi`)

---

> **How to read this document:**  
> - **Part 1 (Sections 1–3)** explains the entire project in **simple, everyday language** so any teammate or friend can understand the problem, workflow, and user experience in 5 minutes.  
> - **Part 2 (Sections 4–12)** gives **every single engineering detail** of the codebase — exact mathematical formulas, all config values, every REST & WebSocket endpoint, every UI route/page/component, every SQLite/PostGIS/Supabase table, the ESP32 hardware node, every ML model's exact metrics & safety limits, and the full local setup guide.

---

# PART 1: Plain-English Overview (For Any Teammate / Friend)

## 1. What Problem Does ShelfZero Solve?

Smallholder farmers in the **Nashik corridor** grow perishable crops like tomatoes, onions, and potatoes, typically in small batches of **5–12 quintals** (500–1,200 kg). Because individual batches are small and storage is scarce or expensive:
1. Farmers guess when produce will spoil and often sell immediately at harvest, even during a local market price crash.
2. Small farmers pay a high minimum truck charter fee (**₹2,000+ per solo trip** instead of sharing a 20q truck for **~₹200/q**).
3. Heatwaves, monsoon humidity, broken cold-room compressors, opened doors, or highway jams can ruin an entire crop batch before it reaches Pune or Mumbai.
4. Conventional cold storage (4°C) actually causes **chilling injury** to tomatoes (< 10°C), while storing tomatoes (which release ethylene gas) next to potatoes causes potatoes to sprout, and onions contaminate nearby produce with strong odor.

**ShelfZero** acts as a **Biological Digital Twin + Decision & Logistics Copilot**:
- It tracks the **live remaining shelf life (freshness in hours)** of every harvest batch using real food-science physics ($Q_{10}$ decay + humidity + chilling + ethylene), real weather (Open-Meteo + NASA POWER solar irradiance), real road distances (OSRM), and real Maharashtra APMC prices (Agmarknet / CEDA).
- It tells the farmer in simple **Marathi, Hindi, or English**: *"Sell today or wait? Store where? Which buyer/mandi pays best after deducting spoilage, storage, transport, and APMC fees?"*
- It **pools multiple small farmers into one shared 20-quintal truck** with crop-safe deck placement and First-Expired-First-Out (FEFO) unloading.
- When a sensor fault or highway jam puts a batch in danger (`RED`), it automatically triggers a **4-Tier Autonomous Rescue Cascade** (nearest reachable mandi -> local hotel/supermarket within 30 km -> pulp/ketchup/dehydration processor -> food bank/cattle feed zero-waste floor) and records every event in a **tamper-evident SHA-256 QR passport**.

---

## 2. End-to-End User Workflow (How Everything Connects)

1. **Farmer Sign-In (Farmer Mode — Default Route `/`):**  
   - Opens on a clean Sign-In / Create Account screen backed by **Supabase Auth + Row-Level Security** (if configured in `backend/.env`) or encrypted local SQLite (`scrypt` + HMAC tokens), plus a **1-click Guest Demo Access** button (`FRM-1001`, Ramesh Patil) and an **Operator / Demo View** toggle at the bottom.
   - Each farmer gets a unique ID (e.g., `FRM-1001`, `FRM-1002`, `FRM-1003`...) and **strict isolation**: Farmer A only sees their own real harvest batches.

2. **Log Harvest via Tap Wizard or Voice (Home `/`):**  
   - **Step 1–4 Tap Wizard:** Pick Crop (`Tomato`, `Onion`, `Potato`) -> Quantity (`Quintals`, `Crates` = 25 kg / 0.25q, or `Bags` = 50 kg / 0.50q; rounded to nearest `0.5q`, min `1q`) -> Quality (`Grade A`, `Grade B`, `Grade C`) + Storage + Target Market.  
   - **Speak to ShelfZero (Whisper Voice Input):** Press the mic button and speak in Marathi, Hindi, or English (e.g., *"माझ्याकडे ६ क्विंटल टोमॅटो आहेत पुणे ला पाठवायचे"* or *"6 quintal tamatar Pune"*). Audio goes to `POST /api/ml/voice/transcribe` (fine-tuned Whisper for Marathi/Hindi or OpenAI Whisper fallback) + `parse_voice_utterance` slot extractor, auto-filling crop, quantity, and target mandi.  
   - **Check a Tomato Photo (`TomatoPhotoCheck`):** Take or upload a close-up photo of one tomato -> `POST /api/ml/vision/assess` (ONNX EfficientNet-B0 `tomato-r3b-v1`) classifies `Unripe` / `Ripe` / `Damaged or Reject` alongside a mandatory manual check-by-hand warning.

3. **Real-Time Freshness Tracking (No Fake Clock):**  
   - By default (`SHELFZERO_SIMULATION_TICK=0`), the backend recalculates real farmer batches every **10 seconds** (and on state fetches) using actual wall-clock elapsed time (`now - harvest_ts`) combined with live Open-Meteo current weather (`temp_c`, `rh_pct`) and real tier cooling offsets.

4. **Check Prices, Buyers & Build Your Own Plan (`Sell / Buy` at `/decisions`):**  
   - Shows live Agmarknet/OGD quotes across Nashik corridor mandis + the **`MarketRiskCard`** (`market-r2-v2` calibrated 80% P10–P90 price range + 7-day **Crash Risk** & **Glut Risk** gauges).  
   - Farmer interactively picks: **Batch -> Crop -> Buyer/Mandi (APMC or Tier 2/3/4 Secondary Buyer) -> Optional Storage Chamber -> Hold Days -> Transport Mode (`Shared ₹200/q`, `Solo ₹316/q`, or `Self`)** and saves the plan (`POST /api/lots/{lot_id}/plan`).

5. **Book Micro-Storage Safely (`Storage` at `/storage`):**  
   - Shows all 5 physical storage chambers across 3 Nashik corridor hubs with real-time temperature, humidity, free capacity, monsoon evaporative cooling warnings (Stull wet-bulb), Solar PCM recharge status (NASA POWER), and **biological compatibility guards** (e.g., never mix tomatoes with potatoes or onions with other crops).

6. **Share a Truck (`Transport` at `/dispatch`):**  
   - Farmer Mode shows pooled truck consolidation vs solo charter savings.  
   - Operator Mode exposes the full **Google OR-Tools CVRPTW** optimizer, interactive lot checkboxes, deck-zone compatibility rules (`TOP_DECK_CRATED`, `BOTTOM_DECK`, `ISOLATED_PARTITION`), and FEFO unloading sequence.

7. **View Earnings Reports & Safe QR Crop Record (`Reports` `/impact` & `Safe Record` `/passport`):**  
   - Shows counterfactual net income gain (**Usual Baseline vs ShelfZero** at `Now`, `+12h`, `+24h`, `+48h`), spoilage saved (kg), and a downloadable/scannable **QR Passport** with an immutable SHA-256 hash chain + a live **"Test Tamper Detection"** dry-run button.

8. **Operator / Command Mode (Full Corridor Control Tower):**  
   - Accessed by switching `Farmer View -> Operator Mode` (top header toggle).  
   - Adds **Corridor Overview (`/`)** with interactive Leaflet radar map (`AgriRadarMap`), **Demo Simulator** footer (`Heat spike`, `Door open`, `6h NH-160 Jam`, `Gas alert`, `Virtual vs ESP32 Live sensor toggle`, `Reset`), 4-Tier **Rescue Cascade Modal**, and **Real Data Intelligence** charts.

---

# PART 2: Complete Line-by-Line Engineering Reference

## 3. Repository Architecture & Directory Map

```text
shelfzero/
├── backend/
│   ├── main.py                      # FastAPI app, REST endpoints, WS /ws/live, real-time loop
│   ├── state.py                     # ShelfZeroStateManager: shared state, real-time decay, crisis/rescue
│   ├── models.py                    # Canonical Pydantic schemas (Lot, Hub, Truck, Decision, Passport...)
│   ├── auth_service.py              # Supabase Auth REST + scrypt/HMAC local token issuance & verification
│   ├── db_store.py                  # SQLite store (farmers + farmer_batches) & Supabase PostgREST sync
│   ├── data_loader.py               # Real data pack loader, OGD API client, CEDA/NASA/OSRM/freight loaders
│   ├── requirements.txt             # Python deps (FastAPI, OR-Tools, Whisper, ONNX, Transformers, etc.)
│   ├── .env                         # Runtime secrets/config (gitignored — NEVER commit)
│   ├── data/
│   │   └── shelfzero.db             # Local SQLite database (gitignored, auto-created)
│   ├── config/
│   │   ├── crops.json               # Biological parameters for tomato, onion, potato
│   │   ├── storage_tiers.json       # 6 storage/transit tier specs & tariffs
│   │   └── seed_corridor.json       # Corridor markets, hubs, chambers, buyers, trucks, seed lots
│   ├── engines/
│   │   ├── decay_engine.py          # Q10 decay, RH penalty, chill, ethylene, VPD loss, bio hazards
│   │   ├── storage_advisor.py       # 6-tier comparison, Stull wet-bulb monsoon check, Solar PCM, FEFO
│   │   ├── decision_engine.py       # CQR quantile net-value optimization, lambda=0.35, 5% tie-breaker
│   │   ├── pooling_planner.py       # Google OR-Tools CVRPTW + heuristic fallback, quintal-km split
│   │   ├── rescue_cascade.py        # 4-tier salvage optimizer + EN/MR/HI alert templates
│   │   ├── traceability.py          # SHA-256 hash-chained ledger, audit_chain, 7 corridor KPIs
│   │   ├── price_forecaster.py      # Chronological Ridge + Split-CQR 7-day price forecaster
│   │   ├── weather_service.py       # Live Open-Meteo API, ERA5 climatology, NASA POWER, Stull, Tetens
│   │   ├── logistics_economics.py   # 15x15 OSRM road matrix, NH-60/160 FASTag tolls, diesel model, APMC fees
│   │   ├── iot_replay.py            # Real Zenodo 15130001 & Mendeley DHT22/CO2 sensor trace replay
│   │   └── ml_inference.py          # R8 bridge: ONNX vision, CQR market outlook, persistence thermal, ASR
│   └── tests/                       # 7 pytest suites (39 tests total)
├── frontend/
│   ├── package.json                 # React 18, Vite 6, Tailwind CSS 3, Leaflet, Recharts, qrcode.react
│   └── src/
│       ├── App.tsx                  # Routes, Role layout shell, Login gate, Global overlays
│       ├── context/ShelfZeroContext.tsx
│       ├── hooks/                   # State, decisions, dispatch, passport, farmer actions
│       ├── services/api.ts          # REST + WebSocket client (with Bearer token attachment)
│       ├── types/shelfzero.ts       # Full TypeScript contracts matching backend/models.py
│       ├── utils/
│       │   ├── audioWavRecorder.ts  # Browser WebAudio -> PCM16 16kHz WAV encoder for Whisper
│       │   ├── farmerTranslations.ts# Complete EN/MR/HI dictionary + Devanagari digit formatter
│       │   └── friendlyNames.ts     # Human-readable crop/stage/place/warning labels
│       ├── pages/                   # 9 pages (Home, Login, FarmerLite, CommandCenter, Decisions, Dispatch, Storage, Verify, Passport)
│       └── components/              # common, dispatch, farmer, judge, layout, map, ml, twin, ui
├── database/
│   ├── schema_postgis.sql           # Production PostgreSQL + PostGIS DDL (5 tables)
│   └── supabase_farmer_auth.sql     # Supabase Auth profiles + owner_uid Row-Level Security (RLS)
├── iot_optional/
│   └── esp32_dht22_node.ino         # Arduino sketch for ESP32 + DHT22 + Reed door switch -> /api/telemetry/ingest
├── ml_research/
│   ├── speech/voice_parser.py       # Deterministic + fuzzy EN/MR/HI agrarian slot extractor
│   ├── biology/                     # R4 survival analysis & Q10 validation scripts (research-only)
│   ├── artifacts/                   # market-r2-v2, tomato-r3b-v1, tomato-r3-v1, thermal-r5-v1, asr-r7-v1 (model.safetensors gitignored)
│   ├── datasets/                    # Dataset manifests & audits (M01, V01, T01)
│   └── experiments/                 # Experiment ledger CSV & selection JSONs
└── docs/
    ├── HANDOFF_2026-12-12.md        # Upstream ML team zero-context handoff (R0–R9)
    └── ml/                          # Audit logs, completion reports (R0–R9), ML_WIRING.md
```

---

## 4. Exact Biological, Storage, Economic & Logistics Formulas

### 4.1 Crop Biological Constants (`backend/config/crops.json`)

| Crop | `t_ref_c` | `q10` | `rh_min`–`rh_max` | `base_rsl_hours` | `chilling_injury_temp_c` | `handling_cost_inr_per_q` | `processing_recovery_ratio` | `reference_price_inr_per_q` | `glut_arrival_threshold_q_day` | Bio Flags |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **tomato** | `12.0` °C | `2.4` | `85`–`95` % | `96.0` h | `10.0` °C | `₹65.0` | `0.52` | `₹3,600` | `1,450` q/d | `crush_sensitive=true`, `ethylene_producer=true` |
| **onion** | `2.0` °C | `1.8` | `65`–`70` % | `360.0` h | `0.0` °C | `₹50.0` | `0.48` | `₹2,400` | `2,800` q/d | `strong_odor=true` |
| **potato** | `7.0` °C | `1.9` | `90`–`95` % | `480.0` h | `4.0` °C | `₹45.0` | `0.55` | `₹1,950` | `1,800` q/d | `ethylene_sensitive=true` |

### 4.2 Biological Decay Engine (`backend/engines/decay_engine.py`)

Every tick or wall-clock sync evaluates:

1. **Thermal $Q_{10}$ Factor:**
   $$F_{\text{temp}} = Q_{10}^{(T - T_{\text{ref}}) / 10}$$

2. **Humidity Penalty Factor (`compute_rh_penalty`):**
   - Within `[rh_min, rh_max]`: $P_{\text{RH}} = 1.0$
   - Outside band: $P_{\text{RH}} = 1.0 + 0.02 \times |\text{RH} - \text{bound}|$ (capped at `3.0`).

3. **Chilling Injury Factor (`chill_factor`):**
   - If $T < \text{chilling\_injury\_temp\_c}$: $\text{chill} = 1.0 + 0.18 \times (T_{\text{chill}} - T)$ (e.g., tomato in 4°C cold room suffers $1 + 0.18 \times 6 = 2.08\times$ chilling injury!).
   - Otherwise: `1.0`.

4. **Ethylene Acceleration Factor (`eth_factor`):**
   - If `ethylene_exposure > 0` and crop is `tomato` or `potato` (`ethylene_producer` or `ethylene_sensitive`):
     $\text{eth} = 1.0 + \min(2.5, \text{ethylene\_exposure})$

5. **Combined Acceleration Factor (`compute_acceleration_factor`):**
   $$AF = \text{clamp}\!\left(F_{\text{temp}} \times P_{\text{RH}} \times \text{chill} \times \text{eth},\; 0.25,\; 15.0\right)$$
   - Also respects `lot.crisis_af_floor` (`max(af, lot.crisis_af_floor)`) during an active unrescued crisis on hardy crops so `RED` alert state persists until rescued.

6. **Remaining Shelf Life (`step_rsl` & `compute_effective_rsl`):**
   $$\text{RSL}_{\text{next}} = \max\!\left(0.0,\; \text{RSL} - AF \times \Delta t_{\text{hours}}\right)$$
   $$\text{RSL}_{\text{effective}} = \frac{\text{RSL}}{\max(AF,\; 0.1)}$$

7. **Spoilage % (`compute_spoilage_pct`):**
   - Let $\text{life\_used} = \text{clamp}(1.0 - \text{RSL} / \text{base\_rsl},\; 0.0,\; 1.0)$.
   - Base exponential curve: $1.0 + 7.5 \times (\text{life\_used})^{1.3}$
   - Expiry cliff (when $\text{RSL} < 6.0\text{ h}$): adds up to $+45.0 \times (6.0 - \text{RSL}) / 6.0$.
   - Total spoilage clamped to `[0.5, 100.0]%` (`100.0%` if $\text{RSL} \le 0$).

8. **Risk Status Classification (`evaluate_risk_status`):**
   - Let $\text{margin} = \text{RSL}_{\text{effective}} - \text{ETA}_{\text{hours}}$.
   - **`RED`**: $\text{RSL} \le 0$, OR $\text{RSL}_{\text{effective}} < \text{ETA}_{\text{hours}}$, OR $\text{margin} < 12.0\text{ h}$.
   - **`AMBER`**: $\text{margin} \le 48.0\text{ h}$, OR `door_open_sec > 120`, OR `sensor_excursion == True`.
   - **`GREEN`**: otherwise.

9. **VPD Transpiration Moisture Shrinkage (`compute_vpd_transpiration_loss_pct`):**
   - Saturation vapour pressure (Tetens): $e_s = 0.6108 \cdot \exp\!\left(\frac{17.27 T}{T + 237.3}\right)$ (kPa)
   - $\text{VPD} = \max(0.0,\; e_s \cdot (1 - \text{RH}/100))$
   - Transpiration coefficients $k_{\text{transp}}$ (g/kg·h·kPa): `tomato=0.068`, `potato=0.032`, `onion=0.018`.

### 4.3 Six-Tier Storage & Cooling Model (`backend/config/storage_tiers.json` + `storage_advisor.py` + `weather_service.py`)

Baseline Nashik diurnal ambient: `24.2°C`, `76.0% RH`.

| Tier ID | Display Name | Cost | Modeled Temp / Delta | Modeled RH | Capacity Note | Special Engineering Rules |
|---|---|---:|---|---|---:|---|
| `ambient` | Ambient Farm Shade / Open Shed | `₹0/q/day` | `0.0°C` offset (`24.2°C`) | `0%` (`76%`) | `200q` seeded | Baseline uncooled reference |
| `zecc` | Zero-Energy Cool Chamber (ZECC) | `₹5/q/day` | `-8.0°C` (`max 14°C`) | `+15%` (`max 94%`) | `50q` seeded | Stull wet-bulb check; monsoon auto-demote above `75% RH` ($\eta = 0.75 \times 0.45$) |
| `evaporative` | Evaporative / Clay-Pot Store | `₹8.5/q/day` | `-10.0°C` (`max 13°C`) | `+12%` (`max 92%`) | `80q` seeded | Fan-Pad $\eta = 0.85$; demoted if ambient RH > `75%` |
| `solar` | Solar Community Cooling Hub | `₹18/q/day` | Fixed `12.0°C` | Fixed `88.0%` | `100q` seeded | Checks **NASA POWER** 30-day solar irradiance (needs `≥ 4.0 kWh/m²/day` for `OPTIMAL_FULL_CHARGE` 30h PCM backup) |
| `cold` | Conventional Cold Storage | `₹36/q/day` | Fixed `4.0°C` | Fixed `90.0%` | `150q` seeded | **Bio-blocked** for tomato (`4°C < 10°C` chilling threshold); CWC FY26–27 `₹557/q/month` minimum note |
| `reefer` | Refrigerated Reefer Van (In-Transit) | `₹32/km` | Fixed `8.0°C` | Fixed `88.0%` | `32q` cap | Also blocks tomato (`8°C < 10°C` chilling threshold!) |

- **Chamber Compatibility Checker (`check_chamber_compatibility`):** Flags ethylene conflict (`tomato` + `potato`), strong odor (`onion` with any other crop), onion high humidity (`RH > 75%`), tomato chilling (`T < 10°C`), `door_open_sec > 120`, `ethylene_ppm >= 1.0`, and **Magnus dew-point condensation risk** (`T - dew_point <= 1.2°C` and `RH >= 92%`).
- **Stull (2011) Wet-Bulb Equation:** Used in `weather_service.py` to compute realistic maximum evaporative cooling depression under humid monsoon skies.

### 4.4 Risk-Adjusted Decision Scoring (`backend/engines/decision_engine.py`)

For every candidate (`SELL_NOW` at each APMC, `STORE_THEN_SELL` for `1..hold_days`, and `PROCESS` at best matching Tier-3 plant):

$$\text{Net}_q = P_q \cdot \left(1 - \frac{s}{100}\right) - C_{\text{storage}} - C_{\text{transport}} - C_{\text{handling}}$$

Evaluated across price quantiles $(P_{10}, P_{50}, P_{90})$:
$$\text{Risk Spread} = \text{Net}_{50} - \text{Net}_{10}$$
$$\text{Option Score} = \text{Net}_{50} - \lambda \cdot \text{Risk Spread} \quad (\text{default } \lambda = 0.35)$$

- **Hard Biological Block:** Any option with $\text{RSL}_{\text{end}} \le 0.0\text{ h}$ is marked `blocked = true` and excluded from winning recommendations.
- **5% Risk Tie-Breaker Guardrail:** If `top2` score is within **5%** of `top1`, pick whichever has smaller `(risk_spread_inr_q, spoilage_pct)`.
- **D07 Abstain Guard:** If every candidate option is blocked, returns `action = "ABSTAIN"`, `target_market = "NONE"` so the rescue cascade takes over instead of recommending rotten produce.
- **What-If Time Scrubber (`Now`, `+12h`, `+24h`, `+48h`):** Compares unpooled ambient (`₹316/q` transport + ambient $Q_{10}$ decay) against ShelfZero (`₹200/q` pooled freight + recommended tier storage).

### 4.5 OR-Tools CVRPTW Pooled Dispatch (`backend/engines/pooling_planner.py`)

- **Constants:** `TRUCK_CAPACITY_Q = 20.0`, `SOLO_CHARTER_MIN_INR = ₹2,000` (`max(2000, qty * 210)`), `POOLED_TRUCK_TRIP_INR = ₹3,800`.
- **Open-Start Pickup-to-APMC CVRPTW (`_solve_cvrptw_ortools`):**
  - Groups `READY_FOR_DISPATCH` lots by `destination_id`.
  - Distance matrix uses Haversine × `1.25` tortuosity factor; travel time assumes `42 km/h + 15 min` loading per stop; time windows bounded by `min(effective_rsl, 72h)` in minutes (`800 ms` GLS search limit). Fixed vehicle cost `3800` encourages consolidation.
  - Falls back cleanly to `_solve_heuristic_fallback` (FEFO ascending RSL + First-Fit Decreasing load) if OR-Tools finds no solution or isn't loaded.
- **Deck Placement & Compatibility:**
  - `tomato` (`crush_sensitive`) -> `TOP_DECK_CRATED`
  - `onion` (`strong_odor`) -> `ISOLATED_PARTITION`
  - `potato` -> `BOTTOM_DECK`
  - Enforces ventilated air-baffle check when `tomato` and `potato` share a truck.
- **Cost Fair-Split:**
  - Single-lot route pays solo charter; intra-district `< 140 km` scales `max(2200, 3800 * dist / 185)`; full corridor `>= 140 km` costs `₹3,800`.
  - Split strictly proportional to **quintal-km** ($q_i \times \text{dist}_i$), with the final lot absorbing any ₹0.01 rounding delta so shares sum identically to `pooled_trip_cost`.
  - Unloading sequence (`fefo_unload_order`): strictly ascending `rsl_hours`.

### 4.6 Road Routing, Tolls & APMC Tariffs (`backend/engines/logistics_economics.py`)

- **OSRM `15x15` Precomputed Corridor Road Matrix (`lookup_osrm_leg`):** Exact distances & travel times between `apmc_nashik`, `apmc_lasalgaon`, `apmc_pimpalgaon`, `apmc_sinnar`, `apmc_yeola`, `fpo_sahyadri`, `wh_ambad_mahamarkfed`, `wh_manmad_mahamarkfed`, `apmc_narayangaon`, `apmc_manchar`, `apmc_chakan`, `apmc_pune_gultekdi`, `apmc_moshi`, `wh_kalamboli_mahamarkfed`, `apmc_vashi`.
- **Diesel-Indexed Freight Cost (`Dec 2026`):** `₹98.98/L` Nashik diesel override, `58%` fuel cost share, `2.0x` round-trip factor + FASTag tolls (`NH-60` Pune `₹400` LCV / `₹835` 2-axle; `NH-160` Mumbai avg `₹362.5` LCV / `₹735` 2-axle).
- **APMC Statutory Seller Deductions vs Processors:**
  - In-yard APMC: `4%` commission/adat (onion) or `6%` (tomato & vegetables) + Tolai & Hamali (`₹2.50 + ₹2.75` per q).
  - Off-yard Tier-3 Processors: `0%` commission/Tolai/Hamali (deregulated direct contract).

### 4.7 4-Tier Autonomous Rescue Cascade (`backend/engines/rescue_cascade.py`)

Triggered when a lot flips `RED` (manual fault simulation, IoT excursion, or decay threshold):
- **Counterfactual Doomed Baseline:** Unmanaged ETA × `1.4`, minimum `85%` spoilage loss, minus `₹900` wasted haulage.
- **Tier 1 — Dynamic Mandi Reroute (`RESCUE_REROUTE`):** Scans alternative APMCs using OSRM road ETA vs `effective_rsl_hours`; picks max salvage (`transport = max(650, road_km * 12)`).
- **Tier 2 — Hyperlocal Flash Liquidation (`RESCUE_LIQUIDATION`):** Hotels, supermarkets, and hostel/canteen collectives strictly within `<= 30 km` air radius (`34 km/h`, `transport = max(250, road_km * 14)`, `spoil_pct` capped at `15%` if reachable).
- **Tier 3 — Secondary Processing Pivot (`RESCUE_PROCESSING`):** Pulp/ketchup/dehydration/starch mills (`96%` intake acceptance for cosmetically soft produce, `38 km/h`, `transport = max(350, road_km * 12)`).
- **Tier 4 — Zero-Waste Floor (`RESCUE_DONATION`):** Food bank or cattle-feed cooperative (`₹0` transport, ensures zero landfill waste).
- Generates simultaneous **English, Marathi, and Hindi** WhatsApp-style alert messages (`build_multilingual_whatsapp_alert`) where replying `'1'` approves the highest-ranked feasible tier.

### 4.8 Cryptographic Traceability Ledger & 7 KPIs (`backend/engines/traceability.py`)

- **Hash Chain Formula:** `payload_hash = "sha256:" + sha256(prev_hash + lot_id + stage + ts + details)` starting from `GENESIS_HASH = "0000000000000000"`.
- **Dry-Run Tamper Simulation (`audit_chain(..., simulate_tamper=True)`):** Clones the chain in memory and appends ` [UNAUTHORIZED_GRADE_EDIT]` to block #1 (or #0) so users/judges can inspect broken hash linkage live without corrupting actual state.
- **7 Corridor KPIs (`compute_counterfactual_and_kpis`):**
  1. `spoilage_rate_pct` (quantity-weighted average spoilage %)
  2. `net_realization_inr_per_q` (total ShelfZero net ₹ / total quintals)
  3. `loss_avoided_inr` & `loss_avoided_kg`
  4. `transport_cost_per_q` (pooled cost/q when applied, else `₹315.79/q`)
  5. `vehicle_fill_rate_pct`
  6. `on_time_within_rsl_pct`
  7. `alert_to_action_sec` (measured wall-clock seconds between crisis injection and rescue approval)

---

## 5. Seeded Corridor Assets (`backend/config/seed_corridor.json`)

- **4 APMC Markets:** `APMC-NSK` (Nashik, 18 km, 1.2h), `APMC-LSG` (Lasalgaon, 42 km, 1.8h), `APMC-PUNE` (Pune Gultekdi, 185 km, 5.2h), `APMC-MUM` (Mumbai Vashi, 168 km, 6.5h).
- **3 Storage Hubs / 5 Chambers:**
  - `HUB-PMP-01` (Pimpalgaon Baswant): `CHM-PMP-EVAP1` (`evaporative`, 80q), `CHM-PMP-ZECC1` (`zecc`, 50q)
  - `HUB-LSG-02` (Lasalgaon): `CHM-LSG-SOL1` (`solar`, 100q), `CHM-LSG-AMB1` (`ambient`, 200q)
  - `HUB-SNR-03` (Sinnar): `CHM-SNR-COLD1` (`cold`, 150q)
- **11 Secondary Buyers (Tiers 2–4):**
  - Tier 2 (5): `BUY-T2-01` Igatpuri Hospitality & Hotel Collective (`25q`), `BUY-T2-02` Ghoti FreshMart & Hostel Mess Syndicate (`35q`), `BUY-T2-03` Nashik Metro Supermarket & Mess Network (`60q`), `BUY-T2-04` Niphad-Lasalgaon Hotel & Canteen Association (`40q`), `BUY-T2-05` Chakan Industrial Canteen & Mess Cluster (`50q`)
  - Tier 3 (4): `BUY-T3-01` Sahyadri Tomato Pulp & Ketchup Plant Mohadi (`120q`), `BUY-T3-02` Igatpuri Agro-Paste & Puree Processing Unit (`90q`), `BUY-T3-03` Lasalgaon Onion Dehydration & Flakes Plant (`200q`), `BUY-T3-04` Sinnar Potato Flakes & Starch Mill (`180q`)
  - Tier 4 (2): `BUY-T4-01` Nashik District Food Bank & Community Kitchen (`100q`), `BUY-T4-02` Sinnar Dairy & Cattle-Feed Cooperative (`250q`)
- **3 Active Seeded Trucks:** `TRK-01` Evaporative LCV (`12q`, `14.2°C`), `TRK-02` Reefer Van (`16q`, `12.0°C`), `TRK-POOL-01` Shared Tata 407 (`20q`, `15.0°C`).
- **12 Canonical Seeded Corridor Lots:** `LOT-NSK-104` (Ramesh Patil, 6q Tomato, `IN_TRANSIT` — primary crisis demo lot), `LOT-NSK-101`, `LOT-NSK-102`, `LOT-NSK-201` (Ashok Bhosale 6q Tomato `READY_FOR_DISPATCH`), `LOT-NSK-202` (Meera Kulkarni 8q Potato), `LOT-NSK-203` (Kiran Sonawane 5q Onion), `LOT-NSK-105`..`LOT-NSK-110`.
- **2 Seeded Demo Farmers (`db_store.py`):**
  - `FRM-1001`: Ramesh Patil (`ramesh@shelfzero.in` / `farmer123`, Pimpalgaon)
  - `FRM-1002`: Sunita Deshmukh (`sunita@shelfzero.in` / `farmer123`, Lasalgaon)

---

## 6. Complete Backend API Reference (`backend/main.py`)

### Authentication & Farmer Isolation (`auth_service.py` + `db_store.py`)
- `GET /api/auth/config` — Returns active auth provider (`supabase` if `SUPABASE_URL` + `SUPABASE_ANON_KEY` are set, else `local_sqlite`) and `demo_accounts_enabled`.
- `POST /api/auth/register` — Registers farmer in Supabase Auth (`farmer_profiles`) or SQLite (`scrypt` hash $N=16384, r=8, p=1$); issues HMAC-SHA256 Bearer token (7-day TTL).
- `POST /api/auth/login` — Authenticates farmer, mirrors profile in SQLite, hydrates private batches from Supabase PostgREST `farmer_batches`.
- `POST /api/auth/guest` — Issues scoped direct-access token for `FRM-1001` (`local_guest`).
- `GET /api/auth/me` — Validates Bearer token and hydrates user batches.
- `GET /api/farmers` | `POST /api/farmers` — List/register local farmer profiles.

### Core Digital Twin, Decisions, Storage & Dispatch
- `GET /api/health` — Backend health, lot count, `virtual_mode`, `sim_time`.
- `GET /api/state` — Full `StateSnapshot` (scoped via Bearer token to `owner.farmer_id` if Farmer Mode so farmers never see another farmer's private batches).
- `GET /api/lots` | `POST /api/lots` — List or log a harvest lot (`is_real_batch=True` persisted to SQLite + Supabase `farmer_batches` + emits WhatsApp confirmation + `HARVEST_LOGGED` hash block).
- `POST /api/lots/{lot_id}/plan` — Saves interactive Farmer `Sell / Buy` selections (buyer, optional storage chamber, transport mode `shared`/`solo`/`self`), computes net income, triggers pooling if `shared`, logs `PLAN_CONFIRMED`.
- `GET /api/lots/{lot_id}/options` & `GET /api/decisions/{lot_id}` — Runs `evaluate_lot_decisions` (`hold_days`, `lambda_risk=0.35`).
- `POST /api/lots/preset-smallholders` — Spawns 3 dispatch-ready Nashik smallholder lots (`6q + 8q + 5q = 19q`) for pooling demos.
- `POST /api/storage/book` — Reserves chamber capacity (`qty <= capacity - occupied`), attaches storage cooling conditions, updates FEFO chamber diagnostics.
- `GET /api/forecast/availability` & `GET /api/analytics/forecast` — 7-day Ridge+CQR price & state arrival forecast across Tomato, Onion, Potato.
- `GET /api/analytics/ledger?horizon_hours=0|12|24|48` — Corridor KPIs and per-lot baseline vs ShelfZero projections.
- `POST /api/dispatch/pool` — Runs OR-Tools CVRPTW pooled truck planner (`lot_ids`, `apply`).

### Crisis, Rescue, IoT, Traceability & WebSocket
- `POST /api/crisis/inject` — Triggers `compressor_fail`, `door_open`, `highway_jam`, or `ethylene_alert`; records real Mendeley/Zenodo replay waveform if available; emits `CRISIS_DETECTED` block and multilingual alert.
- `GET /api/rescue/{lot_id}/plan` — Returns ranked 4-tier `RescueOption` list.
- `POST /api/rescue/approve` & `POST /api/rescue/{lot_id}/approve` — Applies chosen rescue tier, reroutes truck waypoints, clears chamber faults, records real `alert_to_action_sec`, appends rescue hash block.
- `POST /api/crisis/reset` — Cleanly resets simulation state.
- `POST /api/iot/telemetry` & `POST /api/telemetry/ingest` — Live sensor ingestion (virtual or ESP32 hardware).
- `POST /api/telemetry/fault` & `POST /api/iot/mode` — Direct fault trigger or `Virtual Sim <-> ESP32 Live` switch.
- `GET /api/passport/{lot_id}` — Full hash-chained passport + `shelfzero://verify/{lot_id}?hash=...` QR payload.
- `GET /api/passport/{lot_id}/audit?simulate_tamper=false|true` — Block-by-block SHA-256 verification audit.
- `WS /ws/live?token=...` — Live WebSocket push (`10s` real-time decay sync or `2s` fast-forward tick when `SHELFZERO_SIMULATION_TICK=1`; supports `ping` and `tick` frames; rejects bad tokens with WS code `4401`).

### Real Data & ML Inference Endpoints
- `GET /api/data/provenance` & `GET /api/config/domain` — Audited real-data sources & Maharashtra Dec 2026 tariffs/freight configs.
- `GET /api/weather/corridor`, `GET /api/mandi/intelligence`, `GET /api/iot/waveforms`, `GET /api/geo/infrastructure`, `GET /api/logistics/routes` — Corridor weather/solar, OGD+CEDA mandi quotes, Zenodo/Mendeley waveform traces, PostGIS infrastructure geo, and OSRM route economics.
- `POST /api/real-data/refresh` — Pulls fresh `data.gov.in` OGD APMC quotes if configured.
- `GET /api/ml/status` — Status & honest evaluation flags for all R2–R7 ML subsystems.
- `GET /api/ml/thermal/predict` — Cold-room forecast (honestly runs persistence per DL-027).
- `GET /api/ml/market/outlook` — Serves `market-r2-v2` calibrated 80% price intervals + crash/glut probabilities.
- `POST /api/ml/voice/parse` — Runs `ml_research/speech/voice_parser.py` on text.
- `POST /api/ml/voice/transcribe` — Decodes WAV (or ffmpeg fallback), filters silence/hallucinations (`no_speech < 0.65`, `compression_ratio < 2.2`), runs fine-tuned `asr-r7-v1` for `mr`/`hi` or `openai-whisper` fallback, and returns transcript + parsed slots.
- `POST /api/ml/vision/assess` — Runs ONNX `tomato-r3b-v1` on base64 image with EXIF orientation fix (`ImageOps.exif_transpose`), returning class probabilities (`unripe`, `ripe`, `reject`) and `rotten_detection_usable: false`.

---

## 7. Promoted ML Models & Honest Safety Rules (`R0–R9`)

Exact status verified across `ml_inference.py`, `docs/ml/ML_WIRING.md`, and `docs/HANDOFF_2026-12-12.md`:

| Workstream | Artifact Tag | Performance Summary | Production Role & Mandatory Guardrails |
|---|---|---|---|
| **R7 Speech ASR** | `asr-r7-v1` (Whisper-small fine-tuned on IndicVoices) | Test WER on 544 unseen speakers: **17.0% HI / 18.7% MR** (vs **109.1%** zero-shot Whisper-small) | Used in `POST /api/ml/voice/transcribe` for `mr`/`hi` when local gitignored `model.safetensors` (~0.9 GB) is present; falls back to `openai-whisper` for `en` or missing weights. |
| **R7 Voice NLU** | `voice_parser.py` | Deterministic + `difflib` fuzzy matching across EN/MR/HI | Converts spoken `गोणी/बोरी` (0.5q), `क्रेट/पेटी` (0.25q), `टेंपो` (12q), `ट्रॉली` (40q), kg (0.01q), Devanagari numbers, crops, and Nashik/Pune/Mumbai mandis. |
| **R3b Vision** | `tomato-r3b-v1` (EfficientNet-B0 ONNX) | Macro-F1 **0.916** on V02 phone photos (`tomato-r3-v1` fallback: 0.796 V01 lab); out-of-source reject recall **13/212** (r3 was 210/212 rotten->ripe) | `rotten_detection_usable: false`. Shown only as advisory ripeness helper with mandatory *"check by hand for soft spots/mould/smell"* caution in EN/MR/HI. |
| **R2 Market Risk** | `market-r2-v2` (LightGBM/XGBoost + Static Split-CQR) | 73 MH series; **81% test coverage** for 80% CQR intervals; **Crash PR-AUC 0.67** (vs 0.51 base); **Glut PR-AUC 0.46** (vs 0.26 base) | `point_forecast_promoted: false` (+2.2% < 5% bar). UI (`MarketRiskCard`) displays **P10–P90 price range** + **Crash/Glut risk pills**, NOT point predictions. Offline snapshot ends **30 Oct 2025**. |
| **R4 Biology** | Research only (`ml_research/biology/`) | `B03` MAE 0.47d vs 1.56d (`T02` single dataset) | `LEARNED_SURVIVAL_BLOCKED`. App uses exact $Q_{10}$ physics (`decay_engine.py`). |
| **R5 Thermal** | `thermal-r5-v1` | Persistence beat RC/Ridge/LightGBM on `T01` (and RC gave wrong door-open cooling sign; **DL-027**) | `promoted_model: "persistence"`. Door-open safety handled by rule thresholds (`>120s`). |
| **R6 Chronos-2** | Not promoted | Zero-shot MAE `240.80` vs R2 LightGBM `230.09` | Excluded from runtime. |

---

## 8. Database Schemas (`database/` & `db_store.py`)

1. **Local SQLite (`backend/data/shelfzero.db`, auto-created):**
   - `farmers(farmer_id PK, farmer_name, village, email UNIQUE, password_hash, supabase_uid, created_at)`
   - `farmer_batches(lot_id PK, farmer_id, harvest_ts, payload_json)`
2. **Supabase Cloud Auth + RLS (`database/supabase_farmer_auth.sql`):**
   - `public.farmer_profiles(id UUID FK auth.users, farmer_id UNIQUE DEFAULT 'FRM-'||nextval, farmer_name, email, village, created_at)`
   - `public.farmer_batches(lot_id PK, owner_uid UUID FK auth.users, farmer_id, harvest_ts, payload_json JSONB, updated_at)`
   - **Strict RLS Policies:** `auth.uid() = id` on `farmer_profiles` and `auth.uid() = owner_uid` on all `SELECT / INSERT / UPDATE / DELETE` on `farmer_batches`.
3. **Production PostgreSQL + PostGIS DDL (`database/schema_postgis.sql`):**
   - 5 spatial/transactional tables: `nodes` (`GEOGRAPHY(Point, 4326)` + GIST index), `lots`, `telemetry_events`, `traceability_blocks`, `dispatch_manifests`.

---

## 9. Frontend Routes, Pages & Components (`frontend/src/`)

| Route | Page Component | Mode Behavior & Core Capabilities |
|---|---|---|
| `/` | `FarmerHomePage` (Farmer Mode) / `CommandCenter` (Operator Mode) | **Farmer:** Welcome banner, Quick Actions, 4-step Tap Log Wizard, Voice Mic (`audioWavRecorder` -> Whisper), `TomatoPhotoCheck`, Real-Time `My Harvest Batches` table, AI Farmer Assistant messages card.<br>**Operator:** Urgent alert banner, `AgriRadarMap` (Leaflet), Active Crop Batches list. |
| `/farmer` | `FarmerLitePage` (Operator) / redirects `/` (Farmer) | Operator-side Kisan Lite simulator + `TomatoPhotoCheck` + vernacular WhatsApp bot panel. |
| `/decisions` | `DecisionsPage` (`FarmerSellBuyView` in Farmer Mode) | **Farmer:** Live Mandi Quotes, `MarketRiskCard` (P10–P90 + Crash/Glut risk), interactive Buyer/Mandi picker, Optional Storage Room selector, Hold Days, Shared/Solo/Self Transport selector -> Save Plan.<br>**Operator:** `RealDataIntelligencePanel` (`mode="market"`) + `DispatchPage` + Tier 2–4 Buyer table. |
| `/storage` | `StoragePage` | Unified corridor chambers view (capacity, temp/RH, monsoon Stull alerts, NASA POWER Solar status), Reserve Storage Slot action, 6-Tier Economics Comparison table, bio-compatibility warnings, Cold Chain Gap Heatmap. |
| `/dispatch` | `DispatchPage` | Sell vs Hold vs Process advisor + OR-Tools CVRPTW pooled truck visualizer, route selector, cargo deck-zone manifest, FEFO unloading plan, `1-Click Preset Smallholders`. |
| `/impact` | `VerifyPage` | `Now` / `+12h` / `+24h` / `+48h` horizon selector, 7-KPI strip, Recharts `Usual Baseline vs ShelfZero` earnings & spoilage bar charts, lot-by-lot Counterfactual Ledger. |
| `/verify` | Redirects to `/impact` | Backwards-compatible alias route. |
| `/passport` & `/passport/:lotId` | `QrPassportPage` | Printable QR Passport (`qrcode.react`), SHA-256 chain explorer, **Verify Integrity** & **Simulate Tamper** (`[UNAUTHORIZED_GRADE_EDIT]`) dry-run audit buttons. |
| *(Gate Overlay)* | `FarmerLoginPage` | Shown in Farmer Mode when unauthenticated (`Sign In`, `Create Account`, `Demo Quick Sign-In` when local, `Operator / Demo View` switch, EN/MR/HI selector). |

Shared global bars/modals in `App.tsx`: `FarmerSidebar` / `RoleSidebar`, `GlobalLanguageTranslator` (EN/MR/HI UI switch), `LotDigitalTwinDrawer`, `RescueCascadeModal`, `CrisisSimulatorBar` (Operator), `DemoFooterBar` (Farmer), `AssumptionsModal`.

---

## 10. Optional IoT Hardware Node (`iot_optional/esp32_dht22_node.ino`)

- Hardware: **ESP32 + DHT22 (`GPIO 4`) + Magnetic Reed Door Switch (`GPIO 15`, `INPUT_PULLUP`, `HIGH = Door Open`)**.
- Polls every **3 seconds**, measures cumulative `doorOpenSec`, and `POST`s `{"node_id":"TRK-01","temp_c":...,"rh_pct":...,"door_open_sec":...}` directly to `/api/telemetry/ingest`.
- Works live in the UI when toggling `Mode: Virtual Sim -> Mode: ESP32 Live` (`POST /api/iot/mode`).

---

## 11. Step-by-Step Setup & Commands (New Machine)

### Prerequisites
- Python **3.10+** (verified working with `.venv` on Python 3.10–3.12), Node.js **18+**, `npm` (or `npm.cmd` on Windows PowerShell).
- *Optional (for English/webm audio transcoding & fine-tuned Marathi/Hindi ASR weights):* `ffmpeg` (auto-bundled via `imageio-ffmpeg` in Python) and the ~0.9 GB `ml_research/artifacts/speech/asr-r7-v1/model.safetensors` weight file (copy manually or set `SHELFZERO_ASR_DIR`; see [ML_WIRING.md](file:///c:/Users/Nishit%20Rathod/.gemini/antigravity-ide/scratch/pict%20hackthon/shelfzero/docs/ml/ML_WIRING.md)).

### 1) Backend Setup & Start
```powershell
cd shelfzero\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```
Create `shelfzero\backend\.env` if using Supabase (never commit `.env`):
```env
SUPABASE_URL=https://<your-project>.supabase.co
SUPABASE_ANON_KEY=<your-publishable-or-anon-key>
# Optional:
# SHELFZERO_SIMULATION_TICK=0
# SHELFZERO_ASR_DIR=C:\path\to\asr-r7-v1
# SHELFZERO_WHISPER_MODEL=base
```
Run backend on `http://127.0.0.1:8000`:
```powershell
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

### 2) Frontend Setup & Start
```powershell
cd shelfzero\frontend
npm install
```
*(Optional `frontend/.env` with `VITE_SUPABASE_URL` & `VITE_SUPABASE_PUBLISHABLE_KEY` if needed on the client.)*
Run frontend on `http://127.0.0.1:5173`:
```powershell
npm run dev -- --host 127.0.0.1 --port 5173
```

### 3) Verification Commands (Observed Passing on `ef850f9`)
```powershell
# Backend test suite (39 tests across 7 files)
cd shelfzero\backend
.\.venv\Scripts\python.exe -m pytest tests -q

# Frontend TypeScript & Vite production bundle
cd ..\frontend
npx tsc --noEmit
npm run build
```

---

## 12. Known Caveats & Next Steps If Continuing Development

1. **Gitignored Weights (`asr-r7-v1/model.safetensors`):** Not stored in GitHub because of size (~0.9 GB); transfer via Drive/USB/HF to unlock 17%–18.7% WER Marathi/Hindi ASR on a fresh laptop, otherwise stock `openai-whisper` runs automatically.
2. **Tomato Vision Scope Guard:** `tomato-r3b-v1` is strictly a **ripeness cue + hand-check reminder** (`rotten_detection_usable: false`); do not use it as automated reject grading without human inspection.
3. **Offline Market Outlook Date:** `market-r2-v2/outlook_latest.json` ends **30 Oct 2025**; re-run `ml_research/market/r2_score_latest.py --copy` after updating panel data to refresh dates.
4. **Live Market Feed:** Live mandi UI quotes and Open-Meteo current readings work out of the box using bundled snapshots + Open-Meteo HTTP calls (with 15-min cache) and `POST /api/real-data/refresh` for OGD.
5. **Security Reminder:** Never commit `backend/.env` or `backend/data/.auth_secret.json` or `backend/data/shelfzero.db` to Git.

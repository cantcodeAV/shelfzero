# ShelfZero — Biological Digital Twin & Autonomous Agri-Salvage Platform

**Problem Statement:** `AG-06` — Agricultural Supply Chain, Storage & Waste Reduction  
**Pilot Corridor:** Nashik District → Pune Gultekdi & Mumbai Vashi APMC Markets  
**Pilot Crops:** Tomato (`Q10=2.4`), Onion (`Q10=1.8`), Potato (`Q10=1.9`)  
**Continuous Decision Loop:** `Sense → Predict → Decide → Coordinate → Verify`

---

## Core Architecture & Features

1. **Biological Digital Twin ($Q_{10}$ Decay Clock):** Real-time remaining shelf-life tracking (`AF = Q10^((T - T_ref)/10) * (1 + RH_Penalty)`) across active harvest, storage, and transit lots with `GREEN / AMBER / RED` triage.
2. **6-Tier Storage Advisor & Risk-Adjusted Scorer:** Simulates Ambient, ZECC, Evaporative Cooling, Solar Hub, Conventional Cold Storage, and Reefer tiers alongside 7-day Agmarknet arrival/quantile price forecasts (`λ = 0.35`, hard-blocking `RSL_end <= 0`).
3. **Google OR-Tools CVRPTW Pooled Dispatch:** Consolidates fragmented smallholder batches (`6q + 8q + 5q`) into shared trucks (~37% freight reduction: `₹316/q → ₹200/q`), enforcing crush/ethylene/odor cargo zoning, FEFO unload order, and exact `quintal × km` cost splitting.
4. **4-Tier Autonomous Rescue Cascade & Crisis Simulator:** 1-click fault triggers (`Compressor +12°C`, `Door Left Open`, `6h Highway Jam`, `Ethylene Breach`) execute targeted re-planning across Tier 1 (Dynamic Mandi Reroute), Tier 2 (<30 km Hyperlocal Flash Liquidation), Tier 3 (Secondary Processing Pivot), and Tier 4 (Zero-Waste Food Bank / Feed Floor).
5. **SHA-256 Hash-Chained QR Passport & 7-KPI Counterfactual Ledger:** Scannable QR provenance timeline with live 1-byte tamper-detection audit, `Now / +12h / +24h / +48h` What-If Time Scrubber, Nashik Surplus vs. Cold-Chain Gap Heat Map, and vernacular Marathi/Hindi Farmer Lite PWA + WhatsApp Bot simulator.
6. **Production PostGIS DDL & Optional ESP32 Firmware:** Included in `database/schema_postgis.sql` and `iot_optional/esp32_dht22_node.ino`.

---

## Quick Start (Zero External API Keys Required)

### 1. Backend (FastAPI + OR-Tools + WebSockets)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest tests -v
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend (React 18 + Vite + Tailwind + Leaflet + Recharts)
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Open **`http://127.0.0.1:5173`** (boots directly into the live Agri-Radar Command Center with zero login wall).

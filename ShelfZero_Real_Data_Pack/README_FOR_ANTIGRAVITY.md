# ShelfZero v2.0 — Verified Real-Data Pack (`ZERO FAKE DATA`)

> **READ THIS FIRST (For Human Developers & Antigravity AI Agents):**
> This archive is the **100% Real-Data Pack** for **ShelfZero v2.0** (AG-06: *Agricultural Supply Chain, Storage & Waste Reduction*, Nashik → Pune & Mumbai corridor, crops: **Tomato, Onion, Potato**).
>
> **Strict Rule:** Every file in this pack comes from an authentic government API, satellite reanalysis, open routing/mapping network, peer-reviewed agricultural handbook/study, or open academic IoT sensor repository. **All synthetic CSVs, synthetic farmer profiles, and synthetic-trained ML models from the legacy SIC2 repo were intentionally excluded.**

---

## 1. Directory Map & Exact File Contents

### `01_mandi_prices_and_arrivals/`
* **`ceda_observed/`** *(Pre-fetched live via Ashoka University CEDA-AMD API — NO key needed to use these!)*
  * `ceda_onion_maharashtra_state_2019_2025.csv` — **`2,444` days** (`2019-01-01` to `2025-10-30`, `2,416` price obs + `2,379` arrival tonnage obs)
  * `ceda_tomato_maharashtra_state_2019_2025.csv` — **`2,478` days** (`2019-01-01` to `2025-10-30`, `2,467` price obs + `2,400` arrival tonnage obs)
  * `ceda_potato_maharashtra_state_2019_2025.csv` — **`2,467` days** (`2019-01-01` to `2025-10-30`, `2,456` price obs + `2,388` arrival tonnage obs)
  * `ceda_commodities_catalog.json` (`40 KB`) & `ceda_geographies_catalog.json` (`112 KB`) + `_ceda_v2_coverage_report.json` + companion `*_provenance.json`.
  * *Note:* CEDA district-filtered endpoints timed out server-side during bulk pulls; state-level (`state_id=27`) queries succeeded cleanly. Use these 2019–2025 daily prices + `arrival_quantity_tonnes` to train LightGBM + Split Conformalized Quantile Regression (CQR), paired with live market spreads from `live_keyless_fallback/` and `data_gov_in_snapshots/`.
* **`live_keyless_fallback/`** *(Fetched live Dec 10, 2026, no API key required)*
  * `mandi_api_mh_onion.json`, `mandi_api_mh_tomato.json`, `mandi_api_mh_potato.json` — `200` recent Maharashtra market-level records each (through `2026-12-09`) from `https://mandi-api.onrender.com/v1/prices`.
* **`data_gov_in_snapshots/`** *(Verified `data.gov.in` resource `9ef84268-d588-465a-a308-a864a43d0070` snapshot, `2026-09-03`)*
  * `maharashtra_live_all_2026-09-03.json` (`736` MH records), `pan_india_live_all_2026-09-03.json` (`10,000` pan-India records), plus commodity slices including **`potato_maharashtra_2026-09-03.json`** (`21` records) & **`national_potato_arbitrage_2026-09-03.json`** (`376` records), Onion, and Tomato.
* **`bulk_historical_india_mandi_arrivals/`** *(GitHub `ashushaw04/APMC_Argo_Challenge`)*
  * `apmc_argo_Cleaned_APMC_monthly.csv` (`20,321` rows of real Maharashtra APMC `arrivals_in_qtl`, `min_price`, `max_price`, `modal_price`), `apmc_argo_Monthly_data_cmo.csv`, `apmc_argo_CMO_MSP_Mandi.csv`, `apmc_argo_DeseasonalisedData.csv`, `apmc_argo_Flagged Fluctuations.csv`.

### `02_weather_and_solar/`
* **`open_meteo_era5_and_forecast/`** *(Fetched Dec 10, 2026, keyless)*
  * `*_era5_2024_2026.json` (`6` corridor hubs: `nashik_city`, `lasalgaon`, `pimpalgaon_baswant`, `junnar_narayangaon`, `pune_gultekdi`, `navi_mumbai_vashi`): `1,069` daily + `25,656` hourly records each (`2024-01-01` to `2026-12-04`) pinned to **`models=era5`**. Includes `temperature_2m`, `relative_humidity_2m`, `dew_point_2m`, `vapour_pressure_deficit`, `precipitation`, `shortwave_radiation`.
  * `*_forecast_live.json`: `7` past days + `7` forecast days (`14` daily + hourly) bridging ERA5's ~5-day lag.
* **`nasa_power_solar_irradiance/`** *(Fetched Dec 10, 2026, keyless)*
  * `*_nasa_power_daily_2024_2026.json` (`1,069` days each for all `6` hubs): `T2M`, `RH2M`, `ALLSKY_SFC_SW_DWN` (solar irradiance for Tier 4 Solar Cold Room charging), `PRECTOTCORR`.
* **`sic2_divisional_era5_archive/`** — `monsoon_rainfall_anomalies_2024_2026.json`, `nashik_2026.json`, `pune_2026.json`.

### `03_iot_cold_room_and_transit_waveforms/` *(Real Physical Sensor Logs for Fault Replay)*
* **`zenodo_15130001_cold_room/`** *(Henrichs et al., IEEE ACSOS-C 2025, CC BY 4.0)*
  * `Preprocessed.zip` (`SENSOR01_preprocessed.csv`..`SENSOR09_preprocessed.csv`, 5-second cold-room DHT22 logs), `overview.csv`, `experiment_actions.csv` (`Door opened` / `Door closed`), `temphum_logger.ino`. Replay for **Door Left Open Breach**.
* **`mendeley_iot_datasets/`**
  * `jedermann_50t_coldroom_dewpoint/TTH_ColdRoom_June19.zip` (DOI `10.17632/h4sghvyjyt.2`, CC BY 4.0): 50-ton commercial cold room Sensirion STS35/SHT45 air vs. fruit surface & **dew-point condensation** logs.
  * `fruit_tomato_temp_rh_co2/Dataset.csv` (DOI `10.17632/czz68d9fwj.1`, CC BY 4.0): `10,995` rows of `Fruit, Temp, Humid (%), Light (Fux), CO2 (pmm), Class` (Good/Bad).
  * `dht22_heat_spikes/data_3hrs.csv` (DOI `10.17632/pdsjz2wjw7.4`): `5,400` rows of real DHT22 controlled heat spikes for **Compressor Failure** waveform replay.

### `04_corridor_geo_routing_and_infra/`
* **`osm_overpass_maharashtra/corridor_osm_facilities.json`**: `604` real OpenStreetMap facilities (`marketplace`, `warehouse`, `cold_storage`, `food_processing`) inside `18.10–20.60 N, 72.75–74.75 E`.
* **`osrm_corridor_matrix/corridor_15x15_osrm_matrix.json`**: Pre-cached `15 × 15` driving distance (meters) and duration (seconds) matrix across APMCs, Sahyadri Farms, MahaMARKFED godowns, Manchar WDRA, Chakan dehydration, and Vashi APMC.
* **`sic2_verified_geo/`**: `82` Maharashtra APMCs (`mandi_locations_all.json`), `36` districts (`maharashtra_districts_all.json`), `526` routes (`distance_matrix_all.json`), and `8` WDRA/MSAMB warehouses (`warehouses_and_cold_storage_sic2.json`).

### `05_verified_domain_configs/` *(Literature, Statutory & Registry Ground Truth)*
* `crop_biology_usda_ucdavis.json` — Arrhenius $E_a$, $Q_{10}$, Chilling Injury / Cold-Induced Sweetening thresholds, Onion `5–25 °C` sprouting danger zone, Sastry/ASHRAE transpiration $k_t$, ethylene/odor/crush incompatibilities.
* `storage_tiers_calibrated.json` — Stull wet-bulb efficiencies (`0.75` ZECC, `0.85` fan-pad), ICAR-DOGR Kanda Chawl (`₹140/q/season`), Solar CaaS (`₹30–50/q/day`, 30h PCM backup), CWC FY 2026–27 1-month minimum proxy (`₹557/q`), Reefer surcharge.
* `corridor_nodes_verified.json` — Official APMC auction timetables & weekly closures (Pune Gultekdi Sat, Moshi Wed, Vashi `02:00–06:00`), MSAMB FPCs (`S.V.C.`, `Rokdeshwar`, `Sahyadri Farms`), MahaMARKFED GPS godowns, `77` MoFPI MH cold chains, Tier-3 zero-fee processors, Tier-4 NGOs/biogas.
* `maharashtra_tariffs_and_tolls_dec2026.json` — Dec 2026 Nashik diesel (`₹98.89–99.07/L`), Lasalgaon APMC fees (`6%` tomato / `4%` onion *adat*, `0%` off-yard processor deregulation), NH-60 (`₹400`/`₹835`) & NH-160 (`₹240–485`/`₹505–965`) FASTag tolls.
* `nabcons_and_wdra_baselines.json` — NABCONS 2022 Maharashtra losses (`13.19%` Tomato, `6.78%` Onion, `7.00%` Potato), DA&FW Jan 2026 cold storage (`402.87 lakh MT`), NCCD AICIC gaps, WDRA e-NWR pledge-loan rules (`70–85%` LTV, `7%` KCC, `85%` CGS-NPF).
* `mandi_arrival_seasonality.json`, `msp_reference_rates.json`, `voice_i18n_templates.json`, `freight_vehicle_economics_sic2.json`, `state_apmc_rates_sic2.json`.

### `06_reusable_sic2_engines/`
Clean, audited TypeScript modules from `SIC2-main`: `mandi-rush.ts`, `bhed-vivek.ts`, `nirnay-kawach.ts`, `asli-daam.ts`, `voice-extraction.ts` (`46.5 KB` Marathi/Hindi/English agrarian voice parser), `data-quality.ts`, `ceda-client.ts`, `agmarknet-client.ts`, `weather-client.ts`.

---

## 2. Step-by-Step Setup for Remaining 2 API Keys (For Prototype Builder)

> **CEDA is ALREADY pulled and included!** You only need the **2 remaining keys** below if you want live `data.gov.in` refreshes and live cloud Marathi/Hindi speech ASR/TTS (everything else works offline right out of the box):

### Key 1: `DATA_GOV_IN_API_KEY` (Live Daily Agmarknet Wholesale Prices & Variety-Wise Arrivals)
1. Open **https://data.gov.in/** and click **Register / Sign Up** (free).
2. Verify your email/mobile and **Log In**.
3. Go to **My Account** (top-right profile menu) → click **Generate API Key** (note: do NOT use the public sample key from docs, as it limits responses to 10 rows).
4. Copy `.env.example` → `.env` and paste `DATA_GOV_IN_API_KEY=<your_key>`.
5. Run `python scripts/fetch_keyed_real_data.py` to pull fresh live records from both `9ef84268-d588-465a-a308-a864a43d0070` (Daily Price) and `35985678-0d79-46b4-9ed6-6f13308a1d24` (Variety-wise Daily Prices + Arrivals).
   * *Tip:* If `api.data.gov.in` blocks a cloud server IP, pull from your local laptop or fall back to `https://mandi-api.onrender.com/v1/prices` (already cached in `live_keyless_fallback/`).

### Key 2: `BHASHINI_USER_ID` + `BHASHINI_ULCA_API_KEY` (MeitY Bhashini Dhruva Marathi/Hindi Voice ASR & TTS)
*(Skip this if using browser Web Speech API or text-only Marathi/Hindi slot extraction via `06_reusable_sic2_engines/voice-extraction.ts`.)*
1. Open **https://bhashini.gov.in/ulca** (or https://bhashini.gov.in/) and register for a free **ULCA Developer Account**.
2. Sign in to the ULCA Dashboard → open **My Profile / API Keys**.
3. Copy your **`userID`** and **`ulcaApiKey`**.
4. Paste both into `.env`:
   * `BHASHINI_USER_ID=<your_user_id>`
   * `BHASHINI_ULCA_API_KEY=<your_ulca_api_key>`
5. Run `python scripts/fetch_keyed_real_data.py` once—it queries `getModelsPipeline` for Marathi (`mr`) and caches `serviceId` + `inferenceApiKey` into `05_verified_domain_configs/bhashini_mr_pipeline_config.json`.

### Optional Bulk Kaggle Datasets (Free Kaggle Login Required)
* `arunkumargiri/indian-agricultural-mandi-prices-20232025` (800k+ daily rows)
* `ishankat/daily-wholesale-commodity-prices-india-mandis` (2013–May 2025)
* `colabsss/iot-cv-cargo-status-monitoring-dataset` (highway vibration + cargo temp/RH/door status)

---

## 3. Instructions for the Receiving Antigravity Agent
When building **ShelfZero v2.0** from this pack:
1. **Treat `MANIFEST.json` as the authoritative inventory** (every file has its SHA-256 hash, provenance tier, and source).
2. **Never fabricate external prices, arrivals, weather, or sensor waveforms.** Use `01_mandi_prices_and_arrivals/ceda_observed/ceda_*_2019_2025.csv` for CQR training, `live_keyless_fallback/` + `data_gov_in_snapshots/` for current mandi spreads, `02/` for weather/solar, `03/` for crisis fault waveform replay, `04/` for OSRM/OSM routing, and `05/` for USDA/UC Davis/NABCONS/APMC/NHAI ground truth.
3. **Badge interactive UI inputs explicitly** (`AUTHORIZED_DEMO_INPUT` for live farmer lots entered during judging; `REAL_WAVEFORM_REPLAY` for Zenodo/Mendeley fault buttons).
4. **Tariff override note:** `06_reusable_sic2_engines/asli-daam.ts` and `freight_vehicle_economics_sic2.json` still contain Sept 2026 SIC2 constants—override their diesel, *adat*, and toll values with `05_verified_domain_configs/maharashtra_tariffs_and_tolls_dec2026.json`.

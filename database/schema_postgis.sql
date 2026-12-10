-- ShelfZero — Production PostgreSQL + PostGIS Schema
-- Corridor: Nashik District -> Pune & Mumbai APMC Markets

CREATE EXTENSION IF NOT EXISTS postgis;

-- 1. Physical Nodes (Farms, Storage Hubs, APMCs, Processing Plants, Hotels, Food Banks)
CREATE TABLE IF NOT EXISTS nodes (
    node_id         VARCHAR(32) PRIMARY KEY,
    name            VARCHAR(100) NOT NULL,
    node_type       VARCHAR(32) NOT NULL CHECK (node_type IN ('FARM', 'STORAGE', 'APMC', 'PROCESSOR', 'HOTEL', 'FOODBANK')),
    storage_tier    VARCHAR(32) CHECK (storage_tier IN ('ambient', 'zecc', 'evaporative', 'solar', 'cold', 'reefer')),
    capacity_q      NUMERIC(10,2),
    used_q          NUMERIC(10,2) DEFAULT 0,
    tariff_inr_q_d  NUMERIC(10,2) DEFAULT 0,
    geom            GEOGRAPHY(Point, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nodes_geom ON nodes USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_nodes_type ON nodes (node_type);

-- 2. Canonical Lot Entity (Biological Digital Twin State)
CREATE TABLE IF NOT EXISTS lots (
    lot_id              VARCHAR(32) PRIMARY KEY,
    farmer_id           VARCHAR(32) NOT NULL,
    farmer_name         VARCHAR(100) NOT NULL,
    crop                VARCHAR(16) NOT NULL CHECK (crop IN ('tomato', 'onion', 'potato')),
    quantity_q          NUMERIC(8,2) NOT NULL CHECK (quantity_q > 0),
    harvest_ts          TIMESTAMPTZ NOT NULL,
    grade               VARCHAR(8) NOT NULL CHECK (grade IN ('A', 'B', 'C')),
    current_node_id     VARCHAR(32) REFERENCES nodes(node_id),
    destination_id      VARCHAR(32) REFERENCES nodes(node_id),
    lat                 DOUBLE PRECISION NOT NULL,
    lng                 DOUBLE PRECISION NOT NULL,
    storage_tier        VARCHAR(32) NOT NULL,
    temp_c              NUMERIC(5,2) NOT NULL,
    rh_pct              NUMERIC(5,2) NOT NULL,
    rsl_hours           NUMERIC(8,2) NOT NULL,
    initial_rsl_hours   NUMERIC(8,2) NOT NULL,
    eta_hours           NUMERIC(8,2) NOT NULL DEFAULT 0,
    risk_status         VARCHAR(16) NOT NULL CHECK (risk_status IN ('GREEN', 'AMBER', 'RED')),
    spoilage_pct        NUMERIC(5,2) NOT NULL DEFAULT 0,
    recommended_action  JSONB,
    baseline_net_inr    NUMERIC(12,2) DEFAULT 0,
    shelfzero_net_inr   NUMERIC(12,2) DEFAULT 0,
    status              VARCHAR(32) DEFAULT 'HARVESTED',
    updated_at          TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lots_risk_rsl ON lots (risk_status, rsl_hours ASC);

-- 3. Sensor & Simulated Telemetry Stream
CREATE TABLE IF NOT EXISTS telemetry_events (
    id              BIGSERIAL PRIMARY KEY,
    node_id         VARCHAR(32) NOT NULL,
    ts              TIMESTAMPTZ DEFAULT NOW(),
    temp_c          NUMERIC(5,2) NOT NULL,
    rh_pct          NUMERIC(5,2) NOT NULL,
    door_open_sec   INTEGER DEFAULT 0,
    fault_injected  BOOLEAN DEFAULT FALSE,
    source          VARCHAR(16) DEFAULT 'VIRTUAL' CHECK (source IN ('VIRTUAL', 'ESP32'))
);

CREATE INDEX IF NOT EXISTS idx_telemetry_node_ts ON telemetry_events (node_id, ts DESC);

-- 4. Cryptographic SHA-256 Hash-Chained Traceability Ledger
CREATE TABLE IF NOT EXISTS traceability_blocks (
    event_id        VARCHAR(32) PRIMARY KEY,
    lot_id          VARCHAR(32) REFERENCES lots(lot_id) ON DELETE CASCADE,
    stage           VARCHAR(32) NOT NULL,
    payload         JSONB NOT NULL,
    payload_hash    VARCHAR(72) NOT NULL,
    prev_hash       VARCHAR(72) NOT NULL,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_traceability_lot_created ON traceability_blocks (lot_id, created_at ASC);

-- 5. Pooled Dispatch Manifests (Google OR-Tools CVRPTW Output)
CREATE TABLE IF NOT EXISTS dispatch_manifests (
    manifest_id         VARCHAR(32) PRIMARY KEY,
    vehicle_id          VARCHAR(32) NOT NULL,
    destination_node_id VARCHAR(32) REFERENCES nodes(node_id),
    total_load_q        NUMERIC(8,2) NOT NULL,
    vehicle_capacity_q  NUMERIC(8,2) NOT NULL,
    total_cost_inr      NUMERIC(10,2) NOT NULL,
    solo_baseline_inr   NUMERIC(10,2) NOT NULL,
    fefo_stop_order     JSONB NOT NULL,
    route_geojson       JSONB,
    status              VARCHAR(24) DEFAULT 'PLANNED',
    created_at          TIMESTAMPTZ DEFAULT NOW()
);

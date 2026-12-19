"""SQLite transactional persistence for ShelfZero's 5-role connected supply-chain workflow."""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from demo_context import is_demo_db_active, resolve_demo_db_path

_WF_LOCK = threading.RLock()
from workflow_models import (
    BuyerCapacityRecord,
    BuyerDemandRecord,
    BuyerOrderRecord,
    CollectionRequestRecord,
    CollectiveMemberRecord,
    CollectiveRecord,
    ConsignmentItemRecord,
    ConsignmentRecord,
    FarmerPlanRecord,
    LotInspectionRecord,
    OperatorIncidentRecord,
    PassportConsentRecord,
    RescueOperationRecord,
    SettlementFarmerShareRecord,
    SettlementPaymentRecord,
    SettlementRecord,
    StorageBookingRecord,
    TransportTripRecord,
    TransportVehicleRecord,
    WorkflowEventRecord,
)

_DEFAULT_DB_PATH = Path(__file__).resolve().parent / "data" / "shelfzero.db"
DB_PATH = Path(os.environ["SHELFZERO_DB_PATH"]) if os.environ.get("SHELFZERO_DB_PATH") else _DEFAULT_DB_PATH


def active_db_path() -> Path:
    if is_demo_db_active():
        return resolve_demo_db_path(DB_PATH)
    return DB_PATH


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8].upper()}"


def _connect() -> sqlite3.Connection:
    db_file = active_db_path()
    db_file.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_file), timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    _init_schema(conn)
    return conn


def _init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS farmer_plans (
            lot_id TEXT PRIMARY KEY,
            farmer_id TEXT NOT NULL,
            option_id TEXT NOT NULL,
            action_type TEXT NOT NULL,
            label TEXT NOT NULL,
            buyer_name TEXT NOT NULL DEFAULT '',
            target_market TEXT NOT NULL DEFAULT '',
            storage_tier TEXT NOT NULL DEFAULT 'ambient',
            hold_days INTEGER NOT NULL DEFAULT 0,
            expected_gross_inr REAL NOT NULL DEFAULT 0,
            estimated_charges_inr REAL NOT NULL DEFAULT 0,
            expected_net_inr REAL NOT NULL DEFAULT 0,
            data_source TEXT NOT NULL DEFAULT 'ShelfZero Decision Engine',
            data_date TEXT NOT NULL DEFAULT '2025-10-30',
            confirmed_at TEXT NOT NULL,
            requires_reapproval INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS collection_requests (
            request_id TEXT PRIMARY KEY,
            lot_id TEXT NOT NULL,
            farmer_id TEXT NOT NULL,
            farmer_name TEXT NOT NULL,
            aggregator_id TEXT NOT NULL DEFAULT 'AGG-NSK-01',
            crop TEXT NOT NULL,
            grade TEXT NOT NULL DEFAULT 'A',
            village TEXT NOT NULL DEFAULT '',
            requested_qty_q REAL NOT NULL,
            accepted_qty_q REAL NOT NULL DEFAULT 0,
            proposed_pickup_ts TEXT NOT NULL DEFAULT '',
            destination_id TEXT NOT NULL DEFAULT 'APMC-PUNE',
            status TEXT NOT NULL DEFAULT 'REQUESTED',
            reason TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_col_req_lot ON collection_requests(lot_id);

        CREATE TABLE IF NOT EXISTS consignments (
            consignment_id TEXT PRIMARY KEY,
            aggregator_id TEXT NOT NULL DEFAULT 'AGG-NSK-01',
            buyer_id TEXT,
            destination_id TEXT NOT NULL,
            crop TEXT NOT NULL,
            grade TEXT NOT NULL DEFAULT 'A',
            target_window TEXT NOT NULL DEFAULT 'Next 24 hours',
            status TEXT NOT NULL DEFAULT 'READY_FOR_BUYER',
            total_qty_q REAL NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS consignment_items (
            item_id TEXT PRIMARY KEY,
            consignment_id TEXT NOT NULL REFERENCES consignments(consignment_id) ON DELETE CASCADE,
            lot_id TEXT NOT NULL,
            farmer_id TEXT NOT NULL,
            farmer_name TEXT NOT NULL,
            allocated_qty_q REAL NOT NULL,
            grade TEXT NOT NULL DEFAULT 'A',
            pickup_status TEXT NOT NULL DEFAULT 'PENDING',
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_con_items_lot ON consignment_items(lot_id);

        CREATE TABLE IF NOT EXISTS buyer_orders (
            order_id TEXT PRIMARY KEY,
            consignment_id TEXT NOT NULL REFERENCES consignments(consignment_id) ON DELETE CASCADE,
            buyer_id TEXT NOT NULL,
            buyer_name TEXT NOT NULL,
            crop TEXT NOT NULL,
            agreed_qty_q REAL NOT NULL,
            received_qty_q REAL,
            agreed_rate_inr_q REAL NOT NULL,
            delivery_deadline TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'OFFER_PENDING',
            terms TEXT NOT NULL DEFAULT '',
            discrepancy_qty_q REAL NOT NULL DEFAULT 0,
            discrepancy_notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS storage_bookings (
            booking_id TEXT PRIMARY KEY,
            lot_id TEXT NOT NULL,
            consignment_id TEXT,
            farmer_id TEXT NOT NULL,
            farmer_name TEXT NOT NULL,
            hub_id TEXT NOT NULL,
            chamber_id TEXT NOT NULL,
            crop TEXT NOT NULL,
            requested_qty_q REAL NOT NULL,
            received_qty_q REAL NOT NULL DEFAULT 0,
            released_qty_q REAL NOT NULL DEFAULT 0,
            duration_days INTEGER NOT NULL DEFAULT 3,
            tariff_inr_q_day REAL NOT NULL DEFAULT 8.5,
            status TEXT NOT NULL DEFAULT 'REQUESTED',
            reason TEXT NOT NULL DEFAULT '',
            intake_ts TEXT,
            release_ts TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_storage_bookings_lot ON storage_bookings(lot_id);

        CREATE TABLE IF NOT EXISTS transport_vehicles (
            vehicle_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            vehicle_type TEXT NOT NULL,
            capacity_q REAL NOT NULL,
            cooling_type TEXT NOT NULL DEFAULT 'ambient',
            driver_name TEXT NOT NULL,
            driver_phone TEXT NOT NULL DEFAULT '',
            available INTEGER NOT NULL DEFAULT 1,
            condition_note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS transport_trips (
            trip_id TEXT PRIMARY KEY,
            vehicle_id TEXT NOT NULL,
            driver_name TEXT NOT NULL,
            consignment_id TEXT,
            lot_ids_json TEXT NOT NULL,
            origin_id TEXT NOT NULL,
            destination_id TEXT NOT NULL,
            total_qty_q REAL NOT NULL,
            freight_total_inr REAL NOT NULL DEFAULT 0,
            freight_per_q_inr REAL NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'ASSIGNED',
            eta_ts TEXT,
            delay_reason TEXT NOT NULL DEFAULT '',
            receiver_name TEXT NOT NULL DEFAULT '',
            received_qty_q REAL,
            discrepancy_qty_q REAL NOT NULL DEFAULT 0,
            discrepancy_notes TEXT NOT NULL DEFAULT '',
            proof_note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS settlements (
            settlement_id TEXT PRIMARY KEY,
            consignment_id TEXT NOT NULL,
            order_id TEXT NOT NULL,
            buyer_name TEXT NOT NULL,
            accepted_qty_q REAL NOT NULL,
            agreed_rate_inr_q REAL NOT NULL,
            gross_amount_inr REAL NOT NULL,
            transport_fee_inr REAL NOT NULL DEFAULT 0,
            storage_fee_inr REAL NOT NULL DEFAULT 0,
            handling_fee_inr REAL NOT NULL DEFAULT 0,
            aggregator_commission_inr REAL NOT NULL DEFAULT 0,
            other_deductions_inr REAL NOT NULL DEFAULT 0,
            net_distributable_inr REAL NOT NULL,
            paid_amount_inr REAL NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'PENDING',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS settlement_farmer_shares (
            share_id TEXT PRIMARY KEY,
            settlement_id TEXT NOT NULL REFERENCES settlements(settlement_id) ON DELETE CASCADE,
            lot_id TEXT NOT NULL,
            farmer_id TEXT NOT NULL,
            farmer_name TEXT NOT NULL,
            qty_q REAL NOT NULL,
            gross_share_inr REAL NOT NULL,
            deductions_inr REAL NOT NULL,
            net_due_inr REAL NOT NULL,
            paid_inr REAL NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'PENDING'
        );

        CREATE TABLE IF NOT EXISTS settlement_payments (
            payment_id TEXT PRIMARY KEY,
            settlement_id TEXT NOT NULL REFERENCES settlements(settlement_id) ON DELETE CASCADE,
            amount_inr REAL NOT NULL,
            method TEXT NOT NULL,
            reference TEXT NOT NULL DEFAULT '',
            recorded_by TEXT NOT NULL DEFAULT 'aggregator',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS workflow_events (
            event_id TEXT PRIMARY KEY,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            lot_id TEXT,
            consignment_id TEXT,
            event_type TEXT NOT NULL,
            actor_id TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            ts TEXT NOT NULL,
            details TEXT NOT NULL,
            metadata_json TEXT NOT NULL DEFAULT '{}',
            source TEXT NOT NULL DEFAULT 'manual'
        );
        CREATE INDEX IF NOT EXISTS idx_wf_events_lot ON workflow_events(lot_id);

        CREATE TABLE IF NOT EXISTS operator_incidents (
            incident_id TEXT PRIMARY KEY,
            crisis_type TEXT NOT NULL,
            severity TEXT NOT NULL DEFAULT 'HIGH',
            target_id TEXT NOT NULL,
            affected_lot_ids_json TEXT NOT NULL DEFAULT '[]',
            consignment_id TEXT,
            trip_id TEXT,
            chamber_id TEXT,
            title TEXT NOT NULL,
            summary TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'OPEN',
            assigned_role TEXT,
            assigned_action TEXT,
            rescue_tier INTEGER,
            outcome TEXT NOT NULL DEFAULT '',
            source TEXT NOT NULL DEFAULT 'CORRIDOR_EVENT',
            entity_kind TEXT NOT NULL DEFAULT 'corridor',
            status_reason TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS buyer_demands (
            demand_id TEXT PRIMARY KEY,
            buyer_id TEXT NOT NULL,
            buyer_name TEXT NOT NULL,
            crop TEXT NOT NULL,
            grade TEXT NOT NULL DEFAULT 'A',
            qty_q REAL NOT NULL,
            max_price_inr_q REAL NOT NULL,
            destination_id TEXT NOT NULL DEFAULT 'APMC-PUNE',
            needed_by TEXT NOT NULL DEFAULT 'Within 48h',
            notes TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'OPEN',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_buyer_demands_buyer ON buyer_demands(buyer_id, status);

        CREATE TABLE IF NOT EXISTS lot_inspections (
            inspection_id TEXT PRIMARY KEY,
            lot_id TEXT NOT NULL,
            inspector_id TEXT NOT NULL,
            inspector_role TEXT NOT NULL,
            grade TEXT NOT NULL DEFAULT 'A',
            defects_json TEXT NOT NULL DEFAULT '[]',
            edible_ok INTEGER NOT NULL DEFAULT 1,
            processing_ok INTEGER NOT NULL DEFAULT 1,
            feed_ok INTEGER NOT NULL DEFAULT 1,
            temp_c REAL,
            rh_pct REAL,
            notes TEXT NOT NULL DEFAULT '',
            source TEXT NOT NULL DEFAULT 'field_inspection',
            evidence_ref TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_lot_inspections_lot ON lot_inspections(lot_id, created_at);

        CREATE TABLE IF NOT EXISTS passport_consents (
            lot_id TEXT PRIMARY KEY,
            share_farmer_name INTEGER NOT NULL DEFAULT 0,
            share_village INTEGER NOT NULL DEFAULT 0,
            updated_by TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS collectives (
            collective_id TEXT PRIMARY KEY,
            organizer_id TEXT NOT NULL,
            organizer_role TEXT NOT NULL,
            title TEXT NOT NULL,
            crop TEXT NOT NULL,
            destination_id TEXT NOT NULL,
            buyer_demand_id TEXT,
            buyer_id TEXT,
            target_qty_q REAL NOT NULL DEFAULT 0,
            vehicle_id TEXT,
            status TEXT NOT NULL DEFAULT 'OPEN',
            route_plan_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS collective_members (
            member_id TEXT PRIMARY KEY,
            collective_id TEXT NOT NULL REFERENCES collectives(collective_id) ON DELETE CASCADE,
            lot_id TEXT NOT NULL,
            farmer_id TEXT NOT NULL,
            farmer_name TEXT NOT NULL,
            village TEXT NOT NULL DEFAULT '',
            contributed_qty_q REAL NOT NULL,
            consent_status TEXT NOT NULL DEFAULT 'PENDING',
            consent_ts TEXT,
            expected_gross_inr REAL NOT NULL DEFAULT 0,
            expected_transport_inr REAL NOT NULL DEFAULT 0,
            expected_other_fees_inr REAL NOT NULL DEFAULT 0,
            expected_net_inr REAL NOT NULL DEFAULT 0,
            consignment_id TEXT,
            settlement_id TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_col_members_lot ON collective_members(lot_id);

        CREATE TABLE IF NOT EXISTS buyer_capacities (
            buyer_id TEXT PRIMARY KEY,
            total_capacity_q REAL NOT NULL,
            used_capacity_q REAL NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS rescue_operations (
            rescue_id TEXT PRIMARY KEY,
            lot_id TEXT NOT NULL,
            tier INTEGER NOT NULL,
            target_id TEXT NOT NULL,
            target_name TEXT NOT NULL,
            target_category TEXT NOT NULL,
            quantity_q REAL NOT NULL,
            unit_price_inr_q REAL NOT NULL DEFAULT 0,
            salvage_value_inr REAL NOT NULL DEFAULT 0,
            loss_avoided_inr REAL NOT NULL DEFAULT 0,
            food_saved_kg REAL NOT NULL DEFAULT 0,
            edibility_class TEXT NOT NULL DEFAULT 'HUMAN_EDIBLE',
            status TEXT NOT NULL DEFAULT 'APPROVED',
            spoilage_loss_q REAL NOT NULL DEFAULT 0,
            actor_id TEXT NOT NULL DEFAULT 'system',
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_rescue_ops_lot ON rescue_operations(lot_id, status);

        CREATE TABLE IF NOT EXISTS notifications (
            notification_id TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            recipient_role TEXT NOT NULL,
            recipient_org_id TEXT NOT NULL DEFAULT '',
            recipient_actor_id TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            message_mr TEXT NOT NULL DEFAULT '',
            message_hi TEXT NOT NULL DEFAULT '',
            priority TEXT NOT NULL DEFAULT 'MEDIUM',
            entity_type TEXT NOT NULL DEFAULT '',
            entity_id TEXT NOT NULL DEFAULT '',
            event_ref TEXT NOT NULL DEFAULT '',
            dedupe_key TEXT NOT NULL UNIQUE,
            read_at TEXT,
            archived INTEGER NOT NULL DEFAULT 0,
            expires_at TEXT,
            delivery_channel TEXT NOT NULL DEFAULT 'in_app',
            external_status TEXT NOT NULL DEFAULT 'not_configured',
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_notif_target ON notifications(recipient_role, recipient_org_id, archived, created_at);

        CREATE TABLE IF NOT EXISTS notification_preferences (
            actor_id TEXT NOT NULL,
            category TEXT NOT NULL,
            in_app_enabled INTEGER NOT NULL DEFAULT 1,
            min_priority TEXT NOT NULL DEFAULT 'LOW',
            external_opt_in INTEGER NOT NULL DEFAULT 0,
            preferred_language TEXT NOT NULL DEFAULT 'en',
            updated_at TEXT NOT NULL,
            PRIMARY KEY (actor_id, category)
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
            audit_id TEXT PRIMARY KEY,
            actor_id TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            org_id TEXT NOT NULL DEFAULT '',
            action TEXT NOT NULL,
            resource_type TEXT NOT NULL DEFAULT '',
            resource_id TEXT NOT NULL DEFAULT '',
            outcome TEXT NOT NULL DEFAULT 'ALLOWED',
            details_json TEXT NOT NULL DEFAULT '{}',
            ts TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_audit_org_ts ON audit_logs(org_id, ts);

        CREATE TABLE IF NOT EXISTS disputes (
            dispute_id TEXT PRIMARY KEY,
            order_id TEXT NOT NULL DEFAULT '',
            consignment_id TEXT NOT NULL DEFAULT '',
            raised_by TEXT NOT NULL,
            raised_role TEXT NOT NULL,
            against_org_id TEXT NOT NULL DEFAULT '',
            reason TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'OPEN',
            resolution_notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS iot_readings (
            reading_id TEXT PRIMARY KEY,
            node_id TEXT NOT NULL,
            lot_id TEXT NOT NULL DEFAULT '',
            temp_c REAL NOT NULL,
            rh_pct REAL NOT NULL,
            ethylene_ppm REAL NOT NULL DEFAULT 0.0,
            door_open_sec INTEGER NOT NULL DEFAULT 0,
            reading_ts TEXT NOT NULL,
            ingested_at TEXT NOT NULL,
            idempotency_key TEXT NOT NULL UNIQUE,
            device_id TEXT NOT NULL DEFAULT '',
            is_live INTEGER NOT NULL DEFAULT 1,
            source TEXT NOT NULL DEFAULT 'device_telemetry'
        );
        CREATE INDEX IF NOT EXISTS idx_iot_node_ts ON iot_readings(node_id, reading_ts);
        """
    )
    for tbl in ("transport_vehicles", "transport_trips"):
        cols = {row[1] for row in conn.execute(f"PRAGMA table_info({tbl})").fetchall()}
        if "owner_id" not in cols:
            conn.execute(f"ALTER TABLE {tbl} ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'TRN-01'")
    inc_cols = {row[1] for row in conn.execute("PRAGMA table_info(operator_incidents)").fetchall()}
    for col_name, col_def in (
        ("source", "TEXT NOT NULL DEFAULT 'CORRIDOR_EVENT'"),
        ("entity_kind", "TEXT NOT NULL DEFAULT 'corridor'"),
        ("status_reason", "TEXT NOT NULL DEFAULT ''"),
    ):
        if col_name not in inc_cols:
            conn.execute(f"ALTER TABLE operator_incidents ADD COLUMN {col_name} {col_def}")
    ntf_cols = {row[1] for row in conn.execute("PRAGMA table_info(notifications)").fetchall()}
    for col_name, col_def in (
        ("status", "TEXT NOT NULL DEFAULT 'ACTIVE'"),
        ("action_url", "TEXT NOT NULL DEFAULT ''"),
        ("acknowledged_at", "TEXT"),
        ("resolved_at", "TEXT"),
    ):
        if col_name not in ntf_cols:
            conn.execute(f"ALTER TABLE notifications ADD COLUMN {col_name} {col_def}")
    rsc_cols = {row[1] for row in conn.execute("PRAGMA table_info(rescue_operations)").fetchall()}
    for col_name, col_def in (
        ("received_qty_q", "REAL"),
        ("recovered_value_inr", "REAL"),
        ("receiver_name", "TEXT NOT NULL DEFAULT ''"),
        ("proof_note", "TEXT NOT NULL DEFAULT ''"),
        ("idempotency_key", "TEXT NOT NULL DEFAULT ''"),
        ("receipt_idempotency_key", "TEXT NOT NULL DEFAULT ''"),
        ("suggested_by_role", "TEXT NOT NULL DEFAULT ''"),
        ("suggested_by_id", "TEXT NOT NULL DEFAULT ''"),
        ("suggested_by_name", "TEXT NOT NULL DEFAULT ''"),
        ("responded_at", "TEXT"),
        ("prev_destination_id", "TEXT NOT NULL DEFAULT ''"),
        ("prev_lot_status", "TEXT NOT NULL DEFAULT ''"),
    ):
        if col_name not in rsc_cols:
            conn.execute(f"ALTER TABLE rescue_operations ADD COLUMN {col_name} {col_def}")
    col_cols = {row[1] for row in conn.execute("PRAGMA table_info(collection_requests)").fetchall()}
    for col_name, col_def in (
        ("initiated_by", "TEXT NOT NULL DEFAULT 'farmer'"),
        ("from_name", "TEXT NOT NULL DEFAULT ''"),
        ("offer_rate_inr_q", "REAL"),
        ("buyer_demand_id", "TEXT NOT NULL DEFAULT ''"),
        ("buyer_name", "TEXT NOT NULL DEFAULT ''"),
        ("responded_at", "TEXT"),
    ):
        if col_name not in col_cols:
            conn.execute(f"ALTER TABLE collection_requests ADD COLUMN {col_name} {col_def}")
    conn.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS idx_rescue_ops_idem
        ON rescue_operations(idempotency_key)
        WHERE idempotency_key IS NOT NULL AND idempotency_key != ''
        """
    )
    conn.commit()


def seed_default_vehicles_if_empty() -> None:
    with _connect() as conn:
        count = conn.execute("SELECT COUNT(*) FROM transport_vehicles").fetchone()[0]
        if count == 0:
            now = _now_iso()
            vehicles = [
                ("VEH-NSK-01", "TRN-01", "Nashik Kisan Tempo #1", "Insulated Mini-Truck", 20.0, "ambient", "Sanjay Shinde", "+91-98231-10101", 1, "Demo fleet vehicle — clean crate racks", now),
                ("VEH-NSK-02", "TRN-01", "Pimpalgaon Cool Van #2", "Ventilated Pickup", 15.0, "evaporative", "Vikram Pawar", "+91-98231-10102", 1, "Demo fleet vehicle — onion/potato racks", now),
                ("VEH-NSK-03", "TRN-02", "Sahyadri Reefer #3", "Reefer Truck", 30.0, "cold", "Mahesh Jadhav", "+91-98231-10103", 1, "Demo fleet vehicle — chilled tomato transport", now),
            ]
            conn.executemany(
                """
                INSERT INTO transport_vehicles (vehicle_id, owner_id, name, vehicle_type, capacity_q, cooling_type, driver_name, driver_phone, available, condition_note, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                vehicles,
            )
            conn.commit()


def reset_workflow_tables() -> None:
    with _connect() as conn:
        for tbl in (
            "settlement_payments",
            "settlement_farmer_shares",
            "settlements",
            "buyer_orders",
            "buyer_demands",
            "consignment_items",
            "consignments",
            "collection_requests",
            "storage_bookings",
            "transport_trips",
            "transport_vehicles",
            "workflow_events",
            "operator_incidents",
            "farmer_plans",
            "notifications",
            "rescue_operations",
        ):
            conn.execute(f"DELETE FROM {tbl}")
        conn.commit()
    seed_default_vehicles_if_empty()


def append_event(
    entity_type: str,
    entity_id: str,
    event_type: str,
    actor_id: str,
    actor_role: str,
    details: str,
    lot_id: Optional[str] = None,
    consignment_id: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
    source: str = "manual",
    ts_override: Optional[str] = None,
) -> WorkflowEventRecord:
    ev = WorkflowEventRecord(
        event_id=_uid("EVT"),
        entity_type=entity_type,
        entity_id=entity_id,
        lot_id=lot_id,
        consignment_id=consignment_id,
        event_type=event_type,
        actor_id=actor_id,
        actor_role=actor_role,
        ts=ts_override or _now_iso(),
        details=details,
        metadata=metadata or {},
        source=source,
    )
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO workflow_events (event_id, entity_type, entity_id, lot_id, consignment_id, event_type, actor_id, actor_role, ts, details, metadata_json, source)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ev.event_id,
                ev.entity_type,
                ev.entity_id,
                ev.lot_id,
                ev.consignment_id,
                ev.event_type,
                ev.actor_id,
                ev.actor_role,
                ev.ts,
                ev.details,
                json.dumps(ev.metadata),
                ev.source,
            ),
        )
        conn.commit()
    return ev


def list_events(
    lot_id: Optional[str] = None,
    entity_type: Optional[str] = None,
    entity_id: Optional[str] = None,
    consignment_id: Optional[str] = None,
    limit: int = 100,
) -> List[WorkflowEventRecord]:
    clauses: List[str] = []
    params: List[Any] = []
    if lot_id:
        clauses.append("lot_id = ?")
        params.append(lot_id)
    if entity_type:
        clauses.append("entity_type = ?")
        params.append(entity_type)
    if entity_id:
        clauses.append("entity_id = ?")
        params.append(entity_id)
    if consignment_id:
        clauses.append("consignment_id = ?")
        params.append(consignment_id)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with _connect() as conn:
        rows = conn.execute(
            f"SELECT * FROM workflow_events {where} ORDER BY ts DESC LIMIT ?",
            (*params, limit),
        ).fetchall()
    return [
        WorkflowEventRecord(
            event_id=r["event_id"],
            entity_type=r["entity_type"],
            entity_id=r["entity_id"],
            lot_id=r["lot_id"],
            consignment_id=r["consignment_id"],
            event_type=r["event_type"],
            actor_id=r["actor_id"],
            actor_role=r["actor_role"],
            ts=r["ts"],
            details=r["details"],
            metadata=json.loads(r["metadata_json"] or "{}"),
            source=r["source"],
        )
        for r in rows
    ]


# ---------------------------------------------------------------------------
# Farmer Confirmed Plans
# ---------------------------------------------------------------------------

def save_farmer_plan(plan: FarmerPlanRecord) -> FarmerPlanRecord:
    with _connect() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO farmer_plans (
                lot_id, farmer_id, option_id, action_type, label, buyer_name, target_market,
                storage_tier, hold_days, expected_gross_inr, estimated_charges_inr, expected_net_inr,
                data_source, data_date, confirmed_at, requires_reapproval
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                plan.lot_id,
                plan.farmer_id,
                plan.option_id,
                plan.action_type,
                plan.label,
                plan.buyer_name,
                plan.target_market,
                plan.storage_tier,
                plan.hold_days,
                plan.expected_gross_inr,
                plan.estimated_charges_inr,
                plan.expected_net_inr,
                plan.data_source,
                plan.data_date,
                plan.confirmed_at,
                1 if plan.requires_reapproval else 0,
            ),
        )
        conn.commit()
    return plan


def get_farmer_plan(lot_id: str) -> Optional[FarmerPlanRecord]:
    with _connect() as conn:
        r = conn.execute("SELECT * FROM farmer_plans WHERE lot_id = ?", (lot_id,)).fetchone()
    if not r:
        return None
    return FarmerPlanRecord(
        lot_id=r["lot_id"],
        farmer_id=r["farmer_id"],
        option_id=r["option_id"],
        action_type=r["action_type"],
        label=r["label"],
        buyer_name=r["buyer_name"],
        target_market=r["target_market"],
        storage_tier=r["storage_tier"],
        hold_days=r["hold_days"],
        expected_gross_inr=r["expected_gross_inr"],
        estimated_charges_inr=r["estimated_charges_inr"],
        expected_net_inr=r["expected_net_inr"],
        data_source=r["data_source"],
        data_date=r["data_date"],
        confirmed_at=r["confirmed_at"],
        requires_reapproval=bool(r["requires_reapproval"]),
    )


# ---------------------------------------------------------------------------
# Collection Requests & Consignments (Aggregator)
# ---------------------------------------------------------------------------

def create_collection_request(
    lot_id: str,
    farmer_id: str,
    farmer_name: str,
    crop: str,
    grade: str,
    village: str,
    requested_qty_q: float,
    proposed_pickup_ts: str,
    destination_id: str,
    aggregator_id: str = "AGG-PMP-01",
    initiated_by: str = "farmer",
    from_name: str = "",
    offer_rate_inr_q: Optional[float] = None,
    buyer_demand_id: str = "",
    buyer_name: str = "",
    reason: str = "",
) -> CollectionRequestRecord:
    """A farmer's own request starts as REQUESTED; one started by anyone else starts as OFFERED (the farmer must say yes)."""
    now = _now_iso()
    is_offer = initiated_by != "farmer"
    with _connect() as conn:
        if is_offer:
            existing = conn.execute(
                "SELECT * FROM collection_requests WHERE lot_id = ? AND aggregator_id = ? AND buyer_demand_id = ? AND status = 'OFFERED' LIMIT 1",
                (lot_id, aggregator_id, buyer_demand_id),
            ).fetchone()
        else:
            existing = conn.execute(
                "SELECT * FROM collection_requests WHERE lot_id = ? AND status IN ('REQUESTED', 'ACCEPTED', 'PARTIALLY_ACCEPTED', 'COLLECTED') LIMIT 1",
                (lot_id,),
            ).fetchone()
        if existing:
            return CollectionRequestRecord(**dict(existing))
        rec = CollectionRequestRecord(
            request_id=_uid("COL"),
            lot_id=lot_id,
            farmer_id=farmer_id,
            farmer_name=farmer_name,
            aggregator_id=aggregator_id,
            crop=crop,
            grade=grade,
            village=village,
            requested_qty_q=round(requested_qty_q, 2),
            accepted_qty_q=0.0,
            proposed_pickup_ts=proposed_pickup_ts,
            destination_id=destination_id,
            status="OFFERED" if is_offer else "REQUESTED",
            reason=reason,
            initiated_by=initiated_by,
            from_name=from_name,
            offer_rate_inr_q=round(offer_rate_inr_q, 2) if offer_rate_inr_q is not None else None,
            buyer_demand_id=buyer_demand_id,
            buyer_name=buyer_name,
            created_at=now,
            updated_at=now,
        )
        conn.execute(
            """
            INSERT INTO collection_requests (
                request_id, lot_id, farmer_id, farmer_name, aggregator_id, crop, grade, village,
                requested_qty_q, accepted_qty_q, proposed_pickup_ts, destination_id, status, reason,
                initiated_by, from_name, offer_rate_inr_q, buyer_demand_id, buyer_name, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                rec.request_id, rec.lot_id, rec.farmer_id, rec.farmer_name, rec.aggregator_id,
                rec.crop, rec.grade, rec.village, rec.requested_qty_q, rec.accepted_qty_q,
                rec.proposed_pickup_ts, rec.destination_id, rec.status, rec.reason,
                rec.initiated_by, rec.from_name, rec.offer_rate_inr_q, rec.buyer_demand_id, rec.buyer_name,
                rec.created_at, rec.updated_at,
            ),
        )
        conn.commit()
    return rec


def list_collection_requests(farmer_id: Optional[str] = None) -> List[CollectionRequestRecord]:
    with _connect() as conn:
        if farmer_id:
            rows = conn.execute(
                "SELECT * FROM collection_requests WHERE farmer_id = ? ORDER BY created_at DESC",
                (farmer_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM collection_requests ORDER BY created_at DESC").fetchall()
    return [CollectionRequestRecord(**dict(r)) for r in rows]


COLLECTION_TRANSITIONS: Dict[str, set[str]] = {
    "OFFERED": {"ACCEPTED", "CANCELLED"},
    "REQUESTED": {"ACCEPTED", "PARTIALLY_ACCEPTED", "COLLECTED", "REJECTED", "CANCELLED"},
    "ACCEPTED": {"PARTIALLY_ACCEPTED", "COLLECTED", "REJECTED", "CANCELLED"},
    "PARTIALLY_ACCEPTED": {"ACCEPTED", "COLLECTED", "REJECTED", "CANCELLED"},
}


def update_collection_request(
    request_id: str,
    status: str,
    accepted_qty_q: Optional[float] = None,
    proposed_pickup_ts: Optional[str] = None,
    reason: str = "",
    farmer_answered: bool = False,
) -> CollectionRequestRecord:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM collection_requests WHERE request_id = ?", (request_id,)).fetchone()
        if not row:
            raise KeyError(f"Collection request {request_id} not found")
        cur = CollectionRequestRecord(**dict(row))
        if status != cur.status and status not in COLLECTION_TRANSITIONS.get(cur.status, set()):
            raise ValueError(f"Cannot change collection request from {cur.status} to {status}.")
        if accepted_qty_q is not None and accepted_qty_q <= 0 and status in ("ACCEPTED", "PARTIALLY_ACCEPTED", "COLLECTED"):
            raise ValueError("Accepted quantity must be more than 0q.")
        new_accepted = accepted_qty_q if accepted_qty_q is not None else (
            cur.requested_qty_q if status in ("ACCEPTED", "COLLECTED") and cur.accepted_qty_q == 0 else cur.accepted_qty_q
        )
        if new_accepted > cur.requested_qty_q + 1e-6:
            raise ValueError(f"Accepted quantity ({new_accepted}q) cannot exceed requested quantity ({cur.requested_qty_q}q).")
        if status == "REJECTED" and not reason.strip():
            raise ValueError("Please provide a reason when rejecting a collection request.")
        new_pickup = proposed_pickup_ts or cur.proposed_pickup_ts
        now = _now_iso()
        conn.execute(
            """
            UPDATE collection_requests
            SET status = ?, accepted_qty_q = ?, proposed_pickup_ts = ?, reason = ?, updated_at = ?,
                responded_at = CASE WHEN ? THEN ? ELSE responded_at END
            WHERE request_id = ?
            """,
            (status, round(new_accepted, 2), new_pickup, reason, now, 1 if farmer_answered else 0, now, request_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM collection_requests WHERE request_id = ?", (request_id,)).fetchone()
    return CollectionRequestRecord(**dict(updated))


def get_allocated_qty_for_lot(lot_id: str) -> float:
    with _connect() as conn:
        row = conn.execute(
            """
            SELECT COALESCE(SUM(ci.allocated_qty_q), 0.0)
            FROM consignment_items ci
            JOIN consignments c ON c.consignment_id = ci.consignment_id
            WHERE ci.lot_id = ? AND c.status != 'CANCELLED'
            """,
            (lot_id,),
        ).fetchone()
    return float(row[0] or 0.0)


def create_consignment(
    aggregator_id: str,
    destination_id: str,
    crop: str,
    grade: str,
    target_window: str,
    buyer_id: Optional[str],
    items: List[Dict[str, Any]],
    consignment_id: Optional[str] = None,
) -> ConsignmentRecord:
    now = _now_iso()
    cid = consignment_id or _uid("CON")
    total_qty = round(sum(float(i["allocated_qty_q"]) for i in items), 2)
    status = "ORDER_PENDING" if buyer_id else "READY_FOR_BUYER"

    with _connect() as conn:
        # Atomic re-check of remaining unallocated quantity inside transaction
        for item in items:
            lot_id = item["lot_id"]
            alloc = float(item["allocated_qty_q"])
            max_q = float(item["max_available_q"])
            already = conn.execute(
                """
                SELECT COALESCE(SUM(ci.allocated_qty_q), 0.0)
                FROM consignment_items ci
                JOIN consignments c ON c.consignment_id = ci.consignment_id
                WHERE ci.lot_id = ? AND c.status != 'CANCELLED'
                """,
                (lot_id,),
            ).fetchone()[0]
            if already + alloc > max_q + 1e-6:
                raise ValueError(
                    f"Lot {lot_id} only has {max(0.0, max_q - already):.2f}q available; cannot allocate {alloc:.2f}q."
                )

        conn.execute(
            """
            INSERT INTO consignments (consignment_id, aggregator_id, buyer_id, destination_id, crop, grade, target_window, status, total_qty_q, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (cid, aggregator_id, buyer_id, destination_id, crop, grade, target_window, status, total_qty, now, now),
        )
        for item in items:
            conn.execute(
                """
                INSERT INTO consignment_items (item_id, consignment_id, lot_id, farmer_id, farmer_name, allocated_qty_q, grade, pickup_status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    _uid("CIT"),
                    cid,
                    item["lot_id"],
                    item["farmer_id"],
                    item["farmer_name"],
                    round(float(item["allocated_qty_q"]), 2),
                    item.get("grade", grade),
                    "COLLECTED" if item.get("collected") else "SCHEDULED",
                    now,
                ),
            )
        conn.commit()
    return get_consignment(cid)  # type: ignore[return-value]


INELIGIBLE_PROCUREMENT_CONSIGNMENT_STATUSES = {
    "DRAFT",
    "ORDER_ACCEPTED",
    "IN_STORAGE",
    "READY_FOR_DISPATCH",
    "IN_TRANSIT",
    "DELIVERED",
    "SETTLED",
    "CANCELLED",
}


def _build_consignment_record(conn: sqlite3.Connection, row: sqlite3.Row) -> ConsignmentRecord:
    d = dict(row)
    item_rows = conn.execute(
        "SELECT * FROM consignment_items WHERE consignment_id = ? ORDER BY created_at ASC",
        (d["consignment_id"],),
    ).fetchall()
    committed_q = float(
        conn.execute(
            """
            SELECT COALESCE(SUM(agreed_qty_q), 0.0)
            FROM buyer_orders
            WHERE consignment_id = ? AND status NOT IN ('REJECTED', 'CANCELLED')
            """,
            (d["consignment_id"],),
        ).fetchone()[0]
        or 0.0
    )
    remaining_q = max(0.0, round(float(d["total_qty_q"]) - committed_q, 2))
    eligible = (d["status"] in ("READY_FOR_BUYER", "ORDER_PENDING")) and remaining_q > 0.05
    return ConsignmentRecord(
        **d,
        remaining_qty_q=remaining_q,
        procurement_eligible=eligible,
        items=[ConsignmentItemRecord(**dict(ir)) for ir in item_rows],
    )


def get_consignment(consignment_id: str) -> Optional[ConsignmentRecord]:
    with _connect() as conn:
        r = conn.execute("SELECT * FROM consignments WHERE consignment_id = ?", (consignment_id,)).fetchone()
        if not r:
            return None
        return _build_consignment_record(conn, r)


def list_consignments(lot_id: Optional[str] = None) -> List[ConsignmentRecord]:
    with _connect() as conn:
        if lot_id:
            rows = conn.execute(
                """
                SELECT DISTINCT c.* FROM consignments c
                JOIN consignment_items ci ON ci.consignment_id = c.consignment_id
                WHERE ci.lot_id = ?
                ORDER BY c.created_at DESC
                """,
                (lot_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM consignments ORDER BY created_at DESC").fetchall()
        return [_build_consignment_record(conn, r) for r in rows]


def update_consignment_status(consignment_id: str, status: str, buyer_id: Optional[str] = None) -> None:
    with _connect() as conn:
        if buyer_id is not None:
            conn.execute(
                "UPDATE consignments SET status = ?, buyer_id = ?, updated_at = ? WHERE consignment_id = ?",
                (status, buyer_id, _now_iso(), consignment_id),
            )
        else:
            conn.execute(
                "UPDATE consignments SET status = ?, updated_at = ? WHERE consignment_id = ?",
                (status, _now_iso(), consignment_id),
            )
        conn.commit()


# ---------------------------------------------------------------------------
# Buyer Orders & Settlements
# ---------------------------------------------------------------------------

def create_buyer_order(
    consignment_id: str,
    buyer_id: str,
    buyer_name: str,
    crop: str,
    agreed_qty_q: float,
    agreed_rate_inr_q: float,
    delivery_deadline: str,
    terms: str,
) -> BuyerOrderRecord:
    now = _now_iso()
    oid = _uid("ORD")
    with _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        con_row = conn.execute(
            "SELECT * FROM consignments WHERE consignment_id = ?",
            (consignment_id,),
        ).fetchone()
        if not con_row:
            raise KeyError(f"Consignment '{consignment_id}' not found")
        if con_row["status"] in INELIGIBLE_PROCUREMENT_CONSIGNMENT_STATUSES:
            raise ValueError(
                f"Consignment '{consignment_id}' ({con_row['status']}) is no longer eligible for new buyer bids."
            )
        committed_q = float(
            conn.execute(
                """
                SELECT COALESCE(SUM(agreed_qty_q), 0.0)
                FROM buyer_orders
                WHERE consignment_id = ? AND status NOT IN ('REJECTED', 'CANCELLED')
                """,
                (consignment_id,),
            ).fetchone()[0]
            or 0.0
        )
        remaining_q = max(0.0, round(float(con_row["total_qty_q"]) - committed_q, 2))
        if remaining_q <= 1e-6:
            raise ValueError(
                f"Consignment '{consignment_id}' is already fully committed to an active or completed buyer order."
            )
        if agreed_qty_q > remaining_q + 1e-6:
            raise ValueError(
                f"Requested order quantity ({agreed_qty_q:.2f}q) exceeds remaining procureable quantity ({remaining_q:.2f}q) on '{consignment_id}'."
            )
        conn.execute(
            """
            INSERT INTO buyer_orders (
                order_id, consignment_id, buyer_id, buyer_name, crop, agreed_qty_q, agreed_rate_inr_q,
                delivery_deadline, status, terms, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OFFER_PENDING', ?, ?, ?)
            """,
            (oid, consignment_id, buyer_id, buyer_name, crop, agreed_qty_q, agreed_rate_inr_q, delivery_deadline, terms, now, now),
        )
        conn.execute(
            # Only an order for everything left commits the consignment to one buyer.
            "UPDATE consignments SET buyer_id = CASE WHEN ? THEN ? ELSE buyer_id END, status = 'ORDER_PENDING', updated_at = ? WHERE consignment_id = ?",
            (agreed_qty_q >= remaining_q - 0.05, buyer_id, now, consignment_id),
        )
        conn.commit()
        r = conn.execute("SELECT * FROM buyer_orders WHERE order_id = ?", (oid,)).fetchone()
    return BuyerOrderRecord(**dict(r))


def get_buyer_order(order_id: str) -> Optional[BuyerOrderRecord]:
    with _connect() as conn:
        r = conn.execute("SELECT * FROM buyer_orders WHERE order_id = ?", (order_id,)).fetchone()
    return BuyerOrderRecord(**dict(r)) if r else None


def list_buyer_orders(
    consignment_id: Optional[str] = None,
    buyer_id: Optional[str] = None,
) -> List[BuyerOrderRecord]:
    clauses: List[str] = []
    params: List[Any] = []
    if consignment_id:
        clauses.append("consignment_id = ?")
        params.append(consignment_id)
    if buyer_id:
        clauses.append("buyer_id = ?")
        params.append(buyer_id)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with _connect() as conn:
        rows = conn.execute(
            f"SELECT * FROM buyer_orders {where} ORDER BY created_at DESC",
            tuple(params),
        ).fetchall()
    return [BuyerOrderRecord(**dict(r)) for r in rows]


def create_buyer_demand(
    buyer_id: str,
    buyer_name: str,
    crop: str,
    grade: str,
    qty_q: float,
    max_price_inr_q: float,
    destination_id: str,
    needed_by: str,
    notes: str = "",
) -> BuyerDemandRecord:
    now = _now_iso()
    did = _uid("DEM")
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO buyer_demands (
                demand_id, buyer_id, buyer_name, crop, grade, qty_q, max_price_inr_q,
                destination_id, needed_by, notes, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)
            """,
            (
                did, buyer_id, buyer_name, crop, grade, round(qty_q, 2), round(max_price_inr_q, 2),
                destination_id, needed_by, notes, now, now,
            ),
        )
        conn.commit()
        r = conn.execute("SELECT * FROM buyer_demands WHERE demand_id = ?", (did,)).fetchone()
    return BuyerDemandRecord(**dict(r))


def list_buyer_demands(buyer_id: Optional[str] = None, status: Optional[str] = None) -> List[BuyerDemandRecord]:
    clauses: List[str] = []
    params: List[Any] = []
    if buyer_id:
        clauses.append("buyer_id = ?")
        params.append(buyer_id)
    if status:
        clauses.append("status = ?")
        params.append(status)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with _connect() as conn:
        rows = conn.execute(
            f"SELECT * FROM buyer_demands {where} ORDER BY created_at DESC",
            tuple(params),
        ).fetchall()
    return [BuyerDemandRecord(**dict(r)) for r in rows]


def get_buyer_demand(demand_id: str) -> Optional[BuyerDemandRecord]:
    with _connect() as conn:
        r = conn.execute("SELECT * FROM buyer_demands WHERE demand_id = ?", (demand_id,)).fetchone()
    return BuyerDemandRecord(**dict(r)) if r else None


def update_buyer_demand(demand_id: str, status: str, notes: str = "") -> BuyerDemandRecord:
    now = _now_iso()
    with _connect() as conn:
        r = conn.execute("SELECT * FROM buyer_demands WHERE demand_id = ?", (demand_id,)).fetchone()
        if not r:
            raise KeyError(f"Buyer demand {demand_id} not found")
        conn.execute(
            "UPDATE buyer_demands SET status = ?, notes = ?, updated_at = ? WHERE demand_id = ?",
            (status, notes or r["notes"], now, demand_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM buyer_demands WHERE demand_id = ?", (demand_id,)).fetchone()
    return BuyerDemandRecord(**dict(updated))


def update_buyer_order(
    order_id: str,
    status: str,
    received_qty_q: Optional[float] = None,
    discrepancy_notes: str = "",
) -> BuyerOrderRecord:
    now = _now_iso()
    with _connect() as conn:
        r = conn.execute("SELECT * FROM buyer_orders WHERE order_id = ?", (order_id,)).fetchone()
        if not r:
            raise KeyError(f"Buyer order {order_id} not found")
        agreed_q = float(r["agreed_qty_q"])
        rec_q = received_qty_q if received_qty_q is not None else r["received_qty_q"]
        disc_q = max(0.0, round(agreed_q - float(rec_q), 2)) if rec_q is not None else float(r["discrepancy_qty_q"])
        conn.execute(
            """
            UPDATE buyer_orders
            SET status = ?, received_qty_q = ?, discrepancy_qty_q = ?, discrepancy_notes = ?, updated_at = ?
            WHERE order_id = ?
            """,
            (status, rec_q, disc_q, discrepancy_notes or r["discrepancy_notes"], now, order_id),
        )
        if status == "ACCEPTED":
            conn.execute(
                "UPDATE consignments SET status = 'ORDER_ACCEPTED', updated_at = ? WHERE consignment_id = ?",
                (now, r["consignment_id"]),
            )
        elif status in ("COMPLETED", "PARTIALLY_FULFILLED"):
            con_row = conn.execute(
                "SELECT status, total_qty_q FROM consignments WHERE consignment_id = ?", (r["consignment_id"],)
            ).fetchone()
            committed_q = float(
                conn.execute(
                    "SELECT COALESCE(SUM(agreed_qty_q), 0.0) FROM buyer_orders WHERE consignment_id = ? AND status NOT IN ('REJECTED', 'CANCELLED')",
                    (r["consignment_id"],),
                ).fetchone()[0]
            )
            open_states = {
                row[0]
                for row in conn.execute(
                    "SELECT status FROM buyer_orders WHERE consignment_id = ? AND order_id != ? AND status IN ('OFFER_PENDING', 'ACCEPTED', 'DISPUTED')",
                    (r["consignment_id"], order_id),
                ).fetchall()
            }
            has_unsold = con_row is not None and float(con_row["total_qty_q"]) - committed_q > 0.05
            new_con_status = "DELIVERED"
            if con_row is not None and con_row["status"] in ("ORDER_PENDING", "ORDER_ACCEPTED", "READY_FOR_BUYER"):
                if open_states - {"OFFER_PENDING"}:
                    new_con_status = "ORDER_ACCEPTED"
                elif open_states:
                    new_con_status = "ORDER_PENDING"
                elif has_unsold:
                    new_con_status = "READY_FOR_BUYER"
            conn.execute(
                "UPDATE consignments SET status = ?, updated_at = ? WHERE consignment_id = ?",
                (new_con_status, now, r["consignment_id"]),
            )
        elif status in ("REJECTED", "CANCELLED"):
            other_active = conn.execute(
                """
                SELECT COUNT(*) FROM buyer_orders
                WHERE consignment_id = ? AND order_id != ? AND status NOT IN ('REJECTED', 'CANCELLED')
                """,
                (r["consignment_id"], order_id),
            ).fetchone()[0]
            if other_active == 0:
                conn.execute(
                    """
                    UPDATE consignments
                    SET status = 'READY_FOR_BUYER', buyer_id = NULL, updated_at = ?
                    WHERE consignment_id = ? AND status IN ('ORDER_PENDING', 'ORDER_ACCEPTED')
                    """,
                    (now, r["consignment_id"]),
                )
        conn.commit()
        updated = conn.execute("SELECT * FROM buyer_orders WHERE order_id = ?", (order_id,)).fetchone()
    return BuyerOrderRecord(**dict(updated))


def create_settlement(
    consignment_id: str,
    order_id: str,
    transport_fee_inr: float,
    storage_fee_inr: float,
    handling_fee_inr: float,
    aggregator_commission_pct: float,
    other_deductions_inr: float,
) -> SettlementRecord:
    now = _now_iso()
    with _connect() as conn:
        existing = conn.execute(
            "SELECT settlement_id FROM settlements WHERE order_id = ? AND consignment_id = ?", (order_id, consignment_id)
        ).fetchone()
        if existing:
            return get_settlement(existing["settlement_id"])  # type: ignore[return-value]

        order_row = conn.execute("SELECT * FROM buyer_orders WHERE order_id = ?", (order_id,)).fetchone()
        if not order_row:
            raise KeyError(f"Buyer order {order_id} not found")
        if order_row["consignment_id"] != consignment_id:
            raise ValueError(f"Buyer order {order_id} does not belong to consignment {consignment_id}.")
        if order_row["status"] in ("OFFER_PENDING", "REJECTED", "CANCELLED"):
            raise ValueError(
                f"Cannot create settlement for buyer order {order_id} in status '{order_row['status']}'."
            )
        con = get_consignment(consignment_id)
        if not con or not con.items:
            raise ValueError(f"Consignment {consignment_id} has no contributing lots.")

        accepted_qty_q = float(order_row["received_qty_q"] if order_row["received_qty_q"] is not None else order_row["agreed_qty_q"])
        rate = float(order_row["agreed_rate_inr_q"])
        gross = round(accepted_qty_q * rate, 2)
        agg_comm = round(gross * (aggregator_commission_pct / 100.0), 2)
        total_ded = round(transport_fee_inr + storage_fee_inr + handling_fee_inr + agg_comm + other_deductions_inr, 2)
        net_dist = max(0.0, round(gross - total_ded, 2))

        sid = _uid("SET")
        conn.execute(
            """
            INSERT INTO settlements (
                settlement_id, consignment_id, order_id, buyer_name, accepted_qty_q, agreed_rate_inr_q,
                gross_amount_inr, transport_fee_inr, storage_fee_inr, handling_fee_inr,
                aggregator_commission_inr, other_deductions_inr, net_distributable_inr, paid_amount_inr, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0.0, 'PENDING', ?, ?)
            """,
            (
                sid, consignment_id, order_id, order_row["buyer_name"], accepted_qty_q, rate,
                gross, round(transport_fee_inr, 2), round(storage_fee_inr, 2), round(handling_fee_inr, 2),
                agg_comm, round(other_deductions_inr, 2), net_dist, now, now,
            ),
        )

        total_alloc = sum(i.allocated_qty_q for i in con.items) or 1.0
        running_net = 0.0
        for idx, item in enumerate(con.items):
            ratio = item.allocated_qty_q / total_alloc
            farmer_qty = round(accepted_qty_q * ratio, 2)
            gross_share = round(gross * ratio, 2)
            ded_share = round(total_ded * ratio, 2)
            if idx == len(con.items) - 1:
                net_due = round(max(0.0, net_dist - running_net), 2)
            else:
                net_due = round(max(0.0, net_dist * ratio), 2)
                running_net += net_due
            conn.execute(
                """
                INSERT INTO settlement_farmer_shares (
                    share_id, settlement_id, lot_id, farmer_id, farmer_name, qty_q,
                    gross_share_inr, deductions_inr, net_due_inr, paid_inr, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0.0, 'PENDING')
                """,
                (_uid("SHR"), sid, item.lot_id, item.farmer_id, item.farmer_name, farmer_qty, gross_share, ded_share, net_due),
            )
        conn.commit()
    return get_settlement(sid)  # type: ignore[return-value]


def get_settlement(settlement_id: str) -> Optional[SettlementRecord]:
    with _connect() as conn:
        r = conn.execute("SELECT * FROM settlements WHERE settlement_id = ?", (settlement_id,)).fetchone()
        if not r:
            return None
        shares = conn.execute("SELECT * FROM settlement_farmer_shares WHERE settlement_id = ?", (settlement_id,)).fetchall()
        payments = conn.execute("SELECT * FROM settlement_payments WHERE settlement_id = ? ORDER BY created_at ASC", (settlement_id,)).fetchall()
    return SettlementRecord(
        **dict(r),
        farmer_shares=[SettlementFarmerShareRecord(**dict(s)) for s in shares],
        payments=[SettlementPaymentRecord(**dict(p)) for p in payments],
    )


def list_settlements(farmer_id: Optional[str] = None) -> List[SettlementRecord]:
    with _connect() as conn:
        if farmer_id:
            rows = conn.execute(
                """
                SELECT DISTINCT s.* FROM settlements s
                JOIN settlement_farmer_shares sfs ON sfs.settlement_id = s.settlement_id
                WHERE sfs.farmer_id = ?
                ORDER BY s.created_at DESC
                """,
                (farmer_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM settlements ORDER BY created_at DESC").fetchall()
        res: List[SettlementRecord] = []
        for r in rows:
            sid = r["settlement_id"]
            if farmer_id:
                shares = conn.execute(
                    "SELECT * FROM settlement_farmer_shares WHERE settlement_id = ? AND farmer_id = ?",
                    (sid, farmer_id),
                ).fetchall()
            else:
                shares = conn.execute("SELECT * FROM settlement_farmer_shares WHERE settlement_id = ?", (sid,)).fetchall()
            payments = conn.execute("SELECT * FROM settlement_payments WHERE settlement_id = ? ORDER BY created_at ASC", (sid,)).fetchall()
            res.append(
                SettlementRecord(
                    **dict(r),
                    farmer_shares=[SettlementFarmerShareRecord(**dict(s)) for s in shares],
                    payments=[SettlementPaymentRecord(**dict(p)) for p in payments],
                )
            )
    return res


def record_settlement_payment(
    settlement_id: str,
    amount_inr: float,
    method: str,
    reference: str,
    recorded_by: str,
) -> SettlementRecord:
    if amount_inr <= 0:
        raise ValueError("Payment amount must be positive.")
    now = _now_iso()
    with _WF_LOCK:
        with _connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            r = conn.execute("SELECT * FROM settlements WHERE settlement_id = ?", (settlement_id,)).fetchone()
            if not r:
                raise KeyError(f"Settlement {settlement_id} not found")
            ord_row = conn.execute("SELECT status FROM buyer_orders WHERE order_id = ?", (r["order_id"],)).fetchone()
            ord_status = str(ord_row["status"]) if ord_row else ""
            net_due = float(r["net_distributable_inr"])
            already_paid = float(r["paid_amount_inr"])
            clean_ref = (reference or "").strip()
            if clean_ref:
                dup_ref = conn.execute(
                    "SELECT payment_id FROM settlement_payments WHERE settlement_id = ? AND reference = ?",
                    (settlement_id, clean_ref),
                ).fetchone()
                if dup_ref:
                    raise ValueError(f"Duplicate payment reference '{clean_ref}' already recorded on settlement {settlement_id}.")
            if already_paid + amount_inr > net_due + 0.5:
                raise ValueError(f"Payment ₹{amount_inr:.2f} exceeds remaining balance ₹{max(0.0, net_due - already_paid):.2f}.")
            raw_paid = round(min(net_due, already_paid + amount_inr), 2)
            new_status = "PAID" if abs(raw_paid - net_due) <= 0.5 else "PARTIALLY_PAID"
            new_paid = round(net_due, 2) if new_status == "PAID" else raw_paid
            if new_status == "PAID" and ord_status not in ("COMPLETED", "PARTIALLY_FULFILLED"):
                raise ValueError(
                    f"Final full settlement (PAID) requires delivery / buyer confirmation (order status '{ord_status}'). Only partial advances are allowed before delivery."
                )

            conn.execute(
                """
                INSERT INTO settlement_payments (payment_id, settlement_id, amount_inr, method, reference, recorded_by, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (_uid("PAY"), settlement_id, round(amount_inr, 2), method, reference, recorded_by, now),
            )
            conn.execute(
                "UPDATE settlements SET paid_amount_inr = ?, status = ?, updated_at = ? WHERE settlement_id = ?",
                (new_paid, new_status, now, settlement_id),
            )
            # Pro-rate payment across farmer shares cleanly without rounding residue
            shares = conn.execute("SELECT * FROM settlement_farmer_shares WHERE settlement_id = ?", (settlement_id,)).fetchall()
            ratio = new_paid / net_due if net_due > 0 else 1.0
            for s in shares:
                s_due = float(s["net_due_inr"])
                raw_s_paid = round(min(s_due, s_due * ratio), 2)
                s_status = "PAID" if (new_status == "PAID" or abs(raw_s_paid - s_due) <= 0.5) else ("PARTIALLY_PAID" if raw_s_paid > 0 else "PENDING")
                s_paid = round(s_due, 2) if s_status == "PAID" else raw_s_paid
                conn.execute(
                    "UPDATE settlement_farmer_shares SET paid_inr = ?, status = ? WHERE share_id = ?",
                    (s_paid, s_status, s["share_id"]),
                )
            if new_status == "PAID":
                con_row = conn.execute("SELECT total_qty_q FROM consignments WHERE consignment_id = ?", (r["consignment_id"],)).fetchone()
                total_con_q = float(con_row["total_qty_q"]) if con_row else 0.0
                committed_row = conn.execute(
                    "SELECT COALESCE(SUM(agreed_qty_q), 0) AS cq FROM buyer_orders WHERE consignment_id = ? AND status NOT IN ('REJECTED', 'CANCELLED')",
                    (r["consignment_id"],),
                ).fetchone()
                rem_con_q = max(0.0, round(total_con_q - float(committed_row["cq"] if committed_row else 0.0), 4))
                open_orders = conn.execute(
                    "SELECT COUNT(*) FROM buyer_orders WHERE consignment_id = ? AND status NOT IN ('COMPLETED', 'PARTIALLY_FULFILLED', 'REJECTED', 'CANCELLED')",
                    (r["consignment_id"],),
                ).fetchone()[0]
                if con_row is not None and rem_con_q <= 1e-6 and int(open_orders) == 0:
                    conn.execute(
                        "UPDATE consignments SET status = 'SETTLED', updated_at = ? WHERE consignment_id = ?",
                        (now, r["consignment_id"]),
                    )
            conn.commit()
    res_rec = get_settlement(settlement_id)
    assert res_rec is not None
    return res_rec


# ---------------------------------------------------------------------------
# Storage Bookings (Storage Provider)
# ---------------------------------------------------------------------------

STORAGE_BOOKING_TRANSITIONS: Dict[str, set[str]] = {
    "REQUESTED": {"APPROVED", "REJECTED", "RECEIVED_IN_STORAGE", "CANCELLED"},
    "APPROVED": {"RECEIVED_IN_STORAGE", "REJECTED", "CANCELLED"},
    "RECEIVED_IN_STORAGE": {"RELEASE_REQUESTED", "RELEASED"},
    "RELEASE_REQUESTED": {"RELEASED"},
    "RELEASED": set(),
    "REJECTED": set(),
    "CANCELLED": set(),
}


def get_reserved_qty_for_chamber(chamber_id: str) -> float:
    import inventory_service as inv

    return inv.get_chamber_reserved_qty(chamber_id)


def create_storage_booking(
    lot_id: str,
    consignment_id: Optional[str],
    farmer_id: str,
    farmer_name: str,
    hub_id: str,
    chamber_id: str,
    crop: str,
    requested_qty_q: float,
    chamber_capacity_q: float,
    chamber_occupied_q: float,
    duration_days: int,
    tariff_inr_q_day: float,
    booking_id: Optional[str] = None,
) -> StorageBookingRecord:
    import inventory_service as inv

    now = _now_iso()
    bid = booking_id or _uid("BKG")
    with _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        reserved = inv._chamber_reserved_qty_in_conn(conn, chamber_id, exclude_external_ref=bid)
        free_space = max(0.0, chamber_capacity_q - chamber_occupied_q - float(reserved))
        if requested_qty_q > free_space + 1e-6:
            raise ValueError(
                f"Chamber {chamber_id} only has {free_space:.1f}q unreserved capacity left (cannot book {requested_qty_q:.1f}q)."
            )
        rec = StorageBookingRecord(
            booking_id=bid,
            lot_id=lot_id,
            consignment_id=consignment_id,
            farmer_id=farmer_id,
            farmer_name=farmer_name,
            hub_id=hub_id,
            chamber_id=chamber_id,
            crop=crop,
            requested_qty_q=round(requested_qty_q, 2),
            duration_days=duration_days,
            tariff_inr_q_day=tariff_inr_q_day,
            status="REQUESTED",
            created_at=now,
            updated_at=now,
        )
        conn.execute(
            """
            INSERT INTO storage_bookings (
                booking_id, lot_id, consignment_id, farmer_id, farmer_name, hub_id, chamber_id, crop,
                requested_qty_q, received_qty_q, released_qty_q, duration_days, tariff_inr_q_day, status, reason, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 'REQUESTED', '', ?, ?)
            """,
            (
                rec.booking_id, rec.lot_id, rec.consignment_id, rec.farmer_id, rec.farmer_name,
                rec.hub_id, rec.chamber_id, rec.crop, rec.requested_qty_q, rec.duration_days,
                rec.tariff_inr_q_day, rec.created_at, rec.updated_at,
            ),
        )
        conn.commit()
    return rec


def get_storage_booking(booking_id: str) -> Optional[StorageBookingRecord]:
    with _connect() as conn:
        r = conn.execute("SELECT * FROM storage_bookings WHERE booking_id = ?", (booking_id,)).fetchone()
    return StorageBookingRecord(**dict(r)) if r else None


def list_storage_bookings(farmer_id: Optional[str] = None) -> List[StorageBookingRecord]:
    with _connect() as conn:
        if farmer_id:
            rows = conn.execute(
                "SELECT * FROM storage_bookings WHERE farmer_id = ? ORDER BY created_at DESC",
                (farmer_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM storage_bookings ORDER BY created_at DESC").fetchall()
    return [StorageBookingRecord(**dict(r)) for r in rows]


def update_storage_booking(
    booking_id: str,
    status: str,
    chamber_id: Optional[str] = None,
    hub_id: Optional[str] = None,
    received_qty_q: Optional[float] = None,
    released_qty_q: Optional[float] = None,
    reason: str = "",
) -> StorageBookingRecord:
    now = _now_iso()
    with _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        r = conn.execute("SELECT * FROM storage_bookings WHERE booking_id = ?", (booking_id,)).fetchone()
        if not r:
            raise KeyError(f"Storage booking {booking_id} not found")
        cur_status = str(r["status"])
        if status == cur_status and not chamber_id:
            return StorageBookingRecord(**dict(r))
        allowed_next = STORAGE_BOOKING_TRANSITIONS.get(cur_status, set())
        if status not in allowed_next:
            raise ValueError(f"Cannot transition storage booking {booking_id} from {cur_status} to {status}.")
        if status == "REJECTED" and not reason.strip():
            raise ValueError("Please provide a reason when rejecting a storage booking.")
        rec_q = received_qty_q if received_qty_q is not None else (
            float(r["requested_qty_q"]) if status == "RECEIVED_IN_STORAGE" and float(r["received_qty_q"]) == 0 else float(r["received_qty_q"])
        )
        rel_q = released_qty_q if released_qty_q is not None else (
            rec_q if status == "RELEASED" and float(r["released_qty_q"]) == 0 else float(r["released_qty_q"])
        )
        intake_ts = now if status == "RECEIVED_IN_STORAGE" else r["intake_ts"]
        release_ts = now if status == "RELEASED" else r["release_ts"]
        conn.execute(
            """
            UPDATE storage_bookings
            SET status = ?, chamber_id = ?, hub_id = ?, received_qty_q = ?, released_qty_q = ?,
                reason = ?, intake_ts = ?, release_ts = ?, updated_at = ?
            WHERE booking_id = ?
            """,
            (
                status,
                chamber_id or r["chamber_id"],
                hub_id or r["hub_id"],
                round(rec_q, 2),
                round(rel_q, 2),
                reason or r["reason"],
                intake_ts,
                release_ts,
                now,
                booking_id,
            ),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM storage_bookings WHERE booking_id = ?", (booking_id,)).fetchone()
    return StorageBookingRecord(**dict(updated))


# ---------------------------------------------------------------------------
# Transport Vehicles & Trips (Transport Provider)
# ---------------------------------------------------------------------------

def list_vehicles() -> List[TransportVehicleRecord]:
    seed_default_vehicles_if_empty()
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM transport_vehicles ORDER BY vehicle_id ASC").fetchall()
    return [TransportVehicleRecord(**{**dict(r), "available": bool(r["available"])}) for r in rows]


def create_vehicle(
    name: str,
    vehicle_type: str,
    capacity_q: float,
    cooling_type: str,
    driver_name: str,
    driver_phone: str,
    condition_note: str,
    owner_id: str = "TRN-01",
) -> TransportVehicleRecord:
    now = _now_iso()
    vid = _uid("VEH")
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO transport_vehicles (vehicle_id, owner_id, name, vehicle_type, capacity_q, cooling_type, driver_name, driver_phone, available, condition_note, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (vid, owner_id, name, vehicle_type, capacity_q, cooling_type, driver_name, driver_phone, condition_note, now),
        )
        conn.commit()
        r = conn.execute("SELECT * FROM transport_vehicles WHERE vehicle_id = ?", (vid,)).fetchone()
    return TransportVehicleRecord(**{**dict(r), "available": bool(r["available"])})


def create_trip(
    vehicle_id: str,
    driver_name: str,
    consignment_id: Optional[str],
    lot_ids: List[str],
    origin_id: str,
    destination_id: str,
    total_qty_q: float,
    freight_total_inr: float,
    eta_ts: Optional[str],
    owner_id: str = "TRN-01",
) -> TransportTripRecord:
    now = _now_iso()
    tid = _uid("TRP")
    freight_per_q = round(freight_total_inr / total_qty_q, 2) if total_qty_q > 0 else 0.0
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO transport_trips (
                trip_id, owner_id, vehicle_id, driver_name, consignment_id, lot_ids_json, origin_id, destination_id,
                total_qty_q, freight_total_inr, freight_per_q_inr, status, eta_ts, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ASSIGNED', ?, ?, ?)
            """,
            (
                tid, owner_id, vehicle_id, driver_name, consignment_id, json.dumps(lot_ids),
                origin_id, destination_id, round(total_qty_q, 2), round(freight_total_inr, 2),
                freight_per_q, eta_ts, now, now,
            ),
        )
        conn.execute("UPDATE transport_vehicles SET available = 0 WHERE vehicle_id = ?", (vehicle_id,))
        conn.commit()
        r = conn.execute("SELECT * FROM transport_trips WHERE trip_id = ?", (tid,)).fetchone()
    return _row_to_trip(r)


def _row_to_trip(r: sqlite3.Row) -> TransportTripRecord:
    d = dict(r)
    lot_ids = json.loads(d.pop("lot_ids_json") or "[]")
    return TransportTripRecord(**d, lot_ids=lot_ids)


def list_trips(lot_id: Optional[str] = None) -> List[TransportTripRecord]:
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM transport_trips ORDER BY created_at DESC").fetchall()
    trips = [_row_to_trip(r) for r in rows]
    if lot_id:
        trips = [t for t in trips if lot_id in t.lot_ids]
    return trips


def get_trip(trip_id: str) -> Optional[TransportTripRecord]:
    with _connect() as conn:
        r = conn.execute("SELECT * FROM transport_trips WHERE trip_id = ?", (trip_id,)).fetchone()
    return _row_to_trip(r) if r else None


def update_trip(
    trip_id: str,
    status: str,
    eta_ts: Optional[str] = None,
    delay_reason: str = "",
    receiver_name: str = "",
    received_qty_q: Optional[float] = None,
    discrepancy_notes: str = "",
    proof_note: str = "",
) -> TransportTripRecord:
    now = _now_iso()
    with _connect() as conn:
        r = conn.execute("SELECT * FROM transport_trips WHERE trip_id = ?", (trip_id,)).fetchone()
        if not r:
            raise KeyError(f"Trip {trip_id} not found")
        total_q = float(r["total_qty_q"])
        if status == "DELIVERED" and received_qty_q is None:
            raise ValueError("Received quantity must be recorded when confirming delivery.")
        rec_q = received_qty_q if received_qty_q is not None else r["received_qty_q"]
        disc_q = max(0.0, round(total_q - float(rec_q), 2)) if rec_q is not None else float(r["discrepancy_qty_q"])
        conn.execute(
            """
            UPDATE transport_trips
            SET status = ?, eta_ts = ?, delay_reason = ?, receiver_name = ?, received_qty_q = ?,
                discrepancy_qty_q = ?, discrepancy_notes = ?, proof_note = ?, updated_at = ?
            WHERE trip_id = ?
            """,
            (
                status,
                eta_ts if eta_ts is not None else r["eta_ts"],
                delay_reason or r["delay_reason"],
                receiver_name or r["receiver_name"],
                rec_q,
                disc_q,
                discrepancy_notes or r["discrepancy_notes"],
                proof_note or r["proof_note"],
                now,
                trip_id,
            ),
        )
        if status in ("DELIVERED", "CANCELLED", "RETURNED"):
            conn.execute("UPDATE transport_vehicles SET available = 1 WHERE vehicle_id = ?", (r["vehicle_id"],))
        conn.commit()
        updated = conn.execute("SELECT * FROM transport_trips WHERE trip_id = ?", (trip_id,)).fetchone()
    return _row_to_trip(updated)


# ---------------------------------------------------------------------------
# Operator Incidents
# ---------------------------------------------------------------------------

def create_incident(
    crisis_type: str,
    severity: str,
    target_id: str,
    affected_lot_ids: List[str],
    title: str,
    summary: str,
    consignment_id: Optional[str] = None,
    trip_id: Optional[str] = None,
    chamber_id: Optional[str] = None,
    source: str = "CORRIDOR_EVENT",
    entity_kind: str = "corridor",
    status_reason: str = "",
) -> OperatorIncidentRecord:
    now = _now_iso()
    iid = _uid("INC")
    eff_reason = status_reason or "Opened automatically by corridor event monitoring; awaiting triage or intervention."
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO operator_incidents (
                incident_id, crisis_type, severity, target_id, affected_lot_ids_json,
                consignment_id, trip_id, chamber_id, title, summary, status,
                source, entity_kind, status_reason, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?, ?, ?)
            """,
            (
                iid, crisis_type, severity, target_id, json.dumps(affected_lot_ids),
                consignment_id, trip_id, chamber_id, title, summary,
                source, entity_kind, eff_reason, now, now,
            ),
        )
        conn.commit()
        r = conn.execute("SELECT * FROM operator_incidents WHERE incident_id = ?", (iid,)).fetchone()
    return _row_to_incident(r)


def _row_to_incident(r: sqlite3.Row) -> OperatorIncidentRecord:
    d = dict(r)
    lot_ids = json.loads(d.pop("affected_lot_ids_json") or "[]")
    if not d.get("source"):
        d["source"] = "CORRIDOR_EVENT"
    if not d.get("entity_kind"):
        d["entity_kind"] = "corridor"
    if d.get("status_reason") is None:
        d["status_reason"] = ""
    return OperatorIncidentRecord(**d, affected_lot_ids=lot_ids)


def list_incidents() -> List[OperatorIncidentRecord]:
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM operator_incidents ORDER BY created_at DESC").fetchall()
    return [_row_to_incident(r) for r in rows]


def update_incident(
    incident_id: str,
    status: str,
    assigned_role: Optional[str] = None,
    assigned_action: str = "",
    rescue_tier: Optional[int] = None,
    outcome: str = "",
    status_reason: str = "",
) -> OperatorIncidentRecord:
    now = _now_iso()
    with _connect() as conn:
        r = conn.execute("SELECT * FROM operator_incidents WHERE incident_id = ?", (incident_id,)).fetchone()
        if not r:
            raise KeyError(f"Incident {incident_id} not found")
        eff_reason = status_reason
        if not eff_reason:
            if status == "RESOLVED":
                eff_reason = outcome or assigned_action or "Incident resolved and verified."
            elif status in ("TASK_ASSIGNED", "IN_PROGRESS"):
                eff_reason = assigned_action or f"Assigned intervention to {assigned_role or r['assigned_role'] or 'corridor team'}."
            else:
                eff_reason = r["status_reason"] if "status_reason" in r.keys() else ""
        conn.execute(
            """
            UPDATE operator_incidents
            SET status = ?, assigned_role = ?, assigned_action = ?, rescue_tier = ?, outcome = ?, status_reason = ?, updated_at = ?
            WHERE incident_id = ?
            """,
            (
                status,
                assigned_role or r["assigned_role"],
                assigned_action or r["assigned_action"],
                rescue_tier if rescue_tier is not None else r["rescue_tier"],
                outcome or r["outcome"],
                eff_reason,
                now,
                incident_id,
            ),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM operator_incidents WHERE incident_id = ?", (incident_id,)).fetchone()
    return _row_to_incident(updated)


# ---------------------------------------------------------------------------
# P2 Inspections, Passport Consent, Collectives, Buyer Capacities & Rescue Ops
# ---------------------------------------------------------------------------

def _row_to_inspection(r: sqlite3.Row) -> LotInspectionRecord:
    d = dict(r)
    defects = json.loads(d.pop("defects_json") or "[]")
    edible_ok = bool(d.pop("edible_ok"))
    processing_ok = bool(d.pop("processing_ok"))
    feed_ok = bool(d.pop("feed_ok"))
    return LotInspectionRecord(
        **d,
        defects=defects,
        edible_ok=edible_ok,
        processing_ok=processing_ok,
        feed_ok=feed_ok,
    )


def create_lot_inspection(
    lot_id: str,
    inspector_id: str,
    inspector_role: str,
    grade: str,
    defects: List[str],
    edible_ok: bool,
    processing_ok: bool,
    feed_ok: bool,
    temp_c: Optional[float],
    rh_pct: Optional[float],
    notes: str = "",
    source: str = "field_inspection",
    evidence_ref: str = "",
) -> LotInspectionRecord:
    now = _now_iso()
    iid = _uid("INSP")
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO lot_inspections (
                inspection_id, lot_id, inspector_id, inspector_role, grade, defects_json,
                edible_ok, processing_ok, feed_ok, temp_c, rh_pct, notes, source, evidence_ref, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                iid, lot_id, inspector_id, inspector_role, grade, json.dumps(defects),
                1 if edible_ok else 0, 1 if processing_ok else 0, 1 if feed_ok else 0,
                temp_c, rh_pct, notes, source, evidence_ref, now,
            ),
        )
        conn.commit()
        r = conn.execute("SELECT * FROM lot_inspections WHERE inspection_id = ?", (iid,)).fetchone()
    return _row_to_inspection(r)


def list_lot_inspections(lot_id: str) -> List[LotInspectionRecord]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM lot_inspections WHERE lot_id = ? ORDER BY created_at DESC",
            (lot_id,),
        ).fetchall()
    return [_row_to_inspection(r) for r in rows]


def get_passport_consent(lot_id: str) -> PassportConsentRecord:
    with _connect() as conn:
        r = conn.execute("SELECT * FROM passport_consents WHERE lot_id = ?", (lot_id,)).fetchone()
    if r is None:
        return PassportConsentRecord(
            lot_id=lot_id,
            share_farmer_name=False,
            share_village=False,
            updated_by="default_private",
            updated_at="",
        )
    return PassportConsentRecord(
        lot_id=r["lot_id"],
        share_farmer_name=bool(r["share_farmer_name"]),
        share_village=bool(r["share_village"]),
        updated_by=r["updated_by"],
        updated_at=r["updated_at"],
    )


def set_passport_consent(
    lot_id: str, share_farmer_name: bool, share_village: bool, updated_by: str
) -> PassportConsentRecord:
    now = _now_iso()
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO passport_consents (lot_id, share_farmer_name, share_village, updated_by, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(lot_id) DO UPDATE SET
                share_farmer_name = excluded.share_farmer_name,
                share_village = excluded.share_village,
                updated_by = excluded.updated_by,
                updated_at = excluded.updated_at
            """,
            (lot_id, 1 if share_farmer_name else 0, 1 if share_village else 0, updated_by, now),
        )
        conn.commit()
    return get_passport_consent(lot_id)


def _row_to_collective(conn: sqlite3.Connection, r: sqlite3.Row) -> CollectiveRecord:
    m_rows = conn.execute(
        "SELECT * FROM collective_members WHERE collective_id = ? ORDER BY member_id ASC",
        (r["collective_id"],),
    ).fetchall()
    members = [CollectiveMemberRecord(**dict(m)) for m in m_rows]
    d = dict(r)
    route_plan = json.loads(d.pop("route_plan_json") or "{}")
    return CollectiveRecord(**d, route_plan=route_plan, members=members)


def create_collective(
    organizer_id: str,
    organizer_role: str,
    title: str,
    crop: str,
    destination_id: str,
    buyer_demand_id: Optional[str],
    buyer_id: Optional[str],
    vehicle_id: Optional[str],
    members: List[Dict[str, Any]],
) -> CollectiveRecord:
    now = _now_iso()
    cid = _uid("COLV")
    target_qty = round(sum(float(m["contributed_qty_q"]) for m in members), 2)
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO collectives (
                collective_id, organizer_id, organizer_role, title, crop, destination_id,
                buyer_demand_id, buyer_id, target_qty_q, vehicle_id, status, route_plan_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', '{}', ?, ?)
            """,
            (cid, organizer_id, organizer_role, title, crop, destination_id, buyer_demand_id, buyer_id, target_qty, vehicle_id, now, now),
        )
        for m in members:
            mid = _uid("CMEM")
            cons_status = m.get("consent_status", "PENDING")
            cons_ts = now if cons_status == "CONSENTED" else None
            conn.execute(
                """
                INSERT INTO collective_members (
                    member_id, collective_id, lot_id, farmer_id, farmer_name, village,
                    contributed_qty_q, consent_status, consent_ts
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    mid, cid, m["lot_id"], m["farmer_id"], m["farmer_name"],
                    m.get("village", ""), round(float(m["contributed_qty_q"]), 2),
                    cons_status, cons_ts,
                ),
            )
        conn.commit()
        row = conn.execute("SELECT * FROM collectives WHERE collective_id = ?", (cid,)).fetchone()
        return _row_to_collective(conn, row)


def list_collectives(farmer_id: Optional[str] = None) -> List[CollectiveRecord]:
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM collectives ORDER BY created_at DESC").fetchall()
        res = [_row_to_collective(conn, r) for r in rows]
    if farmer_id:
        res = [c for c in res if any(m.farmer_id == farmer_id for m in c.members) or c.organizer_id == farmer_id]
    return res


def get_collective(collective_id: str) -> Optional[CollectiveRecord]:
    with _connect() as conn:
        r = conn.execute("SELECT * FROM collectives WHERE collective_id = ?", (collective_id,)).fetchone()
        return _row_to_collective(conn, r) if r else None


def update_collective_member_consent(
    collective_id: str, lot_id: str, consent_status: str
) -> CollectiveRecord:
    now = _now_iso()
    with _connect() as conn:
        m = conn.execute(
            "SELECT * FROM collective_members WHERE collective_id = ? AND lot_id = ?",
            (collective_id, lot_id),
        ).fetchone()
        if not m:
            raise KeyError(f"Lot '{lot_id}' is not a member of collective '{collective_id}'.")
        conn.execute(
            "UPDATE collective_members SET consent_status = ?, consent_ts = ? WHERE member_id = ?",
            (consent_status, now, m["member_id"]),
        )
        conn.execute("UPDATE collectives SET updated_at = ? WHERE collective_id = ?", (now, collective_id))
        conn.commit()
        r = conn.execute("SELECT * FROM collectives WHERE collective_id = ?", (collective_id,)).fetchone()
        return _row_to_collective(conn, r)


def update_collective_plan_and_economics(
    collective_id: str,
    vehicle_id: Optional[str],
    route_plan: Dict[str, Any],
    member_economics: Dict[str, Dict[str, float]],
    status: Optional[str] = None,
    consignment_id: Optional[str] = None,
    reset_consents_to_pending: bool = False,
) -> CollectiveRecord:
    now = _now_iso()
    with _WF_LOCK:
        with _connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            r = conn.execute("SELECT * FROM collectives WHERE collective_id = ?", (collective_id,)).fetchone()
            if not r:
                raise KeyError(f"Collective '{collective_id}' not found.")
            eff_status = status or r["status"]
            conn.execute(
                """
                UPDATE collectives
                SET vehicle_id = COALESCE(?, vehicle_id), route_plan_json = ?, status = ?, updated_at = ?
                WHERE collective_id = ?
                """,
                (vehicle_id, json.dumps(route_plan, ensure_ascii=False), eff_status, now, collective_id),
            )
            if reset_consents_to_pending:
                conn.execute(
                    """
                    UPDATE collective_members
                    SET consent_status = 'PENDING', consent_ts = NULL
                    WHERE collective_id = ? AND consent_status = 'CONSENTED'
                    """,
                    (collective_id,),
                )
            for lot_id, econ in member_economics.items():
                conn.execute(
                    """
                    UPDATE collective_members
                    SET expected_gross_inr = ?, expected_transport_inr = ?,
                        expected_other_fees_inr = ?, expected_net_inr = ?,
                        consignment_id = COALESCE(?, consignment_id)
                    WHERE collective_id = ? AND lot_id = ?
                    """,
                    (
                        round(float(econ.get("expected_gross_inr", 0.0)), 2),
                        round(float(econ.get("expected_transport_inr", 0.0)), 2),
                        round(float(econ.get("expected_other_fees_inr", 0.0)), 2),
                        round(float(econ.get("expected_net_inr", 0.0)), 2),
                        consignment_id,
                        collective_id,
                        lot_id,
                    ),
                )
            conn.commit()
            updated = conn.execute("SELECT * FROM collectives WHERE collective_id = ?", (collective_id,)).fetchone()
            return _row_to_collective(conn, updated)


def sync_buyer_capacities_from_seeds(buyers: List[Any], reset_used: bool = False) -> None:
    now = _now_iso()
    with _connect() as conn:
        for b in buyers:
            bid = str(getattr(b, "buyer_id", ""))
            tot = float(getattr(b, "intake_capacity_q", 0.0))
            if not bid:
                continue
            existing = conn.execute("SELECT * FROM buyer_capacities WHERE buyer_id = ?", (bid,)).fetchone()
            if existing is None:
                conn.execute(
                    "INSERT INTO buyer_capacities (buyer_id, total_capacity_q, used_capacity_q, updated_at) VALUES (?, ?, 0.0, ?)",
                    (bid, tot, now),
                )
            elif reset_used:
                conn.execute(
                    "UPDATE buyer_capacities SET total_capacity_q = ?, used_capacity_q = 0.0, updated_at = ? WHERE buyer_id = ?",
                    (tot, now, bid),
                )
        conn.commit()


def list_buyer_capacities() -> List[BuyerCapacityRecord]:
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM buyer_capacities ORDER BY buyer_id ASC").fetchall()
    return [
        BuyerCapacityRecord(
            buyer_id=r["buyer_id"],
            total_capacity_q=round(float(r["total_capacity_q"]), 2),
            used_capacity_q=round(float(r["used_capacity_q"]), 2),
            remaining_capacity_q=round(max(0.0, float(r["total_capacity_q"]) - float(r["used_capacity_q"])), 2),
            updated_at=r["updated_at"],
        )
        for r in rows
    ]


def adjust_buyer_capacity(buyer_id: str, delta_used_q: float) -> BuyerCapacityRecord:
    now = _now_iso()
    delta = round(float(delta_used_q), 4)
    with _WF_LOCK:
        with _connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            r = conn.execute("SELECT * FROM buyer_capacities WHERE buyer_id = ?", (buyer_id,)).fetchone()
            if r is None:
                raise KeyError(f"Buyer capacity record '{buyer_id}' not found.")
            tot = float(r["total_capacity_q"])
            cur_used = float(r["used_capacity_q"])
            nxt = round(cur_used + delta, 4)
            if nxt < -1e-6:
                nxt = 0.0
            if nxt > tot + 1e-6:
                rem = max(0.0, tot - cur_used)
                raise ValueError(f"Insufficient capacity at {buyer_id}: {rem:.1f}q remaining < {delta_used_q:.1f}q requested.")
            cur = conn.execute(
                """
                UPDATE buyer_capacities
                SET used_capacity_q = ?, updated_at = ?
                WHERE buyer_id = ? AND ? <= total_capacity_q + 1e-6
                """,
                (round(max(0.0, nxt), 4), now, buyer_id, round(max(0.0, nxt), 4)),
            )
            if cur.rowcount == 0:
                rem = max(0.0, tot - cur_used)
                raise ValueError(f"Insufficient capacity at {buyer_id}: {rem:.1f}q remaining.")
            conn.commit()
            upd = conn.execute("SELECT * FROM buyer_capacities WHERE buyer_id = ?", (buyer_id,)).fetchone()
    return BuyerCapacityRecord(
        buyer_id=upd["buyer_id"],
        total_capacity_q=round(float(upd["total_capacity_q"]), 2),
        used_capacity_q=round(float(upd["used_capacity_q"]), 2),
        remaining_capacity_q=round(max(0.0, float(upd["total_capacity_q"]) - float(upd["used_capacity_q"])), 2),
        updated_at=upd["updated_at"],
    )


def get_rescue_by_idempotency_key(idempotency_key: str) -> Optional[RescueOperationRecord]:
    clean = (idempotency_key or "").strip()
    if not clean:
        return None
    with _connect() as conn:
        row = conn.execute(
            "SELECT * FROM rescue_operations WHERE idempotency_key = ?",
            (clean,),
        ).fetchone()
    return RescueOperationRecord(**dict(row)) if row else None


def delete_rescue_operation(rescue_id: str) -> None:
    """Compensating rollback helper when downstream persistence fails mid-rescue."""
    with _WF_LOCK:
        with _connect() as conn:
            conn.execute("DELETE FROM rescue_operations WHERE rescue_id = ?", (rescue_id,))
            conn.commit()


def restore_rescue_operation(snapshot: RescueOperationRecord) -> None:
    """Restore a prior rescue_operations row snapshot after a failed state transition."""
    with _WF_LOCK:
        with _connect() as conn:
            conn.execute(
                """
                UPDATE rescue_operations
                SET status = ?,
                    notes = ?,
                    received_qty_q = ?,
                    recovered_value_inr = ?,
                    spoilage_loss_q = ?,
                    receiver_name = ?,
                    proof_note = ?,
                    receipt_idempotency_key = ?,
                    actor_id = ?,
                    responded_at = ?,
                    updated_at = ?
                WHERE rescue_id = ?
                """,
                (
                    snapshot.status,
                    snapshot.notes,
                    snapshot.received_qty_q,
                    snapshot.recovered_value_inr,
                    snapshot.spoilage_loss_q,
                    snapshot.receiver_name,
                    snapshot.proof_note,
                    getattr(snapshot, "receipt_idempotency_key", "") or "",
                    snapshot.actor_id,
                    snapshot.responded_at,
                    snapshot.updated_at,
                    snapshot.rescue_id,
                ),
            )
            conn.commit()


def create_rescue_operation(
    lot_id: str,
    tier: int,
    target_id: str,
    target_name: str,
    target_category: str,
    quantity_q: float,
    unit_price_inr_q: float,
    salvage_value_inr: float,
    loss_avoided_inr: float,
    food_saved_kg: float,
    edibility_class: str,
    status: str,
    spoilage_loss_q: float,
    actor_id: str,
    notes: str = "",
    received_qty_q: Optional[float] = None,
    recovered_value_inr: Optional[float] = None,
    receiver_name: str = "",
    proof_note: str = "",
    idempotency_key: str = "",
    suggested_by_role: str = "",
    suggested_by_id: str = "",
    suggested_by_name: str = "",
    prev_destination_id: str = "",
    prev_lot_status: str = "",
) -> RescueOperationRecord:
    now = _now_iso()
    rid = _uid("RSC")
    clean_idem = (idempotency_key or "").strip()
    with _WF_LOCK:
        with _connect() as conn:
            if clean_idem:
                existing = conn.execute(
                    "SELECT * FROM rescue_operations WHERE idempotency_key = ?",
                    (clean_idem,),
                ).fetchone()
                if existing:
                    return RescueOperationRecord(**dict(existing))
            conn.execute(
                """
                INSERT INTO rescue_operations (
                    rescue_id, lot_id, tier, target_id, target_name, target_category,
                    quantity_q, unit_price_inr_q, salvage_value_inr, loss_avoided_inr,
                    food_saved_kg, edibility_class, status, spoilage_loss_q,
                    received_qty_q, recovered_value_inr, receiver_name, proof_note,
                    idempotency_key, actor_id, notes,
                    suggested_by_role, suggested_by_id, suggested_by_name, prev_destination_id, prev_lot_status,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rid, lot_id, tier, target_id, target_name, target_category,
                    round(quantity_q, 2), round(unit_price_inr_q, 2), round(salvage_value_inr, 2),
                    round(loss_avoided_inr, 2), round(food_saved_kg, 1), edibility_class,
                    status, round(spoilage_loss_q, 2),
                    round(received_qty_q, 2) if received_qty_q is not None else None,
                    round(recovered_value_inr, 2) if recovered_value_inr is not None else None,
                    receiver_name, proof_note,
                    clean_idem, actor_id, notes,
                    suggested_by_role, suggested_by_id, suggested_by_name, prev_destination_id, prev_lot_status,
                    now, now,
                ),
            )
            conn.commit()
            r = conn.execute("SELECT * FROM rescue_operations WHERE rescue_id = ?", (rid,)).fetchone()
    return RescueOperationRecord(**dict(r))


def accept_rescue_offer(
    rescue_id: str, actor_id: str, prev_destination_id: str, prev_lot_status: str
) -> RescueOperationRecord:
    """The farmer said yes: the waiting suggestion becomes the agreed rescue, at the price the farmer saw."""
    now = _now_iso()
    with _WF_LOCK:
        with _connect() as conn:
            cur = conn.execute(
                """
                UPDATE rescue_operations
                SET status = 'APPROVED', actor_id = ?, responded_at = ?,
                    prev_destination_id = ?, prev_lot_status = ?, updated_at = ?
                WHERE rescue_id = ? AND status = 'OFFERED'
                """,
                (actor_id, now, prev_destination_id, prev_lot_status, now, rescue_id),
            )
            conn.commit()
            if cur.rowcount != 1:
                raise ValueError("This question was already answered.")
            row = conn.execute("SELECT * FROM rescue_operations WHERE rescue_id = ?", (rescue_id,)).fetchone()
    return RescueOperationRecord(**dict(row))


def close_rescue_offer(rescue_id: str, notes: str, farmer_answered: bool) -> RescueOperationRecord:
    """A suggestion ended without a yes. Nothing was held, so no stock or buyer space changes."""
    now = _now_iso()
    with _WF_LOCK:
        with _connect() as conn:
            conn.execute(
                """
                UPDATE rescue_operations
                SET status = 'CANCELLED', notes = COALESCE(NULLIF(?, ''), notes),
                    responded_at = CASE WHEN ? THEN ? ELSE responded_at END, updated_at = ?
                WHERE rescue_id = ? AND status = 'OFFERED'
                """,
                (notes, 1 if farmer_answered else 0, now, now, rescue_id),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM rescue_operations WHERE rescue_id = ?", (rescue_id,)).fetchone()
    if not row:
        raise KeyError(f"Rescue operation '{rescue_id}' not found.")
    return RescueOperationRecord(**dict(row))


def list_rescue_operations(lot_id: Optional[str] = None) -> List[RescueOperationRecord]:
    with _connect() as conn:
        if lot_id:
            rows = conn.execute(
                "SELECT * FROM rescue_operations WHERE lot_id = ? ORDER BY created_at DESC",
                (lot_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM rescue_operations ORDER BY created_at DESC").fetchall()
    return [RescueOperationRecord(**dict(r)) for r in rows]


def update_rescue_operation_status(
    rescue_id: str,
    status: str,
    notes: str = "",
    received_qty_q: Optional[float] = None,
    recovered_value_inr: Optional[float] = None,
    spoilage_loss_q: Optional[float] = None,
    receiver_name: str = "",
    proof_note: str = "",
    receipt_idempotency_key: str = "",
) -> RescueOperationRecord:
    now = _now_iso()
    clean_receipt_idem = (receipt_idempotency_key or "").strip()
    with _WF_LOCK:
        with _connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            r = conn.execute("SELECT * FROM rescue_operations WHERE rescue_id = ?", (rescue_id,)).fetchone()
            if not r:
                raise KeyError(f"Rescue operation '{rescue_id}' not found.")
            conn.execute(
                """
                UPDATE rescue_operations
                SET status = ?,
                    notes = COALESCE(NULLIF(?, ''), notes),
                    received_qty_q = COALESCE(?, received_qty_q),
                    recovered_value_inr = COALESCE(?, recovered_value_inr),
                    spoilage_loss_q = COALESCE(?, spoilage_loss_q),
                    receiver_name = COALESCE(NULLIF(?, ''), receiver_name),
                    proof_note = COALESCE(NULLIF(?, ''), proof_note),
                    receipt_idempotency_key = COALESCE(NULLIF(?, ''), receipt_idempotency_key),
                    updated_at = ?
                WHERE rescue_id = ?
                """,
                (
                    status,
                    notes,
                    round(received_qty_q, 2) if received_qty_q is not None else None,
                    round(recovered_value_inr, 2) if recovered_value_inr is not None else None,
                    round(spoilage_loss_q, 2) if spoilage_loss_q is not None else None,
                    receiver_name,
                    proof_note,
                    clean_receipt_idem,
                    now,
                    rescue_id,
                ),
            )
            conn.commit()
            upd = conn.execute("SELECT * FROM rescue_operations WHERE rescue_id = ?", (rescue_id,)).fetchone()
    return RescueOperationRecord(**dict(upd))


def list_iot_readings(
    node_id: Optional[str] = None,
    lot_id: Optional[str] = None,
    limit: int = 100,
    ascending: bool = True,
) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM iot_readings WHERE 1=1"
    params: List[Any] = []
    if node_id:
        sql += " AND node_id = ?"
        params.append(node_id)
    if lot_id:
        sql += " AND lot_id = ?"
        params.append(lot_id)
    order_dir = "ASC" if ascending else "DESC"
    sql += f" ORDER BY reading_ts {order_dir}, ingested_at {order_dir} LIMIT ?"
    params.append(max(1, min(500, int(limit))))
    with _connect() as conn:
        rows = conn.execute(sql, tuple(params)).fetchall()
    return [dict(r) for r in rows]


def get_latest_iot_for_chamber(node_id: str) -> Optional[Dict[str, Any]]:
    rows = list_iot_readings(node_id=node_id, limit=1, ascending=False)
    return rows[0] if rows else None

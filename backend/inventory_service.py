"""Unified authoritative inventory ledger and concurrency-safe reservation engine for ShelfZero 2.0 (P1)."""
from __future__ import annotations

import os
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

import workflow_store as wf_store

_TX_LOCK = threading.RLock()

ReservationResourceType = Literal[
    "listing",
    "collection",
    "consignment",
    "buyer_order",
    "storage_chamber",
    "transport_trip",
]

ReservationStatus = Literal[
    "REQUESTED",
    "APPROVED",
    "CONFIRMED",
    "ACTIVE",
    "COMPLETED",
    "REJECTED",
    "CANCELLED",
    "EXPIRED",
]

RESERVATION_TRANSITIONS: Dict[str, set[str]] = {
    "REQUESTED": {"APPROVED", "CONFIRMED", "ACTIVE", "REJECTED", "CANCELLED", "EXPIRED"},
    "APPROVED": {"CONFIRMED", "ACTIVE", "REJECTED", "CANCELLED", "EXPIRED"},
    "CONFIRMED": {"ACTIVE", "COMPLETED", "CANCELLED", "EXPIRED"},
    "ACTIVE": {"COMPLETED", "CANCELLED"},
    "COMPLETED": set(),
    "REJECTED": set(),
    "CANCELLED": set(),
    "EXPIRED": set(),
}

ACTIVE_RES_STATUSES = ("REQUESTED", "APPROVED", "CONFIRMED", "ACTIVE")
COMMERCIAL_TYPES = ("listing", "collection", "consignment")
SERVICE_TYPES = ("storage_chamber", "transport_trip")


class InventoryLotRecord(BaseModel):
    lot_id: str
    parent_lot_id: Optional[str] = None
    root_lot_id: str
    farmer_id: str
    org_id: str
    crop: str
    grade: str = "A"
    unit: str = "q"
    harvested_qty_q: float
    available_qty_q: float
    reserved_qty_q: float = 0.0
    allocated_qty_q: float = 0.0
    dispatched_qty_q: float = 0.0
    sold_qty_q: float = 0.0
    rescued_qty_q: float = 0.0
    spoilage_loss_q: float = 0.0
    returned_qty_q: float = 0.0
    current_location: str = ""
    inventory_status: str = "HARVESTED"
    created_at: str
    updated_at: str


class InventoryMovementRecord(BaseModel):
    movement_id: str
    lot_id: str
    parent_lot_id: Optional[str] = None
    reservation_id: Optional[str] = None
    plan_group_id: Optional[str] = None
    movement_type: str
    qty_delta_q: float
    before_available_q: float
    after_available_q: float
    before_reserved_q: float
    after_reserved_q: float
    before_allocated_q: float
    after_allocated_q: float
    before_dispatched_q: float
    after_dispatched_q: float
    before_sold_q: float
    after_sold_q: float
    before_rescued_q: float = 0.0
    after_rescued_q: float = 0.0
    before_spoilage_q: float
    after_spoilage_q: float
    location: str = ""
    actor_id: str
    actor_role: str
    reason: str = ""
    idempotency_key: Optional[str] = None
    created_at: str


class ReservationRecord(BaseModel):
    reservation_id: str
    plan_group_id: str
    lot_id: str
    resource_type: ReservationResourceType
    resource_id: str
    external_ref_id: str = ""
    requester_id: str
    requester_role: str
    quantity_q: float
    status: ReservationStatus
    idempotency_key: Optional[str] = None
    reason: str = ""
    created_at: str
    updated_at: str


class LotSplitRequest(BaseModel):
    split_qty_q: float = Field(..., gt=0.0)
    reason: str = Field(default="Partial lot split for downstream allocation", max_length=240)
    destination_id: Optional[str] = None


class InventoryAdjustmentRequest(BaseModel):
    adjustment_type: Literal["spoilage_loss", "returned", "quantity_correction"]
    qty_q: float = Field(..., gt=0.0)
    reason: str = Field(..., min_length=2, max_length=240)
    location: Optional[str] = None


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8].upper()}"


def _db_path() -> Path:
    return wf_store.active_db_path()


def _connect() -> sqlite3.Connection:
    p = _db_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(p), timeout=15.0, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    _init_schema(conn)
    return conn


def _init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS inventory_lots (
            lot_id TEXT PRIMARY KEY,
            parent_lot_id TEXT,
            root_lot_id TEXT NOT NULL,
            farmer_id TEXT NOT NULL,
            org_id TEXT NOT NULL,
            crop TEXT NOT NULL,
            grade TEXT NOT NULL DEFAULT 'A',
            unit TEXT NOT NULL DEFAULT 'q',
            harvested_qty_q REAL NOT NULL CHECK(harvested_qty_q >= 0),
            available_qty_q REAL NOT NULL CHECK(available_qty_q >= 0),
            reserved_qty_q REAL NOT NULL DEFAULT 0 CHECK(reserved_qty_q >= 0),
            allocated_qty_q REAL NOT NULL DEFAULT 0 CHECK(allocated_qty_q >= 0),
            dispatched_qty_q REAL NOT NULL DEFAULT 0 CHECK(dispatched_qty_q >= 0),
            sold_qty_q REAL NOT NULL DEFAULT 0 CHECK(sold_qty_q >= 0),
            rescued_qty_q REAL NOT NULL DEFAULT 0 CHECK(rescued_qty_q >= 0),
            spoilage_loss_q REAL NOT NULL DEFAULT 0 CHECK(spoilage_loss_q >= 0),
            returned_qty_q REAL NOT NULL DEFAULT 0 CHECK(returned_qty_q >= 0),
            current_location TEXT NOT NULL DEFAULT '',
            inventory_status TEXT NOT NULL DEFAULT 'HARVESTED',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_inv_lots_farmer ON inventory_lots(farmer_id);
        CREATE INDEX IF NOT EXISTS idx_inv_lots_parent ON inventory_lots(parent_lot_id);

        CREATE TABLE IF NOT EXISTS inventory_movements (
            movement_id TEXT PRIMARY KEY,
            lot_id TEXT NOT NULL,
            parent_lot_id TEXT,
            reservation_id TEXT,
            plan_group_id TEXT,
            movement_type TEXT NOT NULL,
            qty_delta_q REAL NOT NULL,
            before_available_q REAL NOT NULL,
            after_available_q REAL NOT NULL,
            before_reserved_q REAL NOT NULL,
            after_reserved_q REAL NOT NULL,
            before_allocated_q REAL NOT NULL,
            after_allocated_q REAL NOT NULL,
            before_dispatched_q REAL NOT NULL,
            after_dispatched_q REAL NOT NULL,
            before_sold_q REAL NOT NULL,
            after_sold_q REAL NOT NULL,
            before_rescued_q REAL NOT NULL DEFAULT 0,
            after_rescued_q REAL NOT NULL DEFAULT 0,
            before_spoilage_q REAL NOT NULL,
            after_spoilage_q REAL NOT NULL,
            before_returned_q REAL NOT NULL DEFAULT 0,
            after_returned_q REAL NOT NULL DEFAULT 0,
            location TEXT NOT NULL DEFAULT '',
            actor_id TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            reason TEXT NOT NULL DEFAULT '',
            idempotency_key TEXT UNIQUE,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_inv_mov_lot ON inventory_movements(lot_id, created_at);

        CREATE TABLE IF NOT EXISTS reservations (
            reservation_id TEXT PRIMARY KEY,
            plan_group_id TEXT NOT NULL,
            lot_id TEXT NOT NULL,
            resource_type TEXT NOT NULL,
            resource_id TEXT NOT NULL,
            external_ref_id TEXT NOT NULL DEFAULT '',
            requester_id TEXT NOT NULL,
            requester_role TEXT NOT NULL,
            quantity_q REAL NOT NULL CHECK(quantity_q > 0),
            status TEXT NOT NULL,
            idempotency_key TEXT UNIQUE,
            reason TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_res_lot ON reservations(lot_id, resource_type, status);
        CREATE INDEX IF NOT EXISTS idx_res_resource ON reservations(resource_type, resource_id, status);
        CREATE INDEX IF NOT EXISTS idx_res_ext ON reservations(external_ref_id);
        """
    )
    lot_cols = {r[1] for r in conn.execute("PRAGMA table_info(inventory_lots)").fetchall()}
    if "rescued_qty_q" not in lot_cols:
        conn.execute("ALTER TABLE inventory_lots ADD COLUMN rescued_qty_q REAL NOT NULL DEFAULT 0")
    cols = {r[1] for r in conn.execute("PRAGMA table_info(inventory_movements)").fetchall()}
    if "before_returned_q" not in cols:
        conn.execute("ALTER TABLE inventory_movements ADD COLUMN before_returned_q REAL NOT NULL DEFAULT 0")
    if "after_returned_q" not in cols:
        conn.execute("ALTER TABLE inventory_movements ADD COLUMN after_returned_q REAL NOT NULL DEFAULT 0")
    if "before_rescued_q" not in cols:
        conn.execute("ALTER TABLE inventory_movements ADD COLUMN before_rescued_q REAL NOT NULL DEFAULT 0")
    if "after_rescued_q" not in cols:
        conn.execute("ALTER TABLE inventory_movements ADD COLUMN after_rescued_q REAL NOT NULL DEFAULT 0")


def _round_q(val: float) -> float:
    return round(max(0.0, float(val)), 4)


def _assert_lot_balance(row: Dict[str, Any]) -> None:
    total = (
        float(row["available_qty_q"])
        + float(row["reserved_qty_q"])
        + float(row["allocated_qty_q"])
        + float(row["dispatched_qty_q"])
        + float(row["sold_qty_q"])
        + float(row.get("rescued_qty_q", 0.0))
        + float(row["spoilage_loss_q"])
    )
    harvested = float(row["harvested_qty_q"])
    if abs(total - harvested) > 0.02:
        raise ValueError(
            f"Inventory balance invariant violated for {row['lot_id']}: "
            f"buckets={total:.3f}q != harvested={harvested:.3f}q"
        )


def _record_movement(
    conn: sqlite3.Connection,
    before: Dict[str, Any],
    after: Dict[str, Any],
    movement_type: str,
    qty_delta_q: float,
    actor_id: str,
    actor_role: str,
    reason: str = "",
    reservation_id: Optional[str] = None,
    plan_group_id: Optional[str] = None,
    location: Optional[str] = None,
    idempotency_key: Optional[str] = None,
) -> InventoryMovementRecord:
    now = _now_iso()
    mid = _uid("MOV")
    loc = location if location is not None else str(after.get("current_location") or "")
    conn.execute(
        """
        INSERT INTO inventory_movements (
            movement_id, lot_id, parent_lot_id, reservation_id, plan_group_id, movement_type, qty_delta_q,
            before_available_q, after_available_q, before_reserved_q, after_reserved_q,
            before_allocated_q, after_allocated_q, before_dispatched_q, after_dispatched_q,
            before_sold_q, after_sold_q, before_rescued_q, after_rescued_q,
            before_spoilage_q, after_spoilage_q,
            before_returned_q, after_returned_q,
            location, actor_id, actor_role, reason, idempotency_key, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            mid,
            after["lot_id"],
            after.get("parent_lot_id"),
            reservation_id,
            plan_group_id,
            movement_type,
            round(float(qty_delta_q), 4),
            round(float(before["available_qty_q"]), 4),
            round(float(after["available_qty_q"]), 4),
            round(float(before["reserved_qty_q"]), 4),
            round(float(after["reserved_qty_q"]), 4),
            round(float(before["allocated_qty_q"]), 4),
            round(float(after["allocated_qty_q"]), 4),
            round(float(before["dispatched_qty_q"]), 4),
            round(float(after["dispatched_qty_q"]), 4),
            round(float(before["sold_qty_q"]), 4),
            round(float(after["sold_qty_q"]), 4),
            round(float(before.get("rescued_qty_q", 0.0)), 4),
            round(float(after.get("rescued_qty_q", 0.0)), 4),
            round(float(before["spoilage_loss_q"]), 4),
            round(float(after["spoilage_loss_q"]), 4),
            round(float(before.get("returned_qty_q", 0.0)), 4),
            round(float(after.get("returned_qty_q", 0.0)), 4),
            loc,
            actor_id,
            actor_role,
            reason,
            idempotency_key,
            now,
        ),
    )
    row = conn.execute("SELECT * FROM inventory_movements WHERE movement_id = ?", (mid,)).fetchone()
    return InventoryMovementRecord(**dict(row))


def ensure_inventory_lot(
    lot_id: str,
    farmer_id: str,
    crop: str,
    grade: str,
    quantity_q: float,
    location: str = "",
    status: str = "HARVESTED",
    org_id: Optional[str] = None,
    parent_lot_id: Optional[str] = None,
    root_lot_id: Optional[str] = None,
    actor_id: str = "system",
    actor_role: str = "operator",
    force_reset_demo: bool = False,
) -> InventoryLotRecord:
    """Idempotently register or hydrate a root inventory ledger entry for a harvest lot."""
    now = _now_iso()
    qty = _round_q(quantity_q)
    eff_org = org_id or farmer_id
    eff_root = root_lot_id or lot_id
    with _TX_LOCK:
        conn = _connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            existing = conn.execute("SELECT * FROM inventory_lots WHERE lot_id = ?", (lot_id,)).fetchone()
            if existing is not None:
                if not force_reset_demo:
                    conn.execute("COMMIT")
                    return InventoryLotRecord(**dict(existing))
                conn.execute("DELETE FROM inventory_movements WHERE lot_id = ?", (lot_id,))
                conn.execute("DELETE FROM reservations WHERE lot_id = ?", (lot_id,))
                conn.execute("DELETE FROM inventory_lots WHERE lot_id = ?", (lot_id,))

            row_dict = {
                "lot_id": lot_id,
                "parent_lot_id": parent_lot_id,
                "root_lot_id": eff_root,
                "farmer_id": farmer_id,
                "org_id": eff_org,
                "crop": crop,
                "grade": grade,
                "unit": "q",
                "harvested_qty_q": qty,
                "available_qty_q": qty,
                "reserved_qty_q": 0.0,
                "allocated_qty_q": 0.0,
                "dispatched_qty_q": 0.0,
                "sold_qty_q": 0.0,
                "rescued_qty_q": 0.0,
                "spoilage_loss_q": 0.0,
                "returned_qty_q": 0.0,
                "current_location": location,
                "inventory_status": status,
                "created_at": now,
                "updated_at": now,
            }
            conn.execute(
                """
                INSERT INTO inventory_lots (
                    lot_id, parent_lot_id, root_lot_id, farmer_id, org_id, crop, grade, unit,
                    harvested_qty_q, available_qty_q, reserved_qty_q, allocated_qty_q, dispatched_qty_q,
                    sold_qty_q, rescued_qty_q, spoilage_loss_q, returned_qty_q, current_location, inventory_status,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'q', ?, ?, 0, 0, 0, 0, 0, 0, 0, ?, ?, ?, ?)
                """,
                (
                    lot_id, parent_lot_id, eff_root, farmer_id, eff_org, crop, grade,
                    qty, qty, location, status, now, now,
                ),
            )
            zero_before = {
                "available_qty_q": 0.0,
                "reserved_qty_q": 0.0,
                "allocated_qty_q": 0.0,
                "dispatched_qty_q": 0.0,
                "sold_qty_q": 0.0,
                "spoilage_loss_q": 0.0,
            }
            _record_movement(
                conn,
                before=zero_before,
                after=row_dict,
                movement_type="HARVEST_REGISTERED",
                qty_delta_q=qty,
                actor_id=actor_id,
                actor_role=actor_role,
                reason=f"Registered {qty}q {crop} (Grade {grade})",
                location=location,
            )
            conn.execute("COMMIT")
            return InventoryLotRecord(**row_dict)
        except Exception:
            conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()


def reset_seed_inventory(seed_lot_ids: List[str], seed_resource_ids: Optional[List[str]] = None) -> None:
    """Remove non-real demo-seed inventory rows and release demo service holds upon explicit demo reset."""
    with _TX_LOCK:
        conn = _connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            if seed_lot_ids:
                placeholders = ",".join("?" for _ in seed_lot_ids)
                conn.execute(f"DELETE FROM reservations WHERE lot_id IN ({placeholders})", tuple(seed_lot_ids))
                conn.execute(f"DELETE FROM inventory_movements WHERE lot_id IN ({placeholders})", tuple(seed_lot_ids))
                conn.execute(f"DELETE FROM inventory_lots WHERE lot_id IN ({placeholders})", tuple(seed_lot_ids))
            if seed_resource_ids:
                r_placeholders = ",".join("?" for _ in seed_resource_ids)
                conn.execute(
                    f"""
                    UPDATE reservations
                    SET status = 'EXPIRED', reason = 'Demo state reset', updated_at = ?
                    WHERE resource_type IN ('storage_chamber', 'transport_trip')
                      AND resource_id IN ({r_placeholders})
                      AND status IN ('REQUESTED', 'APPROVED', 'CONFIRMED', 'ACTIVE')
                    """,
                    (_now_iso(), *seed_resource_ids),
                )
            conn.execute("COMMIT")
        except Exception:
            conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()


def get_inventory_lot(lot_id: str) -> Optional[InventoryLotRecord]:
    with _TX_LOCK:
        conn = _connect()
        try:
            r = conn.execute("SELECT * FROM inventory_lots WHERE lot_id = ?", (lot_id,)).fetchone()
            return InventoryLotRecord(**dict(r)) if r else None
        finally:
            conn.close()


def list_inventory_lots(
    farmer_id: Optional[str] = None,
    org_id: Optional[str] = None,
) -> List[InventoryLotRecord]:
    with _TX_LOCK:
        conn = _connect()
        try:
            if farmer_id:
                rows = conn.execute(
                    "SELECT * FROM inventory_lots WHERE farmer_id = ? ORDER BY created_at DESC",
                    (farmer_id,),
                ).fetchall()
            elif org_id:
                rows = conn.execute(
                    "SELECT * FROM inventory_lots WHERE org_id = ? OR farmer_id = ? ORDER BY created_at DESC",
                    (org_id, org_id),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM inventory_lots ORDER BY created_at DESC").fetchall()
            return [InventoryLotRecord(**dict(r)) for r in rows]
        finally:
            conn.close()


def list_inventory_movements(lot_id: Optional[str] = None, limit: int = 100) -> List[InventoryMovementRecord]:
    with _TX_LOCK:
        conn = _connect()
        try:
            if lot_id:
                rows = conn.execute(
                    "SELECT * FROM inventory_movements WHERE lot_id = ? ORDER BY created_at ASC LIMIT ?",
                    (lot_id, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM inventory_movements ORDER BY created_at DESC LIMIT ?",
                    (limit,),
                ).fetchall()
            return [InventoryMovementRecord(**dict(r)) for r in rows]
        finally:
            conn.close()


def list_reservations(
    lot_id: Optional[str] = None,
    resource_type: Optional[str] = None,
    resource_id: Optional[str] = None,
    external_ref_id: Optional[str] = None,
    active_only: bool = False,
) -> List[ReservationRecord]:
    clauses: List[str] = []
    params: List[Any] = []
    if lot_id:
        clauses.append("lot_id = ?")
        params.append(lot_id)
    if resource_type:
        clauses.append("resource_type = ?")
        params.append(resource_type)
    if resource_id:
        clauses.append("resource_id = ?")
        params.append(resource_id)
    if external_ref_id:
        clauses.append("external_ref_id = ?")
        params.append(external_ref_id)
    if active_only:
        clauses.append("status IN ('REQUESTED', 'APPROVED', 'CONFIRMED', 'ACTIVE')")
    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    with _TX_LOCK:
        conn = _connect()
        try:
            rows = conn.execute(
                f"SELECT * FROM reservations {where} ORDER BY created_at DESC",
                tuple(params),
            ).fetchall()
            return [ReservationRecord(**dict(r)) for r in rows]
        finally:
            conn.close()


def _update_lot_row(conn: sqlite3.Connection, row: Dict[str, Any]) -> None:
    _assert_lot_balance(row)
    conn.execute(
        """
        UPDATE inventory_lots
        SET org_id = ?, harvested_qty_q = ?, available_qty_q = ?, reserved_qty_q = ?,
            allocated_qty_q = ?, dispatched_qty_q = ?, sold_qty_q = ?, rescued_qty_q = ?,
            spoilage_loss_q = ?, returned_qty_q = ?, current_location = ?, inventory_status = ?, updated_at = ?
        WHERE lot_id = ?
        """,
        (
            row["org_id"],
            round(float(row["harvested_qty_q"]), 4),
            round(float(row["available_qty_q"]), 4),
            round(float(row["reserved_qty_q"]), 4),
            round(float(row["allocated_qty_q"]), 4),
            round(float(row["dispatched_qty_q"]), 4),
            round(float(row["sold_qty_q"]), 4),
            round(float(row.get("rescued_qty_q", 0.0)), 4),
            round(float(row["spoilage_loss_q"]), 4),
            round(float(row["returned_qty_q"]), 4),
            row["current_location"],
            row["inventory_status"],
            _now_iso(),
            row["lot_id"],
        ),
    )


def _derive_plan_group(conn: sqlite3.Connection, lot_id: str, explicit_group: Optional[str]) -> str:
    if explicit_group:
        return explicit_group
    row = conn.execute(
        """
        SELECT plan_group_id FROM reservations
        WHERE lot_id = ? AND status IN ('REQUESTED', 'APPROVED', 'CONFIRMED', 'ACTIVE')
        ORDER BY created_at DESC LIMIT 1
        """,
        (lot_id,),
    ).fetchone()
    if row and row["plan_group_id"]:
        return str(row["plan_group_id"])
    return _uid("GRP")


def _active_service_qty(conn: sqlite3.Connection, lot_id: str, service_type: str) -> float:
    row = conn.execute(
        """
        SELECT COALESCE(SUM(quantity_q), 0.0)
        FROM reservations
        WHERE lot_id = ? AND resource_type = ? AND status IN ('REQUESTED', 'APPROVED', 'CONFIRMED', 'ACTIVE')
        """,
        (lot_id, service_type),
    ).fetchone()
    return float(row[0] or 0.0)


def reserve_inventory_resource(
    lot_id: str,
    resource_type: ReservationResourceType,
    resource_id: str,
    quantity_q: float,
    requester_id: str,
    requester_role: str,
    status: ReservationStatus = "REQUESTED",
    plan_group_id: Optional[str] = None,
    external_ref_id: str = "",
    resource_capacity_q: Optional[float] = None,
    resource_occupied_q: float = 0.0,
    reason: str = "",
    idempotency_key: Optional[str] = None,
    convert_from_collections: bool = False,
    promised_only: bool = False,
    promised_to: Optional[str] = None,
) -> ReservationRecord:
    """
    Concurrency-safe unified reservation & allocation entry point.
    - Enforces idempotency_key when provided.
    - Prevents double-listing, double-booking, negative balances, or capacity overruns.
    - promised_only: a load may use only what the farmer promised (to promised_to, if given), never the open stock.
    - Links storage_chamber and transport_trip onto shared plan_group_id without double-deducting inventory.
    """
    qty = _round_q(quantity_q)
    if qty <= 0:
        raise ValueError("Reservation quantity must be positive.")

    with _TX_LOCK:
        conn = _connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            if idempotency_key:
                dup = conn.execute(
                    "SELECT * FROM reservations WHERE idempotency_key = ?",
                    (idempotency_key,),
                ).fetchone()
                if dup is not None:
                    conn.execute("COMMIT")
                    return ReservationRecord(**dict(dup))

            if external_ref_id:
                existing_ext = conn.execute(
                    "SELECT * FROM reservations WHERE external_ref_id = ? AND resource_type = ? AND status IN ('REQUESTED', 'APPROVED', 'CONFIRMED', 'ACTIVE') LIMIT 1",
                    (external_ref_id, resource_type),
                ).fetchone()
                if existing_ext is not None:
                    conn.execute("COMMIT")
                    return ReservationRecord(**dict(existing_ext))

            lot_row = conn.execute("SELECT * FROM inventory_lots WHERE lot_id = ?", (lot_id,)).fetchone()
            if lot_row is None:
                raise KeyError(f"Inventory lot '{lot_id}' not found.")
            before = dict(lot_row)
            after = dict(lot_row)

            # Check resource-level capacity atomically under BEGIN IMMEDIATE
            if resource_capacity_q is not None:
                if resource_type == "storage_chamber":
                    existing_res_q = _chamber_reserved_qty_in_conn(conn, resource_id, exclude_external_ref=external_ref_id or None)
                else:
                    existing_res_q = float(
                        conn.execute(
                            """
                            SELECT COALESCE(SUM(quantity_q), 0.0)
                            FROM reservations
                            WHERE resource_type = ? AND resource_id = ?
                              AND status IN ('REQUESTED', 'APPROVED', 'CONFIRMED', 'ACTIVE')
                            """,
                            (resource_type, resource_id),
                        ).fetchone()[0]
                        or 0.0
                    )
                free_cap = max(0.0, float(resource_capacity_q) - float(resource_occupied_q) - float(existing_res_q))
                if qty > free_cap + 1e-6:
                    raise ValueError(
                        f"Insufficient capacity on {resource_id}: {free_cap:.2f}q available < {qty:.2f}q requested."
                    )

            group_id = _derive_plan_group(conn, lot_id, plan_group_id)
            now = _now_iso()
            rid = _uid("RES")

            if resource_type in SERVICE_TYPES:
                # Storage / transport can share the same produce lifecycle, but neither can exceed physical remaining produce
                physical_left = _round_q(
                    float(before["harvested_qty_q"])
                    - float(before["sold_qty_q"])
                    - float(before.get("rescued_qty_q", 0.0))
                    - float(before["spoilage_loss_q"])
                )
                already_service = _active_service_qty(conn, lot_id, resource_type)
                if already_service + qty > physical_left + 1e-6:
                    raise ValueError(
                        f"Lot {lot_id} only has {max(0.0, physical_left - already_service):.2f}q unbooked for {resource_type.replace('_', ' ')}."
                    )
                conn.execute(
                    """
                    INSERT INTO reservations (
                        reservation_id, plan_group_id, lot_id, resource_type, resource_id, external_ref_id,
                        requester_id, requester_role, quantity_q, status, idempotency_key, reason, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        rid, group_id, lot_id, resource_type, resource_id, external_ref_id,
                        requester_id, requester_role, qty, status, idempotency_key, reason, now, now,
                    ),
                )
                _record_movement(
                    conn,
                    before=before,
                    after=after,
                    movement_type=f"{resource_type.upper()}_RESERVED",
                    qty_delta_q=qty,
                    actor_id=requester_id,
                    actor_role=requester_role,
                    reason=reason or f"Reserved {qty:.2f}q on {resource_id}",
                    reservation_id=rid,
                    plan_group_id=group_id,
                )
            elif resource_type in ("listing", "collection"):
                avail = float(before["available_qty_q"])
                if qty > avail + 1e-6:
                    raise ValueError(
                        f"Lot {lot_id} only has {avail:.2f}q available; cannot reserve {qty:.2f}q."
                    )
                after["available_qty_q"] = _round_q(avail - qty)
                after["reserved_qty_q"] = _round_q(float(before["reserved_qty_q"]) + qty)
                _update_lot_row(conn, after)
                conn.execute(
                    """
                    INSERT INTO reservations (
                        reservation_id, plan_group_id, lot_id, resource_type, resource_id, external_ref_id,
                        requester_id, requester_role, quantity_q, status, idempotency_key, reason, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        rid, group_id, lot_id, resource_type, resource_id, external_ref_id,
                        requester_id, requester_role, qty, status, idempotency_key, reason, now, now,
                    ),
                )
                _record_movement(
                    conn,
                    before=before,
                    after=after,
                    movement_type="RESERVED",
                    qty_delta_q=qty,
                    actor_id=requester_id,
                    actor_role=requester_role,
                    reason=reason or f"{resource_type} reservation {resource_id}",
                    reservation_id=rid,
                    plan_group_id=group_id,
                )
            elif resource_type == "consignment":
                # Consignment allocation draws from available_qty_q first, then converts collected/listed holds on same lot
                avail = float(before["available_qty_q"])
                from_reserved = 0.0
                if convert_from_collections or avail < qty - 1e-6:
                    convertible_rows = conn.execute(
                        """
                        SELECT reservation_id, quantity_q, status, resource_id FROM reservations
                        WHERE lot_id = ? AND resource_type IN ('collection', 'listing')
                          AND status IN ('REQUESTED', 'APPROVED', 'CONFIRMED', 'ACTIVE')
                        ORDER BY created_at ASC
                        """,
                        (lot_id,),
                    ).fetchall()
                    if promised_to is not None:
                        convertible_rows = [cr for cr in convertible_rows if str(cr["resource_id"]) == promised_to]
                    accepted_rows = [
                        cr for cr in convertible_rows
                        if str(cr["status"] or "").upper() in ("APPROVED", "CONFIRMED", "ACTIVE")
                    ]
                    requested_rows = [
                        cr for cr in convertible_rows
                        if str(cr["status"] or "").upper() == "REQUESTED"
                    ]
                    accepted_convertible = sum(float(cr["quantity_q"]) for cr in accepted_rows)
                    requested_convertible = sum(float(cr["quantity_q"]) for cr in requested_rows)
                    max_convertible = accepted_convertible + requested_convertible

                    if promised_only:
                        need_from_accepted = min(qty, accepted_convertible)
                        need_from_requested = _round_q(qty - need_from_accepted)
                    elif convert_from_collections:
                        # Convert already-accepted/collected holds into consignment allocation before touching open stock,
                        # but only draw from unaccepted REQUESTED holds if open stock cannot cover the remainder.
                        need_from_accepted = min(qty, accepted_convertible)
                        need_from_requested = max(0.0, (qty - need_from_accepted) - avail)
                    else:
                        need_from_accepted = min(max(0.0, qty - avail), accepted_convertible)
                        need_from_requested = max(0.0, (qty - avail) - need_from_accepted)

                    if need_from_requested > requested_convertible + 1e-6 or (avail + max_convertible) < qty - 1e-6:
                        raise ValueError(
                            f"Lot {lot_id} only has {avail + max_convertible:.2f}q unallocated; cannot allocate {qty:.2f}q."
                        )

                    for rows_bucket, bucket_need in ((accepted_rows, need_from_accepted), (requested_rows, need_from_requested)):
                        rem_bucket = bucket_need
                        for cr in rows_bucket:
                            if rem_bucket <= 1e-6:
                                break
                            cr_q = float(cr["quantity_q"])
                            take = min(cr_q, rem_bucket)
                            rem_bucket = _round_q(rem_bucket - take)
                            from_reserved = _round_q(from_reserved + take)
                            new_cr_q = _round_q(cr_q - take)
                            if new_cr_q <= 1e-6:
                                conn.execute(
                                    "UPDATE reservations SET status = 'COMPLETED', updated_at = ? WHERE reservation_id = ?",
                                    (now, cr["reservation_id"]),
                                )
                            else:
                                conn.execute(
                                    "UPDATE reservations SET quantity_q = ?, updated_at = ? WHERE reservation_id = ?",
                                    (new_cr_q, now, cr["reservation_id"]),
                                )
                    from_avail = _round_q(qty - from_reserved)
                else:
                    from_avail = qty

                if from_avail > avail + 1e-6:
                    raise ValueError(f"Lot {lot_id} lacks {qty:.2f}q available quantity.")

                after["available_qty_q"] = _round_q(avail - from_avail)
                after["reserved_qty_q"] = _round_q(float(before["reserved_qty_q"]) - from_reserved)
                after["allocated_qty_q"] = _round_q(float(before["allocated_qty_q"]) + qty)
                after["org_id"] = requester_id
                after["inventory_status"] = "ALLOCATED"
                _update_lot_row(conn, after)
                conn.execute(
                    """
                    INSERT INTO reservations (
                        reservation_id, plan_group_id, lot_id, resource_type, resource_id, external_ref_id,
                        requester_id, requester_role, quantity_q, status, idempotency_key, reason, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        rid, group_id, lot_id, resource_type, resource_id, external_ref_id,
                        requester_id, requester_role, qty, status, idempotency_key, reason, now, now,
                    ),
                )
                _record_movement(
                    conn,
                    before=before,
                    after=after,
                    movement_type="ALLOCATED",
                    qty_delta_q=qty,
                    actor_id=requester_id,
                    actor_role=requester_role,
                    reason=reason or f"Allocated {qty:.2f}q to consignment {resource_id}",
                    reservation_id=rid,
                    plan_group_id=group_id,
                )
            else:
                # buyer_order linked to consignment already allocated
                conn.execute(
                    """
                    INSERT INTO reservations (
                        reservation_id, plan_group_id, lot_id, resource_type, resource_id, external_ref_id,
                        requester_id, requester_role, quantity_q, status, idempotency_key, reason, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        rid, group_id, lot_id, resource_type, resource_id, external_ref_id,
                        requester_id, requester_role, qty, status, idempotency_key, reason, now, now,
                    ),
                )

            conn.execute("COMMIT")
            res_row = conn.execute("SELECT * FROM reservations WHERE reservation_id = ?", (rid,)).fetchone()
            return ReservationRecord(**dict(res_row))
        except Exception:
            conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()


def transition_reservation(
    reservation_id: Optional[str] = None,
    external_ref_id: Optional[str] = None,
    resource_type: Optional[ReservationResourceType] = None,
    new_status: ReservationStatus = "CONFIRMED",
    actor_id: str = "system",
    actor_role: str = "operator",
    quantity_q: Optional[float] = None,
    reason: str = "",
) -> Optional[ReservationRecord]:
    """Transition a reservation safely with idempotency, transition validation, and exact release on cancel/reject."""
    now = _now_iso()
    with _TX_LOCK:
        conn = _connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            if reservation_id:
                row = conn.execute("SELECT * FROM reservations WHERE reservation_id = ?", (reservation_id,)).fetchone()
            elif external_ref_id and resource_type:
                row = conn.execute(
                    "SELECT * FROM reservations WHERE external_ref_id = ? AND resource_type = ? ORDER BY created_at DESC LIMIT 1",
                    (external_ref_id, resource_type),
                ).fetchone()
            elif external_ref_id:
                row = conn.execute(
                    "SELECT * FROM reservations WHERE external_ref_id = ? ORDER BY created_at DESC LIMIT 1",
                    (external_ref_id,),
                ).fetchone()
            else:
                conn.execute("COMMIT")
                return None

            if row is None:
                conn.execute("COMMIT")
                return None

            cur_status = str(row["status"])
            if cur_status == new_status:
                conn.execute("COMMIT")
                return ReservationRecord(**dict(row))

            allowed = RESERVATION_TRANSITIONS.get(cur_status, set())
            if new_status not in allowed:
                raise ValueError(f"Invalid reservation transition {cur_status} -> {new_status} for {row['reservation_id']}")

            lot_row = conn.execute("SELECT * FROM inventory_lots WHERE lot_id = ?", (row["lot_id"],)).fetchone()
            res_qty = _round_q(float(row["quantity_q"]))
            eff_qty = _round_q(quantity_q) if quantity_q is not None else res_qty

            if lot_row is not None:
                before = dict(lot_row)
                after = dict(lot_row)
                rtype = str(row["resource_type"])

                # Cancellation/rejection/expiry restores commercial hold exactly once
                if new_status in ("REJECTED", "CANCELLED", "EXPIRED") and cur_status in ACTIVE_RES_STATUSES:
                    if rtype in ("listing", "collection"):
                        restore = min(res_qty, float(before["reserved_qty_q"]))
                        after["reserved_qty_q"] = _round_q(float(before["reserved_qty_q"]) - restore)
                        after["available_qty_q"] = _round_q(float(before["available_qty_q"]) + restore)
                        after["org_id"] = after["farmer_id"]
                        if (
                            float(after["allocated_qty_q"]) <= 1e-6
                            and float(after["dispatched_qty_q"]) <= 1e-6
                            and float(after["sold_qty_q"]) <= 1e-6
                            and float(after.get("rescued_qty_q", 0.0)) <= 1e-6
                        ):
                            after["inventory_status"] = "RESERVED" if float(after["reserved_qty_q"]) > 1e-6 else "HARVESTED"
                        _update_lot_row(conn, after)
                        _record_movement(
                            conn,
                            before=before,
                            after=after,
                            movement_type="RELEASED",
                            qty_delta_q=restore,
                            actor_id=actor_id,
                            actor_role=actor_role,
                            reason=reason or f"{rtype} {new_status.lower()}",
                            reservation_id=row["reservation_id"],
                            plan_group_id=row["plan_group_id"],
                        )
                    elif rtype == "consignment":
                        from_alloc = min(res_qty, float(before["allocated_qty_q"]))
                        rem_cancel = _round_q(res_qty - from_alloc)
                        from_disp = min(rem_cancel, float(before["dispatched_qty_q"]))
                        restored = _round_q(from_alloc + from_disp)
                        if restored + 1e-6 < res_qty and (
                            float(before["sold_qty_q"]) > 0
                            or float(before.get("rescued_qty_q", 0.0)) > 0
                            or float(before["spoilage_loss_q"]) > 0
                        ):
                            raise ValueError(
                                f"Cannot cancel consignment reservation {row['reservation_id']}: {res_qty - restored:.2f}q already sold/rescued/spoiled."
                            )
                        after["allocated_qty_q"] = _round_q(float(before["allocated_qty_q"]) - from_alloc)
                        after["dispatched_qty_q"] = _round_q(float(before["dispatched_qty_q"]) - from_disp)
                        after["available_qty_q"] = _round_q(float(before["available_qty_q"]) + restored)
                        if from_disp > 0:
                            after["returned_qty_q"] = _round_q(float(before.get("returned_qty_q", 0.0)) + from_disp)
                        after["org_id"] = after["farmer_id"]
                        if (
                            float(after["allocated_qty_q"]) <= 1e-6
                            and float(after["dispatched_qty_q"]) <= 1e-6
                            and float(after["sold_qty_q"]) <= 1e-6
                            and float(after.get("rescued_qty_q", 0.0)) <= 1e-6
                        ):
                            after["inventory_status"] = "RESERVED" if float(after["reserved_qty_q"]) > 1e-6 else "HARVESTED"
                        _update_lot_row(conn, after)
                        _record_movement(
                            conn,
                            before=before,
                            after=after,
                            movement_type="RELEASED",
                            qty_delta_q=restored,
                            actor_id=actor_id,
                            actor_role=actor_role,
                            reason=reason or "Consignment cancelled",
                            reservation_id=row["reservation_id"],
                            plan_group_id=row["plan_group_id"],
                        )
                    else:
                        _record_movement(
                            conn,
                            before=before,
                            after=after,
                            movement_type=f"{rtype.upper()}_RELEASED",
                            qty_delta_q=res_qty,
                            actor_id=actor_id,
                            actor_role=actor_role,
                            reason=reason or f"{rtype} {new_status.lower()}",
                            reservation_id=row["reservation_id"],
                            plan_group_id=row["plan_group_id"],
                        )
                elif new_status == "COMPLETED" and rtype == "listing":
                    # Sale completed on listing -> shift reserved (or available) into sold + spoilage discrepancy if partial
                    from_res = min(res_qty, float(before["reserved_qty_q"]))
                    after["reserved_qty_q"] = _round_q(float(before["reserved_qty_q"]) - from_res)
                    sold_q = min(res_qty, eff_qty)
                    loss_q = _round_q(max(0.0, from_res - sold_q))
                    after["sold_qty_q"] = _round_q(float(before["sold_qty_q"]) + sold_q)
                    after["spoilage_loss_q"] = _round_q(float(before["spoilage_loss_q"]) + loss_q)
                    after["inventory_status"] = "SOLD"
                    _update_lot_row(conn, after)
                    _record_movement(
                        conn,
                        before=before,
                        after=after,
                        movement_type="SOLD",
                        qty_delta_q=sold_q,
                        actor_id=actor_id,
                        actor_role=actor_role,
                        reason=reason or f"Sold {sold_q:.2f}q via listing {row['external_ref_id']}",
                        reservation_id=row["reservation_id"],
                        plan_group_id=row["plan_group_id"],
                    )
                    # Expire unconfirmed service holds if no physical produce remains on the lot
                    rem_phys = _round_q(
                        float(after["harvested_qty_q"])
                        - float(after["sold_qty_q"])
                        - float(after.get("rescued_qty_q", 0.0))
                        - float(after["spoilage_loss_q"])
                    )
                    if rem_phys <= 1e-6:
                        conn.execute(
                            """
                            UPDATE reservations
                            SET status = 'EXPIRED', reason = 'Physical stock depleted upon sale', updated_at = ?
                            WHERE lot_id = ? AND resource_type IN ('storage_chamber', 'transport_trip')
                              AND status = 'REQUESTED'
                            """,
                            (now, row["lot_id"]),
                        )
                elif new_status == "ACTIVE" and rtype in ("collection", "listing"):
                    # Partial collection: release unused reserved slice back to available_qty_q!
                    release_unused = _round_q(max(0.0, res_qty - eff_qty))
                    if release_unused > 0:
                        rel = min(release_unused, float(before["reserved_qty_q"]))
                        after["reserved_qty_q"] = _round_q(float(before["reserved_qty_q"]) - rel)
                        after["available_qty_q"] = _round_q(float(before["available_qty_q"]) + rel)
                        res_qty = eff_qty
                    after["org_id"] = actor_id if actor_role == "aggregator" else after["org_id"]
                    after["inventory_status"] = "COLLECTED"
                    _update_lot_row(conn, after)
                    _record_movement(
                        conn,
                        before=before,
                        after=after,
                        movement_type="COLLECTED_IN_STOCK",
                        qty_delta_q=res_qty,
                        actor_id=actor_id,
                        actor_role=actor_role,
                        reason=reason or f"Collected {res_qty:.2f}q into custodial stock",
                        reservation_id=row["reservation_id"],
                        plan_group_id=row["plan_group_id"],
                    )

            conn.execute(
                """
                UPDATE reservations
                SET status = ?, quantity_q = ?, reason = COALESCE(NULLIF(?, ''), reason), updated_at = ?
                WHERE reservation_id = ?
                """,
                (new_status, res_qty, reason, now, row["reservation_id"]),
            )
            conn.execute("COMMIT")
            updated = conn.execute("SELECT * FROM reservations WHERE reservation_id = ?", (row["reservation_id"],)).fetchone()
            return ReservationRecord(**dict(updated))
        except Exception:
            conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()


def record_dispatch_and_delivery(
    lot_id: str,
    phase: Literal["DISPATCHED", "DELIVERED", "RETURNED"],
    qty_q: float,
    actor_id: str,
    actor_role: str,
    location: str = "",
    received_qty_q: Optional[float] = None,
    returned_qty_q: float = 0.0,
    reason: str = "",
    plan_group_id: Optional[str] = None,
    delivery_outcome: Literal["SOLD", "RESCUED"] = "SOLD",
) -> Optional[InventoryLotRecord]:
    """Update inventory lot balances monotonically when lots dispatch, deliver, suffer spoilage discrepancy, or return."""
    qty = _round_q(qty_q)
    with _TX_LOCK:
        conn = _connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT * FROM inventory_lots WHERE lot_id = ?", (lot_id,)).fetchone()
            if row is None:
                conn.execute("COMMIT")
                return None
            before = dict(row)
            after = dict(row)

            if phase == "DISPATCHED":
                from_alloc = min(qty, float(before["allocated_qty_q"]))
                rem = _round_q(qty - from_alloc)
                from_res = min(rem, float(before["reserved_qty_q"]))
                rem = _round_q(rem - from_res)
                from_avail = min(rem, float(before["available_qty_q"]))
                moved = _round_q(from_alloc + from_res + from_avail)
                after["allocated_qty_q"] = _round_q(float(before["allocated_qty_q"]) - from_alloc)
                after["reserved_qty_q"] = _round_q(float(before["reserved_qty_q"]) - from_res)
                after["available_qty_q"] = _round_q(float(before["available_qty_q"]) - from_avail)
                after["dispatched_qty_q"] = _round_q(float(before["dispatched_qty_q"]) + moved)
                after["inventory_status"] = "IN_TRANSIT"
                if location:
                    after["current_location"] = location
                _update_lot_row(conn, after)
                _record_movement(
                    conn, before, after, "DISPATCHED", moved, actor_id, actor_role,
                    reason or f"Dispatched {moved:.2f}q to {location}", plan_group_id=plan_group_id, location=location,
                )
            elif phase == "DELIVERED":
                dispatched = float(before["dispatched_qty_q"])
                alloc = float(before["allocated_qty_q"])
                res = float(before["reserved_qty_q"])
                avail = float(before["available_qty_q"])
                base_qty = min(qty, dispatched + alloc + res + avail)
                take_disp = min(base_qty, dispatched)
                rem = _round_q(base_qty - take_disp)
                take_alloc = min(rem, alloc)
                rem = _round_q(rem - take_alloc)
                take_res = min(rem, res)
                rem = _round_q(rem - take_res)
                take_avail = min(rem, avail)
                total_taken = _round_q(take_disp + take_alloc + take_res + take_avail)

                rec_q = _round_q(received_qty_q) if received_qty_q is not None else total_taken
                rec_q = min(total_taken, rec_q)
                leftover_q = _round_q(max(0.0, total_taken - rec_q))
                ret_q = min(leftover_q, _round_q(returned_qty_q))
                spoilage_q = _round_q(max(0.0, leftover_q - ret_q))

                after["dispatched_qty_q"] = _round_q(dispatched - take_disp)
                after["allocated_qty_q"] = _round_q(alloc - take_alloc)
                after["reserved_qty_q"] = _round_q(res - take_res)
                after["available_qty_q"] = _round_q((avail - take_avail) + ret_q)
                after["returned_qty_q"] = _round_q(float(before.get("returned_qty_q", 0.0)) + ret_q)
                if delivery_outcome == "RESCUED":
                    after["rescued_qty_q"] = _round_q(float(before.get("rescued_qty_q", 0.0)) + rec_q)
                    mv_type = "RESCUED_DELIVERED"
                else:
                    after["sold_qty_q"] = _round_q(float(before["sold_qty_q"]) + rec_q)
                    mv_type = "DELIVERED"
                after["spoilage_loss_q"] = _round_q(float(before["spoilage_loss_q"]) + spoilage_q)
                rem_active = _round_q(
                    float(after["available_qty_q"])
                    + float(after["reserved_qty_q"])
                    + float(after["allocated_qty_q"])
                    + float(after["dispatched_qty_q"])
                )
                if ret_q > 0:
                    after["inventory_status"] = "PARTIALLY_RETURNED"
                elif rem_active > 1e-6:
                    after["inventory_status"] = "PARTIALLY_RESCUED" if delivery_outcome == "RESCUED" else "PARTIALLY_DELIVERED"
                else:
                    after["inventory_status"] = "RESCUED" if delivery_outcome == "RESCUED" else "DELIVERED"
                if location:
                    after["current_location"] = location
                _update_lot_row(conn, after)
                _record_movement(
                    conn, before, after, mv_type, rec_q, actor_id, actor_role,
                    reason or f"{'Rescued' if delivery_outcome == 'RESCUED' else 'Delivered'} {rec_q:.2f}q (returned {ret_q:.2f}q, loss {spoilage_q:.2f}q)",
                    plan_group_id=plan_group_id, location=location,
                )
            elif phase == "RETURNED":
                ret = min(qty, float(before["dispatched_qty_q"]))
                after["dispatched_qty_q"] = _round_q(float(before["dispatched_qty_q"]) - ret)
                after["available_qty_q"] = _round_q(float(before["available_qty_q"]) + ret)
                after["returned_qty_q"] = _round_q(float(before["returned_qty_q"]) + ret)
                after["inventory_status"] = "RETURNED"
                _update_lot_row(conn, after)
                _record_movement(
                    conn, before, after, "RETURNED", ret, actor_id, actor_role,
                    reason or f"Returned {ret:.2f}q back to available stock",
                    plan_group_id=plan_group_id, location=location,
                )

            conn.execute("COMMIT")
            updated = conn.execute("SELECT * FROM inventory_lots WHERE lot_id = ?", (lot_id,)).fetchone()
            return InventoryLotRecord(**dict(updated))
        except Exception:
            conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()


def split_inventory_lot(
    parent_lot_id: str,
    split_qty_q: float,
    actor_id: str,
    actor_role: str,
    reason: str = "Partial lot split",
    child_lot_id: Optional[str] = None,
) -> tuple[InventoryLotRecord, InventoryLotRecord]:
    """Split available quantity out of a parent lot into an independently trackable child lot."""
    qty = _round_q(split_qty_q)
    if qty <= 0:
        raise ValueError("Split quantity must be positive.")
    now = _now_iso()
    with _TX_LOCK:
        conn = _connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            parent_row = conn.execute("SELECT * FROM inventory_lots WHERE lot_id = ?", (parent_lot_id,)).fetchone()
            if parent_row is None:
                raise KeyError(f"Parent lot '{parent_lot_id}' not found.")
            before_p = dict(parent_row)
            avail = float(before_p["available_qty_q"])
            if qty >= avail - 1e-6:
                raise ValueError(
                    f"Split quantity ({qty:.2f}q) must be strictly less than parent available quantity ({avail:.2f}q)."
                )

            after_p = dict(before_p)
            after_p["harvested_qty_q"] = _round_q(float(before_p["harvested_qty_q"]) - qty)
            after_p["available_qty_q"] = _round_q(avail - qty)
            _update_lot_row(conn, after_p)

            suffix_count = conn.execute(
                "SELECT COUNT(*) FROM inventory_lots WHERE parent_lot_id = ?",
                (parent_lot_id,),
            ).fetchone()[0]
            new_child_id = child_lot_id or f"{parent_lot_id}-S{int(suffix_count) + 1}"
            child_dict = {
                "lot_id": new_child_id,
                "parent_lot_id": parent_lot_id,
                "root_lot_id": before_p["root_lot_id"],
                "farmer_id": before_p["farmer_id"],
                "org_id": before_p["org_id"],
                "crop": before_p["crop"],
                "grade": before_p["grade"],
                "unit": "q",
                "harvested_qty_q": qty,
                "available_qty_q": qty,
                "reserved_qty_q": 0.0,
                "allocated_qty_q": 0.0,
                "dispatched_qty_q": 0.0,
                "sold_qty_q": 0.0,
                "rescued_qty_q": 0.0,
                "spoilage_loss_q": 0.0,
                "returned_qty_q": 0.0,
                "current_location": before_p["current_location"],
                "inventory_status": before_p["inventory_status"],
                "created_at": now,
                "updated_at": now,
            }
            conn.execute(
                """
                INSERT INTO inventory_lots (
                    lot_id, parent_lot_id, root_lot_id, farmer_id, org_id, crop, grade, unit,
                    harvested_qty_q, available_qty_q, reserved_qty_q, allocated_qty_q, dispatched_qty_q,
                    sold_qty_q, rescued_qty_q, spoilage_loss_q, returned_qty_q, current_location, inventory_status,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'q', ?, ?, 0, 0, 0, 0, 0, 0, 0, ?, ?, ?, ?)
                """,
                (
                    new_child_id, parent_lot_id, before_p["root_lot_id"], before_p["farmer_id"],
                    before_p["org_id"], before_p["crop"], before_p["grade"], qty, qty,
                    before_p["current_location"], before_p["inventory_status"], now, now,
                ),
            )
            _record_movement(
                conn,
                before=before_p,
                after=after_p,
                movement_type="SPLIT_OUT",
                qty_delta_q=-qty,
                actor_id=actor_id,
                actor_role=actor_role,
                reason=f"Split {qty:.2f}q to child lot {new_child_id}: {reason}",
            )
            zero_before = {
                "available_qty_q": 0.0,
                "reserved_qty_q": 0.0,
                "allocated_qty_q": 0.0,
                "dispatched_qty_q": 0.0,
                "sold_qty_q": 0.0,
                "spoilage_loss_q": 0.0,
            }
            _record_movement(
                conn,
                before=zero_before,
                after=child_dict,
                movement_type="SPLIT_IN",
                qty_delta_q=qty,
                actor_id=actor_id,
                actor_role=actor_role,
                reason=f"Created child lot from {parent_lot_id}: {reason}",
            )
            conn.execute("COMMIT")
            return InventoryLotRecord(**after_p), InventoryLotRecord(**child_dict)
        except Exception:
            conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()


def adjust_inventory_lot(
    lot_id: str,
    adjustment_type: Literal["spoilage_loss", "returned", "quantity_correction"],
    qty_q: float,
    reason: str,
    actor_id: str,
    actor_role: str,
    location: Optional[str] = None,
) -> InventoryLotRecord:
    qty = _round_q(qty_q)
    if qty <= 0:
        raise ValueError("Adjustment quantity must be positive.")
    with _TX_LOCK:
        conn = _connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT * FROM inventory_lots WHERE lot_id = ?", (lot_id,)).fetchone()
            if row is None:
                raise KeyError(f"Inventory lot '{lot_id}' not found.")
            before = dict(row)
            after = dict(row)

            if adjustment_type == "spoilage_loss":
                avail = float(before["available_qty_q"])
                if qty > avail + 1e-6:
                    raise ValueError(f"Cannot record {qty:.2f}q spoilage loss against only {avail:.2f}q available.")
                after["available_qty_q"] = _round_q(avail - qty)
                after["spoilage_loss_q"] = _round_q(float(before["spoilage_loss_q"]) + qty)
                mtype = "SPOILAGE_ADJUSTMENT"
            elif adjustment_type == "returned":
                disp = float(before["dispatched_qty_q"])
                if qty > disp + 1e-6:
                    raise ValueError(f"Cannot return {qty:.2f}q when only {disp:.2f}q is dispatched.")
                after["dispatched_qty_q"] = _round_q(disp - qty)
                after["available_qty_q"] = _round_q(float(before["available_qty_q"]) + qty)
                after["returned_qty_q"] = _round_q(float(before["returned_qty_q"]) + qty)
                mtype = "RETURNED"
            else:
                after["harvested_qty_q"] = _round_q(float(before["harvested_qty_q"]) + qty)
                after["available_qty_q"] = _round_q(float(before["available_qty_q"]) + qty)
                mtype = "QUANTITY_ADJUSTED"

            if location:
                after["current_location"] = location
            _update_lot_row(conn, after)
            _record_movement(
                conn,
                before=before,
                after=after,
                movement_type=mtype,
                qty_delta_q=qty if adjustment_type != "spoilage_loss" else -qty,
                actor_id=actor_id,
                actor_role=actor_role,
                reason=reason,
                location=location,
            )
            conn.execute("COMMIT")
            return InventoryLotRecord(**after)
        except Exception:
            conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()


def update_lot_grade(lot_id: str, grade: str) -> None:
    with _TX_LOCK:
        conn = _connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            conn.execute(
                "UPDATE inventory_lots SET grade = ?, updated_at = ? WHERE lot_id = ?",
                (grade, _now_iso(), lot_id),
            )
            conn.execute("COMMIT")
        except Exception:
            conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()


def get_max_lot_seq(prefix: str = "LOT-NSK-") -> int:
    with _TX_LOCK:
        conn = _connect()
        try:
            rows = conn.execute(
                "SELECT lot_id FROM inventory_lots WHERE lot_id LIKE ?",
                (f"{prefix}%",),
            ).fetchall()
            max_n = 300
            for (lid,) in rows:
                try:
                    n = int(str(lid).split("-")[-1])
                    if n > max_n:
                        max_n = n
                except ValueError:
                    pass
            return max_n
        finally:
            conn.close()


def _chamber_reserved_qty_in_conn(
    conn: sqlite3.Connection,
    chamber_id: str,
    exclude_external_ref: Optional[str] = None,
) -> float:
    params: list[Any] = [chamber_id]
    excl_res = ""
    if exclude_external_ref:
        excl_res = " AND external_ref_id != ?"
        params.append(exclude_external_ref)
    res_q = float(
        conn.execute(
            f"""
            SELECT COALESCE(SUM(quantity_q), 0.0)
            FROM reservations
            WHERE resource_type = 'storage_chamber' AND resource_id = ?
              AND status IN ('REQUESTED', 'APPROVED', 'CONFIRMED'){excl_res}
            """,
            tuple(params),
        ).fetchone()[0]
        or 0.0
    )
    unbacked_sb_q = 0.0
    has_sb = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='storage_bookings'"
    ).fetchone()
    if has_sb:
        sb_params: list[Any] = [chamber_id]
        sb_excl = ""
        if exclude_external_ref:
            sb_excl = " AND sb.booking_id != ?"
            sb_params.append(exclude_external_ref)
        unbacked_sb_q = float(
            conn.execute(
                f"""
                SELECT COALESCE(SUM(sb.requested_qty_q), 0.0)
                FROM storage_bookings sb
                WHERE sb.chamber_id = ? AND sb.status IN ('REQUESTED', 'APPROVED'){sb_excl}
                  AND NOT EXISTS (
                      SELECT 1 FROM reservations r
                      WHERE r.external_ref_id = sb.booking_id AND r.resource_type = 'storage_chamber'
                  )
                """,
                tuple(sb_params),
            ).fetchone()[0]
            or 0.0
        )
    return round(res_q + unbacked_sb_q, 4)


def get_chamber_reserved_qty(chamber_id: str, exclude_external_ref: Optional[str] = None) -> float:
    with _TX_LOCK:
        conn = _connect()
        try:
            _init_schema(conn)
            return _chamber_reserved_qty_in_conn(conn, chamber_id, exclude_external_ref=exclude_external_ref)
        finally:
            conn.close()


def get_chamber_active_lot_quantities(chamber_id: str) -> Dict[str, float]:
    """Return active stored lot_id -> quantity_q held inside a storage chamber."""
    with _TX_LOCK:
        conn = _connect()
        try:
            _init_schema(conn)
            rows = conn.execute(
                """
                SELECT lot_id, COALESCE(SUM(quantity_q), 0.0) AS qty
                FROM reservations
                WHERE resource_type = 'storage_chamber' AND resource_id = ? AND status = 'ACTIVE'
                GROUP BY lot_id
                """,
                (chamber_id,),
            ).fetchall()
            return {str(r["lot_id"]): round(float(r["qty"] or 0.0), 4) for r in rows}
        finally:
            conn.close()


def get_chamber_capacity_summary(
    chamber_id: str,
    capacity_q: float,
    occupied_q: float = 0.0,
    exclude_external_ref: Optional[str] = None,
) -> Dict[str, float]:
    reserved_q = round(get_chamber_reserved_qty(chamber_id, exclude_external_ref=exclude_external_ref), 2)
    occ = round(max(0.0, float(occupied_q)), 2)
    cap = round(max(0.0, float(capacity_q)), 2)
    avail = round(max(0.0, cap - occ - reserved_q), 2)
    return {
        "capacity_q": cap,
        "occupied_q": occ,
        "reserved_q": reserved_q,
        "available_q": avail,
    }


def reassign_storage_reservation_chamber(
    external_ref_id: str,
    new_chamber_id: str,
    new_capacity_q: float,
    new_occupied_q: float,
) -> None:
    """Atomically verify target chamber capacity & reassign a pending/approved storage reservation."""
    with _TX_LOCK:
        conn = _connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                """
                SELECT * FROM reservations
                WHERE external_ref_id = ? AND resource_type = 'storage_chamber'
                  AND status IN ('REQUESTED', 'APPROVED', 'CONFIRMED')
                ORDER BY created_at DESC LIMIT 1
                """,
                (external_ref_id,),
            ).fetchone()
            if row is None:
                conn.execute("COMMIT")
                return
            if row["resource_id"] == new_chamber_id:
                conn.execute("COMMIT")
                return
            qty = float(row["quantity_q"])
            existing_target_res = _chamber_reserved_qty_in_conn(conn, new_chamber_id, exclude_external_ref=external_ref_id)
            free_cap = max(0.0, float(new_capacity_q) - float(new_occupied_q) - existing_target_res)
            if qty > free_cap + 1e-6:
                raise ValueError(
                    f"Insufficient capacity on {new_chamber_id}: {free_cap:.2f}q available < {qty:.2f}q requested."
                )
            conn.execute(
                "UPDATE reservations SET resource_id = ?, updated_at = ? WHERE reservation_id = ?",
                (new_chamber_id, _now_iso(), row["reservation_id"]),
            )
            conn.execute("COMMIT")
        except Exception:
            conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()


def audit_inventory_invariants(lot_id: Optional[str] = None) -> Dict[str, Any]:
    """Verify conservation, non-negativity, and cumulative return invariants across inventory_lots."""
    with _TX_LOCK:
        conn = _connect()
        try:
            if lot_id:
                rows = conn.execute("SELECT * FROM inventory_lots WHERE lot_id = ?", (lot_id,)).fetchall()
            else:
                rows = conn.execute("SELECT * FROM inventory_lots ORDER BY created_at DESC").fetchall()
            violations: List[Dict[str, Any]] = []
            for r in rows:
                d = dict(r)
                try:
                    _assert_lot_balance(d)
                except ValueError as exc:
                    violations.append({"lot_id": d["lot_id"], "error": str(exc)})
                for field in (
                    "harvested_qty_q", "available_qty_q", "reserved_qty_q",
                    "allocated_qty_q", "dispatched_qty_q", "sold_qty_q",
                    "rescued_qty_q", "spoilage_loss_q", "returned_qty_q",
                ):
                    if float(d.get(field, 0.0)) < -1e-6:
                        violations.append({"lot_id": d["lot_id"], "error": f"Negative {field}={d.get(field)}"})
            return {
                "checked_lots": len(rows),
                "all_valid": len(violations) == 0,
                "violations": violations,
            }
        finally:
            conn.close()


def restore_lot_snapshot(
    snapshot: InventoryLotRecord,
    *,
    cancel_external_ref_id: Optional[str] = None,
    restore_external_ref_status: Optional[tuple[str, str]] = None,
    expected_updated_at: Optional[str] = None,
) -> None:
    """Compensating atomic rollback helper when a downstream multi-store operation fails mid-transaction.

    When `expected_updated_at` is provided, refuses to overwrite newer concurrent commits.
    """
    with _TX_LOCK:
        conn = _connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            if expected_updated_at is not None:
                cur_row = conn.execute(
                    "SELECT updated_at FROM inventory_lots WHERE lot_id = ?",
                    (snapshot.lot_id,),
                ).fetchone()
                if cur_row is not None and str(cur_row["updated_at"]) != str(expected_updated_at):
                    raise ValueError(
                        f"Concurrent inventory update detected on {snapshot.lot_id}; refusing stale snapshot rollback."
                    )
            cur = conn.execute(
                """
                UPDATE inventory_lots
                SET org_id = ?, harvested_qty_q = ?, available_qty_q = ?, reserved_qty_q = ?,
                    allocated_qty_q = ?, dispatched_qty_q = ?, sold_qty_q = ?, rescued_qty_q = ?,
                    spoilage_loss_q = ?, returned_qty_q = ?, current_location = ?, inventory_status = ?, updated_at = ?
                WHERE lot_id = ?
                """ + (" AND updated_at = ?" if expected_updated_at is not None else ""),
                (
                    snapshot.org_id,
                    round(float(snapshot.harvested_qty_q), 4),
                    round(float(snapshot.available_qty_q), 4),
                    round(float(snapshot.reserved_qty_q), 4),
                    round(float(snapshot.allocated_qty_q), 4),
                    round(float(snapshot.dispatched_qty_q), 4),
                    round(float(snapshot.sold_qty_q), 4),
                    round(float(snapshot.rescued_qty_q), 4),
                    round(float(snapshot.spoilage_loss_q), 4),
                    round(float(snapshot.returned_qty_q), 4),
                    snapshot.current_location,
                    snapshot.inventory_status,
                    _now_iso(),
                    snapshot.lot_id,
                    *( (expected_updated_at,) if expected_updated_at is not None else () ),
                ),
            )
            if cur.rowcount == 0:
                raise ValueError(f"Could not roll back {snapshot.lot_id}: version conflict or missing row.")
            if cancel_external_ref_id:
                conn.execute(
                    """
                    UPDATE reservations
                    SET status = 'CANCELLED', reason = 'Rolled back after downstream failure', updated_at = ?
                    WHERE external_ref_id = ? AND status IN ('REQUESTED', 'APPROVED', 'CONFIRMED', 'ACTIVE')
                    """,
                    (_now_iso(), cancel_external_ref_id),
                )
            if restore_external_ref_status:
                ext_ref, prev_status = restore_external_ref_status
                conn.execute(
                    """
                    UPDATE reservations
                    SET status = ?, updated_at = ?
                    WHERE reservation_id = (
                        SELECT reservation_id FROM reservations WHERE external_ref_id = ? ORDER BY created_at DESC LIMIT 1
                    )
                    """,
                    (prev_status, _now_iso(), ext_ref),
                )
            conn.commit()
        except Exception:
            conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()

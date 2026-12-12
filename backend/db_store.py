"""Lightweight SQLite persistence store for real farmer-logged harvest batches."""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import List

from models import Lot

DB_PATH = Path(__file__).resolve().parent / "data" / "shelfzero.db"
LEGACY_JSON_PATH = Path(__file__).resolve().parent / "data" / "farmer_batches.json"


def _connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=10.0)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS farmer_batches (
            lot_id TEXT PRIMARY KEY,
            harvest_ts TEXT NOT NULL,
            payload_json TEXT NOT NULL
        )
        """
    )
    conn.commit()
    return conn


def save_farmer_batch(lot: Lot) -> None:
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO farmer_batches (lot_id, harvest_ts, payload_json)
            VALUES (?, ?, ?)
            ON CONFLICT(lot_id) DO UPDATE SET
                harvest_ts = excluded.harvest_ts,
                payload_json = excluded.payload_json
            """,
            (lot.lot_id, lot.harvest_ts, lot.model_dump_json()),
        )
        conn.commit()


def load_farmer_batches() -> List[Lot]:
    batches: List[Lot] = []
    with _connect() as conn:
        rows = conn.execute(
            "SELECT payload_json FROM farmer_batches ORDER BY harvest_ts DESC"
        ).fetchall()
        for (payload_json,) in rows:
            try:
                lot = Lot.model_validate_json(payload_json)
                lot.is_real_batch = True
                batches.append(lot)
            except Exception:
                continue

    # One-time migration from legacy JSON file if SQLite table is empty
    if not batches and LEGACY_JSON_PATH.exists():
        try:
            raw_list = json.loads(LEGACY_JSON_PATH.read_text(encoding="utf-8"))
            for raw in raw_list:
                lot = Lot(**raw)
                lot.is_real_batch = True
                save_farmer_batch(lot)
                batches.append(lot)
        except Exception:
            pass

    return batches


def delete_farmer_batch(lot_id: str) -> None:
    with _connect() as conn:
        conn.execute("DELETE FROM farmer_batches WHERE lot_id = ?", (lot_id,))
        conn.commit()

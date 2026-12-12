"""SQLite & Supabase persistence store for encrypted farmer accounts and harvest batches."""
from __future__ import annotations

import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

import httpx

from auth_service import hash_password, is_supabase_configured, verify_password
from models import Lot

DB_PATH = Path(__file__).resolve().parent / "data" / "shelfzero.db"
LEGACY_JSON_PATH = Path(__file__).resolve().parent / "data" / "farmer_batches.json"

DEFAULT_FARMERS = [
    {
        "farmer_id": "FRM-1001",
        "farmer_name": "Ramesh Patil",
        "village": "Pimpalgaon",
        "email": "ramesh@shelfzero.in",
        "default_password": "farmer123",
    },
    {
        "farmer_id": "FRM-1002",
        "farmer_name": "Sunita Deshmukh",
        "village": "Lasalgaon",
        "email": "sunita@shelfzero.in",
        "default_password": "farmer123",
    },
]


def _connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=10.0)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS farmers (
            farmer_id TEXT PRIMARY KEY,
            farmer_name TEXT NOT NULL,
            village TEXT NOT NULL DEFAULT '',
            email TEXT NOT NULL DEFAULT '',
            password_hash TEXT NOT NULL DEFAULT '',
            supabase_uid TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT ''
        )
        """
    )
    farmer_cols = {r[1] for r in conn.execute("PRAGMA table_info(farmers)").fetchall()}
    for col_name, col_def in [
        ("email", "TEXT NOT NULL DEFAULT ''"),
        ("password_hash", "TEXT NOT NULL DEFAULT ''"),
        ("supabase_uid", "TEXT NOT NULL DEFAULT ''"),
        ("created_at", "TEXT NOT NULL DEFAULT ''"),
    ]:
        if col_name not in farmer_cols:
            conn.execute(f"ALTER TABLE farmers ADD COLUMN {col_name} {col_def}")
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_farmers_email ON farmers(email) WHERE email != ''"
    )

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS farmer_batches (
            lot_id TEXT PRIMARY KEY,
            farmer_id TEXT NOT NULL DEFAULT '',
            harvest_ts TEXT NOT NULL,
            payload_json TEXT NOT NULL
        )
        """
    )
    batch_cols = [r[1] for r in conn.execute("PRAGMA table_info(farmer_batches)").fetchall()]
    if "farmer_id" not in batch_cols:
        conn.execute("ALTER TABLE farmer_batches ADD COLUMN farmer_id TEXT NOT NULL DEFAULT ''")

    now_iso = datetime.now(timezone.utc).isoformat()
    for f in DEFAULT_FARMERS:
        existing = conn.execute(
            "SELECT farmer_id, email, password_hash FROM farmers WHERE farmer_id = ?",
            (f["farmer_id"],),
        ).fetchone()
        if existing is None:
            conn.execute(
                """
                INSERT INTO farmers (farmer_id, farmer_name, village, email, password_hash, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    f["farmer_id"],
                    f["farmer_name"],
                    f["village"],
                    f["email"],
                    hash_password(f["default_password"]),
                    now_iso,
                ),
            )
        elif not existing[1] or not existing[2]:
            conn.execute(
                """
                UPDATE farmers
                SET email = COALESCE(NULLIF(email, ''), ?),
                    password_hash = COALESCE(NULLIF(password_hash, ''), ?)
                WHERE farmer_id = ?
                """,
                (f["email"], hash_password(f["default_password"]), f["farmer_id"]),
            )
    conn.commit()
    return conn


def list_farmers() -> List[Dict[str, str]]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT farmer_id, farmer_name, village, email FROM farmers ORDER BY farmer_id ASC"
        ).fetchall()
    return [
        {"farmer_id": r[0], "farmer_name": r[1], "village": r[2], "email": r[3]}
        for r in rows
    ]


def get_farmer(farmer_id: str) -> Optional[Dict[str, str]]:
    with _connect() as conn:
        row = conn.execute(
            "SELECT farmer_id, farmer_name, village, email FROM farmers WHERE farmer_id = ?",
            (farmer_id,),
        ).fetchone()
    if not row:
        return None
    return {"farmer_id": row[0], "farmer_name": row[1], "village": row[2], "email": row[3]}


def register_local_farmer(
    email: str, password: str, farmer_name: str, village: str = ""
) -> Dict[str, str]:
    clean_email = email.strip().lower()
    if not clean_email or "@" not in clean_email:
        raise ValueError("Please enter a valid email address.")
    if len(password) < 6:
        raise ValueError("Password must be at least 6 characters.")
    clean_name = farmer_name.strip() or clean_email.split("@")[0]
    clean_village = village.strip()
    pw_hash = hash_password(password)
    now_iso = datetime.now(timezone.utc).isoformat()

    with _connect() as conn:
        dup = conn.execute(
            "SELECT farmer_id FROM farmers WHERE lower(email) = ?", (clean_email,)
        ).fetchone()
        if dup is not None:
            raise ValueError("An account with this email already exists.")

        rows = conn.execute("SELECT farmer_id FROM farmers").fetchall()
        max_num = 1000
        for (fid,) in rows:
            if fid.startswith("FRM-"):
                try:
                    n = int(fid.split("-")[-1])
                    if n > max_num:
                        max_num = n
                except ValueError:
                    pass
        new_id = f"FRM-{max_num + 1}"
        conn.execute(
            """
            INSERT INTO farmers (farmer_id, farmer_name, village, email, password_hash, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (new_id, clean_name, clean_village, clean_email, pw_hash, now_iso),
        )
        conn.commit()
    return {
        "farmer_id": new_id,
        "farmer_name": clean_name,
        "village": clean_village,
        "email": clean_email,
        "provider": "local_sqlite",
    }


def authenticate_local_farmer(email: str, password: str) -> Dict[str, str]:
    clean_email = email.strip().lower()
    if not clean_email or not password:
        raise PermissionError("Email and password are required.")
    with _connect() as conn:
        row = conn.execute(
            """
            SELECT farmer_id, farmer_name, village, email, password_hash
            FROM farmers
            WHERE lower(email) = ?
            """,
            (clean_email,),
        ).fetchone()
    if not row or not row[4] or not verify_password(password, row[4]):
        raise PermissionError("Invalid email or password.")
    return {
        "farmer_id": row[0],
        "farmer_name": row[1],
        "village": row[2],
        "email": row[3],
        "provider": "local_sqlite",
    }


def ensure_local_profile_mirror(
    farmer_id: str,
    email: str,
    farmer_name: str,
    village: str = "",
    supabase_uid: str = "",
) -> None:
    """Keep a non-credential profile record locally when authenticated via Supabase."""
    now_iso = datetime.now(timezone.utc).isoformat()
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO farmers (farmer_id, farmer_name, village, email, password_hash, supabase_uid, created_at)
            VALUES (?, ?, ?, ?, '', ?, ?)
            ON CONFLICT(farmer_id) DO UPDATE SET
                farmer_name = excluded.farmer_name,
                village = excluded.village,
                email = excluded.email,
                supabase_uid = excluded.supabase_uid
            """,
            (farmer_id, farmer_name, village, email.strip().lower(), supabase_uid, now_iso),
        )
        conn.commit()


def create_farmer(farmer_name: str, village: str = "") -> Dict[str, str]:
    clean_name = farmer_name.strip() or "Farmer"
    clean_village = village.strip()
    with _connect() as conn:
        rows = conn.execute("SELECT farmer_id FROM farmers").fetchall()
        max_num = 1000
        for (fid,) in rows:
            if fid.startswith("FRM-"):
                try:
                    n = int(fid.split("-")[-1])
                    if n > max_num:
                        max_num = n
                except ValueError:
                    pass
        new_id = f"FRM-{max_num + 1}"
        conn.execute(
            "INSERT INTO farmers (farmer_id, farmer_name, village, created_at) VALUES (?, ?, ?, ?)",
            (new_id, clean_name, clean_village, datetime.now(timezone.utc).isoformat()),
        )
        conn.commit()
    return {"farmer_id": new_id, "farmer_name": clean_name, "village": clean_village, "email": ""}


def save_farmer_batch(lot: Lot) -> None:
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO farmer_batches (lot_id, farmer_id, harvest_ts, payload_json)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(lot_id) DO UPDATE SET
                farmer_id = excluded.farmer_id,
                harvest_ts = excluded.harvest_ts,
                payload_json = excluded.payload_json
            """,
            (lot.lot_id, lot.farmer_id, lot.harvest_ts, lot.model_dump_json()),
        )
        conn.commit()


def sync_batch_to_supabase(lot: Lot, uid: str, access_token: str) -> None:
    """Persist a farmer's harvest batch to Supabase PostgREST under RLS owner_uid."""
    if not is_supabase_configured() or not uid or not access_token:
        return
    url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    anon = os.environ.get("SUPABASE_ANON_KEY", "").strip()
    try:
        with httpx.Client(timeout=8.0) as client:
            client.post(
                f"{url}/rest/v1/farmer_batches",
                headers={
                    "apikey": anon,
                    "Authorization": f"Bearer {access_token}",
                    "Content-Type": "application/json",
                    "Prefer": "resolution=merge-duplicates",
                },
                json={
                    "lot_id": lot.lot_id,
                    "owner_uid": uid,
                    "farmer_id": lot.farmer_id,
                    "harvest_ts": lot.harvest_ts,
                    "payload_json": lot.model_dump(),
                },
            )
    except Exception:
        # Local SQLite copy already saved; Supabase sync is best-effort if temporarily offline
        pass


def load_supabase_batches_for_user(access_token: str) -> List[Lot]:
    """Fetch this farmer's batches from Supabase PostgREST (enforced by RLS auth.uid())."""
    if not is_supabase_configured() or not access_token:
        return []
    url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    anon = os.environ.get("SUPABASE_ANON_KEY", "").strip()
    batches: List[Lot] = []
    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.get(
                f"{url}/rest/v1/farmer_batches?select=payload_json&order=harvest_ts.desc",
                headers={
                    "apikey": anon,
                    "Authorization": f"Bearer {access_token}",
                },
            )
            if resp.status_code < 400:
                for row in resp.json():
                    raw = row.get("payload_json")
                    if raw:
                        lot = Lot.model_validate(raw)
                        lot.is_real_batch = True
                        batches.append(lot)
    except Exception:
        return []
    return batches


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

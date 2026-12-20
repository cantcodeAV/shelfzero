"""SQLite & Supabase persistence store for encrypted farmer accounts and harvest batches."""
from __future__ import annotations

import json
import os
import re
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx

from auth_service import hash_password, is_supabase_configured, verify_password
from demo_context import is_demo_db_active, resolve_demo_db_path
from models import FarmerBookingRecord, ListingRecord, Lot, StorageCropSetting, TraceabilityBlock

_DEFAULT_DB_PATH = Path(__file__).resolve().parent / "data" / "shelfzero.db"
DB_PATH = Path(os.environ["SHELFZERO_DB_PATH"]) if os.environ.get("SHELFZERO_DB_PATH") else _DEFAULT_DB_PATH
LEGACY_JSON_PATH = Path(__file__).resolve().parent / "data" / "farmer_batches.json"


def active_db_path() -> Path:
    if is_demo_db_active():
        return resolve_demo_db_path(DB_PATH)
    return DB_PATH

DEFAULT_FARMERS = [
    {
        "farmer_id": "FRM-1001",
        "farmer_name": "Ramesh Patil",
        "village": "Pimpalgaon",
        "email": "ramesh@shelfzero.in",
        "phone": "+91-90000-20001",
        "default_password": "farmer123",
        "role": "farmer",
        "org_id": "FRM-1001",
    },
    {
        "farmer_id": "FRM-1002",
        "farmer_name": "Sunita Deshmukh",
        "village": "Lasalgaon",
        "email": "sunita@shelfzero.in",
        "phone": "+91-90000-20002",
        "default_password": "farmer123",
        "role": "farmer",
        "org_id": "FRM-1002",
    },
    {
        "farmer_id": "AGG-PMP-01",
        "farmer_name": "Pimpalgaon Agro Aggregators",
        "village": "Pimpalgaon",
        "email": "aggregator@shelfzero.in",
        "phone": "+91-90000-11001",
        "default_password": "provider123",
        "role": "aggregator",
        "org_id": "AGG-PMP-01",
    },
    {
        "farmer_id": "BUY-HOT-01",
        "farmer_name": "Pune Hotel & Retail Buyer",
        "village": "Pune",
        "email": "buyer@shelfzero.in",
        "phone": "+91-90000-66001",
        "default_password": "provider123",
        "role": "buyer",
        "org_id": "BUY-HOT-01",
    },
    {
        "farmer_id": "BUY-T2-01",
        "farmer_name": "Igatpuri Hospitality & Hotel Collective",
        "village": "Igatpuri",
        "email": "buyer2@shelfzero.in",
        "phone": "+91-90000-66002",
        "default_password": "provider123",
        "role": "buyer",
        "org_id": "BUY-T2-01",
    },
    {
        "farmer_id": "HUB-PMP-01",
        "farmer_name": "Pimpalgaon Evaporative & ZECC Hub",
        "village": "Niphad",
        "email": "storage@shelfzero.in",
        "phone": "+91-90000-33001",
        "default_password": "provider123",
        "role": "storage",
        "org_id": "HUB-PMP-01",
    },
    {
        "farmer_id": "TRN-01",
        "farmer_name": "Sahyadri Freight Line",
        "village": "Nashik",
        "email": "transport@shelfzero.in",
        "phone": "+91-90000-44001",
        "default_password": "provider123",
        "role": "transport",
        "org_id": "TRN-01",
    },
    {
        "farmer_id": "OPR-01",
        "farmer_name": "Corridor Operator",
        "village": "Nashik",
        "email": "operator@shelfzero.in",
        "phone": "+91-90000-55001",
        "default_password": "operator123",
        "role": "operator",
        "org_id": "OPR-01",
    },
]


def _connect() -> sqlite3.Connection:
    db_file = active_db_path()
    db_file.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_file), timeout=10.0)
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
        ("phone", "TEXT NOT NULL DEFAULT ''"),
        ("phone_norm", "TEXT NOT NULL DEFAULT ''"),
        ("password_hash", "TEXT NOT NULL DEFAULT ''"),
        ("pin_hash", "TEXT NOT NULL DEFAULT ''"),
        ("pin_attempts", "INTEGER NOT NULL DEFAULT 0"),
        ("pin_locked_until", "TEXT NOT NULL DEFAULT ''"),
        ("supabase_uid", "TEXT NOT NULL DEFAULT ''"),
        ("created_at", "TEXT NOT NULL DEFAULT ''"),
        ("role", "TEXT NOT NULL DEFAULT 'farmer'"),
        ("org_id", "TEXT NOT NULL DEFAULT ''"),
        ("is_demo", "INTEGER NOT NULL DEFAULT 0"),
    ]:
        if col_name not in farmer_cols:
            conn.execute(f"ALTER TABLE farmers ADD COLUMN {col_name} {col_def}")
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_farmers_email ON farmers(email) WHERE email != ''"
    )
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_farmers_phone_norm ON farmers(phone_norm) WHERE phone_norm != ''"
    )

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS farmer_batches (
            lot_id TEXT PRIMARY KEY,
            farmer_id TEXT NOT NULL DEFAULT '',
            harvest_ts TEXT NOT NULL,
            expected_price_inr_q REAL,
            village TEXT NOT NULL DEFAULT '',
            payload_json TEXT NOT NULL
        )
        """
    )
    batch_cols = [r[1] for r in conn.execute("PRAGMA table_info(farmer_batches)").fetchall()]
    for col_name, col_def in [
        ("farmer_id", "TEXT NOT NULL DEFAULT ''"),
        ("expected_price_inr_q", "REAL"),
        ("village", "TEXT NOT NULL DEFAULT ''"),
    ]:
        if col_name not in batch_cols:
            conn.execute(f"ALTER TABLE farmer_batches ADD COLUMN {col_name} {col_def}")

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS listings (
            listing_id TEXT PRIMARY KEY,
            lot_id TEXT NOT NULL,
            farmer_id TEXT NOT NULL,
            farmer_name TEXT NOT NULL DEFAULT '',
            farmer_phone TEXT NOT NULL DEFAULT '',
            village TEXT NOT NULL DEFAULT '',
            grade TEXT NOT NULL DEFAULT 'A',
            aggregator_id TEXT NOT NULL,
            aggregator_name TEXT NOT NULL DEFAULT '',
            crop TEXT NOT NULL,
            quantity_q REAL NOT NULL,
            collected_quantity_q REAL,
            expected_price_inr_q REAL NOT NULL,
            sale_price_inr_q REAL,
            buyer_name TEXT,
            sold_ts TEXT,
            status TEXT NOT NULL DEFAULT 'LISTED',
            created_ts TEXT NOT NULL
        )
        """
    )
    listing_cols = {r[1] for r in conn.execute("PRAGMA table_info(listings)").fetchall()}
    for col_name, col_def in [
        ("farmer_name", "TEXT NOT NULL DEFAULT ''"),
        ("farmer_phone", "TEXT NOT NULL DEFAULT ''"),
        ("village", "TEXT NOT NULL DEFAULT ''"),
        ("grade", "TEXT NOT NULL DEFAULT 'A'"),
        ("collected_quantity_q", "REAL"),
        ("sale_price_inr_q", "REAL"),
        ("buyer_name", "TEXT"),
        ("sold_ts", "TEXT"),
    ]:
        if col_name not in listing_cols:
            conn.execute(f"ALTER TABLE listings ADD COLUMN {col_name} {col_def}")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_listings_farmer ON listings(farmer_id)")

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS bookings (
            booking_id TEXT PRIMARY KEY,
            type TEXT NOT NULL,
            lot_id TEXT NOT NULL,
            farmer_id TEXT NOT NULL,
            requester_type TEXT NOT NULL DEFAULT 'farmer',
            requester_id TEXT NOT NULL DEFAULT '',
            requester_name TEXT NOT NULL DEFAULT '',
            requester_phone TEXT NOT NULL DEFAULT '',
            pickup_location TEXT NOT NULL DEFAULT '',
            hub_id TEXT NOT NULL DEFAULT '',
            provider_id TEXT NOT NULL,
            provider_name TEXT NOT NULL DEFAULT '',
            crop TEXT NOT NULL,
            quantity_q REAL NOT NULL,
            duration_days INTEGER,
            status TEXT NOT NULL,
            created_ts TEXT NOT NULL
        )
        """
    )
    bkg_cols = {r[1] for r in conn.execute("PRAGMA table_info(bookings)").fetchall()}
    for col_name, col_def in [
        ("requester_type", "TEXT NOT NULL DEFAULT 'farmer'"),
        ("requester_id", "TEXT NOT NULL DEFAULT ''"),
        ("requester_name", "TEXT NOT NULL DEFAULT ''"),
        ("requester_phone", "TEXT NOT NULL DEFAULT ''"),
        ("pickup_location", "TEXT NOT NULL DEFAULT ''"),
        ("hub_id", "TEXT NOT NULL DEFAULT ''"),
    ]:
        if col_name not in bkg_cols:
            conn.execute(f"ALTER TABLE bookings ADD COLUMN {col_name} {col_def}")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_bookings_farmer ON bookings(farmer_id)")

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS storage_crop_settings (
            hub_id TEXT NOT NULL,
            crop TEXT NOT NULL,
            accepted INTEGER NOT NULL DEFAULT 1,
            price_inr_per_q REAL NOT NULL,
            price_unit TEXT NOT NULL,
            PRIMARY KEY (hub_id, crop)
        )
        """
    )

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS shared_trips (
            trip_id TEXT PRIMARY KEY,
            owner_id TEXT NOT NULL DEFAULT 'TRN-01',
            payload_json TEXT NOT NULL,
            updated_ts TEXT NOT NULL
        )
        """
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_shared_trips_owner ON shared_trips(owner_id)")

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS traceability_blocks (
            event_id TEXT PRIMARY KEY,
            lot_id TEXT NOT NULL,
            seq INTEGER NOT NULL,
            ts TEXT NOT NULL,
            stage TEXT NOT NULL,
            details TEXT NOT NULL,
            prev_hash TEXT NOT NULL,
            payload_hash TEXT NOT NULL
        )
        """
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_traceability_blocks_lot_seq ON traceability_blocks(lot_id, seq ASC)"
    )

    now_iso = datetime.now(timezone.utc).isoformat()
    if not is_demo_db_active():
        for f in DEFAULT_FARMERS:
            existing = conn.execute(
                "SELECT farmer_id, email, password_hash, role FROM farmers WHERE farmer_id = ?",
                (f["farmer_id"],),
            ).fetchone()
            if existing is None:
                conn.execute(
                    """
                    INSERT INTO farmers (farmer_id, farmer_name, village, email, phone, password_hash, role, org_id, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        f["farmer_id"],
                        f["farmer_name"],
                        f["village"],
                        f["email"],
                        f.get("phone", ""),
                        hash_password(f["default_password"]),
                        f.get("role", "farmer"),
                        f.get("org_id", f["farmer_id"]),
                        now_iso,
                    ),
                )
            elif not existing[1] or not existing[2]:
                conn.execute(
                    """
                    UPDATE farmers
                    SET email = COALESCE(NULLIF(email, ''), ?),
                        phone = COALESCE(NULLIF(phone, ''), ?),
                        password_hash = COALESCE(NULLIF(password_hash, ''), ?),
                        role = COALESCE(NULLIF(role, ''), ?),
                        org_id = COALESCE(NULLIF(org_id, ''), ?)
                    WHERE farmer_id = ?
                    """,
                    (
                        f["email"],
                        f.get("phone", ""),
                        hash_password(f["default_password"]),
                        f.get("role", "farmer"),
                        f.get("org_id", f["farmer_id"]),
                        f["farmer_id"],
                    ),
                )
            else:
                conn.execute(
                    """
                    UPDATE farmers
                    SET phone = COALESCE(NULLIF(phone, ''), ?),
                        role = COALESCE(NULLIF(role, ''), ?),
                        org_id = COALESCE(NULLIF(org_id, ''), ?)
                    WHERE farmer_id = ?
                    """,
                    (
                        f.get("phone", ""),
                        f.get("role", "farmer"),
                        f.get("org_id", f["farmer_id"]),
                        f["farmer_id"],
                    ),
                )
    conn.commit()
    return conn


def list_farmers() -> List[Dict[str, Any]]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT farmer_id, farmer_name, village, email, role, org_id, is_demo FROM farmers ORDER BY farmer_id ASC"
        ).fetchall()
    return [
        {
            "farmer_id": r[0],
            "farmer_name": r[1],
            "village": r[2],
            "email": r[3],
            "role": r[4] or "farmer",
            "org_id": r[5] or r[0],
            "is_demo": bool(r[6]),
        }
        for r in rows
    ]


def get_farmer(farmer_id: str) -> Optional[Dict[str, Any]]:
    with _connect() as conn:
        row = conn.execute(
            "SELECT farmer_id, farmer_name, village, email, phone, role, org_id, is_demo FROM farmers WHERE farmer_id = ?",
            (farmer_id,),
        ).fetchone()
    if not row:
        return None
    return {
        "farmer_id": row[0],
        "farmer_name": row[1],
        "village": row[2],
        "email": row[3],
        "phone": row[4] or "",  # never show a made-up number
        "role": row[5] or "farmer",
        "org_id": row[6] or row[0],
        "is_demo": bool(row[7]),
    }


def upsert_demo_farmer_account(
    *,
    farmer_id: str,
    farmer_name: str,
    village: str,
    email: str,
    phone: str,
    role: str,
    org_id: str,
    password: str,
) -> None:
    """Idempotently seed/update a demo account into the currently active DB storing only scrypt hash."""
    clean_email = email.strip().lower()
    now_iso = datetime.now(timezone.utc).isoformat()
    with _connect() as conn:
        existing = conn.execute(
            "SELECT password_hash FROM farmers WHERE farmer_id = ?", (farmer_id,)
        ).fetchone()
        if existing is None:
            pw_hash = hash_password(password) if password else ""
            conn.execute(
                """
                INSERT INTO farmers (
                    farmer_id, farmer_name, village, email, phone, password_hash, role, org_id, is_demo, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (farmer_id, farmer_name, village, clean_email, phone, pw_hash, role, org_id, now_iso),
            )
        else:
            stored_hash = existing[0] or ""
            need_rehash = bool(password and (not stored_hash or not verify_password(password, stored_hash)))
            pw_hash = hash_password(password) if need_rehash else stored_hash
            conn.execute(
                """
                UPDATE farmers
                SET farmer_name = ?,
                    village = ?,
                    email = ?,
                    phone = ?,
                    password_hash = ?,
                    role = ?,
                    org_id = ?,
                    is_demo = 1
                WHERE farmer_id = ?
                """,
                (farmer_name, village, clean_email, phone, pw_hash, role, org_id, farmer_id),
            )
        conn.commit()


class PinLockedError(PermissionError):
    """Raised when too many wrong PINs temporarily lock mobile sign-in."""


_PIN_MAX_ATTEMPTS = 5
_PIN_LOCK_MINUTES = 15


def normalize_phone(raw: str) -> str:
    """Normalize an Indian mobile number to its 10 digits (starting with 6-9)."""
    digits = re.sub(r"\D+", "", str(raw or ""))
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if not re.fullmatch(r"[6-9]\d{9}", digits):
        raise ValueError("Please enter a valid 10-digit mobile number.")
    return digits


def _format_phone(digits: str) -> str:
    return f"+91-{digits[:5]}-{digits[5:]}"


def validate_pin(raw: str) -> str:
    pin = str(raw or "").strip()
    if not re.fullmatch(r"\d{6}", pin):
        raise ValueError("PIN must be exactly 6 digits.")
    return pin


def _next_farmer_id(conn: sqlite3.Connection) -> str:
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
    return f"FRM-{max_num + 1}"


def register_local_farmer_phone(
    phone: str, pin: str, farmer_name: str, village: str = ""
) -> Dict[str, Any]:
    digits = normalize_phone(phone)
    clean_pin = validate_pin(pin)
    clean_name = farmer_name.strip()
    if not clean_name:
        raise ValueError("Please enter your name.")
    clean_village = village.strip()
    formatted = _format_phone(digits)
    pin_h = hash_password(clean_pin)
    now_iso = datetime.now(timezone.utc).isoformat()

    with _connect() as conn:
        dup = conn.execute(
            "SELECT farmer_id FROM farmers WHERE phone_norm = ?", (digits,)
        ).fetchone()
        if dup is not None:
            raise ValueError("An account with this mobile number already exists. Try signing in.")
        new_id = _next_farmer_id(conn)
        conn.execute(
            """
            INSERT INTO farmers (
                farmer_id, farmer_name, village, email, phone, phone_norm,
                password_hash, pin_hash, pin_attempts, pin_locked_until,
                role, org_id, created_at
            ) VALUES (?, ?, ?, '', ?, ?, '', ?, 0, '', 'farmer', ?, ?)
            """,
            (new_id, clean_name, clean_village, formatted, digits, pin_h, new_id, now_iso),
        )
        conn.commit()
    return {
        "farmer_id": new_id,
        "farmer_name": clean_name,
        "village": clean_village,
        "email": "",
        "phone_last4": digits[-4:],
        "role": "farmer",
        "org_id": new_id,
        "is_demo": False,
        "provider": "local_sqlite",
    }


def authenticate_local_farmer_phone(phone: str, pin: str) -> Dict[str, Any]:
    digits = normalize_phone(phone)
    clean_pin = validate_pin(pin)
    now = datetime.now(timezone.utc)

    with _connect() as conn:
        row = conn.execute(
            """
            SELECT farmer_id, farmer_name, village, email, pin_hash, pin_attempts,
                   pin_locked_until, role, org_id, is_demo
            FROM farmers
            WHERE phone_norm = ?
            """,
            (digits,),
        ).fetchone()
        if not row or not row[4]:
            raise PermissionError("Mobile number or PIN did not match.")

        farmer_id, farmer_name, village, email, pin_hash, attempts, locked_until, role, org_id, is_demo = row
        if locked_until:
            try:
                lock_dt = datetime.fromisoformat(locked_until)
                if lock_dt.tzinfo is None:
                    lock_dt = lock_dt.replace(tzinfo=timezone.utc)
                if lock_dt > now:
                    mins = max(1, int((lock_dt - now).total_seconds() // 60) + 1)
                    raise PinLockedError(
                        f"Too many wrong tries. Please wait {mins} min and try again, or call your farmer company."
                    )
            except ValueError:
                pass

        if not verify_password(clean_pin, pin_hash):
            new_attempts = int(attempts or 0) + 1
            if new_attempts >= _PIN_MAX_ATTEMPTS:
                until_iso = (now + timedelta(minutes=_PIN_LOCK_MINUTES)).isoformat()
                conn.execute(
                    "UPDATE farmers SET pin_attempts = 0, pin_locked_until = ? WHERE farmer_id = ?",
                    (until_iso, farmer_id),
                )
                conn.commit()
                raise PinLockedError(
                    f"Too many wrong tries. Please wait {_PIN_LOCK_MINUTES} min and try again, or call your farmer company."
                )
            conn.execute(
                "UPDATE farmers SET pin_attempts = ?, pin_locked_until = '' WHERE farmer_id = ?",
                (new_attempts, farmer_id),
            )
            conn.commit()
            raise PermissionError("Mobile number or PIN did not match.")

        if attempts or locked_until:
            conn.execute(
                "UPDATE farmers SET pin_attempts = 0, pin_locked_until = '' WHERE farmer_id = ?",
                (farmer_id,),
            )
            conn.commit()

    is_demo_flag = bool(is_demo) or is_demo_db_active()
    return {
        "farmer_id": farmer_id,
        "farmer_name": farmer_name,
        "village": village,
        "email": email or "",
        "phone_last4": digits[-4:],
        "role": role or "farmer",
        "org_id": org_id or farmer_id,
        "is_demo": is_demo_flag,
        "provider": "demo_session" if is_demo_flag else "local_sqlite",
    }


def set_farmer_pin(farmer_id: str, pin: str, phone: Optional[str] = None) -> Dict[str, Any]:
    clean_pin = validate_pin(pin)
    pin_h = hash_password(clean_pin)
    with _connect() as conn:
        row = conn.execute(
            "SELECT farmer_id, phone, phone_norm FROM farmers WHERE farmer_id = ?",
            (farmer_id,),
        ).fetchone()
        if not row:
            raise ValueError("Account not found.")
        if phone is not None and phone.strip():
            digits = normalize_phone(phone)
            dup = conn.execute(
                "SELECT farmer_id FROM farmers WHERE phone_norm = ? AND farmer_id != ?",
                (digits, farmer_id),
            ).fetchone()
            if dup is not None:
                raise ValueError("This mobile number is already used by another account.")
            conn.execute(
                """
                UPDATE farmers
                SET phone = ?, phone_norm = ?, pin_hash = ?, pin_attempts = 0, pin_locked_until = ''
                WHERE farmer_id = ?
                """,
                (_format_phone(digits), digits, pin_h, farmer_id),
            )
        else:
            existing_norm = row[2] or ""
            if not existing_norm:
                raise ValueError("Please enter your 10-digit mobile number first.")
            digits = existing_norm
            conn.execute(
                """
                UPDATE farmers
                SET pin_hash = ?, pin_attempts = 0, pin_locked_until = ''
                WHERE farmer_id = ?
                """,
                (pin_h, farmer_id),
            )
        conn.commit()
    return {"farmer_id": farmer_id, "phone_last4": digits[-4:], "pin_set": True}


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


def authenticate_local_farmer(email: str, password: str) -> Dict[str, Any]:
    clean_email = email.strip().lower()
    if not clean_email or not password:
        raise PermissionError("Email and password are required.")
    with _connect() as conn:
        row = conn.execute(
            """
            SELECT farmer_id, farmer_name, village, email, password_hash, role, org_id, is_demo
            FROM farmers
            WHERE lower(email) = ?
            """,
            (clean_email,),
        ).fetchone()
    if not row or not row[4] or not verify_password(password, row[4]):
        raise PermissionError("Invalid email or password.")
    is_demo_flag = bool(row[7]) or is_demo_db_active()
    return {
        "farmer_id": row[0],
        "farmer_name": row[1],
        "village": row[2],
        "email": row[3],
        "role": row[5] or "farmer",
        "org_id": row[6] or row[0],
        "is_demo": is_demo_flag,
        "provider": "demo_session" if is_demo_flag else "local_sqlite",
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
            INSERT INTO farmers (farmer_id, farmer_name, village, email, password_hash, supabase_uid, role, org_id, created_at)
            VALUES (?, ?, ?, ?, '', ?, 'farmer', ?, ?)
            ON CONFLICT(farmer_id) DO UPDATE SET
                farmer_name = excluded.farmer_name,
                village = excluded.village,
                email = excluded.email,
                supabase_uid = excluded.supabase_uid,
                role = CASE WHEN TRIM(COALESCE(farmers.role, '')) = '' THEN 'farmer' ELSE farmers.role END,
                org_id = CASE WHEN TRIM(COALESCE(farmers.org_id, '')) = '' THEN excluded.org_id ELSE farmers.org_id END
            """,
            (farmer_id, farmer_name, village, email.strip().lower(), supabase_uid, farmer_id, now_iso),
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
            INSERT INTO farmer_batches (lot_id, farmer_id, harvest_ts, expected_price_inr_q, village, payload_json)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(lot_id) DO UPDATE SET
                farmer_id = excluded.farmer_id,
                harvest_ts = excluded.harvest_ts,
                expected_price_inr_q = excluded.expected_price_inr_q,
                village = excluded.village,
                payload_json = excluded.payload_json
            """,
            (
                lot.lot_id,
                lot.farmer_id,
                lot.harvest_ts,
                lot.expected_price_inr_q,
                lot.village,
                lot.model_dump_json(),
            ),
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


def save_listing(rec: ListingRecord) -> None:
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO listings (
                listing_id, lot_id, farmer_id, farmer_name, farmer_phone, village, grade,
                aggregator_id, aggregator_name, crop, quantity_q, collected_quantity_q,
                expected_price_inr_q, sale_price_inr_q, buyer_name, sold_ts, status, created_ts
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(listing_id) DO UPDATE SET
                status = excluded.status,
                collected_quantity_q = excluded.collected_quantity_q,
                expected_price_inr_q = excluded.expected_price_inr_q,
                sale_price_inr_q = excluded.sale_price_inr_q,
                buyer_name = excluded.buyer_name,
                sold_ts = excluded.sold_ts
            """,
            (
                rec.listing_id,
                rec.lot_id,
                rec.farmer_id,
                rec.farmer_name,
                rec.farmer_phone,
                rec.village,
                rec.grade,
                rec.aggregator_id,
                rec.aggregator_name,
                rec.crop,
                rec.quantity_q,
                rec.collected_quantity_q,
                rec.expected_price_inr_q,
                rec.sale_price_inr_q,
                rec.buyer_name,
                rec.sold_ts,
                rec.status,
                rec.created_ts,
            ),
        )
        conn.commit()


def load_listings(farmer_id: Optional[str] = None) -> List[ListingRecord]:
    with _connect() as conn:
        conn.row_factory = sqlite3.Row
        if farmer_id:
            rows = conn.execute(
                "SELECT * FROM listings WHERE farmer_id = ? ORDER BY created_ts DESC",
                (farmer_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM listings ORDER BY created_ts DESC").fetchall()
    return [ListingRecord(**dict(r)) for r in rows]


def save_booking(rec: FarmerBookingRecord) -> None:
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO bookings (
                booking_id, type, lot_id, farmer_id, requester_type, requester_id,
                requester_name, requester_phone, pickup_location, hub_id,
                provider_id, provider_name, crop, quantity_q, duration_days, status, created_ts
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(booking_id) DO UPDATE SET
                status = excluded.status
            """,
            (
                rec.booking_id,
                rec.type,
                rec.lot_id,
                rec.farmer_id,
                rec.requester_type,
                rec.requester_id,
                rec.requester_name,
                rec.requester_phone,
                rec.pickup_location,
                rec.hub_id,
                rec.provider_id,
                rec.provider_name,
                rec.crop,
                rec.quantity_q,
                rec.duration_days,
                rec.status,
                rec.created_ts,
            ),
        )
        conn.commit()


def load_bookings(farmer_id: Optional[str] = None) -> List[FarmerBookingRecord]:
    with _connect() as conn:
        conn.row_factory = sqlite3.Row
        if farmer_id:
            rows = conn.execute(
                "SELECT * FROM bookings WHERE farmer_id = ? ORDER BY created_ts DESC",
                (farmer_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM bookings ORDER BY created_ts DESC").fetchall()
    return [FarmerBookingRecord(**dict(r)) for r in rows]


def save_storage_crop_settings(settings: List[StorageCropSetting]) -> None:
    with _connect() as conn:
        for s in settings:
            conn.execute(
                """
                INSERT INTO storage_crop_settings (hub_id, crop, accepted, price_inr_per_q, price_unit)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(hub_id, crop) DO UPDATE SET
                    accepted = excluded.accepted,
                    price_inr_per_q = excluded.price_inr_per_q,
                    price_unit = excluded.price_unit
                """,
                (s.hub_id, s.crop, 1 if s.accepted else 0, s.price_inr_per_q, s.price_unit),
            )
        conn.commit()


def load_storage_crop_settings() -> List[StorageCropSetting]:
    with _connect() as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute("SELECT * FROM storage_crop_settings").fetchall()
    return [StorageCropSetting(**{**dict(r), "accepted": bool(r["accepted"])}) for r in rows]


def save_shared_trip(raw: Dict[str, object]) -> None:
    trip_id = str(raw["trip_id"])
    owner_id = str(raw.get("owner_id") or "TRN-01")
    now_iso = datetime.now(timezone.utc).isoformat()
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO shared_trips (trip_id, owner_id, payload_json, updated_ts)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(trip_id) DO UPDATE SET
                owner_id = excluded.owner_id,
                payload_json = excluded.payload_json,
                updated_ts = excluded.updated_ts
            """,
            (trip_id, owner_id, json.dumps(raw), now_iso),
        )
        conn.commit()


def seed_shared_trips_if_empty(seed_trips: List[Dict[str, object]]) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    with _connect() as conn:
        cnt = conn.execute("SELECT COUNT(*) FROM shared_trips").fetchone()[0]
        if cnt > 0:
            return
        for raw in seed_trips:
            trip_id = str(raw["trip_id"])
            owner_id = str(raw.get("owner_id") or "TRN-01")
            conn.execute(
                """
                INSERT OR IGNORE INTO shared_trips (trip_id, owner_id, payload_json, updated_ts)
                VALUES (?, ?, ?, ?)
                """,
                (trip_id, owner_id, json.dumps(raw), now_iso),
            )
        conn.commit()


def load_shared_trips() -> List[Dict[str, object]]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT payload_json FROM shared_trips ORDER BY rowid DESC"
        ).fetchall()
    out: List[Dict[str, object]] = []
    for (payload_json,) in rows:
        try:
            out.append(json.loads(payload_json))
        except Exception:
            continue
    return out


def save_traceability_block(seq: int, block: TraceabilityBlock) -> None:
    with _connect() as conn:
        conn.execute(
            """
            INSERT OR IGNORE INTO traceability_blocks (
                event_id, lot_id, seq, ts, stage, details, prev_hash, payload_hash
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                block.event_id,
                block.lot_id,
                seq,
                block.ts,
                block.stage,
                block.details,
                block.prev_hash,
                block.payload_hash,
            ),
        )
        conn.commit()


def get_max_traceability_seq() -> int:
    with _connect() as conn:
        row = conn.execute("SELECT COALESCE(MAX(seq), 9000) FROM traceability_blocks").fetchone()
    return int(row[0]) if row and row[0] is not None else 9000


def clear_traceability_for_lots(lot_ids: List[str]) -> None:
    if not lot_ids:
        return
    placeholders = ",".join("?" for _ in lot_ids)
    with _connect() as conn:
        conn.execute(
            f"DELETE FROM traceability_blocks WHERE lot_id IN ({placeholders})",
            tuple(lot_ids),
        )
        conn.commit()


def load_traceability_blocks() -> tuple[Dict[str, List[TraceabilityBlock]], int]:
    chains: Dict[str, List[TraceabilityBlock]] = {}
    max_seq = 9000
    with _connect() as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT event_id, lot_id, seq, ts, stage, details, prev_hash, payload_hash FROM traceability_blocks ORDER BY seq ASC"
        ).fetchall()
    for r in rows:
        seq = int(r["seq"])
        if seq > max_seq:
            max_seq = seq
        blk = TraceabilityBlock(
            event_id=r["event_id"],
            lot_id=r["lot_id"],
            ts=r["ts"],
            stage=r["stage"],
            details=r["details"],
            prev_hash=r["prev_hash"],
            payload_hash=r["payload_hash"],
        )
        chains.setdefault(blk.lot_id, []).append(blk)
    return chains, max_seq

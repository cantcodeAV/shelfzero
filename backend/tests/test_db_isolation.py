from __future__ import annotations

import hashlib
from pathlib import Path

from fastapi.testclient import TestClient

import db_store
import workflow_store
from main import app


def _sha256_or_none(path: Path) -> str | None:
    if not path.exists():
        return None
    return hashlib.sha256(path.read_bytes()).hexdigest()


def test_db_paths_point_to_isolated_temp_sqlite():
    prod_db = (Path(__file__).resolve().parents[1] / "data" / "shelfzero.db").resolve()
    assert db_store.DB_PATH.resolve() != prod_db
    assert workflow_store.DB_PATH.resolve() != prod_db
    assert db_store.DB_PATH.resolve() == workflow_store.DB_PATH.resolve()


def _auth_headers(client: TestClient, email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_crisis_reset_and_mutations_never_modify_real_shelfzero_db():
    prod_db = (Path(__file__).resolve().parents[1] / "data" / "shelfzero.db").resolve()
    before_hash = _sha256_or_none(prod_db)
    before_mtime = prod_db.stat().st_mtime_ns if prod_db.exists() else None

    client = TestClient(app)
    h_op = _auth_headers(client, "operator@shelfzero.in", "operator123")
    r_reset = client.post("/api/crisis/reset", headers=h_op)
    assert r_reset.status_code == 200

    r_lot = client.post(
        "/api/lots",
        headers=h_op,
        json={
            "farmer_id": "FRM-1001",
            "farmer_name": "Ramesh Patil",
            "crop": "tomato",
            "quantity_q": 4.0,
            "grade": "A",
            "destination_id": "APMC-PUNE",
        },
    )
    assert r_lot.status_code == 201

    after_hash = _sha256_or_none(prod_db)
    after_mtime = prod_db.stat().st_mtime_ns if prod_db.exists() else None
    assert after_hash == before_hash
    assert after_mtime == before_mtime

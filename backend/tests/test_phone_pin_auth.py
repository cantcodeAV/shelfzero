"""Tests for mobile number + 6-digit PIN sign-in and registration."""
from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("SHELFZERO_DB_PATH", str(tmp_path / "test_phone_pin.db"))
    monkeypatch.setenv("SHELFZERO_AUTH_SECRET", "test-secret-key-for-phone-pin-auth-123456")
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "0")

    import db_store
    import main

    monkeypatch.setattr(db_store, "DB_PATH", tmp_path / "test_phone_pin.db")
    with TestClient(main.app) as c:
        yield c


def test_auth_config_reports_phone_pin_enabled(client: TestClient):
    r = client.get("/api/auth/config")
    assert r.status_code == 200
    assert r.json()["phone_pin_enabled"] is True


def test_register_login_and_me_with_phone_pin(client: TestClient):
    reg = client.post(
        "/api/auth/register-phone",
        json={
            "farmer_name": "Meena Pawar",
            "phone": "+91 98765 43210",
            "pin": "482910",
            "village": "Niphad",
        },
    )
    assert reg.status_code == 201, reg.text
    body = reg.json()
    assert body["farmer_id"].startswith("FRM-")
    assert body["farmer_name"] == "Meena Pawar"
    assert body["village"] == "Niphad"
    assert body["email"] == ""
    assert body["phone_last4"] == "3210"
    assert body["role"] == "farmer"
    assert body["access_token"]

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200
    assert me.json()["farmer_id"] == body["farmer_id"]

    # Duplicate phone in a different format is rejected
    dup = client.post(
        "/api/auth/register-phone",
        json={"farmer_name": "Other", "phone": "9876543210", "pin": "112233"},
    )
    assert dup.status_code == 400

    # Sign in with alternate formatting (leading 0)
    login = client.post(
        "/api/auth/login-phone",
        json={"phone": "09876543210", "pin": "482910"},
    )
    assert login.status_code == 200
    assert login.json()["farmer_id"] == body["farmer_id"]
    assert login.json()["access_token"]


def test_invalid_phone_or_pin_rejected(client: TestClient):
    assert (
        client.post(
            "/api/auth/register-phone",
            json={"farmer_name": "Bad Phone", "phone": "1234567890", "pin": "482910"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/auth/register-phone",
            json={"farmer_name": "Bad PIN", "phone": "9876543211", "pin": "12ab56"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/auth/login-phone",
            json={"phone": "9876543211", "pin": "12345"},
        ).status_code
        == 422
    )


def test_wrong_pin_locks_after_five_tries(client: TestClient):
    reg = client.post(
        "/api/auth/register-phone",
        json={"farmer_name": "Kisan Rao", "phone": "9822011223", "pin": "135790"},
    )
    assert reg.status_code == 201

    for _ in range(4):
        bad = client.post("/api/auth/login-phone", json={"phone": "9822011223", "pin": "000000"})
        assert bad.status_code == 401

    fifth = client.post("/api/auth/login-phone", json={"phone": "9822011223", "pin": "000000"})
    assert fifth.status_code == 429

    # Even the correct PIN stays blocked while locked
    blocked = client.post("/api/auth/login-phone", json={"phone": "9822011223", "pin": "135790"})
    assert blocked.status_code == 429


def test_existing_email_user_can_set_phone_pin(client: TestClient):
    email_login = client.post(
        "/api/auth/login",
        json={"email": "ramesh@shelfzero.in", "password": "farmer123"},
    )
    assert email_login.status_code == 200
    tok = email_login.json()["access_token"]
    fid = email_login.json()["farmer_id"]

    # Add mobile + PIN on existing account
    set_pin = client.post(
        "/api/auth/pin",
        headers={"Authorization": f"Bearer {tok}"},
        json={"phone": "9988776655", "pin": "654321"},
    )
    assert set_pin.status_code == 200
    assert set_pin.json()["phone_last4"] == "6655"

    # Now mobile + PIN login works for that same farmer account
    phone_login = client.post(
        "/api/auth/login-phone",
        json={"phone": "+91-99887-76655", "pin": "654321"},
    )
    assert phone_login.status_code == 200
    assert phone_login.json()["farmer_id"] == fid

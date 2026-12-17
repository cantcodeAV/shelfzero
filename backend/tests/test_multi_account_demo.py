from __future__ import annotations

import hashlib
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import db_store
from demo_context import resolve_demo_db_path, use_demo_db
from main import app

client = TestClient(app)

EXPECTED_ACCOUNTS = [
    ("farmer.demo1@shelfzero.local", "FRM-DEMO-01", "farmer", "FRM-DEMO-01"),
    ("farmer.demo2@shelfzero.local", "FRM-DEMO-02", "farmer", "FRM-DEMO-02"),
    ("farmer.demo3@shelfzero.local", "FRM-DEMO-03", "farmer", "FRM-DEMO-03"),
    ("aggregator.demo1@shelfzero.local", "AGG-DEMO-01", "aggregator", "AGG-DEMO-01"),
    ("aggregator.demo2@shelfzero.local", "AGG-DEMO-02", "aggregator", "AGG-DEMO-02"),
    ("buyer.demo1@shelfzero.local", "BUY-DEMO-01", "buyer", "BUY-DEMO-01"),
    ("buyer.demo2@shelfzero.local", "BUY-DEMO-02", "buyer", "BUY-DEMO-02"),
    ("storage.demo1@shelfzero.local", "HUB-DEMO-01", "storage", "HUB-DEMO-01"),
    ("storage.demo2@shelfzero.local", "HUB-DEMO-02", "storage", "HUB-DEMO-02"),
    ("transporter.demo1@shelfzero.local", "TRN-DEMO-01", "transport", "TRN-DEMO-01"),
    ("transporter.demo2@shelfzero.local", "TRN-DEMO-02", "transport", "TRN-DEMO-02"),
    ("operator.demo1@shelfzero.local", "OPR-DEMO-01", "operator", "OPR-DEMO-01"),
    ("operator.demo2@shelfzero.local", "OPR-DEMO-02", "operator", "OPR-DEMO-02"),
]


def _sha256_or_none(path: Path) -> str | None:
    if not path.exists():
        return None
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _demo_login(email: str, password: str) -> dict:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, f"Login failed for {email}: {r.status_code} {r.text}"
    return r.json()


def test_exactly_13_demo_accounts_shared_password_and_gating(monkeypatch: pytest.MonkeyPatch):
    test_pw = "DemoTestSecret#99"
    monkeypatch.setenv("SHELFZERO_DEMO_ACCOUNT_PASSWORD", test_pw)

    # 1. When demo mode is disabled, directory, continue-as-demo, and @shelfzero.local logins must fail with 403
    monkeypatch.delenv("SHELFZERO_DEMO_MODE", raising=False)
    assert client.get("/api/auth/demo-accounts").status_code == 403
    assert client.post("/api/auth/demo-continue").status_code == 403
    assert client.post("/api/auth/login", json={"email": "farmer.demo2@shelfzero.local", "password": test_pw}).status_code == 403

    # 2. Enable demo mode
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "1")
    cfg = client.get("/api/auth/config").json()
    assert cfg["demo_mode_enabled"] is True
    assert cfg["demo_password_configured"] is True

    # 3. Verify directory has EXACTLY 13 demo accounts and no password/hash leakage
    r_dir = client.get("/api/auth/demo-accounts")
    assert r_dir.status_code == 200, r_dir.text
    rows = r_dir.json()
    assert len(rows) == 13
    for row in rows:
        assert "password" not in row and "password_hash" not in row
        assert str(row["email"]).endswith("@shelfzero.local")
        assert row["is_demo"] is True

    # Verify exact role distribution (3 + 2 + 2 + 2 + 2 + 2 = 13)
    by_role: dict[str, int] = {}
    for row in rows:
        by_role[row["role"]] = by_role.get(row["role"], 0) + 1
    assert by_role == {
        "farmer": 3,
        "aggregator": 2,
        "buyer": 2,
        "storage": 2,
        "transport": 2,
        "operator": 2,
    }

    # 4. All 13 accounts authenticate with the configured shared password & fail on wrong password
    for email, expected_id, expected_role, expected_org in EXPECTED_ACCOUNTS:
        body = _demo_login(email, test_pw)
        assert body["farmer_id"] == expected_id
        assert body["role"] == expected_role
        assert body["org_id"] == expected_org
        assert body["is_demo"] is True
        assert body["access_token"]

        me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
        assert me.status_code == 200
        assert me.json()["farmer_id"] == expected_id
        assert me.json()["role"] == expected_role
        assert me.json()["org_id"] == expected_org

        bad = client.post("/api/auth/login", json={"email": email, "password": "wrong-password-123"})
        assert bad.status_code == 401

    # 5. CONTINUE AS DEMO authenticates strictly as farmer.demo1@shelfzero.local via server-signed JWT
    cont = client.post("/api/auth/demo-continue")
    assert cont.status_code == 200, cont.text
    cbody = cont.json()
    assert cbody["farmer_id"] == "FRM-DEMO-01"
    assert cbody["email"] == "farmer.demo1@shelfzero.local"
    assert cbody["role"] == "farmer"
    assert cbody["is_demo"] is True
    assert client.get("/api/state", headers={"Authorization": f"Bearer {cbody['access_token']}"}).status_code == 200

    # Once demo mode is disabled, issued demo JWT immediately fails
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "0")
    assert client.get("/api/state", headers={"Authorization": f"Bearer {cbody['access_token']}"}).status_code == 401


def test_account_specific_data_cross_role_workflows_and_org_isolation(monkeypatch: pytest.MonkeyPatch):
    test_pw = "DemoTestSecret#99"
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "1")
    monkeypatch.setenv("SHELFZERO_DEMO_ACCOUNT_PASSWORD", test_pw)

    tokens = {
        email: {"Authorization": f"Bearer {_demo_login(email, test_pw)['access_token']}"}
        for email, *_ in EXPECTED_ACCOUNTS
    }

    # --- 1. Distinct Farmer Lots & Strict Cross-Farmer Isolation ---
    lots_f1 = client.get("/api/lots", headers=tokens["farmer.demo1@shelfzero.local"]).json()
    lots_f2 = client.get("/api/lots", headers=tokens["farmer.demo2@shelfzero.local"]).json()
    lots_f3 = client.get("/api/lots", headers=tokens["farmer.demo3@shelfzero.local"]).json()
    ids_f1 = {l["lot_id"] for l in lots_f1}
    ids_f2 = {l["lot_id"] for l in lots_f2}
    ids_f3 = {l["lot_id"] for l in lots_f3}
    assert {"LOT-DEMO-101", "LOT-DEMO-102"}.issubset(ids_f1)
    assert {"LOT-DEMO-201", "LOT-DEMO-202"}.issubset(ids_f2)
    assert {"LOT-DEMO-301", "LOT-DEMO-302"}.issubset(ids_f3)
    assert ids_f1.isdisjoint(ids_f2) and ids_f2.isdisjoint(ids_f3) and ids_f1.isdisjoint(ids_f3)

    # Cross-farmer intelligence / header spoofing must return 403
    spoof_f1 = {**tokens["farmer.demo1@shelfzero.local"], "X-ShelfZero-Role": "operator", "X-ShelfZero-Actor": "OPR-DEMO-01"}
    assert client.get("/api/intelligence/lots/LOT-DEMO-201", headers=spoof_f1).status_code == 403
    assert client.get("/api/operator/overview", headers=spoof_f1).status_code == 403

    # --- 2. Aggregator Isolation (AGG-DEMO-01 vs AGG-DEMO-02) ---
    agg1_lst = client.get("/api/aggregator/listings?aggregator_id=AGG-DEMO-01", headers=tokens["aggregator.demo1@shelfzero.local"]).json()
    agg2_lst = client.get("/api/aggregator/listings?aggregator_id=AGG-DEMO-02", headers=tokens["aggregator.demo2@shelfzero.local"]).json()
    assert any(r["lot_id"] == "LOT-DEMO-101" for r in agg1_lst)
    assert any(r["lot_id"] == "LOT-DEMO-201" for r in agg2_lst)
    assert client.get("/api/aggregator/listings?aggregator_id=AGG-DEMO-02", headers=tokens["aggregator.demo1@shelfzero.local"]).status_code == 403

    # --- 3. Buyer Isolation & Cross-Role Market Matching (BUY-DEMO-01 vs BUY-DEMO-02) ---
    d1 = client.get("/api/buyer/demands", headers=tokens["buyer.demo1@shelfzero.local"]).json()
    d2 = client.get("/api/buyer/demands", headers=tokens["buyer.demo2@shelfzero.local"]).json()
    assert all(x["buyer_id"] == "BUY-DEMO-01" for x in d1) and len(d1) >= 1
    assert all(x["buyer_id"] == "BUY-DEMO-02" for x in d2) and len(d2) >= 2
    # Farmer lots are discoverable by buyers & aggregators through Market Matching
    match_res = client.get("/api/matching/opportunities", headers=tokens["buyer.demo1@shelfzero.local"])
    assert match_res.status_code == 200, match_res.text
    matched_lots = {m["lot_id"] for m in match_res.json().get("items", [])} if isinstance(match_res.json(), dict) else {m["lot_id"] for m in match_res.json()}
    assert "LOT-DEMO-101" in matched_lots

    o1 = client.get("/api/buyer-orders", headers=tokens["buyer.demo1@shelfzero.local"]).json()
    o2 = client.get("/api/buyer-orders", headers=tokens["buyer.demo2@shelfzero.local"]).json()
    assert all(o["buyer_id"] == "BUY-DEMO-01" for o in o1) and len(o1) >= 1
    assert all(o["buyer_id"] == "BUY-DEMO-02" for o in o2) and len(o2) >= 1
    assert client.patch(
        f"/api/buyer-orders/{o2[0]['order_id']}",
        headers=tokens["buyer.demo1@shelfzero.local"],
        json={"status": "ACCEPTED"},
    ).status_code == 403

    # --- 4. Storage Owner Isolation (HUB-DEMO-01 vs HUB-DEMO-02) ---
    hb1 = client.get("/api/storage/hubs/HUB-DEMO-01/bookings", headers=tokens["storage.demo1@shelfzero.local"]).json()
    hb2 = client.get("/api/storage/hubs/HUB-DEMO-02/bookings", headers=tokens["storage.demo2@shelfzero.local"]).json()
    assert any(b["lot_id"] == "LOT-DEMO-101" for b in hb1)
    assert any(b["lot_id"] == "LOT-DEMO-301" for b in hb2)
    assert client.get("/api/storage/hubs/HUB-DEMO-02/bookings", headers=tokens["storage.demo1@shelfzero.local"]).status_code == 403
    assert client.get("/api/storage/hubs/HUB-DEMO-01/bookings", headers=tokens["storage.demo2@shelfzero.local"]).status_code == 403

    # --- 5. Transporter Isolation (TRN-DEMO-01 vs TRN-DEMO-02) ---
    tr1 = client.get("/api/transport/owner-trips?owner_id=TRN-DEMO-01", headers=tokens["transporter.demo1@shelfzero.local"]).json()
    tr2 = client.get("/api/transport/owner-trips?owner_id=TRN-DEMO-02", headers=tokens["transporter.demo2@shelfzero.local"]).json()
    assert all(t["owner_id"] == "TRN-DEMO-01" for t in tr1) and len(tr1) >= 1
    assert all(t["owner_id"] == "TRN-DEMO-02" for t in tr2) and len(tr2) >= 1
    assert client.get("/api/transport/owner-trips?owner_id=TRN-DEMO-02", headers=tokens["transporter.demo1@shelfzero.local"]).status_code == 403
    assert client.get("/api/transport/bookings?owner_id=TRN-DEMO-01", headers=tokens["transporter.demo2@shelfzero.local"]).status_code == 403

    # --- 6. Operators See Network-Wide Demo Operational Data & Distinct Identities ---
    ov1 = client.get("/api/operator/overview", headers=tokens["operator.demo1@shelfzero.local"])
    ov2 = client.get("/api/operator/overview", headers=tokens["operator.demo2@shelfzero.local"])
    assert ov1.status_code == 200 and ov2.status_code == 200
    all_lots_op = client.get("/api/lots", headers=tokens["operator.demo1@shelfzero.local"]).json()
    all_lot_ids = {l["lot_id"] for l in all_lots_op}
    assert {"LOT-DEMO-101", "LOT-DEMO-201", "LOT-DEMO-301"}.issubset(all_lot_ids)

    # Farmer settlements reflect connected CON-DEMO-01 -> FRM-DEMO-01 flow
    set1 = client.get("/api/settlements", headers=tokens["farmer.demo1@shelfzero.local"]).json()
    assert len(set1) >= 1


def test_demo_database_isolation_and_demo_reset(monkeypatch: pytest.MonkeyPatch):
    test_pw = "DemoTestSecret#99"
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "1")
    monkeypatch.setenv("SHELFZERO_DEMO_ACCOUNT_PASSWORD", test_pw)

    prod_real_db = (Path(__file__).resolve().parents[1] / "data" / "shelfzero.db").resolve()
    prod_real_before = _sha256_or_none(prod_real_db)

    # Create a real non-demo lot in production test DB
    r_prod = client.post("/api/auth/login", json={"email": "ramesh@shelfzero.in", "password": "farmer123"})
    assert r_prod.status_code == 200
    prod_hdr = {"Authorization": f"Bearer {r_prod.json()['access_token']}"}
    r_prod_lot = client.post(
        "/api/lots",
        headers=prod_hdr,
        json={"farmer_id": "FRM-1001", "farmer_name": "Ramesh Patil", "crop": "tomato", "quantity_q": 3.0, "grade": "A", "destination_id": "APMC-PUNE"},
    )
    assert r_prod_lot.status_code == 201
    prod_lot_id = r_prod_lot.json()["lot_id"]

    # Mutate demo DB as farmer.demo1
    f1 = _demo_login("farmer.demo1@shelfzero.local", test_pw)
    f1_hdr = {"Authorization": f"Bearer {f1['access_token']}"}
    r_demo_lot = client.post(
        "/api/lots",
        headers=f1_hdr,
        json={"farmer_id": "FRM-DEMO-01", "farmer_name": "Ramesh Patil (Demo)", "crop": "onion", "quantity_q": 5.0, "grade": "A", "destination_id": "APMC-PUNE"},
    )
    assert r_demo_lot.status_code == 201
    created_demo_lot_id = r_demo_lot.json()["lot_id"]

    # Production test DB must not contain demo lots, and demo DB must not contain production PII/lots
    assert created_demo_lot_id not in {l["lot_id"] for l in client.get("/api/lots", headers=prod_hdr).json()}
    with use_demo_db(True):
        demo_farmers = {f["email"] for f in db_store.list_farmers()}
        assert "ramesh@shelfzero.in" not in demo_farmers
        assert resolve_demo_db_path(db_store.DB_PATH).resolve() != db_store.DB_PATH.resolve()

    # Non-operator demo cannot reset demo DB; production operator cannot call /api/demo/reset
    assert client.post("/api/demo/reset", headers=f1_hdr).status_code == 403
    r_prod_op = client.post("/api/auth/login", json={"email": "operator@shelfzero.in", "password": "operator123"})
    assert client.post("/api/demo/reset", headers={"Authorization": f"Bearer {r_prod_op.json()['access_token']}"}).status_code == 403

    # Demo operator resets ONLY demo DB; created demo lot is cleared while prod lot survives intact
    op1 = _demo_login("operator.demo1@shelfzero.local", test_pw)
    r_reset = client.post("/api/demo/reset", headers={"Authorization": f"Bearer {op1['access_token']}"})
    assert r_reset.status_code == 200, r_reset.text

    demo_ids_after = {l["lot_id"] for l in client.get("/api/lots", headers=f1_hdr).json()}
    assert created_demo_lot_id not in demo_ids_after
    assert {"LOT-DEMO-101", "LOT-DEMO-102"}.issubset(demo_ids_after)

    prod_ids_after = {l["lot_id"] for l in client.get("/api/lots", headers=prod_hdr).json()}
    assert prod_lot_id in prod_ids_after
    assert _sha256_or_none(prod_real_db) == prod_real_before

"""PEI Regression Tests — Biological Storage Compatibility & Unified Transporter Owner Bookings."""

from __future__ import annotations

from fastapi.testclient import TestClient

from main import app, state_manager
from models import FarmerBookingRecord

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_storage_options_flag_chilling_injury_incompatible():
    """Sub-10C chambers must set compatible=False with clear incompatibility_reason for tomato."""
    opts = state_manager.get_storage_options("tomato", 9.0, duration_days=7)
    assert len(opts) > 0
    chilling = [o for o in opts if o.temp_c < 10.0]
    assert chilling, "Expected at least one <10C chamber in baseline hubs"
    for opt in chilling:
        assert opt.compatible is False
        assert opt.incompatibility_reason
        assert "chilling injury" in opt.incompatibility_reason.lower()

    # Negative backend enforcement: attempting to book incompatible chamber for tomato returns 409
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    lot_r = client.post(
        "/api/lots",
        headers=h_f,
        json={
            "farmer_id": "FRM-1001",
            "farmer_name": "Ramesh Patil",
            "crop": "tomato",
            "quantity_q": 9.0,
            "grade": "A",
            "destination_id": "APMC-PUNE",
        },
    )
    assert lot_r.status_code == 201, lot_r.text
    lot_id = lot_r.json()["lot_id"]

    bad = chilling[0]
    res = client.post(
        "/api/bookings/storage",
        headers=h_f,
        json={"lot_id": lot_id, "provider_id": bad.chamber_id, "duration_days": 3},
    )
    assert res.status_code == 409


def test_transporter_owner_sees_direct_provider_bookings(monkeypatch):
    """Owner queries on /api/transport/bookings must include direct provider_id matches and enforce cross-org 403."""
    r_login = client.post("/api/auth/login", json={"email": "transport@shelfzero.in", "password": "provider123"})
    assert r_login.status_code == 200, r_login.text
    login_data = r_login.json()
    h_tr = {"Authorization": f"Bearer {login_data['access_token']}"}
    owner_org = login_data.get("org_id") or "TRN-1001"

    test_bkg = FarmerBookingRecord(
        booking_id="BKG-PEI-TRN-01",
        type="transport",
        lot_id="LOT-NSK-101",
        farmer_id="FRM-1001",
        requester_type="farmer",
        requester_id="FRM-1001",
        requester_name="Ramesh Patil",
        pickup_location="Pimpalgaon Baswant",
        provider_id=owner_org,
        provider_name="Sahyadri Reefer",
        crop="tomato",
        quantity_q=4.0,
        duration_days=1,
        status="IN_TRANSIT",
        created_ts="2026-12-18T10:00:00Z",
    )
    monkeypatch.setitem(state_manager.farmer_bookings, test_bkg.booking_id, test_bkg)

    rows = state_manager.get_transport_bookings_for_owner(owner_org)
    assert any(r.booking_id == "BKG-PEI-TRN-01" for r in rows)

    res_ok = client.get(f"/api/transport/bookings?owner_id={owner_org}", headers=h_tr)
    assert res_ok.status_code == 200
    assert any(r["booking_id"] == "BKG-PEI-TRN-01" for r in res_ok.json())

    # Cross-transporter isolation still enforced
    res_cross = client.get("/api/transport/bookings?owner_id=TRN-9999", headers=h_tr)
    assert res_cross.status_code == 403

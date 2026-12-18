from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import inventory_service as inv
import workflow_store as ws
from fastapi.testclient import TestClient
from main import app, state_manager

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _create_lot(
    headers: dict[str, str],
    farmer_id: str,
    farmer_name: str,
    *,
    crop: str = "tomato",
    quantity_q: float = 8.0,
    grade: str = "A",
    destination_id: str = "APMC-PUNE",
    village: str = "Pimpalgaon",
) -> dict:
    r = client.post(
        "/api/lots",
        headers=headers,
        json={
            "farmer_id": farmer_id,
            "farmer_name": farmer_name,
            "crop": crop,
            "quantity_q": quantity_q,
            "grade": grade,
            "storage_tier": "ambient",
            "destination_id": destination_id,
            "village": village,
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_wave2a_sz02_storage_recommendation_ranking() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    # Create a tomato lot placed near Pimpalgaon (HUB-01 / HUB-02)
    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=9.0)

    # Mark closer tomato-compatible chambers unavailable (very low capacity) so distant chamber wins
    state_manager.hubs[0].chambers[0].capacity_q = 4.0
    state_manager.hubs[0].chambers[0].occupied_q = 0.0
    for ch in state_manager.hubs[0].chambers[1:]:
        ch.capacity_q = 4.0
        ch.occupied_q = 0.0
    # Ensure a farther hub has ample crop-safe capacity
    far_hub = state_manager.hubs[-1]
    for ch in far_hub.chambers:
        ch.temp_c = 13.0
        ch.capacity_q = 40.0
        ch.occupied_q = 0.0

    opts = client.get(
        f"/api/storage/options?crop=tomato&quantity_q=9&duration_days=4&lot_id={lot['lot_id']}",
        headers=h_f,
    ).json()
    assert len(opts) >= 2
    rec = next(o for o in opts if o["recommended"])
    assert rec["free_q"] >= 9.0
    assert rec["recommendation_tag"] in ("BEST_OVERALL", "BEST_NEAREST")

    # Closer facility has smaller distance than recommended -> must be BEST_OVERALL (never BEST_NEAREST)
    nearest = min(opts, key=lambda o: o["distance_km"])
    assert nearest["is_nearest_facility"] is True
    if rec["chamber_id"] != nearest["chamber_id"]:
        assert rec["recommendation_tag"] == "BEST_OVERALL"
        assert "BEST_NEAREST" != rec["recommendation_tag"]
        assert nearest["recommendation_tag"] == "NEAREST_INELIGIBLE"


def test_wave2a_sz03_market_freshness_and_cache_invalidation() -> None:
    from engines.price_forecaster import get_mandi_intelligence, invalidate_market_caches

    h_op = _login("operator@shelfzero.in", "operator123")
    intel = client.get("/api/mandi/intelligence?crop=tomato").json()
    assert "data_freshness" in intel
    fresh = intel["data_freshness"]
    assert fresh["latest_arrival_date"]
    # Static snapshot from Dec 10, 2026 (>2d old in current env) must never claim live-today status
    assert fresh["is_stale"] is True
    assert fresh["freshness_status"] == "STALE_SNAPSHOT"
    assert fresh["warning"]
    for row in intel["market_comparisons"][:5]:
        assert "arrival_date" in row
        assert row["is_stale"] is True

    # Simulate refreshed live data and verify /api/real-data/refresh clears get_mandi_intelligence cache too
    mock_today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    with patch("data_loader.refresh_live_ogd_prices") as mock_refresh:
        mock_refresh.return_value = {"refreshed": True, "count": 1, "fetched_at": f"{mock_today}T00:00:00Z"}
        get_mandi_intelligence.cache_clear()
        _ = client.get("/api/mandi/intelligence?crop=onion").json()
        before_hits = get_mandi_intelligence.cache_info().currsize
        assert before_hits >= 1
        r_ref = client.post("/api/real-data/refresh", headers=h_op)
        assert r_ref.status_code == 200
        assert r_ref.json()["cache_invalidated"] is True
        assert get_mandi_intelligence.cache_info().currsize == 0
    invalidate_market_caches()


def test_wave2a_sz04_harvest_date_validation() -> None:
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    future_d = (datetime.now(timezone.utc).date() + timedelta(days=2)).strftime("%Y-%m-%d")
    past_d = (datetime.now(timezone.utc).date() - timedelta(days=1)).strftime("%Y-%m-%d")

    r_bad = client.post(
        "/api/lots",
        headers=h_f,
        json={
            "farmer_id": "FRM-1001",
            "farmer_name": "Ramesh Patil",
            "crop": "tomato",
            "quantity_q": 5.0,
            "grade": "A",
            "harvest_date": future_d,
        },
    )
    assert r_bad.status_code == 400

    r_bad_fmt = client.post(
        "/api/lots",
        headers=h_f,
        json={
            "farmer_id": "FRM-1001",
            "farmer_name": "Ramesh Patil",
            "crop": "tomato",
            "quantity_q": 5.0,
            "harvest_date": "not-a-date",
        },
    )
    assert r_bad_fmt.status_code == 400

    r_ok = client.post(
        "/api/lots",
        headers=h_f,
        json={
            "farmer_id": "FRM-1001",
            "farmer_name": "Ramesh Patil",
            "crop": "tomato",
            "quantity_q": 5.0,
            "harvest_date": past_d,
        },
    )
    assert r_ok.status_code == 201
    assert r_ok.json()["harvest_ts"].startswith(past_d)


def test_wave2a_sz10_collective_compatibility_and_atomic_rollback() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")
    h_f2 = _login("sunita@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_b1 = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    l_a_pune = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=6.0, grade="A", destination_id="APMC-PUNE")
    l_c_pune = _create_lot(h_f2, "FRM-1002", "Sunita Deshmukh", crop="tomato", quantity_q=6.0, grade="C", destination_id="APMC-PUNE")
    l_a_mum = _create_lot(h_f2, "FRM-1002", "Sunita Deshmukh", crop="tomato", quantity_q=6.0, grade="A", destination_id="APMC-MUM")

    # 1. Mixing Grade A + Grade C rejected
    r_grade_mix = client.post(
        "/api/collectives",
        headers=h_agg,
        json={
            "title": "Mixed C+A Pool",
            "destination_id": "APMC-PUNE",
            "members": [{"lot_id": l_a_pune["lot_id"]}, {"lot_id": l_c_pune["lot_id"]}],
        },
    )
    assert r_grade_mix.status_code == 409

    # 2. Destination mismatch rejected
    r_dest_mix = client.post(
        "/api/collectives",
        headers=h_agg,
        json={
            "title": "Dest Conflict Pool",
            "destination_id": "APMC-PUNE",
            "members": [{"lot_id": l_a_pune["lot_id"]}, {"lot_id": l_a_mum["lot_id"]}],
        },
    )
    assert r_dest_mix.status_code == 409

    # 3. Buyer demand grade/crop mismatch rejected
    dem_a = client.post(
        "/api/buyer/demands",
        headers=h_b1,
        json={"crop": "tomato", "grade": "A", "qty_q": 12.0, "max_price_inr_q": 2800.0, "destination_id": "APMC-PUNE"},
    ).json()
    l_b_pune = _create_lot(h_f2, "FRM-1002", "Sunita Deshmukh", crop="tomato", quantity_q=6.0, grade="B", destination_id="APMC-PUNE")
    r_dem_grade = client.post(
        "/api/collectives",
        headers=h_agg,
        json={
            "title": "Below Demand Grade",
            "destination_id": "APMC-PUNE",
            "buyer_demand_id": dem_a["demand_id"],
            "buyer_id": "BUY-HOT-01",
            "members": [{"lot_id": l_a_pune["lot_id"]}, {"lot_id": l_b_pune["lot_id"]}],
        },
    )
    assert r_dem_grade.status_code == 409

    # 4. Atomic rollback on partial conversion failure (e.g. assign_transport_trip fails mid-commit)
    l_a2_pune = _create_lot(h_f2, "FRM-1002", "Sunita Deshmukh", crop="tomato", quantity_q=6.0, grade="A", destination_id="APMC-PUNE")
    r_ok = client.post(
        "/api/collectives",
        headers=h_agg,
        json={
            "title": "Rollback Verification Pool",
            "destination_id": "APMC-PUNE",
            "buyer_demand_id": dem_a["demand_id"],
            "buyer_id": "BUY-HOT-01",
            "vehicle_id": "VEH-NSK-01",
            "members": [{"lot_id": l_a_pune["lot_id"]}, {"lot_id": l_a2_pune["lot_id"]}],
        },
    )
    assert r_ok.status_code == 201, r_ok.text
    cid = r_ok.json()["collective_id"]
    assert client.post(f"/api/collectives/{cid}/consent", headers=h_f1, json={"lot_id": l_a_pune["lot_id"], "consent_status": "CONSENTED"}).status_code == 200
    assert client.post(f"/api/collectives/{cid}/consent", headers=h_f2, json={"lot_id": l_a2_pune["lot_id"], "consent_status": "CONSENTED"}).status_code == 200

    from fastapi import HTTPException

    with patch(
        "workflow_service.assign_transport_trip",
        side_effect=HTTPException(status_code=409, detail="Simulated trip allocation failure"),
    ):
        r_fail = client.post(f"/api/collectives/{cid}/convert-consignment", headers=h_agg)
        assert r_fail.status_code == 409

    # Verify zero leaked consignment reservations & collective remains unconverted
    colv_after = ws.get_collective(cid)
    assert colv_after is not None
    assert colv_after.status != "COMMITTED"
    assert all(m.consignment_id is None for m in colv_after.members)
    assert inv.get_inventory_lot(l_a_pune["lot_id"]).available_qty_q == 6.0  # type: ignore[union-attr]
    assert inv.get_inventory_lot(l_a2_pune["lot_id"]).available_qty_q == 6.0  # type: ignore[union-attr]
    active_cons = [c for c in ws.list_consignments() if c.status != "CANCELLED" and any(it.lot_id == l_a_pune["lot_id"] for it in c.items)]
    assert active_cons == []
    assert inv.audit_inventory_invariants()["all_valid"] is True


def test_wave2a_sz13_quality_passport_non_fabrication() -> None:
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=5.0, village="")

    # Private full passport must NOT invent "Nashik Corridor" or unrecorded cultivar
    pp_priv = client.get(f"/api/lots/{lot['lot_id']}/passport-full", headers=h_f).json()
    assert pp_priv["farmer_identity"]["village"] == "Not recorded"
    assert pp_priv["farmer_identity"]["village_recorded"] is False
    assert pp_priv["variety"] == "Not recorded"
    assert pp_priv["variety_recorded"] is False
    assert pp_priv["observations"]["observation_mode"] in ("ESTIMATED_CORRIDOR_CONDITIONS", "TIER_AMBIENT_ESTIMATE")

    # Public verify without village consent says Redacted (not "Nashik District")
    pub_hidden = client.get(f"/api/public/verify/{lot['lot_id']}").json()
    assert "Redacted" in pub_hidden["farmer_identity"]["village"]
    assert pub_hidden["variety"] == "Not recorded"

    # When farmer opts in to share village while village was unrecorded, still reports "Not recorded"
    assert client.patch(
        f"/api/lots/{lot['lot_id']}/passport-consent",
        headers=h_f,
        json={"share_farmer_name": True, "share_village": True},
    ).status_code == 200
    pub_shared = client.get(f"/api/public/verify/{lot['lot_id']}").json()
    assert pub_shared["farmer_identity"]["village"] == "Not recorded"
    assert pub_shared["chain_valid"] is True


def test_wave2b_sz05_weather_intelligence_provenance_and_parallel_summary() -> None:
    from engines.weather_service import get_corridor_weather_summary

    h_f = _login("ramesh@shelfzero.in", "farmer123")
    summary = get_corridor_weather_summary(force_refresh=True)
    assert summary["hubs_count"] == 6
    assert "provenance" in summary

    r_w = client.get("/api/weather/intelligence", headers=h_f)
    assert r_w.status_code == 200
    payload = r_w.json()
    assert len(payload["hubs"]) == 6
    assert payload["has_live_api_data"] is False
    assert all(h["stale_disclosure"] for h in payload["hubs"])


def test_wave2b_sz06_transport_booking_persistence_and_error_guards() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=4.0)
    trips = client.get("/api/trips?crop=tomato", headers=h_f).json()
    assert len(trips) >= 1
    trip = next(t for t in trips if t["free_q"] >= 4.0)

    r_ok = client.post(
        "/api/bookings/transport",
        headers=h_f,
        json={"lot_id": lot["lot_id"], "provider_id": trip["trip_id"]},
    )
    assert r_ok.status_code == 201, r_ok.text
    bkg = r_ok.json()
    assert bkg["booking_id"]
    assert bkg["status"] == "REQUESTED"

    # Duplicate transport booking on same full lot rejected cleanly
    r_dup = client.post(
        "/api/bookings/transport",
        headers=h_f,
        json={"lot_id": lot["lot_id"], "provider_id": trip["trip_id"]},
    )
    assert r_dup.status_code in (400, 409)


def test_wave2b_sz11_telemetry_history_and_provenance() -> None:
    h_op = _login("operator@shelfzero.in", "operator123")
    h_st = _login("storage@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    ch_id = state_manager.hubs[0].chambers[0].chamber_id
    lot_id = next(iter(state_manager.lots.keys()))

    # Before >= 2 persisted readings exist, chamber health discloses unavailable history
    h_before = client.get(f"/api/storage/chambers/{ch_id}/health", headers=h_st).json()
    assert h_before["has_historical_series"] is False
    assert h_before["history_count"] < 2
    assert h_before["history_unavailable_reason"]
    assert h_before["reading_mode"] in ("SIMULATED_BASELINE", "CURRENT_CHAMBER_STATE")

    hist_before = client.get(f"/api/storage/chambers/{ch_id}/history", headers=h_st)
    assert hist_before.status_code == 200
    assert hist_before.json()["has_historical_series"] is False

    # Lot intelligence cleanly reflects no fabricated telemetry chart when < 2 points exist
    intel_before = client.get(f"/api/intelligence/lots/{lot_id}", headers=h_op).json()
    assert intel_before["environment"]["has_historical_series"] is False

    # Ingest 2 genuine persisted telemetry readings -> history chart becomes available & properly labeled
    r1 = client.post(
        "/api/iot/telemetry",
        headers=h_op,
        json={"node_id": ch_id, "temp_c": 14.4, "rh_pct": 87.0, "door_open_sec": 0, "force": True, "reading_ts": "2026-12-18T01:00:00Z", "idempotency_key": "w2b-t1"},
    )
    assert r1.status_code == 200 and r1.json()["accepted"] is True
    r2 = client.post(
        "/api/iot/telemetry",
        headers=h_op,
        json={"node_id": ch_id, "temp_c": 14.8, "rh_pct": 86.0, "door_open_sec": 5, "force": True, "reading_ts": "2026-12-18T02:00:00Z", "idempotency_key": "w2b-t2"},
    )
    assert r2.status_code == 200 and r2.json()["accepted"] is True

    h_after = client.get(f"/api/storage/chambers/{ch_id}/health", headers=h_st).json()
    assert h_after["has_historical_series"] is True
    assert h_after["history_count"] >= 2
    assert h_after["reading_mode"] == "PHYSICAL_SENSOR"
    assert [p["temp_c"] for p in h_after["history"][-2:]] == [14.4, 14.8]


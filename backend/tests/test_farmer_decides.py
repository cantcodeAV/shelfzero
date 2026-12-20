"""The farmer decides: nobody can take, pool, sell or give away a farmer's crop without the farmer's yes."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from farmer_yes import farmer_says_yes, from_now
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


@pytest.fixture()
def who(monkeypatch):
    monkeypatch.setenv("SHELFZERO_DEMO_MODE", "1")

    def login(role: str, org: str) -> dict[str, str]:
        r = client.post("/api/auth/demo-session", json={"role": role, "org_id": org})
        assert r.status_code == 200, r.text
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    return {
        "farmer": login("farmer", "FRM-DEMO-01"), "other": login("farmer", "FRM-DEMO-02"),
        "group": login("aggregator", "AGG-DEMO-01"), "group2": login("aggregator", "AGG-DEMO-02"),
        "room": login("operator", "OPR-DEMO-01"), "truck": login("transport", "TRN-DEMO-01"),
    }


def _lot(who, qty=10.0):
    r = client.post("/api/lots", headers=who["farmer"], json={"farmer_name": "x", "crop": "tomato", "quantity_q": qty})
    assert r.status_code == 201, r.text
    return r.json()["lot_id"]


def _track(who, lot):
    r = client.get(f"/api/lots/{lot}/track", headers=who["farmer"])
    assert r.status_code == 200, r.text
    return r.json()


def _part(who, lot, kind):
    return next(p for p in _track(who, lot)["parts"] if p["kind"] == kind)


def _capacity(who, buyer):
    caps = client.get("/api/rescue/surplus", headers=who["room"]).json()["buyer_capacities"]
    return next(c["remaining_capacity_q"] for c in caps if c["buyer_id"] == buyer)


def _ask_food_bank(who, lot, by="room"):
    r = client.post(f"/api/rescue/lots/{lot}/execute", headers=who[by], json={"tier": 4, "target_id": "BUY-T4-01"})
    assert r.status_code == 201 and r.json()["status"] == "OFFERED", r.text
    return r.json()["rescue_id"]


@pytest.mark.parametrize("by", ["room", "group"])
def test_food_bank_waits_for_farmer(who, by):
    lot, before = _lot(who), _capacity(who, "BUY-T4-01")
    rid = _ask_food_bank(who, lot, by)
    t = _track(who, lot)
    assert t["open_q"] == 10 and _capacity(who, "BUY-T4-01") == before  # nothing is held by a question
    assert t["headline"]["code"] == "answer" and t["headline"]["yours"]
    part = _part(who, lot, "donation")
    assert part["place"]["type"] == "food_bank" and part["place"]["phone"] and part["asked_by"]["name"]

    url = f"/api/lots/{lot}/parts/rescue:{rid}/answer"
    for other in ("other", "room", "group"):
        assert client.post(url, headers=who[other], json={"yes": True}).status_code == 403
    for status in ("APPROVED", "DISPATCHED", "COMPLETED"):
        assert client.patch(f"/api/rescue/operations/{rid}", headers=who["room"], json={"status": status}).status_code == 409
    assert client.post(url, headers=who["farmer"], json={"yes": True}).status_code == 200
    assert _track(who, lot)["open_q"] == 0 and _capacity(who, "BUY-T4-01") == before - 10
    assert client.post(url, headers=who["farmer"], json={"yes": True}).status_code == 409  # only once


def test_farmer_can_cancel_until_pickup(who):
    lot, before = _lot(who), _capacity(who, "BUY-T4-01")
    was = client.get(f"/api/lots/{lot}", headers=who["farmer"]).json()
    rid = _ask_food_bank(who, lot)
    client.post(f"/api/lots/{lot}/parts/rescue:{rid}/answer", headers=who["farmer"], json={"yes": True})
    assert _part(who, lot, "donation")["can_cancel"]
    assert client.post(f"/api/lots/{lot}/parts/rescue:{rid}/cancel", headers=who["farmer"]).status_code == 200
    now = client.get(f"/api/lots/{lot}", headers=who["farmer"]).json()
    assert (now.get("status"), now.get("destination_id")) == (was.get("status"), was.get("destination_id"))
    assert _track(who, lot)["open_q"] == 10 and _capacity(who, "BUY-T4-01") == before

    rid = _ask_food_bank(who, lot)
    client.post(f"/api/lots/{lot}/parts/rescue:{rid}/answer", headers=who["farmer"], json={"yes": True})
    assert client.patch(f"/api/rescue/operations/{rid}", headers=who["room"], json={"status": "DISPATCHED"}).status_code == 200
    assert not _part(who, lot, "donation")["can_cancel"]
    assert client.post(f"/api/lots/{lot}/parts/rescue:{rid}/cancel", headers=who["farmer"]).status_code == 409


def test_saying_no_or_taking_the_question_back_changes_nothing(who):
    lot, before = _lot(who), _capacity(who, "BUY-T4-01")
    rid = _ask_food_bank(who, lot)
    assert client.post(f"/api/lots/{lot}/parts/rescue:{rid}/answer", headers=who["farmer"], json={"yes": False}).status_code == 200
    rid = _ask_food_bank(who, lot)
    assert client.patch(f"/api/rescue/operations/{rid}", headers=who["room"], json={"status": "CANCELLED"}).status_code == 200
    t = _track(who, lot)
    assert t["open_q"] == 10 and t["parts"] == [] and _capacity(who, "BUY-T4-01") == before


def test_old_approve_button_also_asks(who):
    lot = _lot(who)
    r = client.post(f"/api/rescue/{lot}/approve", headers=who["room"], json={"tier": 3})
    assert r.status_code == 202 and r.json()["waiting_for_farmer"]
    assert _track(who, lot)["open_q"] == 10


def test_group_takes_only_what_was_promised_to_it(who):
    lot = _lot(who)
    load = lambda g, q: client.post(  # noqa: E731
        "/api/consignments", headers=who[g], json={"allocations": [{"lot_id": lot, "allocated_qty_q": q}], "destination_id": "APMC-PUNE"}
    ).status_code
    assert load("group", 1) == 409
    farmer_says_yes(client, who["group"], who["farmer"], lot, 6)
    assert load("group2", 1) == 409  # a yes to one group is not a yes to another
    assert load("group", 4) == 201
    assert _track(who, lot)["open_q"] == 4  # the unpromised part stays with the farmer
    assert load("group", 4) == 409 and load("group", 2) == 201 and load("group", 1) == 409
    assert _track(who, lot)["open_q"] == 4


def test_farmer_takes_listing_back(who):
    lot = _lot(who)
    r = client.post("/api/listings", headers=who["farmer"], json={"lot_id": lot, "aggregator_id": "AGG-DEMO-01"})
    assert r.status_code == 201, r.text
    lst = r.json()["listing_id"]
    assert client.patch(f"/api/listings/{lst}/accept", headers=who["group"]).status_code == 200
    part = _part(who, lot, "group")
    assert part["can_cancel"] and client.post(f"/api/lots/{lot}/parts/{part['part_id']}/cancel", headers=who["farmer"]).status_code == 200
    assert _track(who, lot)["open_q"] == 10
    assert client.post(f"/api/listings/{lst}/collect", headers=who["group"], json={"collected_quantity_q": 10}).status_code == 409
    # after pickup it is too late
    lst = client.post("/api/listings", headers=who["farmer"], json={"lot_id": lot, "aggregator_id": "AGG-DEMO-01"}).json()["listing_id"]
    client.patch(f"/api/listings/{lst}/accept", headers=who["group"])
    assert client.post(f"/api/listings/{lst}/collect", headers=who["group"], json={"collected_quantity_q": 10}).status_code == 200
    assert client.post(f"/api/lots/{lot}/parts/listing:{lst}/cancel", headers=who["farmer"]).status_code == 409


def test_truck_that_left_cannot_be_booked(who):
    trip = {"owner_id": "TRN-DEMO-01", "origin_village": "Niphad", "destination_id": "APMC-PUNE", "capacity_q": 20, "price_inr_per_q": 100,
            "price_inr_per_crate": 20, "trip_mode": "Shared", "driver_name": "D", "driver_phone": "9000000000"}
    gone = client.post("/api/trips", headers=who["truck"], json={**trip, "departure_ts": from_now(-1), "arrival_ts": from_now(-1, 5)}).json()["trip_id"]
    soon = client.post("/api/trips", headers=who["truck"], json={**trip, "departure_ts": from_now(), "arrival_ts": from_now(1, 5)}).json()["trip_id"]
    seen = {t["trip_id"] for t in client.get("/api/trips", headers=who["farmer"]).json()}
    assert soon in seen and gone not in seen
    lot = _lot(who)
    assert client.post("/api/bookings/transport", headers=who["farmer"], json={"lot_id": lot, "provider_id": gone}).status_code in (400, 409)
    assert client.post("/api/bookings/transport", headers=who["farmer"], json={"lot_id": lot, "provider_id": soon}).status_code == 201
    part = _part(who, lot, "truck")
    assert part["driver"]["name"] == "D" and part["money"]["net_inr"] == 1000 and part["can_cancel"]


def test_crops_are_private(who):
    lot = _lot(who)
    assert client.get(f"/api/lots/{lot}/track", headers=who["other"]).status_code == 403
    assert lot not in {c["lot_id"] for c in client.get("/api/farmer/crops", headers=who["other"]).json()}
    assert lot in {c["lot_id"] for c in client.get("/api/farmer/crops", headers=who["farmer"]).json()}


def test_helpline_is_hidden_until_set(monkeypatch):
    monkeypatch.delenv("HELPLINE_PHONE", raising=False)
    assert client.get("/api/auth/config").json()["helpline_phone"] is None
    monkeypatch.setenv("HELPLINE_PHONE", "1800-000-000")
    assert client.get("/api/auth/config").json()["helpline_phone"] == "1800-000-000"


def test_sell_options_show_one_honest_sum(who):
    lot = _lot(who)
    url = f"/api/lots/{lot}/sell-options"
    assert client.get(url, headers=who["other"]).status_code == 403
    d = client.get(url, headers=who["farmer"]).json()
    good = [o for o in d["options"] if o["ok"]]
    assert {"mandi", "group", "food_bank"} <= {o["kind"] for o in good}
    for o in good:
        assert o["gross_inr"] == pytest.approx(o["rate_inr_q"] * 10)
        assert o["net_inr"] == pytest.approx(max(0, o["gross_inr"] - o["truck_inr"] - o["loss_inr"]), abs=1)
    assert [o["net_inr"] for o in good] == sorted((o["net_inr"] for o in good), reverse=True)


def test_money_shown_before_and_after_choosing_is_the_same(who):
    lot = _lot(who)
    options = client.get(f"/api/lots/{lot}/sell-options", headers=who["farmer"]).json()["options"]
    factory = next(o for o in options if o["kind"] == "factory" and o["ok"])
    r = client.post(f"/api/rescue/lots/{lot}/execute", headers=who["farmer"], json={"tier": 3, "target_id": factory["id"], "action": "APPROVE"})
    assert r.status_code == 201, r.text
    assert _part(who, lot, "direct")["money"]["net_inr"] == pytest.approx(factory["net_inr"], abs=1)

    lot = _lot(who)
    mandi = next(o for o in options if o["kind"] == "mandi" and o["ok"])
    plan = {"buyer_id": mandi["id"], "buyer_name": mandi["name"], "buyer_type": "mandi", "offer_inr_per_q": mandi["rate_inr_q"], "intent": "sell_now"}
    assert client.post(f"/api/lots/{lot}/plan", headers=who["farmer"], json=plan).status_code == 200
    saved = _track(who, lot)["plan"]
    assert saved["net_inr"] == pytest.approx(mandi["net_inr"], abs=1) and saved["place"]["km"]


def test_dates_are_the_farmers_own_calendar_days(who):
    ist = timezone(timedelta(hours=5, minutes=30))
    for back in (0, 1):
        day = (datetime.now(ist) - timedelta(days=back)).date()
        r = client.post("/api/lots", headers=who["farmer"], json={"farmer_name": "x", "crop": "onion", "quantity_q": 5, "harvest_date": day.isoformat()})
        assert r.status_code == 201, r.text
        picked = datetime.fromisoformat(r.json()["harvest_ts"].replace("Z", "+00:00"))
        assert picked.astimezone(ist).date() == day
    lot = r.json()["lot_id"]
    listing = client.post("/api/listings", headers=who["farmer"], json={"lot_id": lot, "aggregator_id": "AGG-DEMO-01"}).json()
    assert abs(datetime.now(timezone.utc) - datetime.fromisoformat(listing["created_ts"])) < timedelta(minutes=5)

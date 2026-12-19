"""Sell Together (Corridor Clearing with Cooperation Dividend) — engine properties, API lifecycle,
authorization, privacy, validation, re-plan and atomic commit."""
from __future__ import annotations

import json
import random
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

import clearing_service as clearing_svc
import workflow_store as wf_store
from engines import corridor_clearing as cc
from main import app

client = TestClient(app)


# ---------------------------------------------------------------------------
# Pure engine properties (no app state)
# ---------------------------------------------------------------------------

def test_transfers_balance_exactly_and_keep_everyone_at_or_above_fallback():
    rng = random.Random(42)
    for _ in range(400):
        n = rng.randint(2, 12)
        fallbacks = [rng.uniform(5_000, 90_000) for _ in range(n)]
        plan = [f + rng.uniform(-3_000, 3_000) for f in fallbacks]
        extra = rng.uniform(n + 1, 8_000)
        shift = (sum(fallbacks) + extra - sum(plan)) / n
        plan = [v + shift for v in plan]  # total plan = total fallback + extra
        qty = [rng.choice([5.0, 7.5, 12.0, 30.0]) for _ in range(n)]
        t, pool = cc.allocate_transfers(fallbacks, plan, qty)
        assert t is not None and pool >= 0
        assert sum(t) == 0
        assert all(isinstance(x, int) for x in t)
        for f, v, x in zip(fallbacks, plan, t):
            assert v + x >= f - 1e-9


def test_transfers_refuse_when_surplus_negative():
    t, pool = cc.allocate_transfers([100.0, 100.0], [90.0, 95.0], [1.0, 1.0])
    assert t is None and pool < 0


def test_price_dip_is_bounded_and_zero_inside_room():
    assert cc.price_dip(10, 20, 0.3) == 0.0
    assert cc.price_dip(40, 20, 0.3) == pytest.approx(0.3)
    assert cc.price_dip(10_000, 20, 0.45) == cc.MAX_PRICE_DIP
    assert cc.price_dip(40, 20, 0.0) == 0.0


def test_scenario_validation():
    with pytest.raises(cc.ClearingInputError):
        cc.normalize_scenario("extreme", 1.0)
    with pytest.raises(cc.ClearingInputError):
        cc.normalize_scenario("medium", 9.0)
    with pytest.raises(cc.ClearingInputError):
        cc.normalize_scenario("medium", float("nan"))
    assert cc.normalize_scenario(None, None)["crowding"] == cc.DEFAULT_CROWDING


# Synthetic corridor: every lot is individually best at Pune today.
def _fake_state(proc_cap: float = 500.0):
    markets = [
        SimpleNamespace(market_id="APMC-PUNE", name="Pune", price_multiplier={"tomato": 1.0}),
        SimpleNamespace(market_id="APMC-MUM", name="Mumbai", price_multiplier={"tomato": 1.0}),
    ]
    day = SimpleNamespace(day_offset=0, price_median_inr_q=3000.0)
    fc = SimpleNamespace(crops={"tomato": SimpleNamespace(days=[day])})
    return SimpleNamespace(
        markets=markets,
        hubs=[],
        secondary_buyers=[SimpleNamespace(buyer_id="PROC-1", name="Pulp Unit", intake_capacity_q=proc_cap)],
        lots={},
        crops_cfg={"tomato": {"reference_price_inr_per_q": 3000.0}},
        sim_time_iso="2026-12-19T00:00:00Z",
        get_availability_forecast=lambda crop="all": fc,
    )


def _participant(i: int, q: float = 10.0) -> cc.Participant:
    opts = [
        cc.Option("SELL_NOW_APMC-PUNE", "SELL_NOW", "Sell at Pune", "APMC-PUNE", None, 0, 2600.0 * q, 2700.0 * q, 1.0, "", ("APMC-PUNE", "tomato", 0)),
        cc.Option("SELL_NOW_APMC-MUM", "SELL_NOW", "Sell at Mumbai", "APMC-MUM", None, 0, 2450.0 * q, 2550.0 * q, 2.0, "", ("APMC-MUM", "tomato", 0)),
        cc.Option("PROCESS_PROC-1", "PROCESS", "Process", "PROC-1", None, 0, 1500.0 * q, 1500.0 * q, 0.5, "", None, "PROC-1"),
    ]
    return cc.Participant(f"LOT-{i}", f"FRM-{i}", f"Farmer {i}", "tomato", "A", q, opts, 0, 2600.0 * q)


def test_no_crowding_means_no_fake_gain():
    st = _fake_state()
    res = cc.compute_clearing(st, [_participant(i) for i in range(6)], crowding="off")
    assert res["outcome"] == "ABSTAIN"
    assert res["totals"]["surplus_inr"] <= 0


def test_crowding_spreads_the_wave_and_everyone_gains():
    st = _fake_state()
    parts = [_participant(i) for i in range(6)]  # 60q to Pune; room 20q
    res = cc.compute_clearing(st, parts, crowding="high")
    assert res["outcome"] == "OFFER", res["abstain_reason"]
    t = res["totals"]
    assert t["surplus_inr"] > 0 and t["transfers_sum_inr"] == 0 and t["lots_moved"] >= 1
    pune = next(f for f in res["market_flows"] if f["market_id"] == "APMC-PUNE")
    assert pune["together_q"] < pune["independent_q"]
    assert pune["together_price_dip_pct"] < pune["independent_price_dip_pct"]
    for p in res["participants"]:
        assert p["final_inr"] >= p["independent"]["net_inr"] - 1e-6
        assert p["gain_inr"] >= 0
    assert sum(p["transfer_inr"] for p in res["participants"]) == 0


def test_processor_capacity_is_never_exceeded():
    st = _fake_state(proc_cap=10.0)
    parts = [_participant(i) for i in range(8)]
    res = cc.compute_clearing(st, parts, crowding="high")
    proc_q = sum(p["quantity_q"] for p in res["participants"] if p["together"]["action"] == "PROCESS")
    assert proc_q <= 10.0 + 1e-6


def test_non_participant_volume_still_counts_as_crowding():
    st = _fake_state()
    parts = [_participant(i) for i in range(2)]
    ext = [cc.ExternalFlow("LOT-X", "tomato", 40.0, ("APMC-PUNE", "tomato", 0))]
    with_ext = cc.compute_clearing(st, parts, externals=ext, crowding="high")
    without = cc.compute_clearing(st, parts, crowding="high")
    assert with_ext["totals"]["independent_crowding_loss_inr"] > without["totals"]["independent_crowding_loss_inr"]


def test_fewer_than_two_participants_abstains():
    res = cc.compute_clearing(_fake_state(), [_participant(1)], crowding="high")
    assert res["outcome"] == "ABSTAIN"


# ---------------------------------------------------------------------------
# API lifecycle on the live corridor state
# ---------------------------------------------------------------------------

def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _create_lot(headers, farmer_id, farmer_name, crop="tomato", quantity_q=8.0):
    r = client.post(
        "/api/lots",
        headers=headers,
        json={"farmer_id": farmer_id, "farmer_name": farmer_name, "crop": crop, "quantity_q": quantity_q, "grade": "A", "destination_id": "APMC-PUNE"},
    )
    assert r.status_code == 201, r.text
    return r.json()


@pytest.fixture()
def corridor():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")
    h_f2 = _login("sunita@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_buy = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)
    l1 = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", "tomato", 8.0)
    l1b = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", "tomato", 6.0)
    l2 = _create_lot(h_f2, "FRM-1002", "Sunita Deshmukh", "tomato", 10.0)
    return SimpleNamespace(op=h_op, f1=h_f1, f2=h_f2, agg=h_agg, buy=h_buy, l1=l1, l1b=l1b, l2=l2)


def _assert_invariants(rnd: dict) -> None:
    if rnd.get("outcome") != "OFFER":
        return
    parts = rnd["participants"]
    assert sum(p["transfer_inr"] for p in parts) == 0
    for p in parts:
        assert p["final_inr"] >= p["independent"]["net_inr"] - 1e-6


def test_role_guards_and_input_validation(corridor):
    c = corridor
    assert client.post("/api/clearing/simulate", json={}).status_code == 401
    assert client.post("/api/clearing/simulate", headers=c.f1, json={}).status_code == 403
    assert client.post("/api/clearing/rounds", headers=c.buy, json={}).status_code == 403
    assert client.get("/api/clearing/my-offers", headers=c.op).status_code == 403
    assert client.post("/api/clearing/simulate", headers=c.op, json={"crowding": "extreme"}).status_code == 422
    assert client.post("/api/clearing/simulate", headers=c.op, json={"room_scale": 9}).status_code == 422
    assert client.post("/api/clearing/simulate", headers=c.op, json={"crop": "banana"}).status_code == 422
    assert client.get("/api/clearing/rounds/CLR-NOPE", headers=c.op).status_code == 404


def test_simulate_is_read_only_and_respects_invariants(corridor):
    c = corridor
    before = len(client.get("/api/clearing/rounds?limit=50", headers=c.op).json())
    r = client.post("/api/clearing/simulate", headers=c.agg, json={"crowding": "high"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "PREVIEW" and body["round_id"] is None
    assert body["scenario"]["provenance"] == "SCENARIO_ASSUMPTION"
    assert body["disclaimers"]
    _assert_invariants(body)
    assert len(client.get("/api/clearing/rounds?limit=50", headers=c.op).json()) == before


def test_full_offer_consent_decline_replan_lifecycle(corridor):
    c = corridor
    r = client.post("/api/clearing/rounds", headers=c.op, json={"crowding": "high"})
    assert r.status_code == 201, r.text
    rnd = r.json()
    assert rnd["status"] == "PENDING_ACCEPTANCE", rnd.get("abstain_reason")
    _assert_invariants(rnd)
    lot_ids = {p["lot_id"] for p in rnd["participants"]}
    assert {c.l1["lot_id"], c.l2["lot_id"]} <= lot_ids
    rid, v = rnd["round_id"], rnd["version"]

    # Farmer sees only their own lots and never another farmer's money or identity
    mine = client.get("/api/clearing/my-offers", headers=c.f1).json()
    offer = next(o for o in mine if o["round_id"] == rid)
    assert {p["lot_id"] for p in offer["my_lots"]} == {c.l1["lot_id"], c.l1b["lot_id"]}
    raw = json.dumps(offer)
    assert "FRM-1002" not in raw and "Sunita" not in raw

    # Cannot answer for someone else's lot; stale versions are rejected
    bad = client.post(f"/api/clearing/rounds/{rid}/respond", headers=c.f2, json={"lot_id": c.l1["lot_id"], "decision": "ACCEPT", "version": v})
    assert bad.status_code == 403
    stale = client.post(f"/api/clearing/rounds/{rid}/respond", headers=c.f1, json={"lot_id": c.l1["lot_id"], "decision": "ACCEPT", "version": v + 5})
    assert stale.status_code == 409
    invalid = client.post(f"/api/clearing/rounds/{rid}/respond", headers=c.f1, json={"lot_id": c.l1["lot_id"], "decision": "MAYBE", "version": v})
    assert invalid.status_code == 422

    ok = client.post(f"/api/clearing/rounds/{rid}/respond", headers=c.f1, json={"lot_id": c.l1["lot_id"], "decision": "ACCEPT", "version": v})
    assert ok.status_code == 200, ok.text
    assert next(p for p in ok.json()["my_lots"] if p["lot_id"] == c.l1["lot_id"])["response"] == "ACCEPTED"
    again = client.post(f"/api/clearing/rounds/{rid}/respond", headers=c.f1, json={"lot_id": c.l1["lot_id"], "decision": "ACCEPT", "version": v})
    assert again.status_code == 200  # idempotent

    # Commit is impossible before every participant accepts
    assert client.post(f"/api/clearing/rounds/{rid}/commit", headers=c.op).status_code == 409

    # Sunita says no: she keeps her plan, the rest is re-planned, her volume still counts
    dec = client.post(f"/api/clearing/rounds/{rid}/respond", headers=c.f2, json={"lot_id": c.l2["lot_id"], "decision": "DECLINE", "version": v})
    assert dec.status_code == 200, dec.text
    full = client.get(f"/api/clearing/rounds/{rid}", headers=c.op).json()
    assert full["version"] == v + 1
    assert c.l2["lot_id"] not in {p["lot_id"] for p in full["participants"]}
    out = next(o for o in full["opted_out"] if o["lot_id"] == c.l2["lot_id"])
    assert out["status"] == "DECLINED"
    _assert_invariants(full)
    if full["status"] in clearing_svc.ACTIVE_STATUSES:
        p1 = next(p for p in full["participants"] if p["lot_id"] == c.l1["lot_id"])
        assert p1["response"] in ("ACCEPTED", "PENDING")
        if p1["response"] == "PENDING":
            assert p1["terms_changed"] is True
    sun = client.get("/api/clearing/my-offers", headers=c.f2).json()
    assert any(o["round_id"] == rid and o["my_opted_out"] for o in sun)

    # Coordinator can remove an unreachable farmer's lot; cancel ends the round
    if full["status"] in clearing_svc.ACTIVE_STATUSES:
        other = next((p for p in full["participants"] if p["farmer_id"] not in ("FRM-1001",)), None)
        if other:
            rm = client.post(f"/api/clearing/rounds/{rid}/remove", headers=c.agg, json={"lot_id": other["lot_id"], "reason": "Phone unreachable"})
            assert rm.status_code == 200, rm.text
            _assert_invariants(rm.json())
    cur = client.get(f"/api/clearing/rounds/{rid}", headers=c.op).json()
    if cur["status"] in clearing_svc.ACTIVE_STATUSES:
        assert client.post(f"/api/clearing/rounds/{rid}/cancel", headers=c.op).json()["status"] == "CANCELLED"
    assert client.post(f"/api/clearing/rounds/{rid}/respond", headers=c.f1, json={"lot_id": c.l1["lot_id"], "decision": "ACCEPT", "version": cur["version"]}).status_code in (404, 409)


def test_new_round_supersedes_previous_active_round(corridor):
    c = corridor
    a = client.post("/api/clearing/rounds", headers=c.op, json={"crowding": "high"}).json()
    b = client.post("/api/clearing/rounds", headers=c.op, json={"crowding": "high"}).json()
    assert client.get(f"/api/clearing/rounds/{a['round_id']}", headers=c.op).json()["status"] in ("SUPERSEDED", "ABSTAINED")
    assert b["round_id"] != a["round_id"]


def _force(rid: str, mutate) -> None:
    rnd = clearing_svc._load(rid)
    mutate(rnd)
    clearing_svc._save(rnd)


def test_expired_offer_cannot_be_accepted(corridor):
    c = corridor
    rnd = client.post("/api/clearing/rounds", headers=c.op, json={"crowding": "high"}).json()
    assert rnd["status"] == "PENDING_ACCEPTANCE"
    past = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
    _force(rnd["round_id"], lambda r: r.update(expires_at=past))
    assert client.get(f"/api/clearing/rounds/{rnd['round_id']}", headers=c.op).json()["status"] == "EXPIRED"
    r = client.post(
        f"/api/clearing/rounds/{rnd['round_id']}/respond",
        headers=c.f1,
        json={"lot_id": c.l1["lot_id"], "decision": "ACCEPT", "version": rnd["version"]},
    )
    assert r.status_code == 409


def _accept_all(r):
    for p in r["participants"]:
        p["response"] = "ACCEPTED"
    r["status"] = "AGREED"


def test_commit_confirms_every_agreed_plan_through_existing_workflow(corridor):
    c = corridor
    rnd = client.post("/api/clearing/rounds", headers=c.op, json={"crowding": "high"}).json()
    assert rnd["status"] == "PENDING_ACCEPTANCE"
    # Test-only shortcut standing in for every participant's explicit consent
    _force(rnd["round_id"], _accept_all)
    res = client.post(f"/api/clearing/rounds/{rnd['round_id']}/commit", headers=c.agg)
    assert res.status_code == 200, res.text
    done = res.json()
    assert done["status"] == "COMMITTED" and done["committed_at"]
    assert sum(x["transfer_inr"] for x in done["settlement_ledger"]) == 0
    for p in done["participants"]:
        plan = wf_store.get_farmer_plan(p["lot_id"])
        assert plan is not None and plan.option_id == p["together"]["option_id"]
        assert plan.label.startswith("Sell Together:")
    # Idempotent re-commit, and no further changes allowed
    assert client.post(f"/api/clearing/rounds/{rnd['round_id']}/commit", headers=c.op).json()["status"] == "COMMITTED"
    assert client.post(f"/api/clearing/rounds/{rnd['round_id']}/cancel", headers=c.op).status_code == 409


def test_commit_revalidates_and_never_applies_partially(corridor):
    c = corridor
    rnd = client.post("/api/clearing/rounds", headers=c.op, json={"crowding": "high"}).json()
    assert rnd["status"] == "PENDING_ACCEPTANCE"
    _force(rnd["round_id"], _accept_all)
    # One lot disappears from the open pool (e.g. sold elsewhere) before confirmation
    from main import state_manager

    gone = rnd["participants"][0]["lot_id"]
    state_manager.lots[gone].status = "SOLD"
    try:
        res = client.post(f"/api/clearing/rounds/{rnd['round_id']}/commit", headers=c.op)
        assert res.status_code == 409
        after = client.get(f"/api/clearing/rounds/{rnd['round_id']}", headers=c.op).json()
        assert after["status"] != "COMMITTED"
        assert gone not in {p["lot_id"] for p in after["participants"]}
        assert after["version"] == rnd["version"] + 1
        for p in rnd["participants"][1:]:
            plan = wf_store.get_farmer_plan(p["lot_id"])
            assert plan is None or not plan.label.startswith("Sell Together:")
    finally:
        client.post("/api/crisis/reset", headers=c.op)

"""Tests for static domain priors (ICAR-DOGR/MSAMB/NHB/NSO-587) and the seeded Monte Carlo simulation."""
from datetime import date

from fastapi.testclient import TestClient

from engines import corridor_clearing as cc
from engines import monte_carlo as mc
from engines.monte_carlo import run_bccn_monte_carlo
from engines.static_priors import get_seasonal_congestion_prior, get_static_priors_summary
from main import app, state_manager


def test_static_priors_include_d05_onion_dormancy_and_sources():
    summary = get_static_priors_summary()
    assert summary["provenance"] == "STATIC_VERIFIED_PRIORS"
    assert summary["d05_onion_dormancy_bounds"]["u_shaped_sprouting_danger_zone_c"] == [5.0, 25.0]
    assert "MoSPI NSO Report No. 587" in summary["sources"]["smallholder_context"]["source"]

    dec_tomato = get_seasonal_congestion_prior("tomato", 10)
    assert dec_tomato["regime"] == "peak"
    assert dec_tomato["arrival_pressure_multiplier"] == 1.35


def test_monte_carlo_reproducible_and_valid_distributions():
    r1 = run_bccn_monte_carlo(state_manager, n_trials=200, seed=123, month=12)
    r2 = run_bccn_monte_carlo(state_manager, n_trials=200, seed=123, month=12)
    r3 = run_bccn_monte_carlo(state_manager, n_trials=200, seed=999, month=12)

    assert r1 == r2
    assert r1["n_lots"] > 0
    assert r1["independent_policy"]["net_inr"] != r3["independent_policy"]["net_inr"]
    assert r1["d06_hardcoded_kpis_used"] is False

    for policy in ("independent_policy", "bccn_cooperative_policy"):
        net = r1[policy]["net_inr"]
        assert net["p05"] <= net["p10"] <= net["median"] <= net["p90"] <= net["p95"]


def test_monte_carlo_uses_this_month_and_the_same_rules_for_both_sides():
    """If nobody joins, both sides are the same plan, so they must earn exactly the same."""
    r = run_bccn_monte_carlo(state_manager, n_trials=200, seed=7, participation_rate=0.0)
    assert r["month"] == date.today().month
    assert r["cooperative_gain_inr"]["p05"] == r["cooperative_gain_inr"]["p95"] == 0.0
    assert r["chance_no_difference"] == 1.0
    assert r["independent_policy"] == {
        k: v for k, v in r["bccn_cooperative_policy"].items() if k != "mean_fraction_lots_worse_off"
    }


def test_monte_carlo_says_when_its_prices_are_far_from_the_mandi_reports(monkeypatch):
    price = {("APMC-PUNE", "tomato", 0): 3600.0, ("APMC-PUNE", "onion", 0): 2400.0}
    reported = {"tomato": 1000.0, "onion": 2350.0}
    monkeypatch.setattr(mc, "get_mandi_intelligence", lambda c: {"summary": {"live_median_modal_inr_q": reported[c]}})
    assert mc._price_check(price, ["onion", "tomato"]) == [{"crop": "tomato", "used_inr_q": 3600, "reported_inr_q": 1000}]


def _crowded_wave():
    """Three farmers whose own advice is the same small mandi; a second mandi pays almost as much."""
    def option(market, value):
        return cc.Option(f"SELL_{market}", "SELL_NOW", market, market, None, 0, value, value, 2.0, "", (market, "tomato", 0))

    return [
        cc.Participant(f"LOT-{i}", f"FRM-{i}", f"Farmer {i}", "tomato", "A", 20.0,
                       [option("APMC-PUNE", 40000.0), option("APMC-MUM", 39500.0)], 0, 40000.0)
        for i in range(3)
    ]


def test_monte_carlo_finds_the_gain_when_everyone_would_crowd_one_mandi(monkeypatch):
    wave = _crowded_wave()
    monkeypatch.setattr(mc.clearing_service, "_eligible_lots", lambda s, c: ({p.lot_id: 20.0 for p in wave}, []))
    monkeypatch.setattr(mc.clearing_service, "_build", lambda s, ids, avail: (wave, []))
    r = run_bccn_monte_carlo(state_manager, n_trials=300, seed=5, participation_rate=1.0, farmer_id="FRM-1")

    assert r["cooperative_gain_inr"]["median"] > 0
    assert r["chance_together_pays_more"] > 0.5
    assert r["bccn_cooperative_policy"]["congestion_overflow_rate"] <= r["independent_policy"]["congestion_overflow_rate"]
    assert r["mine"]["n_lots"] == 1


def test_priors_and_monte_carlo_endpoints():
    with TestClient(app) as client:
        p = client.get("/api/priors/summary")
        assert p.status_code == 200
        assert "d05_onion_dormancy_bounds" in p.json()

        mc_res = client.post("/api/simulation/monte-carlo", json={"n_trials": 100})
        assert mc_res.status_code == 200
        body = mc_res.json()
        assert body["n_trials"] == 100
        assert body["d06_hardcoded_kpis_used"] is False
        assert "mine" not in body  # nobody is signed in

import math

from state import ShelfZeroStateManager


def test_pooled_dispatch_ortools_smallholder_savings_and_rules(tmp_path, monkeypatch):
    import db_store
    import workflow_store

    isolated_db = tmp_path / "pooling_test.db"
    monkeypatch.setattr(db_store, "DB_PATH", isolated_db)
    monkeypatch.setattr(workflow_store, "DB_PATH", isolated_db)
    sm = ShelfZeroStateManager()
    res = sm.pool_dispatch(apply=True)

    # 3 smallholder lots (6q tomato, 8q potato, 5q onion = 19q total)
    assert res.lot_count == 3
    assert res.total_quantity_q == 19.0
    assert res.unpooled_trip_count == 3
    assert res.pooled_trip_count == 1
    assert res.solver_used == "ortools_cvrptw"

    # Spec freight drop: ~₹316/q -> ~₹200/q (~37% savings)
    assert 310.0 <= res.unpooled_cost_per_q <= 320.0
    assert res.pooled_cost_per_q == 200.0
    assert 35.0 <= res.freight_savings_pct <= 38.0
    assert res.pooled_avg_fill_rate_pct == 95.0
    assert res.applied is True

    route = res.routes[0]
    # Exact quintal-km cost conservation
    allocated_total = round(sum(slot.pooled_cost_inr for slot in route.fefo_manifest), 2)
    assert math.isclose(allocated_total, route.pooled_trip_cost_inr, abs_tol=0.01)

    # FEFO unloading order: strictly non-decreasing RSL
    rsls = [slot.rsl_hours for slot in route.fefo_manifest]
    assert rsls == sorted(rsls)
    assert [slot.fefo_unload_order for slot in route.fefo_manifest] == [1, 2, 3]
    assert route.fefo_manifest[0].crop == "tomato"  # lowest RSL unloaded first

    # Cargo compatibility deck placement
    zones_by_crop = {slot.crop: slot.deck_zone for slot in route.fefo_manifest}
    assert zones_by_crop["potato"] == "BOTTOM_DECK"
    assert zones_by_crop["tomato"] == "TOP_DECK_CRATED"
    assert zones_by_crop["onion"] == "ISOLATED_PARTITION"

    # Compatibility rule checks present
    joined = " ".join(route.compatibility_checks)
    assert "Crush protection" in joined
    assert "Ethylene isolation" in joined
    assert "Strong-odor isolation" in joined

    # Pooling updates KPI transport_cost_per_q & logs POOL_DISPATCHED hash block
    snap = sm.get_state_snapshot()
    assert snap.kpis.transport_cost_per_q == 200.0
    passport = sm.get_passport("LOT-NSK-201")
    assert passport.chain_valid is True
    assert any(b.stage == "POOL_DISPATCHED" for b in passport.blocks)


def test_heuristic_fallback_clusters_within_truck_capacity():
    from engines.pooling_planner import _solve_heuristic_fallback

    sm = ShelfZeroStateManager()
    ready = [sm.lots[lid] for lid in ("LOT-NSK-201", "LOT-NSK-202", "LOT-NSK-203")]
    bins, solver = _solve_heuristic_fallback(ready, capacity_q=20.0)
    assert solver == "heuristic_fallback"
    assert len(bins) == 1
    assert sorted(bins[0]) == [0, 1, 2]

    # Tighter 14q capacity forces 2 trucks without exceeding cap
    bins2, _ = _solve_heuristic_fallback(ready, capacity_q=14.0)
    assert len(bins2) == 2
    for b in bins2:
        assert sum(ready[i].quantity_q for i in b) <= 14.0

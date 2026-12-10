import pytest

from state import ShelfZeroStateManager


@pytest.mark.parametrize(
    "crisis_type,target_id,expected_lot",
    [
        ("compressor_fail", "TRK-01", "LOT-NSK-104"),
        ("highway_jam", "TRK-01", "LOT-NSK-104"),
        ("door_open", "CHM-PMP-EVAP1", "LOT-NSK-105"),
        ("ethylene_alert", "CHM-PMP-EVAP1", "LOT-NSK-105"),
    ],
)
def test_all_four_crisis_injections_targeted_red_flip(crisis_type, target_id, expected_lot):
    sm = ShelfZeroStateManager()
    unaffected_lot_before = sm.lots["LOT-NSK-110"].model_copy(deep=True)

    result = sm.inject_crisis(crisis_type=crisis_type, target_id=target_id)
    assert expected_lot in result.affected_lot_ids
    assert sm.lots[expected_lot].risk_status == "RED"

    # Targeted re-planning: unaffected lots must remain completely untouched
    assert sm.lots["LOT-NSK-110"].risk_status == unaffected_lot_before.risk_status
    assert sm.lots["LOT-NSK-110"].temp_c == unaffected_lot_before.temp_c

    # 4-Tier Rescue Cascade populated in order 1..4
    assert [o.tier for o in result.options] == [1, 2, 3, 4]
    # Tier 2 hyperlocal buyer must be within 30 km air / ~38 km road
    assert result.options[1].distance_km <= 40.0
    # Tier 3 processor must recover 40-60% range (or close net after short haul)
    assert result.options[2].value_recovery_pct >= 35.0
    # Tier 4 zero-waste floor saves full lot weight in kg
    assert result.options[3].food_saved_kg == sm.lots[expected_lot].quantity_q * 100.0

    # Multilingual WhatsApp alert created (EN / MR / HI)
    assert len(sm.whatsapp_messages) >= 1
    wa = sm.whatsapp_messages[0]
    assert wa.lot_id == result.primary_lot_id
    assert len(wa.message_mr) > 10
    assert len(wa.message_hi) > 10


def test_rescue_approval_updates_kpis_truck_route_and_hash_chain():
    sm = ShelfZeroStateManager()
    kpis_before = sm.get_state_snapshot().kpis

    crisis = sm.inject_crisis("compressor_fail", "TRK-01")
    assert crisis.primary_lot_id == "LOT-NSK-104"
    assert sm.lots["LOT-NSK-104"].risk_status == "RED"

    resp = sm.approve_rescue(lot_id="LOT-NSK-104", tier=1)
    assert resp.lot.status == "RESCUED"
    assert resp.lot.risk_status != "RED"
    assert resp.lot.rescue_tier_applied == 1
    assert resp.alert_to_action_sec > 0.0
    assert resp.traceability_block.stage == "RESCUE_REROUTE"
    assert resp.traceability_block.payload_hash.startswith("sha256:")

    # Truck TRK-01 rerouted cleanly for live Leaflet polyline redraw
    trk = sm.trucks["TRK-01"]
    assert trk.rerouted is True
    assert trk.destination_id == resp.approved_option.target_id
    assert len(trk.waypoints) >= 2

    # Counterfactual KPIs reflect loss avoided & alert-to-action recorded
    assert resp.kpis.loss_avoided_inr > kpis_before.loss_avoided_inr
    assert resp.kpis.alert_to_action_sec > 0.0

    # Passport hash chain verifies valid AND detects tampering
    passport = sm.get_passport("LOT-NSK-104")
    assert passport.chain_valid is True
    assert any(b.stage == "CRISIS_DETECTED" for b in passport.blocks)
    assert any(b.stage == "RESCUE_REROUTE" for b in passport.blocks)

    # Simulate tampering on internal ledger block -> verify_chain must fail!
    sm.ledger._chains["LOT-NSK-104"][1].details = "TAMPERED DATA"
    assert sm.ledger.verify_chain("LOT-NSK-104") is False


@pytest.mark.parametrize(
    "tier,expected_stage",
    [
        (2, "RESCUE_LIQUIDATION"),
        (3, "RESCUE_PROCESSING"),
        (4, "RESCUE_DONATION"),
    ],
)
def test_rescue_tiers_2_3_4_traceability_stages(tier, expected_stage):
    sm = ShelfZeroStateManager()
    sm.inject_crisis("compressor_fail", "TRK-01")
    resp = sm.approve_rescue(lot_id="LOT-NSK-104", tier=tier)
    assert resp.lot.status == "RESCUED"
    assert resp.lot.rescue_tier_applied == tier
    assert resp.traceability_block.stage == expected_stage
    assert sm.get_passport("LOT-NSK-104").chain_valid is True


def test_double_pooling_does_not_double_count_savings_or_blocks():
    sm = ShelfZeroStateManager()
    sm.pool_dispatch(apply=True)
    net_after_first = sm.lots["LOT-NSK-201"].shelfzero_net_inr
    blocks_after_first = len(sm.get_passport("LOT-NSK-201").blocks)

    # Second apply call should be idempotent for already-pooled lots
    sm.pool_dispatch(apply=True)
    assert sm.lots["LOT-NSK-201"].shelfzero_net_inr == net_after_first
    assert len(sm.get_passport("LOT-NSK-201").blocks) == blocks_after_first


def test_crisis_red_status_persists_across_simulation_ticks_and_ambient_baseline_honest():
    sm = ShelfZeroStateManager()
    # Ambient onion lot should not receive fake +14.5% spoilage savings over ambient
    snap = sm.get_state_snapshot()
    amb_row = next(r for r in snap.counterfactual_ledger if r.lot_id == "LOT-NSK-109")
    assert amb_row.baseline_spoilage_pct == amb_row.shelfzero_spoilage_pct
    assert amb_row.kg_saved == 0.0

    # Forced crisis AF floor must survive simulation_tick() until rescued
    sm.inject_crisis("door_open", "CHM-PMP-EVAP1")
    assert sm.lots["LOT-NSK-105"].risk_status == "RED"
    sm.simulation_tick(dt_hours=0.05)
    assert sm.lots["LOT-NSK-105"].risk_status == "RED"


def test_live_esp32_red_excursion_triggers_alert_and_traceability_block():
    sm = ShelfZeroStateManager()
    sm.set_sensor_mode(False)
    res = sm.ingest_iot_telemetry("TRK-01", temp_c=33.0, rh_pct=50.0, door_open_sec=0)
    assert res["accepted"] is True
    assert "LOT-NSK-104" in res["red_alert_lot_ids"]
    assert sm.active_crisis is not None
    assert sm.active_crisis.primary_lot_id == "LOT-NSK-104"
    assert any(a.lot_id == "LOT-NSK-104" and not a.resolved for a in sm.alerts)
    passport = sm.get_passport("LOT-NSK-104")
    assert any(b.stage == "CRISIS_DETECTED" for b in passport.blocks)


def test_approve_infeasible_rescue_tier_raises_value_error():
    sm = ShelfZeroStateManager()
    # Set LOT-NSK-104 to very low RSL so Tier 1 (distant APMC) is infeasible
    sm.lots["LOT-NSK-104"].rsl_hours = 0.5
    sm.lots["LOT-NSK-104"].temp_c = 34.0
    sm.inject_crisis("compressor_fail", "TRK-01")
    t1 = next(o for o in sm.active_crisis.options if o.tier == 1)
    assert t1.feasible is False
    with pytest.raises(ValueError, match="infeasible"):
        sm.approve_rescue("LOT-NSK-104", tier=1)

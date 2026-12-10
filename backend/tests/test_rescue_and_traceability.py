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

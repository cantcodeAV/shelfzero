"""Comprehensive P2 Flagship Intelligence & Coordination Tests."""
from __future__ import annotations

from farmer_yes import farmer_says_yes
from fastapi.testclient import TestClient

import inventory_service as inv
from main import app

client = TestClient(app)


def _login(email: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _create_lot(
    headers: dict[str, str],
    farmer_id: str,
    farmer_name: str,
    crop: str = "tomato",
    quantity_q: float = 8.0,
    grade: str = "A",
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
            "destination_id": "APMC-PUNE",
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


# ---------------------------------------------------------------------------
# Step 0 Regression: POST /api/storage/book unified bypass fix + balance/return invariant
# ---------------------------------------------------------------------------

def test_p2_step0_storage_book_adapter_and_inventory_return_invariants():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=8.0)
    lot_id = lot["lot_id"]

    # Legacy POST /api/storage/book enforces biological safety (409 for tomato into cold 4C CHM-SNR-COLD1)
    assert (
        client.post(
            "/api/storage/book",
            headers=h_f,
            json={"lot_id": lot_id, "chamber_id": "CHM-SNR-COLD1"},
        ).status_code
        == 409
    )

    # Legacy POST /api/storage/book into safe chamber CHM-LSG-SOL1 creates ACTIVE reservation in ledger
    r_bk = client.post(
        "/api/storage/book",
        headers=h_f,
        json={"lot_id": lot_id, "chamber_id": "CHM-LSG-SOL1"},
    )
    assert r_bk.status_code == 200, r_bk.text
    res_list = inv.list_reservations(lot_id=lot_id, resource_type="storage_chamber", active_only=True)
    assert any(r.status == "ACTIVE" and r.resource_id == "CHM-LSG-SOL1" for r in res_list)

    # Partial delivery with explicit returned quantity + consignment cancel-after-dispatch audit
    lot2 = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="onion", quantity_q=10.0)
    l2_id = lot2["lot_id"]
    farmer_says_yes(client, h_agg, h_f, l2_id, 10.0)
    con = client.post(
        "/api/consignments",
        headers=h_agg,
        json={"allocations": [{"lot_id": l2_id, "allocated_qty_q": 10.0}], "destination_id": "APMC-PUNE"},
    ).json()
    cid = con["consignment_id"]

    inv.record_dispatch_and_delivery(
        lot_id=l2_id, phase="DISPATCHED", qty_q=10.0, actor_id="TRN-01", actor_role="transport", location="VEH-NSK-01"
    )
    # 7q accepted, 2q returned physically to stock, 1q spoilage loss
    inv.record_dispatch_and_delivery(
        lot_id=l2_id,
        phase="DELIVERED",
        qty_q=10.0,
        actor_id="BUY-HOT-01",
        actor_role="buyer",
        location="Pune",
        received_qty_q=7.0,
        returned_qty_q=2.0,
    )
    bal = inv.get_inventory_lot(l2_id)
    assert bal is not None
    assert bal.sold_qty_q == 7.0
    assert bal.available_qty_q == 2.0
    assert bal.returned_qty_q == 2.0
    assert bal.spoilage_loss_q == 1.0
    # Cancelling consignment after 7q sold must fail cleanly
    try:
        inv.transition_reservation(
            external_ref_id=cid, resource_type="consignment", new_status="CANCELLED", actor_id="OPR-01", actor_role="operator"
        )
        assert False, "Expected ValueError blocking cancel of already-sold consignment"
    except ValueError:
        pass
    inv_audit = inv.audit_inventory_invariants()
    assert inv_audit["all_valid"] is True


# ---------------------------------------------------------------------------
# P2.1: Lot Intelligence
# ---------------------------------------------------------------------------

def test_p2_1_lot_intelligence_risk_actions_and_inspections():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=9.0, grade="A")
    lot_id = lot["lot_id"]

    r_intel = client.get(f"/api/intelligence/lots/{lot_id}", headers=h_f)
    assert r_intel.status_code == 200, r_intel.text
    prof = r_intel.json()
    assert prof["lot_id"] == lot_id
    assert prof["inventory"]["available_qty_q"] == 9.0
    assert "MODELED_Q10_ESTIMATE" in prof["epistemic_labels"]["rsl_prediction"]
    assert {a["action"] for a in prof["candidate_actions"]} == {"SELL", "STORE", "TRANSPORT", "PROCESS", "INSPECT"}
    assert prof["suggested_next_action"]["feasible"] is True
    assert prof["fefo_priority"]["rank"] is not None

    # Record field inspection updating grade and verifying history
    r_insp = client.post(
        f"/api/lots/{lot_id}/inspections",
        headers=h_f,
        json={"grade": "B", "defects": ["minor stem scar"], "edible_ok": True, "processing_ok": True, "feed_ok": True, "notes": "Firm crate check"},
    )
    assert r_insp.status_code == 201, r_insp.text
    prof2 = client.get(f"/api/intelligence/lots/{lot_id}", headers=h_f).json()
    assert prof2["grade"] == "B"
    assert len(prof2["inspections"]) == 1
    assert prof2["epistemic_labels"]["inspection"] == "AVAILABLE"


# ---------------------------------------------------------------------------
# P2.2: Intelligent Market Matching
# ---------------------------------------------------------------------------

def test_p2_2_market_matching_scoring_rejection_and_explicit_confirmation():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    h_b1 = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    # Buyer demand requires Grade A Tomato <= ₹3000/q
    dem_tom = client.post(
        "/api/buyer/demands",
        headers=h_b1,
        json={"crop": "tomato", "grade": "A", "qty_q": 10.0, "max_price_inr_q": 3000.0, "destination_id": "APMC-PUNE"},
    ).json()
    # Second buyer demand wants Onion (wrong crop for tomato lot)
    dem_oni = client.post(
        "/api/buyer/demands",
        headers=h_b1,
        json={"crop": "onion", "grade": "A", "qty_q": 10.0, "max_price_inr_q": 2500.0, "destination_id": "APMC-PUNE"},
    ).json()

    lot_grade_b = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=8.0, grade="B")
    r_m_b = client.get(f"/api/matching/lots/{lot_grade_b['lot_id']}", headers=h_f)
    assert r_m_b.status_code == 200
    rep_b = r_m_b.json()
    assert rep_b["auto_allocated"] is False
    # Grade B lot must reject Grade A buyer demand and crop-mismatched onion demand
    rej_ids = {x["demand_id"] for x in rep_b["rejected_demands"]}
    assert dem_tom["demand_id"] in rej_ids
    assert dem_oni["demand_id"] in rej_ids
    # Mandi entries clearly marked NOT committed buyer demand
    mandis = [m for m in rep_b["matches"] if m["demand_classification"] == "MARKET_SUPPLY_BENCHMARK_NOT_DEMAND"]
    assert len(mandis) >= 1
    # Attempting to force confirm rejected Grade-A demand for Grade-B lot gets 409
    assert (
        client.post(
            f"/api/matching/lots/{lot_grade_b['lot_id']}/confirm-offer",
            headers=h_f,
            json={"demand_id": dem_tom["demand_id"]},
        ).status_code
        == 409
    )

    # Grade A lot matches cleanly, stays unallocated until explicitly confirmed
    lot_grade_a = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=8.0, grade="A")
    rep_a = client.get(f"/api/matching/lots/{lot_grade_a['lot_id']}", headers=h_f).json()
    top_dem = next(m for m in rep_a["matches"] if m.get("demand_id") == dem_tom["demand_id"])
    assert top_dem["feasible"] is True
    assert top_dem["estimated_net_realization_inr"] > 0
    assert inv.get_inventory_lot(lot_grade_a["lot_id"]).available_qty_q == 8.0  # type: ignore[union-attr]

    # Explicit confirmation reserves inventory cleanly
    r_conf = client.post(
        f"/api/matching/lots/{lot_grade_a['lot_id']}/confirm-offer",
        headers=h_f,
        json={"demand_id": dem_tom["demand_id"], "quantity_q": 8.0},
    )
    assert r_conf.status_code == 200, r_conf.text
    assert inv.get_inventory_lot(lot_grade_a["lot_id"]).reserved_qty_q == 8.0  # type: ignore[union-attr]


# ---------------------------------------------------------------------------
# P2.3: Collective Transport & Selling Engine
# ---------------------------------------------------------------------------

def test_p2_3_collective_consent_ortools_capacity_and_consignment_conversion():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")
    h_f2 = _login("sunita@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_b1 = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    l1 = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=8.0)
    l2 = _create_lot(h_f2, "FRM-1002", "Sunita Deshmukh", crop="tomato", quantity_q=10.0)

    r_colv = client.post(
        "/api/collectives",
        headers=h_agg,
        json={
            "title": "Pimpalgaon-Lasalgaon Tomato Pool",
            "destination_id": "APMC-PUNE",
            "buyer_id": "BUY-HOT-01",
            "members": [{"lot_id": l1["lot_id"]}, {"lot_id": l2["lot_id"]}],
        },
    )
    assert r_colv.status_code == 201, r_colv.text
    colv_id = r_colv.json()["collective_id"]
    assert all(m["consent_status"] == "PENDING" for m in r_colv.json()["members"])

    # Cannot plan or convert before explicit farmer consent
    assert client.post(f"/api/collectives/{colv_id}/plan-transport", headers=h_agg, json={}).status_code == 409

    # Cross-farmer consent blocked with 403
    assert (
        client.post(
            f"/api/collectives/{colv_id}/consent",
            headers=h_f2,
            json={"lot_id": l1["lot_id"], "consent_status": "CONSENTED"},
        ).status_code
        == 403
    )

    # Both farmers grant explicit consent
    assert (
        client.post(
            f"/api/collectives/{colv_id}/consent",
            headers=h_f1,
            json={"lot_id": l1["lot_id"], "consent_status": "CONSENTED"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/collectives/{colv_id}/consent",
            headers=h_f2,
            json={"lot_id": l2["lot_id"], "consent_status": "CONSENTED"},
        ).status_code
        == 200
    )

    # Oversized collective for small 15q van VEH-NSK-02 must reject with 409 Conflict
    assert (
        client.post(
            f"/api/collectives/{colv_id}/plan-transport",
            headers=h_agg,
            json={"vehicle_id": "VEH-NSK-02"},
        ).status_code
        == 409
    )

    # Planning onto fitting 20q VEH-NSK-01 succeeds with OR-Tools solver & transparent fee breakdown
    r_plan = client.post(
        f"/api/collectives/{colv_id}/plan-transport",
        headers=h_agg,
        json={"vehicle_id": "VEH-NSK-01", "agreed_rate_inr_q": 2700.0},
    )
    assert r_plan.status_code == 200, r_plan.text
    planned = r_plan.json()
    assert planned["route_plan"]["solver_used"] in ("ortools_cvrptw", "heuristic")
    assert all(m["expected_net_inr"] > 0 and m["expected_transport_inr"] > 0 for m in planned["members"])

    # Convert to consignment + trip + buyer order -> verify delivery & pro-rata settlement
    r_conv = client.post(f"/api/collectives/{colv_id}/convert-consignment", headers=h_agg)
    assert r_conv.status_code == 200, r_conv.text
    conv = r_conv.json()
    assert conv["collective"]["status"] == "COMMITTED"
    assert conv["consignment"]["total_qty_q"] == 18.0
    ord_id = conv["buyer_order"]["order_id"]
    assert client.patch(f"/api/buyer-orders/{ord_id}", headers=h_agg, json={"status": "ACCEPTED"}).status_code == 200

    assert (
        client.patch(
            f"/api/buyer-orders/{ord_id}",
            headers=h_b1,
            json={"status": "COMPLETED", "received_qty_q": 18.0},
        ).status_code
        == 200
    )


# ---------------------------------------------------------------------------
# P2.4: Digital Quality Passport & Public Privacy
# ---------------------------------------------------------------------------

def test_p2_4_passport_lineage_structured_events_and_public_privacy():
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    parent = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="onion", quantity_q=14.0)
    p_id = parent["lot_id"]
    split_res = client.post(
        f"/api/lots/{p_id}/split",
        headers=h_f,
        json={"split_qty_q": 5.0, "reason": "Export crate lot"},
    ).json()
    c_id = split_res["child_lot"]["lot_id"]

    # Public QR verification works WITHOUT Authorization token and hides farmer PII by default
    r_pub = client.get(f"/api/public/verify/{c_id}")
    assert r_pub.status_code == 200, r_pub.text
    pub = r_pub.json()
    assert pub["chain_valid"] is True
    assert pub["parent_lot_id"] == p_id
    assert pub["root_lot_id"] == p_id
    assert "Ramesh Patil" not in pub["farmer_identity"]["farmer_name"]
    assert "integrity" in pub["integrity_disclaimer"].lower()
    assert all("actor" in ev and "organization" in ev and "source" in ev for ev in pub["structured_events"])

    # Farmer explicitly opts in to share name publicly
    assert (
        client.patch(
            f"/api/lots/{c_id}/passport-consent",
            headers=h_f,
            json={"share_farmer_name": True, "share_village": True},
        ).status_code
        == 200
    )
    pub_consented = client.get(f"/api/public/verify/{c_id}").json()
    assert pub_consented["farmer_identity"]["farmer_name"] == "Ramesh Patil"


# ---------------------------------------------------------------------------
# P2.5: Surplus Rescue Network (Safety, Capacity Deduction, No Double Rescue)
# ---------------------------------------------------------------------------

def test_p2_5_surplus_rescue_safety_capacity_and_repeat_prevention():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    # Healthy tomato lot rescued via Tier 3 processor (BUY-T3-01)
    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=10.0)
    lid = lot["lot_id"]
    surp_before = client.get("/api/rescue/surplus", headers=h_op).json()
    cap_before = next(c["remaining_capacity_q"] for c in surp_before["buyer_capacities"] if c["buyer_id"] == "BUY-T3-01")

    r_exec = client.post(
        f"/api/rescue/lots/{lid}/execute",
        headers=h_f,
        json={"tier": 3, "target_id": "BUY-T3-01", "quantity_q": 10.0, "action": "APPROVE"},
    )
    assert r_exec.status_code == 201, r_exec.text

    # Capacity deducted cleanly
    surp_after = client.get("/api/rescue/surplus", headers=h_op).json()
    cap_after = next(c["remaining_capacity_q"] for c in surp_after["buyer_capacities"] if c["buyer_id"] == "BUY-T3-01")
    assert cap_after == cap_before - 10.0

    # Same lot cannot be rescued twice (409 Conflict)
    assert (
        client.post(
            f"/api/rescue/lots/{lid}/execute",
            headers=h_f,
            json={"tier": 2, "quantity_q": 10.0, "action": "APPROVE"},
        ).status_code
        == 409
    )

    # Unsafe produce (inspection edible_ok=False) cannot be sent to Tier 1/2 commercial or food_bank
    unsafe_lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=5.0)
    uid = unsafe_lot["lot_id"]
    client.post(
        f"/api/lots/{uid}/inspections",
        headers=h_f,
        json={"grade": "C", "defects": ["fungal rot"], "edible_ok": False, "processing_ok": False, "feed_ok": True},
    )
    assert (
        client.post(
            f"/api/rescue/lots/{uid}/execute",
            headers=h_f,
            json={"tier": 2, "action": "APPROVE"},
        ).status_code
        == 409
    )
    # Tier 4 human food_bank (BUY-T4-01) also blocked cleanly
    assert (
        client.post(
            f"/api/rescue/lots/{uid}/execute",
            headers=h_f,
            json={"tier": 4, "target_id": "BUY-T4-01", "action": "APPROVE"},
        ).status_code
        == 409
    )
    # Safe Tier 5 unavoidable disposal / composting logs spoilage cleanly
    r_disp = client.post(
        f"/api/rescue/lots/{uid}/execute",
        headers=h_op,
        json={"tier": 5, "action": "DISPOSE", "notes": "Composted after fungal reject"},
    )
    assert r_disp.status_code == 201
    assert inv.get_inventory_lot(uid).spoilage_loss_q == 5.0  # type: ignore[union-attr]


# ---------------------------------------------------------------------------
# P2.6: Digital Twin Filters, Events & Provenance
# ---------------------------------------------------------------------------

def test_p2_6_digital_twin_snapshot_filters_and_provenance():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f = _login("ramesh@shelfzero.in", "farmer123")
    client.post("/api/crisis/reset", headers=h_op)

    lot = _create_lot(h_f, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=6.0)
    r_twin = client.get("/api/digital-twin/snapshot?crop=tomato", headers=h_op)
    assert r_twin.status_code == 200, r_twin.text
    twin = r_twin.json()
    assert all(l["crop"] == "tomato" for l in twin["lots"])
    real_node = next(l for l in twin["lots"] if l["lot_id"] == lot["lot_id"])
    assert real_node["data_origin"] == "LIVE_REAL"
    assert "SEEDED_DEMO" in twin["data_provenance_legend"]
    assert "MODELED_PREDICTION" in twin["data_provenance_legend"]
    assert len(twin["hubs"]) == 3
    assert len(twin["timeline"]) > 0


# ---------------------------------------------------------------------------
# Cross-Module End-to-End Integration Consistency Check
# ---------------------------------------------------------------------------

def test_p2_cross_module_e2e_flow():
    h_op = _login("operator@shelfzero.in", "operator123")
    h_f1 = _login("ramesh@shelfzero.in", "farmer123")
    h_f2 = _login("sunita@shelfzero.in", "farmer123")
    h_agg = _login("aggregator@shelfzero.in", "provider123")
    h_b1 = _login("buyer@shelfzero.in", "provider123")
    client.post("/api/crisis/reset", headers=h_op)

    # 1. Buyer posts demand
    dem = client.post(
        "/api/buyer/demands",
        headers=h_b1,
        json={"crop": "tomato", "grade": "A", "qty_q": 16.0, "max_price_inr_q": 2850.0, "destination_id": "APMC-PUNE"},
    ).json()

    # 2. Farmers register harvest -> Lot Intelligence evaluates both
    l1 = _create_lot(h_f1, "FRM-1001", "Ramesh Patil", crop="tomato", quantity_q=7.0)
    l2 = _create_lot(h_f2, "FRM-1002", "Sunita Deshmukh", crop="tomato", quantity_q=9.0)
    assert client.get(f"/api/intelligence/lots/{l1['lot_id']}", headers=h_f1).json()["suggested_next_action"]["feasible"] is True

    # 3. Market Matching identifies Buyer Demand opportunity cleanly (non-auto)
    match_rep = client.get(f"/api/matching/lots/{l1['lot_id']}", headers=h_f1).json()
    assert any(m.get("demand_id") == dem["demand_id"] and m["feasible"] for m in match_rep["matches"])

    # 4. Collective groups both lots, collects consents, plans OR-Tools route & launches consignment + trip + order
    colv = client.post(
        "/api/collectives",
        headers=h_agg,
        json={
            "title": "Nashik Verified Buyer Collective",
            "destination_id": "APMC-PUNE",
            "buyer_demand_id": dem["demand_id"],
            "buyer_id": "BUY-HOT-01",
            "members": [{"lot_id": l1["lot_id"]}, {"lot_id": l2["lot_id"]}],
        },
    ).json()
    client.post(f"/api/collectives/{colv['collective_id']}/consent", headers=h_f1, json={"lot_id": l1["lot_id"], "consent_status": "CONSENTED"})
    client.post(f"/api/collectives/{colv['collective_id']}/consent", headers=h_f2, json={"lot_id": l2["lot_id"], "consent_status": "CONSENTED"})
    client.post(f"/api/collectives/{colv['collective_id']}/plan-transport", headers=h_agg, json={"vehicle_id": "VEH-NSK-01"})
    conv = client.post(f"/api/collectives/{colv['collective_id']}/convert-consignment", headers=h_agg).json()

    # 5. Buyer confirms delivery (after aggregator acceptance) -> Settlement created -> Digital Twin & Quality Passport reflect completion
    oid = conv["buyer_order"]["order_id"]
    cid = conv["consignment"]["consignment_id"]
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_agg, json={"status": "ACCEPTED"}).status_code == 200
    assert client.patch(f"/api/buyer-orders/{oid}", headers=h_b1, json={"status": "COMPLETED", "received_qty_q": 16.0}).status_code == 200
    stl = client.post(
        "/api/settlements",
        headers=h_agg,
        json={"consignment_id": cid, "order_id": oid, "transport_fee_inr": 3200.0, "handling_fee_inr": 640.0, "aggregator_commission_pct": 4.0},
    )
    assert stl.status_code == 201
    assert len(stl.json()["farmer_shares"]) == 2

    twin = client.get("/api/digital-twin/snapshot?crop=tomato", headers=h_op).json()
    assert any(c["collective_id"] == colv["collective_id"] and c["status"] == "COMMITTED" for c in twin["collectives"])
    pub = client.get(f"/api/public/verify/{l1['lot_id']}").json()
    assert pub["chain_valid"] is True and pub["settlement_status"] in ("PENDING", "PARTIALLY_PAID", "PAID")
    assert inv.audit_inventory_invariants()["all_valid"] is True

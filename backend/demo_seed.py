"""Isolated 13-account demo dataset and idempotent SQLite seeding for ShelfZero."""
from __future__ import annotations

import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List

import db_store
import inventory_service as inv
import workflow_store as wf_store
from demo_context import is_demo_db_active, resolve_demo_db_path, use_demo_db
from engines.traceability import TraceabilityLedger
from models import (
    AggregatorInfo,
    FarmerBookingRecord,
    ListingRecord,
    Location,
    Lot,
    RecommendedAction,
    SecondaryBuyer,
    SharedTripCargo,
    SharedTripView,
    StorageChamber,
    StorageCropSetting,
    StorageHub,
    TransporterInfo,
    Truck,
)

# Exact 13 demo identities across 6 role interfaces (3 + 2 + 2 + 2 + 2 + 2 = 13).
# Passwords are NEVER hardcoded here; they are read from SHELFZERO_DEMO_ACCOUNT_PASSWORD.
DEMO_ACCOUNTS: List[Dict[str, str]] = [
    # 3 Farmers
    {
        "farmer_id": "FRM-DEMO-01",
        "farmer_name": "Ramesh Patil (Demo)",
        "village": "Pimpalgaon Baswant",
        "email": "farmer.demo1@shelfzero.local",
        "phone": "+91-91111-10001",
        "role": "farmer",
        "org_id": "FRM-DEMO-01",
    },
    {
        "farmer_id": "FRM-DEMO-02",
        "farmer_name": "Sunita Deshmukh (Demo)",
        "village": "Lasalgaon",
        "email": "farmer.demo2@shelfzero.local",
        "phone": "+91-91111-10002",
        "role": "farmer",
        "org_id": "FRM-DEMO-02",
    },
    {
        "farmer_id": "FRM-DEMO-03",
        "farmer_name": "Vitthal Shinde (Demo)",
        "village": "Sinnar",
        "email": "farmer.demo3@shelfzero.local",
        "phone": "+91-91111-10003",
        "role": "farmer",
        "org_id": "FRM-DEMO-03",
    },
    # 2 FPO / Aggregators
    {
        "farmer_id": "AGG-DEMO-01",
        "farmer_name": "Sahyadri FPO Collective",
        "village": "Pimpalgaon Baswant",
        "email": "aggregator.demo1@shelfzero.local",
        "phone": "+91-91111-20001",
        "role": "aggregator",
        "org_id": "AGG-DEMO-01",
    },
    {
        "farmer_id": "AGG-DEMO-02",
        "farmer_name": "Lasalgaon Kisan FPO",
        "village": "Lasalgaon",
        "email": "aggregator.demo2@shelfzero.local",
        "phone": "+91-91111-20002",
        "role": "aggregator",
        "org_id": "AGG-DEMO-02",
    },
    # 2 Buyers
    {
        "farmer_id": "BUY-DEMO-01",
        "farmer_name": "Pune FreshMart & Hospitality",
        "village": "Pune",
        "email": "buyer.demo1@shelfzero.local",
        "phone": "+91-91111-30001",
        "role": "buyer",
        "org_id": "BUY-DEMO-01",
    },
    {
        "farmer_id": "BUY-DEMO-02",
        "farmer_name": "Mumbai Metro Foods & Exports",
        "village": "Mumbai APMC",
        "email": "buyer.demo2@shelfzero.local",
        "phone": "+91-91111-30002",
        "role": "buyer",
        "org_id": "BUY-DEMO-02",
    },
    # 2 Storage Owners
    {
        "farmer_id": "HUB-DEMO-01",
        "farmer_name": "Pimpalgaon Cool & Evaporative Hub",
        "village": "Niphad",
        "email": "storage.demo1@shelfzero.local",
        "phone": "+91-91111-40001",
        "role": "storage",
        "org_id": "HUB-DEMO-01",
    },
    {
        "farmer_id": "HUB-DEMO-02",
        "farmer_name": "Sinnar Cold Chain & Solar Vault",
        "village": "Sinnar",
        "email": "storage.demo2@shelfzero.local",
        "phone": "+91-91111-40002",
        "role": "storage",
        "org_id": "HUB-DEMO-02",
    },
    # 2 Transporters
    {
        "farmer_id": "TRN-DEMO-01",
        "farmer_name": "Sahyadri Reefer Freight",
        "village": "Nashik",
        "email": "transporter.demo1@shelfzero.local",
        "phone": "+91-91111-50001",
        "role": "transport",
        "org_id": "TRN-DEMO-01",
    },
    {
        "farmer_id": "TRN-DEMO-02",
        "farmer_name": "Godavari Express Agri Logistics",
        "village": "Lasalgaon",
        "email": "transporter.demo2@shelfzero.local",
        "phone": "+91-91111-50002",
        "role": "transport",
        "org_id": "TRN-DEMO-02",
    },
    # 2 Network Operators / Admins
    {
        "farmer_id": "OPR-DEMO-01",
        "farmer_name": "Ananya Kulkarni (Corridor Lead)",
        "village": "Nashik",
        "email": "operator.demo1@shelfzero.local",
        "phone": "+91-91111-60001",
        "role": "operator",
        "org_id": "OPR-DEMO-01",
    },
    {
        "farmer_id": "OPR-DEMO-02",
        "farmer_name": "Rajesh Sawant (Risk & Ops Auditor)",
        "village": "Pune",
        "email": "operator.demo2@shelfzero.local",
        "phone": "+91-91111-60002",
        "role": "operator",
        "org_id": "OPR-DEMO-02",
    },
]

DEMO_PRIMARY_EMAIL = "farmer.demo1@shelfzero.local"
DEMO_PRIMARY_ACCOUNT = DEMO_ACCOUNTS[0]


def _demo_ts(written: str) -> str:
    """The demo story was written for 17 December 2026. Move it so it always happens around today."""
    days = timedelta(days=(datetime.now(timezone.utc).date() - date(2026, 12, 17)).days)
    moved = datetime.fromisoformat(written.replace("Z", "+00:00")) + days
    return moved.strftime("%Y-%m-%dT%H:%M:%SZ") if written.endswith("Z") else moved.isoformat()


def keep_demo_demands_open() -> None:
    """A demo left running for days would have only expired buyer requests; move those on by two days."""
    now = datetime.now(timezone.utc)
    later = (now + timedelta(days=2)).strftime("%Y-%m-%dT18:00:00Z")
    with wf_store._connect() as conn:
        for row in conn.execute("SELECT demand_id, needed_by FROM buyer_demands WHERE status = 'OPEN'").fetchall():
            try:
                due = datetime.fromisoformat(str(row["needed_by"]).replace("Z", "+00:00"))
            except ValueError:
                continue
            if due.tzinfo is not None and due < now:
                conn.execute("UPDATE buyer_demands SET needed_by = ? WHERE demand_id = ?", (later, row["demand_id"]))
        conn.commit()


def get_demo_account_password() -> str:
    return os.environ.get("SHELFZERO_DEMO_ACCOUNT_PASSWORD", "").strip()


def get_demo_account_by_email(email: str) -> Dict[str, str] | None:
    clean = email.strip().lower()
    for acct in DEMO_ACCOUNTS:
        if acct["email"].lower() == clean:
            return dict(acct)
    return None


def get_demo_account_by_id(actor_id: str) -> Dict[str, str] | None:
    clean = actor_id.strip()
    for acct in DEMO_ACCOUNTS:
        if acct["farmer_id"] == clean:
            return dict(acct)
    return None


def build_demo_hubs() -> List[StorageHub]:
    return [
        StorageHub(
            hub_id="HUB-DEMO-01",
            name="Pimpalgaon Cool & Evaporative Hub",
            block="Niphad",
            lat=20.168,
            lng=73.988,
            chambers=[
                StorageChamber(
                    chamber_id="CHM-DEMO-1A",
                    name="Evaporative Cool Chamber E1",
                    storage_tier="evaporative",
                    capacity_q=40.0,
                    occupied_q=10.0,
                    temp_c=14.2,
                    rh_pct=88.0,
                    door_open_sec=0,
                    ethylene_ppm=0.14,
                    micro_sharing_available=True,
                    lot_ids=["LOT-DEMO-101"],
                ),
                StorageChamber(
                    chamber_id="CHM-DEMO-1B",
                    name="ZECC Clay Vault Z1",
                    storage_tier="zecc",
                    capacity_q=25.0,
                    occupied_q=0.0,
                    temp_c=16.2,
                    rh_pct=91.0,
                    door_open_sec=0,
                    ethylene_ppm=0.06,
                    micro_sharing_available=True,
                    lot_ids=[],
                ),
            ],
        ),
        StorageHub(
            hub_id="HUB-DEMO-02",
            name="Sinnar Cold Chain & Solar Vault",
            block="Sinnar",
            lat=19.845,
            lng=73.998,
            chambers=[
                StorageChamber(
                    chamber_id="CHM-DEMO-2A",
                    name="Cold Storage Vault C1 (7.5C)",
                    storage_tier="cold",
                    capacity_q=60.0,
                    occupied_q=12.0,
                    temp_c=7.5,
                    rh_pct=90.0,
                    door_open_sec=0,
                    ethylene_ppm=0.08,
                    micro_sharing_available=True,
                    lot_ids=["LOT-DEMO-301"],
                ),
                StorageChamber(
                    chamber_id="CHM-DEMO-2B",
                    name="Solar Cooling Chamber S1",
                    storage_tier="solar",
                    capacity_q=35.0,
                    occupied_q=0.0,
                    temp_c=12.0,
                    rh_pct=88.0,
                    door_open_sec=0,
                    ethylene_ppm=0.05,
                    micro_sharing_available=True,
                    lot_ids=[],
                ),
            ],
        ),
    ]


def build_demo_aggregators() -> List[AggregatorInfo]:
    return [
        AggregatorInfo(
            aggregator_id="AGG-DEMO-01",
            name="Sahyadri FPO Collective",
            village="Pimpalgaon Baswant",
            distance_km=3.8,
            offer_inr_per_q={"tomato": 2980.0, "onion": 2350.0, "potato": 1920.0},
            phone="+91-91111-20001",
        ),
        AggregatorInfo(
            aggregator_id="AGG-DEMO-02",
            name="Lasalgaon Kisan FPO",
            village="Lasalgaon",
            distance_km=9.4,
            offer_inr_per_q={"tomato": 2890.0, "onion": 2490.0, "potato": 1860.0},
            phone="+91-91111-20002",
        ),
    ]


def build_demo_transporters() -> List[TransporterInfo]:
    return [
        TransporterInfo(
            owner_id="TRN-DEMO-01",
            name="Sahyadri Reefer Freight",
            village="Nashik",
            phone="+91-91111-50001",
        ),
        TransporterInfo(
            owner_id="TRN-DEMO-02",
            name="Godavari Express Agri Logistics",
            village="Lasalgaon",
            phone="+91-91111-50002",
        ),
    ]


def build_demo_secondary_buyers(corridor_seed: Dict[str, Any]) -> List[SecondaryBuyer]:
    # Include the two dedicated demo commercial buyers + rescue processors/food banks for rescue workflows
    demo_buyers = [
        SecondaryBuyer(
            buyer_id="BUY-DEMO-01",
            name="Pune FreshMart & Hospitality",
            tier=2,
            category="hotel",
            lat=18.5204,
            lng=73.8567,
            accepted_crops=["tomato", "onion", "potato"],
            intake_capacity_q=40.0,
            offer_inr_per_q={"tomato": 3150.0, "onion": 2420.0, "potato": 1980.0},
            contact="+91-91111-30001",
        ),
        SecondaryBuyer(
            buyer_id="BUY-DEMO-02",
            name="Mumbai Metro Foods & Exports",
            tier=2,
            category="retail",
            lat=19.0760,
            lng=73.0090,
            accepted_crops=["onion", "potato", "tomato"],
            intake_capacity_q=60.0,
            offer_inr_per_q={"tomato": 3080.0, "onion": 2650.0, "potato": 2120.0},
            contact="+91-91111-30002",
        ),
    ]
    for raw in corridor_seed.get("secondary_buyers", []):
        if int(raw.get("tier", 2)) >= 3:
            demo_buyers.append(SecondaryBuyer(**raw))
    return demo_buyers


def build_demo_trucks() -> Dict[str, Truck]:
    return {
        "VEH-DEMO-1A": Truck(
            truck_id="VEH-DEMO-1A",
            driver_name="Santosh Gite",
            vehicle_type="Evaporative Reefer Van (40q)",
            storage_tier="reefer",
            capacity_q=40.0,
            load_q=4.0,
            status="IN_TRANSIT",
            lat=19.65,
            lng=73.55,
            temp_c=12.5,
            rh_pct=88.0,
            origin_id="HUB-DEMO-01",
            destination_id="APMC-PUNE",
            eta_hours=3.4,
            lot_ids=["LOT-DEMO-101"],
            waypoints=[[20.168, 73.988], [19.845, 73.998], [19.2, 73.89], [18.4876, 73.8669]],
            rerouted=False,
        ),
        "VEH-DEMO-2A": Truck(
            truck_id="VEH-DEMO-2A",
            driver_name="Mahesh Pawar",
            vehicle_type="Covered Onion Carrier (50q)",
            storage_tier="ambient",
            capacity_q=50.0,
            load_q=10.0,
            status="SCHEDULED",
            lat=20.145,
            lng=74.236,
            temp_c=23.5,
            rh_pct=62.0,
            origin_id="HUB-DEMO-02",
            destination_id="APMC-MUM",
            eta_hours=5.1,
            lot_ids=["LOT-DEMO-201"],
            waypoints=[[20.145, 74.236], [19.9975, 73.7898], [19.076, 73.009]],
            rerouted=False,
        ),
    }


def build_demo_lots() -> List[Lot]:
    return [
        # Farmer 1 (Pimpalgaon): Tomatoes in urgent / amber & red rescue states
        Lot(
            lot_id="LOT-DEMO-101",
            farmer_id="FRM-DEMO-01",
            farmer_name="Ramesh Patil (Demo)",
            crop="tomato",
            variety="Vaishali",
            quantity_q=14.0,
            harvest_ts=_demo_ts("2026-12-16T05:30:00Z"),
            grade="A",
            status="AT_HUB",
            location=Location(lat=20.168, lng=73.988, node_id="HUB-DEMO-01"),
            destination_id="APMC-PUNE",
            storage_tier="evaporative",
            temp_c=16.5,
            rh_pct=86.0,
            rsl_hours=38.0,
            eta_hours=3.4,
            risk_status="AMBER",
            spoilage_pct=6.5,
            baseline_net_inr=33200.0,
            shelfzero_net_inr=41600.0,
            distance_km=204.0,
            is_real_batch=True,
            recommended_action=RecommendedAction(
                action="POOL_AND_DISPATCH_TODAY",
                target_market="BUY-DEMO-01",
                net_value_median_inr=41600.0,
                net_value_low_inr=39400.0,
                net_value_high_inr=43200.0,
                reason_code="AMBER_TOMATO_MATCHED_PUNE",
            ),
        ),
        Lot(
            lot_id="LOT-DEMO-102",
            farmer_id="FRM-DEMO-01",
            farmer_name="Ramesh Patil (Demo)",
            crop="tomato",
            variety="Abhinav",
            quantity_q=9.0,
            harvest_ts=_demo_ts("2026-12-15T06:00:00Z"),
            grade="B",
            status="AT_RISK",
            location=Location(lat=20.172, lng=73.992, node_id="FARM-DEMO-01"),
            destination_id="APMC-PUNE",
            storage_tier="ambient",
            temp_c=24.8,
            rh_pct=78.0,
            rsl_hours=15.0,
            eta_hours=4.2,
            risk_status="RED",
            spoilage_pct=19.4,
            baseline_net_inr=14800.0,
            shelfzero_net_inr=23500.0,
            distance_km=168.0,
            is_real_batch=True,
            recommended_action=RecommendedAction(
                action="RESCUE_TO_PROCESSOR_OR_LOCAL_HOTEL",
                target_market="BUY-DEMO-01",
                net_value_median_inr=23500.0,
                net_value_low_inr=21800.0,
                net_value_high_inr=25100.0,
                reason_code="RED_SPOILAGE_RESCUE_REQUIRED",
            ),
        ),
        # Farmer 2 (Lasalgaon): Onions + compatible Tomatoes for collectives
        Lot(
            lot_id="LOT-DEMO-201",
            farmer_id="FRM-DEMO-02",
            farmer_name="Sunita Deshmukh (Demo)",
            crop="onion",
            variety="Nashik Red",
            quantity_q=22.0,
            harvest_ts=_demo_ts("2026-12-14T07:00:00Z"),
            grade="A",
            status="LISTED",
            location=Location(lat=20.145, lng=74.236, node_id="FARM-DEMO-02"),
            destination_id="APMC-MUM",
            storage_tier="ambient",
            temp_c=22.4,
            rh_pct=61.0,
            rsl_hours=190.0,
            eta_hours=5.1,
            risk_status="GREEN",
            spoilage_pct=1.8,
            baseline_net_inr=46200.0,
            shelfzero_net_inr=55900.0,
            distance_km=212.0,
            is_real_batch=True,
            recommended_action=RecommendedAction(
                action="HOLD_FOR_FPO_MUMBAI_DISPATCH",
                target_market="BUY-DEMO-02",
                net_value_median_inr=55900.0,
                net_value_low_inr=53500.0,
                net_value_high_inr=58400.0,
                reason_code="GREEN_ONION_EXPORT_MATCH",
            ),
        ),
        Lot(
            lot_id="LOT-DEMO-202",
            farmer_id="FRM-DEMO-02",
            farmer_name="Sunita Deshmukh (Demo)",
            crop="tomato",
            variety="Heem Sohna",
            quantity_q=7.5,
            harvest_ts=_demo_ts("2026-12-16T07:30:00Z"),
            grade="A",
            status="AT_FARM",
            location=Location(lat=20.149, lng=74.229, node_id="FARM-DEMO-02"),
            destination_id="APMC-PUNE",
            storage_tier="zecc",
            temp_c=16.0,
            rh_pct=89.0,
            rsl_hours=52.0,
            eta_hours=4.0,
            risk_status="AMBER",
            spoilage_pct=4.1,
            baseline_net_inr=18100.0,
            shelfzero_net_inr=22400.0,
            distance_km=196.0,
            is_real_batch=True,
            recommended_action=RecommendedAction(
                action="JOIN_COLLECTIVE_POOL",
                target_market="BUY-DEMO-01",
                net_value_median_inr=22400.0,
                net_value_low_inr=21000.0,
                net_value_high_inr=23800.0,
                reason_code="COLLECTIVE_TOMATO_CANDIDATE",
            ),
        ),
        # Farmer 3 (Sinnar): Potatoes stored in HUB-DEMO-02 + Onions
        Lot(
            lot_id="LOT-DEMO-301",
            farmer_id="FRM-DEMO-03",
            farmer_name="Vitthal Shinde (Demo)",
            crop="potato",
            variety="Kufri Jyoti",
            quantity_q=30.0,
            harvest_ts=_demo_ts("2026-12-12T06:15:00Z"),
            grade="A",
            status="AT_HUB",
            location=Location(lat=19.845, lng=73.998, node_id="HUB-DEMO-02"),
            destination_id="APMC-MUM",
            storage_tier="cold",
            temp_c=7.5,
            rh_pct=90.0,
            rsl_hours=240.0,
            eta_hours=4.5,
            risk_status="GREEN",
            spoilage_pct=1.2,
            baseline_net_inr=50400.0,
            shelfzero_net_inr=61200.0,
            distance_km=184.0,
            is_real_batch=True,
            recommended_action=RecommendedAction(
                action="SUPPLY_MUMBAI_RETAIL_CONTRACT",
                target_market="BUY-DEMO-02",
                net_value_median_inr=61200.0,
                net_value_low_inr=58900.0,
                net_value_high_inr=63500.0,
                reason_code="COLD_POTATO_STABLE_SUPPLY",
            ),
        ),
        Lot(
            lot_id="LOT-DEMO-302",
            farmer_id="FRM-DEMO-03",
            farmer_name="Vitthal Shinde (Demo)",
            crop="onion",
            variety="Bhima Shakti",
            quantity_q=11.0,
            harvest_ts=_demo_ts("2026-12-15T08:00:00Z"),
            grade="B",
            status="AT_FARM",
            location=Location(lat=19.852, lng=74.006, node_id="FARM-DEMO-03"),
            destination_id="APMC-PUNE",
            storage_tier="ambient",
            temp_c=23.8,
            rh_pct=65.0,
            rsl_hours=78.0,
            eta_hours=3.9,
            risk_status="AMBER",
            spoilage_pct=3.8,
            baseline_net_inr=21500.0,
            shelfzero_net_inr=26400.0,
            distance_km=156.0,
            is_real_batch=True,
            recommended_action=RecommendedAction(
                action="LIST_WITH_FPO_OR_BUYER",
                target_market="BUY-DEMO-02",
                net_value_median_inr=26400.0,
                net_value_low_inr=25100.0,
                net_value_high_inr=27900.0,
                reason_code="ONION_GRADE_B_MATCH",
            ),
        ),
    ]


def ensure_demo_accounts_seeded() -> None:
    """Idempotently ensure ONLY the 13 demo accounts exist in the active demo DB."""
    if not is_demo_db_active():
        return
    pw = get_demo_account_password()
    for acct in DEMO_ACCOUNTS:
        db_store.upsert_demo_farmer_account(
            farmer_id=acct["farmer_id"],
            farmer_name=acct["farmer_name"],
            village=acct["village"],
            email=acct["email"],
            phone=acct["phone"],
            role=acct["role"],
            org_id=acct["org_id"],
            password=pw,
        )


def _seed_demo_workflows_idempotent() -> None:
    """Populate interconnected demo lots, storage, listings, buyers, transport, and settlements once."""
    now_iso = datetime.now(timezone.utc).isoformat()
    # 1. Seed unified inventory ledger for all 6 demo lots cleanly
    lot_specs = [
        ("LOT-DEMO-101", "FRM-DEMO-01", "tomato", "A", 14.0, "HUB-DEMO-01", "AT_HUB"),
        ("LOT-DEMO-102", "FRM-DEMO-01", "tomato", "B", 9.0, "FARM-DEMO-01", "AT_RISK"),
        ("LOT-DEMO-201", "FRM-DEMO-02", "onion", "A", 22.0, "FARM-DEMO-02", "LISTED"),
        ("LOT-DEMO-202", "FRM-DEMO-02", "tomato", "A", 7.5, "FARM-DEMO-02", "AT_FARM"),
        ("LOT-DEMO-301", "FRM-DEMO-03", "potato", "A", 30.0, "HUB-DEMO-02", "AT_HUB"),
        ("LOT-DEMO-302", "FRM-DEMO-03", "onion", "B", 11.0, "FARM-DEMO-03", "AT_FARM"),
    ]
    for lid, fid, crop, grade, qty_q, loc, status in lot_specs:
        inv.ensure_inventory_lot(
            lot_id=lid,
            farmer_id=fid,
            crop=crop,
            grade=grade,
            quantity_q=qty_q,
            location=loc,
            status=status,
        )

    # 2. Seed storage crop settings
    hubs = build_demo_hubs()
    existing_settings = db_store.load_storage_crop_settings()
    if not existing_settings:
        demo_settings: List[StorageCropSetting] = []
        for hub in hubs:
            demo_settings.extend(
                [
                    StorageCropSetting(hub_id=hub.hub_id, crop="tomato", accepted=True, price_inr_per_q=66.5 if hub.hub_id == "HUB-DEMO-01" else 98.0, price_unit="week"),
                    StorageCropSetting(hub_id=hub.hub_id, crop="onion", accepted=True, price_inr_per_q=49.0 if hub.hub_id == "HUB-DEMO-01" else 70.0, price_unit="week"),
                    StorageCropSetting(hub_id=hub.hub_id, crop="potato", accepted=True, price_inr_per_q=45.5 if hub.hub_id == "HUB-DEMO-01" else 59.5, price_unit="week"),
                ]
            )
        db_store.save_storage_crop_settings(demo_settings)

    # 3. Check workflow sentinel so interconnected workflow records are seeded cleanly once
    with wf_store._connect() as conn:
        existing_con = conn.execute("SELECT COUNT(*) FROM consignments WHERE consignment_id LIKE 'CON-DEMO-%'").fetchone()[0]
        if existing_con > 0:
            return

    # Farmer listings (Aggregator 1 vs Aggregator 2 isolated)
    db_store.save_listing(
        ListingRecord(
            listing_id="LST-DEMO-01",
            lot_id="LOT-DEMO-101",
            farmer_id="FRM-DEMO-01",
            farmer_name="Ramesh Patil (Demo)",
            farmer_phone="+91-91111-10001",
            village="Pimpalgaon Baswant",
            grade="A",
            aggregator_id="AGG-DEMO-01",
            aggregator_name="Sahyadri FPO Collective",
            crop="tomato",
            quantity_q=4.0,
            collected_quantity_q=4.0,
            expected_price_inr_q=2980.0,
            sale_price_inr_q=3150.0,
            buyer_name="Pune FreshMart & Hospitality",
            sold_ts=now_iso,
            status="SOLD",
            created_ts=now_iso,
        )
    )
    db_store.save_listing(
        ListingRecord(
            listing_id="LST-DEMO-02",
            lot_id="LOT-DEMO-201",
            farmer_id="FRM-DEMO-02",
            farmer_name="Sunita Deshmukh (Demo)",
            farmer_phone="+91-91111-10002",
            village="Lasalgaon",
            grade="A",
            aggregator_id="AGG-DEMO-02",
            aggregator_name="Lasalgaon Kisan FPO",
            crop="onion",
            quantity_q=10.0,
            collected_quantity_q=0.0,
            expected_price_inr_q=2490.0,
            status="LISTED",
            created_ts=now_iso,
        )
    )

    # Collection Requests
    cr1 = wf_store.create_collection_request(
        lot_id="LOT-DEMO-101",
        farmer_id="FRM-DEMO-01",
        farmer_name="Ramesh Patil (Demo)",
        crop="tomato",
        grade="A",
        village="Pimpalgaon Baswant",
        requested_qty_q=4.0,
        proposed_pickup_ts=_demo_ts("2026-12-17T09:00:00Z"),
        destination_id="APMC-PUNE",
        aggregator_id="AGG-DEMO-01",
    )
    wf_store.update_collection_request(cr1.request_id, "ACCEPTED", accepted_qty_q=4.0)
    wf_store.update_collection_request(cr1.request_id, "COLLECTED", accepted_qty_q=4.0)

    wf_store.create_collection_request(
        lot_id="LOT-DEMO-201",
        farmer_id="FRM-DEMO-02",
        farmer_name="Sunita Deshmukh (Demo)",
        crop="onion",
        grade="A",
        village="Lasalgaon",
        requested_qty_q=10.0,
        proposed_pickup_ts=_demo_ts("2026-12-17T10:30:00Z"),
        destination_id="APMC-MUM",
        aggregator_id="AGG-DEMO-02",
    )

    # Consignments
    con1 = wf_store.create_consignment(
        aggregator_id="AGG-DEMO-01",
        destination_id="APMC-PUNE",
        crop="tomato",
        grade="A",
        target_window="Next 18 hours",
        buyer_id="BUY-DEMO-01",
        items=[{"lot_id": "LOT-DEMO-101", "farmer_id": "FRM-DEMO-01", "farmer_name": "Ramesh Patil (Demo)", "allocated_qty_q": 4.0, "max_available_q": 14.0, "grade": "A"}],
        consignment_id="CON-DEMO-01",
    )
    con2 = wf_store.create_consignment(
        aggregator_id="AGG-DEMO-02",
        destination_id="APMC-MUM",
        crop="onion",
        grade="A",
        target_window="Next 24 hours",
        buyer_id="BUY-DEMO-02",
        items=[{"lot_id": "LOT-DEMO-201", "farmer_id": "FRM-DEMO-02", "farmer_name": "Sunita Deshmukh (Demo)", "allocated_qty_q": 10.0, "max_available_q": 22.0, "grade": "A"}],
        consignment_id="CON-DEMO-02",
    )
    with wf_store._connect() as conn:
        conn.execute("UPDATE consignments SET status = 'READY_FOR_BUYER' WHERE consignment_id = ?", (con2.consignment_id,))
        conn.commit()
    inv.reserve_inventory_resource(
        lot_id="LOT-DEMO-101",
        resource_type="consignment",
        resource_id="CON-DEMO-01",
        quantity_q=4.0,
        requester_id="AGG-DEMO-01",
        requester_role="aggregator",
        status="CONFIRMED",
        external_ref_id="CON-DEMO-01",
        reason="Demo seed pooled consignment CON-DEMO-01",
    )
    inv.reserve_inventory_resource(
        lot_id="LOT-DEMO-201",
        resource_type="consignment",
        resource_id="CON-DEMO-02",
        quantity_q=10.0,
        requester_id="AGG-DEMO-02",
        requester_role="aggregator",
        status="CONFIRMED",
        external_ref_id="CON-DEMO-02",
        reason="Demo seed pooled consignment CON-DEMO-02",
    )

    # Buyer Demands & Orders (isolated per buyer org)
    wf_store.create_buyer_demand(
        buyer_id="BUY-DEMO-01",
        buyer_name="Pune FreshMart & Hospitality",
        crop="tomato",
        grade="A",
        qty_q=15.0,
        max_price_inr_q=3150.0,
        destination_id="APMC-PUNE",
        needed_by=_demo_ts("2026-12-18T12:00:00Z"),
        notes="Grade A firm tomatoes for Pune hotel chain",
    )
    wf_store.create_buyer_demand(
        buyer_id="BUY-DEMO-02",
        buyer_name="Mumbai Metro Foods & Exports",
        crop="onion",
        grade="A",
        qty_q=25.0,
        max_price_inr_q=2650.0,
        destination_id="APMC-MUM",
        needed_by=_demo_ts("2026-12-19T10:00:00Z"),
        notes="Cured Nashik Red onions for Vashi distribution",
    )
    wf_store.create_buyer_demand(
        buyer_id="BUY-DEMO-02",
        buyer_name="Mumbai Metro Foods & Exports",
        crop="potato",
        grade="A",
        qty_q=15.0,
        max_price_inr_q=2120.0,
        destination_id="APMC-MUM",
        needed_by=_demo_ts("2026-12-20T10:00:00Z"),
        notes="Cold-chain Grade A table potatoes",
    )

    # Orders are created while consignments are READY_FOR_BUYER / ORDER_PENDING; CON-DEMO-01 then advances to ORDER_ACCEPTED / IN_TRANSIT
    ord1 = wf_store.create_buyer_order(
        consignment_id="CON-DEMO-01",
        buyer_id="BUY-DEMO-01",
        buyer_name="Pune FreshMart & Hospitality",
        crop="tomato",
        agreed_qty_q=4.0,
        agreed_rate_inr_q=3150.0,
        delivery_deadline=_demo_ts("2026-12-17T18:00:00Z"),
        terms="Payment on dockside grade inspection",
    )
    wf_store.update_buyer_order(order_id=ord1.order_id, status="ACCEPTED")
    wf_store.update_buyer_order(
        order_id=ord1.order_id,
        status="COMPLETED",
        received_qty_q=4.0,
        discrepancy_notes="Dockside Grade-A weight verified cleanly (4.0q / 4.0q)",
    )
    wf_store.update_consignment_status("CON-DEMO-01", "DELIVERED")
    wf_store.create_buyer_order(
        consignment_id="CON-DEMO-02",
        buyer_id="BUY-DEMO-02",
        buyer_name="Mumbai Metro Foods & Exports",
        crop="onion",
        agreed_qty_q=10.0,
        agreed_rate_inr_q=2650.0,
        delivery_deadline=_demo_ts("2026-12-18T16:00:00Z"),
        terms="Vashi APMC bay 4 delivery",
    )

    # Storage Bookings:
    # Slice A (4q CON-DEMO-01) was received into cooling & released onto dispatch trip.
    sb1 = wf_store.create_storage_booking(
        lot_id="LOT-DEMO-101",
        consignment_id="CON-DEMO-01",
        farmer_id="FRM-DEMO-01",
        farmer_name="Ramesh Patil (Demo)",
        hub_id="HUB-DEMO-01",
        chamber_id="CHM-DEMO-1A",
        crop="tomato",
        requested_qty_q=4.0,
        chamber_capacity_q=40.0,
        chamber_occupied_q=0.0,
        duration_days=3,
        tariff_inr_q_day=9.5,
    )
    wf_store.update_storage_booking(sb1.booking_id, status="APPROVED")
    wf_store.update_storage_booking(sb1.booking_id, status="RECEIVED_IN_STORAGE", received_qty_q=4.0)
    wf_store.update_storage_booking(sb1.booking_id, status="RELEASED", released_qty_q=4.0, reason="Released onto CON-DEMO-01 Pune truck")
    # Slice B (remaining 10q of LOT-DEMO-101) actively stored in CHM-DEMO-1A (available to Farmer for sale/dispatch)
    sb_hold = wf_store.create_storage_booking(
        lot_id="LOT-DEMO-101",
        consignment_id=None,
        farmer_id="FRM-DEMO-01",
        farmer_name="Ramesh Patil (Demo)",
        hub_id="HUB-DEMO-01",
        chamber_id="CHM-DEMO-1A",
        crop="tomato",
        requested_qty_q=10.0,
        chamber_capacity_q=40.0,
        chamber_occupied_q=0.0,
        duration_days=7,
        tariff_inr_q_day=9.5,
    )
    wf_store.update_storage_booking(sb_hold.booking_id, status="APPROVED")
    wf_store.update_storage_booking(sb_hold.booking_id, status="RECEIVED_IN_STORAGE", received_qty_q=10.0)
    inv.reserve_inventory_resource(
        lot_id="LOT-DEMO-101",
        resource_type="storage_chamber",
        resource_id="CHM-DEMO-1A",
        quantity_q=10.0,
        requester_id="FRM-DEMO-01",
        requester_role="farmer",
        status="ACTIVE",
        external_ref_id=sb_hold.booking_id,
        resource_capacity_q=40.0,
        resource_occupied_q=0.0,
        reason="Demo seed active storage hold for remaining 10.0q LOT-DEMO-101",
    )
    db_store.save_booking(
        FarmerBookingRecord(
            booking_id="STB-DEMO-01",
            type="storage",
            lot_id="LOT-DEMO-101",
            farmer_id="FRM-DEMO-01",
            requester_type="farmer",
            requester_id="FRM-DEMO-01",
            requester_name="Ramesh Patil (Demo)",
            requester_phone="+91-91111-10001",
            pickup_location="Pimpalgaon Baswant",
            hub_id="HUB-DEMO-01",
            provider_id="CHM-DEMO-1A",
            provider_name="Pimpalgaon Cool & Evaporative Hub",
            crop="tomato",
            quantity_q=10.0,
            duration_days=7,
            status="STORED",
            created_ts=now_iso,
        )
    )
    sb2 = wf_store.create_storage_booking(
        lot_id="LOT-DEMO-301",
        consignment_id=None,
        farmer_id="FRM-DEMO-03",
        farmer_name="Vitthal Shinde (Demo)",
        hub_id="HUB-DEMO-02",
        chamber_id="CHM-DEMO-2A",
        crop="potato",
        requested_qty_q=12.0,
        chamber_capacity_q=60.0,
        chamber_occupied_q=0.0,
        duration_days=7,
        tariff_inr_q_day=8.5,
    )
    wf_store.update_storage_booking(sb2.booking_id, status="APPROVED")
    wf_store.update_storage_booking(sb2.booking_id, status="RECEIVED_IN_STORAGE", received_qty_q=12.0)
    inv.reserve_inventory_resource(
        lot_id="LOT-DEMO-301",
        resource_type="storage_chamber",
        resource_id="CHM-DEMO-2A",
        quantity_q=12.0,
        requester_id="FRM-DEMO-03",
        requester_role="farmer",
        status="ACTIVE",
        external_ref_id=sb2.booking_id,
        resource_capacity_q=60.0,
        resource_occupied_q=0.0,
        reason="Demo seed active storage hold LOT-DEMO-301",
    )
    db_store.save_booking(
        FarmerBookingRecord(
            booking_id="STB-DEMO-02",
            type="storage",
            lot_id="LOT-DEMO-301",
            farmer_id="FRM-DEMO-03",
            requester_type="farmer",
            requester_id="FRM-DEMO-03",
            requester_name="Vitthal Shinde (Demo)",
            requester_phone="+91-91111-10003",
            pickup_location="Sinnar",
            hub_id="HUB-DEMO-02",
            provider_id="CHM-DEMO-2A",
            provider_name="Sinnar Cold Chain & Solar Vault",
            crop="potato",
            quantity_q=12.0,
            duration_days=7,
            status="STORED",
            created_ts=now_iso,
        )
    )

    # Transporter vehicles, trips & shared trips (isolated per TRN-DEMO-01 vs TRN-DEMO-02)
    v1 = wf_store.create_vehicle(
        name="Sahyadri Reefer Van MH-15-TR-101",
        vehicle_type="Evaporative Reefer Van",
        capacity_q=40.0,
        cooling_type="reefer",
        driver_name="Santosh Gite",
        driver_phone="+91-91111-50001",
        condition_note="Pre-cooled to 12.5C",
        owner_id="TRN-DEMO-01",
    )
    v2 = wf_store.create_vehicle(
        name="Godavari Carrier MH-15-TR-202",
        vehicle_type="Covered Agri Carrier",
        capacity_q=50.0,
        cooling_type="ambient",
        driver_name="Mahesh Pawar",
        driver_phone="+91-91111-50002",
        condition_note="Dry ventilated onion deck",
        owner_id="TRN-DEMO-02",
    )
    wf_store.create_vehicle(
        name="Sahyadri Pooled Express MH-15-TR-103",
        vehicle_type="Covered Multi-Drop Truck",
        capacity_q=30.0,
        cooling_type="ambient",
        driver_name="Kiran Shinde",
        driver_phone="+91-91111-50003",
        condition_note="Ready for collective farm-gate pickups",
        owner_id="TRN-DEMO-01",
    )

    tr1 = wf_store.create_trip(
        vehicle_id=v1.vehicle_id,
        driver_name="Santosh Gite",
        consignment_id="CON-DEMO-01",
        lot_ids=["LOT-DEMO-101"],
        origin_id="HUB-DEMO-01",
        destination_id="APMC-PUNE",
        total_qty_q=4.0,
        freight_total_inr=1850.0,
        eta_ts=_demo_ts("2026-12-17T16:30:00Z"),
        owner_id="TRN-DEMO-01",
    )
    wf_store.update_trip(
        trip_id=tr1.trip_id,
        status="PICKED_UP",
    )
    wf_store.update_trip(
        trip_id=tr1.trip_id,
        status="IN_TRANSIT",
    )
    wf_store.update_trip(
        trip_id=tr1.trip_id,
        status="DELIVERED",
        receiver_name="Pune FreshMart & Hospitality",
        received_qty_q=4.0,
        proof_note="Delivered 4.0q Grade-A tomato cleanly at Pune buyer dock",
    )
    inv.record_dispatch_and_delivery(
        lot_id="LOT-DEMO-101",
        phase="DELIVERED",
        qty_q=4.0,
        actor_id="TRN-DEMO-01",
        actor_role="transport",
        location="APMC-PUNE",
        received_qty_q=4.0,
        reason="Demo seed partial 4.0q CON-DEMO-01 delivered cleanly (10.0q remaining at HUB-DEMO-01)",
    )
    wf_store.create_trip(
        vehicle_id=v2.vehicle_id,
        driver_name="Mahesh Pawar",
        consignment_id="CON-DEMO-02",
        lot_ids=["LOT-DEMO-201"],
        origin_id="HUB-DEMO-02",
        destination_id="APMC-MUM",
        total_qty_q=10.0,
        freight_total_inr=2900.0,
        eta_ts=_demo_ts("2026-12-18T14:00:00Z"),
        owner_id="TRN-DEMO-02",
    )

    db_store.save_shared_trip(
        SharedTripView(
            trip_id="TRP-SHD-DEMO-01",
            owner_id="TRN-DEMO-01",
            truck_id="VEH-DEMO-1A",
            origin_village="Pimpalgaon Baswant",
            destination_id="APMC-PUNE",
            departure_ts=_demo_ts("2026-12-17T08:00:00+05:30"),
            arrival_ts=_demo_ts("2026-12-17T13:30:00+05:30"),
            capacity_q=40.0,
            load_q=4.0,
            free_q=36.0,
            price_inr_per_q=180.0,
            price_inr_per_crate=45.0,
            trip_mode="Shared",
            driver_name="Santosh Gite",
            driver_phone="+91-91111-50001",
            loaded_cargo=[SharedTripCargo(crop="tomato", quantity_q=4.0)],
        ).model_dump()
    )
    db_store.save_shared_trip(
        SharedTripView(
            trip_id="TRP-SHD-DEMO-02",
            owner_id="TRN-DEMO-02",
            truck_id="VEH-DEMO-2A",
            origin_village="Lasalgaon",
            destination_id="APMC-MUM",
            departure_ts=_demo_ts("2026-12-17T20:00:00+05:30"),
            arrival_ts=_demo_ts("2026-12-18T02:30:00+05:30"),
            capacity_q=50.0,
            load_q=10.0,
            free_q=40.0,
            price_inr_per_q=195.0,
            price_inr_per_crate=48.0,
            trip_mode="Shared",
            driver_name="Mahesh Pawar",
            driver_phone="+91-91111-50002",
            loaded_cargo=[SharedTripCargo(crop="onion", quantity_q=10.0)],
        ).model_dump()
    )

    db_store.save_booking(
        FarmerBookingRecord(
            booking_id="TRB-DEMO-01",
            type="transport",
            lot_id="LOT-DEMO-101",
            farmer_id="FRM-DEMO-01",
            requester_type="farmer",
            requester_id="FRM-DEMO-01",
            requester_name="Ramesh Patil (Demo)",
            requester_phone="+91-91111-10001",
            pickup_location="Pimpalgaon Baswant",
            hub_id="HUB-DEMO-01",
            provider_id="TRP-SHD-DEMO-01",
            provider_name="Sahyadri Reefer Freight",
            crop="tomato",
            quantity_q=4.0,
            duration_days=1,
            status="DELIVERED",
            created_ts=now_iso,
        )
    )
    db_store.save_booking(
        FarmerBookingRecord(
            booking_id="TRB-DEMO-02",
            type="transport",
            lot_id="LOT-DEMO-201",
            farmer_id="FRM-DEMO-02",
            requester_type="farmer",
            requester_id="FRM-DEMO-02",
            requester_name="Sunita Deshmukh (Demo)",
            requester_phone="+91-91111-10002",
            pickup_location="Lasalgaon",
            hub_id="",
            provider_id="TRP-SHD-DEMO-02",
            provider_name="Godavari Express Agri Logistics",
            crop="onion",
            quantity_q=10.0,
            duration_days=1,
            status="REQUESTED",
            created_ts=now_iso,
        )
    )

    # Sample Settlement linking CON-DEMO-01 & ORD-DEMO-01 -> FRM-DEMO-01
    wf_store.create_settlement(
        consignment_id="CON-DEMO-01",
        order_id=ord1.order_id,
        transport_fee_inr=720.0,
        storage_fee_inr=114.0,
        handling_fee_inr=200.0,
        aggregator_commission_pct=3.0,
        other_deductions_inr=0.0,
    )

    # Quality inspections on demo lots
    wf_store.create_lot_inspection(
        lot_id="LOT-DEMO-101",
        inspector_id="AGG-DEMO-01",
        inspector_role="aggregator",
        grade="A",
        defects=["minor skin scuff < 2%"],
        edible_ok=True,
        processing_ok=True,
        feed_ok=True,
        temp_c=16.5,
        rh_pct=86.0,
        notes="Suitable for Pune hospitality delivery today",
    )
    wf_store.create_lot_inspection(
        lot_id="LOT-DEMO-102",
        inspector_id="FRM-DEMO-01",
        inspector_role="farmer",
        grade="B",
        defects=["softening shoulders", "ambient heat exposure"],
        edible_ok=True,
        processing_ok=True,
        feed_ok=True,
        temp_c=24.8,
        rh_pct=78.0,
        notes="Prioritize processor or rapid local rescue channel",
    )

    # Persisted workflow custody events + SHA-256 hash-chained blocks for LOT-DEMO-101..302
    seed_ledger = TraceabilityLedger()
    block_seq = db_store.get_max_traceability_seq()
    demo_custody_steps = [
        ("lot", "LOT-DEMO-101", "HARVEST_LOGGED", "FRM-DEMO-01", "farmer", "Ramesh Patil (Demo) logged 14.0q Grade-A tomato (10q open + 4q pooled slice)", "LOT-DEMO-101", _demo_ts("2026-12-16T05:30:00Z")),
        ("collection_request", cr1.request_id, "COLLECTION_ACCEPTED", "AGG-DEMO-01", "aggregator", "Sahyadri FPO accepted 4.0q Grade-A tomato pickup", "LOT-DEMO-101", _demo_ts("2026-12-17T08:15:00Z")),
        ("collection_request", cr1.request_id, "COLLECTED", "AGG-DEMO-01", "aggregator", "Collected 4.0q tomato at Pimpalgaon Baswant", "LOT-DEMO-101", _demo_ts("2026-12-17T09:10:00Z")),
        ("storage_booking", sb1.booking_id, "STORAGE_RECEIVED", "HUB-DEMO-01", "storage", "Received 4.0q into Evaporative Cool Chamber E1 (CHM-DEMO-1A, 14.2C)", "LOT-DEMO-101", _demo_ts("2026-12-17T10:00:00Z")),
        ("consignment", con1.consignment_id, "CONSIGNMENT_CREATED", "AGG-DEMO-01", "aggregator", "Pooled 4.0q tomato into CON-DEMO-01 for Pune Gultekdi APMC", "LOT-DEMO-101", _demo_ts("2026-12-17T10:45:00Z")),
        ("buyer_order", ord1.order_id, "BUYER_ORDER_ACCEPTED", "AGG-DEMO-01", "aggregator", "Accepted Pune FreshMart & Hospitality bid (4.0q @ Rs 3,150/q)", "LOT-DEMO-101", _demo_ts("2026-12-17T11:30:00Z")),
        ("storage_booking", sb1.booking_id, "STORAGE_RELEASED", "HUB-DEMO-01", "storage", "Released 4.0q from CHM-DEMO-1A for dispatch on TRP-SHD-DEMO-01", "LOT-DEMO-101", _demo_ts("2026-12-17T12:15:00Z")),
        ("transport_trip", tr1.trip_id, "TRIP_DISPATCHED", "TRN-DEMO-01", "transport", "Dispatched 4.0q on VEH-DEMO-1A towards APMC Pune", "LOT-DEMO-101", _demo_ts("2026-12-17T12:30:00Z")),
        ("transport_trip", tr1.trip_id, "TRIP_DELIVERED", "TRN-DEMO-01", "transport", "Delivered 4.0q tomato to Pune FreshMart & Hospitality dock", "LOT-DEMO-101", _demo_ts("2026-12-17T17:10:00Z")),
        ("buyer_order", ord1.order_id, "ORDER_COMPLETED", "BUY-DEMO-01", "buyer", "Buyer confirmed 4.0q receipt (Gross Rs 12,600; Settlement pending payout)", "LOT-DEMO-101", _demo_ts("2026-12-17T17:25:00Z")),
        ("lot", "LOT-DEMO-102", "HARVEST_LOGGED", "FRM-DEMO-01", "farmer", "Ramesh Patil (Demo) logged 9.0q Grade-B tomato (ambient risk watch)", "LOT-DEMO-102", _demo_ts("2026-12-15T06:00:00Z")),
        ("lot", "LOT-DEMO-201", "HARVEST_LOGGED", "FRM-DEMO-02", "farmer", "Sunita Deshmukh (Demo) logged 22.0q Grade-A onion at Lasalgaon", "LOT-DEMO-201", _demo_ts("2026-12-16T07:00:00Z")),
        ("lot", "LOT-DEMO-202", "HARVEST_LOGGED", "FRM-DEMO-02", "farmer", "Sunita Deshmukh (Demo) logged 7.5q Grade-A tomato", "LOT-DEMO-202", _demo_ts("2026-12-16T08:00:00Z")),
        ("lot", "LOT-DEMO-301", "HARVEST_LOGGED", "FRM-DEMO-03", "farmer", "Vitthal Shinde (Demo) logged 30.0q Grade-A potato at Sinnar Cold Store", "LOT-DEMO-301", _demo_ts("2026-12-15T09:00:00Z")),
        ("lot", "LOT-DEMO-302", "HARVEST_LOGGED", "FRM-DEMO-03", "farmer", "Vitthal Shinde (Demo) logged 11.0q Grade-B onion", "LOT-DEMO-302", _demo_ts("2026-12-15T10:00:00Z")),
    ]
    for etype, eid, ev_type, act_id, act_role, details, lid, ts_val in demo_custody_steps:
        wf_store.append_event(
            entity_type=etype,
            entity_id=eid,
            event_type=ev_type,
            actor_id=act_id,
            actor_role=act_role,
            details=details,
            lot_id=lid,
            source="workflow_service",
            ts_override=ts_val,
        )
        blk = seed_ledger.append_event(lot_id=lid, stage=ev_type, details=details, ts=ts_val)
        block_seq += 1
        db_store.save_traceability_block(block_seq, blk)


def ensure_demo_seeded() -> None:
    """Ensure the isolated demo SQLite database is schema-ready and populated idempotently."""
    with use_demo_db(True):
        ensure_demo_accounts_seeded()
        _seed_demo_workflows_idempotent()


def reset_demo_database() -> None:
    """Clear ONLY the isolated demo SQLite DB tables and rebuild + reseed clean 13-account demo data."""
    import sqlite3

    prod_path = db_store.DB_PATH.resolve()
    demo_path = resolve_demo_db_path(db_store.DB_PATH).resolve()
    if demo_path == prod_path:
        raise RuntimeError("Refusing to reset database when demo DB path resolves to production DB path.")
    if demo_path.exists():
        with sqlite3.connect(str(demo_path), timeout=15.0) as conn:
            conn.execute("PRAGMA foreign_keys = OFF")
            tables = [
                r[0]
                for r in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
                ).fetchall()
            ]
            for tbl in tables:
                conn.execute(f'DROP TABLE IF EXISTS "{tbl}"')
            conn.commit()
    ensure_demo_seeded()

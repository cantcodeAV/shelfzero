from __future__ import annotations

import copy
import json
import os
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from data_loader import get_provenance_summary
import inventory_service as inv
import sell_options
import workflow_store as wf_store
from db_store import (
    clear_traceability_for_lots,
    get_farmer,
    get_max_traceability_seq,
    load_bookings,
    load_farmer_batches,
    load_listings,
    load_shared_trips,
    load_storage_crop_settings,
    load_traceability_blocks,
    save_booking,
    save_farmer_batch,
    save_listing,
    save_shared_trip,
    save_storage_crop_settings,
    save_traceability_block,
    seed_shared_trips_if_empty,
)
from engines.decay_engine import (
    apply_decay_tick,
    compute_acceleration_factor,
    compute_effective_rsl,
    compute_spoilage_pct,
    evaluate_risk_status,
    step_rsl,
)
from engines.decision_engine import build_availability_forecast, evaluate_lot_decisions
from engines.iot_replay import get_replay_step
from engines.logistics_economics import compute_apmc_deductions_per_q, lookup_osrm_leg
from engines.pooling_planner import haversine_km, plan_pooled_dispatch
from engines.price_forecaster import get_mandi_intelligence
from engines.rescue_cascade import (
    TIER_TO_STAGE,
    build_multilingual_whatsapp_alert,
    compute_rescue_cascade_options,
)
from engines.storage_advisor import check_chamber_compatibility, sort_lots_fefo
from engines.traceability import TraceabilityLedger, compute_counterfactual_and_kpis
from engines.weather_service import compute_evaporative_cooled_conditions, get_hub_current_ambient
from workflow_models import FarmerPlanRecord
from models import (
    AggregatorInfo,
    AlertEvent,
    AssumptionsInfo,
    CounterfactualRow,
    CrisisType,
    DecisionReport,
    DispatchComparison,
    FarmerActivityItem,
    FarmerBookingRecord,
    FarmerPlanRequest,
    ForecastResponse,
    GapHeatmapBlock,
    HorizonComparisonPoint,
    HorizonLedgerResponse,
    KPIs,
    ListingRecord,
    Location,
    Lot,
    LotCreateRequest,
    MarketNode,
    PassportAuditResponse,
    PassportResponse,
    RecommendedAction,
    RescueApproveResponse,
    RescueCascadeResult,
    RescueOption,
    SecondaryBuyer,
    SharedTripCargo,
    SharedTripCreateRequest,
    SharedTripUpdateRequest,
    SharedTripView,
    StateSnapshot,
    StorageChamber,
    StorageCropSetting,
    StorageHub,
    StorageOptionView,
    TransporterInfo,
    Truck,
    WhatsAppMessage,
)


CONFIG_DIR = Path(__file__).resolve().parent / "config"
REAL_BATCHES_PATH = Path(__file__).resolve().parent / "data" / "farmer_batches.json"


def _load_json(filename: str) -> Dict[str, Any]:
    with open(CONFIG_DIR / filename, "r", encoding="utf-8") as f:
        return json.load(f)


IST = timezone(timedelta(hours=5, minutes=30))
SAMPLE_TRIP_PREFIXES = ("TRIP-DEMO-", "TRP-SHD-DEMO-")


class ShelfZeroStateManager:
    """
    Deterministic, offline-safe in-memory state store for the entire ShelfZero corridor.
    Every engine reads/writes through this single shared canonical data model.
    """

    def __init__(self, demo_mode: bool = False) -> None:
        self.demo_mode: bool = bool(demo_mode)
        self.crops_file = _load_json("crops.json")
        self.crops_cfg: Dict[str, Any] = self.crops_file["crops"]
        self.tiers_cfg: Dict[str, Any] = _load_json("storage_tiers.json")
        self.seed_corridor: Dict[str, Any] = _load_json("seed_corridor.json")

        self._persistence_ready: bool = False
        self.ledger = TraceabilityLedger(on_append=self._on_ledger_append)
        self._lock = threading.RLock()
        self.virtual_mode: bool = True
        self.tick_count: int = 0
        self.sim_dt: datetime = datetime(2026, 12, 10, 10, 30, 0, tzinfo=timezone.utc)

        self.lots: Dict[str, Lot] = {}
        self.hubs: List[StorageHub] = []
        self.markets: List[MarketNode] = []
        self.trucks: Dict[str, Truck] = {}
        self.secondary_buyers: List[SecondaryBuyer] = []
        self.alerts: List[AlertEvent] = []
        self.whatsapp_messages: List[WhatsAppMessage] = []
        self.gap_heatmap: List[GapHeatmapBlock] = []
        self.assumptions = AssumptionsInfo(**self.seed_corridor["assumptions"])
        prov = get_provenance_summary()
        if prov.get("pack_available"):
            real_sources = [
                "Observed CEDA-AMD Daily Prices & Arrivals (2019–2025, Maharashtra)",
                "Dec 2026 Live Maharashtra APMC Spreads (mandi-api.onrender.com) & OGD data.gov.in Snapshots",
                "Open-Meteo ERA5 Reanalysis + 7-Day Live Forecast & NASA POWER Solar Irradiance (6 Corridor Hubs)",
                "Real IoT Waveforms: Zenodo 15130001 Cold Room Door Logs & Mendeley DHT22 Heat Spikes / Tomato CO2",
                "OSRM 15x15 Corridor Road Matrix, 604 OSM Facilities, USDA AH-66 Biology & Dec 2026 NHAI/APMC Tariffs",
            ]
            self.assumptions.data_sources = real_sources + [
                s for s in self.assumptions.data_sources if s not in real_sources
            ]

        self.active_crisis: Optional[RescueCascadeResult] = None
        self.active_waveform_replays: Dict[str, Dict[str, Any]] = {}
        self.crisis_options_by_lot: Dict[str, RescueCascadeResult] = {}
        self.crisis_trigger_wall_ts: Dict[str, datetime] = {}
        self.alert_to_action_samples: List[float] = []
        self.latest_pooling: Optional[DispatchComparison] = None
        self._lot_seq: int = 300
        self._alert_seq: int = 100
        self._wa_seq: int = 500
        self._persisted_lot_ids: set[str] = set()

        self.reset()
        if "PYTEST_CURRENT_TEST" not in os.environ:
            self._calibrate_live_real_data()
        self._load_persisted_traceability()
        self._load_persisted_farmer_batches()
        self._load_persisted_farmer_actions()
        self._refresh_chamber_diagnostics()
        self._persistence_ready = True

    def _on_ledger_append(self, seq: int, block: Any) -> None:
        if not self._persistence_ready:
            return
        try:
            chain = self.ledger.get_chain(block.lot_id)
            for idx, b in enumerate(chain):
                try:
                    b_seq = int(str(b.event_id).split("-")[-1])
                except ValueError:
                    b_seq = seq if idx == len(chain) - 1 else seq - (len(chain) - 1 - idx)
                save_traceability_block(b_seq, b)
        except Exception:
            pass

    def _load_persisted_traceability(self) -> None:
        try:
            chains, max_seq = load_traceability_blocks()
            if chains:
                self.ledger.restore_chains(chains, max_seq)
        except Exception:
            pass

    @property
    def sim_time_iso(self) -> str:
        return self.sim_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

    def reset(self) -> StateSnapshot:
        """Restore clean deterministic demo state from JSON seeds without wiping real SQLite history."""
        prev_ready = getattr(self, "_persistence_ready", False)
        self._persistence_ready = False
        seed = copy.deepcopy(self.seed_corridor)
        if self.demo_mode:
            import demo_seed

            if prev_ready:
                demo_seed.reset_demo_database()
            else:
                demo_seed.ensure_demo_seeded()
        elif prev_ready:
            # Demo reset requested on an initialized instance: clear prior demo-seed lot blocks
            # without touching any real farmer batches or custom persisted lot chains.
            try:
                seed_lot_ids = [str(raw["lot_id"]) for raw in seed.get("lots", []) if raw.get("lot_id")]
                seed_resource_ids = [
                    str(c["chamber_id"])
                    for h in seed.get("hubs", [])
                    for c in h.get("chambers", [])
                    if c.get("chamber_id")
                ] + [str(t["trip_id"]) for t in seed.get("shared_trips", []) if t.get("trip_id")]
                clear_traceability_for_lots(seed_lot_ids)
                inv.reset_seed_inventory(seed_lot_ids, seed_resource_ids=seed_resource_ids)
            except Exception:
                pass
        self.ledger.reset()
        try:
            max_db_seq = get_max_traceability_seq()
            if max_db_seq > self.ledger._seq:
                self.ledger._seq = max_db_seq
        except Exception:
            pass
        self.virtual_mode = True
        self.tick_count = 0
        self.sim_dt = datetime.fromisoformat(
            seed["metadata"]["sim_start_ts"].replace("Z", "+00:00")
        )
        self._lot_seq = 300
        try:
            self._lot_seq = max(self._lot_seq, inv.get_max_lot_seq("LOT-NSK-"))
            for fb in load_farmer_batches():
                if fb.lot_id.startswith("LOT-NSK-") and fb.lot_id.split("-")[-1].isdigit():
                    self._lot_seq = max(self._lot_seq, int(fb.lot_id.split("-")[-1]))
        except Exception:
            pass
        self._alert_seq = 100
        self._wa_seq = 500
        self.active_crisis = None
        self.active_waveform_replays = {}
        self.crisis_options_by_lot = {}
        self.crisis_trigger_wall_ts = {}
        self.alert_to_action_samples = []
        self.latest_pooling = None
        self.alerts = []
        self.whatsapp_messages = []

        self.markets = [MarketNode(**m) for m in seed["markets"]]
        if self.demo_mode:
            import demo_seed

            self.hubs = demo_seed.build_demo_hubs()
            self.trucks = demo_seed.build_demo_trucks()
            self.secondary_buyers = demo_seed.build_demo_secondary_buyers(seed)
            self.gap_heatmap = [GapHeatmapBlock(**g) for g in seed["gap_heatmap"]]
            self.aggregators = demo_seed.build_demo_aggregators()
            self.transporters = demo_seed.build_demo_transporters()
            self.shared_trips = []
            demo_lots = demo_seed.build_demo_lots()
        else:
            self.hubs = [StorageHub(**h) for h in seed["hubs"]]
            self.trucks = {t["truck_id"]: Truck(**t) for t in seed["trucks"]}
            self.secondary_buyers = [SecondaryBuyer(**b) for b in seed["secondary_buyers"]]
            self.gap_heatmap = [GapHeatmapBlock(**g) for g in seed["gap_heatmap"]]
            self.aggregators = [
                AggregatorInfo(**a) for a in seed.get("aggregators", [])
            ]
            self.transporters = [
                TransporterInfo(**tr) for tr in seed.get("transporters", [])
            ]
            self.shared_trips = seed.get("shared_trips", [])
            demo_lots = None
        try:
            wf_store.sync_buyer_capacities_from_seeds(self.secondary_buyers, reset_used=prev_ready and not self.demo_mode)
            cap_by_id = {c.buyer_id: c.remaining_capacity_q for c in wf_store.list_buyer_capacities()}
            for b in self.secondary_buyers:
                if b.buyer_id in cap_by_id:
                    b.intake_capacity_q = cap_by_id[b.buyer_id]
        except Exception:
            pass
        self.listings: Dict[str, ListingRecord] = {}
        self.farmer_bookings: Dict[str, FarmerBookingRecord] = {}
        self.storage_crop_settings: Dict[tuple[str, str], StorageCropSetting] = {}
        self._init_default_storage_settings()
        self._listing_seq: int = 100
        self._booking_seq: int = 100
        self._trip_seq: int = 100
        try:
            for r in load_listings():
                if r.listing_id.split("-")[-1].isdigit():
                    self._listing_seq = max(self._listing_seq, int(r.listing_id.split("-")[-1]))
            for b in load_bookings():
                if b.booking_id.split("-")[-1].isdigit():
                    self._booking_seq = max(self._booking_seq, int(b.booking_id.split("-")[-1]))
            for t in load_shared_trips():
                tid = str(t.get("trip_id", ""))
                if tid.split("-")[-1].isdigit():
                    self._trip_seq = max(self._trip_seq, int(tid.split("-")[-1]))
        except Exception:
            pass

        self.lots = {}
        initial_lots = demo_lots if demo_lots is not None else [Lot(**raw_lot) for raw_lot in seed["lots"]]
        for lot in initial_lots:
            crop_cfg = self.crops_cfg[lot.crop]
            # Seed initial telemetry point & compute exact AF/effective RSL without draining RSL
            apply_decay_tick(lot, dt_hours=0.0, crop_cfg=crop_cfg, ts_str=self.sim_time_iso)
            self.lots[lot.lot_id] = lot
            # Genesis SHA-256 traceability block
            self.ledger.append_event(
                lot_id=lot.lot_id,
                stage="HARVEST_LOGGED",
                details=(
                    f"{lot.farmer_name} logged {lot.quantity_q}q Grade-{lot.grade} "
                    f"{lot.crop} (tier={lot.storage_tier}, initial RSL={lot.rsl_hours}h)"
                ),
                ts=lot.harvest_ts,
            )
            if lot.status == "IN_TRANSIT":
                self.ledger.append_event(
                    lot_id=lot.lot_id,
                    stage="IN_TRANSIT_DISPATCHED",
                    details=(
                        f"Dispatched on {lot.location.node_id} -> {lot.destination_id} "
                        f"(ETA {lot.eta_hours}h, {lot.temp_c}°C / {lot.rh_pct}% RH)"
                    ),
                    ts=self.sim_time_iso,
                )

        # Populate initial recommended_action on every lot using remaining available open quantity
        forecast = self.get_availability_forecast()
        for lot in self.lots.values():
            hold_d = 3 if lot.rsl_hours >= 90.0 else 2
            self._ensure_and_evaluate_lot(
                lot,
                forecast=forecast,
                hold_days=hold_d,
                force_reset_demo=prev_ready,
            )

        self._refresh_chamber_diagnostics()
        if self.demo_mode and prev_ready:
            self._load_persisted_traceability()
            self._load_persisted_farmer_actions()
        self._persistence_ready = prev_ready
        return self.get_state_snapshot()

    def _refresh_chamber_diagnostics(self) -> None:
        for hub in self.hubs:
            for ch in hub.chambers:
                active_qty_map: Dict[str, float] = {}
                try:
                    active_qty_map = inv.get_chamber_active_lot_quantities(ch.chamber_id)
                except Exception:
                    active_qty_map = {}

                # Reconcile chamber lot_ids with authoritative active reservations & persisted lot state
                for lid in list(ch.lot_ids):
                    st_lot = self.lots.get(lid)
                    if lid not in active_qty_map and st_lot is not None and st_lot.chamber_id != ch.chamber_id:
                        ch.lot_ids.remove(lid)
                for lid in active_qty_map:
                    if lid not in ch.lot_ids:
                        ch.lot_ids.append(lid)
                    st_lot = self.lots.get(lid)
                    if st_lot is not None and not st_lot.chamber_id:
                        st_lot.chamber_id = ch.chamber_id

                # Overlay latest persisted IoT telemetry reading so chamber diagnostics survive restart
                try:
                    latest_iot = wf_store.get_latest_iot_for_chamber(ch.chamber_id)
                    if latest_iot:
                        if latest_iot.get("temp_c") is not None:
                            ch.temp_c = float(latest_iot["temp_c"])
                        if latest_iot.get("rh_pct") is not None:
                            ch.rh_pct = float(latest_iot["rh_pct"])
                        if latest_iot.get("door_open_sec") is not None:
                            ch.door_open_sec = int(latest_iot["door_open_sec"])
                except Exception:
                    pass

                occ = 0.0
                seen_lids: set[str] = set()
                for lid in ch.lot_ids:
                    seen_lids.add(lid)
                    if lid in active_qty_map:
                        occ += active_qty_map[lid]
                    elif lid in self.lots:
                        occ += float(self.lots[lid].quantity_q)
                for lid, aq in active_qty_map.items():
                    if lid not in seen_lids:
                        occ += float(aq)

                try:
                    cap_sum = inv.get_chamber_capacity_summary(ch.chamber_id, ch.capacity_q, occ)
                    ch.occupied_q = cap_sum["occupied_q"]
                    ch.reserved_q = cap_sum["reserved_q"]
                    ch.available_q = cap_sum["available_q"]
                except Exception:
                    ch.occupied_q = round(occ, 2)
                    ch.reserved_q = 0.0
                    ch.available_q = round(max(0.0, ch.capacity_q - ch.occupied_q), 2)
                ch.compatibility_warnings = check_chamber_compatibility(
                    ch, self.lots, self.crops_cfg
                )

    def _find_chamber(self, chamber_id: str) -> Optional[StorageChamber]:
        for hub in self.hubs:
            for ch in hub.chambers:
                if ch.chamber_id == chamber_id:
                    return ch
        return None

    def get_availability_forecast(self, crop: str = "all") -> ForecastResponse:
        return build_availability_forecast(
            lots=list(self.lots.values()),
            agmarknet_seed=self.seed_corridor["agmarknet_forecast"],
            crops_cfg=self.crops_cfg,
            sim_time=self.sim_time_iso,
            corridor_name=self.seed_corridor["metadata"]["corridor"],
            crop_filter=crop,
        )

    def _ensure_and_evaluate_lot(
        self,
        lot: Lot,
        forecast: Any = None,
        hold_days: int = 3,
        lambda_risk: float = 0.35,
        force_reset_demo: bool = False,
    ) -> DecisionReport:
        """Ensure authoritative inventory record exists and evaluate next action for remaining open stock."""
        try:
            inv.ensure_inventory_lot(
                lot_id=lot.lot_id,
                farmer_id=lot.farmer_id,
                crop=lot.crop,
                grade=lot.grade,
                quantity_q=lot.quantity_q,
                location=lot.location.node_id,
                status=lot.status,
                parent_lot_id=lot.parent_lot_id,
                root_lot_id=lot.root_lot_id,
                force_reset_demo=force_reset_demo,
            )
        except Exception:
            pass
        inv_lot = inv.get_inventory_lot(lot.lot_id)
        eff_lot = (
            lot.model_copy(update={"quantity_q": float(inv_lot.available_qty_q)})
            if inv_lot is not None
            else lot
        )
        fc = forecast if forecast is not None else self.get_availability_forecast()
        report = evaluate_lot_decisions(
            lot=eff_lot,
            hubs=self.hubs,
            markets=self.markets,
            buyers=self.secondary_buyers,
            forecast=fc,
            crops_cfg=self.crops_cfg,
            tiers_cfg=self.tiers_cfg,
            hold_days=hold_days,
            lambda_risk=lambda_risk,
        )
        lot.recommended_action = report.recommended_action
        return report

    def get_lot_decisions(
        self, lot_id: str, hold_days: int = 3, lambda_risk: float = 0.35
    ) -> DecisionReport:
        if lot_id not in self.lots:
            raise KeyError(f"Lot '{lot_id}' not found")
        return self._ensure_and_evaluate_lot(
            self.lots[lot_id],
            hold_days=hold_days,
            lambda_risk=lambda_risk,
        )

    def _resolve_real_tier_conditions(self, storage_tier: str, node_id: str) -> tuple[float, float]:
        """Resolve real current ambient / wet-bulb / controlled temperature & RH for a lot."""
        tier_map = {t["tier_id"]: t for t in self.tiers_cfg["tiers"]}
        tier = tier_map[storage_tier]
        if tier["mode"] == "controlled":
            return float(tier["controlled_temp_c"]), float(tier["controlled_rh_pct"])

        hub_key = "lasalgaon" if "LSG" in node_id else ("nashik_city" if "NSK" in node_id else "pimpalgaon_baswant")
        amb_t, amb_rh = get_hub_current_ambient(hub_key)
        if storage_tier == "zecc":
            t_c, rh, _ = compute_evaporative_cooled_conditions(amb_t, amb_rh, eta=0.75)
            return t_c, rh
        if storage_tier == "evaporative":
            t_c, rh, _ = compute_evaporative_cooled_conditions(amb_t, amb_rh, eta=0.85)
            return t_c, rh
        return amb_t, amb_rh

    def _resolve_real_route_metrics(self, origin_id: str, dest_id: str, fallback_km: float, fallback_eta: float) -> tuple[float, float]:
        leg = lookup_osrm_leg(origin_id, dest_id) or lookup_osrm_leg("HUB-PMP-01", dest_id)
        if leg and leg["distance_km"] > 0:
            return round(float(leg["distance_km"]), 1), round(max(0.4, float(leg["duration_hours"])), 2)
        return fallback_km, fallback_eta

    def _resolve_real_baseline_net(self, crop: str, quantity_q: float, market_mult: float) -> float:
        crop_cfg = self.crops_cfg[crop]
        ref_price = float(crop_cfg["reference_price_inr_per_q"])
        try:
            intel = get_mandi_intelligence(crop)
            live_med = intel.get("summary", {}).get("live_median_modal_inr_q")
            if live_med and float(live_med) > 0:
                ref_price = float(live_med)
        except Exception:
            pass
        gross_per_q = ref_price * market_mult
        ded = compute_apmc_deductions_per_q(crop, gross_per_q, is_off_yard_processor=False)
        solo_freight_per_q = max(2000.0 / max(quantity_q, 1.0), 210.0)
        net_per_q = gross_per_q - float(ded["total_apmc_deduction_inr_q"]) - solo_freight_per_q - float(crop_cfg["handling_cost_inr_per_q"])
        return round(max(0.0, net_per_q * quantity_q), 2)

    def _calibrate_live_real_data(self) -> None:
        """Calibrate corridor lots and hubs with real Open-Meteo weather, OSRM road ETAs, and Dec 2026 mandi prices."""
        if getattr(self, "demo_mode", False):
            return
        forecast = self.get_availability_forecast()
        for hub in self.hubs:
            hub_key = "lasalgaon" if "LSG" in hub.hub_id else ("nashik_city" if "SNR" in hub.hub_id else "pimpalgaon_baswant")
            amb_t, amb_rh = get_hub_current_ambient(hub_key)
            for ch in hub.chambers:
                if ch.storage_tier == "ambient":
                    ch.temp_c, ch.rh_pct = amb_t, amb_rh
                elif ch.storage_tier == "zecc":
                    ch.temp_c, ch.rh_pct, _ = compute_evaporative_cooled_conditions(amb_t, amb_rh, eta=0.75)
                elif ch.storage_tier == "evaporative":
                    ch.temp_c, ch.rh_pct, _ = compute_evaporative_cooled_conditions(amb_t, amb_rh, eta=0.85)

        for lot in self.lots.values():
            crop_cfg = self.crops_cfg[lot.crop]
            mkt = next((m for m in self.markets if m.market_id == lot.destination_id), self.markets[0])
            t_c, rh = self._resolve_real_tier_conditions(lot.storage_tier, lot.location.node_id)
            dist_km, eta_h = self._resolve_real_route_metrics(
                lot.location.node_id, mkt.market_id, lot.distance_km, lot.eta_hours
            )
            lot.temp_c = t_c
            lot.rh_pct = rh
            lot.distance_km = dist_km
            lot.eta_hours = eta_h
            apply_decay_tick(lot, dt_hours=0.0, crop_cfg=crop_cfg, ts_str=self.sim_time_iso, record_history=False)

            mult = float(mkt.price_multiplier.get(lot.crop, 1.0))
            lot.baseline_net_inr = self._resolve_real_baseline_net(lot.crop, lot.quantity_q, mult)
            report = self._ensure_and_evaluate_lot(
                lot,
                forecast=forecast,
                hold_days=3 if lot.rsl_hours >= 90.0 else 2,
                force_reset_demo=False,
            )
            lot.shelfzero_net_inr = max(lot.baseline_net_inr, report.recommended_action.net_value_median_inr)

    def _save_persisted_farmer_batches(self) -> None:
        try:
            for lid in sorted(self._persisted_lot_ids):
                lot = self.lots.get(lid)
                if lot:
                    save_farmer_batch(lot)
        except Exception:
            pass

    def hydrate_farmer_lots(self, batches: List[Lot], *, overlay_existing: bool = False) -> None:
        added = False
        for lot in batches:
            if lot.lot_id in self.lots and not overlay_existing:
                continue
            lot.is_real_batch = True
            self.lots[lot.lot_id] = lot
            self._persisted_lot_ids.add(lot.lot_id)
            try:
                num = int(lot.lot_id.split("-")[-1])
                if num > self._lot_seq:
                    self._lot_seq = num
            except ValueError:
                pass
            if not self.ledger.get_chain(lot.lot_id):
                self.ledger.append_event(
                    lot_id=lot.lot_id,
                    stage="HARVEST_LOGGED",
                    details=f"{lot.farmer_name} logged {lot.quantity_q}q Grade-{lot.grade} {lot.crop}",
                    ts=lot.harvest_ts,
                )
            try:
                inv.ensure_inventory_lot(
                    lot_id=lot.lot_id,
                    farmer_id=lot.farmer_id,
                    crop=lot.crop,
                    grade=lot.grade,
                    quantity_q=lot.quantity_q,
                    location=lot.location.node_id,
                    status=lot.status,
                    parent_lot_id=lot.parent_lot_id,
                    root_lot_id=lot.root_lot_id,
                )
            except Exception:
                pass
            added = True
        if added:
            self.sync_real_time_decay()
            self._refresh_chamber_diagnostics()

    def _load_persisted_farmer_batches(self) -> None:
        try:
            batches = load_farmer_batches()
            self.hydrate_farmer_lots(batches, overlay_existing=True)
        except Exception:
            pass

    def sync_real_time_decay(self) -> None:
        """Update real-logged batches strictly from wall-clock elapsed time and chamber IoT or live hub weather."""
        import workflow_store as ws

        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        self.sim_dt = now_dt
        for lid in list(self._persisted_lot_ids):
            lot = self.lots.get(lid)
            if not lot or lot.status in ("RESCUED", "DELIVERED", "SOLD", "SETTLED", "PAID", "DISPOSED"):
                continue
            crop_cfg = self.crops_cfg[lot.crop]
            base_rsl = float(crop_cfg["base_rsl_hours"])
            iot = ws.get_latest_iot_for_chamber(lot.chamber_id) if lot.chamber_id else None
            if iot is not None:
                t_c, rh = float(iot["temp_c"]), float(iot["rh_pct"])
            elif lot.chamber_id:
                ch = self._find_chamber(lot.chamber_id)
                if ch is not None:
                    t_c, rh = float(ch.temp_c), float(ch.rh_pct)
                else:
                    t_c, rh = self._resolve_real_tier_conditions(lot.storage_tier, lot.location.node_id)
            else:
                t_c, rh = self._resolve_real_tier_conditions(lot.storage_tier, lot.location.node_id)
            lot.temp_c = t_c
            lot.rh_pct = rh
            try:
                harv_dt = datetime.fromisoformat(lot.harvest_ts.replace("Z", "+00:00"))
                elapsed_h = max(0.0, (now_dt - harv_dt).total_seconds() / 3600.0)
            except Exception:
                elapsed_h = 0.0
            af = compute_acceleration_factor(t_c, rh, crop_cfg, lot.ethylene_exposure)
            lot.rsl_hours = step_rsl(base_rsl, elapsed_h, af)
            apply_decay_tick(lot, dt_hours=0.0, crop_cfg=crop_cfg, ts_str=now_iso, record_history=False)

    def create_lot(self, req: LotCreateRequest) -> Lot:
        prefix = "LOT-DEMO-" if self.demo_mode else "LOT-NSK-"
        self._lot_seq = max(self._lot_seq, 400 if self.demo_mode else 300) + 1
        while (
            f"{prefix}{self._lot_seq}" in self.lots
            or inv.get_inventory_lot(f"{prefix}{self._lot_seq}") is not None
        ):
            self._lot_seq += 1
        lot_id = f"{prefix}{self._lot_seq}"
        crop_cfg = self.crops_cfg[req.crop]
        t_c, rh = self._resolve_real_tier_conditions(req.storage_tier, req.node_id)

        mkt = next((m for m in self.markets if m.market_id == req.destination_id), self.markets[0])
        base_rsl = float(crop_cfg["base_rsl_hours"])
        dist_km, eta_h = self._resolve_real_route_metrics(
            req.node_id, mkt.market_id, mkt.distance_from_nashik_km, mkt.base_eta_hours
        )
        mult = float(mkt.price_multiplier.get(req.crop, 1.0))
        baseline_net = self._resolve_real_baseline_net(req.crop, req.quantity_q, mult)
        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        harvest_iso = now_iso
        if getattr(req, "harvest_date", None):
            try:
                parsed_d = datetime.strptime(str(req.harvest_date).strip()[:10], "%Y-%m-%d").date()
            except ValueError as exc:
                raise ValueError("Invalid harvest_date format (expected YYYY-MM-DD).") from exc
            today = now_dt.astimezone(IST).date()  # the farmer's own calendar day, not London's
            if parsed_d > today:
                raise ValueError("Harvest date cannot be in the future.")
            if parsed_d < today:
                harvest_iso = f"{parsed_d.strftime('%Y-%m-%d')}T00:30:00Z"  # 6 in the morning in India

        lot = Lot(
            lot_id=lot_id,
            farmer_id=req.farmer_id,
            farmer_name=req.farmer_name,
            crop=req.crop,
            quantity_q=req.quantity_q,
            harvest_ts=harvest_iso,
            grade=req.grade,
            status="HARVESTED",
            location=Location(lat=req.lat, lng=req.lng, node_id=req.node_id),
            destination_id=mkt.market_id,
            storage_tier=req.storage_tier,
            temp_c=t_c,
            rh_pct=rh,
            rsl_hours=base_rsl,
            eta_hours=eta_h,
            baseline_net_inr=max(0.0, baseline_net),
            shelfzero_net_inr=max(0.0, baseline_net),
            distance_km=dist_km,
            expected_price_inr_q=req.expected_price_inr_q,
            village=req.village,
        )
        apply_decay_tick(lot, dt_hours=0.0, crop_cfg=crop_cfg, ts_str=now_iso)
        if self.demo_mode or not req.farmer_id.startswith("FRM-DEMO-"):
            lot.is_real_batch = True
            self._persisted_lot_ids.add(lot_id)
        self.lots[lot_id] = lot

        report = self.get_lot_decisions(lot_id, hold_days=3)
        lot.recommended_action = report.recommended_action
        lot.shelfzero_net_inr = max(lot.baseline_net_inr, report.recommended_action.net_value_median_inr)
        if lot.is_real_batch:
            self._save_persisted_farmer_batches()

        self.ledger.append_event(
            lot_id=lot_id,
            stage="HARVEST_LOGGED",
            details=(
                f"{lot.farmer_name} logged {lot.quantity_q}q Grade-{lot.grade} {lot.crop} "
                f"(recommended: {lot.recommended_action.action})"
            ),
            ts=self.sim_time_iso,
        )
        inv.ensure_inventory_lot(
            lot_id=lot.lot_id,
            farmer_id=lot.farmer_id,
            crop=lot.crop,
            grade=lot.grade,
            quantity_q=lot.quantity_q,
            location=lot.location.node_id,
            status=lot.status,
            actor_id=lot.farmer_id,
            actor_role="farmer",
        )
        wf_store.append_event(
            entity_type="lot",
            entity_id=lot.lot_id,
            event_type="HARVEST_LOGGED",
            actor_id=lot.farmer_id,
            actor_role="farmer",
            details=f"Logged {lot.quantity_q}q {lot.crop} (Grade {lot.grade})",
            lot_id=lot.lot_id,
        )

        # Emit vernacular WhatsApp intake confirmation card for Farmer Bot UI
        rec = lot.recommended_action
        crop_mr = crop_cfg["marathi_name"]
        crop_hi = crop_cfg["hindi_name"]
        self._wa_seq += 1
        self.whatsapp_messages.insert(
            0,
            WhatsAppMessage(
                msg_id=f"WA-{self._wa_seq}",
                ts=self.sim_time_iso,
                lot_id=lot_id,
                farmer_name=lot.farmer_name,
                direction="OUTBOUND",
                message_en=(
                    f"🌱 Logged {lot_id} ({lot.quantity_q}q Grade-{lot.grade} {crop_cfg['display_name']}). "
                    f"Best Action: {rec.action} -> {rec.target_market} "
                    f"(₹{rec.net_value_low_inr:,.0f}–₹{rec.net_value_high_inr:,.0f}, median ₹{rec.net_value_median_inr:,.0f})."
                ),
                message_mr=(
                    f"🌱 नोंदणी पूर्ण [{lot_id}]: {lot.quantity_q} क्विंटल ग्रेड-{lot.grade} {crop_mr}. "
                    f"सर्वोत्तम सल्ला: {rec.reason_code} | अपेक्षित उत्पन्न: ₹{rec.net_value_low_inr:,.0f}–₹{rec.net_value_high_inr:,.0f}."
                ),
                message_hi=(
                    f"🌱 लॉट दर्ज [{lot_id}]: {lot.quantity_q} क्विंटल ग्रेड-{lot.grade} {crop_hi}. "
                    f"सलाह: {rec.reason_code} | अनुमानित आय: ₹{rec.net_value_low_inr:,.0f}–₹{rec.net_value_high_inr:,.0f}."
                ),
                action_hint="Ready for 6-Tier Storage or Pooled Truck Dispatch",
                approved=True,
            ),
        )
        return lot

    def split_lot(
        self,
        parent_lot_id: str,
        split_qty_q: float,
        actor_id: str,
        actor_role: str,
        reason: str = "Partial lot split",
        destination_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        if parent_lot_id not in self.lots:
            raise KeyError(f"Lot '{parent_lot_id}' not found")
        parent = self.lots[parent_lot_id]
        inv.ensure_inventory_lot(
            lot_id=parent.lot_id,
            farmer_id=parent.farmer_id,
            crop=parent.crop,
            grade=parent.grade,
            quantity_q=parent.quantity_q,
            location=parent.location.node_id,
            status=parent.status,
            parent_lot_id=parent.parent_lot_id,
            root_lot_id=parent.root_lot_id,
        )
        parent_inv, child_inv = inv.split_inventory_lot(
            parent_lot_id=parent_lot_id,
            split_qty_q=split_qty_q,
            actor_id=actor_id,
            actor_role=actor_role,
            reason=reason,
        )
        child_lot = parent.model_copy(
            deep=True,
            update={
                "lot_id": child_inv.lot_id,
                "parent_lot_id": parent.lot_id,
                "root_lot_id": parent.root_lot_id or parent.lot_id,
                "quantity_q": round(child_inv.harvested_qty_q, 2),
                "destination_id": destination_id or parent.destination_id,
                "baseline_net_inr": round(parent.baseline_net_inr * (child_inv.harvested_qty_q / max(0.1, parent.quantity_q)), 2),
                "shelfzero_net_inr": round(parent.shelfzero_net_inr * (child_inv.harvested_qty_q / max(0.1, parent.quantity_q)), 2),
                "telemetry_history": [],
            },
        )
        orig_parent_q = max(0.1, parent.quantity_q)
        parent.quantity_q = round(parent_inv.harvested_qty_q, 2)
        ratio_p = parent.quantity_q / orig_parent_q
        parent.baseline_net_inr = round(parent.baseline_net_inr * ratio_p, 2)
        parent.shelfzero_net_inr = round(parent.shelfzero_net_inr * ratio_p, 2)
        if not parent.root_lot_id:
            parent.root_lot_id = parent.lot_id

        self.lots[child_lot.lot_id] = child_lot
        if parent.is_real_batch:
            self._persisted_lot_ids.add(child_lot.lot_id)
            save_farmer_batch(parent)
            save_farmer_batch(child_lot)

        self.ledger.append_event(
            lot_id=parent.lot_id,
            stage="LOT_SPLIT",
            details=f"Split {child_lot.quantity_q}q into child lot {child_lot.lot_id} (remaining {parent.quantity_q}q): {reason}",
            ts=self.sim_time_iso,
        )
        self.ledger.append_event(
            lot_id=child_lot.lot_id,
            stage="LOT_SPLIT",
            details=f"Child lot {child_lot.lot_id} split from {parent.lot_id} ({child_lot.quantity_q}q {child_lot.crop}): {reason}",
            ts=self.sim_time_iso,
        )
        wf_store.append_event(
            entity_type="lot",
            entity_id=child_lot.lot_id,
            event_type="LOT_SPLIT",
            actor_id=actor_id,
            actor_role=actor_role,
            details=f"Split {child_lot.quantity_q}q from {parent.lot_id} -> {child_lot.lot_id}",
            lot_id=child_lot.lot_id,
        )
        self._refresh_chamber_diagnostics()
        return {
            "parent_lot": parent,
            "child_lot": child_lot,
            "parent_inventory": parent_inv,
            "child_inventory": child_inv,
        }

    def create_preset_smallholders(self, mode: str = "mixed_corridor") -> List[Lot]:
        """
        1-Click Demo Helper for /farmer: logs 3 smallholder Nashik batches (6q + 8q + 5q)
        marked READY_FOR_DISPATCH so judges can immediately run OR-Tools CVRPTW pooling.
        """
        if mode == "tomato_cluster":
            presets = [
                ("Ganesh More", "tomato", 6.0, 20.1670, 73.9810, "PIMPALGAON-F1"),
                ("Kavita Pawar", "tomato", 8.0, 20.0750, 74.1060, "NIPHAD-F2"),
                ("Sanjay Shinde", "tomato", 5.0, 20.1450, 74.2280, "LASALGAON-F3"),
            ]
        else:
            presets = [
                ("Ganesh More", "tomato", 6.0, 20.1670, 73.9810, "PIMPALGAON-F1"),
                ("Kavita Pawar", "potato", 8.0, 20.0750, 74.1060, "NIPHAD-F2"),
                ("Sanjay Shinde", "onion", 5.0, 20.1450, 74.2280, "LASALGAON-F3"),
            ]

        created: List[Lot] = []
        for idx, (fname, crop, qty, lat, lng, node_id) in enumerate(presets, start=1):
            tier = "evaporative" if crop == "tomato" else ("zecc" if crop == "potato" else "ambient")
            lot = self.create_lot(
                LotCreateRequest(
                    farmer_id=f"FRM-DEMO-{idx}",
                    farmer_name=fname,
                    crop=crop,  # type: ignore[arg-type]
                    quantity_q=qty,
                    grade="A",
                    storage_tier=tier,  # type: ignore[arg-type]
                    destination_id="APMC-PUNE",
                    lat=lat,
                    lng=lng,
                    node_id=node_id,
                )
            )
            lot.status = "READY_FOR_DISPATCH"
            created.append(lot)
        return created

    def _is_owned_by_farmer(self, lot: Lot, farmer_id: Optional[str]) -> bool:
        if not farmer_id:
            return True
        return lot.is_real_batch and lot.farmer_id == farmer_id

    def assert_lot_owner(self, lot_id: str, farmer_id: Optional[str]) -> None:
        if lot_id not in self.lots:
            raise KeyError(f"Lot '{lot_id}' not found")
        if farmer_id and not self._is_owned_by_farmer(self.lots[lot_id], farmer_id):
            raise PermissionError(f"Access denied for lot '{lot_id}'")

    def pool_dispatch(
        self,
        lot_ids: Optional[List[str]] = None,
        apply: bool = True,
        farmer_id: Optional[str] = None,
    ) -> DispatchComparison:
        if lot_ids:
            if farmer_id:
                for lid in lot_ids:
                    self.assert_lot_owner(lid, farmer_id)
            missing = [lid for lid in lot_ids if lid not in self.lots]
            if missing:
                raise KeyError(f"Lot '{missing[0]}' not found")
            selected = [self.lots[lid] for lid in lot_ids]
            closed = ("SOLD", "DELIVERED", "SETTLEMENT_PENDING", "PARTIALLY_PAID", "SETTLED", "PAID", "RESCUED", "DISPOSED", "QUARANTINED")
            for l in selected if apply else []:
                inv_lot = inv.get_inventory_lot(l.lot_id)
                if l.status in closed or (l.status == "IN_TRANSIT" and not l.pooled):
                    raise ValueError(f"Lot {l.lot_id} is {l.status.replace('_', ' ').lower()} and cannot be dispatched.")
                if inv_lot and inv_lot.sold_qty_q > 0:
                    raise ValueError(f"Lot {l.lot_id} is already partly sold and cannot be pooled whole.")
        elif farmer_id:
            selected = [
                l
                for l in self.lots.values()
                if l.status == "READY_FOR_DISPATCH" and self._is_owned_by_farmer(l, farmer_id)
            ]
        else:
            selected = [
                l for l in self.lots.values() if l.status == "READY_FOR_DISPATCH"
            ]
            if not selected:
                # If already pooled in current session, return comparison over the canonical 3 smallholder lots
                selected = [
                    self.lots[lid]
                    for lid in ("LOT-NSK-201", "LOT-NSK-202", "LOT-NSK-203")
                    if lid in self.lots
                ]

        comparison = plan_pooled_dispatch(selected, self.markets, self.crops_cfg)

        if apply and comparison.routes:
            comparison.applied = True
            self.latest_pooling = comparison

            for route in comparison.routes:
                # Update or create the pooled truck in active fleet
                truck = self.trucks.get(route.truck_id)
                if truck is None:
                    truck = Truck(
                        truck_id=route.truck_id,
                        driver_name="Ganesh Pawar",
                        vehicle_type="Shared 20q Milk-Run Truck (Tata 407)",
                        storage_tier="evaporative",
                        capacity_q=route.capacity_q,
                        load_q=route.total_load_q,
                        status="IN_TRANSIT",
                        lat=route.waypoints[0][0],
                        lng=route.waypoints[0][1],
                        temp_c=14.2,
                        rh_pct=88.0,
                        origin_id="HUB-PMP-01",
                        destination_id=route.destination_id,
                        eta_hours=5.2,
                        lot_ids=[slot.lot_id for slot in route.fefo_manifest],
                        waypoints=route.waypoints,
                        rerouted=False,
                    )
                    self.trucks[route.truck_id] = truck
                else:
                    truck.load_q = route.total_load_q
                    truck.status = "IN_TRANSIT"
                    truck.destination_id = route.destination_id
                    truck.lot_ids = [slot.lot_id for slot in route.fefo_manifest]
                    truck.waypoints = route.waypoints

                for slot in route.fefo_manifest:
                    lot = self.lots[slot.lot_id]
                    already_pooled = lot.pooled
                    lot.status = "IN_TRANSIT"
                    lot.pooled = True
                    lot.location = Location(
                        lat=truck.lat, lng=truck.lng, node_id=truck.truck_id
                    )
                    if not already_pooled:
                        lot.shelfzero_net_inr = round(lot.shelfzero_net_inr + max(0.0, slot.savings_inr), 2)
                        self.ledger.append_event(
                            lot_id=lot.lot_id,
                            stage="POOL_DISPATCHED",
                            details=(
                                f"Pooled on {truck.truck_id} ({slot.deck_zone}, FEFO #{slot.fefo_unload_order}); "
                                f"freight ₹{slot.unpooled_cost_per_q}/q -> ₹{slot.pooled_cost_per_q}/q "
                                f"({slot.savings_pct}% saved)"
                            ),
                            ts=self.sim_time_iso,
                        )
                    if lot.is_real_batch:
                        save_farmer_batch(lot)

        return comparison

    def book_storage_slot(
        self,
        lot_id: str,
        chamber_id: str,
        enforce_reservation: bool = False,
        enforce_compatibility: bool = False,
        actor_id: str = "system",
        actor_role: str = "storage",
        qty_q: Optional[float] = None,
    ) -> StorageChamber:
        with inv._TX_LOCK:
            if lot_id not in self.lots:
                raise KeyError(f"Lot '{lot_id}' not found")
            chamber = self._find_chamber(chamber_id)
            if chamber is None:
                raise KeyError(f"Chamber '{chamber_id}' not found")
            parent_hub = next(h for h in self.hubs if any(c.chamber_id == chamber_id for c in h.chambers))

            lot = self.lots[lot_id]
            eff_qty = float(qty_q) if qty_q is not None else float(lot.quantity_q)
            if enforce_compatibility:
                setting = self.storage_crop_settings.get((parent_hub.hub_id, lot.crop))
                if setting is not None and not setting.accepted:
                    raise ValueError(f"{parent_hub.name} is currently not accepting {lot.crop}.")
                compat_issue = self.check_crop_chamber_compatibility_issue(lot.crop, chamber)
                if compat_issue:
                    raise ValueError(compat_issue)

            reserved_q = inv.get_chamber_reserved_qty(chamber_id) if enforce_reservation else 0.0
            free_q = chamber.capacity_q - chamber.occupied_q - reserved_q
            if lot_id not in chamber.lot_ids and free_q < eff_qty - 1e-6:
                raise ValueError(
                    f"Insufficient capacity in {chamber_id}: {max(0.0, free_q):.1f}q free < {eff_qty}q required"
                )

            if enforce_reservation and lot.chamber_id != chamber_id:
                inv.ensure_inventory_lot(
                    lot_id=lot.lot_id,
                    farmer_id=lot.farmer_id,
                    crop=lot.crop,
                    grade=lot.grade,
                    quantity_q=lot.quantity_q,
                    location=lot.location.node_id,
                    status=lot.status,
                )
                existing_chamber_res = [
                    r
                    for r in inv.list_reservations(lot_id=lot_id, resource_type="storage_chamber", active_only=True)
                ]
                for er in existing_chamber_res:
                    if er.resource_id != chamber_id:
                        try:
                            inv.transition_reservation(
                                reservation_id=er.reservation_id,
                                new_status="COMPLETED" if er.status == "ACTIVE" else "CANCELLED",
                                actor_id=actor_id,
                                actor_role=actor_role,
                                reason=f"Moved to chamber {chamber_id}",
                            )
                        except ValueError:
                            pass
                if not any(er.resource_id == chamber_id and er.status == "ACTIVE" for er in existing_chamber_res):
                    inv.reserve_inventory_resource(
                        lot_id=lot.lot_id,
                        resource_type="storage_chamber",
                        resource_id=chamber_id,
                        quantity_q=lot.quantity_q,
                        requester_id=actor_id,
                        requester_role=actor_role,
                        status="ACTIVE",
                        external_ref_id=f"SBK-DIRECT-{lot_id}-{chamber_id}",
                        resource_capacity_q=chamber.capacity_q,
                        resource_occupied_q=chamber.occupied_q,
                        reason=f"Direct storage check-in at {chamber.name}",
                    )
                    tier_tariffs = {"ambient": 0.0, "zecc": 5.0, "evaporative": 8.5, "solar": 18.0, "cold": 36.0, "reefer": 32.0}
                    try:
                        bkg = wf_store.create_storage_booking(
                            lot_id=lot.lot_id,
                            consignment_id=None,
                            farmer_id=lot.farmer_id,
                            farmer_name=lot.farmer_name,
                            hub_id=parent_hub.hub_id,
                            chamber_id=chamber_id,
                            crop=lot.crop,
                            requested_qty_q=lot.quantity_q,
                            chamber_capacity_q=chamber.capacity_q,
                            chamber_occupied_q=chamber.occupied_q,
                            duration_days=7,
                            tariff_inr_q_day=tier_tariffs.get(chamber.storage_tier, 8.5),
                        )
                        wf_store.update_storage_booking(
                            booking_id=bkg.booking_id,
                            status="APPROVED",
                        )
                        wf_store.update_storage_booking(
                            booking_id=bkg.booking_id,
                            status="RECEIVED_IN_STORAGE",
                            received_qty_q=lot.quantity_q,
                        )
                    except ValueError:
                        pass

            # Remove from previous chamber if any
            if lot.chamber_id and lot.chamber_id != chamber_id:
                prev_ch = self._find_chamber(lot.chamber_id)
                if prev_ch and lot_id in prev_ch.lot_ids:
                    prev_ch.lot_ids.remove(lot_id)

            if lot_id not in chamber.lot_ids:
                chamber.lot_ids.append(lot_id)

            lot.chamber_id = chamber_id
            lot.storage_tier = chamber.storage_tier
            lot.status = "IN_STORAGE"
            lot.temp_c = chamber.temp_c
            lot.rh_pct = chamber.rh_pct
            lot.location = Location(lat=parent_hub.lat, lng=parent_hub.lng, node_id=chamber_id)
            apply_decay_tick(
                lot, dt_hours=0.0, crop_cfg=self.crops_cfg[lot.crop], ts_str=self.sim_time_iso
            )
            self._refresh_chamber_diagnostics()

            self.ledger.append_event(
                lot_id=lot.lot_id,
                stage="STORAGE_ASSIGNED",
                details=(
                    f"Booked micro-storage slot in {chamber.name} ({chamber.storage_tier}, "
                    f"{chamber.temp_c}°C / {chamber.rh_pct}% RH)"
                ),
                ts=self.sim_time_iso,
            )
            if lot.is_real_batch:
                save_farmer_batch(lot)
            return chamber

    def apply_farmer_plan(
        self,
        lot_id: str,
        req: FarmerPlanRequest,
        farmer_id: Optional[str] = None,
    ) -> Lot:
        self.assert_lot_owner(lot_id, farmer_id)
        lot = self.lots[lot_id]
        intent_only = req.storage_chamber_id is None and req.transport_mode is None
        storage_label = "No storage (Sell directly)"
        if req.storage_chamber_id:
            if lot.chamber_id != req.storage_chamber_id:
                cand_ch = self._find_chamber(req.storage_chamber_id)
                if cand_ch is not None:
                    thermal_issue = self.check_crop_chamber_compatibility_issue(lot.crop, cand_ch, check_co_storage=False)
                    if thermal_issue:
                        raise ValueError(thermal_issue)
                chamber = self.book_storage_slot(
                    lot_id,
                    req.storage_chamber_id,
                    enforce_reservation=True,
                    enforce_compatibility=False,
                    actor_id=lot.farmer_id,
                    actor_role="farmer",
                )
            else:
                chamber = self._find_chamber(req.storage_chamber_id)
            if chamber:
                storage_label = f"{chamber.name} ({chamber.temp_c}°C)"

        if req.buyer_type == "mandi" and req.buyer_id and any(
            m.market_id == req.buyer_id for m in self.markets
        ):
            lot.destination_id = req.buyer_id

        eff_mode = req.transport_mode or "shared"
        if req.offer_inr_per_q is not None and req.offer_inr_per_q > 0:
            t_cost_q = (
                sell_options.plan_truck_rate(self, lot, req.buyer_id) if eff_mode == "shared" else (0.0 if eff_mode == "self" else 316.0)
            )
            lot.shelfzero_net_inr = round(max(0.0, (req.offer_inr_per_q - t_cost_q) * lot.quantity_q), 2)

        intent_str = req.intent or ("store_then_sell" if req.storage_chamber_id else "sell_now")
        hold_str = f" ({req.hold_days}d)" if req.hold_days else ""
        if intent_only:
            action_label = f"{intent_str.upper()} -> {req.buyer_name}"
            reason = f"Intent: {intent_str}{hold_str} | Buyer: {req.buyer_name}"
        else:
            action_label = f"{eff_mode.upper()} -> {req.buyer_name}"
            reason = f"Buyer: {req.buyer_name} | Storage: {storage_label} | Transport: {eff_mode}"

        lot.recommended_action = RecommendedAction(
            action=action_label,
            target_market=req.buyer_name,
            net_value_median_inr=lot.shelfzero_net_inr,
            net_value_low_inr=round(lot.shelfzero_net_inr * 0.92, 2),
            net_value_high_inr=round(lot.shelfzero_net_inr * 1.08, 2),
            reason_code=reason,
        )

        if not intent_only and req.transport_mode == "shared":
            self.pool_dispatch(lot_ids=[lot_id], apply=True, farmer_id=farmer_id)

        rate = float(req.offer_inr_per_q or 0.0)
        wf_store.save_farmer_plan(
            FarmerPlanRecord(
                lot_id=lot.lot_id,
                farmer_id=lot.farmer_id,
                option_id=req.buyer_id or "",
                action_type=intent_str,
                label=req.buyer_name,
                buyer_name=req.buyer_name,
                target_market=req.buyer_id or lot.destination_id,
                storage_tier=lot.storage_tier,
                hold_days=int(req.hold_days or 0),
                expected_gross_inr=round(rate * lot.quantity_q, 2),
                estimated_charges_inr=round(max(0.0, rate * lot.quantity_q - lot.shelfzero_net_inr), 2) if rate else 0.0,
                expected_net_inr=round(lot.shelfzero_net_inr, 2),
                data_source="mandi price" if req.buyer_type == "mandi" else "buyer offer",
                data_date="",
                confirmed_at=datetime.now(timezone.utc).isoformat(),
            )
        )
        self.ledger.append_event(
            lot_id=lot.lot_id,
            stage="PLAN_CONFIRMED",
            details=reason,
            ts=self.sim_time_iso,
        )
        if lot.is_real_batch:
            save_farmer_batch(lot)
        return lot

    def inject_crisis(
        self, crisis_type: CrisisType, target_id: Optional[str] = None
    ) -> RescueCascadeResult:
        """
        Targeted fault injection — mutates ONLY the affected node/lot(s), flips them
        to RED, logs SHA-256 CRISIS_DETECTED block, sends Marathi/Hindi/EN WhatsApp alert,
        and returns the ranked 4-Tier Rescue Cascade.
        """
        affected_lots: List[Lot] = []
        resolved_target = target_id or ""

        if crisis_type in ("compressor_fail", "highway_jam"):
            if target_id and target_id in self.lots:
                affected_lots = [self.lots[target_id]]
                resolved_target = target_id
            elif target_id and target_id in self.trucks:
                trk = self.trucks[target_id]
                affected_lots = [self.lots[lid] for lid in trk.lot_ids if lid in self.lots]
                resolved_target = target_id
            else:
                # Default canonical target: TRK-01 carrying LOT-NSK-104
                resolved_target = "TRK-01"
                trk = self.trucks.get("TRK-01")
                if trk and trk.lot_ids:
                    affected_lots = [self.lots[lid] for lid in trk.lot_ids if lid in self.lots]
                elif "LOT-NSK-104" in self.lots:
                    affected_lots = [self.lots["LOT-NSK-104"]]
                    resolved_target = "LOT-NSK-104"
        else:
            # door_open / ethylene_alert default to mixed Evaporative chamber CHM-PMP-EVAP1
            if target_id and target_id in self.lots:
                affected_lots = [self.lots[target_id]]
                resolved_target = target_id
            else:
                ch_id = target_id or "CHM-PMP-EVAP1"
                ch = self._find_chamber(ch_id) or self.hubs[0].chambers[0]
                resolved_target = ch.chamber_id
                affected_lots = [self.lots[lid] for lid in ch.lot_ids if lid in self.lots]

        if not affected_lots:
            raise ValueError(f"No active lots found for target '{resolved_target}'")

        summary = ""
        for lot in affected_lots:
            crop_cfg = self.crops_cfg[lot.crop]
            if crisis_type == "compressor_fail":
                replay_pt = get_replay_step("compressor_fail", 0)
                lot.temp_c = round(lot.temp_c + 12.0, 2)
                lot.rh_pct = round(max(45.0, lot.rh_pct - 28.0), 2)
                lot.sensor_excursion = True
                if replay_pt:
                    self.active_waveform_replays[lot.lot_id] = {
                        "scenario": "compressor_fail",
                        "step": 1,
                        "base_temp_c": lot.temp_c,
                        "base_rh_pct": lot.rh_pct,
                        "dataset": replay_pt.get("dataset"),
                        "doi": replay_pt.get("doi"),
                    }
                # Mirror fault onto truck if on board
                if lot.location.node_id in self.trucks:
                    trk = self.trucks[lot.location.node_id]
                    trk.temp_c = lot.temp_c
                    trk.rh_pct = lot.rh_pct
                replay_tag = " [REAL_WAVEFORM_REPLAY: Mendeley DHT22 Heat Spikes]" if replay_pt else ""
                summary = (
                    f"Compressor fault (+12°C -> {lot.temp_c}°C, RH {lot.rh_pct}%) on {resolved_target}: "
                    f"Q10 biological decay accelerated sharply.{replay_tag}"
                )
            elif crisis_type == "door_open":
                replay_pt = get_replay_step("door_open", 0)
                lot.door_open_sec = 420
                lot.temp_c = round(lot.temp_c + 11.0, 2)
                lot.rh_pct = round(max(50.0, lot.rh_pct - 30.0), 2)
                lot.sensor_excursion = True
                if replay_pt:
                    self.active_waveform_replays[lot.lot_id] = {
                        "scenario": "door_open",
                        "step": 1,
                        "base_temp_c": lot.temp_c,
                        "base_rh_pct": lot.rh_pct,
                        "dataset": replay_pt.get("dataset"),
                        "doi": replay_pt.get("doi"),
                    }
                ch = self._find_chamber(lot.chamber_id or resolved_target)
                if ch:
                    ch.door_open_sec = 420
                    ch.temp_c = lot.temp_c
                    ch.rh_pct = lot.rh_pct
                replay_tag = " [REAL_WAVEFORM_REPLAY: Zenodo 15130001 Cold Room]" if replay_pt else ""
                summary = (
                    f"Chamber door left open 420s (>120s limit) at {resolved_target}: "
                    f"temp rose to {lot.temp_c}°C.{replay_tag}"
                )
            elif crisis_type == "highway_jam":
                lot.eta_hours = round(lot.eta_hours + 6.0, 2)
                lot.temp_c = round(lot.temp_c + 10.0, 2)
                lot.rh_pct = round(max(52.0, lot.rh_pct - 24.0), 2)
                lot.sensor_excursion = True
                if lot.location.node_id in self.trucks:
                    trk = self.trucks[lot.location.node_id]
                    trk.eta_hours = lot.eta_hours
                    trk.temp_c = lot.temp_c
                    trk.rh_pct = lot.rh_pct
                summary = (
                    f"6h NH-160 highway jam on {resolved_target}: ETA extended to {lot.eta_hours}h "
                    f"with cabin heat buildup ({lot.temp_c}°C)."
                )
            elif crisis_type == "ethylene_alert":
                lot.ethylene_exposure = 3.2
                lot.sensor_excursion = True
                ch = self._find_chamber(lot.chamber_id or resolved_target)
                if ch:
                    ch.ethylene_ppm = 4.5
                summary = (
                    f"Ethylene gas spike (4.5 ppm) in mixed chamber {resolved_target}: "
                    f"accelerated ripening/sprouting risk detected."
                )

            # Recompute Q10 AF, effective RSL, spoilage, and risk status immediately
            apply_decay_tick(lot, dt_hours=0.0, crop_cfg=crop_cfg, ts_str=self.sim_time_iso)
            # If hardy crop (e.g. potato) in a mixed chamber still has high RSL, keep primary perishable lot RED
            if lot.lot_id == affected_lots[0].lot_id and lot.risk_status != "RED":
                # Persist crisis_af_floor so subsequent simulation_tick calls do not wipe out the RED state
                af_needed = max(lot.acceleration_factor, lot.rsl_hours / max(lot.eta_hours + 4.0, 5.0))
                lot.crisis_af_floor = round(af_needed, 4)
                lot.acceleration_factor = lot.crisis_af_floor
                lot.effective_rsl_hours = compute_effective_rsl(lot.rsl_hours, lot.acceleration_factor)
                lot.risk_status = evaluate_risk_status(
                    lot.rsl_hours,
                    lot.eta_hours,
                    af=lot.acceleration_factor,
                    door_open_sec=lot.door_open_sec,
                    sensor_excursion=True,
                )

            self.crisis_trigger_wall_ts[lot.lot_id] = datetime.now(timezone.utc)
            self.ledger.append_event(
                lot_id=lot.lot_id,
                stage="CRISIS_DETECTED",
                details=(
                    f"{crisis_type.upper()} on {resolved_target}: temp={lot.temp_c}°C, "
                    f"RH={lot.rh_pct}%, AF={lot.acceleration_factor}x, "
                    f"effective_RSL={lot.effective_rsl_hours}h vs ETA={lot.eta_hours}h -> {lot.risk_status}"
                ),
                ts=self.sim_time_iso,
            )

        # Choose the highest-risk (lowest effective RSL) affected lot as primary for rescue modal
        from engines.lot_intelligence import assess_lot_safety_eligibility

        primary_lot = min(affected_lots, key=lambda l: (l.risk_status != "RED", l.effective_rsl_hours))
        primary_safety = assess_lot_safety_eligibility(primary_lot)
        forecast = self.get_availability_forecast()
        options = compute_rescue_cascade_options(
            lot=primary_lot,
            markets=self.markets,
            buyers=self.secondary_buyers,
            crops_cfg=self.crops_cfg,
            forecast=forecast,
            allow_human_food=bool(primary_safety["human_edible_eligible"]),
            allow_processing=bool(primary_safety["processing_eligible"]),
            allow_feed=bool(primary_safety["feed_eligible"]),
        )

        # Record alert & multilingual WhatsApp message
        self._alert_seq += 1
        self.alerts.insert(
            0,
            AlertEvent(
                alert_id=f"ALT-{self._alert_seq}",
                ts=self.sim_time_iso,
                severity="RED",
                lot_id=primary_lot.lot_id,
                node_id=resolved_target,
                crisis_type=crisis_type,
                message=summary,
                resolved=False,
            ),
        )
        if options:
            self._wa_seq += 1
            best_feasible = next((o for o in options if o.feasible), options[0])
            self.whatsapp_messages.insert(
                0,
                build_multilingual_whatsapp_alert(
                    msg_id=f"WA-{self._wa_seq}",
                    ts=self.sim_time_iso,
                    lot=primary_lot,
                    crisis_type=crisis_type,
                    top_option=best_feasible,
                    crop_cfg=self.crops_cfg[primary_lot.crop],
                ),
            )

        result = RescueCascadeResult(
            crisis_type=crisis_type,
            target_id=resolved_target,
            affected_lot_ids=[l.lot_id for l in affected_lots],
            primary_lot_id=primary_lot.lot_id,
            triggered_ts=self.sim_time_iso,
            summary=summary,
            options=options,
        )
        self.active_crisis = result
        for l in affected_lots:
            self.crisis_options_by_lot[l.lot_id] = result

        self._refresh_chamber_diagnostics()
        return result

    def approve_rescue(self, lot_id: str, tier: int) -> RescueApproveResponse:
        with inv._TX_LOCK:
            if lot_id not in self.lots:
                raise KeyError(f"Lot '{lot_id}' not found")
            lot = self.lots[lot_id]
            if lot.status == "RESCUED" or lot.rescue_tier_applied is not None:
                raise ValueError(f"Lot '{lot_id}' has already been rescued (Tier {lot.rescue_tier_applied}); duplicate rescue is blocked.")
            if lot.is_real_batch:
                prior_ops = [
                    op for op in wf_store.list_rescue_operations(lot_id=lot_id) if op.status in ("APPROVED", "DISPATCHED", "IN_TRANSIT", "COMPLETED", "DISPOSED")
                ]
                if prior_ops:
                    raise ValueError(f"Lot '{lot_id}' already has an active/completed rescue operation ({prior_ops[0].rescue_id}).")

            from engines.lot_intelligence import assess_lot_safety_eligibility

            safety = assess_lot_safety_eligibility(lot)
            if tier in (1, 2) and not safety["human_edible_eligible"]:
                raise ValueError(
                    f"Food safety block: lot '{lot_id}' is not eligible for commercial fresh human consumption ({'; '.join(safety['reasons'])})."
                )
            if tier == 3 and not safety["processing_eligible"]:
                raise ValueError(
                    f"Food safety block: lot '{lot_id}' is past safe processing thresholds."
                )

            forecast = self.get_availability_forecast()
            options = compute_rescue_cascade_options(
                lot=lot,
                markets=self.markets,
                buyers=self.secondary_buyers,
                crops_cfg=self.crops_cfg,
                forecast=forecast,
                allow_human_food=bool(safety["human_edible_eligible"]),
                allow_processing=bool(safety["processing_eligible"]),
                allow_feed=bool(safety["feed_eligible"]),
            )

            chosen = next((o for o in options if o.tier == tier), None)
            if chosen is None:
                raise ValueError(f"Rescue tier {tier} not available for lot '{lot_id}'")
            if not chosen.feasible:
                raise ValueError(f"Rescue tier {tier} is infeasible for lot '{lot_id}': {chosen.reason}")

            target_buyer = next((b for b in self.secondary_buyers if b.buyer_id == chosen.target_id), None)
            if target_buyer is not None:
                if tier == 4 and target_buyer.category == "food_bank" and not safety["human_edible_eligible"]:
                    raise ValueError("Unsafe produce cannot be routed to human food bank redistribution; use non-food feed or disposal.")
                if tier == 4 and target_buyer.category == "animal_feed" and not safety["feed_eligible"]:
                    raise ValueError("Contaminated or severely spoiled produce cannot be routed to animal feed; use Tier-5 bio-compost disposal.")
                cap_after = wf_store.adjust_buyer_capacity(target_buyer.buyer_id, lot.quantity_q)
                target_buyer.intake_capacity_q = cap_after.remaining_capacity_q

            inv.ensure_inventory_lot(
                lot_id=lot.lot_id,
                farmer_id=lot.farmer_id,
                crop=lot.crop,
                grade=lot.grade,
                quantity_q=lot.quantity_q,
                location=lot.location.node_id,
                status=lot.status,
            )
            inv_lot_now = inv.get_inventory_lot(lot.lot_id)
            res_qty = float(inv_lot_now.available_qty_q) if inv_lot_now else float(lot.quantity_q)
            if res_qty > 1e-6:
                try:
                    inv.reserve_inventory_resource(
                        lot_id=lot.lot_id,
                        resource_type="consignment",
                        resource_id=f"RESCUE-T{tier}-{chosen.target_id}",
                        quantity_q=res_qty,
                        requester_id=chosen.target_id,
                        requester_role="operator",
                        status="CONFIRMED",
                        external_ref_id=f"RSC-HOLD-{lot.lot_id}",
                        reason=f"Rescue tier {tier} allocation ({chosen.target_name})",
                    )
                except Exception:
                    if target_buyer is not None:
                        wf_store.adjust_buyer_capacity(target_buyer.buyer_id, -lot.quantity_q)
                    raise
            if lot.is_real_batch:
                wf_store.create_rescue_operation(
                    lot_id=lot.lot_id,
                    tier=tier,
                    target_id=chosen.target_id,
                    target_name=chosen.target_name,
                    target_category=target_buyer.category if target_buyer is not None else "apmc_mandi",
                    prev_destination_id=lot.destination_id,
                    prev_lot_status=lot.status,
                    quantity_q=lot.quantity_q,
                    unit_price_inr_q=chosen.unit_price_inr_per_q,
                    salvage_value_inr=chosen.salvage_value_inr,
                    loss_avoided_inr=chosen.loss_avoided_inr,
                    food_saved_kg=chosen.food_saved_kg,
                    edibility_class=safety["safety_tier"],
                    status="APPROVED",
                    spoilage_loss_q=0.0,
                    actor_id=lot.farmer_id,
                    notes=chosen.reason,
                )

        # Compute real alert-to-action latency
        triggered_wall = self.crisis_trigger_wall_ts.pop(lot_id, None)
        if triggered_wall is not None:
            elapsed = max(1.2, round((datetime.now(timezone.utc) - triggered_wall).total_seconds(), 1))
        else:
            elapsed = 4.5
        self.alert_to_action_samples.append(elapsed)

        # Apply rescue mutation to lot & counterfactual baseline (doomed baseline vs salvaged net)
        lot.destination_id = chosen.target_id
        lot.eta_hours = chosen.eta_hours
        lot.status = "RESCUED"
        lot.rescue_tier_applied = tier
        lot.baseline_net_inr = chosen.baseline_value_inr
        lot.shelfzero_net_inr = chosen.salvage_value_inr
        lot.door_open_sec = 0
        lot.ethylene_exposure = 0.0
        lot.sensor_excursion = False
        lot.crisis_af_floor = 0.0
        # Stabilize temperature back to safe salvage handling upon diversion/offload
        crop_cfg = self.crops_cfg[lot.crop]
        lot.temp_c = round(min(lot.temp_c, float(crop_cfg["t_ref_c"]) + 3.0), 2)
        lot.rh_pct = round(
            (float(crop_cfg["rh_min"]) + float(crop_cfg["rh_max"])) / 2.0, 2
        )
        apply_decay_tick(lot, dt_hours=0.0, crop_cfg=crop_cfg, ts_str=self.sim_time_iso)

        # If lot is on a truck, reroute truck waypoints live for Leaflet polyline redraw
        if lot.location.node_id in self.trucks:
            trk = self.trucks[lot.location.node_id]
            trk.destination_id = chosen.target_id
            trk.eta_hours = chosen.eta_hours
            trk.temp_c = lot.temp_c
            trk.rh_pct = lot.rh_pct
            trk.rerouted = True
            mid_lat = round((trk.lat + chosen.target_lat) / 2.0, 4)
            mid_lng = round((trk.lng + chosen.target_lng) / 2.0, 4)
            trk.waypoints = [
                [trk.lat, trk.lng],
                [mid_lat, mid_lng],
                [chosen.target_lat, chosen.target_lng],
            ]

        # Clear chamber door/ethylene fault if rescued from a chamber
        if lot.chamber_id:
            ch = self._find_chamber(lot.chamber_id)
            if ch:
                ch.door_open_sec = 0
                ch.ethylene_ppm = 0.1
                ch.temp_c = lot.temp_c
                ch.rh_pct = lot.rh_pct

        # Append immutable SHA-256 traceability block
        stage = TIER_TO_STAGE.get(tier, "RESCUE_REROUTE")
        details = (
            f"Diverted to {chosen.target_name} ({chosen.tier_name}): "
            f"salvage ₹{chosen.salvage_value_inr:,.0f}, loss avoided ₹{chosen.loss_avoided_inr:,.0f}, "
            f"alert-to-action {elapsed}s"
        )
        block = self.ledger.append_event(
            lot_id=lot.lot_id,
            stage=stage,
            details=details,
            ts=self.sim_time_iso,
        )

        # Resolve open alerts & mark WhatsApp message approved
        for a in self.alerts:
            if a.lot_id == lot_id and not a.resolved:
                a.resolved = True
        for wa in self.whatsapp_messages:
            if wa.lot_id == lot_id and not wa.approved:
                wa.approved = True

        self._wa_seq += 1
        self.whatsapp_messages.insert(
            0,
            WhatsAppMessage(
                msg_id=f"WA-{self._wa_seq}",
                ts=self.sim_time_iso,
                lot_id=lot.lot_id,
                farmer_name=lot.farmer_name,
                direction="INBOUND",
                message_en=f"✅ Approved Tier {tier} -> {chosen.target_name} (₹{chosen.loss_avoided_inr:,.0f} saved).",
                message_mr=f"✅ टियर {tier} मंजूर -> {chosen.target_name} (₹{chosen.loss_avoided_inr:,.0f} वाचले).",
                message_hi=f"✅ टियर {tier} मंजूर -> {chosen.target_name} (₹{chosen.loss_avoided_inr:,.0f} बचे).",
                approved=True,
            ),
        )

        self.crisis_options_by_lot.pop(lot_id, None)
        if self.active_crisis and self.active_crisis.primary_lot_id == lot_id:
            self.active_crisis = None
        self.active_waveform_replays = {}

        self._refresh_chamber_diagnostics()
        if lot.is_real_batch:
            save_farmer_batch(lot)
        kpis, _ = compute_counterfactual_and_kpis(
            list(self.lots.values()),
            list(self.trucks.values()),
            self.latest_pooling,
            self.alert_to_action_samples,
        )
        return RescueApproveResponse(
            lot=lot,
            approved_option=chosen,
            traceability_block=block,
            kpis=kpis,
            alert_to_action_sec=elapsed,
        )

    def ingest_iot_telemetry(
        self,
        node_id: str,
        temp_c: float,
        rh_pct: float,
        door_open_sec: int = 0,
        force: bool = False,
    ) -> Dict[str, Any]:
        """
        Handle ESP32 + DHT22 webhook payload. Ignored while virtual_mode=True unless force=True.
        Updates matching chamber/truck and all lots hosted there, running immediate Q10 triage.
        """
        if self.virtual_mode and not force:
            return {
                "accepted": False,
                "virtual_mode": True,
                "reason": "Ignored live IoT reading while virtual_mode=True (switch to ESP32 Live or pass force=true).",
                "affected_lot_ids": [],
            }

        affected_ids: List[str] = []
        ch = self._find_chamber(node_id)
        if ch:
            ch.temp_c = round(temp_c, 2)
            ch.rh_pct = round(rh_pct, 2)
            ch.door_open_sec = max(0, int(door_open_sec))
            for lid in ch.lot_ids:
                if lid in self.lots:
                    affected_ids.append(lid)

        if node_id in self.trucks:
            trk = self.trucks[node_id]
            trk.temp_c = round(temp_c, 2)
            trk.rh_pct = round(rh_pct, 2)
            for lid in trk.lot_ids:
                if lid in self.lots and lid not in affected_ids:
                    affected_ids.append(lid)

        if node_id in self.lots and node_id not in affected_ids:
            affected_ids.append(node_id)

        flipped_red: List[str] = []
        newly_red_lots: List[Lot] = []
        for lid in affected_ids:
            lot = self.lots[lid]
            prev_risk = lot.risk_status
            crop_cfg = self.crops_cfg[lot.crop]
            lot.temp_c = round(temp_c, 2)
            lot.rh_pct = round(rh_pct, 2)
            lot.door_open_sec = max(0, int(door_open_sec))
            is_excursion = (
                temp_c > float(crop_cfg["t_ref_c"]) + 10.0
                or temp_c < float(crop_cfg.get("chilling_injury_temp_c", -5.0))
                or rh_pct < float(crop_cfg["rh_min"]) - 15.0
                or door_open_sec > 120
            )
            lot.sensor_excursion = is_excursion
            apply_decay_tick(lot, dt_hours=0.0, crop_cfg=crop_cfg, ts_str=self.sim_time_iso)
            if lot.risk_status == "RED":
                flipped_red.append(lid)
                if prev_risk != "RED":
                    newly_red_lots.append(lot)

        if newly_red_lots:
            primary_lot = min(newly_red_lots, key=lambda l: l.effective_rsl_hours)
            inferred_crisis: CrisisType = "door_open" if door_open_sec > 120 else "compressor_fail"
            summary = (
                f"Live ESP32 sensor excursion on {node_id} ({temp_c:.1f}°C, {rh_pct:.0f}% RH, "
                f"door={door_open_sec}s): {primary_lot.lot_id} flipped to RED."
            )
            for l in newly_red_lots:
                self.crisis_trigger_wall_ts[l.lot_id] = datetime.now(timezone.utc)
                self.ledger.append_event(
                    lot_id=l.lot_id,
                    stage="CRISIS_DETECTED",
                    details=(
                        f"ESP32_TELEMETRY on {node_id}: temp={l.temp_c}°C, RH={l.rh_pct}%, "
                        f"AF={l.acceleration_factor}x, effective_RSL={l.effective_rsl_hours}h -> RED"
                    ),
                    ts=self.sim_time_iso,
                )
            from engines.lot_intelligence import assess_lot_safety_eligibility

            primary_safety = assess_lot_safety_eligibility(primary_lot)
            forecast = self.get_availability_forecast()
            options = compute_rescue_cascade_options(
                lot=primary_lot,
                markets=self.markets,
                buyers=self.secondary_buyers,
                crops_cfg=self.crops_cfg,
                forecast=forecast,
                allow_human_food=bool(primary_safety["human_edible_eligible"]),
                allow_processing=bool(primary_safety["processing_eligible"]),
                allow_feed=bool(primary_safety["feed_eligible"]),
            )
            self._alert_seq += 1
            self.alerts.insert(
                0,
                AlertEvent(
                    alert_id=f"ALT-{self._alert_seq}",
                    ts=self.sim_time_iso,
                    severity="RED",
                    lot_id=primary_lot.lot_id,
                    node_id=node_id,
                    crisis_type=inferred_crisis,
                    message=summary,
                    resolved=False,
                ),
            )
            if options:
                self._wa_seq += 1
                best_feasible = next((o for o in options if o.feasible), options[0])
                self.whatsapp_messages.insert(
                    0,
                    build_multilingual_whatsapp_alert(
                        msg_id=f"WA-{self._wa_seq}",
                        ts=self.sim_time_iso,
                        lot=primary_lot,
                        crisis_type=inferred_crisis,
                        top_option=best_feasible,
                        crop_cfg=self.crops_cfg[primary_lot.crop],
                    ),
                )
            cascade = RescueCascadeResult(
                crisis_type=inferred_crisis,
                target_id=node_id,
                affected_lot_ids=[l.lot_id for l in newly_red_lots],
                primary_lot_id=primary_lot.lot_id,
                triggered_ts=self.sim_time_iso,
                summary=summary,
                options=options,
            )
            self.active_crisis = cascade
            for l in newly_red_lots:
                self.crisis_options_by_lot[l.lot_id] = cascade

        self._refresh_chamber_diagnostics()
        return {
            "accepted": True,
            "virtual_mode": self.virtual_mode,
            "node_id": node_id,
            "temp_c": temp_c,
            "rh_pct": rh_pct,
            "door_open_sec": door_open_sec,
            "affected_lot_ids": affected_ids,
            "red_alert_lot_ids": flipped_red,
        }

    def get_rescue_plan(self, lot_id: str) -> List[RescueOption]:
        if lot_id not in self.lots:
            raise KeyError(f"Lot '{lot_id}' not found")
        from engines.lot_intelligence import assess_lot_safety_eligibility

        lot = self.lots[lot_id]
        safety = assess_lot_safety_eligibility(lot)
        forecast = self.get_availability_forecast()
        return compute_rescue_cascade_options(
            lot=lot,
            markets=self.markets,
            buyers=self.secondary_buyers,
            crops_cfg=self.crops_cfg,
            forecast=forecast,
            allow_human_food=bool(safety["human_edible_eligible"]),
            allow_processing=bool(safety["processing_eligible"]),
            allow_feed=bool(safety["feed_eligible"]),
        )

    def audit_passport(self, lot_id: str, simulate_tamper: bool = False) -> PassportAuditResponse:
        if lot_id not in self.lots:
            raise KeyError(f"Lot '{lot_id}' not found")
        return self.ledger.audit_chain(lot_id, simulate_tamper=simulate_tamper)

    def get_horizon_ledger(
        self, horizon_hours: int = 24, farmer_id: Optional[str] = None
    ) -> HorizonLedgerResponse:
        """
        Corridor-wide What-If Time Scrubber (Now=0h, +12h, +24h, +48h):
        Projects Shadow Naive Baseline (ambient storage + solo unpooled ₹316/q freight + unmanaged faults)
        against ShelfZero (recommended storage + pooled ₹200/q freight + autonomous 4-tier salvage).
        """
        amb_temp = float(self.tiers_cfg["metadata"]["ambient_temp_c"])
        amb_rh = float(self.tiers_cfg["metadata"]["ambient_rh_pct"])
        forecast = self.get_availability_forecast()
        lots_scope = [
            l for l in self.lots.values() if self._is_owned_by_farmer(l, farmer_id)
        ]
        sorted_lots = sort_lots_fefo(lots_scope)

        def _project_at(hrs: int) -> tuple[List[CounterfactualRow], float, float, float, float, float]:
            rows_h: List[CounterfactualRow] = []
            tot_qty = sum(l.quantity_q for l in sorted_lots) or 1.0
            naive_spoil_weighted = 0.0
            sz_spoil_weighted = 0.0
            naive_inr_sum = 0.0
            sz_inr_sum = 0.0
            kg_saved_sum = 0.0

            for lot in sorted_lots:
                c_cfg = self.crops_cfg[lot.crop]
                base_rsl = float(c_cfg["base_rsl_hours"])
                c_hand = float(c_cfg["handling_cost_inr_per_q"])
                day_idx = min(6, hrs // 24)
                p_med = forecast.crops[lot.crop].days[day_idx].price_median_inr_q

                # Shadow Naive Baseline: ambient decay + unpooled ₹316/q freight + unmanaged crisis
                if lot.rescue_tier_applied is not None or lot.risk_status == "RED":
                    naive_rsl = step_rsl(lot.rsl_hours, max(hrs, 8), compute_acceleration_factor(amb_temp + 6.0, amb_rh - 15.0, c_cfg))
                    naive_spoil = max(88.0 if lot.rescue_tier_applied is not None else (78.0 if hrs >= 12 else 45.0), compute_spoilage_pct(naive_rsl, base_rsl))
                elif lot.storage_tier == "ambient":
                    naive_af = compute_acceleration_factor(amb_temp, amb_rh, c_cfg)
                    naive_rsl = step_rsl(lot.rsl_hours, hrs, naive_af)
                    naive_spoil = round(lot.spoilage_pct, 2) if hrs == 0 else compute_spoilage_pct(naive_rsl, base_rsl)
                else:
                    naive_af = compute_acceleration_factor(amb_temp, amb_rh, c_cfg)
                    naive_rsl = step_rsl(lot.rsl_hours, hrs, naive_af)
                    naive_spoil = (
                        min(95.0, round(lot.spoilage_pct + 14.5, 2))
                        if hrs == 0
                        else min(98.0, round(compute_spoilage_pct(naive_rsl, base_rsl) + 12.0 + hrs * 0.22, 2))
                    )

                naive_net = (
                    lot.baseline_net_inr
                    if hrs == 0
                    else round(max(0.0, (p_med * (1.0 - naive_spoil / 100.0) - 315.79 - c_hand) * lot.quantity_q), 2)
                )

                # ShelfZero trajectory: controlled tier decay + pooled ₹200/q freight + active salvage floor
                sz_af = lot.acceleration_factor
                sz_rsl = step_rsl(lot.rsl_hours, hrs, sz_af)
                if sz_rsl <= 4.0 and hrs > 0:
                    # Autonomous Rescue Cascade salvages produce before total spoilage cliff
                    sz_spoil = min(22.0, round(lot.spoilage_pct + hrs * 0.18, 2))
                else:
                    sz_spoil = compute_spoilage_pct(sz_rsl, base_rsl) if hrs > 0 else lot.spoilage_pct

                tier_cost_day = next(
                    (float(t["cost_inr_per_q_day"]) for t in self.tiers_cfg["tiers"] if t["tier_id"] == lot.storage_tier),
                    8.5,
                )
                sz_store_cost = tier_cost_day * (hrs / 24.0)
                sz_net = (
                    lot.shelfzero_net_inr
                    if hrs == 0
                    else round(
                        max(
                            lot.shelfzero_net_inr * 0.72,
                            (p_med * (1.0 - sz_spoil / 100.0) - sz_store_cost - 200.0 - c_hand) * lot.quantity_q,
                        ),
                        2,
                    )
                )

                delta_inr = round(sz_net - naive_net, 2)
                kg_saved = round(max(0.0, (naive_spoil - sz_spoil) / 100.0) * lot.quantity_q * 100.0, 1)

                naive_spoil_weighted += naive_spoil * lot.quantity_q
                sz_spoil_weighted += sz_spoil * lot.quantity_q
                naive_inr_sum += naive_net
                sz_inr_sum += sz_net
                kg_saved_sum += kg_saved

                rows_h.append(
                    CounterfactualRow(
                        lot_id=lot.lot_id,
                        farmer_name=lot.farmer_name,
                        crop=lot.crop,
                        quantity_q=lot.quantity_q,
                        status=lot.status,
                        risk_status=lot.risk_status,
                        baseline_net_inr=round(naive_net, 2),
                        shelfzero_net_inr=round(sz_net, 2),
                        delta_inr=delta_inr,
                        baseline_spoilage_pct=round(naive_spoil, 2),
                        shelfzero_spoilage_pct=round(sz_spoil, 2),
                        kg_saved=kg_saved,
                    )
                )

            return (
                rows_h,
                round(naive_spoil_weighted / tot_qty, 2),
                round(sz_spoil_weighted / tot_qty, 2),
                round(naive_inr_sum, 2),
                round(sz_inr_sum, 2),
                round(kg_saved_sum, 1),
            )

        timeline: List[HorizonComparisonPoint] = []
        selected_rows: List[CounterfactualRow] = []
        sel_naive_inr = 0.0
        sel_sz_inr = 0.0
        sel_sz_spoil = 0.0
        sel_kg_saved = 0.0

        for h, lbl in [(0, "Now"), (12, "+12h"), (24, "+24h"), (48, "+48h")]:
            rows_h, n_spoil, s_spoil, n_inr, s_inr, kg_s = _project_at(h)
            timeline.append(
                HorizonComparisonPoint(
                    horizon_hours=h,
                    label=lbl,
                    naive_spoilage_pct=n_spoil,
                    shelfzero_spoilage_pct=s_spoil,
                    naive_net_inr=n_inr,
                    shelfzero_net_inr=s_inr,
                    loss_avoided_inr=round(max(0.0, s_inr - n_inr), 2),
                    loss_avoided_kg=kg_s,
                )
            )
            if h == horizon_hours:
                selected_rows = rows_h
                sel_naive_inr = n_inr
                sel_sz_inr = s_inr
                sel_sz_spoil = s_spoil
                sel_kg_saved = kg_s

        if not selected_rows:
            selected_rows, _, sel_sz_spoil, sel_naive_inr, sel_sz_inr, sel_kg_saved = _project_at(horizon_hours)

        visible_lot_ids = {l.lot_id for l in sorted_lots}
        trucks_scope = (
            [t for t in self.trucks.values() if any(lid in visible_lot_ids for lid in t.lot_ids)]
            if farmer_id
            else list(self.trucks.values())
        )
        base_kpis, _ = compute_counterfactual_and_kpis(
            sorted_lots,
            trucks_scope,
            None if farmer_id else self.latest_pooling,
            [] if farmer_id else self.alert_to_action_samples,
        )
        tot_qty = sum(l.quantity_q for l in sorted_lots) or 1.0
        projected_kpis = KPIs(
            spoilage_rate_pct=sel_sz_spoil,
            net_realization_inr_per_q=round(sel_sz_inr / tot_qty, 2),
            loss_avoided_inr=round(max(0.0, sel_sz_inr - sel_naive_inr), 2),
            loss_avoided_kg=sel_kg_saved,
            transport_cost_per_q=base_kpis.transport_cost_per_q if horizon_hours == 0 else 200.0,
            vehicle_fill_rate_pct=base_kpis.vehicle_fill_rate_pct if horizon_hours == 0 else max(base_kpis.vehicle_fill_rate_pct, 88.5),
            on_time_within_rsl_pct=base_kpis.on_time_within_rsl_pct,
            alert_to_action_sec=base_kpis.alert_to_action_sec,
        )

        return HorizonLedgerResponse(
            horizon_hours=horizon_hours,
            kpis=projected_kpis,
            naive_total_inr=sel_naive_inr,
            shelfzero_total_inr=sel_sz_inr,
            timeline=timeline,
            rows=selected_rows,
        )

    def set_sensor_mode(self, virtual_mode: bool) -> bool:
        self.virtual_mode = virtual_mode
        return self.virtual_mode

    def get_passport(self, lot_id: str) -> PassportResponse:
        if lot_id not in self.lots:
            raise KeyError(f"Lot '{lot_id}' not found")
        return self.ledger.build_passport(self.lots[lot_id])

    def simulation_tick(self, dt_hours: float = 0.05) -> StateSnapshot:
        """
        Advance corridor simulation by one 2-second live WebSocket tick:
          - Step Q10 decay clock on all active lots
          - Advance IN_TRANSIT trucks smoothly along waypoints toward destination
          - Recompute live KPIs
        """
        self.tick_count += 1
        self.sim_dt += timedelta(seconds=int(dt_hours * 3600))

        # 0. Advance any active real IoT waveform replays (Zenodo 15130001 / Mendeley DHT22)
        for lot_id, rp in list(self.active_waveform_replays.items()):
            lot = self.lots.get(lot_id)
            if not lot or lot.status == "RESCUED":
                self.active_waveform_replays.pop(lot_id, None)
                continue
            pt = get_replay_step(rp["scenario"], rp["step"])
            if pt:
                pt0 = get_replay_step(rp["scenario"], 0) or pt
                delta_t = float(pt["temp_c"]) - float(pt0["temp_c"])
                delta_rh = float(pt["rh_pct"]) - float(pt0["rh_pct"])
                lot.temp_c = round(max(2.0, min(48.0, rp["base_temp_c"] + delta_t)), 2)
                lot.rh_pct = round(max(30.0, min(98.0, rp["base_rh_pct"] + delta_rh)), 1)
                if lot.location.node_id in self.trucks:
                    self.trucks[lot.location.node_id].temp_c = lot.temp_c
                    self.trucks[lot.location.node_id].rh_pct = lot.rh_pct
                ch = self._find_chamber(lot.chamber_id or "")
                if ch:
                    ch.temp_c = lot.temp_c
                    ch.rh_pct = lot.rh_pct
                rp["step"] = (rp["step"] + 1) % max(1, int(pt.get("total_steps", 40)))

        # 1. Advance trucks smoothly along sequential highway waypoint segments
        for trk in self.trucks.values():
            if trk.status == "IN_TRANSIT" and trk.waypoints and len(trk.waypoints) >= 2:
                # Find the next waypoint ahead along the polyline rather than cutting straight to waypoints[-1]
                target_wp = trk.waypoints[-1]
                for wp in trk.waypoints[1:]:
                    d_lat = wp[0] - trk.lat
                    d_lng = wp[1] - trk.lng
                    if (d_lat * d_lat + d_lng * d_lng) > 0.0004:
                        target_wp = wp
                        break
                step_frac = 0.02 if trk.eta_hours > 0.2 else 0.0
                trk.lat = round(trk.lat + (target_wp[0] - trk.lat) * step_frac, 4)
                trk.lng = round(trk.lng + (target_wp[1] - trk.lng) * step_frac, 4)
                trk.eta_hours = round(max(0.2, trk.eta_hours - dt_hours), 2)
                for lid in trk.lot_ids:
                    if lid in self.lots:
                        lot = self.lots[lid]
                        lot.location.lat = trk.lat
                        lot.location.lng = trk.lng
                        lot.eta_hours = trk.eta_hours

        # 2. Step Q10 decay on every active (non-rescued / non-delivered) lot
        for lot in self.lots.values():
            if lot.status in ("RESCUED", "DELIVERED"):
                continue
            crop_cfg = self.crops_cfg[lot.crop]
            apply_decay_tick(
                lot,
                dt_hours=dt_hours,
                crop_cfg=crop_cfg,
                ts_str=self.sim_time_iso,
                record_history=(self.tick_count % 3 == 0),
            )

        self._refresh_chamber_diagnostics()
        return self.get_state_snapshot()

    def get_state_snapshot(self, farmer_id: Optional[str] = None) -> StateSnapshot:
        lots_scope = [
            l for l in self.lots.values() if self._is_owned_by_farmer(l, farmer_id)
        ]
        sorted_lots = sort_lots_fefo(lots_scope)
        visible_lot_ids = {l.lot_id for l in sorted_lots}

        if farmer_id:
            scoped_hubs = copy.deepcopy(self.hubs)
            for h in scoped_hubs:
                for ch in h.chambers:
                    ch.lot_ids = [lid for lid in ch.lot_ids if lid in visible_lot_ids]

            scoped_trucks: List[Truck] = []
            for t in self.trucks.values():
                owned_ids = [lid for lid in t.lot_ids if lid in visible_lot_ids]
                if owned_ids:
                    t_copy = t.model_copy(deep=True)
                    t_copy.lot_ids = owned_ids
                    scoped_trucks.append(t_copy)

            scoped_alerts = [a for a in self.alerts if a.lot_id in visible_lot_ids][:25]
            scoped_wa = [w for w in self.whatsapp_messages if w.lot_id in visible_lot_ids][:25]
            scoped_crisis = (
                self.active_crisis
                if (self.active_crisis and self.active_crisis.primary_lot_id in visible_lot_ids)
                else None
            )
            kpis, ledger_rows = compute_counterfactual_and_kpis(
                sorted_lots,
                scoped_trucks,
                None,
                [],
            )
        else:
            scoped_hubs = self.hubs
            scoped_trucks = list(self.trucks.values())
            scoped_alerts = self.alerts[:25]
            scoped_wa = self.whatsapp_messages[:25]
            scoped_crisis = self.active_crisis
            kpis, ledger_rows = compute_counterfactual_and_kpis(
                sorted_lots,
                scoped_trucks,
                self.latest_pooling,
                self.alert_to_action_samples,
            )

        return StateSnapshot(
            sim_time=self.sim_time_iso,
            tick_count=self.tick_count,
            virtual_mode=self.virtual_mode,
            lots=sorted_lots,
            hubs=scoped_hubs,
            markets=self.markets,
            trucks=scoped_trucks,
            kpis=kpis,
            alerts=scoped_alerts,
            secondary_buyers=self.secondary_buyers,
            whatsapp_messages=scoped_wa,
            gap_heatmap=self.gap_heatmap,
            counterfactual_ledger=ledger_rows,
            assumptions=self.assumptions,
            active_crisis=scoped_crisis,
        )

    # ------------------------------------------------------------------
    # Farmer View Helpers: Aggregators, Listings, Bookings, Trips, Activity
    # ------------------------------------------------------------------

    def _init_default_storage_settings(self) -> None:
        tier_cost = {
            t["tier_id"]: float(t.get("cost_inr_per_q_day") or 0.0)
            for t in self.tiers_cfg.get("tiers", [])
        }
        for hub in self.hubs:
            primary_tier = hub.chambers[0].storage_tier if hub.chambers else "evaporative"
            daily_rate = tier_cost.get(primary_tier, 8.5)
            for crop in ("tomato", "onion", "potato"):
                unit: str = "week" if crop == "tomato" else "month"
                mult = 7 if crop == "tomato" else 30
                self.storage_crop_settings[(hub.hub_id, crop)] = StorageCropSetting(
                    hub_id=hub.hub_id,
                    crop=crop,  # type: ignore[arg-type]
                    accepted=True,
                    price_inr_per_q=round(daily_rate * mult, 2),
                    price_unit=unit,  # type: ignore[arg-type]
                )

    def _load_persisted_farmer_actions(self) -> None:
        for rec in load_listings():
            self.listings[rec.listing_id] = rec
            try:
                num = int(rec.listing_id.split("-")[-1])
                if num > self._listing_seq:
                    self._listing_seq = num
            except ValueError:
                pass
        for bkg in load_bookings():
            self.farmer_bookings[bkg.booking_id] = bkg
            try:
                num = int(bkg.booking_id.split("-")[-1])
                if num > self._booking_seq:
                    self._booking_seq = num
            except ValueError:
                pass
        for st in load_storage_crop_settings():
            self.storage_crop_settings[(st.hub_id, st.crop)] = st

        seed_shared_trips_if_empty(self.shared_trips)
        persisted_trips = load_shared_trips()
        if persisted_trips:
            self.shared_trips = persisted_trips
            for t in self.shared_trips:
                tid = str(t.get("trip_id", ""))
                try:
                    num = int(tid.split("-")[-1])
                    if num > self._trip_seq:
                        self._trip_seq = num
                except ValueError:
                    pass

    def get_aggregators(self) -> List[AggregatorInfo]:
        return list(self.aggregators)

    def get_transporters(self) -> List[TransporterInfo]:
        return list(self.transporters)

    def create_listing(
        self,
        lot_id: str,
        aggregator_id: str,
        expected_price_inr_q: Optional[float] = None,
        farmer_id: Optional[str] = None,
    ) -> ListingRecord:
        self.assert_lot_owner(lot_id, farmer_id)
        lot = self.lots[lot_id]
        agg = next((a for a in self.aggregators if a.aggregator_id == aggregator_id), None)
        if agg is None:
            raise KeyError(f"Aggregator '{aggregator_id}' not found")
        with inv._TX_LOCK:
            dup = next(
                (
                    i
                    for i in self.listings.values()
                    if i.lot_id == lot_id and i.status in ("LISTED", "ACCEPTED", "COLLECTED", "IN_STOCK", "SOLD")
                ),
                None,
            )
            if dup is not None:
                raise ValueError(
                    f"Lot '{lot_id}' already has an active/completed listing ({dup.listing_id}, status={dup.status})."
                )
            self._listing_seq += 1
            lid = f"LST-{self._listing_seq}"
            offer_price = expected_price_inr_q
            if offer_price is None:
                offer_price = float(agg.offer_inr_per_q.get(lot.crop, lot.expected_price_inr_q or 0.0))
            farmer_profile = get_farmer(lot.farmer_id)
            farmer_phone = (farmer_profile or {}).get("phone", "")
            inv.ensure_inventory_lot(
                lot_id=lot.lot_id,
                farmer_id=lot.farmer_id,
                crop=lot.crop,
                grade=lot.grade,
                quantity_q=lot.quantity_q,
                location=lot.location.node_id,
                status=lot.status,
            )
            inv.reserve_inventory_resource(
                lot_id=lot.lot_id,
                resource_type="listing",
                resource_id=agg.aggregator_id,
                quantity_q=lot.quantity_q,
                requester_id=agg.aggregator_id,
                requester_role="aggregator",
                status="REQUESTED",
                external_ref_id=lid,
                reason=f"Listed {lot.quantity_q}q {lot.crop} to {agg.name}",
            )
            rec = ListingRecord(
                listing_id=lid,
                lot_id=lot.lot_id,
                farmer_id=lot.farmer_id,
                farmer_name=lot.farmer_name,
                farmer_phone=farmer_phone,
                village=lot.village or lot.location.node_id,
                grade=lot.grade,
                aggregator_id=agg.aggregator_id,
                aggregator_name=agg.name,
                crop=lot.crop,
                quantity_q=lot.quantity_q,
                expected_price_inr_q=round(float(offer_price), 2),
                status="LISTED",
                created_ts=datetime.now(timezone.utc).isoformat(),
            )
            self.listings[lid] = rec
            save_listing(rec)
            self.ledger.append_event(
                lot_id=lot.lot_id,
                stage="LISTED_TO_AGGREGATOR",
                details=f"Listed {lot.quantity_q}q {lot.crop} to {agg.name} at ₹{rec.expected_price_inr_q:.0f}/q",
                ts=self.sim_time_iso,
            )
            wf_store.append_event(
                entity_type="listing",
                entity_id=lid,
                event_type="LISTING_CREATED",
                actor_id=lot.farmer_id,
                actor_role="farmer",
                details=f"Listed {lot.quantity_q}q {lot.crop} to {agg.name} at ₹{rec.expected_price_inr_q:.0f}/q",
                lot_id=lot.lot_id,
            )
            return rec

    def get_listings(self, farmer_id: Optional[str] = None, aggregator_id: Optional[str] = None) -> List[ListingRecord]:
        items = list(self.listings.values())
        if farmer_id:
            items = [i for i in items if i.farmer_id == farmer_id]
        if aggregator_id:
            items = [i for i in items if i.aggregator_id == aggregator_id]
        return sorted(items, key=lambda x: x.created_ts, reverse=True)

    def accept_listing(self, listing_id: str) -> ListingRecord:
        with inv._TX_LOCK:
            rec = self.listings.get(listing_id)
            if rec is None:
                raise KeyError(f"Listing '{listing_id}' not found")
            if rec.status == "ACCEPTED":
                return rec
            if rec.status != "LISTED":
                raise ValueError(f"Cannot accept listing {listing_id} in status '{rec.status}'.")
            inv.transition_reservation(
                external_ref_id=listing_id,
                resource_type="listing",
                new_status="CONFIRMED",
                actor_id=rec.aggregator_id,
                actor_role="aggregator",
                reason=f"Accepted listing {listing_id}",
            )
            rec.status = "ACCEPTED"
            save_listing(rec)
            if rec.lot_id in self.lots:
                self.ledger.append_event(
                    lot_id=rec.lot_id,
                    stage="AGGREGATOR_ACCEPTED",
                    details=f"{rec.aggregator_name} accepted {rec.quantity_q}q {rec.crop}",
                    ts=self.sim_time_iso,
                )
            wf_store.append_event(
                entity_type="listing",
                entity_id=listing_id,
                event_type="LISTING_ACCEPTED",
                actor_id=rec.aggregator_id,
                actor_role="aggregator",
                details=f"{rec.aggregator_name} accepted {rec.quantity_q}q {rec.crop}",
                lot_id=rec.lot_id,
            )
            return rec

    def reject_listing(self, listing_id: str) -> ListingRecord:
        with inv._TX_LOCK:
            rec = self.listings.get(listing_id)
            if rec is None:
                raise KeyError(f"Listing '{listing_id}' not found")
            if rec.status == "REJECTED":
                return rec
            if rec.status not in ("LISTED", "ACCEPTED"):
                raise ValueError(f"Cannot reject listing {listing_id} in status '{rec.status}'.")
            inv.transition_reservation(
                external_ref_id=listing_id,
                resource_type="listing",
                new_status="REJECTED",
                actor_id=rec.aggregator_id,
                actor_role="aggregator",
                reason=f"Rejected listing {listing_id}",
            )
            rec.status = "REJECTED"
            save_listing(rec)
            wf_store.append_event(
                entity_type="listing",
                entity_id=listing_id,
                event_type="LISTING_REJECTED",
                actor_id=rec.aggregator_id,
                actor_role="aggregator",
                details=f"{rec.aggregator_name} rejected listing for {rec.quantity_q}q {rec.crop}",
                lot_id=rec.lot_id,
            )
            return rec

    def withdraw_listing(self, listing_id: str) -> ListingRecord:
        """The farmer takes the crop back before the group has collected it."""
        with inv._TX_LOCK:
            rec = self.listings.get(listing_id)
            if rec is None:
                raise KeyError(f"Listing '{listing_id}' not found")
            if rec.status == "WITHDRAWN":
                return rec
            if rec.status not in ("LISTED", "ACCEPTED"):
                raise ValueError("The group already has this crop.")
            hold = next(iter(inv.list_reservations(external_ref_id=listing_id, resource_type="listing")), None)
            if hold is not None and hold.status == "COMPLETED":
                raise ValueError("The group has already put this crop in a load.")
            inv.transition_reservation(
                external_ref_id=listing_id,
                resource_type="listing",
                new_status="CANCELLED" if hold is not None and hold.status != "REQUESTED" else "REJECTED",
                actor_id=rec.farmer_id,
                actor_role="farmer",
                reason=f"The farmer took back listing {listing_id}",
            )
            rec.status = "WITHDRAWN"
            save_listing(rec)
            wf_store.append_event(
                entity_type="listing",
                entity_id=listing_id,
                event_type="LISTING_WITHDRAWN",
                actor_id=rec.farmer_id,
                actor_role="farmer",
                details=f"{rec.farmer_name} took back {rec.quantity_q}q {rec.crop} from {rec.aggregator_name}",
                lot_id=rec.lot_id,
            )
            return rec

    def collect_listing(self, listing_id: str, collected_quantity_q: float) -> ListingRecord:
        with inv._TX_LOCK:
            rec = self.listings.get(listing_id)
            if rec is None:
                raise KeyError(f"Listing '{listing_id}' not found")
            if rec.status == "IN_STOCK":
                return rec
            if rec.status not in ("LISTED", "ACCEPTED"):
                raise ValueError(f"Cannot collect listing {listing_id} in status '{rec.status}'.")
            if collected_quantity_q <= 0 or collected_quantity_q > rec.quantity_q + 1e-6:
                raise ValueError(
                    f"Collected quantity ({collected_quantity_q}q) must be between 0.1q and {rec.quantity_q}q."
                )
            rec.collected_quantity_q = round(float(collected_quantity_q), 2)
            inv.transition_reservation(
                external_ref_id=listing_id,
                resource_type="listing",
                new_status="ACTIVE",
                quantity_q=rec.collected_quantity_q,
                actor_id=rec.aggregator_id,
                actor_role="aggregator",
                reason=f"Collected {rec.collected_quantity_q}q into aggregator stock",
            )
            rec.status = "IN_STOCK"
            save_listing(rec)
            if rec.lot_id in self.lots:
                self.lots[rec.lot_id].status = "COLLECTED"
                if self.lots[rec.lot_id].is_real_batch:
                    save_farmer_batch(self.lots[rec.lot_id])
                self.ledger.append_event(
                    lot_id=rec.lot_id,
                    stage="COLLECTED_BY_AGGREGATOR",
                    details=f"Collected {rec.collected_quantity_q}q {rec.crop} by {rec.aggregator_name}",
                    ts=self.sim_time_iso,
                )
            wf_store.append_event(
                entity_type="listing",
                entity_id=listing_id,
                event_type="LISTING_COLLECTED",
                actor_id=rec.aggregator_id,
                actor_role="aggregator",
                details=f"Collected {rec.collected_quantity_q}q {rec.crop} into stock",
                lot_id=rec.lot_id,
            )
            return rec

    def record_listing_sale(self, listing_id: str, sale_price_inr_q: float, buyer_name: str) -> ListingRecord:
        with inv._TX_LOCK:
            rec = self.listings.get(listing_id)
            if rec is None:
                raise KeyError(f"Listing '{listing_id}' not found")
            if rec.status == "SOLD":
                return rec
            if rec.status not in ("ACCEPTED", "IN_STOCK", "COLLECTED"):
                raise ValueError(f"Cannot record sale for listing {listing_id} in status '{rec.status}'.")
            sold_qty = rec.collected_quantity_q if rec.collected_quantity_q is not None else rec.quantity_q
            inv.transition_reservation(
                external_ref_id=listing_id,
                resource_type="listing",
                new_status="COMPLETED",
                quantity_q=sold_qty,
                actor_id=rec.aggregator_id,
                actor_role="aggregator",
                reason=f"Sold {sold_qty}q to {buyer_name.strip()} at ₹{sale_price_inr_q:.0f}/q",
            )
            rec.sale_price_inr_q = round(float(sale_price_inr_q), 2)
            rec.buyer_name = buyer_name.strip()
            rec.sold_ts = datetime.now(timezone.utc).isoformat()
            rec.status = "SOLD"
            save_listing(rec)
            if rec.lot_id in self.lots:
                self.lots[rec.lot_id].status = "SOLD"
                if self.lots[rec.lot_id].is_real_batch:
                    save_farmer_batch(self.lots[rec.lot_id])
                self.ledger.append_event(
                    lot_id=rec.lot_id,
                    stage="SOLD_BY_AGGREGATOR",
                    details=f"Sold to {rec.buyer_name} at ₹{rec.sale_price_inr_q:.0f}/q",
                    ts=self.sim_time_iso,
                )
            wf_store.append_event(
                entity_type="listing",
                entity_id=listing_id,
                event_type="LISTING_SOLD",
                actor_id=rec.aggregator_id,
                actor_role="aggregator",
                details=f"Sold {sold_qty}q {rec.crop} to {rec.buyer_name} at ₹{rec.sale_price_inr_q:.0f}/q",
                lot_id=rec.lot_id,
            )
            return rec

    def _trip_compatibility(self, crop: str, loaded_cargo: List[Dict[str, Any]]) -> tuple[str, str]:
        crops = {c["crop"] for c in loaded_cargo if float(c.get("quantity_q", 0)) > 0}
        if not crops or crops == {crop}:
            return "Compatible", "The truck carries the same crop, so nothing can spoil it."
        crops_with = crops | {crop}
        has_eth_prod = any(self.crops_cfg[c]["ethylene_producer"] for c in crops_with)
        has_eth_sens = any(self.crops_cfg[c]["ethylene_sensitive"] for c in crops_with)
        has_odor = any(self.crops_cfg[c]["strong_odor"] for c in crops_with)
        has_crush = any(self.crops_cfg[c]["crush_sensitive"] for c in crops_with)
        has_heavy = any(not self.crops_cfg[c]["crush_sensitive"] for c in crops_with)

        if has_eth_prod and has_eth_sens:
            return (
                "Not recommended",
                "Tomatoes make potatoes spoil faster. Choose another truck.",
            )
        if has_odor and len(crops_with) > 1:
            return (
                "Needs separate deck",
                "Onion smell gets into other crops, so it needs a separate part of the truck.",
            )
        if has_crush and has_heavy:
            return (
                "Needs separate deck",
                "Soft tomatoes must go on top of the heavy sacks.",
            )
        return "Compatible", "Safe to load together."

    def _roll_sample_trips(self) -> None:
        """The built-in sample trucks run every day, so there is always a next departure to book."""
        now = datetime.now(timezone.utc)
        for raw in self.shared_trips:
            if not str(raw.get("trip_id", "")).startswith(SAMPLE_TRIP_PREFIXES) or not self.trip_has_left(raw):
                continue
            try:
                leaves = datetime.fromisoformat(str(raw["departure_ts"]).replace("Z", "+00:00"))
                arrives = datetime.fromisoformat(str(raw["arrival_ts"]).replace("Z", "+00:00"))
            except (KeyError, ValueError):
                continue
            days = timedelta(days=(now - leaves).days + 1)
            raw["departure_ts"], raw["arrival_ts"] = (leaves + days).isoformat(), (arrives + days).isoformat()
            save_shared_trip(raw)

    @staticmethod
    def trip_has_left(raw: Dict[str, Any]) -> bool:
        """True once the departure time has passed. A time nobody can read never blocks a booking."""
        try:
            leaves = datetime.fromisoformat(str(raw.get("departure_ts") or "").replace("Z", "+00:00"))
        except ValueError:
            return False
        if leaves.tzinfo is None:
            leaves = leaves.replace(tzinfo=IST)
        return leaves < datetime.now(timezone.utc)

    def _trip_to_view(self, raw: Dict[str, Any], crop: Optional[str] = None) -> SharedTripView:
        free_q = round(max(0.0, float(raw["capacity_q"]) - float(raw["load_q"])), 2)
        cargo = [SharedTripCargo(**c) for c in raw.get("loaded_cargo", [])]
        if crop:
            compat, reason = self._trip_compatibility(crop, raw.get("loaded_cargo", []))
        else:
            compat, reason = "Compatible", "Space available for shared load."
        return SharedTripView(
            trip_id=raw["trip_id"],
            owner_id=raw.get("owner_id", "TRN-01"),
            truck_id=raw["truck_id"],
            driver_name=raw["driver_name"],
            driver_phone=raw["driver_phone"],
            origin_village=raw["origin_village"],
            destination_id=raw["destination_id"],
            departure_ts=raw["departure_ts"],
            arrival_ts=raw["arrival_ts"],
            capacity_q=float(raw["capacity_q"]),
            load_q=float(raw["load_q"]),
            free_q=free_q,
            price_inr_per_q=float(raw["price_inr_per_q"]),
            price_inr_per_crate=float(raw["price_inr_per_crate"]),
            trip_mode=raw.get("trip_mode", "Shared"),
            loaded_cargo=cargo,
            compatibility=compat,  # type: ignore[arg-type]
            compatibility_reason=reason,
            has_left=self.trip_has_left(raw),
        )

    def get_shared_trips(
        self,
        destination_id: Optional[str] = None,
        crop: Optional[str] = None,
        owner_id: Optional[str] = None,
        upcoming_only: bool = False,
    ) -> List[SharedTripView]:
        self._roll_sample_trips()
        views: List[SharedTripView] = []
        for raw in self.shared_trips:
            if destination_id and raw["destination_id"] != destination_id:
                continue
            if upcoming_only and self.trip_has_left(raw):
                continue
            if owner_id and raw.get("owner_id") != owner_id:
                continue
            views.append(self._trip_to_view(raw, crop=crop))
        return views

    def create_shared_trip(self, req: SharedTripCreateRequest) -> SharedTripView:
        self._trip_seq += 1
        tid = f"TRIP-{self._trip_seq}"
        load_q = round(sum(c.quantity_q for c in req.loaded_cargo), 2)
        if load_q > float(req.capacity_q) + 1e-6:
            raise ValueError(f"Initial cargo load ({load_q}q) exceeds trip capacity ({req.capacity_q}q).")
        raw = {
            "trip_id": tid,
            "owner_id": req.owner_id,
            "truck_id": f"TRK-{self._trip_seq}",
            "driver_name": req.driver_name,
            "driver_phone": req.driver_phone,
            "origin_village": req.origin_village,
            "destination_id": req.destination_id,
            "departure_ts": req.departure_ts,
            "arrival_ts": req.arrival_ts,
            "capacity_q": float(req.capacity_q),
            "load_q": load_q,
            "price_inr_per_q": float(req.price_inr_per_q),
            "price_inr_per_crate": float(req.price_inr_per_crate),
            "trip_mode": req.trip_mode,
            "loaded_cargo": [{"crop": c.crop, "quantity_q": c.quantity_q} for c in req.loaded_cargo],
        }
        self.shared_trips.insert(0, raw)
        save_shared_trip(raw)
        wf_store.append_event(
            entity_type="shared_trip",
            entity_id=tid,
            event_type="SHARED_TRIP_CREATED",
            actor_id=req.owner_id,
            actor_role="transport",
            details=f"Shared trip {tid} scheduled: {req.origin_village} -> {req.destination_id} ({req.capacity_q}q cap)",
        )
        return self._trip_to_view(raw)

    def update_shared_trip(self, trip_id: str, req: SharedTripUpdateRequest) -> SharedTripView:
        raw = next((t for t in self.shared_trips if t["trip_id"] == trip_id), None)
        if raw is None:
            raise KeyError(f"Trip '{trip_id}' not found")
        if req.capacity_q is not None and req.capacity_q < float(raw.get("load_q", 0.0)) - 1e-6:
            raise ValueError(f"Capacity cannot be less than the {raw['load_q']}q already booked.")
        for field in (
            "origin_village",
            "destination_id",
            "departure_ts",
            "arrival_ts",
            "capacity_q",
            "price_inr_per_q",
            "price_inr_per_crate",
            "trip_mode",
            "driver_name",
            "driver_phone",
        ):
            val = getattr(req, field)
            if val is not None:
                raw[field] = val
        save_shared_trip(raw)
        wf_store.append_event(
            entity_type="shared_trip",
            entity_id=trip_id,
            event_type="SHARED_TRIP_UPDATED",
            actor_id=str(raw.get("owner_id") or "TRN-01"),
            actor_role="transport",
            details=f"Updated shared trip {trip_id} ({raw['origin_village']} -> {raw['destination_id']})",
        )
        return self._trip_to_view(raw)

    def get_hub_settings(self, hub_id: str) -> List[StorageCropSetting]:
        if not any(h.hub_id == hub_id for h in self.hubs):
            raise KeyError(f"Hub '{hub_id}' not found")
        return [
            self.storage_crop_settings[(hub_id, crop)]
            for crop in ("tomato", "onion", "potato")
            if (hub_id, crop) in self.storage_crop_settings
        ]

    def update_hub_settings(self, hub_id: str, settings: List[StorageCropSetting]) -> List[StorageCropSetting]:
        if not any(h.hub_id == hub_id for h in self.hubs):
            raise KeyError(f"Hub '{hub_id}' not found")
        updated: List[StorageCropSetting] = []
        for s in settings:
            existing = self.storage_crop_settings.get((hub_id, s.crop))
            eff_unit = s.price_unit or (existing.price_unit if existing else ("week" if s.crop == "tomato" else "month"))
            rec = StorageCropSetting(
                hub_id=hub_id,
                crop=s.crop,
                accepted=s.accepted,
                price_inr_per_q=round(float(s.price_inr_per_q), 2),
                price_unit=eff_unit,
            )
            self.storage_crop_settings[(hub_id, s.crop)] = rec
            updated.append(rec)
        save_storage_crop_settings(updated)
        return self.get_hub_settings(hub_id)

    def get_hub_bookings(self, hub_id: str) -> List[FarmerBookingRecord]:
        hub = next((h for h in self.hubs if h.hub_id == hub_id), None)
        if hub is None:
            raise KeyError(f"Hub '{hub_id}' not found")
        chamber_ids = {c.chamber_id for c in hub.chambers}
        items = [
            b
            for b in self.farmer_bookings.values()
            if b.type == "storage" and (b.hub_id == hub_id or b.provider_id in chamber_ids)
        ]
        return sorted(items, key=lambda x: x.created_ts, reverse=True)

    def get_transport_bookings_for_owner(self, owner_id: str) -> List[FarmerBookingRecord]:
        trip_ids = {t["trip_id"] for t in self.shared_trips if t.get("owner_id") == owner_id}
        items = [
            b
            for b in self.farmer_bookings.values()
            if b.type == "transport" and (b.provider_id in trip_ids or b.provider_id == owner_id)
        ]
        return sorted(items, key=lambda x: x.created_ts, reverse=True)

    def check_crop_chamber_compatibility_issue(
        self, crop: str, chamber: StorageChamber, check_co_storage: bool = True
    ) -> Optional[str]:
        """Verify biological safety of placing `crop` into `chamber` (temperature, RH, ethylene, odor, pending bookings)."""
        crop_cfg = self.crops_cfg.get(crop, {})
        if crop == "tomato" and chamber.temp_c < 10.0:
            return f"Chilling injury risk for stored Tomatoes ({chamber.temp_c}°C < 10°C)."
        if crop == "potato" and chamber.temp_c < 4.0:
            return f"Chilling injury risk for stored Potatoes ({chamber.temp_c}°C < 4°C induces cold sweetening)."
        if crop == "onion" and chamber.rh_pct > 75.0:
            return f"High humidity risk for stored Onions ({chamber.rh_pct}% RH > 75% causes neck rot & sprouting)."
        if not check_co_storage:
            return None
        crops_present = {self.lots[lid].crop for lid in chamber.lot_ids if lid in self.lots}
        for bkg in wf_store.list_storage_bookings():
            if bkg.chamber_id == chamber.chamber_id and bkg.status in ("REQUESTED", "APPROVED", "RECEIVED_IN_STORAGE", "RELEASE_REQUESTED"):
                crops_present.add(bkg.crop)
        for existing_c in crops_present:
            if existing_c == crop:
                continue
            ex_cfg = self.crops_cfg.get(existing_c, {})
            if (crop_cfg.get("ethylene_producer") and ex_cfg.get("ethylene_sensitive")) or (
                crop_cfg.get("ethylene_sensitive") and ex_cfg.get("ethylene_producer")
            ):
                return "Ethylene conflict: Tomato (ethylene producer) co-stored with Potato (ethylene sensitive — induces sprouting)."
            if crop_cfg.get("strong_odor") or ex_cfg.get("strong_odor"):
                return "Odor contamination risk: Onion (strong odor) sharing airspace with other crops."
        return None

    @staticmethod
    def compute_storage_billing(
        unit_price: float,
        price_unit: str,
        quantity_q: float,
        duration_days: int,
    ) -> tuple[float, float]:
        """
        Authoritative storage pricing rule:
        Prorate the facility's quoted period rate (`week` = 7 days, `month` = 30 days)
        to a per-quintal daily equivalent rounded to 4 decimals, then multiply by
        `duration_days` and `quantity_q` rounded to 2 decimal INR.
        """
        unit_days = 7 if price_unit == "week" else 30
        daily_rate = round(float(unit_price) / unit_days, 4)
        total = round(daily_rate * int(duration_days) * float(quantity_q), 2)
        return daily_rate, total

    def get_storage_options(
        self,
        crop: str,
        quantity_q: float,
        duration_days: int = 7,
        lot_id: Optional[str] = None,
    ) -> List[StorageOptionView]:
        tier_cost = {
            t["tier_id"]: float(t.get("cost_inr_per_q_day") or 0.0)
            for t in self.tiers_cfg.get("tiers", [])
        }
        is_tomato = crop == "tomato"
        mult = 7 if is_tomato else 30
        default_unit: str = "week" if is_tomato else "month"
        eff_days = max(1, min(180, int(duration_days)))

        farm_lat, farm_lng = 20.1670, 73.9810
        if lot_id and lot_id in self.lots:
            lot_obj = self.lots[lot_id]
            if lot_obj.location and (abs(lot_obj.location.lat) > 0.1 and abs(lot_obj.location.lng) > 0.1):
                farm_lat = float(lot_obj.location.lat)
                farm_lng = float(lot_obj.location.lng)

        options: List[tuple[StorageOptionView, bool, bool]] = []
        for hub in self.hubs:
            setting = self.storage_crop_settings.get((hub.hub_id, crop))
            if setting is not None and not setting.accepted:
                continue
            dist_km = round(max(1.5, haversine_km(farm_lat, farm_lng, hub.lat, hub.lng) * 1.2), 1)
            for ch in hub.chambers:
                cap_sum = inv.get_chamber_capacity_summary(ch.chamber_id, ch.capacity_q, ch.occupied_q)
                free_q = cap_sum["available_q"]
                daily_tier_rate = tier_cost.get(ch.storage_tier, 8.5)
                unit_price = setting.price_inr_per_q if setting is not None else round(daily_tier_rate * mult, 2)
                eff_unit = setting.price_unit if setting is not None else default_unit
                daily_rate, total_batch_price = self.compute_storage_billing(
                    unit_price=unit_price,
                    price_unit=eff_unit,
                    quantity_q=quantity_q,
                    duration_days=eff_days,
                )
                fits = free_q >= quantity_q
                compat_issue = self.check_crop_chamber_compatibility_issue(crop, ch)
                compat_ok = compat_issue is None
                fit_score = round(
                    (100.0 if fits else 20.0)
                    + (40.0 if compat_ok else -80.0)
                    - dist_km * 0.8
                    - daily_rate * 0.5,
                    2,
                )
                if not compat_ok:
                    reason = str(compat_issue)
                elif not fits:
                    reason = f"Insufficient space ({free_q}q free < {quantity_q}q needed) · {ch.temp_c}°C, {dist_km} km away"
                else:
                    reason = f"Crop-safe {ch.temp_c}°C · {free_q}q free · {dist_km} km away"
                view = StorageOptionView(
                    hub_id=hub.hub_id,
                    hub_name=hub.name,
                    block=hub.block,
                    chamber_id=ch.chamber_id,
                    chamber_name=ch.name,
                    storage_tier=ch.storage_tier,
                    distance_km=dist_km,
                    free_q=free_q,
                    capacity_q=ch.capacity_q,
                    temp_c=ch.temp_c,
                    rh_pct=ch.rh_pct,
                    price=unit_price,
                    price_unit=eff_unit,  # type: ignore[arg-type]
                    daily_rate_inr_q=round(daily_rate, 2),
                    duration_days=eff_days,
                    total_batch_price=total_batch_price,
                    fit_score=fit_score,
                    recommended=False,
                    compatible=compat_ok,
                    incompatibility_reason=str(compat_issue) if compat_issue else None,
                    reason=reason,
                )
                options.append((view, compat_ok, fits))

        options.sort(key=lambda pair: (-pair[0].fit_score, pair[0].distance_km))
        if not options:
            return []

        min_dist_all = min(v.distance_km for v, _, _ in options)
        eligible_pairs = [(v, ok, fits) for v, ok, fits in options if ok and fits]
        min_dist_compat = min((v.distance_km for v, _, _ in eligible_pairs), default=None)

        recommended_marked = False
        for view, compat_ok, fits in options:
            is_nearest_all = abs(view.distance_km - min_dist_all) < 0.05
            is_nearest_comp = bool(
                compat_ok and fits and min_dist_compat is not None and abs(view.distance_km - min_dist_compat) < 0.05
            )
            view.is_nearest_facility = is_nearest_all
            view.is_nearest_compatible = is_nearest_comp

            if not recommended_marked and compat_ok and fits:
                view.recommended = True
                recommended_marked = True
                if is_nearest_all:
                    view.recommendation_tag = "BEST_NEAREST"
                    view.recommendation_reason = (
                        f"Best match & nearest facility ({view.distance_km} km away, {view.free_q}q free, "
                        f"crop-safe at {view.temp_c}°C, ₹{view.daily_rate_inr_q}/q/day)."
                    )
                else:
                    closer_ineligible = [
                        f"{v.hub_name} ({v.distance_km} km: {v.reason})"
                        for v, ok2, fits2 in options
                        if v.distance_km + 0.05 < view.distance_km and (not ok2 or not fits2)
                    ]
                    view.recommendation_tag = "BEST_OVERALL"
                    if closer_ineligible:
                        view.recommendation_reason = (
                            f"Best compatible & available facility ({view.distance_km} km away, {view.free_q}q free) — "
                            f"closer hub(s) cannot safely take this batch ({closer_ineligible[0]})."
                        )
                    else:
                        view.recommendation_reason = (
                            f"Best overall score combining safety, {view.free_q}q free capacity, {view.distance_km} km distance, "
                            f"and ₹{view.daily_rate_inr_q}/q/day tariff."
                        )
            elif is_nearest_comp and not view.recommended:
                view.recommendation_tag = "NEAREST_COMPATIBLE"
                view.recommendation_reason = (
                    f"Nearest crop-safe facility with sufficient space ({view.distance_km} km away, {view.free_q}q free)."
                )
            elif is_nearest_all and (not compat_ok or not fits):
                view.recommendation_tag = "NEAREST_INELIGIBLE"
                view.recommendation_reason = f"Closest facility ({view.distance_km} km), but ineligible: {view.reason}"

        return [view for view, _, _ in options]

    def release_storage_slot(self, lot_id: str, chamber_id: str, quantity_q: float = 0.0) -> StorageChamber:
        chamber = self._find_chamber(chamber_id)
        if chamber is None:
            raise KeyError(f"Chamber '{chamber_id}' not found")
        if lot_id in chamber.lot_ids:
            chamber.lot_ids.remove(lot_id)
        lot = self.lots.get(lot_id)
        if lot is not None:
            lot.chamber_id = None
            lot.status = "READY_FOR_DISPATCH"
            self.ledger.append_event(
                lot_id=lot.lot_id,
                stage="RELEASED_FROM_STORAGE",
                details=f"Released from {chamber.name}",
                ts=self.sim_time_iso,
            )
            if lot.is_real_batch:
                save_farmer_batch(lot)
        else:
            chamber.occupied_q = round(max(0.0, chamber.occupied_q - quantity_q), 2)
        self._refresh_chamber_diagnostics()
        return chamber

    def _resolve_booking_target(
        self,
        lot_id: Optional[str],
        listing_id: Optional[str],
        requester_type: str,
        requester_id: Optional[str],
        farmer_id: Optional[str],
    ) -> tuple[str, str, str, str, str, str, float]:
        if requester_type == "aggregator":
            lst = self.listings.get(listing_id or "") or (
                self.listings.get(lot_id or "") if lot_id else None
            )
            if lst is not None:
                agg = next((a for a in self.aggregators if a.aggregator_id == lst.aggregator_id), None)
                qty = lst.collected_quantity_q or lst.quantity_q
                return (
                    lst.lot_id,
                    lst.farmer_id,
                    lst.aggregator_id,
                    agg.name if agg else lst.aggregator_name,
                    agg.phone if agg else "",
                    agg.village if agg else lst.village,
                    lst.crop,
                    qty,
                )
        if not lot_id:
            raise ValueError("lot_id or listing_id is required")
        if requester_type == "farmer":
            self.assert_lot_owner(lot_id, farmer_id)
        lot = self.lots[lot_id]
        fp = get_farmer(lot.farmer_id)
        return (
            lot.lot_id,
            lot.farmer_id,
            requester_id or lot.farmer_id,
            lot.farmer_name,
            (fp or {}).get("phone", ""),
            lot.village or lot.location.node_id,
            lot.crop,
            lot.quantity_q,
        )

    def create_storage_booking_request(
        self,
        lot_id: Optional[str],
        chamber_id: str,
        duration_days: int = 7,
        farmer_id: Optional[str] = None,
        requester_type: str = "farmer",
        requester_id: Optional[str] = None,
        listing_id: Optional[str] = None,
    ) -> FarmerBookingRecord:
        with inv._TX_LOCK:
            (
                res_lot_id,
                res_farmer_id,
                res_req_id,
                res_req_name,
                res_req_phone,
                res_pickup,
                res_crop,
                res_qty,
            ) = self._resolve_booking_target(lot_id, listing_id, requester_type, requester_id, farmer_id)

            ch = self._find_chamber(chamber_id)
            if ch is None:
                raise KeyError(f"Chamber '{chamber_id}' not found")
            hub = next((h for h in self.hubs if any(c.chamber_id == chamber_id for c in h.chambers)), None)
            if hub is not None:
                setting = self.storage_crop_settings.get((hub.hub_id, res_crop))
                if setting is not None and not setting.accepted:
                    raise ValueError(f"{hub.name} is currently not accepting {res_crop}.")
            compat_issue = self.check_crop_chamber_compatibility_issue(res_crop, ch)
            if compat_issue:
                raise ValueError(compat_issue)

            reserved_q = inv.get_chamber_reserved_qty(ch.chamber_id)
            free_q = ch.capacity_q - ch.occupied_q - reserved_q
            if free_q < res_qty - 1e-6:
                raise ValueError(f"Not enough free space in {ch.name}: {max(0.0, free_q):.1f}q free < {res_qty}q needed")

            self._booking_seq += 1
            bid = f"FBK-{self._booking_seq}"
            if res_lot_id in self.lots:
                lot_obj = self.lots[res_lot_id]
                inv.ensure_inventory_lot(
                    lot_id=lot_obj.lot_id,
                    farmer_id=lot_obj.farmer_id,
                    crop=lot_obj.crop,
                    grade=lot_obj.grade,
                    quantity_q=lot_obj.quantity_q,
                    location=lot_obj.location.node_id,
                    status=lot_obj.status,
                )
            inv.reserve_inventory_resource(
                lot_id=res_lot_id,
                resource_type="storage_chamber",
                resource_id=ch.chamber_id,
                quantity_q=res_qty,
                requester_id=res_req_id,
                requester_role=requester_type,
                status="REQUESTED",
                external_ref_id=bid,
                resource_capacity_q=ch.capacity_q,
                resource_occupied_q=ch.occupied_q,
                reason=f"Requested {res_qty}q in {ch.name} for {duration_days} days",
            )
            rec = FarmerBookingRecord(
                booking_id=bid,
                type="storage",
                lot_id=res_lot_id,
                farmer_id=res_farmer_id,
                requester_type=requester_type,  # type: ignore[arg-type]
                requester_id=res_req_id,
                requester_name=res_req_name,
                requester_phone=res_req_phone,
                pickup_location=res_pickup,
                hub_id=hub.hub_id if hub else "",
                provider_id=ch.chamber_id,
                provider_name=ch.name,
                crop=res_crop,  # type: ignore[arg-type]
                quantity_q=res_qty,
                duration_days=duration_days,
                status="REQUESTED",
                created_ts=datetime.now(timezone.utc).isoformat(),
            )
            # Note: REQUESTED reserves ch.reserved_q atomically without changing ch.occupied_q until STORED
            self.farmer_bookings[bid] = rec
            save_booking(rec)
            self._refresh_chamber_diagnostics()
            if res_lot_id in self.lots:
                self.ledger.append_event(
                    lot_id=res_lot_id,
                    stage="STORAGE_BOOKING_REQUESTED",
                    details=f"Requested {res_qty}q in {ch.name} for {duration_days} days",
                    ts=self.sim_time_iso,
                )
            wf_store.append_event(
                entity_type="storage_booking",
                entity_id=bid,
                event_type="STORAGE_BOOKING_REQUESTED",
                actor_id=res_req_id,
                actor_role=requester_type,
                details=f"Requested {res_qty}q storage in {ch.name} ({duration_days}d)",
                lot_id=res_lot_id,
            )
            return rec

    def create_transport_booking(
        self,
        lot_id: Optional[str],
        trip_id: str,
        farmer_id: Optional[str] = None,
        requester_type: str = "farmer",
        requester_id: Optional[str] = None,
        listing_id: Optional[str] = None,
    ) -> FarmerBookingRecord:
        with inv._TX_LOCK:
            (
                res_lot_id,
                res_farmer_id,
                res_req_id,
                res_req_name,
                res_req_phone,
                res_pickup,
                res_crop,
                res_qty,
            ) = self._resolve_booking_target(lot_id, listing_id, requester_type, requester_id, farmer_id)

            self._roll_sample_trips()
            trip = next((t for t in self.shared_trips if t["trip_id"] == trip_id), None)
            if trip is None:
                raise KeyError(f"Trip '{trip_id}' not found")
            if self.trip_has_left(trip):
                raise ValueError("This truck has already left. Please choose another truck.")
            active_trip_res_q = sum(
                r.quantity_q
                for r in inv.list_reservations(
                    resource_type="transport_trip", resource_id=trip_id, active_only=True
                )
            )
            base_load_q = max(0.0, float(trip["load_q"]) - active_trip_res_q)
            free_q = float(trip["capacity_q"]) - float(trip["load_q"])
            if free_q < res_qty - 1e-6:
                raise ValueError(f"Not enough space on {trip_id}: {max(0.0, free_q):.1f}q free < {res_qty:.1f}q needed")

            self._booking_seq += 1
            bid = f"FBK-{self._booking_seq}"
            if res_lot_id in self.lots:
                lot_obj = self.lots[res_lot_id]
                inv.ensure_inventory_lot(
                    lot_id=lot_obj.lot_id,
                    farmer_id=lot_obj.farmer_id,
                    crop=lot_obj.crop,
                    grade=lot_obj.grade,
                    quantity_q=lot_obj.quantity_q,
                    location=lot_obj.location.node_id,
                    status=lot_obj.status,
                )
            inv.reserve_inventory_resource(
                lot_id=res_lot_id,
                resource_type="transport_trip",
                resource_id=trip_id,
                quantity_q=res_qty,
                requester_id=res_req_id,
                requester_role=requester_type,
                status="REQUESTED",
                external_ref_id=bid,
                resource_capacity_q=float(trip["capacity_q"]),
                resource_occupied_q=base_load_q,
                reason=f"Booked {res_qty}q on shared trip {trip_id}",
            )

            # Space on a trip is held at REQUESTED
            trip["load_q"] = round(float(trip["load_q"]) + res_qty, 2)
            trip.setdefault("loaded_cargo", []).append({"crop": res_crop, "quantity_q": res_qty})
            save_shared_trip(trip)

            rec = FarmerBookingRecord(
                booking_id=bid,
                type="transport",
                lot_id=res_lot_id,
                farmer_id=res_farmer_id,
                requester_type=requester_type,  # type: ignore[arg-type]
                requester_id=res_req_id,
                requester_name=res_req_name,
                requester_phone=res_req_phone,
                pickup_location=res_pickup,
                hub_id="",
                provider_id=trip_id,
                provider_name=f"{trip['origin_village']} → {trip['destination_id']}",
                crop=res_crop,  # type: ignore[arg-type]
                quantity_q=res_qty,
                duration_days=None,
                status="REQUESTED",
                created_ts=datetime.now(timezone.utc).isoformat(),
            )
            self.farmer_bookings[bid] = rec
            save_booking(rec)
            if res_lot_id in self.lots:
                lot = self.lots[res_lot_id]
                trip_price_q = float(trip.get("price_inr_per_q", 200.0))
                if lot.expected_price_inr_q and lot.expected_price_inr_q > 0:
                    lot.shelfzero_net_inr = round(
                        max(0.0, (lot.expected_price_inr_q - trip_price_q) * lot.quantity_q), 2
                    )
                elif lot.shelfzero_net_inr > 0:
                    lot.shelfzero_net_inr = round(
                        max(0.0, lot.shelfzero_net_inr + (200.0 - trip_price_q) * lot.quantity_q), 2
                    )
                if lot.is_real_batch:
                    save_farmer_batch(lot)
                self.ledger.append_event(
                    lot_id=res_lot_id,
                    stage="SHARED_TRUCK_REQUESTED",
                    details=f"Requested {res_qty}q on shared truck {trip_id} ({trip['driver_name']})",
                    ts=self.sim_time_iso,
                )
            wf_store.append_event(
                entity_type="transport_booking",
                entity_id=bid,
                event_type="SHARED_TRUCK_REQUESTED",
                actor_id=res_req_id,
                actor_role=requester_type,
                details=f"Requested {res_qty}q on {trip_id} ({trip['origin_village']} -> {trip['destination_id']})",
                lot_id=res_lot_id,
            )
            return rec

    def _restore_trip_space(self, trip_id: str, crop: str, quantity_q: float) -> None:
        trip = next((t for t in self.shared_trips if t["trip_id"] == trip_id), None)
        if trip is None:
            return
        trip["load_q"] = round(max(0.0, float(trip["load_q"]) - quantity_q), 2)
        cargo = trip.get("loaded_cargo", [])
        for idx in range(len(cargo) - 1, -1, -1):
            if cargo[idx].get("crop") == crop and abs(float(cargo[idx].get("quantity_q", 0)) - quantity_q) < 0.01:
                cargo.pop(idx)
                break
        save_shared_trip(trip)

    def update_booking_status(
        self,
        booking_id: str,
        status: str,
        farmer_id: Optional[str] = None,
    ) -> FarmerBookingRecord:
        with inv._TX_LOCK:
            rec = self.farmer_bookings.get(booking_id)
            if rec is None:
                raise KeyError(f"Booking '{booking_id}' not found")
            if farmer_id is not None:
                self.assert_lot_owner(rec.lot_id, farmer_id)
            valid_storage = {"REQUESTED", "STORED", "TAKEN_OUT", "REJECTED"}
            valid_transport = {"REQUESTED", "BOOKED", "IN_TRANSIT", "DELIVERED", "REJECTED"}
            allowed = valid_storage if rec.type == "storage" else valid_transport
            if status not in allowed:
                raise ValueError(f"Invalid status '{status}' for {rec.type} booking.")

            prev_status = rec.status
            if prev_status == status:
                return rec
            if prev_status in ("REJECTED", "TAKEN_OUT", "DELIVERED") and status != prev_status:
                raise ValueError(f"Booking '{booking_id}' is already finalized in status '{prev_status}'.")
            next_steps = {
                "storage": {"REQUESTED": {"STORED", "REJECTED"}, "STORED": {"TAKEN_OUT"}},
                "transport": {
                    "REQUESTED": {"BOOKED", "IN_TRANSIT", "REJECTED"},
                    "BOOKED": {"IN_TRANSIT", "REJECTED"},
                    "IN_TRANSIT": {"DELIVERED"},
                },
            }[rec.type]
            if status not in next_steps.get(prev_status, set()):
                raise ValueError(f"Cannot move booking '{booking_id}' from {prev_status} to {status}.")

            if rec.type == "storage":
                if status == "STORED":
                    ch = self._find_chamber(rec.provider_id)
                    if ch is None:
                        raise ValueError(f"Chamber '{rec.provider_id}' not found")
                    compat_issue = self.check_crop_chamber_compatibility_issue(rec.crop, ch)
                    if compat_issue:
                        raise ValueError(compat_issue)
                    inv.transition_reservation(
                        external_ref_id=booking_id,
                        resource_type="storage_chamber",
                        new_status="ACTIVE",
                        actor_id=rec.hub_id or rec.provider_id,
                        actor_role="storage",
                        reason=f"Checked in {rec.quantity_q}q into {rec.provider_id}",
                    )
                    if rec.lot_id in self.lots:
                        self.book_storage_slot(
                            rec.lot_id,
                            rec.provider_id,
                            enforce_compatibility=True,
                            qty_q=rec.quantity_q,
                        )
                    else:
                        res_q = inv.get_chamber_reserved_qty(ch.chamber_id)
                        free_q = ch.capacity_q - ch.occupied_q - res_q
                        if free_q < rec.quantity_q - 1e-6:
                            raise ValueError(f"Insufficient capacity in {ch.chamber_id}: {max(0.0, free_q):.1f}q free")
                        ch.occupied_q = round(min(ch.capacity_q, ch.occupied_q + rec.quantity_q), 2)
                elif status == "TAKEN_OUT":
                    inv.transition_reservation(
                        external_ref_id=booking_id,
                        resource_type="storage_chamber",
                        new_status="COMPLETED",
                        actor_id=rec.hub_id or rec.provider_id,
                        actor_role="storage",
                        reason=f"Checked out {rec.quantity_q}q from {rec.provider_id}",
                    )
                    self.release_storage_slot(rec.lot_id, rec.provider_id, rec.quantity_q)
                elif status == "REJECTED":
                    inv.transition_reservation(
                        external_ref_id=booking_id,
                        resource_type="storage_chamber",
                        new_status="REJECTED",
                        actor_id=rec.hub_id or rec.provider_id,
                        actor_role="storage",
                        reason=f"Storage booking {booking_id} rejected/cancelled",
                    )
                self._refresh_chamber_diagnostics()
            else:
                if status == "BOOKED":
                    inv.transition_reservation(
                        external_ref_id=booking_id,
                        resource_type="transport_trip",
                        new_status="CONFIRMED",
                        actor_id=rec.provider_id,
                        actor_role="transport",
                        reason=f"Shared trip {rec.provider_id} confirmed booking {booking_id}",
                    )
                elif status == "REJECTED":
                    if prev_status != "REJECTED":
                        inv.transition_reservation(
                            external_ref_id=booking_id,
                            resource_type="transport_trip",
                            new_status="CANCELLED" if prev_status == "BOOKED" else "REJECTED",
                            actor_id=rec.provider_id,
                            actor_role="transport",
                            reason=f"Transport booking {booking_id} rejected/cancelled",
                        )
                        self._restore_trip_space(rec.provider_id, rec.crop, rec.quantity_q)
                elif status == "IN_TRANSIT":
                    inv.transition_reservation(
                        external_ref_id=booking_id,
                        resource_type="transport_trip",
                        new_status="ACTIVE",
                        actor_id=rec.provider_id,
                        actor_role="transport",
                        reason=f"In transit on {rec.provider_id}",
                    )
                    inv.record_dispatch_and_delivery(
                        lot_id=rec.lot_id,
                        phase="DISPATCHED",
                        qty_q=rec.quantity_q,
                        actor_id=rec.provider_id,
                        actor_role="transport",
                        location=rec.provider_id,
                    )
                elif status == "DELIVERED":
                    inv.transition_reservation(
                        external_ref_id=booking_id,
                        resource_type="transport_trip",
                        new_status="COMPLETED",
                        actor_id=rec.provider_id,
                        actor_role="transport",
                        reason=f"Delivered by {rec.provider_id}",
                    )
                    inv.record_dispatch_and_delivery(
                        lot_id=rec.lot_id,
                        phase="DELIVERED",
                        qty_q=rec.quantity_q,
                        actor_id=rec.provider_id,
                        actor_role="transport",
                        location=rec.provider_name or rec.provider_id,
                        received_qty_q=rec.quantity_q,
                    )
                    self._restore_trip_space(rec.provider_id, rec.crop, rec.quantity_q)

                if status in ("IN_TRANSIT", "DELIVERED") and rec.lot_id in self.lots:
                    lot = self.lots[rec.lot_id]
                    lot.status = status
                    self.ledger.append_event(
                        lot_id=lot.lot_id,
                        stage=status,
                        details=f"Shared truck {rec.provider_id} marked {status.lower().replace('_', ' ')}",
                        ts=self.sim_time_iso,
                    )
                    if lot.is_real_batch:
                        save_farmer_batch(lot)

            rec.status = status  # type: ignore[assignment]
            wf_store.append_event(
                entity_type="storage_booking" if rec.type == "storage" else "transport_booking",
                entity_id=booking_id,
                event_type=f"{rec.type.upper()}_{status}",
                actor_id=rec.hub_id or rec.provider_id,
                actor_role="storage" if rec.type == "storage" else "transport",
                details=f"{rec.type.capitalize()} booking {booking_id} updated to {status} ({rec.quantity_q}q {rec.crop})",
                lot_id=rec.lot_id,
            )
            save_booking(rec)
            return rec

    def get_farmer_activity(self, farmer_id: Optional[str] = None) -> List[FarmerActivityItem]:
        items: List[FarmerActivityItem] = []
        for lot in self.lots.values():
            if farmer_id and lot.farmer_id != farmer_id:
                continue
            if not lot.is_real_batch and farmer_id is None:
                continue
            label = f"{lot.quantity_q}q {lot.crop}"
            if lot.recommended_action:
                label = f"{label} → {lot.recommended_action.target_market}"
            items.append(
                FarmerActivityItem(
                    kind="plan",
                    lot_id=lot.lot_id,
                    label=label,
                    status=lot.status,
                    updated_ts=lot.harvest_ts,
                )
            )
        for lst in self.get_listings(farmer_id=farmer_id):
            display_status = "COLLECTED" if lst.status == "IN_STOCK" else lst.status
            items.append(
                FarmerActivityItem(
                    kind="listing",
                    lot_id=lst.lot_id,
                    label=f"{lst.quantity_q}q {lst.crop} · {lst.aggregator_name} (₹{lst.expected_price_inr_q:.0f}/q)",
                    status=display_status,
                    updated_ts=lst.created_ts,
                )
            )
        for bkg in self.farmer_bookings.values():
            if farmer_id and bkg.farmer_id != farmer_id:
                continue
            items.append(
                FarmerActivityItem(
                    kind=bkg.type,  # type: ignore[arg-type]
                    lot_id=bkg.lot_id,
                    label=f"{bkg.quantity_q}q {bkg.crop} · {bkg.provider_name or bkg.provider_id}",
                    status=bkg.status,
                    updated_ts=bkg.created_ts,
                    ref_id=bkg.booking_id,
                )
            )
        for col in wf_store.list_collection_requests(farmer_id=farmer_id):
            items.append(
                FarmerActivityItem(
                    kind="collection",
                    lot_id=col.lot_id,
                    label=f"Collection {col.accepted_qty_q or col.requested_qty_q}q {col.crop} · {col.aggregator_id}",
                    status=col.status,
                    updated_ts=col.updated_at,
                )
            )
        for sb in wf_store.list_storage_bookings(farmer_id=farmer_id):
            items.append(
                FarmerActivityItem(
                    kind="storage",
                    lot_id=sb.lot_id,
                    label=f"{sb.requested_qty_q}q {sb.crop} · {sb.chamber_id} ({sb.duration_days}d)",
                    status=sb.status,
                    updated_ts=sb.updated_at,
                )
            )
        for stl in wf_store.list_settlements(farmer_id=farmer_id):
            for sh in stl.farmer_shares:
                if farmer_id and sh.farmer_id != farmer_id:
                    continue
                items.append(
                    FarmerActivityItem(
                        kind="settlement",
                        lot_id=sh.lot_id,
                        label=f"Settlement ₹{sh.net_due_inr:,.0f} net · {stl.buyer_name} ({sh.qty_q}q)",
                        status=stl.status,
                        updated_ts=stl.updated_at,
                    )
                )
        items.sort(key=lambda x: x.updated_ts, reverse=True)
        return items

from __future__ import annotations

import copy
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from engines.decay_engine import (
    apply_decay_tick,
    compute_acceleration_factor,
    compute_effective_rsl,
    evaluate_risk_status,
)
from engines.decision_engine import build_availability_forecast, evaluate_lot_decisions
from engines.pooling_planner import plan_pooled_dispatch
from engines.rescue_cascade import (
    TIER_TO_STAGE,
    build_multilingual_whatsapp_alert,
    compute_rescue_cascade_options,
)
from engines.storage_advisor import check_chamber_compatibility, sort_lots_fefo
from engines.traceability import TraceabilityLedger, compute_counterfactual_and_kpis
from models import (
    AlertEvent,
    AssumptionsInfo,
    CrisisType,
    DecisionReport,
    DispatchComparison,
    ForecastResponse,
    GapHeatmapBlock,
    Location,
    Lot,
    LotCreateRequest,
    MarketNode,
    PassportResponse,
    RescueApproveResponse,
    RescueCascadeResult,
    SecondaryBuyer,
    StateSnapshot,
    StorageChamber,
    StorageHub,
    Truck,
    WhatsAppMessage,
)


CONFIG_DIR = Path(__file__).resolve().parent / "config"


def _load_json(filename: str) -> Dict[str, Any]:
    with open(CONFIG_DIR / filename, "r", encoding="utf-8") as f:
        return json.load(f)


class ShelfZeroStateManager:
    """
    Deterministic, offline-safe in-memory state store for the entire ShelfZero corridor.
    Every engine reads/writes through this single shared canonical data model.
    """

    def __init__(self) -> None:
        self.crops_file = _load_json("crops.json")
        self.crops_cfg: Dict[str, Any] = self.crops_file["crops"]
        self.tiers_cfg: Dict[str, Any] = _load_json("storage_tiers.json")
        self.seed_corridor: Dict[str, Any] = _load_json("seed_corridor.json")

        self.ledger = TraceabilityLedger()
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

        self.active_crisis: Optional[RescueCascadeResult] = None
        self.crisis_options_by_lot: Dict[str, RescueCascadeResult] = {}
        self.crisis_trigger_wall_ts: Dict[str, datetime] = {}
        self.alert_to_action_samples: List[float] = []
        self.latest_pooling: Optional[DispatchComparison] = None
        self._lot_seq: int = 300
        self._alert_seq: int = 100
        self._wa_seq: int = 500

        self.reset()

    @property
    def sim_time_iso(self) -> str:
        return self.sim_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

    def reset(self) -> StateSnapshot:
        """Restore clean deterministic demo state from JSON seeds."""
        seed = copy.deepcopy(self.seed_corridor)
        self.ledger.reset()
        self.virtual_mode = True
        self.tick_count = 0
        self.sim_dt = datetime.fromisoformat(
            seed["metadata"]["sim_start_ts"].replace("Z", "+00:00")
        )
        self._lot_seq = 300
        self._alert_seq = 100
        self._wa_seq = 500
        self.active_crisis = None
        self.crisis_options_by_lot = {}
        self.crisis_trigger_wall_ts = {}
        self.alert_to_action_samples = []
        self.latest_pooling = None
        self.alerts = []
        self.whatsapp_messages = []

        self.markets = [MarketNode(**m) for m in seed["markets"]]
        self.hubs = [StorageHub(**h) for h in seed["hubs"]]
        self.trucks = {t["truck_id"]: Truck(**t) for t in seed["trucks"]}
        self.secondary_buyers = [SecondaryBuyer(**b) for b in seed["secondary_buyers"]]
        self.gap_heatmap = [GapHeatmapBlock(**g) for g in seed["gap_heatmap"]]

        self.lots = {}
        for raw_lot in seed["lots"]:
            lot = Lot(**raw_lot)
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

        # Populate initial recommended_action on every lot + chamber compatibility warnings
        forecast = self.get_availability_forecast()
        for lot in self.lots.values():
            hold_d = 3 if lot.rsl_hours >= 90.0 else 2
            report = evaluate_lot_decisions(
                lot=lot,
                hubs=self.hubs,
                markets=self.markets,
                buyers=self.secondary_buyers,
                forecast=forecast,
                crops_cfg=self.crops_cfg,
                tiers_cfg=self.tiers_cfg,
                hold_days=hold_d,
            )
            lot.recommended_action = report.recommended_action

        self._refresh_chamber_diagnostics()
        return self.get_state_snapshot()

    def _refresh_chamber_diagnostics(self) -> None:
        for hub in self.hubs:
            for ch in hub.chambers:
                ch.occupied_q = round(
                    sum(self.lots[lid].quantity_q for lid in ch.lot_ids if lid in self.lots),
                    2,
                )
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

    def get_lot_decisions(
        self, lot_id: str, hold_days: int = 3, lambda_risk: float = 0.35
    ) -> DecisionReport:
        if lot_id not in self.lots:
            raise KeyError(f"Lot '{lot_id}' not found")
        lot = self.lots[lot_id]
        forecast = self.get_availability_forecast()
        report = evaluate_lot_decisions(
            lot=lot,
            hubs=self.hubs,
            markets=self.markets,
            buyers=self.secondary_buyers,
            forecast=forecast,
            crops_cfg=self.crops_cfg,
            tiers_cfg=self.tiers_cfg,
            hold_days=hold_days,
            lambda_risk=lambda_risk,
        )
        lot.recommended_action = report.recommended_action
        return report

    def create_lot(self, req: LotCreateRequest) -> Lot:
        self._lot_seq += 1
        lot_id = f"LOT-NSK-{self._lot_seq}"
        crop_cfg = self.crops_cfg[req.crop]
        tier_map = {t["tier_id"]: t for t in self.tiers_cfg["tiers"]}
        tier = tier_map[req.storage_tier]
        amb_t = float(self.tiers_cfg["metadata"]["ambient_temp_c"])
        amb_rh = float(self.tiers_cfg["metadata"]["ambient_rh_pct"])
        if tier["mode"] == "controlled":
            t_c = float(tier["controlled_temp_c"])
            rh = float(tier["controlled_rh_pct"])
        else:
            t_c = round(amb_t + float(tier["temp_delta_c"]), 2)
            rh = round(min(98.0, amb_rh + float(tier["rh_delta_pct"])), 2)

        mkt = next((m for m in self.markets if m.market_id == req.destination_id), self.markets[0])
        base_rsl = float(crop_cfg["base_rsl_hours"])
        ref_price = float(crop_cfg["reference_price_inr_per_q"])
        baseline_net = round((ref_price * 0.85 - 316.0 - float(crop_cfg["handling_cost_inr_per_q"])) * req.quantity_q, 2)

        lot = Lot(
            lot_id=lot_id,
            farmer_id=req.farmer_id,
            farmer_name=req.farmer_name,
            crop=req.crop,
            quantity_q=req.quantity_q,
            harvest_ts=self.sim_time_iso,
            grade=req.grade,
            status="HARVESTED",
            location=Location(lat=req.lat, lng=req.lng, node_id=req.node_id),
            destination_id=mkt.market_id,
            storage_tier=req.storage_tier,
            temp_c=t_c,
            rh_pct=rh,
            rsl_hours=base_rsl,
            eta_hours=mkt.base_eta_hours,
            baseline_net_inr=max(0.0, baseline_net),
            shelfzero_net_inr=max(0.0, baseline_net),
            distance_km=mkt.distance_from_nashik_km,
        )
        apply_decay_tick(lot, dt_hours=0.0, crop_cfg=crop_cfg, ts_str=self.sim_time_iso)
        self.lots[lot_id] = lot

        report = self.get_lot_decisions(lot_id, hold_days=3)
        lot.recommended_action = report.recommended_action
        lot.shelfzero_net_inr = max(lot.baseline_net_inr, report.recommended_action.net_value_median_inr)

        self.ledger.append_event(
            lot_id=lot_id,
            stage="HARVEST_LOGGED",
            details=(
                f"{lot.farmer_name} logged {lot.quantity_q}q Grade-{lot.grade} {lot.crop} "
                f"(recommended: {lot.recommended_action.action})"
            ),
            ts=self.sim_time_iso,
        )
        return lot

    def pool_dispatch(
        self, lot_ids: Optional[List[str]] = None, apply: bool = True
    ) -> DispatchComparison:
        if lot_ids:
            selected = [self.lots[lid] for lid in lot_ids if lid in self.lots]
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
                    lot.status = "IN_TRANSIT"
                    lot.location = Location(
                        lat=truck.lat, lng=truck.lng, node_id=truck.truck_id
                    )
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

        return comparison

    def book_storage_slot(self, lot_id: str, chamber_id: str) -> StorageChamber:
        if lot_id not in self.lots:
            raise KeyError(f"Lot '{lot_id}' not found")
        chamber = self._find_chamber(chamber_id)
        if chamber is None:
            raise KeyError(f"Chamber '{chamber_id}' not found")

        lot = self.lots[lot_id]
        free_q = chamber.capacity_q - chamber.occupied_q
        if lot_id not in chamber.lot_ids and free_q < lot.quantity_q:
            raise ValueError(
                f"Insufficient capacity in {chamber_id}: {free_q}q free < {lot.quantity_q}q required"
            )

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
        parent_hub = next(h for h in self.hubs if any(c.chamber_id == chamber_id for c in h.chambers))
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
        return chamber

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
                lot.temp_c = round(lot.temp_c + 12.0, 2)
                lot.rh_pct = round(max(45.0, lot.rh_pct - 28.0), 2)
                lot.sensor_excursion = True
                # Mirror fault onto truck if on board
                if lot.location.node_id in self.trucks:
                    trk = self.trucks[lot.location.node_id]
                    trk.temp_c = lot.temp_c
                    trk.rh_pct = lot.rh_pct
                summary = (
                    f"Compressor fault (+12°C -> {lot.temp_c}°C, RH {lot.rh_pct}%) on {resolved_target}: "
                    f"Q10 biological decay accelerated sharply."
                )
            elif crisis_type == "door_open":
                lot.door_open_sec = 420
                lot.temp_c = round(lot.temp_c + 11.0, 2)
                lot.rh_pct = round(max(50.0, lot.rh_pct - 30.0), 2)
                lot.sensor_excursion = True
                ch = self._find_chamber(lot.chamber_id or resolved_target)
                if ch:
                    ch.door_open_sec = 420
                    ch.temp_c = lot.temp_c
                    ch.rh_pct = lot.rh_pct
                summary = (
                    f"Chamber door left open 420s (>120s limit) at {resolved_target}: "
                    f"temp rose to {lot.temp_c}°C."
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
                # Ensure targeted severe fault drops primary lot's margin below 12h so Rescue Cascade fires
                af_needed = max(lot.acceleration_factor, lot.rsl_hours / max(lot.eta_hours + 4.0, 5.0))
                lot.acceleration_factor = round(af_needed, 4)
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
        primary_lot = min(affected_lots, key=lambda l: (l.risk_status != "RED", l.effective_rsl_hours))
        forecast = self.get_availability_forecast()
        options = compute_rescue_cascade_options(
            lot=primary_lot,
            markets=self.markets,
            buyers=self.secondary_buyers,
            crops_cfg=self.crops_cfg,
            forecast=forecast,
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
        if lot_id not in self.lots:
            raise KeyError(f"Lot '{lot_id}' not found")
        lot = self.lots[lot_id]
        forecast = self.get_availability_forecast()

        cached = self.crisis_options_by_lot.get(lot_id)
        if cached and cached.primary_lot_id == lot_id:
            options = cached.options
        else:
            options = compute_rescue_cascade_options(
                lot=lot,
                markets=self.markets,
                buyers=self.secondary_buyers,
                crops_cfg=self.crops_cfg,
                forecast=forecast,
            )

        chosen = next((o for o in options if o.tier == tier), None)
        if chosen is None:
            raise ValueError(f"Rescue tier {tier} not available for lot '{lot_id}'")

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

        self._refresh_chamber_diagnostics()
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
        self, node_id: str, temp_c: float, rh_pct: float, force: bool = False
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
        for lid in affected_ids:
            lot = self.lots[lid]
            crop_cfg = self.crops_cfg[lot.crop]
            lot.temp_c = round(temp_c, 2)
            lot.rh_pct = round(rh_pct, 2)
            if temp_c > float(crop_cfg["t_ref_c"]) + 10.0 or rh_pct < float(crop_cfg["rh_min"]) - 15.0:
                lot.sensor_excursion = True
            apply_decay_tick(lot, dt_hours=0.0, crop_cfg=crop_cfg, ts_str=self.sim_time_iso)
            if lot.risk_status == "RED":
                flipped_red.append(lid)

        self._refresh_chamber_diagnostics()
        return {
            "accepted": True,
            "virtual_mode": self.virtual_mode,
            "node_id": node_id,
            "temp_c": temp_c,
            "rh_pct": rh_pct,
            "affected_lot_ids": affected_ids,
            "red_alert_lot_ids": flipped_red,
        }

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

        # 1. Advance trucks smoothly along their destination vector
        for trk in self.trucks.values():
            if trk.status == "IN_TRANSIT" and trk.waypoints and len(trk.waypoints) >= 2:
                dest_lat, dest_lng = trk.waypoints[-1]
                step_frac = 0.015 if trk.eta_hours > 0.2 else 0.0
                trk.lat = round(trk.lat + (dest_lat - trk.lat) * step_frac, 4)
                trk.lng = round(trk.lng + (dest_lng - trk.lng) * step_frac, 4)
                trk.eta_hours = round(max(0.2, trk.eta_hours - dt_hours), 2)
                for lid in trk.lot_ids:
                    if lid in self.lots:
                        lot = self.lots[lid]
                        lot.location.lat = trk.lat
                        lot.location.lng = trk.lng
                        lot.eta_hours = trk.eta_hours

        # 2. Step Q10 decay on every lot
        for lot in self.lots.values():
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

    def get_state_snapshot(self) -> StateSnapshot:
        sorted_lots = sort_lots_fefo(list(self.lots.values()))
        kpis, ledger_rows = compute_counterfactual_and_kpis(
            sorted_lots,
            list(self.trucks.values()),
            self.latest_pooling,
            self.alert_to_action_samples,
        )
        return StateSnapshot(
            sim_time=self.sim_time_iso,
            tick_count=self.tick_count,
            virtual_mode=self.virtual_mode,
            lots=sorted_lots,
            hubs=self.hubs,
            markets=self.markets,
            trucks=list(self.trucks.values()),
            kpis=kpis,
            alerts=self.alerts[:25],
            secondary_buyers=self.secondary_buyers,
            whatsapp_messages=self.whatsapp_messages[:25],
            gap_heatmap=self.gap_heatmap,
            counterfactual_ledger=ledger_rows,
            assumptions=self.assumptions,
            active_crisis=self.active_crisis,
        )

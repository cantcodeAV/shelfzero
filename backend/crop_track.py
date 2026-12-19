"""Where is my crop, and what happens next?

Reads every record about one harvest (farmer groups, buyers, food banks, stores, trucks, money)
and turns it into a few parts a farmer can follow. It returns short codes, never sentences, so the
screen can say the same thing in English, Marathi and Hindi. Nothing is changed here.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import farmer_consent as consent
import inventory_service as inv
import sell_options
import workflow_store as ws
from engines.pooling_planner import haversine_km

ROAD_FACTOR = 1.24

PLACE_TYPE: Dict[str, str] = {
    "apmc_mandi": "mandi",
    "food_bank": "food_bank",
    "animal_feed": "animal_feed",
    "processor": "factory",
    "hotel": "buyer",
    "retail": "buyer",
    "disposal": "compost",
    "authorized_disposal": "disposal",
    "quarantine": "safety_hold",
}

TRIP_MOVING = ("PICKED_UP", "IN_TRANSIT", "ARRIVED", "DELIVERED")
ORDER_AGREED = ("ACCEPTED", "COMPLETED", "PARTIALLY_FULFILLED", "DISPUTED")
ORDER_REACHED = ("COMPLETED", "PARTIALLY_FULFILLED", "DISPUTED")


def _r(value: Any) -> float:
    return round(float(value or 0.0), 2)


def _parse(ts: Optional[str]) -> Optional[datetime]:
    try:
        out = datetime.fromisoformat(str(ts or "").replace("Z", "+00:00"))
    except ValueError:
        return None
    return out if out.tzinfo else out.replace(tzinfo=timezone.utc)


def _iso(ts: Optional[str]) -> Optional[str]:
    """Only real dates go to the screen; free text such as 'Within 48h' does not."""
    parsed = _parse(ts)
    return parsed.isoformat() if parsed else None


def step(code: str, done: bool, ts: Optional[str] = None) -> Dict[str, Any]:
    return {"code": code, "state": "done" if done else "next", "ts": _iso(ts) if done else None}


def _finish_steps(steps: List[Dict[str, Any]]) -> Optional[str]:
    """Finished steps first, then the one happening now, then what is still to come. Returns the 'now' code."""
    steps.sort(key=lambda s: 0 if s["state"] == "done" else 1)
    for s in steps:
        if s["state"] != "done":
            s["state"] = "now"
            return str(s["code"])
    return None


class CropBook:
    """Loads the shared records once, then builds the story of each crop."""

    def __init__(self, state_mgr: Any, farmer_id: Optional[str] = None) -> None:
        self.m = state_mgr
        self.collections = ws.list_collection_requests(farmer_id=farmer_id)
        self.consignments = ws.list_consignments()
        self.orders = ws.list_buyer_orders()
        self.store_bookings = ws.list_storage_bookings(farmer_id=farmer_id)
        self.trips = ws.list_trips()
        self.rescues = ws.list_rescue_operations()
        self.settlements = ws.list_settlements(farmer_id=farmer_id)
        self.vehicles = {v.vehicle_id: v for v in ws.list_vehicles()}

    # ---------------------------------------------------------------- places
    def _distance(self, lot: Any, lat: Optional[float], lng: Optional[float]) -> Optional[float]:
        if lat is None or lng is None:
            return None
        return round(haversine_km(lot.location.lat, lot.location.lng, float(lat), float(lng)) * ROAD_FACTOR, 1)

    def place(self, lot: Any, ident: str, name: str = "", category: str = "") -> Dict[str, Any]:
        """Whatever the id is (mandi, buyer, food bank, store), say what kind of place it is and how to reach it."""
        out: Dict[str, Any] = {
            "type": PLACE_TYPE.get(category, "buyer"), "id": ident, "name": name,
            "phone": "", "area": "", "km": None, "lat": None, "lng": None,
        }
        buyer = next((b for b in self.m.secondary_buyers if b.buyer_id == ident), None)
        market = next((k for k in self.m.markets if k.market_id == ident), None)
        hub = next((h for h in self.m.hubs if h.hub_id == ident), None)
        if buyer is not None:
            out.update(type=PLACE_TYPE.get(buyer.category, "buyer"), name=buyer.name, phone=buyer.contact, lat=buyer.lat, lng=buyer.lng)
        elif market is not None:
            out.update(type="mandi", name=market.name, lat=market.lat, lng=market.lng)
        elif hub is not None:
            out.update(type="store", name=hub.name, area=hub.block, lat=hub.lat, lng=hub.lng)
        elif ident in sell_options.TOWN_BY_ID:
            _, town, lat, lng = sell_options.TOWN_BY_ID[ident]
            out.update(type="mandi", name=town, lat=lat, lng=lng)
        out["km"] = self._distance(lot, out["lat"], out["lng"])
        return out

    def _group(self, aggregator_id: str) -> Dict[str, str]:
        return consent.party(self.m, "aggregator", aggregator_id)

    def _driver(self, trip: Any) -> Dict[str, Any]:
        vehicle = self.vehicles.get(trip.vehicle_id)
        return {
            "role": "driver",
            "name": trip.driver_name,
            "phone": vehicle.driver_phone if vehicle else "",
            "truck": vehicle.name if vehicle else "",
            "eta": _iso(trip.eta_ts),
            "late": trip.status == "DELAYED",
            "late_reason": trip.delay_reason or "",
        }

    # ------------------------------------------------- sold through a farmer group
    def _money_for_sale(self, lot: Any, con: Any, qty: float, rate: Optional[float]) -> Dict[str, Any]:
        share = None
        settlement = None
        if con is not None:
            for s in self.settlements:
                if s.consignment_id == con.consignment_id:
                    share = next((x for x in s.farmer_shares if x.lot_id == lot.lot_id), None)
                    settlement = s if share else settlement
        if share is not None and settlement is not None:
            return {
                "kind": "sale", "certainty": "final", "rate_inr_q": _r(settlement.agreed_rate_inr_q),
                "gross_inr": _r(share.gross_share_inr), "cuts_inr": _r(share.deductions_inr),
                "net_inr": _r(share.net_due_inr), "paid_inr": _r(share.paid_inr),
                "left_inr": _r(max(0.0, share.net_due_inr - share.paid_inr)),
                "status": "paid" if share.status == "PAID" else "part_paid" if share.paid_inr > 0 else "due",
            }
        if not rate:
            return {"kind": "sale", "certainty": "unknown", "status": "not_yet"}
        return {
            "kind": "sale", "certainty": "estimate", "rate_inr_q": _r(rate), "gross_inr": _r(rate * qty),
            "net_inr": _r(rate * qty), "status": "not_yet",
        }

    def _group_part(
        self, lot: Any, *, part_id: str, aggregator_id: str, qty: float, listing: Any = None, req: Any = None, con: Any = None,
    ) -> Dict[str, Any]:
        group = self._group(aggregator_id)
        item = next((i for i in con.items if i.lot_id == lot.lot_id), None) if con is not None else None
        order = None
        trip = None
        if con is not None:
            live = [o for o in self.orders if o.consignment_id == con.consignment_id and o.status not in ("REJECTED", "CANCELLED")]
            order = next((o for o in live if o.status in ORDER_AGREED), live[0] if live else None)
            trip = next(
                (t for t in self.trips if t.consignment_id == con.consignment_id and t.status not in ("CANCELLED", "RETURNED")), None
            )
        asked_by_group = req is not None and req.status == "OFFERED"
        agreed_order = order is not None and order.status in ORDER_AGREED
        listing_sold = listing is not None and listing.status == "SOLD"

        reached = (
            (order is not None and order.status in ORDER_REACHED)
            or (trip is not None and trip.status == "DELIVERED")
            or (con is not None and con.status in ("DELIVERED", "SETTLED"))
            or listing_sold
        )
        moving = reached or (trip is not None and trip.status in TRIP_MOVING) or (con is not None and con.status == "IN_TRANSIT")
        picked = (
            moving
            or (req is not None and req.status == "COLLECTED")
            or (listing is not None and listing.status in ("IN_STOCK", "COLLECTED", "SOLD"))
            or (item is not None and item.pickup_status == "COLLECTED")
        )
        said_yes = (
            picked
            or con is not None
            or (req is not None and req.status in ("ACCEPTED", "PARTIALLY_ACCEPTED", "COLLECTED"))
            or (listing is not None and listing.status in ("ACCEPTED", "IN_STOCK", "COLLECTED", "SOLD"))
        )
        sold = agreed_order or listing_sold or reached
        rate = (
            (order.agreed_rate_inr_q if agreed_order and order is not None else None)
            or (listing.expected_price_inr_q if listing is not None else None)
            or (order.agreed_rate_inr_q if order is not None else None)
            or (req.offer_rate_inr_q if req is not None else None)
        )
        if rate is None:
            rec = next((a for a in self.m.aggregators if a.aggregator_id == aggregator_id), None)
            rate = rec.offer_inr_per_q.get(lot.crop) if rec is not None else None
        money = self._money_for_sale(lot, con, qty, rate)
        paid = money.get("status") == "paid"

        started_by_group = req is not None and req.initiated_by != "farmer"
        steps: List[Dict[str, Any]] = []
        if started_by_group:
            steps.append(step("group_asked", True, req.created_at))
            steps.append(step("you_said_yes", not asked_by_group, req.responded_at))
        else:
            steps.append(step("you_asked_group", True, (listing.created_ts if listing is not None else None) or (req.created_at if req is not None else con.created_at if con is not None else None)))
            steps.append(step("group_said_yes", said_yes))
        steps.append(step("group_picked_up", picked))
        steps.append(step("buyer_found", sold, order.updated_at if agreed_order and order is not None and not reached else None))
        if con is not None or not listing_sold:
            steps.append(step("on_the_way", moving))
            steps.append(step("reached_buyer", reached, order.updated_at if reached and order is not None else None))
        # A group that buys directly pays the farmer itself; this app only sees money recorded in an account.
        steps.append(step("money_paid", paid))
        now = _finish_steps(steps)

        buyer_id = (order.buyer_id if order is not None else None) or (con.buyer_id if con is not None else None) or ""
        buyer_name = (
            (order.buyer_name if order is not None else "")
            or (listing.buyer_name if listing is not None and listing.buyer_name else "")
            or (req.buyer_name if req is not None else "")
        )
        going_to = None
        if buyer_id or buyer_name:
            going_to = self.place(lot, buyer_id, name=buyer_name)
            going_to["sure"] = bool(sold)
        elif con is not None:
            going_to = self.place(lot, con.destination_id)
            going_to["sure"] = False

        can_cancel = False
        cancel_id = part_id
        if not picked and con is None:
            if listing is not None:
                can_cancel, cancel_id = listing.status in ("LISTED", "ACCEPTED"), f"listing:{listing.listing_id}"
            elif req is not None and not asked_by_group:
                can_cancel = consent.pickup_can_be_cancelled(req)

        waiting_on = {
            "you_said_yes": "farmer", "group_said_yes": "group", "group_picked_up": "group", "buyer_found": "group",
            "on_the_way": "driver" if trip is not None else "group", "reached_buyer": "driver" if trip is not None else "group",
            "money_paid": "group",
        }.get(now or "", "")
        return {
            "part_id": cancel_id if can_cancel else part_id,
            "kind": "group",
            "qty_q": _r(qty),
            "state": "your_answer" if asked_by_group else "done" if now is None else "moving",
            "now": now,
            "steps": steps,
            "with": group,
            "place": going_to,
            "driver": self._driver(trip) if trip is not None and not reached else None,
            "money": money,
            "pickup_ts": _iso(req.proposed_pickup_ts) if req is not None and not picked and req.status != "REQUESTED" else None,
            "waiting_on": waiting_on,
            "can_cancel": can_cancel,
            "asked_by": {"role": req.initiated_by, "name": req.from_name or group["name"]} if started_by_group else None,
            "problem": (
                {"code": "short_delivery", "qty_q": _r(order.discrepancy_qty_q), "note": order.discrepancy_notes}
                if order is not None and order.status == "DISPUTED" else None
            ),
        }

    def _group_parts(self, lot: Any) -> List[Dict[str, Any]]:
        reqs = [c for c in self.collections if c.lot_id == lot.lot_id]
        listings = [x for x in self.m.listings.values() if x.lot_id == lot.lot_id and x.status not in ("REJECTED", "WITHDRAWN")]
        cons = [c for c in self.consignments if c.status != "CANCELLED" and any(i.lot_id == lot.lot_id for i in c.items)]
        holds = {h.external_ref_id: h for h in inv.list_reservations(lot_id=lot.lot_id) if h.resource_type in ("collection", "listing")}

        def left(ref: str, full: float) -> float:
            """How much of a yes has not been put in a load yet. Old records without a hold count as used up by their load."""
            hold = holds.get(ref)
            if hold is None:
                return 0.0 if cons else full
            return 0.0 if hold.status == "COMPLETED" else float(hold.quantity_q)

        parts: List[Dict[str, Any]] = []
        used: set = set()
        for con in cons:
            item = next(i for i in con.items if i.lot_id == lot.lot_id)
            req = next((c for c in reqs if c.aggregator_id == con.aggregator_id and c.request_id not in used
                        and c.status in ("REQUESTED", "ACCEPTED", "PARTIALLY_ACCEPTED", "COLLECTED")), None)
            listing = next((x for x in listings if x.aggregator_id == con.aggregator_id and x.listing_id not in used), None)
            for rec, ref in ((req, req.request_id if req else ""), (listing, listing.listing_id if listing else "")):
                if rec is not None and left(ref, 0.0) <= 1e-6:
                    used.add(ref)
            parts.append(self._group_part(
                lot, part_id=f"sale:{con.consignment_id}", aggregator_id=con.aggregator_id,
                qty=float(item.allocated_qty_q), listing=listing, req=req, con=con,
            ))
        for req in reqs:
            if req.request_id in used:
                continue
            if req.status == "OFFERED":
                parts.append(self._group_part(lot, part_id=f"pickup:{req.request_id}", aggregator_id=req.aggregator_id, qty=req.requested_qty_q, req=req))
            elif req.status in ("REQUESTED", "ACCEPTED", "PARTIALLY_ACCEPTED", "COLLECTED"):
                twin = next((x for x in listings if x.aggregator_id == req.aggregator_id and x.listing_id not in used
                             and abs(x.quantity_q - req.requested_qty_q) < 0.01), None)
                qty = left(req.request_id, req.accepted_qty_q or req.requested_qty_q)
                if qty > 1e-6:
                    parts.append(self._group_part(lot, part_id=f"pickup:{req.request_id}", aggregator_id=req.aggregator_id, qty=qty, req=req, listing=twin))
                    if twin is not None:
                        used.add(twin.listing_id)
        for x in listings:
            if x.listing_id in used:
                continue
            qty = float(x.collected_quantity_q or x.quantity_q)
            if x.status != "SOLD":
                qty = min(qty, left(x.listing_id, qty)) or (qty if not cons else 0.0)
            if qty > 1e-6:
                parts.append(self._group_part(lot, part_id=f"listing:{x.listing_id}", aggregator_id=x.aggregator_id, qty=qty, listing=x))
        return parts

    # ------------------------------------- food bank, factory, buyer, other mandi
    def _rescue_part(self, lot: Any, op: Any) -> Dict[str, Any]:
        place = self.place(lot, op.target_id, name=op.target_name, category=op.target_category)
        place["sure"] = op.status != "OFFERED"
        asked = bool(op.suggested_by_role)
        asker = consent.party(self.m, op.suggested_by_role, op.suggested_by_id) if asked else None
        if op.tier == 5:
            return {
                "part_id": f"rescue:{op.rescue_id}", "kind": "unsafe", "qty_q": _r(op.quantity_q),
                "state": "held" if op.status == "QUARANTINED" else "done",
                "now": "safety_check" if op.status == "QUARANTINED" else None,
                "steps": [step("held_for_safety" if op.status == "QUARANTINED" else "thrown_away", True, op.created_at)],
                "with": None, "place": place, "driver": None, "money": {"kind": "none", "status": "none"},
                "pickup_ts": None, "waiting_on": "", "can_cancel": False, "asked_by": None, "problem": None,
                "reason": op.notes,
                "decided_by": consent.party(self.m, "farmer" if op.actor_id == lot.farmer_id else "operator", op.actor_id),
            }
        free = op.unit_price_inr_q <= 0.0
        moving = op.status in ("DISPATCHED", "IN_TRANSIT", "COMPLETED")
        reached = op.status == "COMPLETED"
        steps: List[Dict[str, Any]] = []
        if asked:
            steps.append(step("someone_asked", True, op.created_at))
            steps.append(step("you_said_yes", op.status != "OFFERED", op.responded_at))
        else:
            steps.append(step("you_chose", True, op.created_at))
        steps.append(step("picked_up", moving))
        steps.append(step("reached_place", reached, op.updated_at))
        if not free:
            steps.append(step("money_paid", False))
        now = _finish_steps(steps)
        gross = op.unit_price_inr_q * op.quantity_q
        money: Dict[str, Any]
        if free:
            money = {"kind": "donation", "status": "none", "net_inr": 0.0}
        else:
            money = {
                "kind": "sale", "certainty": "final" if reached else "estimate", "rate_inr_q": _r(op.unit_price_inr_q),
                "gross_inr": _r(gross),
                "cuts_inr": _r(max(0.0, gross - op.salvage_value_inr)),
                "net_inr": _r(op.recovered_value_inr if reached and op.recovered_value_inr is not None else op.salvage_value_inr),
                "status": "due" if reached else "not_yet",
            }
        stock = inv.get_inventory_lot(lot.lot_id)
        possible = op.status != "OFFERED" or (stock is None or float(stock.available_qty_q) >= op.quantity_q - 1e-6)
        return {
            "part_id": f"rescue:{op.rescue_id}",
            "kind": "donation" if free else "direct",
            "qty_q": _r(op.received_qty_q if reached and op.received_qty_q is not None else op.quantity_q),
            "state": "your_answer" if op.status == "OFFERED" else "done" if reached else "moving",
            "still_possible": possible,
            "now": now,
            "steps": steps,
            "with": asker,
            "place": place,
            "driver": None,
            "money": money,
            "pickup_ts": None,
            "waiting_on": "farmer" if op.status == "OFFERED" else "place",
            "can_cancel": op.status == "APPROVED",
            "asked_by": {"role": op.suggested_by_role, "name": op.suggested_by_name or (asker or {}).get("name", "")} if asked else None,
            "receipt": {"name": op.receiver_name, "note": op.proof_note} if reached and (op.receiver_name or op.proof_note) else None,
            "problem": {"code": "short_delivery", "qty_q": _r(op.quantity_q - (op.received_qty_q or 0.0)), "note": op.notes}
            if reached and op.received_qty_q is not None and op.received_qty_q < op.quantity_q - 0.01 else None,
        }

    # --------------------------------------------------------------- cold stores
    def _store_parts(self, lot: Any) -> List[Dict[str, Any]]:
        rows: List[Dict[str, Any]] = []
        phase = {
            "REQUESTED": "asked", "APPROVED": "yes", "RECEIVED_IN_STORAGE": "in", "RELEASE_REQUESTED": "leaving", "RELEASED": "out",
            "STORED": "in", "TAKEN_OUT": "out",
        }
        for b in self.store_bookings:
            if b.lot_id == lot.lot_id and b.status in phase:
                rows.append({
                    "id": f"store:{b.booking_id}", "hub": b.hub_id, "room": b.chamber_id, "phase": phase[b.status],
                    "qty": float(b.received_qty_q or b.requested_qty_q), "days": b.duration_days, "rate": float(b.tariff_inr_q_day),
                    "since": b.intake_ts, "asked_ts": b.created_at, "for_sale": bool(b.consignment_id), "out_ts": b.release_ts,
                })
        for b in self.m.farmer_bookings.values():
            if b.type != "storage" or b.lot_id != lot.lot_id or b.status not in phase:
                continue
            p = phase[b.status]
            if any(r["room"] == b.provider_id and r["phase"] == p and abs(r["qty"] - b.quantity_q) < 0.01 for r in rows):
                continue  # the same booking written in both books
            hub_id = b.hub_id or next((h.hub_id for h in self.m.hubs if any(c.chamber_id == b.provider_id for c in h.chambers)), "")
            setting = self.m.storage_crop_settings.get((hub_id, b.crop))
            rate = 0.0
            if setting is not None:
                rate = float(setting.price_inr_per_q) / (7 if setting.price_unit == "week" else 30)
            rows.append({
                "id": f"booking:{b.booking_id}", "hub": hub_id, "room": b.provider_id, "phase": p, "qty": float(b.quantity_q),
                "days": b.duration_days or 7, "rate": rate, "since": b.created_ts if p == "in" else None,
                "asked_ts": b.created_ts, "for_sale": b.requester_type != "farmer", "out_ts": None,
            })
        parts = []
        for r in rows:
            if r["for_sale"]:
                continue  # the group arranged it; it is part of that sale's story
            chamber = self.m._find_chamber(r["room"])
            since = _parse(r["since"])
            until = (since + timedelta(days=int(r["days"]))).isoformat() if since else None
            steps = [
                step("you_asked_store", True, r["asked_ts"]),
                step("store_said_yes", r["phase"] != "asked"),
                step("in_store", r["phase"] in ("in", "leaving", "out"), r["since"]),
                step("taken_out", r["phase"] == "out", r["out_ts"]),
            ]
            now = _finish_steps(steps)
            parts.append({
                "part_id": r["id"], "kind": "store", "qty_q": _r(r["qty"]),
                "state": "done" if r["phase"] == "out" else "moving",
                "phase": r["phase"], "now": now, "steps": steps,
                "with": consent.party(self.m, "storage", r["hub"]),
                "place": {**self.place(lot, r["hub"]), "sure": True, "room": chamber.name if chamber else "", "temp_c": chamber.temp_c if chamber else None},
                "driver": None,
                "money": {
                    "kind": "cost", "certainty": "estimate", "per_day_inr": _r(r["rate"] * r["qty"]),
                    "net_inr": _r(r["rate"] * r["qty"] * r["days"]), "status": "none",
                },
                "days": r["days"], "until": until, "pickup_ts": None,
                "waiting_on": {"asked": "store", "yes": "farmer", "in": "farmer", "leaving": "store"}.get(r["phase"], ""),
                "can_cancel": r["phase"] in ("asked", "yes"), "asked_by": None, "problem": None,
            })
        return parts

    # -------------------------------------------------------------------- trucks
    def _truck_parts(self, lot: Any) -> List[Dict[str, Any]]:
        parts = []
        for b in self.m.farmer_bookings.values():
            if b.type != "transport" or b.lot_id != lot.lot_id or b.status == "REJECTED" or b.requester_type != "farmer":
                continue
            trip = next((t for t in self.m.shared_trips if t["trip_id"] == b.provider_id), None) or {}
            moving = b.status in ("IN_TRANSIT", "DELIVERED")
            steps = [
                step("you_asked_truck", True, b.created_ts),
                step("driver_said_yes", b.status != "REQUESTED"),
                step("picked_up", moving),
                step("reached_place", b.status == "DELIVERED"),
            ]
            now = _finish_steps(steps)
            price = float(trip.get("price_inr_per_q") or 0.0)
            owner = consent.party(self.m, "transport", str(trip.get("owner_id") or ""))
            parts.append({
                "part_id": f"booking:{b.booking_id}", "kind": "truck", "qty_q": _r(b.quantity_q),
                "state": "done" if b.status == "DELIVERED" else "moving", "now": now, "steps": steps,
                "with": owner,
                "place": {**self.place(lot, str(trip.get("destination_id") or lot.destination_id)), "sure": True},
                "driver": {
                    "role": "driver", "name": str(trip.get("driver_name") or owner["name"]),
                    "phone": str(trip.get("driver_phone") or owner["phone"]), "truck": "",
                    "eta": None if b.status == "DELIVERED" else _iso(trip.get("arrival_ts")), "late": False, "late_reason": "",
                },
                "money": {"kind": "cost", "certainty": "final", "rate_inr_q": _r(price), "net_inr": _r(price * b.quantity_q), "status": "none"},
                "pickup_ts": None if moving else _iso(trip.get("departure_ts")),
                "waiting_on": "driver", "can_cancel": b.status in ("REQUESTED", "BOOKED"), "asked_by": None, "problem": None,
            })
        in_loads = {t.trip_id for t in self.trips if t.consignment_id}
        for t in self.trips:
            if t.trip_id in in_loads or lot.lot_id not in t.lot_ids or t.status in ("CANCELLED", "RETURNED"):
                continue
            moving = t.status in TRIP_MOVING
            steps = [
                step("truck_given", True, t.created_at), step("picked_up", moving),
                step("reached_place", t.status == "DELIVERED", t.updated_at),
            ]
            now = _finish_steps(steps)
            parts.append({
                "part_id": f"trip:{t.trip_id}", "kind": "truck",
                "qty_q": _r(t.total_qty_q if len(t.lot_ids) == 1 else min(lot.quantity_q, t.total_qty_q)),
                "state": "done" if t.status == "DELIVERED" else "moving", "now": now, "steps": steps,
                "with": consent.party(self.m, "transport", t.owner_id),
                "place": {**self.place(lot, t.destination_id), "sure": True},
                "driver": self._driver(t),
                "money": {"kind": "cost", "certainty": "final", "rate_inr_q": _r(t.freight_per_q_inr), "net_inr": None, "status": "none"},
                "pickup_ts": None, "waiting_on": "driver", "can_cancel": False, "asked_by": None, "problem": None,
            })
        return parts

    # ------------------------------------------------------------- what went wrong
    def _news(self, lot: Any) -> List[Dict[str, Any]]:
        """Answers of 'no' the farmer must not miss, newest first."""
        out: List[Dict[str, Any]] = []
        for x in self.m.listings.values():
            if x.lot_id == lot.lot_id and x.status == "REJECTED":
                out.append({"code": "group_said_no", "name": x.aggregator_name, "qty_q": _r(x.quantity_q), "reason": "", "ts": x.created_ts})
        for c in self.collections:
            if c.lot_id == lot.lot_id and c.status == "REJECTED":
                out.append({"code": "group_said_no", "name": self._group(c.aggregator_id)["name"], "qty_q": _r(c.requested_qty_q), "reason": c.reason, "ts": c.updated_at})
        for b in self.store_bookings:
            if b.lot_id == lot.lot_id and b.status == "REJECTED":
                out.append({"code": "store_said_no", "name": consent.party(self.m, "storage", b.hub_id)["name"], "qty_q": _r(b.requested_qty_q), "reason": b.reason, "ts": b.updated_at})
        for event in ws.list_events(lot_id=lot.lot_id, limit=60):
            if event.event_type not in ("STORAGE_REJECTED", "TRANSPORT_REJECTED"):
                continue
            booking = self.m.farmer_bookings.get(event.entity_id)
            if booking is None:
                continue
            out.append({
                "code": "store_said_no" if booking.type == "storage" else "truck_said_no",
                "name": booking.provider_name, "qty_q": _r(booking.quantity_q), "reason": "", "ts": event.ts,
            })
        for c in self.consignments:
            if not any(i.lot_id == lot.lot_id for i in c.items):
                continue
            for o in self.orders:
                if o.consignment_id == c.consignment_id and o.status == "REJECTED":
                    out.append({"code": "buyer_said_no", "name": o.buyer_name, "qty_q": _r(o.agreed_qty_q), "reason": o.terms, "ts": o.updated_at})
        out.sort(key=lambda n: str(n["ts"]), reverse=True)
        return out[:3]

    # ---------------------------------------------------------------- whole crop
    def crop(self, lot: Any, full: bool = True) -> Dict[str, Any]:
        stock = inv.get_inventory_lot(lot.lot_id)
        open_q = float(stock.available_qty_q) if stock is not None else float(lot.quantity_q)
        selling = self._group_parts(lot) + [
            self._rescue_part(lot, op) for op in self.rescues if op.lot_id == lot.lot_id and op.status != "CANCELLED"
        ]
        stores = self._store_parts(lot)
        trucks = self._truck_parts(lot)
        on_truck = sum(p["qty_q"] for p in trucks if p["state"] != "done")
        undecided = max(0.0, round(open_q - on_truck, 2))
        held = next((p for p in selling if p["kind"] == "unsafe" and p["state"] == "held"), None)
        if held is not None:
            undecided = 0.0

        parts = selling + trucks + stores
        order = {"your_answer": 0, "held": 1, "moving": 2, "done": 3}
        parts.sort(key=lambda p: order.get(p["state"], 4))

        plan_rec = ws.get_farmer_plan(lot.lot_id)
        plan = None
        if plan_rec is not None and undecided > 1e-6:
            plan = {
                "intent": "store" if "store" in plan_rec.action_type.lower() else "sell",
                "place": {**self.place(lot, plan_rec.option_id or plan_rec.target_market, name=plan_rec.buyer_name), "name": plan_rec.buyer_name or ""},
                "place_id": plan_rec.option_id or plan_rec.target_market,
                "days": plan_rec.hold_days,
                "rate_inr_q": _r(plan_rec.expected_gross_inr / lot.quantity_q) if lot.quantity_q and plan_rec.expected_gross_inr else None,
                "net_inr": _r(plan_rec.expected_net_inr * min(1.0, undecided / max(lot.quantity_q, 0.01))),
                "saved_ts": _iso(plan_rec.confirmed_at),
            }

        in_store = next((p for p in stores if p.get("phase") in ("in", "leaving")), None)
        hours_left = round(float(lot.effective_rsl_hours or lot.rsl_hours or 0.0), 1)
        head = self._headline(parts, stores, undecided, plan, in_store, hours_left)
        due = sum(float(p["money"].get("left_inr") or 0.0) for p in selling if p["money"].get("certainty") == "final")
        paid = sum(float(p["money"].get("paid_inr") or 0.0) for p in selling)
        out: Dict[str, Any] = {
            "lot_id": lot.lot_id, "crop": lot.crop, "grade": lot.grade, "qty_q": _r(lot.quantity_q),
            "farmer_name": lot.farmer_name, "village": lot.village,
            "harvest_ts": _iso(lot.harvest_ts),
            "hours_left": hours_left, "risk": lot.risk_status, "keep": lot.storage_tier,
            "open_q": _r(open_q), "undecided_q": _r(undecided),
            "at": {**in_store["place"], "until": in_store["until"]} if in_store is not None else None,
            "plan": plan, "parts": parts, "headline": head,
            "news": self._news(lot) if full or undecided > 1e-6 else [],
            "money": {"due_inr": _r(due), "paid_inr": _r(paid)},
        }
        if full:
            out["story"] = [
                {"type": e.event_type, "ts": _iso(e.ts), "role": e.actor_role, "entity": e.entity_type}
                for e in reversed(ws.list_events(lot_id=lot.lot_id, limit=80))
            ]
        return out

    @staticmethod
    def _headline(
        parts: List[Dict[str, Any]], stores: List[Dict[str, Any]], undecided: float, plan: Optional[Dict[str, Any]],
        in_store: Optional[Dict[str, Any]], hours_left: float,
    ) -> Dict[str, Any]:
        """The one next thing for the farmer. yours=True means the farmer has to do something."""
        ask = next((p for p in parts if p["state"] == "your_answer"), None)
        if ask is not None:
            return {"code": "answer", "part_id": ask["part_id"], "yours": True}
        held = next((p for p in parts if p["state"] == "held"), None)
        if held is not None:
            return {"code": "safety_hold", "part_id": held["part_id"], "yours": False}
        if undecided > 1e-6:
            asked_store = next((p for p in stores if p.get("phase") in ("asked", "yes")), None)
            if asked_store is not None:
                if asked_store["phase"] == "yes":
                    return {"code": "bring_to_store", "part_id": asked_store["part_id"], "yours": True}
                return {"code": "wait", "part_id": asked_store["part_id"], "yours": False}
            if in_store is not None:
                until = _parse(in_store.get("until"))
                soon = until is not None and until - datetime.now(timezone.utc) < timedelta(days=1)
                return {"code": "store_ending" if soon else "in_store", "part_id": in_store["part_id"], "yours": soon}
            if plan is not None:
                return {"code": "book_store" if plan["intent"] == "store" else "book_truck", "yours": True}
            return {"code": "choose", "yours": True, "urgent": hours_left <= 24}
        moving = next((p for p in parts if p["state"] == "moving" and p["kind"] != "store"), None)
        if moving is not None:
            return {"code": "money_due" if moving["now"] == "money_paid" else "wait", "part_id": moving["part_id"], "yours": False}
        return {"code": "finished", "yours": False}


def track_crop(state_mgr: Any, lot: Any) -> Dict[str, Any]:
    return CropBook(state_mgr, farmer_id=lot.farmer_id).crop(lot, full=True)


def farmer_crops(state_mgr: Any, farmer_id: str) -> List[Dict[str, Any]]:
    """Every harvest of one farmer, the ones that need an answer first."""
    book = CropBook(state_mgr, farmer_id=farmer_id)
    rows = [
        book.crop(lot, full=False)
        for lot in list(state_mgr.lots.values())
        if lot.is_real_batch and lot.farmer_id == farmer_id
    ]
    rank = {"answer": 0, "safety_hold": 1, "choose": 2, "bring_to_store": 3, "store_ending": 3, "book_truck": 4, "book_store": 4,
            "wait": 5, "in_store": 5, "money_due": 6, "finished": 9}
    rows.sort(key=lambda c: (rank.get(c["headline"]["code"], 7), c["hours_left"] if c["headline"]["code"] == "choose" else 0,
                             -(_parse(c["harvest_ts"]) or datetime.min.replace(tzinfo=timezone.utc)).timestamp()))
    return rows

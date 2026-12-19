"""Sell Together (Corridor Clearing) round lifecycle: preview, offers, consent, re-plan and commit.

Lifecycle: PENDING_ACCEPTANCE -> AGREED -> COMMITTED, with ABSTAINED, EXPIRED, CANCELLED,
SUPERSEDED as terminal alternatives. Declining or removing a lot triggers a re-plan for the
remaining participants; anyone whose terms get worse must accept again (no silent changes).

Rounds are persisted as JSON in the active (prod or demo) SQLite workflow database.
"""
from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException

import workflow_store as ws
from engines import corridor_clearing as cc
from engines.collective_engine import discover_collective_candidates

_LOCK = threading.RLock()
OFFER_TTL_HOURS = 6
ACTIVE_STATUSES = ("PENDING_ACCEPTANCE", "AGREED")
TERMINAL_STATUSES = ("COMMITTED", "ABSTAINED", "EXPIRED", "CANCELLED", "SUPERSEDED")
#: An unchanged option whose estimate drops by at most this much keeps its acceptance
#: (estimate noise from live decay/weather between the offer and a re-plan).
ESTIMATE_NOISE_INR = 20.0
CROPS = ("tomato", "onion", "potato")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat()


# ---------------------------------------------------------------------------
# Persistence
# ---------------------------------------------------------------------------

def _connect() -> sqlite3.Connection:
    db_file = ws.active_db_path()
    db_file.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_file), timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS clearing_rounds (
            round_id TEXT PRIMARY KEY,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            payload TEXT NOT NULL
        )
        """
    )
    return conn


def _save(rnd: Dict[str, Any]) -> Dict[str, Any]:
    rnd["updated_at"] = _iso(_now())
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO clearing_rounds (round_id, status, created_at, updated_at, payload)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(round_id) DO UPDATE SET status = excluded.status,
                updated_at = excluded.updated_at, payload = excluded.payload
            """,
            (rnd["round_id"], rnd["status"], rnd["created_at"], rnd["updated_at"], json.dumps(rnd, ensure_ascii=False)),
        )
    return rnd


def _load(round_id: str) -> Optional[Dict[str, Any]]:
    with _connect() as conn:
        row = conn.execute("SELECT payload FROM clearing_rounds WHERE round_id = ?", (round_id,)).fetchone()
    return json.loads(row["payload"]) if row else None


def _load_all(limit: int = 20) -> List[Dict[str, Any]]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT payload FROM clearing_rounds ORDER BY created_at DESC LIMIT ?", (int(limit),)
        ).fetchall()
    return [json.loads(r["payload"]) for r in rows]


def _event(rnd: Dict[str, Any], kind: str, detail: str, actor: Optional[Dict[str, Any]] = None) -> None:
    rnd.setdefault("events", []).append({
        "ts": _iso(_now()),
        "type": kind,
        "detail": detail,
        "actor_role": (actor or {}).get("role"),
        "actor_id": (actor or {}).get("actor_id"),
    })


def _expire_if_due(rnd: Dict[str, Any]) -> bool:
    if rnd["status"] in ACTIVE_STATUSES and rnd.get("expires_at"):
        if _now() > datetime.fromisoformat(rnd["expires_at"]):
            rnd["status"] = "EXPIRED"
            _event(rnd, "EXPIRED", "Offer window closed before every participant accepted; everyone keeps their own plan.")
            return True
    return False


def _fresh(rnd: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if rnd is not None and _expire_if_due(rnd):
        _save(rnd)
    return rnd


# ---------------------------------------------------------------------------
# Participants
# ---------------------------------------------------------------------------

def _eligible_lots(state_mgr: Any, crop: Optional[str]) -> Tuple[Dict[str, float], List[Dict[str, Any]]]:
    disc = discover_collective_candidates(state_mgr, crop=crop)
    avail = {lot["lot_id"]: float(lot["available_qty_q"]) for grp in disc["compatible_groups"] for lot in grp["lots"]}
    return avail, list(disc.get("excluded_lots", []))


def _build(state_mgr: Any, lot_ids: List[str], avail: Dict[str, float]) -> Tuple[List[cc.Participant], List[Dict[str, Any]]]:
    parts: List[cc.Participant] = []
    dropped: List[Dict[str, Any]] = []
    for lot_id in lot_ids:
        lot = state_mgr.lots.get(lot_id)
        if lot is None or lot_id not in avail:
            dropped.append({"lot_id": lot_id, "reason": "Lot is no longer open (sold, moved, reserved or unsafe)."})
            continue
        try:
            p = cc.build_participant(state_mgr, lot, avail[lot_id])
        except Exception as exc:  # pragma: no cover - defensive: never break the round on one lot
            dropped.append({"lot_id": lot_id, "reason": f"Could not evaluate options: {exc}"})
            continue
        if p is None:
            dropped.append({"lot_id": lot_id, "reason": "No safe independent plan is available for this lot."})
            continue
        parts.append(p)
    return parts, dropped


def _externals(rnd: Dict[str, Any]) -> List[cc.ExternalFlow]:
    out: List[cc.ExternalFlow] = []
    for o in rnd.get("opted_out", []):
        if o.get("market_id") is None:
            continue
        out.append(cc.ExternalFlow(
            lot_id=o["lot_id"],
            crop=o["crop"],
            quantity_q=float(o["quantity_q"]),
            market_key=(o["market_id"], o["crop"], int(o.get("sale_day", 0))),
        ))
    return out


def _opt_out_entry(p_view: Dict[str, Any], status: str, reason: str, market_ids: set) -> Dict[str, Any]:
    ind = p_view["independent"]
    is_market = ind["action"] in ("SELL_NOW", "STORE_THEN_SELL") and ind["target_market"] in market_ids
    return {
        "lot_id": p_view["lot_id"],
        "farmer_id": p_view["farmer_id"],
        "farmer_name": p_view["farmer_name"],
        "crop": p_view["crop"],
        "quantity_q": p_view["quantity_q"],
        "status": status,
        "reason": reason,
        "keeps_plan": ind["label"],
        "keeps_option": {k: ind.get(k) for k in ("option_id", "action", "label", "target_market", "target_name", "storage_tier", "hold_days")},
        "market_id": ind["target_market"] if is_market else None,
        "sale_day": ind["hold_days"] if is_market else None,
        "ts": _iso(_now()),
    }


def _merge_participants(old: List[Dict[str, Any]], new: List[Dict[str, Any]], offer: bool) -> Tuple[List[Dict[str, Any]], int]:
    """Carry acceptance only when terms did not get worse; returns (rows, number needing re-consent)."""
    by_lot = {p["lot_id"]: p for p in old}
    rows: List[Dict[str, Any]] = []
    reconsent = 0
    for p in new:
        prev = by_lot.get(p["lot_id"])
        response = "PENDING"
        terms_changed = False
        if offer and prev is not None and prev.get("response") == "ACCEPTED":
            same_option = prev["together"]["option_id"] == p["together"]["option_id"]
            prev_final = float(prev.get("final_inr") or 0.0)
            new_final = float(p.get("final_inr") or 0.0)
            if same_option and new_final >= prev_final - ESTIMATE_NOISE_INR:
                response = "ACCEPTED"
            else:
                terms_changed = True
                reconsent += 1
        p["response"] = response if offer else "NOT_OFFERED"
        p["responded_at"] = prev.get("responded_at") if (prev and response == "ACCEPTED") else None
        p["terms_changed"] = terms_changed
        rows.append(p)
    return rows, reconsent


def _apply_result(rnd: Dict[str, Any], result: Dict[str, Any]) -> None:
    offer = result["outcome"] == "OFFER"
    rows, reconsent = _merge_participants(rnd.get("participants", []), result["participants"], offer)
    rnd["participants"] = rows
    rnd["outcome"] = result["outcome"]
    rnd["abstain_reason"] = result.get("abstain_reason")
    rnd["totals"] = result.get("totals")
    rnd["market_flows"] = result.get("market_flows", [])
    rnd["solver"] = result.get("solver")
    rnd["scenario"] = result.get("scenario")
    rnd["disclaimers"] = result.get("disclaimers", [])
    rnd["baseline_overbooked"] = result.get("baseline_overbooked", [])
    rnd["allocation_rule"] = result.get("allocation_rule")
    rnd["reconsent_needed"] = reconsent
    if offer:
        rnd["status"] = "AGREED" if rows and all(p["response"] == "ACCEPTED" for p in rows) else "PENDING_ACCEPTANCE"
        rnd["expires_at"] = _iso(_now() + timedelta(hours=OFFER_TTL_HOURS))
    else:
        rnd["status"] = "ABSTAINED"


def _notify_participants(rnd: Dict[str, Any], only_changed: bool = False) -> None:
    try:
        import notification_service as ntf
    except Exception:  # pragma: no cover
        return
    for p in rnd.get("participants", []):
        if p.get("response") != "PENDING" or (only_changed and not p.get("terms_changed")):
            continue
        gain = float(p.get("gain_inr") or 0.0)
        try:
            ntf.emit_notification(
                category="collective_consent_request",
                recipient_role="farmer",
                recipient_org_id=p["farmer_id"],
                title="Sell Together offer" + (" (updated)" if p.get("terms_changed") else ""),
                message=f"Plan your {p['quantity_q']}q {p['crop']} with nearby farmers: estimated +₹{gain:,.0f} vs selling alone. Review and accept or say no.",
                message_mr=f"तुमचे {p['quantity_q']} क्विंटल पीक इतर शेतकऱ्यांसोबत विका: एकट्यापेक्षा अंदाजे +₹{gain:,.0f}. स्वीकारा किंवा नाही म्हणा.",
                message_hi=f"अपनी {p['quantity_q']} क्विंटल फसल अन्य किसानों के साथ बेचें: अकेले से अनुमानित +₹{gain:,.0f}. स्वीकार करें या मना करें।",
                priority="HIGH",
                entity_type="clearing_round",
                entity_id=rnd["round_id"],
                action_url="/together",
                dedupe_key=f"clearing:{rnd['round_id']}:{p['lot_id']}:v{rnd['version']}",
            )
        except Exception:  # pragma: no cover - notifications must never break the round
            continue


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def _validate_crop(crop: Optional[str]) -> Optional[str]:
    if crop in (None, "", "all"):
        return None
    c = str(crop).strip().lower()
    if c not in CROPS:
        raise HTTPException(status_code=422, detail=f"Unsupported crop '{crop}'. Allowed: all, {', '.join(CROPS)}.")
    return c


def _compute(state_mgr: Any, crop: Optional[str], crowding: Optional[str], room_scale: Optional[float]) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    crop = _validate_crop(crop)
    try:
        cc.normalize_scenario(crowding, room_scale)
    except cc.ClearingInputError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    avail, excluded = _eligible_lots(state_mgr, crop)
    parts, dropped = _build(state_mgr, sorted(avail), avail)
    result = cc.compute_clearing(state_mgr, parts, crowding=crowding, room_scale=room_scale)
    lots_by_id = state_mgr.lots
    for d in dropped:
        lot = lots_by_id.get(d["lot_id"])
        excluded.append({
            "lot_id": d["lot_id"],
            "farmer_name": getattr(lot, "farmer_name", ""),
            "crop": getattr(lot, "crop", ""),
            "reason": d["reason"],
        })
    return result, excluded


def preview(state_mgr: Any, crop: Optional[str], crowding: Optional[str], room_scale: Optional[float]) -> Dict[str, Any]:
    """Read-only: compute what a round would offer right now. Nothing is saved or reserved."""
    result, excluded = _compute(state_mgr, crop, crowding, room_scale)
    rows = [{**p, "response": "PREVIEW", "terms_changed": False, "responded_at": None} for p in result["participants"]]
    return {
        "round_id": None,
        "status": "PREVIEW",
        "version": 0,
        "crop": _validate_crop(crop) or "all",
        **{k: result.get(k) for k in ("outcome", "abstain_reason", "totals", "market_flows", "solver", "scenario", "disclaimers", "baseline_overbooked", "allocation_rule")},
        "participants": rows,
        "opted_out": [],
        "excluded_lots": excluded,
        "events": [],
    }


def create_round(state_mgr: Any, crop: Optional[str], crowding: Optional[str], room_scale: Optional[float], actor: Dict[str, Any]) -> Dict[str, Any]:
    with _LOCK:
        result, excluded = _compute(state_mgr, crop, crowding, room_scale)
        for old in _load_all(limit=50):
            if old["status"] in ACTIVE_STATUSES:
                old["status"] = "SUPERSEDED"
                _event(old, "SUPERSEDED", "A newer Sell Together round replaced this one.", actor)
                _save(old)
        now = _now()
        rnd: Dict[str, Any] = {
            "round_id": f"CLR-{uuid.uuid4().hex[:8].upper()}",
            "status": "PENDING_ACCEPTANCE",
            "version": 1,
            "crop": _validate_crop(crop) or "all",
            "created_at": _iso(now),
            "updated_at": _iso(now),
            "expires_at": None,
            "created_by": {"actor_id": actor.get("actor_id"), "role": actor.get("role")},
            "params": {"crowding": result["scenario"]["crowding"], "room_scale": result["scenario"]["room_scale"]},
            "participants": [],
            "opted_out": [],
            "excluded_lots": excluded,
            "events": [],
            "committed_at": None,
        }
        _apply_result(rnd, result)
        if rnd["status"] == "ABSTAINED":
            _event(rnd, "ABSTAINED", rnd.get("abstain_reason") or "No offer made.", actor)
        else:
            t = rnd["totals"] or {}
            _event(
                rnd,
                "OFFERED",
                f"Planned {t.get('participants', 0)} lots together: +₹{t.get('surplus_inr', 0):,.0f} extra value, {t.get('lots_moved', 0)} lots change plan.",
                actor,
            )
        _save(rnd)
        if rnd["status"] != "ABSTAINED":
            _notify_participants(rnd)
        return rnd


def get_round(round_id: str) -> Dict[str, Any]:
    with _LOCK:
        rnd = _fresh(_load(round_id))
    if rnd is None:
        raise HTTPException(status_code=404, detail=f"Sell Together round '{round_id}' not found.")
    return rnd


def list_rounds(limit: int = 20) -> List[Dict[str, Any]]:
    with _LOCK:
        rows = _load_all(limit=limit)
        for r in rows:
            _fresh(r)
    return rows


def _replan(state_mgr: Any, rnd: Dict[str, Any], actor: Dict[str, Any], why: str) -> None:
    lot_ids = [p["lot_id"] for p in rnd["participants"]]
    avail, _ = _eligible_lots(state_mgr, rnd["crop"] if rnd["crop"] != "all" else None)
    parts, dropped = _build(state_mgr, lot_ids, avail)
    market_ids = {m.market_id for m in state_mgr.markets}
    by_lot = {p["lot_id"]: p for p in rnd["participants"]}
    for d in dropped:
        prev = by_lot.get(d["lot_id"])
        if prev is not None:
            rnd["opted_out"].append(_opt_out_entry(prev, "REMOVED", d["reason"], market_ids))
    result = cc.compute_clearing(
        state_mgr,
        parts,
        externals=_externals(rnd),
        crowding=rnd["params"]["crowding"],
        room_scale=rnd["params"]["room_scale"],
    )
    rnd["version"] = int(rnd.get("version", 1)) + 1
    _apply_result(rnd, result)
    if rnd["status"] == "ABSTAINED":
        _event(rnd, "ABSTAINED", f"{why} Re-plan: {rnd.get('abstain_reason')}", actor)
    else:
        t = rnd["totals"] or {}
        _event(
            rnd,
            "REPLANNED",
            f"{why} Re-planned {t.get('participants', 0)} lots: +₹{t.get('surplus_inr', 0):,.0f}; "
            f"{rnd.get('reconsent_needed', 0)} farmer(s) asked to accept updated terms.",
            actor,
        )


def _require_open(rnd: Dict[str, Any]) -> None:
    if rnd["status"] not in ACTIVE_STATUSES:
        raise HTTPException(
            status_code=409,
            detail=f"This Sell Together round is {rnd['status'].replace('_', ' ').lower()} and can no longer be changed.",
        )


def respond(state_mgr: Any, round_id: str, lot_id: str, decision: str, version: int, actor: Dict[str, Any]) -> Dict[str, Any]:
    decision = (decision or "").upper()
    if decision not in ("ACCEPT", "DECLINE"):
        raise HTTPException(status_code=422, detail="Decision must be ACCEPT or DECLINE.")
    with _LOCK:
        rnd = _fresh(_load(round_id))
        if rnd is None:
            raise HTTPException(status_code=404, detail=f"Sell Together round '{round_id}' not found.")
        part = next((p for p in rnd.get("participants", []) if p["lot_id"] == lot_id), None)
        if part is None:
            raise HTTPException(status_code=404, detail=f"Lot '{lot_id}' is not part of this offer.")
        if actor.get("role") != "farmer" or part["farmer_id"] != actor.get("farmer_ctx_id"):
            raise HTTPException(status_code=403, detail="Only the farmer who owns this harvest can accept or decline its offer.")
        _require_open(rnd)
        if int(version) != int(rnd["version"]):
            raise HTTPException(status_code=409, detail="This offer was just updated. Please review the new terms and try again.")
        if decision == "ACCEPT":
            if part["response"] != "ACCEPTED":
                part["response"] = "ACCEPTED"
                part["responded_at"] = _iso(_now())
                part["terms_changed"] = False
                _event(rnd, "ACCEPTED", f"{part['farmer_name']} accepted the offer for {lot_id}.", actor)
            if all(p["response"] == "ACCEPTED" for p in rnd["participants"]):
                rnd["status"] = "AGREED"
                _event(rnd, "AGREED", "Every participant accepted. Ready to confirm plans.", actor)
            return _save(rnd)
        # DECLINE: keep own plan, re-plan the rest (their volume still counts as market inflow)
        market_ids = {m.market_id for m in state_mgr.markets}
        rnd["participants"] = [p for p in rnd["participants"] if p["lot_id"] != lot_id]
        rnd["opted_out"].append(_opt_out_entry(part, "DECLINED", "Farmer chose to keep their own plan.", market_ids))
        _event(rnd, "DECLINED", f"{part['farmer_name']} said no for {lot_id} and keeps their own plan.", actor)
        _replan(state_mgr, rnd, actor, f"{part['farmer_name']} declined.")
        _save(rnd)
        if rnd["status"] in ACTIVE_STATUSES:
            _notify_participants(rnd, only_changed=True)
        return rnd


def remove_lot(state_mgr: Any, round_id: str, lot_id: str, reason: str, actor: Dict[str, Any]) -> Dict[str, Any]:
    reason = (reason or "").strip() or "Removed by coordinator (farmer unreachable or lot unavailable)."
    if len(reason) > 300:
        raise HTTPException(status_code=422, detail="Reason must be 300 characters or fewer.")
    with _LOCK:
        rnd = _fresh(_load(round_id))
        if rnd is None:
            raise HTTPException(status_code=404, detail=f"Sell Together round '{round_id}' not found.")
        _require_open(rnd)
        part = next((p for p in rnd["participants"] if p["lot_id"] == lot_id), None)
        if part is None:
            raise HTTPException(status_code=404, detail=f"Lot '{lot_id}' is not part of this offer.")
        market_ids = {m.market_id for m in state_mgr.markets}
        rnd["participants"] = [p for p in rnd["participants"] if p["lot_id"] != lot_id]
        rnd["opted_out"].append(_opt_out_entry(part, "REMOVED", reason, market_ids))
        _event(rnd, "REMOVED", f"{lot_id} removed: {reason}", actor)
        _replan(state_mgr, rnd, actor, f"{lot_id} removed.")
        _save(rnd)
        if rnd["status"] in ACTIVE_STATUSES:
            _notify_participants(rnd, only_changed=True)
        return rnd


def cancel_round(round_id: str, actor: Dict[str, Any]) -> Dict[str, Any]:
    with _LOCK:
        rnd = _fresh(_load(round_id))
        if rnd is None:
            raise HTTPException(status_code=404, detail=f"Sell Together round '{round_id}' not found.")
        _require_open(rnd)
        rnd["status"] = "CANCELLED"
        _event(rnd, "CANCELLED", "Coordinator cancelled the round; everyone keeps their own plan.", actor)
        return _save(rnd)


def _action_type(action: str) -> str:
    return {"SELL_NOW": "sell_now", "STORE_THEN_SELL": "store_then_sell", "PROCESS": "process"}.get(action, action.lower())


def commit_round(state_mgr: Any, round_id: str, actor: Dict[str, Any]) -> Dict[str, Any]:
    """Re-validate every agreed lot and capacity, then confirm all plans together (all or nothing)."""
    import workflow_service as wsvc
    from workflow_models import FarmerPlanConfirmRequest

    with _LOCK:
        rnd = _fresh(_load(round_id))
        if rnd is None:
            raise HTTPException(status_code=404, detail=f"Sell Together round '{round_id}' not found.")
        if rnd["status"] == "COMMITTED":
            return rnd  # idempotent
        if rnd["status"] != "AGREED":
            raise HTTPException(status_code=409, detail="Plans can be confirmed only after every participant has accepted.")

        # 1. Re-validate (nothing is written until every check passes)
        avail, _ = _eligible_lots(state_mgr, rnd["crop"] if rnd["crop"] != "all" else None)
        problems: List[str] = []
        proc_use: Dict[str, float] = {}
        tier_use: Dict[str, float] = {}
        for p in rnd["participants"]:
            lot_id = p["lot_id"]
            if lot_id not in avail or avail[lot_id] + 1e-6 < float(p["quantity_q"]):
                problems.append(f"{lot_id} no longer has {p['quantity_q']}q open.")
                continue
            report = state_mgr.get_lot_decisions(lot_id)
            opt = next((o for o in report.options if o.option_id == p["together"]["option_id"]), None)
            if opt is None or opt.blocked:
                problems.append(f"{lot_id}: the agreed option is no longer safe or available.")
                continue
            if opt.action == "PROCESS":
                proc_use[opt.target_market] = proc_use.get(opt.target_market, 0.0) + float(p["quantity_q"])
            elif opt.action == "STORE_THEN_SELL" and opt.storage_tier:
                lot = state_mgr.lots[lot_id]
                already = str(getattr(lot.location, "node_id", "")).startswith("HUB") and lot.storage_tier == opt.storage_tier
                if not already:
                    tier_use[opt.storage_tier] = tier_use.get(opt.storage_tier, 0.0) + float(p["quantity_q"])
        caps = {b.buyer_id: float(b.intake_capacity_q) for b in state_mgr.secondary_buyers}
        for k, v in proc_use.items():
            if v > caps.get(k, 0.0) + 1e-6:
                problems.append(f"Processor {k} can now take only {caps.get(k, 0.0):.0f}q (needs {v:.0f}q).")
        free: Dict[str, float] = {}
        for hub in state_mgr.hubs:
            for ch in hub.chambers:
                a = ch.available_q if ch.available_q is not None else ch.capacity_q - ch.occupied_q - ch.reserved_q
                free[ch.storage_tier] = free.get(ch.storage_tier, 0.0) + max(0.0, float(a))
        for k, v in tier_use.items():
            if v > free.get(k, 0.0) + 1e-6:
                problems.append(f"{k} storage now has only {free.get(k, 0.0):.0f}q free (needs {v:.0f}q).")

        if problems:
            _event(rnd, "REPLAN_REQUIRED", "Conditions changed before confirmation: " + " ".join(problems), actor)
            _replan(state_mgr, rnd, actor, "Conditions changed before confirmation.")
            _save(rnd)
            if rnd["status"] in ACTIVE_STATUSES:
                _notify_participants(rnd, only_changed=True)
            raise HTTPException(
                status_code=409,
                detail="Conditions changed since farmers accepted (" + " ".join(problems) + ") The plan was updated and affected farmers must accept again.",
            )

        # 2. Apply: confirm each farmer's agreed plan through the existing plan workflow
        market_ids = {m.market_id for m in state_mgr.markets}
        for p in rnd["participants"]:
            tg = p["together"]
            is_market = tg["target_market"] in market_ids
            req = FarmerPlanConfirmRequest(
                option_id=tg["option_id"],
                action_type=_action_type(tg["action"]),
                label=f"Sell Together: {tg['label']}",
                buyer_name="" if is_market else tg.get("target_name", ""),
                target_market=tg["target_market"] if is_market else "",
                storage_tier=tg.get("storage_tier") or "ambient",
                hold_days=int(tg.get("hold_days") or 0),
                expected_net_inr=float(p.get("final_inr") or 0.0),
                data_source="ShelfZero Sell Together (Corridor Clearing, risk-adjusted estimate)",
                data_date=_now().date().isoformat(),
                request_collection=False,
            )
            wsvc.confirm_farmer_plan(
                state_mgr,
                p["lot_id"],
                req,
                actor_id=actor.get("org_id") or actor.get("actor_id") or "",
                actor_role=actor.get("role") or "operator",
            )
            p["response"] = "COMMITTED"
        rnd["status"] = "COMMITTED"
        rnd["committed_at"] = _iso(_now())
        rnd["settlement_ledger"] = [
            {"lot_id": p["lot_id"], "farmer_id": p["farmer_id"], "transfer_inr": p.get("transfer_inr"), "status": "PENDING_SETTLEMENT"}
            for p in rnd["participants"]
        ]
        _event(rnd, "COMMITTED", f"Confirmed {len(rnd['participants'])} agreed plans. Cooperation transfers recorded for settlement (net ₹0).", actor)
        _save(rnd)
        try:
            import notification_service as ntf

            for p in rnd["participants"]:
                ntf.emit_notification(
                    category="settlement_update",
                    recipient_role="farmer",
                    recipient_org_id=p["farmer_id"],
                    title="Sell Together plan confirmed",
                    message=f"Your plan for {p['lot_id']} is confirmed: {p['together']['label']}.",
                    message_mr=f"{p['lot_id']} साठी तुमची योजना निश्चित झाली आहे.",
                    message_hi=f"{p['lot_id']} के लिए आपकी योजना पक्की हो गई है।",
                    priority="MEDIUM",
                    entity_type="clearing_round",
                    entity_id=rnd["round_id"],
                    action_url="/together",
                    dedupe_key=f"clearing_commit:{rnd['round_id']}:{p['lot_id']}",
                )
        except Exception:  # pragma: no cover
            pass
        return rnd


def farmer_offers(farmer_id: str, limit: int = 10) -> List[Dict[str, Any]]:
    """Farmer-safe view: only the farmer's own lots and round-level counts (no one else's money)."""
    out: List[Dict[str, Any]] = []
    for rnd in list_rounds(limit=limit):
        mine = [p for p in rnd.get("participants", []) if p["farmer_id"] == farmer_id]
        mine_out = [o for o in rnd.get("opted_out", []) if o["farmer_id"] == farmer_id]
        if not mine and not mine_out:
            continue
        if rnd["status"] in ("SUPERSEDED",):
            continue
        parts = rnd.get("participants", [])
        out.append({
            "round_id": rnd["round_id"],
            "status": rnd["status"],
            "version": rnd["version"],
            "outcome": rnd.get("outcome"),
            "abstain_reason": rnd.get("abstain_reason"),
            "expires_at": rnd.get("expires_at"),
            "created_at": rnd["created_at"],
            "committed_at": rnd.get("committed_at"),
            "participant_count": len(parts),
            "accepted_count": sum(1 for p in parts if p.get("response") in ("ACCEPTED", "COMMITTED")),
            "network_extra_inr": (rnd.get("totals") or {}).get("surplus_inr"),
            "crowding": (rnd.get("params") or {}).get("crowding"),
            "my_lots": [
                {k: p.get(k) for k in ("lot_id", "crop", "grade", "quantity_q", "independent", "together", "moved", "transfer_inr", "final_inr", "gain_inr", "response", "terms_changed", "responded_at")}
                for p in mine
            ],
            "my_opted_out": [
                {k: o.get(k) for k in ("lot_id", "crop", "quantity_q", "status", "reason", "keeps_plan", "keeps_option")}
                for o in mine_out
            ],
            "disclaimers": rnd.get("disclaimers", []),
        })
    return out

"""P3.3 Unified Notification & Alert Center + P3.9 Audit & Governance Store."""
from __future__ import annotations

import json
import os
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import workflow_store as wf

NOTIFICATION_CATEGORIES = (
    "lot_freshness_risk",
    "storage_condition_warning",
    "storage_booking_update",
    "buyer_offer_order",
    "collective_consent_request",
    "transport_update",
    "trip_disruption",
    "surplus_rescue_opportunity",
    "weather_warning",
    "settlement_update",
    "administrative_incident",
)

PRIORITY_RANK = {"LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_external_delivery_config() -> Dict[str, Any]:
    """Never fabricate external delivery channels unless real provider secrets are configured."""
    wa_configured = bool(
        os.environ.get("WHATSAPP_CLOUD_TOKEN", "").strip()
        and os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "").strip()
    )
    sms_configured = bool(os.environ.get("SMS_PROVIDER_API_KEY", "").strip())
    return {
        "in_app_enabled": True,
        "external_whatsapp_enabled": wa_configured,
        "external_sms_enabled": sms_configured,
        "disclosure": (
            "External WhatsApp/SMS configured"
            if (wa_configured or sms_configured)
            else "In-app notification center active only. No external WhatsApp/SMS provider credentials configured; simulated WhatsApp messages are NOT sent externally."
        ),
    }


def _infer_action_url(entity_type: str, entity_id: str, category: str) -> str:
    et = (entity_type or "").lower()
    cat = (category or "").lower()
    eid = (entity_id or "").strip()
    if cat == "surplus_rescue_opportunity" or et == "rescue":
        return f"/rescue?lot={eid}" if eid else "/rescue"
    if et == "lot" and eid:
        return f"/passport/{eid}"
    if et in ("storage_booking", "chamber"):
        return "/storage/bookings"
    if et in ("trip", "transport_trip", "truck"):
        return "/transport/trips"
    if et in ("buyer_order", "consignment", "order"):
        return "/buyer"
    if et == "collective":
        return "/collectives"
    if et == "settlement":
        return "/aggregator"
    return ""


def _serialize_notification(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    if not d.get("status"):
        if int(d.get("archived") or 0) == 1 and d.get("expires_at") and str(d["expires_at"]) < _now_iso():
            d["status"] = "EXPIRED"
        elif d.get("read_at"):
            d["status"] = "ACKNOWLEDGED"
        else:
            d["status"] = "ACTIVE"
    if not d.get("action_url"):
        d["action_url"] = _infer_action_url(
            str(d.get("entity_type") or ""),
            str(d.get("entity_id") or ""),
            str(d.get("category") or ""),
        )
    return d


def emit_notification(
    *,
    category: str,
    recipient_role: str,
    recipient_org_id: str,
    recipient_actor_id: str = "",
    title: str,
    message: str,
    message_mr: str = "",
    message_hi: str = "",
    priority: str = "MEDIUM",
    entity_type: str = "",
    entity_id: str = "",
    event_ref: str = "",
    action_url: Optional[str] = None,
    dedupe_key: Optional[str] = None,
    update_existing_on_conflict: bool = False,
    ttl_hours: int = 168,
) -> Dict[str, Any]:
    """Create a notification idempotently with strict org targeting & honest external status."""
    cat = category if category in NOTIFICATION_CATEGORIES else "administrative_incident"
    prio = priority.upper() if priority.upper() in PRIORITY_RANK else "MEDIUM"
    nid = f"NTF-{uuid.uuid4().hex[:10].upper()}"
    now = datetime.now(timezone.utc)
    expires_at = (now + timedelta(hours=max(1, ttl_hours))).isoformat()
    key = dedupe_key or f"{cat}:{recipient_role}:{recipient_org_id}:{entity_type}:{entity_id}:{event_ref or title}"
    resolved_action_url = action_url if action_url is not None else _infer_action_url(entity_type, entity_id, cat)
    ext_cfg = get_external_delivery_config()
    ext_status = "provider_ready" if ext_cfg["external_whatsapp_enabled"] else "not_configured"

    with wf._connect() as conn:
        # Check user preference for actor if known
        target_actor = recipient_actor_id or recipient_org_id
        pref = conn.execute(
            "SELECT in_app_enabled, min_priority FROM notification_preferences WHERE actor_id = ? AND category = ?",
            (target_actor, cat),
        ).fetchone()
        if pref and int(pref["in_app_enabled"]) == 0:
            return {"skipped_by_preference": True, "dedupe_key": key}
        if pref and PRIORITY_RANK.get(prio, 2) < PRIORITY_RANK.get(str(pref["min_priority"]).upper(), 1):
            return {"skipped_by_min_priority": True, "dedupe_key": key}

        try:
            conn.execute(
                """
                INSERT INTO notifications (
                    notification_id, category, recipient_role, recipient_org_id, recipient_actor_id,
                    title, message, message_mr, message_hi, priority,
                    entity_type, entity_id, event_ref, dedupe_key,
                    status, action_url, acknowledged_at, resolved_at,
                    read_at, archived, expires_at, delivery_channel, external_status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, NULL, NULL, NULL, 0, ?, 'in_app', ?, ?)
                """,
                (
                    nid,
                    cat,
                    recipient_role,
                    recipient_org_id,
                    recipient_actor_id or recipient_org_id,
                    title,
                    message,
                    message_mr or message,
                    message_hi or message,
                    prio,
                    entity_type,
                    entity_id,
                    event_ref,
                    key,
                    resolved_action_url,
                    expires_at,
                    ext_status,
                    now.isoformat(),
                ),
            )
            conn.commit()
        except sqlite3.IntegrityError:
            row = conn.execute("SELECT * FROM notifications WHERE dedupe_key = ?", (key,)).fetchone()
            if row and update_existing_on_conflict and str(row["status"] or "ACTIVE") in ("ACTIVE", "ACKNOWLEDGED"):
                conn.execute(
                    """
                    UPDATE notifications
                    SET category = ?, title = ?, message = ?, message_mr = ?, message_hi = ?,
                        priority = ?, action_url = ?, expires_at = ?
                    WHERE notification_id = ?
                    """,
                    (
                        cat,
                        title,
                        message,
                        message_mr or message,
                        message_hi or message,
                        prio,
                        resolved_action_url,
                        expires_at,
                        row["notification_id"],
                    ),
                )
                conn.commit()
                row = conn.execute("SELECT * FROM notifications WHERE notification_id = ?", (row["notification_id"],)).fetchone()
            return _serialize_notification(row) if row else {"dedupe_key": key, "duplicate": True}

        row = conn.execute("SELECT * FROM notifications WHERE notification_id = ?", (nid,)).fetchone()
        return _serialize_notification(row) if row else {"notification_id": nid}


def archive_expired_notifications() -> int:
    now_iso = _now_iso()
    with wf._connect() as conn:
        cur = conn.execute(
            """
            UPDATE notifications
            SET status = 'EXPIRED', archived = 1
            WHERE status IN ('ACTIVE', 'ACKNOWLEDGED') AND expires_at IS NOT NULL AND expires_at < ?
            """,
            (now_iso,),
        )
        conn.commit()
        return cur.rowcount


def list_notifications_for_actor(
    *,
    role: str,
    org_id: str,
    actor_id: str,
    category: Optional[str] = None,
    status_filter: Optional[str] = None,
    unread_only: bool = False,
    include_archived: bool = False,
) -> List[Dict[str, Any]]:
    archive_expired_notifications()
    sql = "SELECT * FROM notifications WHERE 1=1"
    params: List[Any] = []
    if role != "operator":
        sql += " AND recipient_role = ? AND (recipient_org_id = ? OR recipient_actor_id = ? OR recipient_org_id = '*')"
        params.extend([role, org_id, actor_id])
    else:
        sql += " AND recipient_role IN ('operator', 'all', '*')"
    if category:
        sql += " AND category = ?"
        params.append(category)
    if status_filter and status_filter.upper() in ("ACTIVE", "ACKNOWLEDGED", "RESOLVED", "EXPIRED"):
        sql += " AND UPPER(status) = ?"
        params.append(status_filter.upper())
    if unread_only:
        sql += " AND read_at IS NULL AND status = 'ACTIVE'"
    if not include_archived:
        sql += " AND archived = 0"
    sql += " ORDER BY created_at DESC LIMIT 120"
    with wf._connect() as conn:
        rows = conn.execute(sql, params).fetchall()
    return [_serialize_notification(r) for r in rows]


def mark_notification_read(
    notification_id: str,
    *,
    role: str,
    org_id: str,
    actor_id: str,
    read: Optional[bool] = None,
    archive: Optional[bool] = None,
    status: Optional[str] = None,
) -> Dict[str, Any]:
    with wf._connect() as conn:
        row = conn.execute("SELECT * FROM notifications WHERE notification_id = ?", (notification_id,)).fetchone()
        if row is None:
            raise KeyError(f"Notification '{notification_id}' not found")
        if role != "operator" and row["recipient_org_id"] not in (org_id, actor_id, "*"):
            raise PermissionError("Not authorized to update another organization's notification")
        now_iso = _now_iso()
        cur_status = str(row["status"] or "ACTIVE").upper()
        next_status = status.upper() if status and status.upper() in ("ACTIVE", "ACKNOWLEDGED", "RESOLVED", "EXPIRED") else cur_status
        next_read_at = row["read_at"]
        next_ack = row["acknowledged_at"]
        next_resolved = row["resolved_at"]

        if read is True and status is None and cur_status == "ACTIVE":
            next_status = "ACKNOWLEDGED"
        elif read is False and status is None and cur_status == "ACKNOWLEDGED":
            next_status = "ACTIVE"

        if next_status == "ACKNOWLEDGED":
            next_read_at = next_read_at or now_iso
            next_ack = next_ack or now_iso
        elif next_status == "RESOLVED":
            next_read_at = next_read_at or now_iso
            next_resolved = next_resolved or now_iso
        elif next_status == "ACTIVE":
            if read is False:
                next_read_at = None

        next_arch = int(row["archived"] or 0)
        if archive is True:
            next_arch = 1
        elif archive is False:
            next_arch = 0

        conn.execute(
            """
            UPDATE notifications
            SET status = ?, read_at = ?, acknowledged_at = ?, resolved_at = ?, archived = ?
            WHERE notification_id = ?
            """,
            (next_status, next_read_at, next_ack, next_resolved, next_arch, notification_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM notifications WHERE notification_id = ?", (notification_id,)).fetchone()
        return _serialize_notification(updated)


def resolve_notifications_by_entity(entity_type: str, entity_id: str) -> int:
    now_iso = _now_iso()
    with wf._connect() as conn:
        cur = conn.execute(
            """
            UPDATE notifications
            SET status = 'RESOLVED', resolved_at = COALESCE(resolved_at, ?), read_at = COALESCE(read_at, ?)
            WHERE entity_type = ? AND entity_id = ? AND status IN ('ACTIVE', 'ACKNOWLEDGED')
            """,
            (now_iso, now_iso, entity_type, entity_id),
        )
        conn.commit()
        return cur.rowcount


def get_preferences(actor_id: str) -> List[Dict[str, Any]]:
    with wf._connect() as conn:
        rows = conn.execute(
            "SELECT * FROM notification_preferences WHERE actor_id = ?", (actor_id,)
        ).fetchall()
        by_cat = {r["category"]: dict(r) for r in rows}
    result: List[Dict[str, Any]] = []
    for cat in NOTIFICATION_CATEGORIES:
        if cat in by_cat:
            row = by_cat[cat]
            result.append(
                {
                    "actor_id": actor_id,
                    "category": cat,
                    "in_app_enabled": bool(row["in_app_enabled"]),
                    "min_priority": row["min_priority"],
                    "external_opt_in": bool(row["external_opt_in"]),
                    "preferred_language": row["preferred_language"],
                }
            )
        else:
            result.append(
                {
                    "actor_id": actor_id,
                    "category": cat,
                    "in_app_enabled": True,
                    "min_priority": "LOW",
                    "external_opt_in": False,
                    "preferred_language": "en",
                }
            )
    return result


def update_preference(
    *,
    actor_id: str,
    category: str,
    in_app_enabled: bool = True,
    min_priority: str = "LOW",
    external_opt_in: bool = False,
    preferred_language: str = "en",
) -> Dict[str, Any]:
    if category not in NOTIFICATION_CATEGORIES:
        raise ValueError(f"Unsupported notification category '{category}'")
    prio = min_priority.upper() if min_priority.upper() in PRIORITY_RANK else "LOW"
    lang = preferred_language if preferred_language in ("en", "mr", "hi") else "en"
    now_iso = _now_iso()
    with wf._connect() as conn:
        conn.execute(
            """
            INSERT INTO notification_preferences (actor_id, category, in_app_enabled, min_priority, external_opt_in, preferred_language, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(actor_id, category) DO UPDATE SET
                in_app_enabled = excluded.in_app_enabled,
                min_priority = excluded.min_priority,
                external_opt_in = excluded.external_opt_in,
                preferred_language = excluded.preferred_language,
                updated_at = excluded.updated_at
            """,
            (actor_id, category, 1 if in_app_enabled else 0, prio, 1 if external_opt_in else 0, lang, now_iso),
        )
        conn.commit()
    return {
        "actor_id": actor_id,
        "category": category,
        "in_app_enabled": bool(in_app_enabled),
        "min_priority": prio,
        "external_opt_in": bool(external_opt_in),
        "preferred_language": lang,
    }


def record_audit(
    *,
    actor_id: str,
    actor_role: str,
    org_id: str,
    action: str,
    resource_type: str = "",
    resource_id: str = "",
    outcome: str = "ALLOWED",
    details: Optional[Dict[str, Any]] = None,
) -> str:
    aid = f"AUD-{uuid.uuid4().hex[:10].upper()}"
    with wf._connect() as conn:
        conn.execute(
            """
            INSERT INTO audit_logs (audit_id, actor_id, actor_role, org_id, action, resource_type, resource_id, outcome, details_json, ts)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (aid, actor_id, actor_role, org_id, action, resource_type, resource_id, outcome, json.dumps(details or {}), _now_iso()),
        )
        conn.commit()
    return aid


def list_audit_logs(*, role: str, org_id: str, limit: int = 100) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM audit_logs WHERE 1=1"
    params: List[Any] = []
    if role != "operator":
        sql += " AND org_id = ?"
        params.append(org_id)
    sql += " ORDER BY ts DESC LIMIT ?"
    params.append(max(1, min(500, limit)))
    with wf._connect() as conn:
        rows = conn.execute(sql, params).fetchall()
    out = []
    for r in rows:
        item = dict(r)
        try:
            item["details"] = json.loads(item.pop("details_json", "{}") or "{}")
        except Exception:
            item["details"] = {}
        out.append(item)
    return out


def create_dispute(
    *,
    order_id: str,
    consignment_id: str,
    raised_by: str,
    raised_role: str,
    against_org_id: str,
    reason: str,
) -> Dict[str, Any]:
    did = f"DSP-{uuid.uuid4().hex[:8].upper()}"
    now_iso = _now_iso()
    with wf._connect() as conn:
        conn.execute(
            """
            INSERT INTO disputes (dispute_id, order_id, consignment_id, raised_by, raised_role, against_org_id, reason, status, resolution_notes, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', '', ?, ?)
            """,
            (did, order_id, consignment_id, raised_by, raised_role, against_org_id, reason, now_iso, now_iso),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM disputes WHERE dispute_id = ?", (did,)).fetchone()
    emit_notification(
        category="administrative_incident",
        recipient_role="operator",
        recipient_org_id="*",
        title=f"Quality/Order Dispute Opened ({did})",
        message=f"{raised_role} {raised_by} raised dispute on order {order_id or consignment_id}: {reason}",
        priority="HIGH",
        entity_type="dispute",
        entity_id=did,
        dedupe_key=f"dispute:{did}",
    )
    return dict(row)


def list_disputes(*, role: str, org_id: str) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM disputes WHERE 1=1"
    params: List[Any] = []
    if role != "operator":
        sql += " AND (raised_by = ? OR against_org_id = ?)"
        params.extend([org_id, org_id])
    sql += " ORDER BY created_at DESC LIMIT 100"
    with wf._connect() as conn:
        rows = conn.execute(sql, params).fetchall()
    return [dict(r) for r in rows]


def resolve_dispute(
    dispute_id: str, *, status: str, resolution_notes: str, resolver_id: str
) -> Dict[str, Any]:
    clean_status = status if status in ("UNDER_REVIEW", "RESOLVED", "ESCALATED") else "RESOLVED"
    now_iso = _now_iso()
    with wf._connect() as conn:
        row = conn.execute("SELECT * FROM disputes WHERE dispute_id = ?", (dispute_id,)).fetchone()
        if row is None:
            raise KeyError(f"Dispute '{dispute_id}' not found")
        conn.execute(
            "UPDATE disputes SET status = ?, resolution_notes = ?, updated_at = ? WHERE dispute_id = ?",
            (clean_status, resolution_notes, now_iso, dispute_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM disputes WHERE dispute_id = ?", (dispute_id,)).fetchone()
    record_audit(
        actor_id=resolver_id,
        actor_role="operator",
        org_id=resolver_id,
        action="DISPUTE_UPDATED",
        resource_type="dispute",
        resource_id=dispute_id,
        details={"status": clean_status, "resolution_notes": resolution_notes},
    )
    return dict(updated)


def sync_state_notifications(state_mgr: Any, weather_report: Optional[Dict[str, Any]] = None) -> None:
    """Idempotently mirror lot freshness risks and weather warnings into actor-isolated in-app notifications."""
    import inventory_service as inv

    for lot in state_mgr.lots.values():
        if not lot.is_real_batch:
            continue
        inv_lot = inv.get_inventory_lot(lot.lot_id)
        avail_q = float(inv_lot.available_qty_q) if inv_lot is not None else float(lot.quantity_q)
        is_terminal = lot.status in ("RESCUED", "SOLD", "DELIVERED", "DISPOSED", "SETTLED", "PAID") or avail_q <= 1e-6

        if is_terminal:
            resolve_notifications_by_entity("lot", lot.lot_id)
            continue

        if lot.risk_status in ("RED", "AMBER"):
            is_red = lot.risk_status == "RED"
            rsl_disp = round(float(lot.effective_rsl_hours or lot.rsl_hours), 1)
            emit_notification(
                category="surplus_rescue_opportunity" if is_red else "lot_freshness_risk",
                recipient_role="farmer",
                recipient_org_id=lot.farmer_id,
                title=f"{'Urgent Action' if is_red else 'Monitor'}: {lot.crop.title()} ({lot.lot_id})",
                message=(
                    f"{avail_q:.1f}q open Grade-{lot.grade} {lot.crop} has ~{rsl_disp}h modeled freshness left "
                    f"({lot.spoilage_pct:.1f}% estimated risk). Open Surplus Rescue or sell immediately."
                    if is_red
                    else f"{avail_q:.1f}q open Grade-{lot.grade} {lot.crop} has ~{rsl_disp}h modeled freshness left "
                    f"({lot.spoilage_pct:.1f}% estimated loss risk)."
                ),
                message_mr=(
                    f"{avail_q:.1f} क्विंटल {lot.crop} ({lot.lot_id}) चा ताजेपणा अंदाजे {rsl_disp} तास शिल्लक आहे. "
                    f"कृपया त्वरित विक्री, थंड साठवण किंवा Surplus Rescue निवडा."
                ),
                message_hi=(
                    f"{avail_q:.1f} क्विंटल {lot.crop} ({lot.lot_id}) की अनुमानित ताजगी {rsl_disp} घंटे शेष है। "
                    f"कृपया तुरंत बिक्री, कोल्ड स्टोरेज या Surplus Rescue चुनें।"
                ),
                priority="CRITICAL" if is_red else "HIGH",
                entity_type="lot",
                entity_id=lot.lot_id,
                action_url=f"/rescue?lot={lot.lot_id}" if is_red else f"/passport/{lot.lot_id}",
                dedupe_key=f"lot_priority:{lot.lot_id}",
                update_existing_on_conflict=True,
            )
            emit_notification(
                category="surplus_rescue_opportunity" if is_red else "lot_freshness_risk",
                recipient_role="operator",
                recipient_org_id="*",
                title=f"{'Urgent Rescue Priority' if is_red else 'Watch Batch'}: {lot.crop.title()} ({lot.lot_id})",
                message=f"{lot.farmer_name} ({avail_q:.1f}q open): ~{rsl_disp}h modeled freshness left.",
                priority="HIGH" if is_red else "MEDIUM",
                entity_type="lot",
                entity_id=lot.lot_id,
                action_url=f"/rescue?lot={lot.lot_id}" if is_red else f"/intelligence/{lot.lot_id}",
                dedupe_key=f"op_lot_priority:{lot.lot_id}",
                update_existing_on_conflict=True,
            )
        elif lot.risk_status == "GREEN":
            resolve_notifications_by_entity("lot", lot.lot_id)

    if weather_report:
        for w in weather_report.get("warnings", []):
            scope = w.get("scope")
            if scope == "LOT" and w.get("farmer_id"):
                emit_notification(
                    category="weather_warning",
                    recipient_role="farmer",
                    recipient_org_id=str(w["farmer_id"]),
                    title=f"Weather Warning: {w.get('location_name', 'Hub')}",
                    message=str(w.get("summary", "")),
                    message_mr=str(w.get("summary_mr") or w.get("summary", "")),
                    message_hi=str(w.get("summary_hi") or w.get("summary", "")),
                    priority="HIGH" if w.get("severity") == "HIGH" else "MEDIUM",
                    entity_type="lot",
                    entity_id=str(w.get("entity_id", "")),
                    action_url="/weather",
                    dedupe_key=f"wx:{w.get('warning_id')}",
                    update_existing_on_conflict=True,
                )
            elif scope == "STORAGE":
                emit_notification(
                    category="storage_condition_warning",
                    recipient_role="storage",
                    recipient_org_id=str(w.get("entity_id", "")),
                    title=f"Storage Weather Alert: {w.get('location_name', '')}",
                    message=str(w.get("summary", "")),
                    priority="HIGH" if w.get("severity") == "HIGH" else "MEDIUM",
                    entity_type="hub",
                    entity_id=str(w.get("entity_id", "")),
                    action_url="/weather",
                    dedupe_key=f"wx:{w.get('warning_id')}",
                    update_existing_on_conflict=True,
                )
            elif scope == "TRANSPORT":
                emit_notification(
                    category="trip_disruption",
                    recipient_role="operator",
                    recipient_org_id="*",
                    title=f"Corridor Transit Advisory: {w.get('location_name', '')}",
                    message=str(w.get("summary", "")),
                    priority="HIGH" if w.get("severity") == "HIGH" else "MEDIUM",
                    entity_type="truck",
                    entity_id=str(w.get("entity_id", "")),
                    action_url="/weather",
                    dedupe_key=f"wx:{w.get('warning_id')}",
                    update_existing_on_conflict=True,
                )
                if w.get("owner_id"):
                    emit_notification(
                        category="trip_disruption",
                        recipient_role="transport",
                        recipient_org_id=str(w["owner_id"]),
                        title=f"Trip Weather Advisory: {w.get('location_name', '')}",
                        message=str(w.get("summary", "")),
                        priority="HIGH" if w.get("severity") == "HIGH" else "MEDIUM",
                        entity_type="trip",
                        entity_id=str(w.get("entity_id", "")),
                        action_url="/weather",
                        dedupe_key=f"wx:trn:{w.get('warning_id')}",
                        update_existing_on_conflict=True,
                    )

from __future__ import annotations

import asyncio
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional

# Allow running both `uvicorn main:app` (inside backend/) and `uvicorn backend.main:app` (from repo root)
_BACKEND_DIR = str(Path(__file__).resolve().parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from fastapi import FastAPI, File, Form, Header, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from auth_service import (
    auth_provider_name,
    is_supabase_configured,
    issue_local_token,
    supabase_login,
    supabase_register,
    verify_local_token,
    verify_supabase_token,
)
from data_loader import get_provenance_summary, get_verified_domain_bundle
from db_store import (
    authenticate_local_farmer,
    create_farmer,
    ensure_local_profile_mirror,
    get_farmer,
    list_farmers,
    load_supabase_batches_for_user,
    register_local_farmer,
    sync_batch_to_supabase,
)
from engines.iot_replay import get_all_waveforms_summary
from engines.logistics_economics import (
    compare_corridor_routes,
    get_geo_infrastructure_summary,
)
from engines.ml_inference import (
    assess_tomato_image_base64,
    get_market_outlook,
    get_ml_status,
    parse_farmer_voice,
    predict_thermal_rc,
    transcribe_and_parse_voice,
)
from engines.price_forecaster import get_mandi_intelligence
from pydantic import BaseModel
from engines.weather_service import get_corridor_weather_summary
from models import (
    AuthConfigResponse,
    CrisisInjectRequest,
    CrisisType,
    DecisionReport,
    DispatchComparison,
    DispatchPoolRequest,
    FarmerAuthResponse,
    FarmerCreateRequest,
    FarmerLoginRequest,
    FarmerPlanRequest,
    FarmerProfile,
    FarmerRegisterRequest,
    FaultTriggerRequest,
    ForecastResponse,
    HorizonLedgerResponse,
    IotTelemetryRequest,
    Lot,
    LotCreateRequest,
    PassportAuditResponse,
    PassportResponse,
    PresetSmallholdersRequest,
    RescueApproveRequest,
    RescueApproveResponse,
    RescueCascadeResult,
    RescueOption,
    RescueTierBody,
    SensorModeRequest,
    StateSnapshot,
    StorageBookRequest,
    StorageChamber,
)
from state import ShelfZeroStateManager


def _clean_farmer_id(x_farmer_id: Optional[str]) -> Optional[str]:
    if not x_farmer_id:
        return None
    val = x_farmer_id.strip()
    return val or None


def _verify_bearer_token(token: str) -> Optional[Dict[str, Any]]:
    clean = token.strip()
    if not clean:
        return None
    if is_supabase_configured():
        user = verify_supabase_token(clean)
        if user:
            ensure_local_profile_mirror(
                farmer_id=user["farmer_id"],
                email=user.get("email", ""),
                farmer_name=user.get("farmer_name", "Farmer"),
                village=user.get("village", ""),
                supabase_uid=str(user.get("uid", "")),
            )
            return {**user, "access_token": clean}
        # Allow local guest demo token strictly scoped to FRM-1001 for direct access
        guest_payload = verify_local_token(clean)
        if guest_payload and guest_payload.get("farmer_id") == "FRM-1001":
            profile = get_farmer("FRM-1001")
            if profile:
                return {**profile, "provider": "local_guest", "access_token": clean}
        return None

    payload = verify_local_token(clean)
    if not payload:
        return None
    profile = get_farmer(payload["farmer_id"])
    if not profile:
        return None
    return {**profile, "provider": "local_sqlite", "access_token": clean}


def _resolve_farmer_context(authorization: Optional[str]) -> Optional[Dict[str, Any]]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise HTTPException(status_code=401, detail="Invalid authorization scheme; Bearer token required.")
    user = _verify_bearer_token(parts[1])
    if user is None:
        raise HTTPException(status_code=401, detail="Session expired or invalid token. Please log in again.")
    return user


def _sync_lot_if_supabase(lot: Lot, user: Optional[Dict[str, Any]]) -> None:
    if (
        user
        and user.get("provider") == "supabase"
        and user.get("uid")
        and user.get("access_token")
        and lot.is_real_batch
    ):
        sync_batch_to_supabase(lot, str(user["uid"]), str(user["access_token"]))


class ConnectionManager:
    """Tracks connected WebSocket subscribers (optionally scoped per farmer_id) and broadcasts state frames."""

    def __init__(self) -> None:
        self.active_connections: Dict[WebSocket, Optional[str]] = {}

    async def connect(self, websocket: WebSocket, farmer_id: Optional[str] = None) -> None:
        await websocket.accept()
        self.active_connections[websocket] = _clean_farmer_id(farmer_id)

    def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.pop(websocket, None)

    async def broadcast_snapshot(
        self,
        event_type: str,
        state_mgr: ShelfZeroStateManager,
        extra: Optional[Dict[str, Any]] = None,
    ) -> None:
        if not self.active_connections:
            return
        cache: Dict[Optional[str], Dict[str, Any]] = {}
        stale: List[WebSocket] = []
        for ws, fid in list(self.active_connections.items()):
            if fid not in cache:
                cache[fid] = state_mgr.get_state_snapshot(farmer_id=fid).model_dump()
            payload: Dict[str, Any] = {"type": event_type, "data": cache[fid]}
            if extra:
                if fid is None:
                    payload["event"] = extra
                else:
                    owned = False
                    lot_id = extra.get("lot_id") or extra.get("primary_lot_id")
                    if isinstance(lot_id, str):
                        try:
                            state_mgr.assert_lot_owner(lot_id, fid)
                            owned = True
                        except (KeyError, PermissionError):
                            owned = False
                    if owned:
                        payload["event"] = extra
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(ws)


state_manager = ShelfZeroStateManager()
ws_manager = ConnectionManager()
TICK_INTERVAL_SECONDS = 2.0


async def _simulation_loop() -> None:
    """Keep connected clients synced with real wall-clock decay & live weather (no fake fast-forward unless enabled)."""
    use_sim_tick = os.environ.get("SHELFZERO_SIMULATION_TICK", "0") == "1"
    while True:
        await asyncio.sleep(TICK_INTERVAL_SECONDS if use_sim_tick else 10.0)
        if ws_manager.active_connections:
            if use_sim_tick:
                state_manager.simulation_tick(dt_hours=0.05)
                await ws_manager.broadcast_snapshot("tick", state_manager)
            else:
                state_manager.sync_real_time_decay()
                await ws_manager.broadcast_snapshot("state", state_manager)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(_simulation_loop())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="ShelfZero Biological Digital Twin & Autonomous Salvage API",
    version="1.0.0",
    description=(
        "Lot-centric Q10 Biological Digital Twin, 6-Tier Storage Advisor, "
        "OR-Tools CVRPTW Pooled Dispatch, 4-Tier Autonomous Rescue Cascade, "
        "and SHA-256 Hash-Chained Traceability API for the Nashik -> Pune/Mumbai corridor."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


async def _broadcast_event(event_type: str, extra: Optional[Dict[str, Any]] = None) -> None:
    await ws_manager.broadcast_snapshot(event_type, state_manager, extra=extra)


# ---------------------------------------------------------------------------
# Health & Snapshot
# ---------------------------------------------------------------------------

@app.get("/api/health")
async def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "shelfzero-backend",
        "lots_count": len(state_manager.lots),
        "virtual_mode": state_manager.virtual_mode,
        "sim_time": state_manager.sim_time_iso,
    }


@app.get("/api/auth/config", response_model=AuthConfigResponse)
async def get_auth_config() -> AuthConfigResponse:
    supa = is_supabase_configured()
    return AuthConfigResponse(
        provider=auth_provider_name(),
        supabase_configured=supa,
        demo_accounts_enabled=not supa,
    )


@app.post("/api/auth/register", response_model=FarmerAuthResponse, status_code=201)
async def auth_register(payload: FarmerRegisterRequest) -> FarmerAuthResponse:
    if is_supabase_configured():
        try:
            res = supabase_register(
                email=payload.email,
                password=payload.password,
                farmer_name=payload.farmer_name,
                village=payload.village,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=500, detail=str(exc)) from exc

        if not res.get("requires_email_confirmation") and res.get("farmer_id"):
            ensure_local_profile_mirror(
                farmer_id=res["farmer_id"],
                email=res["email"],
                farmer_name=res["farmer_name"],
                village=res.get("village", ""),
                supabase_uid=str(res.get("uid", "")),
            )
        return FarmerAuthResponse(**{k: v for k, v in res.items() if k != "uid"})

    try:
        farmer = register_local_farmer(
            email=payload.email,
            password=payload.password,
            farmer_name=payload.farmer_name,
            village=payload.village,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    token = issue_local_token(farmer)
    return FarmerAuthResponse(**farmer, access_token=token, requires_email_confirmation=False)


@app.post("/api/auth/login", response_model=FarmerAuthResponse)
async def auth_login(payload: FarmerLoginRequest) -> FarmerAuthResponse:
    if is_supabase_configured():
        try:
            res = supabase_login(email=payload.email, password=payload.password)
        except PermissionError as exc:
            raise HTTPException(status_code=401, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=500, detail=str(exc)) from exc
        ensure_local_profile_mirror(
            farmer_id=res["farmer_id"],
            email=res["email"],
            farmer_name=res["farmer_name"],
            village=res.get("village", ""),
            supabase_uid=str(res.get("uid", "")),
        )
        if res.get("access_token"):
            state_manager.hydrate_farmer_lots(
                load_supabase_batches_for_user(str(res["access_token"]))
            )
        return FarmerAuthResponse(**{k: v for k, v in res.items() if k != "uid"})

    try:
        farmer = authenticate_local_farmer(email=payload.email, password=payload.password)
    except PermissionError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    token = issue_local_token(farmer)
    return FarmerAuthResponse(**farmer, access_token=token, requires_email_confirmation=False)


@app.post("/api/auth/guest", response_model=FarmerAuthResponse)
async def auth_guest() -> FarmerAuthResponse:
    """Issue a scoped direct-access session for default demo farmer FRM-1001."""
    profile = get_farmer("FRM-1001")
    if profile is None:
        raise HTTPException(status_code=404, detail="Default demo farmer FRM-1001 unavailable.")
    token = issue_local_token(profile)
    return FarmerAuthResponse(
        farmer_id=profile["farmer_id"],
        farmer_name=profile["farmer_name"],
        village=profile.get("village", ""),
        email="",
        access_token=token,
        provider="local_guest",
        requires_email_confirmation=False,
    )


@app.get("/api/auth/me", response_model=FarmerProfile)
async def auth_me(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> FarmerProfile:
    user = _resolve_farmer_context(authorization)
    if user is None:
        raise HTTPException(status_code=401, detail="Authentication required.")
    if user.get("provider") == "supabase" and user.get("access_token"):
        state_manager.hydrate_farmer_lots(
            load_supabase_batches_for_user(str(user["access_token"]))
        )
    return FarmerProfile(
        farmer_id=user["farmer_id"],
        farmer_name=user["farmer_name"],
        village=user.get("village", ""),
        email=user.get("email", ""),
    )


@app.get("/api/farmers", response_model=List[FarmerProfile])
async def get_farmers() -> List[FarmerProfile]:
    return [
        FarmerProfile(farmer_id=row["farmer_id"], farmer_name=row["farmer_name"], village=row.get("village", ""))
        for row in list_farmers()
    ]


@app.post("/api/farmers", response_model=FarmerProfile, status_code=201)
async def register_farmer(payload: FarmerCreateRequest) -> FarmerProfile:
    try:
        created = create_farmer(payload.farmer_name, payload.village)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return FarmerProfile(**created)


@app.get("/api/state", response_model=StateSnapshot)
async def get_state(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> StateSnapshot:
    user = _resolve_farmer_context(authorization)
    return state_manager.get_state_snapshot(farmer_id=user["farmer_id"] if user else None)


# ---------------------------------------------------------------------------
# Lots & Storage
# ---------------------------------------------------------------------------

@app.get("/api/lots", response_model=List[Lot])
async def list_lots(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Lot]:
    user = _resolve_farmer_context(authorization)
    return state_manager.get_state_snapshot(farmer_id=user["farmer_id"] if user else None).lots


@app.post("/api/lots", response_model=Lot, status_code=201)
async def create_lot(
    payload: LotCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Lot:
    user = _resolve_farmer_context(authorization)
    if user:
        payload.farmer_id = user["farmer_id"]
        payload.farmer_name = user["farmer_name"]
    lot = state_manager.create_lot(payload)
    _sync_lot_if_supabase(lot, user)
    await _broadcast_event("lot_created", {"lot_id": lot.lot_id})
    return lot


@app.post("/api/lots/preset-smallholders", response_model=List[Lot], status_code=201)
async def create_preset_smallholders(
    payload: Optional[PresetSmallholdersRequest] = None,
) -> List[Lot]:
    req = payload or PresetSmallholdersRequest()
    created = state_manager.create_preset_smallholders(mode=req.mode)
    await _broadcast_event("preset_lots_created", {"lot_ids": [l.lot_id for l in created]})
    return created


@app.post("/api/lots/{lot_id}/plan", response_model=Lot)
async def save_farmer_sell_plan(
    lot_id: str,
    payload: FarmerPlanRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Lot:
    user = _resolve_farmer_context(authorization)
    try:
        lot = state_manager.apply_farmer_plan(
            lot_id=lot_id,
            req=payload,
            farmer_id=user["farmer_id"] if user else None,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    _sync_lot_if_supabase(lot, user)
    await _broadcast_event("lot_plan_confirmed", {"lot_id": lot.lot_id})
    return lot


@app.get("/api/lots/{lot_id}/options", response_model=DecisionReport)
async def get_lot_options_alias(
    lot_id: str,
    hold_days: int = Query(default=3, ge=1, le=6),
    lambda_risk: float = Query(default=0.35, ge=0.0, le=2.0),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> DecisionReport:
    user = _resolve_farmer_context(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, user["farmer_id"] if user else None)
        return state_manager.get_lot_decisions(
            lot_id=lot_id, hold_days=hold_days, lambda_risk=lambda_risk
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/storage/book", response_model=StorageChamber)
async def book_storage_slot(
    payload: StorageBookRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> StorageChamber:
    user = _resolve_farmer_context(authorization)
    try:
        state_manager.assert_lot_owner(payload.lot_id, user["farmer_id"] if user else None)
        chamber = state_manager.book_storage_slot(payload.lot_id, payload.chamber_id)
        if payload.lot_id in state_manager.lots:
            _sync_lot_if_supabase(state_manager.lots[payload.lot_id], user)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _broadcast_event("storage_booked", {"lot_id": payload.lot_id, "chamber_id": payload.chamber_id})
    return chamber


# ---------------------------------------------------------------------------
# Forecast & Decision Intelligence
# ---------------------------------------------------------------------------

@app.get("/api/forecast/availability", response_model=ForecastResponse)
async def get_availability_forecast(
    crop: str = Query(default="all", pattern="^(all|tomato|onion|potato)$"),
) -> ForecastResponse:
    return state_manager.get_availability_forecast(crop=crop)


@app.get("/api/analytics/forecast", response_model=ForecastResponse)
async def get_analytics_forecast_alias(
    crop: str = Query(default="all", pattern="^(all|tomato|onion|potato)$"),
) -> ForecastResponse:
    return state_manager.get_availability_forecast(crop=crop)


@app.get("/api/analytics/ledger", response_model=HorizonLedgerResponse)
async def get_analytics_horizon_ledger(
    horizon_h: int = Query(default=0, ge=0, le=72),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> HorizonLedgerResponse:
    user = _resolve_farmer_context(authorization)
    return state_manager.get_horizon_ledger(
        horizon_hours=horizon_h, farmer_id=user["farmer_id"] if user else None
    )


@app.get("/api/decisions/{lot_id}", response_model=DecisionReport)
async def get_lot_decisions(
    lot_id: str,
    hold_days: int = Query(default=3, ge=1, le=6),
    lambda_risk: float = Query(default=0.35, ge=0.0, le=2.0),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> DecisionReport:
    user = _resolve_farmer_context(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, user["farmer_id"] if user else None)
        return state_manager.get_lot_decisions(
            lot_id=lot_id, hold_days=hold_days, lambda_risk=lambda_risk
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


# ---------------------------------------------------------------------------
# Pooled Dispatch (OR-Tools CVRPTW)
# ---------------------------------------------------------------------------

@app.post("/api/dispatch/pool", response_model=DispatchComparison)
async def pool_dispatch(
    payload: Optional[DispatchPoolRequest] = None,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> DispatchComparison:
    req = payload or DispatchPoolRequest()
    user = _resolve_farmer_context(authorization)
    try:
        result = state_manager.pool_dispatch(
            lot_ids=req.lot_ids,
            apply=req.apply,
            farmer_id=user["farmer_id"] if user else None,
        )
        if req.apply and user:
            for route in result.routes:
                for slot in route.fefo_manifest:
                    if slot.lot_id in state_manager.lots:
                        _sync_lot_if_supabase(state_manager.lots[slot.lot_id], user)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    if req.apply:
        await _broadcast_event("dispatch_pooled", {"routes": len(result.routes)})
    return result


# ---------------------------------------------------------------------------
# Crisis Simulator & 4-Tier Autonomous Rescue Cascade
# ---------------------------------------------------------------------------

@app.post("/api/crisis/inject", response_model=RescueCascadeResult)
async def inject_crisis(payload: CrisisInjectRequest) -> RescueCascadeResult:
    try:
        result = state_manager.inject_crisis(
            crisis_type=payload.type, target_id=payload.target_id
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _broadcast_event(
        "crisis_injected",
        {
            "crisis_type": result.crisis_type,
            "primary_lot_id": result.primary_lot_id,
            "affected_lot_ids": result.affected_lot_ids,
        },
    )
    return result


@app.post("/api/rescue/approve", response_model=RescueApproveResponse)
async def approve_rescue(
    payload: RescueApproveRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> RescueApproveResponse:
    user = _resolve_farmer_context(authorization)
    try:
        state_manager.assert_lot_owner(payload.lot_id, user["farmer_id"] if user else None)
        result = state_manager.approve_rescue(lot_id=payload.lot_id, tier=payload.tier)
        _sync_lot_if_supabase(result.lot, user)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _broadcast_event(
        "rescue_approved",
        {"lot_id": payload.lot_id, "tier": payload.tier, "target": result.approved_option.target_id},
    )
    return result


@app.get("/api/rescue/{lot_id}/plan", response_model=List[RescueOption])
async def get_rescue_plan(
    lot_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[RescueOption]:
    user = _resolve_farmer_context(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, user["farmer_id"] if user else None)
        return state_manager.get_rescue_plan(lot_id)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/rescue/{lot_id}/approve", response_model=RescueApproveResponse)
async def approve_rescue_by_path(
    lot_id: str,
    payload: RescueTierBody,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> RescueApproveResponse:
    user = _resolve_farmer_context(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, user["farmer_id"] if user else None)
        result = state_manager.approve_rescue(lot_id=lot_id, tier=payload.tier)
        _sync_lot_if_supabase(result.lot, user)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _broadcast_event(
        "rescue_approved",
        {"lot_id": lot_id, "tier": payload.tier, "target": result.approved_option.target_id},
    )
    return result


@app.post("/api/crisis/reset", response_model=StateSnapshot)
async def reset_crisis() -> StateSnapshot:
    snapshot = state_manager.reset()
    await _broadcast_event("crisis_reset", {})
    return snapshot


# ---------------------------------------------------------------------------
# IoT Telemetry (ESP32 + DHT22) & Sensor Mode
# ---------------------------------------------------------------------------

@app.post("/api/iot/telemetry")
@app.post("/api/telemetry/ingest")
async def ingest_iot_telemetry(payload: IotTelemetryRequest) -> Dict[str, Any]:
    res = state_manager.ingest_iot_telemetry(
        node_id=payload.node_id,
        temp_c=payload.temp_c,
        rh_pct=payload.rh_pct,
        door_open_sec=payload.door_open_sec,
        force=payload.force,
    )
    if res.get("accepted"):
        await _broadcast_event("iot_telemetry", res)
    return res


_FAULT_ALIAS_MAP: Dict[str, CrisisType] = {
    "compressor_fail": "compressor_fail",
    "compressor_failure": "compressor_fail",
    "door_open": "door_open",
    "highway_jam": "highway_jam",
    "highway_blockage": "highway_jam",
    "ethylene_alert": "ethylene_alert",
    "ethylene_breach": "ethylene_alert",
}


@app.post("/api/telemetry/fault", response_model=RescueCascadeResult)
async def inject_telemetry_fault_alias(payload: FaultTriggerRequest) -> RescueCascadeResult:
    mapped = _FAULT_ALIAS_MAP.get(payload.type.lower().strip())
    if mapped is None:
        raise HTTPException(status_code=400, detail=f"Unsupported fault type '{payload.type}'")
    return await inject_crisis(CrisisInjectRequest(type=mapped, target_id=payload.target_id))


@app.post("/api/iot/mode")
async def set_sensor_mode(payload: SensorModeRequest) -> Dict[str, bool]:
    mode = state_manager.set_sensor_mode(payload.virtual_mode)
    await _broadcast_event("sensor_mode_changed", {"virtual_mode": mode})
    return {"virtual_mode": mode}


# ---------------------------------------------------------------------------
# Hash-Chained Traceability Passport
# ---------------------------------------------------------------------------

@app.get("/api/passport/{lot_id}", response_model=PassportResponse)
async def get_passport(
    lot_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> PassportResponse:
    user = _resolve_farmer_context(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, user["farmer_id"] if user else None)
        return state_manager.get_passport(lot_id)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/passport/{lot_id}/audit", response_model=PassportAuditResponse)
async def audit_passport(
    lot_id: str,
    simulate_tamper: bool = Query(default=False),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> PassportAuditResponse:
    user = _resolve_farmer_context(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, user["farmer_id"] if user else None)
        return state_manager.audit_passport(lot_id=lot_id, simulate_tamper=simulate_tamper)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


# ---------------------------------------------------------------------------
# Real-Data Pack Intelligence Endpoints (Observed, Forecast, IoT, Geo, OSRM)
# ---------------------------------------------------------------------------

@app.get("/api/data/provenance")
def get_data_provenance() -> Dict[str, Any]:
    return get_provenance_summary()


@app.get("/api/config/domain")
def get_domain_config() -> Dict[str, Any]:
    return get_verified_domain_bundle()


@app.get("/api/weather/corridor")
def get_corridor_weather() -> Dict[str, Any]:
    return get_corridor_weather_summary()


@app.get("/api/mandi/intelligence")
def get_mandi_intel(
    crop: str = Query(default="tomato"),
) -> Dict[str, Any]:
    return get_mandi_intelligence(crop=crop)


@app.get("/api/iot/waveforms")
def get_iot_waveforms() -> Dict[str, Any]:
    return {
        **get_all_waveforms_summary(),
        "active_replays": state_manager.active_waveform_replays,
    }


@app.get("/api/geo/infrastructure")
def get_geo_infrastructure() -> Dict[str, Any]:
    return get_geo_infrastructure_summary()


@app.get("/api/logistics/routes")
def get_logistics_routes(
    origin: str = Query(default="apmc_lasalgaon"),
    crop: str = Query(default="tomato"),
    quantity_q: float = Query(default=10.0, gt=0.0, le=500.0),
    day_of_week: Optional[str] = Query(default=None),
) -> Dict[str, Any]:
    return compare_corridor_routes(
        origin_ref=origin,
        crop=crop,
        quantity_q=quantity_q,
        day_of_week=day_of_week,
    )


@app.post("/api/real-data/refresh")
async def refresh_real_data_prices() -> Dict[str, Any]:
    from data_loader import refresh_live_ogd_prices
    from engines.price_forecaster import train_and_forecast_crop

    res = refresh_live_ogd_prices()
    if res.get("refreshed"):
        train_and_forecast_crop.cache_clear()
    return res


class VoiceParseRequest(BaseModel):
    text: str


class VisionAssessRequest(BaseModel):
    image_base64: str


@app.get("/api/ml/status")
def ml_status() -> Dict[str, Any]:
    return get_ml_status()


@app.get("/api/ml/thermal/predict")
def ml_thermal_predict(
    temp_c: float = Query(default=6.0, ge=-10.0, le=50.0),
    door_open: bool = Query(default=False),
) -> Dict[str, Any]:
    return predict_thermal_rc(temp_c=temp_c, door_open=door_open)


@app.post("/api/ml/voice/parse")
def ml_voice_parse(req: VoiceParseRequest) -> Dict[str, Any]:
    return parse_farmer_voice(req.text)


@app.post("/api/ml/voice/transcribe")
async def ml_voice_transcribe(
    file: UploadFile = File(...),
    language: Optional[str] = Form(default=None),
) -> Dict[str, Any]:
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio upload")
    try:
        return transcribe_and_parse_voice(audio_bytes, language=language)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Whisper transcription failed: {exc}") from exc


@app.get("/api/ml/market/outlook")
def ml_market_outlook(
    crop: Optional[str] = Query(default=None),
    market: Optional[str] = Query(default=None),
) -> Dict[str, Any]:
    return get_market_outlook(crop=crop, market=market)


@app.post("/api/ml/vision/assess")
def ml_vision_assess(req: VisionAssessRequest) -> Dict[str, Any]:
    return assess_tomato_image_base64(req.image_base64)


# ---------------------------------------------------------------------------
# Live WebSocket Stream (/ws/live)
# ---------------------------------------------------------------------------

@app.websocket("/ws/live")
async def websocket_live(websocket: WebSocket) -> None:
    token = _clean_farmer_id(websocket.query_params.get("token"))
    farmer_id: Optional[str] = None
    if token:
        user = _verify_bearer_token(token)
        if user is None:
            await websocket.close(code=4401)
            return
        farmer_id = user["farmer_id"]
    await ws_manager.connect(websocket, farmer_id=farmer_id)
    try:
        # Push initial snapshot immediately upon connect
        initial = state_manager.get_state_snapshot(farmer_id=farmer_id)
        await websocket.send_json({"type": "state", "data": initial.model_dump()})
        while True:
            msg = await websocket.receive_text()
            if msg.strip().lower() == "ping":
                await websocket.send_json({"type": "pong", "sim_time": state_manager.sim_time_iso})
            elif msg.strip().lower() == "tick":
                state_manager.simulation_tick(dt_hours=0.05)
                snap = state_manager.get_state_snapshot(farmer_id=farmer_id)
                await websocket.send_json({"type": "tick", "data": snap.model_dump()})
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)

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
    AggregatorInfo,
    AuthConfigResponse,
    CropType,
    CrisisInjectRequest,
    CrisisType,
    DecisionReport,
    DispatchComparison,
    DispatchPoolRequest,
    FarmerActivityItem,
    FarmerAuthResponse,
    FarmerBookingRecord,
    FarmerBookingStatusUpdate,
    FarmerBookingStorageCreate,
    FarmerBookingTransportCreate,
    FarmerCreateRequest,
    FarmerLoginRequest,
    FarmerPlanRequest,
    FarmerProfile,
    FarmerRegisterRequest,
    FaultTriggerRequest,
    ForecastResponse,
    HorizonLedgerResponse,
    IotTelemetryRequest,
    ListingCollectRequest,
    ListingCreateRequest,
    ListingRecord,
    ListingSaleRequest,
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
    SharedTripCreateRequest,
    SharedTripUpdateRequest,
    SharedTripView,
    StateSnapshot,
    StorageBookRequest,
    StorageChamber,
    StorageCropSetting,
    StorageHubSettingsUpdate,
    StorageOptionView,
    TransporterInfo,
)
from state import ShelfZeroStateManager
import workflow_service as wsvc
import workflow_store as wf_store
from workflow_models import (
    BuyerOrderCreateRequest,
    BuyerOrderRecord,
    BuyerOrderUpdateRequest,
    CollectionRequestAction,
    CollectionRequestCreate,
    CollectionRequestRecord,
    ConsignmentCreateRequest,
    ConsignmentRecord,
    FarmerPlanConfirmRequest,
    IncidentActionRequest,
    OperatorIncidentRecord,
    ProductRole,
    SettlementCreateRequest,
    SettlementPaymentCreateRequest,
    SettlementRecord,
    StorageBookingCreateRequest,
    StorageBookingRecord,
    StorageBookingUpdateRequest,
    TransportTripCreateRequest,
    TransportTripRecord,
    TransportTripUpdateRequest,
    TransportVehicleCreateRequest,
    TransportVehicleRecord,
    WorkflowEventRecord,
)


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


def _resolve_actor_context(
    authorization: Optional[str],
    x_shelfzero_role: Optional[str],
    x_shelfzero_actor: Optional[str],
) -> tuple[ProductRole, str, Optional[str]]:
    user = _resolve_farmer_context(authorization)
    if user and not x_shelfzero_role:
        return "farmer", str(user["farmer_id"]), str(user["farmer_id"])
    role = wsvc.normalize_role(x_shelfzero_role)
    if role == "farmer" and user:
        return "farmer", str(user["farmer_id"]), str(user["farmer_id"])
    actor_id = (x_shelfzero_actor or "").strip() or (
        str(user["farmer_id"]) if user else f"demo-{role}"
    )
    farmer_ctx_id = str(user["farmer_id"]) if (user and role == "farmer") else None
    return role, actor_id, farmer_ctx_id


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
    wf_store.create_incident(
        crisis_type=result.crisis_type,
        severity="HIGH",
        target_id=payload.target_id or result.primary_lot_id,
        affected_lot_ids=result.affected_lot_ids,
        chamber_id=payload.target_id if payload.target_id and payload.target_id.startswith("CHM") else None,
        title=f"{result.crisis_type.replace('_', ' ').title()} on {payload.target_id or result.primary_lot_id}",
        summary=result.options[0].reason if result.options else f"Affected lot: {result.primary_lot_id}",
    )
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
    wf_store.reset_workflow_tables()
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
# Connected 5-Role Supply-Chain Workflow Endpoints
# ---------------------------------------------------------------------------

@app.post("/api/lots/{lot_id}/confirm-plan")
async def confirm_lot_plan(
    lot_id: str,
    payload: FarmerPlanConfirmRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> Dict[str, Any]:
    role, actor_id, farmer_ctx_id = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("farmer", "operator"), "confirm a harvest plan")
    res = wsvc.confirm_farmer_plan(state_manager, lot_id, payload, actor_id, role, farmer_ctx_id)
    await _broadcast_event("plan_confirmed", {"lot_id": lot_id})
    return res


@app.get("/api/lots/{lot_id}/journey")
def get_lot_journey(
    lot_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> Dict[str, Any]:
    role, _actor_id, farmer_ctx_id = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    return wsvc.get_lot_journey(state_manager, lot_id, role, farmer_ctx_id)


@app.get("/api/collection-requests", response_model=List[CollectionRequestRecord])
def list_collection_requests_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> List[CollectionRequestRecord]:
    role, _actor_id, farmer_ctx_id = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("farmer", "aggregator", "operator"), "view collection requests")
    return wf_store.list_collection_requests(farmer_id=farmer_ctx_id if role == "farmer" else None)


@app.post("/api/collection-requests", response_model=CollectionRequestRecord, status_code=201)
async def create_collection_request_api(
    payload: CollectionRequestCreate,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> CollectionRequestRecord:
    role, actor_id, farmer_ctx_id = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("farmer", "aggregator", "operator"), "create a collection request")
    rec = wsvc.create_collection_req(state_manager, payload, actor_id, role, farmer_ctx_id)
    await _broadcast_event("collection_requested", {"request_id": rec.request_id, "lot_id": rec.lot_id})
    return rec


@app.patch("/api/collection-requests/{request_id}", response_model=CollectionRequestRecord)
async def update_collection_request_api(
    request_id: str,
    payload: CollectionRequestAction,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> CollectionRequestRecord:
    role, actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("aggregator", "operator"), "accept or update collection requests")
    rec = wsvc.act_on_collection_req(state_manager, request_id, payload, actor_id, role)
    await _broadcast_event("collection_updated", {"request_id": rec.request_id, "status": rec.status})
    return rec


@app.get("/api/consignments", response_model=List[ConsignmentRecord])
def list_consignments_api(
    lot_id: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> List[ConsignmentRecord]:
    role, _actor_id, farmer_ctx_id = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    cons = wf_store.list_consignments(lot_id=lot_id)
    if role == "farmer" and farmer_ctx_id:
        cons = [c for c in cons if any(i.farmer_id == farmer_ctx_id for i in c.items)]
    return cons


@app.post("/api/consignments", response_model=ConsignmentRecord, status_code=201)
async def create_consignment_api(
    payload: ConsignmentCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> ConsignmentRecord:
    role, actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("aggregator", "operator"), "create a consignment")
    con = wsvc.create_consignment_from_lots(state_manager, payload, actor_id, role)
    await _broadcast_event("consignment_created", {"consignment_id": con.consignment_id})
    return con


@app.get("/api/consignments/{consignment_id}", response_model=ConsignmentRecord)
def get_consignment_api(consignment_id: str) -> ConsignmentRecord:
    con = wf_store.get_consignment(consignment_id)
    if not con:
        raise HTTPException(status_code=404, detail=f"Consignment '{consignment_id}' not found")
    return con


@app.get("/api/buyer-orders", response_model=List[BuyerOrderRecord])
def list_buyer_orders_api(consignment_id: Optional[str] = Query(default=None)) -> List[BuyerOrderRecord]:
    return wf_store.list_buyer_orders(consignment_id=consignment_id)


@app.post("/api/consignments/{consignment_id}/buyer-orders", response_model=BuyerOrderRecord, status_code=201)
async def create_buyer_order_api(
    consignment_id: str,
    payload: BuyerOrderCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> BuyerOrderRecord:
    role, actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("aggregator", "operator"), "create buyer orders")
    order = wsvc.create_order_for_consignment(state_manager, consignment_id, payload, actor_id, role)
    await _broadcast_event("buyer_order_created", {"order_id": order.order_id})
    return order


@app.patch("/api/buyer-orders/{order_id}", response_model=BuyerOrderRecord)
async def update_buyer_order_api(
    order_id: str,
    payload: BuyerOrderUpdateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> BuyerOrderRecord:
    role, actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("aggregator", "operator"), "update buyer orders")
    order = wsvc.act_on_buyer_order(state_manager, order_id, payload, actor_id, role)
    await _broadcast_event("buyer_order_updated", {"order_id": order.order_id, "status": order.status})
    return order


@app.get("/api/settlements", response_model=List[SettlementRecord])
def list_settlements_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> List[SettlementRecord]:
    role, _actor_id, farmer_ctx_id = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    return wf_store.list_settlements(farmer_id=farmer_ctx_id if role == "farmer" else None)


@app.post("/api/settlements", response_model=SettlementRecord, status_code=201)
async def create_settlement_api(
    payload: SettlementCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> SettlementRecord:
    role, actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("aggregator", "operator"), "create settlements")
    s = wsvc.create_consignment_settlement(state_manager, payload, actor_id, role)
    await _broadcast_event("settlement_created", {"settlement_id": s.settlement_id})
    return s


@app.get("/api/settlements/{settlement_id}", response_model=SettlementRecord)
def get_settlement_api(settlement_id: str) -> SettlementRecord:
    s = wf_store.get_settlement(settlement_id)
    if not s:
        raise HTTPException(status_code=404, detail=f"Settlement '{settlement_id}' not found")
    return s


@app.post("/api/settlements/{settlement_id}/payments", response_model=SettlementRecord)
async def add_settlement_payment_api(
    settlement_id: str,
    payload: SettlementPaymentCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> SettlementRecord:
    role, actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("aggregator", "operator"), "record settlement payments")
    s = wsvc.add_settlement_payment(state_manager, settlement_id, payload, actor_id, role)
    await _broadcast_event("settlement_payment_recorded", {"settlement_id": s.settlement_id, "status": s.status})
    return s


@app.get("/api/storage/bookings", response_model=List[StorageBookingRecord])
def list_storage_bookings_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> List[StorageBookingRecord]:
    role, _actor_id, farmer_ctx_id = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    return wf_store.list_storage_bookings(farmer_id=farmer_ctx_id if role == "farmer" else None)


@app.post("/api/storage/bookings", response_model=StorageBookingRecord, status_code=201)
async def create_storage_booking_api(
    payload: StorageBookingCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> StorageBookingRecord:
    role, actor_id, farmer_ctx_id = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("farmer", "aggregator", "storage", "operator"), "request storage booking")
    bkg = wsvc.request_storage_booking(state_manager, payload, actor_id, role, farmer_ctx_id)
    await _broadcast_event("storage_booking_requested", {"booking_id": bkg.booking_id, "lot_id": bkg.lot_id})
    return bkg


@app.patch("/api/storage/bookings/{booking_id}", response_model=StorageBookingRecord)
async def update_storage_booking_api(
    booking_id: str,
    payload: StorageBookingUpdateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> StorageBookingRecord:
    role, actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("storage", "operator"), "approve, receive, or release storage bookings")
    bkg = wsvc.act_on_storage_booking(state_manager, booking_id, payload, actor_id, role)
    await _broadcast_event("storage_booking_updated", {"booking_id": bkg.booking_id, "status": bkg.status})
    return bkg


@app.get("/api/storage/chambers/{chamber_id}/health")
def get_chamber_health_api(chamber_id: str) -> Dict[str, Any]:
    ch = state_manager._find_chamber(chamber_id)
    if not ch:
        raise HTTPException(status_code=404, detail=f"Chamber '{chamber_id}' not found")
    reserved = wf_store.get_reserved_qty_for_chamber(chamber_id)
    ch_lots = sorted(
        [state_manager.lots[lid] for lid in ch.lot_ids if lid in state_manager.lots],
        key=lambda l: l.effective_rsl_hours,
    )
    return {
        "chamber": ch.model_dump(),
        "reserved_q": reserved,
        "unreserved_free_q": max(0.0, round(ch.capacity_q - ch.occupied_q - reserved, 2)),
        "source": "Simulated / Replay IoT Telemetry" if state_manager.virtual_mode else "ESP32 Telemetry Stream",
        "lots_fefo": [l.model_dump() for l in ch_lots],
    }


@app.get("/api/transport/requests")
def list_transport_requests_api() -> List[Dict[str, Any]]:
    active_trips = [t for t in wf_store.list_trips() if t.status not in ("DELIVERED", "CANCELLED", "RETURNED")]
    assigned_lots = {lid for t in active_trips for lid in t.lot_ids}
    ready = []
    for lot in state_manager.lots.values():
        if lot.lot_id in assigned_lots:
            continue
        if lot.status in ("READY_FOR_DISPATCH", "COLLECTED", "RELEASED_FROM_STORAGE", "COLLECTION_ACCEPTED"):
            ready.append(lot.model_dump())
    return ready


@app.get("/api/transport/vehicles", response_model=List[TransportVehicleRecord])
def list_transport_vehicles_api() -> List[TransportVehicleRecord]:
    return wf_store.list_vehicles()


@app.post("/api/transport/vehicles", response_model=TransportVehicleRecord, status_code=201)
def create_transport_vehicle_api(
    payload: TransportVehicleCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> TransportVehicleRecord:
    role, _actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("transport", "operator"), "register vehicles")
    return wf_store.create_vehicle(
        name=payload.name,
        vehicle_type=payload.vehicle_type,
        capacity_q=payload.capacity_q,
        cooling_type=payload.cooling_type,
        driver_name=payload.driver_name,
        driver_phone=payload.driver_phone,
        condition_note=payload.condition_note,
    )


@app.get("/api/transport/trips", response_model=List[TransportTripRecord])
def list_transport_trips_api(lot_id: Optional[str] = Query(default=None)) -> List[TransportTripRecord]:
    return wf_store.list_trips(lot_id=lot_id)


@app.post("/api/transport/trips", response_model=TransportTripRecord, status_code=201)
async def create_transport_trip_api(
    payload: TransportTripCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> TransportTripRecord:
    role, actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("transport", "operator"), "assign transport trips")
    trip = wsvc.assign_transport_trip(state_manager, payload, actor_id, role)
    await _broadcast_event("trip_assigned", {"trip_id": trip.trip_id})
    return trip


@app.get("/api/transport/trips/{trip_id}", response_model=TransportTripRecord)
def get_transport_trip_api(trip_id: str) -> TransportTripRecord:
    t = wf_store.get_trip(trip_id)
    if not t:
        raise HTTPException(status_code=404, detail=f"Trip '{trip_id}' not found")
    return t


@app.patch("/api/transport/trips/{trip_id}", response_model=TransportTripRecord)
async def update_transport_trip_api(
    trip_id: str,
    payload: TransportTripUpdateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> TransportTripRecord:
    role, actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("transport", "operator"), "update trip status or delivery proof")
    trip = wsvc.update_transport_trip_status(state_manager, trip_id, payload, actor_id, role)
    await _broadcast_event("trip_updated", {"trip_id": trip.trip_id, "status": trip.status})
    return trip


@app.get("/api/operator/overview")
def get_operator_overview_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> Dict[str, Any]:
    role, _actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("operator",), "view operator corridor overview")
    return wsvc.get_operator_overview(state_manager)


@app.get("/api/operator/action-queue")
def get_operator_queue_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> List[Dict[str, Any]]:
    role, _actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("operator",), "view operator action queue")
    return wsvc.get_operator_action_queue(state_manager)


@app.get("/api/operator/incidents", response_model=List[OperatorIncidentRecord])
def list_operator_incidents_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> List[OperatorIncidentRecord]:
    role, _actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("operator", "aggregator", "storage", "transport"), "view corridor incidents")
    incs = wf_store.list_incidents()
    if role != "operator":
        incs = [i for i in incs if i.assigned_role == role or i.status == "OPEN"]
    return incs


@app.post("/api/operator/incidents/{incident_id}/actions", response_model=OperatorIncidentRecord)
async def act_on_incident_api(
    incident_id: str,
    payload: IncidentActionRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
    x_shelfzero_actor: Optional[str] = Header(default=None, alias="X-ShelfZero-Actor"),
) -> OperatorIncidentRecord:
    role, actor_id, _ = _resolve_actor_context(authorization, x_shelfzero_role, x_shelfzero_actor)
    wsvc.require_role(role, ("operator", "aggregator", "storage", "transport"), "update incident rescue actions")
    inc = wsvc.act_on_incident(state_manager, incident_id, payload, actor_id, role)
    await _broadcast_event("incident_updated", {"incident_id": inc.incident_id, "status": inc.status})
    return inc


@app.get("/api/entities/{entity_type}/{entity_id}/events", response_model=List[WorkflowEventRecord])
def get_entity_events_api(entity_type: str, entity_id: str) -> List[WorkflowEventRecord]:
    if entity_type == "lot":
        return wf_store.list_events(lot_id=entity_id, limit=100)
    if entity_type == "consignment":
        return wf_store.list_events(consignment_id=entity_id, limit=100)
    return wf_store.list_events(entity_type=entity_type, entity_id=entity_id, limit=100)


# ---------------------------------------------------------------------------
# Farmer-View Endpoints (Aggregators, Listings, Bookings, Trips, Activity)
# ---------------------------------------------------------------------------

@app.get("/api/aggregators", response_model=List[AggregatorInfo])
def list_aggregators_api() -> List[AggregatorInfo]:
    return state_manager.get_aggregators()


@app.post("/api/listings", response_model=ListingRecord, status_code=201)
async def create_listing_api(
    payload: ListingCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> ListingRecord:
    user = _resolve_farmer_context(authorization)
    try:
        rec = state_manager.create_listing(
            lot_id=payload.lot_id,
            aggregator_id=payload.aggregator_id,
            expected_price_inr_q=payload.expected_price_inr_q,
            farmer_id=user["farmer_id"] if user else None,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await _broadcast_event("listing_created", {"listing_id": rec.listing_id, "lot_id": rec.lot_id})
    return rec


@app.get("/api/listings", response_model=List[ListingRecord])
def list_listings_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[ListingRecord]:
    user = _resolve_farmer_context(authorization)
    return state_manager.get_listings(farmer_id=user["farmer_id"] if user else None)


@app.post("/api/bookings/storage", response_model=FarmerBookingRecord, status_code=201)
async def create_farmer_storage_booking_api(
    payload: FarmerBookingStorageCreate,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> FarmerBookingRecord:
    user = _resolve_farmer_context(authorization)
    try:
        rec = state_manager.create_storage_booking_request(
            lot_id=payload.lot_id,
            chamber_id=payload.provider_id,
            duration_days=payload.duration_days,
            farmer_id=user["farmer_id"] if (user and payload.requester_type == "farmer") else None,
            requester_type=payload.requester_type,
            requester_id=payload.requester_id,
            listing_id=payload.listing_id,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _broadcast_event("booking_created", {"booking_id": rec.booking_id, "type": "storage"})
    return rec


@app.post("/api/bookings/transport", response_model=FarmerBookingRecord, status_code=201)
async def create_farmer_transport_booking_api(
    payload: FarmerBookingTransportCreate,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> FarmerBookingRecord:
    user = _resolve_farmer_context(authorization)
    try:
        rec = state_manager.create_transport_booking(
            lot_id=payload.lot_id,
            trip_id=payload.provider_id,
            farmer_id=user["farmer_id"] if (user and payload.requester_type == "farmer") else None,
            requester_type=payload.requester_type,
            requester_id=payload.requester_id,
            listing_id=payload.listing_id,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _broadcast_event("booking_created", {"booking_id": rec.booking_id, "type": "transport"})
    return rec


@app.patch("/api/bookings/{booking_id}/status", response_model=FarmerBookingRecord)
async def update_farmer_booking_status_api(
    booking_id: str,
    payload: FarmerBookingStatusUpdate,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_shelfzero_role: Optional[str] = Header(default=None, alias="X-ShelfZero-Role"),
) -> FarmerBookingRecord:
    user = _resolve_farmer_context(authorization)
    role = wsvc.normalize_role(x_shelfzero_role) if x_shelfzero_role else ("farmer" if user else "operator")
    try:
        rec = state_manager.update_booking_status(
            booking_id=booking_id,
            status=payload.status,
            farmer_id=user["farmer_id"] if (user and role == "farmer") else None,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _broadcast_event("booking_updated", {"booking_id": rec.booking_id, "status": rec.status})
    return rec


@app.get("/api/trips", response_model=List[SharedTripView])
def list_shared_trips_api(
    destination_id: Optional[str] = Query(default=None),
    crop: Optional[CropType] = Query(default=None),
    owner_id: Optional[str] = Query(default=None),
) -> List[SharedTripView]:
    return state_manager.get_shared_trips(destination_id=destination_id, crop=crop, owner_id=owner_id)


@app.post("/api/trips", response_model=SharedTripView, status_code=201)
async def create_shared_trip_api(payload: SharedTripCreateRequest) -> SharedTripView:
    trip = state_manager.create_shared_trip(payload)
    await _broadcast_event("trip_created", {"trip_id": trip.trip_id})
    return trip


@app.patch("/api/trips/{trip_id}", response_model=SharedTripView)
async def update_shared_trip_api(trip_id: str, payload: SharedTripUpdateRequest) -> SharedTripView:
    try:
        trip = state_manager.update_shared_trip(trip_id, payload)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await _broadcast_event("trip_updated", {"trip_id": trip.trip_id})
    return trip


@app.get("/api/storage/options", response_model=List[StorageOptionView])
def list_storage_options_api(
    crop: CropType = Query(default="tomato"),
    quantity_q: float = Query(default=5.0, gt=0.0),
) -> List[StorageOptionView]:
    return state_manager.get_storage_options(crop=crop, quantity_q=quantity_q)


@app.get("/api/farmer/activity", response_model=List[FarmerActivityItem])
def get_farmer_activity_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[FarmerActivityItem]:
    user = _resolve_farmer_context(authorization)
    return state_manager.get_farmer_activity(farmer_id=user["farmer_id"] if user else None)


# ---------------------------------------------------------------------------
# Provider View Endpoints (Aggregator, Storage Owner, Transporter)
# ---------------------------------------------------------------------------

@app.get("/api/aggregator/listings", response_model=List[ListingRecord])
def list_aggregator_listings_api(aggregator_id: Optional[str] = Query(default=None)) -> List[ListingRecord]:
    return state_manager.get_listings(aggregator_id=aggregator_id)


@app.patch("/api/listings/{listing_id}/accept", response_model=ListingRecord)
async def accept_listing_api(listing_id: str) -> ListingRecord:
    try:
        rec = state_manager.accept_listing(listing_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await _broadcast_event("listing_updated", {"listing_id": rec.listing_id, "status": rec.status})
    return rec


@app.patch("/api/listings/{listing_id}/reject", response_model=ListingRecord)
async def reject_listing_api(listing_id: str) -> ListingRecord:
    try:
        rec = state_manager.reject_listing(listing_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await _broadcast_event("listing_updated", {"listing_id": rec.listing_id, "status": rec.status})
    return rec


@app.post("/api/listings/{listing_id}/collect", response_model=ListingRecord)
async def collect_listing_api(listing_id: str, payload: ListingCollectRequest) -> ListingRecord:
    try:
        rec = state_manager.collect_listing(listing_id, payload.collected_quantity_q)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await _broadcast_event("listing_updated", {"listing_id": rec.listing_id, "status": rec.status})
    return rec


@app.post("/api/listings/{listing_id}/sale", response_model=ListingRecord)
async def sale_listing_api(listing_id: str, payload: ListingSaleRequest) -> ListingRecord:
    try:
        rec = state_manager.record_listing_sale(listing_id, payload.sale_price_inr_q, payload.buyer_name)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await _broadcast_event("listing_updated", {"listing_id": rec.listing_id, "status": rec.status})
    return rec


@app.get("/api/storage/hubs/{hub_id}/settings", response_model=List[StorageCropSetting])
def get_hub_settings_api(hub_id: str) -> List[StorageCropSetting]:
    try:
        return state_manager.get_hub_settings(hub_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.put("/api/storage/hubs/{hub_id}/settings", response_model=List[StorageCropSetting])
async def update_hub_settings_api(hub_id: str, payload: StorageHubSettingsUpdate) -> List[StorageCropSetting]:
    try:
        res = state_manager.update_hub_settings(hub_id, payload.settings)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await _broadcast_event("storage_settings_updated", {"hub_id": hub_id})
    return res


@app.get("/api/storage/hubs/{hub_id}/bookings", response_model=List[FarmerBookingRecord])
def get_hub_bookings_api(hub_id: str) -> List[FarmerBookingRecord]:
    try:
        return state_manager.get_hub_bookings(hub_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/transporters", response_model=List[TransporterInfo])
def list_transporters_api() -> List[TransporterInfo]:
    return state_manager.get_transporters()


@app.get("/api/transport/trips", response_model=List[SharedTripView])
def list_owner_trips_api(owner_id: Optional[str] = Query(default=None)) -> List[SharedTripView]:
    return state_manager.get_shared_trips(owner_id=owner_id)


@app.get("/api/transport/bookings", response_model=List[FarmerBookingRecord])
def list_owner_transport_bookings_api(owner_id: str = Query(...)) -> List[FarmerBookingRecord]:
    return state_manager.get_transport_bookings_for_owner(owner_id)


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

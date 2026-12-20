from __future__ import annotations

import asyncio
import hmac
import os
import sys
import threading
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional
from pydantic import Field

# Allow running both `uvicorn main:app` (inside backend/) and `uvicorn backend.main:app` (from repo root)
_BACKEND_DIR = str(Path(__file__).resolve().parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from fastapi import FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import crop_track
import db_store
import demo_seed
import farmer_consent
import farmer_messages
import sell_options
from demo_context import is_demo_db_active, resolve_demo_db_path, use_demo_db
from auth_service import (
    auth_provider_name,
    is_demo_mode_enabled,
    is_demo_password_configured,
    is_supabase_configured,
    issue_demo_continue_token,
    issue_demo_token,
    issue_local_token,
    supabase_login,
    supabase_register,
    verify_local_token,
    verify_supabase_token,
)
import notification_service as ntf
from engines.ai_advisor import answer_decision_question
from engines.analytics_engine import build_operational_analytics
from engines.simulator_engine import run_crisis_sandbox_simulation, run_what_if_simulation
from engines.weather_intelligence import evaluate_corridor_weather_warnings
from data_loader import get_provenance_summary, get_verified_domain_bundle
from db_store import (
    PinLockedError,
    authenticate_local_farmer,
    authenticate_local_farmer_phone,
    create_farmer,
    ensure_local_profile_mirror,
    get_farmer,
    list_farmers,
    load_supabase_batches_for_user,
    register_local_farmer,
    register_local_farmer_phone,
    set_farmer_pin,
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
    get_voice_status,
    parse_farmer_voice,
    predict_thermal_rc,
    preload_voice_model,
    transcribe_and_parse_voice,
)
from engines.monte_carlo import run_bccn_monte_carlo
from engines.price_forecaster import get_mandi_intelligence
from engines.static_priors import get_static_priors_summary
from pydantic import BaseModel
from engines.weather_service import get_corridor_weather_summary
from models import (
    AggregatorInfo,
    AuthConfigResponse,
    FarmerAnswerRequest,
    CropType,
    CrisisInjectRequest,
    CrisisType,
    DecisionReport,
    DemoSessionRequest,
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
    FarmerPhoneLoginRequest,
    FarmerPhoneRegisterRequest,
    FarmerPlanRequest,
    FarmerProfile,
    FarmerRegisterRequest,
    FarmerSetPinRequest,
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
import inventory_service as inv
import workflow_service as wsvc
import workflow_store as wf_store
from workflow_models import (
    BuyerDemandCreateRequest,
    BuyerDemandRecord,
    BuyerDemandUpdateRequest,
    BuyerOrderCreateRequest,
    BuyerOrderRecord,
    BuyerOrderUpdateRequest,
    CollectionRequestAction,
    CollectionRequestCreate,
    CollectionRequestRecord,
    CollectiveConsentRequest,
    CollectiveCreateRequest,
    CollectivePlanTransportRequest,
    CollectiveRecord,
    ConsignmentCreateRequest,
    ConsignmentRecord,
    FarmerPlanConfirmRequest,
    IncidentActionRequest,
    LotInspectionCreateRequest,
    LotInspectionRecord,
    OperatorIncidentCreateRequest,
    OperatorIncidentRecord,
    PassportConsentRecord,
    PassportConsentUpdateRequest,
    ProductRole,
    RescueExecuteRequest,
    RescueOperationRecord,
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
    # Fast-path server-signed demo / local HS256 JWTs without hitting external Supabase HTTP
    local_payload = verify_local_token(clean)
    if local_payload and local_payload.get("is_demo"):
        return {**local_payload, "access_token": clean}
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
        if local_payload:
            profile = get_farmer(local_payload["farmer_id"])
            if profile and (
                profile.get("role", "farmer") != "farmer"
                or (is_demo_mode_enabled() and not str(profile.get("supabase_uid") or "").strip())
            ):
                return {**profile, "provider": "local_sqlite", "is_demo": False, "access_token": clean}
        return None

    if not local_payload:
        return None
    profile = get_farmer(local_payload["farmer_id"])
    if not profile:
        return None
    return {
        **profile,
        "role": local_payload.get("role") or profile.get("role") or "farmer",
        "org_id": local_payload.get("org_id") or profile.get("org_id") or profile["farmer_id"],
        "is_demo": False,
        "provider": "local_sqlite",
        "access_token": clean,
    }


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


def _require_actor(authorization: Optional[str]) -> Dict[str, Any]:
    """Authenticate strictly from verified Bearer token; NEVER trust client role/actor headers."""
    user = _resolve_farmer_context(authorization)
    if user is None:
        raise HTTPException(status_code=401, detail="Authentication required; Bearer token missing.")
    role = wsvc.normalize_role(str(user.get("role") or ""))
    if role is None:
        raise HTTPException(status_code=403, detail="Verified account holds no valid role.")
    actor_id = str(user.get("farmer_id") or "")
    org_id = str(user.get("org_id") or actor_id)
    farmer_ctx_id = actor_id if role == "farmer" else None
    return {
        "user": user,
        "role": role,
        "actor_id": actor_id,
        "org_id": org_id,
        "farmer_ctx_id": farmer_ctx_id,
    }


def _assert_provider_org(actor: Dict[str, Any], expected_org_id: str, label: str) -> None:
    if actor["role"] == "operator":
        return
    if expected_org_id and actor["org_id"] != expected_org_id:
        raise HTTPException(
            status_code=403,
            detail=f"Organization '{actor['org_id']}' is not authorized to access {label} ('{expected_org_id}').",
        )


def _assert_lot_custody(actor: Dict[str, Any], lot_id: str) -> None:
    """Aggregators and storage owners may only change stock they actually hold or have been offered."""
    if actor["role"] not in ("aggregator", "storage"):
        return
    org = actor["org_id"]
    rec = inv.get_inventory_lot(lot_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Lot '{lot_id}' not found")
    if rec.org_id == org:
        return
    places = {org}
    if actor["role"] == "storage":
        hub = next((h for h in state_manager.hubs if h.hub_id == org), None)
        for ch in hub.chambers if hub else []:
            if lot_id in ch.lot_ids:
                return
            places.add(ch.chamber_id)
    if any(
        r.requester_id == org or r.resource_id in places
        for r in inv.list_reservations(lot_id=lot_id, active_only=True)
    ):
        return
    raise HTTPException(status_code=403, detail=f"Lot '{lot_id}' is not held by your organization.")


def _resolve_actor_context(
    authorization: Optional[str],
    _ignored_role_header: Optional[str] = None,
    _ignored_actor_header: Optional[str] = None,
) -> tuple[ProductRole, str, Optional[str]]:
    """Backwards-signature wrapper that strictly ignores X-ShelfZero-Role/Actor and enforces Bearer auth."""
    actor = _require_actor(authorization)
    return actor["role"], actor["actor_id"], actor["farmer_ctx_id"]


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
    """Tracks connected WebSocket subscribers (scoped by (farmer_id, is_demo)) and broadcasts state frames."""

    def __init__(self) -> None:
        self.active_connections: Dict[WebSocket, tuple[Optional[str], bool]] = {}

    async def connect(
        self, websocket: WebSocket, farmer_id: Optional[str] = None, is_demo: bool = False
    ) -> None:
        await websocket.accept()
        self.active_connections[websocket] = (_clean_farmer_id(farmer_id), bool(is_demo))

    def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.pop(websocket, None)

    async def broadcast_snapshot(
        self,
        event_type: str,
        state_mgr: ShelfZeroStateManager,
        extra: Optional[Dict[str, Any]] = None,
        demo_only: Optional[bool] = None,
    ) -> None:
        if not self.active_connections:
            return
        target_demo = is_demo_db_active() if demo_only is None else bool(demo_only)
        cache: Dict[Optional[str], Dict[str, Any]] = {}
        stale: List[WebSocket] = []
        for ws, (fid, conn_demo) in list(self.active_connections.items()):
            if conn_demo != target_demo:
                continue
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


_prod_state_manager = ShelfZeroStateManager(demo_mode=False)
_demo_state_lock = threading.Lock()
_demo_state_manager: Optional[ShelfZeroStateManager] = None
_demo_state_db_path: Optional[Path] = None
_demo_dates_checked: float = 0.0


def _get_demo_state_manager() -> ShelfZeroStateManager:
    global _demo_state_manager, _demo_state_db_path, _demo_dates_checked
    target_path = resolve_demo_db_path(db_store.DB_PATH).resolve()
    with _demo_state_lock:
        if _demo_state_manager is None or _demo_state_db_path != target_path:
            with use_demo_db(True):
                demo_seed.ensure_demo_seeded()
                _demo_state_manager = ShelfZeroStateManager(demo_mode=True)
                _demo_state_db_path = target_path
                _demo_dates_checked = 0.0
        if time.monotonic() - _demo_dates_checked > 600 or _demo_dates_checked == 0.0:
            _demo_dates_checked = time.monotonic()
            with use_demo_db(True):
                demo_seed.keep_demo_demands_open()
        return _demo_state_manager


class _ContextualStateProxy:
    """Delegate attribute access transparently to Prod or Demo ShelfZeroStateManager by ContextVar."""

    def __getattr__(self, name: str) -> Any:
        mgr = _get_demo_state_manager() if is_demo_db_active() else _prod_state_manager
        return getattr(mgr, name)


state_manager: Any = _ContextualStateProxy()
ws_manager = ConnectionManager()
TICK_INTERVAL_SECONDS = 2.0


async def _simulation_loop() -> None:
    """Keep connected clients synced with real wall-clock decay & live weather."""
    use_sim_tick = os.environ.get("SHELFZERO_SIMULATION_TICK", "0") == "1"
    while True:
        await asyncio.sleep(TICK_INTERVAL_SECONDS if use_sim_tick else 10.0)
        if not ws_manager.active_connections:
            continue
        has_prod = any(not d for (_f, d) in ws_manager.active_connections.values())
        has_demo = any(d for (_f, d) in ws_manager.active_connections.values())
        if has_prod:
            with use_demo_db(False):
                if use_sim_tick:
                    _prod_state_manager.simulation_tick(dt_hours=0.05)
                    await ws_manager.broadcast_snapshot("tick", _prod_state_manager, demo_only=False)
                else:
                    _prod_state_manager.sync_real_time_decay()
                    await ws_manager.broadcast_snapshot("state", _prod_state_manager, demo_only=False)
        if has_demo and is_demo_mode_enabled():
            with use_demo_db(True):
                demo_mgr = _get_demo_state_manager()
                if use_sim_tick:
                    demo_mgr.simulation_tick(dt_hours=0.05)
                    await ws_manager.broadcast_snapshot("tick", demo_mgr, demo_only=True)
                else:
                    demo_mgr.sync_real_time_decay()
                    await ws_manager.broadcast_snapshot("state", demo_mgr, demo_only=True)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if os.environ.get("SHELFZERO_PRELOAD_VOICE", "0") == "1":
        # Servers only: load the Marathi/Hindi model now, so the first speaker does not wait for it.
        threading.Thread(target=preload_voice_model, name="preload-voice", daemon=True).start()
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

_cors_origins_env = os.environ.get("SHELFZERO_CORS_ORIGINS", "").strip()
_cors_origins = (
    [origin.strip() for origin in _cors_origins_env.split(",") if origin.strip()]
    if _cors_origins_env
    else ["*"]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


_DEMO_DB_PATHS = {
    "/api/auth/guest",
    "/api/auth/demo-continue",
    "/api/auth/demo-accounts",
    "/api/auth/demo-session",
}


@app.middleware("http")
async def _demo_isolation_middleware(request: Request, call_next):
    use_demo = False
    path = request.url.path
    if path in _DEMO_DB_PATHS:
        use_demo = True
    else:
        auth_header = request.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            tok = auth_header.split(" ", 1)[1].strip()
            local_payload = verify_local_token(tok)
            if local_payload and local_payload.get("is_demo") and is_demo_mode_enabled():
                use_demo = True
    if use_demo:
        with use_demo_db(True):
            return await call_next(request)
    return await call_next(request)


async def _broadcast_event(event_type: str, extra: Optional[Dict[str, Any]] = None) -> None:
    target_demo = is_demo_db_active()
    mgr = _get_demo_state_manager() if target_demo else _prod_state_manager
    await ws_manager.broadcast_snapshot(event_type, mgr, extra=extra, demo_only=target_demo)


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
    demo_mode = is_demo_mode_enabled()
    return AuthConfigResponse(
        provider=auth_provider_name(),
        supabase_configured=supa,
        demo_accounts_enabled=(not supa) or demo_mode,
        demo_mode_enabled=demo_mode,
        demo_password_configured=is_demo_password_configured(),
        phone_pin_enabled=True,
        helpline_phone=os.environ.get("HELPLINE_PHONE", "").strip() or None,
    )


@app.post("/api/auth/register-phone", response_model=FarmerAuthResponse, status_code=201)
async def auth_register_phone(payload: FarmerPhoneRegisterRequest) -> FarmerAuthResponse:
    """Create a farmer account with a 10-digit mobile number and 6-digit PIN (no email needed)."""
    try:
        farmer = register_local_farmer_phone(
            phone=payload.phone,
            pin=payload.pin,
            farmer_name=payload.farmer_name,
            village=payload.village,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    token = issue_local_token(farmer)
    return FarmerAuthResponse(**farmer, access_token=token, requires_email_confirmation=False)


@app.post("/api/auth/login-phone", response_model=FarmerAuthResponse)
async def auth_login_phone(payload: FarmerPhoneLoginRequest) -> FarmerAuthResponse:
    """Sign in with a 10-digit mobile number and 6-digit PIN."""
    try:
        farmer = authenticate_local_farmer_phone(phone=payload.phone, pin=payload.pin)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except PinLockedError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    token = issue_local_token(farmer)
    return FarmerAuthResponse(**farmer, access_token=token, requires_email_confirmation=False)


@app.post("/api/auth/pin")
async def auth_set_pin(
    payload: FarmerSetPinRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    """Let a signed-in user add or change their mobile number and 6-digit PIN."""
    actor = _require_actor(authorization)
    if actor["user"].get("is_demo"):
        raise HTTPException(status_code=403, detail="PIN cannot be changed on a demo account.")
    try:
        return set_farmer_pin(actor["actor_id"], payload.pin, phone=payload.phone)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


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
    clean_email = payload.email.strip().lower()
    if clean_email.endswith("@shelfzero.local") or demo_seed.get_demo_account_by_email(clean_email) is not None:
        if not is_demo_mode_enabled():
            raise HTTPException(
                status_code=403,
                detail="Demo authentication is disabled (set SHELFZERO_DEMO_MODE=1 to enable demo mode).",
            )
        if not demo_seed.get_demo_account_password():
            raise HTTPException(
                status_code=503,
                detail="Demo account password is not configured (set SHELFZERO_DEMO_ACCOUNT_PASSWORD).",
            )
        with use_demo_db(True):
            _get_demo_state_manager()
            try:
                demo_acct = authenticate_local_farmer(email=clean_email, password=payload.password)
            except PermissionError as exc:
                raise HTTPException(status_code=401, detail=str(exc)) from exc
            demo_acct["is_demo"] = True
            demo_acct["provider"] = "demo_session"
            token = issue_local_token(demo_acct)
            return FarmerAuthResponse(**demo_acct, access_token=token, requires_email_confirmation=False)

    if is_supabase_configured():
        # Allow local SQLite provider/operator accounts even when Supabase handles farmer auth
        try:
            local_acct = authenticate_local_farmer(email=payload.email, password=payload.password)
            if local_acct.get("role", "farmer") != "farmer" or (
                is_demo_mode_enabled() and not str(local_acct.get("supabase_uid") or "").strip()
            ):
                token = issue_local_token(local_acct)
                return FarmerAuthResponse(**local_acct, access_token=token, requires_email_confirmation=False)
        except PermissionError:
            pass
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
@app.post("/api/auth/demo-continue", response_model=FarmerAuthResponse)
async def auth_guest() -> FarmerAuthResponse:
    """Issue a signed demo JWT strictly for farmer.demo1@shelfzero.local ONLY when SHELFZERO_DEMO_MODE=1."""
    if not is_demo_mode_enabled():
        raise HTTPException(
            status_code=403,
            detail="Demo guest access is disabled (set SHELFZERO_DEMO_MODE=1 to enable demo mode).",
        )
    with use_demo_db(True):
        _get_demo_state_manager()
        try:
            res = issue_demo_continue_token()
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        return FarmerAuthResponse(**res)


@app.post("/api/auth/demo-session", response_model=FarmerAuthResponse)
async def auth_demo_session(payload: DemoSessionRequest) -> FarmerAuthResponse:
    """Explicit environment-gated demo role switcher issuing server-signed JWTs."""
    with use_demo_db(True):
        if is_demo_mode_enabled():
            _get_demo_state_manager()
        try:
            res = issue_demo_token(payload.role, payload.org_id)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return FarmerAuthResponse(**res)


@app.get("/api/auth/demo-accounts", response_model=List[FarmerProfile])
async def auth_demo_accounts() -> List[FarmerProfile]:
    """List the 13 isolated demo accounts (never hashes/passwords) ONLY when SHELFZERO_DEMO_MODE=1."""
    if not is_demo_mode_enabled():
        raise HTTPException(
            status_code=403,
            detail="Demo account directory is disabled (set SHELFZERO_DEMO_MODE=1 to enable demo mode).",
        )
    with use_demo_db(True):
        demo_seed.ensure_demo_accounts_seeded()
        return [
            FarmerProfile(
                farmer_id=str(row["farmer_id"]),
                farmer_name=str(row.get("farmer_name") or row["farmer_id"]),
                village=str(row.get("village") or ""),
                email=str(row.get("email") or ""),
                role=str(row.get("role") or "farmer"),
                org_id=str(row.get("org_id") or row["farmer_id"]),
                is_demo=True,
            )
            for row in list_farmers()
        ]


@app.post("/api/demo/reset", response_model=StateSnapshot)
async def reset_demo_only(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> StateSnapshot:
    """Reset ONLY the isolated demo database & in-memory demo state; production data stays untouched."""
    if not is_demo_mode_enabled():
        raise HTTPException(status_code=403, detail="Demo mode is disabled.")
    actor = _require_actor(authorization)
    if not actor["user"].get("is_demo"):
        raise HTTPException(status_code=403, detail="Demo reset requires an active demo session.")
    wsvc.require_role(actor["role"], ("operator",), "reset isolated demo database")
    with use_demo_db(True):
        demo_mgr = _get_demo_state_manager()
        snapshot = demo_mgr.reset()
        await _broadcast_event("crisis_reset", {})
        return snapshot


@app.get("/api/auth/me", response_model=FarmerProfile)
async def auth_me(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> FarmerProfile:
    actor = _require_actor(authorization)
    user = actor["user"]
    if user.get("provider") == "supabase" and user.get("access_token"):
        state_manager.hydrate_farmer_lots(
            load_supabase_batches_for_user(str(user["access_token"]))
        )
    return FarmerProfile(
        farmer_id=user["farmer_id"],
        farmer_name=user["farmer_name"],
        village=user.get("village", ""),
        email=user.get("email", ""),
        role=actor["role"],
        org_id=actor["org_id"],
        is_demo=bool(user.get("is_demo", False)),
    )


@app.get("/api/farmers", response_model=List[FarmerProfile])
async def get_farmers(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[FarmerProfile]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "operator"), "list farmer directory")
    return [
        FarmerProfile(farmer_id=row["farmer_id"], farmer_name=row["farmer_name"], village=row.get("village", ""))
        for row in list_farmers()
    ]


@app.post("/api/farmers", response_model=FarmerProfile, status_code=201)
async def register_farmer(
    payload: FarmerCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> FarmerProfile:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("operator",), "create local farmer profile")
    try:
        created = create_farmer(payload.farmer_name, payload.village)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return FarmerProfile(**created)


@app.get("/api/state", response_model=StateSnapshot)
async def get_state(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> StateSnapshot:
    actor = _require_actor(authorization)
    return state_manager.get_state_snapshot(farmer_id=actor["farmer_ctx_id"])


# ---------------------------------------------------------------------------
# Lots & Storage
# ---------------------------------------------------------------------------

@app.get("/api/lots", response_model=List[Lot])
async def list_lots(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Lot]:
    actor = _require_actor(authorization)
    return state_manager.get_state_snapshot(farmer_id=actor["farmer_ctx_id"]).lots


@app.post("/api/lots", response_model=Lot, status_code=201)
async def create_lot(
    payload: LotCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Lot:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "operator"), "log a crop harvest batch")
    user = actor["user"]
    if actor["role"] == "farmer":
        payload.farmer_id = str(user["farmer_id"])
        payload.farmer_name = str(user["farmer_name"])
    try:
        lot = state_manager.create_lot(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    _sync_lot_if_supabase(lot, user)
    await _broadcast_event("lot_created", {"lot_id": lot.lot_id})
    return lot


@app.post("/api/lots/preset-smallholders", response_model=List[Lot], status_code=201)
async def create_preset_smallholders(
    payload: Optional[PresetSmallholdersRequest] = None,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Lot]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("operator",), "create preset demo smallholder lots")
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
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "operator"), "save a harvest sell plan")
    try:
        lot = state_manager.apply_farmer_plan(
            lot_id=lot_id,
            req=payload,
            farmer_id=actor["farmer_ctx_id"],
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    _sync_lot_if_supabase(lot, actor["user"])
    await _broadcast_event("lot_plan_confirmed", {"lot_id": lot.lot_id})
    return lot


@app.get("/api/lots/{lot_id}/options", response_model=DecisionReport)
async def get_lot_options_alias(
    lot_id: str,
    hold_days: int = Query(default=3, ge=1, le=6),
    lambda_risk: float = Query(default=0.35, ge=0.0, le=2.0),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> DecisionReport:
    actor = _require_actor(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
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
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "storage", "operator"), "book a micro-storage slot")
    try:
        state_manager.assert_lot_owner(payload.lot_id, actor["farmer_ctx_id"])
        chamber = state_manager.book_storage_slot(
            payload.lot_id,
            payload.chamber_id,
            enforce_reservation=True,
            enforce_compatibility=True,
            actor_id=actor["actor_id"],
            actor_role=actor["role"],
        )
        if payload.lot_id in state_manager.lots:
            _sync_lot_if_supabase(state_manager.lots[payload.lot_id], actor["user"])
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    await _broadcast_event("storage_booked", {"lot_id": payload.lot_id, "chamber_id": payload.chamber_id})
    return chamber


@app.post("/api/lots/{lot_id}/split")
async def split_lot_api(
    lot_id: str,
    payload: inv.LotSplitRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "operator"), "split crop lot")
    _assert_lot_custody(actor, lot_id)
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
        res = state_manager.split_lot(
            parent_lot_id=lot_id,
            split_qty_q=payload.split_qty_q,
            actor_id=actor["org_id"] if actor["role"] != "farmer" else actor["actor_id"],
            actor_role=actor["role"],
            reason=payload.reason,
            destination_id=payload.destination_id,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    await _broadcast_event("lot_split", {"parent_lot_id": lot_id, "child_lot_id": res["child_lot"].lot_id})
    return {
        "parent_lot": res["parent_lot"].model_dump(),
        "child_lot": res["child_lot"].model_dump(),
        "parent_inventory": res["parent_inventory"].model_dump(),
        "child_inventory": res["child_inventory"].model_dump(),
    }


@app.get("/api/inventory/lots", response_model=List[inv.InventoryLotRecord])
def list_inventory_lots_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[inv.InventoryLotRecord]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "storage", "transport", "operator"), "view inventory lots")
    if actor["role"] == "farmer":
        return inv.list_inventory_lots(farmer_id=actor["farmer_ctx_id"])
    return inv.list_inventory_lots()


@app.get("/api/inventory/lots/{lot_id}")
def get_inventory_lot_detail_api(
    lot_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "storage", "transport", "operator"), "view inventory lot details")
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    rec = inv.get_inventory_lot(lot_id)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Inventory lot '{lot_id}' not found")
    return {
        "inventory": rec.model_dump(),
        "movements": [m.model_dump() for m in inv.list_inventory_movements(lot_id=lot_id)],
        "reservations": [r.model_dump() for r in inv.list_reservations(lot_id=lot_id)],
    }


@app.post("/api/inventory/lots/{lot_id}/adjust", response_model=inv.InventoryLotRecord)
async def adjust_inventory_lot_api(
    lot_id: str,
    payload: inv.InventoryAdjustmentRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> inv.InventoryLotRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "storage", "operator"), "adjust inventory quantity")
    _assert_lot_custody(actor, lot_id)
    try:
        updated = inv.adjust_inventory_lot(
            lot_id=lot_id,
            adjustment_type=payload.adjustment_type,
            qty_q=payload.qty_q,
            reason=payload.reason,
            actor_id=actor["org_id"],
            actor_role=actor["role"],
            location=payload.location,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if payload.adjustment_type == "quantity_correction" and lot_id in state_manager.lots:
        lot = state_manager.lots[lot_id]
        lot.quantity_q = round(updated.harvested_qty_q, 2)
        if lot.is_real_batch:
            db_store.save_farmer_batch(lot)
    wf_store.append_event(
        entity_type="inventory",
        entity_id=lot_id,
        event_type=f"INVENTORY_{payload.adjustment_type.upper()}",
        actor_id=actor["org_id"],
        actor_role=actor["role"],
        details=f"Adjusted {payload.adjustment_type} ({payload.qty_q}q): {payload.reason}",
        lot_id=lot_id,
    )
    await _broadcast_event("inventory_adjusted", {"lot_id": lot_id})
    return updated


@app.get("/api/inventory/reservations", response_model=List[inv.ReservationRecord])
def list_inventory_reservations_api(
    lot_id: Optional[str] = Query(default=None),
    resource_type: Optional[str] = Query(default=None),
    active_only: bool = Query(default=False),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[inv.ReservationRecord]:
    actor = _require_actor(authorization)
    if actor["role"] == "farmer":
        owned = {lid for lid, l in state_manager.lots.items() if l.farmer_id == actor["farmer_ctx_id"]}
        rows = inv.list_reservations(lot_id=lot_id, resource_type=resource_type, active_only=active_only)
        return [r for r in rows if r.lot_id in owned]
    return inv.list_reservations(lot_id=lot_id, resource_type=resource_type, active_only=active_only)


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
    actor = _require_actor(authorization)
    return state_manager.get_horizon_ledger(
        horizon_hours=horizon_h, farmer_id=actor["farmer_ctx_id"]
    )


@app.get("/api/decisions/{lot_id}", response_model=DecisionReport)
async def get_lot_decisions(
    lot_id: str,
    hold_days: int = Query(default=3, ge=1, le=6),
    lambda_risk: float = Query(default=0.35, ge=0.0, le=2.0),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> DecisionReport:
    actor = _require_actor(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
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
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "transport", "operator"), "dispatch pooled lots")
    try:
        result = state_manager.pool_dispatch(
            lot_ids=req.lot_ids,
            apply=req.apply,
            farmer_id=actor["farmer_ctx_id"],
        )
        if req.apply and actor["role"] == "farmer":
            for route in result.routes:
                for slot in route.fefo_manifest:
                    if slot.lot_id in state_manager.lots:
                        _sync_lot_if_supabase(state_manager.lots[slot.lot_id], actor["user"])
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if req.apply:
        await _broadcast_event("dispatch_pooled", {"routes": len(result.routes)})
    return result


# ---------------------------------------------------------------------------
# Crisis Simulator & 4-Tier Autonomous Rescue Cascade
# ---------------------------------------------------------------------------

@app.post("/api/crisis/inject", response_model=RescueCascadeResult)
async def inject_crisis(
    payload: CrisisInjectRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> RescueCascadeResult:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("operator",), "inject corridor crisis")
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
        trip_id=payload.target_id if payload.target_id and payload.target_id.startswith(("TRK", "TRP")) else None,
        title=f"{result.crisis_type.replace('_', ' ').title()} on {payload.target_id or result.primary_lot_id}",
        summary=result.options[0].reason if result.options else f"Affected lot: {result.primary_lot_id}",
        source="CORRIDOR_FAULT_SIM_OR_TELEMETRY",
        entity_kind=(
            "chamber"
            if (payload.target_id and payload.target_id.startswith("CHM"))
            else ("trip" if (payload.target_id and payload.target_id.startswith(("TRK", "TRP"))) else "lot")
        ),
        status_reason=f"Opened on {result.crisis_type} excursion; requires operator assignment or verified rescue.",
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


async def _ask_farmer_about_rescue(actor: Dict[str, Any], lot_id: str, tier: int) -> Optional[JSONResponse]:
    """The control room cannot decide for a farmer. Their choice becomes a question; None means go ahead."""
    lot = state_manager.lots.get(lot_id)
    if lot is None or not farmer_consent.needs_farmer_yes(lot, actor["role"]):
        return None
    rec = wsvc.execute_rescue_operation(
        state_manager, lot_id, RescueExecuteRequest(tier=tier), actor_id=actor["org_id"], actor_role=actor["role"],
    )
    await _broadcast_event("farmer_asked", {"lot_id": lot_id, "rescue_id": rec.rescue_id})
    return JSONResponse(status_code=202, content={"waiting_for_farmer": True, "farmer_name": lot.farmer_name, "rescue": rec.model_dump()})


@app.post("/api/rescue/approve", response_model=RescueApproveResponse)
async def approve_rescue(
    payload: RescueApproveRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> RescueApproveResponse:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "operator"), "approve rescue option")
    waiting = await _ask_farmer_about_rescue(actor, payload.lot_id, payload.tier)
    if waiting is not None:
        return waiting
    try:
        state_manager.assert_lot_owner(payload.lot_id, actor["farmer_ctx_id"])
        result = state_manager.approve_rescue(lot_id=payload.lot_id, tier=payload.tier)
        if actor["role"] == "farmer":
            _sync_lot_if_supabase(result.lot, actor["user"])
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
    actor = _require_actor(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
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
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "operator"), "approve rescue option")
    waiting = await _ask_farmer_about_rescue(actor, lot_id, payload.tier)
    if waiting is not None:
        return waiting
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
        result = state_manager.approve_rescue(lot_id=lot_id, tier=payload.tier)
        if actor["role"] == "farmer":
            _sync_lot_if_supabase(result.lot, actor["user"])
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
async def reset_crisis(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> StateSnapshot:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("operator",), "reset corridor state")
    if actor["user"].get("is_demo"):
        with use_demo_db(True):
            snapshot = _get_demo_state_manager().reset()
            await _broadcast_event("crisis_reset", {})
            return snapshot
    snapshot = state_manager.reset()
    wf_store.reset_workflow_tables()
    await _broadcast_event("crisis_reset", {})
    return snapshot


# ---------------------------------------------------------------------------
# IoT Telemetry (ESP32 + DHT22) & Sensor Mode
# ---------------------------------------------------------------------------

@app.post("/api/iot/telemetry")
@app.post("/api/telemetry/ingest")
async def ingest_iot_telemetry(
    payload: IotTelemetryRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_device_key: Optional[str] = Header(default=None, alias="X-Device-Key"),
    x_device_id: Optional[str] = Header(default=None, alias="X-Device-ID"),
) -> Dict[str, Any]:
    iot_secret = os.getenv("SHELFZERO_IOT_SECRET", "").strip()
    auth_actor: Optional[Dict[str, Any]] = None
    device_id = str(payload.device_id or x_device_id or "").strip()
    if x_device_key is not None:
        if not iot_secret or not hmac.compare_digest(x_device_key.strip(), iot_secret):
            ntf.record_audit(
                actor_id=device_id or "unknown-device",
                actor_role="device",
                org_id=payload.node_id,
                action="IOT_TELEMETRY_AUTH_FAILED",
                resource_type="node",
                resource_id=payload.node_id,
                outcome="DENIED",
            )
            raise HTTPException(status_code=401, detail="Invalid or unconfigured IoT device key.")
    else:
        auth_actor = _require_actor(authorization)
        wsvc.require_role(auth_actor["role"], ("operator", "storage", "transport"), "ingest IoT telemetry")

    import sqlite3
    import uuid

    reading_ts = payload.reading_ts or datetime.now(timezone.utc).isoformat()
    dedupe_key = (
        payload.idempotency_key
        or (f"{payload.node_id}:{payload.reading_ts}" if payload.reading_ts else f"{payload.node_id}:{uuid.uuid4().hex}")
    )
    reading_id = f"IOT-{uuid.uuid4().hex[:10].upper()}"
    is_live = 0 if payload.is_historical_replay else 1
    source_label = "HISTORICAL_REPLAY" if payload.is_historical_replay else "LIVE_DEVICE_TELEMETRY"

    with wf_store._connect() as conn:
        try:
            conn.execute(
                """
                INSERT INTO iot_readings (
                    reading_id, node_id, lot_id, temp_c, rh_pct, ethylene_ppm, door_open_sec,
                    reading_ts, ingested_at, idempotency_key, device_id, is_live, source
                ) VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    reading_id,
                    payload.node_id,
                    float(payload.temp_c),
                    float(payload.rh_pct),
                    float(payload.ethylene_ppm),
                    int(payload.door_open_sec),
                    reading_ts,
                    datetime.now(timezone.utc).isoformat(),
                    dedupe_key,
                    device_id or (auth_actor["actor_id"] if auth_actor else "device-key"),
                    is_live,
                    source_label,
                ),
            )
            conn.commit()
        except sqlite3.IntegrityError:
            return {
                "accepted": False,
                "duplicate": True,
                "idempotency_key": dedupe_key,
                "node_id": payload.node_id,
                "reason": "Duplicate telemetry idempotency_key ignored.",
            }

    res = state_manager.ingest_iot_telemetry(
        node_id=payload.node_id,
        temp_c=payload.temp_c,
        rh_pct=payload.rh_pct,
        door_open_sec=payload.door_open_sec,
        force=payload.force,
    )
    res.update(
        {
            "duplicate": False,
            "reading_id": reading_id,
            "idempotency_key": dedupe_key,
            "reading_ts": reading_ts,
            "source": source_label,
            "data_type": source_label,
            "is_live": bool(is_live),
            "units": {"temp_c": "C", "rh_pct": "%", "ethylene_ppm": "ppm"},
        }
    )
    if res.get("accepted"):
        await _broadcast_event("iot_telemetry", res)
    return res


@app.get("/api/iot/readings")
def list_iot_readings_api(
    node_id: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Dict[str, Any]]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("operator", "storage", "transport", "aggregator", "farmer"), "view IoT readings")
    sql = "SELECT * FROM iot_readings WHERE 1=1"
    params: List[Any] = []
    if node_id:
        sql += " AND node_id = ?"
        params.append(node_id)
    sql += " ORDER BY ingested_at DESC LIMIT ?"
    params.append(limit)
    with wf_store._connect() as conn:
        rows = conn.execute(sql, params).fetchall()
    return [dict(r) for r in rows]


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
async def inject_telemetry_fault_alias(
    payload: FaultTriggerRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> RescueCascadeResult:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("operator",), "trigger corridor fault")
    mapped = _FAULT_ALIAS_MAP.get(payload.type.lower().strip())
    if mapped is None:
        raise HTTPException(status_code=400, detail=f"Unsupported fault type '{payload.type}'")
    return await inject_crisis(CrisisInjectRequest(type=mapped, target_id=payload.target_id), authorization=authorization)


@app.post("/api/iot/mode")
async def set_sensor_mode(
    payload: SensorModeRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, bool]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("operator",), "change sensor mode")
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
    actor = _require_actor(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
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
    actor = _require_actor(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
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
async def refresh_real_data_prices(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("operator",), "refresh live market data")
    from data_loader import refresh_live_ogd_prices
    from engines.price_forecaster import train_and_forecast_crop

    res = refresh_live_ogd_prices()
    from engines.price_forecaster import invalidate_market_caches

    if res.get("refreshed"):
        invalidate_market_caches()
        res["cache_invalidated"] = True
    else:
        res["cache_invalidated"] = False
    return res


class VoiceParseRequest(BaseModel):
    text: str
    language: Optional[str] = None


class VisionAssessRequest(BaseModel):
    image_base64: str = ""
    lot_id: Optional[str] = None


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
    return parse_farmer_voice(req.text, language=req.language)


@app.get("/api/ml/voice/status")
def ml_voice_status() -> Dict[str, Any]:
    return get_voice_status()


class VoiceSearchRequest(BaseModel):
    query: str
    language: Optional[str] = None


@app.post("/api/ml/voice/search")
def ml_voice_search(
    req: VoiceSearchRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    parsed = parse_farmer_voice(req.query, language=req.language)
    slots = parsed.get("slots", {})
    q_lower = req.query.lower().strip()
    crop_q = slots.get("crop")
    dest_q = slots.get("destination_id")

    snap = state_manager.get_state_snapshot(farmer_id=actor["farmer_ctx_id"])
    matched_lots = [
        {"lot_id": l.lot_id, "crop": l.crop, "quantity_q": l.quantity_q, "risk_status": l.risk_status, "destination_id": l.destination_id}
        for l in snap.lots
        if (not crop_q or l.crop == crop_q) and (not dest_q or l.destination_id == dest_q)
    ][:8]
    words = [w for w in q_lower.split() if len(w) > 3 and w not in ("storage", "cold", "hub", "store")]
    wants_storage = any(k in q_lower for k in ("stor", "cold", "zecc", "solar", "गोदाम", "कोल्ड", "साठव", "भंडार"))
    hub_hits = [
        h for h in state_manager.hubs if any(w in h.name.lower() or w in h.block.lower() for w in words)
    ]
    matched_hubs = [
        {"hub_id": h.hub_id, "name": h.name, "block": h.block}
        for h in (hub_hits or (state_manager.hubs if wants_storage else []))
    ][:5]
    matched_markets = [
        {"market_id": m.market_id, "name": m.name}
        for m in state_manager.markets
        if not dest_q or dest_q in m.market_id or q_lower in m.name.lower()
    ][:5]
    suggested_routes: List[Dict[str, str]] = []
    if any(k in q_lower for k in ("storage", "store", "cold", "zecc", "solar", "गोदाम", "कोल्ड", "साठव", "भंडार")):
        suggested_routes.append({"route": "/storage", "label": "Find Compatible Storage"})
    if any(k in q_lower for k in ("sell", "buyer", "market", "mandi", "विक", "खरेदी", "बाजार", "बेच", "खरीद", "मंडी")):
        suggested_routes.append({"route": "/matching", "label": "View Buyer Matching"})
    if any(k in q_lower for k in ("truck", "transport", "pool", "dispatch", "वाहतूक", "ट्रक", "गाड़ी", "गाडी", "ढुलाई")):
        suggested_routes.append({"route": "/dispatch", "label": "Book Shared Transport"})
    if any(k in q_lower for k in ("weather", "rain", "heat", "हवामान", "पाऊस", "मौसम")):
        suggested_routes.append({"route": "/weather", "label": "Check Weather Warnings"})
    if not suggested_routes:
        suggested_routes.append({"route": "/intelligence", "label": "Inspect Lot Intelligence"})

    intent_val = str(slots.get("intent") or "search")
    return {
        "query": req.query,
        "intent": intent_val,
        "summary": f"Matched {len(matched_lots)} lot(s), {len(matched_hubs)} storage hub(s), and {len(matched_markets)} market(s).",
        "suggested_routes": suggested_routes,
        "parsed": parsed,
        "results": {
            "lots": matched_lots,
            "hubs": matched_hubs,
            "markets": matched_markets,
        },
        "requires_confirmation": True,
    }


@app.post("/api/ml/voice/transcribe")
def ml_voice_transcribe(  # sync on purpose: runs in a worker thread so other users are not blocked
    file: UploadFile = File(...),
    language: Optional[str] = Form(default=None),
) -> Dict[str, Any]:
    audio_bytes = file.file.read()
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
    lot_safety: Optional[Dict[str, Any]] = None
    if req.lot_id and req.lot_id in state_manager.lots:
        from engines.lot_intelligence import assess_lot_safety_eligibility

        lot_safety = assess_lot_safety_eligibility(state_manager.lots[req.lot_id])
    return assess_tomato_image_base64(req.image_base64, lot_safety=lot_safety)


# ---------------------------------------------------------------------------
# Connected 5-Role Supply-Chain Workflow Endpoints
# ---------------------------------------------------------------------------

@app.post("/api/lots/{lot_id}/confirm-plan")
async def confirm_lot_plan(
    lot_id: str,
    payload: FarmerPlanConfirmRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    role, actor_id, farmer_ctx_id = _resolve_actor_context(authorization)
    wsvc.require_role(role, ("farmer", "operator"), "confirm a harvest plan")
    res = wsvc.confirm_farmer_plan(state_manager, lot_id, payload, actor_id, role, farmer_ctx_id)
    await _broadcast_event("plan_confirmed", {"lot_id": lot_id})
    return res


@app.get("/api/lots/{lot_id}/journey")
def get_lot_journey(
    lot_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    role, _actor_id, farmer_ctx_id = _resolve_actor_context(authorization)
    return wsvc.get_lot_journey(state_manager, lot_id, role, farmer_ctx_id)


def _farmer_lot(actor: Dict[str, Any], lot_id: str) -> Lot:
    lot = state_manager.lots.get(lot_id)
    if lot is None:
        raise HTTPException(status_code=404, detail="This crop was not found.")
    if actor["role"] == "farmer" and lot.farmer_id != actor["farmer_ctx_id"]:
        raise HTTPException(status_code=403, detail="You can only see your own crop.")
    return lot


@app.get("/api/farmer/crops")
def farmer_crops_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Dict[str, Any]]:
    """All my harvests with the one next thing to do for each."""
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer",), "see my crops")
    return crop_track.farmer_crops(state_manager, actor["farmer_ctx_id"])


@app.get("/api/lots/{lot_id}/track")
def track_crop_api(
    lot_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    """Where is this crop, who has it, what happens next and how much money."""
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "operator"), "follow a crop")
    return crop_track.track_crop(state_manager, _farmer_lot(actor, lot_id))


@app.get("/api/lots/{lot_id}/sell-options")
def sell_options_api(
    lot_id: str,
    days: int = Query(default=3, ge=1, le=6),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    """Everyone who can take this crop, best money in hand first, and what waiting would do."""
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "operator"), "see buyers for a crop")
    return sell_options.sell_options(state_manager, _farmer_lot(actor, lot_id), days)


@app.post("/api/lots/{lot_id}/parts/{part_id}/answer")
async def answer_crop_question_api(
    lot_id: str,
    part_id: str,
    payload: FarmerAnswerRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    """Only the farmer can say yes or no to a question about their crop."""
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer",), "answer for this crop")
    farmer_consent.answer_part(state_manager, lot_id, part_id, payload.yes, actor["farmer_ctx_id"])
    await _broadcast_event("farmer_answered", {"lot_id": lot_id, "part_id": part_id, "yes": payload.yes})
    return crop_track.track_crop(state_manager, _farmer_lot(actor, lot_id))


@app.post("/api/lots/{lot_id}/parts/{part_id}/cancel")
async def cancel_crop_step_api(
    lot_id: str,
    part_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    """The farmer takes back a request or a yes before the crop is picked up."""
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer",), "cancel this")
    farmer_consent.cancel_part(state_manager, lot_id, part_id, actor["farmer_ctx_id"])
    await _broadcast_event("farmer_cancelled", {"lot_id": lot_id, "part_id": part_id})
    return crop_track.track_crop(state_manager, _farmer_lot(actor, lot_id))


@app.get("/api/collection-requests", response_model=List[CollectionRequestRecord])
def list_collection_requests_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[CollectionRequestRecord]:
    actor = _require_actor(authorization)
    role = actor["role"]
    wsvc.require_role(role, ("farmer", "aggregator", "operator"), "view collection requests")
    rows = wf_store.list_collection_requests(farmer_id=actor["farmer_ctx_id"] if role == "farmer" else None)
    if role == "aggregator":
        rows = [r for r in rows if r.aggregator_id in (actor["org_id"], actor["actor_id"])]
    return rows


@app.post("/api/collection-requests", response_model=CollectionRequestRecord, status_code=201)
async def create_collection_request_api(
    payload: CollectionRequestCreate,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> CollectionRequestRecord:
    actor = _require_actor(authorization)
    role, actor_id = actor["role"], actor["actor_id"]
    wsvc.require_role(role, ("farmer", "aggregator", "operator"), "create a collection request")
    rec = wsvc.create_collection_req(
        state_manager, payload, actor_id, role, actor["farmer_ctx_id"], actor_org_id=actor["org_id"]
    )
    await _broadcast_event("collection_requested", {"request_id": rec.request_id, "lot_id": rec.lot_id})
    return rec


@app.patch("/api/collection-requests/{request_id}", response_model=CollectionRequestRecord)
async def update_collection_request_api(
    request_id: str,
    payload: CollectionRequestAction,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> CollectionRequestRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "operator"), "accept or update collection requests")
    rec = wsvc.act_on_collection_req(
        state_manager, request_id, payload, actor["actor_id"], actor["role"],
        actor_org_aliases={actor["org_id"], actor["actor_id"]},
    )
    await _broadcast_event("collection_updated", {"request_id": rec.request_id, "status": rec.status})
    return rec


@app.get("/api/consignments", response_model=List[ConsignmentRecord])
def list_consignments_api(
    lot_id: Optional[str] = Query(default=None),
    available_only: bool = Query(default=False),
    include_closed: bool = Query(default=False),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[ConsignmentRecord]:
    actor = _require_actor(authorization)
    role = actor["role"]
    cons = wf_store.list_consignments(lot_id=lot_id)
    if role == "farmer" and actor["farmer_ctx_id"]:
        cons = [c for c in cons if any(i.farmer_id == actor["farmer_ctx_id"] for i in c.items)]
    elif role == "buyer":
        if include_closed and not available_only:
            ordered_cids = {o.consignment_id for o in wf_store.list_buyer_orders(buyer_id=actor["org_id"])}
            cons = [
                c
                for c in cons
                if c.procurement_eligible
                or c.buyer_id == actor["org_id"]
                or c.consignment_id in ordered_cids
            ]
        else:
            cons = [
                c
                for c in cons
                if c.procurement_eligible
                and (c.buyer_id is None or c.buyer_id == actor["org_id"])
            ]
    elif role == "aggregator":
        # Aggregator sees consignments belonging to their org
        cons = [c for c in cons if c.aggregator_id == actor["org_id"] or c.aggregator_id == actor["actor_id"]]
    if available_only:
        cons = [c for c in cons if c.procurement_eligible]
    return cons


@app.post("/api/consignments", response_model=ConsignmentRecord, status_code=201)
async def create_consignment_api(
    payload: ConsignmentCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> ConsignmentRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "operator"), "create a consignment")
    con = wsvc.create_consignment_from_lots(state_manager, payload, actor["org_id"], actor["role"])
    await _broadcast_event("consignment_created", {"consignment_id": con.consignment_id})
    return con


@app.get("/api/consignments/{consignment_id}", response_model=ConsignmentRecord)
def get_consignment_api(
    consignment_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> ConsignmentRecord:
    actor = _require_actor(authorization)
    role = actor["role"]
    con = wf_store.get_consignment(consignment_id)
    if not con:
        raise HTTPException(status_code=404, detail=f"Consignment '{consignment_id}' not found")
    if role == "farmer" and not any(i.farmer_id == actor["farmer_ctx_id"] for i in con.items):
        raise HTTPException(status_code=403, detail="Not authorized to view this consignment")
    if role == "buyer":
        ordered_cids = {o.consignment_id for o in wf_store.list_buyer_orders(buyer_id=actor["org_id"])}
        is_open_to_buyer = con.procurement_eligible and (con.buyer_id is None or con.buyer_id == actor["org_id"])
        if not is_open_to_buyer and con.buyer_id != actor["org_id"] and con.consignment_id not in ordered_cids:
            raise HTTPException(status_code=403, detail="Not authorized to view this consignment")
    elif role == "aggregator" and con.aggregator_id not in (actor["org_id"], actor["actor_id"]):
        raise HTTPException(status_code=403, detail="Not authorized to view another aggregator's consignment")
    return con


@app.get("/api/buyer-orders", response_model=List[BuyerOrderRecord])
def list_buyer_orders_api(
    consignment_id: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[BuyerOrderRecord]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "buyer", "operator"), "view buyer orders")
    if actor["role"] == "buyer":
        return wf_store.list_buyer_orders(consignment_id=consignment_id, buyer_id=actor["org_id"])
    orders = wf_store.list_buyer_orders(consignment_id=consignment_id)
    if actor["role"] == "aggregator":
        owned_cids = {
            c.consignment_id
            for c in wf_store.list_consignments()
            if c.aggregator_id in (actor["org_id"], actor["actor_id"])
        }
        return [o for o in orders if o.consignment_id in owned_cids]
    return orders


@app.post("/api/consignments/{consignment_id}/buyer-orders", response_model=BuyerOrderRecord, status_code=201)
async def create_buyer_order_api(
    consignment_id: str,
    payload: BuyerOrderCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> BuyerOrderRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "buyer", "operator"), "create buyer orders")
    eff_actor_id = actor["org_id"] if actor["role"] == "buyer" else actor["actor_id"]
    order = wsvc.create_order_for_consignment(
        state_manager,
        consignment_id,
        payload,
        eff_actor_id,
        actor["role"],
        actor_name=str(actor["user"].get("farmer_name") or ""),
        actor_org_aliases={actor["org_id"], actor["actor_id"]},
    )
    await _broadcast_event("buyer_order_created", {"order_id": order.order_id})
    con = wf_store.get_consignment(consignment_id)
    if con:
        ntf.emit_notification(
            category="buyer_offer_order",
            recipient_role="aggregator",
            recipient_org_id=con.aggregator_id,
            title=f"New Buyer Offer on {consignment_id}",
            message=f"{order.buyer_name} offered ₹{order.agreed_rate_inr_q:,.0f}/q for {order.agreed_qty_q}q {order.crop}.",
            priority="HIGH",
            entity_type="buyer_order",
            entity_id=order.order_id,
            dedupe_key=f"order_created:{order.order_id}",
        )
    ntf.record_audit(
        actor_id=actor["actor_id"],
        actor_role=actor["role"],
        org_id=actor["org_id"],
        action="BUYER_ORDER_CREATED",
        resource_type="buyer_order",
        resource_id=order.order_id,
    )
    return order


@app.patch("/api/buyer-orders/{order_id}", response_model=BuyerOrderRecord)
async def update_buyer_order_api(
    order_id: str,
    payload: BuyerOrderUpdateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> BuyerOrderRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "buyer", "operator"), "update buyer orders")
    eff_actor_id = actor["org_id"] if actor["role"] == "buyer" else actor["actor_id"]
    order = wsvc.act_on_buyer_order(
        state_manager,
        order_id,
        payload,
        eff_actor_id,
        actor["role"],
        actor_org_aliases={actor["org_id"], actor["actor_id"]},
    )
    await _broadcast_event("buyer_order_updated", {"order_id": order.order_id, "status": order.status})
    con = wf_store.get_consignment(order.consignment_id)
    if con:
        ntf.emit_notification(
            category="buyer_offer_order",
            recipient_role="aggregator",
            recipient_org_id=con.aggregator_id,
            title=f"Order {order.order_id}: {order.status}",
            message=f"Buyer {order.buyer_name} updated order {order.order_id} to {order.status}.",
            priority="HIGH" if order.status == "DISPUTED" else "MEDIUM",
            entity_type="buyer_order",
            entity_id=order.order_id,
            dedupe_key=f"order_upd:{order.order_id}:{order.status}",
        )
        for item in con.items:
            ntf.emit_notification(
                category="buyer_offer_order",
                recipient_role="farmer",
                recipient_org_id=item.farmer_id,
                **farmer_messages.buyer_order(order.crop, item.allocated_qty_q, order.status, order.buyer_name, item.lot_id),
                priority="MEDIUM",
                entity_type="buyer_order",
                entity_id=order.order_id,
                dedupe_key=f"order_farmer:{order.order_id}:{item.farmer_id}:{order.status}",
            )
    ntf.record_audit(
        actor_id=actor["actor_id"],
        actor_role=actor["role"],
        org_id=actor["org_id"],
        action="BUYER_ORDER_UPDATED",
        resource_type="buyer_order",
        resource_id=order.order_id,
        details={"status": order.status},
    )
    return order


@app.get("/api/buyer/demands", response_model=List[BuyerDemandRecord])
def list_buyer_demands_api(
    status: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[BuyerDemandRecord]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("buyer", "aggregator", "farmer", "operator"), "view buyer demands")
    if actor["role"] == "buyer":
        return wf_store.list_buyer_demands(buyer_id=actor["org_id"], status=status)
    return wf_store.list_buyer_demands(status=status or "OPEN")


@app.post("/api/buyer/demands", response_model=BuyerDemandRecord, status_code=201)
async def create_buyer_demand_api(
    payload: BuyerDemandCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> BuyerDemandRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("buyer", "operator"), "post buyer demand")
    if payload.destination_id not in {m.market_id for m in state_manager.markets}:
        raise HTTPException(status_code=422, detail=f"Unknown destination '{payload.destination_id}'.")
    rec = wf_store.create_buyer_demand(
        buyer_id=actor["org_id"],
        buyer_name=str(actor["user"].get("farmer_name") or actor["org_id"]),
        crop=payload.crop,
        grade=payload.grade,
        qty_q=payload.qty_q,
        max_price_inr_q=payload.max_price_inr_q,
        destination_id=payload.destination_id,
        needed_by=payload.needed_by,
        notes=payload.notes,
    )
    wf_store.append_event(
        entity_type="buyer_demand",
        entity_id=rec.demand_id,
        event_type="BUYER_DEMAND_POSTED",
        actor_id=actor["org_id"],
        actor_role=actor["role"],
        details=f"{rec.buyer_name} posted demand: {rec.qty_q}q {rec.crop} <= ₹{rec.max_price_inr_q:.0f}/q",
    )
    await _broadcast_event("buyer_demand_created", {"demand_id": rec.demand_id})
    return rec


@app.patch("/api/buyer/demands/{demand_id}", response_model=BuyerDemandRecord)
async def update_buyer_demand_api(
    demand_id: str,
    payload: BuyerDemandUpdateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> BuyerDemandRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("buyer", "operator"), "update buyer demand")
    cur = wf_store.get_buyer_demand(demand_id)
    if not cur:
        raise HTTPException(status_code=404, detail=f"Demand '{demand_id}' not found")
    _assert_provider_org(actor, cur.buyer_id, "buyer demand")
    rec = wf_store.update_buyer_demand(demand_id, payload.status, payload.notes)
    await _broadcast_event("buyer_demand_updated", {"demand_id": rec.demand_id, "status": rec.status})
    return rec


@app.get("/api/settlements", response_model=List[SettlementRecord])
def list_settlements_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[SettlementRecord]:
    actor = _require_actor(authorization)
    role = actor["role"]
    wsvc.require_role(role, ("farmer", "aggregator", "operator"), "view settlements")
    rows = wf_store.list_settlements(farmer_id=actor["farmer_ctx_id"] if role == "farmer" else None)
    if role == "aggregator":
        owned_cids = {
            c.consignment_id
            for c in wf_store.list_consignments()
            if c.aggregator_id in (actor["org_id"], actor["actor_id"])
        }
        return [s for s in rows if s.consignment_id in owned_cids]
    return rows


@app.post("/api/settlements", response_model=SettlementRecord, status_code=201)
async def create_settlement_api(
    payload: SettlementCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> SettlementRecord:
    actor = _require_actor(authorization)
    role, actor_id = actor["role"], actor["actor_id"]
    wsvc.require_role(role, ("aggregator", "operator"), "create settlements")
    if role == "aggregator":
        con = wf_store.get_consignment(payload.consignment_id)
        if con is not None and con.aggregator_id not in (actor["org_id"], actor["actor_id"]):
            raise HTTPException(status_code=403, detail="Not authorized to create settlement for another aggregator's consignment.")
    s = wsvc.create_consignment_settlement(state_manager, payload, actor_id, role)
    await _broadcast_event("settlement_created", {"settlement_id": s.settlement_id})
    for sh in s.farmer_shares:
        ntf.emit_notification(
            category="settlement_update",
            recipient_role="farmer",
            recipient_org_id=sh.farmer_id,
            **farmer_messages.money_ready(
                state_manager.lots[sh.lot_id].crop if sh.lot_id in state_manager.lots else "crop", sh.qty_q, sh.net_due_inr, sh.lot_id),
            priority="HIGH",
            entity_type="settlement",
            entity_id=s.settlement_id,
            dedupe_key=f"settlement:{s.settlement_id}:{sh.farmer_id}",
        )
    return s


@app.get("/api/settlements/{settlement_id}", response_model=SettlementRecord)
def get_settlement_api(
    settlement_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> SettlementRecord:
    actor = _require_actor(authorization)
    role, farmer_ctx_id = actor["role"], actor["farmer_ctx_id"]
    wsvc.require_role(role, ("farmer", "aggregator", "operator"), "view settlement")
    s = wf_store.get_settlement(settlement_id)
    if not s:
        raise HTTPException(status_code=404, detail=f"Settlement '{settlement_id}' not found")
    if role == "farmer" and not any(sh.farmer_id == farmer_ctx_id for sh in s.farmer_shares):
        raise HTTPException(status_code=403, detail="Not authorized to view this settlement")
    if role == "aggregator":
        con = wf_store.get_consignment(s.consignment_id)
        if con is not None and con.aggregator_id not in (actor["org_id"], actor["actor_id"]):
            raise HTTPException(status_code=403, detail="Not authorized to view another aggregator's settlement")
    return s


@app.post("/api/settlements/{settlement_id}/payments", response_model=SettlementRecord)
async def add_settlement_payment_api(
    settlement_id: str,
    payload: SettlementPaymentCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> SettlementRecord:
    actor = _require_actor(authorization)
    role, actor_id = actor["role"], actor["actor_id"]
    wsvc.require_role(role, ("aggregator", "operator"), "record settlement payments")
    existing_s = wf_store.get_settlement(settlement_id)
    if not existing_s:
        raise HTTPException(status_code=404, detail=f"Settlement '{settlement_id}' not found")
    if role == "aggregator":
        con = wf_store.get_consignment(existing_s.consignment_id)
        if con is not None and con.aggregator_id not in (actor["org_id"], actor["actor_id"]):
            raise HTTPException(status_code=403, detail="Not authorized to pay another aggregator's settlement")
    s = wsvc.add_settlement_payment(state_manager, settlement_id, payload, actor_id, role)
    await _broadcast_event("settlement_payment_recorded", {"settlement_id": s.settlement_id, "status": s.status})
    return s


def _resolve_hub_for_chamber(chamber_id: str) -> str:
    for h in state_manager.hubs:
        if any(c.chamber_id == chamber_id for c in h.chambers):
            return h.hub_id
    return ""


def _storage_hub_allowed_for_actor(actor: Dict[str, Any], hub_id: str) -> bool:
    if actor["role"] == "operator":
        return True
    if not hub_id or hub_id == actor["org_id"] or hub_id == actor["actor_id"]:
        return True
    if is_demo_db_active():
        return False
    owned_storage_orgs = {
        str(f.get("org_id") or "")
        for f in db_store.list_farmers()
        if str(f.get("role") or "") == "storage" and f.get("org_id")
    }
    return hub_id not in owned_storage_orgs


@app.get("/api/storage/bookings", response_model=List[StorageBookingRecord])
def list_storage_bookings_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[StorageBookingRecord]:
    actor = _require_actor(authorization)
    role = actor["role"]
    wsvc.require_role(role, ("farmer", "aggregator", "storage", "operator"), "view storage bookings")
    rows = wf_store.list_storage_bookings(farmer_id=actor["farmer_ctx_id"] if role == "farmer" else None)
    if role == "storage":
        return [
            b
            for b in rows
            if _storage_hub_allowed_for_actor(actor, b.hub_id or _resolve_hub_for_chamber(b.chamber_id))
        ]
    return rows


@app.post("/api/storage/bookings", response_model=StorageBookingRecord, status_code=201)
async def create_storage_booking_api(
    payload: StorageBookingCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> StorageBookingRecord:
    role, actor_id, farmer_ctx_id = _resolve_actor_context(authorization)
    wsvc.require_role(role, ("farmer", "aggregator", "storage", "operator"), "request storage booking")
    bkg = wsvc.request_storage_booking(state_manager, payload, actor_id, role, farmer_ctx_id)
    await _broadcast_event("storage_booking_requested", {"booking_id": bkg.booking_id, "lot_id": bkg.lot_id})
    return bkg


@app.patch("/api/storage/bookings/{booking_id}", response_model=StorageBookingRecord)
async def update_storage_booking_api(
    booking_id: str,
    payload: StorageBookingUpdateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> StorageBookingRecord:
    actor = _require_actor(authorization)
    role, actor_id = actor["role"], actor["actor_id"]
    wsvc.require_role(role, ("storage", "operator"), "approve, receive, or release storage bookings")
    existing_bkg = wf_store.get_storage_booking(booking_id)
    if not existing_bkg:
        raise HTTPException(status_code=404, detail=f"Storage booking '{booking_id}' not found")
    if role == "storage":
        booking_hub = existing_bkg.hub_id or _resolve_hub_for_chamber(existing_bkg.chamber_id)
        if not _storage_hub_allowed_for_actor(actor, booking_hub):
            raise HTTPException(
                status_code=403,
                detail=f"Organization '{actor['org_id']}' is not authorized to access storage booking ('{booking_hub}').",
            )
        if payload.chamber_id and payload.chamber_id != existing_bkg.chamber_id:
            target_hub = _resolve_hub_for_chamber(payload.chamber_id)
            if not target_hub:
                raise HTTPException(status_code=404, detail=f"Chamber '{payload.chamber_id}' not found")
            if not _storage_hub_allowed_for_actor(actor, target_hub):
                raise HTTPException(
                    status_code=403,
                    detail=f"Organization '{actor['org_id']}' is not authorized to access target storage chamber ('{target_hub}').",
                )
    bkg = wsvc.act_on_storage_booking(state_manager, booking_id, payload, actor_id, role)
    await _broadcast_event("storage_booking_updated", {"booking_id": bkg.booking_id, "status": bkg.status})
    ntf.emit_notification(
        category="storage_booking_update",
        recipient_role="farmer",
        recipient_org_id=bkg.farmer_id,
        **farmer_messages.store_booking(
            bkg.status, bkg.crop, bkg.requested_qty_q,
            farmer_consent.party(state_manager, "storage", bkg.hub_id)["name"] or "The cold store", bkg.lot_id),
        priority="MEDIUM",
        entity_type="storage_booking",
        entity_id=bkg.booking_id,
        dedupe_key=f"sbkg:{bkg.booking_id}:{bkg.status}",
    )
    return bkg


@app.get("/api/storage/chambers/{chamber_id}/health")
def get_chamber_health_api(
    chamber_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "storage", "operator"), "view chamber health")
    ch = state_manager._find_chamber(chamber_id)
    if not ch:
        raise HTTPException(status_code=404, detail=f"Chamber '{chamber_id}' not found")
    cap_sum = inv.get_chamber_capacity_summary(chamber_id, ch.capacity_q, ch.occupied_q)
    ch_lots = sorted(
        [state_manager.lots[lid] for lid in ch.lot_ids if lid in state_manager.lots],
        key=lambda l: l.effective_rsl_hours,
    )
    history = wf_store.list_iot_readings(node_id=chamber_id, limit=100, ascending=True)
    latest_reading = history[-1] if history else None
    if latest_reading is not None:
        raw_src = str(latest_reading.get("source") or "")
        reading_mode = "PHYSICAL_SENSOR" if latest_reading.get("is_live") else ("MANUAL_ENTRY" if "MANUAL" in raw_src.upper() else "SIMULATED_OR_REPLAY")
    else:
        reading_mode = "SIMULATED_BASELINE" if state_manager.virtual_mode else "CURRENT_CHAMBER_STATE"
    return {
        "chamber": ch.model_dump(),
        "reserved_q": cap_sum["reserved_q"],
        "unreserved_free_q": cap_sum["available_q"],
        "source": "Simulated / Replay IoT Telemetry" if state_manager.virtual_mode else "ESP32 Telemetry Stream",
        "reading_mode": reading_mode,
        "history_count": len(history),
        "has_historical_series": len(history) >= 2,
        "history": history,
        "history_unavailable_reason": (
            None
            if len(history) >= 2
            else (
                f"Only {len(history)} environmental reading(s) persisted in iot_readings for {chamber_id}; "
                "at least 2 timestamped readings are required to plot historical trends."
            )
        ),
        "lots_fefo": [l.model_dump() for l in ch_lots],
    }


@app.get("/api/storage/chambers/{chamber_id}/history")
def get_chamber_history_api(
    chamber_id: str,
    limit: int = Query(default=100, ge=1, le=500),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "storage", "operator"), "view chamber history")
    ch = state_manager._find_chamber(chamber_id)
    if not ch:
        raise HTTPException(status_code=404, detail=f"Chamber '{chamber_id}' not found")
    history = wf_store.list_iot_readings(node_id=chamber_id, limit=limit, ascending=True)
    return {
        "chamber_id": chamber_id,
        "chamber_name": ch.name,
        "current": {"temp_c": ch.temp_c, "rh_pct": ch.rh_pct, "door_open_sec": ch.door_open_sec},
        "history_count": len(history),
        "has_historical_series": len(history) >= 2,
        "history": history,
        "history_unavailable_reason": (
            None
            if len(history) >= 2
            else f"Historical telemetry unavailable (< 2 persisted readings for chamber {chamber_id})."
        ),
    }


@app.get("/api/transport/requests")
def list_transport_requests_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Dict[str, Any]]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("transport", "aggregator", "operator"), "view transport requests")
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
def list_transport_vehicles_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[TransportVehicleRecord]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("transport", "aggregator", "operator"), "view transport vehicles")
    vehs = wf_store.list_vehicles()
    if actor["role"] == "transport":
        return [v for v in vehs if v.owner_id == actor["org_id"]]
    return vehs


@app.post("/api/transport/vehicles", response_model=TransportVehicleRecord, status_code=201)
def create_transport_vehicle_api(
    payload: TransportVehicleCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> TransportVehicleRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("transport", "operator"), "register vehicles")
    owner_id = actor["org_id"] if actor["role"] == "transport" else "TRN-01"
    return wf_store.create_vehicle(
        name=payload.name,
        vehicle_type=payload.vehicle_type,
        capacity_q=payload.capacity_q,
        cooling_type=payload.cooling_type,
        driver_name=payload.driver_name,
        driver_phone=payload.driver_phone,
        condition_note=payload.condition_note,
        owner_id=owner_id,
    )


@app.get("/api/transport/trips", response_model=List[TransportTripRecord])
def list_transport_trips_api(
    lot_id: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[TransportTripRecord]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("transport", "aggregator", "operator", "farmer"), "view transport dispatch trips")
    trips = wf_store.list_trips(lot_id=lot_id)
    if actor["role"] == "farmer":
        owned_ids = {lid for lid, lot in state_manager.lots.items() if lot.farmer_id == actor["farmer_ctx_id"]}
        trips = [t for t in trips if any(lid in owned_ids for lid in t.lot_ids)]
    elif actor["role"] == "transport":
        trips = [t for t in trips if t.owner_id == actor["org_id"]]
    return trips


@app.post("/api/transport/trips", response_model=TransportTripRecord, status_code=201)
async def create_transport_trip_api(
    payload: TransportTripCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> TransportTripRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("transport", "operator"), "assign transport trips")
    trip = wsvc.assign_transport_trip(
        state_manager, payload, actor["actor_id"], actor["role"], actor_org_id=actor["org_id"]
    )
    await _broadcast_event("trip_assigned", {"trip_id": trip.trip_id})
    return trip


@app.get("/api/transport/trips/{trip_id}", response_model=TransportTripRecord)
def get_transport_trip_api(
    trip_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> TransportTripRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("transport", "aggregator", "operator"), "view transport trip details")
    t = wf_store.get_trip(trip_id)
    if not t:
        raise HTTPException(status_code=404, detail=f"Trip '{trip_id}' not found")
    if actor["role"] == "transport":
        _assert_provider_org(actor, t.owner_id, "transport trip")
    return t


@app.patch("/api/transport/trips/{trip_id}", response_model=TransportTripRecord)
async def update_transport_trip_api(
    trip_id: str,
    payload: TransportTripUpdateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> TransportTripRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("transport", "operator"), "update trip status or delivery proof")
    trip = wsvc.update_transport_trip_status(
        state_manager, trip_id, payload, actor["actor_id"], actor["role"], actor_org_id=actor["org_id"]
    )
    await _broadcast_event("trip_updated", {"trip_id": trip.trip_id, "status": trip.status})
    return trip


@app.get("/api/operator/overview")
def get_operator_overview_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    role, _actor_id, _ = _resolve_actor_context(authorization)
    wsvc.require_role(role, ("operator",), "view operator corridor overview")
    return wsvc.get_operator_overview(state_manager)


@app.get("/api/operator/action-queue")
def get_operator_queue_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Dict[str, Any]]:
    role, _actor_id, _ = _resolve_actor_context(authorization)
    wsvc.require_role(role, ("operator",), "view operator action queue")
    return wsvc.get_operator_action_queue(state_manager)


@app.get("/api/operator/incidents", response_model=List[OperatorIncidentRecord])
def list_operator_incidents_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[OperatorIncidentRecord]:
    role, _actor_id, _ = _resolve_actor_context(authorization)
    wsvc.require_role(role, ("operator", "aggregator", "storage", "transport"), "view corridor incidents")
    incs = wf_store.list_incidents()
    if role != "operator":
        incs = [i for i in incs if i.assigned_role == role or i.status == "OPEN"]
    return incs


@app.post("/api/operator/incidents", response_model=OperatorIncidentRecord, status_code=201)
async def create_operator_incident_api(
    payload: OperatorIncidentCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> OperatorIncidentRecord:
    role, actor_id, org_id = _resolve_actor_context(authorization)
    wsvc.require_role(role, ("operator",), "escalate operational incident")
    inc = wsvc.escalate_operator_incident(state_manager, payload, actor_id, role)
    ntf.record_audit(
        actor_id=actor_id,
        actor_role=role,
        org_id=org_id or actor_id,
        action="INCIDENT_ESCALATED",
        resource_type="operator_incident",
        resource_id=inc.incident_id,
        details={"target_id": inc.target_id, "crisis_type": inc.crisis_type},
    )
    await _broadcast_event("incident_created", {"incident_id": inc.incident_id, "target_id": inc.target_id})
    return inc


@app.post("/api/operator/incidents/{incident_id}/actions", response_model=OperatorIncidentRecord)
async def act_on_incident_api(
    incident_id: str,
    payload: IncidentActionRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> OperatorIncidentRecord:
    role, actor_id, _ = _resolve_actor_context(authorization)
    wsvc.require_role(role, ("operator", "aggregator", "storage", "transport"), "update incident rescue actions")
    inc = wsvc.act_on_incident(state_manager, incident_id, payload, actor_id, role)
    await _broadcast_event("incident_updated", {"incident_id": inc.incident_id, "status": inc.status})
    return inc


@app.get("/api/entities/{entity_type}/{entity_id}/events", response_model=List[WorkflowEventRecord])
def get_entity_events_api(
    entity_type: str,
    entity_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[WorkflowEventRecord]:
    actor = _require_actor(authorization)
    if actor["role"] == "farmer" and entity_type == "lot":
        try:
            state_manager.assert_lot_owner(entity_id, actor["farmer_ctx_id"])
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
    if entity_type == "lot":
        return wf_store.list_events(lot_id=entity_id, limit=100)
    if entity_type == "consignment":
        if wf_store.get_consignment(entity_id) is not None:
            get_consignment_api(entity_id, authorization)  # same access rule as the consignment itself
        rows = wf_store.list_events(consignment_id=entity_id, limit=100)
    else:
        rows = wf_store.list_events(entity_type=entity_type, entity_id=entity_id, limit=100)
    if actor["role"] == "farmer":
        own = {l.lot_id for l in state_manager.lots.values() if l.farmer_id == actor["farmer_ctx_id"]}
        rows = [e for e in rows if e.lot_id in own or e.actor_id == actor["actor_id"]]
    return rows


# ---------------------------------------------------------------------------
# Farmer-View Endpoints (Aggregators, Listings, Bookings, Trips, Activity)
# ---------------------------------------------------------------------------

@app.get("/api/aggregators", response_model=List[AggregatorInfo])
def list_aggregators_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[AggregatorInfo]:
    _require_actor(authorization)
    return state_manager.get_aggregators()


@app.post("/api/listings", response_model=ListingRecord, status_code=201)
async def create_listing_api(
    payload: ListingCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> ListingRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "operator"), "create harvest listing")
    listed = state_manager.lots.get(payload.lot_id)
    if listed is not None and farmer_consent.needs_farmer_yes(listed, actor["role"]):
        raise HTTPException(status_code=403, detail="Only the farmer can give this crop to a group. Ask the farmer first.")
    try:
        rec = state_manager.create_listing(
            lot_id=payload.lot_id,
            aggregator_id=payload.aggregator_id,
            expected_price_inr_q=payload.expected_price_inr_q,
            farmer_id=actor["farmer_ctx_id"],
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    await _broadcast_event("listing_created", {"listing_id": rec.listing_id, "lot_id": rec.lot_id})
    return rec


@app.get("/api/listings", response_model=List[ListingRecord])
def list_listings_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[ListingRecord]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "operator"), "view listings")
    if actor["role"] == "aggregator":
        return state_manager.get_listings(aggregator_id=actor["org_id"])
    return state_manager.get_listings(farmer_id=actor["farmer_ctx_id"])


@app.post("/api/bookings/storage", response_model=FarmerBookingRecord, status_code=201)
async def create_farmer_storage_booking_api(
    payload: FarmerBookingStorageCreate,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> FarmerBookingRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "operator"), "request storage booking")
    req_type = payload.requester_type
    req_id = payload.requester_id
    farmer_id: Optional[str] = None
    if actor["role"] == "farmer":
        req_type = "farmer"
        req_id = actor["actor_id"]
        farmer_id = actor["farmer_ctx_id"]
    elif actor["role"] == "aggregator":
        if payload.requester_type != "aggregator":
            raise HTTPException(status_code=403, detail="Aggregators must book with requester_type='aggregator'.")
        req_id = actor["org_id"]
        if payload.listing_id and payload.listing_id in state_manager.listings:
            _assert_provider_org(actor, state_manager.listings[payload.listing_id].aggregator_id, "listing")
    try:
        rec = state_manager.create_storage_booking_request(
            lot_id=payload.lot_id,
            chamber_id=payload.provider_id,
            duration_days=payload.duration_days,
            farmer_id=farmer_id,
            requester_type=req_type,
            requester_id=req_id,
            listing_id=payload.listing_id,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    await _broadcast_event("booking_created", {"booking_id": rec.booking_id, "type": "storage"})
    return rec


@app.post("/api/bookings/transport", response_model=FarmerBookingRecord, status_code=201)
async def create_farmer_transport_booking_api(
    payload: FarmerBookingTransportCreate,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> FarmerBookingRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "operator"), "book shared transport")
    req_type = payload.requester_type
    req_id = payload.requester_id
    farmer_id: Optional[str] = None
    if actor["role"] == "farmer":
        req_type = "farmer"
        req_id = actor["actor_id"]
        farmer_id = actor["farmer_ctx_id"]
    elif actor["role"] == "aggregator":
        if payload.requester_type != "aggregator":
            raise HTTPException(status_code=403, detail="Aggregators must book with requester_type='aggregator'.")
        req_id = actor["org_id"]
        if payload.listing_id and payload.listing_id in state_manager.listings:
            _assert_provider_org(actor, state_manager.listings[payload.listing_id].aggregator_id, "listing")
    try:
        rec = state_manager.create_transport_booking(
            lot_id=payload.lot_id,
            trip_id=payload.provider_id,
            farmer_id=farmer_id,
            requester_type=req_type,
            requester_id=req_id,
            listing_id=payload.listing_id,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    await _broadcast_event("booking_created", {"booking_id": rec.booking_id, "type": "transport"})
    return rec


@app.patch("/api/bookings/{booking_id}/status", response_model=FarmerBookingRecord)
async def update_farmer_booking_status_api(
    booking_id: str,
    payload: FarmerBookingStatusUpdate,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> FarmerBookingRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "storage", "transport", "operator"), "update booking status")
    existing = state_manager.farmer_bookings.get(booking_id)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"Booking '{booking_id}' not found")
    role = actor["role"]
    if role == "farmer":
        if payload.status != "REJECTED":
            raise HTTPException(status_code=403, detail="Farmers may only cancel/reject their own bookings.")
    elif role == "storage":
        if existing.type != "storage":
            raise HTTPException(status_code=403, detail="Storage provider cannot update transport bookings.")
        hub_id = existing.hub_id
        if not hub_id:
            for h in state_manager.hubs:
                if any(c.chamber_id == existing.provider_id for c in h.chambers):
                    hub_id = h.hub_id
                    break
        _assert_provider_org(actor, hub_id or "", "storage booking")
    elif role == "transport":
        if existing.type != "transport":
            raise HTTPException(status_code=403, detail="Transporter cannot update storage bookings.")
        trip = next((t for t in state_manager.shared_trips if t["trip_id"] == existing.provider_id), None)
        _assert_provider_org(actor, str((trip or {}).get("owner_id") or ""), "transport booking")
    try:
        rec = state_manager.update_booking_status(
            booking_id=booking_id,
            status=payload.status,
            farmer_id=actor["farmer_ctx_id"],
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
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[SharedTripView]:
    actor = _require_actor(authorization)
    return state_manager.get_shared_trips(
        destination_id=destination_id,
        crop=crop,
        owner_id=owner_id,
        upcoming_only=actor["role"] in ("farmer", "aggregator"),
    )


@app.post("/api/trips", response_model=SharedTripView, status_code=201)
async def create_shared_trip_api(
    payload: SharedTripCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> SharedTripView:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("transport", "operator"), "publish shared trip")
    _assert_provider_org(actor, payload.owner_id, "shared trip")
    try:
        trip = state_manager.create_shared_trip(payload)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    await _broadcast_event("trip_created", {"trip_id": trip.trip_id})
    return trip


@app.patch("/api/trips/{trip_id}", response_model=SharedTripView)
async def update_shared_trip_api(
    trip_id: str,
    payload: SharedTripUpdateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> SharedTripView:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("transport", "operator"), "update shared trip")
    existing = next((t for t in state_manager.shared_trips if t["trip_id"] == trip_id), None)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"Trip '{trip_id}' not found")
    _assert_provider_org(actor, str(existing.get("owner_id") or ""), "shared trip")
    try:
        trip = state_manager.update_shared_trip(trip_id, payload)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    await _broadcast_event("trip_updated", {"trip_id": trip.trip_id})
    return trip


@app.get("/api/storage/options", response_model=List[StorageOptionView])
def list_storage_options_api(
    crop: CropType = Query(default="tomato"),
    quantity_q: float = Query(default=5.0, gt=0.0),
    duration_days: int = Query(default=7, ge=1, le=180),
    lot_id: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[StorageOptionView]:
    _require_actor(authorization)
    return state_manager.get_storage_options(
        crop=crop,
        quantity_q=quantity_q,
        duration_days=duration_days,
        lot_id=lot_id,
    )


@app.get("/api/farmer/activity", response_model=List[FarmerActivityItem])
def get_farmer_activity_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[FarmerActivityItem]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "operator"), "view farmer activity")
    return state_manager.get_farmer_activity(farmer_id=actor["farmer_ctx_id"])


@app.get("/api/activity")
def list_unified_activity_api(
    limit: int = Query(default=80, ge=1, le=250),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Dict[str, Any]]:
    actor = _require_actor(authorization)
    return wsvc.list_unified_activity(
        state_manager, actor["role"], actor["actor_id"], actor["org_id"], limit=limit
    )


# ---------------------------------------------------------------------------
# Provider View Endpoints (Aggregator, Storage Owner, Transporter)
# ---------------------------------------------------------------------------

@app.get("/api/aggregator/listings", response_model=List[ListingRecord])
def list_aggregator_listings_api(
    aggregator_id: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[ListingRecord]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "operator"), "view aggregator listings")
    if actor["role"] == "aggregator":
        if aggregator_id:
            _assert_provider_org(actor, aggregator_id, "aggregator listings")
        eff_agg = actor["org_id"]
    else:
        eff_agg = aggregator_id
    return state_manager.get_listings(aggregator_id=eff_agg)


@app.patch("/api/listings/{listing_id}/accept", response_model=ListingRecord)
async def accept_listing_api(
    listing_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> ListingRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "operator"), "accept farmer listing")
    existing = state_manager.listings.get(listing_id)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"Listing '{listing_id}' not found")
    _assert_provider_org(actor, existing.aggregator_id, "aggregator listing")
    try:
        rec = state_manager.accept_listing(listing_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    await _broadcast_event("listing_updated", {"listing_id": rec.listing_id, "status": rec.status})
    return rec


@app.patch("/api/listings/{listing_id}/reject", response_model=ListingRecord)
async def reject_listing_api(
    listing_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> ListingRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "operator"), "reject farmer listing")
    existing = state_manager.listings.get(listing_id)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"Listing '{listing_id}' not found")
    _assert_provider_org(actor, existing.aggregator_id, "aggregator listing")
    try:
        rec = state_manager.reject_listing(listing_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    await _broadcast_event("listing_updated", {"listing_id": rec.listing_id, "status": rec.status})
    return rec


@app.post("/api/listings/{listing_id}/collect", response_model=ListingRecord)
async def collect_listing_api(
    listing_id: str,
    payload: ListingCollectRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> ListingRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "operator"), "record listing collection")
    existing = state_manager.listings.get(listing_id)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"Listing '{listing_id}' not found")
    _assert_provider_org(actor, existing.aggregator_id, "aggregator listing")
    try:
        rec = state_manager.collect_listing(listing_id, payload.collected_quantity_q)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    await _broadcast_event("listing_updated", {"listing_id": rec.listing_id, "status": rec.status})
    return rec


@app.post("/api/listings/{listing_id}/sale", response_model=ListingRecord)
async def sale_listing_api(
    listing_id: str,
    payload: ListingSaleRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> ListingRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "operator"), "record listing sale")
    existing = state_manager.listings.get(listing_id)
    if existing is None:
        raise HTTPException(status_code=404, detail=f"Listing '{listing_id}' not found")
    _assert_provider_org(actor, existing.aggregator_id, "aggregator listing")
    try:
        rec = state_manager.record_listing_sale(listing_id, payload.sale_price_inr_q, payload.buyer_name)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    await _broadcast_event("listing_updated", {"listing_id": rec.listing_id, "status": rec.status})
    return rec


@app.get("/api/storage/hubs/{hub_id}/settings", response_model=List[StorageCropSetting])
def get_hub_settings_api(
    hub_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[StorageCropSetting]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("storage", "operator"), "view storage hub settings")
    _assert_provider_org(actor, hub_id, "storage hub settings")
    try:
        return state_manager.get_hub_settings(hub_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.put("/api/storage/hubs/{hub_id}/settings", response_model=List[StorageCropSetting])
async def update_hub_settings_api(
    hub_id: str,
    payload: StorageHubSettingsUpdate,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[StorageCropSetting]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("storage", "operator"), "update storage hub settings")
    _assert_provider_org(actor, hub_id, "storage hub settings")
    try:
        res = state_manager.update_hub_settings(hub_id, payload.settings)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await _broadcast_event("storage_settings_updated", {"hub_id": hub_id})
    return res


@app.get("/api/storage/hubs/{hub_id}/bookings", response_model=List[FarmerBookingRecord])
def get_hub_bookings_api(
    hub_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[FarmerBookingRecord]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("storage", "operator"), "view storage hub bookings")
    _assert_provider_org(actor, hub_id, "storage hub bookings")
    try:
        return state_manager.get_hub_bookings(hub_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/transporters", response_model=List[TransporterInfo])
def list_transporters_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[TransporterInfo]:
    _require_actor(authorization)
    return state_manager.get_transporters()


@app.get("/api/transport/owner-trips", response_model=List[SharedTripView])
def list_owner_trips_api(
    owner_id: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[SharedTripView]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("transport", "operator"), "view transporter owner trips")
    if actor["role"] == "transport":
        if owner_id:
            _assert_provider_org(actor, owner_id, "transporter owner trips")
        eff_owner = actor["org_id"]
    else:
        eff_owner = owner_id
    return state_manager.get_shared_trips(owner_id=eff_owner)


@app.get("/api/transport/bookings", response_model=List[FarmerBookingRecord])
def list_owner_transport_bookings_api(
    owner_id: str = Query(...),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[FarmerBookingRecord]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("transport", "operator"), "view transporter bookings")
    _assert_provider_org(actor, owner_id, "transporter bookings")
    return state_manager.get_transport_bookings_for_owner(owner_id)


# ---------------------------------------------------------------------------
# P2 Flagship Intelligence & Coordination Endpoints (P2.1 - P2.6)
# ---------------------------------------------------------------------------

class MarketOfferConfirmRequest(BaseModel):
    demand_id: str
    quantity_q: Optional[float] = None


class RescueOperationUpdateRequest(BaseModel):
    status: str
    notes: str = ""
    received_qty_q: Optional[float] = Field(default=None, ge=0.0)
    spoilage_loss_q: Optional[float] = Field(default=None, ge=0.0)
    receiver_name: str = ""
    proof_note: str = ""
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


@app.get("/api/intelligence/lots")
def list_lot_intelligence_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Dict[str, Any]]:
    actor = _require_actor(authorization)
    wsvc.require_role(
        actor["role"], ("farmer", "aggregator", "buyer", "storage", "transport", "operator"), "view lot intelligence"
    )
    return wsvc.list_lot_intelligence_overview(
        state_manager, farmer_id=actor["farmer_ctx_id"] if actor["role"] == "farmer" else None
    )


@app.get("/api/intelligence/lots/{lot_id}")
def get_lot_intelligence_api(
    lot_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(
        actor["role"], ("farmer", "aggregator", "buyer", "storage", "transport", "operator"), "view lot intelligence profile"
    )
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
        return wsvc.build_lot_intelligence(state_manager, lot_id)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/lots/{lot_id}/inspections", response_model=List[LotInspectionRecord])
def list_lot_inspections_api(
    lot_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[LotInspectionRecord]:
    actor = _require_actor(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return wf_store.list_lot_inspections(lot_id)


@app.post("/api/lots/{lot_id}/inspections", response_model=LotInspectionRecord, status_code=201)
async def create_lot_inspection_api(
    lot_id: str,
    payload: LotInspectionCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> LotInspectionRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "storage", "operator"), "record lot inspection")
    rec = wsvc.record_lot_inspection(
        state_manager,
        lot_id,
        payload,
        actor_id=actor["org_id"] if actor["role"] != "farmer" else actor["actor_id"],
        actor_role=actor["role"],
        farmer_ctx_id=actor["farmer_ctx_id"],
    )
    await _broadcast_event("lot_inspected", {"lot_id": lot_id, "inspection_id": rec.inspection_id})
    return rec


@app.get("/api/matching/lots/{lot_id}")
def get_market_matches_for_lot_api(
    lot_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "buyer", "operator"), "view market matches")
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
        return wsvc.evaluate_market_matches(state_manager, lot_id)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/matching/opportunities")
def list_matching_opportunities_api(
    crop: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Dict[str, Any]]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "buyer", "operator"), "browse market opportunities")
    lots = list(state_manager.lots.values())
    if actor["role"] == "farmer":
        lots = [l for l in lots if l.is_real_batch and l.farmer_id == actor["farmer_ctx_id"]]
    out: List[Dict[str, Any]] = []
    for lot in lots:
        if crop and crop != "all" and lot.crop != crop:
            continue
        if lot.status in ("SOLD", "DELIVERED", "SETTLED", "PAID", "DISPOSED"):
            continue
        rep = wsvc.evaluate_market_matches(state_manager, lot.lot_id)
        if actor["role"] == "buyer":
            rep["matches"] = [
                m for m in rep["matches"]
                if m.get("target_id") == actor["org_id"] or m.get("demand_classification") == "MARKET_SUPPLY_BENCHMARK_NOT_DEMAND"
            ]
        out.append(rep)
    return out


@app.post("/api/matching/lots/{lot_id}/confirm-offer")
async def confirm_market_match_offer_api(
    lot_id: str,
    payload: MarketOfferConfirmRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "operator"), "confirm market offer")
    res = wsvc.confirm_market_match_offer(
        state_manager,
        lot_id=lot_id,
        demand_id=payload.demand_id,
        quantity_q=payload.quantity_q,
        actor_id=actor["org_id"] if actor["role"] != "farmer" else actor["actor_id"],
        actor_role=actor["role"],
        farmer_ctx_id=actor["farmer_ctx_id"],
    )
    await _broadcast_event("market_offer_confirmed", {"lot_id": lot_id, "demand_id": payload.demand_id})
    return res


@app.get("/api/collectives/discover")
def discover_collectives_api(
    crop: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "transport", "operator"), "discover collective candidates")
    return wsvc.discover_collective_candidates(state_manager, crop=crop)


@app.get("/api/collectives", response_model=List[CollectiveRecord])
def list_collectives_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[CollectiveRecord]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "transport", "buyer", "operator"), "list farmer collectives")
    if actor["role"] == "farmer":
        return wf_store.list_collectives(farmer_id=actor["farmer_ctx_id"])
    return wf_store.list_collectives()


@app.get("/api/collectives/{collective_id}", response_model=CollectiveRecord)
def get_collective_api(
    collective_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> CollectiveRecord:
    actor = _require_actor(authorization)
    colv = wf_store.get_collective(collective_id)
    if not colv:
        raise HTTPException(status_code=404, detail=f"Collective '{collective_id}' not found")
    if actor["role"] == "farmer" and not any(m.farmer_id == actor["farmer_ctx_id"] for m in colv.members):
        raise HTTPException(status_code=403, detail="Not authorized to view this collective")
    return colv


@app.post("/api/collectives", response_model=CollectiveRecord, status_code=201)
async def create_collective_api(
    payload: CollectiveCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> CollectiveRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "operator"), "create farmer collective")
    rec = wsvc.create_collective_proposal(
        state_manager,
        payload,
        actor_id=actor["org_id"] if actor["role"] != "farmer" else actor["actor_id"],
        actor_role=actor["role"],
        farmer_ctx_id=actor["farmer_ctx_id"],
    )
    await _broadcast_event("collective_created", {"collective_id": rec.collective_id})
    for m in rec.members:
        if m.consent_status == "PENDING":
            ntf.emit_notification(
                category="collective_consent_request",
                recipient_role="farmer",
                recipient_org_id=m.farmer_id,
                **farmer_messages.join_group(rec.crop, m.contributed_qty_q, m.expected_transport_inr),
                priority="HIGH",
                entity_type="collective",
                entity_id=rec.collective_id,
                dedupe_key=f"col_consent:{rec.collective_id}:{m.lot_id}",
            )
    return rec


@app.post("/api/collectives/{collective_id}/consent", response_model=CollectiveRecord)
async def consent_collective_api(
    collective_id: str,
    payload: CollectiveConsentRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> CollectiveRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "operator"), "submit farmer collective consent")
    rec = wsvc.act_on_collective_consent(
        state_manager,
        collective_id,
        payload,
        actor_id=actor["actor_id"],
        actor_role=actor["role"],
        farmer_ctx_id=actor["farmer_ctx_id"],
    )
    await _broadcast_event("collective_consent", {"collective_id": collective_id, "lot_id": payload.lot_id})
    return rec


@app.post("/api/collectives/{collective_id}/plan-transport", response_model=CollectiveRecord)
async def plan_collective_transport_api(
    collective_id: str,
    payload: CollectivePlanTransportRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> CollectiveRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "transport", "operator"), "plan collective transport")
    rec = wsvc.plan_collective_transport_api_svc(
        state_manager,
        collective_id,
        payload,
        actor_id=actor["org_id"] if actor["role"] != "farmer" else actor["actor_id"],
        actor_role=actor["role"],
    )
    await _broadcast_event("collective_planned", {"collective_id": collective_id})
    return rec


@app.post("/api/collectives/{collective_id}/convert-consignment")
async def convert_collective_api(
    collective_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "operator"), "convert collective to consignment")
    res = wsvc.convert_collective_to_consignment(
        state_manager, collective_id, actor_id=actor["org_id"], actor_role=actor["role"]
    )
    await _broadcast_event("collective_converted", {"collective_id": collective_id})
    return res


@app.get("/api/lots/{lot_id}/passport-full")
def get_enriched_passport_api(
    lot_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
        return wsvc.build_enriched_passport_view(state_manager, lot_id, public_mode=False)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.patch("/api/lots/{lot_id}/passport-consent", response_model=PassportConsentRecord)
async def update_passport_consent_api(
    lot_id: str,
    payload: PassportConsentUpdateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> PassportConsentRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "operator"), "update public passport privacy consent")
    try:
        state_manager.assert_lot_owner(lot_id, actor["farmer_ctx_id"])
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    rec = wf_store.set_passport_consent(
        lot_id=lot_id,
        share_farmer_name=payload.share_farmer_name,
        share_village=payload.share_village,
        updated_by=actor["actor_id"],
    )
    await _broadcast_event("passport_consent_updated", {"lot_id": lot_id})
    return rec


@app.get("/api/public/verify/{lot_id}")
def public_verify_passport_api(lot_id: str) -> Dict[str, Any]:
    """Shareable unauthenticated QR verification view — redacts farmer PII unless farmer opted in."""
    try:
        return wsvc.build_enriched_passport_view(state_manager, lot_id, public_mode=True)
    except KeyError as exc:
        if is_demo_mode_enabled():
            with use_demo_db(True):
                try:
                    demo_mgr = _get_demo_state_manager()
                    return wsvc.build_enriched_passport_view(demo_mgr, lot_id, public_mode=True)
                except KeyError:
                    pass
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/rescue/surplus")
def get_rescue_surplus_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "buyer", "storage", "operator"), "view surplus rescue queue")
    return wsvc.list_rescue_surplus_overview(
        state_manager, farmer_id=actor["farmer_ctx_id"] if actor["role"] == "farmer" else None
    )


@app.post("/api/rescue/lots/{lot_id}/execute", response_model=RescueOperationRecord, status_code=201)
async def execute_rescue_operation_api(
    lot_id: str,
    payload: RescueExecuteRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> RescueOperationRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "operator"), "execute surplus rescue")
    rec = wsvc.execute_rescue_operation(
        state_manager,
        lot_id,
        payload,
        actor_id=actor["org_id"] if actor["role"] != "farmer" else actor["actor_id"],
        actor_role=actor["role"],
        farmer_ctx_id=actor["farmer_ctx_id"],
    )
    await _broadcast_event("rescue_executed", {"lot_id": lot_id, "rescue_id": rec.rescue_id})
    return rec


@app.patch("/api/rescue/operations/{rescue_id}", response_model=RescueOperationRecord)
async def update_rescue_operation_api(
    rescue_id: str,
    payload: RescueOperationUpdateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> RescueOperationRecord:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("aggregator", "buyer", "operator"), "update rescue operation status")
    rec = wsvc.update_rescue_operation_svc(
        state_manager,
        rescue_id,
        payload.status,
        payload.notes,
        actor_id=actor["org_id"],
        actor_role=actor["role"],
        received_qty_q=payload.received_qty_q,
        spoilage_loss_q=payload.spoilage_loss_q,
        receiver_name=payload.receiver_name,
        proof_note=payload.proof_note,
        idempotency_key=payload.idempotency_key or "",
    )
    await _broadcast_event("rescue_updated", {"rescue_id": rescue_id, "status": rec.status})
    return rec


@app.get("/api/digital-twin/snapshot")
def get_digital_twin_snapshot_api(
    crop: Optional[str] = Query(default=None),
    location: Optional[str] = Query(default=None),
    risk: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    return wsvc.build_digital_twin_snapshot(
        state_manager,
        crop_filter=crop,
        location_filter=location,
        risk_filter=risk,
        status_filter=status,
        actor_role=actor["role"],
        farmer_ctx_id=actor["farmer_ctx_id"],
    )


# ---------------------------------------------------------------------------
# P3.1–P3.9 Intelligence, Automation, Simulation & Governance Endpoints
# ---------------------------------------------------------------------------

class WhatIfSimulationRequest(BaseModel):
    lot_id: str
    hold_days: int = Field(default=3, ge=1, le=14)
    target_market_id: Optional[str] = None
    storage_tier: Optional[str] = None
    include_weather_disruption: bool = False


class CrisisSandboxRequest(BaseModel):
    scenario: str
    target_id: Optional[str] = None


class AdvisorQueryRequest(BaseModel):
    question: str = ""
    question_type: Optional[str] = None
    lot_id: Optional[str] = None


class NotificationPreferenceUpdate(BaseModel):
    category: str
    in_app_enabled: bool = True
    min_priority: str = "LOW"
    external_opt_in: bool = False
    preferred_language: str = "en"


class NotificationPatchRequest(BaseModel):
    read: Optional[bool] = None
    archive: Optional[bool] = None
    status: Optional[Literal["ACTIVE", "ACKNOWLEDGED", "RESOLVED", "EXPIRED"]] = None


class DisputeCreateRequest(BaseModel):
    order_id: str = ""
    consignment_id: str = ""
    against_org_id: str = ""
    reason: str = Field(..., min_length=3, max_length=500)


class DisputeResolveRequest(BaseModel):
    status: Literal["UNDER_REVIEW", "RESOLVED", "ESCALATED"] = "RESOLVED"
    resolution_notes: str = ""


@app.get("/api/weather/intelligence")
def get_weather_intelligence_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    report = evaluate_corridor_weather_warnings(state_manager, farmer_ctx_id=actor["farmer_ctx_id"])
    ntf.sync_state_notifications(state_manager, report)
    return report


@app.get("/api/weather/warnings")
def get_weather_warnings_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    report = evaluate_corridor_weather_warnings(state_manager, farmer_ctx_id=actor["farmer_ctx_id"])
    ntf.sync_state_notifications(state_manager, report)
    return {
        "generated_at_utc": report["generated_at_utc"],
        "has_live_api_data": report["has_live_api_data"],
        "provenance_note": report["provenance_note"],
        "warnings": report["warnings"],
        "lot_impacts": report["lot_impacts"],
        "storage_impacts": report["storage_impacts"] if actor["role"] in ("storage", "operator", "aggregator") else [],
        "trip_impacts": report["trip_impacts"] if actor["role"] in ("transport", "operator", "aggregator") else [],
    }


@app.get("/api/notifications")
def list_notifications_api(
    category: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    unread_only: bool = Query(default=False),
    include_archived: bool = Query(default=False),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wx = evaluate_corridor_weather_warnings(state_manager, farmer_ctx_id=actor["farmer_ctx_id"])
    ntf.sync_state_notifications(state_manager, wx)
    items = ntf.list_notifications_for_actor(
        role=actor["role"],
        org_id=actor["org_id"],
        actor_id=actor["actor_id"],
        category=category,
        status_filter=status,
        unread_only=unread_only,
        include_archived=include_archived,
    )
    return {
        "notifications": items,
        "unread_count": sum(1 for n in items if not n.get("read_at")),
        "delivery_channels": ntf.get_external_delivery_config(),
    }


@app.patch("/api/notifications/{notification_id}")
def update_notification_api(
    notification_id: str,
    payload: NotificationPatchRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    try:
        return ntf.mark_notification_read(
            notification_id,
            role=actor["role"],
            org_id=actor["org_id"],
            actor_id=actor["actor_id"],
            read=payload.read,
            archive=payload.archive,
            status=payload.status,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@app.get("/api/notifications/preferences")
def get_notification_preferences_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Dict[str, Any]]:
    actor = _require_actor(authorization)
    return ntf.get_preferences(actor["actor_id"])


@app.put("/api/notifications/preferences")
def update_notification_preference_api(
    payload: NotificationPreferenceUpdate,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    try:
        return ntf.update_preference(
            actor_id=actor["actor_id"],
            category=payload.category,
            in_app_enabled=payload.in_app_enabled,
            min_priority=payload.min_priority,
            external_opt_in=payload.external_opt_in,
            preferred_language=payload.preferred_language,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/simulations/what-if")
def simulate_what_if_api(
    payload: WhatIfSimulationRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    if actor["farmer_ctx_id"]:
        try:
            state_manager.assert_lot_owner(payload.lot_id, actor["farmer_ctx_id"])
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
    try:
        return run_what_if_simulation(
            state_manager,
            payload.lot_id,
            hold_days=payload.hold_days,
            target_market_id=payload.target_market_id,
            storage_tier=payload.storage_tier,
            include_weather_disruption=payload.include_weather_disruption,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/simulations/crisis-sandbox")
def simulate_crisis_sandbox_api(
    payload: CrisisSandboxRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    try:
        return run_crisis_sandbox_simulation(
            state_manager,
            payload.scenario,
            target_id=payload.target_id,
            farmer_ctx_id=actor["farmer_ctx_id"],
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/analytics")
@app.get("/api/analytics/operations")
def get_operational_analytics_api(
    days: int = Query(default=30, ge=1, le=365),
    crop: Optional[str] = Query(default=None),
    location: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    return build_operational_analytics(
        state_manager,
        role=actor["role"],
        org_id=actor["org_id"],
        farmer_ctx_id=actor["farmer_ctx_id"],
        days=days,
        crop_filter=crop,
        location_filter=location,
    )


@app.post("/api/advisor/query")
def query_ai_advisor_api(
    payload: AdvisorQueryRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    if payload.lot_id and actor["farmer_ctx_id"]:
        try:
            state_manager.assert_lot_owner(payload.lot_id, actor["farmer_ctx_id"])
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
    return answer_decision_question(
        state_manager,
        question=payload.question,
        question_type=payload.question_type,
        lot_id=payload.lot_id,
        actor_role=actor["role"],
        farmer_ctx_id=actor["farmer_ctx_id"],
    )


@app.get("/api/data/integrations-audit")
def get_integrations_audit_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    _require_actor(authorization)
    prov = get_provenance_summary()
    ml = get_ml_status()
    voice = get_voice_status()
    wx = evaluate_corridor_weather_warnings(state_manager)
    return {
        "audited_at_utc": datetime.now(timezone.utc).isoformat(),
        "real_data_pack": prov,
        "weather_provider": {
            "provider": "Open-Meteo + NASA POWER",
            "live_api_reachable_now": wx["has_live_api_data"],
            "fallback_mode": "Offline JSON snapshot (2026-12-10)" if not wx["has_live_api_data"] else "Live API",
            "hubs_count": len(wx["hubs"]),
        },
        "ml_and_asr": ml,
        "voice_readiness": voice,
        "iot_security": {
            "device_key_configured": bool(os.getenv("SHELFZERO_IOT_SECRET", "").strip()),
            "duplicate_protection": "SQLite UNIQUE idempotency_key on iot_readings",
            "range_bounds_enforced": "temp_c [-40, 70], rh_pct [0, 100], door_open_sec [0, 86400]",
        },
        "notifications_external": ntf.get_external_delivery_config(),
    }


@app.get("/api/governance/audit-logs")
def get_audit_logs_api(
    limit: int = Query(default=100, ge=1, le=500),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Dict[str, Any]]:
    actor = _require_actor(authorization)
    return ntf.list_audit_logs(role=actor["role"], org_id=actor["org_id"], limit=limit)


@app.get("/api/governance/disputes")
def list_disputes_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Dict[str, Any]]:
    actor = _require_actor(authorization)
    return ntf.list_disputes(role=actor["role"], org_id=actor["org_id"])


@app.post("/api/governance/disputes", status_code=201)
def create_dispute_api(
    payload: DisputeCreateRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer", "aggregator", "buyer", "operator"), "raise a dispute")
    d = ntf.create_dispute(
        order_id=payload.order_id,
        consignment_id=payload.consignment_id,
        raised_by=actor["org_id"],
        raised_role=actor["role"],
        against_org_id=payload.against_org_id,
        reason=payload.reason,
    )
    ntf.record_audit(
        actor_id=actor["actor_id"],
        actor_role=actor["role"],
        org_id=actor["org_id"],
        action="DISPUTE_CREATED",
        resource_type="dispute",
        resource_id=d["dispute_id"],
    )
    return d


@app.patch("/api/governance/disputes/{dispute_id}")
def resolve_dispute_api(
    dispute_id: str,
    payload: DisputeResolveRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("operator",), "resolve or escalate dispute")
    try:
        return ntf.resolve_dispute(
            dispute_id,
            status=payload.status,
            resolution_notes=payload.resolution_notes,
            resolver_id=actor["actor_id"],
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/governance/consents")
def list_governance_consents_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    can_see_all = actor["role"] in ("aggregator", "operator")
    lots = [
        l for l in state_manager.lots.values()
        if can_see_all or (l.is_real_batch and l.farmer_id == actor["farmer_ctx_id"])
    ]
    passport_consents = [
        {
            "lot_id": l.lot_id,
            "crop": l.crop,
            "consent": wf_store.get_passport_consent(l.lot_id).model_dump(),
        }
        for l in lots[:40]
    ]
    collectives = wf_store.list_collectives()
    collective_consents = []
    for c in collectives:
        for m in c.members:
            if can_see_all or m.farmer_id == actor["farmer_ctx_id"]:
                collective_consents.append(
                    {
                        "collective_id": c.collective_id,
                        "title": c.title,
                        "lot_id": m.lot_id,
                        "farmer_id": m.farmer_id,
                        "consent_status": m.consent_status,
                        "consent_ts": m.consent_ts,
                    }
                )
    return {
        "passport_consents": passport_consents,
        "collective_consents": collective_consents,
    }


class MonteCarloRequest(BaseModel):
    """Everything is optional: the app picks today's month and varies who joins by itself."""

    n_trials: int = 1000
    seed: int = 42
    month: Optional[int] = None
    participation_rate: Optional[float] = None


@app.get("/api/priors/summary")
def priors_summary() -> Dict[str, Any]:
    return get_static_priors_summary()


@app.post("/api/simulation/monte-carlo")
def simulation_monte_carlo(
    req: MonteCarloRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    """Totals for everyone; a signed-in farmer also gets the result for their own crops."""
    farmer_id = _require_actor(authorization)["farmer_ctx_id"] if authorization else None
    return run_bccn_monte_carlo(
        state_manager,
        n_trials=req.n_trials,
        seed=req.seed,
        month=req.month,
        participation_rate=req.participation_rate,
        farmer_id=farmer_id,
    )


# ---------------------------------------------------------------------------
# Live WebSocket Stream (/ws/live)
# ---------------------------------------------------------------------------

@app.websocket("/ws/live")
async def websocket_live(websocket: WebSocket) -> None:
    token = _clean_farmer_id(websocket.query_params.get("token"))
    if not token:
        await websocket.close(code=4401)
        return
    local_peek = verify_local_token(token)
    is_demo_ws = bool(local_peek and local_peek.get("is_demo") and is_demo_mode_enabled())
    with use_demo_db(is_demo_ws):
        user = _verify_bearer_token(token)
        if user is None:
            await websocket.close(code=4401)
            return
        role = wsvc.normalize_role(str(user.get("role") or ""))
        if role is None:
            await websocket.close(code=4403)
            return
        farmer_id: Optional[str] = str(user.get("farmer_id") or "") if role == "farmer" else None
        mgr = _get_demo_state_manager() if is_demo_ws else _prod_state_manager
        await ws_manager.connect(websocket, farmer_id=farmer_id, is_demo=is_demo_ws)
        try:
            # Push initial snapshot immediately upon connect
            initial = mgr.get_state_snapshot(farmer_id=farmer_id)
            await websocket.send_json({"type": "state", "data": initial.model_dump()})
            while True:
                msg = await websocket.receive_text()
                if msg.strip().lower() == "ping":
                    await websocket.send_json({"type": "pong", "sim_time": mgr.sim_time_iso})
                elif msg.strip().lower() == "tick":
                    if role != "operator":
                        await websocket.send_json({"type": "error", "detail": "Operator role required for simulation tick."})
                        continue
                    mgr.simulation_tick(dt_hours=0.05)
                    snap = mgr.get_state_snapshot(farmer_id=farmer_id)
                    await websocket.send_json({"type": "tick", "data": snap.model_dump()})
        except WebSocketDisconnect:
            ws_manager.disconnect(websocket)
        except Exception:
            ws_manager.disconnect(websocket)
            try:
                await websocket.close(code=1011)
            except Exception:
                pass


# ---------------------------------------------------------------------------
# Sell Together — Corridor Clearing with Cooperation Dividend
# ---------------------------------------------------------------------------
import clearing_service as clearing_svc  # noqa: E402


class ClearingScenarioRequest(BaseModel):
    crop: Optional[str] = Field(default=None, max_length=16)
    crowding: Optional[str] = Field(default=None, max_length=16)
    room_scale: Optional[float] = Field(default=None)


class ClearingRespondRequest(BaseModel):
    lot_id: str = Field(min_length=1, max_length=64)
    decision: Literal["ACCEPT", "DECLINE"]
    version: int = Field(ge=1)


class ClearingRemoveRequest(BaseModel):
    lot_id: str = Field(min_length=1, max_length=64)
    reason: Optional[str] = Field(default=None, max_length=300)


_CLEARING_COORDINATORS = ("aggregator", "operator")


@app.post("/api/clearing/simulate")
def clearing_simulate_api(
    payload: ClearingScenarioRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    """Read-only preview of a Sell Together round. Saves and reserves nothing."""
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], _CLEARING_COORDINATORS, "preview Sell Together plans")
    return clearing_svc.preview(state_manager, payload.crop, payload.crowding, payload.room_scale)


@app.post("/api/clearing/rounds", status_code=201)
async def clearing_create_round_api(
    payload: ClearingScenarioRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], _CLEARING_COORDINATORS, "send Sell Together offers")
    rnd = clearing_svc.create_round(state_manager, payload.crop, payload.crowding, payload.room_scale, actor)
    await _broadcast_event("clearing_updated", {"round_id": rnd["round_id"], "status": rnd["status"]})
    return rnd


@app.get("/api/clearing/rounds")
def clearing_list_rounds_api(
    limit: int = Query(default=10, ge=1, le=50),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Dict[str, Any]]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], _CLEARING_COORDINATORS, "view Sell Together rounds")
    return clearing_svc.list_rounds(limit=limit)


@app.get("/api/clearing/my-offers")
def clearing_my_offers_api(
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> List[Dict[str, Any]]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer",), "view your Sell Together offers")
    return clearing_svc.farmer_offers(actor["farmer_ctx_id"] or actor["actor_id"])


@app.get("/api/clearing/rounds/{round_id}")
def clearing_get_round_api(
    round_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], _CLEARING_COORDINATORS, "view a Sell Together round")
    return clearing_svc.get_round(round_id)


@app.post("/api/clearing/rounds/{round_id}/respond")
async def clearing_respond_api(
    round_id: str,
    payload: ClearingRespondRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], ("farmer",), "accept or decline a Sell Together offer")
    rnd = clearing_svc.respond(state_manager, round_id, payload.lot_id, payload.decision, payload.version, actor)
    await _broadcast_event("clearing_updated", {"round_id": round_id, "status": rnd["status"]})
    mine = [o for o in clearing_svc.farmer_offers(actor["farmer_ctx_id"]) if o["round_id"] == round_id]
    return mine[0] if mine else {"round_id": round_id, "status": rnd["status"], "my_lots": [], "my_opted_out": []}


@app.post("/api/clearing/rounds/{round_id}/remove")
async def clearing_remove_api(
    round_id: str,
    payload: ClearingRemoveRequest,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], _CLEARING_COORDINATORS, "remove a lot from a Sell Together round")
    rnd = clearing_svc.remove_lot(state_manager, round_id, payload.lot_id, payload.reason or "", actor)
    await _broadcast_event("clearing_updated", {"round_id": round_id, "status": rnd["status"]})
    return rnd


@app.post("/api/clearing/rounds/{round_id}/commit")
async def clearing_commit_api(
    round_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], _CLEARING_COORDINATORS, "confirm Sell Together plans")
    rnd = clearing_svc.commit_round(state_manager, round_id, actor)
    await _broadcast_event("clearing_updated", {"round_id": round_id, "status": rnd["status"]})
    return rnd


@app.post("/api/clearing/rounds/{round_id}/cancel")
async def clearing_cancel_api(
    round_id: str,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> Dict[str, Any]:
    actor = _require_actor(authorization)
    wsvc.require_role(actor["role"], _CLEARING_COORDINATORS, "cancel a Sell Together round")
    rnd = clearing_svc.cancel_round(round_id, actor)
    await _broadcast_event("clearing_updated", {"round_id": round_id, "status": rnd["status"]})
    return rnd

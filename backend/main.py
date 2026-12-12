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

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from data_loader import get_provenance_summary, get_verified_domain_bundle
from engines.iot_replay import get_all_waveforms_summary
from engines.logistics_economics import (
    compare_corridor_routes,
    get_geo_infrastructure_summary,
)
from engines.ml_inference import (
    assess_tomato_image_base64,
    get_ml_status,
    parse_farmer_voice,
    predict_thermal_rc,
    transcribe_and_parse_voice,
)
from engines.price_forecaster import get_mandi_intelligence
from pydantic import BaseModel
from engines.weather_service import get_corridor_weather_summary
from models import (
    CrisisInjectRequest,
    CrisisType,
    DecisionReport,
    DispatchComparison,
    DispatchPoolRequest,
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


class ConnectionManager:
    """Tracks connected WebSocket subscribers and broadcasts live state frames."""

    def __init__(self) -> None:
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast_json(self, payload: Dict[str, Any]) -> None:
        stale: List[WebSocket] = []
        for ws in list(self.active_connections):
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
                snapshot = state_manager.simulation_tick(dt_hours=0.05)
                await ws_manager.broadcast_json({"type": "tick", "data": snapshot.model_dump()})
            else:
                state_manager.sync_real_time_decay()
                snapshot = state_manager.get_state_snapshot()
                await ws_manager.broadcast_json({"type": "state", "data": snapshot.model_dump()})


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
    if not ws_manager.active_connections:
        return
    snapshot = state_manager.get_state_snapshot()
    payload: Dict[str, Any] = {"type": event_type, "data": snapshot.model_dump()}
    if extra:
        payload["event"] = extra
    await ws_manager.broadcast_json(payload)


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


@app.get("/api/state", response_model=StateSnapshot)
async def get_state() -> StateSnapshot:
    return state_manager.get_state_snapshot()


# ---------------------------------------------------------------------------
# Lots & Storage
# ---------------------------------------------------------------------------

@app.get("/api/lots", response_model=List[Lot])
async def list_lots() -> List[Lot]:
    return state_manager.get_state_snapshot().lots


@app.post("/api/lots", response_model=Lot, status_code=201)
async def create_lot(payload: LotCreateRequest) -> Lot:
    lot = state_manager.create_lot(payload)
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


@app.get("/api/lots/{lot_id}/options", response_model=DecisionReport)
async def get_lot_options_alias(
    lot_id: str,
    hold_days: int = Query(default=3, ge=1, le=6),
    lambda_risk: float = Query(default=0.35, ge=0.0, le=2.0),
) -> DecisionReport:
    try:
        return state_manager.get_lot_decisions(
            lot_id=lot_id, hold_days=hold_days, lambda_risk=lambda_risk
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/storage/book", response_model=StorageChamber)
async def book_storage_slot(payload: StorageBookRequest) -> StorageChamber:
    try:
        chamber = state_manager.book_storage_slot(payload.lot_id, payload.chamber_id)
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
) -> HorizonLedgerResponse:
    return state_manager.get_horizon_ledger(horizon_hours=horizon_h)


@app.get("/api/decisions/{lot_id}", response_model=DecisionReport)
async def get_lot_decisions(
    lot_id: str,
    hold_days: int = Query(default=3, ge=1, le=6),
    lambda_risk: float = Query(default=0.35, ge=0.0, le=2.0),
) -> DecisionReport:
    try:
        return state_manager.get_lot_decisions(
            lot_id=lot_id, hold_days=hold_days, lambda_risk=lambda_risk
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


# ---------------------------------------------------------------------------
# Pooled Dispatch (OR-Tools CVRPTW)
# ---------------------------------------------------------------------------

@app.post("/api/dispatch/pool", response_model=DispatchComparison)
async def pool_dispatch(
    payload: Optional[DispatchPoolRequest] = None,
) -> DispatchComparison:
    req = payload or DispatchPoolRequest()
    result = state_manager.pool_dispatch(lot_ids=req.lot_ids, apply=req.apply)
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
async def approve_rescue(payload: RescueApproveRequest) -> RescueApproveResponse:
    try:
        result = state_manager.approve_rescue(lot_id=payload.lot_id, tier=payload.tier)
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
async def get_rescue_plan(lot_id: str) -> List[RescueOption]:
    try:
        return state_manager.get_rescue_plan(lot_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/rescue/{lot_id}/approve", response_model=RescueApproveResponse)
async def approve_rescue_by_path(lot_id: str, payload: RescueTierBody) -> RescueApproveResponse:
    try:
        result = state_manager.approve_rescue(lot_id=lot_id, tier=payload.tier)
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
async def get_passport(lot_id: str) -> PassportResponse:
    try:
        return state_manager.get_passport(lot_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/passport/{lot_id}/audit", response_model=PassportAuditResponse)
async def audit_passport(
    lot_id: str,
    simulate_tamper: bool = Query(default=False),
) -> PassportAuditResponse:
    try:
        return state_manager.audit_passport(lot_id=lot_id, simulate_tamper=simulate_tamper)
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


@app.post("/api/ml/vision/assess")
def ml_vision_assess(req: VisionAssessRequest) -> Dict[str, Any]:
    return assess_tomato_image_base64(req.image_base64)


# ---------------------------------------------------------------------------
# Live WebSocket Stream (/ws/live)
# ---------------------------------------------------------------------------

@app.websocket("/ws/live")
async def websocket_live(websocket: WebSocket) -> None:
    await ws_manager.connect(websocket)
    try:
        # Push initial snapshot immediately upon connect
        initial = state_manager.get_state_snapshot()
        await websocket.send_json({"type": "state", "data": initial.model_dump()})
        while True:
            msg = await websocket.receive_text()
            if msg.strip().lower() == "ping":
                await websocket.send_json({"type": "pong", "sim_time": state_manager.sim_time_iso})
            elif msg.strip().lower() == "tick":
                snap = state_manager.simulation_tick(dt_hours=0.05)
                await websocket.send_json({"type": "tick", "data": snap.model_dump()})
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)

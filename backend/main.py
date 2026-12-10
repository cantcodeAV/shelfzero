from __future__ import annotations

import asyncio
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional

# Allow running both `uvicorn main:app` (inside backend/) and `uvicorn backend.main:app` (from repo root)
_BACKEND_DIR = str(Path(__file__).resolve().parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from models import (
    CrisisInjectRequest,
    DecisionReport,
    DispatchComparison,
    DispatchPoolRequest,
    ForecastResponse,
    IotTelemetryRequest,
    Lot,
    LotCreateRequest,
    PassportResponse,
    RescueApproveRequest,
    RescueApproveResponse,
    RescueCascadeResult,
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
    """Broadcast updated lot RSL clocks, truck coordinates, and KPIs every 2 seconds."""
    while True:
        await asyncio.sleep(TICK_INTERVAL_SECONDS)
        if ws_manager.active_connections:
            snapshot = state_manager.simulation_tick(dt_hours=0.05)
            await ws_manager.broadcast_json(
                {"type": "tick", "data": snapshot.model_dump()}
            )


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
    allow_credentials=True,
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
def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "shelfzero-backend",
        "lots_count": len(state_manager.lots),
        "virtual_mode": state_manager.virtual_mode,
        "sim_time": state_manager.sim_time_iso,
    }


@app.get("/api/state", response_model=StateSnapshot)
def get_state() -> StateSnapshot:
    return state_manager.get_state_snapshot()


# ---------------------------------------------------------------------------
# Lots & Storage
# ---------------------------------------------------------------------------

@app.post("/api/lots", response_model=Lot, status_code=201)
async def create_lot(payload: LotCreateRequest) -> Lot:
    lot = state_manager.create_lot(payload)
    await _broadcast_event("lot_created", {"lot_id": lot.lot_id})
    return lot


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
def get_availability_forecast(
    crop: str = Query(default="all", pattern="^(all|tomato|onion|potato)$"),
) -> ForecastResponse:
    return state_manager.get_availability_forecast(crop=crop)


@app.get("/api/decisions/{lot_id}", response_model=DecisionReport)
def get_lot_decisions(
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


@app.post("/api/crisis/reset", response_model=StateSnapshot)
async def reset_crisis() -> StateSnapshot:
    snapshot = state_manager.reset()
    await _broadcast_event("crisis_reset", {})
    return snapshot


# ---------------------------------------------------------------------------
# IoT Telemetry (ESP32 + DHT22) & Sensor Mode
# ---------------------------------------------------------------------------

@app.post("/api/iot/telemetry")
async def ingest_iot_telemetry(payload: IotTelemetryRequest) -> Dict[str, Any]:
    res = state_manager.ingest_iot_telemetry(
        node_id=payload.node_id,
        temp_c=payload.temp_c,
        rh_pct=payload.rh_pct,
        force=payload.force,
    )
    if res.get("accepted"):
        await _broadcast_event("iot_telemetry", res)
    return res


@app.post("/api/iot/mode")
async def set_sensor_mode(payload: SensorModeRequest) -> Dict[str, bool]:
    mode = state_manager.set_sensor_mode(payload.virtual_mode)
    await _broadcast_event("sensor_mode_changed", {"virtual_mode": mode})
    return {"virtual_mode": mode}


# ---------------------------------------------------------------------------
# Hash-Chained Traceability Passport
# ---------------------------------------------------------------------------

@app.get("/api/passport/{lot_id}", response_model=PassportResponse)
def get_passport(lot_id: str) -> PassportResponse:
    try:
        return state_manager.get_passport(lot_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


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

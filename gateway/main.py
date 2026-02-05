"""
FastAPI Gateway for the Trading Engine.

This module provides REST and WebSocket APIs for interacting with the
C++ matching engine. It handles order submission, cancellation, and
real-time market data broadcasting.
"""

import asyncio
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from models import (
    OrderRequest,
    MatchResultResponse,
    BookSnapshotResponse,
    EngineStatsResponse,
    OrderResponse,
    TradeResponse,
)
from connection_manager import ConnectionManager, ThrottledBroadcaster

# Add the build directory to Python path for the C++ module
# In production, the module would be installed properly
BUILD_DIR = Path(__file__).parent.parent / "cpp_core" / "build"
if BUILD_DIR.exists():
    sys.path.insert(0, str(BUILD_DIR))

# Import the C++ trading engine (or fall back to mock)
try:
    import trading_engine as engine
    print("Using C++ trading engine")
except ImportError:
    print("C++ engine not found. Using Python mock engine.")
    import mock_engine as engine


# ============================================================================
# Global State
# ============================================================================

# Connection manager for WebSocket clients
manager = ConnectionManager()

# Throttled broadcaster for market data (50ms interval = 20 updates/sec)
broadcaster: ThrottledBroadcaster | None = None

# The matching engine instance
matching_engine: engine.MatchingEngine | None = None


# ============================================================================
# Engine Callbacks
# ============================================================================

def on_trade(trade):
    """Callback when a trade is executed."""
    if broadcaster:
        asyncio.create_task(
            broadcaster.queue_update("trade", trade.to_dict())
        )


def on_order_update(update):
    """Callback when an order is updated."""
    if broadcaster:
        asyncio.create_task(
            broadcaster.queue_update("order_update", update.to_dict())
        )


def on_book_update(snapshot):
    """Callback when the order book changes."""
    if broadcaster:
        asyncio.create_task(
            broadcaster.queue_update("book_update", snapshot.to_dict())
        )


# ============================================================================
# Application Lifecycle
# ============================================================================

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application startup and shutdown."""
    global matching_engine, broadcaster

    # Initialize the matching engine (C++ or mock)
    matching_engine = engine.MatchingEngine(100000)
    matching_engine.set_trade_callback(on_trade)
    matching_engine.set_order_update_callback(on_order_update)
    matching_engine.set_book_update_callback(on_book_update)
    print("Trading engine initialized")

    # Initialize broadcaster
    broadcaster = ThrottledBroadcaster(manager, interval_ms=50)
    await broadcaster.start()
    await manager.start_broadcast_loop()

    yield

    # Cleanup
    await broadcaster.stop()
    await manager.stop_broadcast_loop()


# ============================================================================
# FastAPI Application
# ============================================================================

app = FastAPI(
    title="Trading Engine API",
    description="High-performance limit order book and matching engine",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS middleware for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify exact origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============================================================================
# REST Endpoints
# ============================================================================

@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {"status": "healthy", "engine": engine is not None}


@app.post("/orders", response_model=MatchResultResponse)
async def submit_order(order: OrderRequest):
    """
    Submit a new order to the matching engine.

    The order will be matched against existing orders in the book.
    Any resulting trades will be broadcast via WebSocket.
    """
    if not matching_engine:
        raise HTTPException(status_code=503, detail="Engine not available")

    # Convert to engine types
    side = engine.Side.Buy if order.side.value == "buy" else engine.Side.Sell
    order_type = (
        engine.OrderType.Limit
        if order.order_type.value == "limit"
        else engine.OrderType.Market
    )

    # Submit to engine
    result = matching_engine.submit_order(side, order_type, order.price, order.quantity)

    return result.to_dict()


@app.delete("/orders/{order_id}")
async def cancel_order(order_id: int):
    """Cancel an existing order."""
    if not matching_engine:
        raise HTTPException(status_code=503, detail="Engine not available")

    success = matching_engine.cancel_order(order_id)
    if not success:
        raise HTTPException(status_code=404, detail="Order not found")

    return {"status": "cancelled", "order_id": order_id}


@app.get("/orders/{order_id}", response_model=OrderResponse)
async def get_order(order_id: int):
    """Get order details by ID."""
    if not matching_engine:
        raise HTTPException(status_code=503, detail="Engine not available")

    order = matching_engine.get_order(order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")

    return order.to_dict()


@app.get("/orderbook", response_model=BookSnapshotResponse)
async def get_orderbook(depth: int = 20):
    """Get current order book snapshot."""
    if not matching_engine:
        raise HTTPException(status_code=503, detail="Engine not available")

    snapshot = matching_engine.get_snapshot(depth)
    return snapshot.to_dict()


@app.get("/stats", response_model=EngineStatsResponse)
async def get_stats():
    """Get engine statistics."""
    if not matching_engine:
        raise HTTPException(status_code=503, detail="Engine not available")

    return {
        "total_orders": matching_engine.total_orders_processed(),
        "total_trades": matching_engine.total_trades_executed(),
        "total_volume": matching_engine.total_volume_traded(),
        "order_count": matching_engine.order_count(),
        "bid_levels": matching_engine.bid_levels(),
        "ask_levels": matching_engine.ask_levels(),
        "best_bid": matching_engine.best_bid(),
        "best_ask": matching_engine.best_ask(),
        "spread": matching_engine.spread(),
    }


@app.post("/reset")
async def reset_engine():
    """Reset the matching engine (clears all orders)."""
    if not matching_engine:
        raise HTTPException(status_code=503, detail="Engine not available")

    matching_engine.reset()
    return {"status": "reset"}


# ============================================================================
# WebSocket Endpoint
# ============================================================================

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """
    WebSocket endpoint for real-time market data.

    Clients receive:
    - book_update: Order book changes
    - trade: Trade executions
    - order_update: Order status changes

    Clients can send:
    - submit_order: Submit a new order
    - cancel_order: Cancel an existing order
    """
    await manager.connect(websocket)

    # Send initial order book snapshot
    if matching_engine:
        snapshot = matching_engine.get_snapshot(20)
        await manager.send_personal(websocket, {
            "type": "book_update",
            "data": snapshot.to_dict()
        })

    try:
        while True:
            # Receive and process client messages
            data = await websocket.receive_json()
            msg_type = data.get("type")

            if msg_type == "submit_order":
                await handle_ws_order(websocket, data.get("data", {}))
            elif msg_type == "cancel_order":
                await handle_ws_cancel(websocket, data.get("data", {}))
            elif msg_type == "ping":
                await manager.send_personal(websocket, {"type": "pong"})

    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception as e:
        await manager.send_personal(websocket, {
            "type": "error",
            "data": {"message": str(e)}
        })
        manager.disconnect(websocket)


async def handle_ws_order(websocket: WebSocket, data: dict):
    """Handle order submission via WebSocket."""
    if not matching_engine:
        await manager.send_personal(websocket, {
            "type": "error",
            "data": {"message": "Engine not available"}
        })
        return

    try:
        side_str = data.get("side", "buy")
        type_str = data.get("type", data.get("order_type", "limit"))
        price = int(data.get("price", 0))
        quantity = int(data.get("quantity", 0))

        side = engine.Side.Buy if side_str == "buy" else engine.Side.Sell
        order_type = (
            engine.OrderType.Limit if type_str == "limit" else engine.OrderType.Market
        )

        result = matching_engine.submit_order(side, order_type, price, quantity)

        await manager.send_personal(websocket, {
            "type": "order_result",
            "data": result.to_dict()
        })

    except Exception as e:
        await manager.send_personal(websocket, {
            "type": "error",
            "data": {"message": str(e)}
        })


async def handle_ws_cancel(websocket: WebSocket, data: dict):
    """Handle order cancellation via WebSocket."""
    if not matching_engine:
        await manager.send_personal(websocket, {
            "type": "error",
            "data": {"message": "Engine not available"}
        })
        return

    try:
        order_id = int(data.get("order_id", 0))
        success = matching_engine.cancel_order(order_id)

        await manager.send_personal(websocket, {
            "type": "cancel_result",
            "data": {"order_id": order_id, "success": success}
        })

    except Exception as e:
        await manager.send_personal(websocket, {
            "type": "error",
            "data": {"message": str(e)}
        })


# ============================================================================
# Main Entry Point
# ============================================================================

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
        log_level="info",
    )

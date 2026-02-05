"""Pydantic models for API request/response validation."""

from enum import Enum
from typing import Optional
from pydantic import BaseModel, Field, field_validator


class Side(str, Enum):
    """Order side."""
    BUY = "buy"
    SELL = "sell"


class OrderType(str, Enum):
    """Order type."""
    LIMIT = "limit"
    MARKET = "market"


class OrderStatus(str, Enum):
    """Order status."""
    NEW = "new"
    PARTIALLY_FILLED = "partially_filled"
    FILLED = "filled"
    CANCELLED = "cancelled"
    REJECTED = "rejected"


# ============================================================================
# Request Models
# ============================================================================

class OrderRequest(BaseModel):
    """Request to submit a new order."""
    side: Side
    order_type: OrderType = Field(alias="type")
    price: int = Field(ge=0, description="Price in fixed-point (0 for market orders)")
    quantity: int = Field(gt=0, description="Order quantity")

    model_config = {
        "populate_by_name": True,
        "json_schema_extra": {
            "examples": [
                {
                    "side": "buy",
                    "type": "limit",
                    "price": 10050,
                    "quantity": 100
                }
            ]
        }
    }

    @field_validator("price")
    @classmethod
    def validate_price(cls, v: int, info) -> int:
        # Market orders can have price = 0
        # Limit orders must have price > 0
        return v


class CancelRequest(BaseModel):
    """Request to cancel an order."""
    order_id: int = Field(gt=0)


# ============================================================================
# Response Models
# ============================================================================

class PriceLevel(BaseModel):
    """A price level in the order book."""
    price: int
    quantity: int


class OrderResponse(BaseModel):
    """Order information."""
    id: int
    side: str
    type: str
    price: int
    quantity: int
    filled_quantity: int
    remaining_quantity: int
    status: str
    timestamp: int


class TradeResponse(BaseModel):
    """Trade execution information."""
    maker_order_id: int
    taker_order_id: int
    price: int
    quantity: int
    taker_side: str
    timestamp: int


class OrderUpdateResponse(BaseModel):
    """Order status update."""
    order_id: int
    status: str
    filled_quantity: int
    remaining_quantity: int
    timestamp: int


class MatchResultResponse(BaseModel):
    """Result of order submission."""
    order_id: int
    status: str
    resting: bool
    trades: list[TradeResponse]
    updates: list[OrderUpdateResponse]


class BookSnapshotResponse(BaseModel):
    """Order book snapshot."""
    bids: list[list[int]]  # [[price, quantity], ...]
    asks: list[list[int]]
    best_bid: int
    best_ask: int
    timestamp: int


class EngineStatsResponse(BaseModel):
    """Engine statistics."""
    total_orders: int
    total_trades: int
    total_volume: int
    order_count: int
    bid_levels: int
    ask_levels: int
    best_bid: int
    best_ask: int
    spread: int


# ============================================================================
# WebSocket Message Models
# ============================================================================

class WSMessageType(str, Enum):
    """WebSocket message types."""
    # Client -> Server
    SUBSCRIBE = "subscribe"
    UNSUBSCRIBE = "unsubscribe"
    SUBMIT_ORDER = "submit_order"
    CANCEL_ORDER = "cancel_order"

    # Server -> Client
    BOOK_UPDATE = "book_update"
    TRADE = "trade"
    ORDER_UPDATE = "order_update"
    ERROR = "error"
    SUBSCRIBED = "subscribed"


class WSMessage(BaseModel):
    """WebSocket message wrapper."""
    type: str
    data: Optional[dict] = None


class WSOrderMessage(BaseModel):
    """WebSocket order submission message."""
    type: str = "submit_order"
    data: OrderRequest


class WSCancelMessage(BaseModel):
    """WebSocket cancel order message."""
    type: str = "cancel_order"
    data: CancelRequest

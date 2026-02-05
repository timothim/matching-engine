// ============================================================================
// Core Types
// ============================================================================

export type Side = "buy" | "sell";
export type OrderType = "limit" | "market";
export type OrderStatus =
  | "new"
  | "partially_filled"
  | "filled"
  | "cancelled"
  | "rejected";

// Price level: [price, quantity]
export type PriceLevel = [number, number];

// ============================================================================
// Order Book
// ============================================================================

export interface BookSnapshot {
  bids: PriceLevel[];
  asks: PriceLevel[];
  best_bid: number;
  best_ask: number;
  timestamp: number;
}

// ============================================================================
// Orders
// ============================================================================

export interface Order {
  id: number;
  side: Side;
  type: OrderType;
  price: number;
  quantity: number;
  filled_quantity: number;
  remaining_quantity: number;
  status: OrderStatus;
  timestamp: number;
}

export interface OrderRequest {
  side: Side;
  type: OrderType;
  price: number;
  quantity: number;
}

// ============================================================================
// Trades
// ============================================================================

export interface Trade {
  maker_order_id: number;
  taker_order_id: number;
  price: number;
  quantity: number;
  taker_side: Side;
  timestamp: number;
}

// ============================================================================
// Order Updates
// ============================================================================

export interface OrderUpdate {
  order_id: number;
  status: OrderStatus;
  filled_quantity: number;
  remaining_quantity: number;
  timestamp: number;
}

// ============================================================================
// Match Result
// ============================================================================

export interface MatchResult {
  order_id: number;
  status: OrderStatus;
  resting: boolean;
  trades: Trade[];
  updates: OrderUpdate[];
}

// ============================================================================
// Engine Stats
// ============================================================================

export interface EngineStats {
  total_orders: number;
  total_trades: number;
  total_volume: number;
  order_count: number;
  bid_levels: number;
  ask_levels: number;
  best_bid: number;
  best_ask: number;
  spread: number;
}

// ============================================================================
// WebSocket Messages
// ============================================================================

export type WSMessageType =
  | "book_update"
  | "trade"
  | "order_update"
  | "order_result"
  | "cancel_result"
  | "error"
  | "pong";

export interface WSMessage<T = unknown> {
  type: WSMessageType;
  data: T;
}

// ============================================================================
// Connection State
// ============================================================================

export type ConnectionStatus = "connecting" | "connected" | "disconnected" | "error";

import { create } from "zustand";
import type {
  BookSnapshot,
  Trade,
  Order,
  ConnectionStatus,
  PriceLevel,
} from "@/types";

// ============================================================================
// Constants
// ============================================================================

const PRICE_MULTIPLIER = 100;
const MAX_TRADES = 100;
const MAX_USER_ORDERS = 50;

// ============================================================================
// Environment Types
// ============================================================================

export type Environment = "simulation" | "live";

// ============================================================================
// Store Types
// ============================================================================

interface MarketState {
  // Environment
  environment: Environment;

  // Connection
  connectionStatus: ConnectionStatus;

  // Order book
  bids: PriceLevel[];
  asks: PriceLevel[];
  bestBid: number;
  bestAsk: number;

  // Trade history
  trades: Trade[];

  // User's orders
  userOrders: Order[];

  // Stats
  lastUpdateTime: number;
  totalOrders: number;
  totalTrades: number;
  totalVolume: number;
}

interface MarketActions {
  // Environment
  setEnvironment: (env: Environment) => void;

  // Connection
  setConnectionStatus: (status: ConnectionStatus) => void;

  // Order book
  updateOrderBook: (snapshot: BookSnapshot) => void;
  setOrderBook: (bids: PriceLevel[], asks: PriceLevel[]) => void;

  // Trades
  addTrade: (trade: Trade) => void;
  addTrades: (trades: Trade[]) => void;

  // User orders
  addUserOrder: (order: Order) => void;
  updateUserOrder: (orderId: number, updates: Partial<Order>) => void;
  removeUserOrder: (orderId: number) => void;

  // Stats
  updateStats: (stats: { totalOrders?: number; totalTrades?: number; totalVolume?: number }) => void;

  // Reset
  reset: () => void;
}

type MarketStore = MarketState & MarketActions;

// ============================================================================
// Initial State
// ============================================================================

const initialState: MarketState = {
  environment: "simulation",
  connectionStatus: "disconnected",
  bids: [],
  asks: [],
  bestBid: -1,
  bestAsk: -1,
  trades: [],
  userOrders: [],
  lastUpdateTime: 0,
  totalOrders: 0,
  totalTrades: 0,
  totalVolume: 0,
};

// ============================================================================
// Store
// ============================================================================

export const useMarketStore = create<MarketStore>((set) => ({
  ...initialState,

  // Environment
  setEnvironment: (environment) => set({ environment }),

  // Connection
  setConnectionStatus: (status) => set({ connectionStatus: status }),

  // Order book
  updateOrderBook: (snapshot) =>
    set({
      bids: snapshot.bids,
      asks: snapshot.asks,
      bestBid: snapshot.best_bid,
      bestAsk: snapshot.best_ask,
      lastUpdateTime: Date.now(),
    }),

  setOrderBook: (bids, asks) =>
    set({
      bids,
      asks,
      bestBid: bids[0]?.[0] ?? -1,
      bestAsk: asks[0]?.[0] ?? -1,
      lastUpdateTime: Date.now(),
    }),

  // Trades
  addTrade: (trade) =>
    set((state) => ({
      trades: [trade, ...state.trades].slice(0, MAX_TRADES),
      totalTrades: state.totalTrades + 1,
      totalVolume: state.totalVolume + trade.quantity,
    })),

  addTrades: (trades) =>
    set((state) => ({
      trades: [...trades, ...state.trades].slice(0, MAX_TRADES),
      totalTrades: state.totalTrades + trades.length,
      totalVolume: state.totalVolume + trades.reduce((sum, t) => sum + t.quantity, 0),
    })),

  // User orders
  addUserOrder: (order) =>
    set((state) => ({
      userOrders: [order, ...state.userOrders].slice(0, MAX_USER_ORDERS),
      totalOrders: state.totalOrders + 1,
    })),

  updateUserOrder: (orderId, updates) =>
    set((state) => ({
      userOrders: state.userOrders.map((o) =>
        o.id === orderId ? { ...o, ...updates } : o
      ),
    })),

  removeUserOrder: (orderId) =>
    set((state) => ({
      userOrders: state.userOrders.filter((o) => o.id !== orderId),
    })),

  // Stats
  updateStats: (stats) =>
    set((state) => ({
      totalOrders: stats.totalOrders ?? state.totalOrders,
      totalTrades: stats.totalTrades ?? state.totalTrades,
      totalVolume: stats.totalVolume ?? state.totalVolume,
    })),

  // Reset
  reset: () => set(initialState),
}));

// ============================================================================
// Derived Selectors
// ============================================================================

export const selectSpread = (state: MarketStore): number => {
  if (state.bestBid <= 0 || state.bestAsk <= 0) return 0;
  return state.bestAsk - state.bestBid;
};

export const selectMidPrice = (state: MarketStore): number => {
  if (state.bestBid <= 0 || state.bestAsk <= 0) return 0;
  return (state.bestBid + state.bestAsk) / 2;
};

export const selectTotalBidVolume = (state: MarketStore): number => {
  return state.bids.reduce((sum, [, qty]) => sum + qty, 0);
};

export const selectTotalAskVolume = (state: MarketStore): number => {
  return state.asks.reduce((sum, [, qty]) => sum + qty, 0);
};

// ============================================================================
// Utility Functions
// ============================================================================

export const formatPrice = (price: number): string => {
  if (price < 0) return "-";
  return (price / PRICE_MULTIPLIER).toFixed(2);
};

export const formatQuantity = (quantity: number): string => {
  if (quantity >= 1000000) {
    return (quantity / 1000000).toFixed(2) + "M";
  }
  if (quantity >= 1000) {
    return (quantity / 1000).toFixed(2) + "K";
  }
  return quantity.toString();
};

export const priceToFixed = (price: number): number => {
  return Math.round(price * PRICE_MULTIPLIER);
};

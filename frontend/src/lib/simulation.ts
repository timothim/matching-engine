/**
 * Simulation Engine
 *
 * Generates realistic order book data and simulates trading activity
 * without requiring a backend connection.
 */

import type { PriceLevel, Trade } from "@/types";

export interface SimulationState {
  bids: PriceLevel[];
  asks: PriceLevel[];
  trades: Trade[];
  basePrice: number;
}

// Configuration
const CONFIG = {
  basePrice: 10000, // $100.00 in fixed-point
  priceStep: 10,    // $0.10 steps
  levels: 15,       // Number of price levels
  minQty: 50,
  maxQty: 500,
  updateInterval: 100,   // ms between updates
  tradeChance: 0.15,     // Chance of trade per tick
  priceVolatility: 0.001, // Price drift per tick
};

/**
 * Initialize the simulation state with a realistic order book
 */
export function initializeSimulation(): SimulationState {
  const bids: PriceLevel[] = [];
  const asks: PriceLevel[] = [];

  // Generate bid levels (below base price)
  for (let i = 0; i < CONFIG.levels; i++) {
    const price = CONFIG.basePrice - (i + 1) * CONFIG.priceStep;
    const quantity = randomQty();
    bids.push([price, quantity]);
  }

  // Generate ask levels (above base price)
  for (let i = 0; i < CONFIG.levels; i++) {
    const price = CONFIG.basePrice + (i + 1) * CONFIG.priceStep;
    const quantity = randomQty();
    asks.push([price, quantity]);
  }

  return {
    bids,
    asks,
    trades: [],
    basePrice: CONFIG.basePrice,
  };
}

/**
 * Simulate one tick of market activity
 */
export function simulateTick(state: SimulationState): {
  state: SimulationState;
  trade: Trade | null;
  bookChanged: boolean;
} {
  let trade: Trade | null = null;
  let bookChanged = false;

  // Random price drift
  const drift = (Math.random() - 0.5) * 2 * CONFIG.priceVolatility * state.basePrice;
  state.basePrice = Math.round(state.basePrice + drift);

  // Randomly modify quantities at some levels
  const modifyBids = Math.random() < 0.3;
  const modifyAsks = Math.random() < 0.3;

  if (modifyBids && state.bids.length > 0) {
    const idx = Math.floor(Math.random() * state.bids.length);
    const change = Math.floor((Math.random() - 0.4) * 100);
    state.bids[idx][1] = Math.max(CONFIG.minQty, state.bids[idx][1] + change);
    bookChanged = true;
  }

  if (modifyAsks && state.asks.length > 0) {
    const idx = Math.floor(Math.random() * state.asks.length);
    const change = Math.floor((Math.random() - 0.4) * 100);
    state.asks[idx][1] = Math.max(CONFIG.minQty, state.asks[idx][1] + change);
    bookChanged = true;
  }

  // Simulate a trade
  if (Math.random() < CONFIG.tradeChance && state.bids.length > 0 && state.asks.length > 0) {
    const isBuy = Math.random() < 0.5;
    const quantity = Math.floor(Math.random() * 100) + 10;

    if (isBuy) {
      // Buy order hits the ask
      const price = state.asks[0][0];
      state.asks[0][1] -= quantity;

      // Remove level if depleted
      if (state.asks[0][1] <= 0) {
        state.asks.shift();
        // Add new level at the end
        const lastPrice = state.asks[state.asks.length - 1]?.[0] || price;
        state.asks.push([lastPrice + CONFIG.priceStep, randomQty()]);
      }

      trade = {
        price,
        quantity,
        taker_side: "buy" as const,
        maker_order_id: Math.floor(Math.random() * 10000),
        taker_order_id: Math.floor(Math.random() * 10000),
        timestamp: Date.now(),
      };
    } else {
      // Sell order hits the bid
      const price = state.bids[0][0];
      state.bids[0][1] -= quantity;

      // Remove level if depleted
      if (state.bids[0][1] <= 0) {
        state.bids.shift();
        // Add new level at the end
        const lastPrice = state.bids[state.bids.length - 1]?.[0] || price;
        state.bids.push([lastPrice - CONFIG.priceStep, randomQty()]);
      }

      trade = {
        price,
        quantity,
        taker_side: "sell" as const,
        maker_order_id: Math.floor(Math.random() * 10000),
        taker_order_id: Math.floor(Math.random() * 10000),
        timestamp: Date.now(),
      };
    }

    if (trade) {
      state.trades = [trade, ...state.trades].slice(0, 50);
    }
    bookChanged = true;
  }

  // Occasionally add/remove levels to keep book dynamic
  if (Math.random() < 0.05 && state.bids.length < CONFIG.levels + 3) {
    const lastBid = state.bids[state.bids.length - 1]?.[0] || state.basePrice;
    state.bids.push([lastBid - CONFIG.priceStep, randomQty()]);
    bookChanged = true;
  }

  if (Math.random() < 0.05 && state.asks.length < CONFIG.levels + 3) {
    const lastAsk = state.asks[state.asks.length - 1]?.[0] || state.basePrice;
    state.asks.push([lastAsk + CONFIG.priceStep, randomQty()]);
    bookChanged = true;
  }

  return { state, trade, bookChanged };
}

/**
 * Simulate placing an order (for demo purposes)
 */
export function simulateOrder(
  state: SimulationState,
  side: "buy" | "sell",
  orderType: "limit" | "market",
  price: number,
  quantity: number
): {
  state: SimulationState;
  trades: Trade[];
  resting: boolean;
} {
  const trades: Trade[] = [];
  let remainingQty = quantity;
  let resting = false;

  if (side === "buy") {
    if (orderType === "market" || (state.asks.length > 0 && price >= state.asks[0][0])) {
      // Match against asks
      while (remainingQty > 0 && state.asks.length > 0) {
        const [askPrice, askQty] = state.asks[0];
        if (orderType === "limit" && askPrice > price) break;

        const fillQty = Math.min(remainingQty, askQty);
        trades.push({
          price: askPrice,
          quantity: fillQty,
          taker_side: "buy",
          maker_order_id: Math.floor(Math.random() * 10000),
          taker_order_id: Math.floor(Math.random() * 10000),
          timestamp: Date.now(),
        });

        remainingQty -= fillQty;
        state.asks[0][1] -= fillQty;

        if (state.asks[0][1] <= 0) {
          state.asks.shift();
        }
      }
    }

    // Add resting order if limit and not fully filled
    if (orderType === "limit" && remainingQty > 0) {
      const insertIdx = state.bids.findIndex(([p]) => p < price);
      const newLevel: PriceLevel = [price, remainingQty];
      if (insertIdx === -1) {
        state.bids.push(newLevel);
      } else {
        state.bids.splice(insertIdx, 0, newLevel);
      }
      resting = true;
    }
  } else {
    // Sell order
    if (orderType === "market" || (state.bids.length > 0 && price <= state.bids[0][0])) {
      // Match against bids
      while (remainingQty > 0 && state.bids.length > 0) {
        const [bidPrice, bidQty] = state.bids[0];
        if (orderType === "limit" && bidPrice < price) break;

        const fillQty = Math.min(remainingQty, bidQty);
        trades.push({
          price: bidPrice,
          quantity: fillQty,
          taker_side: "sell",
          maker_order_id: Math.floor(Math.random() * 10000),
          taker_order_id: Math.floor(Math.random() * 10000),
          timestamp: Date.now(),
        });

        remainingQty -= fillQty;
        state.bids[0][1] -= fillQty;

        if (state.bids[0][1] <= 0) {
          state.bids.shift();
        }
      }
    }

    // Add resting order if limit and not fully filled
    if (orderType === "limit" && remainingQty > 0) {
      const insertIdx = state.asks.findIndex(([p]) => p > price);
      const newLevel: PriceLevel = [price, remainingQty];
      if (insertIdx === -1) {
        state.asks.push(newLevel);
      } else {
        state.asks.splice(insertIdx, 0, newLevel);
      }
      resting = true;
    }
  }

  // Add trades to history
  state.trades = [...trades, ...state.trades].slice(0, 50);

  return { state, trades, resting };
}

function randomQty(): number {
  return Math.floor(Math.random() * (CONFIG.maxQty - CONFIG.minQty)) + CONFIG.minQty;
}

export { CONFIG as SIMULATION_CONFIG };

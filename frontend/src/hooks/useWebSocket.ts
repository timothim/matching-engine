"use client";

import { useEffect, useRef, useCallback } from "react";
import { useMarketStore, type Environment } from "@/store/useMarketStore";
import {
  initializeSimulation,
  simulateTick,
  simulateOrder,
  type SimulationState,
} from "@/lib/simulation";
import { api } from "@/lib/api";
import type { WSMessage, BookSnapshot, Trade } from "@/types";

// ============================================================================
// Configuration
// ============================================================================

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000/ws";
const RECONNECT_DELAY = 3000;
const MAX_RECONNECT_ATTEMPTS = 5;
const SIMULATION_TICK_INTERVAL = 150; // ms

// ============================================================================
// Order Result Type
// ============================================================================

export interface OrderResult {
  status: "filled" | "partially_filled" | "resting" | "rejected";
  trades: Trade[];
  filledQty: number;
  remainingQty: number;
  avgPrice: number;
}

// ============================================================================
// Hook
// ============================================================================

export function useWebSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const simulationRef = useRef<SimulationState | null>(null);
  const simulationIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const environment = useMarketStore((s) => s.environment);
  const setConnectionStatus = useMarketStore((s) => s.setConnectionStatus);
  const updateOrderBook = useMarketStore((s) => s.updateOrderBook);
  const setOrderBook = useMarketStore((s) => s.setOrderBook);
  const addTrade = useMarketStore((s) => s.addTrade);
  const addTrades = useMarketStore((s) => s.addTrades);
  const reset = useMarketStore((s) => s.reset);

  // ============================================================================
  // Simulation Mode
  // ============================================================================

  const startSimulation = useCallback(() => {
    simulationRef.current = initializeSimulation();
    setConnectionStatus("connected");

    setOrderBook(simulationRef.current.bids, simulationRef.current.asks);

    simulationIntervalRef.current = setInterval(() => {
      if (!simulationRef.current) return;

      const { state, trade, bookChanged } = simulateTick(simulationRef.current);
      simulationRef.current = state;

      if (bookChanged) {
        setOrderBook(state.bids, state.asks);
      }

      if (trade) {
        addTrade(trade);
      }
    }, SIMULATION_TICK_INTERVAL);
  }, [setConnectionStatus, setOrderBook, addTrade]);

  const stopSimulation = useCallback(() => {
    if (simulationIntervalRef.current) {
      clearInterval(simulationIntervalRef.current);
      simulationIntervalRef.current = null;
    }
    simulationRef.current = null;
    setConnectionStatus("disconnected");
  }, [setConnectionStatus]);

  // ============================================================================
  // Live Mode (WebSocket)
  // ============================================================================

  const handleMessage = useCallback(
    (event: MessageEvent) => {
      try {
        const message: WSMessage = JSON.parse(event.data);
        switch (message.type) {
          case "book_update":
            updateOrderBook(message.data as BookSnapshot);
            break;
          case "trade":
            addTrade(message.data as Trade);
            break;
          case "order_update":
            break;
          case "error":
            console.error("WebSocket error:", message.data);
            break;
        }
      } catch (err) {
        console.error("Failed to parse WebSocket message:", err);
      }
    },
    [updateOrderBook, addTrade]
  );

  const connectWebSocket = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;
    setConnectionStatus("connecting");
    try {
      const ws = new WebSocket(WS_URL);
      ws.onopen = () => {
        setConnectionStatus("connected");
        reconnectAttemptsRef.current = 0;
      };
      ws.onmessage = handleMessage;
      ws.onclose = () => {
        setConnectionStatus("disconnected");
        wsRef.current = null;
        if (reconnectAttemptsRef.current < MAX_RECONNECT_ATTEMPTS) {
          reconnectAttemptsRef.current++;
          reconnectTimeoutRef.current = setTimeout(connectWebSocket, RECONNECT_DELAY);
        } else {
          setConnectionStatus("error");
        }
      };
      ws.onerror = () => {
        setConnectionStatus("error");
      };
      wsRef.current = ws;
    } catch {
      setConnectionStatus("error");
    }
  }, [setConnectionStatus, handleMessage]);

  const disconnectWebSocket = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setConnectionStatus("disconnected");
  }, [setConnectionStatus]);

  // ============================================================================
  // Submit Order — returns a result in both modes
  // ============================================================================

  const submitOrder = useCallback(
    async (
      side: "buy" | "sell",
      type: "limit" | "market",
      price: number,
      quantity: number
    ): Promise<OrderResult> => {
      if (environment === "simulation") {
        if (!simulationRef.current) {
          return { status: "rejected", trades: [], filledQty: 0, remainingQty: quantity, avgPrice: 0 };
        }

        const { state, trades, resting } = simulateOrder(
          simulationRef.current,
          side,
          type,
          price,
          quantity
        );

        simulationRef.current = state;
        setOrderBook(state.bids, state.asks);

        if (trades.length > 0) {
          addTrades(trades);
        }

        const filledQty = trades.reduce((sum, t) => sum + t.quantity, 0);
        const totalValue = trades.reduce((sum, t) => sum + t.price * t.quantity, 0);
        const avgPrice = filledQty > 0 ? totalValue / filledQty : 0;
        const remainingQty = quantity - filledQty;

        let status: OrderResult["status"];
        if (filledQty === quantity) {
          status = "filled";
        } else if (filledQty > 0 && resting) {
          status = "partially_filled";
        } else if (resting) {
          status = "resting";
        } else if (filledQty === 0) {
          status = "rejected";
        } else {
          status = "partially_filled";
        }

        return { status, trades, filledQty, remainingQty, avgPrice };
      } else {
        // Live mode — use REST API
        const result = await api.submitOrder({ side, type, price, quantity });

        const trades: Trade[] = result.trades || [];
        const filledQty = trades.reduce((sum, t) => sum + t.quantity, 0);
        const totalValue = trades.reduce((sum, t) => sum + t.price * t.quantity, 0);
        const avgPrice = filledQty > 0 ? totalValue / filledQty : 0;
        const remainingQty = quantity - filledQty;

        let status: OrderResult["status"];
        if (result.status === "filled") {
          status = "filled";
        } else if (result.resting && filledQty > 0) {
          status = "partially_filled";
        } else if (result.resting) {
          status = "resting";
        } else {
          status = filledQty > 0 ? "partially_filled" : "rejected";
        }

        return { status, trades, filledQty, remainingQty, avgPrice };
      }
    },
    [environment, setOrderBook, addTrades]
  );

  // ============================================================================
  // Lifecycle
  // ============================================================================

  useEffect(() => {
    stopSimulation();
    disconnectWebSocket();
    reset();

    if (environment === "simulation") {
      startSimulation();
    } else {
      connectWebSocket();
    }

    return () => {
      stopSimulation();
      disconnectWebSocket();
    };
  }, [environment]); // eslint-disable-line react-hooks/exhaustive-deps

  return { submitOrder };
}

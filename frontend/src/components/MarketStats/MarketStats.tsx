"use client";

import { useEffect, useState } from "react";
import { useMarketStore, selectSpread, selectMidPrice } from "@/store/useMarketStore";
import { api } from "@/lib/api";
import { formatPrice, formatQuantity, cn } from "@/lib/utils";
import type { EngineStats } from "@/types";

interface StatItemProps {
  label: string;
  value: string | number;
  color?: "green" | "red" | "default";
}

function StatItem({ label, value, color = "default" }: StatItemProps) {
  return (
    <div>
      <div className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider mb-1">
        {label}
      </div>
      <div
        className={cn(
          "text-lg font-mono font-semibold tabular-nums",
          color === "green" && "text-emerald-400",
          color === "red" && "text-red-400",
          color === "default" && "text-zinc-100"
        )}
      >
        {value}
      </div>
    </div>
  );
}

function ConnectionStatus() {
  const status = useMarketStore((s) => s.connectionStatus);
  const environment = useMarketStore((s) => s.environment);

  const config = {
    connected: {
      color: environment === "simulation" ? "bg-amber-500" : "bg-emerald-500",
      text: environment === "simulation" ? "Simulating" : "Live",
    },
    connecting: { color: "bg-amber-500 animate-pulse", text: "Connecting" },
    disconnected: { color: "bg-zinc-500", text: "Offline" },
    error: { color: "bg-red-500", text: "Error" },
  };

  const { color, text } = config[status];

  return (
    <div className="flex items-center gap-2">
      <div className={cn("w-1.5 h-1.5 rounded-full", color)} />
      <span className="text-xs text-zinc-500">{text}</span>
    </div>
  );
}

export function MarketStats() {
  const [liveStats, setLiveStats] = useState<EngineStats | null>(null);
  const environment = useMarketStore((s) => s.environment);
  const bestBid = useMarketStore((s) => s.bestBid);
  const bestAsk = useMarketStore((s) => s.bestAsk);
  const spread = useMarketStore(selectSpread);
  const midPrice = useMarketStore(selectMidPrice);
  const totalOrders = useMarketStore((s) => s.totalOrders);
  const totalTrades = useMarketStore((s) => s.totalTrades);
  const totalVolume = useMarketStore((s) => s.totalVolume);

  useEffect(() => {
    if (environment !== "live") return;

    const fetchStats = async () => {
      try {
        const data = await api.getStats();
        setLiveStats(data);
      } catch {
        // Stats are not critical
      }
    };

    fetchStats();
    const interval = setInterval(fetchStats, 5000);
    return () => clearInterval(interval);
  }, [environment]);

  // Use local stats for simulation, API stats for live
  const stats = environment === "simulation"
    ? { total_orders: totalOrders, total_trades: totalTrades, total_volume: totalVolume }
    : liveStats;

  return (
    <div className="bg-zinc-900/50 rounded-xl border border-zinc-800/50 p-5">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold text-zinc-100">BTC/USD</h2>
          <span className={cn(
            "px-2 py-0.5 text-[10px] font-medium rounded",
            environment === "simulation"
              ? "bg-amber-500/20 text-amber-400"
              : "bg-emerald-500/20 text-emerald-400"
          )}>
            {environment === "simulation" ? "SIM" : "LIVE"}
          </span>
        </div>
        <ConnectionStatus />
      </div>

      {/* Price Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
        <StatItem label="Best Bid" value={formatPrice(bestBid)} color="green" />
        <StatItem label="Best Ask" value={formatPrice(bestAsk)} color="red" />
        <StatItem label="Spread" value={formatPrice(spread)} />
        <StatItem label="Mid Price" value={formatPrice(midPrice)} />
      </div>

      {/* Engine Stats */}
      {stats && (
        <div className="mt-5 pt-5 border-t border-zinc-800/50">
          <div className="grid grid-cols-3 gap-6">
            <div className="text-center">
              <div className="text-[10px] font-medium text-zinc-600 uppercase tracking-wider">
                Orders
              </div>
              <div className="text-sm font-mono text-zinc-300 mt-1">
                {formatQuantity(stats.total_orders)}
              </div>
            </div>
            <div className="text-center">
              <div className="text-[10px] font-medium text-zinc-600 uppercase tracking-wider">
                Trades
              </div>
              <div className="text-sm font-mono text-zinc-300 mt-1">
                {formatQuantity(stats.total_trades)}
              </div>
            </div>
            <div className="text-center">
              <div className="text-[10px] font-medium text-zinc-600 uppercase tracking-wider">
                Volume
              </div>
              <div className="text-sm font-mono text-zinc-300 mt-1">
                {formatQuantity(stats.total_volume)}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

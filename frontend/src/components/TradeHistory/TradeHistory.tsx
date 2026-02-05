"use client";

import { useMarketStore } from "@/store/useMarketStore";
import { formatPrice, formatQuantity, formatTimestamp, cn } from "@/lib/utils";

interface TradeHistoryProps {
  maxTrades?: number;
}

export function TradeHistory({ maxTrades = 10 }: TradeHistoryProps) {
  const trades = useMarketStore((s) => s.trades);
  const displayedTrades = trades.slice(0, maxTrades);

  return (
    <div className="flex flex-col h-full">
      {/* Column Headers */}
      <div className="grid grid-cols-3 gap-4 px-4 py-2 text-[11px] font-medium text-zinc-500 uppercase tracking-wider border-b border-zinc-800/50">
        <span>Price</span>
        <span className="text-right">Size</span>
        <span className="text-right">Time</span>
      </div>

      {/* Trades List */}
      <div className="flex-1 overflow-y-auto">
        {displayedTrades.length === 0 ? (
          <div className="flex items-center justify-center h-full text-zinc-600 text-xs">
            No trades yet
          </div>
        ) : (
          displayedTrades.map((trade, index) => (
            <div
              key={`${trade.timestamp}-${index}`}
              className={cn(
                "grid grid-cols-3 gap-4 px-4 py-2 text-xs font-mono transition-colors hover:bg-zinc-800/20"
              )}
            >
              <span
                className={cn(
                  "tabular-nums",
                  trade.taker_side === "buy" ? "text-emerald-400" : "text-red-400"
                )}
              >
                {formatPrice(trade.price)}
              </span>
              <span className="text-right tabular-nums text-zinc-400">
                {formatQuantity(trade.quantity)}
              </span>
              <span className="text-right text-zinc-600">
                {formatTimestamp(trade.timestamp)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

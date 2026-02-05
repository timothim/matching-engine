"use client";

import { useMemo } from "react";
import { useMarketStore } from "@/store/useMarketStore";
import { formatPrice, formatQuantity, cn } from "@/lib/utils";

interface PriceLevelRowProps {
  price: number;
  quantity: number;
  side: "bid" | "ask";
  maxQuantity: number;
  onClick?: (price: number) => void;
}

function PriceLevelRow({
  price,
  quantity,
  side,
  maxQuantity,
  onClick,
}: PriceLevelRowProps) {
  const fillPercent = maxQuantity > 0 ? (quantity / maxQuantity) * 100 : 0;

  return (
    <div
      className="relative grid grid-cols-2 gap-4 px-4 py-1.5 cursor-pointer hover:bg-zinc-800/30 transition-colors"
      onClick={() => onClick?.(price)}
    >
      {/* Background fill bar */}
      <div
        className={cn(
          "absolute inset-y-0 opacity-[0.08]",
          side === "bid" ? "bg-emerald-500 right-0" : "bg-red-500 left-0"
        )}
        style={{ width: `${fillPercent}%` }}
      />

      {/* Price and Quantity */}
      {side === "ask" ? (
        <>
          <span className="relative z-10 text-right font-mono text-xs tabular-nums text-zinc-400">
            {formatQuantity(quantity)}
          </span>
          <span className="relative z-10 text-right font-mono text-xs tabular-nums text-red-400">
            {formatPrice(price)}
          </span>
        </>
      ) : (
        <>
          <span className="relative z-10 font-mono text-xs tabular-nums text-emerald-400">
            {formatPrice(price)}
          </span>
          <span className="relative z-10 font-mono text-xs tabular-nums text-zinc-400">
            {formatQuantity(quantity)}
          </span>
        </>
      )}
    </div>
  );
}

interface SpreadRowProps {
  bestBid: number;
  bestAsk: number;
}

function SpreadRow({ bestBid, bestAsk }: SpreadRowProps) {
  const spread = bestAsk > 0 && bestBid > 0 ? bestAsk - bestBid : 0;
  const spreadPercent = bestBid > 0 ? ((spread / bestBid) * 100).toFixed(3) : "0.000";

  return (
    <div className="px-4 py-2.5 border-y border-zinc-800/50 bg-zinc-900/30">
      <div className="flex items-center justify-between text-xs">
        <span className="text-zinc-500">Spread</span>
        <span className="font-mono tabular-nums text-zinc-400">
          {formatPrice(spread)} <span className="text-zinc-500">({spreadPercent}%)</span>
        </span>
      </div>
    </div>
  );
}

interface OrderBookProps {
  maxLevels?: number;
  onPriceClick?: (price: number, side: "bid" | "ask") => void;
}

export function OrderBook({ maxLevels = 12, onPriceClick }: OrderBookProps) {
  const bids = useMarketStore((s) => s.bids);
  const asks = useMarketStore((s) => s.asks);
  const bestBid = useMarketStore((s) => s.bestBid);
  const bestAsk = useMarketStore((s) => s.bestAsk);

  const maxQuantity = useMemo(() => {
    const allQuantities = [...bids, ...asks].map(([, q]) => q);
    return Math.max(...allQuantities, 1);
  }, [bids, asks]);

  const displayedBids = bids.slice(0, maxLevels);
  const displayedAsks = asks.slice(0, maxLevels).reverse();

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="grid grid-cols-2 gap-4 px-4 py-2 text-[11px] font-medium text-zinc-500 uppercase tracking-wider border-b border-zinc-800/50">
        <span>Price</span>
        <span className="text-right">Size</span>
      </div>

      {/* Asks (reversed, best ask at bottom) */}
      <div className="flex-1 overflow-hidden flex flex-col justify-end">
        {displayedAsks.length === 0 ? (
          <div className="flex-1 flex items-end justify-center pb-4">
            <span className="text-xs text-zinc-600">No asks</span>
          </div>
        ) : (
          displayedAsks.map(([price, quantity]) => (
            <PriceLevelRow
              key={`ask-${price}`}
              price={price}
              quantity={quantity}
              side="ask"
              maxQuantity={maxQuantity}
              onClick={(p) => onPriceClick?.(p, "ask")}
            />
          ))
        )}
      </div>

      {/* Spread */}
      <SpreadRow bestBid={bestBid} bestAsk={bestAsk} />

      {/* Bids */}
      <div className="flex-1 overflow-hidden">
        {displayedBids.length === 0 ? (
          <div className="flex-1 flex items-start justify-center pt-4">
            <span className="text-xs text-zinc-600">No bids</span>
          </div>
        ) : (
          displayedBids.map(([price, quantity]) => (
            <PriceLevelRow
              key={`bid-${price}`}
              price={price}
              quantity={quantity}
              side="bid"
              maxQuantity={maxQuantity}
              onClick={(p) => onPriceClick?.(p, "bid")}
            />
          ))
        )}
      </div>
    </div>
  );
}

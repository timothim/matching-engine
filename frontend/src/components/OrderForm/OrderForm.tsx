"use client";

import { useState, useCallback, useEffect } from "react";
import { useMarketStore } from "@/store/useMarketStore";
import { priceToFixed, formatPrice, cn } from "@/lib/utils";
import type { Side, OrderType } from "@/types";
import type { OrderResult } from "@/hooks/useWebSocket";

interface OrderFormProps {
  defaultPrice?: number;
  onSubmitOrder: (
    side: "buy" | "sell",
    type: "limit" | "market",
    price: number,
    quantity: number
  ) => Promise<OrderResult>;
}

// ============================================================================
// Result Banner — shown after an order is placed
// ============================================================================

function ResultBanner({
  result,
  side,
  onDismiss,
}: {
  result: OrderResult;
  side: Side;
  onDismiss: () => void;
}) {
  const isBuy = side === "buy";

  // Auto-dismiss after 8 seconds
  useEffect(() => {
    const t = setTimeout(onDismiss, 8000);
    return () => clearTimeout(t);
  }, [onDismiss]);

  const statusConfig = {
    filled: {
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
        </svg>
      ),
      label: "Order Filled",
      bg: isBuy ? "bg-emerald-500/10 border-emerald-500/30" : "bg-red-500/10 border-red-500/30",
      text: isBuy ? "text-emerald-400" : "text-red-400",
    },
    partially_filled: {
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
        </svg>
      ),
      label: "Partially Filled",
      bg: "bg-amber-500/10 border-amber-500/30",
      text: "text-amber-400",
    },
    resting: {
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
      label: "Resting in Book",
      bg: "bg-blue-500/10 border-blue-500/30",
      text: "text-blue-400",
    },
    rejected: {
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      ),
      label: "No Fill",
      bg: "bg-zinc-500/10 border-zinc-500/30",
      text: "text-zinc-400",
    },
  };

  const cfg = statusConfig[result.status];

  return (
    <div className={cn("rounded-lg border p-3 animate-fade-in", cfg.bg)}>
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className={cn("flex items-center gap-2", cfg.text)}>
          {cfg.icon}
          <span className="text-sm font-semibold">{cfg.label}</span>
        </div>
        <button onClick={onDismiss} className="text-zinc-600 hover:text-zinc-400 transition-colors">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Trade details */}
      {result.trades.length > 0 && (
        <div className="space-y-1">
          {result.trades.map((trade, i) => (
            <div key={i} className="flex justify-between text-xs font-mono">
              <span className="text-zinc-400">
                {trade.quantity} @ ${(trade.price / 100).toFixed(2)}
              </span>
              <span className="text-zinc-500">
                = ${((trade.price * trade.quantity) / 100).toFixed(2)}
              </span>
            </div>
          ))}
          {result.trades.length > 1 && (
            <div className="flex justify-between text-xs font-mono pt-1 mt-1 border-t border-zinc-800/50">
              <span className={cfg.text}>
                Total: {result.filledQty} @ avg ${(result.avgPrice / 100).toFixed(2)}
              </span>
              <span className={cfg.text}>
                ${((result.avgPrice * result.filledQty) / 100).toFixed(2)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Resting info */}
      {result.remainingQty > 0 && result.status !== "rejected" && (
        <div className="text-xs text-zinc-500 mt-1">
          {result.remainingQty} remaining in order book
        </div>
      )}

      {result.status === "rejected" && (
        <div className="text-xs text-zinc-500">
          No matching orders available. Try a limit order to rest in the book.
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Order Form
// ============================================================================

export function OrderForm({ defaultPrice, onSubmitOrder }: OrderFormProps) {
  const [side, setSide] = useState<Side>("buy");
  const [orderType, setOrderType] = useState<OrderType>("limit");
  const [price, setPrice] = useState(defaultPrice?.toString() || "100.00");
  const [quantity, setQuantity] = useState("100");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{ result: OrderResult; side: Side } | null>(null);

  const bestBid = useMarketStore((s) => s.bestBid);
  const bestAsk = useMarketStore((s) => s.bestAsk);

  useEffect(() => {
    if (defaultPrice) {
      setPrice(defaultPrice.toString());
    }
  }, [defaultPrice]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setLastResult(null);
      setIsSubmitting(true);

      try {
        const priceValue = orderType === "market" ? 0 : priceToFixed(parseFloat(price));
        const quantityValue = parseInt(quantity, 10);

        if (orderType === "limit" && priceValue <= 0) {
          throw new Error("Price must be greater than 0");
        }
        if (quantityValue <= 0 || isNaN(quantityValue)) {
          throw new Error("Quantity must be greater than 0");
        }

        const result = await onSubmitOrder(side, orderType, priceValue, quantityValue);
        setLastResult({ result, side });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to submit order");
      } finally {
        setIsSubmitting(false);
      }
    },
    [side, orderType, price, quantity, onSubmitOrder]
  );

  const setMarketPrice = useCallback(() => {
    const marketPrice = side === "buy" ? bestAsk : bestBid;
    if (marketPrice > 0) {
      setPrice((marketPrice / 100).toFixed(2));
    }
  }, [side, bestBid, bestAsk]);

  return (
    <div className="space-y-4">
      {/* Side Toggle */}
      <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-900 rounded-lg">
        <button
          type="button"
          onClick={() => setSide("buy")}
          className={cn(
            "py-2 text-sm font-medium rounded-md transition-all",
            side === "buy"
              ? "bg-emerald-500/20 text-emerald-400"
              : "text-zinc-500 hover:text-zinc-300"
          )}
        >
          Buy
        </button>
        <button
          type="button"
          onClick={() => setSide("sell")}
          className={cn(
            "py-2 text-sm font-medium rounded-md transition-all",
            side === "sell"
              ? "bg-red-500/20 text-red-400"
              : "text-zinc-500 hover:text-zinc-300"
          )}
        >
          Sell
        </button>
      </div>

      {/* Order Type Toggle */}
      <div className="flex gap-4 border-b border-zinc-800/50 pb-3">
        <button
          type="button"
          onClick={() => setOrderType("limit")}
          className={cn(
            "text-sm font-medium transition-colors relative pb-3 -mb-3",
            orderType === "limit"
              ? "text-zinc-100"
              : "text-zinc-500 hover:text-zinc-300"
          )}
        >
          Limit
          {orderType === "limit" && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-zinc-100 rounded-full" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setOrderType("market")}
          className={cn(
            "text-sm font-medium transition-colors relative pb-3 -mb-3",
            orderType === "market"
              ? "text-zinc-100"
              : "text-zinc-500 hover:text-zinc-300"
          )}
        >
          Market
          {orderType === "market" && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-zinc-100 rounded-full" />
          )}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Price Input */}
        {orderType === "limit" && (
          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1.5">
              Price
            </label>
            <div className="relative">
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2.5 text-sm text-zinc-100 font-mono focus:border-zinc-600 transition-colors"
                placeholder="0.00"
              />
              <button
                type="button"
                onClick={setMarketPrice}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                Market
              </button>
            </div>
            <div className="flex justify-between text-[11px] text-zinc-600 mt-1.5">
              <span>Bid: {formatPrice(bestBid)}</span>
              <span>Ask: {formatPrice(bestAsk)}</span>
            </div>
          </div>
        )}

        {/* Market order info */}
        {orderType === "market" && (
          <div className="text-xs text-zinc-500 bg-zinc-900 rounded-lg px-3 py-2.5 border border-zinc-800">
            Executes at best available price.
            {side === "buy" && bestAsk > 0 && (
              <span className="text-zinc-400"> Best ask: ${(bestAsk / 100).toFixed(2)}</span>
            )}
            {side === "sell" && bestBid > 0 && (
              <span className="text-zinc-400"> Best bid: ${(bestBid / 100).toFixed(2)}</span>
            )}
          </div>
        )}

        {/* Quantity Input */}
        <div>
          <label className="block text-xs font-medium text-zinc-500 mb-1.5">
            Quantity
          </label>
          <input
            type="number"
            min="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2.5 text-sm text-zinc-100 font-mono focus:border-zinc-600 transition-colors"
            placeholder="0"
          />
          <div className="flex gap-1.5 mt-2">
            {[10, 50, 100, 500].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setQuantity(q.toString())}
                className="flex-1 py-1.5 text-xs text-zinc-500 bg-zinc-900 rounded-md hover:bg-zinc-800 hover:text-zinc-300 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        {/* Result */}
        {lastResult && (
          <ResultBanner
            result={lastResult.result}
            side={lastResult.side}
            onDismiss={() => setLastResult(null)}
          />
        )}

        {/* Submit */}
        <button
          type="submit"
          disabled={isSubmitting}
          className={cn(
            "w-full py-2.5 rounded-lg text-sm font-medium text-white transition-all",
            side === "buy"
              ? "bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-600/50"
              : "bg-red-600 hover:bg-red-500 disabled:bg-red-600/50",
            isSubmitting && "cursor-not-allowed"
          )}
        >
          {isSubmitting
            ? "Submitting..."
            : `${side === "buy" ? "Buy" : "Sell"} ${orderType === "market" ? "@ Market" : `@ $${price}`}`}
        </button>
      </form>
    </div>
  );
}

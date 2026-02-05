"use client";

import { useCallback, useState } from "react";
import { useWebSocket } from "@/hooks/useWebSocket";
import { useMarketStore, type Environment } from "@/store/useMarketStore";
import { OrderBook } from "@/components/OrderBook/OrderBook";
import { OrderForm } from "@/components/OrderForm/OrderForm";
import { DepthChart } from "@/components/DepthChart/DepthChart";
import { TradeHistory } from "@/components/TradeHistory/TradeHistory";
import { MarketStats } from "@/components/MarketStats/MarketStats";
import { fixedToPrice, cn } from "@/lib/utils";

function EnvironmentSelector() {
  const environment = useMarketStore((s) => s.environment);
  const setEnvironment = useMarketStore((s) => s.setEnvironment);

  return (
    <div className="flex items-center gap-1 p-1 bg-zinc-900 rounded-lg border border-zinc-800">
      <button
        onClick={() => setEnvironment("simulation")}
        className={cn(
          "px-3 py-1.5 text-xs font-medium rounded-md transition-all",
          environment === "simulation"
            ? "bg-amber-500/20 text-amber-400"
            : "text-zinc-500 hover:text-zinc-300"
        )}
      >
        Simulation
      </button>
      <button
        onClick={() => setEnvironment("live")}
        className={cn(
          "px-3 py-1.5 text-xs font-medium rounded-md transition-all",
          environment === "live"
            ? "bg-emerald-500/20 text-emerald-400"
            : "text-zinc-500 hover:text-zinc-300"
        )}
      >
        Live API
      </button>
    </div>
  );
}

function EnvironmentBanner() {
  const environment = useMarketStore((s) => s.environment);

  if (environment === "simulation") {
    return (
      <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg px-4 py-3 mb-6">
        <div className="flex items-start gap-3">
          <div className="w-5 h-5 rounded-full bg-amber-500/20 flex items-center justify-center flex-shrink-0 mt-0.5">
            <svg className="w-3 h-3 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-medium text-amber-400">Simulation Mode</h3>
            <p className="text-xs text-amber-400/70 mt-0.5">
              Using simulated market data. Orders are processed locally to demonstrate the matching engine.
              The order book updates dynamically with random market activity.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-4 py-3 mb-6">
      <div className="flex items-start gap-3">
        <div className="w-5 h-5 rounded-full bg-emerald-500/20 flex items-center justify-center flex-shrink-0 mt-0.5">
          <svg className="w-3 h-3 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <div>
          <h3 className="text-sm font-medium text-emerald-400">Live API Mode</h3>
          <p className="text-xs text-emerald-400/70 mt-0.5">
            Connected to the real C++ matching engine via WebSocket. Orders are processed by the backend
            with sub-10 microsecond latency.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  const { submitOrder } = useWebSocket();
  const [selectedPrice, setSelectedPrice] = useState<number | undefined>();

  const handlePriceClick = useCallback((price: number, side: "bid" | "ask") => {
    setSelectedPrice(fixedToPrice(price));
  }, []);

  return (
    <div className="min-h-screen bg-[#09090b]">
      {/* Navigation */}
      <nav className="border-b border-zinc-800/50">
        <div className="max-w-7xl mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center">
              <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
            </div>
            <span className="text-zinc-100 font-semibold tracking-tight">Matching Engine</span>
          </div>
          <div className="flex items-center gap-4">
            <EnvironmentSelector />
            <a
              href="https://github.com/yourusername/matching-engine"
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-500 hover:text-zinc-300 transition-colors"
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.17 6.839 9.49.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.604-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.464-1.11-1.464-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.831.092-.646.35-1.086.636-1.336-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.578.688.48C19.138 20.167 22 16.418 22 12c0-5.523-4.477-10-10-10z" />
              </svg>
            </a>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="border-b border-zinc-800/50">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-bold text-zinc-100 tracking-tight">
              Low-Latency Limit Order Book
            </h1>
            <p className="mt-3 text-zinc-400 leading-relaxed">
              A high-performance matching engine built with C++20, featuring sub-10 microsecond
              order processing, real-time WebSocket updates, and a modern React frontend.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {[
                { label: "C++20", color: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
                { label: "FastAPI", color: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" },
                { label: "Next.js", color: "bg-zinc-500/10 text-zinc-400 border-zinc-500/20" },
                { label: "WebSocket", color: "bg-purple-500/10 text-purple-400 border-purple-500/20" },
                { label: "<10us latency", color: "bg-amber-500/10 text-amber-400 border-amber-500/20" },
              ].map((tech) => (
                <span
                  key={tech.label}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border ${tech.color}`}
                >
                  {tech.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Main Trading Interface */}
      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Environment Banner */}
        <EnvironmentBanner />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Order Book */}
          <div className="lg:col-span-3">
            <div className="bg-zinc-900/50 rounded-xl border border-zinc-800/50 overflow-hidden">
              <div className="px-4 py-3 border-b border-zinc-800/50">
                <h2 className="text-sm font-medium text-zinc-300">Order Book</h2>
              </div>
              <div className="h-[520px]">
                <OrderBook maxLevels={12} onPriceClick={handlePriceClick} />
              </div>
            </div>
          </div>

          {/* Center: Chart & Trades */}
          <div className="lg:col-span-6 space-y-6">
            {/* Market Stats */}
            <MarketStats />

            {/* Depth Chart */}
            <div className="bg-zinc-900/50 rounded-xl border border-zinc-800/50 overflow-hidden">
              <div className="px-4 py-3 border-b border-zinc-800/50">
                <h2 className="text-sm font-medium text-zinc-300">Market Depth</h2>
              </div>
              <DepthChart height={200} />
            </div>

            {/* Trade History */}
            <div className="bg-zinc-900/50 rounded-xl border border-zinc-800/50 overflow-hidden">
              <div className="px-4 py-3 border-b border-zinc-800/50">
                <h2 className="text-sm font-medium text-zinc-300">Recent Trades</h2>
              </div>
              <div className="h-[200px]">
                <TradeHistory maxTrades={10} />
              </div>
            </div>
          </div>

          {/* Order Form */}
          <div className="lg:col-span-3 space-y-6">
            <div className="bg-zinc-900/50 rounded-xl border border-zinc-800/50 overflow-hidden">
              <div className="px-4 py-3 border-b border-zinc-800/50">
                <h2 className="text-sm font-medium text-zinc-300">Place Order</h2>
              </div>
              <div className="p-4">
                <OrderForm defaultPrice={selectedPrice} onSubmitOrder={submitOrder} />
              </div>
            </div>
          </div>
        </div>

        {/* Architecture Section */}
        <section className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-zinc-900/50 rounded-xl border border-zinc-800/50 p-6">
            <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center mb-4">
              <svg className="w-5 h-5 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z" />
              </svg>
            </div>
            <h3 className="text-zinc-100 font-semibold mb-2">C++ Matching Engine</h3>
            <p className="text-sm text-zinc-500 leading-relaxed">
              The core engine uses <span className="text-zinc-400">std::map</span> for price levels with <span className="text-zinc-400">std::deque</span> queues,
              providing O(log N) insertion and O(1) matching. An object pool eliminates heap allocations on the hot path.
            </p>
          </div>

          <div className="bg-zinc-900/50 rounded-xl border border-zinc-800/50 p-6">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center mb-4">
              <svg className="w-5 h-5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </div>
            <h3 className="text-zinc-100 font-semibold mb-2">Price-Time Priority</h3>
            <p className="text-sm text-zinc-500 leading-relaxed">
              Orders are matched using <span className="text-zinc-400">price-time priority</span>: best price first,
              then FIFO within each price level. This is the standard algorithm used by major exchanges worldwide.
            </p>
          </div>

          <div className="bg-zinc-900/50 rounded-xl border border-zinc-800/50 p-6">
            <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center mb-4">
              <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <h3 className="text-zinc-100 font-semibold mb-2">Real-Time Updates</h3>
            <p className="text-sm text-zinc-500 leading-relaxed">
              WebSocket broadcasts deliver order book updates, trades, and order status changes in real-time.
              The frontend uses <span className="text-zinc-400">requestAnimationFrame</span> throttling for smooth 60 FPS rendering.
            </p>
          </div>
        </section>

        {/* How It Works */}
        <section className="mt-12 bg-zinc-900/50 rounded-xl border border-zinc-800/50 p-6">
          <h2 className="text-lg font-semibold text-zinc-100 mb-6">How the Matching Engine Works</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div>
              <h3 className="text-sm font-medium text-zinc-300 mb-3">Limit Orders</h3>
              <div className="text-sm text-zinc-500 space-y-2">
                <p>
                  A <span className="text-zinc-400">limit order</span> specifies both price and quantity.
                  When submitted, the engine checks if it can match against existing orders:
                </p>
                <ul className="list-disc list-inside space-y-1 ml-2">
                  <li>Buy orders match against asks at or below the limit price</li>
                  <li>Sell orders match against bids at or above the limit price</li>
                  <li>Unmatched quantity rests in the book until filled or cancelled</li>
                </ul>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-medium text-zinc-300 mb-3">Market Orders</h3>
              <div className="text-sm text-zinc-500 space-y-2">
                <p>
                  A <span className="text-zinc-400">market order</span> executes immediately at the best
                  available price. It walks through price levels until fully filled:
                </p>
                <ul className="list-disc list-inside space-y-1 ml-2">
                  <li>No price guarantee - fills at whatever price is available</li>
                  <li>May partially fill if insufficient liquidity exists</li>
                  <li>Never rests in the order book</li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-zinc-800/50">
            <h3 className="text-sm font-medium text-zinc-300 mb-3">Data Structures</h3>
            <div className="bg-zinc-950 rounded-lg p-4 font-mono text-xs text-zinc-400 overflow-x-auto">
              <pre>{`// Bids sorted by highest price first (buyers want high priority)
std::map<Price, std::deque<Order*>, std::greater<Price>> bids_;

// Asks sorted by lowest price first (sellers want low priority)
std::map<Price, std::deque<Order*>, std::less<Price>> asks_;

// O(1) order lookup for cancellations
std::unordered_map<OrderId, Order*> orders_;`}</pre>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-800/50 mt-16">
        <div className="max-w-7xl mx-auto px-6 py-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="text-sm text-zinc-500">
              Built as a portfolio project to demonstrate exchange infrastructure concepts.
            </div>
            <div className="flex items-center gap-6 text-sm">
              <a href="https://github.com/yourusername/matching-engine" className="text-zinc-500 hover:text-zinc-300 transition-colors">
                Source Code
              </a>
              <a href="https://github.com/yourusername/matching-engine#readme" className="text-zinc-500 hover:text-zinc-300 transition-colors">
                Documentation
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

"use client";

import { useRef, useEffect, useMemo } from "react";
import { useMarketStore } from "@/store/useMarketStore";
import type { PriceLevel } from "@/types";

interface DepthChartProps {
  height?: number;
}

export function DepthChart({ height = 200 }: DepthChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const bids = useMarketStore((s) => s.bids);
  const asks = useMarketStore((s) => s.asks);

  const depthData = useMemo(() => {
    let cumBidQty = 0;
    const cumBids: PriceLevel[] = [];
    for (const [price, qty] of bids) {
      cumBidQty += qty;
      cumBids.push([price, cumBidQty]);
    }

    let cumAskQty = 0;
    const cumAsks: PriceLevel[] = [];
    for (const [price, qty] of asks) {
      cumAskQty += qty;
      cumAsks.push([price, cumAskQty]);
    }

    return { bids: cumBids, asks: cumAsks };
  }, [bids, asks]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = container.getBoundingClientRect();
    const width = rect.width;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = "#09090b";
    ctx.fillRect(0, 0, width, height);

    const { bids: cumBids, asks: cumAsks } = depthData;

    if (cumBids.length === 0 && cumAsks.length === 0) {
      ctx.fillStyle = "#52525b";
      ctx.font = "13px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No order book data", width / 2, height / 2);
      return;
    }

    const allPrices = [...cumBids.map(([p]) => p), ...cumAsks.map(([p]) => p)];
    const minPrice = Math.min(...allPrices);
    const maxPrice = Math.max(...allPrices);
    const priceRange = maxPrice - minPrice || 1;

    const maxQty = Math.max(
      cumBids[cumBids.length - 1]?.[1] || 0,
      cumAsks[cumAsks.length - 1]?.[1] || 0,
      1
    );

    const padding = { top: 16, right: 16, bottom: 28, left: 50 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    const priceToX = (price: number) =>
      padding.left + ((price - minPrice) / priceRange) * chartWidth;
    const qtyToY = (qty: number) =>
      padding.top + chartHeight - (qty / maxQty) * chartHeight;

    // Grid lines
    ctx.strokeStyle = "#27272a";
    ctx.lineWidth = 1;

    for (let i = 0; i <= 3; i++) {
      const y = padding.top + (chartHeight / 3) * i;
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(width - padding.right, y);
      ctx.stroke();

      const qty = maxQty * (1 - i / 3);
      ctx.fillStyle = "#52525b";
      ctx.font = "10px ui-monospace, monospace";
      ctx.textAlign = "right";
      ctx.fillText(qty.toFixed(0), padding.left - 8, y + 3);
    }

    // Bid depth area
    if (cumBids.length > 0) {
      ctx.beginPath();
      ctx.moveTo(priceToX(cumBids[0][0]), qtyToY(0));
      for (const [price, qty] of cumBids) {
        ctx.lineTo(priceToX(price), qtyToY(qty));
      }
      ctx.lineTo(priceToX(cumBids[cumBids.length - 1][0]), qtyToY(0));
      ctx.closePath();

      const gradient = ctx.createLinearGradient(0, padding.top, 0, height - padding.bottom);
      gradient.addColorStop(0, "rgba(34, 197, 94, 0.25)");
      gradient.addColorStop(1, "rgba(34, 197, 94, 0.02)");
      ctx.fillStyle = gradient;
      ctx.fill();

      ctx.strokeStyle = "#22c55e";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(priceToX(cumBids[0][0]), qtyToY(cumBids[0][1]));
      for (const [price, qty] of cumBids) {
        ctx.lineTo(priceToX(price), qtyToY(qty));
      }
      ctx.stroke();
    }

    // Ask depth area
    if (cumAsks.length > 0) {
      ctx.beginPath();
      ctx.moveTo(priceToX(cumAsks[0][0]), qtyToY(0));
      for (const [price, qty] of cumAsks) {
        ctx.lineTo(priceToX(price), qtyToY(qty));
      }
      ctx.lineTo(priceToX(cumAsks[cumAsks.length - 1][0]), qtyToY(0));
      ctx.closePath();

      const gradient = ctx.createLinearGradient(0, padding.top, 0, height - padding.bottom);
      gradient.addColorStop(0, "rgba(239, 68, 68, 0.25)");
      gradient.addColorStop(1, "rgba(239, 68, 68, 0.02)");
      ctx.fillStyle = gradient;
      ctx.fill();

      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(priceToX(cumAsks[0][0]), qtyToY(cumAsks[0][1]));
      for (const [price, qty] of cumAsks) {
        ctx.lineTo(priceToX(price), qtyToY(qty));
      }
      ctx.stroke();
    }

    // Mid price line
    if (cumBids.length > 0 && cumAsks.length > 0) {
      const midPrice = (cumBids[0][0] + cumAsks[0][0]) / 2;
      const midX = priceToX(midPrice);

      ctx.strokeStyle = "#3f3f46";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(midX, padding.top);
      ctx.lineTo(midX, height - padding.bottom);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Price axis labels
    ctx.fillStyle = "#52525b";
    ctx.font = "10px ui-monospace, monospace";
    ctx.textAlign = "center";

    const priceSteps = 5;
    for (let i = 0; i <= priceSteps; i++) {
      const price = minPrice + (priceRange / priceSteps) * i;
      const x = priceToX(price);
      ctx.fillText((price / 100).toFixed(2), x, height - 8);
    }
  }, [depthData, height]);

  return (
    <div ref={containerRef} className="w-full p-4">
      <canvas ref={canvasRef} className="w-full" />
    </div>
  );
}

import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const PRICE_MULTIPLIER = 100;

export function formatPrice(price: number): string {
  if (price < 0) return "-";
  return (price / PRICE_MULTIPLIER).toFixed(2);
}

export function formatQuantity(quantity: number): string {
  if (quantity >= 1_000_000) {
    return (quantity / 1_000_000).toFixed(2) + "M";
  }
  if (quantity >= 1_000) {
    return (quantity / 1_000).toFixed(2) + "K";
  }
  return quantity.toLocaleString();
}

export function formatTimestamp(timestamp: number): string {
  // Convert nanoseconds to milliseconds if needed
  const ms = timestamp > 1e15 ? timestamp / 1e6 : timestamp;
  const date = new Date(ms);
  return date.toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function priceToFixed(price: number): number {
  return Math.round(price * PRICE_MULTIPLIER);
}

export function fixedToPrice(fixed: number): number {
  return fixed / PRICE_MULTIPLIER;
}

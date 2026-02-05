import type {
  BookSnapshot,
  EngineStats,
  MatchResult,
  Order,
  OrderRequest,
} from "@/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private async request<T>(
    endpoint: string,
    options?: RequestInit
  ): Promise<T> {
    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options?.headers,
      },
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: "Unknown error" }));
      throw new Error(error.detail || `HTTP ${response.status}`);
    }

    return response.json();
  }

  // Health check
  async health(): Promise<{ status: string; engine: boolean }> {
    return this.request("/health");
  }

  // Order book
  async getOrderBook(depth = 20): Promise<BookSnapshot> {
    return this.request(`/orderbook?depth=${depth}`);
  }

  // Orders
  async submitOrder(order: OrderRequest): Promise<MatchResult> {
    return this.request("/orders", {
      method: "POST",
      body: JSON.stringify({
        side: order.side,
        type: order.type,
        price: order.price,
        quantity: order.quantity,
      }),
    });
  }

  async cancelOrder(orderId: number): Promise<{ status: string; order_id: number }> {
    return this.request(`/orders/${orderId}`, {
      method: "DELETE",
    });
  }

  async getOrder(orderId: number): Promise<Order> {
    return this.request(`/orders/${orderId}`);
  }

  // Stats
  async getStats(): Promise<EngineStats> {
    return this.request("/stats");
  }

  // Reset
  async reset(): Promise<{ status: string }> {
    return this.request("/reset", { method: "POST" });
  }
}

export const api = new ApiClient(API_URL);

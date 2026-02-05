#pragma once

#include "types.hpp"
#include "order.hpp"
#include "order_book.hpp"

#include <functional>
#include <string>

namespace trading {

// ============================================================================
// Matching Engine
// ============================================================================
// High-performance order matching engine implementing Price-Time Priority.
//
// Design Principles:
// 1. Single-threaded event loop (no locks required)
// 2. Zero allocation on hot path (uses OrderBook's object pool)
// 3. Deterministic execution for reproducibility
//
// Matching Algorithm:
// - Limit Buy: Match against asks where ask_price <= limit_price (FIFO)
// - Limit Sell: Match against bids where bid_price >= limit_price (FIFO)
// - Market Buy: Match against asks until filled or liquidity exhausted
// - Market Sell: Match against bids until filled or liquidity exhausted

class MatchingEngine {
public:
    // Callback types for event notifications
    using TradeCallback = std::function<void(const Trade&)>;
    using OrderUpdateCallback = std::function<void(const OrderUpdate&)>;
    using BookUpdateCallback = std::function<void(const BookSnapshot&)>;

    explicit MatchingEngine(size_t pool_size = OrderBook::DEFAULT_POOL_SIZE);
    ~MatchingEngine() = default;

    // Disable copy
    MatchingEngine(const MatchingEngine&) = delete;
    MatchingEngine& operator=(const MatchingEngine&) = delete;

    // Enable move
    MatchingEngine(MatchingEngine&&) = default;
    MatchingEngine& operator=(MatchingEngine&&) = default;

    // ========================================================================
    // Order Submission
    // ========================================================================

    // Submit a new order (auto-generates order ID)
    MatchResult submit_order(Side side, OrderType type, Price price, Quantity quantity);

    // Submit a new order with specific ID
    MatchResult submit_order(OrderId id, Side side, OrderType type, Price price, Quantity quantity);

    // Cancel an existing order
    bool cancel_order(OrderId id);

    // ========================================================================
    // Order Queries
    // ========================================================================

    // Get order by ID
    std::optional<Order> get_order(OrderId id) const;

    // Check if order exists
    bool has_order(OrderId id) const;

    // ========================================================================
    // Book Queries
    // ========================================================================

    // Get best bid/ask prices
    Price best_bid() const { return book_.best_bid(); }
    Price best_ask() const { return book_.best_ask(); }
    Price spread() const { return book_.spread(); }
    Price mid_price() const { return book_.mid_price(); }

    // Get order book snapshot
    BookSnapshot get_snapshot(size_t depth = 10) const { return book_.get_snapshot(depth); }

    // Get price levels
    std::vector<PriceLevel> get_bids(size_t max_levels = 0) const { return book_.get_bids(max_levels); }
    std::vector<PriceLevel> get_asks(size_t max_levels = 0) const { return book_.get_asks(max_levels); }

    // Book statistics
    size_t bid_levels() const { return book_.bid_levels(); }
    size_t ask_levels() const { return book_.ask_levels(); }
    size_t order_count() const { return book_.order_count(); }
    Quantity total_bid_quantity() const { return book_.total_bid_quantity(); }
    Quantity total_ask_quantity() const { return book_.total_ask_quantity(); }

    // ========================================================================
    // Event Callbacks
    // ========================================================================

    void set_trade_callback(TradeCallback callback) { on_trade_ = std::move(callback); }
    void set_order_update_callback(OrderUpdateCallback callback) { on_order_update_ = std::move(callback); }
    void set_book_update_callback(BookUpdateCallback callback) { on_book_update_ = std::move(callback); }

    // ========================================================================
    // Engine Control
    // ========================================================================

    // Clear all orders and reset state
    void reset();

    // Get engine statistics
    uint64_t total_orders_processed() const { return total_orders_; }
    uint64_t total_trades_executed() const { return total_trades_; }
    uint64_t total_volume_traded() const { return total_volume_; }

private:
    OrderBook book_;

    // Event callbacks
    TradeCallback on_trade_;
    OrderUpdateCallback on_order_update_;
    BookUpdateCallback on_book_update_;

    // Statistics
    uint64_t total_orders_ = 0;
    uint64_t total_trades_ = 0;
    uint64_t total_volume_ = 0;

    // ========================================================================
    // Internal Matching Logic
    // ========================================================================

    // Match an incoming order against the book
    void match_order(Order& incoming, MatchResult& result);

    // Match a buy order against asks
    void match_buy(Order& incoming, MatchResult& result);

    // Match a sell order against bids
    void match_sell(Order& incoming, MatchResult& result);

    // Execute a single trade between two orders
    void execute_trade(Order& maker, Order& taker, MatchResult& result);

    // Emit events
    void emit_trade(const Trade& trade);
    void emit_order_update(const OrderUpdate& update);
    void emit_book_update();
};

}  // namespace trading

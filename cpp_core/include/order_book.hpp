#pragma once

#include "types.hpp"
#include "order.hpp"
#include "object_pool.hpp"

#include <map>
#include <deque>
#include <unordered_map>
#include <optional>
#include <functional>

namespace trading {

// ============================================================================
// Order Book
// ============================================================================
// The core limit order book data structure implementing Price-Time Priority.
//
// Data Structure Design:
// - Bids: std::map with std::greater<Price> (highest price first)
// - Asks: std::map with std::less<Price> (lowest price first)
// - Each price level contains a std::deque<Order*> for FIFO ordering
// - Separate unordered_map for O(1) order lookup by ID
//
// Complexity:
// - Add order: O(log N) for tree insertion + O(1) for deque push
// - Cancel order: O(1) lookup + O(log N) tree removal (if level empty)
// - Best bid/ask: O(1) via map::begin()
// - Matching: O(M) where M is number of price levels crossed

class OrderBook {
public:
    // Default pool size: 100,000 orders
    static constexpr size_t DEFAULT_POOL_SIZE = 100000;

    explicit OrderBook(size_t pool_size = DEFAULT_POOL_SIZE);
    ~OrderBook();

    // Disable copy (owns order pool)
    OrderBook(const OrderBook&) = delete;
    OrderBook& operator=(const OrderBook&) = delete;

    // Enable move
    OrderBook(OrderBook&&) = default;
    OrderBook& operator=(OrderBook&&) = default;

    // ========================================================================
    // Order Management
    // ========================================================================

    // Add a new order to the book (without matching)
    // Returns pointer to the order in the book, or nullptr on failure
    Order* add_order(OrderId id, Side side, OrderType type, Price price, Quantity quantity);

    // Add order from existing Order struct
    Order* add_order(const Order& order);

    // Remove an order from the book
    // Returns true if order was found and removed
    bool remove_order(OrderId id);

    // Cancel an order (marks as cancelled and removes from book)
    bool cancel_order(OrderId id);

    // Get an order by ID
    std::optional<Order> get_order(OrderId id) const;

    // Check if order exists
    bool has_order(OrderId id) const;

    // ========================================================================
    // Book Queries
    // ========================================================================

    // Get best bid price (highest buy price)
    Price best_bid() const;

    // Get best ask price (lowest sell price)
    Price best_ask() const;

    // Get spread (best_ask - best_bid)
    Price spread() const;

    // Get mid price ((best_bid + best_ask) / 2)
    Price mid_price() const;

    // Get total quantity at a price level
    Quantity quantity_at_price(Side side, Price price) const;

    // Get total bid quantity
    Quantity total_bid_quantity() const;

    // Get total ask quantity
    Quantity total_ask_quantity() const;

    // Get number of price levels
    size_t bid_levels() const { return bids_.size(); }
    size_t ask_levels() const { return asks_.size(); }

    // Get number of orders
    size_t order_count() const { return orders_.size(); }

    // Check if book is empty
    bool empty() const { return orders_.empty(); }

    // ========================================================================
    // Snapshots
    // ========================================================================

    // Get a snapshot of the top N levels on each side
    BookSnapshot get_snapshot(size_t depth = 10) const;

    // Get all bids as price levels
    std::vector<PriceLevel> get_bids(size_t max_levels = 0) const;

    // Get all asks as price levels
    std::vector<PriceLevel> get_asks(size_t max_levels = 0) const;

    // ========================================================================
    // Matching Support
    // ========================================================================

    // Get the first order at the best price on given side
    Order* peek_best(Side side);

    // Pop (remove and return) the first order at the best price
    // Note: Caller is responsible for returning to pool if needed
    Order* pop_best(Side side);

    // ========================================================================
    // Utilities
    // ========================================================================

    // Clear all orders from the book
    void clear();

    // Get pool statistics
    size_t pool_capacity() const { return order_pool_.capacity(); }
    size_t pool_available() const { return order_pool_.available(); }

private:
    // Type aliases for clarity
    using PriceQueue = std::deque<Order*>;
    using BidMap = std::map<Price, PriceQueue, std::greater<Price>>;  // Highest first
    using AskMap = std::map<Price, PriceQueue, std::less<Price>>;     // Lowest first
    using OrderMap = std::unordered_map<OrderId, Order*>;

    // Core data structures
    BidMap bids_;
    AskMap asks_;
    OrderMap orders_;

    // Memory pool for Order objects
    ObjectPool<Order> order_pool_;

    // ========================================================================
    // Internal Helpers
    // ========================================================================

    // Add order to the appropriate side
    void add_to_side(Order* order);

    // Remove order from its price level (does not remove from orders_ map)
    void remove_from_side(Order* order);

    // Get or create a price queue
    PriceQueue& get_or_create_bid_level(Price price);
    PriceQueue& get_or_create_ask_level(Price price);

    // Remove empty price levels
    void cleanup_bid_level(Price price);
    void cleanup_ask_level(Price price);
};

}  // namespace trading

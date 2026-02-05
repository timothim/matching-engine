#pragma once

#include "types.hpp"
#include <atomic>

namespace trading {

// ============================================================================
// Order Structure
// ============================================================================
// Core order representation. Designed for cache efficiency with minimal size.
// Memory layout is optimized for cache line alignment.

struct Order {
    OrderId id;                    // 8 bytes - Unique order identifier
    Price price;                   // 8 bytes - Limit price (0 for market orders)
    Quantity quantity;             // 8 bytes - Original order quantity
    Quantity filled_quantity;      // 8 bytes - Quantity already filled
    Timestamp timestamp;           // 8 bytes - Order creation time (ns)
    Side side;                     // 1 byte  - Buy or Sell
    OrderType type;                // 1 byte  - Limit or Market
    OrderStatus status;            // 1 byte  - Current order status
    uint8_t _padding[5];           // 5 bytes - Padding for alignment
    // Total: 48 bytes (fits nicely in cache line)

    Order()
        : id(0)
        , price(0)
        , quantity(0)
        , filled_quantity(0)
        , timestamp(0)
        , side(Side::Buy)
        , type(OrderType::Limit)
        , status(OrderStatus::New)
        , _padding{0} {}

    Order(OrderId id_, Side side_, OrderType type_, Price price_, Quantity quantity_)
        : id(id_)
        , price(price_)
        , quantity(quantity_)
        , filled_quantity(0)
        , timestamp(get_timestamp())
        , side(side_)
        , type(type_)
        , status(OrderStatus::New)
        , _padding{0} {}

    // Remaining unfilled quantity
    [[nodiscard]] Quantity remaining_quantity() const {
        return quantity - filled_quantity;
    }

    // Check if order is fully filled
    [[nodiscard]] bool is_filled() const {
        return filled_quantity >= quantity;
    }

    // Check if order is active (can still be matched)
    [[nodiscard]] bool is_active() const {
        return status == OrderStatus::New || status == OrderStatus::PartiallyFilled;
    }

    // Fill a portion of the order
    void fill(Quantity fill_qty) {
        filled_quantity += fill_qty;
        if (filled_quantity >= quantity) {
            status = OrderStatus::Filled;
        } else if (filled_quantity > 0) {
            status = OrderStatus::PartiallyFilled;
        }
    }

    // Cancel the order
    void cancel() {
        if (is_active()) {
            status = OrderStatus::Cancelled;
        }
    }
};

// ============================================================================
// Trade Structure
// ============================================================================
// Represents an executed trade between two orders.

struct Trade {
    OrderId maker_order_id;    // Resting order (provides liquidity)
    OrderId taker_order_id;    // Incoming order (takes liquidity)
    Price price;               // Execution price
    Quantity quantity;         // Executed quantity
    Side taker_side;           // Side of the taker (aggressor)
    Timestamp timestamp;       // Execution time

    Trade()
        : maker_order_id(0)
        , taker_order_id(0)
        , price(0)
        , quantity(0)
        , taker_side(Side::Buy)
        , timestamp(0) {}

    Trade(OrderId maker_id, OrderId taker_id, Price p, Quantity q, Side side)
        : maker_order_id(maker_id)
        , taker_order_id(taker_id)
        , price(p)
        , quantity(q)
        , taker_side(side)
        , timestamp(get_timestamp()) {}
};

// ============================================================================
// Order Update Event
// ============================================================================
// Notification of order status change.

struct OrderUpdate {
    OrderId order_id;
    OrderStatus status;
    Quantity filled_quantity;
    Quantity remaining_quantity;
    Timestamp timestamp;

    OrderUpdate()
        : order_id(0)
        , status(OrderStatus::New)
        , filled_quantity(0)
        , remaining_quantity(0)
        , timestamp(0) {}

    OrderUpdate(const Order& order)
        : order_id(order.id)
        , status(order.status)
        , filled_quantity(order.filled_quantity)
        , remaining_quantity(order.remaining_quantity())
        , timestamp(get_timestamp()) {}
};

// ============================================================================
// Match Result
// ============================================================================
// Result of processing an incoming order through the matching engine.

struct MatchResult {
    std::vector<Trade> trades;           // All trades executed
    std::vector<OrderUpdate> updates;    // All order updates
    OrderId order_id;                    // ID of the processed order
    OrderStatus final_status;            // Final status of the order
    bool resting;                        // True if order was added to book

    MatchResult()
        : order_id(0)
        , final_status(OrderStatus::New)
        , resting(false) {}
};

// ============================================================================
// Order ID Generator
// ============================================================================
// Thread-safe unique order ID generator.

class OrderIdGenerator {
public:
    static OrderIdGenerator& instance() {
        static OrderIdGenerator generator;
        return generator;
    }

    OrderId next() {
        return counter_.fetch_add(1, std::memory_order_relaxed);
    }

    void reset(OrderId start = 1) {
        counter_.store(start, std::memory_order_relaxed);
    }

private:
    OrderIdGenerator() : counter_(1) {}
    std::atomic<OrderId> counter_;
};

inline OrderId generate_order_id() {
    return OrderIdGenerator::instance().next();
}

}  // namespace trading

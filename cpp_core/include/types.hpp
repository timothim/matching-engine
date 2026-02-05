#pragma once

#include <cstdint>
#include <ctime>
#include <string>
#include <vector>

#ifdef __APPLE__
#include <mach/mach_time.h>
#endif

namespace trading {

// ============================================================================
// Fixed-Point Price Representation
// ============================================================================
// Price is stored as int64_t with PRICE_PRECISION decimal places.
// Example: With PRICE_PRECISION=2, price 10050 represents $100.50
// This eliminates floating-point rounding errors in financial calculations.

using Price = int64_t;
using Quantity = int64_t;
using OrderId = uint64_t;
using Timestamp = uint64_t;  // Nanoseconds since epoch

constexpr int PRICE_PRECISION = 2;
constexpr Price PRICE_MULTIPLIER = 100;  // 10^PRICE_PRECISION
constexpr Price INVALID_PRICE = -1;

// ============================================================================
// Enumerations
// ============================================================================

enum class Side : uint8_t {
    Buy = 0,
    Sell = 1
};

enum class OrderType : uint8_t {
    Limit = 0,
    Market = 1
};

enum class OrderStatus : uint8_t {
    New = 0,
    PartiallyFilled = 1,
    Filled = 2,
    Cancelled = 3,
    Rejected = 4
};

// ============================================================================
// Utility Functions
// ============================================================================

// Get current timestamp in nanoseconds
inline Timestamp get_timestamp() {
#ifdef __APPLE__
    return mach_absolute_time();
#else
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return static_cast<Timestamp>(ts.tv_sec) * 1000000000ULL + static_cast<Timestamp>(ts.tv_nsec);
#endif
}

// Convert double price to fixed-point
constexpr Price price_from_double(double price) {
    return static_cast<Price>(price * PRICE_MULTIPLIER + 0.5);
}

// Convert fixed-point to double price
constexpr double price_to_double(Price price) {
    return static_cast<double>(price) / PRICE_MULTIPLIER;
}

// String conversions for enums
inline const char* side_to_string(Side side) {
    return side == Side::Buy ? "buy" : "sell";
}

inline Side side_from_string(const std::string& s) {
    return (s == "buy" || s == "Buy" || s == "BUY") ? Side::Buy : Side::Sell;
}

inline const char* order_type_to_string(OrderType type) {
    return type == OrderType::Limit ? "limit" : "market";
}

inline OrderType order_type_from_string(const std::string& s) {
    return (s == "limit" || s == "Limit" || s == "LIMIT") ? OrderType::Limit : OrderType::Market;
}

inline const char* order_status_to_string(OrderStatus status) {
    switch (status) {
        case OrderStatus::New: return "new";
        case OrderStatus::PartiallyFilled: return "partially_filled";
        case OrderStatus::Filled: return "filled";
        case OrderStatus::Cancelled: return "cancelled";
        case OrderStatus::Rejected: return "rejected";
        default: return "unknown";
    }
}

// ============================================================================
// Price Level (aggregated quantity at a price)
// ============================================================================

struct PriceLevel {
    Price price;
    Quantity quantity;

    PriceLevel() : price(0), quantity(0) {}
    PriceLevel(Price p, Quantity q) : price(p), quantity(q) {}
};

// ============================================================================
// Book Snapshot (for external consumption)
// ============================================================================

struct BookSnapshot {
    std::vector<PriceLevel> bids;  // Sorted highest to lowest
    std::vector<PriceLevel> asks;  // Sorted lowest to highest
    Price best_bid;
    Price best_ask;
    Timestamp timestamp;

    BookSnapshot() : best_bid(INVALID_PRICE), best_ask(INVALID_PRICE), timestamp(0) {}
};

}  // namespace trading

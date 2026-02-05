#include "order_book.hpp"
#include <algorithm>

namespace trading {

OrderBook::OrderBook(size_t pool_size)
    : order_pool_(pool_size) {
}

OrderBook::~OrderBook() {
    clear();
}

// ============================================================================
// Order Management
// ============================================================================

Order* OrderBook::add_order(OrderId id, Side side, OrderType type, Price price, Quantity quantity) {
    // Validate inputs
    if (quantity <= 0) {
        return nullptr;
    }
    if (type == OrderType::Limit && price <= 0) {
        return nullptr;
    }

    // Check for duplicate order ID
    if (orders_.contains(id)) {
        return nullptr;
    }

    // Allocate from pool
    Order* order = order_pool_.allocate(id, side, type, price, quantity);
    if (!order) {
        return nullptr;  // Pool exhausted
    }

    // Add to lookup map
    orders_[id] = order;

    // Add to appropriate side
    add_to_side(order);

    return order;
}

Order* OrderBook::add_order(const Order& order) {
    return add_order(order.id, order.side, order.type, order.price, order.quantity);
}

bool OrderBook::remove_order(OrderId id) {
    auto it = orders_.find(id);
    if (it == orders_.end()) {
        return false;
    }

    Order* order = it->second;

    // Remove from price level
    remove_from_side(order);

    // Remove from lookup map
    orders_.erase(it);

    // Return to pool
    order_pool_.deallocate(order);

    return true;
}

bool OrderBook::cancel_order(OrderId id) {
    auto it = orders_.find(id);
    if (it == orders_.end()) {
        return false;
    }

    Order* order = it->second;
    order->cancel();

    // Remove from price level
    remove_from_side(order);

    // Remove from lookup map
    orders_.erase(it);

    // Return to pool
    order_pool_.deallocate(order);

    return true;
}

std::optional<Order> OrderBook::get_order(OrderId id) const {
    auto it = orders_.find(id);
    if (it == orders_.end()) {
        return std::nullopt;
    }
    return *it->second;
}

bool OrderBook::has_order(OrderId id) const {
    return orders_.contains(id);
}

// ============================================================================
// Book Queries
// ============================================================================

Price OrderBook::best_bid() const {
    if (bids_.empty()) {
        return INVALID_PRICE;
    }
    return bids_.begin()->first;
}

Price OrderBook::best_ask() const {
    if (asks_.empty()) {
        return INVALID_PRICE;
    }
    return asks_.begin()->first;
}

Price OrderBook::spread() const {
    Price bid = best_bid();
    Price ask = best_ask();
    if (bid == INVALID_PRICE || ask == INVALID_PRICE) {
        return INVALID_PRICE;
    }
    return ask - bid;
}

Price OrderBook::mid_price() const {
    Price bid = best_bid();
    Price ask = best_ask();
    if (bid == INVALID_PRICE || ask == INVALID_PRICE) {
        return INVALID_PRICE;
    }
    return (bid + ask) / 2;
}

Quantity OrderBook::quantity_at_price(Side side, Price price) const {
    if (side == Side::Buy) {
        auto it = bids_.find(price);
        if (it == bids_.end()) {
            return 0;
        }
        Quantity total = 0;
        for (const Order* order : it->second) {
            total += order->remaining_quantity();
        }
        return total;
    } else {
        auto it = asks_.find(price);
        if (it == asks_.end()) {
            return 0;
        }
        Quantity total = 0;
        for (const Order* order : it->second) {
            total += order->remaining_quantity();
        }
        return total;
    }
}

Quantity OrderBook::total_bid_quantity() const {
    Quantity total = 0;
    for (const auto& [price, queue] : bids_) {
        for (const Order* order : queue) {
            total += order->remaining_quantity();
        }
    }
    return total;
}

Quantity OrderBook::total_ask_quantity() const {
    Quantity total = 0;
    for (const auto& [price, queue] : asks_) {
        for (const Order* order : queue) {
            total += order->remaining_quantity();
        }
    }
    return total;
}

// ============================================================================
// Snapshots
// ============================================================================

BookSnapshot OrderBook::get_snapshot(size_t depth) const {
    BookSnapshot snapshot;
    snapshot.bids = get_bids(depth);
    snapshot.asks = get_asks(depth);
    snapshot.best_bid = best_bid();
    snapshot.best_ask = best_ask();
    snapshot.timestamp = get_timestamp();
    return snapshot;
}

std::vector<PriceLevel> OrderBook::get_bids(size_t max_levels) const {
    std::vector<PriceLevel> levels;
    size_t count = 0;

    for (const auto& [price, queue] : bids_) {
        if (max_levels > 0 && count >= max_levels) {
            break;
        }

        Quantity total = 0;
        for (const Order* order : queue) {
            total += order->remaining_quantity();
        }

        if (total > 0) {
            levels.emplace_back(price, total);
            ++count;
        }
    }

    return levels;
}

std::vector<PriceLevel> OrderBook::get_asks(size_t max_levels) const {
    std::vector<PriceLevel> levels;
    size_t count = 0;

    for (const auto& [price, queue] : asks_) {
        if (max_levels > 0 && count >= max_levels) {
            break;
        }

        Quantity total = 0;
        for (const Order* order : queue) {
            total += order->remaining_quantity();
        }

        if (total > 0) {
            levels.emplace_back(price, total);
            ++count;
        }
    }

    return levels;
}

// ============================================================================
// Matching Support
// ============================================================================

Order* OrderBook::peek_best(Side side) {
    if (side == Side::Buy) {
        if (bids_.empty()) {
            return nullptr;
        }
        auto& queue = bids_.begin()->second;
        return queue.empty() ? nullptr : queue.front();
    } else {
        if (asks_.empty()) {
            return nullptr;
        }
        auto& queue = asks_.begin()->second;
        return queue.empty() ? nullptr : queue.front();
    }
}

Order* OrderBook::pop_best(Side side) {
    if (side == Side::Buy) {
        if (bids_.empty()) {
            return nullptr;
        }
        auto it = bids_.begin();
        auto& queue = it->second;
        if (queue.empty()) {
            return nullptr;
        }

        Order* order = queue.front();
        queue.pop_front();

        // Remove empty price level
        if (queue.empty()) {
            bids_.erase(it);
        }

        // Remove from orders map
        orders_.erase(order->id);

        return order;
    } else {
        if (asks_.empty()) {
            return nullptr;
        }
        auto it = asks_.begin();
        auto& queue = it->second;
        if (queue.empty()) {
            return nullptr;
        }

        Order* order = queue.front();
        queue.pop_front();

        // Remove empty price level
        if (queue.empty()) {
            asks_.erase(it);
        }

        // Remove from orders map
        orders_.erase(order->id);

        return order;
    }
}

// ============================================================================
// Utilities
// ============================================================================

void OrderBook::clear() {
    // Return all orders to pool
    for (auto& [id, order] : orders_) {
        order_pool_.deallocate(order);
    }

    orders_.clear();
    bids_.clear();
    asks_.clear();
}

// ============================================================================
// Internal Helpers
// ============================================================================

void OrderBook::add_to_side(Order* order) {
    if (order->side == Side::Buy) {
        get_or_create_bid_level(order->price).push_back(order);
    } else {
        get_or_create_ask_level(order->price).push_back(order);
    }
}

void OrderBook::remove_from_side(Order* order) {
    if (order->side == Side::Buy) {
        auto it = bids_.find(order->price);
        if (it != bids_.end()) {
            auto& queue = it->second;
            queue.erase(
                std::remove(queue.begin(), queue.end(), order),
                queue.end()
            );
            if (queue.empty()) {
                bids_.erase(it);
            }
        }
    } else {
        auto it = asks_.find(order->price);
        if (it != asks_.end()) {
            auto& queue = it->second;
            queue.erase(
                std::remove(queue.begin(), queue.end(), order),
                queue.end()
            );
            if (queue.empty()) {
                asks_.erase(it);
            }
        }
    }
}

OrderBook::PriceQueue& OrderBook::get_or_create_bid_level(Price price) {
    return bids_[price];
}

OrderBook::PriceQueue& OrderBook::get_or_create_ask_level(Price price) {
    return asks_[price];
}

void OrderBook::cleanup_bid_level(Price price) {
    auto it = bids_.find(price);
    if (it != bids_.end() && it->second.empty()) {
        bids_.erase(it);
    }
}

void OrderBook::cleanup_ask_level(Price price) {
    auto it = asks_.find(price);
    if (it != asks_.end() && it->second.empty()) {
        asks_.erase(it);
    }
}

}  // namespace trading

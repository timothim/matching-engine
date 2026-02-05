#include "matching_engine.hpp"
#include <algorithm>

namespace trading {

MatchingEngine::MatchingEngine(size_t pool_size)
    : book_(pool_size) {
}

// ============================================================================
// Order Submission
// ============================================================================

MatchResult MatchingEngine::submit_order(Side side, OrderType type, Price price, Quantity quantity) {
    return submit_order(generate_order_id(), side, type, price, quantity);
}

MatchResult MatchingEngine::submit_order(OrderId id, Side side, OrderType type, Price price, Quantity quantity) {
    MatchResult result;
    result.order_id = id;

    // Validate inputs
    if (quantity <= 0) {
        result.final_status = OrderStatus::Rejected;
        return result;
    }

    if (type == OrderType::Limit && price <= 0) {
        result.final_status = OrderStatus::Rejected;
        return result;
    }

    // Create the incoming order (stack allocated for hot path)
    Order incoming(id, side, type, price, quantity);

    ++total_orders_;

    // Attempt to match against existing orders
    match_order(incoming, result);

    // If order has remaining quantity and is a limit order, add to book
    if (incoming.remaining_quantity() > 0 && type == OrderType::Limit) {
        Order* resting = book_.add_order(incoming);
        if (resting) {
            result.resting = true;
            result.final_status = incoming.filled_quantity > 0
                ? OrderStatus::PartiallyFilled
                : OrderStatus::New;

            // Emit order update for the resting order
            emit_order_update(OrderUpdate(*resting));
        } else {
            // Failed to add to book (pool exhausted?)
            result.final_status = OrderStatus::Rejected;
        }
    } else {
        // Order is fully filled or is a market order with no liquidity
        result.final_status = incoming.is_filled()
            ? OrderStatus::Filled
            : (type == OrderType::Market ? OrderStatus::Cancelled : OrderStatus::Rejected);
    }

    // Emit book update if any changes occurred
    if (!result.trades.empty() || result.resting) {
        emit_book_update();
    }

    return result;
}

bool MatchingEngine::cancel_order(OrderId id) {
    auto order_opt = book_.get_order(id);
    if (!order_opt) {
        return false;
    }

    bool success = book_.cancel_order(id);
    if (success) {
        Order cancelled = *order_opt;
        cancelled.status = OrderStatus::Cancelled;
        emit_order_update(OrderUpdate(cancelled));
        emit_book_update();
    }

    return success;
}

// ============================================================================
// Order Queries
// ============================================================================

std::optional<Order> MatchingEngine::get_order(OrderId id) const {
    return book_.get_order(id);
}

bool MatchingEngine::has_order(OrderId id) const {
    return book_.has_order(id);
}

// ============================================================================
// Engine Control
// ============================================================================

void MatchingEngine::reset() {
    book_.clear();
    total_orders_ = 0;
    total_trades_ = 0;
    total_volume_ = 0;
    OrderIdGenerator::instance().reset();
}

// ============================================================================
// Internal Matching Logic
// ============================================================================

void MatchingEngine::match_order(Order& incoming, MatchResult& result) {
    if (incoming.side == Side::Buy) {
        match_buy(incoming, result);
    } else {
        match_sell(incoming, result);
    }
}

void MatchingEngine::match_buy(Order& incoming, MatchResult& result) {
    // Buy order matches against asks (sells)
    // Match while: best_ask <= incoming_price (for limit) OR always (for market)
    // AND incoming order has remaining quantity

    while (incoming.remaining_quantity() > 0) {
        Price best_ask = book_.best_ask();

        // No liquidity on ask side
        if (best_ask == INVALID_PRICE) {
            break;
        }

        // For limit orders, check price constraint
        if (incoming.type == OrderType::Limit && best_ask > incoming.price) {
            break;  // Best ask is too expensive
        }

        // Get the best ask order (maker)
        Order* maker = book_.peek_best(Side::Sell);
        if (!maker) {
            break;
        }

        // Execute the trade
        execute_trade(*maker, incoming, result);

        // If maker is fully filled, remove from book
        if (maker->is_filled()) {
            book_.pop_best(Side::Sell);
            // Note: pop_best removes from orders map but doesn't deallocate
            // The order will be deallocated when the book is cleared
        }
    }
}

void MatchingEngine::match_sell(Order& incoming, MatchResult& result) {
    // Sell order matches against bids (buys)
    // Match while: best_bid >= incoming_price (for limit) OR always (for market)
    // AND incoming order has remaining quantity

    while (incoming.remaining_quantity() > 0) {
        Price best_bid = book_.best_bid();

        // No liquidity on bid side
        if (best_bid == INVALID_PRICE) {
            break;
        }

        // For limit orders, check price constraint
        if (incoming.type == OrderType::Limit && best_bid < incoming.price) {
            break;  // Best bid is too low
        }

        // Get the best bid order (maker)
        Order* maker = book_.peek_best(Side::Buy);
        if (!maker) {
            break;
        }

        // Execute the trade
        execute_trade(*maker, incoming, result);

        // If maker is fully filled, remove from book
        if (maker->is_filled()) {
            book_.pop_best(Side::Buy);
        }
    }
}

void MatchingEngine::execute_trade(Order& maker, Order& taker, MatchResult& result) {
    // Trade quantity is minimum of both remaining quantities
    Quantity trade_qty = std::min(maker.remaining_quantity(), taker.remaining_quantity());

    // Trade executes at maker's price (price-time priority)
    Price trade_price = maker.price;

    // Update both orders
    maker.fill(trade_qty);
    taker.fill(trade_qty);

    // Update statistics
    ++total_trades_;
    total_volume_ += trade_qty;

    // Create trade record
    Trade trade(maker.id, taker.id, trade_price, trade_qty, taker.side);
    result.trades.push_back(trade);

    // Create order updates
    result.updates.push_back(OrderUpdate(maker));
    result.updates.push_back(OrderUpdate(taker));

    // Emit trade event
    emit_trade(trade);

    // Emit order updates
    emit_order_update(OrderUpdate(maker));
    emit_order_update(OrderUpdate(taker));
}

// ============================================================================
// Event Emission
// ============================================================================

void MatchingEngine::emit_trade(const Trade& trade) {
    if (on_trade_) {
        on_trade_(trade);
    }
}

void MatchingEngine::emit_order_update(const OrderUpdate& update) {
    if (on_order_update_) {
        on_order_update_(update);
    }
}

void MatchingEngine::emit_book_update() {
    if (on_book_update_) {
        on_book_update_(get_snapshot(20));
    }
}

}  // namespace trading

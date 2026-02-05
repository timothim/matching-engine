#include <gtest/gtest.h>
#include "matching_engine.hpp"
#include "order_book.hpp"
#include "object_pool.hpp"
#include "types.hpp"

using namespace trading;

// ============================================================================
// Object Pool Tests
// ============================================================================

class ObjectPoolTest : public ::testing::Test {
protected:
    void SetUp() override {
        pool = std::make_unique<ObjectPool<Order>>(100);
    }

    std::unique_ptr<ObjectPool<Order>> pool;
};

TEST_F(ObjectPoolTest, AllocateAndDeallocate) {
    Order* order = pool->allocate(1, Side::Buy, OrderType::Limit, 10000, 100);
    ASSERT_NE(order, nullptr);
    EXPECT_EQ(order->id, 1);
    EXPECT_EQ(order->side, Side::Buy);
    EXPECT_EQ(pool->size(), 1);

    pool->deallocate(order);
    EXPECT_EQ(pool->size(), 0);
}

TEST_F(ObjectPoolTest, PoolExhaustion) {
    std::vector<Order*> orders;
    for (size_t i = 0; i < 100; ++i) {
        Order* order = pool->allocate(i, Side::Buy, OrderType::Limit, 10000, 100);
        ASSERT_NE(order, nullptr);
        orders.push_back(order);
    }

    EXPECT_TRUE(pool->full());
    EXPECT_EQ(pool->allocate(), nullptr);  // Pool exhausted

    // Deallocate one
    pool->deallocate(orders.back());
    orders.pop_back();

    EXPECT_FALSE(pool->full());
    EXPECT_NE(pool->allocate(), nullptr);  // Should succeed now
}

// ============================================================================
// Order Book Tests
// ============================================================================

class OrderBookTest : public ::testing::Test {
protected:
    void SetUp() override {
        book = std::make_unique<OrderBook>(1000);
    }

    std::unique_ptr<OrderBook> book;
};

TEST_F(OrderBookTest, AddBidOrder) {
    Order* order = book->add_order(1, Side::Buy, OrderType::Limit, 10000, 100);
    ASSERT_NE(order, nullptr);
    EXPECT_EQ(book->best_bid(), 10000);
    EXPECT_EQ(book->order_count(), 1);
    EXPECT_TRUE(book->has_order(1));
}

TEST_F(OrderBookTest, AddAskOrder) {
    Order* order = book->add_order(1, Side::Sell, OrderType::Limit, 10100, 100);
    ASSERT_NE(order, nullptr);
    EXPECT_EQ(book->best_ask(), 10100);
    EXPECT_EQ(book->order_count(), 1);
}

TEST_F(OrderBookTest, BidsSortedHighestFirst) {
    book->add_order(1, Side::Buy, OrderType::Limit, 10000, 100);
    book->add_order(2, Side::Buy, OrderType::Limit, 10050, 100);
    book->add_order(3, Side::Buy, OrderType::Limit, 9950, 100);

    EXPECT_EQ(book->best_bid(), 10050);  // Highest bid first

    auto bids = book->get_bids();
    ASSERT_EQ(bids.size(), 3);
    EXPECT_EQ(bids[0].price, 10050);
    EXPECT_EQ(bids[1].price, 10000);
    EXPECT_EQ(bids[2].price, 9950);
}

TEST_F(OrderBookTest, AsksSortedLowestFirst) {
    book->add_order(1, Side::Sell, OrderType::Limit, 10200, 100);
    book->add_order(2, Side::Sell, OrderType::Limit, 10100, 100);
    book->add_order(3, Side::Sell, OrderType::Limit, 10300, 100);

    EXPECT_EQ(book->best_ask(), 10100);  // Lowest ask first

    auto asks = book->get_asks();
    ASSERT_EQ(asks.size(), 3);
    EXPECT_EQ(asks[0].price, 10100);
    EXPECT_EQ(asks[1].price, 10200);
    EXPECT_EQ(asks[2].price, 10300);
}

TEST_F(OrderBookTest, CancelOrder) {
    book->add_order(1, Side::Buy, OrderType::Limit, 10000, 100);
    EXPECT_EQ(book->order_count(), 1);

    EXPECT_TRUE(book->cancel_order(1));
    EXPECT_EQ(book->order_count(), 0);
    EXPECT_EQ(book->best_bid(), INVALID_PRICE);
}

TEST_F(OrderBookTest, CancelNonexistentOrder) {
    EXPECT_FALSE(book->cancel_order(999));
}

TEST_F(OrderBookTest, DuplicateOrderIdRejected) {
    Order* order1 = book->add_order(1, Side::Buy, OrderType::Limit, 10000, 100);
    ASSERT_NE(order1, nullptr);

    Order* order2 = book->add_order(1, Side::Sell, OrderType::Limit, 10100, 100);
    EXPECT_EQ(order2, nullptr);  // Duplicate ID rejected
}

TEST_F(OrderBookTest, Spread) {
    book->add_order(1, Side::Buy, OrderType::Limit, 10000, 100);
    book->add_order(2, Side::Sell, OrderType::Limit, 10100, 100);

    EXPECT_EQ(book->spread(), 100);
    EXPECT_EQ(book->mid_price(), 10050);
}

TEST_F(OrderBookTest, QuantityAtPrice) {
    book->add_order(1, Side::Buy, OrderType::Limit, 10000, 100);
    book->add_order(2, Side::Buy, OrderType::Limit, 10000, 50);
    book->add_order(3, Side::Buy, OrderType::Limit, 9900, 200);

    EXPECT_EQ(book->quantity_at_price(Side::Buy, 10000), 150);
    EXPECT_EQ(book->quantity_at_price(Side::Buy, 9900), 200);
    EXPECT_EQ(book->quantity_at_price(Side::Buy, 9800), 0);
}

TEST_F(OrderBookTest, Snapshot) {
    book->add_order(1, Side::Buy, OrderType::Limit, 10000, 100);
    book->add_order(2, Side::Sell, OrderType::Limit, 10100, 50);

    auto snapshot = book->get_snapshot(5);
    EXPECT_EQ(snapshot.best_bid, 10000);
    EXPECT_EQ(snapshot.best_ask, 10100);
    ASSERT_EQ(snapshot.bids.size(), 1);
    ASSERT_EQ(snapshot.asks.size(), 1);
}

// ============================================================================
// Matching Engine Tests
// ============================================================================

class MatchingEngineTest : public ::testing::Test {
protected:
    void SetUp() override {
        engine = std::make_unique<MatchingEngine>(10000);
        trades.clear();
        updates.clear();

        engine->set_trade_callback([this](const Trade& t) {
            trades.push_back(t);
        });
        engine->set_order_update_callback([this](const OrderUpdate& u) {
            updates.push_back(u);
        });
    }

    std::unique_ptr<MatchingEngine> engine;
    std::vector<Trade> trades;
    std::vector<OrderUpdate> updates;
};

TEST_F(MatchingEngineTest, LimitOrderNoMatch) {
    // Place a buy order with no sells in the book
    auto result = engine->submit_order(1, Side::Buy, OrderType::Limit, 10000, 100);

    EXPECT_EQ(result.order_id, 1);
    EXPECT_EQ(result.final_status, OrderStatus::New);
    EXPECT_TRUE(result.resting);
    EXPECT_TRUE(result.trades.empty());
    EXPECT_EQ(engine->best_bid(), 10000);
}

TEST_F(MatchingEngineTest, LimitOrderFullMatch) {
    // Place a sell order
    engine->submit_order(1, Side::Sell, OrderType::Limit, 10000, 100);
    EXPECT_EQ(engine->best_ask(), 10000);

    // Place a buy order that should fully match
    auto result = engine->submit_order(2, Side::Buy, OrderType::Limit, 10000, 100);

    EXPECT_EQ(result.final_status, OrderStatus::Filled);
    EXPECT_FALSE(result.resting);
    ASSERT_EQ(result.trades.size(), 1);

    // Verify trade
    const auto& trade = result.trades[0];
    EXPECT_EQ(trade.maker_order_id, 1);
    EXPECT_EQ(trade.taker_order_id, 2);
    EXPECT_EQ(trade.price, 10000);
    EXPECT_EQ(trade.quantity, 100);
    EXPECT_EQ(trade.taker_side, Side::Buy);

    // Book should be empty
    EXPECT_EQ(engine->best_bid(), INVALID_PRICE);
    EXPECT_EQ(engine->best_ask(), INVALID_PRICE);
}

TEST_F(MatchingEngineTest, LimitOrderPartialMatch) {
    // Place a sell order for 50 units
    engine->submit_order(1, Side::Sell, OrderType::Limit, 10000, 50);

    // Place a buy order for 100 units
    auto result = engine->submit_order(2, Side::Buy, OrderType::Limit, 10000, 100);

    EXPECT_EQ(result.final_status, OrderStatus::PartiallyFilled);
    EXPECT_TRUE(result.resting);  // Remaining 50 rests in book
    ASSERT_EQ(result.trades.size(), 1);
    EXPECT_EQ(result.trades[0].quantity, 50);

    // Remaining buy should be in book
    EXPECT_EQ(engine->best_bid(), 10000);
    auto order = engine->get_order(2);
    ASSERT_TRUE(order.has_value());
    EXPECT_EQ(order->remaining_quantity(), 50);
}

TEST_F(MatchingEngineTest, PriceTimePriority) {
    // Place multiple sell orders at same price (time priority)
    engine->submit_order(1, Side::Sell, OrderType::Limit, 10000, 50);
    engine->submit_order(2, Side::Sell, OrderType::Limit, 10000, 50);
    engine->submit_order(3, Side::Sell, OrderType::Limit, 10000, 50);

    // Buy order should match in FIFO order
    auto result = engine->submit_order(4, Side::Buy, OrderType::Limit, 10000, 120);

    ASSERT_EQ(result.trades.size(), 3);
    EXPECT_EQ(result.trades[0].maker_order_id, 1);  // First sell matched first
    EXPECT_EQ(result.trades[0].quantity, 50);
    EXPECT_EQ(result.trades[1].maker_order_id, 2);  // Second sell matched second
    EXPECT_EQ(result.trades[1].quantity, 50);
    EXPECT_EQ(result.trades[2].maker_order_id, 3);  // Third sell matched third
    EXPECT_EQ(result.trades[2].quantity, 20);       // Partial fill
}

TEST_F(MatchingEngineTest, PricePriority) {
    // Place sell orders at different prices
    engine->submit_order(1, Side::Sell, OrderType::Limit, 10100, 100);  // Higher price
    engine->submit_order(2, Side::Sell, OrderType::Limit, 10000, 100);  // Lower price (better)

    // Buy order should match best (lowest) ask first
    auto result = engine->submit_order(3, Side::Buy, OrderType::Limit, 10100, 150);

    ASSERT_EQ(result.trades.size(), 2);
    EXPECT_EQ(result.trades[0].maker_order_id, 2);  // Lower price matched first
    EXPECT_EQ(result.trades[0].price, 10000);
    EXPECT_EQ(result.trades[1].maker_order_id, 1);  // Higher price matched second
    EXPECT_EQ(result.trades[1].price, 10100);
}

TEST_F(MatchingEngineTest, MarketOrderFullFill) {
    // Place sell orders
    engine->submit_order(1, Side::Sell, OrderType::Limit, 10000, 50);
    engine->submit_order(2, Side::Sell, OrderType::Limit, 10100, 50);

    // Market buy should take all available liquidity up to quantity
    auto result = engine->submit_order(3, Side::Buy, OrderType::Market, 0, 100);

    EXPECT_EQ(result.final_status, OrderStatus::Filled);
    EXPECT_FALSE(result.resting);  // Market orders don't rest
    ASSERT_EQ(result.trades.size(), 2);
}

TEST_F(MatchingEngineTest, MarketOrderNoLiquidity) {
    // No orders in book
    auto result = engine->submit_order(1, Side::Buy, OrderType::Market, 0, 100);

    EXPECT_EQ(result.final_status, OrderStatus::Cancelled);  // Market order cancelled due to no liquidity
    EXPECT_FALSE(result.resting);
    EXPECT_TRUE(result.trades.empty());
}

TEST_F(MatchingEngineTest, MarketOrderPartialFillNoResting) {
    // Place small sell order
    engine->submit_order(1, Side::Sell, OrderType::Limit, 10000, 30);

    // Large market buy - should fill 30 but not rest
    auto result = engine->submit_order(2, Side::Buy, OrderType::Market, 0, 100);

    EXPECT_EQ(result.final_status, OrderStatus::Cancelled);  // Unfilled portion cancelled
    EXPECT_FALSE(result.resting);  // Market orders never rest
    ASSERT_EQ(result.trades.size(), 1);
    EXPECT_EQ(result.trades[0].quantity, 30);
}

TEST_F(MatchingEngineTest, CancelOrder) {
    engine->submit_order(1, Side::Buy, OrderType::Limit, 10000, 100);
    EXPECT_TRUE(engine->has_order(1));

    EXPECT_TRUE(engine->cancel_order(1));
    EXPECT_FALSE(engine->has_order(1));
    EXPECT_EQ(engine->best_bid(), INVALID_PRICE);
}

TEST_F(MatchingEngineTest, CancelNonexistentOrder) {
    EXPECT_FALSE(engine->cancel_order(999));
}

TEST_F(MatchingEngineTest, RejectInvalidQuantity) {
    auto result = engine->submit_order(1, Side::Buy, OrderType::Limit, 10000, 0);
    EXPECT_EQ(result.final_status, OrderStatus::Rejected);

    result = engine->submit_order(2, Side::Buy, OrderType::Limit, 10000, -100);
    EXPECT_EQ(result.final_status, OrderStatus::Rejected);
}

TEST_F(MatchingEngineTest, RejectInvalidPrice) {
    auto result = engine->submit_order(1, Side::Buy, OrderType::Limit, 0, 100);
    EXPECT_EQ(result.final_status, OrderStatus::Rejected);

    result = engine->submit_order(2, Side::Buy, OrderType::Limit, -10000, 100);
    EXPECT_EQ(result.final_status, OrderStatus::Rejected);
}

TEST_F(MatchingEngineTest, TradeCallback) {
    engine->submit_order(1, Side::Sell, OrderType::Limit, 10000, 100);
    engine->submit_order(2, Side::Buy, OrderType::Limit, 10000, 100);

    ASSERT_EQ(trades.size(), 1);
    EXPECT_EQ(trades[0].price, 10000);
    EXPECT_EQ(trades[0].quantity, 100);
}

TEST_F(MatchingEngineTest, EngineStatistics) {
    engine->submit_order(1, Side::Sell, OrderType::Limit, 10000, 100);
    engine->submit_order(2, Side::Buy, OrderType::Limit, 10000, 50);
    engine->submit_order(3, Side::Buy, OrderType::Limit, 10000, 50);

    EXPECT_EQ(engine->total_orders_processed(), 3);
    EXPECT_EQ(engine->total_trades_executed(), 2);
    EXPECT_EQ(engine->total_volume_traded(), 100);
}

TEST_F(MatchingEngineTest, Reset) {
    engine->submit_order(1, Side::Sell, OrderType::Limit, 10000, 100);
    engine->submit_order(2, Side::Buy, OrderType::Limit, 9900, 100);

    engine->reset();

    EXPECT_EQ(engine->order_count(), 0);
    EXPECT_EQ(engine->total_orders_processed(), 0);
    EXPECT_EQ(engine->total_trades_executed(), 0);
    EXPECT_EQ(engine->best_bid(), INVALID_PRICE);
    EXPECT_EQ(engine->best_ask(), INVALID_PRICE);
}

// ============================================================================
// Edge Cases
// ============================================================================

TEST_F(MatchingEngineTest, LargePriceGap) {
    engine->submit_order(1, Side::Buy, OrderType::Limit, 1000, 100);
    engine->submit_order(2, Side::Sell, OrderType::Limit, 100000, 100);

    // Orders shouldn't match due to large price gap
    EXPECT_EQ(engine->order_count(), 2);
    EXPECT_TRUE(trades.empty());
}

TEST_F(MatchingEngineTest, BuyAboveBestAsk) {
    // Sell at 100
    engine->submit_order(1, Side::Sell, OrderType::Limit, 10000, 100);

    // Buy at 105 (above ask) - should still execute at maker's price (100)
    auto result = engine->submit_order(2, Side::Buy, OrderType::Limit, 10500, 100);

    EXPECT_EQ(result.final_status, OrderStatus::Filled);
    ASSERT_EQ(result.trades.size(), 1);
    EXPECT_EQ(result.trades[0].price, 10000);  // Trade at maker's price
}

TEST_F(MatchingEngineTest, SellBelowBestBid) {
    // Buy at 100
    engine->submit_order(1, Side::Buy, OrderType::Limit, 10000, 100);

    // Sell at 95 (below bid) - should still execute at maker's price (100)
    auto result = engine->submit_order(2, Side::Sell, OrderType::Limit, 9500, 100);

    EXPECT_EQ(result.final_status, OrderStatus::Filled);
    ASSERT_EQ(result.trades.size(), 1);
    EXPECT_EQ(result.trades[0].price, 10000);  // Trade at maker's price
}

TEST_F(MatchingEngineTest, MultiplePriceLevelSweep) {
    // Set up a ladder of sells
    engine->submit_order(1, Side::Sell, OrderType::Limit, 10000, 10);
    engine->submit_order(2, Side::Sell, OrderType::Limit, 10100, 10);
    engine->submit_order(3, Side::Sell, OrderType::Limit, 10200, 10);
    engine->submit_order(4, Side::Sell, OrderType::Limit, 10300, 10);
    engine->submit_order(5, Side::Sell, OrderType::Limit, 10400, 10);

    // Large market buy sweeps through multiple levels
    auto result = engine->submit_order(6, Side::Buy, OrderType::Market, 0, 45);

    EXPECT_EQ(result.final_status, OrderStatus::Filled);
    ASSERT_EQ(result.trades.size(), 5);

    // Verify prices are ascending (best asks matched first)
    EXPECT_EQ(result.trades[0].price, 10000);
    EXPECT_EQ(result.trades[1].price, 10100);
    EXPECT_EQ(result.trades[2].price, 10200);
    EXPECT_EQ(result.trades[3].price, 10300);
    EXPECT_EQ(result.trades[4].price, 10400);

    // Last trade should be partial
    EXPECT_EQ(result.trades[4].quantity, 5);
}

// ============================================================================
// Utility Tests
// ============================================================================

TEST(TypesTest, PriceConversion) {
    EXPECT_EQ(price_from_double(100.50), 10050);
    EXPECT_EQ(price_from_double(99.99), 9999);
    EXPECT_DOUBLE_EQ(price_to_double(10050), 100.50);
    EXPECT_DOUBLE_EQ(price_to_double(9999), 99.99);
}

TEST(TypesTest, SideConversion) {
    EXPECT_EQ(side_from_string("buy"), Side::Buy);
    EXPECT_EQ(side_from_string("Buy"), Side::Buy);
    EXPECT_EQ(side_from_string("sell"), Side::Sell);
    EXPECT_STREQ(side_to_string(Side::Buy), "buy");
    EXPECT_STREQ(side_to_string(Side::Sell), "sell");
}

TEST(OrderTest, OrderFilling) {
    Order order(1, Side::Buy, OrderType::Limit, 10000, 100);

    EXPECT_EQ(order.remaining_quantity(), 100);
    EXPECT_FALSE(order.is_filled());
    EXPECT_EQ(order.status, OrderStatus::New);

    order.fill(30);
    EXPECT_EQ(order.remaining_quantity(), 70);
    EXPECT_EQ(order.status, OrderStatus::PartiallyFilled);

    order.fill(70);
    EXPECT_EQ(order.remaining_quantity(), 0);
    EXPECT_TRUE(order.is_filled());
    EXPECT_EQ(order.status, OrderStatus::Filled);
}

TEST(OrderTest, OrderCancellation) {
    Order order(1, Side::Buy, OrderType::Limit, 10000, 100);

    EXPECT_TRUE(order.is_active());
    order.cancel();
    EXPECT_FALSE(order.is_active());
    EXPECT_EQ(order.status, OrderStatus::Cancelled);
}

// ============================================================================
// Main
// ============================================================================

int main(int argc, char **argv) {
    ::testing::InitGoogleTest(&argc, argv);
    return RUN_ALL_TESTS();
}

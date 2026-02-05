#include <pybind11/pybind11.h>
#include <pybind11/stl.h>
#include <pybind11/functional.h>

#include "types.hpp"
#include "order.hpp"
#include "order_book.hpp"
#include "matching_engine.hpp"

namespace py = pybind11;
using namespace trading;

// ============================================================================
// Helper functions to convert C++ types to Python dicts for JSON serialization
// ============================================================================

py::dict order_to_dict(const Order& order) {
    py::dict d;
    d["id"] = order.id;
    d["side"] = side_to_string(order.side);
    d["type"] = order_type_to_string(order.type);
    d["price"] = order.price;
    d["quantity"] = order.quantity;
    d["filled_quantity"] = order.filled_quantity;
    d["remaining_quantity"] = order.remaining_quantity();
    d["status"] = order_status_to_string(order.status);
    d["timestamp"] = order.timestamp;
    return d;
}

py::dict trade_to_dict(const Trade& trade) {
    py::dict d;
    d["maker_order_id"] = trade.maker_order_id;
    d["taker_order_id"] = trade.taker_order_id;
    d["price"] = trade.price;
    d["quantity"] = trade.quantity;
    d["taker_side"] = side_to_string(trade.taker_side);
    d["timestamp"] = trade.timestamp;
    return d;
}

py::dict order_update_to_dict(const OrderUpdate& update) {
    py::dict d;
    d["order_id"] = update.order_id;
    d["status"] = order_status_to_string(update.status);
    d["filled_quantity"] = update.filled_quantity;
    d["remaining_quantity"] = update.remaining_quantity;
    d["timestamp"] = update.timestamp;
    return d;
}

py::dict price_level_to_dict(const PriceLevel& level) {
    py::dict d;
    d["price"] = level.price;
    d["quantity"] = level.quantity;
    return d;
}

py::list price_levels_to_list(const std::vector<PriceLevel>& levels) {
    py::list result;
    for (const auto& level : levels) {
        // Return as [price, quantity] tuple for efficiency
        result.append(py::make_tuple(level.price, level.quantity));
    }
    return result;
}

py::dict book_snapshot_to_dict(const BookSnapshot& snapshot) {
    py::dict d;
    d["bids"] = price_levels_to_list(snapshot.bids);
    d["asks"] = price_levels_to_list(snapshot.asks);
    d["best_bid"] = snapshot.best_bid;
    d["best_ask"] = snapshot.best_ask;
    d["timestamp"] = snapshot.timestamp;
    return d;
}

py::dict match_result_to_dict(const MatchResult& result) {
    py::dict d;
    d["order_id"] = result.order_id;
    d["status"] = order_status_to_string(result.final_status);
    d["resting"] = result.resting;

    py::list trades_list;
    for (const auto& trade : result.trades) {
        trades_list.append(trade_to_dict(trade));
    }
    d["trades"] = trades_list;

    py::list updates_list;
    for (const auto& update : result.updates) {
        updates_list.append(order_update_to_dict(update));
    }
    d["updates"] = updates_list;

    return d;
}

// ============================================================================
// Python Module Definition
// ============================================================================

PYBIND11_MODULE(trading_engine, m) {
    m.doc() = "High-performance limit order book and matching engine";

    // ========================================================================
    // Enums
    // ========================================================================

    py::enum_<Side>(m, "Side")
        .value("Buy", Side::Buy)
        .value("Sell", Side::Sell)
        .export_values();

    py::enum_<OrderType>(m, "OrderType")
        .value("Limit", OrderType::Limit)
        .value("Market", OrderType::Market)
        .export_values();

    py::enum_<OrderStatus>(m, "OrderStatus")
        .value("New", OrderStatus::New)
        .value("PartiallyFilled", OrderStatus::PartiallyFilled)
        .value("Filled", OrderStatus::Filled)
        .value("Cancelled", OrderStatus::Cancelled)
        .value("Rejected", OrderStatus::Rejected)
        .export_values();

    // ========================================================================
    // Structs
    // ========================================================================

    py::class_<PriceLevel>(m, "PriceLevel")
        .def(py::init<>())
        .def(py::init<Price, Quantity>())
        .def_readwrite("price", &PriceLevel::price)
        .def_readwrite("quantity", &PriceLevel::quantity)
        .def("to_dict", [](const PriceLevel& self) { return price_level_to_dict(self); });

    py::class_<Order>(m, "Order")
        .def(py::init<>())
        .def(py::init<OrderId, Side, OrderType, Price, Quantity>())
        .def_readonly("id", &Order::id)
        .def_readonly("price", &Order::price)
        .def_readonly("quantity", &Order::quantity)
        .def_readonly("filled_quantity", &Order::filled_quantity)
        .def_readonly("timestamp", &Order::timestamp)
        .def_readonly("side", &Order::side)
        .def_readonly("type", &Order::type)
        .def_readonly("status", &Order::status)
        .def("remaining_quantity", &Order::remaining_quantity)
        .def("is_filled", &Order::is_filled)
        .def("is_active", &Order::is_active)
        .def("to_dict", [](const Order& self) { return order_to_dict(self); });

    py::class_<Trade>(m, "Trade")
        .def(py::init<>())
        .def_readonly("maker_order_id", &Trade::maker_order_id)
        .def_readonly("taker_order_id", &Trade::taker_order_id)
        .def_readonly("price", &Trade::price)
        .def_readonly("quantity", &Trade::quantity)
        .def_readonly("taker_side", &Trade::taker_side)
        .def_readonly("timestamp", &Trade::timestamp)
        .def("to_dict", [](const Trade& self) { return trade_to_dict(self); });

    py::class_<OrderUpdate>(m, "OrderUpdate")
        .def(py::init<>())
        .def_readonly("order_id", &OrderUpdate::order_id)
        .def_readonly("status", &OrderUpdate::status)
        .def_readonly("filled_quantity", &OrderUpdate::filled_quantity)
        .def_readonly("remaining_quantity", &OrderUpdate::remaining_quantity)
        .def_readonly("timestamp", &OrderUpdate::timestamp)
        .def("to_dict", [](const OrderUpdate& self) { return order_update_to_dict(self); });

    py::class_<BookSnapshot>(m, "BookSnapshot")
        .def(py::init<>())
        .def_readonly("bids", &BookSnapshot::bids)
        .def_readonly("asks", &BookSnapshot::asks)
        .def_readonly("best_bid", &BookSnapshot::best_bid)
        .def_readonly("best_ask", &BookSnapshot::best_ask)
        .def_readonly("timestamp", &BookSnapshot::timestamp)
        .def("to_dict", [](const BookSnapshot& self) { return book_snapshot_to_dict(self); });

    py::class_<MatchResult>(m, "MatchResult")
        .def(py::init<>())
        .def_readonly("order_id", &MatchResult::order_id)
        .def_readonly("final_status", &MatchResult::final_status)
        .def_readonly("resting", &MatchResult::resting)
        .def_readonly("trades", &MatchResult::trades)
        .def_readonly("updates", &MatchResult::updates)
        .def("to_dict", [](const MatchResult& self) { return match_result_to_dict(self); });

    // ========================================================================
    // Matching Engine
    // ========================================================================

    py::class_<MatchingEngine>(m, "MatchingEngine")
        .def(py::init<size_t>(), py::arg("pool_size") = OrderBook::DEFAULT_POOL_SIZE)

        // Order submission
        .def("submit_order",
            py::overload_cast<Side, OrderType, Price, Quantity>(&MatchingEngine::submit_order),
            py::arg("side"), py::arg("type"), py::arg("price"), py::arg("quantity"),
            "Submit a new order (auto-generates order ID)")

        .def("submit_order_with_id",
            py::overload_cast<OrderId, Side, OrderType, Price, Quantity>(&MatchingEngine::submit_order),
            py::arg("id"), py::arg("side"), py::arg("type"), py::arg("price"), py::arg("quantity"),
            "Submit a new order with specific ID")

        .def("cancel_order", &MatchingEngine::cancel_order,
            py::arg("order_id"),
            "Cancel an existing order")

        // Order queries
        .def("get_order", [](const MatchingEngine& self, OrderId id) -> py::object {
            auto order = self.get_order(id);
            if (order) {
                return py::cast(*order);
            }
            return py::none();
        }, py::arg("order_id"), "Get order by ID")

        .def("has_order", &MatchingEngine::has_order,
            py::arg("order_id"),
            "Check if order exists")

        // Book queries
        .def("best_bid", &MatchingEngine::best_bid, "Get best bid price")
        .def("best_ask", &MatchingEngine::best_ask, "Get best ask price")
        .def("spread", &MatchingEngine::spread, "Get bid-ask spread")
        .def("mid_price", &MatchingEngine::mid_price, "Get mid price")

        .def("get_snapshot", &MatchingEngine::get_snapshot,
            py::arg("depth") = 10,
            "Get order book snapshot")

        .def("get_snapshot_dict", [](const MatchingEngine& self, size_t depth) {
            return book_snapshot_to_dict(self.get_snapshot(depth));
        }, py::arg("depth") = 10, "Get order book snapshot as dict")

        .def("get_bids", &MatchingEngine::get_bids,
            py::arg("max_levels") = 0,
            "Get bid price levels")

        .def("get_asks", &MatchingEngine::get_asks,
            py::arg("max_levels") = 0,
            "Get ask price levels")

        // Statistics
        .def("bid_levels", &MatchingEngine::bid_levels)
        .def("ask_levels", &MatchingEngine::ask_levels)
        .def("order_count", &MatchingEngine::order_count)
        .def("total_bid_quantity", &MatchingEngine::total_bid_quantity)
        .def("total_ask_quantity", &MatchingEngine::total_ask_quantity)
        .def("total_orders_processed", &MatchingEngine::total_orders_processed)
        .def("total_trades_executed", &MatchingEngine::total_trades_executed)
        .def("total_volume_traded", &MatchingEngine::total_volume_traded)

        // Callbacks
        .def("set_trade_callback", &MatchingEngine::set_trade_callback,
            py::arg("callback"),
            "Set callback for trade events")

        .def("set_order_update_callback", &MatchingEngine::set_order_update_callback,
            py::arg("callback"),
            "Set callback for order update events")

        .def("set_book_update_callback", &MatchingEngine::set_book_update_callback,
            py::arg("callback"),
            "Set callback for book update events")

        // Control
        .def("reset", &MatchingEngine::reset, "Reset engine state");

    // ========================================================================
    // Utility Functions
    // ========================================================================

    m.def("price_from_double", &price_from_double,
        py::arg("price"),
        "Convert double price to fixed-point representation");

    m.def("price_to_double", &price_to_double,
        py::arg("price"),
        "Convert fixed-point price to double");

    m.def("side_from_string", &side_from_string,
        py::arg("side"),
        "Convert string to Side enum");

    m.def("order_type_from_string", &order_type_from_string,
        py::arg("order_type"),
        "Convert string to OrderType enum");

    m.def("generate_order_id", &generate_order_id,
        "Generate a unique order ID");

    // ========================================================================
    // Constants
    // ========================================================================

    m.attr("PRICE_PRECISION") = PRICE_PRECISION;
    m.attr("PRICE_MULTIPLIER") = PRICE_MULTIPLIER;
    m.attr("INVALID_PRICE") = INVALID_PRICE;
    m.attr("DEFAULT_POOL_SIZE") = OrderBook::DEFAULT_POOL_SIZE;

    // Version info
    m.attr("__version__") = "1.0.0";
}

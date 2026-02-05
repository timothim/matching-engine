"""
Mock Trading Engine for development/demo purposes.
Provides the same interface as the C++ engine but implemented in pure Python.
"""

import time
import random
from dataclasses import dataclass, field
from enum import IntEnum
from collections import defaultdict
from typing import Optional
import heapq


class Side(IntEnum):
    Buy = 0
    Sell = 1


class OrderType(IntEnum):
    Limit = 0
    Market = 1


class OrderStatus(IntEnum):
    New = 0
    PartiallyFilled = 1
    Filled = 2
    Cancelled = 3
    Rejected = 4


@dataclass
class Order:
    id: int
    side: Side
    type: OrderType
    price: int
    quantity: int
    filled_quantity: int = 0
    timestamp: int = field(default_factory=lambda: int(time.time() * 1e9))
    status: OrderStatus = OrderStatus.New

    def remaining_quantity(self) -> int:
        return self.quantity - self.filled_quantity

    def is_filled(self) -> bool:
        return self.filled_quantity >= self.quantity

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "side": "buy" if self.side == Side.Buy else "sell",
            "type": "limit" if self.type == OrderType.Limit else "market",
            "price": self.price,
            "quantity": self.quantity,
            "filled_quantity": self.filled_quantity,
            "remaining_quantity": self.remaining_quantity(),
            "status": ["new", "partially_filled", "filled", "cancelled", "rejected"][self.status],
            "timestamp": self.timestamp,
        }


@dataclass
class Trade:
    maker_order_id: int
    taker_order_id: int
    price: int
    quantity: int
    taker_side: Side
    timestamp: int = field(default_factory=lambda: int(time.time() * 1e9))

    def to_dict(self) -> dict:
        return {
            "maker_order_id": self.maker_order_id,
            "taker_order_id": self.taker_order_id,
            "price": self.price,
            "quantity": self.quantity,
            "taker_side": "buy" if self.taker_side == Side.Buy else "sell",
            "timestamp": self.timestamp,
        }


@dataclass
class MatchResult:
    order_id: int
    final_status: OrderStatus
    resting: bool
    trades: list
    updates: list

    def to_dict(self) -> dict:
        return {
            "order_id": self.order_id,
            "status": ["new", "partially_filled", "filled", "cancelled", "rejected"][self.final_status],
            "resting": self.resting,
            "trades": [t.to_dict() for t in self.trades],
            "updates": self.updates,
        }


class MatchingEngine:
    INVALID_PRICE = -1

    def __init__(self, pool_size: int = 100000):
        self.bids: dict[int, list[Order]] = defaultdict(list)  # price -> orders (FIFO)
        self.asks: dict[int, list[Order]] = defaultdict(list)
        self.orders: dict[int, Order] = {}
        self.next_order_id = 1
        self.total_orders = 0
        self.total_trades = 0
        self.total_volume = 0

        self._trade_callback = None
        self._order_update_callback = None
        self._book_update_callback = None

    def set_trade_callback(self, callback):
        self._trade_callback = callback

    def set_order_update_callback(self, callback):
        self._order_update_callback = callback

    def set_book_update_callback(self, callback):
        self._book_update_callback = callback

    def submit_order(self, side: Side, order_type: OrderType, price: int, quantity: int) -> MatchResult:
        if quantity <= 0:
            return MatchResult(0, OrderStatus.Rejected, False, [], [])
        if order_type == OrderType.Limit and price <= 0:
            return MatchResult(0, OrderStatus.Rejected, False, [], [])

        order_id = self.next_order_id
        self.next_order_id += 1
        self.total_orders += 1

        order = Order(order_id, side, order_type, price, quantity)
        trades = []

        # Match the order
        if side == Side.Buy:
            trades = self._match_buy(order)
        else:
            trades = self._match_sell(order)

        # Determine result
        resting = False
        if order.remaining_quantity() > 0 and order_type == OrderType.Limit:
            self._add_to_book(order)
            resting = True
            order.status = OrderStatus.PartiallyFilled if order.filled_quantity > 0 else OrderStatus.New
        else:
            order.status = OrderStatus.Filled if order.is_filled() else OrderStatus.Cancelled

        # Emit callbacks
        for trade in trades:
            if self._trade_callback:
                self._trade_callback(trade)

        if self._book_update_callback:
            self._book_update_callback(self.get_snapshot())

        return MatchResult(order_id, order.status, resting, trades, [])

    def _match_buy(self, order: Order) -> list[Trade]:
        trades = []
        while order.remaining_quantity() > 0:
            best_ask = self.best_ask()
            if best_ask == self.INVALID_PRICE:
                break
            if order.type == OrderType.Limit and best_ask > order.price:
                break

            # Match against best ask
            ask_orders = self.asks[best_ask]
            if not ask_orders:
                del self.asks[best_ask]
                continue

            maker = ask_orders[0]
            trade_qty = min(order.remaining_quantity(), maker.remaining_quantity())
            trade_price = maker.price

            order.filled_quantity += trade_qty
            maker.filled_quantity += trade_qty
            self.total_trades += 1
            self.total_volume += trade_qty

            trade = Trade(maker.id, order.id, trade_price, trade_qty, order.side)
            trades.append(trade)

            if maker.is_filled():
                ask_orders.pop(0)
                del self.orders[maker.id]
                if not ask_orders:
                    del self.asks[best_ask]

        return trades

    def _match_sell(self, order: Order) -> list[Trade]:
        trades = []
        while order.remaining_quantity() > 0:
            best_bid = self.best_bid()
            if best_bid == self.INVALID_PRICE:
                break
            if order.type == OrderType.Limit and best_bid < order.price:
                break

            # Match against best bid
            bid_orders = self.bids[best_bid]
            if not bid_orders:
                del self.bids[best_bid]
                continue

            maker = bid_orders[0]
            trade_qty = min(order.remaining_quantity(), maker.remaining_quantity())
            trade_price = maker.price

            order.filled_quantity += trade_qty
            maker.filled_quantity += trade_qty
            self.total_trades += 1
            self.total_volume += trade_qty

            trade = Trade(maker.id, order.id, trade_price, trade_qty, order.side)
            trades.append(trade)

            if maker.is_filled():
                bid_orders.pop(0)
                del self.orders[maker.id]
                if not bid_orders:
                    del self.bids[best_bid]

        return trades

    def _add_to_book(self, order: Order):
        self.orders[order.id] = order
        if order.side == Side.Buy:
            self.bids[order.price].append(order)
        else:
            self.asks[order.price].append(order)

    def cancel_order(self, order_id: int) -> bool:
        if order_id not in self.orders:
            return False
        order = self.orders[order_id]
        order.status = OrderStatus.Cancelled

        if order.side == Side.Buy:
            self.bids[order.price] = [o for o in self.bids[order.price] if o.id != order_id]
            if not self.bids[order.price]:
                del self.bids[order.price]
        else:
            self.asks[order.price] = [o for o in self.asks[order.price] if o.id != order_id]
            if not self.asks[order.price]:
                del self.asks[order.price]

        del self.orders[order_id]

        if self._book_update_callback:
            self._book_update_callback(self.get_snapshot())

        return True

    def get_order(self, order_id: int) -> Optional[Order]:
        return self.orders.get(order_id)

    def has_order(self, order_id: int) -> bool:
        return order_id in self.orders

    def best_bid(self) -> int:
        if not self.bids:
            return self.INVALID_PRICE
        return max(self.bids.keys())

    def best_ask(self) -> int:
        if not self.asks:
            return self.INVALID_PRICE
        return min(self.asks.keys())

    def spread(self) -> int:
        bid = self.best_bid()
        ask = self.best_ask()
        if bid == self.INVALID_PRICE or ask == self.INVALID_PRICE:
            return self.INVALID_PRICE
        return ask - bid

    def mid_price(self) -> int:
        bid = self.best_bid()
        ask = self.best_ask()
        if bid == self.INVALID_PRICE or ask == self.INVALID_PRICE:
            return self.INVALID_PRICE
        return (bid + ask) // 2

    def get_snapshot(self, depth: int = 20) -> "BookSnapshot":
        return BookSnapshot(self, depth)

    def get_snapshot_dict(self, depth: int = 20) -> dict:
        return self.get_snapshot(depth).to_dict()

    def bid_levels(self) -> int:
        return len(self.bids)

    def ask_levels(self) -> int:
        return len(self.asks)

    def order_count(self) -> int:
        return len(self.orders)

    def total_bid_quantity(self) -> int:
        return sum(sum(o.remaining_quantity() for o in orders) for orders in self.bids.values())

    def total_ask_quantity(self) -> int:
        return sum(sum(o.remaining_quantity() for o in orders) for orders in self.asks.values())

    def total_orders_processed(self) -> int:
        return self.total_orders

    def total_trades_executed(self) -> int:
        return self.total_trades

    def total_volume_traded(self) -> int:
        return self.total_volume

    def reset(self):
        self.bids.clear()
        self.asks.clear()
        self.orders.clear()
        self.next_order_id = 1
        self.total_orders = 0
        self.total_trades = 0
        self.total_volume = 0


class BookSnapshot:
    def __init__(self, engine: MatchingEngine, depth: int = 20):
        # Get bids sorted by price descending
        bid_prices = sorted(engine.bids.keys(), reverse=True)[:depth]
        self.bids = [
            (price, sum(o.remaining_quantity() for o in engine.bids[price]))
            for price in bid_prices
        ]

        # Get asks sorted by price ascending
        ask_prices = sorted(engine.asks.keys())[:depth]
        self.asks = [
            (price, sum(o.remaining_quantity() for o in engine.asks[price]))
            for price in ask_prices
        ]

        self.best_bid = engine.best_bid()
        self.best_ask = engine.best_ask()
        self.timestamp = int(time.time() * 1e9)

    def to_dict(self) -> dict:
        return {
            "bids": [[p, q] for p, q in self.bids],
            "asks": [[p, q] for p, q in self.asks],
            "best_bid": self.best_bid,
            "best_ask": self.best_ask,
            "timestamp": self.timestamp,
        }


# Utility functions to match C++ interface
def price_from_double(price: float) -> int:
    return int(price * 100 + 0.5)


def price_to_double(price: int) -> float:
    return price / 100.0


def side_from_string(s: str) -> Side:
    return Side.Buy if s.lower() == "buy" else Side.Sell


def order_type_from_string(s: str) -> OrderType:
    return OrderType.Limit if s.lower() == "limit" else OrderType.Market

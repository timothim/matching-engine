#!/usr/bin/env python3
"""
Benchmark suite for the trading engine.

Measures:
- Average latency per order
- P50, P95, P99 latency
- Throughput (orders/second)
- Memory usage

Target: <10 microseconds per order execution
"""

import sys
import time
import random
import statistics
from pathlib import Path
from dataclasses import dataclass
from typing import Callable

# Add the build directory to Python path
BUILD_DIR = Path(__file__).parent.parent / "cpp_core" / "build"
if BUILD_DIR.exists():
    sys.path.insert(0, str(BUILD_DIR))

try:
    import trading_engine as engine
except ImportError:
    print("Error: trading_engine module not found.")
    print("Please build the C++ engine first:")
    print("  cd cpp_core && mkdir -p build && cd build && cmake .. && make")
    sys.exit(1)


# ============================================================================
# Benchmark Configuration
# ============================================================================

@dataclass
class BenchmarkConfig:
    """Configuration for a benchmark run."""
    name: str
    num_orders: int
    buy_ratio: float = 0.5  # Ratio of buy vs sell orders
    limit_ratio: float = 0.9  # Ratio of limit vs market orders
    price_range: tuple[int, int] = (9000, 11000)  # Price range (fixed-point)
    quantity_range: tuple[int, int] = (1, 100)
    warmup_orders: int = 1000


# ============================================================================
# Benchmark Results
# ============================================================================

@dataclass
class BenchmarkResults:
    """Results from a benchmark run."""
    name: str
    num_orders: int
    total_time_ms: float
    latencies_us: list[float]

    @property
    def avg_latency_us(self) -> float:
        return statistics.mean(self.latencies_us)

    @property
    def p50_latency_us(self) -> float:
        return statistics.median(self.latencies_us)

    @property
    def p95_latency_us(self) -> float:
        return statistics.quantiles(self.latencies_us, n=20)[18]

    @property
    def p99_latency_us(self) -> float:
        return statistics.quantiles(self.latencies_us, n=100)[98]

    @property
    def throughput(self) -> float:
        """Orders per second."""
        return self.num_orders / (self.total_time_ms / 1000)

    def print_summary(self):
        print(f"\n{'='*60}")
        print(f"Benchmark: {self.name}")
        print(f"{'='*60}")
        print(f"Orders processed:    {self.num_orders:,}")
        print(f"Total time:          {self.total_time_ms:.2f} ms")
        print(f"Throughput:          {self.throughput:,.0f} orders/sec")
        print()
        print("Latency Statistics (microseconds):")
        print(f"  Average:           {self.avg_latency_us:.2f} μs")
        print(f"  P50 (median):      {self.p50_latency_us:.2f} μs")
        print(f"  P95:               {self.p95_latency_us:.2f} μs")
        print(f"  P99:               {self.p99_latency_us:.2f} μs")
        print(f"  Min:               {min(self.latencies_us):.2f} μs")
        print(f"  Max:               {max(self.latencies_us):.2f} μs")
        print()

        # Check against target
        if self.avg_latency_us < 10:
            print("✓ PASS: Average latency < 10 μs target")
        else:
            print("✗ FAIL: Average latency >= 10 μs target")


# ============================================================================
# Order Generator
# ============================================================================

class OrderGenerator:
    """Generates random orders for benchmarking."""

    def __init__(self, config: BenchmarkConfig):
        self.config = config

    def generate(self) -> tuple[engine.Side, engine.OrderType, int, int]:
        """Generate a random order."""
        # Side
        side = (
            engine.Side.Buy
            if random.random() < self.config.buy_ratio
            else engine.Side.Sell
        )

        # Type
        order_type = (
            engine.OrderType.Limit
            if random.random() < self.config.limit_ratio
            else engine.OrderType.Market
        )

        # Price (0 for market orders)
        price = (
            random.randint(*self.config.price_range)
            if order_type == engine.OrderType.Limit
            else 0
        )

        # Quantity
        quantity = random.randint(*self.config.quantity_range)

        return side, order_type, price, quantity


# ============================================================================
# Benchmark Runner
# ============================================================================

def run_benchmark(config: BenchmarkConfig) -> BenchmarkResults:
    """Run a single benchmark with the given configuration."""
    print(f"Running benchmark: {config.name}")
    print(f"  Orders: {config.num_orders:,}")
    print(f"  Warmup: {config.warmup_orders:,}")

    # Create engine
    me = engine.MatchingEngine(200000)
    generator = OrderGenerator(config)

    # Warmup phase (not measured)
    print("  Warming up...")
    for _ in range(config.warmup_orders):
        side, order_type, price, quantity = generator.generate()
        me.submit_order(side, order_type, price, quantity)

    # Reset for actual benchmark
    me.reset()

    # Benchmark phase
    print("  Running benchmark...")
    latencies = []

    start_total = time.perf_counter()

    for i in range(config.num_orders):
        side, order_type, price, quantity = generator.generate()

        start = time.perf_counter()
        me.submit_order(side, order_type, price, quantity)
        end = time.perf_counter()

        latency_us = (end - start) * 1_000_000
        latencies.append(latency_us)

        # Progress indicator
        if (i + 1) % 100000 == 0:
            print(f"    Processed {i + 1:,} orders...")

    end_total = time.perf_counter()
    total_time_ms = (end_total - start_total) * 1000

    # Collect results
    results = BenchmarkResults(
        name=config.name,
        num_orders=config.num_orders,
        total_time_ms=total_time_ms,
        latencies_us=latencies,
    )

    # Print engine stats
    print(f"  Engine stats:")
    print(f"    Total orders processed: {me.total_orders_processed():,}")
    print(f"    Total trades executed:  {me.total_trades_executed():,}")
    print(f"    Orders in book:         {me.order_count():,}")

    return results


# ============================================================================
# Benchmark Suite
# ============================================================================

def run_full_suite():
    """Run the full benchmark suite."""
    print("="*60)
    print("Trading Engine Benchmark Suite")
    print("="*60)
    print()

    benchmarks = [
        # Standard benchmark: 1M orders
        BenchmarkConfig(
            name="Standard (1M orders, mixed)",
            num_orders=1_000_000,
            buy_ratio=0.5,
            limit_ratio=0.9,
        ),

        # Heavy matching scenario
        BenchmarkConfig(
            name="Heavy Matching (tight spread)",
            num_orders=500_000,
            buy_ratio=0.5,
            limit_ratio=1.0,
            price_range=(10000, 10010),  # Very tight spread
        ),

        # Market order heavy
        BenchmarkConfig(
            name="Market Order Heavy (50% market)",
            num_orders=500_000,
            buy_ratio=0.5,
            limit_ratio=0.5,
        ),

        # One-sided book (all buys)
        BenchmarkConfig(
            name="One-sided (all buys)",
            num_orders=500_000,
            buy_ratio=1.0,
            limit_ratio=1.0,
        ),

        # Small orders, high volume
        BenchmarkConfig(
            name="Small Orders (qty 1-10)",
            num_orders=1_000_000,
            quantity_range=(1, 10),
        ),
    ]

    results = []
    for config in benchmarks:
        result = run_benchmark(config)
        result.print_summary()
        results.append(result)

    # Final summary
    print("\n" + "="*60)
    print("BENCHMARK SUMMARY")
    print("="*60)
    print(f"{'Benchmark':<35} {'Avg (μs)':<10} {'P99 (μs)':<10} {'Pass?':<6}")
    print("-"*60)

    all_passed = True
    for r in results:
        passed = r.avg_latency_us < 10
        all_passed = all_passed and passed
        status = "✓" if passed else "✗"
        print(f"{r.name:<35} {r.avg_latency_us:<10.2f} {r.p99_latency_us:<10.2f} {status:<6}")

    print("-"*60)
    if all_passed:
        print("All benchmarks PASSED (avg latency < 10 μs)")
    else:
        print("Some benchmarks FAILED")

    return all_passed


# ============================================================================
# Quick Benchmark
# ============================================================================

def quick_benchmark():
    """Run a quick benchmark for testing."""
    config = BenchmarkConfig(
        name="Quick Test (100K orders)",
        num_orders=100_000,
        warmup_orders=1000,
    )
    result = run_benchmark(config)
    result.print_summary()
    return result.avg_latency_us < 10


# ============================================================================
# Main
# ============================================================================

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Trading Engine Benchmark")
    parser.add_argument(
        "--quick",
        action="store_true",
        help="Run quick benchmark (100K orders)"
    )
    parser.add_argument(
        "--orders",
        type=int,
        default=1_000_000,
        help="Number of orders for custom benchmark"
    )

    args = parser.parse_args()

    if args.quick:
        success = quick_benchmark()
    else:
        success = run_full_suite()

    sys.exit(0 if success else 1)

"""WebSocket connection manager for real-time market data broadcast."""

import asyncio
import json
from typing import Any
from fastapi import WebSocket
from collections.abc import Callable


class ConnectionManager:
    """
    Manages WebSocket connections for real-time market data streaming.

    Features:
    - Maintains a set of active connections
    - Broadcasts messages to all connected clients
    - Handles connection/disconnection lifecycle
    - Provides async message queue for thread-safe broadcasting
    """

    def __init__(self):
        self.active_connections: set[WebSocket] = set()
        self._message_queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
        self._broadcast_task: asyncio.Task | None = None

    async def connect(self, websocket: WebSocket) -> None:
        """Accept a new WebSocket connection."""
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        """Remove a WebSocket connection."""
        self.active_connections.discard(websocket)

    async def send_personal(self, websocket: WebSocket, message: dict[str, Any]) -> None:
        """Send a message to a specific client."""
        try:
            await websocket.send_json(message)
        except Exception:
            # Client disconnected, remove from active connections
            self.disconnect(websocket)

    async def broadcast(self, message: dict[str, Any]) -> None:
        """Broadcast a message to all connected clients."""
        if not self.active_connections:
            return

        # Send to all connections concurrently
        disconnected = set()
        tasks = []

        for connection in self.active_connections:
            tasks.append(self._send_to_connection(connection, message, disconnected))

        await asyncio.gather(*tasks, return_exceptions=True)

        # Remove disconnected clients
        self.active_connections -= disconnected

    async def _send_to_connection(
        self,
        websocket: WebSocket,
        message: dict[str, Any],
        disconnected: set[WebSocket]
    ) -> None:
        """Send message to a single connection, tracking failures."""
        try:
            await websocket.send_json(message)
        except Exception:
            disconnected.add(websocket)

    def queue_broadcast(self, message: dict[str, Any]) -> None:
        """
        Queue a message for broadcast (thread-safe).

        This method can be called from synchronous code (e.g., C++ callbacks).
        """
        try:
            self._message_queue.put_nowait(message)
        except asyncio.QueueFull:
            # Drop oldest message if queue is full
            try:
                self._message_queue.get_nowait()
                self._message_queue.put_nowait(message)
            except asyncio.QueueEmpty:
                pass

    async def start_broadcast_loop(self) -> None:
        """Start the background broadcast loop."""
        if self._broadcast_task is None or self._broadcast_task.done():
            self._broadcast_task = asyncio.create_task(self._broadcast_loop())

    async def stop_broadcast_loop(self) -> None:
        """Stop the background broadcast loop."""
        if self._broadcast_task and not self._broadcast_task.done():
            self._broadcast_task.cancel()
            try:
                await self._broadcast_task
            except asyncio.CancelledError:
                pass

    async def _broadcast_loop(self) -> None:
        """Background loop that processes the message queue."""
        while True:
            try:
                message = await self._message_queue.get()
                await self.broadcast(message)
                self._message_queue.task_done()
            except asyncio.CancelledError:
                break
            except Exception as e:
                # Log error but continue
                print(f"Broadcast error: {e}")

    @property
    def connection_count(self) -> int:
        """Number of active connections."""
        return len(self.active_connections)


class ThrottledBroadcaster:
    """
    Throttled message broadcaster for high-frequency updates.

    Aggregates updates and broadcasts at a fixed rate to prevent
    overwhelming clients with too many messages.
    """

    def __init__(
        self,
        manager: ConnectionManager,
        interval_ms: int = 50  # 20 updates/second by default
    ):
        self.manager = manager
        self.interval = interval_ms / 1000.0
        self._pending_updates: dict[str, dict[str, Any]] = {}
        self._lock = asyncio.Lock()
        self._task: asyncio.Task | None = None

    async def queue_update(self, update_type: str, data: dict[str, Any]) -> None:
        """Queue an update of a specific type (deduplicates by type)."""
        async with self._lock:
            self._pending_updates[update_type] = {
                "type": update_type,
                "data": data
            }

    async def start(self) -> None:
        """Start the throttled broadcast loop."""
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._throttle_loop())

    async def stop(self) -> None:
        """Stop the throttled broadcast loop."""
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    async def _throttle_loop(self) -> None:
        """Background loop that sends aggregated updates."""
        while True:
            try:
                await asyncio.sleep(self.interval)

                updates = []
                async with self._lock:
                    if self._pending_updates:
                        updates = list(self._pending_updates.values())
                        self._pending_updates.clear()

                for update in updates:
                    await self.manager.broadcast(update)

            except asyncio.CancelledError:
                break
            except Exception as e:
                print(f"Throttle loop error: {e}")

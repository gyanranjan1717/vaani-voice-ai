import json
import time
from dataclasses import dataclass
from typing import Any

from redis.asyncio import Redis

from app.config import settings


@dataclass
class _LocalSessionEntry:
    history: list[dict[str, str]]
    expires_at: float


class SessionMemoryStore:
    """Stores multi-turn conversation history in Redis with a TTL-enforced in-memory fallback."""

    def __init__(self, ttl_seconds: int | None = None) -> None:
        self._ttl_seconds = ttl_seconds or settings.session_ttl_seconds
        self._local: dict[str, _LocalSessionEntry] = {}
        self._redis: Redis | None = None
        if settings.redis_url:
            self._redis = Redis.from_url(settings.redis_url, decode_responses=True)

    def _prune_expired_local(self, now: float | None = None) -> None:
        current = now if now is not None else time.monotonic()
        expired = [sid for sid, entry in self._local.items() if entry.expires_at <= current]
        for sid in expired:
            del self._local[sid]

    async def get_history(self, session_id: str) -> list[dict[str, str]]:
        if self._redis:
            try:
                raw = await self._redis.get(f"vaani:session:{session_id}")
                return json.loads(raw) if raw else []
            except Exception:
                pass
        self._prune_expired_local()
        entry = self._local.get(session_id)
        return list(entry.history) if entry else []

    async def append_turn(
        self,
        session_id: str,
        user_text: str,
        assistant_text: str,
        ttl_seconds: int | None = None,
    ) -> int:
        ttl = ttl_seconds if ttl_seconds is not None else self._ttl_seconds
        history = await self.get_history(session_id)
        history.extend(
            [
                {"role": "user", "content": user_text},
                {"role": "assistant", "content": assistant_text},
            ]
        )
        # Retain last 12 messages for bounded prompt context
        trimmed = history[-12:]
        if self._redis:
            try:
                await self._redis.setex(f"vaani:session:{session_id}", ttl, json.dumps(trimmed))
                return ttl
            except Exception:
                pass
        self._local[session_id] = _LocalSessionEntry(
            history=trimmed,
            expires_at=time.monotonic() + ttl,
        )
        return ttl

    async def get_ttl(self, session_id: str) -> int:
        """Return remaining TTL in seconds for a session (or default TTL if new)."""
        if self._redis:
            try:
                ttl = await self._redis.ttl(f"vaani:session:{session_id}")
                if ttl >= 0:
                    return int(ttl)
                return self._ttl_seconds
            except Exception:
                pass
        self._prune_expired_local()
        entry = self._local.get(session_id)
        if not entry:
            return self._ttl_seconds
        return max(0, int(entry.expires_at - time.monotonic()))

    async def clear_session(self, session_id: str) -> None:
        """Delete a session's conversation history immediately."""
        if self._redis:
            try:
                await self._redis.delete(f"vaani:session:{session_id}")
            except Exception:
                pass
        self._local.pop(session_id, None)

    async def active_session_count(self) -> int:
        if self._redis:
            try:
                keys = await self._redis.keys("vaani:session:*")
                return len(keys)
            except Exception:
                pass
        self._prune_expired_local()
        return len(self._local)

    async def ping(self) -> dict[str, Any]:
        if self._redis:
            try:
                ok = await self._redis.ping()
                return {
                    "backend": "redis",
                    "connected": bool(ok),
                    "ttl_seconds": self._ttl_seconds,
                }
            except Exception as exc:
                return {
                    "backend": "in-memory-fallback",
                    "error": str(exc),
                    "ttl_seconds": self._ttl_seconds,
                }
        return {
            "backend": "in-memory",
            "connected": True,
            "ttl_seconds": self._ttl_seconds,
        }


session_store = SessionMemoryStore()

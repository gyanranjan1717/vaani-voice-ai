import json
from typing import Any

from redis.asyncio import Redis

from app.config import settings


class SessionMemoryStore:
    """Stores multi-turn conversation history in Redis with an in-memory fallback."""

    def __init__(self) -> None:
        self._local: dict[str, list[dict[str, str]]] = {}
        self._redis: Redis | None = None
        if settings.redis_url:
            self._redis = Redis.from_url(settings.redis_url, decode_responses=True)

    async def get_history(self, session_id: str) -> list[dict[str, str]]:
        if self._redis:
            try:
                raw = await self._redis.get(f"vaani:session:{session_id}")
                return json.loads(raw) if raw else []
            except Exception:
                pass
        return list(self._local.get(session_id, []))

    async def append_turn(self, session_id: str, user_text: str, assistant_text: str) -> None:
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
                await self._redis.setex(f"vaani:session:{session_id}", 3600, json.dumps(trimmed))
                return
            except Exception:
                pass
        self._local[session_id] = trimmed

    async def ping(self) -> dict[str, Any]:
        if self._redis:
            try:
                ok = await self._redis.ping()
                return {"backend": "redis", "connected": bool(ok)}
            except Exception as exc:
                return {"backend": "in-memory-fallback", "error": str(exc)}
        return {"backend": "in-memory", "connected": True}


session_store = SessionMemoryStore()

import time
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.storage.redis_state import SessionMemoryStore
from app.voice.tts import _TTSAudioCache


@pytest.mark.asyncio
async def test_session_store_ttl_expiration(monkeypatch):
    now = 1000.0
    monkeypatch.setattr(time, "monotonic", lambda: now)

    store = SessionMemoryStore(ttl_seconds=60)
    ttl = await store.append_turn("sess-1", "hi", "hello")
    assert ttl == 60
    assert len(await store.get_history("sess-1")) == 2
    assert await store.get_ttl("sess-1") == 60
    assert await store.active_session_count() == 1

    # Advance 30s -> still alive
    now = 1030.0
    assert await store.get_ttl("sess-1") == 30
    assert len(await store.get_history("sess-1")) == 2

    # Advance past 60s -> expired & pruned
    now = 1061.0
    assert await store.get_history("sess-1") == []
    assert await store.active_session_count() == 0


@pytest.mark.asyncio
async def test_session_store_clear_session():
    store = SessionMemoryStore(ttl_seconds=120)
    await store.append_turn("sess-clear", "order?", "checking")
    assert len(await store.get_history("sess-clear")) == 2

    await store.clear_session("sess-clear")
    assert await store.get_history("sess-clear") == []


def test_tts_cache_lru_and_ttl(monkeypatch):
    now = 500.0
    monkeypatch.setattr(time, "monotonic", lambda: now)

    cache = _TTSAudioCache(max_entries=2, ttl_seconds=10)
    cache.put("en-IN-NeerjaNeural", "hello", "b64-1")
    cache.put("en-IN-NeerjaNeural", "world", "b64-2")
    assert cache.get("en-IN-NeerjaNeural", "hello") == "b64-1"

    # Adding 3rd entry evicts least-recently-used ("world")
    cache.put("en-IN-NeerjaNeural", "third", "b64-3")
    assert cache.get("en-IN-NeerjaNeural", "world") is None
    assert cache.get("en-IN-NeerjaNeural", "hello") == "b64-1"

    # Advance past TTL -> expires
    now = 515.0
    assert cache.get("en-IN-NeerjaNeural", "hello") is None


def test_health_and_metrics_summary_endpoints():
    with TestClient(app) as client:
        health_resp = client.get("/health")
        assert health_resp.status_code == 200
        health_data = health_resp.json()
        assert health_data["status"] == "ok"
        assert "session_store" in health_data

        summary_resp = client.get("/api/metrics/summary")
        assert summary_resp.status_code == 200
        summary = summary_resp.json()
        assert "total_turns" in summary
        assert "avg_ttfa_ms" in summary
        assert "session_ttl_seconds" in summary

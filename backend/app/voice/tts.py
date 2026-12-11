import asyncio
import base64
from collections import OrderedDict
from dataclasses import dataclass
import time

import edge_tts

from app.config import settings


@dataclass
class TTSAudioChunk:
    audio_base64: str
    text: str
    latency_ms: float
    cached: bool = False


@dataclass
class _CachedTTSItem:
    audio_base64: str
    expires_at: float


class _TTSAudioCache:
    """Bounded LRU + TTL cache for synthesized sentence audio."""

    def __init__(self, max_entries: int, ttl_seconds: int) -> None:
        self._max_entries = max_entries
        self._ttl_seconds = ttl_seconds
        self._store: OrderedDict[tuple[str, str], _CachedTTSItem] = OrderedDict()

    def get(self, voice: str, text: str) -> str | None:
        key = (voice, text)
        item = self._store.get(key)
        if not item:
            return None
        if item.expires_at <= time.monotonic():
            del self._store[key]
            return None
        self._store.move_to_end(key)
        return item.audio_base64

    def put(self, voice: str, text: str, audio_base64: str) -> None:
        if not audio_base64 or self._max_entries <= 0:
            return
        key = (voice, text)
        self._store[key] = _CachedTTSItem(
            audio_base64=audio_base64,
            expires_at=time.monotonic() + self._ttl_seconds,
        )
        self._store.move_to_end(key)
        while len(self._store) > self._max_entries:
            self._store.popitem(last=False)


_tts_cache = _TTSAudioCache(
    max_entries=settings.tts_cache_max_entries,
    ttl_seconds=settings.tts_cache_ttl_seconds,
)


def select_voice(text: str, language: str = "en") -> str:
    """Choose Indian English or Hindi neural voice based on script/language."""
    has_devanagari = any("\u0900" <= ch <= "\u097f" for ch in text)
    if has_devanagari or language.lower().startswith("hi"):
        return settings.tts_voice_hi
    return settings.tts_voice_en


async def synthesize_sentence(
    text: str, language: str = "en", cancel_event: asyncio.Event | None = None
) -> TTSAudioChunk | None:
    """Synthesize a single sentence chunk to MP3 bytes via Edge-TTS (with TTL+LRU cache)."""
    if cancel_event and cancel_event.is_set():
        return None

    start = time.perf_counter()
    voice = select_voice(text, language)

    cached_audio = _tts_cache.get(voice, text)
    if cached_audio is not None:
        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        return TTSAudioChunk(
            audio_base64=cached_audio,
            text=text,
            latency_ms=latency_ms,
            cached=True,
        )

    try:
        communicate = edge_tts.Communicate(text=text, voice=voice, rate="+8%")
        buf = bytearray()
        async for message in communicate.stream():
            if cancel_event and cancel_event.is_set():
                return None
            if message["type"] == "audio":
                buf.extend(message["data"])
    except Exception:
        return None

    if not buf:
        return None

    latency_ms = round((time.perf_counter() - start) * 1000, 2)
    encoded = base64.b64encode(bytes(buf)).decode("ascii")
    _tts_cache.put(voice, text, encoded)
    return TTSAudioChunk(audio_base64=encoded, text=text, latency_ms=latency_ms, cached=False)

import asyncio
import base64
import time
from dataclasses import dataclass

import edge_tts

from app.config import settings


@dataclass
class TTSAudioChunk:
    audio_base64: str
    text: str
    latency_ms: float


def select_voice(text: str, language: str = "en") -> str:
    """Choose Indian English or Hindi neural voice based on script/language."""
    has_devanagari = any("\u0900" <= ch <= "\u097f" for ch in text)
    if has_devanagari or language.lower().startswith("hi"):
        return settings.tts_voice_hi
    return settings.tts_voice_en


async def synthesize_sentence(
    text: str, language: str = "en", cancel_event: asyncio.Event | None = None
) -> TTSAudioChunk | None:
    """Synthesize a single sentence chunk to MP3 bytes via Edge-TTS."""
    if cancel_event and cancel_event.is_set():
        return None

    start = time.perf_counter()
    voice = select_voice(text, language)
    communicate = edge_tts.Communicate(text=text, voice=voice, rate="+6%")

    buf = bytearray()
    async for message in communicate.stream():
        if cancel_event and cancel_event.is_set():
            return None
        if message["type"] == "audio":
            buf.extend(message["data"])

    latency_ms = round((time.perf_counter() - start) * 1000, 2)
    encoded = base64.b64encode(bytes(buf)).decode("ascii")
    return TTSAudioChunk(audio_base64=encoded, text=text, latency_ms=latency_ms)

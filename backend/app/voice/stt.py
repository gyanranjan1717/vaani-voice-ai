import base64
import io
import time
from dataclasses import dataclass

from groq import AsyncGroq

from app.config import settings


@dataclass
class TranscriptionResult:
    text: str
    language: str
    latency_ms: float


async def transcribe_audio_bytes(
    audio_bytes: bytes, filename: str = "speech.wav"
) -> TranscriptionResult:
    """Transcribe English or Hinglish speech via Groq Whisper-large-v3-turbo."""
    start = time.perf_counter()
    if not settings.groq_api_key:
        return TranscriptionResult(
            text="[Mock STT] Mera order ORD-1042 abhi tak deliver nahi hua hai",
            language="hi-en",
            latency_ms=round((time.perf_counter() - start) * 1000, 2),
        )

    client = AsyncGroq(api_key=settings.groq_api_key)
    audio_file = io.BytesIO(audio_bytes)
    audio_file.name = filename

    response = await client.audio.transcriptions.create(
        file=(filename, audio_file.read()),
        model=settings.stt_model,
        response_format="verbose_json",
        prompt="Conversation in English and Hinglish (Hindi + English code-mixed customer support).",
    )
    latency_ms = round((time.perf_counter() - start) * 1000, 2)
    text = getattr(response, "text", "") or ""
    language = getattr(response, "language", "en") or "en"
    return TranscriptionResult(text=text.strip(), language=language, latency_ms=latency_ms)


def decode_base64_audio(payload: str) -> bytes:
    """Decode base64-encoded WAV/WebM audio from WebSocket client."""
    if "," in payload:
        payload = payload.split(",", 1)[1]
    return base64.b64decode(payload)

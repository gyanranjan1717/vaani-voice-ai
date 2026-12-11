import asyncio
import json
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.agent.graph import run_agent_turn
from app.config import settings
from app.observability.tracer import observability
from app.storage.database import get_recent_turns, init_db, save_turn_log
from app.storage.redis_state import session_store
from app.voice.chunker import SentenceStreamBuffer
from app.voice.stt import decode_base64_audio, transcribe_audio_bytes
from app.voice.tts import synthesize_sentence


@asynccontextmanager
async def lifespan(_: FastAPI):
    await init_db()
    yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict:
    redis_status = await session_store.ping()
    return {"status": "ok", "service": settings.app_name, "session_store": redis_status}


@app.get("/api/calls")
async def list_calls(limit: int = 25) -> dict:
    turns = await get_recent_turns(limit=limit)
    return {"count": len(turns), "turns": turns}


async def _process_user_turn(
    websocket: WebSocket,
    session_id: str,
    user_text: str,
    language: str,
    stt_ms: float,
    cancel_event: asyncio.Event,
) -> None:
    """Run LangGraph agent + sentence-chunked TTS streaming with barge-in cancellation."""
    history = await session_store.get_history(session_id)
    turn = await run_agent_turn(user_text=user_text, history=history)

    await websocket.send_json(
        {
            "type": "agent_text",
            "text": turn.reply_text,
            "tool_traces": turn.tool_traces,
            "escalated": turn.escalated,
            "llm_ms": turn.llm_latency_ms,
        }
    )

    buf = SentenceStreamBuffer(min_chars=18)
    sentences = buf.push(turn.reply_text)
    tail = buf.flush()
    if tail:
        sentences.append(tail)

    total_tts_ms = 0.0
    first_tts_ms = 0.0

    for idx, sentence in enumerate(sentences):
        if cancel_event.is_set():
            break
        chunk = await synthesize_sentence(sentence, language=language, cancel_event=cancel_event)
        if chunk is None:
            break
        total_tts_ms += chunk.latency_ms
        if idx == 0:
            first_tts_ms = chunk.latency_ms
        await websocket.send_json(
            {
                "type": "tts_audio",
                "text": chunk.text,
                "audio_base64": chunk.audio_base64,
                "chunk_latency_ms": chunk.latency_ms,
            }
        )

    ttfa_ms = round(stt_ms + turn.llm_latency_ms + first_tts_ms, 2)
    metrics = {
        "stt_ms": stt_ms,
        "llm_ms": turn.llm_latency_ms,
        "tts_ms": round(total_tts_ms, 2),
        "ttfa_ms": ttfa_ms,
    }

    await session_store.append_turn(session_id, user_text, turn.reply_text)
    await save_turn_log(
        {
            "session_id": session_id,
            "user_text": user_text,
            "assistant_text": turn.reply_text,
            "language": language,
            "stt_ms": stt_ms,
            "llm_ms": turn.llm_latency_ms,
            "tts_ms": round(total_tts_ms, 2),
            "ttfa_ms": ttfa_ms,
            "interrupted": int(cancel_event.is_set()),
            "tool_traces_json": json.dumps(turn.tool_traces),
        }
    )
    observability.trace_turn(session_id, user_text, turn.reply_text, metrics, turn.tool_traces)

    await websocket.send_json(
        {"type": "metrics", **metrics, "interrupted": cancel_event.is_set()}
    )


@app.websocket("/ws/voice")
async def voice_websocket(websocket: WebSocket) -> None:
    await websocket.accept()
    session_id = str(uuid.uuid4())[:8]
    active_task: asyncio.Task | None = None
    cancel_event = asyncio.Event()

    await websocket.send_json({"type": "session_started", "session_id": session_id})

    try:
        while True:
            payload = await websocket.receive_json()
            msg_type = payload.get("type")

            if msg_type == "interrupt":
                cancel_event.set()
                if active_task and not active_task.done():
                    active_task.cancel()
                await websocket.send_json({"type": "interrupted"})
                continue

            if msg_type in ("audio_chunk", "text_turn"):
                if active_task and not active_task.done():
                    cancel_event.set()
                    active_task.cancel()

                cancel_event = asyncio.Event()

                if msg_type == "audio_chunk":
                    raw_bytes = decode_base64_audio(payload["audio_base64"])
                    stt = await transcribe_audio_bytes(raw_bytes)
                    user_text = stt.text
                    language = stt.language
                    stt_ms = stt.latency_ms
                else:
                    user_text = str(payload.get("text", "")).strip()
                    language = str(payload.get("language", "en"))
                    stt_ms = 0.0

                if not user_text:
                    continue

                await websocket.send_json(
                    {
                        "type": "transcript",
                        "role": "user",
                        "text": user_text,
                        "language": language,
                        "stt_ms": stt_ms,
                    }
                )

                active_task = asyncio.create_task(
                    _process_user_turn(
                        websocket, session_id, user_text, language, stt_ms, cancel_event
                    )
                )
    except WebSocketDisconnect:
        if active_task and not active_task.done():
            cancel_event.set()
            active_task.cancel()

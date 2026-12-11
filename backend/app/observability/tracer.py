from typing import Any

from langfuse import Langfuse

from app.config import settings


class VoiceObservability:
    """Records per-turn latency waterfalls and tool traces to Langfuse when configured."""

    def __init__(self) -> None:
        self._client: Langfuse | None = None
        if settings.langfuse_public_key and settings.langfuse_secret_key:
            self._client = Langfuse(
                public_key=settings.langfuse_public_key,
                secret_key=settings.langfuse_secret_key,
                host=settings.langfuse_host,
            )

    def trace_turn(
        self,
        session_id: str,
        user_text: str,
        assistant_text: str,
        metrics: dict[str, float],
        tool_traces: list[dict[str, Any]],
    ) -> None:
        if not self._client:
            return
        try:
            trace = self._client.trace(
                name="voice-agent-turn",
                session_id=session_id,
                input={"user_text": user_text},
                output={"assistant_text": assistant_text, "tools": tool_traces},
                metadata=metrics,
            )
            trace.score(name="ttfa_ms", value=metrics.get("ttfa_ms", 0.0))
        except Exception:
            pass


observability = VoiceObservability()

from collections.abc import AsyncIterator
import re


SENTENCE_BOUNDARY_RE = re.compile(r"([.!?।]+[\s]+|\n+)")


class SentenceStreamBuffer:
    """Buffers streaming LLM tokens into speakable sentence chunks for low-latency TTS."""

    def __init__(self, min_chars: int = 18) -> None:
        self.min_chars = min_chars
        self._buffer = ""

    def push(self, token: str) -> list[str]:
        """Append a token and return any complete sentence chunks ready for TTS."""
        if not token:
            return []
        self._buffer += token
        chunks: list[str] = []

        while True:
            match = SENTENCE_BOUNDARY_RE.search(self._buffer)
            if not match:
                break
            split_idx = match.end()
            candidate = self._buffer[:split_idx].strip()
            if len(candidate) < self.min_chars:
                # Wait for slightly more context before dispatching TTS
                next_match = SENTENCE_BOUNDARY_RE.search(self._buffer, split_idx)
                if not next_match:
                    break
                split_idx = next_match.end()
                candidate = self._buffer[:split_idx].strip()

            if candidate:
                chunks.append(candidate)
            self._buffer = self._buffer[split_idx:]

        return chunks

    def flush(self) -> str | None:
        """Flush any remaining buffered text at the end of an LLM stream."""
        remaining = self._buffer.strip()
        self._buffer = ""
        return remaining if remaining else None


async def iter_sentence_chunks(
    token_stream: AsyncIterator[str], min_chars: int = 18
) -> AsyncIterator[str]:
    """Yield complete sentences from an async token stream."""
    buf = SentenceStreamBuffer(min_chars=min_chars)
    async for token in token_stream:
        for chunk in buf.push(token):
            yield chunk
    tail = buf.flush()
    if tail:
        yield tail

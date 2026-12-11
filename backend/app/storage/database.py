from datetime import datetime, timezone
from typing import Any

from sqlalchemy import DateTime, Float, Integer, String, Text, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.config import settings


class Base(DeclarativeBase):
    pass


class CallTurnLog(Base):
    """Stores per-turn transcripts, tool calls, and voice latency waterfalls."""

    __tablename__ = "call_turn_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(String(64), index=True)
    user_text: Mapped[str] = mapped_column(Text)
    assistant_text: Mapped[str] = mapped_column(Text)
    language: Mapped[str] = mapped_column(String(16), default="en")
    stt_ms: Mapped[float] = mapped_column(Float, default=0.0)
    llm_ms: Mapped[float] = mapped_column(Float, default=0.0)
    tts_ms: Mapped[float] = mapped_column(Float, default=0.0)
    ttfa_ms: Mapped[float] = mapped_column(Float, default=0.0)
    interrupted: Mapped[int] = mapped_column(Integer, default=0)
    tool_traces_json: Mapped[str] = mapped_column(Text, default="[]")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


engine = create_async_engine(settings.database_url, echo=False)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


async def init_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def save_turn_log(record: dict[str, Any]) -> None:
    async with AsyncSessionLocal() as session:
        session.add(CallTurnLog(**record))
        await session.commit()


async def get_recent_turns(limit: int = 25) -> list[dict[str, Any]]:
    async with AsyncSessionLocal() as session:
        stmt = select(CallTurnLog).order_by(CallTurnLog.id.desc()).limit(limit)
        rows = (await session.execute(stmt)).scalars().all()
        return [
            {
                "id": r.id,
                "session_id": r.session_id,
                "user_text": r.user_text,
                "assistant_text": r.assistant_text,
                "language": r.language,
                "stt_ms": r.stt_ms,
                "llm_ms": r.llm_ms,
                "tts_ms": r.tts_ms,
                "ttfa_ms": r.ttfa_ms,
                "interrupted": bool(r.interrupted),
                "tool_traces_json": r.tool_traces_json,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]


async def get_metrics_summary() -> dict[str, Any]:
    """Compute aggregate latency and barge-in metrics across stored call turns."""
    async with AsyncSessionLocal() as session:
        stmt = select(CallTurnLog).order_by(CallTurnLog.id.desc()).limit(500)
        rows = (await session.execute(stmt)).scalars().all()
        if not rows:
            return {
                "total_turns": 0,
                "avg_stt_ms": 0.0,
                "avg_llm_ms": 0.0,
                "avg_tts_ms": 0.0,
                "avg_ttfa_ms": 0.0,
                "p95_ttfa_ms": 0.0,
                "barge_in_rate": 0.0,
            }

        n = len(rows)
        ttfa_values = sorted(r.ttfa_ms for r in rows)
        p95_idx = min(n - 1, max(0, int(0.95 * (n - 1))))
        interrupted_count = sum(1 for r in rows if r.interrupted)
        return {
            "total_turns": n,
            "avg_stt_ms": round(sum(r.stt_ms for r in rows) / n, 1),
            "avg_llm_ms": round(sum(r.llm_ms for r in rows) / n, 1),
            "avg_tts_ms": round(sum(r.tts_ms for r in rows) / n, 1),
            "avg_ttfa_ms": round(sum(r.ttfa_ms for r in rows) / n, 1),
            "p95_ttfa_ms": round(ttfa_values[p95_idx], 1),
            "barge_in_rate": round(interrupted_count / n, 3),
        }

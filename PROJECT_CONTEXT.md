# VaaniGuard (`vaani-voice-ai`) — Workspace Context

This standalone folder is the dedicated workspace for **VaaniGuard**, a real-time multilingual (English + Hinglish) Voice AI Support Agent & Evaluation Harness.

## Stack
- **Frontend:** Next.js 15 (App Router), TypeScript, Tailwind CSS, `@ricky0123/vad-web` (Browser Silero VAD), Web Audio API
- **Backend:** Python 3.11+, FastAPI, WebSockets (`/ws/voice`), LangGraph, Groq (`whisper-large-v3-turbo` STT + `llama-3.3-70b-versatile` LLM), `edge-tts`
- **Storage & Observability:** PostgreSQL / SQLite (`aiosqlite`), Redis (in-memory fallback), Langfuse
- **Testing & CI:** `pytest` (unit tests + Voice AI Eval Suite), Docker Compose, GitHub Actions

## Local Commands
- **Backend tests & evals:** `cd backend && .\.venv\Scripts\python -m pytest -v`
- **Run eval report:** `cd backend && .\.venv\Scripts\python -m evals.run_evals`
- **Start backend:** `cd backend && .\.venv\Scripts\uvicorn app.main:app --reload --port 8000`
- **Start frontend:** `cd frontend && npm install && npm run dev`

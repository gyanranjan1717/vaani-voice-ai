# VaaniGuard — Real-Time Multilingual Voice AI Agent & Evaluation Harness

A low-latency, full-duplex **English + Hinglish Voice AI Support Agent** featuring **browser-side Silero VAD barge-in**, **LangGraph stateful tool-calling**, **sentence-chunked neural TTS streaming**, **PostgreSQL/Redis session memory**, **Langfuse observability**, and an automated **Pytest Voice AI Eval Suite**.

---

## Architecture

```mermaid
flowchart LR
    U[Caller Mic / Browser] -->|Silero VAD ONNX| B[Next.js TypeScript UI]
    B -->|Barge-In Interrupt| WS[FastAPI WebSocket /ws/voice]
    B -->|Speech WAV Chunks| WS
    WS --> STT[Groq Whisper-large-v3-turbo]
    STT --> LG[LangGraph Stateful Agent]
    LG <--> Tools[Order Lookup / Callback / Human Escalation]
    LG <--> Mem[Redis Session State + PostgreSQL Logs]
    LG -->|Token Stream| Chunker[Sentence Boundary Buffer]
    Chunker -->|Chunked Neural Audio| TTS[Edge-TTS en-IN / hi-IN]
    TTS -->|MP3 Audio Frames| B
    LG --> LF[Langfuse Observability & TTFA Waterfall]
```

---

## Key Engineering Highlights

1. **Client-Side Silero VAD (`@ricky0123/vad-web`):** Detects speech onset locally in `<10ms`, cancels active TTS audio immediately for true barge-in, and streams only speech segments over WebSockets.
2. **Sentence-Level Chunked TTS Streaming:** Buffers streaming LLM tokens until natural punctuation boundaries (including Hindi `।`) to stream neural audio chunks asynchronously without waiting for full generation.
3. **Stateful LangGraph Agent + Guardrails:** Routes queries across `lookup_order_status`, `schedule_callback_slot`, and `escalate_to_human_agent` with strict anti-hallucination rules.
4. **Automated Voice AI Eval Harness (`evals/run_evals.py`):** Benchmarks English, Hinglish code-mixed queries, invalid-order guardrails, and escalation accuracy in `pytest` & GitHub Actions CI.

---

## Quick Start

### 1. Backend (FastAPI + LangGraph + Evals)

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp ../.env.example .env   # Optional: add GROQ_API_KEY (offline deterministic fallback works out of the box)
uvicorn app.main:app --reload --port 8000
```

Run tests and automated Voice AI evals:

```bash
cd backend
pytest -v
python -m evals.run_evals
```

### 2. Frontend (Next.js + TypeScript + Silero VAD)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`, click **Start Voice Call (VAD)** or type a Hinglish query (e.g., `"Mera order ORD-1042 abhi tak deliver nahi hua"`), and inspect the live tool trace + latency waterfall.

### 3. Docker Compose (Backend + Redis + PostgreSQL)

```bash
cp .env.example .env
docker compose up --build
```

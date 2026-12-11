"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AudioLines,
  BarChart3,
  Clock,
  Mic,
  PhoneOff,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { LatencyChart, LatencyMetrics } from "@/components/LatencyChart";
import { ChatTurn, TranscriptFeed } from "@/components/TranscriptFeed";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000/ws/voice";
const API_BASE = WS_URL.replace(/^ws(s?):\/\//, "http$1://").replace(/\/ws\/voice$/, "");

interface MetricsSummary {
  total_turns: number;
  avg_ttfa_ms: number;
  p95_ttfa_ms: number;
  barge_in_rate: number;
  active_sessions: number;
  session_backend: string;
  session_ttl_seconds: number;
}

const DEMO_SCENARIOS = [
  {
    label: "Hinglish Order Lookup",
    text: "Mera order ORD-1042 abhi tak deliver nahi hua",
    tag: "lookup_order_status",
  },
  {
    label: "Callback Scheduling",
    text: "Schedule a callback for my delivery",
    tag: "schedule_callback_slot",
  },
  {
    label: "Human Escalation",
    text: "Escalate ORD-2089 refund dispute to human",
    tag: "escalate_to_human_agent",
  },
];

function encodeWavBase64(samples: Float32Array, sampleRate = 16000): string {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function formatTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatTtl(seconds: number | null): string {
  if (seconds === null) return "--:--";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function HomePage() {
  const [connected, setConnected] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [ttlSeconds, setTtlSeconds] = useState<number | null>(null);
  const [micActive, setMicActive] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [playingAudio, setPlayingAudio] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [muted, setMuted] = useState(false);
  const [language, setLanguage] = useState<"en" | "hi">("en");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [metrics, setMetrics] = useState<LatencyMetrics | null>(null);
  const [summary, setSummary] = useState<MetricsSummary | null>(null);
  const [textInput, setTextInput] = useState("");
  const [vadError, setVadError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const audioQueueRef = useRef<HTMLAudioElement[]>([]);
  const vadRef = useRef<{ destroy: () => void } | null>(null);
  const mutedRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectDelayRef = useRef(1000);
  const unmountedRef = useRef(false);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const fetchSummary = useCallback(async () => {
    try {
      const resp = await fetch(`${API_BASE}/api/metrics/summary`);
      if (resp.ok) {
        const data: MetricsSummary = await resp.json();
        setSummary(data);
      }
    } catch {
      // Ignore transient network errors when backend is restarting
    }
  }, []);

  const stopAllPlayback = useCallback(() => {
    audioQueueRef.current.forEach((audio) => {
      audio.pause();
      audio.src = "";
    });
    audioQueueRef.current = [];
    setPlayingAudio(false);
  }, []);

  const enqueueAudio = useCallback((base64Mp3: string) => {
    if (mutedRef.current) return;
    const audio = new Audio(`data:audio/mp3;base64,${base64Mp3}`);
    audioQueueRef.current.push(audio);
    setPlayingAudio(true);
    audio.onended = () => {
      audioQueueRef.current = audioQueueRef.current.filter((a) => a !== audio);
      if (audioQueueRef.current.length === 0) {
        setPlayingAudio(false);
      }
    };
    audio.play().catch(() => {
      audioQueueRef.current = audioQueueRef.current.filter((a) => a !== audio);
      if (audioQueueRef.current.length === 0) {
        setPlayingAudio(false);
      }
    });
  }, []);

  const connectWebSocket = useCallback(() => {
    if (unmountedRef.current) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;

    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      reconnectDelayRef.current = 1000;
      fetchSummary();
    };

    ws.onclose = () => {
      setConnected(false);
      setIsProcessing(false);
      if (!unmountedRef.current) {
        const delay = reconnectDelayRef.current;
        reconnectDelayRef.current = Math.min(10000, delay * 2);
        reconnectTimerRef.current = setTimeout(connectWebSocket, delay);
      }
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === "session_started") {
        setSessionId(msg.session_id);
        if (typeof msg.session_ttl_seconds === "number") {
          setTtlSeconds(msg.session_ttl_seconds);
        }
      } else if (msg.type === "transcript") {
        setTurns((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "user",
            text: msg.text,
            language: msg.language,
            timestamp: formatTime(),
          },
        ]);
      } else if (msg.type === "agent_text") {
        setIsProcessing(false);
        setTurns((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            text: msg.text,
            toolTraces: msg.tool_traces,
            escalated: msg.escalated,
            timestamp: formatTime(),
          },
        ]);
      } else if (msg.type === "tts_audio") {
        enqueueAudio(msg.audio_base64);
      } else if (msg.type === "metrics") {
        setMetrics(msg);
        if (typeof msg.ttl_remaining_seconds === "number") {
          setTtlSeconds(msg.ttl_remaining_seconds);
        }
        fetchSummary();
      }
    };
  }, [enqueueAudio, fetchSummary]);

  useEffect(() => {
    unmountedRef.current = false;
    connectWebSocket();
    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      stopAllPlayback();
      wsRef.current?.close();
    };
  }, [connectWebSocket, stopAllPlayback]);

  // Tick down session TTL once per second
  useEffect(() => {
    if (ttlSeconds === null || ttlSeconds <= 0) return;
    const timer = setInterval(() => {
      setTtlSeconds((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [ttlSeconds]);

  const toggleMic = async () => {
    setVadError(null);
    if (micActive && vadRef.current) {
      vadRef.current.destroy();
      vadRef.current = null;
      setMicActive(false);
      setSpeaking(false);
      return;
    }

    try {
      const { MicVAD } = await import("@ricky0123/vad-web");
      const vad = await MicVAD.new({
        workletURL: "/vad/vad.worklet.bundle.min.js",
        modelURL: "/vad/silero_vad.onnx",
        ortConfig: (ort) => {
          ort.env.wasm.wasmPaths = "/vad/";
        },
        onSpeechStart: () => {
          setSpeaking(true);
          // Instant browser-side barge-in: cut TTS audio and notify backend
          stopAllPlayback();
          wsRef.current?.send(JSON.stringify({ type: "interrupt" }));
        },
        onSpeechEnd: (audio: Float32Array) => {
          setSpeaking(false);
          setIsProcessing(true);
          const audioBase64 = encodeWavBase64(audio, 16000);
          wsRef.current?.send(JSON.stringify({ type: "audio_chunk", audio_base64: audioBase64 }));
        },
      });
      vad.start();
      vadRef.current = vad;
      setMicActive(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to start Silero VAD microphone.";
      setVadError(message);
      setMicActive(false);
      setSpeaking(false);
    }
  };

  const dispatchTextTurn = (query: string) => {
    const trimmed = query.trim();
    if (!trimmed || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    stopAllPlayback();
    setIsProcessing(true);
    wsRef.current.send(JSON.stringify({ type: "text_turn", text: trimmed, language }));
  };

  const sendTextTurn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    dispatchTextTurn(textInput);
    setTextInput("");
  };

  const clearSession = () => {
    stopAllPlayback();
    setTurns([]);
    setMetrics(null);
    setIsProcessing(false);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "clear_session" }));
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 py-7 space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800/90 bg-slate-900/50 backdrop-blur-sm px-5 py-4 shadow-lg shadow-black/20">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white shadow-md shadow-indigo-500/25">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                VaaniGuard
              </h1>
              <span className="hidden sm:inline-flex items-center rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
                Voice AI &amp; Eval Console
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Browser Silero VAD Barge-In · Groq Whisper STT · LangGraph Agent · Pipelined Edge-TTS
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sessionId && (
            <span
              title="Active session ID and remaining memory TTL"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/60 px-3 py-1.5 text-xs font-mono text-slate-300"
            >
              <Clock className="h-3.5 w-3.5 text-indigo-400" />
              <span>{sessionId}</span>
              <span className="text-slate-600">·</span>
              <span className={ttlSeconds !== null && ttlSeconds < 120 ? "text-amber-300" : "text-sky-300"}>
                TTL {formatTtl(ttlSeconds)}
              </span>
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              if (!muted) stopAllPlayback();
              setMuted((prev) => !prev);
            }}
            title={muted ? "Unmute TTS Audio" : "Mute TTS Audio"}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/70 hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 transition"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-rose-400" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-sky-400" />
            )}
            <span className="hidden sm:inline">{muted ? "Muted" : "Audio On"}</span>
          </button>

          {turns.length > 0 && (
            <button
              type="button"
              onClick={clearSession}
              title="Reset conversation and session memory"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/70 hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 transition"
            >
              <Trash2 className="h-3.5 w-3.5 text-slate-400" />
              <span className="hidden sm:inline">New Session</span>
            </button>
          )}

          {!connected && (
            <button
              type="button"
              onClick={connectWebSocket}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 px-3 py-1.5 text-xs font-medium text-indigo-300 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reconnect
            </button>
          )}

          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${
              connected
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                connected ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
              }`}
            />
            <Activity className="h-3.5 w-3.5" />
            {connected ? "WebSocket Connected" : "Disconnected"}
          </span>
        </div>
      </header>

      {/* Main Grid */}
      <section className="grid gap-6 lg:grid-cols-3">
        {/* Left 2 cols: Transcript + Voice/Text Controls */}
        <div className="lg:col-span-2 space-y-4">
          <TranscriptFeed turns={turns} isProcessing={isProcessing} />

          {/* Voice + Text Control Panel */}
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/50 backdrop-blur-sm p-4 space-y-3.5 shadow-xl shadow-black/20">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={toggleMic}
                  disabled={!connected}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition shadow-md disabled:opacity-50 disabled:cursor-not-allowed ${
                    micActive
                      ? "bg-rose-600 hover:bg-rose-500 text-white shadow-rose-500/20"
                      : "bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-500/25"
                  }`}
                >
                  {micActive ? <PhoneOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {micActive ? "End Voice Call" : "Start Voice Call (VAD)"}
                </button>

                {micActive && (
                  <div className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-1.5 text-xs">
                    <AudioLines
                      className={`h-4 w-4 ${
                        speaking ? "text-amber-400 animate-pulse" : "text-emerald-400"
                      }`}
                    />
                    {speaking ? (
                      <span className="text-amber-300 font-medium">
                        Speech detected · Barge-In Armed
                      </span>
                    ) : (
                      <span className="text-slate-300">Listening via Silero VAD...</span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                {playingAudio && (
                  <button
                    type="button"
                    onClick={stopAllPlayback}
                    title="Click to stop TTS playback"
                    className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 px-3 py-1 text-xs font-medium text-sky-300 transition"
                  >
                    <Volume2 className="h-3.5 w-3.5 animate-pulse" />
                    Speaking TTS (Stop)
                  </button>
                )}

                <div
                  className="inline-flex rounded-xl border border-slate-700/80 bg-slate-950/60 p-0.5 text-[11px] font-mono"
                  title="Select TTS Voice Language"
                >
                  <button
                    type="button"
                    onClick={() => setLanguage("en")}
                    className={`rounded-lg px-2.5 py-1 transition ${
                      language === "en"
                        ? "bg-indigo-600 text-white font-semibold"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    EN-IN
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage("hi")}
                    className={`rounded-lg px-2.5 py-1 transition ${
                      language === "hi"
                        ? "bg-indigo-600 text-white font-semibold"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    HI-IN
                  </button>
                </div>
              </div>
            </div>

            {vadError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
                {vadError}
              </div>
            )}

            <form onSubmit={sendTextTurn} className="flex gap-2.5">
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Type a Hinglish or English query (e.g., Mera order ORD-1042 kahan hai?)"
                className="flex-1 rounded-xl border border-slate-700/90 bg-slate-950/70 px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none transition"
              />
              <button
                type="submit"
                disabled={!connected || !textInput.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-100 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="h-4 w-4" />
                <span>Send</span>
              </button>
            </form>
          </div>
        </div>

        {/* Right col: Latency Waterfall + Call Analytics + Demo Scenarios */}
        <div className="space-y-4">
          <LatencyChart metrics={metrics} />

          {summary && (
            <div className="rounded-2xl border border-slate-800/90 bg-slate-900/50 backdrop-blur-sm p-5 space-y-3 shadow-xl shadow-black/20">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-sky-400" />
                  <h3 className="text-sm font-semibold text-slate-100">Call Analytics</h3>
                </div>
                <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                  {summary.session_backend}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5">
                  <div className="text-slate-400">Logged Turns</div>
                  <div className="mt-0.5 text-base font-semibold font-mono text-slate-100">
                    {summary.total_turns}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5">
                  <div className="text-slate-400">Avg TTFA</div>
                  <div className="mt-0.5 text-base font-semibold font-mono text-amber-300">
                    {summary.avg_ttfa_ms.toFixed(0)} ms
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5">
                  <div className="text-slate-400">P95 TTFA</div>
                  <div className="mt-0.5 text-base font-semibold font-mono text-sky-300">
                    {summary.p95_ttfa_ms.toFixed(0)} ms
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-2.5">
                  <div className="text-slate-400">Barge-In Rate</div>
                  <div className="mt-0.5 text-base font-semibold font-mono text-emerald-300">
                    {(summary.barge_in_rate * 100).toFixed(1)}%
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/50 backdrop-blur-sm p-5 space-y-3 shadow-xl shadow-black/20">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-400" />
              <h3 className="text-sm font-semibold text-slate-100">Quick Demo Scenarios</h3>
            </div>
            <p className="text-xs text-slate-400">
              Click any scenario below to test tool-calling and Hinglish guardrails:
            </p>
            <div className="space-y-2">
              {DEMO_SCENARIOS.map((scenario) => (
                <button
                  key={scenario.label}
                  type="button"
                  disabled={!connected}
                  onClick={() => dispatchTextTurn(scenario.text)}
                  className="w-full text-left rounded-xl border border-slate-800 bg-slate-950/50 hover:border-indigo-500/40 hover:bg-indigo-950/25 p-3 transition group disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-semibold text-slate-200 group-hover:text-indigo-300 transition-colors">
                      {scenario.label}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                      {scenario.tag}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-snug">&ldquo;{scenario.text}&rdquo;</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

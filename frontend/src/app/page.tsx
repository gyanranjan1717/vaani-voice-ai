"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Send, Activity } from "lucide-react";
import { LatencyChart, LatencyMetrics } from "@/components/LatencyChart";
import { ChatTurn, TranscriptFeed } from "@/components/TranscriptFeed";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000/ws/voice";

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

export default function HomePage() {
  const [connected, setConnected] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [metrics, setMetrics] = useState<LatencyMetrics | null>(null);
  const [textInput, setTextInput] = useState("");

  const wsRef = useRef<WebSocket | null>(null);
  const audioQueueRef = useRef<HTMLAudioElement[]>([]);
  const vadRef = useRef<{ destroy: () => void } | null>(null);

  const stopAllPlayback = useCallback(() => {
    audioQueueRef.current.forEach((audio) => {
      audio.pause();
      audio.src = "";
    });
    audioQueueRef.current = [];
  }, []);

  const enqueueAudio = useCallback((base64Mp3: string) => {
    const audio = new Audio(`data:audio/mp3;base64,${base64Mp3}`);
    audioQueueRef.current.push(audio);
    audio.onended = () => {
      audioQueueRef.current = audioQueueRef.current.filter((a) => a !== audio);
    };
    audio.play().catch(() => {});
  }, []);

  useEffect(() => {
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === "transcript") {
        setTurns((prev) => [
          ...prev,
          { id: crypto.randomUUID(), role: "user", text: msg.text, language: msg.language },
        ]);
      } else if (msg.type === "agent_text") {
        setTurns((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            text: msg.text,
            toolTraces: msg.tool_traces,
            escalated: msg.escalated,
          },
        ]);
      } else if (msg.type === "tts_audio") {
        enqueueAudio(msg.audio_base64);
      } else if (msg.type === "metrics") {
        setMetrics(msg);
      }
    };

    return () => {
      stopAllPlayback();
      ws.close();
    };
  }, [enqueueAudio, stopAllPlayback]);

  const toggleMic = async () => {
    if (micActive && vadRef.current) {
      vadRef.current.destroy();
      vadRef.current = null;
      setMicActive(false);
      setSpeaking(false);
      return;
    }

    const { MicVAD } = await import("@ricky0123/vad-web");
    const vad = await MicVAD.new({
      onSpeechStart: () => {
        setSpeaking(true);
        // Instant browser-side barge-in: cut TTS audio and notify backend
        stopAllPlayback();
        wsRef.current?.send(JSON.stringify({ type: "interrupt" }));
      },
      onSpeechEnd: (audio: Float32Array) => {
        setSpeaking(false);
        const audioBase64 = encodeWavBase64(audio, 16000);
        wsRef.current?.send(JSON.stringify({ type: "audio_chunk", audio_base64: audioBase64 }));
      },
    });
    vad.start();
    vadRef.current = vad;
    setMicActive(true);
  };

  const sendTextTurn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() || !wsRef.current) return;
    stopAllPlayback();
    wsRef.current.send(
      JSON.stringify({ type: "text_turn", text: textInput.trim(), language: "en" })
    );
    setTextInput("");
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            VaaniGuard — Real-Time Voice AI &amp; Eval Console
          </h1>
          <p className="text-sm text-slate-400">
            Browser Silero VAD Barge-In · Groq Whisper STT · LangGraph Agent · Sentence-Chunked Edge-TTS
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium ${
              connected ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            {connected ? "WebSocket Connected" : "Disconnected"}
          </span>
        </div>
      </header>

      <section className="grid gap-6 md:grid-cols-3">
        <div className="md:col-span-2 space-y-4">
          <TranscriptFeed turns={turns} />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={toggleMic}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition ${
                micActive
                  ? "bg-rose-600 hover:bg-rose-500 text-white"
                  : "bg-indigo-600 hover:bg-indigo-500 text-white"
              }`}
            >
              {micActive ? <PhoneOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {micActive ? "End Voice Call" : "Start Voice Call (VAD)"}
            </button>

            {micActive && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                {speaking ? (
                  <span className="text-amber-300 font-medium">Speech detected (Barge-In Armed)</span>
                ) : (
                  <span className="text-slate-400">Listening via Silero VAD...</span>
                )}
              </span>
            )}
          </div>

          <form onSubmit={sendTextTurn} className="flex gap-2">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Or type a Hinglish/English query (e.g., Mera order ORD-1042 kahan hai?)"
              className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 px-4 py-2 text-sm font-medium text-slate-200 border border-slate-700"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        </div>

        <div className="space-y-4">
          <LatencyChart metrics={metrics} />
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-400 space-y-1.5">
            <p className="font-semibold text-slate-200">Quick Demo Scenarios</p>
            <p>• &ldquo;Mera order ORD-1042 abhi tak deliver nahi hua&rdquo;</p>
            <p>• &ldquo;Schedule a callback for my delivery&rdquo;</p>
            <p>• &ldquo;Escalate ORD-2089 refund dispute to human&rdquo;</p>
          </div>
        </div>
      </section>
    </main>
  );
}

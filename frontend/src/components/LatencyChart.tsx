"use client";

import { Gauge, Zap } from "lucide-react";

export interface LatencyMetrics {
  stt_ms: number;
  llm_ms: number;
  tts_ms: number;
  ttfa_ms: number;
  interrupted?: boolean;
}

export function LatencyChart({ metrics }: { metrics: LatencyMetrics | null }) {
  if (!metrics) {
    return (
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/50 backdrop-blur-sm p-5 shadow-xl shadow-black/20">
        <div className="flex items-center gap-2 mb-2.5">
          <Gauge className="h-4 w-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-slate-100">Real-Time Latency Waterfall</h3>
        </div>
        <p className="text-xs leading-relaxed text-slate-400">
          Start a voice or text turn to inspect real-time STT, LangGraph Agent, Edge-TTS, and
          Time-to-First-Audio (TTFA) latencies.
        </p>
      </div>
    );
  }

  const maxVal = Math.max(metrics.ttfa_ms, metrics.tts_ms, metrics.llm_ms, metrics.stt_ms, 800);
  const bars = [
    { label: "STT (Whisper)", value: metrics.stt_ms, color: "bg-sky-400", dot: "bg-sky-400" },
    { label: "Agent (LangGraph)", value: metrics.llm_ms, color: "bg-violet-400", dot: "bg-violet-400" },
    { label: "TTS (Edge Neural)", value: metrics.tts_ms, color: "bg-emerald-400", dot: "bg-emerald-400" },
    {
      label: "TTFA (First Audio)",
      value: metrics.ttfa_ms,
      color: "bg-amber-400",
      dot: "bg-amber-400",
    },
  ];

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/50 backdrop-blur-sm p-5 space-y-4 shadow-xl shadow-black/20">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Gauge className="h-4 w-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-slate-100">Latency Waterfall</h3>
        </div>
        {metrics.interrupted ? (
          <span className="rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
            Barge-In Cancelled
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-mono font-medium text-amber-300">
            <Zap className="h-3 w-3" />
            {metrics.ttfa_ms.toFixed(0)} ms TTFA
          </span>
        )}
      </div>

      <div className="space-y-3">
        {bars.map((bar) => (
          <div key={bar.label} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className={`h-2 w-2 rounded-full ${bar.dot}`} />
                {bar.label}
              </span>
              <span className="font-mono text-slate-200">{bar.value.toFixed(1)} ms</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className={`h-full rounded-full ${bar.color} transition-all duration-500 ease-out`}
                style={{ width: `${Math.max(2, Math.min(100, (bar.value / maxVal) * 100))}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

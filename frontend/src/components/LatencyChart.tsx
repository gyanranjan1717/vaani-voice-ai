"use client";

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
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-400">
        Start a voice or text turn to inspect real-time STT, LangGraph LLM, TTS, and TTFA latencies.
      </div>
    );
  }

  const maxVal = Math.max(metrics.ttfa_ms, metrics.tts_ms, 1000);
  const bars = [
    { label: "STT (Whisper)", value: metrics.stt_ms, color: "bg-sky-500" },
    { label: "Agent (LangGraph)", value: metrics.llm_ms, color: "bg-violet-500" },
    { label: "TTS (Edge Neural)", value: metrics.tts_ms, color: "bg-emerald-500" },
    { label: "TTFA (Time-to-First-Audio)", value: metrics.ttfa_ms, color: "bg-amber-400" },
  ];

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-200">Real-Time Latency Waterfall</h3>
        {metrics.interrupted && (
          <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-xs font-medium text-rose-300">
            Barge-In Cancelled
          </span>
        )}
      </div>
      <div className="space-y-2.5">
        {bars.map((bar) => (
          <div key={bar.label} className="space-y-1">
            <div className="flex justify-between text-xs text-slate-300">
              <span>{bar.label}</span>
              <span className="font-mono">{bar.value.toFixed(1)} ms</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full ${bar.color} transition-all duration-300`}
                style={{ width: `${Math.min(100, (bar.value / maxVal) * 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

"use client";

export interface ToolTrace {
  tool: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  language?: string;
  toolTraces?: ToolTrace[];
  escalated?: boolean;
}

export function TranscriptFeed({ turns }: { turns: ChatTurn[] }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3 max-h-[420px] overflow-y-auto">
      <h3 className="text-sm font-semibold text-slate-200">Live Call Transcript & Tool Traces</h3>
      {turns.length === 0 ? (
        <p className="text-sm text-slate-400">
          Try saying: &ldquo;Mera order ORD-1042 abhi tak deliver nahi hua&rdquo; or &ldquo;Escalate to human agent&rdquo;.
        </p>
      ) : (
        <div className="space-y-3">
          {turns.map((turn) => (
            <div
              key={turn.id}
              className={`rounded-lg p-3 text-sm ${
                turn.role === "user"
                  ? "bg-slate-800/80 border border-slate-700"
                  : "bg-indigo-950/40 border border-indigo-800/50"
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {turn.role === "user" ? "Caller" : "Vaani AI"}
                </span>
                {turn.language && (
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-mono text-sky-300">
                    {turn.language}
                  </span>
                )}
              </div>
              <p className="text-slate-100 leading-relaxed">{turn.text}</p>
              {turn.toolTraces && turn.toolTraces.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {turn.toolTraces.map((trace, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-mono text-emerald-300"
                    >
                      tool:{trace.tool}
                    </span>
                  ))}
                </div>
              )}
              {turn.escalated && (
                <div className="mt-2 inline-block rounded bg-amber-500/20 px-2 py-0.5 text-xs text-amber-300">
                  Escalated to Human Specialist
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

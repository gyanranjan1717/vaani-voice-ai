"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  ChevronDown,
  ChevronRight,
  MessageSquareText,
  User,
  Wrench,
} from "lucide-react";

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
  timestamp?: string;
  toolTraces?: ToolTrace[];
  escalated?: boolean;
}

function ToolTracePill({ trace }: { trace: ToolTrace }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-[11px]">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center gap-1.5 px-2.5 py-1 font-mono text-emerald-300 hover:text-emerald-200 transition-colors"
      >
        <Wrench className="h-3 w-3 shrink-0" />
        <span>{trace.tool}</span>
        {expanded ? (
          <ChevronDown className="h-3 w-3 ml-auto opacity-70" />
        ) : (
          <ChevronRight className="h-3 w-3 ml-auto opacity-70" />
        )}
      </button>
      {expanded && (
        <div className="border-t border-emerald-500/20 px-2.5 py-2 font-mono text-[10px] text-slate-300 space-y-1 bg-slate-950/50 rounded-b-lg overflow-x-auto">
          <div>
            <span className="text-slate-500">args: </span>
            <span className="text-sky-300">{JSON.stringify(trace.args)}</span>
          </div>
          <div>
            <span className="text-slate-500">result: </span>
            <span className="text-emerald-200">{JSON.stringify(trace.result)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function TranscriptFeed({
  turns,
  isProcessing = false,
}: {
  turns: ChatTurn[];
  isProcessing?: boolean;
}) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, isProcessing]);

  return (
    <div className="flex flex-col rounded-2xl border border-slate-800/90 bg-slate-900/50 backdrop-blur-sm shadow-xl shadow-black/20">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-indigo-400" />
          <h3 className="text-sm font-semibold text-slate-100">
            Live Call Transcript &amp; Tool Traces
          </h3>
        </div>
        <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-400">
          {turns.length} {turns.length === 1 ? "turn" : "turns"}
        </span>
      </div>

      <div className="h-[430px] overflow-y-auto p-5 space-y-4">
        {turns.length === 0 && !isProcessing ? (
          <div className="flex h-full flex-col items-center justify-center text-center px-4">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-400">
              <MessageSquareText className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-slate-200">
              Ready for English or Hinglish Support
            </p>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
              Click <span className="text-indigo-300 font-medium">Start Voice Call (VAD)</span> to
              speak with instant barge-in, or click any demo scenario on the right.
            </p>
          </div>
        ) : (
          <>
            {turns.map((turn) => {
              const isUser = turn.role === "user";
              return (
                <div
                  key={turn.id}
                  className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                >
                  {!isUser && (
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
                      <Bot className="h-4 w-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                      isUser
                        ? "bg-slate-800/90 border border-slate-700/80 text-slate-100 rounded-tr-sm"
                        : "bg-indigo-950/35 border border-indigo-500/25 text-slate-100 rounded-tl-sm"
                    }`}
                  >
                    <div className="mb-1.5 flex items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {isUser ? "Caller" : "Vaani AI"}
                      </span>
                      {turn.language && (
                        <span className="rounded-md bg-sky-500/15 border border-sky-500/25 px-1.5 py-0.5 text-[10px] font-mono font-medium text-sky-300">
                          {turn.language}
                        </span>
                      )}
                      {turn.timestamp && (
                        <span className="ml-auto text-[10px] text-slate-500 font-mono">
                          {turn.timestamp}
                        </span>
                      )}
                    </div>

                    <p className="leading-relaxed whitespace-pre-wrap">{turn.text}</p>

                    {turn.toolTraces && turn.toolTraces.length > 0 && (
                      <div className="mt-3 flex flex-col gap-1.5">
                        {turn.toolTraces.map((trace, idx) => (
                          <ToolTracePill key={idx} trace={trace} />
                        ))}
                      </div>
                    )}

                    {turn.escalated && (
                      <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-300">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Escalated to Human Specialist
                      </div>
                    )}
                  </div>

                  {isUser && (
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              );
            })}

            {isProcessing && (
              <div className="flex gap-3 justify-start">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
                  <Bot className="h-4 w-4 animate-pulse" />
                </div>
                <div className="rounded-2xl rounded-tl-sm border border-indigo-500/20 bg-indigo-950/25 px-4 py-3">
                  <div className="flex items-center gap-1.5 text-xs text-indigo-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-400 animate-bounce [animation-delay:-0.3s]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-400 animate-bounce [animation-delay:-0.15s]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-400 animate-bounce" />
                    <span className="ml-1.5 text-slate-400">Thinking &amp; synthesizing audio...</span>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}

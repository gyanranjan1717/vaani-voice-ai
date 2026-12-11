import json
import re
import time
from dataclasses import dataclass, field
from typing import Annotated, Any, TypedDict

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_groq import ChatGroq
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages

from app.agent.tools import AGENT_TOOLS
from app.config import settings

SYSTEM_PROMPT = """You are Vaani, a concise, empathetic Indian customer support Voice AI agent.
Rules:
1. Respond in the user's language (English or natural Hinglish if the user speaks Hinglish).
2. Keep voice responses crisp (1-3 short sentences) so speech synthesis stays fast (<800ms TTFA).
3. Never invent order statuses or refund policies. Always call lookup_order_status first.
4. If the user asks for a human agent, refund dispute, or expresses frustration twice, call escalate_to_human_agent.
"""


class AgentState(TypedDict):
    messages: Annotated[list[BaseMessage], add_messages]
    tool_traces: list[dict[str, Any]]
    escalated: bool


@dataclass
class AgentTurnOutput:
    reply_text: str
    tool_traces: list[dict[str, Any]] = field(default_factory=list)
    escalated: bool = False
    llm_latency_ms: float = 0.0


def _build_graph():
    tools_by_name = {t.name: t for t in AGENT_TOOLS}
    llm = ChatGroq(
        api_key=settings.groq_api_key,
        model=settings.llm_model,
        temperature=0.2,
    ).bind_tools(AGENT_TOOLS)

    def agent_node(state: AgentState) -> dict[str, Any]:
        msgs = [SystemMessage(content=SYSTEM_PROMPT), *state["messages"]]
        response = llm.invoke(msgs)
        return {"messages": [response]}

    def tool_node(state: AgentState) -> dict[str, Any]:
        last_msg = state["messages"][-1]
        traces = list(state.get("tool_traces", []))
        escalated = state.get("escalated", False)
        tool_messages: list[ToolMessage] = []

        for call in getattr(last_msg, "tool_calls", []):
            name = call["name"]
            args = call["args"]
            tool_fn = tools_by_name.get(name)
            result = tool_fn.invoke(args) if tool_fn else {"error": f"Unknown tool: {name}"}
            if name == "escalate_to_human_agent":
                escalated = True
            traces.append({"tool": name, "args": args, "result": result})
            tool_messages.append(
                ToolMessage(content=json.dumps(result), tool_call_id=call["id"])
            )

        return {"messages": tool_messages, "tool_traces": traces, "escalated": escalated}

    def should_continue(state: AgentState) -> str:
        last_msg = state["messages"][-1]
        if getattr(last_msg, "tool_calls", None):
            return "tools"
        return END

    graph = StateGraph(AgentState)
    graph.add_node("agent", agent_node)
    graph.add_node("tools", tool_node)
    graph.add_edge(START, "agent")
    graph.add_conditional_edges("agent", should_continue, {"tools": "tools", END: END})
    graph.add_edge("tools", "agent")
    return graph.compile()


def _deterministic_fallback_turn(user_text: str) -> AgentTurnOutput:
    """Offline deterministic agent for local testing/CI without external API keys."""
    start = time.perf_counter()
    tools_by_name = {t.name: t for t in AGENT_TOOLS}
    traces: list[dict[str, Any]] = []
    escalated = False

    lower = user_text.lower()
    order_match = re.search(r"ord-\d{4}", user_text, re.IGNORECASE)

    if any(w in lower for w in ("human", "supervisor", "manager", "escalate", "refund dispute")):
        oid = order_match.group(0).upper() if order_match else "ORD-UNKNOWN"
        res = tools_by_name["escalate_to_human_agent"].invoke(
            {"order_id": oid, "issue_summary": user_text[:120], "priority": "high"}
        )
        traces.append({"tool": "escalate_to_human_agent", "args": {"order_id": oid}, "result": res})
        escalated = True
        reply = (
            f"I have escalated your request to a human specialist under ticket {res['ticket_id']}. "
            "They will call you back shortly."
        )
    elif any(w in lower for w in ("callback", "call back", "schedule")):
        res = tools_by_name["schedule_callback_slot"].invoke(
            {"customer_phone": "+91-9876543210", "preferred_slot": "4:00 PM IST", "reason": user_text[:80]}
        )
        traces.append({"tool": "schedule_callback_slot", "args": {"preferred_slot": "4:00 PM IST"}, "result": res})
        reply = f"Done! I have scheduled your callback for 4:00 PM IST with ticket {res['ticket_id']}."
    elif order_match:
        oid = order_match.group(0).upper()
        res = tools_by_name["lookup_order_status"].invoke({"order_id": oid})
        traces.append({"tool": "lookup_order_status", "args": {"order_id": oid}, "result": res})
        if res.get("found"):
            reply = (
                f"Order {oid} ({res['item']}) is currently {res['status']} at {res['hub']}. "
                f"Expected delivery is {res['eta']}."
            )
        else:
            reply = f"Order {oid} was not found. Could you please double-check your order ID?"
    else:
        reply = "Namaste! I am Vaani. Please share your order ID like ORD-1042, or tell me how I can help."

    latency = round((time.perf_counter() - start) * 1000, 2)
    return AgentTurnOutput(
        reply_text=reply,
        tool_traces=traces,
        escalated=escalated,
        llm_latency_ms=latency,
    )


async def run_agent_turn(
    user_text: str, history: list[dict[str, str]] | None = None
) -> AgentTurnOutput:
    """Execute one conversational turn through LangGraph (or offline fallback if no API key)."""
    if not settings.groq_api_key:
        return _deterministic_fallback_turn(user_text)

    start = time.perf_counter()
    compiled = _build_graph()
    messages: list[BaseMessage] = []
    for item in history or []:
        role = item.get("role", "user")
        content = item.get("content", "")
        if role == "user":
            messages.append(HumanMessage(content=content))
        elif role == "assistant":
            messages.append(AIMessage(content=content))
    messages.append(HumanMessage(content=user_text))

    final_state = await compiled.ainvoke(
        {"messages": messages, "tool_traces": [], "escalated": False}
    )
    latency = round((time.perf_counter() - start) * 1000, 2)
    reply = str(final_state["messages"][-1].content).strip()
    return AgentTurnOutput(
        reply_text=reply,
        tool_traces=final_state.get("tool_traces", []),
        escalated=final_state.get("escalated", False),
        llm_latency_ms=latency,
    )

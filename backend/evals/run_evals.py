import asyncio
import json
from pathlib import Path
from typing import Any

from app.agent.graph import run_agent_turn

DATASET_PATH = Path(__file__).parent / "dataset.json"


async def evaluate_dataset() -> dict[str, Any]:
    """Run automated Voice AI evaluation suite over English, Hinglish, and escalation cases."""
    cases = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    results: list[dict[str, Any]] = []
    passed = 0

    for case in cases:
        output = await run_agent_turn(case["input"])
        tools_called = [t["tool"] for t in output.tool_traces]
        expected_tool = case["expected_tool"]

        tool_ok = (expected_tool is None and not tools_called) or (expected_tool in tools_called)
        escalation_ok = output.escalated == case["expected_escalation"]
        keyword_ok = all(
            kw.lower() in output.reply_text.lower() for kw in case["expected_keywords"]
        )
        case_pass = tool_ok and escalation_ok and keyword_ok
        if case_pass:
            passed += 1

        results.append(
            {
                "id": case["id"],
                "category": case["category"],
                "passed": case_pass,
                "tool_ok": tool_ok,
                "escalation_ok": escalation_ok,
                "keyword_ok": keyword_ok,
                "latency_ms": output.llm_latency_ms,
            }
        )

    total = len(cases)
    return {
        "total": total,
        "passed": passed,
        "pass_rate": round((passed / total) * 100, 2) if total else 0.0,
        "results": results,
    }


if __name__ == "__main__":
    summary = asyncio.run(evaluate_dataset())
    print(json.dumps(summary, indent=2))

import pytest

from evals.run_evals import evaluate_dataset


@pytest.mark.asyncio
async def test_voice_agent_eval_suite_passes():
    summary = await evaluate_dataset()
    assert summary["total"] >= 6
    assert summary["pass_rate"] == 100.0

from app.agent.tools import escalate_to_human_agent, lookup_order_status, schedule_callback_slot


def test_lookup_order_found():
    res = lookup_order_status.invoke({"order_id": "ord-1042"})
    assert res["found"] is True
    assert res["status"] == "Delayed in Transit"


def test_lookup_order_not_found():
    res = lookup_order_status.invoke({"order_id": "ORD-0000"})
    assert res["found"] is False


def test_schedule_callback():
    res = schedule_callback_slot.invoke(
        {"customer_phone": "+91-9999999999", "preferred_slot": "5:00 PM IST", "reason": "Delay"}
    )
    assert res["scheduled"] is True
    assert res["ticket_id"].startswith("CB-")


def test_human_escalation():
    res = escalate_to_human_agent.invoke(
        {"order_id": "ORD-2089", "issue_summary": "Refund dispute", "priority": "high"}
    )
    assert res["escalated"] is True
    assert res["ticket_id"].startswith("ESC-")

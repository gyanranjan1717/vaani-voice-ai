from datetime import datetime, timezone
from typing import Any

from langchain_core.tools import tool

# Simulated enterprise order/support records (backed by DB in production)
ORDERS_DB: dict[str, dict[str, Any]] = {
    "ORD-1042": {
        "order_id": "ORD-1042",
        "customer": "Aarav Sharma",
        "item": "Noise-Cancelling Headphones",
        "status": "Delayed in Transit",
        "eta": "Tomorrow by 6:00 PM",
        "hub": "Bengaluru Whitefield Hub",
        "refund_eligible": False,
    },
    "ORD-2089": {
        "order_id": "ORD-2089",
        "customer": "Priya Nair",
        "item": "Mechanical Keyboard",
        "status": "Delivered",
        "eta": "Delivered on 10 Dec",
        "hub": "Indiranagar Hub",
        "refund_eligible": True,
    },
    "ORD-3310": {
        "order_id": "ORD-3310",
        "customer": "Rohan Verma",
        "item": "Smartwatch Pro",
        "status": "Out for Delivery",
        "eta": "Today by 8:30 PM",
        "hub": "Koramangala Hub",
        "refund_eligible": False,
    },
}

CALLBACK_SLOTS: list[dict[str, str]] = []
ESCALATION_TICKETS: list[dict[str, str]] = []


@tool
def lookup_order_status(order_id: str) -> dict[str, Any]:
    """Look up live shipment status, ETA, and hub details for an order ID (e.g. ORD-1042)."""
    normalized = order_id.strip().upper()
    if normalized in ORDERS_DB:
        return {"found": True, **ORDERS_DB[normalized]}
    return {
        "found": False,
        "order_id": normalized,
        "message": "Order ID not found. Please verify the ID (format: ORD-XXXX).",
    }


@tool
def schedule_callback_slot(customer_phone: str, preferred_slot: str, reason: str) -> dict[str, Any]:
    """Schedule a support callback slot for a customer in IST."""
    ticket_id = f"CB-{len(CALLBACK_SLOTS) + 101}"
    record = {
        "ticket_id": ticket_id,
        "customer_phone": customer_phone,
        "preferred_slot": preferred_slot,
        "reason": reason,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    CALLBACK_SLOTS.append(record)
    return {"scheduled": True, **record}


@tool
def escalate_to_human_agent(order_id: str, issue_summary: str, priority: str = "high") -> dict[str, Any]:
    """Escalate an unresolved, angry, or refund-dispute conversation to a live human specialist."""
    ticket_id = f"ESC-{len(ESCALATION_TICKETS) + 501}"
    record = {
        "ticket_id": ticket_id,
        "order_id": order_id.strip().upper(),
        "issue_summary": issue_summary,
        "priority": priority,
        "status": "Queued for Human Specialist",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    ESCALATION_TICKETS.append(record)
    return {"escalated": True, **record}


AGENT_TOOLS = [lookup_order_status, schedule_callback_slot, escalate_to_human_agent]

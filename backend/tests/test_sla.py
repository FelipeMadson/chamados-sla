from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app.models import Ticket
from app.services.sla import deadline, sla


def test_sla() -> None:
    start = datetime(2026, 1, 1, tzinfo=UTC)
    due = deadline(start, "alta")
    ticket = Ticket(priority="alta", deadline=due)
    assert sla(ticket, start) == {"seconds_remaining": 14400, "state": "no_prazo"}
    assert sla(ticket, due - timedelta(hours=1))["state"] == "em_risco"
    assert sla(ticket, due)["state"] == "estourado"
    ticket.closed = due - timedelta(hours=2)
    assert sla(ticket, due + timedelta(days=1))["seconds_remaining"] == 7200


@pytest.mark.parametrize(
    ("priority", "hours"), [("alta", 4), ("media", 24), ("baixa", 72)]
)
def test_sla_boundaries(priority: Any, hours: int) -> None:
    now = datetime.now(UTC)
    due = deadline(now, priority)
    assert due == now + timedelta(hours=hours)
    ticket = Ticket(priority=priority, deadline=due)
    risk = due - timedelta(hours=hours / 4)
    assert sla(ticket, risk - timedelta(seconds=1))["state"] == "no_prazo"
    assert sla(ticket, risk)["state"] == "em_risco"
    assert sla(ticket, due)["state"] == "estourado"
    ticket.closed = due + timedelta(seconds=10)
    assert sla(ticket, due + timedelta(days=2))["seconds_remaining"] == -10


def test_closed_ticket_is_never_at_risk() -> None:
    start = datetime(2026, 1, 1, tzinfo=UTC)
    due = deadline(start, "alta")
    ticket = Ticket(priority="alta", deadline=due)
    ticket.closed = due - timedelta(minutes=30)
    assert sla(ticket, due + timedelta(days=1))["state"] == "no_prazo"
    ticket.closed = due + timedelta(minutes=1)
    assert sla(ticket, due + timedelta(days=1))["state"] == "estourado"

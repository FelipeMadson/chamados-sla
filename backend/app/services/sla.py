from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from fastapi import Depends

from ..models import Ticket

Priority = Literal["alta", "media", "baixa"]
HOURS = {"alta": 4, "media": 24, "baixa": 72}


def sla(ticket: Ticket, now: datetime) -> dict[str, int | str]:
    remaining = int((ticket.deadline - (ticket.closed or now)).total_seconds())
    state = "no_prazo"
    if (ticket.closed or now) >= ticket.deadline:
        state = "estourado"
    elif ticket.closed is None and remaining <= HOURS[ticket.priority] * 3600 / 4:
        state = "em_risco"
    return {"seconds_remaining": remaining, "state": state}


def deadline(opened: datetime, priority: Priority) -> datetime:
    return opened + timedelta(hours=HOURS[priority])


def clock() -> datetime:
    return datetime.now(UTC)


Now = Annotated[datetime, Depends(clock)]

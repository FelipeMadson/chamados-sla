from datetime import datetime
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Event, Ticket, User
from ..schemas import TicketView
from .sla import sla


def get_ticket(db: Session, ticket_id: UUID, user: User, lock: bool = False) -> Ticket:
    stmt = select(Ticket).where(Ticket.id == ticket_id)
    if user.role == "solicitante":
        stmt = stmt.where(Ticket.owner == user.id)
    found = db.scalar(stmt.with_for_update() if lock else stmt)
    if found is None:
        raise HTTPException(404, "Chamado não encontrado")
    return found


def add_event(
    db: Session,
    ticket: Ticket,
    user: User,
    kind: str,
    now: datetime,
    **data: object,
) -> Event:
    event = Event(ticket=ticket.id, actor=user.id, kind=kind, at=now, data=data)
    db.add(event)
    db.flush()
    return event


def view(ticket: Ticket, now: datetime) -> TicketView:
    return TicketView.model_validate(
        {
            **{
                column.name: getattr(ticket, column.name)
                for column in Ticket.__table__.columns
            },
            "sla": sla(ticket, now),
        }
    )


TRANSITIONS = {
    "assign": {"aberto": "atribuido"},
    "reply": {"atribuido": "respondido", "respondido": "respondido"},
    "close": {"respondido": "encerrado"},
    "review": {"atribuido": "atribuido", "respondido": "respondido"},
}


def transition(ticket: Ticket, user: User, action: str) -> None:
    next_state = TRANSITIONS[action].get(ticket.status)
    if next_state is None or (action != "assign" and ticket.assignee != user.id):
        raise HTTPException(409, "Chamado indisponível para esta ação")
    if action != "review":
        ticket.status = next_state


def record_reply(
    db: Session, ticket: Ticket, user: User, now: datetime, text: str
) -> None:
    transition(ticket, user, "reply")
    add_event(db, ticket, user, "resposta", now, text=text)

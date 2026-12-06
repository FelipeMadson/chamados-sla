from typing import Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query
from sqlalchemy import select

from ...config import Config
from ...db import DB
from ...models import Event, Ticket
from ...schemas import EventView, OpenTicket, Reply, TicketView
from ...security import Actor, Agent
from ...services.sla import Now, deadline
from ...services.tickets import add_event, get_ticket, record_reply, transition, view
from ...services.webhook import notify

router = APIRouter()


@router.post("/tickets", response_model=TicketView, status_code=201)
def open_ticket(payload: OpenTicket, db: DB, user: Actor, now: Now) -> TicketView:
    if user.role != "solicitante":
        raise HTTPException(403, "Acesso restrito a solicitantes")
    ticket = Ticket(
        owner=user.id,
        title=payload.title,
        description=payload.description,
        priority=payload.priority,
        created=now,
        deadline=deadline(now, payload.priority),
    )
    db.add(ticket)
    db.flush()
    add_event(db, ticket, user, "aberto", now)
    db.commit()
    return view(ticket, now)


@router.get("/tickets", response_model=list[TicketView])
def queue(
    db: DB,
    user: Actor,
    now: Now,
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0, le=10000),
    status: Literal["aberto", "atribuido", "respondido", "encerrado"] | None = None,
) -> list[TicketView]:
    stmt = select(Ticket)
    if user.role == "solicitante":
        stmt = stmt.where(Ticket.owner == user.id)
    if status is not None:
        stmt = stmt.where(Ticket.status == status)
    return [
        view(ticket, now)
        for ticket in db.scalars(
            stmt.order_by(
                (Ticket.status == "encerrado").asc(), Ticket.deadline, Ticket.id
            )
            .offset(offset)
            .limit(limit)
        )
    ]


@router.get("/tickets/{ticket_id}", response_model=TicketView)
def detail(ticket_id: UUID, db: DB, user: Actor, now: Now) -> TicketView:
    return view(get_ticket(db, ticket_id, user), now)


@router.get("/tickets/{ticket_id}/events", response_model=list[EventView])
def history(
    ticket_id: UUID,
    db: DB,
    user: Actor,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0, le=10000),
) -> list[EventView]:
    get_ticket(db, ticket_id, user)
    stmt = select(Event).where(Event.ticket == ticket_id)
    if user.role == "solicitante":
        stmt = stmt.where(Event.kind.not_in(["sugestao", "decisao"]))
    return [
        EventView.model_validate(event)
        for event in db.scalars(stmt.order_by(Event.id).offset(offset).limit(limit))
    ]


@router.post("/tickets/{ticket_id}/assign", response_model=TicketView)
def assign(ticket_id: UUID, db: DB, user: Agent, now: Now) -> TicketView:
    ticket = get_ticket(db, ticket_id, user, lock=True)
    transition(ticket, user, "assign")
    ticket.assignee = user.id
    add_event(db, ticket, user, "atribuido", now)
    db.commit()
    return view(ticket, now)


@router.post("/tickets/{ticket_id}/reply", response_model=TicketView)
def reply(ticket_id: UUID, payload: Reply, db: DB, user: Agent, now: Now) -> TicketView:
    ticket = get_ticket(db, ticket_id, user, lock=True)
    record_reply(db, ticket, user, now, payload.text)
    db.commit()
    return view(ticket, now)


@router.post("/tickets/{ticket_id}/close", response_model=TicketView)
def close(
    ticket_id: UUID,
    db: DB,
    user: Agent,
    now: Now,
    tasks: BackgroundTasks,
    config: Config,
) -> TicketView:
    ticket = get_ticket(db, ticket_id, user, lock=True)
    transition(ticket, user, "close")
    ticket.closed = now
    add_event(db, ticket, user, "encerrado", now)
    db.commit()
    tasks.add_task(notify, config, ticket.id, now)
    return view(ticket, now)

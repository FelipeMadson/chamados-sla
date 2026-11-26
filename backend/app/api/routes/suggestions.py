import logging
from uuid import UUID

import httpx
from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from ...db import DB
from ...models import Event
from ...schemas import Decision, EventView, SuggestionResult
from ...security import Agent
from ...services.sla import Now
from ...services.suggestions import Provider, search_articles
from ...services.tickets import add_event, get_ticket, record_reply, transition

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/tickets/{ticket_id}/suggestions", response_model=SuggestionResult)
def suggest(
    ticket_id: UUID, db: DB, user: Agent, now: Now, provider: Provider
) -> SuggestionResult:
    ticket = get_ticket(db, ticket_id, user)
    transition(ticket, user, "review")
    sources = search_articles(db, ticket.title, 1, match_any=True)
    if not sources:
        return SuggestionResult(status="sem_fonte")
    source = sources[0]
    source_data = {
        "article_id": source.id,
        "article_title": source.title,
        "category": source.category,
    }
    title, description = ticket.title, ticket.description
    db.expunge(source)
    db.rollback()
    try:
        draft = provider.suggest(title, description, source)
    except (httpx.HTTPError, ValueError, IndexError, KeyError, TypeError):
        logger.warning("Provedor de sugestões indisponível")
        return SuggestionResult(status="indisponivel")
    ticket = get_ticket(db, ticket_id, user, lock=True)
    transition(ticket, user, "review")
    event = add_event(
        db,
        ticket,
        user,
        "sugestao",
        now,
        text=draft,
        simulada=provider.simulated,
        **source_data,
    )
    db.commit()
    return SuggestionResult(status="ok", suggestion=EventView.model_validate(event))


@router.post(
    "/tickets/{ticket_id}/suggestions/{suggestion_id}/decision",
    response_model=EventView,
)
def decide(
    ticket_id: UUID,
    suggestion_id: int,
    payload: Decision,
    db: DB,
    user: Agent,
    now: Now,
) -> EventView:
    ticket = get_ticket(db, ticket_id, user, lock=True)
    transition(ticket, user, "review")
    original = db.scalar(
        select(Event).where(
            Event.id == suggestion_id,
            Event.ticket == ticket_id,
            Event.kind == "sugestao",
        )
    )
    if original is None:
        raise HTTPException(404, "Sugestão não encontrada")
    existing = db.scalar(
        select(Event.id).where(
            Event.ticket == ticket_id,
            Event.kind == "decisao",
            Event.data["suggestion_id"].as_integer() == suggestion_id,
        )
    )
    if existing is not None:
        raise HTTPException(409, "Sugestão já revisada")
    if (payload.text is not None) != (payload.decision == "editada"):
        raise HTTPException(422, "Somente a decisão editada exige texto")
    final = payload.text
    if payload.decision == "aceita":
        final = str(original.data["text"])
    event = add_event(
        db,
        ticket,
        user,
        "decisao",
        now,
        suggestion_id=suggestion_id,
        decision=payload.decision,
        text=final,
    )
    if final is not None:
        record_reply(db, ticket, user, now, final)
    db.commit()
    return EventView.model_validate(event)

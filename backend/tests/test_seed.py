import os
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from app.models import Ticket, User
from app.seed import TICKETS, seed_tickets
from app.services.sla import sla


def test_seed_is_idempotent_and_has_risk_states(demo: Any) -> None:
    engine = create_engine(os.environ["TEST_DATABASE_URL"])
    now = datetime.now(UTC)
    with Session(engine) as db:
        db.add(User(login="solicitante.demo", role="solicitante", password="x"))
        db.commit()
        seed_tickets(db, now)
        db.commit()
        seed_tickets(db, now)
        db.commit()
        tickets = db.scalars(select(Ticket)).all()
        assert db.scalar(select(func.count(Ticket.id))) == len(TICKETS)
        states = [sla(t, now)["state"] for t in tickets]
    engine.dispose()
    assert "estourado" in states
    assert states.count("em_risco") >= 1
    assert "no_prazo" in states

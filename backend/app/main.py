import hashlib
import logging
import re
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

import httpx
import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    HTTPException,
    Query,
    Request,
    Response,
)
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import String, create_engine, func, literal_column, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from .models import Article, Event, LoginBucket, Ticket, User
from .services import (
    LLMProvider,
    MockProvider,
    Priority,
    Settings,
    deadline,
    signed_payload,
    sla,
)

logger = logging.getLogger(__name__)
bearer = HTTPBearer(auto_error=False)
hasher = PasswordHasher()
Short = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)
]
Long = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)
]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Login(Input):
    login: str = Field(min_length=1, max_length=80, examples=["solicitante.demo"])
    password: str = Field(min_length=1, max_length=128, repr=False)


class OpenTicket(Input):
    title: Short = Field(examples=["Erro no acesso à VPN"])
    description: Long = Field(examples=["O cliente VPN informa que a sessão expirou."])
    priority: Priority


class Reply(Input):
    text: Long = Field(examples=["Reconecte a VPN e confirme a nova sessão."])


class Decision(Input):
    decision: Literal["aceita", "editada", "descartada"]
    text: Long | None = None


class TicketView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    owner: UUID
    assignee: UUID | None
    title: str
    description: str
    priority: Priority
    status: Literal["aberto", "atribuido", "respondido", "encerrado"]
    created: datetime
    deadline: datetime
    closed: datetime | None
    sla: dict[str, int | str]


class ArticleView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    category: str
    body: str


class EventView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    kind: str
    actor: UUID
    at: datetime
    data: dict[str, object]


class TokenView(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = 900
    role: str


def clock() -> datetime:
    return datetime.now(UTC)


Now = Annotated[datetime, Depends(clock)]


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings or Settings()  # type: ignore[call-arg]
    engine = create_engine(
        config.database_url, pool_pre_ping=True, hide_parameters=True
    )
    secret = config.jwt_secret.get_secret_value()
    dummy_hash = hasher.hash(secret)
    provider = (
        LLMProvider(config.llm_api_key.get_secret_value(), config.llm_model)
        if config.llm_api_key and config.llm_model
        else MockProvider()
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            engine.dispose()

    app = FastAPI(
        title="Chamados SLA",
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.middleware("http")
    async def secure_headers(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        try:
            response = await call_next(request)
        except Exception:  # noqa: BLE001 - sanitize errors at the HTTP boundary
            logger.error("Falha interna na API")
            response = JSONResponse({"detail": "Falha interna"}, status_code=500)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = (
            "default-src 'none'; frame-ancestors 'none'"
        )
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        return JSONResponse(
            {
                "detail": "Dados inválidos",
                "fields": [
                    {"loc": error["loc"], "type": error["type"]}
                    for error in exc.errors()
                ],
            },
            status_code=422,
        )

    def session() -> Iterator[Session]:
        with Session(engine, expire_on_commit=False) as db:
            yield db

    DB = Annotated[Session, Depends(session)]

    def current(
        db: DB, auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
    ) -> User:
        error = HTTPException(
            401, "Autenticação necessária", headers={"WWW-Authenticate": "Bearer"}
        )
        if not auth or len(auth.credentials) > 2048:
            raise error
        try:
            claims = jwt.decode(
                auth.credentials,
                secret,
                algorithms=["HS256"],
                audience="chamados-sla",
                issuer="chamados-sla",
                options={"require": ["sub", "exp", "iat"]},
            )
            user_id = UUID(claims["sub"])
        except (jwt.InvalidTokenError, ValueError) as exc:
            raise error from exc
        user = db.get(User, user_id)
        if not user or user.role not in {"solicitante", "atendente"}:
            raise error
        return user

    Actor = Annotated[User, Depends(current)]

    def agent(user: Actor) -> User:
        if user.role != "atendente":
            raise HTTPException(403, "Acesso restrito a atendentes")
        return user

    Agent = Annotated[User, Depends(agent)]

    def get_ticket(
        db: Session, ticket_id: UUID, user: User, lock: bool = False
    ) -> Ticket:
        stmt = select(Ticket).where(Ticket.id == ticket_id)
        if user.role == "solicitante":
            stmt = stmt.where(Ticket.owner == user.id)
        found = db.scalar(stmt.with_for_update() if lock else stmt)
        if found is None:
            raise HTTPException(404, "Chamado não encontrado")
        return found

    def owned_assignment(ticket: Ticket, user: User, states: set[str]) -> None:
        if ticket.assignee != user.id or ticket.status not in states:
            raise HTTPException(409, "Chamado indisponível para esta ação")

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

    def search_articles(
        db: Session, term: str, limit: int, *, match_any: bool = False
    ) -> list[Article]:
        language = literal_column("'portuguese'", type_=String())
        vector = func.to_tsvector(language, Article.title + " " + Article.body)
        if match_any:
            words = re.findall(r"[^\W_]+", term)[:16]
            query = func.websearch_to_tsquery(
                language, " OR ".join(f'"{word}"' for word in words)
            )
        else:
            query = func.plainto_tsquery(language, term)
        return list(
            db.scalars(
                select(Article)
                .where(vector.bool_op("@@")(query))
                .order_by(func.ts_rank(vector, query).desc(), Article.id)
                .limit(limit)
            )
        )

    def notify(ticket_id: UUID, closed: datetime) -> None:
        if config.webhook_url is None or config.webhook_secret is None:
            return
        body, headers = signed_payload(
            {
                "event": "chamado.encerrado",
                "ticket_id": str(ticket_id),
                "closed_at": closed.isoformat(),
            },
            int(datetime.now(UTC).timestamp()),
            config.webhook_secret.get_secret_value(),
        )
        try:
            httpx.post(
                str(config.webhook_url), content=body, headers=headers, timeout=2
            ).raise_for_status()
        except httpx.HTTPError:
            logger.warning("Falha na entrega do webhook de encerramento")

    @app.get("/health")
    def health(db: DB) -> dict[str, str]:
        from sqlalchemy.exc import SQLAlchemyError

        try:
            db.execute(select(1))
        except SQLAlchemyError as exc:
            raise HTTPException(503, "Banco indisponível") from exc
        return {"status": "ok"}

    @app.post("/api/v1/auth/login", response_model=TokenView)
    def login(payload: Login, request: Request, db: DB, now: Now) -> TokenView:
        from sqlalchemy import delete

        window = int(now.timestamp()) // 60
        peer = request.client.host if request.client else "unknown"
        key = hashlib.sha256(peer.encode()).hexdigest()
        db.execute(delete(LoginBucket).where(LoginBucket.window < window - 2))
        stmt = insert(LoginBucket).values(key=key, window=window, attempts=1)
        attempts = db.scalar(
            stmt.on_conflict_do_update(
                index_elements=[LoginBucket.key, LoginBucket.window],
                set_={"attempts": LoginBucket.attempts + 1},
            ).returning(LoginBucket.attempts)
        )
        db.commit()
        if attempts is not None and attempts > 8:
            raise HTTPException(
                429,
                "Limite de tentativas atingido",
                headers={"Retry-After": str(60 - int(now.timestamp()) % 60)},
            )
        user = db.scalar(select(User).where(User.login == payload.login))
        try:
            valid: bool = hasher.verify(
                user.password if user else dummy_hash, payload.password
            )
        except VerificationError:
            valid = False
        if not valid or user is None:
            raise HTTPException(401, "Credenciais inválidas")
        token = jwt.encode(
            {
                "sub": str(user.id),
                "iat": now,
                "exp": now + timedelta(minutes=15),
                "iss": "chamados-sla",
                "aud": "chamados-sla",
            },
            secret,
            algorithm="HS256",
        )
        return TokenView(access_token=token, role=user.role)

    @app.post("/api/v1/tickets", response_model=TicketView, status_code=201)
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

    @app.get("/api/v1/tickets", response_model=list[TicketView])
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
                stmt.order_by(Ticket.deadline, Ticket.id).offset(offset).limit(limit)
            )
        ]

    @app.get("/api/v1/tickets/{ticket_id}", response_model=TicketView)
    def detail(ticket_id: UUID, db: DB, user: Actor, now: Now) -> TicketView:
        return view(get_ticket(db, ticket_id, user), now)

    @app.get("/api/v1/tickets/{ticket_id}/events", response_model=list[EventView])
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

    @app.post("/api/v1/tickets/{ticket_id}/assign", response_model=TicketView)
    def assign(ticket_id: UUID, db: DB, user: Agent, now: Now) -> TicketView:
        ticket = get_ticket(db, ticket_id, user, lock=True)
        if ticket.status != "aberto":
            raise HTTPException(409, "Chamado já atribuído")
        ticket.status, ticket.assignee = "atribuido", user.id
        add_event(db, ticket, user, "atribuido", now)
        db.commit()
        return view(ticket, now)

    def record_reply(
        db: Session, ticket: Ticket, user: User, now: datetime, text: str
    ) -> None:
        ticket.status = "respondido"
        add_event(db, ticket, user, "resposta", now, text=text)

    @app.post("/api/v1/tickets/{ticket_id}/reply", response_model=TicketView)
    def reply(
        ticket_id: UUID, payload: Reply, db: DB, user: Agent, now: Now
    ) -> TicketView:
        ticket = get_ticket(db, ticket_id, user, lock=True)
        owned_assignment(ticket, user, {"atribuido", "respondido"})
        record_reply(db, ticket, user, now, payload.text)
        db.commit()
        return view(ticket, now)

    @app.post("/api/v1/tickets/{ticket_id}/close", response_model=TicketView)
    def close(
        ticket_id: UUID, db: DB, user: Agent, now: Now, tasks: BackgroundTasks
    ) -> TicketView:
        ticket = get_ticket(db, ticket_id, user, lock=True)
        owned_assignment(ticket, user, {"respondido"})
        ticket.status, ticket.closed = "encerrado", now
        add_event(db, ticket, user, "encerrado", now)
        db.commit()
        tasks.add_task(notify, ticket.id, now)
        return view(ticket, now)

    @app.get("/api/v1/articles", response_model=list[ArticleView])
    def articles(
        db: DB, user: Agent, q: str = Query(min_length=1, max_length=160)
    ) -> list[Article]:
        return search_articles(db, q, 20)

    @app.post(
        "/api/v1/tickets/{ticket_id}/suggestions", response_model=EventView | None
    )
    def suggest(ticket_id: UUID, db: DB, user: Agent, now: Now) -> EventView | None:
        ticket = get_ticket(db, ticket_id, user)
        owned_assignment(ticket, user, {"atribuido", "respondido"})
        sources = search_articles(db, ticket.title, 1, match_any=True)
        if not sources:
            return None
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
            return None
        ticket = get_ticket(db, ticket_id, user, lock=True)
        owned_assignment(ticket, user, {"atribuido", "respondido"})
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
        return EventView.model_validate(event)

    @app.post(
        "/api/v1/tickets/{ticket_id}/suggestions/{suggestion_id}/decision",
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
        owned_assignment(ticket, user, {"atribuido", "respondido"})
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

    return app

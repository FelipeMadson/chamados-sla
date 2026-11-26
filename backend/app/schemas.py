from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from .services.sla import Priority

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


class SuggestionResult(BaseModel):
    status: Literal["ok", "sem_fonte", "indisponivel"]
    suggestion: EventView | None = None

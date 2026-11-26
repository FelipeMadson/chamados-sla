import hashlib
import hmac
import os
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import httpx
import pytest
from argon2 import PasswordHasher
from fastapi.testclient import TestClient
from pydantic import AnyHttpUrl, SecretStr
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.main import clock, create_app
from app.models import Article, Base, Ticket, User
from app.seed import ARTICLES
from app.services import MockProvider, Settings, deadline, signed_payload, sla


@pytest.fixture
def webhook_key() -> str:
    return secrets.token_urlsafe(48)


@pytest.fixture
def demo(webhook_key: str, monkeypatch: pytest.MonkeyPatch) -> Any:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL deve apontar para um PostgreSQL descartável")
    engine = create_engine(url)
    Base.metadata.create_all(engine)
    users = []
    password = secrets.token_urlsafe(24)
    password_hash = PasswordHasher().hash(password)
    with Session(engine, expire_on_commit=False) as db:
        for role in ("solicitante", "solicitante", "atendente"):
            user = User(login=str(uuid4()), role=role, password=password_hash)
            db.add(user)
            users.append(user)
        db.add(
            Article(title=ARTICLES[0][0], category=ARTICLES[0][1], body=ARTICLES[0][2])
        )
        db.commit()
    monkeypatch.setattr(
        httpx,
        "post",
        lambda *args, **kwargs: httpx.Response(
            204, request=httpx.Request("POST", "https://webhook.invalid")
        ),
    )
    app = create_app(
        Settings(
            database_url=url,
            jwt_secret=SecretStr(secrets.token_urlsafe(48)),
            webhook_url=AnyHttpUrl("https://webhook.invalid"),
            webhook_secret=SecretStr(webhook_key),
        )
    )
    now = datetime.now(UTC)
    app.dependency_overrides[clock] = lambda: now
    with TestClient(app) as client:
        headers = []
        for user in users:
            result = client.post(
                "/api/v1/auth/login", json={"login": user.login, "password": password}
            )
            assert result.status_code == 200, result.text
            headers.append({"Authorization": f"Bearer {result.json()['access_token']}"})
        yield client, *headers
    Base.metadata.drop_all(engine)
    engine.dispose()


def create_ticket(
    client: TestClient, headers: dict[str, str], title: str = "VPN"
) -> str:
    response = client.post(
        "/api/v1/tickets",
        headers=headers,
        json={
            "title": title,
            "description": "Detalhes do chamado",
            "priority": "alta",
        },
    )
    assert response.status_code == 201, response.text
    ticket_id: str = response.json()["id"]
    return f"/api/v1/tickets/{ticket_id}"


def test_isolation(demo: Any) -> None:
    client, owner, other, agent = demo
    url = create_ticket(client, owner)
    assert client.get(url, headers=other).status_code == 404
    assert client.get(url + "/events", headers=other).status_code == 404
    assert client.get("/api/v1/tickets", headers=other).json() == []
    assert client.post(url + "/assign", headers=owner).status_code == 403
    assert client.get(url, headers=agent).status_code == 200


def test_approval(demo: Any) -> None:
    client, owner, _, agent = demo
    url = create_ticket(client, owner)
    assert client.post(url + "/close", headers=agent).status_code == 409
    assert client.post(url + "/assign", headers=agent).status_code == 200
    result = client.post(url + "/suggestions", headers=agent)
    assert result.status_code == 200, result.text
    draft = result.json()
    assert draft["data"]["simulada"]
    assert draft["data"]["article_title"] == "VPN"
    assert [
        event["kind"] for event in client.get(url + "/events", headers=owner).json()
    ] == [
        "aberto",
        "atribuido",
    ]
    decision = f"{url}/suggestions/{draft['id']}/decision"
    response = client.post(
        decision, headers=agent, json={"decision": "editada", "text": "Resposta final"}
    )
    assert response.status_code == 200, response.text
    assert (
        client.get(url + "/events", headers=owner).json()[-1]["data"]["text"]
        == "Resposta final"
    )
    assert (
        client.post(decision, headers=agent, json={"decision": "aceita"}).status_code
        == 409
    )
    assert client.post(url + "/close", headers=agent).json()["status"] == "encerrado"


def test_fallback(demo: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    client, owner, _, agent = demo
    unmatched = create_ticket(client, owner, "xilofone")
    assert client.post(unmatched + "/assign", headers=agent).status_code == 200
    assert client.post(unmatched + "/suggestions", headers=agent).json() is None
    matched = create_ticket(client, owner)
    assert client.post(matched + "/assign", headers=agent).status_code == 200

    def fail(*args: object) -> str:
        raise httpx.ReadTimeout("timeout")

    monkeypatch.setattr(MockProvider, "suggest", fail)
    assert client.post(matched + "/suggestions", headers=agent).json() is None
    assert (
        client.post(
            matched + "/reply", headers=agent, json={"text": "Manual"}
        ).status_code
        == 200
    )


def test_sla() -> None:
    start = datetime(2026, 1, 1, tzinfo=UTC)
    due = deadline(start, "alta")
    ticket = Ticket(priority="alta", deadline=due)
    assert sla(ticket, start) == {"seconds_remaining": 14400, "state": "no_prazo"}
    assert sla(ticket, due - timedelta(hours=1))["state"] == "em_risco"
    assert sla(ticket, due)["state"] == "estourado"
    ticket.closed = due - timedelta(hours=2)
    assert sla(ticket, due + timedelta(days=1))["seconds_remaining"] == 7200


def test_signature() -> None:
    key = secrets.token_urlsafe(32)
    body, headers = signed_payload({"event": "chamado.encerrado"}, 123, key)
    expected = hmac.digest(key.encode(), b"123." + body, hashlib.sha256).hex()
    assert headers["X-SLA-Signature"] == f"sha256={expected}"
    assert headers["X-SLA-Timestamp"] == "123"
    assert signed_payload({"event": "chamado.aberto"}, 123, key)[1] != headers


def test_webhook_on_close(
    demo: Any, webhook_key: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    client, owner, _, agent = demo
    url = create_ticket(client, owner)
    assert client.post(url + "/assign", headers=agent).status_code == 200
    assert (
        client.post(
            url + "/reply", headers=agent, json={"text": "Resolvido"}
        ).status_code
        == 200
    )
    deliveries: list[tuple[bytes, dict[str, str]]] = []

    def unavailable(
        url: str, *, content: bytes, headers: dict[str, str], timeout: int
    ) -> httpx.Response:
        assert timeout == 2
        deliveries.append((content, headers))
        raise httpx.ReadTimeout("timeout")

    monkeypatch.setattr(httpx, "post", unavailable)
    assert client.post(url + "/close", headers=agent).status_code == 200
    assert client.get(url, headers=owner).json()["status"] == "encerrado"
    assert client.post(url + "/close", headers=agent).status_code == 409
    [(body, headers)] = deliveries
    message = headers["X-SLA-Timestamp"].encode() + b"." + body
    expected = (
        "sha256=" + hmac.digest(webhook_key.encode(), message, hashlib.sha256).hex()
    )
    assert hmac.compare_digest(expected, headers["X-SLA-Signature"])

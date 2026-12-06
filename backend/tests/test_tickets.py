import os
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.models import User
from tests.helpers import create_ticket


def test_isolation(demo: Any) -> None:
    client, owner, other, agent = demo
    url = create_ticket(client, owner)
    assert client.get(url, headers=other).status_code == 404
    assert client.get(url + "/events", headers=other).status_code == 404
    assert client.get("/api/v1/tickets", headers=other).json() == []
    assert client.post(url + "/assign", headers=owner).status_code == 403
    assert client.get(url, headers=agent).status_code == 200


@pytest.mark.parametrize(
    ("action", "body"),
    [
        ("assign", None),
        ("reply", {"text": "Resposta"}),
        ("close", None),
        ("suggestions", None),
    ],
)
def test_requester_cannot_mutate(
    demo: Any, action: str, body: dict[str, str] | None
) -> None:
    client, owner, _, _ = demo
    url = create_ticket(client, owner)
    assert client.post(f"{url}/{action}", headers=owner, json=body).status_code == 403


@pytest.mark.parametrize(
    ("action", "body"),
    [
        ("assign", None),
        ("reply", {"text": "Resposta"}),
        ("close", None),
        ("suggestions", None),
    ],
)
def test_closed_ticket(demo: Any, action: str, body: dict[str, str] | None) -> None:
    client, owner, _, agent = demo
    url = create_ticket(client, owner)
    assert client.post(url + "/assign", headers=agent).status_code == 200
    assert (
        client.post(url + "/reply", headers=agent, json={"text": "Final"}).status_code
        == 200
    )
    assert client.post(url + "/close", headers=agent).status_code == 200
    assert client.post(f"{url}/{action}", headers=agent, json=body).status_code == 409


def test_assignment_and_pagination(demo: Any, jwt_key: str) -> None:
    import jwt
    from sqlalchemy import select

    client, owner, _, agent = demo
    first = create_ticket(client, owner)
    second = create_ticket(client, owner)
    assert client.post(first + "/assign", headers=agent).status_code == 200
    assert client.post(first + "/assign", headers=agent).status_code == 409
    engine = create_engine(os.environ["TEST_DATABASE_URL"])
    with Session(engine) as db:
        agents = list(db.scalars(select(User).where(User.role == "atendente")))
    engine.dispose()
    assigned = client.get(first, headers=agent).json()["assignee"]
    other = next(user for user in agents if str(user.id) != assigned)
    now = datetime.now(UTC)
    token = jwt.encode(
        {
            "sub": str(other.id),
            "iat": now,
            "exp": now + timedelta(minutes=5),
            "iss": "chamados-sla",
            "aud": "chamados-sla",
        },
        jwt_key,
        algorithm="HS256",
    )
    assert (
        client.post(
            first + "/reply",
            headers={"Authorization": f"Bearer {token}"},
            json={"text": "Resposta"},
        ).status_code
        == 409
    )
    base = "/api/v1/tickets"
    assert (
        client.get(base + "?status=aberto", headers=agent).json()[0]["id"]
        == second.split("/")[-1]
    )
    all_tickets = client.get(base, headers=agent).json()
    assert len(all_tickets) == 2
    assert (
        client.get(base + "?limit=1&offset=1", headers=agent).json() == all_tickets[1:]
    )


def test_role_and_articles(demo: Any) -> None:
    client, owner, _, agent = demo
    assert client.get("/api/v1/articles?q=VPN", headers=owner).status_code == 403
    assert (
        client.get("/api/v1/articles?q=VPN", headers=agent).json()[0]["title"] == "VPN"
    )
    assert (
        client.post(
            "/api/v1/tickets",
            headers=agent,
            json={
                "title": "VPN",
                "description": "Acesso",
                "priority": "alta",
            },
        ).status_code
        == 403
    )


@pytest.mark.parametrize(
    "overrides",
    [
        {"title": "x" * 161},
        {"description": "x" * 4001},
        {"priority": "critica"},
        {"unknown": "x"},
    ],
)
def test_ticket_validation(demo: Any, overrides: dict[str, str]) -> None:
    client, owner, _, _ = demo
    payload = {"title": "VPN", "description": "Acesso", "priority": "alta", **overrides}
    assert (
        client.post("/api/v1/tickets", headers=owner, json=payload).status_code == 422
    )


def test_queue_lists_open_before_closed(demo: Any) -> None:
    client, owner, _, agent = demo
    closed = create_ticket(client, owner)
    assert client.post(closed + "/assign", headers=agent).status_code == 200
    reply = {"text": "Final"}
    assert client.post(closed + "/reply", headers=agent, json=reply).status_code == 200
    assert client.post(closed + "/close", headers=agent).status_code == 200
    low = client.post(
        "/api/v1/tickets",
        headers=owner,
        json={"title": "Baixa", "description": "Detalhes", "priority": "baixa"},
    )
    assert low.status_code == 201, low.text
    queue = client.get("/api/v1/tickets", headers=agent).json()
    assert [item["status"] for item in queue] == ["aberto", "encerrado"]
    assert queue[0]["id"] == low.json()["id"]

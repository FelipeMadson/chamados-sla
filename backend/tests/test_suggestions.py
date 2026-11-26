from typing import Any

import httpx
import pytest
from pydantic import SecretStr

from app.config import Settings
from app.models import Article
from app.services.suggestions import MockProvider
from tests.helpers import create_ticket


def test_approval(demo: Any) -> None:
    client, owner, _, agent = demo
    url = create_ticket(client, owner)
    assert client.post(url + "/close", headers=agent).status_code == 409
    assert client.post(url + "/assign", headers=agent).status_code == 200
    result = client.post(url + "/suggestions", headers=agent)
    assert result.status_code == 200, result.text
    assert result.json()["status"] == "ok"
    draft = result.json()["suggestion"]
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
    assert client.post(unmatched + "/suggestions", headers=agent).json() == {
        "status": "sem_fonte",
        "suggestion": None,
    }
    matched = create_ticket(client, owner)
    assert client.post(matched + "/assign", headers=agent).status_code == 200

    def fail(*args: object) -> str:
        raise httpx.ReadTimeout("timeout")

    monkeypatch.setattr(MockProvider, "suggest", fail)
    assert client.post(matched + "/suggestions", headers=agent).json() == {
        "status": "indisponivel",
        "suggestion": None,
    }
    assert (
        client.post(
            matched + "/reply", headers=agent, json={"text": "Manual"}
        ).status_code
        == 200
    )


@pytest.mark.parametrize(
    "decision", [{"decision": "editada"}, {"decision": "aceita", "text": "Extra"}]
)
def test_decision_requires_consistent_text(demo: Any, decision: dict[str, str]) -> None:
    client, owner, _, agent = demo
    url = create_ticket(client, owner)
    assert client.post(url + "/assign", headers=agent).status_code == 200
    draft = client.post(url + "/suggestions", headers=agent).json()["suggestion"]
    assert (
        client.post(
            f"{url}/suggestions/{draft['id']}/decision", headers=agent, json=decision
        ).status_code
        == 422
    )


@pytest.mark.parametrize("decision", ["aceita", "descartada"])
def test_review_audit_visibility(demo: Any, decision: str) -> None:
    client, owner, _, agent = demo
    url = create_ticket(client, owner)
    assert client.post(url + "/assign", headers=agent).status_code == 200
    draft = client.post(url + "/suggestions", headers=agent).json()["suggestion"]
    result = client.post(
        f"{url}/suggestions/{draft['id']}/decision",
        headers=agent,
        json={"decision": decision},
    )
    assert result.status_code == 200
    private = client.get(url + "/events", headers=agent).json()
    public = client.get(url + "/events", headers=owner).json()
    assert [event["kind"] for event in private[:4]] == [
        "aberto",
        "atribuido",
        "sugestao",
        "decisao",
    ]
    assert [event["kind"] for event in public] == (
        ["aberto", "atribuido", "resposta"]
        if decision == "aceita"
        else ["aberto", "atribuido"]
    )


def test_llm_provider_response(monkeypatch: pytest.MonkeyPatch, jwt_key: str) -> None:
    from app.services.suggestions import build_provider

    config = Settings(
        database_url="postgresql://unused",
        jwt_secret=SecretStr(jwt_key),
        llm_api_key=SecretStr(jwt_key),
        llm_model="modelo-teste",
    )
    provider = build_provider(config)
    source = Article(title="VPN", category="Rede", body="Reconectar.")
    request = httpx.Request("POST", "https://api.openai.com/v1/chat/completions")
    monkeypatch.setattr(
        httpx,
        "post",
        lambda *a, **kw: httpx.Response(
            200,
            request=request,
            json={"choices": [{"message": {"content": " Sugestão "}}]},
        ),
    )
    assert provider.suggest("VPN", "Falha", source) == "Sugestão"
    assert provider.simulated is False
    monkeypatch.setattr(
        httpx,
        "post",
        lambda *a, **kw: httpx.Response(
            200,
            request=request,
            json={"choices": [{"message": {"content": ""}}]},
        ),
    )
    with pytest.raises(ValueError, match="Resposta inválida"):
        provider.suggest("VPN", "Falha", source)

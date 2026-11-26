import hashlib
import hmac
import secrets
from typing import Any

import httpx
import pytest

from app.services.webhook import signed_payload
from tests.helpers import create_ticket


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
        url: str,
        *,
        content: bytes,
        headers: dict[str, str],
        timeout: int,
        follow_redirects: bool,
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


def test_webhook_does_not_follow_redirects(
    demo: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    client, owner, _, agent = demo
    seen: list[bool] = []

    def capture(*args: Any, **kwargs: Any) -> httpx.Response:
        seen.append(kwargs["follow_redirects"])
        return httpx.Response(204, request=httpx.Request("POST", "https://x.invalid"))

    monkeypatch.setattr(httpx, "post", capture)
    url = create_ticket(client, owner)
    client.post(url + "/assign", headers=agent)
    client.post(url + "/reply", headers=agent, json={"text": "Resolvido"})
    assert client.post(url + "/close", headers=agent).status_code == 200
    assert seen == [False]

import os
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import jwt
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from app.config import Settings
from app.main import create_app
from app.services.sla import clock


@pytest.mark.parametrize(
    "variant", ["missing", "expired", "altered", "audience", "absent_user"]
)
def test_auth_rejects_invalid_credentials(
    demo: Any, jwt_key: str, variant: str
) -> None:
    client, _, _, _ = demo
    now = datetime.now(UTC)
    expiry = (
        now - timedelta(seconds=1)
        if variant == "expired"
        else now + timedelta(minutes=15)
    )
    claims = {
        "sub": str(uuid4()),
        "iat": now - timedelta(minutes=1),
        "exp": expiry,
        "aud": "other" if variant == "audience" else "chamados-sla",
        "iss": "chamados-sla",
    }
    token = jwt.encode(claims, jwt_key, algorithm="HS256")
    if variant == "altered":
        head, payload, signature = token.split(".")
        token = ".".join(
            (head, payload, ("A" if signature[0] != "A" else "B") + signature[1:])
        )
    headers = {} if variant == "missing" else {"Authorization": f"Bearer {token}"}
    response = client.get("/api/v1/tickets", headers=headers)
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


@pytest.mark.parametrize("trusted", [False, True])
def test_rate_limit_and_forwarded_ip(demo: Any, jwt_key: str, trusted: bool) -> None:
    app = create_app(
        Settings(
            database_url=os.environ["TEST_DATABASE_URL"], jwt_secret=SecretStr(jwt_key)
        )
    )
    now = datetime.now(UTC).replace(second=17, microsecond=0)
    app.dependency_overrides[clock] = lambda: now
    app.add_middleware(ProxyHeadersMiddleware, trusted_hosts=["192.0.2.1"])
    peer = "192.0.2.1" if trusted else "192.0.2.2"
    route = "/api/v1/auth/login"
    with TestClient(app, client=(peer, 12345)) as client:
        payload = {"login": "  Exemplo  ", "password": "incorreta"}
        source = {"X-Forwarded-For": "198.51.100.10"}
        for _ in range(8):
            assert client.post(route, json=payload, headers=source).status_code == 401
        payload["login"] = "exemplo"
        result = client.post(route, json=payload, headers=source)
        assert result.status_code == 429
        assert result.headers["Retry-After"] == "43"
        alternate = {"X-Forwarded-For": "198.51.100.11"}
        assert client.post(route, json=payload, headers=alternate).status_code == (
            401 if trusted else 429
        )
        assert (
            client.post(
                route, json={**payload, "login": "outro"}, headers=source
            ).status_code
            == 401
        )
        now += timedelta(seconds=43)
        assert client.post(route, json=payload, headers=source).status_code == 401


def test_account_limit_across_peers(demo: Any, jwt_key: str) -> None:
    app = create_app(
        Settings(
            database_url=os.environ["TEST_DATABASE_URL"], jwt_secret=SecretStr(jwt_key)
        )
    )
    now = datetime.now(UTC).replace(second=17, microsecond=0)
    app.dependency_overrides[clock] = lambda: now
    app.add_middleware(ProxyHeadersMiddleware, trusted_hosts=["192.0.2.1"])
    with TestClient(app, client=("192.0.2.1", 12345)) as client:
        for attempt in range(25):
            headers = {"X-Forwarded-For": f"198.51.100.{attempt + 1}"}
            response = client.post(
                "/api/v1/auth/login",
                headers=headers,
                json={
                    "login": "exemplo",
                    "password": "incorreta",
                },
            )
            assert response.status_code == (401 if attempt < 24 else 429)
        assert response.headers["Retry-After"] == "43"

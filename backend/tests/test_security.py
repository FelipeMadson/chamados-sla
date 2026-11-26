from typing import Any

import pytest
from pydantic import SecretStr, ValidationError

from app.config import Settings


def test_security_headers(demo: Any) -> None:
    client, _, _, _ = demo
    response = client.get("/health")
    assert response.status_code == 200
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "no-referrer"
    assert "frame-ancestors 'none'" in response.headers["Content-Security-Policy"]
    assert response.headers["Cache-Control"] == "no-store"


@pytest.mark.parametrize("proxies", ["*", "0.0.0.0/0", "::/0"])
def test_rejects_unrestricted_proxy_trust(jwt_key: str, proxies: str) -> None:
    with pytest.raises(ValidationError):
        Settings(
            database_url="postgresql://unused",
            jwt_secret=SecretStr(jwt_key),
            forwarded_allow_ips=proxies,
        )


def test_validation_does_not_expose_input(demo: Any) -> None:
    client, _, _, _ = demo
    password = "x" * 129
    response = client.post(
        "/api/v1/auth/login", json={"login": "demo", "password": password}
    )
    assert response.status_code == 422
    assert password not in response.text


def test_500_keeps_cors_headers(demo: Any, jwt_key: str) -> None:
    import os

    from fastapi.testclient import TestClient

    from app.main import create_app

    app = create_app(
        Settings(
            database_url=os.environ["TEST_DATABASE_URL"],
            jwt_secret=SecretStr(jwt_key),
            cors_origins=["https://app.example"],
        )
    )

    @app.get("/boom")
    def boom() -> None:
        raise RuntimeError("falha")

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/boom", headers={"Origin": "https://app.example"})
    assert response.status_code == 500
    assert response.headers["Access-Control-Allow-Origin"] == "https://app.example"
    assert response.headers["X-Content-Type-Options"] == "nosniff"


@pytest.mark.parametrize("url", ["http://hooks.example/x", "ftp://hooks.example/x"])
def test_rejects_insecure_webhook_url(jwt_key: str, url: str) -> None:
    with pytest.raises(ValidationError):
        Settings(
            database_url="postgresql://unused",
            jwt_secret=SecretStr(jwt_key),
            webhook_url=url,  # type: ignore[arg-type]
            webhook_secret=SecretStr("x" * 40),
        )


@pytest.mark.parametrize(
    "url", ["https://hooks.example/x", "http://localhost:5678/w", "http://n8n:5678/w"]
)
def test_accepts_allowed_webhook_url(jwt_key: str, url: str) -> None:
    config = Settings(
        database_url="postgresql://unused",
        jwt_secret=SecretStr(jwt_key),
        webhook_url=url,  # type: ignore[arg-type]
        webhook_secret=SecretStr("x" * 40),
    )
    assert config.webhook_url is not None

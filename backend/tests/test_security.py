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

import os
import secrets
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import httpx
import pytest
from argon2 import PasswordHasher
from fastapi.testclient import TestClient
from pydantic import AnyHttpUrl, SecretStr
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.config import Settings
from app.main import create_app
from app.models import Article, Base, User
from app.seed import ARTICLES
from app.services.sla import clock


@pytest.fixture
def jwt_key() -> str:
    return secrets.token_urlsafe(48)


@pytest.fixture
def webhook_key() -> str:
    return secrets.token_urlsafe(48)


@pytest.fixture
def demo(webhook_key: str, monkeypatch: pytest.MonkeyPatch, jwt_key: str) -> Any:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL deve apontar para um PostgreSQL descartável")
    engine = create_engine(url)
    Base.metadata.create_all(engine)
    users = []
    password = secrets.token_urlsafe(24)
    password_hash = PasswordHasher().hash(password)
    with Session(engine, expire_on_commit=False) as db:
        for role in ("solicitante", "solicitante", "atendente", "atendente"):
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
            jwt_secret=SecretStr(jwt_key),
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
        yield client, *headers[:3]
    Base.metadata.drop_all(engine)
    engine.dispose()

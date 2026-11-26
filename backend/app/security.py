import hashlib
from datetime import datetime, timedelta
from typing import Annotated
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from .config import Config
from .db import DB
from .models import LoginBucket, User

bearer = HTTPBearer(auto_error=False)
hasher = PasswordHasher()


def current(
    db: DB,
    config: Config,
    auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> User:
    error = HTTPException(
        401, "Autenticação necessária", headers={"WWW-Authenticate": "Bearer"}
    )
    if not auth or len(auth.credentials) > 2048:
        raise error
    try:
        claims = jwt.decode(
            auth.credentials,
            config.jwt_secret.get_secret_value(),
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


def normalize_login(login: str) -> str:
    return login.strip().casefold()


def enforce_login_limit(db: Session, peer: str, login: str, now: datetime) -> None:
    timestamp = int(now.timestamp())
    window = timestamp // 60
    name = normalize_login(login)
    db.execute(delete(LoginBucket).where(LoginBucket.window < window - 2))
    exceeded = False
    # Lock in a fixed order. A rejected IP does not consume the shared login quota.
    for kind, identity, limit in (
        ("ip", peer, 60),
        ("pair", f"{peer}\0{name}", 8),
        ("login", name, 24),
    ):
        key = hashlib.sha256(f"{kind}\0{identity}".encode()).hexdigest()
        stmt = insert(LoginBucket).values(key=key, window=window, attempts=1)
        attempts = db.scalar(
            stmt.on_conflict_do_update(
                index_elements=[LoginBucket.key, LoginBucket.window],
                set_={"attempts": LoginBucket.attempts + 1},
            ).returning(LoginBucket.attempts)
        )
        if attempts is not None and attempts > limit:
            exceeded = True
            break
    db.commit()
    if exceeded:
        raise HTTPException(
            429,
            "Limite de tentativas atingido",
            headers={"Retry-After": str(60 - timestamp % 60)},
        )


def issue_token(user_id: UUID, now: datetime, secret: str) -> str:
    return jwt.encode(
        {
            "sub": str(user_id),
            "iat": now,
            "exp": now + timedelta(minutes=15),
            "iss": "chamados-sla",
            "aud": "chamados-sla",
        },
        secret,
        algorithm="HS256",
    )

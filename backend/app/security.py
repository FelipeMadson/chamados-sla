import hashlib
import secrets
from datetime import datetime, timedelta
from typing import Annotated
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from .config import Config
from .db import DB
from .models import LoginBucket, User

bearer = HTTPBearer(auto_error=False)
hasher = PasswordHasher()
IP_LIMIT = 60
PAIR_LIMIT = 8
LOGIN_LIMIT = 24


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


def _bucket_key(kind: str, identity: str) -> str:
    return hashlib.sha256(f"{kind}\0{identity}".encode()).hexdigest()


def _too_many(timestamp: int) -> HTTPException:
    return HTTPException(
        429,
        "Limite de tentativas atingido",
        headers={"Retry-After": str(60 - timestamp % 60)},
    )


def _increment(db: Session, key: str, window: int) -> int:
    stmt = insert(LoginBucket).values(key=key, window=window, attempts=1)
    attempts = db.scalar(
        stmt.on_conflict_do_update(
            index_elements=[LoginBucket.key, LoginBucket.window],
            set_={"attempts": LoginBucket.attempts + 1},
        ).returning(LoginBucket.attempts)
    )
    return attempts or 0


def enforce_login_limit(
    db: Session, peer: str, login: str, now: datetime, demo_logins: list[str]
) -> None:
    """Count the IP bucket; only check pair/login buckets (failures fill them)."""
    timestamp = int(now.timestamp())
    window = timestamp // 60
    name = normalize_login(login)
    if secrets.randbelow(50) == 0:
        db.execute(delete(LoginBucket).where(LoginBucket.window < window - 2))
    exceeded = _increment(db, _bucket_key("ip", peer), window) > IP_LIMIT
    if not exceeded:
        checks = [(_bucket_key("pair", f"{peer}\0{name}"), PAIR_LIMIT)]
        if name not in demo_logins:
            checks.append((_bucket_key("login", name), LOGIN_LIMIT))
        for key, limit in checks:
            used = db.scalar(
                select(LoginBucket.attempts).where(
                    LoginBucket.key == key, LoginBucket.window == window
                )
            )
            if used is not None and used >= limit:
                exceeded = True
                break
    db.commit()
    if exceeded:
        raise _too_many(timestamp)


def record_login_failure(
    db: Session, peer: str, login: str, now: datetime, demo_logins: list[str]
) -> None:
    window = int(now.timestamp()) // 60
    name = normalize_login(login)
    _increment(db, _bucket_key("pair", f"{peer}\0{name}"), window)
    if name not in demo_logins:
        _increment(db, _bucket_key("login", name), window)
    db.commit()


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

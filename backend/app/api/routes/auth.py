from argon2.exceptions import VerificationError
from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import select

from ...config import Config
from ...db import DB
from ...models import User
from ...schemas import Login, TokenView
from ...security import enforce_login_limit, hasher, issue_token, normalize_login
from ...services.sla import Now

router = APIRouter()


@router.post("/auth/login", response_model=TokenView)
def login(
    payload: Login, request: Request, db: DB, now: Now, config: Config
) -> TokenView:
    enforce_login_limit(
        db, request.client.host if request.client else "unknown", payload.login, now
    )
    login_name = normalize_login(payload.login)
    user = db.scalar(select(User).where(User.login == login_name))
    try:
        valid: bool = hasher.verify(
            user.password if user else request.app.state.dummy_hash, payload.password
        )
    except VerificationError:
        valid = False
    if not valid or user is None:
        raise HTTPException(401, "Credenciais inválidas")
    token = issue_token(user.id, now, config.jwt_secret.get_secret_value())
    return TokenView(access_token=token, role=user.role)

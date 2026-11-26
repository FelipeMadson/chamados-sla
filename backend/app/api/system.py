import logging
from collections.abc import Awaitable, Callable

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from ..db import DB

logger = logging.getLogger(__name__)
router = APIRouter()


async def secure_headers(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    try:
        response = await call_next(request)
    except Exception:  # noqa: BLE001 - sanitize errors at the HTTP boundary
        logger.error("Falha interna na API")
        response = JSONResponse({"detail": "Falha interna"}, status_code=500)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = (
        "default-src 'none'; frame-ancestors 'none'"
    )
    response.headers["Cache-Control"] = "no-store"
    return response


async def validation_error(request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, RequestValidationError):
        raise exc
    return JSONResponse(
        {
            "detail": "Dados inválidos",
            "fields": [
                {"loc": error["loc"], "type": error["type"]} for error in exc.errors()
            ],
        },
        status_code=422,
    )


@router.get("/health")
def health(db: DB) -> dict[str, str]:
    try:
        db.execute(select(1))
    except SQLAlchemyError as exc:
        raise HTTPException(503, "Banco indisponível") from exc
    return {"status": "ok"}

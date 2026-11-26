from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from secrets import token_urlsafe

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import create_engine

from .api import system
from .api.routes import articles, auth, suggestions, tickets
from .config import Settings
from .security import hasher
from .services.suggestions import build_provider


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings or Settings()  # type: ignore[call-arg]
    engine = create_engine(
        config.database_url, pool_pre_ping=True, hide_parameters=True
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            engine.dispose()

    app = FastAPI(
        title="Chamados SLA",
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
        lifespan=lifespan,
    )
    app.state.settings = config
    app.state.engine = engine
    app.state.dummy_hash = hasher.hash(token_urlsafe(48))
    app.state.provider = build_provider(config)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["Retry-After"],
    )
    app.middleware("http")(system.secure_headers)
    app.add_exception_handler(RequestValidationError, system.validation_error)
    app.include_router(system.router)
    for router in (auth.router, tickets.router, suggestions.router, articles.router):
        app.include_router(router, prefix="/api/v1")
    return app

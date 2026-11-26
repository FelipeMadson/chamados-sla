from alembic import context
from sqlalchemy import create_engine, pool

from app.config import Settings
from app.models import Base

settings = Settings()  # type: ignore[call-arg]
engine = create_engine(
    settings.database_url, poolclass=pool.NullPool, hide_parameters=True
)
with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
engine.dispose()

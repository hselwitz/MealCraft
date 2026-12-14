from app.config import settings
from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase

engine = create_async_engine(settings.database_url, echo=False, future=True)


if settings.database_url.startswith("sqlite"):
    @event.listens_for(engine.sync_engine, "connect")
    def _configure_sqlite(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA busy_timeout=5000")
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


async def init_db():
    """Create all tables on startup."""
    import app.models  # noqa: F401 — register all ORM models before create_all

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    from app.models.repertoire import RepertoireMeal, FAMILIAR_MEALS
    async with AsyncSessionLocal() as session:
        # Only seed starter meals on a fresh empty repertoire so deleted entries stay deleted.
        has_any = await session.scalar(select(RepertoireMeal.id).limit(1))
        if not has_any:
            for meal in FAMILIAR_MEALS:
                session.add(RepertoireMeal(**meal, familiar=True, saved=True))
            await session.commit()

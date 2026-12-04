from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, declarative_base

from app.config import settings

engine = create_engine(settings.DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def ensure_schema() -> None:
    with engine.begin() as connection:
        user_columns = {column["name"] for column in inspect(connection).get_columns("users")}
        if "role" not in user_columns:
            connection.execute(
                text("ALTER TABLE users ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'user'")
            )
        connection.execute(
            text("UPDATE users SET role = 'admin' WHERE is_admin = TRUE AND role = 'user'")
        )

        event_columns = {column["name"] for column in inspect(connection).get_columns("events")}
        if "description" not in event_columns:
            connection.execute(
                text("ALTER TABLE events ADD COLUMN description TEXT NOT NULL DEFAULT ''")
            )
        if "capacity" not in event_columns:
            connection.execute(text("ALTER TABLE events ADD COLUMN capacity INTEGER"))
        if "organizer_id" not in event_columns:
            connection.execute(
                text("ALTER TABLE events ADD COLUMN organizer_id INTEGER REFERENCES users(id)")
            )
        connection.execute(
            text("UPDATE events SET capacity = rows * cols WHERE capacity IS NULL")
        )
        connection.execute(
            text("CREATE INDEX IF NOT EXISTS ix_events_organizer_id ON events (organizer_id)")
        )


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

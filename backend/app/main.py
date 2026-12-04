import asyncio
import contextlib
import logging
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.database import Base, SessionLocal, engine, ensure_schema
from app.reservations import expire_stale_holds
from app.websocket_manager import manager
from app.routers import auth, events, seats, bookings

app = FastAPI(title="Seat Booking System", version="1.0.0")
logger = logging.getLogger(__name__)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(events.router)
app.include_router(seats.router)
app.include_router(bookings.router)

static_dir = Path(__file__).resolve().parent.parent / "static"

@app.get("/health")
def health():
    return {"status": "ok"}


if static_dir.is_dir():
    @app.get("/login", include_in_schema=False)
    @app.get("/register", include_in_schema=False)
    @app.get("/organiser/login", include_in_schema=False)
    @app.get("/organiser/register", include_in_schema=False)
    @app.get("/organiser/dashboard", include_in_schema=False)
    @app.get("/my-bookings", include_in_schema=False)
    def serve_frontend_page():
        return FileResponse(static_dir / "index.html")

    @app.get("/event/{event_id}", include_in_schema=False)
    def serve_frontend_event(event_id: int):
        return FileResponse(static_dir / "index.html")

    app.mount("/", StaticFiles(directory=static_dir, html=True), name="frontend")


async def expire_holds_worker():
    while True:
        db = SessionLocal()
        try:
            released = expire_stale_holds(db)
        except Exception:
            logger.exception("Failed to expire stale seat holds")
        else:
            for event_id, seat_ids in released.items():
                for seat_id in seat_ids:
                    await manager.broadcast(
                        event_id, {"type": "seat_released", "seat_id": seat_id}
                    )
        finally:
            db.close()
        await asyncio.sleep(1)


@app.on_event("startup")
async def on_startup():
    Base.metadata.create_all(bind=engine)
    ensure_schema()
    if settings.SEED_DEMO_DATA:
        from app.seed import seed

        seed()
    app.state.expiry_task = asyncio.create_task(expire_holds_worker())


@app.on_event("shutdown")
async def on_shutdown():
    task = getattr(app.state, "expiry_task", None)
    if task:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task

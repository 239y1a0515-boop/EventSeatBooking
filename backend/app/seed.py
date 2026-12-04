"""
Run with: python -m app.seed
Creates a couple of demo events with a seat grid so the frontend has
something to show immediately after setup.
"""
import datetime

from app.database import Base, engine, SessionLocal, ensure_schema
from app import models

Base.metadata.create_all(bind=engine)
ensure_schema()


def seed():
    db = SessionLocal()
    try:
        if db.query(models.Event).count() > 0:
            print("Events already exist, skipping seed.")
            return

        events_data = [
            {"name": "Coldplay Live in Concert", "venue": "DY Patil Stadium, Mumbai",
             "rows": 6, "cols": 10, "price": 2499.00,
             "event_time": datetime.datetime.utcnow() + datetime.timedelta(days=30)},
            {"name": "Stand-up Comedy Night", "venue": "Canvas Laugh Club, Delhi",
             "rows": 5, "cols": 8, "price": 599.00,
             "event_time": datetime.datetime.utcnow() + datetime.timedelta(days=7)},
            {"name": "Sunburn Arena 2026", "venue": "Jawaharlal Nehru Stadium, Delhi",
             "rows": 8, "cols": 12, "price": 1799.00,
             "event_time": datetime.datetime.utcnow() + datetime.timedelta(days=18)},
            {"name": "Tech Conf India", "venue": "Bangalore International Centre",
             "rows": 7, "cols": 10, "price": 1299.00,
             "event_time": datetime.datetime.utcnow() + datetime.timedelta(days=12)},
            {"name": "Theater: Mughal-e-Azam", "venue": "NCPA, Mumbai",
             "rows": 6, "cols": 9, "price": 899.00,
             "event_time": datetime.datetime.utcnow() + datetime.timedelta(days=21)},
            {"name": "Indie Music Festival", "venue": "Phoenix Marketcity, Bengaluru",
             "rows": 6, "cols": 11, "price": 1499.00,
             "event_time": datetime.datetime.utcnow() + datetime.timedelta(days=35)},
            {"name": "Food & Culture Carnival", "venue": "DLF CyberHub, Gurugram",
             "rows": 5, "cols": 10, "price": 499.00,
             "event_time": datetime.datetime.utcnow() + datetime.timedelta(days=9)},
            {"name": "Pro Kabaddi Finals", "venue": "Sawai Mansingh Stadium, Jaipur",
             "rows": 8, "cols": 14, "price": 799.00,
             "event_time": datetime.datetime.utcnow() + datetime.timedelta(days=42)},
        ]

        for data in events_data:
            existing = db.query(models.Event).filter(models.Event.name == data["name"]).first()
            if existing:
                continue

            event = models.Event(
                **data,
                capacity=data["rows"] * data["cols"],
                description="",
            )
            db.add(event)
            db.flush()  # get event.id before creating seats

            for r in range(data["rows"]):
                row_label = chr(ord("A") + r)
                for c in range(1, data["cols"] + 1):
                    seat = models.Seat(
                        event_id=event.id,
                        row_label=row_label,
                        col_number=c,
                        label=f"{row_label}{c}",
                    )
                    db.add(seat)

        db.commit()
        print("Seed data created.")
    finally:
        db.close()


if __name__ == "__main__":
    seed()

import datetime

from sqlalchemy import (
    Column, Integer, String, ForeignKey, DateTime, Numeric, UniqueConstraint, Boolean, Text
)
from sqlalchemy.orm import relationship

from app.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    is_admin = Column(Boolean, nullable=False, default=False)
    role = Column(String(20), nullable=False, default="user")
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    bookings = relationship("Booking", back_populates="user")


class Event(Base):
    __tablename__ = "events"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    venue = Column(String(200), nullable=False)
    event_time = Column(DateTime, nullable=False)
    description = Column(Text, nullable=False, default="")
    capacity = Column(Integer, nullable=False)
    organizer_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    rows = Column(Integer, nullable=False, default=6)
    cols = Column(Integer, nullable=False, default=8)
    price = Column(Numeric(10, 2), nullable=False, default=0)

    seats = relationship("Seat", back_populates="event", cascade="all, delete-orphan")


class Seat(Base):
    __tablename__ = "seats"
    __table_args__ = (UniqueConstraint("event_id", "row_label", "col_number", name="uq_seat_position"),)

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False)
    row_label = Column(String(5), nullable=False)
    col_number = Column(Integer, nullable=False)
    label = Column(String(10), nullable=False)

    event = relationship("Event", back_populates="seats")
    booking = relationship("Booking", back_populates="seat", uselist=False)
    reservation_seats = relationship("ReservationSeat", back_populates="seat")


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (UniqueConstraint("seat_id", name="uq_booking_seat"),)

    id = Column(Integer, primary_key=True, index=True)
    seat_id = Column(Integer, ForeignKey("seats.id"), nullable=False)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    status = Column(String(20), nullable=False, default="confirmed")
    booked_at = Column(DateTime, default=datetime.datetime.utcnow)

    seat = relationship("Seat", back_populates="booking")
    user = relationship("User", back_populates="bookings")


class Reservation(Base):
    __tablename__ = "reservations"
    __table_args__ = (
        UniqueConstraint("user_id", "idempotency_key", name="uq_reservation_idempotency"),
    )

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    status = Column(String(20), nullable=False, default="held", index=True)
    created_at = Column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.datetime.now(datetime.timezone.utc),
    )
    expires_at = Column(DateTime(timezone=True), nullable=True, index=True)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    idempotency_key = Column(String(128), nullable=True)

    seats = relationship(
        "ReservationSeat", back_populates="reservation", cascade="all, delete-orphan"
    )
    user = relationship("User")
    event = relationship("Event")


class ReservationSeat(Base):
    __tablename__ = "reservation_seats"
    __table_args__ = (
        UniqueConstraint("reservation_id", "seat_id", name="uq_reservation_seat"),
    )

    id = Column(Integer, primary_key=True, index=True)
    reservation_id = Column(Integer, ForeignKey("reservations.id"), nullable=False, index=True)
    seat_id = Column(Integer, ForeignKey("seats.id"), nullable=False, index=True)

    reservation = relationship("Reservation", back_populates="seats")
    seat = relationship("Seat", back_populates="reservation_seats")


class SeatClaim(Base):
    __tablename__ = "seat_claims"

    seat_id = Column(Integer, ForeignKey("seats.id"), primary_key=True)
    reservation_id = Column(
        Integer, ForeignKey("reservations.id"), nullable=False, index=True
    )

    reservation = relationship("Reservation")
    seat = relationship("Seat")

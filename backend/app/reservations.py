import datetime

from fastapi import HTTPException
from sqlalchemy import and_, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import models, schemas
from app.config import settings


def utc_now() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc)


def is_expired(expires_at: datetime.datetime | None, now: datetime.datetime | None = None) -> bool:
    if expires_at is None:
        return True
    current_time = now or utc_now()
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=datetime.timezone.utc)
    return expires_at <= current_time


def as_utc(value: datetime.datetime) -> datetime.datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=datetime.timezone.utc)
    return value


def expire_stale_holds(db: Session) -> dict[int, list[int]]:
    now = utc_now()
    expired = (
        db.query(models.Reservation)
        .filter(
            models.Reservation.status == "held",
            models.Reservation.expires_at <= now,
        )
        .with_for_update(skip_locked=True)
        .all()
    )
    released: dict[int, list[int]] = {}
    for reservation in expired:
        reservation.status = "expired"
        released.setdefault(reservation.event_id, []).extend(
            item.seat_id for item in reservation.seats
        )
    if expired:
        db.query(models.SeatClaim).filter(
            models.SeatClaim.reservation_id.in_([item.id for item in expired])
        ).delete(synchronize_session=False)
        db.commit()
    return released


def create_hold(
    db: Session, user_id: int, event_id: int, seat_ids: list[int]
) -> models.Reservation:
    unique_seat_ids = sorted(set(seat_ids))
    if len(unique_seat_ids) != len(seat_ids):
        raise HTTPException(status_code=422, detail="A seat can only be selected once")

    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found")

    seats = (
        db.query(models.Seat)
        .filter(
            models.Seat.event_id == event_id,
            models.Seat.id.in_(unique_seat_ids),
        )
        .order_by(models.Seat.id)
        .with_for_update()
        .all()
    )
    if len(seats) != len(unique_seat_ids):
        raise HTTPException(status_code=404, detail="One or more seats were not found")

    now = utc_now()
    stale_hold_ids = [
        row[0]
        for row in (
            db.query(models.Reservation.id)
            .join(models.ReservationSeat)
            .filter(
                models.ReservationSeat.seat_id.in_(unique_seat_ids),
                models.Reservation.status == "held",
                models.Reservation.expires_at <= now,
            )
            .with_for_update()
            .all()
        )
    ]
    if stale_hold_ids:
        db.query(models.Reservation).filter(
            models.Reservation.id.in_(stale_hold_ids)
        ).update({models.Reservation.status: "expired"}, synchronize_session=False)
        db.query(models.SeatClaim).filter(
            models.SeatClaim.reservation_id.in_(stale_hold_ids)
        ).delete(synchronize_session=False)

    legacy_booked = {
        row[0]
        for row in db.query(models.Booking.seat_id)
        .filter(
            models.Booking.seat_id.in_(unique_seat_ids),
            models.Booking.status == "confirmed",
        )
        .all()
    }
    active_reserved = {
        row[0]
        for row in (
            db.query(models.ReservationSeat.seat_id)
            .join(models.Reservation)
            .filter(
                models.ReservationSeat.seat_id.in_(unique_seat_ids),
                or_(
                    models.Reservation.status == "confirmed",
                    and_(
                        models.Reservation.status == "held",
                        models.Reservation.expires_at > now,
                    ),
                ),
            )
            .all()
        )
    }
    unavailable = legacy_booked | active_reserved
    if unavailable:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail=f"Seat(s) unavailable: {', '.join(map(str, sorted(unavailable)))}",
        )

    reservation = models.Reservation(
        event_id=event_id,
        user_id=user_id,
        status="held",
        created_at=now,
        expires_at=now + datetime.timedelta(seconds=settings.SEAT_HOLD_TTL_SECONDS),
    )
    reservation.seats = [
        models.ReservationSeat(seat_id=seat_id) for seat_id in unique_seat_ids
    ]
    db.add(reservation)
    db.flush()
    db.add_all(
        [
            models.SeatClaim(seat_id=seat_id, reservation_id=reservation.id)
            for seat_id in unique_seat_ids
        ]
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="One or more seats were just held by another user",
        )
    db.refresh(reservation)
    return reservation


def reservation_out(reservation: models.Reservation) -> schemas.ReservationOut:
    seats = sorted(
        reservation.seats,
        key=lambda item: (item.seat.row_label, item.seat.col_number),
    )
    return schemas.ReservationOut(
        id=reservation.id,
        event_id=reservation.event_id,
        event_name=reservation.event.name,
        seat_ids=[item.seat_id for item in seats],
        seat_labels=[item.seat.label for item in seats],
        status=reservation.status,
        created_at=as_utc(reservation.created_at),
        expires_at=as_utc(reservation.expires_at) if reservation.expires_at else None,
        confirmed_at=as_utc(reservation.confirmed_at) if reservation.confirmed_at else None,
    )


def event_availability(db: Session, event_id: int) -> tuple[int, int]:
    capacity = db.query(models.Seat.id).filter(models.Seat.event_id == event_id).count()
    now = utc_now()
    reserved_ids = {
        row[0]
        for row in (
            db.query(models.ReservationSeat.seat_id)
            .join(models.Reservation)
            .filter(
                models.Reservation.event_id == event_id,
                models.Reservation.status == "confirmed",
            )
            .all()
        )
    }
    reserved_ids.update(
        row[0]
        for row in (
            db.query(models.ReservationSeat.seat_id)
            .join(models.Reservation)
            .filter(
                models.Reservation.event_id == event_id,
                models.Reservation.status == "held",
                models.Reservation.expires_at > now,
            )
            .all()
        )
    )
    reserved_ids.update(
        row[0]
        for row in (
            db.query(models.Booking.seat_id)
            .filter(
                models.Booking.event_id == event_id,
                models.Booking.status == "confirmed",
            )
            .all()
        )
    )
    return capacity, max(capacity - len(reserved_ids), 0)

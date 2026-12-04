from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app import auth, models, schemas
from app.database import get_db
from app.reservations import is_expired, reservation_out, utc_now
from app.websocket_manager import manager

router = APIRouter(prefix="/bookings", tags=["bookings"])


async def _broadcast_seats(event_id: int, seat_ids: list[int], message_type: str) -> None:
    for seat_id in seat_ids:
        await manager.broadcast(event_id, {"type": message_type, "seat_id": seat_id})


@router.post("", response_model=schemas.ReservationOut)
async def create_booking(
    payload: schemas.BookingCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    existing = (
        db.query(models.Reservation)
        .filter(
            models.Reservation.user_id == current_user.id,
            models.Reservation.idempotency_key == payload.idempotency_key,
        )
        .first()
    )
    if existing is not None:
        if existing.id != payload.hold_id:
            raise HTTPException(status_code=409, detail="Idempotency key was already used")
        return reservation_out(existing)

    reservation = (
        db.query(models.Reservation)
        .filter(
            models.Reservation.id == payload.hold_id,
            models.Reservation.user_id == current_user.id,
        )
        .with_for_update()
        .first()
    )
    if reservation is None:
        raise HTTPException(status_code=404, detail="Hold not found")
    if reservation.status == "confirmed":
        if reservation.idempotency_key == payload.idempotency_key:
            return reservation_out(reservation)
        raise HTTPException(status_code=409, detail="Hold was already confirmed")
    if reservation.status != "held":
        raise HTTPException(status_code=409, detail="This hold is no longer active")

    seat_ids = [item.seat_id for item in reservation.seats]
    if is_expired(reservation.expires_at):
        reservation.status = "expired"
        db.query(models.SeatClaim).filter(
            models.SeatClaim.reservation_id == reservation.id
        ).delete(synchronize_session=False)
        db.commit()
        await _broadcast_seats(reservation.event_id, seat_ids, "seat_released")
        raise HTTPException(status_code=409, detail="Hold expired; select the seats again")

    reservation.status = "confirmed"
    reservation.confirmed_at = utc_now()
    reservation.expires_at = None
    reservation.idempotency_key = payload.idempotency_key
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = (
            db.query(models.Reservation)
            .filter(
                models.Reservation.user_id == current_user.id,
                models.Reservation.idempotency_key == payload.idempotency_key,
            )
            .first()
        )
        if existing is not None and existing.id == payload.hold_id:
            return reservation_out(existing)
        raise HTTPException(status_code=409, detail="Idempotency key was already used")

    await _broadcast_seats(reservation.event_id, seat_ids, "seat_booked")
    return reservation_out(reservation)


@router.get("/me", response_model=list[schemas.ReservationOut])
def my_bookings(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    reservations = (
        db.query(models.Reservation)
        .options(
            joinedload(models.Reservation.event),
            joinedload(models.Reservation.seats).joinedload(models.ReservationSeat.seat),
        )
        .filter(models.Reservation.user_id == current_user.id)
        .all()
    )
    results = [reservation_out(item) for item in reservations]

    legacy_bookings = (
        db.query(models.Booking, models.Event, models.Seat)
        .join(models.Event, models.Event.id == models.Booking.event_id)
        .join(models.Seat, models.Seat.id == models.Booking.seat_id)
        .filter(models.Booking.user_id == current_user.id)
        .all()
    )
    for booking, event, seat in legacy_bookings:
        results.append(
            schemas.ReservationOut(
                id=-booking.id,
                event_id=booking.event_id,
                event_name=event.name,
                seat_ids=[booking.seat_id],
                seat_labels=[seat.label],
                status=booking.status,
                created_at=booking.booked_at,
                expires_at=None,
                confirmed_at=booking.booked_at if booking.status == "confirmed" else None,
            )
        )
    return sorted(results, key=lambda item: item.created_at, reverse=True)


@router.delete("/{reservation_id}")
async def cancel_booking(
    reservation_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    if reservation_id < 0:
        legacy = (
            db.query(models.Booking)
            .filter(
                models.Booking.id == -reservation_id,
                models.Booking.user_id == current_user.id,
                models.Booking.status == "confirmed",
            )
            .first()
        )
        if legacy is None:
            raise HTTPException(status_code=404, detail="Booking not found")
        legacy.status = "cancelled"
        event_id = legacy.event_id
        seat_ids = [legacy.seat_id]
        db.commit()
    else:
        reservation = (
            db.query(models.Reservation)
            .filter(
                models.Reservation.id == reservation_id,
                models.Reservation.user_id == current_user.id,
            )
            .with_for_update()
            .first()
        )
        if reservation is None:
            raise HTTPException(status_code=404, detail="Booking not found")
        if reservation.status != "confirmed":
            raise HTTPException(status_code=409, detail="Only confirmed bookings can be cancelled")
        event_id = reservation.event_id
        seat_ids = [item.seat_id for item in reservation.seats]
        reservation.status = "cancelled"
        reservation.expires_at = None
        db.query(models.SeatClaim).filter(
            models.SeatClaim.reservation_id == reservation.id
        ).delete(synchronize_session=False)
        db.commit()
    await _broadcast_seats(event_id, seat_ids, "seat_released")
    return {"cancelled": True}

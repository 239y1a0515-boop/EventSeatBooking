from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from app import auth, models, schemas
from app.config import settings
from app.database import get_db
from app.reservations import (
    create_hold,
    is_expired,
    reservation_out,
    utc_now,
)
from app.websocket_manager import manager

router = APIRouter(tags=["seats"])


async def _broadcast_seats(
    event_id: int, seat_ids: list[int], message_type: str, user_id: int | None = None
) -> None:
    for seat_id in seat_ids:
        await manager.broadcast(
            event_id,
            {"type": message_type, "seat_id": seat_id, "user_id": user_id},
        )


@router.get("/events/{event_id}/seats", response_model=schemas.SeatMapOut)
def get_seat_map(
    event_id: int,
    db: Session = Depends(get_db),
    current_user: models.User | None = Depends(auth.get_optional_current_user),
):
    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")

    seats = (
        db.query(models.Seat)
        .filter(models.Seat.event_id == event_id)
        .order_by(models.Seat.row_label, models.Seat.col_number)
        .all()
    )
    seat_ids = [seat.id for seat in seats]
    legacy_booked = {
        row[0]
        for row in db.query(models.Booking.seat_id)
        .filter(
            models.Booking.seat_id.in_(seat_ids),
            models.Booking.status == "confirmed",
        )
        .all()
    }
    active_reservations = (
        db.query(models.ReservationSeat.seat_id, models.Reservation.user_id, models.Reservation.status)
        .join(models.Reservation)
        .filter(
            models.Reservation.event_id == event_id,
            models.Reservation.status.in_(("held", "confirmed")),
            (models.Reservation.status == "confirmed")
            | (models.Reservation.expires_at > utc_now()),
        )
        .all()
    )
    reservation_by_seat = {row.seat_id: row for row in active_reservations}

    seat_outputs = []
    for seat in seats:
        reservation = reservation_by_seat.get(seat.id)
        if seat.id in legacy_booked or (reservation and reservation.status == "confirmed"):
            status_value = "booked"
            locked_by_me = False
        elif reservation:
            status_value = "locked"
            locked_by_me = current_user is not None and reservation.user_id == current_user.id
        else:
            status_value = "available"
            locked_by_me = False
        seat_outputs.append(
            schemas.SeatOut(
                id=seat.id,
                row_label=seat.row_label,
                col_number=seat.col_number,
                label=seat.label,
                status=status_value,
                locked_by_me=locked_by_me,
            )
        )
    return schemas.SeatMapOut(event=event, seats=seat_outputs)


@router.post(
    "/events/{event_id}/holds",
    response_model=schemas.ReservationOut,
    status_code=201,
)
async def hold_seats(
    event_id: int,
    payload: schemas.HoldCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    reservation = create_hold(db, current_user.id, event_id, payload.seat_ids)
    await _broadcast_seats(
        event_id,
        [item.seat_id for item in reservation.seats],
        "seat_locked",
        current_user.id,
    )
    return reservation_out(reservation)


@router.post("/seats/{seat_id}/lock", response_model=schemas.LockResponse)
async def lock_seat(
    seat_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    seat = db.query(models.Seat).filter(models.Seat.id == seat_id).first()
    if seat is None:
        raise HTTPException(status_code=404, detail="Seat not found")
    reservation = create_hold(db, current_user.id, seat.event_id, [seat_id])
    await _broadcast_seats(seat.event_id, [seat_id], "seat_locked", current_user.id)
    return schemas.LockResponse(
        seat_id=seat_id,
        locked=True,
        expires_in_seconds=settings.SEAT_HOLD_TTL_SECONDS,
        hold_id=reservation.id,
    )


@router.delete("/holds/{hold_id}")
async def release_hold(
    hold_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    reservation = (
        db.query(models.Reservation)
        .filter(
            models.Reservation.id == hold_id,
            models.Reservation.user_id == current_user.id,
        )
        .with_for_update()
        .first()
    )
    if reservation is None:
        raise HTTPException(status_code=404, detail="Hold not found")
    if reservation.status == "held":
        released_seats = [item.seat_id for item in reservation.seats]
        expired = is_expired(reservation.expires_at)
        reservation.status = "expired" if expired else "cancelled"
        db.query(models.SeatClaim).filter(
            models.SeatClaim.reservation_id == reservation.id
        ).delete(synchronize_session=False)
        if not expired:
            reservation.expires_at = None
        db.commit()
        await _broadcast_seats(reservation.event_id, released_seats, "seat_released")
        return {"cancelled": not expired, "expired": expired}
    return {"cancelled": False, "expired": reservation.status == "expired"}


@router.delete("/seats/{seat_id}/lock")
async def release_seat(
    seat_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    seat = db.query(models.Seat).filter(models.Seat.id == seat_id).first()
    if seat is None:
        raise HTTPException(status_code=404, detail="Seat not found")
    reservation = (
        db.query(models.Reservation)
        .join(models.ReservationSeat)
        .filter(
            models.ReservationSeat.seat_id == seat_id,
            models.Reservation.user_id == current_user.id,
            models.Reservation.status == "held",
            models.Reservation.expires_at > utc_now(),
        )
        .with_for_update()
        .first()
    )
    if reservation is not None:
        released_seats = [item.seat_id for item in reservation.seats]
        reservation.status = "cancelled"
        reservation.expires_at = None
        db.query(models.SeatClaim).filter(
            models.SeatClaim.reservation_id == reservation.id
        ).delete(synchronize_session=False)
        db.commit()
        await _broadcast_seats(reservation.event_id, released_seats, "seat_released")
    return {"released": reservation is not None}


@router.websocket("/ws/events/{event_id}")
async def seat_updates_ws(websocket: WebSocket, event_id: int):
    await manager.connect(event_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(event_id, websocket)

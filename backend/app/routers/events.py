from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import models, schemas, auth
from app.database import get_db
from app.reservations import event_availability

router = APIRouter(prefix="/events", tags=["events"])


@router.get("", response_model=list[schemas.EventBrowseOut])
def list_events(db: Session = Depends(get_db)):
    events = db.query(models.Event).order_by(models.Event.event_time).all()
    results = []
    for event in events:
        capacity, available_seats = event_availability(db, event.id)
        results.append(
            schemas.EventBrowseOut(
                id=event.id,
                name=event.name,
                venue=event.venue,
                event_time=event.event_time,
                description=event.description,
                capacity=capacity,
                organizer_id=event.organizer_id,
                rows=event.rows,
                cols=event.cols,
                price=event.price,
                available_seats=available_seats,
            )
        )
    return results


@router.get("/mine", response_model=list[schemas.EventOut])
def my_events(
    db: Session = Depends(get_db),
    organiser: models.User = Depends(auth.get_current_organiser),
):
    query = db.query(models.Event).order_by(models.Event.event_time)
    if not organiser.is_admin:
        query = query.filter(models.Event.organizer_id == organiser.id)
    return query.all()


@router.get("/{event_id}", response_model=schemas.EventOut)
def get_event(event_id: int, db: Session = Depends(get_db)):
    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    return event


@router.post("", response_model=schemas.EventOut, status_code=201)
def create_event(
    payload: schemas.EventCreate,
    db: Session = Depends(get_db),
    organiser: models.User = Depends(auth.get_current_organiser),
):
    capacity = payload.capacity or payload.rows * payload.cols
    if payload.capacity is None:
        rows, cols = payload.rows, payload.cols
    else:
        cols = min(capacity, 30)
        rows = (capacity + cols - 1) // cols

    event = models.Event(
        name=payload.name,
        venue=payload.venue,
        event_time=payload.event_time,
        description=payload.description,
        capacity=capacity,
        organizer_id=organiser.id,
        rows=rows,
        cols=cols,
        price=payload.price,
    )
    db.add(event)
    db.flush()

    seats_created = 0
    for r in range(rows):
        row_label = chr(ord("A") + r)
        for c in range(1, cols + 1):
            if seats_created >= capacity:
                break
            db.add(
                models.Seat(
                    event_id=event.id,
                    row_label=row_label,
                    col_number=c,
                    label=f"{row_label}{c}",
                )
            )
            seats_created += 1

    db.commit()
    db.refresh(event)
    return event


@router.put("/{event_id}", response_model=schemas.EventOut)
def update_event(
    event_id: int,
    payload: schemas.EventUpdate,
    db: Session = Depends(get_db),
    organiser: models.User = Depends(auth.get_current_organiser),
):
    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    _ensure_event_owner(event, organiser)

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(event, field, value)

    db.commit()
    db.refresh(event)
    return event


@router.delete("/{event_id}", status_code=204)
def delete_event(
    event_id: int,
    db: Session = Depends(get_db),
    organiser: models.User = Depends(auth.get_current_organiser),
):
    event = db.query(models.Event).filter(models.Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
    _ensure_event_owner(event, organiser)

    db.query(models.Booking).filter(models.Booking.event_id == event_id).delete()
    reservation_ids = [
        row[0]
        for row in db.query(models.Reservation.id)
        .filter(models.Reservation.event_id == event_id)
        .all()
    ]
    if reservation_ids:
        db.query(models.SeatClaim).filter(
            models.SeatClaim.reservation_id.in_(reservation_ids)
        ).delete(synchronize_session=False)
        db.query(models.ReservationSeat).filter(
            models.ReservationSeat.reservation_id.in_(reservation_ids)
        ).delete(synchronize_session=False)
        db.query(models.Reservation).filter(
            models.Reservation.id.in_(reservation_ids)
        ).delete(synchronize_session=False)
    db.delete(event)
    db.commit()
    return None


def _ensure_event_owner(event: models.Event, organiser: models.User) -> None:
    if not organiser.is_admin and event.organizer_id != organiser.id:
        raise HTTPException(status_code=403, detail="You can only manage your own events")
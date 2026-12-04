import datetime
from decimal import Decimal
from pydantic import BaseModel, EmailStr, ConfigDict, Field, field_validator


# ---------- Auth ----------
class UserCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)

    @field_validator("password")
    @classmethod
    def password_fits_bcrypt(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 UTF-8 bytes")
        return value


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    email: EmailStr
    is_admin: bool
    role: str


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ---------- Events ----------
class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    venue: str
    event_time: datetime.datetime
    description: str
    capacity: int
    organizer_id: int | None
    rows: int
    cols: int
    price: Decimal


class EventBrowseOut(EventOut):
    available_seats: int


# ---------- Seats ----------
class SeatOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    row_label: str
    col_number: int
    label: str
    status: str  # "available" | "locked" | "booked"
    locked_by_me: bool = False


class SeatMapOut(BaseModel):
    event: EventOut
    seats: list[SeatOut]

class EventCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    venue: str = Field(min_length=1, max_length=200)
    event_time: datetime.datetime
    description: str = Field(default="", max_length=5000)
    capacity: int | None = Field(default=None, ge=1, le=780)
    rows: int = Field(default=6, ge=1, le=26)
    cols: int = Field(default=8, ge=1, le=30)
    price: Decimal = Decimal("0")


class EventUpdate(BaseModel):
    name: str | None = None
    venue: str | None = None
    event_time: datetime.datetime | None = None
    description: str | None = Field(default=None, max_length=5000)
    price: Decimal | None = None


# ---------- Locking ----------
class LockResponse(BaseModel):
    seat_id: int
    locked: bool
    expires_in_seconds: int
    hold_id: int


# ---------- Bookings ----------
class BookingCreate(BaseModel):
    hold_id: int
    idempotency_key: str = Field(min_length=1, max_length=128)


class BookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    seat_id: int
    event_id: int
    status: str
    booked_at: datetime.datetime


class HoldCreate(BaseModel):
    seat_ids: list[int] = Field(min_length=1, max_length=780)


class ReservationOut(BaseModel):
    id: int
    event_id: int
    event_name: str
    seat_ids: list[int]
    seat_labels: list[str]
    status: str
    created_at: datetime.datetime
    expires_at: datetime.datetime | None
    confirmed_at: datetime.datetime | None

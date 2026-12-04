# 🎟️ Seat Booking System — Real-Time Concurrency-Safe Event Booking

A full-stack event ticketing system where multiple users can browse a seat
map and book seats in real time — without ever double-booking the same
seat, even under concurrent requests. Includes role-based access control:
regular users book seats, organisers create and manage their own events, and
admins retain system-wide event management.

Built end-to-end in **Python (FastAPI) + React/TypeScript**, with a focus
on solving the concurrency-control problem correctly rather than just the
CRUD surface.

## The core problem this solves

When users select the same seat concurrently, only one hold can succeed.
The API locks selected seat rows in PostgreSQL before checking inventory,
so simultaneous requests cannot oversell seats. Users can hold 1-N seats
for **2 minutes**; a background expiry worker releases abandoned seats.
Confirmation accepts an idempotency key, so retrying the same request
returns the original booking instead of creating duplicates.

A **WebSocket connection per event** pushes `seat_locked`, `seat_released`,
and `seat_booked` updates to connected seat maps. Event cards also refresh
availability periodically.

## Roles

- **Regular user:** register, log in, browse availability, hold multiple
  seats, confirm or cancel bookings, and review booking history.
- **Organiser:** register or log in using the separate organiser options,
  create events with a description, date, and fixed capacity, and edit or
  delete events they own.
- **Admin:** system-wide event management. Admin status isn't self-service;
  it is granted with `app/promote_admin.py`.

## Tech stack

**Backend:** FastAPI, PostgreSQL (SQLAlchemy ORM), Redis, JWT auth (via
`python-jose`), `bcrypt` password hashing, native WebSockets.

**Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router,
Axios.

**Infra:** Docker Compose (Postgres + Redis + backend in one command).

## Project structure

```
.
├── backend/
│   ├── app/
│   │   ├── main.py            # app entrypoint, CORS, startup, hold-expiry worker
│   │   ├── models.py          # SQLAlchemy models (User, Event, Seat, Reservation)
│   │   ├── reservations.py    # Seat locking, hold expiry, and availability
│   │   ├── schemas.py         # Pydantic request/response schemas
│   │   ├── auth.py            # JWT, bcrypt, and role-check dependencies
│   │   ├── redis_client.py    # Redis utility retained from the original setup
│   │   ├── websocket_manager.py
│   │   ├── seed.py            # demo data seeder
│   │   ├── promote_admin.py   # one-off script to grant a user admin rights
│   │   └── routers/
│   │       ├── auth.py        # user + organiser registration/login, /auth/me
│   │       ├── events.py      # public browse; organiser-owned event management
│   │       ├── seats.py       # Seat maps, multi-seat holds, /ws/events/{id}
│   │       └── bookings.py    # Confirmation, cancellation, booking history
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   └── src/
│       ├── pages/SeatMap.tsx  # multi-seat selection, hold timer, confirmation
│       ├── pages/MyBookings.tsx
│       ├── pages/Events.tsx   # public event list + admin controls
│       ├── pages/OrganiserDashboard.tsx
│       ├── context/AuthContext.tsx
│       ├── hooks/useWebSocket.ts
│       └── ...
└── docker-compose.yml
```

## Running it locally

### Deploying to Render

The root `render.yaml` Blueprint deploys the frontend and API together, along
with PostgreSQL and Redis. To deploy:

1. Open [Deploy to Render](https://render.com/deploy?repo=https://github.com/239y1a0515-boop/EventSeatBooking).
2. Connect your GitHub account and authorize Render to read this repository.
3. Review the Blueprint and choose **Apply**.

The free plan is intended for demos: the web service spins down when idle,
free Redis data is not persisted, and the free PostgreSQL database expires
after 30 days. Upgrade the database before expiry if you need to keep bookings.
The Render deployment seeds the eight demo events automatically when its
database is empty.

### Option A — Docker Compose (fastest)

```bash
cp backend/.env.example backend/.env
docker compose up --build
# in another terminal, seed demo events:
docker compose exec backend python -m app.seed
```

Backend runs at `http://localhost:8000` (docs at `/docs`).

### Option B — Manual

**Backend:**
```bash
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # then point DATABASE_URL / REDIS_URL at your local instances
python -m app.seed
uvicorn app.main:app --reload
```

**Frontend:**
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Visit `http://localhost:5173`.

### Organiser accounts and admin access

Organisers can register or sign in from **Organiser signup** / **Organiser
login** in the navigation. Their dashboard is available at
`/organiser/dashboard`; event changes are restricted to the authenticated
organiser who created each event.

Admins can also access the organiser dashboard and manage all events.
Promote a trusted account from the backend folder:

With your virtual environment active:

```bash
python -m app.promote_admin your-email@example.com
```

Log out and back in so your session picks up the updated role.

## API overview

| Method | Endpoint                | Description                                  | Access        |
|--------|--------------------------|-----------------------------------------------|---------------|
| POST   | `/auth/register`        | Create account                                | Public        |
| POST   | `/auth/login`            | Get JWT access token                          | Public        |
| POST   | `/auth/organiser/register` | Register organiser account                   | Public        |
| POST   | `/auth/organiser/login` | Organiser-only login                          | Public        |
| GET    | `/auth/me`               | Get current user and role                     | Authenticated |
| GET    | `/events`                | List events and available seat counts         | Public        |
| GET    | `/events/mine`           | List events owned by current organiser        | Organiser     |
| GET    | `/events/{id}`           | Get one event                                 | Public        |
| POST   | `/events`                | Create event and fixed-capacity seat grid     | Organiser     |
| PUT    | `/events/{id}`           | Update an owned event                         | Owner/admin   |
| DELETE | `/events/{id}`           | Delete an owned event                         | Owner/admin   |
| GET    | `/events/{id}/seats`     | Seat map with live status                     | Public        |
| POST   | `/events/{id}/holds`     | Hold 1-N seats for 2 minutes                  | Authenticated |
| DELETE | `/holds/{id}`            | Cancel your active hold                       | Authenticated |
| POST   | `/seats/{id}/lock`       | Compatibility endpoint for a one-seat hold    | Authenticated |
| POST   | `/bookings`              | Confirm a hold with an idempotency key        | Authenticated |
| DELETE | `/bookings/{id}`         | Cancel your confirmed booking                 | Authenticated |
| GET    | `/bookings/me`           | List active holds and booking history         | Authenticated |
| WS     | `/ws/events/{id}`        | Live seat status broadcast                    | Public        |
| GET    | `/health`                | Health check                                  | Public        |

## What I'd add next

- Automated tests (pytest for the lock/booking race conditions specifically)
- Payment integration (Stripe, as in my other projects)
- Alembic migrations instead of manual `ALTER TABLE` / `create_all`
- Rate limiting on the lock endpoint to prevent hold-spam

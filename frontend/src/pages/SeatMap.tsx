import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useSeatWebSocket } from "../hooks/useWebSocket";
import Seat from "../components/Seat";
import type { EventItem, Reservation, Seat as SeatType, WsMessage } from "../types";

export default function SeatMap() {
  const { eventId } = useParams();
  const id = Number(eventId);
  const { user } = useAuth();
  const navigate = useNavigate();

  const [event, setEvent] = useState<EventItem | null>(null);
  const [seats, setSeats] = useState<SeatType[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [hold, setHold] = useState<Reservation | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<Reservation | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const fetchSeatMap = useCallback(async () => {
    const response = await api.get(`/events/${id}/seats`);
    setEvent(response.data.event);
    setSeats(response.data.seats);
  }, [id]);

  useEffect(() => {
    fetchSeatMap().catch(() => setError("Could not load this event's seats."));
  }, [fetchSeatMap]);

  useEffect(() => {
    if (!user) return;
    api.get<Reservation[]>("/bookings/me").then((response) => {
      const currentHold = response.data.find(
        (reservation) =>
          reservation.event_id === id &&
          reservation.status === "held" &&
          reservation.expires_at &&
          Date.parse(reservation.expires_at) > Date.now(),
      );
      if (currentHold) {
        setHold(currentHold);
        setSeats((current) =>
          current.map((seat) =>
            currentHold.seat_ids.includes(seat.id)
              ? { ...seat, status: "locked", locked_by_me: true }
              : seat,
          ),
        );
      }
    }).catch(() => setError("Could not load your active seat holds."));
  }, [id, user]);

  const handleWsMessage = useCallback((message: WsMessage) => {
    setSeats((current) =>
      current.map((seat) => {
        if (seat.id !== message.seat_id) return seat;
        if (message.type === "seat_locked") {
          return {
            ...seat,
            status: "locked",
            locked_by_me: message.user_id === user?.id,
          };
        }
        if (message.type === "seat_released") {
          return { ...seat, status: "available", locked_by_me: false };
        }
        return { ...seat, status: "booked", locked_by_me: false };
      }),
    );
    if (message.type === "seat_released" || message.type === "seat_booked") {
      setSelectedIds((current) => current.filter((seatId) => seatId !== message.seat_id));
    }
  }, [user?.id]);
  useSeatWebSocket(id, handleWsMessage);

  useEffect(() => {
    if (!hold?.expires_at) {
      setSecondsLeft(0);
      return;
    }
    const updateCountdown = () => {
      const seconds = Math.max(0, Math.ceil((Date.parse(hold.expires_at!) - Date.now()) / 1000));
      setSecondsLeft(seconds);
      if (seconds === 0) {
        setHold(null);
        setIdempotencyKey(null);
        setError("Your seat hold expired. Select seats again to continue.");
        fetchSeatMap().catch(() => setError("Hold expired and the seat map could not be refreshed."));
      }
    };
    updateCountdown();
    const interval = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(interval);
  }, [fetchSeatMap, hold]);

  function toggleSeat(seat: SeatType) {
    if (hold || seat.status !== "available") return;
    setError(null);
    setSelectedIds((current) =>
      current.includes(seat.id)
        ? current.filter((seatId) => seatId !== seat.id)
        : [...current, seat.id],
    );
  }

  async function handleHoldSeats() {
    if (selectedIds.length === 0) return;
    setError(null);
    try {
      const response = await api.post<Reservation>(`/events/${id}/holds`, {
        seat_ids: selectedIds,
      });
      setHold(response.data);
      setIdempotencyKey(null);
      setSelectedIds([]);
      setSeats((current) =>
        current.map((seat) =>
          response.data.seat_ids.includes(seat.id)
            ? { ...seat, status: "locked", locked_by_me: true }
            : seat,
        ),
      );
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not hold those seats. Please try again.");
      await fetchSeatMap();
    }
  }

  async function handleConfirm() {
    if (!hold) return;
    setConfirming(true);
    setError(null);
    const key = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(key);
    try {
      const response = await api.post<Reservation>("/bookings", {
        hold_id: hold.id,
        idempotency_key: key,
      });
      setConfirmedBooking(response.data);
      setHold(null);
      setIdempotencyKey(null);
      try {
        await fetchSeatMap();
      } catch {
        setError("Booking confirmed, but seat availability could not be refreshed.");
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Booking confirmation failed. You can safely retry.");
      await fetchSeatMap();
    } finally {
      setConfirming(false);
    }
  }

  async function handleCancelHold() {
    if (!hold) return;
    try {
      await api.delete(`/holds/${hold.id}`);
      setHold(null);
      setIdempotencyKey(null);
      await fetchSeatMap();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not cancel this hold.");
    }
  }

  const seatsByRow = useMemo(() => {
    const grouped: Record<string, SeatType[]> = {};
    for (const seat of seats) {
      grouped[seat.row_label] = grouped[seat.row_label] || [];
      grouped[seat.row_label].push(seat);
    }
    return grouped;
  }, [seats]);

  if (!event) {
    return (
      <p role={error ? "alert" : undefined} className="mt-16 text-center text-slate-500">
        {error || "Loading seat map..."}
      </p>
    );
  }

  if (confirmedBooking) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <section className="rounded-3xl border border-emerald-200 bg-white p-8 text-center shadow-xl shadow-emerald-900/5">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-2xl text-emerald-700">
            ✓
          </div>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-emerald-700">
            Booking confirmed
          </p>
          <h1 className="mt-2 text-3xl font-black text-slate-950">{event.name}</h1>
          <p className="mt-5 text-sm text-slate-500">Booking ID</p>
          <p className="text-xl font-black text-slate-900">#{confirmedBooking.id}</p>
          <p className="mt-4 text-sm text-slate-500">
            Seat{confirmedBooking.seat_labels.length === 1 ? "" : "s"}
          </p>
          <p className="text-lg font-bold text-slate-900">
            {confirmedBooking.seat_labels.join(", ")}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button
              onClick={() => navigate("/my-bookings")}
              className="rounded-xl bg-violet-600 px-5 py-3 text-sm font-bold text-white hover:bg-violet-500"
            >
              View My Bookings
            </button>
            <button
              onClick={() => navigate("/")}
              className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              Browse events
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 pb-32 pt-8">
      <div className="mb-6 rounded-3xl bg-slate-950 p-6 text-white shadow-xl shadow-slate-900/10 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-violet-400">Seat selection</p>
        <h1 className="mt-2 text-3xl font-black">{event.name}</h1>
        <p className="mt-2 text-sm text-slate-300">
          {event.venue} · ₹{Number(event.price).toLocaleString("en-IN")} per seat
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 shadow-sm">
        <Legend color="bg-seatAvailable" label="Available" />
        <Legend color="bg-seatLocked" label="Held by someone" />
        <Legend color="bg-seatMine" label="Held by you" />
        <Legend color="bg-seatBooked" label="Booked" />
      </div>

      {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}

      <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8">
        <div className="mx-auto w-fit space-y-2">
          {Object.entries(seatsByRow).map(([row, rowSeats]) => (
            <div key={row} className="flex items-center gap-2">
              <span className="w-4 text-xs text-slate-400">{row}</span>
              <div className="flex gap-1.5">
                {rowSeats.map((seat) => (
                  <Seat
                    key={seat.id}
                    seat={seat}
                    selected={selectedIds.includes(seat.id)}
                    onClick={toggleSeat}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mx-auto mt-8 max-w-md border-t-4 border-slate-300 pt-3 text-center text-xs font-bold tracking-[0.35em] text-slate-400">SCREEN</div>
      </div>

      {!hold && selectedIds.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 p-4 shadow-2xl backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <p className="text-sm font-medium">{selectedIds.length} seat(s) selected</p>
            <button
              onClick={handleHoldSeats}
              className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-600/20 hover:bg-violet-500"
            >
              Hold seats for 2 minutes
            </button>
          </div>
        </div>
      )}

      {hold && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 p-4 shadow-2xl backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">
                Holding {hold.seat_labels.join(", ")} — expires in {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
              </p>
              <p className="text-xs text-slate-500">Confirm before the timer reaches zero.</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleCancelHold}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100"
              >
                Cancel hold
              </button>
              <button
                onClick={handleConfirm}
                disabled={confirming}
                className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-600/20 hover:bg-violet-500 disabled:opacity-50"
              >
                {confirming ? "Confirming..." : "Confirm Booking"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={`h-3 w-3 rounded-sm ${color}`} />
      {label}
    </div>
  );
}

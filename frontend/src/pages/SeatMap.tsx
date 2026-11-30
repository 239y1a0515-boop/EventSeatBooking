import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useSeatWebSocket } from "../hooks/useWebSocket";
import Seat from "../components/Seat";
import type { EventItem, Seat as SeatType, WsMessage } from "../types";

const LOCK_TTL_SECONDS = 300;

export default function SeatMap() {
  const { eventId } = useParams();
  const id = Number(eventId);
  const { user } = useAuth();
  const navigate = useNavigate();

  const [event, setEvent] = useState<EventItem | null>(null);
  const [seats, setSeats] = useState<SeatType[]>([]);
  const [mySeat, setMySeat] = useState<SeatType | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  const fetchSeatMap = useCallback(() => {
    api.get(`/events/${id}/seats`).then((res) => {
      setEvent(res.data.event);
      setSeats(res.data.seats);
    });
  }, [id]);

  useEffect(() => {
    fetchSeatMap();
  }, [fetchSeatMap]);

  // Live updates from other users' actions on this event.
  const handleWsMessage = useCallback((msg: WsMessage) => {
    setSeats((prev) =>
      prev.map((s) => {
        if (s.id !== msg.seat_id) return s;
        if (msg.type === "seat_locked") return { ...s, status: "locked", locked_by_me: false };
        if (msg.type === "seat_released") return { ...s, status: "available", locked_by_me: false };
        if (msg.type === "seat_booked") return { ...s, status: "booked", locked_by_me: false };
        return s;
      })
    );
  }, []);
  useSeatWebSocket(id, handleWsMessage);

  // Countdown for the seat I'm currently holding.
  useEffect(() => {
    if (!mySeat) return;
    setSecondsLeft(LOCK_TTL_SECONDS);
    const interval = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(interval);
          setMySeat(null);
          fetchSeatMap();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [mySeat, fetchSeatMap]);

  async function handleSeatClick(seat: SeatType) {
    if (!user) {
      navigate("/login");
      return;
    }
    setError(null);

    if (seat.locked_by_me) {
      // Clicking your own held seat opens the confirm step (no-op here,
      // the "Confirm Booking" button below handles it).
      return;
    }

    try {
      await api.post(`/seats/${seat.id}/lock`);
      setMySeat(seat);
      setSeats((prev) =>
        prev.map((s) => (s.id === seat.id ? { ...s, status: "locked", locked_by_me: true } : s))
      );
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not hold that seat — try another.");
      fetchSeatMap();
    }
  }

  async function handleConfirm() {
    if (!mySeat) return;
    setConfirming(true);
    setError(null);
    try {
      await api.post("/bookings", { seat_id: mySeat.id });
      setConfirmed(true);
      setMySeat(null);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Booking failed — the seat may have been taken.");
      fetchSeatMap();
      setMySeat(null);
    } finally {
      setConfirming(false);
    }
  }

  async function handleCancelHold() {
    if (!mySeat) return;
    await api.delete(`/seats/${mySeat.id}/lock`);
    setSeats((prev) =>
      prev.map((s) => (s.id === mySeat.id ? { ...s, status: "available", locked_by_me: false } : s))
    );
    setMySeat(null);
  }

  const seatsByRow = useMemo(() => {
    const grouped: Record<string, SeatType[]> = {};
    for (const seat of seats) {
      grouped[seat.row_label] = grouped[seat.row_label] || [];
      grouped[seat.row_label].push(seat);
    }
    return grouped;
  }, [seats]);

  if (!event) return <p className="text-center mt-16 text-slate-500">Loading seat map...</p>;

  if (confirmed) {
    return (
      <div className="max-w-md mx-auto mt-16 bg-white p-8 rounded-xl shadow-sm text-center">
        <h1 className="text-xl font-bold text-green-700 mb-2">Booking Confirmed 🎉</h1>
        <p className="text-slate-600 text-sm mb-6">
          Your seat for <strong>{event.name}</strong> is booked.
        </p>
        <button
          onClick={() => navigate("/")}
          className="bg-slate-900 text-white rounded px-4 py-2 text-sm"
        >
          Back to events
        </button>
      </div>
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

      {error && <p className="text-red-600 text-sm mb-3">{error}</p>}

      <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8">
        <div className="mx-auto w-fit space-y-2">
          {Object.entries(seatsByRow).map(([row, rowSeats]) => (
            <div key={row} className="flex items-center gap-2">
              <span className="w-4 text-xs text-slate-400">{row}</span>
              <div className="flex gap-1.5">
                {rowSeats.map((seat) => (
                  <Seat key={seat.id} seat={seat} onClick={handleSeatClick} />
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mx-auto mt-8 max-w-md border-t-4 border-slate-300 pt-3 text-center text-xs font-bold tracking-[0.35em] text-slate-400">SCREEN</div>
      </div>

      {mySeat && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 p-4 shadow-2xl backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">
                Holding seat {mySeat.label} — expires in {secondsLeft}s
              </p>
              <p className="text-xs text-slate-500">Confirm now to lock in your booking.</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleCancelHold}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100"
              >
                Cancel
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
      <span className={`w-3 h-3 rounded-sm ${color}`} />
      {label}
    </div>
  );
}

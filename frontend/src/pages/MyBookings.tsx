import { useCallback, useEffect, useState } from "react";
import api from "../api/client";
import type { Reservation } from "../types";

const sections: { title: string; statuses: Reservation["status"][] }[] = [
  { title: "Active holds", statuses: ["held"] },
  { title: "Confirmed bookings", statuses: ["confirmed"] },
  { title: "Cancelled or expired", statuses: ["cancelled", "expired"] },
];

export default function MyBookings() {
  const [bookings, setBookings] = useState<Reservation[]>([]);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    try {
      const response = await api.get<Reservation[]>("/bookings/me");
      setBookings(response.data);
      setError(null);
    } catch {
      setError("Could not load your bookings. Please try again.");
    }
  }, []);

  useEffect(() => {
    loadBookings();
    const refresh = window.setInterval(loadBookings, 10000);
    const countdown = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(refresh);
      window.clearInterval(countdown);
    };
  }, [loadBookings]);

  async function cancel(reservation: Reservation) {
    try {
      const endpoint = reservation.status === "held" ? "/holds" : "/bookings";
      await api.delete(`${endpoint}/${reservation.id}`);
      await loadBookings();
    } catch {
      setError("Could not cancel this item. It may have changed; refresh and try again.");
    }
  }

  function displayStatus(reservation: Reservation): Reservation["status"] {
    if (
      reservation.status === "held" &&
      reservation.expires_at &&
      Date.parse(reservation.expires_at) <= now
    ) {
      return "expired";
    }
    return reservation.status;
  }

  function holdTimeLeft(reservation: Reservation): string {
    if (!reservation.expires_at) return "";
    const seconds = Math.max(0, Math.ceil((Date.parse(reservation.expires_at) - now) / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} remaining`;
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <header className="mb-8">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-violet-600">Your account</p>
        <h1 className="mt-2 text-3xl font-black">My bookings</h1>
        <p className="mt-2 text-sm text-slate-500">Manage active holds and review your booking history.</p>
      </header>
      {error && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="space-y-8">
        {sections.map((section) => {
          const items = bookings.filter((item) => section.statuses.includes(displayStatus(item)));
          return (
            <section key={section.title}>
              <h2 className="mb-3 text-lg font-bold">{section.title}</h2>
              {items.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-500">
                  Nothing here yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {items.map((reservation) => {
                    const status = displayStatus(reservation);
                    return (
                      <article
                        key={reservation.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                      >
                        <div>
                          <h3 className="font-bold text-slate-900">{reservation.event_name}</h3>
                          <p className="mt-1 text-xs font-semibold text-slate-500">
                            {status === "confirmed" ? "Booking" : "Hold"} #{reservation.id}
                          </p>
                          <p className="mt-1 text-sm text-slate-600">
                            Seat{reservation.seat_labels.length === 1 ? "" : "s"}: {reservation.seat_labels.join(", ")}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {status === "held" && reservation.expires_at
                              ? holdTimeLeft(reservation)
                              : status === "confirmed" && reservation.confirmed_at
                                ? `Confirmed ${new Date(reservation.confirmed_at).toLocaleString()}`
                                : `${status[0].toUpperCase()}${status.slice(1)} · ${new Date(reservation.created_at).toLocaleString()}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className={`rounded-full px-3 py-1 text-xs font-bold ${
                            status === "confirmed"
                              ? "bg-emerald-100 text-emerald-800"
                              : status === "held"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-100 text-slate-600"
                          }`}>
                            {status}
                          </span>
                          {(status === "held" || status === "confirmed") && (
                            <button
                              onClick={() => cancel(reservation)}
                              className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                            >
                              {status === "held" ? "Cancel hold" : "Cancel booking"}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </main>
  );
}

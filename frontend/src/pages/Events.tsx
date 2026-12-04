import { FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { EventItem } from "../types";

const emptyForm = { name: "", venue: "", event_time: "", rows: 6, cols: 8, price: "" };

type EventArtwork = {
  src: string;
  alt: string;
  credit?: {
    href: string;
    label: string;
  };
};

function getEventArtwork(name: string): EventArtwork {
  const eventName = name.toLowerCase();

  if (eventName.includes("comedy") || eventName.includes("stand-up")) {
    return { src: "/assets/events/comedy.jpg", alt: "Comedian performing on stage" };
  }
  if (eventName.includes("food")) {
    return { src: "/assets/events/food-festival.jpg", alt: "Food festival dishes ready to enjoy" };
  }
  if (eventName.includes("tech") || eventName.includes("conference")) {
    return { src: "/assets/events/tech-conference.jpg", alt: "Audience attending a technology conference" };
  }
  if (eventName.includes("kabaddi") || eventName.includes("sport")) {
    return { src: "/assets/events/sports.jpg", alt: "Sports action in a packed stadium" };
  }
  if (eventName.includes("workshop")) {
    return { src: "/assets/events/workshop.jpg", alt: "People collaborating in a workshop" };
  }
  if (eventName.includes("college")) {
    return { src: "/assets/events/college-fest.jpg", alt: "College festival crowd celebrating under confetti" };
  }
  if (eventName.includes("cultural") || eventName.includes("dance")) {
    return {
      src: "/assets/events/cultural-dance.jpg",
      alt: "Bharatanatyam dancer performing on stage",
      credit: {
        href: "https://commons.wikimedia.org/wiki/File:Bharata_Natyam_Performance_DS.jpg",
        label: "Photo: Augustus Binu · CC BY-SA 3.0",
      },
    };
  }
  if (eventName.includes("theater") || eventName.includes("theatre")) {
    return { src: "/assets/events/theater.jpg", alt: "Theater performers on a dramatic stage" };
  }
  if (eventName.includes("sunburn")) {
    return { src: "/assets/events/concert-sunburn.jpg", alt: "Live DJ concert with a cheering crowd" };
  }
  if (eventName.includes("indie")) {
    return { src: "/assets/events/concert-indie.jpg", alt: "Indie music concert beneath glowing stage lights" };
  }
  return { src: "/assets/events/concert-coldplay.jpg", alt: "Live music performance with a concert crowd" };
}

export default function Events() {
  const { user } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchEvents = useCallback(() => {
    return api
      .get<EventItem[]>("/events")
      .then((res) => {
        setEvents(res.data);
        setError(null);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchEvents().catch(() => setError("Could not load events."));
    const interval = window.setInterval(() => {
      fetchEvents().catch(() => setError("Could not refresh event availability."));
    }, 10000);
    return () => window.clearInterval(interval);
  }, [fetchEvents]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.post("/events", {
        name: form.name,
        venue: form.venue,
        event_time: new Date(form.event_time).toISOString(),
        rows: Number(form.rows),
        cols: Number(form.cols),
        price: Number(form.price),
      });
      setForm(emptyForm);
      setShowForm(false);
      fetchEvents();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not create event.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: number) {
    if (!confirm("Delete this event? This also removes its bookings.")) return;
    await api.delete(`/events/${id}`);
    fetchEvents();
  }

  if (loading) {
    return (
      <div className="grid min-h-[60vh] place-items-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-violet-100 border-t-violet-600" />
      </div>
    );
  }

  return (
    <main className="pb-20">
      <section className="overflow-hidden bg-slate-950 px-4 pb-10 pt-12 text-white">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-2xl">
            <p className="mb-3 text-sm font-bold uppercase tracking-[0.25em] text-violet-400">Live experiences</p>
            <h1 className="text-4xl font-black tracking-tight sm:text-5xl">
              Find your next <span className="text-violet-400">favorite event</span>
            </h1>
            <p className="mt-4 max-w-xl text-base leading-7 text-slate-300">
              Discover concerts, shows, conferences and more. Pick the perfect seat and book it in real time.
            </p>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4">
        <div className="-mt-5 flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xl shadow-slate-900/5">
          <div>
            <h2 className="text-lg font-black text-slate-900">Upcoming Events</h2>
            <p className="text-sm text-slate-500">{events.length} experiences available</p>
          </div>
          {user?.is_admin && (
            <button
              onClick={() => setShowForm((s) => !s)}
              className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-600/20 hover:bg-violet-500"
            >
              {showForm ? "Cancel" : "+ Create Event"}
            </button>
          )}
        </div>

        {error && !showForm && (
          <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>
        )}

        {showForm && (
          <form onSubmit={handleCreate} className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="grid gap-3 md:grid-cols-2">
              <input
                required
                placeholder="Event name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:border-violet-400 focus:ring-4 focus:ring-violet-100"
              />
              <input
                required
                placeholder="Venue"
                value={form.venue}
                onChange={(e) => setForm({ ...form, venue: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:border-violet-400 focus:ring-4 focus:ring-violet-100"
              />
              <input
                required
                type="datetime-local"
                value={form.event_time}
                onChange={(e) => setForm({ ...form, event_time: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:border-violet-400 focus:ring-4 focus:ring-violet-100 md:col-span-2"
              />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3">
            <input
              required
              type="number"
              min={1}
              max={26}
              placeholder="Rows"
              value={form.rows}
              onChange={(e) => setForm({ ...form, rows: Number(e.target.value) })}
              className="border rounded px-3 py-2 text-sm"
            />
            <input
              required
              type="number"
              min={1}
              max={30}
              placeholder="Seats per row"
              value={form.cols}
              onChange={(e) => setForm({ ...form, cols: Number(e.target.value) })}
              className="rounded-xl border border-slate-200 px-3 py-3 text-sm"
            />
            <input
              required
              type="number"
              min={0}
              placeholder="Price (₹)"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              className="rounded-xl border border-slate-200 px-3 py-3 text-sm"
            />
            </div>
            {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="mt-4 w-full rounded-xl bg-violet-600 py-3 text-sm font-bold text-white hover:bg-violet-500 disabled:opacity-50"
            >
              {submitting ? "Creating..." : "Create Event"}
            </button>
          </form>
        )}

        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => {
            const date = new Date(event.event_time);
            const artwork = getEventArtwork(event.name);
            return (
              <article key={event.id} className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm hover:-translate-y-1 hover:shadow-xl">
                <Link to={`/events/${event.id}`} className="block">
                  <div className="relative h-48 overflow-hidden bg-slate-900 text-white">
                    <img
                      src={artwork.src}
                      alt={artwork.alt}
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/45 via-transparent to-slate-950/20" />
                    <div className="absolute right-4 top-4 rounded-xl bg-white/95 px-3 py-2 text-center text-slate-900 shadow-lg">
                      <span className="block text-xs font-bold uppercase text-violet-600">{date.toLocaleString("en-IN", { month: "short" })}</span>
                      <span className="block text-xl font-black">{date.getDate()}</span>
                    </div>
                  </div>
                  <div className="p-5">
                    <h3 className="text-lg font-black leading-tight text-slate-900 group-hover:text-violet-700">{event.name}</h3>
                    <p className="mt-2 text-sm text-slate-500">{event.venue}</p>
                    <p className="mt-1 text-xs font-medium text-slate-400">{date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</p>
                    {event.description && (
                      <p className="mt-2 line-clamp-2 text-sm text-slate-600">{event.description}</p>
                    )}
                    <p className="mt-2 text-xs font-semibold text-emerald-700">
                      {event.available_seats ?? 0} of {event.capacity ?? 0} seats available
                    </p>
                    <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                      <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">From</span>
                      <span className="text-lg font-black text-slate-900">₹{Number(event.price).toLocaleString("en-IN")}</span>
                    </div>
                  </div>
                </Link>
                {artwork.credit && (
                  <a
                    href={artwork.credit.href}
                    target="_blank"
                    rel="noreferrer"
                    className="block border-t border-slate-100 px-5 py-2 text-[11px] text-slate-500 hover:text-violet-700"
                  >
                    {artwork.credit.label}
                  </a>
                )}
                {user?.is_admin && (
                  <button
                    onClick={() => handleDelete(event.id)}
                    className="mx-5 mb-4 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50"
                  >
                    Delete event
                  </button>
                )}
              </article>
            );
          })}
        </div>
        {events.length === 0 && (
          <p className="mt-10 text-center text-sm text-slate-500">
            No events yet {user?.is_admin ? '— use "Create Event" above.' : "— check back soon."}
          </p>
        )}
      </div>
    </main>
  );
}
import { FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/client";
import type { EventItem } from "../types";

type EventForm = {
  name: string;
  venue: string;
  description: string;
  event_time: string;
  capacity: string;
  price: string;
};

const emptyForm: EventForm = {
  name: "",
  venue: "",
  description: "",
  event_time: "",
  capacity: "50",
  price: "0",
};

function localDateTime(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

export default function OrganiserDashboard() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [form, setForm] = useState<EventForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    try {
      const response = await api.get<EventItem[]>("/events/mine");
      setEvents(response.data);
      setError(null);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not load your events.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  function startCreate() {
    setForm(emptyForm);
    setEditingId(null);
    setShowForm(true);
    setError(null);
  }

  function startEdit(event: EventItem) {
    setForm({
      name: event.name,
      venue: event.venue,
      description: event.description,
      event_time: localDateTime(event.event_time),
      capacity: String(event.capacity),
      price: String(Number(event.price)),
    });
    setEditingId(event.id);
    setShowForm(true);
    setError(null);
  }

  async function submitEvent(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const data = {
      name: form.name.trim(),
      venue: form.venue.trim(),
      description: form.description.trim(),
      event_time: new Date(form.event_time).toISOString(),
      price: Number(form.price),
    };
    try {
      if (editingId !== null) {
        await api.put(`/events/${editingId}`, data);
      } else {
        await api.post("/events", {
          ...data,
          capacity: Number(form.capacity),
        });
      }
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm);
      await loadEvents();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not save this event.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteEvent(event: EventItem) {
    if (!window.confirm(`Delete "${event.name}"? This also removes its bookings.`)) return;
    setError(null);
    try {
      await api.delete(`/events/${event.id}`);
      await loadEvents();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not delete this event.");
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-violet-600">
            Event management
          </p>
          <h1 className="mt-2 text-3xl font-black">Organiser dashboard</h1>
          <p className="mt-2 text-sm text-slate-500">
            Create events and manage the events you organise.
          </p>
        </div>
        <div className="flex gap-3">
          <Link
            to="/"
            className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            Browse events
          </Link>
          <button
            onClick={showForm ? () => setShowForm(false) : startCreate}
            className="rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-violet-600/20 hover:bg-violet-500"
          >
            {showForm ? "Close form" : "+ Create Event"}
          </button>
        </div>
      </header>

      {error && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {showForm && (
        <form
          onSubmit={submitEvent}
          className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2 className="mb-4 text-lg font-black">
            {editingId === null ? "Create an event" : "Edit event"}
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1 text-sm font-semibold text-slate-700">
              Event name
              <input
                required
                maxLength={200}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 font-normal"
              />
            </label>
            <label className="space-y-1 text-sm font-semibold text-slate-700">
              Venue
              <input
                required
                maxLength={200}
                value={form.venue}
                onChange={(e) => setForm({ ...form, venue: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 font-normal"
              />
            </label>
            <label className="space-y-1 text-sm font-semibold text-slate-700">
              Date and time
              <input
                required
                type="datetime-local"
                value={form.event_time}
                onChange={(e) => setForm({ ...form, event_time: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 font-normal"
              />
            </label>
            {editingId === null ? (
              <label className="space-y-1 text-sm font-semibold text-slate-700">
                Fixed seat capacity
                <input
                  required
                  type="number"
                  min={1}
                  max={780}
                  value={form.capacity}
                  onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 font-normal"
                />
              </label>
            ) : (
              <label className="space-y-1 text-sm font-semibold text-slate-700">
                Fixed seat capacity
                <input
                  disabled
                  value={form.capacity}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 font-normal text-slate-500"
                />
              </label>
            )}
            <label className="space-y-1 text-sm font-semibold text-slate-700 md:col-span-2">
              Description
              <textarea
                maxLength={5000}
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 font-normal"
              />
            </label>
            <label className="space-y-1 text-sm font-semibold text-slate-700">
              Ticket price
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 font-normal"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="mt-4 rounded-xl bg-violet-600 px-5 py-3 text-sm font-bold text-white hover:bg-violet-500 disabled:opacity-50"
          >
            {saving ? "Saving..." : editingId === null ? "Create Event" : "Save changes"}
          </button>
        </form>
      )}

      <section>
        <h2 className="mb-4 text-xl font-black">Your events</h2>
        {loading ? (
          <p className="text-sm text-slate-500">Loading events...</p>
        ) : events.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
            You haven’t created any events yet.
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {events.map((event) => (
              <article
                key={event.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-black">{event.name}</h3>
                    <p className="mt-1 text-sm text-slate-500">{event.venue}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {new Date(event.event_time).toLocaleString()}
                    </p>
                  </div>
                  <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700">
                    {event.capacity} seats
                  </span>
                </div>
                {event.description && (
                  <p className="mt-3 text-sm text-slate-600">{event.description}</p>
                )}
                <p className="mt-3 text-sm font-semibold text-emerald-700">
                  {event.available_seats ?? event.capacity} seats available
                </p>
                <div className="mt-4 flex gap-2 border-t border-slate-100 pt-4">
                  <button
                    onClick={() => startEdit(event)}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => deleteEvent(event)}
                    className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

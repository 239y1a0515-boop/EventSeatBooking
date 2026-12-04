import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Register({ organiser = false }: { organiser?: boolean }) {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register(name, email, password, organiser ? "organiser" : "user");
      navigate(organiser ? "/organiser/dashboard" : "/");
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Could not create account.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-[calc(100vh-65px)] place-items-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-2xl shadow-slate-900/10 sm:p-9">
      <div className="mb-7">
        <span className="text-3xl">✨</span>
        <h1 className="mt-3 text-3xl font-black tracking-tight">
          {organiser ? "Create organiser account" : "Create your account"}
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          {organiser
            ? "Register to publish and manage your events."
            : "Join SeatBooker and reserve your next experience."}
        </p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <input
          required
          placeholder="Full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:border-violet-400 focus:ring-4 focus:ring-violet-100"
        />
        <input
          type="email"
          required
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:border-violet-400 focus:ring-4 focus:ring-violet-100"
        />
        <input
          type="password"
          required
          minLength={8}
          maxLength={72}
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:border-violet-400 focus:ring-4 focus:ring-violet-100"
        />
        {error && <p className="text-red-600 text-sm">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-violet-600 py-3 text-sm font-bold text-white shadow-lg shadow-violet-600/20 hover:bg-violet-500 disabled:opacity-50"
        >
          {submitting ? "Creating..." : organiser ? "Register as organiser" : "Sign up"}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-slate-500">
        {organiser ? (
          <>Already an organiser? <Link to="/organiser/login" className="font-bold text-violet-700 hover:text-violet-500">Organiser login</Link></>
        ) : (
          <>Already have an account? <Link to="/login" className="font-bold text-violet-700 hover:text-violet-500">Log in</Link></>
        )}
      </p>
      </div>
    </main>
  );
}

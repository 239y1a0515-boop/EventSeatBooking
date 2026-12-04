import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <nav className="sticky top-0 z-40 border-b border-white/10 bg-slate-950/95 px-4 py-3 text-white backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between">
        <Link to="/" className="flex items-center gap-2 text-lg font-black tracking-tight">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-500 text-base shadow-lg shadow-violet-500/20">
            🎟
          </span>
          <span>SeatBooker</span>
        </Link>

        <div className="flex max-w-[190px] flex-wrap items-center justify-end gap-1 text-xs sm:max-w-none sm:gap-2 sm:text-sm">
          {user ? (
            <>
              {(user.role === "organiser" || user.is_admin) ? (
                <Link
                  to="/organiser/dashboard"
                  className="rounded-lg px-3 py-2 font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  Organiser dashboard
                </Link>
              ) : (
                <Link
                  to="/organiser/register"
                  className="rounded-lg px-2 py-2 font-semibold text-slate-300 hover:bg-slate-800 hover:text-white sm:px-3"
                >
                  Become an organiser
                </Link>
              )}
              <Link
                to="/my-bookings"
                className="rounded-lg px-3 py-2 font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                My bookings
              </Link>
              <span className="hidden rounded-full border border-slate-700 px-3 py-1.5 text-slate-300 sm:block">
                Hi, {user.name}
              </span>
              <button
                onClick={() => {
                  logout();
                  navigate("/login");
                }}
                className="rounded-lg border border-slate-700 px-3 py-2 font-semibold text-slate-200 hover:border-slate-500 hover:bg-slate-800"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="rounded-lg px-3 py-2 font-semibold text-slate-300 hover:text-white">
                Login
              </Link>
              <Link
                to="/organiser/login"
                className="rounded-lg px-2 py-2 font-semibold text-slate-300 hover:text-white sm:px-3"
              >
                Organiser login
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-violet-500 px-4 py-2 font-bold text-white shadow-lg shadow-violet-500/20 hover:bg-violet-400"
              >
                Sign up
              </Link>
              <Link
                to="/organiser/register"
                className="rounded-lg border border-slate-700 px-2 py-2 font-semibold text-slate-200 hover:bg-slate-800 sm:px-3"
              >
                Organiser signup
              </Link>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}

import { Navigate, Route, Routes } from "react-router-dom";
import Navbar from "./components/Navbar";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Events from "./pages/Events";
import SeatMap from "./pages/SeatMap";
import MyBookings from "./pages/MyBookings";
import OrganiserDashboard from "./pages/OrganiserDashboard";
import { useAuth } from "./context/AuthContext";

function RequireAuth({ children }: { children: React.ReactElement }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? children : <Navigate to="/login" replace />;
}

function RequireOrganiser({ children }: { children: React.ReactElement }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/organiser/login" replace />;
  return user.role === "organiser" || user.is_admin
    ? children
    : <Navigate to="/" replace />;
}

export default function App() {
  return (
    <div className="min-h-screen">
      <Navbar />
      <Routes>
        <Route path="/" element={<Events />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/organiser/login" element={<Login organiser />} />
        <Route path="/organiser/register" element={<Register organiser />} />
        <Route
          path="/organiser/dashboard"
          element={
            <RequireOrganiser>
              <OrganiserDashboard />
            </RequireOrganiser>
          }
        />
        <Route
          path="/events/:eventId"
          element={
            <RequireAuth>
              <SeatMap />
            </RequireAuth>
          }
        />
        <Route
          path="/my-bookings"
          element={
            <RequireAuth>
              <MyBookings />
            </RequireAuth>
          }
        />
      </Routes>
    </div>
  );
}

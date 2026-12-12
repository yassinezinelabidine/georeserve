import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Shell from './components/Shell.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Users from './pages/Users.jsx';
import Animals from './pages/Animals.jsx';
import Plants from './pages/Plants.jsx';
import Observations from './pages/Observations.jsx';
import Documents from './pages/Documents.jsx';
import Stats from './pages/Stats.jsx';
import Discovery from './pages/Discovery.jsx';

function Loading() {
  return (
    <div className="centered">
      <div className="spinner" />
      <p>Chargement…</p>
    </div>
  );
}

function RequireAuth() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}

function RequireRole({ role, children }) {
  const { user } = useAuth();
  if (user?.role !== role) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/decouverte" element={<Discovery />} />
      <Route path="/login" element={<Login />} />
      <Route element={<RequireAuth />}>
        <Route element={<Shell />}>
          <Route index element={<Dashboard />} />
          <Route path="animaux" element={<Animals />} />
          <Route path="plantes" element={<Plants />} />
          <Route path="observations" element={<Observations />} />
          <Route path="documents" element={<Documents />} />
          <Route path="statistiques" element={<Stats />} />
          <Route
            path="utilisateurs"
            element={
              <RequireRole role="admin">
                <Users />
              </RequireRole>
            }
          />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

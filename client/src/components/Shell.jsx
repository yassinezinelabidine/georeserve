import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ROLE_LABELS, useAuth } from '../auth.jsx';

const NAV = [
  { to: '/', label: 'Tableau de bord', end: true },
  { to: '/utilisateurs', label: 'Utilisateurs', adminOnly: true },
  { to: '/animaux', label: 'Animaux' },
  { to: '/plantes', label: 'Flore' },
  { to: '/observations', label: 'Observations' },
  { to: '/documents', label: 'Bibliothèque' },
  { to: '/statistiques', label: 'Statistiques' },
];

export default function Shell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">🌿</span>
          <span>
            Géo<strong>Rêserve</strong>
          </span>
        </div>

        <nav className="nav">
          {NAV.filter((item) => !item.adminOnly || user.role === 'admin').map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}${item.soon ? ' soon' : ''}`}
              onClick={(e) => item.soon && e.preventDefault()}
            >
              <span>{item.label}</span>
              {item.soon && <span className="pill">bientôt</span>}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="avatar">{user.firstName[0]}{user.lastName[0]}</div>
          <div className="who">
            <strong>{user.firstName} {user.lastName}</strong>
            <span>{ROLE_LABELS[user.role]}</span>
          </div>
          <button className="btn ghost" onClick={handleLogout}>Déconnexion</button>
        </div>
      </aside>

      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}

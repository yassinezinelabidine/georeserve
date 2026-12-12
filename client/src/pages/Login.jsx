import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

export default function Login() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('admin@georeserve.tn');
  const [password, setPassword] = useState('Admin@123');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (loading) return null;
  if (user) return <Navigate to="/" replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-head">
          <span className="brand-mark big">🌿</span>
          <h1>Géo<strong>Rêserve</strong></h1>
          <p>Plateforme de gestion des réserves naturelles</p>
        </div>

        <form onSubmit={handleSubmit} className="stack">
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="username"
            />
          </label>

          <label>
            Mot de passe
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </label>

          {error && <div className="alert danger">{error}</div>}

          <button className="btn primary" disabled={submitting}>
            {submitting ? 'Connexion…' : 'Connexion'}
          </button>
        </form>

        <p className="hint">
          Comptes de démonstration : <code>admin@georeserve.tn</code> / <code>Admin@123</code>
        </p>
        <p className="hint">
          <Link to="/decouverte">Découvrir la réserve sans compte →</Link>
        </p>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { ROLE_LABELS, useAuth } from '../auth.jsx';

const ROLES = ['admin', 'contributeur', 'chercheur'];

const emptyForm = { firstName: '', lastName: '', email: '', role: 'contributeur', tempPassword: '' };

export default function Users() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);

  const load = () =>
    api('/users')
      .then((data) => setUsers(data.users))
      .catch((err) => setError(err.message));

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const data = await api('/users', { method: 'POST', body: JSON.stringify(form) });
      setUsers((prev) => [data.user, ...prev]);
      setNotice(
        `Compte créé pour ${data.user.firstName} ${data.user.lastName} (${data.user.email}). ` +
        `Mot de passe provisoire : ${data.tempPassword}`
      );
      setForm(emptyForm);
      setShowForm(false);
    } catch (err) {
      setError(err.message);
    }
  };

  const patch = async (id, payload) => {
    setError('');
    try {
      const data = await api(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      setUsers((prev) => prev.map((u) => (u.id === id ? data.user : u)));
    } catch (err) {
      setError(err.message);
    }
  };

  const deactivate = async (u) => {
    if (!window.confirm(`Désactiver le compte de ${u.firstName} ${u.lastName} ?`)) return;
    setError('');
    try {
      await api(`/users/${u.id}`, { method: 'DELETE' });
      setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, isActive: false } : x)));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Administration</p>
          <h1>Utilisateurs</h1>
          <p className="muted">Gérez les comptes et attribuez les rôles (PB2 · PB3).</p>
        </div>
        <button className="btn primary" onClick={() => setShowForm((v) => !v)}>
          {showForm ? 'Annuler' : '+ Nouvel utilisateur'}
        </button>
      </header>

      {error && <div className="alert danger">{error}</div>}
      {notice && <div className="alert success">{notice}</div>}

      {showForm && (
        <form className="card form-grid" onSubmit={handleCreate}>
          <label>
            Prénom
            <input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} required />
          </label>
          <label>
            Nom
            <input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} required />
          </label>
          <label>
            Email
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </label>
          <label>
            Rôle
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </label>
          <label>
            Mot de passe provisoire <span className="muted">(optionnel — 8 car. min., majuscule, minuscule et chiffre)</span>
            <input
              type="password"
              value={form.tempPassword}
              onChange={(e) => setForm({ ...form, tempPassword: e.target.value })}
              placeholder="Généré automatiquement"
              autoComplete="new-password"
            />
          </label>
          <div className="form-actions">
            <button className="btn primary">Créer le compte</button>
          </div>
        </form>
      )}

      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nom</th>
              <th>Email</th>
              <th>Rôle</th>
              <th>Statut</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const isSelf = u.id === me.id;
              return (
                <tr key={u.id} className={u.isActive ? '' : 'row-inactive'}>
                  <td>
                    <strong>{u.firstName} {u.lastName}</strong>
                    {isSelf && <span className="pill">vous</span>}
                  </td>
                  <td className="mono">{u.email}</td>
                  <td>
                    <select
                      value={u.role}
                      disabled={isSelf}
                      onChange={(e) => patch(u.id, { role: e.target.value })}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <span className={`badge ${u.isActive ? 'on' : 'off'}`}>
                      {u.isActive ? 'Actif' : 'Désactivé'}
                    </span>
                  </td>
                  <td className="actions">
                    <button
                      className="btn small"
                      disabled={isSelf}
                      onClick={() => patch(u.id, { isActive: !u.isActive })}
                    >
                      {u.isActive ? 'Désactiver' : 'Réactiver'}
                    </button>
                    <button className="btn small danger" disabled={isSelf || !u.isActive} onClick={() => deactivate(u)}>
                      Supprimer
                    </button>
                  </td>
                </tr>
              );
            })}
            {users.length === 0 && (
              <tr>
                <td colSpan={5} className="muted center">Aucun utilisateur.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Modal from '../components/Modal.jsx';

const emptyForm = () => ({
  subjectType: 'animal',
  subjectId: '',
  note: '',
  observedAt: new Date().toISOString().slice(0, 16),
  latitude: '',
  longitude: '',
});

const STATUS_LABELS = { pending: 'En attente', validated: 'Validée', rejected: 'Rejetée' };

const toDbDate = (value) => {
  if (!value) return '';
  const iso = value.replace('T', ' ');
  return iso.length === 16 ? `${iso}:00` : iso;
};

export default function Observations() {
  const { user } = useAuth();
  const [list, setList] = useState([]);
  const [animals, setAnimals] = useState([]);
  const [plants, setPlants] = useState([]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const canWrite = user.role === 'admin' || user.role === 'contributeur';
  const canModify = (o) => user.role === 'admin' || o.createdBy === user.id;

  useEffect(() => {
    api('/animals').then((d) => setAnimals(d.animals)).catch(() => {});
    api('/plants').then((d) => setPlants(d.plants)).catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    api(`/observations?${params}`)
      .then((d) => setList(d.observations))
      .catch((e) => setError(e.message));
  }, [status]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        note: form.note,
        observedAt: toDbDate(form.observedAt),
        latitude: form.latitude,
        longitude: form.longitude,
      };
      if (form.subjectType === 'animal') payload.animalId = Number(form.subjectId);
      else payload.plantId = Number(form.subjectId);

      const data = await api('/observations', { method: 'POST', body: JSON.stringify(payload) });
      setList((prev) => [data.observation, ...prev]);
      setForm(null);
      setNotice('Observation enregistrée. Elle sera visible après validation par un admin.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const setStatusOf = async (o, next) => {
    setError('');
    try {
      const data = await api(`/observations/${o.id}/validate`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      setList((prev) => prev.map((x) => (x.id === o.id ? data.observation : x)));
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (o) => {
    if (!window.confirm('Supprimer cette observation ?')) return;
    try {
      await api(`/observations/${o.id}`, { method: 'DELETE' });
      setList((prev) => prev.filter((x) => x.id !== o.id));
    } catch (err) {
      setError(err.message);
    }
  };

  const subjects = form?.subjectType === 'animal' ? animals : plants;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Suivi de terrain</p>
          <h1>Observations</h1>
          <p className="muted">Notes horodatées, localisation et validation (PB8 · PB9).</p>
        </div>
        {canWrite && <button className="btn primary" onClick={() => { setNotice(''); setForm(emptyForm()); }}>
          + Nouvelle observation
        </button>}
      </header>

      {error && <div className="alert danger">{error}</div>}
      {notice && <div className="alert success">{notice}</div>}

      <div className="toolbar card">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Tous les statuts</option>
          <option value="pending">En attente</option>
          <option value="validated">Validées</option>
          <option value="rejected">Rejetées</option>
        </select>
        <span className="muted">{list.length} observation(s)</span>
      </div>

      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Sujet</th>
              <th>Note</th>
              <th>Date</th>
              <th>GPS</th>
              <th>Statut</th>
              <th>Auteur</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((o) => (
              <tr key={o.id}>
                <td>
                  <span className={`pill${o.subjectType === 'animal' ? '' : ' plant'}`}>
                    {o.subjectType === 'animal' ? '🐾' : '🌿'}
                  </span>{' '}
                  <em>{o.subject}</em>
                </td>
                <td className="note-cell">{o.note}</td>
                <td className="mono">{o.observedAt}</td>
                <td className="mono">
                  {o.latitude != null && o.longitude != null
                    ? `${o.latitude.toFixed(4)}, ${o.longitude.toFixed(4)}`
                    : '—'}
                </td>
                <td><span className={`badge ${o.status}`}>{STATUS_LABELS[o.status]}</span></td>
                <td>{o.author || '—'}</td>
                <td className="actions">
                  {user.role === 'admin' && o.status !== 'validated' && (
                    <button className="btn small" onClick={() => setStatusOf(o, 'validated')}>Valider</button>
                  )}
                  {user.role === 'admin' && o.status !== 'rejected' && (
                    <button className="btn small" onClick={() => setStatusOf(o, 'rejected')}>Rejeter</button>
                  )}
                  {canModify(o) && (
                    <button className="btn small danger" onClick={() => remove(o)}>Suppr.</button>
                  )}
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr><td colSpan={7} className="muted center">Aucune observation.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {form && (
        <Modal title="Nouvelle observation" onClose={() => setForm(null)}>
          <form className="stack" onSubmit={submit}>
            <div className="segmented">
              <button
                type="button"
                className={form.subjectType === 'animal' ? 'active' : ''}
                onClick={() => setForm({ ...form, subjectType: 'animal', subjectId: '' })}
              >
                Animal
              </button>
              <button
                type="button"
                className={form.subjectType === 'plant' ? 'active' : ''}
                onClick={() => setForm({ ...form, subjectType: 'plant', subjectId: '' })}
              >
                Plante
              </button>
            </div>

            <label>
              Sujet *
              <select
                value={form.subjectId}
                onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
                required
              >
                <option value="">Sélectionner…</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.species || s.scientificName}{s.commonName ? ` — ${s.commonName}` : ''}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Note *
              <textarea
                rows={3}
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder="Décrivez ce que vous avez observé…"
                required
              />
            </label>

            <div className="two-cols">
              <label>
                Date et heure
                <input
                  type="datetime-local"
                  value={form.observedAt}
                  onChange={(e) => setForm({ ...form, observedAt: e.target.value })}
                />
              </label>
              <label>
                Latitude
                <input
                  type="number" step="any" min="-90" max="90"
                  value={form.latitude}
                  onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                  placeholder="35.02"
                />
              </label>
            </div>
            <label>
              Longitude
              <input
                type="number" step="any" min="-180" max="180"
                value={form.longitude}
                onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                placeholder="9.15"
              />
            </label>

            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setForm(null)}>Annuler</button>
              <button className="btn primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Modal from '../components/Modal.jsx';

const CATEGORIES = ['Mammifère', 'Oiseau', 'Reptile', 'Amphibien', 'Poisson', 'Insecte', 'Autre'];
const EMPTY = { species: '', commonName: '', category: 'Mammifère', description: '', zoneId: '', isPublic: true };

export default function Animals() {
  const { user } = useAuth();
  const [list, setList] = useState([]);
  const [zones, setZones] = useState([]);
  const [filters, setFilters] = useState({ q: '', category: '', zoneId: '' });
  const [error, setError] = useState('');
  const [form, setForm] = useState(null); // { editing, fields, file }
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState(false);

  const canWrite = user.role === 'admin' || user.role === 'contributeur';
  const canModify = (a) => user.role === 'admin' || a.createdBy === user.id;

  useEffect(() => {
    api('/zones').then((d) => setZones(d.zones)).catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.category) params.set('category', filters.category);
    if (filters.zoneId) params.set('zoneId', filters.zoneId);

    const timer = setTimeout(() => {
      api(`/animals?${params}`)
        .then((d) => setList(d.animals))
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [filters]);

  const openCreate = () => { setError(''); setForm({ editing: null, fields: EMPTY, file: null }); };
  const openEdit = (a) => {
    setDetail(null);
    setError('');
    setForm({
      editing: a,
      fields: {
        species: a.species,
        commonName: a.commonName ?? '',
        category: a.category,
        description: a.description ?? '',
        zoneId: a.zoneId ?? '',
        isPublic: a.isPublic !== false,
      },
      file: null,
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      Object.entries(form.fields).forEach(([k, v]) => {
        // Visibility is an admin-only field: never send it for other roles.
        if (k === 'isPublic' && user.role !== 'admin') return;
        fd.append(k, v);
      });
      if (form.file) fd.append('photo', form.file);

      const data = form.editing
        ? await api(`/animals/${form.editing.id}`, { method: 'PATCH', body: fd })
        : await api('/animals', { method: 'POST', body: fd });

      setList((prev) => form.editing
        ? prev.map((x) => (x.id === data.animal.id ? data.animal : x))
        : [data.animal, ...prev]);
      setForm(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (a) => {
    if (!window.confirm(`Supprimer la fiche « ${a.species} » ?`)) return;
    try {
      await api(`/animals/${a.id}`, { method: 'DELETE' });
      setList((prev) => prev.filter((x) => x.id !== a.id));
      setDetail(null);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Faune</p>
          <h1>Animaux</h1>
          <p className="muted">Fiches espèces, photos et zones (PB4 · PB6 · PB7).</p>
        </div>
        {canWrite && (
          <div className="head-actions">
            <a className="btn" href="/api/exports/animals?format=xlsx">Excel</a>
            <a className="btn" href="/api/exports/animals?format=pdf">PDF</a>
            <button className="btn primary" onClick={openCreate}>+ Ajouter un animal</button>
          </div>
        )}
      </header>

      {error && <div className="alert danger">{error}</div>}

      <div className="toolbar card">
        <input
          placeholder="Rechercher une espèce…"
          value={filters.q}
          onChange={(e) => setFilters({ ...filters, q: e.target.value })}
        />
        <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
          <option value="">Toutes les catégories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={filters.zoneId} onChange={(e) => setFilters({ ...filters, zoneId: e.target.value })}>
          <option value="">Toutes les zones</option>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.reserveName} — {z.name}</option>)}
        </select>
        <button className="btn" onClick={() => setFilters({ q: '', category: '', zoneId: '' })}>
          Effacer
        </button>
      </div>

      {list.length === 0 ? (
        <div className="card empty">Aucune fiche ne correspond à la recherche.</div>
      ) : (
        <div className="grid-cards">
          {list.map((a) => (
            <article key={a.id} className="card animal-card" onClick={() => setDetail(a)}>
              <div className="thumb">
                {a.photoUrl ? <img src={a.photoUrl} alt={a.species} /> : <span>🐾</span>}
              </div>
              <div className="animal-body">
                <div className="animal-top">
                  <h3>{a.species}</h3>
                  <span>
                    {user.role === 'admin' && !a.isPublic && <span className="pill private">Privé</span>}
                    <span className="pill">{a.category}</span>
                  </span>
                </div>
                {a.commonName && <p className="muted">{a.commonName}</p>}
                <p className="zone">📍 {a.zoneName ? `${a.zoneName} · ${a.reserveName}` : 'Zone non précisée'}</p>
              </div>
            </article>
          ))}
        </div>
      )}

      {detail && (
        <Modal title={detail.species} onClose={() => setDetail(null)} wide>
          <div className="detail-grid">
            <div className="detail-photo">
              {detail.photoUrl ? <img src={detail.photoUrl} alt={detail.species} /> : <div className="placeholder">🐾</div>}
            </div>
            <div className="detail-info">
              <dl>
                <div><dt>Nom commun</dt><dd>{detail.commonName || '—'}</dd></div>
                <div><dt>Catégorie</dt><dd>{detail.category}</dd></div>
                <div><dt>Zone</dt><dd>{detail.zoneName ? `${detail.zoneName} (${detail.reserveName})` : '—'}</dd></div>
                <div><dt>Auteur</dt><dd>{detail.author || '—'}</dd></div>
                <div><dt>Description</dt><dd>{detail.description || '—'}</dd></div>
              </dl>
              <div className="detail-actions">
                {canModify(detail) && <button className="btn" onClick={() => openEdit(detail)}>Modifier</button>}
                {canModify(detail) && <button className="btn danger" onClick={() => remove(detail)}>Supprimer</button>}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {form && (
        <Modal
          title={form.editing ? `Modifier ${form.editing.species}` : 'Nouvel animal'}
          onClose={() => setForm(null)}
        >
          <form className="stack" onSubmit={submit}>
            <label>
              Espèce *
              <input
                value={form.fields.species}
                onChange={(e) => setForm({ ...form, fields: { ...form.fields, species: e.target.value } })}
                placeholder="Ex. Gazella dorcas"
                required
              />
            </label>
            <label>
              Nom commun
              <input
                value={form.fields.commonName}
                onChange={(e) => setForm({ ...form, fields: { ...form.fields, commonName: e.target.value } })}
                placeholder="Ex. Gazelle dorcas"
              />
            </label>
            <div className="two-cols">
              <label>
                Catégorie *
                <select
                  value={form.fields.category}
                  onChange={(e) => setForm({ ...form, fields: { ...form.fields, category: e.target.value } })}
                >
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label>
                Zone
                <select
                  value={form.fields.zoneId}
                  onChange={(e) => setForm({ ...form, fields: { ...form.fields, zoneId: e.target.value } })}
                >
                  <option value="">Non précisée</option>
                  {zones.map((z) => <option key={z.id} value={z.id}>{z.reserveName} — {z.name}</option>)}
                </select>
              </label>
            </div>
            <label>
              Description
              <textarea
                rows={3}
                value={form.fields.description}
                onChange={(e) => setForm({ ...form, fields: { ...form.fields, description: e.target.value } })}
              />
            </label>
            <label>
              Photo (JPEG/PNG/WebP, 5 Mo max.)
              <input type="file" accept="image/*" onChange={(e) => setForm({ ...form, file: e.target.files[0] ?? null })} />
            </label>
            {user.role === 'admin' && (
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={form.fields.isPublic !== false}
                  onChange={(e) => setForm({ ...form, fields: { ...form.fields, isPublic: e.target.checked } })}
                />
                Visible sur la page publique « Découverte »
              </label>
            )}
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

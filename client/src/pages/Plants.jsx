import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Modal from '../components/Modal.jsx';

const EMPTY = {
  scientificName: '', commonName: '', family: '',
  soilType: '', floweringPeriod: '', description: '', zoneId: '',
  isPublic: true,
};

export default function Plants() {
  const { user } = useAuth();
  const [list, setList] = useState([]);
  const [zones, setZones] = useState([]);
  const [filters, setFilters] = useState({ q: '', zoneId: '' });
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState(false);

  const canWrite = user.role === 'admin' || user.role === 'contributeur';
  const canModify = (p) => user.role === 'admin' || p.createdBy === user.id;

  useEffect(() => {
    api('/zones').then((d) => setZones(d.zones)).catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.zoneId) params.set('zoneId', filters.zoneId);

    const timer = setTimeout(() => {
      api(`/plants?${params}`).then((d) => setList(d.plants)).catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [filters]);

  const openCreate = () => { setError(''); setForm({ editing: null, fields: EMPTY, file: null }); };
  const openEdit = (p) => {
    setDetail(null);
    setError('');
    setForm({
      editing: p,
      fields: {
        scientificName: p.scientificName,
        commonName: p.commonName ?? '',
        family: p.family ?? '',
        soilType: p.soilType ?? '',
        floweringPeriod: p.floweringPeriod ?? '',
        description: p.description ?? '',
        zoneId: p.zoneId ?? '',
        isPublic: p.isPublic !== false,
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
        if (k === 'isPublic' && user.role !== 'admin') return;
        fd.append(k, v);
      });
      if (form.file) fd.append('photo', form.file);

      const data = form.editing
        ? await api(`/plants/${form.editing.id}`, { method: 'PATCH', body: fd })
        : await api('/plants', { method: 'POST', body: fd });

      setList((prev) => form.editing
        ? prev.map((x) => (x.id === data.plant.id ? data.plant : x))
        : [data.plant, ...prev]);
      setForm(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (p) => {
    if (!window.confirm(`Supprimer la fiche « ${p.scientificName} » ?`)) return;
    try {
      await api(`/plants/${p.id}`, { method: 'DELETE' });
      setList((prev) => prev.filter((x) => x.id !== p.id));
      setDetail(null);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Flore</p>
          <h1>Plantes</h1>
          <p className="muted">Fiches botaniques, sol et période de floraison (US14).</p>
        </div>
        {canWrite && (
          <div className="head-actions">
            <a className="btn" href="/api/exports/plants?format=xlsx">Excel</a>
            <a className="btn" href="/api/exports/plants?format=pdf">PDF</a>
            <button className="btn primary" onClick={openCreate}>+ Ajouter une plante</button>
          </div>
        )}
      </header>

      {error && <div className="alert danger">{error}</div>}

      <div className="toolbar card">
        <input
          placeholder="Rechercher une plante, une famille…"
          value={filters.q}
          onChange={(e) => setFilters({ ...filters, q: e.target.value })}
        />
        <select value={filters.zoneId} onChange={(e) => setFilters({ ...filters, zoneId: e.target.value })}>
          <option value="">Toutes les zones</option>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.reserveName} — {z.name}</option>)}
        </select>
        <button className="btn" onClick={() => setFilters({ q: '', zoneId: '' })}>Effacer</button>
      </div>

      {list.length === 0 ? (
        <div className="card empty">Aucune fiche plante pour le moment.</div>
      ) : (
        <div className="grid-cards">
          {list.map((p) => (
            <article key={p.id} className="card animal-card" onClick={() => setDetail(p)}>
              <div className="thumb">
                {p.photoUrl ? <img src={p.photoUrl} alt={p.scientificName} /> : <span>🌿</span>}
              </div>
              <div className="animal-body">
                <div className="animal-top">
                  <h3><em>{p.scientificName}</em></h3>
                  {user.role === 'admin' && !p.isPublic && <span className="pill private">Privé</span>}
                </div>
                {p.commonName && <p className="muted">{p.commonName}</p>}
                <p className="zone">
                  🌱 {p.family || 'Famille non précisée'} · {p.zoneName || 'zone non précisée'}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}

      {detail && (
        <Modal title={detail.scientificName} onClose={() => setDetail(null)} wide>
          <div className="detail-grid">
            <div className="detail-photo">
              {detail.photoUrl ? <img src={detail.photoUrl} alt={detail.scientificName} /> : <div className="placeholder">🌿</div>}
            </div>
            <div className="detail-info">
              <dl>
                <div><dt>Nom commun</dt><dd>{detail.commonName || '—'}</dd></div>
                <div><dt>Famille</dt><dd>{detail.family || '—'}</dd></div>
                <div><dt>Type de sol</dt><dd>{detail.soilType || '—'}</dd></div>
                <div><dt>Floraison</dt><dd>{detail.floweringPeriod || '—'}</dd></div>
                <div><dt>Zone</dt><dd>{detail.zoneName ? `${detail.zoneName} (${detail.reserveName})` : '—'}</dd></div>
                <div><dt>Auteur</dt><dd>{detail.author || '—'}</dd></div>
                <div><dt>Visibilité</dt><dd>{detail.isPublic ? 'Publique' : 'Privée'}</dd></div>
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
          title={form.editing ? `Modifier ${form.editing.scientificName}` : 'Nouvelle plante'}
          onClose={() => setForm(null)}
        >
          <form className="stack" onSubmit={submit}>
            <label>
              Nom scientifique *
              <input
                value={form.fields.scientificName}
                onChange={(e) => setForm({ ...form, fields: { ...form.fields, scientificName: e.target.value } })}
                placeholder="Ex. Stipa tenacissima"
                required
              />
            </label>
            <div className="two-cols">
              <label>
                Nom commun
                <input
                  value={form.fields.commonName}
                  onChange={(e) => setForm({ ...form, fields: { ...form.fields, commonName: e.target.value } })}
                />
              </label>
              <label>
                Famille
                <input
                  value={form.fields.family}
                  onChange={(e) => setForm({ ...form, fields: { ...form.fields, family: e.target.value } })}
                  placeholder="Ex. Poaceae"
                />
              </label>
            </div>
            <div className="two-cols">
              <label>
                Type de sol
                <input
                  value={form.fields.soilType}
                  onChange={(e) => setForm({ ...form, fields: { ...form.fields, soilType: e.target.value } })}
                />
              </label>
              <label>
                Période de floraison
                <input
                  value={form.fields.floweringPeriod}
                  onChange={(e) => setForm({ ...form, fields: { ...form.fields, floweringPeriod: e.target.value } })}
                  placeholder="Ex. Avril – Juin"
                />
              </label>
            </div>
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

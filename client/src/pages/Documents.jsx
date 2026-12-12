import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Modal from '../components/Modal.jsx';

const fmtSize = (bytes) => {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
};

const EMPTY = { title: '', description: '', categoryId: '', tags: '' };

export default function Documents() {
  const { user } = useAuth();
  const [docs, setDocs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [filters, setFilters] = useState({ q: '', categoryId: '', type: '', tag: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState(null);
  const [managing, setManaging] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [busy, setBusy] = useState(false);

  const canWrite = user.role === 'admin' || user.role === 'contributeur';
  const canModify = (d) => user.role === 'admin' || d.uploadedBy === user.id;

  const loadCategories = () =>
    api('/document-categories').then((d) => setCategories(d.categories)).catch(() => {});

  useEffect(() => { loadCategories(); }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
    const timer = setTimeout(() => {
      api(`/documents?${params}`)
        .then((d) => setDocs(d.documents))
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [filters]);

  const openCreate = () => {
    setNotice('');
    setError('');
    setForm({ editing: null, fields: EMPTY, file: null });
  };

  const openEdit = (d) => {
    setError('');
    setForm({
      editing: d,
      fields: { title: d.title, description: d.description ?? '', categoryId: d.categoryId ?? '', tags: d.tags.join(', ') },
      file: null,
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      Object.entries(form.fields).forEach(([k, v]) => fd.append(k, v));
      if (form.file) fd.append('file', form.file);

      const data = form.editing
        ? await api(`/documents/${form.editing.id}`, { method: 'PATCH', body: fd })
        : await api('/documents', { method: 'POST', body: fd });

      setDocs((prev) => form.editing
        ? prev.map((x) => (x.id === data.document.id ? data.document : x))
        : [data.document, ...prev]);
      setForm(null);
      setNotice(`Document « ${data.document.title} » ${form.editing ? 'mis à jour' : 'ajouté'}.`);
      loadCategories();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (d) => {
    if (!window.confirm(`Supprimer « ${d.title} » ?`)) return;
    try {
      await api(`/documents/${d.id}`, { method: 'DELETE' });
      setDocs((prev) => prev.filter((x) => x.id !== d.id));
      loadCategories();
    } catch (err) {
      setError(err.message);
    }
  };

  const addCategory = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api('/document-categories', { method: 'POST', body: JSON.stringify({ name: newCategory }) });
      setNewCategory('');
      loadCategories();
    } catch (err) {
      setError(err.message);
    }
  };

  const removeCategory = async (c) => {
    if (!window.confirm(`Supprimer la catégorie « ${c.name} » ?`)) return;
    setError('');
    try {
      await api(`/document-categories/${c.id}`, { method: 'DELETE' });
      loadCategories();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Ressources</p>
          <h1>Bibliothèque</h1>
          <p className="muted">Documents scientifiques PDF/JPG, catégories et tags (PB10 · PB11).</p>
        </div>
        <div className="head-actions">
          {user.role === 'admin' && (
            <button className="btn" onClick={() => { setError(''); setManaging(true); }}>Catégories</button>
          )}
          <a className="btn" href="/api/exports/documents?format=xlsx">Export Excel</a>
          {canWrite && <button className="btn primary" onClick={openCreate}>+ Ajouter</button>}
        </div>
      </header>

      {error && <div className="alert danger">{error}</div>}
      {notice && <div className="alert success">{notice}</div>}

      <div className="toolbar card">
        <input
          placeholder="Rechercher un document…"
          value={filters.q}
          onChange={(e) => setFilters({ ...filters, q: e.target.value })}
        />
        <select value={filters.categoryId} onChange={(e) => setFilters({ ...filters, categoryId: e.target.value })}>
          <option value="">Toutes les catégories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name} ({c.documentCount})</option>
          ))}
        </select>
        <select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })}>
          <option value="">Tous les formats</option>
          <option value="pdf">PDF</option>
          <option value="image">Images</option>
        </select>
        <input
          placeholder="Filtrer par tag…"
          value={filters.tag}
          onChange={(e) => setFilters({ ...filters, tag: e.target.value })}
        />
        <button className="btn" onClick={() => setFilters({ q: '', categoryId: '', type: '', tag: '' })}>
          Effacer
        </button>
      </div>

      {docs.length === 0 ? (
        <div className="card empty">Aucun document dans la bibliothèque.</div>
      ) : (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                <th>Document</th>
                <th>Catégorie</th>
                <th>Tags</th>
                <th>Taille</th>
                <th>Ajouté par</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id}>
                  <td>
                    <div className="doc-title">
                      <span className={`file-icon ${d.type}`}>{d.type === 'pdf' ? 'PDF' : 'IMG'}</span>
                      <div>
                        <strong>{d.title}</strong>
                        <div className="mono muted">{d.originalName}</div>
                      </div>
                    </div>
                  </td>
                  <td>{d.categoryName || '—'}</td>
                  <td>
                    <div className="tags">
                      {d.tags.length ? d.tags.map((t) => <span key={t} className="tag">{t}</span>) : '—'}
                    </div>
                  </td>
                  <td className="mono">{fmtSize(d.size)}</td>
                  <td>{d.author || '—'}</td>
                  <td className="actions">
                    <button className="btn small" onClick={() => window.open(`/api/documents/${d.id}/file`, '_blank')}>
                      Ouvrir
                    </button>
                    <a className="btn small" href={`/api/documents/${d.id}/download`}>Télécharger</a>
                    {canModify(d) && <button className="btn small" onClick={() => openEdit(d)}>Modifier</button>}
                    {canModify(d) && <button className="btn small danger" onClick={() => remove(d)}>Suppr.</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <Modal title={form.editing ? 'Modifier le document' : 'Nouveau document'} onClose={() => setForm(null)}>
          <form className="stack" onSubmit={submit}>
            <label>
              Titre *
              <input
                value={form.fields.title}
                onChange={(e) => setForm({ ...form, fields: { ...form.fields, title: e.target.value } })}
                required
              />
            </label>
            <label>
              Catégorie *
              <select
                value={form.fields.categoryId}
                onChange={(e) => setForm({ ...form, fields: { ...form.fields, categoryId: e.target.value } })}
                required
              >
                <option value="">Sélectionner…</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label>
              Tags <span className="muted">(séparés par des virgules)</span>
              <input
                value={form.fields.tags}
                onChange={(e) => setForm({ ...form, fields: { ...form.fields, tags: e.target.value } })}
                placeholder="ex. flore, inventaire, 2026"
              />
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
              Fichier {form.editing ? '(laisser vide pour conserver)' : '*'} — PDF, JPG ou PNG, 15 Mo max.
              <input
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                onChange={(e) => setForm({ ...form, file: e.target.files[0] ?? null })}
                required={!form.editing}
              />
            </label>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setForm(null)}>Annuler</button>
              <button className="btn primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
            </div>
          </form>
        </Modal>
      )}

      {managing && (
        <Modal title="Catégories de documents" onClose={() => setManaging(false)}>
          <div className="stack">
            <form className="inline-form" onSubmit={addCategory}>
              <input
                placeholder="Nouvelle catégorie"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                required
              />
              <button className="btn primary">Ajouter</button>
            </form>
            <ul className="category-list">
              {categories.map((c) => (
                <li key={c.id}>
                  <span>{c.name} <span className="muted">({c.documentCount})</span></span>
                  <button className="btn small danger" onClick={() => removeCategory(c)}>Supprimer</button>
                </li>
              ))}
              {categories.length === 0 && <li className="muted">Aucune catégorie.</li>}
            </ul>
          </div>
        </Modal>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';

const STATUS_LABELS = { pending: 'En attente', validated: 'Validées', rejected: 'Rejetées' };

const monthLabel = (key) => {
  const [year, month] = key.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
};

function Bars({ items, labelKey, valueKey, formatLabel = (x) => x }) {
  const max = Math.max(1, ...items.map((i) => i[valueKey]));
  if (!items.length) return <p className="muted">Aucune donnée.</p>;
  return (
    <div className="bars">
      {items.map((item) => (
        <div className="bar-row" key={item[labelKey]}>
          <span className="bar-label">{formatLabel(item[labelKey])}</span>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${(item[valueKey] / max) * 100}%` }} />
          </div>
          <span className="bar-value">{item[valueKey]}</span>
        </div>
      ))}
    </div>
  );
}

export default function Stats() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/stats').then(setStats).catch((e) => setError(e.message));
  }, []);

  const canExport = user.role === 'admin' || user.role === 'contributeur';

  if (error) return <div className="page"><div className="alert danger">{error}</div></div>;
  if (!stats) return <div className="page"><div className="card empty">Chargement des statistiques…</div></div>;

  const { totals, observationsByStatus, observationsByMonth, animalsByCategory, topContributors, documentsByType, recent } = stats;
  const statusItems = observationsByStatus.map((s) => ({ ...s, label: STATUS_LABELS[s.status] || s.status }));

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Indicateurs</p>
          <h1>Statistiques</h1>
          <p className="muted">Vue d’ensemble des données de la plateforme (PB12 · US17).</p>
        </div>
        {canExport && (
          <div className="head-actions">
            <a className="btn" href="/api/exports/animals?format=xlsx">Animaux Excel</a>
            <a className="btn" href="/api/exports/observations?format=xlsx">Observations Excel</a>
          </div>
        )}
      </header>

      <section className="cards">
        <div className="card stat"><span className="stat-label">Animaux</span><strong>{totals.animals}</strong><span className="muted">fiches espèces</span></div>
        <div className="card stat"><span className="stat-label">Plantes</span><strong>{totals.plants}</strong><span className="muted">fiches flore</span></div>
        <div className="card stat"><span className="stat-label">Observations</span><strong>{totals.observations}</strong><span className="muted">{totals.pending} en attente</span></div>
        <div className="card stat"><span className="stat-label">Documents</span><strong>{totals.documents}</strong><span className="muted">bibliothèque</span></div>
        <div className="card stat"><span className="stat-label">Réserves</span><strong>{totals.reserves}</strong><span className="muted">{totals.zones} zones</span></div>
        <div className="card stat"><span className="stat-label">Utilisateurs</span><strong>{totals.users}</strong><span className="muted">comptes actifs</span></div>
      </section>

      <div className="grid-2">
        <section className="card">
          <h2>Observations par mois</h2>
          <Bars items={observationsByMonth} labelKey="month" valueKey="count" formatLabel={monthLabel} />
        </section>

        <section className="card">
          <h2>Observations par statut</h2>
          <Bars items={statusItems} labelKey="label" valueKey="count" />
        </section>

        <section className="card">
          <h2>Animaux par catégorie</h2>
          <Bars items={animalsByCategory} labelKey="category" valueKey="count" />
        </section>

        <section className="card">
          <h2>Documents par type</h2>
          <Bars
            items={documentsByType.map((d) => ({ ...d, label: d.type === 'pdf' ? 'PDF' : 'Images' }))}
            labelKey="label"
            valueKey="count"
          />
        </section>
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>Contributeurs les plus actifs</h2>
          {topContributors.length === 0 ? (
            <p className="muted">Aucune activité.</p>
          ) : (
            <ol className="rank-list">
              {topContributors.map((c) => (
                <li key={c.id}>
                  <span>{c.name}</span>
                  <strong>{c.total}</strong>
                </li>
              ))}
            </ol>
          )}
        </section>

        {user.role === 'admin' && (
          <section className="card">
            <h2>Dernières activités</h2>
            {recent.length === 0 ? (
              <p className="muted">Aucune activité enregistrée.</p>
            ) : (
              <ul className="activity-list">
                {recent.map((r, i) => (
                  <li key={i}>
                    <span className="mono">{r.action}</span>
                    <span className="muted">{r.actor || 'système'} · {r.created_at}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

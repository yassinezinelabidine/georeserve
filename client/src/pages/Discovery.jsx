import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

export default function Discovery() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/public/discovery')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Chargement impossible'))))
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div className="discovery">
      <header className="discovery-head">
        <div className="brand dark">
          <span className="brand-mark">🌿</span>
          <span>Géo<strong>Rêserve</strong></span>
        </div>
        <Link className="btn primary" to="/login">Connexion</Link>
      </header>

      <section className="hero">
        <p className="eyebrow">Découverte</p>
        <h1>Explorez les réserves naturelles</h1>
        <p className="hero-text">
          Découvrez la faune et la flore des réserves, leurs zones et les observations
          validées par nos équipes. Les données sensibles (localisation précise) ne sont
          jamais publiées.
        </p>
        {error && <div className="alert danger">{error}</div>}
      </section>

      {data && (
        <>
          <section className="discovery-stats">
            <div><strong>{data.stats.reserves}</strong><span>réserves</span></div>
            <div><strong>{data.stats.animals}</strong><span>espèces animales</span></div>
            <div><strong>{data.stats.plants}</strong><span>espèces végétales</span></div>
            <div><strong>{data.stats.observationsValidated}</strong><span>observations validées</span></div>
          </section>

          <section className="discovery-section">
            <h2>Les réserves</h2>
            <div className="grid-cards">
              {data.reserves.map((r) => (
                <article key={r.id} className="card reserve-card">
                  <h3>{r.name}</h3>
                  <p className="muted">{r.region}</p>
                  <p>{r.description}</p>
                  <span className="pill">{r.zoneCount} zone(s)</span>
                </article>
              ))}
            </div>
          </section>

          <section className="discovery-section">
            <h2>Faune</h2>
            <div className="grid-cards">
              {data.animals.map((a) => (
                <article key={a.id} className="card animal-card static">
                  <div className="thumb">
                    {a.photoUrl ? <img src={a.photoUrl} alt={a.species} /> : <span>🐾</span>}
                  </div>
                  <div className="animal-body">
                    <div className="animal-top">
                      <h3>{a.species}</h3>
                      <span className="pill">{a.category}</span>
                    </div>
                    {a.commonName && <p className="muted">{a.commonName}</p>}
                    <p className="zone">📍 {a.zoneName || 'Zone non précisée'}</p>
                  </div>
                </article>
              ))}
              {data.animals.length === 0 && <div className="card empty">Aucune fiche publique.</div>}
            </div>
          </section>

          <section className="discovery-section">
            <h2>Flore</h2>
            <div className="grid-cards">
              {data.plants.map((p) => (
                <article key={p.id} className="card animal-card static">
                  <div className="thumb">
                    {p.photoUrl ? <img src={p.photoUrl} alt={p.scientificName} /> : <span>🌿</span>}
                  </div>
                  <div className="animal-body">
                    <div className="animal-top">
                      <h3><em>{p.scientificName}</em></h3>
                    </div>
                    {p.commonName && <p className="muted">{p.commonName}</p>}
                    <p className="zone">🌱 {p.family || 'Famille non précisée'}</p>
                  </div>
                </article>
              ))}
              {data.plants.length === 0 && <div className="card empty">Aucune fiche publique.</div>}
            </div>
          </section>
        </>
      )}

      <footer className="discovery-foot">
        <span>GéoRêserve · plateforme de gestion des réserves naturelles</span>
        <Link to="/login">Accès équipe →</Link>
      </footer>
    </div>
  );
}

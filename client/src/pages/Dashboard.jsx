import { ROLE_LABELS, useAuth } from '../auth.jsx';

const MODULES = [
  { title: 'Animaux', text: 'Fiches espèces, photos et catégories', sprint: 'Sprint 2 ✓', ready: true },
  { title: 'Flore', text: 'Fiches plantes, sol, période de floraison', sprint: 'Sprint 2 ✓', ready: true },
  { title: 'Observations', text: 'Notes de terrain, validation admin', sprint: 'Sprint 2 ✓', ready: true },
  { title: 'Bibliothèque', text: 'Documents PDF/JPG, catégories et tags', sprint: 'Sprint 3 ✓', ready: true },
  { title: 'Statistiques', text: 'Tableaux de bord et exports PDF/Excel', sprint: 'Sprint 3 ✓', ready: true },
  { title: 'Utilisateurs', text: 'Comptes, rôles et permissions', sprint: 'Sprint 1 ✓', ready: true },
];

export default function Dashboard() {
  const { user } = useAuth();

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Tableau de bord</p>
          <h1>Bonjour, {user.firstName} 👋</h1>
          <p className="muted">
            Connecté en tant que <strong>{ROLE_LABELS[user.role]}</strong>
          </p>
        </div>
      </header>

      <section className="cards">
        <div className="card stat">
          <span className="stat-label">Sprint en cours</span>
          <strong>Sprint 3</strong>
          <span className="muted">Bibliothèque &amp; statistiques</span>
        </div>
        <div className="card stat">
          <span className="stat-label">Utilisateurs</span>
          <strong>{user.role === 'admin' ? 'Gérer' : '—'}</strong>
          <span className="muted">
            {user.role === 'admin' ? 'Comptes et rôles disponibles' : 'Accès réservé aux admins'}
          </span>
        </div>
        <div className="card stat">
          <span className="stat-label">Prochaine étape</span>
          <strong>Tests</strong>
          <span className="muted">Cas de test &amp; déploiement</span>
        </div>
      </section>

      <section className="card">
        <h2>Modules de la plateforme</h2>
        <div className="module-grid">
          {MODULES.map((m) => (
            <div key={m.title} className={`module${m.ready ? ' ready' : ''}`}>
              <div className="module-top">
                <h3>{m.title}</h3>
                <span className={`pill${m.ready ? ' ok' : ''}`}>{m.sprint}</span>
              </div>
              <p>{m.text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

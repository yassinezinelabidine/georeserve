# GéoRêserve

Plateforme de gestion des réserves naturelles — données structurées sur la faune,
la flore, les observations de terrain et les documents scientifiques.

> État actuel : **Sprint 2** — faune, flore et observations (après le Sprint 1 : auth, RBAC, comptes).

## Stack

| Couche | Technologie |
| ------ | ----------- |
| Frontend | React 18 + Vite + React Router |
| Backend | Node.js (Express 4) |
| Base de données | SQLite embarquée (`node:sqlite`, aucun serveur à installer) |
| Auth | JWT en cookie httpOnly + bcrypt |

## Démarrage

```bash
# 1. Installer les dépendances (depuis la racine)
npm install

# 2. Créer la base + les comptes de démo
npm run seed

# 3. Lancer l'API + le frontend
npm run dev
```

- Frontend : http://localhost:5173
- API : http://localhost:4000

## Comptes de démonstration

| Rôle | Email | Mot de passe |
| ---- | ----- | ------------ |
| Administrateur | `admin@georeserve.tn` | `Admin@123` |
| Contributeur | `contributeur@georeserve.tn` | `Contrib@123` |
| Chercheur | `chercheur@georeserve.tn` | `Chercheur@123` |

> ⚠️ Comptes de démo uniquement — à changer avant tout déploiement.

## Fonctionnalités

### Sprint 1 — authentification & RBAC
- Connexion / déconnexion (cookie httpOnly, JWT 24 h)
- Redirection vers un tableau de bord selon le rôle
- RBAC : `admin`, `contributeur`, `chercheur`, `public`
- Gestion des utilisateurs (admin) : création avec mot de passe provisoire,
  changement de rôle, activation/désactivation
- Garde-fous : un admin ne peut pas se retirer son rôle ni désactiver son compte
- Journal d'audit (`audit_log`) des actions sensibles

### Sprint 2 — faune, flore & observations
- **Animaux** : CRUD avec photo (JPEG/PNG/WebP/GIF, 5 Mo max.), catégorie,
  zone, recherche plein texte et filtres
- **Flore** : fiches plantes (nom scientifique, famille, sol, floraison, zone, photo)
- **Observations** : note horodatée, coordonnées GPS, liaison à un animal ou une
  plante, validation/rejet par un admin
- Permissions : l'auteur ou un admin modifie/supprime une fiche ; les chercheurs
  ne voient que les observations validées
- Zones/réserves de démonstration (Bouhedma, Ichkeul)

## Structure

```
georeserve/
├── server/
│   ├── src/
│   │   ├── index.js        # Bootstrap Express
│   │   ├── db.js           # Connexion SQLite + schéma + audit
│   │   ├── auth.js         # JWT + options du cookie
│   │   ├── middleware.js   # loadUser / requireAuth / requireRole
│   │   ├── seed.js         # Rôles, comptes et données de démo
│   │   ├── upload.js       # Téléversement d'images (multer)
│   │   └── routes/
│   │       ├── auth.js     # login, logout, me, change-password
│   │       ├── users.js    # CRUD utilisateurs (admin)
│   │       ├── animals.js  # CRUD fiches animales (auteur/admin)
│   │       ├── plants.js   # CRUD fiches plantes (auteur/admin)
│   │       ├── observations.js
│   │       └── zones.js    # Réserves / zones (lecture)
│   ├── data/               # base georeserve.db (ignorée par git)
│   └── uploads/            # photos téléversées (ignorées par git)
└── client/
    └── src/
        ├── App.jsx         # routes protégées
        ├── auth.jsx        # contexte d'authentification
        ├── api.js          # fetch helper
        ├── components/     # Shell, Modal
        └── pages/          # Login, Dashboard, Users, Animals, Plants, Observations
```

## API

| Méthode | Route | Accès |
| ------- | ----- | ----- |
| POST | `/api/auth/login` | public |
| POST | `/api/auth/logout` | connecté |
| GET  | `/api/auth/me` | connecté |
| POST | `/api/auth/change-password` | connecté |
| GET  | `/api/users` | admin |
| POST | `/api/users` | admin |
| PATCH | `/api/users/:id` | admin |
| DELETE | `/api/users/:id` | admin (désactivation) |
| GET  | `/api/animals` | connecté (filtres `q`, `category`, `zoneId`) |
| POST/PATCH/DELETE | `/api/animals` | admin, contributeur (auteur) |
| GET  | `/api/plants` | connecté (filtres `q`, `zoneId`) |
| POST/PATCH/DELETE | `/api/plants` | admin, contributeur (auteur) |
| GET  | `/api/observations` | connecté (selon rôle) |
| POST | `/api/observations` | admin, contributeur |
| PATCH | `/api/observations/:id/validate` | admin |
| GET  | `/api/zones` | connecté |

Les images sont servies sur `/uploads/<fichier>`.

## Prochaines étapes

- **Sprint 2** : CRUD animaux + photos, fiches flore, recherche/filtres,
  observations (horodatage, liaison, validation admin).
- **Sprint 3** : bibliothèque de documents (PDF/JPG, catégories, tags,
  téléchargement sécurisé), statistiques et exports PDF/Excel.
- Pages publiques « Découverte » avec masquage des champs sensibles (GPS).

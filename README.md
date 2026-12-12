# GéoRêserve

Plateforme de gestion des réserves naturelles — données structurées sur la faune,
la flore, les observations de terrain et les documents scientifiques.

> État actuel : **Sprint 3** — bibliothèque documentaire, statistiques, exports
> Excel/PDF et page publique « Découverte » (après les Sprints 1 et 2).

## Stack

| Couche | Technologie |
| ------ | ----------- |
| Frontend | React 18 + Vite + React Router |
| Backend | Node.js (Express 4) |
| Base de données | SQLite embarquée (`node:sqlite`, aucun serveur à installer) |
| Auth | JWT en cookie httpOnly + bcrypt |
| Fichiers | multer (photos et documents) |
| Exports | ExcelJS (`.xlsx`), PDFKit (`.pdf`), CSV UTF-8 |

## Démarrage

```bash
# 1. Installer les dépendances (depuis la racine)
npm install

# 2. Créer la base + les comptes et données de démo
npm run seed

# 3. Lancer l'API + le frontend
npm run dev
```

- Frontend : http://localhost:5173
- API : http://localhost:4000
- Page publique : http://localhost:5173/decouverte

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

### Sprint 3 — bibliothèque, statistiques & découverte
- **Bibliothèque documentaire** : téléversement PDF/JPG/PNG (15 Mo max.),
  catégories gérées par l'admin, tags libres, recherche plein texte,
  filtres par catégorie, format (PDF/image) et tag, tri chronologique
- **Consultation sécurisée** : aperçu intégré (`inline`) et téléchargement
  (`attachment`) réservés aux utilisateurs connectés ; les fichiers ne sont
  jamais exposés en statique
- **Statistiques** : compteurs, observations par mois et par statut, animaux par
  catégorie, documents par type, classement des contributeurs, journal d'audit
  (admin uniquement)
- **Exports** : Excel (`.xlsx`) et PDF pour les animaux, plantes, observations
  et documents, avec les filtres de la liste ; CSV également disponible
- **Page publique « Découverte »** : réserves, faune et flore publiques, chiffres
  clés. Les fiches non publiques, les auteurs et les coordonnées GPS précises
  sont masqués côté serveur (US15–US16, US20)
- **Visibilité** : un admin peut rendre une fiche animale ou végétale privée ;
  les autres rôles ne peuvent pas modifier ce champ

## Structure

```
georeserve/
├── server/
│   ├── src/
│   │   ├── index.js        # Bootstrap Express
│   │   ├── db.js           # Connexion SQLite + schéma + audit
│   │   ├── auth.js         # JWT + options du cookie
│   │   ├── middleware.js   # loadUser / requireAuth / requireRole
│   │   ├── seed.js         # Rôles, comptes, données et documents de démo
│   │   ├── upload.js       # Téléversements (photos publiques, documents privés)
│   │   └── routes/
│   │       ├── auth.js               # login, logout, me, change-password
│   │       ├── users.js              # CRUD utilisateurs (admin)
│   │       ├── animals.js            # CRUD fiches animales (auteur/admin)
│   │       ├── plants.js             # CRUD fiches plantes (auteur/admin)
│   │       ├── observations.js       # CRUD + validation admin
│   │       ├── zones.js              # Réserves / zones (lecture)
│   │       ├── documents.js          # Bibliothèque + upload/download
│   │       ├── documentCategories.js # Catégories (admin)
│   │       ├── exports.js            # Exports Excel / PDF / CSV
│   │       ├── stats.js              # Indicateurs du tableau de bord
│   │       └── public.js             # API publique « Découverte »
│   ├── data/               # base georeserve.db (ignorée par git)
│   ├── uploads/            # photos téléversées (ignorées par git)
│   └── documents/          # fichiers de la bibliothèque (ignorés par git)
└── client/
    └── src/
        ├── App.jsx         # routes protégées + page publique
        ├── auth.jsx        # contexte d'authentification
        ├── api.js          # fetch helper
        ├── components/     # Shell, Modal
        ├── styles.css      # design system (vert forêt)
        └── pages/          # Login, Dashboard, Users, Animals, Plants,
                            # Observations, Documents, Stats, Discovery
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
| GET  | `/api/documents` | connecté (filtres `q`, `categoryId`, `type`, `tag`, `sort`) |
| POST/PATCH/DELETE | `/api/documents` | admin, contributeur (auteur) |
| GET  | `/api/documents/:id/download` | connecté |
| GET  | `/api/documents/:id/file` | connecté (aperçu inline) |
| GET  | `/api/document-categories` | connecté |
| POST/PATCH/DELETE | `/api/document-categories` | admin |
| GET  | `/api/stats` | connecté |
| GET  | `/api/exports/{animals,plants,observations,documents}?format=xlsx\|pdf\|csv` | admin, contributeur |
| GET  | `/api/public/discovery` | public |
| GET  | `/api/public/animals/:id` | public (fiches publiques) |
| GET  | `/api/public/plants/:id` | public (fiches publiques) |

Les photos sont servies sur `/uploads/<fichier>`. Les documents de la
bibliothèque ne sont accessibles que via les routes authentifiées ci-dessus.

## Qualité

Les parcours Sprint 3 ont été vérifiés par tests d'API (55 assertions) et par un
contrôle headless de l'interface sur les 7 routes (aucune erreur console) :

- upload PDF accepté, fichier texte refusé, téléchargement authentifié (401 sinon)
- filtres format/tag et règles auteur/admin (403 sinon)
- exports Excel (`PK…`), PDF (`%PDF-`) et CSV pour les 4 modules
- statistiques et masquage du journal d'audit pour les non-admins
- page publique : fiche privée absente et accès direct refusé (403), pas d'auteur
  ni de GPS exposé
- bascule de visibilité réservée à l'admin

## Prochaines étapes

- **Sprint 4** : campagne de tests US01–US20, durcissement (rate limiting,
  en-têtes de sécurité), documentation de déploiement et mise en ligne démo.

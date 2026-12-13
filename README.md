# GéoRêserve

Plateforme de gestion des réserves naturelles — données structurées sur la faune,
la flore, les observations de terrain et les documents scientifiques.

[![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)](https://nodejs.org/api/sqlite.html)
[![Tests](https://img.shields.io/badge/tests-29%20passing-1f6b45)](#tests)
[![CI](https://github.com/yassinezinelabidine/georeserve/actions/workflows/ci.yml/badge.svg)](https://github.com/yassinezinelabidine/georeserve/actions/workflows/ci.yml)
[![Démo](https://img.shields.io/badge/d%C3%A9mo-en%20ligne-1f6b45)](https://georeserve.onrender.com)
[![License](https://img.shields.io/badge/license-MIT-1f6b45)](LICENSE)

> **🔗 Démo en ligne : <https://georeserve.onrender.com>**
>
> Hébergement gratuit (plan Render `free`) : après 15 min d'inactivité, la
> première visite peut prendre une cinquantaine de secondes. La base étant
> éphémère, les données de démonstration sont recréées à chaque redéploiement.

> État actuel : **Sprint 4 — déployé** : campagne de tests US01–US22,
> durcissement sécurité et service unique en production.

## Stack

| Couche | Technologie |
| ------ | ----------- |
| Frontend | React 18 + Vite + React Router |
| Backend | Node.js 24 (Express 4) |
| Base de données | SQLite embarquée (`node:sqlite`, aucun serveur à installer) |
| Auth | JWT en cookie httpOnly + bcrypt |
| Fichiers | multer (photos publiques, documents privés) |
| Exports | ExcelJS (`.xlsx`), PDFKit (`.pdf`), CSV UTF-8 |
| Tests | `node:test` + `fetch` (aucun mock, vraie base temporaire) |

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

```bash
# Lancer la campagne de tests (base temporaire, aucune donnée locale touchée)
npm test

# Build de production
npm run build

# Service unique : Express sert l'API + le build React
NODE_ENV=production SERVE_CLIENT=1 npm start
```

## Comptes de démonstration

| Rôle | Email | Mot de passe local | Sur la démo en ligne |
| ---- | ----- | ------------------ | -------------------- |
| Administrateur | `admin@georeserve.tn` | `Admin@123` | mot de passe généré, non publié |
| Contributeur | `contributeur@georeserve.tn` | `Contrib@123` | mot de passe généré, non publié |
| Chercheur | `chercheur@georeserve.tn` | `Chercheur@123` | ✅ **compte de démonstration public** |

Le compte **chercheur** est volontairement public : il permet de parcourir la
faune, la flore, les observations validées, la bibliothèque et les statistiques,
sans pouvoir créer, modifier ou supprimer quoi que ce soit. Les comptes
administrateur et contributeur utilisent des mots de passe générés au
déploiement.

> ⚠️ Les mots de passe de la colonne « local » sont **publics** (ils sont dans ce
> README). Toute instance accessible depuis Internet les remplace via
> `DEMO_ADMIN_PASSWORD`, `DEMO_CONTRIB_PASSWORD` et `DEMO_CHERCHEUR_PASSWORD`
> (voir [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)). Un compte dont le mot de passe
> vient de l'environnement ne peut pas le changer depuis l'interface.

## Aperçu

| Connexion | Tableau de bord |
| --- | --- |
| ![Connexion](docs/screenshots/login.png) | ![Tableau de bord](docs/screenshots/dashboard.png) |

| Bibliothèque | Statistiques |
| --- | --- |
| ![Bibliothèque](docs/screenshots/documents.png) | ![Statistiques](docs/screenshots/stats.png) |

| Découverte (public) | Animaux |
| --- | --- |
| ![Découverte](docs/screenshots/discovery.png) | ![Animaux](docs/screenshots/animals.png) |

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

### Sprint 4 — tests, sécurité & déploiement
- **29 tests d'acceptation automatisés** (`node:test`) couvrant US01–US22 :
  auth, RBAC, CRUD, uploads, visibilité, exports, découverte et masquage
- **Rate limiting** : 10 tentatives de connexion / 15 min par IP+email
  (réinitialisé après succès) et 300 requêtes API / min par IP
- **En-têtes de sécurité** : CSP, `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Permissions-Policy`, HSTS en production, `no-store` sur l'API
- **Anti-CSRF** : vérification de l'`Origin` sur les requêtes mutantes via
  `APP_ORIGIN`
- **Validation serveur** : longueurs maximales, robustesse des mots de passe,
  plages GPS, formats et tailles de fichiers
- **Service unique** : Express sert le build React ; `docs/DEPLOYMENT.md`,
  `render.yaml` et `Dockerfile` fournis
- **Secret JWT obligatoire** en production (refus de démarrer sans `JWT_SECRET`)

## Sécurité

| Mesure | Implémentation |
| ------ | -------------- |
| Mots de passe | bcrypt (coût 10) |
| Session | JWT 24 h, cookie httpOnly + SameSite=Lax, `Secure` en production |
| Brute force | Rate limiting connexion (429 + `Retry-After`) |
| CSRF | `Origin` vérifiée sur POST/PATCH/DELETE quand `APP_ORIGIN` est défini |
| XSS | CSP restrictive, `nosniff`, aucune injection HTML côté client |
| Documents privés | Hors du dossier statique, servis uniquement par routes auth |
| Données publiques | Masquage serveur des auteurs, GPS et fiches privées |
| Entrées | Longueurs, enums, coordonnées et mots de passe validés côté serveur |

## Tests

```bash
npm test
```

La suite démarre l'API sur un port aléatoire avec une base SQLite et des dossiers
d'upload temporaires, puis exerce les parcours réels via HTTP :

| Domaine | Couverture |
| ------- | ---------- |
| Authentification | login, mauvais mot de passe, `/me`, logout, brute force |
| Utilisateurs | création, rôles, auto-verrouillage, liste admin |
| Faune / flore | CRUD, photo, recherche, validation d'entrées |
| Observations | création, visibilité chercheur, validation admin, GPS |
| Bibliothèque | upload PDF, refus texte, download auth, filtres format/tag |
| Statistiques | compteurs, journal d'audit réservé aux admins |
| Exports | signatures XLSX (`PK`), PDF (`%PDF-`) et CSV (BOM UTF-8) |
| Public | fiches publiques uniquement, absence d'auteur/GPS, 403 sur privé |

## Structure

```
georeserve/
├── server/
│   ├── src/
│   │   ├── index.js        # Bootstrap Express (API + client en production)
│   │   ├── db.js           # SQLite + schéma + audit
│   │   ├── auth.js         # JWT + options du cookie
│   │   ├── security.js     # En-têtes, rate limiting, contrôle d'origine
│   │   ├── validate.js     # Validation et normalisation des entrées
│   │   ├── middleware.js   # loadUser / requireAuth / requireRole
│   │   ├── seed.js         # Rôles, comptes, données et documents de démo
│   │   ├── upload.js       # Photos publiques, documents privés
│   │   └── routes/         # auth, users, animals, plants, observations,
│   │                       # zones, documents, categories, exports, stats, public
│   ├── test/api.test.js    # 24 tests d'acceptation US01–US22
│   ├── test/demoPasswords.test.js # rotation des mots de passe de démo
│   ├── data/               # base georeserve.db (ignorée par git)
│   ├── uploads/            # photos téléversées (ignorées par git)
│   └── documents/          # fichiers de la bibliothèque (ignorés par git)
├── client/
│   └── src/                # React : pages, composants, styles
├── docs/
│   ├── DEPLOYMENT.md       # Render, Docker, VPS, sauvegardes
│   └── screenshots/        # captures pour le README
├── Dockerfile
├── render.yaml
└── package.json            # workspaces server + client
```

## API

| Méthode | Route | Accès |
| ------- | ----- | ----- |
| GET  | `/api/health` | public |
| POST | `/api/auth/login` | public (rate limité) |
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

## Déploiement

Guide complet : [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

- **Render (gratuit)** : blueprint `render.yaml` — démo publique sans carte
  bancaire, `JWT_SECRET` et mots de passe de démo générés automatiquement.
  Sans disque persistant, les données sont réinitialisées à chaque redéploiement
  (`AUTO_SEED` reconstruit la démo).
- **Render (persistant)** : `docs/render.persistent.yaml` — `plan: starter` +
  disque de 1 Go, pour des données durables.
- **Docker** : `Dockerfile` + volume `/data` pour SQLite et les fichiers.
- **VPS** : `npm run build` puis `NODE_ENV=production SERVE_CLIENT=1 npm start`
  derrière Caddy/Nginx. C'est la voie à suivre sur Oracle Cloud Always Free
  (2 OCPU / 12 Go RAM, 200 Go de stockage, toujours actif, sans frais).

## Licence

[MIT](LICENSE) © 2026 Yassine Zinelabidine

# Déploiement — GéoRêserve

L'application est conçue pour tourner en **service unique** : Express sert l'API
et le build React (`client/dist`). Pour que les données survivent aux
redéploiements, SQLite et les fichiers téléversés doivent être placés sur un
**volume persistant** ; sans volume, l'instance reste utilisable en démo
éphémère grâce à `AUTO_SEED`.

## Variables d'environnement

| Variable | Obligatoire | Description |
| -------- | ----------- | ----------- |
| `NODE_ENV` | oui | `production` en ligne (active HSTS, cookie `secure`, build React) |
| `JWT_SECRET` | oui | Secret long et aléatoire ; le serveur refuse de démarrer en production sans lui |
| `PORT` | non | Port HTTP (4000 par défaut, Render/Railway le fournissent) |
| `APP_ORIGIN` | recommandé | Origine autorisée pour les requêtes mutantes (ex. `https://georeserve.onrender.com`) |
| `TRUST_PROXY` | derrière un proxy | `1` pour que le rate limiting utilise l'IP réelle |
| `DB_PATH` | sur volume | Ex. `/var/data/georeserve.db` |
| `UPLOAD_DIR` | sur volume | Photos publiques, ex. `/var/data/uploads` |
| `DOC_DIR` | sur volume | Documents privés, ex. `/var/data/documents` |
| `AUTO_SEED` | première fois | `1` pour créer comptes et données de démo **si la base est vide** |
| `SERVE_CLIENT` | non | `1` pour servir `client/dist` aussi hors `NODE_ENV=production` |
| `DEMO_ADMIN_PASSWORD` | dès que l'instance est publique | Remplace le mot de passe `Admin@123` du README ; réappliqué à chaque démarrage |
| `DEMO_CONTRIB_PASSWORD` | idem | Remplace `Contrib@123` |
| `DEMO_CHERCHEUR_PASSWORD` | idem | Remplace `Chercheur@123` |

Générer un secret :

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## Option 1 — Render, plan gratuit (démo publique)

Le fichier `render.yaml` versionné décrit le **plan gratuit**, adapté à une démo
de portfolio : aucune carte bancaire, service unique, HTTPS et domaine automatiques.

1. Dans Render : **New → Blueprint**, sélectionnez le dépôt `georeserve`.
2. Render lit `render.yaml` et crée le service (plan `free`).
3. Renseignez `APP_ORIGIN` avec l'URL publique du service
   (ex. `https://georeserve.onrender.com`).
4. Au premier démarrage, `AUTO_SEED=1` crée les comptes et les données de démo.
5. Récupérez les mots de passe générés dans **Environment** du service
   (`DEMO_ADMIN_PASSWORD`, `DEMO_CONTRIB_PASSWORD`, `DEMO_CHERCHEUR_PASSWORD`).

À chaque démarrage, l'application réapplique ces trois variables aux comptes de
démonstration, même si la base contient déjà des données : un simple
redéploiement suffit donc à retirer les mots de passe publics du README, sans
effacer la base. La variable d'environnement fait foi — un mot de passe changé
depuis l'interface est réinitialisé au redémarrage suivant, et le changement est
même refusé (403) tant que la variable est définie.

**Démo publique :** gardez `DEMO_ADMIN_PASSWORD` et `DEMO_CONTRIB_PASSWORD`
générés, mais fixez `DEMO_CHERCHEUR_PASSWORD` à une valeur publiée
(ex. `Chercheur@123`). Le rôle chercheur est en lecture seule (consultation des
fiches, des observations validées, de la bibliothèque et des statistiques) : les
visiteurs peuvent découvrir l'application sans pouvoir la modifier.

**Limites à connaître :**

- **Pas de disque persistant** : la base SQLite et les fichiers sont perdus à
  chaque redéploiement ou redémarrage. `AUTO_SEED` reconstruit alors la démo,
  avec les données d'origine ; tout ce qui a été créé entre-temps disparaît.
- **Mise en veille** après 15 min sans trafic : la première visite suivante
  attend environ 1 minute (cold start).
- 750 heures d'instance par mois pour l'espace de travail (suffisant pour un
  seul service).

C'est le bon compromis pour un lien de CV : zéro coût, lien stable, données de
démonstration toujours présentes.

## Option 1 bis — Render, instance persistante (payant)

Si les données doivent survivre aux redéploiements, copiez
[`render.persistent.yaml`](render.persistent.yaml) vers `render.yaml` à la racine
puis redéployez. Cette variante utilise :

- `plan: starter` (toujours actif, pas de mise en veille) ;
- un disque de 1 Go monté sur `/var/data` ;
- `DB_PATH`, `UPLOAD_DIR` et `DOC_DIR` pointant vers ce disque.

> ⚠️ SQLite ne supporte qu'une seule instance. Ne passez pas le service en
> autoscaling et gardez un seul worker.

### Alternatives gratuites

| Fournisseur | Gratuit ? | Disque persistant | Remarque |
| ----------- | --------- | ----------------- | -------- |
| Render (plan free) | oui, sans carte | non | Le plus simple ; données réinitialisées à chaque redéploiement |
| Koyeb | oui (1 service, 512 Mo) | non | Mise à l'échelle à zéro obligatoire |
| Hubfly space | oui (360 h/mois, 256 Mo) | **1 Go inclus** | RAM serrée pour les exports PDF/Excel |
| Oracle Cloud Always Free | oui, sans expiration | **200 Go** | VM ARM 2 OCPU / 12 Go ; mise en place manuelle (~1 h) |
| Railway, Heroku, Fly.io, Vercel | non (essai ou serverless) | — | Fly.io dépend des organisations, à vérifier |

Oracle Cloud est la seule option gratuite qui combine données durables et
service toujours actif ; le déploiement y suit l'**Option 3** (Docker + Caddy).

## Option 2 — Docker

```bash
docker build -t georeserve .
docker volume create georeserve-data
docker run -d -p 4000:4000 \
  -e JWT_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")" \
  -e APP_ORIGIN="http://localhost:4000" \
  -e TRUST_PROXY=1 \
  -e AUTO_SEED=1 \
  -e DB_PATH=/data/georeserve.db \
  -e UPLOAD_DIR=/data/uploads \
  -e DOC_DIR=/data/documents \
  -v georeserve-data:/data \
  --name georeserve georeserve
```

Ouvrez http://localhost:4000.

## Option 3 — VPS / serveur classique

```bash
npm ci
npm run build
npm run seed          # une seule fois, ou AUTO_SEED=1
NODE_ENV=production SERVE_CLIENT=1 JWT_SECRET="..." npm start
```

Placez un reverse proxy (Caddy, Nginx) devant le port 4000 pour le HTTPS.
Caddy suffit :

```
georeserve.example.com {
  reverse_proxy 127.0.0.1:4000
}
```

## Sauvegardes

Les données vivent dans trois emplacements :

- la base SQLite (`DB_PATH`, avec ses fichiers `-wal` et `-shm`) ;
- `UPLOAD_DIR` (photos) ;
- `DOC_DIR` (documents privés).

Sauvegarde à chaud :

```bash
sqlite3 /var/data/georeserve.db ".backup '/backup/georeserve-$(date +%F).db'"
tar czf "/backup/files-$(date +%F).tgz" /var/data/uploads /var/data/documents
```

## Checklist sécurité avant mise en ligne

- [ ] `JWT_SECRET` aléatoire et stocké dans le gestionnaire de secrets
- [ ] `NODE_ENV=production` (cookie `secure`, HSTS)
- [ ] `APP_ORIGIN` renseigné avec l'URL HTTPS exacte
- [ ] `TRUST_PROXY=1` derrière un proxy
- [ ] `DEMO_*_PASSWORD` définis (les mots de passe du README sont publics)
- [ ] Volume persistant monté pour la base et les fichiers (sauf démo éphémère assumée)
- [ ] Sauvegardes testées (restauration incluse)
- [ ] HTTPS actif et redirection HTTP → HTTPS

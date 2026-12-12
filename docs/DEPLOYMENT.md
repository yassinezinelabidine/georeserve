# Déploiement — GéoRêserve

L'application est conçue pour tourner en **service unique** : Express sert l'API
et le build React (`client/dist`). SQLite et les fichiers téléversés doivent
être placés sur un **volume persistant**.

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

Générer un secret :

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## Option 1 — Render (blueprint)

1. Poussez le dépôt sur GitHub (déjà fait).
2. Dans Render : **New → Blueprint**, sélectionnez le dépôt.
3. Render lit `render.yaml`, crée le service et le disque persistant.
4. Renseignez `APP_ORIGIN` avec l'URL publique du service
   (ex. `https://georeserve.onrender.com`).
5. Au premier déploiement, `AUTO_SEED=1` crée les données de démonstration.
6. **Changez immédiatement les mots de passe de démo** (ou supprimez les comptes)
   avant de partager le lien.

> ⚠️ SQLite ne supporte qu'une seule instance. Ne passez pas le service en
> autoscaling et gardez un seul worker.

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
- [ ] Comptes de démo supprimés ou mots de passe changés
- [ ] Volume persistant monté pour la base et les fichiers
- [ ] Sauvegardes testées (restauration incluse)
- [ ] HTTPS actif et redirection HTTP → HTTPS

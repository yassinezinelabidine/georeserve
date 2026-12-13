import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, migrate } from './db.js';
import { loadUser } from './middleware.js';
import { UPLOAD_DIR } from './upload.js';
import { rateLimit, requireSameOrigin, securityHeaders } from './security.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import animalRoutes from './routes/animals.js';
import plantRoutes from './routes/plants.js';
import observationRoutes from './routes/observations.js';
import zoneRoutes from './routes/zones.js';
import documentRoutes from './routes/documents.js';
import documentCategoryRoutes from './routes/documentCategories.js';
import exportRoutes from './routes/exports.js';
import statsRoutes from './routes/stats.js';
import publicRoutes from './routes/public.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

migrate();

// Optional demo bootstrap for a fresh deployment (see docs/DEPLOYMENT.md).
if (process.env.AUTO_SEED === '1' && db.prepare('SELECT COUNT(*) AS c FROM users').get().c === 0) {
  await import('./seed.js');
}

// `AUTO_SEED` never touches a populated database, so the demo passwords are
// re-applied on every boot when DEMO_*_PASSWORD is provided.
if (['DEMO_ADMIN_PASSWORD', 'DEMO_CONTRIB_PASSWORD', 'DEMO_CHERCHEUR_PASSWORD'].some((key) => process.env[key])) {
  const { syncDemoPasswords } = await import('./demoAccounts.js');
  syncDemoPasswords();
}

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use(securityHeaders);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(loadUser);

// Coarse API protection; the login route has its own stricter limiter.
app.use('/api', rateLimit({ windowMs: 60_000, max: 300, keyPrefix: 'api' }));
app.use('/api', requireSameOrigin);

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));

app.get('/api/health', (_req, res) => res.json({ ok: true, name: 'GeoReserve API' }));

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/animals', animalRoutes);
app.use('/api/plants', plantRoutes);
app.use('/api/observations', observationRoutes);
app.use('/api/zones', zoneRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/document-categories', documentCategoryRoutes);
app.use('/api/exports', exportRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/public', publicRoutes);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Route inconnue' }));

// Single-service deployment: serve the built React app when available.
const clientDir = path.resolve(__dirname, '..', '..', 'client', 'dist');
if (
  fs.existsSync(path.join(clientDir, 'index.html')) &&
  (process.env.NODE_ENV === 'production' || process.env.SERVE_CLIENT === '1')
) {
  app.use(express.static(clientDir, { index: false, maxAge: '1h' }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
    res.sendFile(path.join(clientDir, 'index.html'));
  });
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? 'Fichier trop lourd (5 Mo maximum pour une photo, 15 Mo pour un document)'
      : 'Téléversement invalide';
    return res.status(400).json({ error: message });
  }
  if (err?.message?.includes('Format d’image')) {
    return res.status(400).json({ error: err.message });
  }
  if (err?.message?.includes('Format de document')) {
    return res.status(400).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: 'Erreur serveur' });
});

const PORT = Number(process.env.PORT) || 4000;
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  app.listen(PORT, () => {
    console.log(`GeoReserve API  ->  http://localhost:${PORT}`);
  });
}

export { app };
export default app;

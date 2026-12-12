import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import { migrate } from './db.js';
import { loadUser } from './middleware.js';
import { UPLOAD_DIR } from './upload.js';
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

migrate();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(loadUser);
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
app.listen(PORT, () => {
  console.log(`GeoReserve API  ->  http://localhost:${PORT}`);
});

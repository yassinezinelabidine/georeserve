import express from 'express';
import cookieParser from 'cookie-parser';
import { migrate } from './db.js';
import { loadUser } from './middleware.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';

migrate();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(loadUser);

app.get('/api/health', (_req, res) => res.json({ ok: true, name: 'GeoReserve API' }));

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Route inconnue' }));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Erreur serveur' });
});

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, () => {
  console.log(`GeoReserve API  ->  http://localhost:${PORT}`);
});

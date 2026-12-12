import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRole } from '../middleware.js';
import { idOrNull, inRange, numberOrNull, text } from '../validate.js';

const router = Router();
router.use(requireAuth);

const toObservation = (r) => ({
  id: r.id,
  subjectType: r.animal_id ? 'animal' : 'plant',
  animalId: r.animal_id,
  plantId: r.plant_id,
  subject: r.subject ?? null,
  note: r.note,
  observedAt: r.observed_at,
  latitude: r.latitude,
  longitude: r.longitude,
  status: r.status,
  author: r.author ?? null,
  createdBy: r.created_by,
  validator: r.validator ?? null,
  validatedAt: r.validated_at,
  createdAt: r.created_at,
});

const BASE_SELECT = `
  SELECT o.*,
         COALESCE(a.species, p.scientific_name) AS subject,
         (u.first_name || ' ' || u.last_name) AS author,
         (v.first_name || ' ' || v.last_name) AS validator
  FROM observations o
  LEFT JOIN animals a ON a.id = o.animal_id
  LEFT JOIN plants  p ON p.id = o.plant_id
  LEFT JOIN users   u ON u.id = o.created_by
  LEFT JOIN users   v ON v.id = o.validated_by`;

const findById = (id) => db.prepare(`${BASE_SELECT} WHERE o.id = ?`).get(id);
const canModify = (user, row) => user.role === 'admin' || row.created_by === user.id;

router.get('/', (req, res) => {
  const { status, animalId, plantId, q } = req.query;
  const where = [];
  const params = [];

  // Visibility rules: admins see everything, contributors see validated + their own,
  // researchers only see validated observations.
  if (req.user.role === 'chercheur') {
    where.push("o.status = 'validated'");
  } else if (req.user.role === 'contributeur') {
    where.push("(o.status = 'validated' OR o.created_by = ?)");
    params.push(req.user.id);
  }

  if (status) { where.push('o.status = ?'); params.push(status); }
  if (animalId) { where.push('o.animal_id = ?'); params.push(Number(animalId)); }
  if (plantId) { where.push('o.plant_id = ?'); params.push(Number(plantId)); }
  if (q) { where.push('o.note LIKE ?'); params.push(`%${q}%`); }

  const sql = `${BASE_SELECT}
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY o.observed_at DESC LIMIT 300`;

  res.json({ observations: db.prepare(sql).all(...params).map(toObservation) });
});

const OBSERVED_AT_RE = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$/;

router.post('/', requireRole('admin', 'contributeur'), (req, res) => {
  const note = text(req.body?.note, 5000);
  const animalId = idOrNull(req.body?.animalId);
  const plantId = idOrNull(req.body?.plantId);
  const observedAt = text(req.body?.observedAt, 19) || new Date().toISOString().slice(0, 19).replace('T', ' ');
  const latitude = numberOrNull(req.body?.latitude);
  const longitude = numberOrNull(req.body?.longitude);

  if (!note) return res.status(400).json({ error: 'La note d’observation est obligatoire' });
  if (!observedAt || Number.isNaN(new Date(observedAt.replace(' ', 'T')).getTime()) || !OBSERVED_AT_RE.test(observedAt)) {
    return res.status(400).json({ error: 'Date d’observation invalide' });
  }
  if (!animalId && !plantId) return res.status(400).json({ error: 'Liez l’observation à un animal ou une plante' });
  if (animalId && plantId) return res.status(400).json({ error: 'Choisissez un seul sujet (animal ou plante)' });
  if (animalId && !db.prepare('SELECT 1 FROM animals WHERE id = ?').get(animalId)) {
    return res.status(400).json({ error: 'Animal inconnu' });
  }
  if (plantId && !db.prepare('SELECT 1 FROM plants WHERE id = ?').get(plantId)) {
    return res.status(400).json({ error: 'Plante inconnue' });
  }
  if ((latitude !== null && (Number.isNaN(latitude) || !inRange(latitude, -90, 90))) ||
      (longitude !== null && (Number.isNaN(longitude) || !inRange(longitude, -180, 180)))) {
    return res.status(400).json({ error: 'Coordonnées GPS invalides' });
  }

  const info = db
    .prepare(
      `INSERT INTO observations (animal_id, plant_id, note, observed_at, latitude, longitude, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(animalId, plantId, note, observedAt, latitude, longitude, req.user.id);

  const id = Number(info.lastInsertRowid);
  logAudit(req.user.id, 'observation.create', `observation:${id}`);
  res.status(201).json({ observation: toObservation(findById(id)) });
});

router.patch('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = findById(id);
  if (!existing) return res.status(404).json({ error: 'Observation introuvable' });
  if (!canModify(req.user, existing)) {
    return res.status(403).json({ error: 'Seul l’auteur ou un admin peut modifier cette observation' });
  }
  if (existing.status !== 'pending' && req.user.role !== 'admin') {
    return res.status(400).json({ error: 'Une observation validée ne peut plus être modifiée' });
  }

  const note = req.body?.note !== undefined ? text(req.body.note, 5000) : existing.note;
  if (!note) return res.status(400).json({ error: 'La note ne peut pas être vide' });

  const observedAt = req.body?.observedAt !== undefined
    ? text(req.body.observedAt, 19)
    : existing.observed_at;
  if (!OBSERVED_AT_RE.test(observedAt) || Number.isNaN(new Date(observedAt.replace(' ', 'T')).getTime())) {
    return res.status(400).json({ error: 'Date d’observation invalide' });
  }

  const latitude = req.body?.latitude !== undefined ? numberOrNull(req.body.latitude) : existing.latitude;
  const longitude = req.body?.longitude !== undefined ? numberOrNull(req.body.longitude) : existing.longitude;
  if ((latitude !== null && (Number.isNaN(latitude) || !inRange(latitude, -90, 90))) ||
      (longitude !== null && (Number.isNaN(longitude) || !inRange(longitude, -180, 180)))) {
    return res.status(400).json({ error: 'Coordonnées GPS invalides' });
  }

  db.prepare(
    `UPDATE observations SET note = ?, observed_at = ?, latitude = ?, longitude = ? WHERE id = ?`
  ).run(note, observedAt, latitude, longitude, id);

  logAudit(req.user.id, 'observation.update', `observation:${id}`);
  res.json({ observation: toObservation(findById(id)) });
});

router.patch('/:id/validate', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? '');
  if (!['validated', 'rejected', 'pending'].includes(status)) {
    return res.status(400).json({ error: 'Statut invalide' });
  }

  const existing = findById(id);
  if (!existing) return res.status(404).json({ error: 'Observation introuvable' });

  db.prepare(
    `UPDATE observations SET status = ?, validated_by = ?, validated_at = datetime('now') WHERE id = ?`
  ).run(status, status === 'pending' ? null : req.user.id, id);

  logAudit(req.user.id, `observation.${status}`, `observation:${id}`);
  res.json({ observation: toObservation(findById(id)) });
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = findById(id);
  if (!existing) return res.status(404).json({ error: 'Observation introuvable' });
  if (!canModify(req.user, existing)) {
    return res.status(403).json({ error: 'Seul l’auteur ou un admin peut supprimer cette observation' });
  }

  db.prepare('DELETE FROM observations WHERE id = ?').run(id);
  logAudit(req.user.id, 'observation.delete', `observation:${id}`);
  res.json({ ok: true });
});

export default router;

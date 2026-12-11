import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRole } from '../middleware.js';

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

router.post('/', requireRole('admin', 'contributeur'), (req, res) => {
  const note = String(req.body?.note ?? '').trim();
  const animalId = req.body?.animalId ? Number(req.body.animalId) : null;
  const plantId = req.body?.plantId ? Number(req.body.plantId) : null;
  const observedAt = String(req.body?.observedAt ?? '').trim() || new Date().toISOString().slice(0, 19).replace('T', ' ');
  const latitude = req.body?.latitude !== undefined && req.body?.latitude !== '' ? Number(req.body.latitude) : null;
  const longitude = req.body?.longitude !== undefined && req.body?.longitude !== '' ? Number(req.body.longitude) : null;

  if (!note) return res.status(400).json({ error: 'La note d’observation est obligatoire' });
  if (!animalId && !plantId) return res.status(400).json({ error: 'Liez l’observation à un animal ou une plante' });
  if (animalId && plantId) return res.status(400).json({ error: 'Choisissez un seul sujet (animal ou plante)' });
  if (animalId && !db.prepare('SELECT 1 FROM animals WHERE id = ?').get(animalId)) {
    return res.status(400).json({ error: 'Animal inconnu' });
  }
  if (plantId && !db.prepare('SELECT 1 FROM plants WHERE id = ?').get(plantId)) {
    return res.status(400).json({ error: 'Plante inconnue' });
  }
  if ((latitude !== null && (Number.isNaN(latitude) || latitude < -90 || latitude > 90)) ||
      (longitude !== null && (Number.isNaN(longitude) || longitude < -180 || longitude > 180))) {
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

  const note = req.body?.note !== undefined ? String(req.body.note).trim() : existing.note;
  if (!note) return res.status(400).json({ error: 'La note ne peut pas être vide' });

  db.prepare(
    `UPDATE observations SET note = ?, observed_at = ?, latitude = ?, longitude = ? WHERE id = ?`
  ).run(
    note,
    req.body?.observedAt !== undefined ? String(req.body.observedAt) : existing.observed_at,
    req.body?.latitude !== undefined ? (req.body.latitude === '' ? null : Number(req.body.latitude)) : existing.latitude,
    req.body?.longitude !== undefined ? (req.body.longitude === '' ? null : Number(req.body.longitude)) : existing.longitude,
    id
  );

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

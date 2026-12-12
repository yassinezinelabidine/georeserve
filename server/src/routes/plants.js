import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRole } from '../middleware.js';
import { uploadPhoto, deleteUpload } from '../upload.js';
import { idOrNull, optionalText, text } from '../validate.js';

const router = Router();
router.use(requireAuth);

const toPlant = (r) => ({
  id: r.id,
  scientificName: r.scientific_name,
  commonName: r.common_name,
  family: r.family,
  soilType: r.soil_type,
  floweringPeriod: r.flowering_period,
  description: r.description,
  photoUrl: r.photo_path ? `/uploads/${r.photo_path}` : null,
  zoneId: r.zone_id,
  zoneName: r.zone_name ?? null,
  reserveName: r.reserve_name ?? null,
  author: r.author ?? null,
  createdBy: r.created_by,
  isPublic: Boolean(r.is_public),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const BASE_SELECT = `
  SELECT p.*, z.name AS zone_name, r.name AS reserve_name,
         (u.first_name || ' ' || u.last_name) AS author
  FROM plants p
  LEFT JOIN zones z    ON z.id = p.zone_id
  LEFT JOIN reserves r ON r.id = z.reserve_id
  LEFT JOIN users u    ON u.id = p.created_by`;

const findById = (id) => db.prepare(`${BASE_SELECT} WHERE p.id = ?`).get(id);
const canModify = (user, row) => user.role === 'admin' || row.created_by === user.id;

router.get('/', (req, res) => {
  const { q, zoneId } = req.query;
  const where = [];
  const params = [];

  if (q) {
    where.push('(p.scientific_name LIKE ? OR p.common_name LIKE ? OR p.family LIKE ? OR p.description LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (zoneId) { where.push('p.zone_id = ?'); params.push(Number(zoneId)); }

  const sql = `${BASE_SELECT}
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY p.created_at DESC LIMIT 300`;

  res.json({ plants: db.prepare(sql).all(...params).map(toPlant) });
});

router.get('/:id', (req, res) => {
  const row = findById(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Fiche plante introuvable' });
  res.json({ plant: toPlant(row) });
});

router.post('/', requireRole('admin', 'contributeur'), uploadPhoto, (req, res) => {
  const scientificName = text(req.body?.scientificName, 120);
  const commonName = optionalText(req.body?.commonName, 120);
  const family = optionalText(req.body?.family, 120);
  const soilType = optionalText(req.body?.soilType, 120);
  const floweringPeriod = optionalText(req.body?.floweringPeriod, 120);
  const description = optionalText(req.body?.description, 5000);
  const zoneId = idOrNull(req.body?.zoneId);

  const fail = (status, error) => {
    deleteUpload(req.file?.filename);
    return res.status(status).json({ error });
  };

  if (!scientificName) return fail(400, 'Le nom scientifique est obligatoire');
  if (zoneId && !db.prepare('SELECT 1 FROM zones WHERE id = ?').get(zoneId)) {
    return fail(400, 'Zone inconnue');
  }

  const isPublic = req.user.role === 'admin' && req.body?.isPublic !== undefined
    ? (req.body.isPublic === 'false' || req.body.isPublic === '0' ? 0 : 1)
    : 1;

  const info = db
    .prepare(
      `INSERT INTO plants
         (scientific_name, common_name, family, soil_type, flowering_period,
          description, photo_path, zone_id, created_by, is_public)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(scientificName, commonName, family, soilType, floweringPeriod,
         description, req.file?.filename ?? null, zoneId, req.user.id, isPublic);

  const id = Number(info.lastInsertRowid);
  logAudit(req.user.id, 'plant.create', `plant:${id}`, { scientificName });
  res.status(201).json({ plant: toPlant(findById(id)) });
});

router.patch('/:id', uploadPhoto, (req, res) => {
  const id = Number(req.params.id);
  const existing = findById(id);
  if (!existing) {
    deleteUpload(req.file?.filename);
    return res.status(404).json({ error: 'Fiche plante introuvable' });
  }
  if (!canModify(req.user, existing)) {
    deleteUpload(req.file?.filename);
    return res.status(403).json({ error: 'Seul l’auteur ou un admin peut modifier cette fiche' });
  }

  const field = (key, col, max = 120) =>
    req.body?.[key] !== undefined ? optionalText(req.body[key], max) : existing[col];

  const scientificName = req.body?.scientificName !== undefined
    ? text(req.body.scientificName, 120)
    : existing.scientific_name;
  if (!scientificName) {
    deleteUpload(req.file?.filename);
    return res.status(400).json({ error: 'Le nom scientifique est obligatoire' });
  }

  const zoneId = req.body?.zoneId !== undefined
    ? idOrNull(req.body.zoneId)
    : existing.zone_id;
  if (zoneId && !db.prepare('SELECT 1 FROM zones WHERE id = ?').get(zoneId)) {
    deleteUpload(req.file?.filename);
    return res.status(400).json({ error: 'Zone inconnue' });
  }
  const photo = req.file?.filename ?? existing.photo_path;

  const wantsVisibilityChange = req.body?.isPublic !== undefined;
  if (wantsVisibilityChange && req.user.role !== 'admin') {
    deleteUpload(req.file?.filename);
    return res.status(403).json({ error: 'Seul un admin peut changer la visibilité publique' });
  }
  const isPublic = wantsVisibilityChange
    ? (req.body.isPublic === 'false' || req.body.isPublic === '0' ? 0 : 1)
    : existing.is_public;

  db.prepare(
    `UPDATE plants SET scientific_name = ?, common_name = ?, family = ?, soil_type = ?,
       flowering_period = ?, description = ?, photo_path = ?, zone_id = ?, is_public = ?,
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    scientificName,
    field('commonName', 'common_name'),
    field('family', 'family'),
    field('soilType', 'soil_type'),
    field('floweringPeriod', 'flowering_period'),
    field('description', 'description', 5000),
    photo,
    zoneId,
    isPublic,
    id
  );

  if (req.file?.filename && existing.photo_path) deleteUpload(existing.photo_path);

  logAudit(req.user.id, 'plant.update', `plant:${id}`);
  res.json({ plant: toPlant(findById(id)) });
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = findById(id);
  if (!existing) return res.status(404).json({ error: 'Fiche plante introuvable' });
  if (!canModify(req.user, existing)) {
    return res.status(403).json({ error: 'Seul l’auteur ou un admin peut supprimer cette fiche' });
  }

  db.prepare('DELETE FROM plants WHERE id = ?').run(id);
  deleteUpload(existing.photo_path);
  logAudit(req.user.id, 'plant.delete', `plant:${id}`, { scientificName: existing.scientific_name });
  res.json({ ok: true });
});

export default router;

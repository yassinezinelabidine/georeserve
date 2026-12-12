import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRole } from '../middleware.js';
import { uploadPhoto, deleteUpload } from '../upload.js';
import { idOrNull, optionalText, text } from '../validate.js';

const router = Router();
router.use(requireAuth);

export const ANIMAL_CATEGORIES = [
  'Mammifère', 'Oiseau', 'Reptile', 'Amphibien', 'Poisson', 'Insecte', 'Autre',
];

const toAnimal = (r) => ({
  id: r.id,
  species: r.species,
  commonName: r.common_name,
  category: r.category,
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
  SELECT a.*, z.name AS zone_name, r.name AS reserve_name,
         (u.first_name || ' ' || u.last_name) AS author
  FROM animals a
  LEFT JOIN zones z    ON z.id = a.zone_id
  LEFT JOIN reserves r ON r.id = z.reserve_id
  LEFT JOIN users u    ON u.id = a.created_by`;

const findById = (id) => db.prepare(`${BASE_SELECT} WHERE a.id = ?`).get(id);

function canModify(user, row) {
  return user.role === 'admin' || row.created_by === user.id;
}

router.get('/', (req, res) => {
  const { q, category, zoneId } = req.query;
  const where = [];
  const params = [];

  if (q) {
    where.push('(a.species LIKE ? OR a.common_name LIKE ? OR a.description LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (category) { where.push('a.category = ?'); params.push(category); }
  if (zoneId) { where.push('a.zone_id = ?'); params.push(Number(zoneId)); }

  const sql = `${BASE_SELECT}
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY a.created_at DESC LIMIT 300`;

  res.json({ animals: db.prepare(sql).all(...params).map(toAnimal) });
});

router.get('/:id', (req, res) => {
  const row = findById(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Fiche animal introuvable' });
  res.json({ animal: toAnimal(row) });
});

router.post('/', requireRole('admin', 'contributeur'), uploadPhoto, (req, res) => {
  const species = text(req.body?.species, 120);
  const category = text(req.body?.category, 40);
  const commonName = optionalText(req.body?.commonName, 120);
  const description = optionalText(req.body?.description, 5000);
  const zoneId = idOrNull(req.body?.zoneId);

  const fail = (status, error) => {
    deleteUpload(req.file?.filename);
    return res.status(status).json({ error });
  };

  if (!species) return fail(400, 'L’espèce est obligatoire');
  if (!ANIMAL_CATEGORIES.includes(category)) return fail(400, 'Catégorie invalide');
  if (zoneId && !db.prepare('SELECT 1 FROM zones WHERE id = ?').get(zoneId)) {
    return fail(400, 'Zone inconnue');
  }

  const isPublic = req.user.role === 'admin' && req.body?.isPublic !== undefined
    ? (req.body.isPublic === 'false' || req.body.isPublic === '0' ? 0 : 1)
    : 1;

  const info = db
    .prepare(
      `INSERT INTO animals (species, common_name, category, description, photo_path, zone_id, created_by, is_public)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(species, commonName, category, description, req.file?.filename ?? null, zoneId, req.user.id, isPublic);

  const id = Number(info.lastInsertRowid);
  logAudit(req.user.id, 'animal.create', `animal:${id}`, { species });
  res.status(201).json({ animal: toAnimal(findById(id)) });
});

router.patch('/:id', uploadPhoto, (req, res) => {
  const id = Number(req.params.id);
  const existing = findById(id);
  if (!existing) {
    deleteUpload(req.file?.filename);
    return res.status(404).json({ error: 'Fiche animal introuvable' });
  }
  if (!canModify(req.user, existing)) {
    deleteUpload(req.file?.filename);
    return res.status(403).json({ error: 'Seul l’auteur ou un admin peut modifier cette fiche' });
  }

  const species = req.body?.species !== undefined ? text(req.body.species, 120) : existing.species;
  const category = req.body?.category !== undefined ? text(req.body.category, 40) : existing.category;
  const commonName = req.body?.commonName !== undefined ? optionalText(req.body.commonName, 120) : existing.common_name;
  const description = req.body?.description !== undefined ? optionalText(req.body.description, 5000) : existing.description;
  const zoneId = req.body?.zoneId !== undefined ? idOrNull(req.body.zoneId) : existing.zone_id;

  const fail = (status, error) => {
    deleteUpload(req.file?.filename);
    return res.status(status).json({ error });
  };

  if (!species) return fail(400, 'L’espèce est obligatoire');
  if (!ANIMAL_CATEGORIES.includes(category)) return fail(400, 'Catégorie invalide');
  if (zoneId && !db.prepare('SELECT 1 FROM zones WHERE id = ?').get(zoneId)) {
    return fail(400, 'Zone inconnue');
  }

  const wantsVisibilityChange = req.body?.isPublic !== undefined;
  if (wantsVisibilityChange && req.user.role !== 'admin') {
    return fail(403, 'Seul un admin peut changer la visibilité publique');
  }
  const isPublic = wantsVisibilityChange
    ? (req.body.isPublic === 'false' || req.body.isPublic === '0' ? 0 : 1)
    : existing.is_public;

  const photo = req.file?.filename ?? existing.photo_path;
  db.prepare(
    `UPDATE animals SET species = ?, common_name = ?, category = ?, description = ?,
       photo_path = ?, zone_id = ?, is_public = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(species, commonName, category, description, photo, zoneId, isPublic, id);

  if (req.file?.filename && existing.photo_path) deleteUpload(existing.photo_path);

  logAudit(req.user.id, 'animal.update', `animal:${id}`);
  res.json({ animal: toAnimal(findById(id)) });
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = findById(id);
  if (!existing) return res.status(404).json({ error: 'Fiche animal introuvable' });
  if (!canModify(req.user, existing)) {
    return res.status(403).json({ error: 'Seul l’auteur ou un admin peut supprimer cette fiche' });
  }

  db.prepare('DELETE FROM animals WHERE id = ?').run(id);
  deleteUpload(existing.photo_path);
  logAudit(req.user.id, 'animal.delete', `animal:${id}`, { species: existing.species });
  res.json({ ok: true });
});

export default router;

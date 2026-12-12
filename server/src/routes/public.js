import { Router } from 'express';
import { db } from '../db.js';

const router = Router();

const photoUrl = (path) => (path ? `/uploads/${path}` : null);

// Public payloads never expose authors, precise GPS coordinates or internal ids
// beyond what is needed to open a detail page.
const publicAnimal = (r) => ({
  id: r.id,
  species: r.species,
  commonName: r.common_name,
  category: r.category,
  description: r.description,
  photoUrl: photoUrl(r.photo_path),
  zoneName: r.zone_name ?? null,
  reserveName: r.reserve_name ?? null,
});

const publicPlant = (r) => ({
  id: r.id,
  scientificName: r.scientific_name,
  commonName: r.common_name,
  family: r.family,
  floweringPeriod: r.flowering_period,
  description: r.description,
  photoUrl: photoUrl(r.photo_path),
  zoneName: r.zone_name ?? null,
  reserveName: r.reserve_name ?? null,
});

const ANIMAL_SELECT = `
  SELECT a.*, z.name AS zone_name, r.name AS reserve_name
  FROM animals a
  LEFT JOIN zones z ON z.id = a.zone_id
  LEFT JOIN reserves r ON r.id = z.reserve_id`;

const PLANT_SELECT = `
  SELECT p.*, z.name AS zone_name, r.name AS reserve_name
  FROM plants p
  LEFT JOIN zones z ON z.id = p.zone_id
  LEFT JOIN reserves r ON r.id = z.reserve_id`;

router.get('/discovery', (_req, res) => {
  const reserves = db.prepare(
    `SELECT r.id, r.name, r.region, r.description,
            (SELECT COUNT(*) FROM zones z WHERE z.reserve_id = r.id) AS zone_count
     FROM reserves r ORDER BY r.name`
  ).all().map((r) => ({
    id: r.id,
    name: r.name,
    region: r.region,
    description: r.description,
    zoneCount: r.zone_count,
  }));

  const animals = db.prepare(`${ANIMAL_SELECT} WHERE a.is_public = 1 ORDER BY a.species`).all().map(publicAnimal);
  const plants = db.prepare(`${PLANT_SELECT} WHERE p.is_public = 1 ORDER BY p.scientific_name`).all().map(publicPlant);

  res.json({
    reserves,
    animals,
    plants,
    stats: {
      animals: animals.length,
      plants: plants.length,
      reserves: reserves.length,
      observationsValidated: db.prepare(
        "SELECT COUNT(*) AS c FROM observations WHERE status = 'validated'"
      ).get().c,
    },
  });
});

router.get('/animals/:id', (req, res) => {
  const row = db.prepare(`${ANIMAL_SELECT} WHERE a.id = ?`).get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Fiche introuvable' });
  if (!row.is_public) return res.status(403).json({ error: 'Accès restreint' });
  res.json({ animal: publicAnimal(row) });
});

router.get('/plants/:id', (req, res) => {
  const row = db.prepare(`${PLANT_SELECT} WHERE p.id = ?`).get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Fiche introuvable' });
  if (!row.is_public) return res.status(403).json({ error: 'Accès restreint' });
  res.json({ plant: publicPlant(row) });
});

export default router;

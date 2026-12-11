import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../middleware.js';

const router = Router();
router.use(requireAuth);

router.get('/', (_req, res) => {
  const zones = db
    .prepare(
      `SELECT z.id, z.name, z.description, r.id AS reserve_id, r.name AS reserve_name
       FROM zones z JOIN reserves r ON r.id = z.reserve_id
       ORDER BY r.name, z.name`
    )
    .all()
    .map((z) => ({
      id: z.id,
      name: z.name,
      description: z.description,
      reserveId: z.reserve_id,
      reserveName: z.reserve_name,
    }));

  res.json({ zones });
});

export default router;

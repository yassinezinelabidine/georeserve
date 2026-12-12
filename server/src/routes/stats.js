import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../middleware.js';

const router = Router();
router.use(requireAuth);

const count = (sql, ...params) => db.prepare(sql).get(...params).c;

router.get('/', (req, res) => {
  const totals = {
    animals: count('SELECT COUNT(*) AS c FROM animals'),
    plants: count('SELECT COUNT(*) AS c FROM plants'),
    observations: count('SELECT COUNT(*) AS c FROM observations'),
    documents: count('SELECT COUNT(*) AS c FROM documents'),
    users: count('SELECT COUNT(*) AS c FROM users WHERE is_active = 1'),
    pending: count("SELECT COUNT(*) AS c FROM observations WHERE status = 'pending'"),
    reserves: count('SELECT COUNT(*) AS c FROM reserves'),
    zones: count('SELECT COUNT(*) AS c FROM zones'),
  };

  const observationsByStatus = db.prepare(
    'SELECT status, COUNT(*) AS count FROM observations GROUP BY status'
  ).all().map((r) => ({ status: r.status, count: r.count }));

  const animalsByCategory = db.prepare(
    'SELECT category, COUNT(*) AS count FROM animals GROUP BY category ORDER BY count DESC'
  ).all().map((r) => ({ category: r.category, count: r.count }));

  // Last 6 months, oldest first, including empty months.
  const rawMonths = db.prepare(
    `SELECT strftime('%Y-%m', observed_at) AS month, COUNT(*) AS count
     FROM observations
     WHERE observed_at >= date('now', '-5 months', 'start of month')
     GROUP BY month`
  ).all();
  const byMonth = new Map(rawMonths.map((r) => [r.month, r.count]));
  const observationsByMonth = [];
  const cursor = new Date();
  cursor.setDate(1);
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(cursor.getFullYear(), cursor.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    observationsByMonth.push({ month: key, count: byMonth.get(key) ?? 0 });
  }

  const topContributors = db.prepare(
    `SELECT u.id, (u.first_name || ' ' || u.last_name) AS name,
            (SELECT COUNT(*) FROM animals a WHERE a.created_by = u.id) +
            (SELECT COUNT(*) FROM plants p WHERE p.created_by = u.id) +
            (SELECT COUNT(*) FROM observations o WHERE o.created_by = u.id) AS total
     FROM users u
     WHERE u.is_active = 1
     ORDER BY total DESC, name
     LIMIT 5`
  ).all();

  const documentsByType = db.prepare(
    `SELECT CASE WHEN mime = 'application/pdf' THEN 'pdf' ELSE 'image' END AS type,
            COUNT(*) AS count
     FROM documents GROUP BY type`
  ).all();

  const recent = req.user.role === 'admin'
    ? db.prepare(
        `SELECT a.action, a.target, a.created_at,
                (u.first_name || ' ' || u.last_name) AS actor
         FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
         ORDER BY a.id DESC LIMIT 12`
      ).all()
    : [];

  res.json({
    totals,
    observationsByStatus,
    animalsByCategory,
    observationsByMonth,
    topContributors,
    documentsByType,
    recent,
  });
});

export default router;

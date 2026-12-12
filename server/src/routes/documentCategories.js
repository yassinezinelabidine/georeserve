import { Router } from 'express';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRole } from '../middleware.js';
import { text } from '../validate.js';

const router = Router();
router.use(requireAuth);

router.get('/', (_req, res) => {
  const categories = db.prepare(
    `SELECT c.id, c.name, COUNT(d.id) AS document_count
     FROM document_categories c
     LEFT JOIN documents d ON d.category_id = c.id
     GROUP BY c.id
     ORDER BY c.name`
  ).all().map((c) => ({ id: c.id, name: c.name, documentCount: c.document_count }));

  res.json({ categories });
});

router.post('/', requireRole('admin'), (req, res) => {
  const name = text(req.body?.name, 80);
  if (!name) return res.status(400).json({ error: 'Le nom est obligatoire' });
  if (db.prepare('SELECT 1 FROM document_categories WHERE name = ?').get(name)) {
    return res.status(409).json({ error: 'Cette catégorie existe déjà' });
  }

  const info = db.prepare('INSERT INTO document_categories (name) VALUES (?)').run(name);
  const id = Number(info.lastInsertRowid);
  logAudit(req.user.id, 'document_category.create', `category:${id}`, { name });
  res.status(201).json({ category: { id, name, documentCount: 0 } });
});

router.patch('/:id', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const name = text(req.body?.name, 80);
  const existing = db.prepare('SELECT * FROM document_categories WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Catégorie introuvable' });
  if (!name) return res.status(400).json({ error: 'Le nom est obligatoire' });

  db.prepare('UPDATE document_categories SET name = ? WHERE id = ?').run(name, id);
  logAudit(req.user.id, 'document_category.update', `category:${id}`);
  res.json({ category: { id, name } });
});

router.delete('/:id', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM document_categories WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Catégorie introuvable' });

  const used = db.prepare('SELECT COUNT(*) AS c FROM documents WHERE category_id = ?').get(id).c;
  if (used > 0) {
    return res.status(409).json({ error: 'Catégorie utilisée par des documents : impossible de la supprimer' });
  }

  db.prepare('DELETE FROM document_categories WHERE id = ?').run(id);
  logAudit(req.user.id, 'document_category.delete', `category:${id}`, { name: existing.name });
  res.json({ ok: true });
});

export default router;

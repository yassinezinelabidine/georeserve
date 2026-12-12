import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRole } from '../middleware.js';
import { uploadDocument, deleteDocumentFile, DOC_DIR } from '../upload.js';

const router = Router();
router.use(requireAuth);

const toDocument = (r) => ({
  id: r.id,
  title: r.title,
  description: r.description,
  categoryId: r.category_id,
  categoryName: r.category_name ?? null,
  tags: r.tags ? r.tags.split(', ') : [],
  originalName: r.original_name,
  mime: r.mime,
  size: r.size,
  type: r.mime === 'application/pdf' ? 'pdf' : 'image',
  uploadedBy: r.uploaded_by,
  author: r.author ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const BASE_SELECT = `
  SELECT d.*, c.name AS category_name,
         (u.first_name || ' ' || u.last_name) AS author,
         (SELECT group_concat(t.name, ', ')
          FROM document_tags dt JOIN tags t ON t.id = dt.tag_id
          WHERE dt.document_id = d.id) AS tags
  FROM documents d
  LEFT JOIN document_categories c ON c.id = d.category_id
  LEFT JOIN users u ON u.id = d.uploaded_by`;

const findById = (id) => db.prepare(`${BASE_SELECT} WHERE d.id = ?`).get(id);
const canModify = (user, row) => user.role === 'admin' || row.uploaded_by === user.id;

function parseTags(input) {
  if (!input) return [];
  const list = Array.isArray(input) ? input : String(input).split(',');
  return [...new Set(list.map((t) => t.trim()).filter(Boolean))];
}

function setTags(documentId, tags) {
  db.prepare('DELETE FROM document_tags WHERE document_id = ?').run(documentId);
  const findTag = db.prepare('SELECT id FROM tags WHERE name = ?');
  const insertTag = db.prepare('INSERT INTO tags (name) VALUES (?)');
  const link = db.prepare('INSERT OR IGNORE INTO document_tags (document_id, tag_id) VALUES (?, ?)');

  for (const name of tags) {
    const existing = findTag.get(name);
    const tagId = existing ? existing.id : Number(insertTag.run(name).lastInsertRowid);
    link.run(documentId, tagId);
  }
}

router.get('/', (req, res) => {
  const { q, categoryId, type, tag, sort } = req.query;
  const where = [];
  const params = [];

  if (q) {
    where.push('(d.title LIKE ? OR d.description LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  if (categoryId) { where.push('d.category_id = ?'); params.push(Number(categoryId)); }
  if (type === 'pdf') where.push("d.mime = 'application/pdf'");
  if (type === 'image') where.push("d.mime LIKE 'image/%'");
  if (tag) {
    where.push(`EXISTS (SELECT 1 FROM document_tags dt JOIN tags t ON t.id = dt.tag_id
                        WHERE dt.document_id = d.id AND t.name = ?)`);
    params.push(tag);
  }

  const order = sort === 'oldest' ? 'd.created_at ASC' : 'd.created_at DESC';
  const sql = `${BASE_SELECT}
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${order} LIMIT 300`;

  res.json({ documents: db.prepare(sql).all(...params).map(toDocument) });
});

router.get('/:id', (req, res) => {
  const row = findById(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Document introuvable' });
  res.json({ document: toDocument(row) });
});

router.post('/', requireRole('admin', 'contributeur'), uploadDocument, (req, res) => {
  const title = String(req.body?.title ?? '').trim();
  const description = String(req.body?.description ?? '').trim() || null;
  const categoryId = req.body?.categoryId ? Number(req.body.categoryId) : null;

  const fail = (status, error) => {
    deleteDocumentFile(req.file?.filename);
    return res.status(status).json({ error });
  };

  if (!title) return fail(400, 'Le titre est obligatoire');
  if (!req.file) return fail(400, 'Le fichier est obligatoire');
  if (!categoryId) return fail(400, 'La catégorie est obligatoire');
  if (!db.prepare('SELECT 1 FROM document_categories WHERE id = ?').get(categoryId)) {
    return fail(400, 'Catégorie inconnue');
  }

  const info = db.prepare(
    `INSERT INTO documents
       (title, description, category_id, file_path, original_name, mime, size, uploaded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    title, description, categoryId, req.file.filename,
    Buffer.from(req.file.originalname, 'latin1').toString('utf8'),
    req.file.mimetype, req.file.size, req.user.id
  );

  const id = Number(info.lastInsertRowid);
  setTags(id, parseTags(req.body?.tags));
  logAudit(req.user.id, 'document.create', `document:${id}`, { title });
  res.status(201).json({ document: toDocument(findById(id)) });
});

router.patch('/:id', uploadDocument, (req, res) => {
  const id = Number(req.params.id);
  const existing = findById(id);
  if (!existing) {
    deleteDocumentFile(req.file?.filename);
    return res.status(404).json({ error: 'Document introuvable' });
  }
  if (!canModify(req.user, existing)) {
    deleteDocumentFile(req.file?.filename);
    return res.status(403).json({ error: 'Seul l’auteur ou un admin peut modifier ce document' });
  }

  const title = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
  if (!title) {
    deleteDocumentFile(req.file?.filename);
    return res.status(400).json({ error: 'Le titre est obligatoire' });
  }
  const description = req.body?.description !== undefined
    ? String(req.body.description).trim() || null
    : existing.description;
  const categoryId = req.body?.categoryId !== undefined
    ? (req.body.categoryId ? Number(req.body.categoryId) : null)
    : existing.category_id;
  if (categoryId && !db.prepare('SELECT 1 FROM document_categories WHERE id = ?').get(categoryId)) {
    deleteDocumentFile(req.file?.filename);
    return res.status(400).json({ error: 'Catégorie inconnue' });
  }

  const file = req.file
    ? {
        path: req.file.filename,
        original: Buffer.from(req.file.originalname, 'latin1').toString('utf8'),
        mime: req.file.mimetype,
        size: req.file.size,
      }
    : { path: existing.file_path, original: existing.original_name, mime: existing.mime, size: existing.size };

  db.prepare(
    `UPDATE documents
     SET title = ?, description = ?, category_id = ?, file_path = ?, original_name = ?, mime = ?, size = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(title, description, categoryId, file.path, file.original, file.mime, file.size, id);

  if (req.file && existing.file_path) deleteDocumentFile(existing.file_path);
  if (req.body?.tags !== undefined) setTags(id, parseTags(req.body.tags));

  logAudit(req.user.id, 'document.update', `document:${id}`);
  res.json({ document: toDocument(findById(id)) });
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = findById(id);
  if (!existing) return res.status(404).json({ error: 'Document introuvable' });
  if (!canModify(req.user, existing)) {
    return res.status(403).json({ error: 'Seul l’auteur ou un admin peut supprimer ce document' });
  }

  db.prepare('DELETE FROM documents WHERE id = ?').run(id);
  deleteDocumentFile(existing.file_path);
  logAudit(req.user.id, 'document.delete', `document:${id}`, { title: existing.title });
  res.json({ ok: true });
});

function sendFile(req, res, disposition) {
  const row = findById(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Document introuvable' });

  const abs = path.join(DOC_DIR, path.basename(row.file_path));
  if (!fs.existsSync(abs)) return res.status(410).json({ error: 'Fichier manquant sur le serveur' });

  res.setHeader('Content-Type', row.mime);
  res.setHeader(
    'Content-Disposition',
    `${disposition}; filename*=UTF-8''${encodeURIComponent(row.original_name)}`
  );
  fs.createReadStream(abs).pipe(res);
}

router.get('/:id/download', (req, res) => {
  sendFile(req, res, 'attachment');
});

router.get('/:id/file', (req, res) => {
  sendFile(req, res, 'inline');
});

export default router;

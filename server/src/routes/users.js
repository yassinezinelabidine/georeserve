import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { db, logAudit } from '../db.js';
import { requireAuth, requireRole } from '../middleware.js';
import { toPublicUser } from './auth.js';
import { isEmail, passwordIssue, text } from '../validate.js';

const router = Router();

// Every route below is admin-only (Sprint 1: PB2 + PB3).
router.use(requireAuth, requireRole('admin'));

const ASSIGNABLE_ROLES = ['admin', 'contributeur', 'chercheur'];

const makeTempPassword = () => `${crypto.randomBytes(9).toString('base64url')}aA1`;

const roleId = (name) => db.prepare('SELECT id FROM roles WHERE name = ?').get(name)?.id;

// Prepared lazily so importing the route on a fresh database does not fail
// before migrate() has created the tables.
const selectUser = (id) => db.prepare(
  `SELECT u.*, r.name AS role
   FROM users u JOIN roles r ON r.id = u.role_id
   WHERE u.id = ?`
).get(id);

function listUsers() {
  return db
    .prepare(
      `SELECT u.*, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id
       ORDER BY u.created_at DESC`
    )
    .all()
    .map(toPublicUser);
}

router.get('/', (_req, res) => {
  res.json({ users: listUsers() });
});

router.post('/', (req, res) => {
  const firstName = text(req.body?.firstName, 80);
  const lastName = text(req.body?.lastName, 80);
  const email = text(req.body?.email, 254).toLowerCase();
  const role = text(req.body?.role, 20);
  const provided = String(req.body?.tempPassword ?? '');
  const tempPassword = provided || makeTempPassword();

  if (!firstName || !lastName || !email) {
    return res.status(400).json({ error: 'Nom, prénom et email sont obligatoires' });
  }
  if (!isEmail(email)) {
    return res.status(400).json({ error: 'Adresse email invalide' });
  }
  if (!ASSIGNABLE_ROLES.includes(role)) {
    return res.status(400).json({ error: 'Rôle invalide' });
  }
  const issue = passwordIssue(tempPassword);
  if (issue) return res.status(400).json({ error: issue });
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
    return res.status(409).json({ error: 'Cet email est déjà utilisé' });
  }

  const info = db
    .prepare(
      `INSERT INTO users (first_name, last_name, email, password_hash, role_id)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(firstName, lastName, email, bcrypt.hashSync(tempPassword, 10), roleId(role));

  const id = Number(info.lastInsertRowid);
  logAudit(req.user.id, 'user.create', `user:${id}`, { email, role });

  res.status(201).json({ user: toPublicUser(selectUser(id)), tempPassword });
});

router.patch('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = selectUser(id);
  if (!existing) return res.status(404).json({ error: 'Utilisateur introuvable' });

  const isSelf = id === req.user.id;

  // An admin must never lock themselves out.
  const demotingSelf = req.body?.role && req.body.role !== 'admin';
  if (isSelf && (demotingSelf || req.body?.isActive === false)) {
    return res.status(400).json({ error: 'Vous ne pouvez pas retirer votre propre rôle admin ni désactiver votre compte' });
  }

  const firstName = req.body?.firstName !== undefined ? text(req.body.firstName, 80) : existing.first_name;
  const lastName = req.body?.lastName !== undefined ? text(req.body.lastName, 80) : existing.last_name;
  const role = req.body?.role !== undefined ? text(req.body.role, 20) : existing.role;
  const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active;

  if (!firstName || !lastName) {
    return res.status(400).json({ error: 'Nom et prénom ne peuvent pas être vides' });
  }
  if (!ASSIGNABLE_ROLES.includes(role)) {
    return res.status(400).json({ error: 'Rôle invalide' });
  }

  db.prepare(
    `UPDATE users
     SET first_name = ?, last_name = ?, role_id = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(firstName, lastName, roleId(role), isActive, id);

  logAudit(req.user.id, 'user.update', `user:${id}`, {
    role: role !== existing.role ? { from: existing.role, to: role } : undefined,
    isActive: Boolean(isActive) !== Boolean(existing.is_active) ? Boolean(isActive) : undefined,
  });

  res.json({ user: toPublicUser(selectUser(id)) });
});

// Deactivate instead of hard delete (US18), records will be reassigned in later sprints.
router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) {
    return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte' });
  }

  const existing = selectUser(id);
  if (!existing) return res.status(404).json({ error: 'Utilisateur introuvable' });

  db.prepare("UPDATE users SET is_active = 0, updated_at = datetime('now') WHERE id = ?").run(id);
  logAudit(req.user.id, 'user.deactivate', `user:${id}`, { email: existing.email });

  res.json({ ok: true });
});

export default router;

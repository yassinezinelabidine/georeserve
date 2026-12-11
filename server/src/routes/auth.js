import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db, logAudit } from '../db.js';
import { signToken, COOKIE_NAME, COOKIE_OPTIONS } from '../auth.js';
import { requireAuth } from '../middleware.js';

const router = Router();

export const toPublicUser = (row) => ({
  id: row.id,
  firstName: row.first_name,
  lastName: row.last_name,
  email: row.email,
  role: row.role,
  isActive: Boolean(row.is_active),
});

router.post('/login', (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Email et mot de passe requis' });
  }

  const row = db
    .prepare(
      `SELECT u.*, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.email = ?`
    )
    .get(email);

  // Generic message: never reveal whether the account exists.
  if (!row || !row.is_active || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'Identifiants incorrects' });
  }

  res.cookie(COOKIE_NAME, signToken({ id: row.id, role: row.role }), COOKIE_OPTIONS);
  logAudit(row.id, 'auth.login', `user:${row.id}`);
  res.json({ user: toPublicUser(row) });
});

router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME, { ...COOKIE_OPTIONS, maxAge: undefined });
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Non connecté' });
  res.json({ user: toPublicUser(req.user) });
});

router.post('/change-password', requireAuth, (req, res) => {
  const current = String(req.body?.currentPassword ?? '');
  const next = String(req.body?.newPassword ?? '');

  if (next.length < 8) {
    return res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères' });
  }

  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!row || !bcrypt.compareSync(current, row.password_hash)) {
    return res.status(401).json({ error: 'Mot de passe actuel incorrect' });
  }

  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?")
    .run(bcrypt.hashSync(next, 10), req.user.id);

  logAudit(req.user.id, 'auth.change_password', `user:${req.user.id}`);
  res.json({ ok: true });
});

export default router;

import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db, logAudit } from '../db.js';
import { signToken, COOKIE_NAME, COOKIE_OPTIONS } from '../auth.js';
import { requireAuth } from '../middleware.js';
import { rateLimit } from '../security.js';
import { isEmail, passwordIssue, text } from '../validate.js';

const router = Router();

// 10 attempts per 15 minutes per IP + email. Reset on a successful login.
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: 'login' });

// Demo accounts whose password comes from the environment (see
// src/demoAccounts.js) must not be changeable from the UI: on a public demo,
// one visitor could otherwise lock the shared account for everybody until the
// next restart.
const ENV_MANAGED_ACCOUNTS = {
  'admin@georeserve.tn': 'DEMO_ADMIN_PASSWORD',
  'contributeur@georeserve.tn': 'DEMO_CONTRIB_PASSWORD',
  'chercheur@georeserve.tn': 'DEMO_CHERCHEUR_PASSWORD',
};

const isEnvManaged = (email) => {
  const key = ENV_MANAGED_ACCOUNTS[String(email ?? '').toLowerCase()];
  return Boolean(key && process.env[key]);
};

export const toPublicUser = (row) => ({
  id: row.id,
  firstName: row.first_name,
  lastName: row.last_name,
  email: row.email,
  role: row.role,
  isActive: Boolean(row.is_active),
});

router.post('/login', loginLimiter, (req, res) => {
  const email = text(req.body?.email, 254).toLowerCase();
  const password = String(req.body?.password ?? '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Email et mot de passe requis' });
  }
  if (!isEmail(email) || password.length > 200) {
    return res.status(401).json({ error: 'Identifiants incorrects' });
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

  req.rateLimit?.reset();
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
  if (isEnvManaged(req.user.email)) {
    return res.status(403).json({
      error: 'Compte de démonstration protégé : son mot de passe est géré par le serveur',
    });
  }

  const current = String(req.body?.currentPassword ?? '');
  const next = String(req.body?.newPassword ?? '');

  const issue = passwordIssue(next);
  if (issue) return res.status(400).json({ error: issue });
  if (next === current) {
    return res.status(400).json({ error: 'Le nouveau mot de passe doit être différent de l’actuel' });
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

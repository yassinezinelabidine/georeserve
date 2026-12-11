import { verifyToken, COOKIE_NAME } from './auth.js';
import { db } from './db.js';

/** Attaches req.user when a valid session cookie is present. */
export function loadUser(req, _res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  const payload = token ? verifyToken(token) : null;

  if (payload) {
    const row = db
      .prepare(
        `SELECT u.id, u.first_name, u.last_name, u.email, u.is_active, r.name AS role
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.id = ?`
      )
      .get(payload.sub);

    if (row && row.is_active) {
      req.user = row;
    }
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentification requise' });
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentification requise' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Accès refusé : permissions insuffisantes' });
    }
    next();
  };
}

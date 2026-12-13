import bcrypt from 'bcryptjs';
import { db } from './db.js';

const DEMO_ACCOUNTS = [
  { email: 'admin@georeserve.tn', env: 'DEMO_ADMIN_PASSWORD' },
  { email: 'contributeur@georeserve.tn', env: 'DEMO_CONTRIB_PASSWORD' },
  { email: 'chercheur@georeserve.tn', env: 'DEMO_CHERCHEUR_PASSWORD' },
];

/**
 * Re-applies the demo passwords provided at runtime.
 *
 * `AUTO_SEED` only seeds an empty database, so an instance created with the
 * public README passwords would keep them forever. This reconciliation runs at
 * every boot: when `DEMO_*_PASSWORD` is set, the matching demo account gets
 * that password, whether the base was just seeded or already populated.
 *
 * The environment variable is the source of truth for these three accounts —
 * a password changed from the UI is reset on the next restart, which is the
 * expected behaviour for a public demo.
 */
export function syncDemoPasswords() {
  const find = db.prepare('SELECT id FROM users WHERE email = ?');
  const update = db.prepare(
    "UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE email = ?"
  );

  const applied = [];
  for (const { email, env } of DEMO_ACCOUNTS) {
    const password = process.env[env];
    if (!password) continue;
    if (!find.get(email)) continue;

    const hash = bcrypt.hashSync(password, 10);
    update.run(hash, email);
    applied.push(email);
  }

  if (applied.length > 0) {
    console.log(`Mots de passe de démonstration synchronisés: ${applied.join(', ')}`);
  }
  return applied;
}

export default syncDemoPasswords;

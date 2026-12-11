import bcrypt from 'bcryptjs';
import { db, migrate } from './db.js';

migrate();

const roles = [
  ['admin', 'Administrateur'],
  ['contributeur', 'Contributeur'],
  ['chercheur', 'Chercheur'],
  ['public', 'Public'],
];

const insertRole = db.prepare('INSERT OR IGNORE INTO roles (name, label) VALUES (?, ?)');
for (const [name, label] of roles) insertRole.run(name, label);

function upsertUser(firstName, lastName, email, role, password) {
  const roleRow = db.prepare('SELECT id FROM roles WHERE name = ?').get(role);
  if (!roleRow) throw new Error(`Unknown role: ${role}`);

  db.prepare(
    `INSERT INTO users (first_name, last_name, email, password_hash, role_id, is_active)
     VALUES (?, ?, ?, ?, ?, 1)
     ON CONFLICT(email) DO UPDATE SET
       first_name = excluded.first_name,
       last_name  = excluded.last_name,
       password_hash = excluded.password_hash,
       role_id    = excluded.role_id,
       is_active  = 1,
       updated_at = datetime('now')`
  ).run(firstName, lastName, email.toLowerCase(), bcrypt.hashSync(password, 10), roleRow.id);
}

// Demo accounts — change these before any real deployment.
upsertUser('Yassine', 'Zinelabidine', 'admin@georeserve.tn', 'admin', 'Admin@123');
upsertUser('Selim', 'Hzami', 'contributeur@georeserve.tn', 'contributeur', 'Contrib@123');
upsertUser('Chercheur', 'Demo', 'chercheur@georeserve.tn', 'chercheur', 'Chercheur@123');

console.log('Seed complete. Accounts:');
console.table([
  { role: 'admin', email: 'admin@georeserve.tn', password: 'Admin@123' },
  { role: 'contributeur', email: 'contributeur@georeserve.tn', password: 'Contrib@123' },
  { role: 'chercheur', email: 'chercheur@georeserve.tn', password: 'Chercheur@123' },
]);

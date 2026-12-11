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

// Demo content (only inserted once).
const adminId = db.prepare("SELECT id FROM users WHERE email = 'admin@georeserve.tn'").get().id;
const contribId = db.prepare("SELECT id FROM users WHERE email = 'contributeur@georeserve.tn'").get().id;

if (db.prepare('SELECT COUNT(*) AS c FROM reserves').get().c === 0) {
  const reserve = db.prepare('INSERT INTO reserves (name, region, description) VALUES (?, ?, ?)');
  const zone = db.prepare('INSERT INTO zones (reserve_id, name, description) VALUES (?, ?, ?)');

  const r1 = Number(reserve.run('Réserve de Bouhedma', 'Sidi Bouzid', 'Réserve de biosphère, steppe aride.').lastInsertRowid);
  const r2 = Number(reserve.run('Réserve de Ichkeul', 'Bizerte', 'Zone humide d’importance internationale.').lastInsertRowid);

  zone.run(r1, 'Zone steppique nord', 'Zone de plaine semi-aride.');
  zone.run(r1, 'Oued Bouhedma', 'Lit de l’oued et végétation riveraine.');
  zone.run(r2, 'Lac Ichkeul', 'Milieu lacustre et roselières.');
  zone.run(r2, 'Mont Ichkeul', 'Versant forestier et maquis.');
}

if (db.prepare('SELECT COUNT(*) AS c FROM animals').get().c === 0) {
  const animal = db.prepare(
    `INSERT INTO animals (species, common_name, category, description, zone_id, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  animal.run('Gazella dorcas', 'Gazelle dorcas', 'Mammifère',
    'Gazelle adaptée aux milieux arides, observée dans la steppe.', 1, contribId);
  animal.run('Struthio camelus', 'Autruche d’Afrique du Nord', 'Oiseau',
    'Espèce réintroduite dans la réserve.', 1, adminId);
  animal.run('Hyaena hyaena', 'Hyène rayée', 'Mammifère',
    'Prédateur nocturne rarement observé.', 2, contribId);
}

if (db.prepare('SELECT COUNT(*) AS c FROM plants').get().c === 0) {
  const plant = db.prepare(
    `INSERT INTO plants
       (scientific_name, common_name, family, soil_type, flowering_period, description, zone_id, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  plant.run('Stipa tenacissima', 'Alfa', 'Poaceae', 'Calcaire', 'Avril – Juin',
    'Graminée pérenne caractéristique de la steppe.', 1, contribId);
  plant.run('Phragmites australis', 'Roseau commun', 'Poaceae', 'Humide', 'Juillet – Septembre',
    'Forme les roselières autour du lac.', 3, adminId);
}

if (db.prepare('SELECT COUNT(*) AS c FROM observations').get().c === 0) {
  const obs = db.prepare(
    `INSERT INTO observations (animal_id, note, observed_at, latitude, longitude, status, created_by, validated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  obs.run(1, 'Groupe de trois gazelles observé au lever du jour.', '2026-04-12 06:30:00', 35.02, 9.15,
    'validated', contribId, adminId);
  obs.run(3, 'Traces fraîches près de l’oued, aucune observation directe.', '2026-04-20 21:10:00', 35.01, 9.18,
    'pending', contribId, null);
}

console.log('Seed complete. Accounts:');
console.table([
  { role: 'admin', email: 'admin@georeserve.tn', password: 'Admin@123' },
  { role: 'contributeur', email: 'contributeur@georeserve.tn', password: 'Contrib@123' },
  { role: 'chercheur', email: 'chercheur@georeserve.tn', password: 'Chercheur@123' },
]);

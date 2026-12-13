import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { db, migrate } from './db.js';
import { DOC_DIR } from './upload.js';

migrate();

const roles = [
  ['admin', 'Administrateur'],
  ['contributeur', 'Contributeur'],
  ['chercheur', 'Chercheur'],
  ['public', 'Public'],
];

const insertRole = db.prepare('INSERT OR IGNORE INTO roles (name, label) VALUES (?, ?)');
for (const [name, label] of roles) insertRole.run(name, label);

const insertCategory = db.prepare('INSERT OR IGNORE INTO document_categories (name) VALUES (?)');
for (const name of ['Faune', 'Flore', 'Études', 'Rapports']) insertCategory.run(name);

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

// Demo accounts. The passwords below are public (they appear in the README), so
// any deployment reachable from the internet must override them:
//   DEMO_ADMIN_PASSWORD / DEMO_CONTRIB_PASSWORD / DEMO_CHERCHEUR_PASSWORD
const DEFAULT_PASSWORDS = {
  admin: 'Admin@123',
  contributeur: 'Contrib@123',
  chercheur: 'Chercheur@123',
};

const PASSWORDS = {
  admin: process.env.DEMO_ADMIN_PASSWORD || DEFAULT_PASSWORDS.admin,
  contributeur: process.env.DEMO_CONTRIB_PASSWORD || DEFAULT_PASSWORDS.contributeur,
  chercheur: process.env.DEMO_CHERCHEUR_PASSWORD || DEFAULT_PASSWORDS.chercheur,
};

if (process.env.NODE_ENV === 'production') {
  const weak = Object.entries(PASSWORDS)
    .filter(([role, value]) => value === DEFAULT_PASSWORDS[role])
    .map(([role]) => role);
  if (weak.length > 0) {
    console.warn(
      `⚠️  Mots de passe de démonstration publics pour : ${weak.join(', ')}. ` +
        'Définissez DEMO_ADMIN_PASSWORD / DEMO_CONTRIB_PASSWORD / DEMO_CHERCHEUR_PASSWORD ' +
        'avant d’exposer cette instance (voir docs/DEPLOYMENT.md).'
    );
  }
}

upsertUser('Yassine', 'Zinelabidine', 'admin@georeserve.tn', 'admin', PASSWORDS.admin);
upsertUser('Selim', 'Hzami', 'contributeur@georeserve.tn', 'contributeur', PASSWORDS.contributeur);
upsertUser('Chercheur', 'Demo', 'chercheur@georeserve.tn', 'chercheur', PASSWORDS.chercheur);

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

  // Demo of a record hidden from the public "Découverte" page (US16).
  db.prepare("UPDATE animals SET is_public = 0 WHERE species = 'Hyaena hyaena'").run();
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

// Sample library documents so the Bibliothèque and public demo are not empty.
if (db.prepare('SELECT COUNT(*) AS c FROM documents').get().c === 0) {
  const categoryId = (name) =>
    db.prepare('SELECT id FROM document_categories WHERE name = ?').get(name).id;

  const writePdf = (filename, title, lines) =>
    new Promise((resolve, reject) => {
      const stream = fs.createWriteStream(path.join(DOC_DIR, filename));
      const doc = new PDFDocument({ size: 'A4', margin: 56 });
      doc.pipe(stream);
      doc.fontSize(20).fillColor('#123524').text(title);
      doc.moveDown(0.4).fontSize(10).fillColor('#6b7c73')
        .text('GéoRêserve — document de démonstration');
      doc.moveDown(1.2).fontSize(12).fillColor('#1c2b24');
      for (const line of lines) doc.text(line).moveDown(0.6);
      doc.end();
      stream.on('finish', resolve);
      stream.on('error', reject);
    });

  const insertDoc = db.prepare(
    `INSERT INTO documents
       (title, description, category_id, file_path, original_name, mime, size, uploaded_by)
     VALUES (?, ?, ?, ?, ?, 'application/pdf', ?, ?)`
  );
  const insertTag = db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)');
  const findTag = db.prepare('SELECT id FROM tags WHERE name = ?');
  const linkTag = db.prepare('INSERT OR IGNORE INTO document_tags (document_id, tag_id) VALUES (?, ?)');

  const samples = [
    {
      file: 'seed-suivi-gazelles.pdf',
      title: 'Suivi des gazelles — printemps 2026',
      description: 'Rapport de terrain sur le groupe de gazelles dorcas de la zone steppique.',
      category: 'Rapports',
      tags: ['suivi', 'gazelle', '2026'],
      lines: [
        'Trois individus observés au lever du jour près de l’oued.',
        'Comportement alimentaire dominé par le pâturage d’alfa.',
        'Prochaine campagne de suivi prévue en juin 2026.',
      ],
    },
    {
      file: 'seed-inventaire-ichkeul.pdf',
      title: 'Inventaire floristique du lac Ichkeul',
      description: 'Premiers relevés de la végétation des roselières.',
      category: 'Études',
      tags: ['inventaire', 'flore', 'ichkeul'],
      lines: [
        'Phragmites australis domine les roselières littorales.',
        'Deux stations de relevés installées sur la rive sud.',
        'Les données seront complétées à la prochaine saison.',
      ],
    },
  ];

  for (const sample of samples) {
    const abs = path.join(DOC_DIR, sample.file);
    if (!fs.existsSync(abs)) {
      await writePdf(sample.file, sample.title, sample.lines);
    }
    const size = fs.statSync(abs).size;
    const id = Number(insertDoc.run(
      sample.title, sample.description, categoryId(sample.category),
      sample.file, sample.file, size, adminId
    ).lastInsertRowid);

    for (const name of sample.tags) {
      insertTag.run(name);
      linkTag.run(id, findTag.get(name).id);
    }
  }
}

console.log('Seed complete. Accounts:');
const reveal = process.env.NODE_ENV !== 'production';
console.table([
  { role: 'admin', email: 'admin@georeserve.tn', password: reveal ? PASSWORDS.admin : 'DEMO_ADMIN_PASSWORD' },
  {
    role: 'contributeur',
    email: 'contributeur@georeserve.tn',
    password: reveal ? PASSWORDS.contributeur : 'DEMO_CONTRIB_PASSWORD',
  },
  {
    role: 'chercheur',
    email: 'chercheur@georeserve.tn',
    password: reveal ? PASSWORDS.chercheur : 'DEMO_CHERCHEUR_PASSWORD',
  },
]);

if (!reveal) {
  console.log('Mots de passe masqués : révélez-les dans les variables d’environnement du fournisseur.');
}

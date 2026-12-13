/**
 * Sprint 4 — automated acceptance tests for US01–US20.
 *
 * Runs against an isolated temporary SQLite database and temporary upload
 * directories, so `npm test` never touches the local demo data.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'georeserve-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');
process.env.UPLOAD_DIR = path.join(tmpDir, 'uploads');
process.env.DOC_DIR = path.join(tmpDir, 'documents');
process.env.JWT_SECRET = 'test-secret-not-for-production';
process.env.NODE_ENV = 'test';

const { app } = await import('../src/index.js');
const { db } = await import('../src/db.js');

const PASSWORD = 'Temp@1234';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n'
);

let server;
let baseUrl;
let adminId;

function createClient() {
  let cookie = '';

  return async function request(method, url, { body, raw = false } = {}) {
    const headers = {};
    if (cookie) headers.cookie = cookie;

    let payload;
    if (body instanceof FormData) {
      payload = body;
    } else if (body !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    const res = await fetch(baseUrl + url, { method, headers, body: payload });
    const cookies = res.headers.getSetCookie?.() ?? [];
    for (const value of cookies) {
      if (value.startsWith('gr_token=')) cookie = value.split(';')[0];
    }

    if (raw) {
      return {
        status: res.status,
        headers: res.headers,
        buffer: Buffer.from(await res.arrayBuffer()),
      };
    }

    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data, headers: res.headers };
  };
}

before(async () => {
  const roles = [
    ['admin', 'Administrateur'],
    ['contributeur', 'Contributeur'],
    ['chercheur', 'Chercheur'],
    ['public', 'Public'],
  ];
  const insertRole = db.prepare('INSERT OR IGNORE INTO roles (name, label) VALUES (?, ?)');
  for (const [name, label] of roles) insertRole.run(name, label);

  const roleId = (name) => db.prepare('SELECT id FROM roles WHERE name = ?').get(name).id;
  const insertUser = db.prepare(
    `INSERT INTO users (first_name, last_name, email, password_hash, role_id)
     VALUES (?, ?, ?, ?, ?)`
  );
  const hash = bcrypt.hashSync(PASSWORD, 4);
  adminId = Number(
    insertUser.run('Admin', 'Test', 'admin@test.tn', hash, roleId('admin')).lastInsertRowid
  );

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const anon = createClient();
const admin = createClient();
const contrib = createClient();
const chercheur = createClient();

let contribId;
let chercheurId;
let animalId;
let privateAnimalId;
let plantId;
let observationId;
let documentId;
let categoryId;

test('US00 — health check and security headers', async () => {
  const res = await anon('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('US01 — admin can log in', async () => {
  const res = await admin('POST', '/api/auth/login', {
    body: { email: 'admin@test.tn', password: PASSWORD },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.user.role, 'admin');
  assert.match(res.headers.get('set-cookie') ?? '', /gr_token=/);
});

test('US02 — wrong password is rejected with a generic message', async () => {
  const res = await anon('POST', '/api/auth/login', {
    body: { email: 'admin@test.tn', password: 'WrongPass1' },
  });
  assert.equal(res.status, 401);
  assert.equal(res.data.error, 'Identifiants incorrects');
});

test('US03 — session can be restored with /me', async () => {
  const res = await admin('GET', '/api/auth/me');
  assert.equal(res.status, 200);
  assert.equal(res.data.user.email, 'admin@test.tn');
});

test('US04 — logout clears the session', async () => {
  const out = await admin('POST', '/api/auth/logout');
  assert.equal(out.status, 200);
  const me = await admin('GET', '/api/auth/me');
  assert.equal(me.status, 401);

  const again = await admin('POST', '/api/auth/login', {
    body: { email: 'admin@test.tn', password: PASSWORD },
  });
  assert.equal(again.status, 200);
});

test('US00b — login rate limiting blocks brute force', async () => {
  let last;
  for (let i = 0; i < 11; i += 1) {
    last = await anon('POST', '/api/auth/login', {
      body: { email: 'brute@test.tn', password: 'WrongPass1' },
    });
  }
  assert.equal(last.status, 429);
  assert.ok(Number(last.headers.get('retry-after')) > 0);
});

test('US05 — admin creates contributor and researcher accounts', async () => {
  const c = await admin('POST', '/api/users', {
    body: {
      firstName: 'Selim',
      lastName: 'Terrain',
      email: 'contrib@test.tn',
      role: 'contributeur',
      tempPassword: PASSWORD,
    },
  });
  assert.equal(c.status, 201);
  contribId = c.data.user.id;

  const r = await admin('POST', '/api/users', {
    body: {
      firstName: 'Amira',
      lastName: 'Labo',
      email: 'chercheur@test.tn',
      role: 'chercheur',
      tempPassword: PASSWORD,
    },
  });
  assert.equal(r.status, 201);
  chercheurId = r.data.user.id;

  const weak = await admin('POST', '/api/users', {
    body: {
      firstName: 'Weak',
      lastName: 'Pass',
      email: 'weak@test.tn',
      role: 'chercheur',
      tempPassword: 'weakpass',
    },
  });
  assert.equal(weak.status, 400);
});

test('US06 — admin lists users', async () => {
  const res = await admin('GET', '/api/users');
  assert.equal(res.status, 200);
  assert.ok(res.data.users.some((u) => u.email === 'contrib@test.tn'));
});

test('US07 — admin changes a role', async () => {
  const res = await admin('PATCH', `/api/users/${chercheurId}`, { body: { role: 'contributeur' } });
  assert.equal(res.status, 200);
  assert.equal(res.data.user.role, 'contributeur');

  const back = await admin('PATCH', `/api/users/${chercheurId}`, { body: { role: 'chercheur' } });
  assert.equal(back.data.user.role, 'chercheur');
});

test('US08 — admin cannot lock themselves out', async () => {
  const demote = await admin('PATCH', `/api/users/${adminId}`, { body: { role: 'chercheur' } });
  assert.equal(demote.status, 400);

  const disable = await admin('PATCH', `/api/users/${adminId}`, { body: { isActive: false } });
  assert.equal(disable.status, 400);

  const remove = await admin('DELETE', `/api/users/${adminId}`);
  assert.equal(remove.status, 400);
});

test('US09 — animal CRUD with photo and filters', async () => {
  const form = new FormData();
  form.append('species', 'Gazella dorcas');
  form.append('commonName', 'Gazelle dorca');
  form.append('category', 'Mammifère');
  form.append('description', 'Espèce suivie par l’équipe de terrain.');
  form.append('photo', new Blob([PNG], { type: 'image/png' }), 'gazelle.png');

  const created = await admin('POST', '/api/animals', { body: form });
  assert.equal(created.status, 201);
  animalId = created.data.animal.id;
  assert.match(created.data.animal.photoUrl, /^\/uploads\//);

  const list = await anon('GET', '/api/animals');
  assert.equal(list.status, 401);

  const search = await admin('GET', '/api/animals?q=Gazella');
  assert.equal(search.status, 200);
  assert.ok(search.data.animals.some((a) => a.id === animalId));

  const patch = await admin('PATCH', `/api/animals/${animalId}`, {
    body: { commonName: 'Gazelle dorcas' },
  });
  assert.equal(patch.status, 200);
  assert.equal(patch.data.animal.commonName, 'Gazelle dorcas');

  // Private record used by US19/US20.
  const priv = await admin('POST', '/api/animals', {
    body: {
      species: 'Hyaena hyaena',
      commonName: 'Hyène rayée',
      category: 'Mammifère',
      isPublic: 'false',
    },
  });
  assert.equal(priv.status, 201);
  privateAnimalId = priv.data.animal.id;
  assert.equal(priv.data.animal.isPublic, false);

  const badCategory = await admin('POST', '/api/animals', {
    body: { species: 'Test', category: 'Dinosaure' },
  });
  assert.equal(badCategory.status, 400);
});

test('US10 — plant CRUD', async () => {
  const login = await contrib('POST', '/api/auth/login', {
    body: { email: 'contrib@test.tn', password: PASSWORD },
  });
  assert.equal(login.status, 200);

  const created = await contrib('POST', '/api/plants', {
    body: {
      scientificName: 'Stipa tenacissima',
      commonName: 'Alfa',
      family: 'Poaceae',
      soilType: 'Calcaire',
      floweringPeriod: 'Avril – Juin',
    },
  });
  assert.equal(created.status, 201);
  plantId = created.data.plant.id;

  const list = await admin('GET', '/api/plants?q=Stipa');
  assert.equal(list.status, 200);
  assert.ok(list.data.plants.some((p) => p.id === plantId));
});

test('US11 — contributor records an observation', async () => {
  const login = await contrib('POST', '/api/auth/login', {
    body: { email: 'contrib@test.tn', password: PASSWORD },
  });
  assert.equal(login.status, 200);

  const res = await contrib('POST', '/api/observations', {
    body: {
      animalId,
      note: 'Groupe de trois individus au lever du jour.',
      observedAt: '2026-04-12 06:30:00',
      latitude: 35.02,
      longitude: 9.15,
    },
  });
  assert.equal(res.status, 201);
  observationId = res.data.observation.id;
  assert.equal(res.data.observation.status, 'pending');

  const badGps = await contrib('POST', '/api/observations', {
    body: { animalId, note: 'GPS invalide', latitude: 200, longitude: 9 },
  });
  assert.equal(badGps.status, 400);
});

test('US12 — researcher only sees validated observations', async () => {
  const login = await chercheur('POST', '/api/auth/login', {
    body: { email: 'chercheur@test.tn', password: PASSWORD },
  });
  assert.equal(login.status, 200);

  const before = await chercheur('GET', '/api/observations');
  assert.equal(before.status, 200);
  assert.ok(!before.data.observations.some((o) => o.id === observationId));
});

test('US13 — admin validates the observation', async () => {
  const res = await admin('PATCH', `/api/observations/${observationId}/validate`, {
    body: { status: 'validated' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.observation.status, 'validated');

  const after = await chercheur('GET', '/api/observations');
  assert.ok(after.data.observations.some((o) => o.id === observationId));

  const forbidden = await chercheur('PATCH', `/api/observations/${observationId}/validate`, {
    body: { status: 'rejected' },
  });
  assert.equal(forbidden.status, 403);
});

test('US14 — document upload with category and tags', async () => {
  const cat = await admin('POST', '/api/document-categories', {
    body: { name: 'Rapports de test' },
  });
  assert.equal(cat.status, 201);
  categoryId = cat.data.category.id;

  const form = new FormData();
  form.append('title', 'Suivi des gazelles 2026');
  form.append('description', 'Rapport de terrain automatisé.');
  form.append('categoryId', String(categoryId));
  form.append('tags', 'amenagement, suivi, 2026');
  form.append('file', new Blob([PDF], { type: 'application/pdf' }), 'suivi.pdf');

  const res = await contrib('POST', '/api/documents', { body: form });
  assert.equal(res.status, 201);
  documentId = res.data.document.id;
  assert.equal(res.data.document.type, 'pdf');
  assert.deepEqual(res.data.document.tags, ['amenagement', 'suivi', '2026']);

  const bad = new FormData();
  bad.append('title', 'Fichier interdit');
  bad.append('categoryId', String(categoryId));
  bad.append('file', new Blob(['hello'], { type: 'text/plain' }), 'note.txt');
  const rejected = await contrib('POST', '/api/documents', { body: bad });
  assert.equal(rejected.status, 400);
});

test('US15 — documents are downloaded through an authenticated route only', async () => {
  const denied = await anon('GET', `/api/documents/${documentId}/download`);
  assert.equal(denied.status, 401);

  const download = await chercheur('GET', `/api/documents/${documentId}/download`, { raw: true });
  assert.equal(download.status, 200);
  assert.match(download.headers.get('content-disposition'), /attachment/);
  assert.equal(download.buffer.subarray(0, 5).toString(), '%PDF-');

  const inline = await chercheur('GET', `/api/documents/${documentId}/file`, { raw: true });
  assert.equal(inline.status, 200);
  assert.match(inline.headers.get('content-disposition'), /inline/);
});

test('US16 — library filters by format and tag', async () => {
  const byTag = await contrib('GET', '/api/documents?tag=amenagement&type=pdf');
  assert.equal(byTag.status, 200);
  assert.ok(byTag.data.documents.some((d) => d.id === documentId));

  const images = await contrib('GET', '/api/documents?type=image');
  assert.ok(!images.data.documents.some((d) => d.id === documentId));
});

test('US17 — statistics are role-aware', async () => {
  const res = await admin('GET', '/api/stats');
  assert.equal(res.status, 200);
  assert.ok(res.data.totals.animals >= 2);
  assert.ok(res.data.totals.observations >= 1);
  assert.ok(res.data.totals.documents >= 1);
  assert.ok(Array.isArray(res.data.recent));

  const nonAdmin = await contrib('GET', '/api/stats');
  assert.equal(nonAdmin.status, 200);
  assert.deepEqual(nonAdmin.data.recent, []);
});

test('US18 — Excel, PDF and CSV exports', async () => {
  const xlsx = await admin('GET', '/api/exports/animals?format=xlsx', { raw: true });
  assert.equal(xlsx.status, 200);
  assert.equal(xlsx.buffer.subarray(0, 2).toString(), 'PK');

  const pdf = await admin('GET', '/api/exports/observations?format=pdf', { raw: true });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.buffer.subarray(0, 5).toString(), '%PDF-');

  const csv = await admin('GET', '/api/exports/plants?format=csv', { raw: true });
  assert.equal(csv.status, 200);
  assert.equal(csv.buffer.subarray(0, 3).toString('hex'), 'efbbbf');

  const forbidden = await chercheur('GET', '/api/exports/animals?format=xlsx', { raw: true });
  assert.equal(forbidden.status, 403);
});

test('US19 — public discovery exposes only public records', async () => {
  const res = await anon('GET', '/api/public/discovery');
  assert.equal(res.status, 200);
  assert.ok(res.data.animals.some((a) => a.id === animalId));
  assert.ok(!res.data.animals.some((a) => a.id === privateAnimalId));
  assert.ok(res.data.stats.animals >= 1);

  const serialized = JSON.stringify(res.data);
  assert.ok(!serialized.includes('author'));
  assert.ok(!serialized.includes('latitude'));
  assert.ok(!serialized.includes('createdBy'));
});

test('US20 — private records and sensitive fields are masked', async () => {
  const priv = await anon('GET', `/api/public/animals/${privateAnimalId}`);
  assert.equal(priv.status, 403);

  const pub = await anon('GET', `/api/public/animals/${animalId}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.data.animal.species, 'Gazella dorcas');
  assert.ok(!('author' in pub.data.animal));
  assert.ok(!('latitude' in pub.data.animal));
});

test('US21 — authorship rules are enforced', async () => {
  const forbidden = await contrib('PATCH', `/api/animals/${animalId}`, {
    body: { commonName: 'Modifié sans droit' },
  });
  assert.equal(forbidden.status, 403);

  const docDelete = await chercheur('DELETE', `/api/documents/${documentId}`);
  assert.equal(docDelete.status, 403);

  const ownDoc = await contrib('PATCH', `/api/documents/${documentId}`, {
    body: { title: 'Suivi des gazelles — révisé' },
  });
  assert.equal(ownDoc.status, 200);
  assert.match(ownDoc.data.document.title, /révisé/);
});

test('US22 — weak passwords and invalid payloads are rejected', async () => {
  const weak = await admin('POST', '/api/auth/change-password', {
    body: { currentPassword: PASSWORD, newPassword: 'short' },
  });
  assert.equal(weak.status, 400);

  const same = await admin('POST', '/api/auth/change-password', {
    body: { currentPassword: PASSWORD, newPassword: PASSWORD },
  });
  assert.equal(same.status, 400);

  const unknown = await anon('GET', '/api/does-not-exist');
  assert.equal(unknown.status, 404);
});

test('US23 — an environment-managed demo account cannot change its password', async () => {
  const roleId = db.prepare("SELECT id FROM roles WHERE name = 'chercheur'").get().id;
  db.prepare(
    `INSERT INTO users (first_name, last_name, email, password_hash, role_id)
     VALUES (?, ?, ?, ?, ?)`
  ).run('Demo', 'Public', 'chercheur@georeserve.tn', bcrypt.hashSync(PASSWORD, 4), roleId);

  // The published demo password (docs/DEPLOYMENT.md): a visitor must not be able
  // to lock the shared account for everybody else.
  process.env.DEMO_CHERCHEUR_PASSWORD = PASSWORD;

  const demo = createClient();
  const login = await demo('POST', '/api/auth/login', {
    body: { email: 'chercheur@georeserve.tn', password: PASSWORD },
  });
  assert.equal(login.status, 200);

  const change = await demo('POST', '/api/auth/change-password', {
    body: { currentPassword: PASSWORD, newPassword: 'Takeover9Pass' },
  });
  assert.equal(change.status, 403);
  assert.match(change.data.error, /protégé/);

  // Still readable, and the original password still works.
  const list = await demo('GET', '/api/animals');
  assert.equal(list.status, 200);

  delete process.env.DEMO_CHERCHEUR_PASSWORD;
  const again = await demo('POST', '/api/auth/login', {
    body: { email: 'chercheur@georeserve.tn', password: PASSWORD },
  });
  assert.equal(again.status, 200);
});

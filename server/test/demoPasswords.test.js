/**
 * Regression test for the live deployment issue: `AUTO_SEED` only seeds an
 * empty database, so an instance created before `DEMO_*_PASSWORD` existed kept
 * the public README passwords forever. `syncDemoPasswords()` must rotate them
 * on every boot, without wiping anything.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'georeserve-demo-pass-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');
process.env.UPLOAD_DIR = path.join(tmpDir, 'uploads');
process.env.DOC_DIR = path.join(tmpDir, 'documents');
process.env.JWT_SECRET = 'test-secret-not-for-production';
process.env.NODE_ENV = 'test';

const { db, migrate } = await import('../src/db.js');
const { syncDemoPasswords } = await import('../src/demoAccounts.js');

const README_PASSWORD = 'Admin@123';
const ROTATED_PASSWORD = 'Rotated9TestAdmin';

const passwordHash = (email) =>
  db.prepare('SELECT password_hash FROM users WHERE email = ?').get(email).password_hash;

before(async () => {
  migrate();
  const roleId = db
    .prepare('INSERT OR IGNORE INTO roles (name, label) VALUES (?, ?) RETURNING id')
    .get('admin', 'Administrateur').id;

  db.prepare(
    `INSERT INTO users (first_name, last_name, email, password_hash, role_id)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    'Admin',
    'Demo',
    'admin@georeserve.tn',
    bcrypt.hashSync(README_PASSWORD, 4),
    roleId
  );
});

after(() => {
  delete process.env.DEMO_ADMIN_PASSWORD;
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('a populated database keeps the README password by default', () => {
  assert.ok(bcrypt.compareSync(README_PASSWORD, passwordHash('admin@georeserve.tn')));
});

test('DEMO_ADMIN_PASSWORD rotates the demo account on an existing database', () => {
  process.env.DEMO_ADMIN_PASSWORD = ROTATED_PASSWORD;

  const applied = syncDemoPasswords();
  assert.deepEqual(applied, ['admin@georeserve.tn']);

  const hash = passwordHash('admin@georeserve.tn');
  assert.ok(bcrypt.compareSync(ROTATED_PASSWORD, hash), 'rotated password must match');
  assert.ok(!bcrypt.compareSync(README_PASSWORD, hash), 'README password must be rejected');
});

test('the rotation is idempotent across restarts', () => {
  syncDemoPasswords();
  syncDemoPasswords();
  assert.ok(bcrypt.compareSync(ROTATED_PASSWORD, passwordHash('admin@georeserve.tn')));
});

test('missing demo accounts and blank values are ignored', () => {
  process.env.DEMO_CONTRIB_PASSWORD = '';
  process.env.DEMO_CHERCHEUR_PASSWORD = 'UnusedPassword1';

  // Neither account exists in this test database, and the contributor value is blank.
  assert.deepEqual(syncDemoPasswords(), ['admin@georeserve.tn']);
});

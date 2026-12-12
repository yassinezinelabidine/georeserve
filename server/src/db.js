import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const DB_PATH = process.env.DB_PATH || path.join(dataDir, 'georeserve.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

export const ROLES = ['admin', 'contributeur', 'chercheur', 'public'];

export function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      name     TEXT NOT NULL UNIQUE,
      label    TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name    TEXT NOT NULL,
      last_name     TEXT NOT NULL,
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role_id       INTEGER NOT NULL REFERENCES roles(id),
      is_active     INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id   INTEGER REFERENCES users(id),
      action     TEXT NOT NULL,
      target     TEXT,
      details    TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reserves (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT NOT NULL,
      region      TEXT,
      description TEXT,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS zones (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      reserve_id  INTEGER NOT NULL REFERENCES reserves(id) ON DELETE CASCADE,
      name        TEXT NOT NULL,
      description TEXT,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS animals (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      species     TEXT NOT NULL,
      common_name TEXT,
      category    TEXT NOT NULL,
      description TEXT,
      photo_path  TEXT,
      zone_id     INTEGER REFERENCES zones(id) ON DELETE SET NULL,
      created_by  INTEGER REFERENCES users(id),
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS plants (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      scientific_name  TEXT NOT NULL,
      common_name      TEXT,
      family           TEXT,
      soil_type        TEXT,
      flowering_period TEXT,
      description      TEXT,
      photo_path       TEXT,
      zone_id          INTEGER REFERENCES zones(id) ON DELETE SET NULL,
      created_by       INTEGER REFERENCES users(id),
      created_at       TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS observations (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      animal_id    INTEGER REFERENCES animals(id) ON DELETE CASCADE,
      plant_id     INTEGER REFERENCES plants(id) ON DELETE CASCADE,
      note         TEXT NOT NULL,
      observed_at  TEXT NOT NULL DEFAULT (datetime('now')),
      latitude     REAL,
      longitude    REAL,
      status       TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'validated', 'rejected')),
      created_by   INTEGER REFERENCES users(id),
      validated_by INTEGER REFERENCES users(id),
      validated_at TEXT,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS document_categories (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS documents (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      title         TEXT NOT NULL,
      description   TEXT,
      category_id   INTEGER REFERENCES document_categories(id),
      file_path     TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime          TEXT NOT NULL,
      size          INTEGER NOT NULL DEFAULT 0,
      uploaded_by   INTEGER REFERENCES users(id),
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tags (
      id   INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS document_tags (
      document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      tag_id      INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (document_id, tag_id)
    );

    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
    CREATE INDEX IF NOT EXISTS idx_animals_category ON animals(category);
    CREATE INDEX IF NOT EXISTS idx_animals_zone ON animals(zone_id);
    CREATE INDEX IF NOT EXISTS idx_plants_zone ON plants(zone_id);
    CREATE INDEX IF NOT EXISTS idx_obs_status ON observations(status);
    CREATE INDEX IF NOT EXISTS idx_documents_category ON documents(category_id);
    CREATE INDEX IF NOT EXISTS idx_documents_created ON documents(created_at);
  `);

  // Columns added after the first release (SQLite has no ADD COLUMN IF NOT EXISTS).
  ensureColumn('animals', 'is_public', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('plants', 'is_public', 'INTEGER NOT NULL DEFAULT 1');
}

function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function logAudit(actorId, action, target = null, details = null) {
  db.prepare(
    'INSERT INTO audit_log (actor_id, action, target, details) VALUES (?, ?, ?, ?)'
  ).run(actorId, action, target, details ? JSON.stringify(details) : null);
}

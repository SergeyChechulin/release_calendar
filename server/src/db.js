import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { nowIso } from './time.js';
import { RF_CALENDAR } from './data/holidays.js';
import { hashPassword } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
export const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'release-calendar.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  is_active INTEGER NOT NULL DEFAULT 1,
  auth_source TEXT NOT NULL DEFAULT 'local',
  external_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (department_id, user_id)
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  start_at TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 60,
  project_url TEXT,
  notes TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_start ON events (start_at);

CREATE TABLE IF NOT EXISTS event_impacts (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  PRIMARY KEY (event_id, department_id)
);
CREATE INDEX IF NOT EXISTS idx_impacts_dept ON event_impacts (department_id);

CREATE TABLE IF NOT EXISTS calendar_overrides (
  date TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('holiday', 'workday')),
  name TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

const DEFAULT_DEPARTMENTS = [
  { name: '1С', icon: 'database', color: '#b45309' },
  { name: 'Пробирка', icon: 'flask', color: '#0f766e' },
  { name: 'Сеть', icon: 'network', color: '#0369a1' },
  { name: 'Сисадмины', icon: 'server', color: '#6d28d9' },
  { name: 'Веб', icon: 'code', color: '#15803d' },
  { name: 'Сайт', icon: 'monitor', color: '#1d4ed8' },
  { name: 'Информационная безопасность', icon: 'shield', color: '#b91c1c' },
  { name: 'Отчеты', icon: 'file-text', color: '#c2410c' },
  { name: 'BI', icon: 'bar-chart', color: '#a21caf' },
];

export function openDb() {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  const db = new DatabaseSync(DB_FILE);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  seedDefaults(db);
  return db;
}

function seedDefaults(db) {
  const deptCount = db.prepare('SELECT COUNT(*) AS n FROM departments').get().n;
  if (deptCount === 0) {
    const insert = db.prepare(
      'INSERT INTO departments (name, icon, color, sort_order, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    DEFAULT_DEPARTMENTS.forEach((d, i) => insert.run(d.name, d.icon, d.color, i, nowIso()));
  }

  const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (userCount === 0) {
    const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
    db.prepare(
      `INSERT INTO users (login, display_name, password_hash, role, created_at, updated_at)
       VALUES (?, ?, ?, 'admin', ?, ?)`
    ).run('admin', 'Администратор', hashPassword(password), nowIso(), nowIso());
    console.log('============================================================');
    console.log(' Создан администратор: логин "admin"');
    console.log(` Пароль: ${password}`);
    console.log(' Смените пароль после первого входа (админка → Пользователи).');
    console.log('============================================================');
  }

  const holidayCount = db.prepare('SELECT COUNT(*) AS n FROM calendar_overrides').get().n;
  if (holidayCount === 0) {
    const insert = db.prepare(
      'INSERT OR IGNORE INTO calendar_overrides (date, kind, name) VALUES (?, ?, ?)'
    );
    for (const h of RF_CALENDAR) insert.run(h.date, h.kind, h.name);
  }

  const settingsCount = db.prepare('SELECT COUNT(*) AS n FROM settings').get().n;
  if (settingsCount === 0) {
    const insert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
    insert.run('notifications_enabled', 'false');
    insert.run('timezone', 'Europe/Moscow');
  }
}

export function createDbStore(db) {
  return {
    db,
    get(sql, ...params) {
      return db.prepare(sql).get(...params);
    },
    all(sql, ...params) {
      return db.prepare(sql).all(...params);
    },
    run(sql, ...params) {
      return db.prepare(sql).run(...params);
    },
    transaction(fn) {
      db.exec('BEGIN');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

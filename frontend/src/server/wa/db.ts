// WhatsApp reminder backend — storage.
// Uses Node's built-in SQLite (node:sqlite, Node 22.13+). For production, point WA_DB_PATH at a persistent disk,
// or swap this file for Postgres — every other file only talks to the functions exported here.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

type G = typeof globalThis & { __waDb?: DatabaseSync };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS wa_settings (
  studio_id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reminder_rules (
  studio_id TEXT NOT NULL,
  offset_days INTEGER NOT NULL,          -- 5,4,3,2,1 = days before; 0 = shoot day
  enabled INTEGER NOT NULL DEFAULT 0,
  send_time TEXT NOT NULL,               -- HH:MM in IST
  PRIMARY KEY (studio_id, offset_days)
);
CREATE TABLE IF NOT EXISTS shoots (
  id TEXT PRIMARY KEY,
  studio_id TEXT NOT NULL,
  project_id TEXT,
  client_name TEXT NOT NULL,
  shoot_type TEXT NOT NULL,
  date TEXT NOT NULL,                    -- YYYY-MM-DD
  start_time TEXT,                       -- HH:MM
  place TEXT,
  map_url TEXT,
  cancelled INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS assignments (
  shoot_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  role TEXT,
  PRIMARY KEY (shoot_id, member_id)
);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  studio_id TEXT NOT NULL,
  shoot_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  kind TEXT NOT NULL,                    -- 'assigned' | 'reminder' | 'test'
  offset_days INTEGER NOT NULL,          -- -1 for assigned/test
  shoot_date TEXT NOT NULL,
  send_at TEXT NOT NULL,                 -- ISO UTC
  status TEXT NOT NULL,                  -- queued|sending|sent|delivered|read|failed|cancelled|skipped
  tries INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  wa_message_id TEXT,
  to_phone TEXT NOT NULL,
  to_name TEXT NOT NULL,
  template TEXT NOT NULL,
  params TEXT NOT NULL,                  -- JSON array of body parameters
  text TEXT NOT NULL,                    -- rendered preview (also used for the manual wa.me fallback)
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE (shoot_id, member_id, kind, offset_days, shoot_date)
);
CREATE INDEX IF NOT EXISTS jobs_due ON jobs (status, send_at);
CREATE INDEX IF NOT EXISTS jobs_msg ON jobs (wa_message_id);
CREATE INDEX IF NOT EXISTS jobs_studio ON jobs (studio_id, send_at);
`;

export function db(): DatabaseSync {
  const g = globalThis as G;
  if (g.__waDb) return g.__waDb;
  const file = process.env.WA_DB_PATH || path.join(process.cwd(), "data", "reminders.db");
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const d = new DatabaseSync(file);
  d.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  d.exec(SCHEMA);
  g.__waDb = d;
  return d;
}

/** Run fn inside a transaction. */
export function tx<T>(fn: () => T): T {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    d.exec("COMMIT");
    return r;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

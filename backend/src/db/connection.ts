import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { config } from "../config.js";

pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));

export const COLLS = [
  "leads", "proposals", "projects", "payments", "handovers", "tasks", "proofComments", "expenses", "blocks",
  "activities", "notifications", "messages", "members", "eventTypes", "crewRoles", "deliverables", "presets",
  "inquiryPages", "templates", "sheetSources",
  "voidedPayments", "albumTemplates", "printOrders", "marketingSpend", "storageUsage",
] as const;
export type Coll = (typeof COLLS)[number];
export const table = (c: Coll) => `d_${c.toLowerCase()}`;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS studios (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  brand JSONB NOT NULL,
  business JSONB NOT NULL,
  plan_id TEXT,
  started TEXT NOT NULL,
  ends TEXT NOT NULL,
  suspended INTEGER NOT NULL DEFAULT 0,
  storage_used_mb INTEGER NOT NULL DEFAULT 0,
  storage_limit_mb INTEGER NOT NULL DEFAULT 500,
  created_at TEXT NOT NULL,
  last_login TEXT,
  last_daily_run TEXT
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  studio_id TEXT NOT NULL REFERENCES studios(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  role TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  invite_token_hash TEXT,
  invite_expires TEXT,
  reset_token_hash TEXT,
  reset_expires TEXT,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL,
  last_login TEXT
);
CREATE INDEX IF NOT EXISTS users_studio ON users (studio_id);
-- Ch 18: 2-step login for Owner / Admin (TOTP, Google Authenticator compatible)
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS users_invite ON users (invite_token_hash) WHERE invite_token_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS users_reset ON users (reset_token_hash) WHERE reset_token_hash IS NOT NULL;
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  studio_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

-- public links (proposal / review / portal / inquiry) are looked up by token without knowing the studio
CREATE TABLE IF NOT EXISTS public_tokens (
  token TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  studio_id TEXT NOT NULL,
  ref_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS public_tokens_ref ON public_tokens (studio_id, ref_id);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL
);
CREATE TABLE IF NOT EXISTS plan_orders (
  id TEXT PRIMARY KEY,
  studio_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  months INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  gst INTEGER NOT NULL,
  total INTEGER NOT NULL,
  status TEXT NOT NULL,
  gateway TEXT NOT NULL,
  gateway_order_id TEXT,
  payment_id TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS plan_orders_studio ON plan_orders (studio_id);
CREATE INDEX IF NOT EXISTS plan_orders_gw ON plan_orders (gateway_order_id);
CREATE TABLE IF NOT EXISTS plan_purchases (
  id TEXT PRIMARY KEY,
  studio_id TEXT NOT NULL,
  studio_name TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  months INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  gst INTEGER NOT NULL,
  total INTEGER NOT NULL,
  payment_id TEXT NOT NULL UNIQUE,
  invoice_no TEXT NOT NULL UNIQUE,
  paid_at TEXT NOT NULL,
  starts TEXT NOT NULL,
  ends TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS purchases_studio ON plan_purchases (studio_id, paid_at);

CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  totp_secret TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  failed INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS admin_log (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  admin TEXT NOT NULL,
  action TEXT NOT NULL,
  studio_id TEXT,
  studio TEXT,
  reason TEXT
);
CREATE INDEX IF NOT EXISTS admin_log_at ON admin_log (at);

-- WhatsApp reminder queue (see modules/wa)
CREATE TABLE IF NOT EXISTS wa_settings (studio_id TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reminder_rules (
  studio_id TEXT NOT NULL, offset_days INTEGER NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, send_time TEXT NOT NULL,
  PRIMARY KEY (studio_id, offset_days)
);
CREATE TABLE IF NOT EXISTS shoots (
  id TEXT PRIMARY KEY, studio_id TEXT NOT NULL, project_id TEXT, client_name TEXT NOT NULL, shoot_type TEXT NOT NULL, date TEXT NOT NULL,
  start_time TEXT, place TEXT, map_url TEXT, cancelled INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS shoots_studio ON shoots (studio_id, date);
CREATE TABLE IF NOT EXISTS assignments (
  shoot_id TEXT NOT NULL, member_id TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, role TEXT,
  PRIMARY KEY (shoot_id, member_id)
);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY, studio_id TEXT NOT NULL, shoot_id TEXT NOT NULL, member_id TEXT NOT NULL,
  kind TEXT NOT NULL, offset_days INTEGER NOT NULL, shoot_date TEXT NOT NULL, send_at TEXT NOT NULL,
  status TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, last_error TEXT, wa_message_id TEXT,
  to_phone TEXT NOT NULL, to_name TEXT NOT NULL, template TEXT NOT NULL, params TEXT NOT NULL, text TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, sent_at TEXT,
  UNIQUE (shoot_id, member_id, kind, offset_days, shoot_date)
);
CREATE INDEX IF NOT EXISTS jobs_due ON jobs (status, send_at);
CREATE INDEX IF NOT EXISTS jobs_msg ON jobs (wa_message_id);
CREATE INDEX IF NOT EXISTS jobs_studio ON jobs (studio_id, send_at);
${COLLS.map((c) => `
CREATE TABLE IF NOT EXISTS ${table(c)} (
  seq BIGSERIAL,
  studio_id TEXT NOT NULL REFERENCES studios(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (studio_id, id)
);
CREATE INDEX IF NOT EXISTS ${table(c)}_seq ON ${table(c)} (studio_id, seq DESC);`).join("")}
CREATE INDEX IF NOT EXISTS d_leads_phone ON d_leads (studio_id, (data->>'phone'));
CREATE INDEX IF NOT EXISTS d_proposals_token ON d_proposals ((data->>'token'));
CREATE INDEX IF NOT EXISTS d_tasks_project ON d_tasks (studio_id, (data->>'projectId'));
CREATE INDEX IF NOT EXISTS d_payments_project ON d_payments (studio_id, (data->>'projectId'));

-- Studio SOP Tools: Function-wise Low-Resolution Photo & Video Conversion & Client Gallery System
CREATE TABLE IF NOT EXISTS lowres_galleries (
  id TEXT PRIMARY KEY,
  studio_id TEXT NOT NULL REFERENCES studios(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  event_id TEXT,
  handover_id TEXT,
  client_name TEXT NOT NULL,
  project_name TEXT NOT NULL,
  event_name TEXT,
  event_date TEXT,
  original_folder_id TEXT,
  original_folder_url TEXT,
  lowres_folder_id TEXT,
  lowres_folder_url TEXT,
  thumbs_folder_id TEXT,
  settings JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'idle',
  total_files INTEGER NOT NULL DEFAULT 0,
  converted_files INTEGER NOT NULL DEFAULT 0,
  failed_files INTEGER NOT NULL DEFAULT 0,
  skipped_files INTEGER NOT NULL DEFAULT 0,
  progress_pct INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  client_token TEXT UNIQUE,
  gallery_enabled INTEGER NOT NULL DEFAULT 1,
  gallery_expiry TEXT,
  password_hash TEXT,
  password_plain TEXT,
  allow_download INTEGER NOT NULL DEFAULT 0,
  allow_selection INTEGER NOT NULL DEFAULT 1,
  client_access_status TEXT NOT NULL DEFAULT 'not_sent',
  sent_to_client_at TEXT,
  first_opened_at TEXT,
  last_opened_at TEXT,
  open_count INTEGER NOT NULL DEFAULT 0,
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lowres_galleries_studio_project ON lowres_galleries (studio_id, project_id);
CREATE INDEX IF NOT EXISTS lowres_galleries_token ON lowres_galleries (client_token) WHERE client_token IS NOT NULL;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS function_id TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS selection_limit INTEGER;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS video_selection_limit INTEGER;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS album_choices JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS editing_tasks JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS selection_status TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS share_albums INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS share_source TEXT NOT NULL DEFAULT 'lowres';
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS share_photos INTEGER NOT NULL DEFAULT 1;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS share_videos INTEGER NOT NULL DEFAULT 1;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS function_name TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS photos_folder_id TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS photos_folder_url TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS photos_original_folder_id TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS photos_original_folder_url TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS photos_lowres_folder_id TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS photos_lowres_folder_url TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS videos_folder_id TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS videos_folder_url TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS videos_original_folder_id TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS videos_original_folder_url TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS videos_lowres_folder_id TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS videos_lowres_folder_url TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'verified';
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS verified_by TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS verified_at TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS backup_confirmed INTEGER NOT NULL DEFAULT 1;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS backup_confirmed_by TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS backup_confirmed_at TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS video_status TEXT NOT NULL DEFAULT 'idle';
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS video_total_files INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS video_converted_files INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS video_failed_files INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS video_skipped_files INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS video_progress_pct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS video_last_error TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS video_settings JSONB;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS gallery_locked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS submitted_at TEXT;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS admin_review_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS selection_attempts_used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lowres_galleries ADD COLUMN IF NOT EXISTS selection_max_attempts INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS lowres_files (
  id TEXT PRIMARY KEY,
  gallery_id TEXT NOT NULL REFERENCES lowres_galleries(id) ON DELETE CASCADE,
  studio_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  original_file_id TEXT NOT NULL,
  original_file_name TEXT NOT NULL,
  original_mime_type TEXT,
  original_size_bytes BIGINT NOT NULL DEFAULT 0,
  source_type TEXT NOT NULL DEFAULT 'image',
  page_number INTEGER NOT NULL DEFAULT 1,
  page_count INTEGER NOT NULL DEFAULT 1,
  converted_file_id TEXT,
  converted_file_name TEXT,
  thumb_file_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  error_message TEXT,
  width INTEGER,
  height INTEGER,
  orig_width INTEGER,
  orig_height INTEGER,
  converted_size_bytes BIGINT NOT NULL DEFAULT 0,
  format TEXT,
  quality INTEGER,
  approved INTEGER NOT NULL DEFAULT 1,
  client_selected INTEGER NOT NULL DEFAULT 0,
  client_favorite INTEGER NOT NULL DEFAULT 0,
  client_comment TEXT,
  converted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (gallery_id, original_file_id, page_number)
);
CREATE INDEX IF NOT EXISTS lowres_files_gallery ON lowres_files (gallery_id, page_number);
CREATE INDEX IF NOT EXISTS lowres_files_project ON lowres_files (studio_id, project_id);
ALTER TABLE lowres_files ADD COLUMN IF NOT EXISTS function_id TEXT;
ALTER TABLE lowres_files ADD COLUMN IF NOT EXISTS function_name TEXT;
ALTER TABLE lowres_files ADD COLUMN IF NOT EXISTS media_type TEXT NOT NULL DEFAULT 'photo';
ALTER TABLE lowres_files ADD COLUMN IF NOT EXISTS video_review_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE lowres_files ADD COLUMN IF NOT EXISTS video_comments_json JSONB;
ALTER TABLE lowres_files ADD COLUMN IF NOT EXISTS shared_by TEXT;
ALTER TABLE lowres_files ADD COLUMN IF NOT EXISTS shared_at TEXT;

`;

type Arg = string | number | boolean | null | undefined;
let _pool: pg.Pool | null = null;
let _ready: Promise<void> | null = null;
const als = new AsyncLocalStorage<pg.PoolClient>();

const schemaName = () => config.databaseSchema || "public";
const quoted = (s: string) => `"${s.replace(/"/g, '""')}"`;

function pool(): pg.Pool {
  if (_pool) return _pool;
  if (!config.databaseUrl) throw new Error("DATABASE_URL is not set. Example: postgres://postgres:postgres@localhost:5432/studio_crm (see .env.example)");
  const ssl = config.databaseSsl === "off" || config.databaseSsl === "false" ? false
    : config.databaseSsl === "no-verify" ? { rejectUnauthorized: false }
    : config.databaseSsl === "require" || config.databaseSsl === "true" ? { rejectUnauthorized: true }
    : undefined;
  _pool = new pg.Pool({ connectionString: config.databaseUrl, max: config.poolMax, ssl, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000, options: config.databaseSchema ? `-c search_path=${config.databaseSchema}` : undefined });
  _pool.on("error", (e) => console.error("[db] idle client error", e.message));
  return _pool;
}

export function initDb(): Promise<void> {
  if (!_ready) {
    _ready = (async () => {
      const p = pool();
      if (config.databaseSchema) await p.query(`CREATE SCHEMA IF NOT EXISTS ${quoted(config.databaseSchema)}`);
      const c = await p.connect();
      try {
        await c.query(`SET search_path TO ${quoted(schemaName())}`);
        await c.query("SELECT pg_advisory_lock(727001)");
        try { await c.query(SCHEMA); } finally { await c.query("SELECT pg_advisory_unlock(727001)"); }
      } finally { c.release(); }
    })().catch((e) => { _ready = null; throw e; });
  }
  return _ready;
}

export async function closeDb(drop = false) {
  if (!_pool) return;
  if (drop && config.databaseSchema) await _pool.query(`DROP SCHEMA IF EXISTS ${quoted(config.databaseSchema)} CASCADE`).catch(() => {});
  await _pool.end();
  _pool = null; _ready = null;
}

const toPg = (sql: string) => { let i = 0; return sql.replace(/\?/g, () => `$${++i}`); };
const norm = (a: Arg[]) => a.map((x) => (x === undefined ? null : x));

async function query<T extends pg.QueryResultRow>(sql: string, args: Arg[]) {
  await initDb();
  const text = toPg(sql), values = norm(args);
  const c = als.getStore();
  return c ? c.query<T>(text, values) : pool().query<T>(text, values);
}

export const row = async <T>(sql: string, ...args: Arg[]) => (await query(sql, args)).rows[0] as T | undefined;
export const rows = async <T>(sql: string, ...args: Arg[]) => (await query(sql, args)).rows as T[];
export const run = async (sql: string, ...args: Arg[]) => ({ changes: (await query(sql, args)).rowCount ?? 0 });

export async function tx<T>(fn: () => Promise<T>, lock?: string): Promise<T> {
  const outer = als.getStore();
  if (outer) {
    if (lock) await outer.query("SELECT pg_advisory_xact_lock(hashtext($1))", [lock]);
    return fn();
  }
  await initDb();
  const c = await pool().connect();
  try {
    await c.query("BEGIN");
    if (lock) await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [lock]);
    const r = await als.run(c, fn);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { c.release(); }
}

export const withStudio = <T>(studioId: string, fn: () => Promise<T>) => tx(fn, `studio:${studioId}`);

export const lockStudio = (studioId: string) => tx(async () => {}, `studio:${studioId}`);

export const detached = <T>(fn: () => Promise<T>): Promise<T> => als.exit(fn);

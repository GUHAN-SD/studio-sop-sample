// WhatsApp reminder backend — business logic.
// Flow: the app saves a shoot + its team (syncShoots) → one job per enabled reminder day is queued →
// the worker (tick) sends due jobs → the Meta webhook updates delivery status.
import crypto from "node:crypto";
import { db, tx } from "./db";
import { TEMPLATES, paramsFor, render, templateFor, type TemplateKey } from "./templates";
import { normalizePhone, sendTemplate } from "./sender";

export const DEFAULT_STUDIO = "studio_default";
export const OFFSETS = [5, 4, 3, 2, 1, 0] as const;
const MAX_TRIES = 3;
const RETRY_MINUTES = 5;
const LATE_LIMIT_MS = 6 * 3600_000; // a reminder found more than 6 h after its time (server was down) is skipped, never sent late

// ---------- settings ----------

export interface WaSettings {
  mode: "mock" | "live";
  phoneNumberId: string;
  wabaId: string;
  token: string;
  apiVersion: string;
  language: string;
  verifyToken: string;
  appSecret: string;
  studioName: string;
  /** true = keep queuing but do not send automatically (plan without automation, or owner paused). */
  paused: boolean;
  templates: Record<TemplateKey, string>;
}

const defaultSettings = (): WaSettings => ({
  mode: "mock",
  phoneNumberId: "",
  wabaId: "",
  token: "",
  apiVersion: "v21.0",
  language: "en",
  verifyToken: crypto.randomBytes(12).toString("hex"),
  appSecret: "",
  studioName: "Our studio",
  paused: false,
  templates: { assigned: TEMPLATES.assigned.defaultName, days: TEMPLATES.days.defaultName, tomorrow: TEMPLATES.tomorrow.defaultName, today: TEMPLATES.today.defaultName },
});

export function getSettings(studioId: string): WaSettings {
  const row = db().prepare("SELECT data FROM wa_settings WHERE studio_id = ?").get(studioId) as { data: string } | undefined;
  if (!row) {
    const s = defaultSettings();
    db().prepare("INSERT INTO wa_settings (studio_id, data, updated_at) VALUES (?, ?, ?)").run(studioId, JSON.stringify(s), new Date().toISOString());
    return s;
  }
  const saved = JSON.parse(row.data) as Partial<WaSettings>;
  const d = defaultSettings();
  return { ...d, ...saved, templates: { ...d.templates, ...(saved.templates ?? {}) } };
}

/** Settings as shown to the browser: secrets masked. */
export const publicSettings = (s: WaSettings) => ({
  ...s,
  token: s.token ? `••••${s.token.slice(-4)}` : "",
  appSecret: s.appSecret ? "••••" : "",
  connected: s.mode === "live" && !!s.phoneNumberId && !!s.token,
});

export function saveSettings(studioId: string, patch: Partial<WaSettings>) {
  const cur = getSettings(studioId);
  const next: WaSettings = { ...cur, ...patch, templates: { ...cur.templates, ...(patch.templates ?? {}) } };
  // masked values coming back from the form mean "unchanged"
  if (patch.token === undefined || patch.token.startsWith("••••")) next.token = cur.token;
  if (patch.appSecret === undefined || patch.appSecret.startsWith("••••")) next.appSecret = cur.appSecret;
  if (next.mode !== "live" && next.mode !== "mock") next.mode = "mock";
  db().prepare("INSERT INTO wa_settings (studio_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(studio_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
    .run(studioId, JSON.stringify(next), new Date().toISOString());
  rebuildStudio(studioId); // studio name / template names feed the queued messages
  return next;
}

// ---------- rules (Reminders screen) ----------

export interface Rule { offset: number; enabled: boolean; time: string }
const DEFAULT_RULES: Rule[] = [
  { offset: 5, enabled: false, time: "10:00" },
  { offset: 4, enabled: false, time: "10:00" },
  { offset: 3, enabled: true, time: "10:00" },
  { offset: 2, enabled: true, time: "10:00" },
  { offset: 1, enabled: true, time: "19:00" },
  { offset: 0, enabled: true, time: "05:30" },
];

export function getRules(studioId: string): Rule[] {
  const rows = db().prepare("SELECT offset_days, enabled, send_time FROM reminder_rules WHERE studio_id = ?").all(studioId) as { offset_days: number; enabled: number; send_time: string }[];
  return DEFAULT_RULES.map((d) => {
    const r = rows.find((x) => x.offset_days === d.offset);
    return r ? { offset: d.offset, enabled: !!r.enabled, time: r.send_time } : d;
  });
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export function saveRules(studioId: string, rules: Rule[]) {
  for (const r of rules) {
    if (!OFFSETS.includes(r.offset as (typeof OFFSETS)[number])) throw new Error(`Unknown reminder day ${r.offset}`);
    if (!TIME_RE.test(r.time)) throw new Error(`Invalid time "${r.time}" (use HH:MM)`);
  }
  const st = db().prepare("INSERT INTO reminder_rules (studio_id, offset_days, enabled, send_time) VALUES (?, ?, ?, ?) ON CONFLICT(studio_id, offset_days) DO UPDATE SET enabled = excluded.enabled, send_time = excluded.send_time");
  tx(() => { for (const r of rules) st.run(studioId, r.offset, r.enabled ? 1 : 0, r.time); });
  rebuildStudio(studioId);
  return getRules(studioId);
}

// ---------- time (IST) ----------

/** Shoot date minus `offset` days at HH:MM India time, as a UTC Date. */
export function sendAtFor(date: string, offset: number, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, d - offset, hh, mm) - 330 * 60_000);
}
const istToday = (now: Date) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);

// ---------- shoots + team (called when the owner saves the team) ----------

export interface ShootInput {
  id: string;
  projectId?: string;
  client: string;
  shootType: string;
  date: string;
  startTime?: string;
  place?: string;
  mapUrl?: string;
  cancelled?: boolean;
  team: { memberId: string; name: string; phone: string; role?: string }[];
}

interface ShootRow { id: string; studio_id: string; client_name: string; shoot_type: string; date: string; start_time: string | null; place: string | null; map_url: string | null; cancelled: number }
interface AssignRow { shoot_id: string; member_id: string; name: string; phone: string; role: string | null }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Upsert shoots and their team, then (re)build the reminder jobs.
 * notify = send the "you are assigned" message to newly added members (true for an owner action, false for a bulk sync).
 * full = the list is every shoot of the studio; shoots missing from it are cancelled.
 */
export function syncShoots(studioId: string, shoots: ShootInput[], opts: { notify?: boolean; full?: boolean; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const d = db();
  const result = { shoots: 0, newlyAssigned: 0, cancelledJobs: 0 };
  for (const s of shoots) {
    if (!s.id || !DATE_RE.test(s.date)) throw new Error(`Shoot ${s.id || "?"} has no valid date`);
    if (s.startTime && !TIME_RE.test(s.startTime)) throw new Error(`Shoot ${s.id} has an invalid start time`);
  }
  tx(() => {
    for (const s of shoots) {
      const prev = d.prepare("SELECT * FROM shoots WHERE id = ?").get(s.id) as ShootRow | undefined;
      d.prepare(`INSERT INTO shoots (id, studio_id, project_id, client_name, shoot_type, date, start_time, place, map_url, cancelled, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(id) DO UPDATE SET project_id=excluded.project_id, client_name=excluded.client_name, shoot_type=excluded.shoot_type, date=excluded.date,
                 start_time=excluded.start_time, place=excluded.place, map_url=excluded.map_url, cancelled=excluded.cancelled, updated_at=excluded.updated_at`)
        .run(s.id, studioId, s.projectId ?? null, s.client, s.shootType, s.date, s.startTime ?? null, s.place ?? null, s.mapUrl ?? null, s.cancelled ? 1 : 0, now.toISOString());

      const before = d.prepare("SELECT member_id FROM assignments WHERE shoot_id = ?").all(s.id) as { member_id: string }[];
      const beforeIds = new Set(before.map((b) => b.member_id));
      const team = s.team.filter((t) => t.memberId && t.phone);
      const afterIds = new Set(team.map((t) => t.memberId));

      // removed members: drop assignment, cancel their pending messages
      for (const b of beforeIds) if (!afterIds.has(b)) {
        d.prepare("DELETE FROM assignments WHERE shoot_id = ? AND member_id = ?").run(s.id, b);
        result.cancelledJobs += Number(d.prepare("UPDATE jobs SET status='cancelled', last_error='Removed from shoot', updated_at=? WHERE shoot_id=? AND member_id=? AND status IN ('queued','skipped')").run(now.toISOString(), s.id, b).changes);
      }
      for (const t of team) {
        d.prepare("INSERT INTO assignments (shoot_id, member_id, name, phone, role) VALUES (?, ?, ?, ?, ?) ON CONFLICT(shoot_id, member_id) DO UPDATE SET name=excluded.name, phone=excluded.phone, role=excluded.role")
          .run(s.id, t.memberId, t.name, normalizePhone(t.phone), t.role ?? null);
      }
      // date changed: messages for the old date are void
      if (prev && prev.date !== s.date) {
        result.cancelledJobs += Number(d.prepare("UPDATE jobs SET status='cancelled', last_error='Shoot date changed', updated_at=? WHERE shoot_id=? AND shoot_date<>? AND status IN ('queued','skipped')").run(now.toISOString(), s.id, s.date).changes);
      }
      if (s.cancelled) {
        result.cancelledJobs += Number(d.prepare("UPDATE jobs SET status='cancelled', last_error='Shoot cancelled', updated_at=? WHERE shoot_id=? AND status IN ('queued','skipped')").run(now.toISOString(), s.id).changes);
      } else if (opts.notify && s.date >= istToday(now)) {
        const isNew = (id: string) => !beforeIds.has(id) || (prev && prev.date !== s.date);
        for (const t of team) if (isNew(t.memberId)) { queueAssigned(studioId, s.id, t.memberId, now); result.newlyAssigned++; }
      }
      result.shoots++;
    }
    if (opts.full) {
      const ids = new Set(shoots.map((s) => s.id));
      const all = d.prepare("SELECT id FROM shoots WHERE studio_id = ? AND cancelled = 0").all(studioId) as { id: string }[];
      for (const r of all) if (!ids.has(r.id)) {
        d.prepare("UPDATE shoots SET cancelled = 1, updated_at = ? WHERE id = ?").run(now.toISOString(), r.id);
        result.cancelledJobs += Number(d.prepare("UPDATE jobs SET status='cancelled', last_error='Shoot removed', updated_at=? WHERE shoot_id=? AND status IN ('queued','skipped')").run(now.toISOString(), r.id).changes);
      }
    }
  });
  for (const s of shoots) rebuildShoot(s.id, now);
  return result;
}

function shootContext(shootId: string) {
  const d = db();
  const shoot = d.prepare("SELECT * FROM shoots WHERE id = ?").get(shootId) as ShootRow | undefined;
  const team = d.prepare("SELECT * FROM assignments WHERE shoot_id = ?").all(shootId) as unknown as AssignRow[];
  return { shoot, team };
}

function buildMessage(studioId: string, shoot: ShootRow, a: AssignRow, kind: string, offset: number) {
  const settings = getSettings(studioId);
  const key = templateFor(kind, offset);
  const params = paramsFor(key, {
    memberName: a.name, shootType: shoot.shoot_type, client: shoot.client_name, date: shoot.date,
    time: shoot.start_time, place: shoot.place, mapUrl: shoot.map_url, studioName: settings.studioName, offset,
  });
  return { template: settings.templates[key] || TEMPLATES[key].defaultName, params, text: render(TEMPLATES[key].body, params) };
}

function queueAssigned(studioId: string, shootId: string, memberId: string, now: Date) {
  const { shoot, team } = shootContext(shootId);
  const a = team.find((t) => t.member_id === memberId);
  if (!shoot || !a) return;
  const m = buildMessage(studioId, shoot, a, "assigned", -1);
  db().prepare(`INSERT INTO jobs (id, studio_id, shoot_id, member_id, kind, offset_days, shoot_date, send_at, status, to_phone, to_name, template, params, text, created_at, updated_at)
                VALUES (?, ?, ?, ?, 'assigned', -1, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(shoot_id, member_id, kind, offset_days, shoot_date) DO NOTHING`)
    .run(crypto.randomUUID(), studioId, shootId, memberId, shoot.date, now.toISOString(), a.phone, a.name, m.template, JSON.stringify(m.params), m.text, now.toISOString(), now.toISOString());
}

/** Make the job list for one shoot match its team and the studio's rules. Sent messages are never touched. */
export function rebuildShoot(shootId: string, now = new Date()) {
  const d = db();
  const { shoot, team } = shootContext(shootId);
  if (!shoot || shoot.cancelled) return;
  if (shoot.date < istToday(now)) return; // past shoots get no reminders
  const rules = getRules(shoot.studio_id);
  const stamp = now.toISOString();
  tx(() => {
    for (const a of team) for (const r of rules) {
      const existing = d.prepare("SELECT id, status FROM jobs WHERE shoot_id=? AND member_id=? AND kind='reminder' AND offset_days=? AND shoot_date=?")
        .get(shootId, a.member_id, r.offset, shoot.date) as { id: string; status: string } | undefined;
      if (!r.enabled) {
        if (existing && ["queued", "skipped"].includes(existing.status)) d.prepare("UPDATE jobs SET status='cancelled', last_error='Reminder day switched off', updated_at=? WHERE id=?").run(stamp, existing.id);
        continue;
      }
      const at = sendAtFor(shoot.date, r.offset, r.time);
      const status = at.getTime() <= now.getTime() ? "skipped" : "queued";
      const m = buildMessage(shoot.studio_id, shoot, a, "reminder", r.offset);
      if (!existing) {
        d.prepare(`INSERT INTO jobs (id, studio_id, shoot_id, member_id, kind, offset_days, shoot_date, send_at, status, last_error, to_phone, to_name, template, params, text, created_at, updated_at)
                   VALUES (?, ?, ?, ?, 'reminder', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(crypto.randomUUID(), shoot.studio_id, shootId, a.member_id, r.offset, shoot.date, at.toISOString(), status, status === "skipped" ? "Assigned after this reminder's time" : null,
            a.phone, a.name, m.template, JSON.stringify(m.params), m.text, stamp, stamp);
      } else if (["queued", "skipped", "cancelled"].includes(existing.status)) {
        d.prepare("UPDATE jobs SET send_at=?, status=?, last_error=?, tries=0, to_phone=?, to_name=?, template=?, params=?, text=?, updated_at=? WHERE id=?")
          .run(at.toISOString(), status, status === "skipped" ? "Assigned after this reminder's time" : null, a.phone, a.name, m.template, JSON.stringify(m.params), m.text, stamp, existing.id);
      }
    }
  });
}

export function rebuildStudio(studioId: string, now = new Date()) {
  const rows = db().prepare("SELECT id FROM shoots WHERE studio_id = ? AND cancelled = 0 AND date >= ?").all(studioId, istToday(now)) as { id: string }[];
  for (const r of rows) rebuildShoot(r.id, now);
}

// ---------- jobs list + manual actions ----------

export interface JobRow {
  id: string; studio_id: string; shoot_id: string; member_id: string; kind: string; offset_days: number; shoot_date: string; send_at: string;
  status: string; tries: number; last_error: string | null; wa_message_id: string | null; to_phone: string; to_name: string; template: string;
  params: string; text: string; created_at: string; updated_at: string; sent_at: string | null;
}

export function listJobs(studioId: string, filter: { status?: string; shootId?: string; limit?: number } = {}) {
  const where = ["j.studio_id = ?"];
  const args: (string | number)[] = [studioId];
  if (filter.status === "upcoming") where.push("j.status = 'queued'");
  else if (filter.status === "sent") where.push("j.status IN ('sent','delivered','read')");
  else if (filter.status) { where.push("j.status = ?"); args.push(filter.status); }
  if (filter.shootId) { where.push("j.shoot_id = ?"); args.push(filter.shootId); }
  const order = filter.status === "upcoming" ? "j.send_at ASC" : "j.send_at DESC";
  const rows = db().prepare(`SELECT j.*, s.client_name, s.shoot_type, s.project_id FROM jobs j JOIN shoots s ON s.id = j.shoot_id WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ?`)
    .all(...args, filter.limit ?? 300) as unknown as (JobRow & { client_name: string; shoot_type: string; project_id: string | null })[];
  return rows.map((r) => ({ ...r, params: JSON.parse(r.params) as string[] }));
}

export function counts(studioId: string) {
  const rows = db().prepare("SELECT status, COUNT(*) n FROM jobs WHERE studio_id = ? GROUP BY status").all(studioId) as { status: string; n: number }[];
  return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Record<string, number>;
}

export function jobAction(studioId: string, id: string, action: "retry" | "manual_sent" | "cancel", now = new Date()) {
  const d = db();
  const job = d.prepare("SELECT * FROM jobs WHERE id = ? AND studio_id = ?").get(id, studioId) as JobRow | undefined;
  if (!job) throw new Error("Message not found");
  const stamp = now.toISOString();
  if (action === "retry") {
    if (!["failed", "skipped", "cancelled"].includes(job.status)) throw new Error("Only failed, skipped or cancelled messages can be retried");
    d.prepare("UPDATE jobs SET status='queued', tries=0, last_error=NULL, send_at=?, updated_at=? WHERE id=?").run(stamp, stamp, id);
  } else if (action === "manual_sent") {
    d.prepare("UPDATE jobs SET status='sent', last_error='Sent manually from the owner phone', sent_at=?, updated_at=? WHERE id=?").run(stamp, stamp, id);
  } else {
    if (job.status !== "queued") throw new Error("Only waiting messages can be cancelled");
    d.prepare("UPDATE jobs SET status='cancelled', last_error='Cancelled by owner', updated_at=? WHERE id=?").run(stamp, id);
  }
  return d.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
}

// ---------- worker ----------

/** Send every job whose time has come. Safe to run from several places: each job is claimed atomically. */
export async function tick(now = new Date()) {
  const d = db();
  const due = d.prepare("SELECT id FROM jobs WHERE status = 'queued' AND send_at <= ? ORDER BY send_at LIMIT 50").all(now.toISOString()) as { id: string }[];
  const out = { picked: 0, sent: 0, failed: 0, retried: 0, cancelled: 0, skipped: 0, paused: 0 };
  const pausedCache = new Map<string, boolean>();
  const isPaused = (studio: string) => { if (!pausedCache.has(studio)) pausedCache.set(studio, getSettings(studio).paused); return pausedCache.get(studio)!; };
  for (const { id } of due) {
    const owner = d.prepare("SELECT studio_id FROM jobs WHERE id = ?").get(id) as { studio_id: string } | undefined;
    if (owner && isPaused(owner.studio_id)) { out.paused++; continue; }
    const claim = d.prepare("UPDATE jobs SET status='sending', updated_at=? WHERE id=? AND status='queued'").run(now.toISOString(), id);
    if (Number(claim.changes) !== 1) continue; // another worker took it
    out.picked++;
    const job = d.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as unknown as JobRow;
    const finish = (status: string, err: string | null) => d.prepare("UPDATE jobs SET status=?, last_error=?, updated_at=? WHERE id=?").run(status, err, now.toISOString(), id);

    // re-check right before sending
    const { shoot, team } = shootContext(job.shoot_id);
    const member = team.find((t) => t.member_id === job.member_id);
    if (job.kind !== "test") {
      if (!shoot || shoot.cancelled) { finish("cancelled", "Shoot cancelled"); out.cancelled++; continue; }
      if (shoot.date !== job.shoot_date) { finish("cancelled", "Shoot date changed"); out.cancelled++; continue; }
      if (!member) { finish("cancelled", "No longer on this shoot"); out.cancelled++; continue; }
      if (job.kind === "reminder") {
        const rule = getRules(shoot.studio_id).find((r) => r.offset === job.offset_days);
        if (!rule?.enabled) { finish("cancelled", "Reminder day switched off"); out.cancelled++; continue; }
        if (now.getTime() - Date.parse(job.send_at) > LATE_LIMIT_MS && job.tries === 0) { finish("skipped", "Missed its time (server was off)"); out.skipped++; continue; }
      }
    }
    const settings = getSettings(job.studio_id);
    // build the message from the latest shoot, member and studio details, so last-minute edits are included
    let msg = { template: job.template, params: JSON.parse(job.params) as string[], text: job.text };
    if (shoot && member && job.kind !== "test") {
      msg = buildMessage(job.studio_id, shoot, member, job.kind, job.offset_days);
      d.prepare("UPDATE jobs SET template=?, params=?, text=?, to_phone=?, to_name=? WHERE id=?").run(msg.template, JSON.stringify(msg.params), msg.text, member.phone, member.name, id);
    }
    const res = await sendTemplate(settings, member?.phone ?? job.to_phone, msg.template, msg.params);
    if (res.ok) {
      d.prepare("UPDATE jobs SET status='sent', wa_message_id=?, sent_at=?, last_error=?, tries=tries+1, updated_at=? WHERE id=?")
        .run(res.id ?? null, now.toISOString(), settings.mode === "mock" ? "Mock mode — not sent to WhatsApp" : null, now.toISOString(), id);
      out.sent++;
    } else if (res.retryable && job.tries + 1 < MAX_TRIES) {
      d.prepare("UPDATE jobs SET status='queued', tries=tries+1, last_error=?, send_at=?, updated_at=? WHERE id=?")
        .run(res.error ?? "Send failed", new Date(now.getTime() + RETRY_MINUTES * 60_000).toISOString(), now.toISOString(), id);
      out.retried++;
    } else {
      d.prepare("UPDATE jobs SET status='failed', tries=tries+1, last_error=?, updated_at=? WHERE id=?").run(res.error ?? "Send failed", now.toISOString(), id);
      out.failed++;
    }
  }
  return out;
}

// ---------- test message + webhook ----------

export async function sendTest(studioId: string, to: string) {
  const s = getSettings(studioId);
  const params = paramsFor("assigned", { memberName: "Test", shootType: "Wedding", client: "Test client", date: istToday(new Date()), time: "06:00", place: "Studio", studioName: s.studioName, offset: -1 });
  return { ...(await sendTemplate(s, to, s.templates.assigned, params)), mode: s.mode, text: render(TEMPLATES.assigned.body, params) };
}

const RANK: Record<string, number> = { sending: 0, sent: 1, delivered: 2, read: 3 };
export function applyStatusUpdates(statuses: { id: string; status: string; errors?: { title?: string; message?: string }[] }[]) {
  const d = db();
  let updated = 0;
  for (const st of statuses) {
    const job = d.prepare("SELECT id, status FROM jobs WHERE wa_message_id = ?").get(st.id) as { id: string; status: string } | undefined;
    if (!job) continue;
    if (st.status === "failed") {
      d.prepare("UPDATE jobs SET status='failed', last_error=?, updated_at=? WHERE id=?").run(st.errors?.[0]?.message || st.errors?.[0]?.title || "WhatsApp could not deliver", new Date().toISOString(), job.id);
      updated++;
    } else if ((RANK[st.status] ?? -1) > (RANK[job.status] ?? -1)) {
      d.prepare("UPDATE jobs SET status=?, updated_at=? WHERE id=?").run(st.status, new Date().toISOString(), job.id);
      updated++;
    }
  }
  return updated;
}

export function verifySignature(studioId: string, raw: string, header: string | null) {
  const secret = getSettings(studioId).appSecret;
  if (!secret) return true; // not configured — accept (set the App Secret in production)
  if (!header?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const got = header.slice(7);
  return got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

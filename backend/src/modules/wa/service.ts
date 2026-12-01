// WhatsApp reminder backend — business logic.
// Flow: the app saves a shoot + its team (syncShoots) → one job per enabled reminder day is queued →
// the worker (tick) sends due jobs → the Meta webhook updates delivery status.
import crypto from "node:crypto";
import { row as qrow, rows as qrows, run as qrun, tx } from "../../db/connection.js";
import { now as clockNow } from "../../lib/clock.js";
import { autoSendAllowed, getStudio } from "../../db/repo.js";
import { renderMsg } from "../../domain/messages.js";
import { TEMPLATES, dateText, paramsFor, render, templateFor, timeText, type TemplateKey } from "./templates.js";
import { normalizePhone, sendTemplate } from "./sender.js";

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

export async function getSettings(studioId: string): Promise<WaSettings> {
  const saved0 = (await qrow<{ data: Partial<WaSettings> }>("SELECT data FROM wa_settings WHERE studio_id = ?", studioId));
  if (!saved0) {
    const s = defaultSettings();
    (await qrun("INSERT INTO wa_settings (studio_id, data, updated_at) VALUES (?, ?, ?)", studioId, JSON.stringify(s), clockNow().toISOString()));
    return s;
  }
  const saved = saved0.data;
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

export async function saveSettings(studioId: string, patch: Partial<WaSettings>) {
  const cur = await getSettings(studioId);
  const next: WaSettings = { ...cur, ...patch, templates: { ...cur.templates, ...(patch.templates ?? {}) } };
  // masked values coming back from the form mean "unchanged"
  if (patch.token === undefined || patch.token.startsWith("••••")) next.token = cur.token;
  if (patch.appSecret === undefined || patch.appSecret.startsWith("••••")) next.appSecret = cur.appSecret;
  if (next.mode !== "live" && next.mode !== "mock") next.mode = "mock";
  (await qrun("INSERT INTO wa_settings (studio_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(studio_id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at", studioId, JSON.stringify(next), clockNow().toISOString()));
  await rebuildStudio(studioId); // studio name / template names feed the queued messages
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

export async function getRules(studioId: string): Promise<Rule[]> {
  const rows = (await qrows("SELECT offset_days, enabled, send_time FROM reminder_rules WHERE studio_id = ?", studioId)) as { offset_days: number; enabled: number; send_time: string }[];
  return DEFAULT_RULES.map((d) => {
    const r = rows.find((x) => x.offset_days === d.offset);
    return r ? { offset: d.offset, enabled: !!r.enabled, time: r.send_time } : d;
  });
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export async function saveRules(studioId: string, rules: Rule[]) {
  for (const r of rules) {
    if (!OFFSETS.includes(r.offset as (typeof OFFSETS)[number])) throw new Error(`Unknown reminder day ${r.offset}`);
    if (!TIME_RE.test(r.time)) throw new Error(`Invalid time "${r.time}" (use HH:MM)`);
  }
  await tx(async () => {
    for (const r of rules) await qrun("INSERT INTO reminder_rules (studio_id, offset_days, enabled, send_time) VALUES (?, ?, ?, ?) ON CONFLICT (studio_id, offset_days) DO UPDATE SET enabled = EXCLUDED.enabled, send_time = EXCLUDED.send_time", studioId, r.offset, r.enabled ? 1 : 0, r.time);
  });
  await rebuildStudio(studioId);
  return await getRules(studioId);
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
export async function syncShoots(studioId: string, shoots: ShootInput[], opts: { notify?: boolean; full?: boolean; now?: Date } = {}) {
  const now = opts.now ?? clockNow();
  const result = { shoots: 0, newlyAssigned: 0, cancelledJobs: 0 };
  for (const s of shoots) {
    if (!s.id || !DATE_RE.test(s.date)) throw new Error(`Shoot ${s.id || "?"} has no valid date`);
    if (s.startTime && !TIME_RE.test(s.startTime)) throw new Error(`Shoot ${s.id} has an invalid start time`);
  }
  await tx(async () => {
    for (const s of shoots) {
      const prev = (await qrow("SELECT * FROM shoots WHERE id = ?", s.id)) as ShootRow | undefined;
      (await qrun(`INSERT INTO shoots (id, studio_id, project_id, client_name, shoot_type, date, start_time, place, map_url, cancelled, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(id) DO UPDATE SET project_id=EXCLUDED.project_id, client_name=EXCLUDED.client_name, shoot_type=EXCLUDED.shoot_type, date=EXCLUDED.date,
                 start_time=EXCLUDED.start_time, place=EXCLUDED.place, map_url=EXCLUDED.map_url, cancelled=EXCLUDED.cancelled, updated_at=EXCLUDED.updated_at`, s.id, studioId, s.projectId ?? null, s.client, s.shootType, s.date, s.startTime ?? null, s.place ?? null, s.mapUrl ?? null, s.cancelled ? 1 : 0, now.toISOString()));

      const before = (await qrows("SELECT member_id FROM assignments WHERE shoot_id = ?", s.id)) as { member_id: string }[];
      const beforeIds = new Set(before.map((b) => b.member_id));
      const team = s.team.filter((t) => t.memberId && t.phone);
      const afterIds = new Set(team.map((t) => t.memberId));

      // removed members: drop assignment, cancel their pending messages
      for (const b of beforeIds) if (!afterIds.has(b)) {
        (await qrun("DELETE FROM assignments WHERE shoot_id = ? AND member_id = ?", s.id, b));
        result.cancelledJobs += Number((await qrun("UPDATE jobs SET status='cancelled', last_error='Removed from shoot', updated_at=? WHERE shoot_id=? AND member_id=? AND status IN ('queued','skipped')", now.toISOString(), s.id, b)).changes);
      }
      for (const t of team) {
        (await qrun("INSERT INTO assignments (shoot_id, member_id, name, phone, role) VALUES (?, ?, ?, ?, ?) ON CONFLICT(shoot_id, member_id) DO UPDATE SET name=EXCLUDED.name, phone=EXCLUDED.phone, role=EXCLUDED.role", s.id, t.memberId, t.name, normalizePhone(t.phone), t.role ?? null));
      }
      // date changed: messages for the old date are void
      if (prev && prev.date !== s.date) {
        result.cancelledJobs += Number((await qrun("UPDATE jobs SET status='cancelled', last_error='Shoot date changed', updated_at=? WHERE shoot_id=? AND shoot_date<>? AND status IN ('queued','skipped')", now.toISOString(), s.id, s.date)).changes);
      }
      if (s.cancelled) {
        result.cancelledJobs += Number((await qrun("UPDATE jobs SET status='cancelled', last_error='Shoot cancelled', updated_at=? WHERE shoot_id=? AND status IN ('queued','skipped')", now.toISOString(), s.id)).changes);
      } else if (opts.notify && s.date >= istToday(now)) {
        const isNew = (id: string) => !beforeIds.has(id) || (prev && prev.date !== s.date);
        for (const t of team) if (isNew(t.memberId)) { await queueAssigned(studioId, s.id, t.memberId, now); result.newlyAssigned++; }
      }
      result.shoots++;
    }
    if (opts.full) {
      const ids = new Set(shoots.map((s) => s.id));
      const all = (await qrows("SELECT id FROM shoots WHERE studio_id = ? AND cancelled = 0", studioId)) as { id: string }[];
      for (const r of all) if (!ids.has(r.id)) {
        (await qrun("UPDATE shoots SET cancelled = 1, updated_at = ? WHERE id = ?", now.toISOString(), r.id));
        result.cancelledJobs += Number((await qrun("UPDATE jobs SET status='cancelled', last_error='Shoot removed', updated_at=? WHERE shoot_id=? AND status IN ('queued','skipped')", now.toISOString(), r.id)).changes);
      }
    }
  });
  for (const s of shoots) await rebuildShoot(s.id, now);
  return result;
}

async function shootContext(shootId: string) {
  const shoot = (await qrow("SELECT * FROM shoots WHERE id = ?", shootId)) as ShootRow | undefined;
  const team = (await qrows("SELECT * FROM assignments WHERE shoot_id = ?", shootId)) as unknown as AssignRow[];
  return { shoot, team };
}

async function buildMessage(studioId: string, shoot: ShootRow, a: AssignRow, kind: string, offset: number) {
  const settings = await getSettings(studioId);
  const key = templateFor(kind, offset);
  const params = paramsFor(key, {
    memberName: a.name, shootType: shoot.shoot_type, client: shoot.client_name, date: shoot.date,
    time: shoot.start_time, place: shoot.place, mapUrl: shoot.map_url, studioName: settings.studioName, offset,
  });
  let text = render(TEMPLATES[key].body, params);
  // Ch 15: the T-5 and T-2 texts the studio edited in Settings (Tamil + English) are used for the preview and the manual "Send on WhatsApp" fallback.
  // The automatic send still uses the Meta-approved template above — its wording must be approved in WhatsApp Manager.
  if (kind === "reminder" && (offset === 5 || offset === 2)) {
    const studio = await getStudio(studioId);
    if (studio) {
      const dn = new Date(`${shoot.date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" });
      text = renderMsg(studio.business, offset === 5 ? "crew_t5" : "crew_t2", "both", { name: a.name, date: dateText(shoot.date), day: dn, client: shoot.client_name, event: shoot.shoot_type, venue: shoot.place ?? "to be shared", call_time: timeText(shoot.start_time), studio: settings.studioName });
    }
  }
  return { template: settings.templates[key] || TEMPLATES[key].defaultName, params, text };
}

async function queueAssigned(studioId: string, shootId: string, memberId: string, now: Date) {
  const { shoot, team } = await shootContext(shootId);
  const a = team.find((t) => t.member_id === memberId);
  if (!shoot || !a) return;
  const m = await buildMessage(studioId, shoot, a, "assigned", -1);
  (await qrun(`INSERT INTO jobs (id, studio_id, shoot_id, member_id, kind, offset_days, shoot_date, send_at, status, to_phone, to_name, template, params, text, created_at, updated_at)
                VALUES (?, ?, ?, ?, 'assigned', -1, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(shoot_id, member_id, kind, offset_days, shoot_date) DO NOTHING`, crypto.randomUUID(), studioId, shootId, memberId, shoot.date, now.toISOString(), a.phone, a.name, m.template, JSON.stringify(m.params), m.text, now.toISOString(), now.toISOString()));
}

/** Make the job list for one shoot match its team and the studio's rules. Sent messages are never touched. */
export async function rebuildShoot(shootId: string, now = clockNow()) {
  const { shoot, team } = await shootContext(shootId);
  if (!shoot || shoot.cancelled) return;
  if (shoot.date < istToday(now)) return; // past shoots get no reminders
  const rules = await getRules(shoot.studio_id);
  const stamp = now.toISOString();
  await tx(async () => {
    for (const a of team) for (const r of rules) {
      const existing = (await qrow("SELECT id, status FROM jobs WHERE shoot_id=? AND member_id=? AND kind='reminder' AND offset_days=? AND shoot_date=?", shootId, a.member_id, r.offset, shoot.date)) as { id: string; status: string } | undefined;
      if (!r.enabled) {
        if (existing && ["queued", "skipped"].includes(existing.status)) (await qrun("UPDATE jobs SET status='cancelled', last_error='Reminder day switched off', updated_at=? WHERE id=?", stamp, existing.id));
        continue;
      }
      const at = sendAtFor(shoot.date, r.offset, r.time);
      const status = at.getTime() <= now.getTime() ? "skipped" : "queued";
      const m = await buildMessage(shoot.studio_id, shoot, a, "reminder", r.offset);
      if (!existing) {
        (await qrun(`INSERT INTO jobs (id, studio_id, shoot_id, member_id, kind, offset_days, shoot_date, send_at, status, last_error, to_phone, to_name, template, params, text, created_at, updated_at)
                   VALUES (?, ?, ?, ?, 'reminder', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, crypto.randomUUID(), shoot.studio_id, shootId, a.member_id, r.offset, shoot.date, at.toISOString(), status, status === "skipped" ? "Assigned after this reminder's time" : null,
            a.phone, a.name, m.template, JSON.stringify(m.params), m.text, stamp, stamp));
      } else if (["queued", "skipped", "cancelled"].includes(existing.status)) {
        (await qrun("UPDATE jobs SET send_at=?, status=?, last_error=?, tries=0, to_phone=?, to_name=?, template=?, params=?, text=?, updated_at=? WHERE id=?", at.toISOString(), status, status === "skipped" ? "Assigned after this reminder's time" : null, a.phone, a.name, m.template, JSON.stringify(m.params), m.text, stamp, existing.id));
      }
    }
  });
}

export async function rebuildStudio(studioId: string, now = clockNow()) {
  const rows = (await qrows("SELECT id FROM shoots WHERE studio_id = ? AND cancelled = 0 AND date >= ?", studioId, istToday(now))) as { id: string }[];
  for (const r of rows) await rebuildShoot(r.id, now);
}

// ---------- jobs list + manual actions ----------

export interface JobRow {
  id: string; studio_id: string; shoot_id: string; member_id: string; kind: string; offset_days: number; shoot_date: string; send_at: string;
  status: string; tries: number; last_error: string | null; wa_message_id: string | null; to_phone: string; to_name: string; template: string;
  params: string; text: string; created_at: string; updated_at: string; sent_at: string | null;
}

export async function listJobs(studioId: string, filter: { status?: string; shootId?: string; limit?: number } = {}) {
  const where = ["j.studio_id = ?"];
  const args: (string | number)[] = [studioId];
  if (filter.status === "upcoming") where.push("j.status = 'queued'");
  else if (filter.status === "sent") where.push("j.status IN ('sent','delivered','read')");
  else if (filter.status) { where.push("j.status = ?"); args.push(filter.status); }
  if (filter.shootId) { where.push("j.shoot_id = ?"); args.push(filter.shootId); }
  const order = filter.status === "upcoming" ? "j.send_at ASC" : "j.send_at DESC";
  const rows = (await qrows(`SELECT j.*, s.client_name, s.shoot_type, s.project_id FROM jobs j JOIN shoots s ON s.id = j.shoot_id WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ?`, ...args, filter.limit ?? 300)) as unknown as (JobRow & { client_name: string; shoot_type: string; project_id: string | null })[];
  return rows.map((r) => ({ ...r, params: JSON.parse(r.params) as string[] }));
}

export async function counts(studioId: string) {
  const rows = (await qrows("SELECT status, COUNT(*) n FROM jobs WHERE studio_id = ? GROUP BY status", studioId)) as { status: string; n: number }[];
  return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Record<string, number>;
}

export async function jobAction(studioId: string, id: string, action: "retry" | "manual_sent" | "cancel", now = clockNow()) {
  const job = (await qrow("SELECT * FROM jobs WHERE id = ? AND studio_id = ?", id, studioId)) as JobRow | undefined;
  if (!job) throw new Error("Message not found");
  const stamp = now.toISOString();
  if (action === "retry") {
    if (!["failed", "skipped", "cancelled"].includes(job.status)) throw new Error("Only failed, skipped or cancelled messages can be retried");
    (await qrun("UPDATE jobs SET status='queued', tries=0, last_error=NULL, send_at=?, updated_at=? WHERE id=?", stamp, stamp, id));
  } else if (action === "manual_sent") {
    (await qrun("UPDATE jobs SET status='sent', last_error='Sent manually from the owner phone', sent_at=?, updated_at=? WHERE id=?", stamp, stamp, id));
  } else {
    if (job.status !== "queued") throw new Error("Only waiting messages can be cancelled");
    (await qrun("UPDATE jobs SET status='cancelled', last_error='Cancelled by owner', updated_at=? WHERE id=?", stamp, id));
  }
  return (await qrow("SELECT * FROM jobs WHERE id = ?", id));
}

// ---------- worker ----------

/** Send every job whose time has come. Safe to run from several places: each job is claimed atomically. */
export async function tick(now = clockNow()) {
  const due = (await qrows("SELECT id FROM jobs WHERE status = 'queued' AND send_at <= ? ORDER BY send_at LIMIT 50", now.toISOString())) as { id: string }[];
  const out = { picked: 0, sent: 0, failed: 0, retried: 0, cancelled: 0, skipped: 0, paused: 0 };
  const pausedCache = new Map<string, boolean>();
  const isPaused = async (studio: string) => { if (!pausedCache.has(studio)) pausedCache.set(studio, (await getSettings(studio)).paused || !await autoSendAllowed(studio)); return pausedCache.get(studio)!; };
  for (const { id } of due) {
    const owner = (await qrow("SELECT studio_id FROM jobs WHERE id = ?", id)) as { studio_id: string } | undefined;
    if (owner && await isPaused(owner.studio_id)) { out.paused++; continue; }
    const claim = (await qrun("UPDATE jobs SET status='sending', updated_at=? WHERE id=? AND status='queued'", now.toISOString(), id));
    if (Number(claim.changes) !== 1) continue; // another worker took it
    out.picked++;
    const job = (await qrow("SELECT * FROM jobs WHERE id = ?", id)) as unknown as JobRow;
    const finish = async (status: string, err: string | null) => (await qrun("UPDATE jobs SET status=?, last_error=?, updated_at=? WHERE id=?", status, err, now.toISOString(), id));

    // re-check right before sending
    const { shoot, team } = await shootContext(job.shoot_id);
    const member = team.find((t) => t.member_id === job.member_id);
    if (job.kind !== "test") {
      if (!shoot || shoot.cancelled) { await finish("cancelled", "Shoot cancelled"); out.cancelled++; continue; }
      if (shoot.date !== job.shoot_date) { await finish("cancelled", "Shoot date changed"); out.cancelled++; continue; }
      if (!member) { await finish("cancelled", "No longer on this shoot"); out.cancelled++; continue; }
      if (job.kind === "reminder") {
        const rule = (await getRules(shoot.studio_id)).find((r) => r.offset === job.offset_days);
        if (!rule?.enabled) { await finish("cancelled", "Reminder day switched off"); out.cancelled++; continue; }
        if (now.getTime() - Date.parse(job.send_at) > LATE_LIMIT_MS && job.tries === 0) { await finish("skipped", "Missed its time (server was off)"); out.skipped++; continue; }
      }
    }
    const settings = await getSettings(job.studio_id);
    // build the message from the latest shoot, member and studio details, so last-minute edits are included
    let msg = { template: job.template, params: JSON.parse(job.params) as string[], text: job.text };
    if (shoot && member && job.kind !== "test") {
      msg = await buildMessage(job.studio_id, shoot, member, job.kind, job.offset_days);
      (await qrun("UPDATE jobs SET template=?, params=?, text=?, to_phone=?, to_name=? WHERE id=?", msg.template, JSON.stringify(msg.params), msg.text, member.phone, member.name, id));
    }
    const res = await sendTemplate(settings, member?.phone ?? job.to_phone, msg.template, msg.params);
    if (res.ok) {
      (await qrun("UPDATE jobs SET status='sent', wa_message_id=?, sent_at=?, last_error=?, tries=tries+1, updated_at=? WHERE id=?", res.id ?? null, now.toISOString(), settings.mode === "mock" ? "Mock mode — not sent to WhatsApp" : null, now.toISOString(), id));
      out.sent++;
    } else if (res.retryable && job.tries + 1 < MAX_TRIES) {
      (await qrun("UPDATE jobs SET status='queued', tries=tries+1, last_error=?, send_at=?, updated_at=? WHERE id=?", res.error ?? "Send failed", new Date(now.getTime() + RETRY_MINUTES * 60_000).toISOString(), now.toISOString(), id));
      out.retried++;
    } else {
      (await qrun("UPDATE jobs SET status='failed', tries=tries+1, last_error=?, updated_at=? WHERE id=?", res.error ?? "Send failed", now.toISOString(), id));
      out.failed++;
    }
  }
  return out;
}

// ---------- test message + webhook ----------

export async function sendTest(studioId: string, to: string) {
  const s = await getSettings(studioId);
  const params = paramsFor("assigned", { memberName: "Test", shootType: "Wedding", client: "Test client", date: istToday(clockNow()), time: "06:00", place: "Studio", studioName: s.studioName, offset: -1 });
  return { ...(await sendTemplate(s, to, s.templates.assigned, params)), mode: s.mode, text: render(TEMPLATES.assigned.body, params) };
}

const RANK: Record<string, number> = { sending: 0, sent: 1, delivered: 2, read: 3 };
export async function applyStatusUpdates(statuses: { id: string; status: string; errors?: { title?: string; message?: string }[] }[]) {
  let updated = 0;
  for (const st of statuses) {
    const job = (await qrow("SELECT id, status FROM jobs WHERE wa_message_id = ?", st.id)) as { id: string; status: string } | undefined;
    if (!job) continue;
    if (st.status === "failed") {
      (await qrun("UPDATE jobs SET status='failed', last_error=?, updated_at=? WHERE id=?", st.errors?.[0]?.message || st.errors?.[0]?.title || "WhatsApp could not deliver", clockNow().toISOString(), job.id));
      updated++;
    } else if ((RANK[st.status] ?? -1) > (RANK[job.status] ?? -1)) {
      (await qrun("UPDATE jobs SET status=?, updated_at=? WHERE id=?", st.status, clockNow().toISOString(), job.id));
      updated++;
    }
  }
  return updated;
}

export async function verifySignature(studioId: string, raw: string, header: string | null) {
  const secret = (await getSettings(studioId)).appSecret;
  if (!secret) return true; // not configured — accept (set the App Secret in production)
  if (!header?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const got = header.slice(7);
  return got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

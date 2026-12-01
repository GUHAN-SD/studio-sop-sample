// Row <-> object helpers for the real tables (studios, users, sessions, plans, public tokens).
import { COLLS, row, rows, run, table } from "./connection.js";
import type { Brand, Business, Plan, Role, Studio, User } from "../domain/types.js";
import { plans as defaultPlans } from "../domain/defaults.js";
import { hasFeature } from "../domain/plans.js";
import { nowIso, now } from "../lib/clock.js";
import { randomToken, sha256 } from "../lib/crypto.js";
import { config } from "../config.js";

// ---------- studios ----------
interface StudioRow { id: string; slug: string; brand: Brand; business: Business; plan_id: string | null; started: string; ends: string; suspended: number; storage_used_mb: number; storage_limit_mb: number; created_at: string; last_login: string | null; last_daily_run: string | null }
const toStudio = (r: StudioRow): Studio => ({
  id: r.id, slug: r.slug, brand: r.brand, business: r.business, planId: r.plan_id, started: r.started, ends: r.ends,
  suspended: !!r.suspended, storageUsedMb: r.storage_used_mb, storageLimitMb: r.storage_limit_mb, createdAt: r.created_at, lastLogin: r.last_login ?? undefined, lastDailyRun: r.last_daily_run ?? undefined,
});
export const getStudio = async (id: string) => { const r = await row<StudioRow>("SELECT * FROM studios WHERE id = ?", id); return r ? toStudio(r) : undefined; };
export const getStudioBySlug = async (slug: string) => { const r = await row<StudioRow>("SELECT * FROM studios WHERE slug = ?", slug); return r ? toStudio(r) : undefined; };
export const listStudios = async () => (await rows<StudioRow>("SELECT * FROM studios ORDER BY created_at DESC")).map(toStudio);
export async function insertStudio(s: Studio) {
  await run(`INSERT INTO studios (id, slug, brand, business, plan_id, started, ends, suspended, storage_used_mb, storage_limit_mb, created_at) VALUES (?,?,?::jsonb,?::jsonb,?,?,?,?,?,?,?)`,
    s.id, s.slug, JSON.stringify(s.brand), JSON.stringify(s.business), s.planId, s.started, s.ends, s.suspended ? 1 : 0, s.storageUsedMb, s.storageLimitMb, s.createdAt);
}
export async function saveStudio(s: Studio) {
  await run(`UPDATE studios SET slug=?, brand=?::jsonb, business=?::jsonb, plan_id=?, started=?, ends=?, suspended=?, storage_used_mb=?, storage_limit_mb=?, last_login=?, last_daily_run=? WHERE id=?`,
    s.slug, JSON.stringify(s.brand), JSON.stringify(s.business), s.planId, s.started, s.ends, s.suspended ? 1 : 0, s.storageUsedMb, s.storageLimitMb, s.lastLogin ?? null, s.lastDailyRun ?? null, s.id);
}

// ---------- plans (editable by the platform admin) ----------
export async function listPlans(): Promise<Plan[]> {
  const rs = await rows<{ id: string; data: Plan }>("SELECT id, data FROM plans");
  if (!rs.length) { for (const p of defaultPlans) await run("INSERT INTO plans (id, data) VALUES (?, ?::jsonb) ON CONFLICT (id) DO NOTHING", p.id, JSON.stringify(p)); return defaultPlans.map((p) => ({ ...p })); }
  const order = ["studio", "pro", "business"];
  return rs.map((r) => r.data).sort((a, b) => (order.indexOf(a.id) + 99) % 99 - (order.indexOf(b.id) + 99) % 99);
}
export const getPlan = async (id: string) => (await listPlans()).find((p) => p.id === id);
export const savePlan = async (p: Plan) => { await run("INSERT INTO plans (id, data) VALUES (?, ?::jsonb) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data", p.id, JSON.stringify(p)); return p; };

/** Is the studio's plan one that sends WhatsApp reminders automatically? (used by the reminder worker) */
export async function autoSendAllowed(studioId: string) {
  const s = await getStudio(studioId);
  return !!s && hasFeature(s, await listPlans(), "wa_auto");
}

// ---------- users ----------
export interface UserRow { id: string; studio_id: string; member_id: string; email: string; password_hash: string | null; role: Role; active: number; invite_token_hash: string | null; invite_expires: string | null; reset_token_hash: string | null; reset_expires: string | null; failed_logins: number; locked_until: string | null; created_at: string; last_login: string | null; totp_secret?: string | null; totp_enabled?: number }
export const toUser = (r: UserRow): User => ({ id: r.id, studioId: r.studio_id, memberId: r.member_id, email: r.email, role: r.role, active: !!r.active, createdAt: r.created_at, lastLogin: r.last_login ?? undefined });
export const userRowByEmail = (email: string) => row<UserRow>("SELECT * FROM users WHERE email = ?", email.trim().toLowerCase());
export const userRowById = (id: string) => row<UserRow>("SELECT * FROM users WHERE id = ?", id);
export const userRowByMember = (studioId: string, memberId: string) => row<UserRow>("SELECT * FROM users WHERE studio_id = ? AND member_id = ?", studioId, memberId);
export const listUserRows = (studioId: string) => rows<UserRow>("SELECT * FROM users WHERE studio_id = ?", studioId);
export async function insertUser(u: { id: string; studioId: string; memberId: string; email: string; role: Role; passwordHash?: string | null; active?: boolean }) {
  await run("INSERT INTO users (id, studio_id, member_id, email, password_hash, role, active, created_at) VALUES (?,?,?,?,?,?,?,?)",
    u.id, u.studioId, u.memberId, u.email.trim().toLowerCase(), u.passwordHash ?? null, u.role, u.active === false ? 0 : 1, nowIso());
}
export const countOwners = async (studioId: string) => ((await row<{ n: number }>("SELECT COUNT(*) n FROM users WHERE studio_id = ? AND role = 'owner' AND active = 1", studioId))?.n ?? 0);

// ---------- sessions (opaque random tokens; only the hash is stored, so a leaked database cannot be replayed) ----------
export async function createSession(userId: string, studioId: string) {
  const token = randomToken(32);
  const exp = new Date(now().getTime() + config.sessionDays * 86400_000).toISOString();
  await run("INSERT INTO sessions (token_hash, user_id, studio_id, created_at, expires_at) VALUES (?,?,?,?,?)", sha256(token), userId, studioId, nowIso(), exp);
  return { token, expiresAt: exp };
}
export async function findSession(token: string) {
  const s = await row<{ user_id: string; studio_id: string; expires_at: string; revoked: number }>("SELECT * FROM sessions WHERE token_hash = ?", sha256(token));
  if (!s || s.revoked || s.expires_at < nowIso()) return undefined;
  const u = await userRowById(s.user_id);
  if (!u || !u.active) return undefined;
  return { user: toUser(u), studioId: s.studio_id };
}
export const revokeSession = (token: string) => run("UPDATE sessions SET revoked = 1 WHERE token_hash = ?", sha256(token));
export const revokeUserSessions = (userId: string) => run("UPDATE sessions SET revoked = 1 WHERE user_id = ?", userId);

// ---------- public tokens (client links) ----------
export type TokenKind = "proposal" | "review" | "portal" | "inquiry" | "gallery";
export const addPublicToken = (token: string, kind: TokenKind, studioId: string, refId: string) =>
  run("INSERT INTO public_tokens (token, kind, studio_id, ref_id) VALUES (?,?,?,?) ON CONFLICT (token) DO UPDATE SET kind = EXCLUDED.kind, studio_id = EXCLUDED.studio_id, ref_id = EXCLUDED.ref_id", token, kind, studioId, refId);
export const resolvePublicToken = (token: string, kind: TokenKind) => row<{ studio_id: string; ref_id: string }>("SELECT studio_id, ref_id FROM public_tokens WHERE token = ? AND kind = ?", token, kind);
export const dropPublicTokensFor = (studioId: string, refId: string) => run("DELETE FROM public_tokens WHERE studio_id = ? AND ref_id = ?", studioId, refId);
export const dropStudioData = async (studioId: string) => {
  for (const t of COLLS) await run(`DELETE FROM ${table(t)} WHERE studio_id = ?`, studioId);
  for (const t of ["lowres_files", "lowres_galleries", "public_tokens", "sessions", "users", "plan_orders", "wa_settings", "reminder_rules", "jobs"]) await run(`DELETE FROM ${t} WHERE studio_id = ?`, studioId);
  await run("DELETE FROM assignments WHERE shoot_id IN (SELECT id FROM shoots WHERE studio_id = ?)", studioId);
  await run("DELETE FROM shoots WHERE studio_id = ?", studioId);
  await run("DELETE FROM studios WHERE id = ?", studioId);
};

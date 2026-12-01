// Platform admin (the SaaS owner): separate login with 2-step code, sees every studio, purchases and plans — never passwords.
import { z } from "zod";
import type { Lead, Member, Plan, PlanPurchase, Project } from "../domain/types.js";
import { Docs } from "../db/docs.js";
import { planStatus } from "../domain/plans.js";
import { addDays } from "../lib/dates.js";
import { badRequest, notFound, tooMany, unauthorized } from "../lib/errors.js";
import { hashPassword, newTotpSecret, randomToken, sha256, totpValid, verifyPassword } from "../lib/crypto.js";
import { parse, zDate } from "../lib/validate.js";
import { uid } from "../lib/ids.js";
import { now, nowIso, today } from "../lib/clock.js";
import { config } from "../config.js";
import { row, rows, run, tx } from "../db/connection.js";
import { getStudio, listPlans, listStudios, savePlan, saveStudio, userRowByMember, dropStudioData } from "../db/repo.js";
import { toPurchase } from "./billing.js";
import { log, publicUrl, systemCtx } from "./ctx.js";
import { storageLimitMb } from "../domain/plans.js";

export interface AdminUser { id: string; email: string }
interface AdminRow { id: string; email: string; password_hash: string; totp_secret: string; active: number; failed: number; locked_until: string | null }
const DUMMY = hashPassword("dummy-admin-password-1");

// ---------- accounts ----------
export async function createAdmin(email: string, password: string) {
  const e = email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(e)) throw badRequest("Enter a valid email");
  if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) throw badRequest("Admin password: at least 10 characters with letters and numbers");
  if (await row("SELECT 1 FROM admin_users WHERE email = ?", e)) throw badRequest("This admin already exists");
  const secret = newTotpSecret();
  await run("INSERT INTO admin_users (id, email, password_hash, totp_secret, created_at) VALUES (?,?,?,?,?)", uid("ad"), e, hashPassword(password), secret, nowIso());
  return { email: e, totpSecret: secret, otpauth: `otpauth://totp/Studio%20CRM%20Admin:${encodeURIComponent(e)}?secret=${secret}&issuer=Studio%20CRM%20Admin` };
}

// ---------- login: password, then a 6-digit code ----------
const challenges = new Map<string, { adminId: string; exp: number }>();
const LOCK_AFTER = 5, LOCK_MIN = 15;

export async function adminLogin(raw: unknown) {
  const { email, password } = parse(z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(200) }), raw);
  const a = await row<AdminRow>("SELECT * FROM admin_users WHERE email = ?", email);
  if (a?.locked_until && a.locked_until > nowIso()) throw tooMany("Too many wrong attempts. Try again in 15 minutes.");
  const ok = a ? verifyPassword(password, a.password_hash) : (verifyPassword(password, DUMMY), false);
  if (!a || !ok || !a.active) {
    if (a) await fail(a);
    throw unauthorized("Invalid email or password");
  }
  const challenge = randomToken(24);
  challenges.set(challenge, { adminId: a.id, exp: now().getTime() + 5 * 60_000 });
  return { step: "code" as const, challenge };
}
async function fail(a: AdminRow) {
  const n = a.failed + 1;
  await run("UPDATE admin_users SET failed = ?, locked_until = ? WHERE id = ?", n, n >= LOCK_AFTER ? new Date(now().getTime() + LOCK_MIN * 60_000).toISOString() : null, a.id);
}
export async function adminVerify(raw: unknown) {
  const { challenge, code } = parse(z.object({ challenge: z.string().min(10), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") }), raw);
  const ch = challenges.get(challenge);
  if (!ch || ch.exp < now().getTime()) { challenges.delete(challenge); throw unauthorized("Login expired. Start again."); }
  const a = (await row<AdminRow>("SELECT * FROM admin_users WHERE id = ?", ch.adminId))!;
  if (a.locked_until && a.locked_until > nowIso()) throw tooMany("Too many wrong attempts. Try again in 15 minutes.");
  if (!totpValid(a.totp_secret, code, now().getTime())) { await fail(a); throw unauthorized("Wrong code"); }
  challenges.delete(challenge);
  await run("UPDATE admin_users SET failed = 0, locked_until = NULL WHERE id = ?", a.id);
  const token = randomToken(32);
  const exp = new Date(now().getTime() + config.adminSessionHours * 3600_000).toISOString();
  await run("INSERT INTO admin_sessions (token_hash, admin_id, created_at, expires_at) VALUES (?,?,?,?)", sha256(token), a.id, nowIso(), exp);
  await audit(a.email, "Admin login");
  return { token, expiresAt: exp, admin: { id: a.id, email: a.email } };
}
export async function adminFromToken(token: string): Promise<AdminUser | undefined> {
  const s = await row<{ admin_id: string; expires_at: string; revoked: number }>("SELECT * FROM admin_sessions WHERE token_hash = ?", sha256(token));
  if (!s || s.revoked || s.expires_at < nowIso()) return undefined;
  const a = await row<AdminRow>("SELECT * FROM admin_users WHERE id = ?", s.admin_id);
  return a && a.active ? { id: a.id, email: a.email } : undefined;
}
export const adminLogout = (token: string) => run("UPDATE admin_sessions SET revoked = 1 WHERE token_hash = ?", sha256(token));

// ---------- audit ----------
export async function audit(admin: string, action: string, studio?: { id: string; name: string }, reason?: string) {
  await run("INSERT INTO admin_log (id, at, admin, action, studio_id, studio, reason) VALUES (?,?,?,?,?,?,?)", uid("al"), nowIso(), admin, action, studio?.id ?? null, studio?.name ?? null, reason ?? null);
}
export const auditLog = async (f: { studioId?: string; limit?: number } = {}) =>
  (await rows<{ id: string; at: string; admin: string; action: string; studio_id: string | null; studio: string | null; reason: string | null }>(
    `SELECT * FROM admin_log ${f.studioId ? "WHERE studio_id = ?" : ""} ORDER BY at DESC LIMIT ${Math.min(f.limit ?? 200, 1000)}`, ...(f.studioId ? [f.studioId] : [])))
    .map((r) => ({ id: r.id, at: r.at, admin: r.admin, action: r.action, studioId: r.studio_id ?? undefined, studio: r.studio ?? undefined, reason: r.reason ?? undefined }));

// ---------- studios ----------
/** 123456789012 → ••••••••9012 */
export const maskAcct = (s: string) => s.replace(/\d{6,}/g, (m) => "•".repeat(m.length - 4) + m.slice(-4));
const REASON = "Write a reason (at least 3 letters)";
const reason = (r: unknown) => parse(z.string({ required_error: REASON, invalid_type_error: REASON }).trim().min(3, REASON).max(300), r);

async function ownerOf(studioId: string) {
  const docs = new Docs(studioId);
  const m = (await docs.list<Member>("members")).find((x) => x.type === "owner");
  const u = m ? await userRowByMember(studioId, m.id) : undefined;
  return { name: m?.name, phone: m?.phone, email: u?.email ?? m?.email, memberId: m?.id, lastLogin: u?.last_login ?? undefined };
}

export async function studiosList(f: { q?: string; status?: string } = {}) {
  const plans = await listPlans();
  const revenue = new Map((await rows<{ studio_id: string; t: number }>("SELECT studio_id, SUM(total) t FROM plan_purchases GROUP BY studio_id")).map((r) => [r.studio_id, r.t]));
  let out = await Promise.all((await listStudios()).map(async (s) => {
    const docs = new Docs(s.id);
    const st = s.suspended ? "suspended" : planStatus(s);
    return {
      id: s.id, name: s.brand.name, slug: s.slug, planId: s.planId, planName: plans.find((p) => p.id === s.planId)?.name ?? (s.planId === "trial" ? "Trial" : "—"), status: st,
      started: s.started, ends: s.ends, createdAt: s.createdAt, lastLogin: s.lastLogin, owner: await ownerOf(s.id),
      counts: { members: await docs.count("members"), leads: await docs.count("leads"), projects: await docs.count("projects") }, paid: revenue.get(s.id) ?? 0,
    };
  }));
  if (f.status) out = out.filter((s) => s.status === f.status);
  if (f.q) { const q = f.q.toLowerCase(); out = out.filter((s) => s.name.toLowerCase().includes(q) || (s.owner.email ?? "").includes(q) || (s.owner.phone ?? "").includes(q)); }
  return out;
}
export async function studioDetail(id: string) {
  const s = await getStudio(id);
  if (!s) throw notFound("Studio not found");
  const docs = new Docs(id);
  const plans = await listPlans();
  return {
    id: s.id, slug: s.slug, brand: s.brand, business: { ...s.business, bank: maskAcct(s.business.bank) }, // bank details stay masked until revealed (and logged)
    plan: { id: s.planId, name: plans.find((p) => p.id === s.planId)?.name ?? s.planId, status: s.suspended ? "suspended" : planStatus(s), started: s.started, ends: s.ends },
    storage: { usedMb: s.storageUsedMb, limitMb: s.storageLimitMb }, createdAt: s.createdAt, lastLogin: s.lastLogin, owner: await ownerOf(id),
    counts: { members: await docs.count("members"), leads: (await docs.list<Lead>("leads")).length, projects: (await docs.list<Project>("projects")).length },
    purchases: (await rows<Parameters<typeof toPurchase>[0]>("SELECT * FROM plan_purchases WHERE studio_id = ? ORDER BY paid_at DESC", id)).map(toPurchase),
    log: await auditLog({ studioId: id, limit: 50 }),
  };
}
const act = async (admin: AdminUser, id: string, action: string, why: string) => { const s = await getStudio(id); if (!s) throw notFound("Studio not found"); await audit(admin.email, action, { id, name: s.brand.name }, why); return s; };

export async function extendStudio(admin: AdminUser, id: string, raw: unknown) {
  const x = parse(z.object({ days: z.number().int().min(1).max(366), reason: z.unknown() }), raw);
  const why = reason(x.reason);
  const s = await act(admin, id, `Extended plan by ${x.days} days`, why);
  const base = s.ends >= today() ? s.ends : addDays(today(), -1);
  const ends = addDays(base, x.days);
  await saveStudio({ ...s, ends, planId: s.planId ?? "trial" });
  await log(await systemCtx(id, "Platform admin"), "Billing", "Updated", `Plan extended by ${x.days} days (valid until ${ends})`, "/billing");
  return { ends };
}
export async function changeStudioPlan(admin: AdminUser, id: string, raw: unknown) {
  const x = parse(z.object({ planId: z.string().min(1), ends: zDate.optional(), reason: z.unknown() }), raw);
  const why = reason(x.reason);
  const plan = (await listPlans()).find((p) => p.id === x.planId);
  if (!plan && x.planId !== "trial") throw badRequest("Unknown plan");
  const s = await act(admin, id, `Changed plan to ${plan?.name ?? "Trial"}`, why);
  await saveStudio({ ...s, planId: x.planId, ends: x.ends ?? s.ends, started: s.planId === x.planId ? s.started : today(), storageLimitMb: storageLimitMb(x.planId) });
  return { ok: true };
}
export async function suspendStudio(admin: AdminUser, id: string, suspended: boolean, rawReason: unknown) {
  const s = await act(admin, id, suspended ? "Suspended studio" : "Reactivated studio", reason(rawReason));
  await saveStudio({ ...s, suspended });
  return { ok: true };
}
/** Owner forgot the password: the admin gets a one-time reset link to pass on. Passwords are never visible. */
export async function ownerResetLink(admin: AdminUser, id: string, rawReason: unknown) {
  const s = await act(admin, id, "Created password reset link", reason(rawReason));
  const o = await ownerOf(id);
  const u = o.memberId ? await userRowByMember(id, o.memberId) : undefined;
  if (!u) throw notFound("Owner login not found");
  const t = randomToken(24);
  await run("UPDATE users SET reset_token_hash = ?, reset_expires = ? WHERE id = ?", sha256(t), new Date(now().getTime() + 3600_000).toISOString(), u.id);
  void s;
  return { link: publicUrl(`/reset-password/${t}`), expiresInMinutes: 60 };
}
export async function revealBank(admin: AdminUser, id: string, rawReason: unknown) {
  const s = await act(admin, id, "Viewed full bank details", reason(rawReason));
  return { bank: s.business.bank };
}
export async function deleteStudio(admin: AdminUser, id: string, raw: unknown) {
  const x = parse(z.object({ confirmName: z.string(), reason: z.unknown() }), raw);
  const why = reason(x.reason);
  const s = await getStudio(id);
  if (!s) throw notFound("Studio not found");
  if (x.confirmName !== s.brand.name) throw badRequest("Type the studio name exactly to confirm");
  await audit(admin.email, "Deleted studio and all its data", { id, name: s.brand.name }, why);
  await tx(() => dropStudioData(id));
  return { ok: true };
}

// ---------- money + plans ----------
export async function allPurchases(f: { from?: string; to?: string; studioId?: string } = {}) {
  const w: string[] = []; const a: string[] = [];
  if (f.from) { w.push("substr(paid_at,1,10) >= ?"); a.push(f.from); }
  if (f.to) { w.push("substr(paid_at,1,10) <= ?"); a.push(f.to); }
  if (f.studioId) { w.push("studio_id = ?"); a.push(f.studioId); }
  return (await rows<Parameters<typeof toPurchase>[0]>(`SELECT * FROM plan_purchases ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY paid_at DESC`, ...a)).map(toPurchase);
}
const csvCell = (v: string | number) => { const s = String(v); const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; }; // also blocks spreadsheet formula injection
export function purchasesCsv(list: PlanPurchase[]) {
  const head = ["Invoice", "Date", "Studio", "Plan", "Months", "Amount", "GST", "Total", "Payment id", "Valid from", "Valid to"];
  return [head, ...list.map((p) => [p.invoiceNo, p.paidAt.slice(0, 10), p.studioName, p.planId, p.months, p.amount, p.gst, p.total, p.paymentId, p.starts, p.ends])].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
export async function summary() {
  const ss = await studiosList();
  const month = today().slice(0, 7);
  const ps = await allPurchases();
  const soon = addDays(today(), 7);
  return {
    studios: ss.length, trial: ss.filter((s) => s.status === "trial").length, active: ss.filter((s) => s.status === "active").length, expired: ss.filter((s) => s.status === "expired").length, suspended: ss.filter((s) => s.status === "suspended").length,
    expiringSoon: ss.filter((s) => ["trial", "active"].includes(s.status) && s.ends <= soon).map((s) => ({ id: s.id, name: s.name, ends: s.ends, status: s.status })),
    revenueThisMonth: ps.filter((p) => p.paidAt.startsWith(month)).reduce((a, p) => a + p.total, 0), revenueTotal: ps.reduce((a, p) => a + p.total, 0), purchases: ps.length,
    newThisMonth: ss.filter((s) => s.createdAt.startsWith(month)).length,
  };
}
const PlanPatch = z.object({
  name: z.string().trim().min(2).max(40), monthly: z.number().int().min(0).max(1_000_000),
  seats: z.union([z.number().int().min(1).max(10_000), z.literal("Unlimited")]), brands: z.union([z.number().int().min(1).max(1000), z.literal("Unlimited")]), pages: z.union([z.number().int().min(1).max(1000), z.literal("Unlimited")]),
  features: z.array(z.string().trim().min(1).max(120)).max(20), gates: z.array(z.enum(["wa_auto", "client_review", "sheet_sync", "finance", "multi_brand"])), popular: z.boolean(),
}).partial().strict();
export async function editPlan(admin: AdminUser, id: string, raw: unknown) {
  const cur = (await listPlans()).find((p) => p.id === id);
  if (!cur) throw notFound("Plan not found");
  const x = parse(PlanPatch, raw);
  const next: Plan = { ...cur, ...x };
  await savePlan(next);
  await audit(admin.email, `Edited plan ${next.name}${x.monthly !== undefined ? ` (₹${next.monthly}/month)` : ""}`);
  return next;
}

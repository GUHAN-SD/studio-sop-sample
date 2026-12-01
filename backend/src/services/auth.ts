// Sign-up (studio + owner + trial), login, logout, invite accept, password reset/change.
import { z } from "zod";
import { row, rows, run, table, tx } from "../db/connection.js";
import { Docs } from "../db/docs.js";
import { createSession, getStudio, getStudioBySlug, listStudios, insertStudio, insertUser, listPlans, revokeSession, revokeUserSessions, saveStudio, toUser, userRowByEmail, userRowById, userRowByMember, type UserRow } from "../db/repo.js";
import * as D from "../domain/defaults.js";
import { hasFeature, planStatus, seatLimit } from "../domain/plans.js";
import type { Member, Studio } from "../domain/types.js";
import { addDays } from "../lib/dates.js";
import { HttpError, badRequest, conflict, forbidden, tooMany, unauthorized } from "../lib/errors.js";
import { hashPassword, newTotpSecret, passwordProblem, randomToken, sha256, totpValid, verifyPassword } from "../lib/crypto.js";
import { uid } from "../lib/ids.js";
import { now, nowIso, today } from "../lib/clock.js";
import { parse, zPhone } from "../lib/validate.js";
import { config } from "../config.js";
import { sendMail } from "../lib/mailer.js";
import type { Ctx } from "./ctx.js";
import { log, publicUrl } from "./ctx.js";

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "studio";
const DUMMY_HASH = hashPassword("not-a-real-password-1");

export const SignupInput = z.object({
  studioName: z.string().trim().min(2).max(80),
  ownerName: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(120),
  phone: zPhone,
  password: z.string().min(8).max(100),
});

/** Seed a new studio with the standard catalogues so it is usable on day one. */
export async function seedCatalogs(docs: Docs) {
  for (const x of D.eventTypes) await docs.put("eventTypes", x);
  for (const x of D.crewRoles) await docs.put("crewRoles", x);
  for (const x of D.deliverables) await docs.put("deliverables", x);
  for (const x of D.presets) await docs.put("presets", x);
  for (const x of D.defaultTemplates) await docs.put("templates", x);
}

export async function createStudio(input: z.infer<typeof SignupInput>, opts: { planId?: string; trialDays?: number } = {}) {
  const email = input.email;
  if (await userRowByEmail(email)) throw conflict("An account with this email already exists. Please log in.");
  const pwProblem = passwordProblem(input.password);
  if (pwProblem) throw badRequest(pwProblem);
  return await tx(async () => {
    let slug = slugify(input.studioName), n = 1;
    while (await getStudioBySlug(slug)) slug = `${slugify(input.studioName)}-${++n}`;
    const studioId = uid("st");
    const t = today();
    const studio: Studio = {
      id: studioId, slug,
      brand: D.defaultBrand(studioId, input.studioName, slug, input.phone, email),
      business: D.defaultBusiness(input.phone, email),
      planId: opts.planId ?? "trial", started: t, ends: addDays(t, opts.trialDays ?? config.trialDays), suspended: false, storageUsedMb: 0, storageLimitMb: 500, createdAt: nowIso(),
    };
    await insertStudio(studio);
    const docs = new Docs(studioId);
    await seedCatalogs(docs);
    const member: Member = { id: uid("m"), name: input.ownerName, phone: input.phone, email, type: "owner", isCrew: false, isEditor: false, roleLabel: "Owner", status: "active", crewRoleIds: [], capacity: 1 };
    await docs.put("members", member);
    const userId = uid("u");
    await insertUser({ id: userId, studioId, memberId: member.id, email, role: "owner", passwordHash: hashPassword(input.password) });
    return { studio, userId, member };
  });
}

export async function signup(raw: unknown) {
  if (!config.signupOpen) throw forbidden("Sign-ups are closed");
  const input = parse(SignupInput, raw);
  const { studio, userId } = await createStudio(input);
  return await startSession(userId, studio.id);
}

async function startSession(userId: string, studioId: string) {
  const u = (await userRowById(userId))!;
  await run("UPDATE users SET last_login = ?, failed_logins = 0, locked_until = NULL WHERE id = ?", nowIso(), userId);
  const st = (await getStudio(studioId))!;
  await saveStudio({ ...st, lastLogin: nowIso() });
  const s = await createSession(userId, studioId);
  return { token: s.token, expiresAt: s.expiresAt, user: toUser(u) };
}

export async function login(raw: unknown) {
  const { email, password, code } = parse(z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(100), code: z.string().trim().regex(/^\d{6}$/, "The code is 6 digits").optional() }), raw);
  const u = await userRowByEmail(email);
  if (u?.locked_until && u.locked_until > nowIso()) throw tooMany("Too many wrong attempts. Try again in a few minutes.");
  const ok = u?.password_hash ? verifyPassword(password, u.password_hash) : (verifyPassword(password, DUMMY_HASH), false);
  if (!u || !ok || !u.active) {
    if (u) {
      const fails = u.failed_logins + 1;
      await run("UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?", fails, fails >= 5 ? new Date(now().getTime() + 15 * 60_000).toISOString() : null, u.id);
    }
    throw unauthorized("Invalid email or password");
  }
  // Ch 18: Owner / Admin with 2-step login switched on need the 6-digit code from their authenticator app
  if ((u.role === "owner" || u.role === "admin") && u.totp_enabled && u.totp_secret) {
    if (!code) throw new HttpError(401, "Enter the 6-digit code from your authenticator app", "two_step_required");
    if (!totpValid(u.totp_secret, code, now().getTime())) {
      const fails = u.failed_logins + 1;
      await run("UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?", fails, fails >= 5 ? new Date(now().getTime() + 15 * 60_000).toISOString() : null, u.id);
      throw unauthorized("Wrong code");
    }
  }
  return await startSession(u.id, u.studio_id);
}

// ---------- crew quick login (CREW_QUICK_LOGIN=1): pick your name, no password, crew-only access ----------
async function quickStudio(slug?: string, memberId?: string) {
  if (!config.crewQuickLogin) throw forbidden("Quick crew login is switched off on the server (CREW_QUICK_LOGIN=1 is not set, or the backend was not restarted)");
  if (slug) { const st = await getStudioBySlug(slug); if (!st) throw badRequest(`No studio called "${slug}"`); return st; }
  let all = await listStudios();
  if (all.length === 0) {
    // Auto-bootstrap default studio when database is empty so crew quick login works out of the box
    const { studio } = await createStudio(
      { studioName: "Studio CRM", ownerName: "Studio Owner", email: "demo@studio.test", phone: "9876500000", password: "Demo@1234" },
      { planId: "business", trialDays: 365 }
    );
    return studio;
  }
  if (all.length === 1) return all[0];
  if (memberId) { // several studios in this database: the member id tells which one
    const r = await row<{ studio_id: string }>(`SELECT studio_id FROM ${table("members")} WHERE id = ? LIMIT 1`, memberId);
    const st = r && all.find((x) => x.id === r.studio_id);
    if (st) return st;
  }
  return all[0];
}
const quickCrew = async (studioId: string) => (await new Docs(studioId).list<Member>("members")).filter((m) => m.status !== "inactive" && m.type !== "owner" && m.type !== "admin" && m.type !== "staff");
export async function crewQuickList(slug?: string) {
  const st = await quickStudio(slug);
  return { studio: st.slug, members: (await quickCrew(st.id)).map((m) => ({ id: m.id, name: m.name, roleLabel: m.roleLabel, isCrew: !!m.isCrew, isEditor: !!m.isEditor })).sort((a, b) => a.name.localeCompare(b.name)) };
}
export async function crewQuickLogin(raw: unknown) {
  const { studio, memberId, member, projects, as } = parse(
    z.object({
      as: z.enum(["crew", "editor"]).optional(),
      studio: z.string().trim().max(80).optional(),
      memberId: z.string().min(1).max(80),
      member: z.record(z.string(), z.unknown()).optional(),
      projects: z.array(z.record(z.string(), z.unknown())).optional(),
    }),
    raw
  );
  const st = await quickStudio(studio, memberId);
  const docs = new Docs(st.id);
  if (Array.isArray(projects)) {
    for (const p of projects) {
      if (p && typeof p.id === "string" && !(await docs.get("projects", p.id))) {
        await docs.put("projects", p as unknown as import("../domain/types.js").Project);
      }
    }
  }
  let m = (await quickCrew(st.id)).find((x) => x.id === memberId);
  if (!m && member && typeof member.id === "string") {
    const newMem: Member = {
      id: String(member.id),
      name: typeof member.name === "string" && member.name.trim() ? member.name.trim() : "Crew Member",
      phone: typeof member.phone === "string" ? member.phone : "9876500001",
      type: "production",
      isCrew: true,
      isEditor: Boolean(member.isEditor),
      roleLabel: typeof member.roleLabel === "string" ? member.roleLabel : "Photographer",
      status: "active",
      crewRoleIds: Array.isArray(member.crewRoleIds) ? (member.crewRoleIds as string[]) : ["cr_cp"],
      capacity: typeof member.capacity === "number" ? member.capacity : 1,
    };
    await docs.put("members", newMem);
    m = newMem;
  }
  if (!m) throw unauthorized("This name is not a crew member on the server (the list on this screen may be demo data — log in as admin once so the real team loads)");
  // One member can be both a shooter and an editor: each gets its own limited login, picked with `as`.
  const wantRole: "crew" | "editor" = as === "editor" || (!as && !m.isCrew) ? "editor" : "crew";
  if (wantRole === "crew" && !m.isCrew) throw forbidden("This person is not crew — sign in as Editor");
  const mine = await rows<UserRow>("SELECT * FROM users WHERE studio_id = ? AND member_id = ?", st.id, m.id);
  if (mine.some((x) => x.role !== "crew" && x.role !== "editor")) throw forbidden("This person has a full login — sign in with email and password"); // never a way into an owner / staff account
  let u = mine.find((x) => x.role === wantRole);
  if (u && !u.active) throw unauthorized("This login is switched off");
  if (!u) { await insertUser({ id: uid("u"), studioId: st.id, memberId: m.id, email: `${wantRole}-${m.id}@quick-login.invalid`, role: wantRole, active: true }); u = (await rows<UserRow>("SELECT * FROM users WHERE studio_id = ? AND member_id = ? AND role = ?", st.id, m.id, wantRole))[0]!; }
  return await startSession(u.id, st.id);
}

export const logout = (token: string) => revokeSession(token);

// ---------- invite / reset ----------
const TTL_INVITE_DAYS = 7;
export async function createInvite(c: Ctx, userRow: UserRow) {
  const raw = randomToken(24);
  await run("UPDATE users SET invite_token_hash = ?, invite_expires = ? WHERE id = ?", sha256(raw), new Date(now().getTime() + TTL_INVITE_DAYS * 86400_000).toISOString(), userRow.id);
  const link = publicUrl(`/invite/${raw}`);
  void sendMail({ to: userRow.email, subject: `${c.studio.brand.name} invited you`, text: `${c.actor} invited you to ${c.studio.brand.name} on Studio CRM.\nSet your password: ${link}\n(valid ${TTL_INVITE_DAYS} days)` });
  return link;
}

export async function inviteInfo(rawToken: string) {
  const r = await findByHash("invite_token_hash", "invite_expires", rawToken);
  if (!r) throw badRequest("This invite link is not valid or has expired");
  const st = (await getStudio(r.studio_id))!;
  return { email: r.email, studio: st.brand.name, role: r.role };
}
export async function acceptInvite(raw: unknown) {
  const { token, password } = parse(z.object({ token: z.string().min(10), password: z.string().min(8).max(100) }), raw);
  const p = passwordProblem(password); if (p) throw badRequest(p);
  const r = await findByHash("invite_token_hash", "invite_expires", token);
  if (!r) throw badRequest("This invite link is not valid or has expired");
  await run("UPDATE users SET password_hash = ?, invite_token_hash = NULL, invite_expires = NULL, active = 1 WHERE id = ?", hashPassword(password), r.id);
  const docs = new Docs(r.studio_id);
  await docs.patch<Member>("members", r.member_id, { status: "active" });
  return await startSession(r.id, r.studio_id);
}

async function findByHash(hashCol: "invite_token_hash" | "reset_token_hash", expCol: "invite_expires" | "reset_expires", raw: string) {
  return await lookup(hashCol, expCol, sha256(raw));
}
async function lookup(hashCol: string, expCol: string, hash: string) {
  const r = await row<UserRow>(`SELECT * FROM users WHERE ${hashCol} = ?`, hash);
  const exp = r ? (r as unknown as Record<string, string | null>)[expCol] : null;
  return r && exp && exp > nowIso() ? r : undefined;
}

export async function forgotPassword(raw: unknown) {
  const { email } = parse(z.object({ email: z.string().trim().toLowerCase().email() }), raw);
  const u = await userRowByEmail(email);
  let devLink: string | undefined;
  if (u && u.active) {
    const t = randomToken(24);
    await run("UPDATE users SET reset_token_hash = ?, reset_expires = ? WHERE id = ?", sha256(t), new Date(now().getTime() + 3600_000).toISOString(), u.id);
    const link = publicUrl(`/reset-password/${t}`);
    await sendMail({ to: email, subject: "Reset your Studio CRM password", text: `Reset your password (valid 1 hour): ${link}` });
    if (!config.isProd) devLink = link;
  }
  return { ok: true, ...(devLink ? { devLink } : {}) }; // same answer whether or not the email exists
}
export async function resetPassword(raw: unknown) {
  const { token, password } = parse(z.object({ token: z.string().min(10), password: z.string().min(8).max(100) }), raw);
  const p = passwordProblem(password); if (p) throw badRequest(p);
  const r = await findByHash("reset_token_hash", "reset_expires", token);
  if (!r) throw badRequest("This reset link is not valid or has expired");
  await run("UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires = NULL, failed_logins = 0, locked_until = NULL WHERE id = ?", hashPassword(password), r.id);
  await revokeUserSessions(r.id); // every device is signed out
  return { ok: true };
}
export async function changePassword(c: Ctx, raw: unknown) {
  const { current, next } = parse(z.object({ current: z.string().min(1), next: z.string().min(8).max(100) }), raw);
  const u = await userRowById(c.user.id);
  if (!u?.password_hash || !verifyPassword(current, u.password_hash)) throw badRequest("Current password is wrong");
  const p = passwordProblem(next); if (p) throw badRequest(p);
  await run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(next), u.id);
  return { ok: true };
}

/** What the app needs right after login: who am I, which studio, which plan, what is unlocked. */
export async function me(c: Ctx) {
  const plans = await listPlans();
  const members = await c.docs.list<Member>("members");
  const seats = seatLimit(c.studio, plans);
  return {
    user: c.user,
    twoStep: await (async () => { const u = await userRowById(c.user.id); return { enabled: !!u?.totp_enabled, required: config.require2fa && (c.user.role === "owner" || c.user.role === "admin") }; })(),
    member: members.find((m) => m.id === c.user.memberId) ?? null,
    studio: { id: c.studio.id, slug: c.studio.slug, brand: c.studio.brand, business: c.studio.business },
    subscription: { planId: c.studio.planId, started: c.studio.started, ends: c.studio.ends, suspended: c.studio.suspended, status: planStatus(c.studio), storageUsedMb: c.studio.storageUsedMb, storageLimitMb: c.studio.storageLimitMb },
    seats: { used: members.filter((m) => m.status !== "inactive" && !m.external).length, limit: seats },
    features: Object.fromEntries((["wa_auto", "client_review", "sheet_sync", "finance", "multi_brand"] as const).map((f) => [f, hasFeature(c.studio, plans, f)])),
  };
}

// ---------- 2-step login for Owner / Admin (Ch 18) ----------
const need2faRole = (c: Ctx) => { if (c.user.role !== "owner" && c.user.role !== "admin") throw badRequest("2-step login is for the owner and admins"); };
/** Step 1: make a secret (shown once as a key / otpauth link for the authenticator app). It is not active until confirmed with a code. */
export async function twoStepSetup(c: Ctx) {
  need2faRole(c);
  const u = (await userRowById(c.user.id))!;
  if (u.totp_enabled) throw badRequest("2-step login is already on");
  const secret = newTotpSecret();
  await run("UPDATE users SET totp_secret = ?, totp_enabled = 0 WHERE id = ?", secret, u.id);
  return { secret, otpauth: `otpauth://totp/${encodeURIComponent(c.studio.brand.name)}:${encodeURIComponent(u.email)}?secret=${secret}&issuer=${encodeURIComponent(c.studio.brand.name)}` };
}
/** Step 2: the first valid code turns it on. */
export async function twoStepEnable(c: Ctx, raw: unknown) {
  need2faRole(c);
  const { code } = parse(z.object({ code: z.string().trim().regex(/^\d{6}$/, "The code is 6 digits") }), raw);
  const u = (await userRowById(c.user.id))!;
  if (!u.totp_secret) throw badRequest("Start the setup first");
  if (!totpValid(u.totp_secret, code, now().getTime())) throw badRequest("Wrong code");
  await run("UPDATE users SET totp_enabled = 1 WHERE id = ?", u.id);
  await log(c, "Settings", "Updated", `${c.actor} turned on 2-step login`, "/settings");
  return { enabled: true };
}
/** Turning it off needs the password AND a current code. */
export async function twoStepDisable(c: Ctx, raw: unknown) {
  need2faRole(c);
  const { code, password } = parse(z.object({ code: z.string().trim().regex(/^\d{6}$/), password: z.string().min(1).max(100) }), raw);
  const u = (await userRowById(c.user.id))!;
  if (!u.totp_enabled || !u.totp_secret) throw badRequest("2-step login is not on");
  if (!u.password_hash || !verifyPassword(password, u.password_hash) || !totpValid(u.totp_secret, code, now().getTime())) throw unauthorized("Wrong password or code");
  await run("UPDATE users SET totp_enabled = 0, totp_secret = NULL WHERE id = ?", u.id);
  await log(c, "Settings", "Updated", `${c.actor} turned off 2-step login`, "/settings");
  return { enabled: false };
}

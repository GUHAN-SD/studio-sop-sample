// Studio settings (brand, business), team members + logins, catalogues (event types, crew roles, deliverables, presets, templates).
import { z } from "zod";
import type { Brand, Business, CrewRole, InquiryPage, Member, Preset, Project, Role, Task } from "../domain/types.js";
import { seatLimit } from "../domain/plans.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { normPhone, parse, zDate, zId, zPhone, zTime } from "../lib/validate.js";
import { uid } from "../lib/ids.js";
import { today } from "../lib/clock.js";
import { run, tx } from "../db/connection.js";
import { addPublicToken, dropPublicTokensFor, getStudioBySlug, insertUser, listUserRows, revokeUserSessions, saveStudio, userRowByEmail, userRowByMember } from "../db/repo.js";
import { log, getMember, ownerOnly, type Ctx } from "./ctx.js";
import { createInvite } from "./auth.js";
import { MESSAGE_DEFAULTS } from "../domain/messages.js";
import { syncProject } from "./wasync.js";
import { rebuildStudio } from "../modules/wa/service.js";

// =============== brand + business ===============
const Url = z.string().trim().max(300).refine((u) => u === "" || /^https?:\/\//.test(u), "Must start with http:// or https://");
export const BrandPatch = z.object({
  name: z.string().trim().min(2).max(80), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, "Use 3–40 letters, numbers or dashes"),
  primary: z.string().regex(/^#[0-9a-fA-F]{6}$/), accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  logo: z.string().max(400_000).refine((v) => v === "" || /^(https?:\/\/|data:image\/(png|jpe?g|webp|svg\+xml);base64,)/.test(v), "Logo must be an image URL or an uploaded image"),
  phone: zPhone, email: z.string().trim().email(), instagram: Url, youtube: Url, facebook: Url, twitter: Url, website: Url,
}).partial().strict();

export async function updateBrand(c: Ctx, raw: unknown): Promise<Brand> {
  ownerOnly(c);
  const p = parse(BrandPatch, raw);
  if (p.slug && p.slug !== c.studio.slug) {
    const taken = await getStudioBySlug(p.slug);
    if (taken && taken.id !== c.studio.id) throw conflict("This web address is taken. Try another.");
  }
  const brand: Brand = { ...c.studio.brand, ...p, logo: p.logo === "" ? undefined : p.logo ?? c.studio.brand.logo };
  const slug = p.slug ?? c.studio.slug;
  await saveStudio({ ...c.studio, brand: { ...brand, slug }, slug });
  c.studio.brand = { ...brand, slug }; c.studio.slug = slug;
  if (p.slug) for (const pg of await c.docs.list<InquiryPage>("inquiryPages")) await registerInquiry(c, pg); // public links follow the new web address
  if (p.name) { try { await rebuildStudio(c.studio.id); } catch { /* reminders pick up the name on next sync */ } }
  await log(c, "Settings", "Updated", "Updated brand details", "/settings");
  return c.studio.brand;
}

export const BusinessPatch = z.object({
  phone: zPhone, email: z.string().trim().email(), address: z.string().trim().max(300), state: z.string().trim().max(60),
  gstin: z.string().trim().toUpperCase().refine((g) => g === "" || /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(g), "GSTIN looks wrong (15 characters)"),
  advancePct: z.number().min(0).max(100), gstPct: z.number().min(0).max(28), expiryDays: z.number().int().min(1).max(365), markupPct: z.number().min(0).max(500),
  upi: z.string().trim().max(80).refine((u) => u === "" || /^[\w.\-]{2,}@[\w]{2,}$/.test(u), "UPI id looks like name@bank"),
  bank: z.string().trim().max(500), instagram: Url, youtube: Url, facebook: Url, twitter: Url, website: Url,
  autoComplete: z.boolean(), footageHandoffTime: zTime,
  // Ch 4–15 settings
  followUpHours: z.number().min(1).max(72), alertHours: z.number().min(1).max(240), allocateSalary: z.boolean(),
  milestones: z.array(z.object({ label: z.string().trim().min(1).max(60), pct: z.number().min(0).max(100), trigger: z.enum(["booking", "before_event", "after_event", "delivery"]).optional(), days: z.number().int().min(0).max(365).optional() })).max(10),
  deadlinePlan: z.array(z.object({ key: z.string().min(1).max(40), label: z.string().trim().min(1).max(80), base: z.enum(["D", "link", "start", "payment"]), days: z.number().int().min(0).max(365), note: z.string().max(200).optional() })).max(30),
  freeRounds: z.number().int().min(0).max(20), avgPhotosPerSheet: z.number().min(1).max(30),
  // days the studio marks as auspicious (muhurtham) on the shoot calendar
  auspiciousDays: z.array(z.object({ date: zDate, note: z.string().trim().max(60).optional() })).max(800),
}).partial().strict();

/** Ch 15: studio-edited WhatsApp texts. Only the keys that exist in the default list can be edited; "restore default" = remove the key. */
export const MessageTemplatePatch = z.object({ key: z.string().min(1).max(40), ta: z.string().max(2000).nullable().optional(), en: z.string().max(2000).nullable().optional() });
export async function listMessageTemplates(c: Ctx) {
  return MESSAGE_DEFAULTS.map((d) => ({ ...d, custom: { ta: c.studio.business.messageTemplates?.[d.key]?.ta, en: c.studio.business.messageTemplates?.[d.key]?.en } }));
}
export async function updateMessageTemplate(c: Ctx, raw: unknown) {
  ownerOnly(c);
  const x = parse(MessageTemplatePatch, raw);
  const def = MESSAGE_DEFAULTS.find((d) => d.key === x.key);
  if (!def) throw notFound("Unknown message");
  for (const lang of ["ta", "en"] as const) {
    const v = x[lang];
    if (typeof v === "string") for (const m of v.matchAll(/\{(\w+)\}/g)) if (!def.vars.includes(m[1])) throw badRequest(`{${m[1]}} is not available in this message`);
  }
  const all = { ...(c.studio.business.messageTemplates ?? {}) };
  const cur = { ...(all[x.key] ?? {}) };
  for (const lang of ["ta", "en"] as const) { if (x[lang] === null || x[lang] === "") delete cur[lang]; else if (typeof x[lang] === "string") cur[lang] = x[lang]!; }
  if (Object.keys(cur).length) all[x.key] = cur; else delete all[x.key];
  const business: Business = { ...c.studio.business, messageTemplates: all };
  await saveStudio({ ...c.studio, business });
  c.studio.business = business;
  await log(c, "Settings", "Updated", `Edited WhatsApp text: ${def.title}`, "/settings");
  try { await rebuildStudio(c.studio.id); } catch { /* texts are rebuilt on the next sync */ }
  return (await listMessageTemplates(c)).find((d) => d.key === x.key);
}

export async function updateBusiness(c: Ctx, raw: unknown): Promise<Business> {
  ownerOnly(c);
  const p = parse(BusinessPatch, raw);
  const business: Business = { ...c.studio.business, ...p };
  await saveStudio({ ...c.studio, business });
  c.studio.business = business;
  await log(c, "Settings", "Updated", "Updated business settings", "/settings");
  return business;
}

// =============== members ===============
const roleFor = (m: { type: string; isCrew: boolean; isEditor: boolean }, want?: Role): Role => want ?? (m.type === "staff" ? "staff" : m.isCrew ? "crew" : m.isEditor ? "editor" : "staff");

export const MemberInput = z.object({
  name: z.string().trim().min(2).max(80), phone: zPhone, email: z.string().trim().toLowerCase().email().or(z.literal("")).optional(),
  type: z.enum(["staff", "production"]).default("production"), isCrew: z.boolean().default(false), isEditor: z.boolean().default(false),
  roleLabel: z.string().trim().min(1).max(60), crewRoleIds: z.array(zId).max(20).default([]), capacity: z.number().int().min(1).max(20).default(1),
  payoutSingle: z.number().min(0).max(1_000_000).optional(), payoutFull: z.number().min(0).max(1_000_000).optional(), external: z.boolean().optional(),
  invite: z.boolean().optional(), loginRole: z.enum(["staff", "crew", "editor"]).optional(),
  // Ch 2 / 6 / 17 member fields
  address: z.string().trim().max(300).optional(), aadhaarLast4: z.string().regex(/^\d{4}$/, "Only the last 4 digits of Aadhaar are stored").or(z.literal("")).optional(),
  aadhaarCopy: z.string().max(900_000).optional(), bankUpi: z.string().trim().max(120).optional(),
  departments: z.array(z.enum(["production", "post", "sales", "admin"])).max(4).optional(), leaveFrom: zDate.or(z.literal("")).optional(), leaveTo: zDate.or(z.literal("")).optional(),
  salary: z.number().min(0).max(10_000_000).optional(), payoutPackage2: z.number().min(0).max(1_000_000).optional(), postAmount: z.number().min(0).max(1_000_000).optional(), postMode: z.enum(["unit", "day"]).optional(),
  rateHistory: z.array(z.object({ effective: zDate, half: z.number().min(0).optional(), full: z.number().min(0).optional(), pkg2: z.number().min(0).optional(), salary: z.number().min(0).optional(), postAmount: z.number().min(0).optional(), postMode: z.enum(["unit", "day"]).optional() })).max(40).optional(),
  lang: z.enum(["ta", "en", "both"]).optional(), accessRole: z.enum(["owner", "admin", "lead_manager", "crew", "post", "freelancer"]).optional(),
});

const seatsUsed = async (c: Ctx) => (await c.docs.list<Member>("members")).filter((m) => m.status !== "inactive" && !m.external).length;
async function checkSeat(c: Ctx, adding = 1) {
  const lim = seatLimit(c.studio, c.plans);
  if (lim !== "Unlimited" && await seatsUsed(c) + adding > lim) throw conflict(`Your plan allows ${lim} users. Upgrade in Billing to add more.`);
}

/** Ch 18: Aadhaar (last 4 + masked copy) and bank / UPI details are visible to Owner and Admin only. */
export const redactMember = <T extends Partial<Member>>(c: Ctx, m: T): T => {
  if (c.user.role === "owner" || c.user.role === "admin") return m;
  const { aadhaarLast4: _a, aadhaarCopy: _b, bankUpi: _c, ...rest } = m;
  void _a; void _b; void _c;
  return rest as T;
};

export async function listMembers(c: Ctx) {
  const users = new Map((await listUserRows(c.studio.id)).map((u) => [u.member_id, u]));
  return (await c.docs.list<Member>("members")).map((m0) => {
    const m = redactMember(c, m0);
    const u = users.get(m.id);
    return { ...m, login: u ? { email: u.email, role: u.role, active: !!u.active, hasPassword: !!u.password_hash, lastLogin: u.last_login ?? undefined } : null };
  });
}

export async function addMember(c: Ctx, raw: unknown) {
  ownerOnly(c);
  const x = parse(MemberInput, raw);
  return await tx(async () => {
    if (!x.external) await checkSeat(c);
    if ((await c.docs.list<Member>("members")).some((m) => m.status !== "inactive" && normPhone(m.phone) === normPhone(x.phone))) throw conflict("A team member with this phone already exists");
    const roles = new Set((await c.docs.list<CrewRole>("crewRoles")).map((r) => r.id));
    for (const r of x.crewRoleIds) if (!roles.has(r)) throw badRequest("Unknown crew role");
    if (x.isCrew && !x.crewRoleIds.length) throw badRequest("Pick at least one crew role for a crew member");
    const wantsLogin = !!x.invite;
    if (wantsLogin && !x.email) throw badRequest("Email is required to send a login invite");
    if (x.email && await userRowByEmail(x.email)) throw conflict("This email already has an account");
    const m: Member = {
      id: uid("m"), name: x.name, phone: x.phone, email: x.email || undefined, type: x.type, isCrew: x.isCrew, isEditor: x.isEditor, roleLabel: x.roleLabel,
      status: wantsLogin ? "invited" : "active", crewRoleIds: x.crewRoleIds, capacity: x.capacity, payoutSingle: x.payoutSingle, payoutFull: x.payoutFull, external: x.external,
      address: x.address, aadhaarLast4: x.aadhaarLast4 || undefined, aadhaarCopy: x.aadhaarCopy, bankUpi: x.bankUpi, departments: x.departments, leaveFrom: x.leaveFrom || undefined, leaveTo: x.leaveTo || undefined,
      salary: x.salary, payoutPackage2: x.payoutPackage2, postAmount: x.postAmount, postMode: x.postMode, rateHistory: x.rateHistory, lang: x.lang, accessRole: x.accessRole,
    };
    await c.docs.put("members", m);
    let inviteLink: string | undefined;
    if (wantsLogin) {
      const uidv = uid("u");
      await insertUser({ id: uidv, studioId: c.studio.id, memberId: m.id, email: x.email!, role: roleFor(x, x.loginRole), active: true });
      inviteLink = await createInvite(c, (await userRowByMember(c.studio.id, m.id))!);
    }
    await log(c, "Team", "Created", `Added ${m.name} (${m.roleLabel})`, "/team");
    return { member: m, inviteLink };
  });
}

export async function updateMember(c: Ctx, id: string, raw: unknown) {
  ownerOnly(c);
  const cur = await getMember(c, id);
  if (!cur) throw notFound("Team member not found");
  const x = parse(MemberInput.omit({ invite: true, loginRole: true }).partial().extend({ status: z.enum(["active", "inactive"]).optional(), loginRole: z.enum(["staff", "crew", "editor"]).optional() }), raw);
  return await tx(async () => {
    if (cur.type === "owner" && (x.status === "inactive")) throw badRequest("The owner can't be deactivated");
    if (x.phone && normPhone(x.phone) !== normPhone(cur.phone) && (await c.docs.list<Member>("members")).some((m) => m.id !== id && m.status !== "inactive" && normPhone(m.phone) === normPhone(x.phone!))) throw conflict("A team member with this phone already exists");
    if (x.crewRoleIds) { const roles = new Set((await c.docs.list<CrewRole>("crewRoles")).map((r) => r.id)); for (const r of x.crewRoleIds) if (!roles.has(r)) throw badRequest("Unknown crew role"); }
    if (x.status === "inactive" && cur.status !== "inactive") {
      const future = await futureWork(c, id);
      if (future.length) throw conflict(`${cur.name} still has upcoming work: ${future.slice(0, 3).join(", ")}${future.length > 3 ? "…" : ""}. Reassign first.`);
    }
    if (x.status === "active" && cur.status === "inactive" && !cur.external) await checkSeat(c);
    const { loginRole, status, email, ...rest } = x;
    const next: Member = { ...cur, ...rest, email: email === undefined ? cur.email : email || undefined, status: status ?? cur.status };
    await c.docs.put("members", next);
    const u = await userRowByMember(c.studio.id, id);
    if (u) {
      if (status === "inactive") { await run("UPDATE users SET active = 0 WHERE id = ?", u.id); await revokeUserSessions(u.id); }
      if (status === "active" && cur.status === "inactive") await run("UPDATE users SET active = 1 WHERE id = ?", u.id);
      if (loginRole && u.role !== "owner") { await run("UPDATE users SET role = ? WHERE id = ?", loginRole, u.id); await revokeUserSessions(u.id); }
    }
    // a changed phone or name must reach the reminder queue
    if (x.phone || x.name) for (const p of await c.docs.list<Project>("projects")) if (p.state !== "archived" && p.events.some((e) => e.slots.some((s) => s.memberId === id))) await syncProject(c, p, false);
    await log(c, "Team", "Updated", `Updated ${next.name}`, "/team");
    return next;
  });
}

/** Upcoming shoots and open editing work that would be orphaned if this person left. */
export async function futureWork(c: Ctx, memberId: string) {
  const out: string[] = [];
  const t = today();
  for (const p of await c.docs.list<Project>("projects")) if (p.state !== "archived" && p.stage !== "cancelled")
    for (const e of p.events) if (!e.cancelled && e.date >= t && e.slots.some((s) => s.memberId === memberId)) out.push(`${e.name} — ${p.clientName} (${e.date})`);
  for (const k of await c.docs.list<Task>("tasks")) if (k.editorId === memberId && k.status !== "done") out.push(`edit "${k.title}"`);
  return out;
}

export async function inviteMember(c: Ctx, id: string, raw: unknown) {
  ownerOnly(c);
  const m = await getMember(c, id);
  if (!m) throw notFound("Team member not found");
  const body = parse(z.object({ email: z.string().trim().toLowerCase().email().optional(), loginRole: z.enum(["staff", "crew", "editor"]).optional() }), raw ?? {});
  const existing = await userRowByMember(c.studio.id, id);
  if (existing) {
    if (existing.password_hash) throw conflict("This person already has a login");
    return { inviteLink: await createInvite(c, existing) };
  }
  const email = body.email ?? m.email;
  if (!email) throw badRequest("Email is required to send an invite");
  if (await userRowByEmail(email)) throw conflict("This email already has an account");
  await insertUser({ id: uid("u"), studioId: c.studio.id, memberId: id, email, role: roleFor(m, body.loginRole), active: true });
  await c.docs.put("members", { ...m, email, status: m.status === "inactive" ? "inactive" : "invited" });
  return { inviteLink: await createInvite(c, (await userRowByMember(c.studio.id, id))!) };
}

export async function removeMember(c: Ctx, id: string) {
  ownerOnly(c);
  const m = await getMember(c, id);
  if (!m) throw notFound("Team member not found");
  if (m.type === "owner") throw badRequest("The owner can't be removed");
  const used = (await c.docs.list<Project>("projects")).some((p) => p.events.some((e) => e.slots.some((s) => s.memberId === id))) || (await c.docs.list<Task>("tasks")).some((t) => t.editorId === id);
  if (used) throw conflict("This person has shoot or editing history. Deactivate instead of deleting.");
  const u = await userRowByMember(c.studio.id, id);
  if (u) { await revokeUserSessions(u.id); await run("DELETE FROM users WHERE id = ?", u.id); }
  await c.docs.remove("members", id);
  await log(c, "Team", "Deleted", `Removed ${m.name}`, "/team");
}

// =============== catalogues ===============
const Id = zId.optional();
const Schemas = {
  eventTypes: z.object({ id: Id, name: z.string().trim().min(1).max(60), icon: z.string().trim().max(10).default("📷") }),
  crewRoles: z.object({ id: Id, name: z.string().trim().min(1).max(60), single: z.number().min(0).max(1_000_000), full: z.number().min(0).max(1_000_000), payout: z.number().min(0).max(1_000_000) }),
  deliverables: z.object({ id: Id, category: z.enum(["Print", "Video", "Digital"]), type: z.enum(["toggle", "counter"]), text: z.string().trim().min(1).max(200), fields: z.array(z.object({ key: z.string().regex(/^[a-z][a-z0-9_]{0,19}$/), label: z.string().trim().min(1).max(40), default: z.string().max(40) })).max(5).optional() }),
  presets: z.object({ id: Id, name: z.string().trim().min(1).max(60), roles: z.array(z.object({ roleId: zId, qty: z.number().int().min(1).max(50), rateType: z.enum(["single", "full"]) })).max(30) }),
  templates: z.object({ id: Id, kind: z.enum(["proposal", "whatsapp", "email"]), name: z.string().trim().min(1).max(60), body: z.string().trim().min(1).max(2000) }),
} as const;
export type CatalogName = keyof typeof Schemas;
export const CATALOGS = Object.keys(Schemas) as CatalogName[];

export const listCatalog = (c: Ctx, name: CatalogName) => c.docs.list(name);
export async function saveCatalogItem(c: Ctx, name: CatalogName, raw: unknown, id?: string) {
  ownerOnly(c);
  const schema = Schemas[name];
  if (!schema) throw notFound("Unknown list");
  const x = parse(schema, raw) as { id?: string } & Record<string, unknown>;
  const itemId = id ?? x.id ?? uid(name.slice(0, 2));
  if (id && !await c.docs.get(name, id)) throw notFound("Item not found");
  if (name === "presets") { const roles = new Set((await c.docs.list<CrewRole>("crewRoles")).map((r) => r.id)); for (const r of (x as unknown as Preset).roles) if (!roles.has(r.roleId)) throw badRequest("Unknown crew role in preset"); }
  const item = { ...x, id: itemId };
  await c.docs.put(name, item as { id: string });
  await log(c, "Settings", id ? "Updated" : "Created", `${id ? "Updated" : "Added"} ${name.replace(/s$/, "")}: ${(item as { name?: string; text?: string }).name ?? (item as { text?: string }).text}`, "/settings");
  return item;
}
export async function deleteCatalogItem(c: Ctx, name: CatalogName, id: string) {
  ownerOnly(c);
  if (!await c.docs.get(name, id)) throw notFound("Item not found");
  if (name === "crewRoles") {
    if ((await c.docs.list<Member>("members")).some((m) => m.crewRoleIds.includes(id))) throw conflict("A team member uses this role. Change them first.");
    if ((await c.docs.list<Preset>("presets")).some((p) => p.roles.some((r) => r.roleId === id))) throw conflict("A preset uses this role. Remove it from the preset first.");
    if ((await c.docs.list<Project>("projects")).some((p) => p.state === "active" && p.events.some((e) => e.slots.some((s) => s.roleId === id)))) throw conflict("An active project uses this role.");
  }
  if (name === "templates" && ["tp_proposal", "tp_advance"].includes(id)) throw badRequest("This message template is used by the app and can't be deleted. Edit its text instead.");
  await c.docs.remove(name, id);
}

// =============== inquiry pages ===============
export async function registerInquiry(c: Ctx, pg: InquiryPage) {
  await dropPublicTokensFor(c.studio.id, pg.id);
  await addPublicToken(`${c.studio.brand.slug}/${pg.slug}`, "inquiry", c.studio.id, pg.id);
}
export const InquiryInput = z.object({
  title: z.string().trim().min(2).max(80), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, "Use 3–40 letters, numbers or dashes"),
  eventType: z.string().trim().min(1).max(60), published: z.boolean().default(false), headline: z.string().trim().max(120).default(""), intro: z.string().trim().max(600).default(""), thankYou: z.string().trim().max(300).default("Thank you! We will call you soon."),
});
export const listInquiryPages = (c: Ctx) => c.docs.list<InquiryPage>("inquiryPages");
export async function saveInquiryPage(c: Ctx, raw: unknown, id?: string) {
  ownerOnly(c);
  const x = parse(InquiryInput, raw);
  return await tx(async () => {
    const cur = id ? await c.docs.get<InquiryPage>("inquiryPages", id) : undefined;
    if (id && !cur) throw notFound("Page not found");
    const all = await c.docs.list<InquiryPage>("inquiryPages");
    if (!cur) {
      const plan = c.plans.find((p) => p.id === c.studio.planId);
      const lim = c.studio.planId === "trial" ? 3 : plan?.pages ?? 1;
      if (lim !== "Unlimited" && all.length >= lim) throw conflict(`Your plan allows ${lim} inquiry page${lim > 1 ? "s" : ""}. Upgrade in Billing.`);
    }
    if (all.some((p) => p.slug === x.slug && p.id !== id)) throw conflict("You already have a page with this web address");
    const pg: InquiryPage = { ...x, id: cur?.id ?? uid("ip"), views: cur?.views ?? 0, leads: cur?.leads ?? 0 };
    await c.docs.put("inquiryPages", pg);
    await registerInquiry(c, pg);
    return pg;
  });
}
export async function deleteInquiryPage(c: Ctx, id: string) {
  ownerOnly(c);
  if (!await c.docs.get("inquiryPages", id)) throw notFound("Page not found");
  await c.docs.remove("inquiryPages", id);
  await dropPublicTokensFor(c.studio.id, id);
}

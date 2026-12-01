// Request context: who is calling, which studio, and helpers every service uses (activity log, notifications, message log, guards).
import { Docs } from "../db/docs.js";
import { getStudio, listPlans } from "../db/repo.js";
import type { Activity, AppNotification, CalendarBlock, Expense, Feature, Lead, Member, MessageLog, Payment, Plan, Project, Proposal, Role, Studio, Task, User } from "../domain/types.js";
import { forbidden, notFound, paymentRequired } from "../lib/errors.js";
import { hasFeature, isUsable, planStatus } from "../domain/plans.js";
import { uid } from "../lib/ids.js";
import { nowIso } from "../lib/clock.js";
import { config } from "../config.js";
import { primeDriveStudio } from "./drive-accounts.js";

export interface Ctx { studio: Studio; user: User; docs: Docs; plans: Plan[]; actor: string; origin?: string }

export async function makeCtx(studioId: string, user: User, origin?: string): Promise<Ctx> {
  const studio = await getStudio(studioId);
  if (!studio) throw notFound("Studio not found");
  await primeDriveStudio(studioId); // which studio's Google Drive this request uses
  const docs = new Docs(studioId);
  const member = await docs.get<Member>("members", user.memberId);
  return { studio, user, docs, plans: await listPlans(), actor: member?.name ?? user.email, origin };
}
/** Context for system work (daily jobs, public links) — acts as the studio owner. */
export async function systemCtx(studioId: string, actor = "System"): Promise<Ctx> {
  const studio = await getStudio(studioId);
  if (!studio) throw notFound("Studio not found");
  await primeDriveStudio(studioId);
  const user: User = { id: "system", studioId, memberId: "system", email: "system", role: "owner", active: true, createdAt: nowIso() };
  return { studio, user, docs: new Docs(studioId), plans: await listPlans(), actor };
}

// ---------- guards ----------
/** Owner can do everything; Admin (Ch 2) can do whatever Staff can, except owner-only things. */
export const needRole = (c: Ctx, ...roles: Role[]) => { const r = c.user.role; if (r !== "owner" && !roles.includes(r) && !(r === "admin" && roles.includes("staff"))) throw forbidden(); };
export const ownerOnly = (c: Ctx) => { if (c.user.role !== "owner") throw forbidden("Only the studio owner can do this"); };
/** owner + staff run the office; crew and editors only see their own work */
export const office = (c: Ctx) => needRole(c, "staff");
export const feature = (c: Ctx, f: Feature, label: string) => {
  if (!hasFeature(c.studio, c.plans, f)) throw paymentRequired(`${label} is not part of your current plan. Upgrade in Billing.`);
};
export const usable = (c: Ctx) => {
  if (!isUsable(c.studio)) {
    throw paymentRequired(c.studio.suspended ? "This studio is suspended. Contact support." : planStatus(c.studio) === "expired" ? "Your plan has expired. Renew in Billing to continue." : "No active plan. Choose a plan in Billing.");
  }
};

// ---------- shared writers ----------
export async function log(c: Ctx, entity: string, action: string, description: string, href?: string) {
  const a: Activity = { id: uid("a"), entity, action, description, actor: c.actor, at: nowIso(), href };
  await c.docs.put("activities", a);
}
export async function notify(c: Ctx, text: string, href?: string) {
  const n: AppNotification = { id: uid("n"), text, at: nowIso(), read: false, href };
  await c.docs.put("notifications", n);
}
/**
 * Messages to CLIENTS and EDITORS (payment received, review ready …). These are recorded in the message log with a
 * ready-made wa.me link so the owner can send with one tap. Only team shoot reminders are sent automatically
 * through the WhatsApp Cloud API (see modules/wa) — Meta needs a separate approved template for each message type.
 */
export async function message(c: Ctx, m: Omit<MessageLog, "id" | "at" | "status" | "link">) {
  const digits = m.to.replace(/\D/g, "");
  const to = digits.length === 10 ? `91${digits}` : digits;
  const rec: MessageLog = { ...m, id: uid("ms"), at: nowIso(), status: "queued", link: `https://wa.me/${to}?text=${encodeURIComponent(m.text)}` };
  await c.docs.put("messages", rec);
  return rec;
}

export const publicUrl = (path: string) => `${config.appUrl}${path}`;

/** Everything the pure rule functions need, loaded once. */
export async function snapshot(c: Ctx) {
  return {
    projects: await c.docs.list<Project>("projects"),
    tasks: await c.docs.list<Task>("tasks"),
    payments: await c.docs.list<Payment>("payments"),
    expenses: await c.docs.list<Expense>("expenses"),
    blocks: await c.docs.list<CalendarBlock>("blocks"),
    members: await c.docs.list<Member>("members"),
  };
}
export type Snap = ReturnType<typeof snapshot>;

export const getProject = async (c: Ctx, id: string) => await c.docs.get<Project>("projects", id) ?? (() => { throw notFound("Project not found"); })();
export const getMember = (c: Ctx, id: string) => c.docs.get<Member>("members", id);
export const getLead = async (c: Ctx, id: string) => await c.docs.get<Lead>("leads", id) ?? (() => { throw notFound("Lead not found"); })();
export const getProposal = async (c: Ctx, id: string) => await c.docs.get<Proposal>("proposals", id) ?? (() => { throw notFound("Proposal not found"); })();
export const getTask = async (c: Ctx, id: string) => await c.docs.get<Task>("tasks", id) ?? (() => { throw notFound("Task not found"); })();

/** Change one project inside a copy and save it back (same idea as the frontend patchProject). */
export async function patchProject(c: Ctx, id: string, fn: (p: Project) => void): Promise<Project> {
  const cur = await getProject(c, id);
  const next = structuredClone(cur);
  fn(next);
  return await c.docs.put("projects", next);
}

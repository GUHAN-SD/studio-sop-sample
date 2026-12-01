// Expenses, team payouts, finance reports and the dashboard numbers.
import { z } from "zod";
import type { Activity, AppNotification, Expense, Handover, Lead, Member, MessageLog, Project } from "../domain/types.js";
import { paymentDue, projectMoney } from "../domain/rules.js";
import { addDays } from "../lib/dates.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { parse, zDate, zId } from "../lib/validate.js";
import { uid } from "../lib/ids.js";
import { today } from "../lib/clock.js";
import { feature, getMember, log, snapshot, type Ctx } from "./ctx.js";
import { dealSummary } from "./sales.js";

export const ExpenseInput = z.object({
  projectId: zId.nullable().default(null), eventId: zId.optional(),
  category: z.string().trim().min(1).max(40), amount: z.number().positive("Amount must be more than ₹0").max(10_000_000),
  memberId: zId.optional(), note: z.string().trim().max(300).optional(), date: zDate.optional(), recurring: z.boolean().optional(),
  receipt: z.string().max(900_000).optional(), receiptName: z.string().trim().max(120).optional(), // Ch 17 Expense.receipt
});

/** Ch 13.3: a Completed project's P&L is locked — no expense can be added, changed or removed until the owner reopens it. */
export async function assertNotLocked(c: Ctx, projectId?: string | null) {
  if (!projectId) return;
  const p = await c.docs.get<Project>("projects", projectId);
  if (p?.plLocked) throw badRequest("This project is Completed — its P&L is locked. The owner can reopen it.");
}

export async function listExpenses(c: Ctx, f: { projectId?: string; status?: string; from?: string; to?: string } = {}) {
  let es = await c.docs.list<Expense>("expenses");
  if (c.user.role === "crew") es = es.filter((e) => e.memberId === c.user.memberId);
  else if (c.user.role === "editor") throw forbidden();
  if (f.projectId) es = es.filter((e) => e.projectId === f.projectId);
  if (f.status) es = es.filter((e) => e.status === f.status);
  if (f.from) es = es.filter((e) => e.date >= f.from!);
  if (f.to) es = es.filter((e) => e.date <= f.to!);
  return es;
}

export async function createExpense(c: Ctx, raw: unknown): Promise<Expense> {
  const x = parse(ExpenseInput, raw);
  const office = ["owner", "admin", "staff"].includes(c.user.role);
  if (!office) {
    // crew claim: only for a project they worked on, always starts as "submitted"
    if (c.user.role !== "crew") throw forbidden();
    if (!x.projectId) throw forbidden("Crew can claim expenses only against a project");
    const p = await c.docs.get<Project>("projects", x.projectId);
    if (!p || !p.events.some((e) => e.slots.some((s) => s.memberId === c.user.memberId))) throw forbidden("You were not on this project");
  } else if (x.projectId === null) feature(c, "finance", "Studio expenses");
  if (x.projectId && !await c.docs.get<Project>("projects", x.projectId)) throw badRequest("Project not found");
  await assertNotLocked(c, x.projectId);
  const e: Expense = { ...x, id: uid("ex"), memberId: office ? x.memberId : c.user.memberId, status: office ? "approved" : "submitted", date: x.date ?? today() };
  await c.docs.put("expenses", e);
  await log(c, "Finance", "Created", `Expense ${e.category} ₹${e.amount}${e.projectId ? "" : " (studio)"}`, "/finance");
  return e;
}
export async function setExpenseStatus(c: Ctx, id: string, status: Expense["status"]) {
  if (!["submitted", "approved", "settled"].includes(status)) throw badRequest("Unknown status");
  const e = await c.docs.get<Expense>("expenses", id);
  if (!e) throw notFound("Expense not found");
  await assertNotLocked(c, e.projectId);
  return (await c.docs.patch<Expense>("expenses", id, { status }))!;
}
export async function deleteExpense(c: Ctx, id: string) {
  const e = await c.docs.get<Expense>("expenses", id);
  if (!e) throw notFound("Expense not found");
  const own = c.user.role === "crew" && e.memberId === c.user.memberId && e.status === "submitted";
  if (c.user.role === "crew" && !own) throw forbidden();
  if (c.user.role === "editor") throw forbidden();
  await assertNotLocked(c, e.projectId);
  await c.docs.remove("expenses", id);
}

// ---------- team payouts (what each person earns for their shoots) ----------
export async function payouts(c: Ctx, f: { memberId?: string; from?: string; to?: string } = {}) {
  const memberId = c.user.role === "crew" ? c.user.memberId : f.memberId;
  const rows: { projectId: string; client: string; eventId: string; event: string; date: string; slotId: string; memberId: string; member: string; payout: number; advance: number; paid: boolean }[] = [];
  const members = new Map((await c.docs.list<Member>("members")).map((m) => [m.id, m]));
  for (const p of await c.docs.list<Project>("projects")) for (const e of p.events) {
    if (e.cancelled || (f.from && e.date < f.from) || (f.to && e.date > f.to)) continue;
    for (const s of e.slots) if (s.memberId && (!memberId || s.memberId === memberId))
      rows.push({ projectId: p.id, client: p.clientName, eventId: e.id, event: e.name, date: e.date, slotId: s.id, memberId: s.memberId, member: members.get(s.memberId)?.name ?? "—", payout: s.payout, advance: s.advance, paid: !!s.paid });
  }
  rows.sort((a, b) => b.date.localeCompare(a.date));
  return { rows, total: rows.reduce((a, r) => a + r.payout, 0), paid: rows.filter((r) => r.paid).reduce((a, r) => a + r.payout, 0), due: rows.filter((r) => !r.paid).reduce((a, r) => a + r.payout, 0) };
}
export async function markPayout(c: Ctx, projectId: string, eventId: string, slotId: string, paid: boolean) {
  const p = await c.docs.get<Project>("projects", projectId);
  const sl = p?.events.find((e) => e.id === eventId)?.slots.find((s) => s.id === slotId);
  if (!p || !sl) throw notFound("Slot not found");
  if (!sl.memberId) throw badRequest("Nobody is assigned to this slot");
  const next = structuredClone(p);
  next.events.find((e) => e.id === eventId)!.slots.find((s) => s.id === slotId)!.paid = paid;
  await c.docs.put("projects", next);
  await log(c, "Finance", "Updated", `Payout to ${(await getMember(c, sl.memberId))?.name} marked ${paid ? "paid" : "unpaid"}`, "/finance");
  return next;
}

// ---------- reports ----------
export async function financeReport(c: Ctx, f: { from?: string; to?: string } = {}) {
  feature(c, "finance", "Finance & reports");
  const from = f.from ?? addDays(today(), -180), to = f.to ?? today();
  const snap = await snapshot(c);
  const inRange = (d: string) => d >= from && d <= to;
  const months = new Map<string, { month: string; received: number; expenses: number; payouts: number }>();
  const bucket = (d: string) => { const m = d.slice(0, 7); if (!months.has(m)) months.set(m, { month: m, received: 0, expenses: 0, payouts: 0 }); return months.get(m)!; };
  let received = 0, expenses = 0, payoutsTotal = 0;
  for (const pay of snap.payments) if (inRange(pay.date)) { const v = pay.type === "refund" ? -pay.amount : pay.amount; received += v; bucket(pay.date).received += v; }
  for (const e of snap.expenses) if (e.status !== "submitted" && inRange(e.date)) { expenses += e.amount; bucket(e.date).expenses += e.amount; }
  for (const p of snap.projects) for (const ev of p.events) if (!ev.cancelled && inRange(ev.date)) for (const s of ev.slots) if (s.memberId) { payoutsTotal += s.payout; bucket(ev.date).payouts += s.payout; }
  const active = snap.projects.filter((p) => p.state !== "archived" && p.stage !== "cancelled");
  const perProject = active.map((p) => { const m = projectMoney(snap, p); return { projectId: p.id, number: p.number, client: p.clientName, budget: m.budget, paid: m.paid, remaining: m.remaining, cost: m.cost, profit: m.profit }; });
  return {
    from, to, received, expenses, payouts: payoutsTotal, profit: received - expenses - payoutsTotal,
    outstanding: perProject.reduce((a, r) => a + Math.max(0, r.remaining), 0),
    byMonth: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
    projects: perProject.sort((a, b) => b.remaining - a.remaining),
  };
}

// ---------- dashboard ----------
export async function dashboard(c: Ctx) {
  const t = today();
  const snap = await snapshot(c);
  const leads = await c.docs.list<Lead>("leads");
  const active = snap.projects.filter((p) => p.state === "active" && p.stage !== "cancelled");
  const weekEnd = addDays(t, 6);
  const upcoming = active.flatMap((p) => p.events.filter((e) => !e.cancelled && e.date >= t && e.date <= addDays(t, 14)).map((e) => ({
    projectId: p.id, client: p.clientName, eventId: e.id, name: e.name, date: e.date, callTime: e.callTime, venue: e.venue, emptySlots: e.slots.filter((s) => !s.memberId).length,
  }))).sort((a, b) => (a.date + (a.callTime ?? "")).localeCompare(b.date + (b.callTime ?? ""))).slice(0, 15);
  const month = t.slice(0, 7);
  return {
    today: t,
    leads: { new: leads.filter((l) => l.status === "new").length, notAttended: leads.filter((l) => l.status === "not_attended").length, followUpsToday: leads.filter((l) => l.followUpAt && l.followUpAt <= t && !["lost", "proposal"].includes(l.status)).length },
    sales: await dealSummary(c),
    projects: {
      active: active.length, completed: snap.projects.filter((p) => p.state === "completed").length,
      shootsThisWeek: active.reduce((a, p) => a + p.events.filter((e) => !e.cancelled && e.date >= t && e.date <= weekEnd).length, 0),
      needCrew: active.filter((p) => p.events.some((e) => !e.cancelled && e.date >= t && e.slots.some((s) => !s.memberId))).length,
    },
    money: {
      paymentsDue: active.filter((p) => paymentDue(snap, p)).length,
      outstanding: active.reduce((a, p) => a + Math.max(0, projectMoney(snap, p).remaining), 0),
      receivedThisMonth: snap.payments.filter((p) => p.date.startsWith(month)).reduce((a, p) => a + (p.type === "refund" ? -p.amount : p.amount), 0),
    },
    tasks: { toEdit: snap.tasks.filter((x) => x.status === "to_edit").length, editing: snap.tasks.filter((x) => x.status === "editing").length, ready: snap.tasks.filter((x) => x.status === "ready").length, changes: snap.tasks.filter((x) => x.status === "changes").length },
    footageWaiting: (await c.docs.list<Handover>("handovers")).filter((h) => h.status === "received").length,
    upcoming,
    unreadNotifications: (await c.docs.list<AppNotification>("notifications")).filter((n) => !n.read).length,
  };
}

// ---------- notifications / activity / messages ----------
export const listNotifications = async (c: Ctx, limit = 100) => (await c.docs.list<AppNotification>("notifications")).slice(0, limit);
export async function markAllRead(c: Ctx) { for (const n of await c.docs.list<AppNotification>("notifications")) if (!n.read) await c.docs.put("notifications", { ...n, read: true }); }
export const listActivity = async (c: Ctx, limit = 200) => (await c.docs.list<Activity>("activities")).slice(0, limit);
export async function listMessages(c: Ctx, f: { projectId?: string; limit?: number } = {}) {
  const ms = await c.docs.list<MessageLog>("messages");
  return (f.projectId ? ms.filter((m) => m.projectId === f.projectId) : ms).slice(0, f.limit ?? 200);
}
export async function markMessage(c: Ctx, id: string, status: MessageLog["status"]) {
  if (!["queued", "sent", "failed"].includes(status)) throw badRequest("Unknown status");
  const m = await c.docs.get<MessageLog>("messages", id);
  if (!m) throw notFound("Message not found");
  return (await c.docs.patch<MessageLog>("messages", id, { status }))!; // "sent" = owner tapped the wa.me link
}

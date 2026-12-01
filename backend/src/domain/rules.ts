// Pure business rules (no database). The same rules the frontend store applies, now enforced on the server.
import type { Business, CalendarBlock, Deliverable, DeliverableKind, Expense, Member, Payment, Project, ProjectDeliverable, ProjectEvent, Task } from "./types.js";
import { addDays } from "../lib/dates.js";
import { rupee } from "../lib/dates.js";
import { today as istToday } from "../lib/clock.js";

const toMin = (t?: string) => { if (!t) return null; const [h, m] = t.split(":").map(Number); return h * 60 + m; };

/** Two shoots overlap if same date and their time ranges cross (no time = whole day). */
export const shootsOverlap = (a: ProjectEvent, b: ProjectEvent) => {
  if (a.date !== b.date) return false;
  const as = toMin(a.callTime) ?? 0, ae = toMin(a.endTime) ?? 24 * 60, bs = toMin(b.callTime) ?? 0, be = toMin(b.endTime) ?? 24 * 60;
  return as < be && bs < ae;
};

export type Tone = "green" | "amber" | "red" | "grey";
/** Is this member free for this shoot? red = time clash, grey = leave, amber = another shoot same day, green = free. */
export const availability = (s: { projects: Project[]; blocks: CalendarBlock[] }, memberId: string, projectId: string, ev: ProjectEvent): { tone: Tone; note: string } => {
  const block = s.blocks.find((b) => b.memberId === memberId && b.start <= ev.date && b.end >= ev.date);
  if (block) return { tone: "grey", note: `On leave / blocked: ${block.title}` };
  let sameDay: string | null = null;
  for (const p of s.projects) {
    if (p.state === "archived" || p.stage === "cancelled") continue;
    for (const e of p.events) {
      if (e.cancelled || (p.id === projectId && e.id === ev.id)) continue;
      if (!e.slots.some((sl) => sl.memberId === memberId)) continue;
      if (shootsOverlap(e, ev)) return { tone: "red", note: `Busy: ${e.name} — ${p.clientName} (${e.callTime || "all day"}${e.endTime ? `–${e.endTime}` : ""})` };
      if (e.date === ev.date) sameDay = `Also on ${e.name} — ${p.clientName} at ${e.callTime || "?"}`;
    }
  }
  return sameDay ? { tone: "amber", note: sameDay } : { tone: "green", note: "Free" };
};

export const projectMoney = (s: { payments: Payment[]; expenses: Expense[] }, p: Project) => {
  const budget = p.budget + p.changes.reduce((a, c) => a + c.delta, 0);
  const paid = s.payments.filter((x) => x.projectId === p.id).reduce((a, x) => a + (x.type === "refund" ? -x.amount : x.amount), 0);
  const expenses = s.expenses.filter((e) => e.projectId === p.id && e.status !== "submitted").reduce((a, e) => a + e.amount, 0);
  const payouts = p.events.flatMap((e) => e.slots).filter((sl) => sl.memberId).reduce((a, sl) => a + sl.payout, 0);
  const cost = expenses + payouts;
  const remaining = budget - paid;
  return { budget, paid, expenses, payouts, cost, profit: budget - cost, remaining, progress: budget > 0 ? Math.min(1, paid / budget) : 0, status: (paid <= 0 ? "pending" : remaining <= 0 ? "paid" : "partial") as "pending" | "partial" | "paid" };
};

/** Why a project cannot move to Completed yet (empty = it can). */
export const completionBlockers = (s: { payments: Payment[]; expenses: Expense[]; tasks: Task[] }, p: Project, today = istToday()) => {
  const out: string[] = [];
  const pending = p.events.filter((e) => !e.cancelled && e.date >= today);
  if (pending.length) out.push(`${pending.length} shoot${pending.length > 1 ? "s" : ""} not done`);
  const open = s.tasks.filter((t) => t.projectId === p.id && t.status !== "done");
  if (open.length) out.push(`${open.length} editing task${open.length > 1 ? "s" : ""} not approved`);
  const undelivered = p.deliverables.filter((d) => d.status !== "delivered");
  if (undelivered.length) out.push(`${undelivered.length} deliverable${undelivered.length > 1 ? "s" : ""} not delivered`); // Ch 13.3
  const bal = projectMoney(s, p).remaining;
  if (bal > 0) out.push(`balance ${rupee(bal)} pending`);
  return out;
};

/** Ch 13.3: hard items (albums, frames, calendars, pen drive / hard disk) are handed over; the rest go as digital links. */
export const isHardDeliverable = (d: Pick<ProjectDeliverable, "kind" | "name" | "mode">) => d.kind === "album" || d.kind === "frame" || /album|frame|calendar|pen ?drive|hard ?disk|ssd|print/i.test(`${d.name} ${d.mode ?? ""}`);
/** Payment link for a milestone. Demo format — replace with the payment gateway's link when it is switched on (spec ch. 16, optional). */
export const payLinkOf = (_b: Pick<Business, "upi">, p: Pick<Project, "number">, label: string) => `https://rzp.io/l/${p.number.toLowerCase()}-${label.toLowerCase().replace(/\W+/g, "")}`;

/** When the balance should be asked for, based on the project's Final payment due choice. */
export const finalDueDate = (s: { tasks: Task[] }, p: Project, today = istToday()): string | null => {
  const dates = p.events.filter((e) => !e.cancelled).map((e) => e.date).sort();
  if (!dates.length) return null;
  if (p.finalDue === "shoot_day") return dates[0];
  if (p.finalDue === "after_shoot") return addDays(dates[dates.length - 1], 3);
  const tasks = s.tasks.filter((t) => t.projectId === p.id);
  return tasks.length && tasks.every((t) => t.status === "done") ? today : null;
};

export const paymentDue = (s: { payments: Payment[]; expenses: Expense[]; tasks: Task[] }, p: Project, today = istToday()) => {
  const m = projectMoney(s, p);
  if (m.remaining <= 0) return false;
  if (p.advance?.status === "pending" && (p.advance.expectedDate ?? today) <= today) return true;
  const due = finalDueDate(s, p, today);
  return !!due && due <= today;
};

export type DayStatus = "free" | "partial" | "booked" | "rework" | "blocked" | "tentative";
/** Day status for the team availability grid. */
export const memberDay = (s: { projects: Project[]; tasks: Task[]; blocks: CalendarBlock[] }, m: Member, date: string): { status: DayStatus; work: { label: string; projectId?: string }[] } => {
  const work: { label: string; projectId?: string }[] = [];
  let shoots = 0;
  for (const p of s.projects) if (p.state !== "archived" && p.stage !== "cancelled") for (const e of p.events) if (e.date === date && !e.cancelled) for (const sl of e.slots) if (sl.memberId === m.id) {
    shoots++;
    work.push({ label: `${e.callTime ? e.callTime + " · " : ""}${e.name} — ${p.clientName}`, projectId: p.id });
  }
  const block = s.blocks.find((b) => b.memberId === m.id && b.start <= date && b.end >= date);
  if (block) work.push({ label: `Blocked · ${block.title}` });
  const active = s.tasks.filter((t) => t.editorId === m.id && t.start && t.due && t.start <= date && t.due >= date && ["to_edit", "editing", "changes"].includes(t.status));
  let rework = false;
  for (const t of active) { if (t.status === "changes") rework = true; work.push({ label: `${t.status === "changes" ? "Changes" : "Edit"} · ${t.title}`, projectId: t.projectId }); }
  if (block) return { status: "blocked", work };
  if (shoots > 1) return { status: "tentative", work };
  if (shoots) return { status: "booked", work };
  if (rework) return { status: "rework", work };
  if (active.length >= Math.max(1, m.capacity >= 4 ? 2 : m.capacity)) return { status: "booked", work };
  if (active.length > 0) return { status: "partial", work };
  return { status: "free", work };
};

export const kindFor = (d: Deliverable): { kind: DeliverableKind; units: number; unitLabel: string; name: string } | null => {
  if (d.id === "d_album") return { kind: "album", units: 40, unitLabel: "Sheet", name: "Album design" };
  if (d.id === "d_frame") return { kind: "frame", units: 2, unitLabel: "Frame", name: "Frames" };
  if (d.id === "d_photos") return { kind: "photo", units: 8, unitLabel: "Batch", name: "Colour edit — all photos" };
  if (d.id === "d_full") return { kind: "video", units: 1, unitLabel: "Event", name: "Traditional video" };
  if (d.id === "d_teaser") return { kind: "highlight", units: 1, unitLabel: "Film", name: "Candid highlight / teaser" };
  return null;
};

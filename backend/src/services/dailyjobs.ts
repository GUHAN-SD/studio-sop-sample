// Chapter 14.2 / 15 scheduled work (idempotent — safe to run every few minutes):
//  recurring overheads · lead follow-up lists · hand-over overdue · task due soon · payment milestone due.
import type { Expense, Handover, Lead, Member, Project, Task } from "../domain/types.js";
import { payLinkOf } from "../domain/rules.js";
import { addDays, daysBetween, dShort, rupee } from "../lib/dates.js";
import { uid } from "../lib/ids.js";
import { publicUrl, log, message, notify, patchProject, type Ctx } from "./ctx.js";

export interface ChapterJobResult { recurring: number; followUps: number; overdue: number; dueSoon: number; milestones: number }

export async function runChapterJobs(c: Ctx, day: string, firstRunToday: boolean): Promise<ChapterJobResult> {
  const out: ChapterJobResult = { recurring: 0, followUps: 0, overdue: 0, dueSoon: 0, milestones: 0 };
  const members = await c.docs.list<Member>("members");
  const projects = await c.docs.list<Project>("projects");

  // Ch 14.2 recurring overheads create their monthly entry automatically (day capped at 28 so every month has it)
  const expenses = await c.docs.list<Expense>("expenses");
  const cur = day.slice(0, 7);
  for (const e of expenses.filter((x) => x.recurring && !x.projectId && !x.recurringOf)) {
    let [y, m] = [Number(e.date.slice(0, 4)), Number(e.date.slice(5, 7))];
    for (let i = 0; i < 36; i++) {
      m++; if (m > 12) { m = 1; y++; }
      const mo = `${y}-${String(m).padStart(2, "0")}`;
      if (mo > cur) break;
      if (expenses.some((x) => x.recurringOf === e.id && x.date.startsWith(mo))) continue;
      const copy: Expense = { ...e, id: uid("ex"), date: `${mo}-${String(Math.min(28, Number(e.date.slice(8, 10)))).padStart(2, "0")}`, recurringOf: e.id, recurring: false, status: "settled" };
      await c.docs.put("expenses", copy); expenses.push(copy); out.recurring++;
    }
  }

  if (firstRunToday) {
    // Ch 15 lead follow-ups due today → each telecaller gets the daily list (in-app + WhatsApp summary)
    const due = (await c.docs.list<Lead>("leads")).filter((l) => l.followUpAt && l.followUpAt.slice(0, 10) <= day && !["lost", "proposal"].includes(l.status) && !projects.some((p) => p.leadId === l.id));
    const by = new Map<string, Lead[]>();
    for (const l of due) by.set(l.telecallerId ?? "", [...(by.get(l.telecallerId ?? "") ?? []), l]);
    for (const [tid, ls] of by) {
      const m = members.find((x) => x.id === tid);
      await notify(c, `${m ? m.name + ": " : ""}${ls.length} lead follow-up${ls.length > 1 ? "s" : ""} due today`, "/lead-list");
      if (m?.phone) await message(c, { to: m.phone, toName: m.name, template: "followup_daily", text: `Follow-ups due today (${ls.length}): ${ls.slice(0, 15).map((l) => `${l.name} ${l.phone}`).join("; ")}` });
      out.followUps++;
    }
    // Ch 15 hand-over overdue → admin (crew name, event, hours late). Hand-over is due the morning after the shoot.
    const handovers = await c.docs.list<Handover>("handovers");
    for (const p of projects) {
      if (p.state !== "active" || p.stage === "cancelled") continue;
      for (const ev of p.events.filter((e) => !e.cancelled && e.date < day)) for (const sl of ev.slots.filter((x) => x.memberId && x.status !== "declined")) {
        if (handovers.some((h) => h.projectId === p.id && h.eventId === ev.id && h.memberId === sl.memberId)) continue;
        const hrs = daysBetween(addDays(ev.date, 1), day) * 24 + 24;
        await notify(c, `Hand-over overdue: ${members.find((x) => x.id === sl.memberId)?.name ?? "Crew"} · ${p.clientName} — ${ev.name} · about ${hrs}h late`, "/handover");
        out.overdue++;
      }
    }
  }

  // Ch 15 editor task due soon (within 2 days)
  for (const t of await c.docs.list<Task>("tasks")) {
    if (t.status === "done" || !t.due || !t.editorId || t.dueRemindedOn || t.due > addDays(day, 2) || t.due < day) continue;
    const m = members.find((x) => x.id === t.editorId);
    if (m) await message(c, { projectId: t.projectId, to: m.phone, toName: m.name, template: "task_due_soon", text: `Due soon: "${t.title}" — due ${dShort(t.due)}. Source: ${(t.footageLinks ?? [])[0] ?? t.sourceLink ?? "—"}` });
    await c.docs.patch<Task>("tasks", t.id, { dueRemindedOn: day });
    out.dueSoon++;
  }

  // Ch 15 payment milestone due → client + admin, once per day per milestone
  for (const p of projects) {
    if (p.state !== "active" || p.stage === "cancelled") continue;
    for (const r of p.schedule) {
      if (r.status === "paid" || r.due > day || r.notifiedOn === day || r.amount <= 0) continue;
      await message(c, { projectId: p.id, to: p.clientPhone, toName: p.clientName, template: "milestone_due", text: `Hi ${p.clientName}, ${r.label}: ${rupee(r.amount)} was due on ${dShort(r.due)}. Pay here: ${payLinkOf(c.studio.business, p, r.label)} — ${c.studio.brand.name}` });
      await notify(c, `${p.clientName}: ${r.label} ${rupee(r.amount)} due ${dShort(r.due)}`, `/projects/${p.id}?tab=money`);
      await patchProject(c, p.id, (x) => { const q = x.schedule.find((z) => z.id === r.id); if (q) q.notifiedOn = day; });
      out.milestones++;
    }
  }

  if (out.recurring) await log(c, "Finance", "Created", `${out.recurring} recurring overhead entr${out.recurring > 1 ? "ies" : "y"} added`, "/finance");
  return out;
}

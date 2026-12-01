// Projects, shoots and team assignment (calendar rules: no double-booking, leave blocks, same-date multi-shoot).
import { z } from "zod";
import type { CalendarBlock, CrewSlot, FinalDue, Member, Project, ProjectEvent, ProjectStage, Task } from "../domain/types.js";
import { availability, completionBlockers, finalDueDate, memberDay, paymentDue, projectMoney } from "../domain/rules.js";
import { addDays, dShort } from "../lib/dates.js";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { parse, zDate, zId, zTime } from "../lib/validate.js";
import { uid } from "../lib/ids.js";
import { nowIso, today } from "../lib/clock.js";
import { tx } from "../db/connection.js";
import { dropPublicTokensFor } from "../db/repo.js";
import { log, notify, getMember, getProject, patchProject, snapshot, type Ctx } from "./ctx.js";
import { cancelOneShoot, cancelProjectShoots, syncProject } from "./wasync.js";
import { rupee } from "../lib/dates.js";
import type { Payment, Handover, Expense, Proposal } from "../domain/types.js";

// ---------- read ----------
export async function listProjects(c: Ctx, f: { state?: string; q?: string } = {}) {
  let ps = await c.docs.list<Project>("projects");
  if (f.state) ps = ps.filter((p) => p.state === f.state);
  if (f.q) { const q = f.q.toLowerCase(); ps = ps.filter((p) => p.clientName.toLowerCase().includes(q) || p.number.toLowerCase().includes(q) || p.clientPhone.includes(q)); }
  const snap = await snapshot(c);
  return ps.map((p) => ({ ...p, money: projectMoney(snap, p), paymentDue: paymentDue(snap, p) }));
}
export async function projectDetail(c: Ctx, id: string) {
  const p = await getProject(c, id);
  const snap = await snapshot(c);
  return {
    ...p,
    money: projectMoney(snap, p),
    blockers: completionBlockers(snap, p),
    finalDueDate: finalDueDate(snap, p),
    paymentDue: paymentDue(snap, p),
    payments: snap.payments.filter((x) => x.projectId === id),
    tasks: snap.tasks.filter((t) => t.projectId === id),
    handovers: (await c.docs.list<Handover>("handovers")).filter((h) => h.projectId === id),
  };
}

// ---------- project fields ----------
const Patch = z.object({
  clientName: z.string().trim().min(1).max(120).optional(),
  clientPhone: z.string().trim().min(10).max(20).optional(),
  clientEmail: z.string().trim().email().or(z.literal("")).optional(),
  expectedDelivery: zDate.optional(),
  equipment: z.array(z.object({ id: zId.optional(), name: z.string().trim().min(1).max(80), qty: z.number().int().min(1).max(999) })).max(100).optional(),
  contract: z.object({ status: z.enum(["not_started", "sent", "signed"]), link: z.string().trim().max(500) }).optional(),
  physical: z.array(z.object({ id: zId.optional(), item: z.string().trim().min(1).max(80), status: z.enum(["pending", "ready", "handed", "couriered"]) })).max(50).optional(),
  steps: z.array(z.object({ id: zId, done: z.boolean(), date: zDate.optional() })).optional(),
}).strict();

export async function updateProject(c: Ctx, id: string, raw: unknown) {
  const x = parse(Patch, raw);
  const p = await patchProject(c, id, (pr) => {
    if (x.clientName !== undefined) pr.clientName = x.clientName;
    if (x.clientPhone !== undefined) pr.clientPhone = x.clientPhone;
    if (x.clientEmail !== undefined) pr.clientEmail = x.clientEmail || undefined;
    if (x.expectedDelivery !== undefined) pr.expectedDelivery = x.expectedDelivery;
    if (x.equipment) pr.equipment = x.equipment.map((e) => ({ id: e.id ?? uid("eq"), name: e.name, qty: e.qty }));
    if (x.contract) pr.contract = x.contract;
    if (x.physical) pr.physical = x.physical.map((e) => ({ id: e.id ?? uid("ph"), item: e.item, status: e.status }));
    if (x.steps) for (const s of x.steps) { const st = pr.steps.find((y) => y.id === s.id); if (st) { st.done = s.done; if (s.date) st.date = s.date; } }
  });
  if (x.clientName || x.clientPhone) await syncProject(c, p, false); // reminders show the client name
  return p;
}

/** Extra work agreed after booking (album upgrade, extra hours). Adds to the project total; delta may be negative (discount). */
export async function addChange(c: Ctx, id: string, raw: unknown) {
  const x = parse(z.object({ desc: z.string().trim().min(2).max(200), delta: z.number().int().min(-10_000_000).max(10_000_000), date: zDate.optional() }), raw);
  const p = await getProject(c, id);
  const snap = await snapshot(c);
  const m = projectMoney(snap, p);
  if (m.budget + x.delta < m.paid) throw badRequest(`Total can't go below what is already paid (${rupee(m.paid)})`);
  const next = await patchProject(c, id, (pr) => { pr.changes.push({ id: uid("ch"), desc: x.desc, delta: x.delta, date: x.date ?? today() }); });
  await log(c, "Projects", "Updated", `Change on ${p.clientName}: ${x.desc} (${x.delta >= 0 ? "+" : ""}${rupee(x.delta)})`, `/projects/${id}?tab=money`);
  return next;
}

export async function setStage(c: Ctx, id: string, stage: ProjectStage) {
  const p = await getProject(c, id);
  if (!["booked", "in_progress", "post", "ready_for_print", "delivered", "closed", "cancelled"].includes(stage)) throw badRequest("Unknown stage");
  if (stage === "closed") throw badRequest("Use Move to Completed to close a project");
  const next = await patchProject(c, id, (x) => { x.stage = stage; });
  if (stage === "cancelled") await cancelProjectShoots(c, p);
  else if (p.stage === "cancelled") await syncProject(c, next, false); // un-cancel: bring reminders back
  await log(c, "Projects", "Updated", `${p.clientName} stage → ${stage}`, `/projects/${id}`);
  return next;
}
export async function setFinalDue(c: Ctx, id: string, f: FinalDue) {
  if (!["shoot_day", "after_shoot", "after_editing"].includes(f)) throw badRequest("Unknown option");
  const p = await patchProject(c, id, (x) => { x.finalDue = f; });
  await log(c, "Projects", "Updated", `Final payment due set to ${f.replace("_", " ")}`, `/projects/${id}`);
  return p;
}

/** Returns the project, or throws with every reason it is not finished yet. */
export async function moveToCompleted(c: Ctx, id: string) {
  const p = await getProject(c, id);
  const why = completionBlockers(await snapshot(c), p);
  if (why.length) throw badRequest(why.join(" · "));
  const next = await patchProject(c, id, (x) => { x.state = "completed"; x.completedAt = nowIso(); x.stage = "closed"; x.plLocked = true; }); // Ch 13.3: P&L locked
  await log(c, "Projects", "Updated", `${p.clientName} moved to Completed`, "/projects?tab=completed");
  return next;
}
export async function archiveProject(c: Ctx, id: string) {
  const p = await getProject(c, id);
  const next = await patchProject(c, id, (x) => { x.state = "archived"; });
  await cancelProjectShoots(c, p); // archived projects send no reminders
  await log(c, "Projects", "Updated", `Archived ${p.clientName}`, "/projects?tab=archive");
  return next;
}
export async function restoreProject(c: Ctx, id: string) {
  const p = await getProject(c, id);
  const state = completionBlockers(await snapshot(c), p).length ? "active" : "completed";
  const next = await patchProject(c, id, (x) => { x.state = state; });
  await syncProject(c, next, false);
  await log(c, "Projects", "Updated", `Restored ${p.clientName} from Archive`, "/projects");
  return next;
}
/** Permanent delete: the project and everything that hangs off it. */
export async function deleteProject(c: Ctx, id: string) {
  const p = await c.docs.get<Project>("projects", id);
  if (!p) return;
  await tx(async () => {
    await cancelProjectShoots(c, p);
    await c.docs.remove("projects", id);
    await c.docs.removeWhere<Payment>("payments", (x) => x.projectId === id);
    await c.docs.removeWhere<Task>("tasks", (x) => x.projectId === id);
    await c.docs.removeWhere<Handover>("handovers", (x) => x.projectId === id);
    await c.docs.removeWhere<Expense>("expenses", (x) => x.projectId === id);
    for (const pr of await c.docs.list<Proposal>("proposals")) if (pr.projectId === id) await c.docs.put("proposals", { ...pr, projectId: undefined });
    await dropPublicTokensFor(c.studio.id, id);
  });
  await log(c, "Projects", "Deleted", `Deleted ${p.clientName || p.number} and all its shoots, payments and tasks`, "/projects");
}

// ---------- shoots ----------
const SlotIn = z.object({ id: zId.optional(), roleId: zId, memberId: zId.optional(), status: z.enum(["empty", "tentative", "accepted", "declined"]).optional(), payout: z.number().min(0).max(1_000_000).optional(), advance: z.number().min(0).max(1_000_000).optional() });
export const ShootInput = z.object({
  id: zId.optional(),
  name: z.string().trim().min(1, "Shoot type is required").max(80),
  date: zDate,
  callTime: zTime.or(z.literal("")).optional(),
  endTime: zTime.or(z.literal("")).optional(),
  venue: z.string().trim().max(200).optional(),
  mapUrl: z.string().trim().max(500).optional(),
  addOns: z.array(z.string().trim().max(60)).max(20).optional(),
  slots: z.array(SlotIn).max(30).optional(),
  crewHeadId: zId.optional(),
  cashFunding: z.number().min(0).max(1_000_000).optional(),
});

export async function saveShoot(c: Ctx, projectId: string, raw: unknown) {
  const input = parse(ShootInput, raw);
  return await tx(async () => {
    const p = await getProject(c, projectId);
    if (p.state === "archived" || p.stage === "cancelled") throw badRequest("This project is closed. Restore it first.");
    if (input.callTime && input.endTime && input.endTime <= input.callTime) throw badRequest("End time must be after start time");
    const existing = input.id ? p.events.find((e) => e.id === input.id) : undefined;
    const dates = new Set(p.events.filter((e) => e.id !== existing?.id && !e.cancelled).map((e) => e.date));
    dates.add(input.date);
    if (dates.size > 10) throw badRequest("A project can have shoots on up to 10 different dates");
    const crewRoleIds = new Set((await c.docs.list<{ id: string }>("crewRoles")).map((r) => r.id));
    const members = new Map((await c.docs.list<Member>("members")).map((m) => [m.id, m]));
    const slots: CrewSlot[] = (input.slots ?? existing?.slots ?? []).map((s) => {
      if (!crewRoleIds.has(s.roleId)) throw badRequest("Unknown crew role");
      const prev = existing?.slots.find((x) => x.id === ("id" in s ? s.id : undefined));
      const slot: CrewSlot = { id: ("id" in s && s.id) || uid("s"), roleId: s.roleId, memberId: s.memberId, status: s.memberId ? ((s as { status?: CrewSlot["status"] }).status ?? prev?.status ?? "accepted") : "empty", payout: (s as { payout?: number }).payout ?? prev?.payout ?? 0, advance: (s as { advance?: number }).advance ?? prev?.advance ?? 0, paid: prev?.paid };
      if (slot.memberId) { const m = members.get(slot.memberId); if (!m || m.status === "inactive" || !m.isCrew) throw badRequest("Only active crew members can be assigned"); }
      return slot;
    });
    const ids = slots.map((s) => s.memberId).filter(Boolean);
    if (new Set(ids).size !== ids.length) throw badRequest("A person can be in only one role per shoot");
    const ev: ProjectEvent = { id: existing?.id ?? input.id ?? uid("e"), name: input.name, date: input.date, callTime: input.callTime ?? "", endTime: input.endTime ?? "", venue: input.venue, mapUrl: input.mapUrl, addOns: input.addOns ?? existing?.addOns, slots, crewHeadId: input.crewHeadId ?? existing?.crewHeadId, cashFunding: input.cashFunding ?? existing?.cashFunding, cancelled: existing?.cancelled };
    const snap = await snapshot(c);
    for (const sl of ev.slots) if (sl.memberId) {
      const av = availability(snap, sl.memberId, projectId, ev);
      if (av.tone === "red" || av.tone === "grey") throw conflict(`${members.get(sl.memberId)?.name ?? "A team member"}: ${av.note}. Change the time or the person first.`);
    }
    const next = await patchProject(c, projectId, (x) => {
      if (!existing) x.steps.splice(Math.max(1, x.steps.length - 1), 0, { id: uid("st"), label: `Shoot — ${ev.name}`, date: ev.date, done: false });
      else { const st = x.steps.find((y) => y.label === `Shoot — ${existing.name}`); if (st) { st.label = `Shoot — ${ev.name}`; st.date = ev.date; } }
      x.events = existing ? x.events.map((e) => (e.id === ev.id ? ev : e)) : [...x.events, ev];
      x.events.sort((a, b) => (a.date + (a.callTime ?? "")).localeCompare(b.date + (b.callTime ?? "")));
    });
    // shoot moved to another day: editing tasks tied to it move with it
    if (existing && existing.date !== ev.date) for (const t of await c.docs.list<Task>("tasks")) if (t.eventId === ev.id && t.status === "upcoming") await c.docs.patch<Task>("tasks", t.id, { start: undefined });
    await syncProject(c, next, true);
    await log(c, "Calendar", existing ? "Updated" : "Created", `${existing ? "Updated" : "Added"} shoot ${ev.name} for ${p.clientName} on ${dShort(ev.date)}`, `/projects/${projectId}?tab=shoots`);
    return { project: next, event: ev };
  });
}

export async function cancelShoot(c: Ctx, projectId: string, eventId: string) {
  const p = await getProject(c, projectId);
  const ev = p.events.find((e) => e.id === eventId);
  if (!ev) throw notFound("Shoot not found");
  await tx(async () => {
    await patchProject(c, projectId, (x) => { x.events = x.events.filter((e) => e.id !== eventId); });
    await cancelOneShoot(c, p, ev);
    await c.docs.removeWhere<Task>("tasks", (t) => t.eventId === eventId && t.status === "upcoming");
    await c.docs.removeWhere<Handover>("handovers", (x) => x.projectId === projectId && x.eventId === eventId);
  });
  await log(c, "Calendar", "Deleted", `Removed shoot ${ev.name} for ${p.clientName}; team and reminders released`, `/projects/${projectId}`);
}

export async function addRole(c: Ctx, projectId: string, eventId: string, roleId: string) {
  const r = await c.docs.get<{ id: string; payout: number }>("crewRoles", roleId);
  if (!r) throw badRequest("Unknown crew role");
  return await patchProject(c, projectId, (p) => {
    const ev = p.events.find((e) => e.id === eventId);
    if (!ev) throw notFound("Shoot not found");
    ev.slots.push({ id: uid("s"), roleId, status: "empty", payout: r.payout ?? 0, advance: 0 });
  });
}
export async function removeRole(c: Ctx, projectId: string, eventId: string, slotId: string) {
  const p = await patchProject(c, projectId, (x) => { const e = x.events.find((y) => y.id === eventId); if (!e) throw notFound("Shoot not found"); e.slots = e.slots.filter((s) => s.id !== slotId); });
  await syncProject(c, p, false);
  return p;
}

export async function assignSlot(c: Ctx, projectId: string, eventId: string, slotId: string, memberId?: string) {
  return await tx(async () => {
    const p = await getProject(c, projectId);
    const ev = p.events.find((e) => e.id === eventId);
    if (!ev) throw notFound("Shoot not found");
    if (!ev.slots.some((s) => s.id === slotId)) throw notFound("Slot not found");
    let m: Member | undefined;
    if (memberId) {
      m = await getMember(c, memberId);
      if (!m || m.status === "inactive") throw badRequest("This team member is not active");
      if (!m.isCrew) throw badRequest("This person is not marked as crew");
      const av = availability(await snapshot(c), memberId, projectId, ev);
      if (av.tone === "red" || av.tone === "grey") throw conflict(av.note);
      if (ev.slots.some((sl) => sl.memberId === memberId && sl.id !== slotId)) throw conflict("Already on this shoot in another role");
    }
    const next = await patchProject(c, projectId, (x) => {
      const sl = x.events.find((e) => e.id === eventId)?.slots.find((y) => y.id === slotId);
      if (!sl) return;
      sl.memberId = memberId;
      sl.status = memberId ? "accepted" : "empty";
      if (m?.payoutFull) sl.payout = m.payoutFull;
    });
    if (m) await log(c, "Projects", "Updated", `Assigned ${m.name} to ${ev.name} for ${p.clientName} (${dShort(ev.date)})`, `/projects/${projectId}?tab=shoots`);
    await syncProject(c, next, true); // new person gets the "you are assigned" WhatsApp; removed person's reminders are cancelled
    return next;
  });
}

/** Suggest a person for every empty slot: free first, then lightest month, never someone busy or on leave. */
export async function autoAssign(c: Ctx, projectId: string, eventId: string): Promise<Record<string, string>> {
  const p = await getProject(c, projectId);
  const ev = p.events.find((e) => e.id === eventId);
  if (!ev) throw notFound("Shoot not found");
  const snap = await snapshot(c);
  const month = ev.date.slice(0, 7);
  const load = (mid: string) => snap.projects.reduce((a, x) => a + x.events.filter((e) => e.date.startsWith(month) && e.slots.some((sl) => sl.memberId === mid)).length, 0);
  const picks: Record<string, string> = {};
  const used = new Set(ev.slots.map((sl) => sl.memberId).filter(Boolean) as string[]);
  for (const sl of ev.slots) {
    if (sl.memberId) continue;
    const cands = snap.members.filter((m) => m.status !== "inactive" && m.isCrew && m.crewRoleIds.includes(sl.roleId) && !used.has(m.id))
      .map((m) => ({ m, av: availability(snap, m.id, projectId, ev) }))
      .filter((x) => x.av.tone === "green" || x.av.tone === "amber")
      .sort((a, b) => (a.av.tone === b.av.tone ? 0 : a.av.tone === "green" ? -1 : 1) || load(a.m.id) - load(b.m.id));
    if (cands[0]) { picks[sl.id] = cands[0].m.id; used.add(cands[0].m.id); }
  }
  return picks;
}
export async function applyAssignments(c: Ctx, projectId: string, eventId: string, picks: Record<string, string>) {
  return await tx(async () => { let p = await getProject(c, projectId); for (const [slotId, memberId] of Object.entries(picks)) p = await assignSlot(c, projectId, eventId, slotId, memberId); return p; });
}

/** Who is free for this shoot, for the "pick a person" list. */
export async function candidates(c: Ctx, projectId: string, eventId: string, roleId?: string) {
  const p = await getProject(c, projectId);
  const ev = p.events.find((e) => e.id === eventId);
  if (!ev) throw notFound("Shoot not found");
  const snap = await snapshot(c);
  return snap.members.filter((m) => m.status !== "inactive" && m.isCrew && (!roleId || m.crewRoleIds.includes(roleId)))
    .map((m) => ({ memberId: m.id, name: m.name, roleLabel: m.roleLabel, ...availability(snap, m.id, projectId, ev) }));
}

/** Crew accepts or declines the shoot they were given. Declining frees the slot and cancels their reminders. */
export async function respondSlot(c: Ctx, projectId: string, eventId: string, slotId: string, accept: boolean) {
  const p = await getProject(c, projectId);
  const sl = p.events.find((e) => e.id === eventId)?.slots.find((s) => s.id === slotId);
  if (!sl) throw notFound("Slot not found");
  if (c.user.role === "crew" && sl.memberId !== c.user.memberId) throw forbidden("This slot is not yours");
  if (!sl.memberId) throw badRequest("Nobody is assigned to this slot");
  const who = await getMember(c, sl.memberId);
  const next = await patchProject(c, projectId, (x) => {
    const s = x.events.find((e) => e.id === eventId)?.slots.find((y) => y.id === slotId);
    if (!s) return;
    if (accept) s.status = "accepted"; else { s.status = "empty"; s.memberId = undefined; }
  });
  if (!accept) {
    await syncProject(c, next, false);
    await notify(c, `${who?.name ?? "A team member"} declined ${p.events.find((e) => e.id === eventId)?.name} for ${p.clientName}`, `/projects/${projectId}?tab=shoots`);
  }
  return next;
}

/** Crew updates their shoot progress stage (Confirmed, Gear Ready, At Venue / Shooting, Shoot Completed). */
export async function setSlotStage(
  c: Ctx,
  projectId: string,
  eventId: string,
  slotId: string,
  stage: "confirmed" | "ready" | "on_shoot" | "shoot_done"
) {
  if (!["confirmed", "ready", "on_shoot", "shoot_done"].includes(stage)) {
    throw badRequest("Invalid shoot stage");
  }
  const p = await getProject(c, projectId);
  const ev = p.events.find((e) => e.id === eventId);
  const sl = ev?.slots.find((s) => s.id === slotId);
  if (!ev || !sl) throw notFound("Slot not found");
  if (c.user.role === "crew" && sl.memberId !== c.user.memberId) {
    throw forbidden("This slot is not yours");
  }
  if (!sl.memberId) throw badRequest("Nobody is assigned to this slot");
  const who = await getMember(c, sl.memberId);
  const now = new Date().toISOString();
  const next = await patchProject(c, projectId, (x) => {
    const s = x.events.find((e) => e.id === eventId)?.slots.find((y) => y.id === slotId);
    if (!s) return;
    s.status = "accepted";
    s.crewStage = stage;
    const rem = { ...(s.rem ?? {}) };
    if (!rem.confirmedAt) rem.confirmedAt = now;
    if ((stage === "ready" || stage === "on_shoot" || stage === "shoot_done") && !rem.readyAt) {
      rem.readyAt = now;
    }
    s.rem = rem;
  });
  if (stage === "shoot_done") {
    await notify(
      c,
      `${who?.name ?? "Crew"} completed shoot for ${p.clientName} — ${ev.name}`,
      `/projects/${projectId}?tab=shoots`
    );
  }
  return next;
}

// ---------- calendar ----------
export async function calendar(c: Ctx, from: string, to: string, memberId?: string) {
  const snap = await snapshot(c);
  const shoots = snap.projects.filter((p) => p.state !== "archived" && p.stage !== "cancelled").flatMap((p) =>
    p.events.filter((e) => !e.cancelled && e.date >= from && e.date <= to && (!memberId || e.slots.some((s) => s.memberId === memberId)))
      .map((e) => ({ projectId: p.id, client: p.clientName, eventId: e.id, name: e.name, date: e.date, callTime: e.callTime, endTime: e.endTime, venue: e.venue, team: e.slots.filter((s) => s.memberId).map((s) => ({ memberId: s.memberId!, roleId: s.roleId, status: s.status })) })));
  const blocks = snap.blocks.filter((b) => b.end >= from && b.start <= to && (!memberId || !b.memberId || b.memberId === memberId));
  return { shoots, blocks };
}
/** Day-by-day free/busy grid for the team page (max 62 days). */
export async function teamGrid(c: Ctx, from: string, days: number) {
  const n = Math.min(Math.max(1, days), 62);
  const snap = await snapshot(c);
  const dates = Array.from({ length: n }, (_, i) => addDays(from, i));
  return { dates, members: snap.members.filter((m) => m.status !== "inactive" && (m.isCrew || m.isEditor)).map((m) => ({ memberId: m.id, name: m.name, days: dates.map((d) => ({ date: d, ...memberDay(snap, m, d) })) })) };
}

const BlockIn = z.object({ type: z.enum(["personal", "blocked", "external", "travel"]), title: z.string().trim().min(1).max(100), start: zDate, end: zDate, memberId: zId.optional(), notes: z.string().trim().max(300).optional() });
export async function saveBlock(c: Ctx, raw: unknown, id?: string) {
  const b = parse(BlockIn, raw);
  if (b.end < b.start) throw badRequest("End date is before start date");
  if (b.memberId) {
    if (!await getMember(c, b.memberId)) throw badRequest("Unknown team member");
    // a leave can't be added over a shoot the person already accepted
    for (const p of await c.docs.list<Project>("projects")) if (p.state !== "archived" && p.stage !== "cancelled") for (const e of p.events)
      if (!e.cancelled && e.date >= b.start && e.date <= b.end && e.slots.some((s) => s.memberId === b.memberId)) throw conflict(`Already assigned to ${e.name} for ${p.clientName} on ${dShort(e.date)}. Reassign that shoot first.`);
  }
  const blk: CalendarBlock = { id: id ?? uid("b"), ...b };
  return await c.docs.put("blocks", blk);
}
export const deleteBlock = (c: Ctx, id: string) => c.docs.remove("blocks", id);

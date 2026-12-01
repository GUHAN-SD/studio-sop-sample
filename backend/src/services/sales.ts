// Sales flow: Leads → Proposal (validity + advance) → Mark as Booked → Project. Lost clients live in the Lost tab.
import { z } from "zod";
import type { Advance, CrewSlot, Deliverable, Lead, LeadStatus, Project, ProjectDeliverable, ProjectEvent, Proposal } from "../domain/types.js";
import { price } from "../domain/pricing.js";
import { kindFor } from "../domain/rules.js";
import { buildDeals, type Stage } from "../domain/pipeline.js";
import { addDays, dShort, isDate, rupee } from "../lib/dates.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { normPhone, parse, zDate, zId, zPhone } from "../lib/validate.js";
import { token as newToken, uid } from "../lib/ids.js";
import { stableStringify } from "../lib/json.js";
import { nowIso, today } from "../lib/clock.js";
import { tx } from "../db/connection.js";
import { addPublicToken } from "../db/repo.js";
import { getLead, getProject, getProposal, log, message, notify, patchProject, publicUrl, type Ctx } from "./ctx.js";
import { recordPayment } from "./payments.js";

// =============== LEADS ===============
const LeadEventIn = z.object({ id: zId.optional(), name: z.string().trim().min(1).max(80), date: zDate.optional(), venue: z.string().trim().max(200).optional() });
export const LeadInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  phone: zPhone,
  email: z.string().trim().email().or(z.literal("")).optional(),
  occasion: z.string().trim().min(1).max(80).default("Wedding"),
  budget: z.enum(["under_50k", "50k_1l", "1l_2l", "2l_plus", "flexible"]).default("flexible"),
  source: z.string().trim().min(1).max(60).default("Direct"),
  notes: z.string().trim().max(2000).optional(),
  events: z.array(LeadEventIn).max(20).default([]),
  followUpAt: zDate.optional(),
  telecallerId: zId.optional(),
  address: z.string().trim().max(300).optional(),
  force: z.boolean().optional(), // create even if the phone number already exists
});

export async function listLeads(c: Ctx, f: { status?: string; q?: string; stage?: string } = {}) {
  let ls = await c.docs.list<Lead>("leads");
  if (f.status) ls = ls.filter((l) => l.status === f.status);
  if (f.q) { const q = f.q.toLowerCase(); ls = ls.filter((l) => l.name.toLowerCase().includes(q) || l.phone.includes(q) || (l.email ?? "").toLowerCase().includes(q)); }
  return ls;
}

async function duplicateOf(c: Ctx, phone: string, exceptId?: string) {
  const n = normPhone(phone);
  return (await c.docs.list<Lead>("leads")).find((l) => l.id !== exceptId && l.status !== "lost" && normPhone(l.phone) === n);
}

export async function createLead(c: Ctx, raw: unknown, source?: string): Promise<Lead> {
  const { force, ...input } = parse(LeadInput, raw);
  const dup = await duplicateOf(c, input.phone);
  if (dup && !force) throw conflict(`A lead with this phone already exists: ${dup.name}. Open that lead instead.`);
  const lead: Lead = { ...input, source: source ?? input.source, email: input.email || undefined, events: input.events.map((e) => ({ ...e, id: e.id ?? uid("le") })), id: uid("l"), createdAt: nowIso(), status: "new" };
  await c.docs.put("leads", lead);
  await log(c, "Leads", "Created", `New enquiry from ${lead.name}`, "/leads");
  return lead;
}

export async function updateLead(c: Ctx, id: string, raw: unknown): Promise<Lead> {
  const cur = await getLead(c, id);
  const input = parse(LeadInput.partial(), raw);
  if (input.phone) { const dup = await duplicateOf(c, input.phone, id); if (dup && !input.force) throw conflict(`Another lead already has this phone: ${dup.name}`); }
  const { force: _f, ...rest } = input; void _f;
  const next: Lead = { ...cur, ...rest, email: rest.email === undefined ? cur.email : rest.email || undefined, events: rest.events ? rest.events.map((e) => ({ ...e, id: e.id ?? uid("le") })) : cur.events };
  return await c.docs.put("leads", next);
}

/** The browser creates the proposal / project ids itself so its open screens keep working; a server-made one is used when no valid hint comes. */
const hintId = (v: unknown) => (typeof v === "string" && /^[\w-]{3,60}$/.test(v) ? v : undefined);
export async function setLeadStatus(c: Ctx, id: string, status: LeadStatus, reason?: string, hint: { proposalId?: unknown; token?: unknown } = {}): Promise<{ proposalId?: string }> {
  if (!["new", "not_attended", "contacted", "lost", "proposal"].includes(status)) throw badRequest("Unknown status");
  return await tx(async () => {
    const lead = await getLead(c, id);
    const booked = (await c.docs.list<Project>("projects")).some((p) => p.leadId === id && p.state !== "archived");
    if (booked && status !== "proposal") throw badRequest("This client is already booked. Cancel the project first.");
    if (status === "lost") {
      await c.docs.patch<Lead>("leads", id, { status, lostReason: reason?.trim() || undefined, lostAt: nowIso(), prevStatus: lead.status === "lost" ? lead.prevStatus : lead.status });
      await log(c, "Leads", "Updated", `Moved ${lead.name} to Lost${reason ? ` — ${reason}` : ""}`, "/leads?stage=lost");
      return {};
    }
    if (status === "proposal") {
      const existing = (await c.docs.list<Proposal>("proposals")).find((p) => p.leadId === id);
      if (existing) { await c.docs.patch<Lead>("leads", id, { status, lostAt: undefined, lostReason: undefined }); return { proposalId: existing.id }; }
      const proposal = await blankProposalFor(c, lead);
      const pid = hintId(hint.proposalId), tk = typeof hint.token === "string" && /^[\w-]{8,80}$/.test(hint.token) ? hint.token : undefined;
      if (pid && !(await c.docs.get<Proposal>("proposals", pid))) proposal.id = pid;
      if (tk) proposal.token = tk;
      await c.docs.put("proposals", proposal);
      await addPublicToken(proposal.token, "proposal", c.studio.id, proposal.id);
      await c.docs.patch<Lead>("leads", id, { status, lostAt: undefined, lostReason: undefined });
      await log(c, "Leads", "Updated", `Moved ${lead.name} to Proposal (${proposal.number})`, `/proposals/${proposal.id}`);
      return { proposalId: proposal.id };
    }
    await c.docs.patch<Lead>("leads", id, { status, lostAt: undefined, lostReason: undefined });
    await log(c, "Leads", "Updated", `${lead.name} — status: ${status.replace("_", " ")}`, "/leads");
    return {};
  });
}
export async function restoreLead(c: Ctx, id: string) {
  const l = await getLead(c, id);
  if (l.status !== "lost") throw badRequest("This lead is not in Lost");
  const prev = l.prevStatus && l.prevStatus !== "lost" ? l.prevStatus : "contacted";
  // a lead whose proposal exists goes back to Proposal and revives that proposal too
  const pr = (await c.docs.list<Proposal>("proposals")).find((p) => p.leadId === id);
  if (pr?.lostAt) await c.docs.patch<Proposal>("proposals", pr.id, { lostAt: undefined, lostReason: undefined });
  await c.docs.patch<Lead>("leads", id, { status: pr ? "proposal" : prev, lostAt: undefined, lostReason: undefined });
  await log(c, "Leads", "Updated", `Restored ${l.name} from Lost`, "/leads");
}
export async function deleteLead(c: Ctx, id: string) {
  const l = await getLead(c, id);
  if ((await c.docs.list<Project>("projects")).some((p) => p.leadId === id && p.state !== "archived")) throw badRequest("This client is booked. Delete or archive the project first.");
  await tx(async () => {
    for (const p of await c.docs.list<Proposal>("proposals")) if (p.leadId === id && !p.projectId) await c.docs.remove("proposals", p.id);
    await c.docs.remove("leads", id);
  });
  await log(c, "Leads", "Deleted", `Deleted lead ${l.name}`, "/leads?stage=lost");
}

/** Bulk add (CSV / Google Sheet). Skips rows with a bad phone or an existing phone; returns what happened to each. */
/** "Created Time" from a sheet (ISO, or dd/mm/yyyy [hh:mm]) -> ISO timestamp; unreadable -> undefined. */
const sheetDate = (v?: string) => {
  const t = v?.trim(); if (!t) return undefined;
  const m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
  const d = m ? new Date(`${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}T${(m[4] ?? "00").padStart(2, "0")}:${m[5] ?? "00"}:00+05:30`) : new Date(t);
  return Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 864e5 ? undefined : d.toISOString();
};
/** Sheet "platform" column -> lead source: ig / instagram / fb / facebook / meta = Meta Ads; google / youtube = Google Ads. */
export const sourceFromPlatform = (p?: string) => {
  const t = (p ?? "").trim().toLowerCase();
  if (!t) return undefined;
  if (/(^|[^a-z])(ig|fb)([^a-z]|$)|insta|facebook|meta/.test(t)) return "Meta Ads";
  if (/google|youtube|adwords/.test(t)) return "Google Ads";
  return undefined;
};
const GENERIC_SHEET_SOURCE = /^(google sheet|sheet:)/i;
export type ImportRow = { name?: string; phone?: string; email?: string; occasion?: string; source?: string; notes?: string; date?: string; venue?: string; city?: string; whatsappNumber?: string; campaign?: string; campaignStartDate?: string; campaignEndDate?: string; platform?: string; sheetTab?: string; createdTime?: string };
export async function importLeads(c: Ctx, rows: ImportRow[], source = "Import") {
  const out = { added: 0, duplicates: 0, invalid: 0, enquiries: 0, errors: [] as string[] };
  const existing = new Map((await c.docs.list<Lead>("leads")).filter((l) => l.status !== "lost").map((l) => [normPhone(l.phone), l] as const));
  await tx(async () => {
    for (const [i, r] of rows.slice(0, 2000).entries()) {
      const phone = (r.phone ?? "").trim();
      if (!r.name?.trim() || !/^\+?\d[\d\s-]{8,16}$/.test(phone)) { out.invalid++; if (out.errors.length < 20) out.errors.push(`Row ${i + 2}: name or phone missing/invalid`); continue; }
      const dup = existing.get(normPhone(phone));
      const fromPlatform = sourceFromPlatform(r.platform);
      if (dup) {
        out.duplicates++;
        let next = dup;
        // an earlier import that only said "Google Sheet" now gets its real source from the platform column
        if (fromPlatform && GENERIC_SHEET_SOURCE.test(dup.source)) next = { ...next, source: fromPlatform, platform: next.platform ?? (r.platform?.trim() || undefined) };
        // spec 3.2: the same person from a new campaign is a new enquiry on the existing lead, not a new lead
        const camp = r.campaign?.trim();
        // a lead imported earlier without its campaign name gets it now (and the campaign dates / platform if they were missing)
        if (camp && !dup.campaign) next = { ...next, campaign: camp, campaignStartDate: next.campaignStartDate ?? (r.campaignStartDate?.trim() || undefined), campaignEndDate: next.campaignEndDate ?? (r.campaignEndDate?.trim() || undefined), platform: next.platform ?? (r.platform?.trim() || undefined) };
        const known = new Set([next.campaign, ...(dup.enquiries ?? []).map((e) => e.campaign)].filter(Boolean));
        if (camp && !known.has(camp)) {
          next = { ...next, enquiries: [...(next.enquiries ?? []), { id: uid("en"), at: nowIso(), source: fromPlatform ?? (r.source?.trim() || source), campaign: camp, occasion: r.occasion?.trim() || undefined, notes: r.notes?.trim().slice(0, 500) || undefined }] };
          out.enquiries = (out.enquiries ?? 0) + 1;
        }
        if (next !== dup) { await c.docs.put("leads", next); existing.set(normPhone(phone), next); }
        continue;
      }
      const occasion = r.occasion?.trim() || "Wedding";
      const lead = { id: uid("l"), name: r.name.trim().slice(0, 120), phone, email: r.email?.trim() || undefined, occasion, budget: "flexible", source: fromPlatform ?? (r.source?.trim() || source), notes: r.notes?.trim().slice(0, 2000) || undefined,
        events: [{ id: uid("le"), name: occasion, date: r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : undefined, venue: r.venue?.trim() || undefined }], status: "new", createdAt: sheetDate(r.createdTime) ?? nowIso(),
        city: r.city?.trim() || undefined, whatsappNumber: r.whatsappNumber?.trim() || undefined, campaign: r.campaign?.trim() || undefined, campaignStartDate: r.campaignStartDate?.trim() || undefined,
        campaignEndDate: r.campaignEndDate?.trim() || undefined, platform: r.platform?.trim() || undefined, sheetTab: r.sheetTab?.trim() || undefined } satisfies Lead;
      await c.docs.put("leads", lead); existing.set(normPhone(phone), lead);
      out.added++;
    }
  });
  if (out.added) await log(c, "Leads", "Created", `Imported ${out.added} lead${out.added > 1 ? "s" : ""} (${source})`, "/leads");
  return out;
}

// =============== PROPOSALS ===============
const nextNumber = async (c: Ctx) => {
  const max = (await c.docs.list<Proposal>("proposals")).reduce((m, p) => Math.max(m, Number(p.number.split("-").pop()) || 0), 0);
  return `PR-${today().slice(0, 4)}-${String(max + 1).padStart(4, "0")}`;
};
export const nextProposalNumber = nextNumber;

async function blankProposalFor(c: Ctx, lead: Lead): Promise<Proposal> {
  const b = c.studio.business;
  return {
    id: uid("pr"), number: await nextNumber(c), token: newToken(), leadId: lead.id, clientName: lead.name, clientPhone: lead.phone, clientEmail: lead.email, notes: lead.notes,
    events: (lead.events.length ? lead.events : [{ id: uid("e"), name: lead.occasion }]).map((e) => ({ id: uid("pe"), name: e.name, date: e.date, venue: e.venue, crew: [] })),
    markupPct: b.markupPct, discount: 0, totalOverride: null, gstPct: b.gstPct, advancePct: b.advancePct, expiryDays: b.expiryDays,
    terms: "Advance to block the date. Balance as agreed. Final files after full payment.",
    deliverables: (await c.docs.list<Deliverable>("deliverables")).map((d) => ({ deliverableId: d.id, enabled: false, values: Object.fromEntries((d.fields ?? []).map((f) => [f.key, f.default])) })),
    status: "draft", createdAt: nowIso(), version: 1, advance: { amount: 0, status: "pending" },
  };
}

const CrewLineIn = z.object({ id: zId.optional(), roleId: zId, qty: z.number().int().min(1).max(50), rateType: z.enum(["single", "full"]), rate: z.number().min(0).max(1_000_000) });
const PEventIn = z.object({ id: zId.optional(), name: z.string().trim().min(1).max(80), date: zDate.optional(), venue: z.string().trim().max(200).optional(), crew: z.array(CrewLineIn).max(30).default([]) });
export const ProposalInput = z.object({
  leadId: zId.optional(),
  clientName: z.string().trim().min(1, "Client name is required").max(120),
  clientEmail: z.string().trim().email().or(z.literal("")).optional(),
  clientPhone: zPhone.optional(),
  inquiryPageId: zId.optional(),
  notes: z.string().trim().max(2000).optional(),
  events: z.array(PEventIn).min(1, "Add at least one event").max(20),
  markupPct: z.number().min(0).max(500),
  discount: z.number().min(0).max(100_000_000),
  totalOverride: z.number().min(0).max(100_000_000).nullable(),
  gstPct: z.number().min(0).max(28),
  advancePct: z.number().min(0).max(100),
  expiryDays: z.number().int().min(1).max(365),
  terms: z.string().max(4000),
  deliverables: z.array(z.object({ deliverableId: zId, enabled: z.boolean(), values: z.record(z.string().max(200)) })).max(60),
  validUntil: zDate.optional(),
});

/** Create (no id) or update. Server-controlled fields (number, token, status, project link, advance) are never taken from the client. */
export async function saveProposal(c: Ctx, raw: unknown, id?: string): Promise<Proposal> {
  const input = parse(ProposalInput, raw);
  return await tx(async () => {
    const roles = new Set((await c.docs.list<{ id: string }>("crewRoles")).map((r) => r.id));
    const dels = new Set((await c.docs.list<{ id: string }>("deliverables")).map((d) => d.id));
    for (const e of input.events) for (const l of e.crew) if (!roles.has(l.roleId)) throw badRequest("Unknown crew role in the proposal");
    for (const d of input.deliverables) if (!dels.has(d.deliverableId)) throw badRequest("Unknown deliverable in the proposal");
    const events = input.events.map((e) => ({ ...e, id: e.id ?? uid("pe"), crew: e.crew.map((l) => ({ ...l, id: l.id ?? uid("cl") })) }));
    const cur = id ? await c.docs.get<Proposal>("proposals", id) : undefined;
    if (id && !cur) throw notFound("Proposal not found");
    if (cur?.projectId) throw badRequest("This proposal is already booked. Change the project instead.");
    let lead: Lead | undefined;
    if (input.leadId) { lead = await c.docs.get<Lead>("leads", input.leadId); if (!lead) throw badRequest("Lead not found"); }

    const base: Proposal = cur ?? {
      id: uid("pr"), number: await nextNumber(c), token: newToken(), status: "draft", createdAt: nowIso(), version: 1, advance: { amount: 0, status: "pending" },
      clientName: input.clientName, events: [], markupPct: 0, discount: 0, totalOverride: null, gstPct: 0, advancePct: 0, expiryDays: 14, terms: "", deliverables: [],
    };
    const next: Proposal = { ...base, ...input, clientEmail: input.clientEmail || undefined, events, validUntil: input.validUntil ?? base.validUntil };
    const pr = price(next);
    // the advance already agreed must still fit the (possibly changed) total
    if (next.advance.amount > pr.grandTotal) {
      if (next.advance.status === "paid") throw badRequest(`Total can't go below the advance already received (${rupee(next.advance.amount)})`);
      next.advance = { ...next.advance, amount: pr.grandTotal };
    }
    const contentChanged = !!cur && cur.status !== "draft" && stableStringify(priceRelevant(cur)) !== stableStringify(priceRelevant(next));
    if (contentChanged) { next.version = cur!.version + 1; if (cur!.status === "accepted" || cur!.status === "declined" || cur!.status === "viewed") next.status = "sent"; next.acceptedAt = undefined; next.acceptedName = undefined; next.changeRequest = undefined; }
    await c.docs.put("proposals", next);
    if (!cur) await addPublicToken(next.token, "proposal", c.studio.id, next.id);
    if (lead && lead.status !== "lost" && lead.status !== "proposal") await c.docs.patch<Lead>("leads", lead.id, { status: "proposal" });
    await log(c, "Proposals", cur ? "Updated" : "Created", `${cur ? "Updated" : "Created"} proposal ${next.number} for ${next.clientName}`, `/proposals/${next.id}`);
    return next;
  });
}
const priceRelevant = (p: Proposal) => ({ e: p.events, m: p.markupPct, d: p.discount, t: p.totalOverride, g: p.gstPct, dl: p.deliverables, tm: p.terms });

export const listProposals = async (c: Ctx, f: { status?: string; q?: string } = {}) => {
  let ps = await c.docs.list<Proposal>("proposals");
  if (f.status) ps = ps.filter((p) => p.status === f.status);
  if (f.q) { const q = f.q.toLowerCase(); ps = ps.filter((p) => p.clientName.toLowerCase().includes(q) || p.number.toLowerCase().includes(q)); }
  return ps.map((p) => ({ ...p, pricing: price(p) }));
};
export const proposalDetail = async (c: Ctx, id: string) => { const p = await getProposal(c, id); return { ...p, pricing: price(p), link: publicUrl(`/p/${p.token}`) }; };
export async function deleteProposal(c: Ctx, id: string) {
  const p = await getProposal(c, id);
  if (p.projectId) throw badRequest("This proposal is booked. Delete the project instead.");
  await c.docs.remove("proposals", id);
  await log(c, "Proposals", "Deleted", `Deleted proposal ${p.number}`, "/proposals");
}

export async function sendProposal(c: Ctx, id: string, channel = "WhatsApp") {
  const p = await getProposal(c, id);
  if (p.lostAt) throw badRequest("This proposal is in Lost. Restore it first.");
  if (p.projectId) throw badRequest("Already booked");
  const pr = price(p);
  if (pr.grandTotal <= 0) throw badRequest("Add crew or a total price before sending");
  if (!p.events.some((e) => e.date)) throw badRequest("Add a date for at least one event before sending");
  const validUntil = p.validUntil && p.validUntil >= today() && ["sent", "viewed"].includes(p.status) ? p.validUntil : addDays(today(), p.expiryDays || c.studio.business.expiryDays || 7);
  const next = (await c.docs.patch<Proposal>("proposals", id, { status: ["draft", "expired"].includes(p.status) ? "sent" : p.status, sentAt: nowIso(), validUntil }))!;
  const link = publicUrl(`/p/${p.token}`);
  const tpl = (await c.docs.get<{ body: string }>("templates", "tp_proposal"))?.body ?? "Hi {name}, here is your proposal from {studio}: {link}";
  const msg = p.clientPhone ? await message(c, { to: p.clientPhone, toName: p.clientName, template: "proposal", text: fill(tpl, { name: p.clientName, studio: c.studio.brand.name, link }) }) : undefined;
  await log(c, "Proposals", "Sent", `Sent ${p.number} to ${p.clientName} via ${channel} (valid until ${dShort(validUntil)})`, `/proposals/${id}`);
  return { proposal: next, link, message: msg };
}
const fill = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

export async function setValidUntil(c: Ctx, id: string, date: string) {
  if (!isDate(date)) throw badRequest("Use a real date (yyyy-mm-dd)");
  const p = await getProposal(c, id);
  if (p.projectId) throw badRequest("Already booked");
  if (date < today()) throw badRequest("Pick today or a later date");
  const next = (await c.docs.patch<Proposal>("proposals", id, { validUntil: date, status: p.status === "expired" ? "sent" : p.status }))!;
  await log(c, "Proposals", "Updated", `Validity of ${p.number} set to ${dShort(date)}`, `/proposals/${id}`);
  return next;
}

const AdvanceIn = z.object({
  amount: z.number().min(0).max(100_000_000).optional(),
  status: z.enum(["paid", "pending"]).optional(),
  expectedDate: zDate.optional(),
  paidDate: zDate.optional(),
  mode: z.string().trim().max(30).optional(),
  reference: z.string().trim().max(80).optional(),
});

export async function setAdvance(c: Ctx, proposalId: string, raw: unknown): Promise<Advance> {
  const a = parse(AdvanceIn, raw);
  return await tx(async () => {
    const p = await getProposal(c, proposalId);
    if (p.lostAt) throw badRequest("This proposal is in Lost. Restore it first.");
    const advance: Advance = { ...p.advance, ...a };
    const project = p.projectId ? await c.docs.get<Project>("projects", p.projectId) : undefined;
    const total = project?.budget ?? price(p).grandTotal;
    if (advance.amount > total) throw badRequest(`Advance can't be more than the total (${rupee(total)})`);
    if (total <= 0 && advance.amount > 0) throw badRequest("Set the price first, then the advance");
    if (advance.status === "paid" && !(advance.amount > 0)) throw badRequest("Set the advance amount before marking it paid");
    if (p.advance.status === "paid" && a.status === "pending") throw badRequest("A received advance can't be marked pending. Record a refund instead.");
    if (p.advance.status === "paid" && a.amount !== undefined && a.amount !== p.advance.amount) throw badRequest("The advance is already received; its amount can't change.");
    await c.docs.patch<Proposal>("proposals", proposalId, { advance });
    if (project) {
      await patchProject(c, project.id, (x) => {
        x.advance = advance;
        const adv = x.schedule.find((r) => r.label === "Advance" && r.status !== "paid");
        const fin = x.schedule.find((r) => r.label === "Final" && r.status !== "paid");
        if (adv) { adv.amount = advance.amount; if (advance.expectedDate) adv.due = advance.expectedDate; }
        if (fin && adv) fin.amount = Math.max(0, x.budget - advance.amount);
      });
      if (a.status === "paid" && p.advance.status !== "paid") await recordPayment(c, { projectId: project.id, type: "advance", amount: advance.amount, method: advance.mode ?? "UPI", date: advance.paidDate ?? today(), reference: advance.reference });
    }
    await log(c, "Payments", "Updated", `Advance for ${p.clientName}: ${rupee(advance.amount)} — ${advance.status === "paid" ? "Paid" : "Pending"}`, "/leads?stage=advance");
    return advance;
  });
}
/** Advance of a project: through its proposal when there is one (so both stay in step), else directly on the project. */
export async function setProjectAdvance(c: Ctx, projectId: string, raw: unknown): Promise<Advance> {
  const pr = await getProject(c, projectId);
  const linked = pr.proposalId ? await c.docs.get<Proposal>("proposals", pr.proposalId) : undefined;
  if (linked) return await setAdvance(c, linked.id, raw);
  const a = parse(AdvanceIn, raw);
  return await tx(async () => {
    const advance: Advance = { ...(pr.advance ?? { amount: 0, status: "pending" as const }), ...a };
    if (advance.amount > pr.budget) throw badRequest(`Advance can't be more than the total (${rupee(pr.budget)})`);
    if (advance.status === "paid" && !(advance.amount > 0)) throw badRequest("Set the advance amount before marking it paid");
    const wasPaid = pr.advance?.status === "paid";
    if (wasPaid && a.status === "pending") throw badRequest("A received advance can't be marked pending. Record a refund instead.");
    await patchProject(c, projectId, (x) => { x.advance = advance; });
    if (advance.status === "paid" && !wasPaid) await recordPayment(c, { projectId, type: "advance", amount: advance.amount, method: advance.mode ?? "UPI", date: advance.paidDate ?? today(), reference: advance.reference });
    return advance;
  });
}

export async function loseProposal(c: Ctx, id: string, reason?: string) {
  const p = await getProposal(c, id);
  if (p.projectId) throw badRequest("This client is already booked. Cancel the project instead.");
  await c.docs.patch<Proposal>("proposals", id, { lostAt: nowIso(), lostReason: reason?.trim() || undefined });
  if (p.leadId) await c.docs.patch<Lead>("leads", p.leadId, { status: "lost", lostReason: reason?.trim() || undefined, lostAt: nowIso(), prevStatus: "proposal" });
  await log(c, "Proposals", "Updated", `${p.clientName} (${p.number}) marked Lost${reason ? ` — ${reason}` : ""}`, "/leads?stage=lost");
}
export async function restoreProposal(c: Ctx, id: string) {
  const p = await getProposal(c, id);
  if (!p.lostAt) throw badRequest("This proposal is not in Lost");
  await c.docs.patch<Proposal>("proposals", id, { lostAt: undefined, lostReason: undefined });
  if (p.leadId) await c.docs.patch<Lead>("leads", p.leadId, { status: "proposal", lostAt: undefined, lostReason: undefined });
  await log(c, "Proposals", "Updated", `Restored ${p.clientName} (${p.number}) from Lost`, `/proposals/${id}`);
}

const projectPrefix = (name: string) => (name.match(/[A-Za-z]+/g) ?? []).map((w) => w[0]).join("").toUpperCase().slice(0, 3) || "PRJ";

/** "Mark as Booked": creates the project. Allowed with the advance still pending. */
export async function bookProposal(c: Ctx, id: string, by?: string, hint?: unknown): Promise<{ projectId: string; created: boolean }> {
  return await tx(async () => {
    const p = await getProposal(c, id);
    if (p.projectId) return { projectId: p.projectId, created: false };
    if (p.lostAt) throw badRequest("This proposal is in Lost. Restore it first.");
    if (p.status === "expired" || (p.validUntil && p.validUntil < today())) throw badRequest("Validity has passed. Extend the date first.");
    if (!p.events.some((e) => e.date)) throw badRequest("Add at least one shoot date before booking.");
    const pr = price(p);
    if (pr.grandTotal <= 0) throw badRequest("Set the price before booking.");
    const roles = await c.docs.list<{ id: string; payout: number }>("crewRoles");
    const hp = hintId(hint);
    const projectId = hp && !(await c.docs.get<Project>("projects", hp)) ? hp : uid("p");
    const events: ProjectEvent[] = p.events.map((e) => ({
      id: e.id, name: e.name, date: e.date ?? today(), venue: e.venue, callTime: "", endTime: "",
      slots: e.crew.flatMap((cl) => Array.from({ length: cl.qty }, (): CrewSlot => ({ id: uid("s"), roleId: cl.roleId, status: "empty", advance: 0, payout: roles.find((r) => r.id === cl.roleId)?.payout ?? 0 }))),
    }));
    const lastDate = events.map((e) => e.date).sort().pop() ?? today();
    const allDel = await c.docs.list<Deliverable>("deliverables");
    const delivs: ProjectDeliverable[] = p.deliverables.filter((d) => d.enabled).map((d) => allDel.find((x) => x.id === d.deliverableId)).filter((d): d is Deliverable => !!d)
      .map((d) => kindFor(d)).filter((x): x is NonNullable<ReturnType<typeof kindFor>> => !!x).map((k) => ({ id: uid("dv"), name: k.name, kind: k.kind, units: k.units, unitLabel: k.unitLabel }));
    const prefix = projectPrefix(c.studio.brand.name);
    const maxNo = (await c.docs.list<Project>("projects")).reduce((m, x) => Math.max(m, Number(x.number.split("-").pop()) || 0), 0);
    const advance: Advance = p.advance.amount ? p.advance : { ...p.advance, amount: Math.min(pr.advanceDue, pr.grandTotal) };
    const project: Project = {
      id: projectId, number: `${prefix}-${today().slice(0, 4)}-${String(maxNo + 1).padStart(4, "0")}`, proposalId: p.id, leadId: p.leadId,
      clientName: p.clientName, clientPhone: p.clientPhone ?? "", clientEmail: p.clientEmail, stage: "booked", state: "active", finalDue: "after_editing",
      budget: pr.grandTotal, events, advance,
      schedule: [
        { id: uid("sc"), label: "Advance", amount: advance.amount, due: advance.expectedDate ?? today(), status: "due" },
        { id: uid("sc"), label: "Final", amount: pr.grandTotal - advance.amount, due: addDays(lastDate, 30), status: "due" },
      ],
      steps: [{ id: uid("st"), label: "Project created", date: today(), done: true }, ...events.map((e) => ({ id: uid("st"), label: `Shoot — ${e.name}`, date: e.date, done: false })), { id: uid("st"), label: "Delivery", done: false }],
      equipment: [], contract: { status: "not_started", link: "" }, changes: [], deliverables: delivs, expectedDelivery: addDays(lastDate, 45), physical: [],
    };
    await c.docs.put("projects", project);
    await c.docs.patch<Proposal>("proposals", p.id, { status: "booked", bookedAt: nowIso(), acceptedName: by ?? p.acceptedName, acceptedAt: p.acceptedAt ?? nowIso(), projectId, advance });
    if (p.leadId) await c.docs.patch<Lead>("leads", p.leadId, { status: "proposal" });
    if (advance.status === "paid") await recordPayment(c, { projectId, type: "advance", amount: advance.amount, method: advance.mode ?? "UPI", date: advance.paidDate ?? today(), reference: advance.reference });
    await notify(c, `${p.clientName} booked — moved to Projects`, `/projects/${projectId}`);
    await log(c, "Proposals", "Accepted", `Booked ${p.clientName} (${p.number}); advance ${advance.status === "paid" ? "paid" : "pending"}`, `/projects/${projectId}`);
    return { projectId, created: true };
  });
}

// =============== PUBLIC proposal page (client) ===============
export async function publicProposalView(c: Ctx, id: string) {
  let p = await getProposal(c, id);
  if (p.status === "draft" || p.lostAt) throw notFound("This proposal is not available");
  if (["sent", "viewed"].includes(p.status) && p.validUntil && p.validUntil < today()) p = (await c.docs.patch<Proposal>("proposals", id, { status: "expired" }))!;
  if (p.status === "sent") {
    p = (await c.docs.patch<Proposal>("proposals", id, { status: "viewed", viewedAt: nowIso() }))!;
    await notify(c, `${p.clientName} opened proposal ${p.number}`, `/proposals/${id}`);
  }
  const pr = price(p);
  const dels = await c.docs.list<Deliverable>("deliverables");
  return {
    number: p.number, version: p.version, status: p.status, clientName: p.clientName, validUntil: p.validUntil, sentAt: p.sentAt, terms: p.terms,
    acceptedName: p.acceptedName, acceptedAt: p.acceptedAt,
    events: p.events.map((e) => ({ name: e.name, date: e.date, venue: e.venue })), // crew costs and markup stay private
    deliverables: p.deliverables.filter((d) => d.enabled).map((d) => {
      const def = dels.find((x) => x.id === d.deliverableId);
      return { id: d.deliverableId, category: def?.category, text: (def?.text ?? "").replace(/\{(\w+)\}/g, (_, k) => d.values[k] ?? "") };
    }),
    totals: { subtotal: pr.clientTotal, gstPct: p.gstPct, gst: pr.gstAmount, total: pr.grandTotal, advance: p.advance.amount || pr.advanceDue },
    studio: { name: c.studio.brand.name, phone: c.studio.business.phone, email: c.studio.business.email, upi: c.studio.business.upi, logo: c.studio.brand.logo, primary: c.studio.brand.primary },
  };
}
export async function clientAccept(c: Ctx, id: string, rawName: unknown) {
  const name = parse(z.string().trim().min(2, "Type your full name to accept").max(80), rawName);
  const p = await getProposal(c, id);
  if (p.projectId) throw badRequest("This proposal is already confirmed. Thank you!");
  if (p.status === "draft" || p.lostAt) throw notFound("This proposal is not available");
  if (p.status === "expired" || (p.validUntil && p.validUntil < today())) throw badRequest("This proposal has expired. Please ask the studio for a new date.");
  await c.docs.patch<Proposal>("proposals", id, { status: "accepted", acceptedName: name, acceptedAt: nowIso(), changeRequest: undefined });
  await notify(c, `${p.clientName} accepted ${p.number} — mark as Booked after the advance`, `/proposals/${id}`);
  await log(c, "Proposals", "Accepted", `${p.clientName} accepted ${p.number} (signed: ${name})`, `/proposals/${id}`);
  return { ok: true };
}
export async function clientDecline(c: Ctx, id: string, reason?: string) {
  const p = await getProposal(c, id);
  if (p.projectId) throw badRequest("This proposal is already confirmed");
  await c.docs.patch<Proposal>("proposals", id, { status: "declined", declinedAt: nowIso(), changeRequest: reason?.trim().slice(0, 500) || undefined });
  await notify(c, `${p.clientName} declined ${p.number}${reason ? `: "${reason.slice(0, 60)}"` : ""}`, `/proposals/${id}`);
  return { ok: true };
}
export async function requestChanges(c: Ctx, id: string, msg: unknown) {
  const m = parse(z.string().trim().min(3, "Please write what should change").max(1000), msg);
  const p = await getProposal(c, id);
  if (p.projectId) throw badRequest("This proposal is already confirmed");
  await c.docs.patch<Proposal>("proposals", id, { changeRequest: m });
  await notify(c, `${p.clientName} requested changes: "${m.slice(0, 60)}"`, `/proposals/${id}`);
  return { ok: true };
}

// =============== DEALS (the Sales board) ===============
export async function deals(c: Ctx, stage?: Stage) {
  const all = buildDeals(await c.docs.list<Lead>("leads"), await c.docs.list<Proposal>("proposals"), await c.docs.list<Project>("projects"));
  return (stage ? all.filter((d) => d.stage === stage) : all).sort((a, b) => b.sortAt.localeCompare(a.sortAt));
}
export async function dealSummary(c: Ctx) {
  const all = await deals(c);
  const by = (s: Stage) => all.filter((d) => d.stage === s);
  const pending = by("booking").filter((d) => d.advance && d.advance.status === "pending");
  return {
    leads: by("lead").length, booking: by("booking").length, booked: by("booked").length, lost: by("lost").length,
    advancePendingAmount: pending.reduce((a, d) => a + (d.advance?.amount ?? 0), 0),
    advanceLate: pending.filter((d) => d.late).length,
    readyToBook: all.filter((d) => d.readyToBook).length,
    expired: all.filter((d) => d.expired).length,
  };
}
/** WhatsApp reminder to a client for the pending advance (recorded with a one-tap wa.me link). */
export async function remindAdvance(c: Ctx, key: string) {
  const d = (await deals(c)).find((x) => x.key === key);
  if (!d || !d.phone || !d.advance) throw notFound("Deal not found");
  if (d.advance.status !== "pending") throw badRequest("Advance is already received");
  const tpl = (await c.docs.get<{ body: string }>("templates", "tp_advance"))?.body ?? "Hi {name}, a gentle reminder to pay the advance of {amount} to confirm your booking with {studio}. UPI: {upi}";
  const msg = await message(c, { projectId: d.projectId, to: d.phone, toName: d.name, template: "advance_reminder", text: fill(tpl, { name: d.name, amount: rupee(d.advance.amount), studio: c.studio.brand.name, upi: c.studio.business.upi }) });
  await log(c, "Payments", "Sent", `Advance reminder sent to ${d.name}`, "/leads?stage=advance");
  return msg;
}

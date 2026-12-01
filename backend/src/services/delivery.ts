// Chapter 13: final payment before printing, print orders, digital links, hard-copy hand-over, completion + P&L lock.
// Same rules as the frontend store (src/lib/store.ts), enforced on the server.
import { z } from "zod";
import type { PrintOrder, Project } from "../domain/types.js";
import { isHardDeliverable, payLinkOf, projectMoney } from "../domain/rules.js";
import { renderMsg } from "../domain/messages.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { parse, zDate, zId } from "../lib/validate.js";
import { uid } from "../lib/ids.js";
import { nowIso, today } from "../lib/clock.js";
import { rupee } from "../lib/dates.js";
import { getProject, log, message, patchProject, snapshot, type Ctx } from "./ctx.js";

/** Every deliverable Delivered and balance ₹0 → Completed, P&L locked (Ch 13.3). Returns true when it completed the project. */
export async function tryComplete(c: Ctx, projectId: string): Promise<boolean> {
  const p = await c.docs.get<Project>("projects", projectId);
  if (!p || p.state !== "active" || !p.deliverables.length) return false;
  if (!p.deliverables.every((d) => d.status === "delivered") || projectMoney(await snapshot(c), p).remaining > 0) return false;
  await patchProject(c, projectId, (x) => { x.state = "completed"; x.completedAt = nowIso(); x.stage = "closed"; x.plLocked = true; });
  await log(c, "Projects", "Updated", `${p.clientName} Completed — all deliverables delivered, balance ₹0, P&L locked`, "/projects?tab=completed");
  return true;
}

const lists = (p: Project) => ({
  hard: p.deliverables.filter(isHardDeliverable).map((d) => d.name),
  digital: p.deliverables.filter((d) => !isHardDeliverable(d)).map((d) => d.name),
});

/** 13.1 — message to the client: balance + what is delivered digitally / as hard copy + payment link. */
export async function sendFinalPayment(c: Ctx, projectId: string) {
  const p = await getProject(c, projectId);
  const snap = await snapshot(c);
  if (snap.tasks.some((t) => t.projectId === projectId && t.status !== "done")) throw badRequest("Every deliverable must be approved first");
  const m = projectMoney(snap, p);
  if (m.remaining <= 0) throw badRequest("Balance is already ₹0");
  const { hard, digital } = lists(p);
  const vars = {
    client: p.clientName, project: p.events[0]?.name ?? p.number, balance: new Intl.NumberFormat("en-IN").format(Math.round(m.remaining)),
    digital_list: digital.join(", ") || "—", hard_list: hard.join(", ") || "—", pay_link: payLinkOf(c.studio.business, p, "final"), studio: c.studio.brand.name,
  };
  const msg = await message(c, { projectId, to: p.clientPhone, toName: p.clientName, template: "final_payment", text: renderMsg(c.studio.business, "client_final_payment", "both", vars) });
  const next = await patchProject(c, projectId, (x) => { x.finalPay = { ...x.finalPay, sentAt: nowIso() }; });
  await log(c, "Payments", "Sent", `Final payment message sent to ${p.clientName} — balance ${rupee(m.remaining)}`, `/projects/${projectId}?tab=delivery`);
  return { project: next, message: msg };
}

/** Printing unlocks only after the balance is ₹0 AND the studio confirms it received the money. */
export async function confirmFinalPayment(c: Ctx, projectId: string) {
  const p = await getProject(c, projectId);
  const m = projectMoney(await snapshot(c), p);
  if (m.remaining > 0) throw badRequest(`Record the payment first — ${rupee(m.remaining)} is still pending`);
  const next = await patchProject(c, projectId, (x) => { x.finalPay = { ...x.finalPay, confirmedAt: nowIso() }; });
  await log(c, "Payments", "Approved", `Final payment confirmed received for ${p.clientName} — printing unlocked`, `/projects/${projectId}?tab=delivery`);
  return next;
}

// ---------- print orders (13.2) ----------
export const PrintOrderInput = z.object({
  vendor: z.string().trim().max(80).optional(),
  items: z.array(z.object({ id: zId.optional(), name: z.string().trim().min(1).max(120), config: z.string().trim().max(200).optional() })).max(50).optional(),
  expectedDate: zDate.nullable().optional(), vendorCost: z.number().min(0).max(10_000_000).nullable().optional(),
  receivedDate: zDate.nullable().optional(), quality: z.enum(["pending", "passed", "failed"]).optional(), qualityNote: z.string().trim().max(300).optional(),
});

export async function listPrintOrders(c: Ctx, projectId?: string) {
  const all = await c.docs.list<PrintOrder>("printOrders");
  return projectId ? all.filter((o) => o.projectId === projectId) : all;
}
export async function createPrintOrder(c: Ctx, projectId: string): Promise<PrintOrder> {
  const p = await getProject(c, projectId);
  const order: PrintOrder = { id: uid("po"), projectId, vendor: "", quality: "pending", items: p.deliverables.filter(isHardDeliverable).map((d) => ({ id: uid("pi"), name: d.name, config: d.mode })) };
  await c.docs.put("printOrders", order);
  return order;
}
export async function updatePrintOrder(c: Ctx, id: string, raw: unknown) {
  const x = parse(PrintOrderInput, raw);
  const o = await c.docs.get<PrintOrder>("printOrders", id);
  if (!o) throw notFound("Print order not found");
  const patch: Partial<PrintOrder> = {};
  if (x.vendor !== undefined) patch.vendor = x.vendor;
  if (x.items) patch.items = x.items.map((i) => ({ id: i.id ?? uid("pi"), name: i.name, config: i.config }));
  if (x.expectedDate !== undefined) patch.expectedDate = x.expectedDate ?? undefined;
  if (x.vendorCost !== undefined) patch.vendorCost = x.vendorCost ?? undefined;
  if (x.receivedDate !== undefined) patch.receivedDate = x.receivedDate ?? undefined;
  if (x.quality) patch.quality = x.quality;
  if (x.qualityNote !== undefined) patch.qualityNote = x.qualityNote;
  if ((patch.receivedDate || patch.vendorCost !== undefined) && !o.sentDate) throw badRequest("Send the order to the printer first");
  return (await c.docs.patch<PrintOrder>("printOrders", id, patch))!;
}
export async function deletePrintOrder(c: Ctx, id: string) {
  const o = await c.docs.get<PrintOrder>("printOrders", id);
  if (!o) throw notFound("Print order not found");
  if (o.sentDate) throw badRequest("A printed order that was already sent cannot be deleted");
  await c.docs.remove("printOrders", id);
}
export async function sendToPrint(c: Ctx, orderId: string) {
  const o = await c.docs.get<PrintOrder>("printOrders", orderId);
  if (!o) throw notFound("Print order not found");
  const p = await getProject(c, o.projectId);
  const m = projectMoney(await snapshot(c), p);
  if (m.remaining > 0) throw badRequest(`Locked — final balance ${rupee(m.remaining)} is not paid`);
  if (!p.finalPay?.confirmedAt) throw badRequest("Locked — click Confirm received after recording the final payment");
  if (!o.vendor.trim()) throw badRequest("Enter the print vendor");
  if (!o.items.length) throw badRequest("Add at least one item");
  const next = (await c.docs.patch<PrintOrder>("printOrders", orderId, { sentDate: today() }))!;
  await log(c, "Post", "Sent", `Print order sent to ${o.vendor} for ${p.clientName}`, `/projects/${p.id}?tab=delivery`);
  return next;
}

// ---------- delivery (13.3) ----------
export async function setDeliverableLink(c: Ctx, projectId: string, deliverableId: string, link: string) {
  const l = link.trim();
  if (l && !/^https:\/\/(drive|docs)\.google\.com\/\S+$/.test(l)) throw badRequest("Paste a Google Drive link");
  return await patchProject(c, projectId, (x) => { const d = x.deliverables.find((y) => y.id === deliverableId); if (!d) throw notFound("Deliverable not found"); d.link = l || undefined; });
}

export async function sendFinalLinks(c: Ctx, projectId: string) {
  const p = await getProject(c, projectId);
  const digital = p.deliverables.filter((d) => !isHardDeliverable(d));
  if (!digital.length) throw badRequest("No digital deliverables");
  const missing = digital.filter((d) => !d.link?.trim());
  if (missing.length) throw badRequest(`Add the Drive folder link for: ${missing.map((d) => d.name).join(", ")}`);
  await patchProject(c, projectId, (x) => { x.deliverables.forEach((d) => { if (!isHardDeliverable(d)) { d.status = "delivered"; d.deliveredAt = nowIso(); } }); x.driveLink = x.driveLink || digital[0].link; });
  const msg = await message(c, { projectId, to: p.clientPhone, toName: p.clientName, template: "final_links", text: `Hi ${p.clientName}, your final files:\n${digital.map((d) => `• ${d.name}: ${d.link}`).join("\n")}\n— ${c.studio.brand.name}` });
  await log(c, "Projects", "Sent", `Final links sent to ${p.clientName}`, `/projects/${projectId}?tab=delivery`);
  const completed = await tryComplete(c, projectId);
  return { message: msg, completed };
}

export const HandOverInput = z.object({ on: zDate.optional(), receivedBy: z.string().trim().min(1, "Enter who received it").max(80), ackPhoto: z.string().max(900_000).optional(), ackOtp: z.string().trim().max(10).optional() });
export async function handOver(c: Ctx, projectId: string, deliverableId: string, raw: unknown) {
  const a = parse(HandOverInput, raw);
  const p = await getProject(c, projectId);
  if (!p.deliverables.some((d) => d.id === deliverableId)) throw notFound("Deliverable not found");
  await patchProject(c, projectId, (x) => { const d = x.deliverables.find((y) => y.id === deliverableId)!; d.status = "delivered"; d.deliveredAt = nowIso(); d.handedOn = a.on ?? today(); d.receivedBy = a.receivedBy; d.ackPhoto = a.ackPhoto; d.ackOtp = a.ackOtp; });
  await log(c, "Projects", "Updated", `Hard copy handed to ${a.receivedBy} (${p.clientName})`, `/projects/${projectId}?tab=delivery`);
  const completed = await tryComplete(c, projectId);
  return { completed, project: await getProject(c, projectId) };
}

/** Only the owner can reopen a Completed project; its P&L unlocks. */
export async function reopenCompleted(c: Ctx, projectId: string) {
  if (c.user.role !== "owner") throw forbidden("Only the owner can reopen a completed project");
  const p = await getProject(c, projectId);
  if (p.state !== "completed") throw badRequest("Only a Completed project can be reopened");
  const next = await patchProject(c, projectId, (x) => { x.state = "active"; x.plLocked = false; x.completedAt = undefined; x.stage = "delivered"; });
  await log(c, "Projects", "Updated", `Owner reopened ${p.clientName} — P&L unlocked`, `/projects/${projectId}`);
  return next;
}

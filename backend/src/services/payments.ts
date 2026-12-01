// Payments: record / refund, payment requests, final-files release. Money rules are enforced here, not in the UI.
import { z } from "zod";
import type { Payment, VoidedPayment } from "../domain/types.js";
import { completionBlockers, isHardDeliverable, projectMoney } from "../domain/rules.js";
import { DRIVE_RE, parse, zDate, zId } from "../lib/validate.js";
import { badRequest, notFound } from "../lib/errors.js";
import { uid } from "../lib/ids.js";
import { nowIso, today } from "../lib/clock.js";
import { rupee } from "../lib/dates.js";
import { tx } from "../db/connection.js";
import { log, message, patchProject, snapshot, getProject, type Ctx } from "./ctx.js";
import { moveToCompleted } from "./projects.js";
import { tryComplete } from "./delivery.js";

export const PaymentInput = z.object({
  projectId: zId,
  type: z.enum(["advance", "partial", "final", "refund"]),
  amount: z.number().positive("Amount must be more than ₹0").max(10_000_000),
  method: z.string().trim().min(1).max(30).default("UPI"),
  date: zDate.optional(),
  reference: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(300).optional(),
});

export async function recordPayment(c: Ctx, raw: unknown): Promise<Payment> {
  const input = parse(PaymentInput, raw);
  return await tx(async () => {
    const project = await getProject(c, input.projectId);
    if (project.state === "archived") throw badRequest("This project is archived. Restore it first.");
    const snap = await snapshot(c);
    const ref = input.reference?.trim().toLowerCase();
    if (ref && snap.payments.some((x) => x.reference?.trim().toLowerCase() === ref)) throw badRequest("This payment reference is already recorded");
    const money = projectMoney(snap, project);
    if (input.type === "refund") {
      if (input.amount > money.paid) throw badRequest(`Refund is more than what was received (${rupee(money.paid)})`);
    } else if (input.amount > money.remaining) {
      throw badRequest(`Amount is more than the balance (${rupee(Math.max(0, money.remaining))})`);
    }
    const payment: Payment = { id: uid("py"), projectId: input.projectId, type: input.type, amount: input.amount, method: input.method, date: input.date ?? today(), reference: input.reference, notes: input.notes };
    await c.docs.put("payments", payment);
    if (input.type !== "refund") {
      let left = input.amount;
      await patchProject(c, project.id, (p) => {
        for (const row of p.schedule.filter((r) => r.status !== "paid").sort((a, b) => a.due.localeCompare(b.due))) if (left >= row.amount) { row.status = "paid"; left -= row.amount; }
      });
      await message(c, { projectId: project.id, to: project.clientPhone, toName: project.clientName, template: "payment_received", text: `Received ${rupee(input.amount)} via ${input.method}. Thank you! — ${c.studio.brand.name}` });
    }
    await log(c, "Payments", "Created", `Recorded ${rupee(input.amount)} ${input.type} ${input.type === "refund" ? "refund to" : "payment from"} ${project.clientName} (${input.method})`, "/payments");
    await autoComplete(c, project.id);
    return payment;
  });
}

/** If the studio switched on "move finished projects to Completed", do it as soon as nothing is pending. */
export async function autoComplete(c: Ctx, projectId: string) {
  if (!c.studio.business.autoComplete) return false;
  const p = await c.docs.get<import("../domain/types.js").Project>("projects", projectId);
  if (!p || p.state !== "active") return false;
  if (completionBlockers(await snapshot(c), p).length) return false;
  await moveToCompleted(c, projectId);
  return true;
}

export async function listPayments(c: Ctx, f: { projectId?: string } = {}) {
  const all = await c.docs.list<Payment>("payments");
  return f.projectId ? all.filter((p) => p.projectId === f.projectId) : all;
}

export async function sendPaymentRequest(c: Ctx, projectId: string) {
  const p = await getProject(c, projectId);
  const m = projectMoney(await snapshot(c), p);
  if (m.remaining <= 0) throw badRequest("Nothing is pending on this project");
  const msg = await message(c, { projectId, to: p.clientPhone, toName: p.clientName, template: "payment_request", text: `Hi ${p.clientName}, your balance of ${rupee(m.remaining)} is due. UPI: ${c.studio.business.upi}. Thank you — ${c.studio.brand.name}` });
  await log(c, "Payments", "Sent", `Sent payment request of ${rupee(m.remaining)} to ${p.clientName}`, `/projects/${projectId}?tab=money`);
  return msg;
}

/** Final photos & videos go to the client only when the balance is zero (or the owner overrides with a reason). */
export async function releaseFinal(c: Ctx, projectId: string, raw: unknown) {
  const { link, override } = parse(z.object({ link: z.string().trim(), override: z.string().trim().min(3).max(200).optional() }), raw);
  const p = await getProject(c, projectId);
  if (!DRIVE_RE.test(link)) throw badRequest("Paste a Google Drive link");
  if (projectMoney(await snapshot(c), p).remaining > 0 && !override) throw badRequest("Final files are shared only after the balance is fully paid");
  const next = await patchProject(c, projectId, (x) => {
    x.released = true; x.driveLink = link; x.stage = "delivered";
    x.steps.forEach((st) => { if (st.label === "Delivery") { st.done = true; st.date = today(); } });
    x.deliverables.forEach((d) => { if (!isHardDeliverable(d) && d.status !== "delivered") { d.status = "delivered"; d.deliveredAt = nowIso(); } }); // Ch 13.3
  });
  await tryComplete(c, projectId);
  const msg = await message(c, { projectId, to: p.clientPhone, toName: p.clientName, template: "final_delivery", text: `Hi ${p.clientName}, your final photos & videos are ready! Download: ${link}. Thank you for choosing ${c.studio.brand.name}` });
  await log(c, "Projects", "Approved", `Shared final files with ${p.clientName}${override ? ` (override: ${override})` : ""}`, `/projects/${projectId}`);
  return { project: next, message: msg };
}

/**
 * Ch 18: money is never hard-deleted. "Deleting" a payment takes it out of the totals and reports but keeps the whole record
 * (who, when, why) in `voidedPayments`. The Completed-project lock applies too.
 */
export async function voidPayment(c: Ctx, id: string, reason: string, alreadyKept = false): Promise<VoidedPayment> {
  const pay = await c.docs.get<Payment>("payments", id);
  if (!pay) throw notFound("Payment not found");
  const why = reason.trim();
  if (!why && !alreadyKept) throw badRequest("Give a reason");
  const p = await c.docs.get<import("../domain/types.js").Project>("projects", pay.projectId);
  if (p?.state === "archived") throw badRequest("This project is archived. Restore it first.");
  const rec: VoidedPayment = (await c.docs.get<VoidedPayment>("voidedPayments", id)) ?? { ...pay, voidedAt: nowIso(), voidedBy: c.actor, voidReason: why || "Removed" };
  await c.docs.put("voidedPayments", rec);
  await c.docs.remove("payments", id);
  await log(c, "Payments", "Voided", `Voided ${rupee(pay.amount)} ${pay.type} payment${p ? ` of ${p.clientName}` : ""} — ${rec.voidReason} (kept in the record)`, p ? `/projects/${p.id}` : undefined);
  return rec;
}
export const listVoidedPayments = async (c: Ctx, projectId?: string) => { const all = await c.docs.list<VoidedPayment>("voidedPayments"); return projectId ? all.filter((x) => x.projectId === projectId) : all; };

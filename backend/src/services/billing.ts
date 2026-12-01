// SaaS plans: a studio pays for whole months; features unlock only for the months paid.
// Gateway: Razorpay when RAZORPAY_KEY_ID/SECRET are set, otherwise a built-in test gateway (development only).
import crypto from "node:crypto";
import { z } from "zod";
import type { Plan, PlanPurchase } from "../domain/types.js";
import { planStatus, seatLimit, storageLimitMb } from "../domain/plans.js";
import { addDays, dShort, monthEnd, rupee } from "../lib/dates.js";
import { badRequest, conflict, forbidden, HttpError, notFound } from "../lib/errors.js";
import { parse } from "../lib/validate.js";
import { safeEqual } from "../lib/crypto.js";
import { uid } from "../lib/ids.js";
import { nowIso, today } from "../lib/clock.js";
import { config } from "../config.js";
import { row, rows, run, tx, withStudio } from "../db/connection.js";
import { getStudio, listPlans, saveStudio } from "../db/repo.js";
import { log, ownerOnly, systemCtx, type Ctx } from "./ctx.js";
import type { Member } from "../domain/types.js";

export const GST_PCT = 18;
interface OrderRow { id: string; studio_id: string; plan_id: string; months: number; amount: number; gst: number; total: number; status: "created" | "paid" | "failed"; gateway: "razorpay" | "test"; gateway_order_id: string | null; payment_id: string | null; created_at: string; paid_at: string | null }
interface PurchaseRow { id: string; studio_id: string; studio_name: string; plan_id: string; months: number; amount: number; gst: number; total: number; payment_id: string; invoice_no: string; paid_at: string; starts: string; ends: string }
export const toPurchase = (r: PurchaseRow): PlanPurchase => ({ id: r.id, studioId: r.studio_id, studioName: r.studio_name, planId: r.plan_id, months: r.months, amount: r.amount, gst: r.gst, total: r.total, paymentId: r.payment_id, invoiceNo: r.invoice_no, paidAt: r.paid_at, starts: r.starts, ends: r.ends });

export const plansPublic = () => listPlans();

export async function subscription(c: Ctx) {
  const members = (await c.docs.list<Member>("members")).filter((m) => m.status !== "inactive" && !m.external).length;
  const plan = c.plans.find((p) => p.id === c.studio.planId);
  return {
    planId: c.studio.planId, plan: plan ?? null, status: planStatus(c.studio), started: c.studio.started, ends: c.studio.ends, suspended: c.studio.suspended,
    daysLeft: Math.max(0, Math.round((Date.parse(c.studio.ends) - Date.parse(today())) / 86400_000) + (c.studio.ends >= today() ? 1 : 0)),
    seats: { used: members, limit: seatLimit(c.studio, c.plans) }, storage: { usedMb: c.studio.storageUsedMb, limitMb: c.studio.storageLimitMb },
    gateway: gatewayName(), gstPct: GST_PCT,
  };
}
const gatewayName = () => (config.razorpayKeyId && config.razorpayKeySecret ? "razorpay" : "test") as "razorpay" | "test";

export const quote = (plan: Plan, months: number) => { const amount = plan.monthly * months; const gst = Math.round((amount * GST_PCT) / 100); return { amount, gst, total: amount + gst }; };

export async function createOrder(c: Ctx, raw: unknown, fetcher: typeof fetch = fetch) {
  ownerOnly(c);
  const { planId, months } = parse(z.object({ planId: z.string().min(1), months: z.number().int().min(1).max(12) }), raw);
  const plan = c.plans.find((p) => p.id === planId);
  if (!plan) throw notFound("Plan not found");
  if (c.studio.suspended) throw forbidden("This studio is suspended. Contact support.");
  const used = (await c.docs.list<Member>("members")).filter((m) => m.status !== "inactive" && !m.external).length;
  if (plan.seats !== "Unlimited" && used > plan.seats) throw conflict(`${plan.name} allows ${plan.seats} users but you have ${used}. Deactivate ${used - plan.seats} first.`);
  const gateway = gatewayName();
  if (gateway === "test" && config.isProd) throw new HttpError(503, "Online payments are not configured yet", "gateway_missing");
  const q = quote(plan, months);
  const id = uid("ord");
  let gatewayOrderId: string | null = null;
  if (gateway === "razorpay") {
    const res = await fetcher("https://api.razorpay.com/v1/orders", {
      method: "POST", signal: AbortSignal.timeout(15_000),
      headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString("base64") },
      body: JSON.stringify({ amount: q.total * 100, currency: "INR", receipt: id, notes: { studioId: c.studio.id, orderId: id, planId, months: String(months) } }),
    });
    const j = (await res.json().catch(() => ({}))) as { id?: string; error?: { description?: string } };
    if (!res.ok || !j.id) throw new HttpError(502, j.error?.description ?? "Payment gateway error. Try again.", "gateway_error");
    gatewayOrderId = j.id;
  } else gatewayOrderId = `order_test_${id}`;
  await run("INSERT INTO plan_orders (id, studio_id, plan_id, months, amount, gst, total, status, gateway, gateway_order_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)", id, c.studio.id, planId, months, q.amount, q.gst, q.total, "created", gateway, gatewayOrderId, nowIso());
  return { orderId: id, gateway, gatewayOrderId, keyId: gateway === "razorpay" ? config.razorpayKeyId : undefined, currency: "INR", ...q, plan: plan.name, months };
}

/** Client sends back Razorpay's payment id + signature after checkout. We trust only the HMAC, never the browser's word. */
export async function verifyPayment(c: Ctx, raw: unknown) {
  ownerOnly(c);
  const x = parse(z.object({ orderId: z.string(), paymentId: z.string().min(5).max(80), signature: z.string().min(10).max(200) }), raw);
  const o = await row<OrderRow>("SELECT * FROM plan_orders WHERE id = ? AND studio_id = ?", x.orderId, c.studio.id);
  if (!o) throw notFound("Order not found");
  if (o.gateway !== "razorpay") throw badRequest("This order is not a Razorpay order");
  const want = crypto.createHmac("sha256", config.razorpayKeySecret).update(`${o.gateway_order_id}|${x.paymentId}`).digest("hex");
  if (!safeEqual(want, x.signature)) throw badRequest("Payment could not be verified");
  return await completeOrder(o.id, x.paymentId);
}
/** Development only: pretend the customer paid. */
export async function testPay(c: Ctx, orderId: string) {
  ownerOnly(c);
  if (config.isProd || gatewayName() !== "test") throw forbidden("Test payments are disabled");
  const o = await row<OrderRow>("SELECT * FROM plan_orders WHERE id = ? AND studio_id = ?", orderId, c.studio.id);
  if (!o) throw notFound("Order not found");
  return await completeOrder(o.id, `pay_test_${crypto.randomBytes(5).toString("hex")}`);
}

/** Idempotent: calling twice (browser + webhook) gives one purchase. */
export async function completeOrder(orderId: string, paymentId: string): Promise<PlanPurchase> {
  const first = await row<OrderRow>("SELECT * FROM plan_orders WHERE id = ?", orderId);
  if (!first) throw notFound("Order not found");
  return await withStudio(first.studio_id, async () => {
    await run("SELECT pg_advisory_xact_lock(hashtext('invoice-seq'))"); // invoice numbers never repeat
    const o = await row<OrderRow>("SELECT * FROM plan_orders WHERE id = ?", orderId);
    if (!o) throw notFound("Order not found");
    const already = await row<PurchaseRow>("SELECT * FROM plan_purchases WHERE payment_id = ?", o.payment_id ?? paymentId);
    if (o.status === "paid" && already) return toPurchase(already);
    const studio = await getStudio(o.studio_id);
    const plan = (await listPlans()).find((p) => p.id === o.plan_id);
    if (!studio || !plan) throw notFound("Studio or plan not found");
    const status = planStatus(studio);
    // renewing the same plan early continues after the current end; anything else starts today
    const starts = status === "active" && studio.planId === plan.id ? addDays(studio.ends, 1) : today();
    const ends = monthEnd(starts, o.months);
    const n = ((await row<{ n: number }>("SELECT COUNT(*) n FROM plan_purchases"))?.n ?? 0) + 1;
    const p: PurchaseRow = { id: uid("pp"), studio_id: studio.id, studio_name: studio.brand.name, plan_id: plan.id, months: o.months, amount: o.amount, gst: o.gst, total: o.total, payment_id: paymentId, invoice_no: `SC-INV-${today().slice(0, 4)}-${1000 + n}`, paid_at: nowIso(), starts, ends };
    await run("INSERT INTO plan_purchases (id, studio_id, studio_name, plan_id, months, amount, gst, total, payment_id, invoice_no, paid_at, starts, ends) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", p.id, p.studio_id, p.studio_name, p.plan_id, p.months, p.amount, p.gst, p.total, p.payment_id, p.invoice_no, p.paid_at, p.starts, p.ends);
    await run("UPDATE plan_orders SET status = 'paid', payment_id = ?, paid_at = ? WHERE id = ?", paymentId, nowIso(), orderId);
    await saveStudio({ ...studio, planId: plan.id, started: starts, ends, suspended: studio.suspended, storageLimitMb: storageLimitMb(plan.id) });
    await log(await systemCtx(studio.id, studio.brand.name), "Billing", "Created", `Bought ${plan.name} for ${o.months} month${o.months > 1 ? "s" : ""} — ${rupee(o.total)} (valid ${dShort(starts)} to ${dShort(ends)})`, "/billing");
    return toPurchase(p);
  });
}

/** Razorpay → us. Signature is over the raw body. Returns true when it did something. */
export async function razorpayWebhook(rawBody: string, signature: string | undefined) {
  if (!config.razorpayWebhookSecret) throw forbidden("Webhook is not configured");
  const want = crypto.createHmac("sha256", config.razorpayWebhookSecret).update(rawBody).digest("hex");
  if (!signature || !safeEqual(want, signature)) throw forbidden("Bad signature");
  const ev = JSON.parse(rawBody) as { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string; status?: string } } } };
  const pay = ev.payload?.payment?.entity;
  if (!["payment.captured", "order.paid"].includes(ev.event ?? "") || !pay?.id || !pay.order_id) return false;
  const o = await row<OrderRow>("SELECT * FROM plan_orders WHERE gateway_order_id = ?", pay.order_id);
  if (!o) return false;
  await completeOrder(o.id, pay.id);
  return true;
}

export async function switchPlan(c: Ctx, raw: unknown) {
  const { planId } = parse(z.object({ planId: z.enum(["studio", "pro", "business", "trial"]) }), raw);
  const studio = await getStudio(c.studio.id);
  if (!studio) throw notFound("Studio not found");
  const starts = today();
  const ends = monthEnd(starts, 12);
  const updated = {
    ...studio,
    planId,
    started: starts,
    ends,
    storageLimitMb: storageLimitMb(planId),
  };
  await saveStudio(updated);
  c.studio.planId = planId;
  c.studio.started = starts;
  c.studio.ends = ends;
  c.studio.storageLimitMb = updated.storageLimitMb;
  await log(c, "Billing", "Updated", `Switched studio subscription plan to ${planId.toUpperCase()}`, "/billing");
  return await subscription(c);
}

export const listPurchases = async (c: Ctx) => (await rows<PurchaseRow>("SELECT * FROM plan_purchases WHERE studio_id = ? ORDER BY paid_at DESC", c.studio.id)).map(toPurchase);
export async function invoice(c: Ctx, purchaseId: string) {
  const r = await row<PurchaseRow>("SELECT * FROM plan_purchases WHERE id = ? AND studio_id = ?", purchaseId, c.studio.id);
  if (!r) throw notFound("Invoice not found");
  const p = toPurchase(r);
  return {
    ...p, gstPct: GST_PCT, plan: c.plans.find((x) => x.id === p.planId)?.name ?? p.planId,
    billedTo: { name: c.studio.brand.name, address: c.studio.business.address, state: c.studio.business.state, gstin: c.studio.business.gstin, email: c.studio.business.email },
  };
}

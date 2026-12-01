import { Router } from "express";
import type { Request } from "express";
import { config } from "../../config.js";
import { rows } from "../../db/connection.js";
import { setNow } from "../../lib/clock.js";
import { forbidden, notFound } from "../../lib/errors.js";
import { safeEqual } from "../../lib/crypto.js";
import * as wa from "../../modules/wa/service.js";
import { razorpayWebhook } from "../../services/billing.js";
import { runAll } from "../../services/jobs.js";
import { h } from "../util.js";

export const system = Router();
type Raw = Request & { rawBody?: string };

system.get("/health", h<Request>(() => ({ ok: true, time: new Date().toISOString() })));

/** Run the periodic jobs from an external cron (needed only when WA_WORKER=off or the host sleeps). */
system.post("/jobs/run", h<Request>(async (req) => {
  const given = String(req.headers["x-cron-secret"] ?? "");
  if (!config.cronSecret || !safeEqual(given, config.cronSecret)) throw forbidden();
  const reminders = await wa.tick();
  const studios = await runAll();
  return { reminders, studios };
}));

// ---- Meta WhatsApp webhook (delivery receipts). One URL for every studio; the studio is found from its verify token / phone number id. ----
const waRows = async () => (await rows<{ studio_id: string; data: wa.WaSettings }>("SELECT studio_id, data FROM wa_settings")).map((r) => ({ studioId: r.studio_id, s: r.data }));

system.get("/wa/webhook", h<Request>(async (req, res) => {
  const mode = req.query["hub.mode"], token = String(req.query["hub.verify_token"] ?? ""), challenge = String(req.query["hub.challenge"] ?? "");
  const ok = mode === "subscribe" && token.length >= 8 && (await waRows()).some((r) => safeEqual(r.s.verifyToken ?? "", token));
  if (!ok) throw forbidden("Verify token does not match");
  res.type("text/plain").send(challenge);
}));

system.post("/wa/webhook", h<Raw>(async (req, res) => {
  const raw = req.rawBody ?? JSON.stringify(req.body ?? {});
  const body = req.body as { entry?: { changes?: { value?: { metadata?: { phone_number_id?: string }; statuses?: { id: string; status: string; errors?: { title?: string; message?: string }[] }[] } }[] }[] };
  const all = await waRows();
  let updated = 0;
  for (const e of body.entry ?? []) for (const ch of e.changes ?? []) {
    const v = ch.value;
    if (!v?.statuses?.length) continue;
    const phoneId = v.metadata?.phone_number_id;
    const studio = all.find((r) => r.s.phoneNumberId && r.s.phoneNumberId === phoneId);
    if (!studio) continue;
    if (!await wa.verifySignature(studio.studioId, raw, String(req.headers["x-hub-signature-256"] ?? "") || null)) throw forbidden("Bad signature");
    updated += await wa.applyStatusUpdates(v.statuses);
  }
  res.json({ ok: true, updated });
}));

system.post("/webhooks/razorpay", h<Raw>(async (req) => ({ ok: true, handled: await razorpayWebhook(req.rawBody ?? "", String(req.headers["x-razorpay-signature"] ?? "") || undefined) })));

/** Test helper: move the server clock. Only exists outside production. */
system.post("/_test/clock", h<Request>((req) => {
  if (!config.allowClock) throw notFound();
  const v = req.body?.now;
  setNow(v ? new Date(v) : null);
  return { now: v ?? null };
}));

// WhatsApp reminders — the owner's screens: rules (which days, what time), connection settings, message queue, test send.
import { z } from "zod";
import type { Project } from "../domain/types.js";
import { hasFeature } from "../domain/plans.js";
import { badRequest } from "../lib/errors.js";
import { parse, zTime } from "../lib/validate.js";
import * as wa from "../modules/wa/service.js";
import { validPhone } from "../modules/wa/sender.js";
import { log, ownerOnly, type Ctx } from "./ctx.js";
import { syncProject } from "./wasync.js";

export async function overview(c: Ctx) {
  const s = await wa.getSettings(c.studio.id);
  return {
    automatic: hasFeature(c.studio, c.plans, "wa_auto") && !s.paused && s.mode === "live",
    planAllowsAutomatic: hasFeature(c.studio, c.plans, "wa_auto"),
    settings: wa.publicSettings(await ensureName(c, s)),
    rules: await wa.getRules(c.studio.id),
    counts: await wa.counts(c.studio.id),
  };
}
async function ensureName(c: Ctx, s: wa.WaSettings) {
  if (s.studioName === "Our studio" && c.studio.brand.name) return await wa.saveSettings(c.studio.id, { studioName: c.studio.brand.name });
  return s;
}

const Rule = z.object({ offset: z.number().int().min(0).max(5), enabled: z.boolean(), time: zTime });
export async function saveRules(c: Ctx, raw: unknown) {
  ownerOnly(c);
  const rules = parse(z.array(Rule).min(1).max(6), raw);
  try { return await wa.saveRules(c.studio.id, rules); } catch (e) { throw badRequest(e instanceof Error ? e.message : "Invalid rules"); }
}

const TplName = z.string().trim().regex(/^[a-z0-9_]{1,100}$/, "Template names use lowercase letters, numbers and _");
const Settings = z.object({
  mode: z.enum(["mock", "live"]), phoneNumberId: z.string().trim().regex(/^\d{5,25}$/, "Phone Number ID is numbers only").or(z.literal("")),
  wabaId: z.string().trim().regex(/^\d{5,25}$/, "WABA ID is numbers only").or(z.literal("")), token: z.string().trim().max(1000), apiVersion: z.string().regex(/^v\d{1,2}\.\d{1,2}$/),
  language: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/), verifyToken: z.string().trim().min(8).max(100), appSecret: z.string().trim().max(200), studioName: z.string().trim().min(1).max(80), paused: z.boolean(),
  templates: z.object({ assigned: TplName, days: TplName, tomorrow: TplName, today: TplName }).partial(),
}).partial().strict();

export async function saveSettings(c: Ctx, raw: unknown) {
  ownerOnly(c);
  const p = parse(Settings, raw);
  const cur = await wa.getSettings(c.studio.id);
  const next = { ...cur, ...p };
  if (next.mode === "live") {
    const token = p.token && !p.token.startsWith("••••") ? p.token : cur.token;
    if (!next.phoneNumberId || !token) throw badRequest("To go live, enter the Phone Number ID and the permanent token");
  }
  const saved = await wa.saveSettings(c.studio.id, { ...p, templates: p.templates ? ({ ...cur.templates, ...p.templates } as wa.WaSettings["templates"]) : undefined });
  await log(c, "Reminders", "Updated", `WhatsApp settings saved (${saved.mode} mode)`, "/reminders");
  return wa.publicSettings(saved);
}

export const listJobs = (c: Ctx, f: { status?: string; shootId?: string; limit?: number }) => wa.listJobs(c.studio.id, f);
export async function jobAction(c: Ctx, id: string, action: "retry" | "manual_sent" | "cancel") {
  try { return await wa.jobAction(c.studio.id, id, action); } catch (e) { throw badRequest(e instanceof Error ? e.message : "Not possible"); }
}
export async function testSend(c: Ctx, raw: unknown) {
  ownerOnly(c);
  const { to } = parse(z.object({ to: z.string().trim() }), raw);
  if (!validPhone(to)) throw badRequest("Enter a valid WhatsApp number");
  const r = await wa.sendTest(c.studio.id, to);
  return { ok: r.ok, mode: r.mode, error: r.error, text: r.text };
}
/** Rebuild the whole reminder queue from the projects (use after changing rules, or when connecting WhatsApp for the first time). */
export async function resyncAll(c: Ctx) {
  ownerOnly(c);
  let n = 0;
  for (const p of await c.docs.list<Project>("projects")) if (p.state !== "archived" && p.stage !== "cancelled") { await syncProject(c, p, false); n++; }
  await wa.rebuildStudio(c.studio.id);
  return { projects: n };
}

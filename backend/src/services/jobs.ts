// Daily / periodic jobs. All idempotent, so they can run every few minutes from the built-in scheduler or from an external cron.
import type { Project, Proposal, SheetSource } from "../domain/types.js";
import { completionBlockers } from "../domain/rules.js";
import { isUsable, hasFeature } from "../domain/plans.js";
import { listStudios, saveStudio } from "../db/repo.js";
import { now, today as istToday } from "../lib/clock.js";
import { snapshot, systemCtx, type Ctx } from "./ctx.js";
import { handOffEvent } from "./post.js";
import { moveToCompleted } from "./projects.js";
import { syncSheet } from "./intake.js";
import { runChapterJobs, type ChapterJobResult } from "./dailyjobs.js";

export interface DailyResult { expired: number; handedOff: number; alerts: number; completed: number; sheetsSynced: number; chapter?: ChapterJobResult }

/**
 *  1. proposals whose validity passed → Expired
 *  2. footage of yesterday's shoots → editors (at the studio's hand-off time) / alert when nobody uploaded
 *  3. finished projects → Completed (when the studio switched auto-complete on)
 *  4. Google Sheets → leads (about hourly, only on plans with sheet sync)
 */
export async function runForStudio(studioId: string, day = istToday()): Promise<DailyResult> {
  const c: Ctx = await systemCtx(studioId, "System");
  const out: DailyResult = { expired: 0, handedOff: 0, alerts: 0, completed: 0, sheetsSynced: 0 };
  for (const p of await c.docs.list<Proposal>("proposals")) {
    if (["sent", "viewed"].includes(p.status) && !p.projectId && !p.lostAt && p.validUntil && p.validUntil < day) { await c.docs.patch<Proposal>("proposals", p.id, { status: "expired" }); out.expired++; }
  }
  for (const p of await c.docs.list<Project>("projects")) {
    if (p.state === "archived" || p.stage === "cancelled") continue;
    for (const e of p.events) if (!e.cancelled) { const r = await handOffEvent(c, p.id, e.id, day); out.handedOff += r.handedOff; out.alerts += r.alerts; }
  }
  if (c.studio.business.autoComplete) {
    for (const p of await c.docs.list<Project>("projects")) {
      if (p.state !== "active" || p.stage === "cancelled") continue;
      if (!completionBlockers(await snapshot(c), p).length) { try { await moveToCompleted(c, p.id); out.completed++; } catch { /* a blocker appeared meanwhile */ } }
    }
  }
  if (hasFeature(c.studio, c.plans, "sheet_sync")) {
    for (const s of await c.docs.list<SheetSource>("sheetSources")) {
      if (s.lastSync && now().getTime() - Date.parse(s.lastSync) < 3600_000) continue;
      try { await syncSheet(c, s.id); out.sheetsSynced++; } catch { /* error is stored on the sheet */ }
    }
  }
  out.chapter = await runChapterJobs(c, day, c.studio.lastDailyRun !== day); // Ch 14.2 / 15
  await saveStudio({ ...c.studio, lastDailyRun: day });
  return out;
}

/** Every studio that can use the app (expired or suspended ones are skipped). */
export async function runAll(day = istToday()) {
  const results: Record<string, DailyResult> = {};
  for (const s of await listStudios()) {
    if (!isUsable(s, day)) continue;
    try { results[s.id] = await runForStudio(s.id, day); } catch (e) { console.error(`[jobs] studio ${s.id} failed:`, e); }
  }
  return results;
}

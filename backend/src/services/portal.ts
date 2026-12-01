// Client portal: one private link per project showing dates, payments and files. No login — the token is the key.
import { row } from "../db/connection.js";
import { addPublicToken } from "../db/repo.js";
import { projectMoney } from "../domain/rules.js";
import type { Task } from "../domain/types.js";
import { randomToken } from "../lib/crypto.js";
import { getProject, publicUrl, snapshot, type Ctx } from "./ctx.js";

export async function portalLink(c: Ctx, projectId: string) {
  await getProject(c, projectId);
  const ex = await row<{ token: string }>("SELECT token FROM public_tokens WHERE kind = 'portal' AND studio_id = ? AND ref_id = ?", c.studio.id, projectId);
  const token = ex?.token ?? randomToken(18);
  if (!ex) await addPublicToken(token, "portal", c.studio.id, projectId);
  return { token, link: publicUrl(`/portal?t=${token}`) };
}

export async function portalView(c: Ctx, projectId: string) {
  const p = await getProject(c, projectId);
  const snap = await snapshot(c);
  const m = projectMoney(snap, p);
  return {
    client: p.clientName, number: p.number, stage: p.stage, state: p.state, expectedDelivery: p.expectedDelivery,
    studio: { name: c.studio.brand.name, logo: c.studio.brand.logo, primary: c.studio.brand.primary, phone: c.studio.business.phone, upi: c.studio.business.upi },
    shoots: p.events.filter((e) => !e.cancelled).map((e) => ({ name: e.name, date: e.date, callTime: e.callTime, venue: e.venue })),
    money: { total: m.budget, paid: m.paid, remaining: Math.max(0, m.remaining), status: m.status },
    schedule: p.schedule.map((s) => ({ label: s.label, amount: s.amount, due: s.due, status: s.status })),
    steps: p.steps.map((s) => ({ label: s.label, date: s.date, done: s.done })),
    deliverables: snap.tasks.filter((t: Task) => t.projectId === projectId).map((t) => ({ title: t.title, status: t.status, reviewToken: t.sentToClientAt && t.status === "ready" ? t.reviewToken : undefined })),
    files: p.released ? { driveLink: p.driveLink } : null, // final files appear only after release
  };
}

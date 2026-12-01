import { Router } from "express";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import * as F from "../../services/finance.js";
import * as T from "../../services/team.js";
import * as I from "../../services/intake.js";
import * as R from "../../services/reminders.js";
import * as Rep from "../../services/reports.js";
import * as Post from "../../services/post.js";
import { voidPayment } from "../../services/payments.js";
import { assertNotLocked } from "../../services/finance.js";
import type { Expense, Handover, Payment } from "../../domain/types.js";
import { COLLS, type Coll } from "../../db/connection.js";
import { planStatus } from "../../domain/plans.js";
import { allow, office, ownerOnly } from "../middleware.js";
import { h, param, q, qn } from "../util.js";
import { forbidden, notFound } from "../../lib/errors.js";

export const back = Router();

// ---- role scoping for the generic sync (crew / editor must never see or change the whole studio) ----
type Any = { id: string; memberId?: string; editorId?: string; taskId?: string; projectId?: string | null; events?: { slots?: { memberId?: string }[] }[] };
const OFFICE_ROLES = ["owner", "admin", "staff"];
const isOfficeUser = (c: import("../../services/ctx.js").Ctx) => OFFICE_ROLES.includes(c.user.role);
/** Collections every signed-in member may read (reference data, no client or money information). */
const SHARED_READ = new Set<string>(["eventTypes", "crewRoles", "deliverables", "presets", "albumTemplates", "members", "notifications"]);
function scopeForRole(c: import("../../services/ctx.js").Ctx, data: Record<string, unknown>) {
  if (isOfficeUser(c)) return;
  const me = c.user.memberId;
  const list = <T,>(k: string) => (data[k] as T[] | undefined) ?? [];
  const projects = list<Any>("projects"), tasks = list<Any>("tasks");
  const myTasks = tasks.filter((t) => (c.user.role === "editor" || c.user.role === "crew") && !!me && t.editorId === me);
  const myTaskIds = new Set(myTasks.map((t) => t.id));
  const myProjectIds = new Set<string>(c.user.role === "crew"
    ? [...projects.filter((p) => (p.events ?? []).some((e) => (e.slots ?? []).some((s) => !!me && s.memberId === me))).map((p) => p.id), ...myTasks.map((t) => String(t.projectId))]
    : myTasks.map((t) => String(t.projectId)));
  const mine: Record<string, unknown[]> = {
    projects: projects.filter((p) => myProjectIds.has(p.id)),
    tasks: myTasks,
    proofComments: list<Any>("proofComments").filter((x) => !!x.taskId && myTaskIds.has(x.taskId)),
    handovers: c.user.role === "crew" ? list<Any>("handovers").filter((x) => !!me && x.memberId === me) : [],
    expenses: c.user.role === "crew" ? list<Any>("expenses").filter((x) => !!me && x.memberId === me) : [],
    blocks: list<Any>("blocks").filter((x) => !!me && x.memberId === me),
  };
  for (const k of COLLS) {
    if (SHARED_READ.has(k)) continue;
    data[k] = k in mine ? mine[k] : [];
  }
}
/** Write rules of /data/* for crew + editor. Returns "ignore" when the write must be silently dropped (the dedicated, checked endpoint already did the real work). */
async function roleDataGuard(req: import("../util.js").AuthReq, c: Coll, id?: string): Promise<"ok" | "ignore"> {
  const ctx = req.ctx;
  if (isOfficeUser(ctx)) return "ok";
  const me = ctx.user.memberId;
  const body = (req.body ?? {}) as Any;
  if (c === "handovers" || c === "tasks") return "ignore"; // crew: /handovers/* endpoints · editor: /tasks/* endpoints decide, never the generic sync
  if (c === "notifications") { if (req.method === "DELETE") throw forbidden(); return "ok"; }
  const own = async (coll: Coll) => { const cur = id ? await ctx.docs.get<Any>(coll, id) : undefined; if (cur && cur.memberId !== me) throw forbidden("This record is not yours"); };
  if (ctx.user.role === "crew" && (c === "expenses" || c === "blocks")) {
    if (!me) throw forbidden();
    await own(c);
    if (req.method !== "DELETE") { if (body.memberId && body.memberId !== me) throw forbidden("This record is not yours"); if (req.method === "POST") body.memberId = me; }
    return "ok";
  }
  if ((ctx.user.role === "editor" || ctx.user.role === "crew") && c === "proofComments") {
    const t = body.taskId ? await ctx.docs.get<Any>("tasks", body.taskId) : undefined;
    if (req.method === "POST" && (!t || t.editorId !== me)) throw forbidden("This task is not yours");
    return "ok";
  }
  throw forbidden("Your role cannot change this data");
}

// ---- full bootstrap & generic data sync ----
back.get("/bootstrap", allow("owner", "admin", "staff", "crew", "editor"), h(async (req) => {
  const result: Record<string, unknown> = {};
  for (const c of COLLS) {
    if (c === "handovers") {
      result[c] = await Post.dedupeAndMergeHandovers(req.ctx);
    } else {
      result[c] = await req.ctx.docs.list(c);
    }
  }
  scopeForRole(req.ctx, result); // crew / editor only receive their own slice of the studio's data
  result.members = (result.members as import("../../domain/types.js").Member[]).map((m) => T.redactMember(req.ctx, m)); // Ch 18: Aadhaar / bank only for Owner + Admin
  return {
    ...result,
    brand: req.ctx.studio.brand,
    business: req.ctx.studio.business,
    subscription: req.ctx.studio.planId ? {
      planId: req.ctx.studio.planId,
      started: req.ctx.studio.started,
      ends: req.ctx.studio.ends,
      suspended: req.ctx.studio.suspended,
      status: planStatus(req.ctx.studio),
      storageUsedMb: req.ctx.studio.storageUsedMb,
      storageLimitMb: req.ctx.studio.storageLimitMb,
    } : null,
  };
}));

/** The generic sync endpoints still obey the money / lock rules (Ch 13.3, Ch 18). */
const dataGuard = async (req: import("../util.js").AuthReq, c: Coll, id?: string) => {
  const body = (req.body ?? {}) as { projectId?: string | null };
  if (c === "expenses") { const cur = id ? await req.ctx.docs.get<Expense>("expenses", id) : undefined; await assertNotLocked(req.ctx, cur?.projectId ?? body.projectId); }
  if (c === "voidedPayments" && req.method === "DELETE") throw notFound("Voided payments are kept for good");
  if (c === "payments" && req.method === "PATCH") throw notFound("Payments cannot be edited — void it and record a new one");
};
back.post("/data/:coll", allow("owner", "admin", "staff", "crew", "editor"), h(async (req) => {
  const c = req.params.coll as Coll;
  if (!COLLS.includes(c)) throw notFound("Unknown collection");
  if (await roleDataGuard(req, c) === "ignore") return { ok: true };
  await dataGuard(req, c);
  if (c === "handovers") {
    const incoming = req.body as Handover;
    const all = await Post.dedupeAndMergeHandovers(req.ctx);
    const sameShootMember = all.find(
      (x) => x.projectId === incoming.projectId && x.eventId === incoming.eventId && x.memberId === incoming.memberId
    );
    if (sameShootMember && sameShootMember.id !== incoming.id) {
      // Never create a duplicate row for the same (projectId, eventId, memberId)
      return sameShootMember;
    }
  }
  return await req.ctx.docs.put(c, req.body);
}));

back.patch("/data/:coll/:id", allow("owner", "admin", "staff", "crew", "editor"), h(async (req) => {
  const c = req.params.coll as Coll;
  if (!COLLS.includes(c)) throw notFound("Unknown collection");
  if (await roleDataGuard(req, c, req.params.id) === "ignore") return { ok: true };
  await dataGuard(req, c, req.params.id);
  return await req.ctx.docs.patch(c, req.params.id, req.body);
}));

back.delete("/data/:coll/:id", allow("owner", "admin", "staff", "crew", "editor"), h(async (req) => {
  const c = req.params.coll as Coll;
  if (!COLLS.includes(c)) throw notFound("Unknown collection");
  if (await roleDataGuard(req, c, req.params.id) === "ignore") return { ok: true };
  await dataGuard(req, c, req.params.id);
  if (c === "payments") { // never hard-deleted: kept as a voided payment (the browser may have saved its own voided copy first)
    const kept = await req.ctx.docs.get("voidedPayments", req.params.id);
    if (!await req.ctx.docs.get<Payment>("payments", req.params.id)) return { ok: true };
    await voidPayment(req.ctx, req.params.id, String(req.query.reason ?? "Removed"), !!kept);
    return { ok: true };
  }
  await req.ctx.docs.remove(c, req.params.id);
  return { ok: true };
}));

// ---- dashboard + inbox ----
back.get("/dashboard", office, h((req) => F.dashboard(req.ctx)));
back.get("/notifications", allow("owner", "staff", "crew", "editor"), h((req) => F.listNotifications(req.ctx, qn(req, "limit", 100))));
back.post("/notifications/read-all", allow("owner", "staff", "crew", "editor"), h(async (req) => { await F.markAllRead(req.ctx); return { ok: true }; }));
back.get("/activity", office, h((req) => F.listActivity(req.ctx, qn(req, "limit", 200))));
back.get("/messages", office, h((req) => F.listMessages(req.ctx, { projectId: q(req, "projectId"), limit: qn(req, "limit", 200) })));
back.put("/messages/:id/status", office, h((req) => F.markMessage(req.ctx, param(req, "id"), req.body?.status)));

// ---- expenses, payouts, finance ----
back.get("/expenses", allow("owner", "staff", "crew"), h((req) => F.listExpenses(req.ctx, { projectId: q(req, "projectId"), status: q(req, "status"), from: q(req, "from"), to: q(req, "to") })));
back.post("/expenses", allow("owner", "staff", "crew"), h((req, res) => { res.status(201); return F.createExpense(req.ctx, req.body); }));
back.put("/expenses/:id/status", office, h((req) => F.setExpenseStatus(req.ctx, param(req, "id"), req.body?.status)));
back.delete("/expenses/:id", allow("owner", "staff", "crew"), h(async (req) => { await F.deleteExpense(req.ctx, param(req, "id")); }));
back.get("/finance/report", ownerOnly, h((req) => F.financeReport(req.ctx, { from: q(req, "from"), to: q(req, "to") })));
back.get("/finance/payouts", allow("owner", "staff", "crew"), h((req) => F.payouts(req.ctx, { memberId: q(req, "memberId"), from: q(req, "from"), to: q(req, "to") })));
back.put("/finance/payouts/paid", office, h((req) => F.markPayout(req.ctx, String(req.body?.projectId), String(req.body?.eventId), String(req.body?.slotId), req.body?.paid !== false)));

// ---- Ch 14: P&L (Owner / Admin), marketing spend ----
back.get("/finance/pnl/projects/:id", office, h((req) => Rep.projectPnl(req.ctx, param(req, "id"))));
back.get("/finance/pnl/company", office, h((req) => Rep.companyReport(req.ctx, req.query)));
back.get("/finance/pnl/company.csv", office, h(async (req, res) => { res.type("text/csv"); return await Rep.companyReportCsv(req.ctx, req.query); }));
back.get("/finance/marketing", office, h((req) => Rep.marketingReport(req.ctx, req.query)));
back.get("/finance/marketing-spend", office, h((req) => Rep.listMarketingSpend(req.ctx)));
back.post("/finance/marketing-spend", office, h((req, res) => { res.status(201); return Rep.saveMarketingSpend(req.ctx, req.body); }));
back.put("/finance/marketing-spend/:id", office, h((req) => Rep.saveMarketingSpend(req.ctx, req.body, param(req, "id"))));
back.delete("/finance/marketing-spend/:id", office, h(async (req) => { await Rep.deleteMarketingSpend(req.ctx, param(req, "id")); }));

// ---- Ch 15: editable WhatsApp texts (Tamil + English) ----
back.get("/settings/messages", allow("owner", "staff"), h((req) => T.listMessageTemplates(req.ctx)));
back.put("/settings/messages", ownerOnly, h((req) => T.updateMessageTemplate(req.ctx, req.body)));

// ---- settings ----
back.get("/settings", allow("owner", "staff"), h((req) => ({ brand: req.ctx.studio.brand, business: { ...req.ctx.studio.business, bank: req.ctx.user.role === "owner" ? req.ctx.studio.business.bank : "" } })));
back.put("/settings/brand", ownerOnly, h((req) => T.updateBrand(req.ctx, req.body)));
back.put("/settings/business", ownerOnly, h((req) => T.updateBusiness(req.ctx, req.body)));

// ---- team ----
back.get("/team/members", allow("owner", "staff"), h((req) => T.listMembers(req.ctx)));
back.post("/team/members", ownerOnly, h((req, res) => { res.status(201); return T.addMember(req.ctx, req.body); }));
back.put("/team/members/:id", ownerOnly, h((req) => T.updateMember(req.ctx, param(req, "id"), req.body)));
back.delete("/team/members/:id", ownerOnly, h(async (req) => { await T.removeMember(req.ctx, param(req, "id")); }));
back.post("/team/members/:id/invite", ownerOnly, h((req) => T.inviteMember(req.ctx, param(req, "id"), req.body)));
back.get("/team/members/:id/future-work", ownerOnly, h((req) => T.futureWork(req.ctx, param(req, "id"))));

// ---- catalogues (event types, crew roles, deliverables, presets, message templates) ----
const cat = (req: { params: Record<string, string> }) => { const n = req.params.name as T.CatalogName; if (!T.CATALOGS.includes(n)) throw notFound("Unknown list"); return n; };
back.get("/catalog/:name", allow("owner", "staff", "crew", "editor"), h((req) => T.listCatalog(req.ctx, cat(req))));
back.post("/catalog/:name", ownerOnly, h((req, res) => { res.status(201); return T.saveCatalogItem(req.ctx, cat(req), req.body); }));
back.put("/catalog/:name/:id", ownerOnly, h((req) => T.saveCatalogItem(req.ctx, cat(req), req.body, param(req, "id"))));
back.delete("/catalog/:name/:id", ownerOnly, h(async (req) => { await T.deleteCatalogItem(req.ctx, cat(req), param(req, "id")); }));

// ---- inquiry pages + Google Sheets ----
back.get("/inquiry-pages", office, h((req) => T.listInquiryPages(req.ctx)));
back.post("/inquiry-pages", ownerOnly, h((req, res) => { res.status(201); return T.saveInquiryPage(req.ctx, req.body); }));
back.put("/inquiry-pages/:id", ownerOnly, h((req) => T.saveInquiryPage(req.ctx, req.body, param(req, "id"))));
back.delete("/inquiry-pages/:id", ownerOnly, h(async (req) => { await T.deleteInquiryPage(req.ctx, param(req, "id")); }));
back.get("/sheets", office, h((req) => I.listSheets(req.ctx)));
back.post("/sheets", ownerOnly, h((req, res) => { res.status(201); return I.saveSheet(req.ctx, req.body); }));
back.put("/sheets/:id", ownerOnly, h((req) => I.saveSheet(req.ctx, req.body, param(req, "id"))));
back.delete("/sheets/:id", ownerOnly, h(async (req) => { await I.deleteSheet(req.ctx, param(req, "id")); }));
back.post("/sheets/:id/sync", ownerOnly, h((req) => I.syncSheet(req.ctx, param(req, "id"))));

// ---- WhatsApp reminders ----
back.get("/reminders", office, h((req) => R.overview(req.ctx)));
back.put("/reminders/rules", ownerOnly, h((req) => R.saveRules(req.ctx, req.body)));
back.put("/reminders/settings", ownerOnly, h((req) => R.saveSettings(req.ctx, req.body)));
back.get("/reminders/jobs", office, h((req) => R.listJobs(req.ctx, { status: q(req, "status"), shootId: q(req, "shootId"), limit: qn(req, "limit", 300) })));
back.post("/reminders/jobs/:id/:action", office, h(async (req) => {
  const a = param(req, "action");
  if (!["retry", "manual_sent", "cancel"].includes(a)) throw notFound("Unknown action");
  return await R.jobAction(req.ctx, param(req, "id"), a as "retry" | "manual_sent" | "cancel");
}));
back.post("/reminders/test", ownerOnly, h((req) => R.testSend(req.ctx, req.body)));
back.post("/reminders/resync", ownerOnly, h((req) => R.resyncAll(req.ctx)));

// ---- Album template PDFs: the ORIGINAL PDF is stored on disk (not squeezed into the database) and opened as-is ----
const PDF_ROOT = fileURLToPath(new URL("../../../data/album-pdfs/", import.meta.url));
const TEMPLATE_FOLDER = fileURLToPath(new URL("../../../../Album Templates/", import.meta.url));
const MAX_ALBUM_PDF = 400 * 1024 * 1024;
const safeId = (s: string) => { if (!/^[A-Za-z0-9_-]{1,80}$/.test(s)) throw notFound("Bad template id"); return s; };
const pdfPath = (studioId: string, id: string) => path.join(PDF_ROOT, studioId.replace(/[^\w-]/g, "_"), `${safeId(id)}.pdf`);

// plain handler (not h()): a long upload must not hold the studio-wide transaction lock
back.put("/album-templates/:id/pdf", office, (rq, res, next) => { void (async () => {
  const req = rq as unknown as import("../util.js").AuthReq;
  const file = pdfPath(req.ctx.studio.id, param(req, "id"));
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.part`;
  let size = 0, head = Buffer.alloc(0);
  const guard = new Transform({ transform(chunk: Buffer, _e, cb) {
    size += chunk.length;
    if (head.length < 5) head = Buffer.concat([head, chunk]).subarray(0, 5);
    if (size > MAX_ALBUM_PDF) return cb(new Error("PDF is too large (limit 400 MB)"));
    cb(null, chunk);
  } });
  try { await pipeline(req, guard, fs.createWriteStream(tmp)); } catch (e) { await fsp.rm(tmp, { force: true }); throw e; }
  if (head.toString("latin1") !== "%PDF-") { await fsp.rm(tmp, { force: true }); throw notFound("This is not a PDF file"); }
  await fsp.rename(tmp, file);
  res.json({ ok: true, size });
})().catch(next); });

back.get("/album-templates/:id/pdf", allow("owner", "admin", "staff", "crew", "editor"), h(async (req, res) => {
  const file = pdfPath(req.ctx.studio.id, param(req, "id"));
  if (!fs.existsSync(file)) throw notFound("No PDF stored for this template");
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", "inline");
  await new Promise<void>((resolve) => res.sendFile(file, () => resolve()));
}));

/** One-click: bring the PDFs from the project's "Album Templates" folder in as real templates and drop the unused sample designs. */
back.post("/album-templates/import-folder", office, h(async (req) => {
  const docs = req.ctx.docs;
  type Tpl = { id: string; code: string; name: string; tags: string[]; hue: number; preview?: string; pages?: string[]; pdfSize?: number; pdfName?: string; active: boolean };
  let files: string[] = [];
  try { files = (await fsp.readdir(TEMPLATE_FOLDER)).filter((f) => /\.pdf$/i.test(f)).sort(); } catch { throw notFound("Album Templates folder not found next to the project"); }
  const existing = await docs.list<Tpl>("albumTemplates");
  let n = existing.reduce((m, t) => Math.max(m, parseInt(t.code.replace(/\D/g, ""), 10) || 0), 0);
  const added: string[] = [];
  for (const f of files) {
    const name = f.replace(/\.pdf$/i, "").trim();
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const id = `at_pdf_${slug}`.slice(0, 80);
    const have = existing.find((t) => t.id === id);
    if (have) { // already imported: refresh the preview pages if the folder now has a different (e.g. complete) set
      const d = path.join(TEMPLATE_FOLDER, ".pages", slug);
      let files2: string[] = []; try { files2 = (await fsp.readdir(d)).filter((x) => /\.jpe?g$/i.test(x)).sort(); } catch { /* none */ }
      if (files2.length && files2.length !== (have.pages?.length ?? 0)) {
        const pg = await Promise.all(files2.map(async (x) => `data:image/jpeg;base64,${(await fsp.readFile(path.join(d, x))).toString("base64")}`));
        await docs.put<Tpl>("albumTemplates", { ...have, preview: pg[0], pages: pg });
      }
      continue;
    }
    const dst = pdfPath(req.ctx.studio.id, id);
    await fsp.mkdir(path.dirname(dst), { recursive: true });
    await fsp.copyFile(path.join(TEMPLATE_FOLDER, f), dst);
    const dir = path.join(TEMPLATE_FOLDER, ".pages", slug);
    let pages: string[] = [];
    try { pages = await Promise.all((await fsp.readdir(dir)).filter((x) => /\.jpe?g$/i.test(x)).sort().map(async (x) => `data:image/jpeg;base64,${(await fsp.readFile(path.join(dir, x))).toString("base64")}`)); } catch { /* previews optional */ }
    n += 1;
    await docs.put<Tpl>("albumTemplates", { id, code: `AT-${String(n).padStart(3, "0")}`, name, tags: ["PDF"], hue: (n * 53) % 360, preview: pages[0], pages: pages.length ? pages : undefined, pdfSize: (await fsp.stat(dst)).size, pdfName: f, active: true });
    added.push(name);
  }
  // recover PDFs that were uploaded but whose template record never got saved (e.g. the page was reloaded mid-upload)
  const known = new Set((await docs.list<Tpl>("albumTemplates")).map((t) => t.id));
  const studioDir = path.dirname(pdfPath(req.ctx.studio.id, "x"));
  let stored: string[] = [];
  try { stored = (await fsp.readdir(studioDir)).filter((f) => /\.pdf$/i.test(f)); } catch { /* none */ }
  for (const f of stored) {
    const id = f.replace(/\.pdf$/i, "");
    if (known.has(id)) continue;
    const dir = path.join(TEMPLATE_FOLDER, ".pages", id);
    let pages: string[] = [];
    try { pages = await Promise.all((await fsp.readdir(dir)).filter((x) => /\.jpe?g$/i.test(x)).sort().map(async (x) => `data:image/jpeg;base64,${(await fsp.readFile(path.join(dir, x))).toString("base64")}`)); } catch { /* optional */ }
    n += 1;
    const size = (await fsp.stat(path.join(studioDir, f))).size;
    await docs.put<Tpl>("albumTemplates", { id, code: `AT-${String(n).padStart(3, "0")}`, name: `Uploaded album PDF${pages.length ? ` (${pages.length} pages)` : ""}`, tags: ["PDF"], hue: (n * 53) % 360, preview: pages[0], pages: pages.length ? pages : undefined, pdfSize: size, pdfName: f, active: true });
    added.push(id);
  }
  // remove the generated sample designs (AT-001…030) that nothing uses
  const tasks = await docs.list<{ albumTemplateId?: string }>("tasks");
  const used = new Set(tasks.map((t) => t.albumTemplateId).filter(Boolean));
  let removed = 0;
  for (const t of existing) if (/^at_\d+$/.test(t.id) && !t.pages?.length && !t.pdfSize && !used.has(t.id)) { await docs.remove("albumTemplates", t.id); removed += 1; }
  return { added, removed };
}));

// Chapter 14: project P&L (estimated vs actual), company P&L (profit + cash view), marketing spend & ROI. Costs are Owner / Admin only.
import { z } from "zod";
import type { Expense, Lead, MarketingSpend, Member, PrintOrder, Payment, Project, Proposal, Task } from "../domain/types.js";
import { actualPnl, companyPnl, estimatePnl, marketingRows, periodOf, type Period, type PeriodKind, type PnlData } from "../domain/pnl.js";
import { csvCell } from "../domain/post.js";
import { badRequest, forbidden } from "../lib/errors.js";
import { parse, zDate, zId } from "../lib/validate.js";
import { uid } from "../lib/ids.js";
import { today } from "../lib/clock.js";
import { getProject, log, type Ctx } from "./ctx.js";

/** Who may see costs, margins and P&L (Ch 2: Owner / Admin). */
export const canSeeCosts = (c: Ctx) => c.user.role === "owner" || c.user.role === "admin";
const needCosts = (c: Ctx) => { if (!canSeeCosts(c)) throw forbidden("Only the owner and admins can see costs and profit"); };

async function load(c: Ctx): Promise<PnlData & { marketingSpend: MarketingSpend[]; leads: Lead[] }> {
  const l = <T>(k: Parameters<Ctx["docs"]["list"]>[0]) => c.docs.list<T>(k);
  return {
    projects: await l<Project>("projects"), proposals: await l<Proposal>("proposals"), expenses: await l<Expense>("expenses"), tasks: await l<Task>("tasks"), members: await l<Member>("members"),
    printOrders: await l<PrintOrder>("printOrders"), payments: await l<Payment>("payments"), business: c.studio.business, marketingSpend: await l<MarketingSpend>("marketingSpend"), leads: await l<Lead>("leads"),
  };
}

/** 14.1 Estimated (from the quotation) vs Actual (from the entries) for one project. */
export async function projectPnl(c: Ctx, projectId: string) {
  needCosts(c);
  const p = await getProject(c, projectId);
  const d = await load(c);
  const est = estimatePnl(d, p), act = actualPnl(d, p);
  return { projectId, locked: !!p.plLocked, estimate: est, actual: act, difference: { revenue: act.revenue - est.revenue, direct: act.direct - est.direct, gross: act.gross - est.gross, margin: act.margin - est.margin } };
}

export const PeriodQuery = z.object({
  kind: z.enum(["month", "quarter", "half", "year", "custom"]).default("month"),
  fy: z.union([z.boolean(), z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1")]).default(true), year: z.coerce.number().int().min(2000).max(2100).default(() => Number(today().slice(0, 4))),
  index: z.coerce.number().int().min(0).max(11).default(0), from: zDate.optional(), to: zDate.optional(),
});
export function periodFrom(raw: unknown): Period {
  const q = parse(PeriodQuery, raw);
  if (q.kind === "custom") { if (!q.from || !q.to) throw badRequest("Pick a from and to date"); if (q.to < q.from) throw badRequest("The end date is before the start date"); return periodOf("custom", q.fy, q.year, 0, { from: q.from, to: q.to }); }
  const max = q.kind === "month" ? 11 : q.kind === "quarter" ? 3 : q.kind === "half" ? 1 : 0;
  if (q.index > max) throw badRequest("Period index out of range");
  return periodOf(q.kind as PeriodKind, q.fy, q.year, q.index);
}

/** 14.4 Net profit = Σ project gross − overheads − marketing, with breakdowns and the cash view. */
export async function companyReport(c: Ctx, raw: unknown) {
  needCosts(c);
  const per = periodFrom(raw);
  const d = await load(c);
  const r = companyPnl(d, per);
  const sorted = [...r.rows].sort((a, b) => b.a.margin - a.a.margin);
  const group = (key: (p: Project) => string) => { const m = new Map<string, { key: string; projects: number; revenue: number; gross: number }>(); for (const x of r.rows) { const k = key(x.p) || "—"; const e = m.get(k) ?? { key: k, projects: 0, revenue: 0, gross: 0 }; e.projects++; e.revenue += x.a.revenue; e.gross += x.a.gross; m.set(k, e); } return [...m.values()].sort((a, b) => b.gross - a.gross); };
  const leadOf = (p: Project) => d.leads.find((l) => l.id === p.leadId);
  return {
    period: per, revenue: r.revenue, direct: r.direct, gross: r.gross, overheads: r.overheads, marketing: r.marketing, net: r.net, byMonth: r.byMonth, cash: r.cash,
    byEventType: group((p) => p.events[0]?.name ?? ""), bySource: group((p) => leadOf(p)?.source ?? ""),
    top: sorted.slice(0, 5).map((x) => ({ projectId: x.p.id, number: x.p.number, client: x.p.clientName, gross: x.a.gross, margin: x.a.margin })),
    bottom: sorted.slice(-5).reverse().map((x) => ({ projectId: x.p.id, number: x.p.number, client: x.p.clientName, gross: x.a.gross, margin: x.a.margin })),
  };
}
/** Excel-readable export of the company report (CSV). */
export async function companyReportCsv(c: Ctx, raw: unknown) {
  const r = await companyReport(c, raw);
  const rows: (string | number)[][] = [["Company P&L", r.period.label], [], ["Revenue", r.revenue], ["Direct costs", r.direct], ["Gross profit", r.gross], ["Overheads", r.overheads], ["Marketing spend", r.marketing], ["Net profit", r.net], [], ["Cash received", r.cash.received], ["Cash paid", r.cash.paid], [],
    ["Month", "Revenue", "Gross", "Overheads", "Marketing", "Net"], ...r.byMonth.map((m) => [m.month, m.revenue, m.gross, m.overheads, m.marketing, m.net])];
  return rows.map((x) => x.map(csvCell).join(",")).join("\n");
}

/** 14.3 Spend per source / campaign / month combined with lead data. */
export async function marketingReport(c: Ctx, raw: unknown) {
  needCosts(c);
  return marketingRows(await load(c), periodFrom(raw));
}
export const MarketingInput = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use yyyy-mm"), source: z.string().trim().min(1).max(60), campaign: z.string().trim().max(80).default(""), amount: z.number().min(0).max(100_000_000) });
export async function saveMarketingSpend(c: Ctx, raw: unknown, id?: string): Promise<MarketingSpend> {
  needCosts(c);
  const x = parse(MarketingInput, raw);
  const rec: MarketingSpend = { id: id ?? uid("mk"), ...x };
  await c.docs.put("marketingSpend", rec);
  await log(c, "Finance", id ? "Updated" : "Created", `Marketing spend ₹${x.amount} — ${x.source}${x.campaign ? " · " + x.campaign : ""} (${x.month})`, "/finance");
  return rec;
}
export async function deleteMarketingSpend(c: Ctx, id: string) { needCosts(c); await c.docs.remove("marketingSpend", id); }
export const listMarketingSpend = async (c: Ctx) => { needCosts(c); return await c.docs.list<MarketingSpend>("marketingSpend"); };
void zId;

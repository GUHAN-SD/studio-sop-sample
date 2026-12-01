// Ch 14 — project P&L (estimated vs actual), company P&L, marketing ROI.
import { price } from "./pricing.js";
import { daysBetween } from "../lib/dates.js";
import type { Business, Expense, Lead, Member, PrintOrder, Project, Proposal, Task, MarketingSpend, Payment } from "./types.js";

export interface PnlData { projects: Project[]; proposals: Proposal[]; expenses: Expense[]; tasks: Task[]; members: Member[]; printOrders: PrintOrder[]; payments: Payment[]; business: Business }

const CAT: Record<string, "post" | "albumPrint" | "frames" | "travel" | "equipment" | "other"> = {
  "Post-production": "post", "Album & print": "albumPrint", Album: "albumPrint", Printing: "albumPrint", "Frames / calendars / storage media": "frames",
  Travel: "travel", Food: "travel", Stay: "travel", "Equipment rent": "equipment",
};
export const MARKETING_CATS = ["Digital marketing", "Other marketing"];

export interface Lines { quoted: number; discount: number; addons: number; revenue: number; gst: number; crew: number; post: number; albumPrint: number; albumPrintEstimated: boolean; frames: number; travel: number; equipment: number; other: number; direct: number; gross: number; margin: number }

const finish = (l: Omit<Lines, "direct" | "gross" | "margin" | "revenue">, revenue: number): Lines => {
  const direct = l.crew + l.post + l.albumPrint + l.frames + l.travel + l.equipment + l.other;
  const gross = revenue - direct;
  return { ...l, revenue, direct, gross, margin: revenue > 0 ? (gross / revenue) * 100 : 0 };
};

/** Revenue = Quoted price − Discount + Approved add-ons (GST is shown separately and is not revenue). */
export const revenueOf = (d: Pick<PnlData, "proposals">, p: Project) => {
  const prop = p.proposalId ? d.proposals.find((x) => x.id === p.proposalId) : undefined;
  let quoted = p.budget, discount = 0, gst = 0;
  if (prop) { const pr = price(prop); quoted = pr.clientTotal + pr.discount; discount = pr.discount; gst = Math.max(0, p.budget - pr.clientTotal); }
  let addons = 0;
  for (const c of p.changes) { if (c.delta >= 0) addons += c.delta; else discount += -c.delta; }
  return { quoted, discount, addons, gst, revenue: quoted - discount + addons };
};

const postCost = (d: Pick<PnlData, "tasks" | "members">, p: Project) => d.tasks.filter((t) => t.projectId === p.id).reduce((a, t) => {
  const m = d.members.find((x) => x.id === t.editorId);
  if (!m?.external || !m.postAmount) return a; // in-house editors are paid by salary (overheads)
  const days = t.start && t.due ? Math.max(1, daysBetween(t.start, t.due) + 1) : 1;
  return a + m.postAmount * (m.postMode === "day" ? days : Math.max(1, t.unitsTotal));
}, 0);

export const actualPnl = (d: PnlData, p: Project): Lines => {
  const r = revenueOf(d, p);
  const crew = p.events.filter((e) => !e.cancelled).flatMap((e) => e.slots).filter((x) => x.memberId).reduce((a, x) => a + x.payout, 0);
  const sums = { post: postCost(d, p), albumPrint: 0, frames: 0, travel: 0, equipment: 0, other: 0 };
  for (const e of d.expenses) if (e.projectId === p.id && e.status !== "submitted") sums[CAT[e.category] ?? "other"] += e.amount;
  const orders = d.printOrders.filter((o) => o.projectId === p.id);
  const entered = orders.filter((o) => o.vendorCost !== undefined);
  sums.albumPrint += entered.reduce((a, o) => a + (o.vendorCost ?? 0), 0);
  // estimate until the actual bill is entered
  const estimated = entered.length === 0 && sums.albumPrint === 0 && (p.estAlbumPrint ?? 0) > 0;
  if (estimated) sums.albumPrint = p.estAlbumPrint!;
  return finish({ quoted: r.quoted, discount: r.discount, addons: r.addons, gst: r.gst, crew, ...sums, albumPrintEstimated: estimated }, r.revenue);
};

/** Estimated = quotation snapshot: quoted crew cost and the album & print estimate; other lines are not estimated. */
export const estimatePnl = (d: PnlData, p: Project): Lines => {
  const prop = p.proposalId ? d.proposals.find((x) => x.id === p.proposalId) : undefined;
  const r = revenueOf(d, { ...p, changes: [] });
  const crew = prop ? price(prop).crewCost : p.events.filter((e) => !e.cancelled).flatMap((e) => e.slots).filter((x) => x.memberId).reduce((a, x) => a + x.payout, 0);
  return finish({ quoted: r.quoted, discount: r.discount, addons: 0, gst: r.gst, crew, post: 0, albumPrint: p.estAlbumPrint ?? 0, albumPrintEstimated: true, frames: 0, travel: 0, equipment: 0, other: 0 }, r.revenue);
};

// ---------- Company P&L ----------
export interface Period { label: string; from: string; to: string }
const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m = 1..12
export type PeriodKind = "month" | "quarter" | "half" | "year" | "custom";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** year = start year; fy = Indian financial year (Apr–Mar) else calendar year. index = month 0–11 / quarter 0–3 / half 0–1 within that year. */
export const periodOf = (kind: PeriodKind, fy: boolean, year: number, index: number, custom?: { from: string; to: string }): Period => {
  if (kind === "custom") return { label: `${custom?.from} → ${custom?.to}`, from: custom?.from ?? "", to: custom?.to ?? "" };
  const startMonth = fy ? 4 : 1; // 1-based month the year starts
  const span = kind === "month" ? 1 : kind === "quarter" ? 3 : kind === "half" ? 6 : 12;
  const m0 = startMonth - 1 + (kind === "year" ? 0 : index * span);
  const y1 = year + Math.floor(m0 / 12), mm1 = (m0 % 12) + 1;
  const m1 = m0 + span - 1, y2 = year + Math.floor(m1 / 12), mm2 = (m1 % 12) + 1;
  const name = fy ? `FY ${year}-${String((year + 1) % 100).padStart(2, "0")}` : `${year}`;
  const label = kind === "month" ? `${MON[mm1 - 1]} ${y1}` : kind === "year" ? name : `${kind === "quarter" ? "Q" + (index + 1) : "H" + (index + 1)} ${name}`;
  return { label, from: `${y1}-${pad(mm1)}-01`, to: `${y2}-${pad(mm2)}-${pad(lastDay(y2, mm2))}` };
};
export const inRange = (date: string | undefined, per: Period) => !!date && date.slice(0, 10) >= per.from && date.slice(0, 10) <= per.to;
const monthsIn = (per: Period) => { const out: string[] = []; let [y, m] = [Number(per.from.slice(0, 4)), Number(per.from.slice(5, 7))]; const end = per.to.slice(0, 7); while (`${y}-${pad(m)}` <= end && out.length < 60) { out.push(`${y}-${pad(m)}`); m++; if (m > 12) { m = 1; y++; } } return out; };

/** A project belongs to the period of its last (non-cancelled) shoot day. */
export const projectDay = (p: Project) => p.events.filter((e) => !e.cancelled && e.date).map((e) => e.date).sort().pop() ?? p.steps[0]?.date ?? "";

export interface CompanyPnl {
  per: Period; rows: { p: Project; a: Lines }[]; revenue: number; gross: number; direct: number;
  overheads: number; marketing: number; net: number;
  byMonth: { month: string; revenue: number; gross: number; overheads: number; marketing: number; net: number }[];
  cash: { received: number; paid: number };
}
export const companyPnl = (d: PnlData & { marketingSpend: MarketingSpend[] }, per: Period): CompanyPnl => {
  const rows = d.projects.filter((p) => p.stage !== "cancelled" && inRange(projectDay(p), per)).map((p) => ({ p, a: actualPnl(d, p) }));
  const ovs = d.expenses.filter((e) => !e.projectId && !MARKETING_CATS.includes(e.category) && inRange(e.date, per));
  const legacyMkt = d.expenses.filter((e) => !e.projectId && MARKETING_CATS.includes(e.category) && inRange(e.date, per));
  const mkt = d.marketingSpend.filter((m) => inRange(`${m.month}-01`, per));
  const overheads = ovs.reduce((a, e) => a + e.amount, 0);
  const marketing = mkt.reduce((a, m) => a + m.amount, 0) + legacyMkt.reduce((a, e) => a + e.amount, 0);
  const gross = rows.reduce((a, r) => a + r.a.gross, 0);
  const byMonth = monthsIn(per).map((mo) => {
    const rr = rows.filter((r) => projectDay(r.p).startsWith(mo));
    const o = ovs.filter((e) => e.date.startsWith(mo)).reduce((a, e) => a + e.amount, 0);
    const m = d.marketingSpend.filter((x) => x.month === mo).reduce((a, x) => a + x.amount, 0) + legacyMkt.filter((e) => e.date.startsWith(mo)).reduce((a, e) => a + e.amount, 0);
    const g = rr.reduce((a, r) => a + r.a.gross, 0);
    return { month: mo, revenue: rr.reduce((a, r) => a + r.a.revenue, 0), gross: g, overheads: o, marketing: m, net: g - o - m };
  });
  const received = d.payments.filter((x) => inRange(x.date, per)).reduce((a, x) => a + (x.type === "refund" ? -x.amount : x.amount), 0);
  const paidExp = d.expenses.filter((e) => e.status === "settled" && inRange(e.date, per)).reduce((a, e) => a + e.amount, 0);
  const paidCrew = d.projects.filter((p) => p.stage !== "cancelled").flatMap((p) => p.events.filter((e) => inRange(e.date, per)).flatMap((e) => e.slots.filter((x) => x.memberId && x.paid))).reduce((a, x) => a + x.payout, 0);
  return { per, rows, revenue: rows.reduce((a, r) => a + r.a.revenue, 0), gross, direct: rows.reduce((a, r) => a + r.a.direct, 0), overheads, marketing, net: gross - overheads - marketing, byMonth, cash: { received, paid: paidExp + paidCrew } };
};

// ---------- Marketing (14.3) ----------
export interface MktRow { key: string; source: string; campaign: string; spend: number; leads: number; cpl: number | null; bookings: number; cpb: number | null; revenue: number; ret: number | null }
/** Spend per source & campaign (months in the period) combined with lead data. */
export const marketingRows = (d: PnlData & { marketingSpend: MarketingSpend[]; leads: Lead[] }, per: Period): MktRow[] => {
  const map = new Map<string, MktRow>();
  const get = (source: string, campaign: string) => { const k = `${source}||${campaign}`; if (!map.has(k)) map.set(k, { key: k, source, campaign, spend: 0, leads: 0, cpl: null, bookings: 0, cpb: null, revenue: 0, ret: null }); return map.get(k)!; };
  for (const m of d.marketingSpend) if (inRange(`${m.month}-01`, per)) get(m.source, m.campaign || "—").spend += m.amount;
  for (const l of d.leads) {
    if (!inRange(l.createdAt, per)) continue;
    const row = get(l.source, l.campaign || "—");
    row.leads++;
    const proj = d.projects.find((p) => p.leadId === l.id && p.stage !== "cancelled");
    if (proj) { row.bookings++; row.revenue += revenueOf(d, proj).revenue; }
  }
  return [...map.values()].map((r) => ({ ...r, cpl: r.leads ? r.spend / r.leads : null, cpb: r.bookings ? r.spend / r.bookings : null, ret: r.spend > 0 ? r.revenue / r.spend : null })).filter((r) => r.spend > 0 || r.leads > 0).sort((a, b) => b.spend - a.spend);
};

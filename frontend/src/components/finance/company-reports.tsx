"use client";
import * as React from "react";
import Link from "next/link";
import { Download, FileText } from "lucide-react";
import { useStore } from "@/lib/store";
import { companyPnl, periodOf, projectDay, type CompanyPnl, type PeriodKind } from "@/lib/pnl";
import { csvCell } from "@/lib/post";
import { TODAY, cn, rupee } from "@/lib/format";
import { Button, Card, CardHeader, Input, Segmented, Select, Stat, Td, Th, toast } from "@/components/ui";
import { BarChart } from "@/components/charts";

const KINDS: { value: PeriodKind; label: string }[] = [{ value: "month", label: "Monthly" }, { value: "quarter", label: "Quarterly" }, { value: "half", label: "Half-yearly" }, { value: "year", label: "Annual" }, { value: "custom", label: "Custom range" }];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Ch 14.4 — Company P&L: Net profit = Σ gross profit of projects in the period − overheads − marketing spend. */
export function CompanyReports() {
  const s = useStore();
  const curY = Number(TODAY.slice(0, 4)), curM = Number(TODAY.slice(5, 7));
  const [kind, setKind] = React.useState<PeriodKind>("month");
  const [fy, setFy] = React.useState(true); // Indian financial year (Apr–Mar) or calendar year
  const [year, setYear] = React.useState(curM >= 4 ? curY : curY - 1);
  const [idx, setIdx] = React.useState(0);
  const [custom, setCustom] = React.useState({ from: `${curY}-04-01`, to: TODAY });
  React.useEffect(() => { // jump to the current period when the basis changes
    const m0 = fy ? (curM + 8) % 12 : curM - 1;
    setYear(fy ? (curM >= 4 ? curY : curY - 1) : curY);
    setIdx(kind === "month" ? m0 : kind === "quarter" ? Math.floor(m0 / 3) : kind === "half" ? Math.floor(m0 / 6) : 0);
  }, [kind, fy]); // eslint-disable-line react-hooks/exhaustive-deps
  const per = periodOf(kind, fy, year, idx, custom);
  const d = { projects: s.projects, proposals: s.proposals, expenses: s.expenses, tasks: s.tasks, members: s.members, printOrders: s.printOrders, payments: s.payments, business: s.business, marketingSpend: s.marketingSpend };
  const r = React.useMemo(() => companyPnl(d, per), [s.projects, s.proposals, s.expenses, s.tasks, s.members, s.printOrders, s.payments, s.marketingSpend, per.from, per.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const eventType = (p: typeof r.rows[number]["p"]) => p.events[0]?.name ?? "Other";
  const group = (key: (x: typeof r.rows[number]) => string) => Object.entries(r.rows.reduce<Record<string, { revenue: number; gross: number; n: number }>>((a, x) => { const k = key(x); a[k] ??= { revenue: 0, gross: 0, n: 0 }; a[k].revenue += x.a.revenue; a[k].gross += x.a.gross; a[k].n++; return a; }, {})).sort((a, b) => b[1].gross - a[1].gross);
  const byEvent = group((x) => eventType(x.p));
  const byRef = group((x) => s.leads.find((l) => l.id === x.p.leadId)?.source ?? "Direct / no lead");
  const ranked = [...r.rows].sort((a, b) => b.a.margin - a.a.margin);
  const top = ranked.slice(0, 5), bottom = ranked.slice(-5).reverse().filter((x) => !top.includes(x) || ranked.length <= 5);
  const monthLabel = (m: string) => `${MON[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;

  const idxOptions = kind === "month" ? Array.from({ length: 12 }, (_, i) => ({ v: i, l: MON[((fy ? 3 : 0) + i) % 12] })) : kind === "quarter" ? [0, 1, 2, 3].map((i) => ({ v: i, l: `Q${i + 1}` })) : kind === "half" ? [0, 1].map((i) => ({ v: i, l: `H${i + 1}` })) : [];

  const csv = () => {
    const rows: (string | number)[][] = [["Company P&L", per.label, `${per.from} to ${per.to}`], [],
      ["Revenue", r.revenue], ["Direct costs", r.direct], ["Gross profit (Σ projects)", r.gross], ["Overheads", r.overheads], ["Marketing spend", r.marketing], ["Net profit", r.net], [],
      ["Cash received", r.cash.received], ["Cash paid", r.cash.paid], [],
      ["Month", "Revenue", "Gross profit", "Overheads", "Marketing", "Net"], ...r.byMonth.map((m) => [m.month, m.revenue, m.gross, m.overheads, m.marketing, m.net]), [],
      ["Project", "Revenue", "Direct costs", "Gross profit", "Margin %"], ...r.rows.map((x) => [x.p.clientName, x.a.revenue, x.a.direct, x.a.gross, x.a.margin.toFixed(1)]), [],
      ["By event type", "Projects", "Revenue", "Gross profit"], ...byEvent.map(([k, v]) => [k, v.n, v.revenue, v.gross]), [],
      ["By source", "Projects", "Revenue", "Gross profit"], ...byRef.map(([k, v]) => [k, v.n, v.revenue, v.gross])];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([rows.map((x) => x.map(csvCell).join(",")).join("\n")], { type: "text/csv" })); a.download = `company-pnl-${per.label.replace(/\W+/g, "-")}.csv`; a.click();
    toast("Exported — opens in Excel");
  };
  const pdf = () => {
    const w = window.open("", "_blank"); if (!w) return toast("Allow pop-ups to export the PDF", "bad");
    const tr = (cells: (string | number)[]) => `<tr>${cells.map((c, i) => `<td style="padding:4px 8px;border-bottom:1px solid #ddd;${i ? "text-align:right" : ""}">${c}</td>`).join("")}</tr>`;
    w.document.write(`<html><head><title>Company P&L ${per.label}</title></head><body style="font-family:sans-serif;padding:24px"><h2>${s.brand.name} — Company P&amp;L</h2><p>${per.label} (${per.from} to ${per.to})</p><table style="border-collapse:collapse;width:100%">${[["Revenue", rupee(r.revenue)], ["Direct costs", rupee(r.direct)], ["Gross profit (Σ projects)", rupee(r.gross)], ["− Overheads", rupee(r.overheads)], ["− Marketing spend", rupee(r.marketing)], ["Net profit", rupee(r.net)], ["Cash received", rupee(r.cash.received)], ["Cash paid", rupee(r.cash.paid)]].map(tr).join("")}</table><h3>By month</h3><table style="border-collapse:collapse;width:100%">${tr(["Month", "Revenue", "Gross", "Overheads", "Marketing", "Net"])}${r.byMonth.map((m) => tr([m.month, rupee(m.revenue), rupee(m.gross), rupee(m.overheads), rupee(m.marketing), rupee(m.net)])).join("")}</table><h3>Projects</h3><table style="border-collapse:collapse;width:100%">${tr(["Project", "Revenue", "Direct costs", "Gross", "Margin"])}${r.rows.map((x) => tr([x.p.clientName, rupee(x.a.revenue), rupee(x.a.direct), rupee(x.a.gross), x.a.margin.toFixed(1) + "%"])).join("")}</table></body></html>`);
    w.document.close(); setTimeout(() => w.print(), 400);
  };

  return (
    <div className="space-y-5">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div><div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Period</div><Select value={kind} onChange={(e) => setKind(e.target.value as PeriodKind)} className="h-10 w-40">{KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select></div>
          {kind !== "custom" && <>
            <div><div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Year basis</div><Segmented value={fy ? "fy" : "cal"} onChange={(v) => setFy(v === "fy")} options={[{ value: "fy", label: "Financial year (Apr–Mar)" }, { value: "cal", label: "Calendar year" }]} /></div>
            <div><div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">{fy ? "FY starting" : "Year"}</div><Select value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-10 w-28">{[curY + 1, curY, curY - 1, curY - 2].map((y) => <option key={y} value={y}>{fy ? `${y}-${String((y + 1) % 100).padStart(2, "0")}` : y}</option>)}</Select></div>
            {idxOptions.length > 0 && <div><div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">{KINDS.find((k) => k.value === kind)?.label}</div><Select value={idx} onChange={(e) => setIdx(Number(e.target.value))} className="h-10 w-28">{idxOptions.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</Select></div>}
          </>}
          {kind === "custom" && <><div><div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">From</div><Input type="date" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className="h-10" /></div><div><div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">To</div><Input type="date" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className="h-10" /></div></>}
          <div className="ml-auto flex gap-2"><Button variant="secondary" className="mint-btn-secondary" icon={<Download size={16} />} onClick={csv}>Export to Excel</Button><Button className="mint-btn-primary" icon={<FileText size={16} />} onClick={pdf}>Export PDF</Button></div>
        </div>
        <p className="mt-2 text-xs text-muted">{per.label}: {per.from} → {per.to}. A project belongs to the period of its last shoot day.</p>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 font-semibold">Profit view</div>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Σ Gross profit" value={rupee(r.gross)} sub={`${r.rows.length} projects · revenue ${rupee(r.revenue)}`} tone="brand" />
            <Stat label="Net profit" value={rupee(r.net)} sub="gross − overheads − marketing" tone={r.net >= 0 ? "ok" : "bad"} />
            <Stat label="Overheads" value={rupee(r.overheads)} tone="warn" />
            <Stat label="Marketing spend" value={rupee(r.marketing)} tone="warn" />
          </div>
        </Card>
        <Card className="p-5">
          <div className="mb-3 font-semibold">Cash view</div>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Payments received" value={rupee(r.cash.received)} sub="in this period" tone="ok" />
            <Stat label="Payments paid" value={rupee(r.cash.paid)} sub="settled expenses + crew payouts" tone="warn" />
            <Stat label="Net cash" value={rupee(r.cash.received - r.cash.paid)} tone={r.cash.received - r.cash.paid >= 0 ? "ok" : "bad"} />
          </div>
        </Card>
      </div>

      <Card className="p-5"><div className="mb-3 font-semibold">By month</div>
        {r.byMonth.length > 1 && <BarChart labels={r.byMonth.map((m) => MON[Number(m.month.slice(5)) - 1])} series={[{ name: "Gross profit", values: r.byMonth.map((m) => Math.max(0, m.gross)), tone: "brand" }, { name: "Overheads + marketing", values: r.byMonth.map((m) => m.overheads + m.marketing), tone: "accent" }, { name: "Net", values: r.byMonth.map((m) => Math.max(0, m.net)), tone: "ok" }]} height={190} />}
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead><tr><Th>Month</Th><Th className="text-right">Revenue</Th><Th className="text-right">Gross profit</Th><Th className="text-right">Overheads</Th><Th className="text-right">Marketing</Th><Th className="text-right">Net</Th></tr></thead>
          <tbody className="divide-y divide-line">{r.byMonth.map((m) => <tr key={m.month}><Td>{monthLabel(m.month)}</Td><Td className="text-right font-mono">{rupee(m.revenue)}</Td><Td className="text-right font-mono">{rupee(m.gross)}</Td><Td className="text-right font-mono">{rupee(m.overheads)}</Td><Td className="text-right font-mono">{rupee(m.marketing)}</Td><Td className={cn("text-right font-mono", m.net >= 0 ? "text-ok" : "text-bad")}>{rupee(m.net)}</Td></tr>)}</tbody></table></div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        {([["By event type", byEvent], ["By source", byRef]] as const).map(([title, rows]) => (
          <Card key={title}><CardHeader title={title} /><div className="overflow-x-auto px-5 pb-5"><table className="w-full text-sm"><thead><tr><Th>{title.replace("By ", "")}</Th><Th className="text-right">Projects</Th><Th className="text-right">Revenue</Th><Th className="text-right">Gross profit</Th></tr></thead>
            <tbody className="divide-y divide-line">{rows.map(([k, v]) => <tr key={k}><Td>{k}</Td><Td className="text-right tabular">{v.n}</Td><Td className="text-right font-mono">{rupee(v.revenue)}</Td><Td className="text-right font-mono">{rupee(v.gross)}</Td></tr>)}{rows.length === 0 && <tr><td colSpan={4} className="py-4 text-center text-muted">No projects in this period.</td></tr>}</tbody></table></div></Card>
        ))}
        {([["Top projects by margin", top], ["Bottom projects by margin", bottom]] as const).map(([title, rows]) => (
          <Card key={title}><CardHeader title={title} /><div className="overflow-x-auto px-5 pb-5"><table className="w-full text-sm"><thead><tr><Th>Project</Th><Th className="text-right">Revenue</Th><Th className="text-right">Gross profit</Th><Th className="text-right">Margin</Th></tr></thead>
            <tbody className="divide-y divide-line">{rows.map((x) => <tr key={x.p.id}><Td><Link href={`/projects/${x.p.id}?tab=money`} className="hover:text-brand">{x.p.clientName}</Link></Td><Td className="text-right font-mono">{rupee(x.a.revenue)}</Td><Td className="text-right font-mono">{rupee(x.a.gross)}</Td><Td className={cn("text-right font-mono", x.a.margin >= 0 ? "text-ok" : "text-bad")}>{x.a.margin.toFixed(1)}%</Td></tr>)}{rows.length === 0 && <tr><td colSpan={4} className="py-4 text-center text-muted">No projects in this period.</td></tr>}</tbody></table></div></Card>
        ))}
      </div>
    </div>
  );
}

"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, Download, Repeat, Check } from "lucide-react";
import { useStore, projectMoney } from "@/lib/store";
import { expenseCategories, overheadCategories } from "@/lib/seed";
import { TODAY, cn, dShort, monthName, rupee, rupeeShort, uid } from "@/lib/format";
import type { ExpenseStatus } from "@/lib/types";
import { Avatar, Badge, Button, Card, CardHeader, Chip, ChipRow, Field, Input, Modal, PageHeader, Segmented, Select, Stat, Tabs, Td, Th, Toggle, toast } from "@/components/ui";
import { BarChart, HBars } from "@/components/charts";
import { CompanyReports } from "@/components/finance/company-reports";
import { MarketingTab } from "@/components/finance/marketing-tab";
import { FinanceNav } from "@/components/layout/finance-nav";

const months12 = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(2026, 4 + i, 1)).toISOString().slice(0, 7));

export default function FinancePage() { return <React.Suspense fallback={null}><FinanceInner /></React.Suspense>; }

function FinanceInner() {
  const s = useStore();
  const params = useSearchParams();
  const [tab, setTab] = React.useState<"expenses" | "payouts" | "marketing" | "reports">("expenses");
  const [scope, setScope] = React.useState<"all" | "project" | "overhead">("all");
  // sidebar links: ?tab=expenses&scope=project|overhead · ?tab=reports (&focus=marketing)
  React.useEffect(() => {
    const t = params.get("tab"); const sc = params.get("scope");
    if (t === "expenses" || t === "payouts" || t === "marketing" || t === "reports") setTab(t);
    if (params.get("focus") === "marketing") setTab("marketing");
    if (sc === "project" || sc === "overhead" || sc === "all") setScope(sc); else if (t === "expenses") setScope("all");
    if (params.get("focus") === "marketing") setTimeout(() => document.getElementById("marketing-spend")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
  }, [params]);
  const [month, setMonth] = React.useState(TODAY.slice(0, 7));
  const [basis, setBasis] = React.useState<"received" | "delivered">("received");
  const [add, setAdd] = React.useState(false);
  const [f, setF] = React.useState({ projectId: "", category: "Office rent", amount: "", note: "", date: TODAY, recurring: false, receipt: "", receiptName: "" });

  const proj = (id: string | null) => s.projects.find((p) => p.id === id);
  const exps = s.expenses.filter((e) => scope === "all" || (scope === "overhead" ? !e.projectId : !!e.projectId)).filter((e) => e.date.slice(0, 7) === month).sort((a, b) => b.date.localeCompare(a.date));

  // ----- payouts across projects -----
  const payouts = s.projects.filter((p) => p.stage !== "cancelled").flatMap((p) => p.events.flatMap((e) => e.slots.filter((x) => x.memberId).map((x) => {
    const approved = s.handovers.some((h) => h.projectId === p.id && h.eventId === e.id && h.memberId === x.memberId && h.status === "approved") || p.stage === "closed";
    const member = s.members.find((mm) => mm.id === x.memberId);
    const m = member ?? ({ id: x.memberId || "unknown", name: "Crew Member", phone: "", type: "production", isCrew: true, isEditor: false, roleLabel: "Crew", status: "active", capacity: 1 } as any);
    return { p, e, x, m, balance: x.payout - x.advance, payable: approved && !x.paid };
  })));
  const byPerson = Object.values(payouts.filter((r) => !r.x.paid).reduce<Record<string, { name: string; id: string; due: number; upcoming: number; rows: typeof payouts }>>((a, r) => {
    const key = r.m?.id || r.x.memberId || "unknown";
    a[key] ??= { name: r.m?.name || "Crew Member", id: key, due: 0, upcoming: 0, rows: [] };
    if (r.payable) a[key].due += r.balance; else a[key].upcoming += r.balance;
    a[key].rows.push(r); return a;
  }, {})).sort((a, b) => b.due - a.due);

  // ----- P&L -----
  const monthPnl = (m: string) => {
    const revenue = basis === "received"
      ? s.payments.filter((x) => x.date.slice(0, 7) === m).reduce((a, x) => a + (x.type === "refund" ? -x.amount : x.amount), 0)
      : s.projects.filter((p) => p.released && (p.steps.find((st) => st.label === "Delivery")?.date ?? p.expectedDelivery ?? "").slice(0, 7) === m).reduce((a, p) => a + projectMoney(s, p).budget, 0);
    const projectCost = s.expenses.filter((e) => e.projectId && e.date.slice(0, 7) === m && e.status !== "submitted").reduce((a, e) => a + e.amount, 0)
      + s.projects.filter((p) => p.stage !== "cancelled").flatMap((p) => p.events.filter((e) => e.date.slice(0, 7) === m).flatMap((e) => e.slots.filter((x) => x.memberId))).reduce((a, x) => a + x.payout, 0);
    const overheads = s.expenses.filter((e) => !e.projectId && e.date.slice(0, 7) === m).reduce((a, e) => a + e.amount, 0);
    return { revenue, projectCost, overheads, net: revenue - projectCost - overheads };
  };
  const cur = monthPnl(month);
  const catRows = Object.entries(s.expenses.filter((e) => e.date.slice(0, 7) === month).reduce<Record<string, number>>((a, e) => { a[e.category] = (a[e.category] ?? 0) + e.amount; return a; }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  const ad = s.expenses.filter((e) => e.category === "Digital marketing" && e.date.slice(0, 7) === month).reduce((a, e) => a + e.amount, 0);
  const paidLeads = s.leads.filter((l) => l.createdAt.slice(0, 7) === month && ["Google Sheet", "Instagram", "Facebook", "Google"].includes(l.source));
  const booked = (id: string) => s.projects.some((p) => p.leadId === id);
  const paidBooked = paidLeads.filter((l) => booked(l.id)).length;
  const sources = Object.entries(s.leads.reduce<Record<string, { leads: number; booked: number }>>((a, l) => { a[l.source] ??= { leads: 0, booked: 0 }; a[l.source].leads++; if (booked(l.id)) a[l.source].booked++; return a; }, {})).sort((a, b) => b[1].leads - a[1].leads);

  const exportCsv = () => {
    const rows = [["Project", "Budget", "Crew payouts", "Expenses", "Profit", "Margin %"], ...s.projects.filter((p) => p.stage !== "cancelled").map((p) => { const m = projectMoney(s, p); return [p.clientName, m.budget, m.payouts, m.expenses, m.profit, m.budget ? Math.round((m.profit / m.budget) * 100) : 0].map(String); }),
      [], ["Month", "Revenue", "Project cost", "Overheads", "Net"], ...months12.map((m) => { const x = monthPnl(m); return [m, x.revenue, x.projectCost, x.overheads, x.net].map(String); })];
    const blob = new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `pnl-${month}.csv`; a.click(); toast("Report exported (opens in Excel)");
  };

  const monthOptions = Array.from({ length: 8 }, (_, i) => new Date(Date.UTC(2026, 9 - i, 1)).toISOString().slice(0, 7));

  return (
    <div className="omni-surface -mx-4 -my-6 min-h-screen px-4 py-6 sm:-mx-6 sm:px-6 lg:-mx-8 lg:-my-7 lg:px-8 lg:py-7">
      <PageHeader title="Finance" subtitle="Every rupee tagged to a project or to the studio — project profit and monthly profit"
        actions={<><div className="w-40"><Select value={month} onChange={(e) => setMonth(e.target.value)} className="h-10">{monthOptions.map((m) => <option key={m} value={m}>{monthName(Number(m.slice(5)) - 1)} {m.slice(0, 4)}</option>)}</Select></div>
          <Button className="mint-btn-primary" icon={<Plus size={16} />} onClick={() => { setF({ projectId: "", category: "Office rent", amount: "", note: "", date: TODAY, recurring: false, receipt: "", receiptName: "" }); setAdd(true); }}>Add expense</Button></>} />
      <FinanceNav />
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Revenue" value={rupeeShort(cur.revenue)} sub={basis === "received" ? "payments received" : "delivered projects"} tone="brand" pastel="honey" />
        <Stat label="Project costs" value={rupeeShort(cur.projectCost)} sub="crew + project expenses" tone="warn" pastel="peach" />
        <Stat label="Overheads" value={rupeeShort(cur.overheads)} sub="rent, salaries, ads…" tone="warn" pastel="orchid" />
        <Stat label="Net profit" value={rupeeShort(cur.net)} sub={`${monthName(Number(month.slice(5)) - 1)}`} tone={cur.net >= 0 ? "ok" : "bad"} pastel={cur.net >= 0 ? "sky" : "rose"} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: "expenses", label: "Expenses", count: s.expenses.filter((e) => e.date.slice(0, 7) === month).length }, { value: "payouts", label: "Crew payouts", count: byPerson.filter((p) => p.due > 0).length }, { value: "marketing", label: "Marketing spend" }, { value: "reports", label: "Reports" }]} />

      {tab === "expenses" && (
        <>
          <div className="mb-3"><ChipRow>{(["all", "project", "overhead"] as const).map((x) => <Chip key={x} active={scope === x} onClick={() => setScope(x)}>{x === "all" ? "All" : x === "project" ? "Project expenses" : "Studio overheads"}</Chip>)}</ChipRow></div>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b border-line bg-page/50"><tr><Th>Date</Th><Th>Category</Th><Th>Project</Th><Th>Note</Th><Th className="text-right">Amount</Th><Th>Status</Th></tr></thead>
              <tbody className="divide-y divide-line">
                {exps.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-muted">No expenses this month.</td></tr>}
                {exps.map((e) => (
                  <tr key={e.id}>
                    <Td className="text-muted">{dShort(e.date)}</Td>
                    <Td><span className="inline-flex items-center gap-1.5">{e.category}{e.recurring && <Repeat size={12} className="text-muted" />}</span></Td>
                    <Td>{e.projectId ? <Link href={`/projects/${e.projectId}?tab=shoots`} className="hover:text-brand">{proj(e.projectId)?.clientName}</Link> : <Badge tone="neutral">Studio</Badge>}</Td>
                    <Td className="text-muted">{e.note ?? "—"}{e.receipt && <> · <a href={e.receipt} download={e.receiptName || "receipt"} className="text-brand">Receipt</a></>}{e.memberId && ` · ${s.members.find((m) => m.id === e.memberId)?.name}`}</Td>
                    <Td className="text-right font-mono tabular">{rupee(e.amount)}</Td>
                    <Td><Select value={e.status} onChange={(x) => s.patch("expenses", e.id, { status: x.target.value as ExpenseStatus })} className="h-8 w-32 text-[13px]"><option value="submitted">Submitted</option><option value="approved">Approved</option><option value="settled">Settled</option></Select></Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}

      {tab === "payouts" && (
        <div className="grid gap-4 lg:grid-cols-2">
          {byPerson.length === 0 && <Card className="p-8 text-center text-sm text-muted lg:col-span-2">All crew payouts are settled.</Card>}
          {byPerson.map((g) => (
            <Card key={g.id}>
              <CardHeader icon={<Avatar name={g.name} size={36} />} title={g.name} subtitle={`${rupee(g.due)} payable now · ${rupee(g.upcoming)} after handover / upcoming`} />
              <div className="divide-y divide-line px-5 pb-4">
                {g.rows.map((r) => (
                  <div key={r.x.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="flex-1">{r.p.clientName} — {r.e.name} <span className="text-xs text-muted">({dShort(r.e.date)})</span></span>
                    <span className="font-mono tabular">{rupee(r.balance)}</span>
                    {r.payable ? <Button size="sm" variant="soft" icon={<Check size={13} />} onClick={() => {
                      s.patchProject(r.p.id, (pp) => {
                        const ev = pp.events.find((z) => z.id === r.e.id);
                        const sl = ev?.slots.find((z) => z.id === r.x.id);
                        if (sl) sl.paid = true;
                      });
                      if (r.m?.phone) {
                        s.sendWhatsApp({ projectId: r.p.id, to: r.m.phone, toName: r.m.name, template: "payout_settled", text: `Payment settled: ${rupee(r.balance)} for ${r.p.clientName} — ${r.e.name}. Thank you!` });
                      }
                      s.log("Expenses", "Settled", `Paid ${r.m?.name ?? "Crew"} ${rupee(r.balance)} for ${r.p.clientName}`); toast("Marked paid — WhatsApp sent");
                    }}>Mark paid</Button> : <Badge tone="neutral">{r.e.date >= TODAY ? "Upcoming" : "Awaiting data"}</Badge>}
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "marketing" && <MarketingTab />}
      {tab === "reports" && <CompanyReports />}

      <Modal open={add} onClose={() => setAdd(false)} title="Add expense" width={480}
        footer={<><Button variant="secondary" className="mint-btn-secondary" onClick={() => setAdd(false)}>Cancel</Button><Button className="mint-btn-primary" disabled={!Number(f.amount)} onClick={() => { if (f.projectId && proj(f.projectId)?.plLocked) return toast("This project is Completed — its P&L is locked. The owner can reopen it.", "bad"); s.upsert("expenses", { id: uid("x"), projectId: f.projectId || null, category: f.category, amount: Number(f.amount), note: f.note || undefined, status: "settled", date: f.date, recurring: f.recurring, receipt: f.receipt || undefined, receiptName: f.receiptName || undefined }); s.log("Expenses", "Created", `Added ${rupee(Number(f.amount))} ${f.category}${f.projectId ? ` for ${proj(f.projectId)?.clientName}` : " (overhead)"}`); setAdd(false); toast("Expense added"); }}>Add</Button></>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Project (leave empty for studio overhead)" className="col-span-2"><Select value={f.projectId} onChange={(e) => setF({ ...f, projectId: e.target.value, category: e.target.value ? "Travel" : "Office rent" })}><option value="">Studio overhead</option>{s.projects.filter((p) => p.stage !== "cancelled").map((p) => <option key={p.id} value={p.id}>{p.clientName}</option>)}</Select></Field>
          <Field label="Category"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{(f.projectId ? expenseCategories : overheadCategories).map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Amount"><Input inputMode="numeric" icon={<span>₹</span>} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, "") })} /></Field>
          <Field label="Date"><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Note"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          <Field label="Receipt (optional)" className="col-span-2" helper={f.receiptName || "Photo or PDF under 600 KB"}><input type="file" accept="image/*,application/pdf" className="text-sm" onChange={(e) => { const file = e.target.files?.[0]; if (!file) return; if (file.size > 600_000) return toast("Use a file under 600 KB", "bad"); const fr = new FileReader(); fr.onload = () => setF((x) => ({ ...x, receipt: String(fr.result), receiptName: file.name })); fr.readAsDataURL(file); }} /></Field>
          {!f.projectId && <label className="col-span-2 flex items-center gap-3 text-sm"><Toggle checked={f.recurring} onChange={(v) => setF({ ...f, recurring: v })} label="Recurring" />Repeat every month (auto-entry)</label>}
          <Field label="Bill photo" className="col-span-2"><input type="file" accept="image/*,application/pdf" className="text-sm" /></Field>
        </div>
      </Modal>
    </div>
  );
}

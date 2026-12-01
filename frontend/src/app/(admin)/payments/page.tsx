"use client";
import * as React from "react";
import Link from "next/link";
import { Plus, Search, Download, Wallet, Receipt } from "lucide-react";
import { useStore, projectMoney } from "@/lib/store";
import { TODAY, addDays, cn, dShort, monthName, rupee, rupeeShort } from "@/lib/format";
import type { PaymentType } from "@/lib/types";
import { Badge, Button, Card, CardHeader, Chip, ChipRow, EmptyState, IconButton, Input, PageHeader, Select, Stat, Tabs, Td, Th, toast } from "@/components/ui";
import { BarChart, HBars } from "@/components/charts";
import { PaymentModal } from "@/components/payment-modal";
import { FinanceNav } from "@/components/layout/finance-nav";
import { CloudboardFolderCard } from "@/components/layout/leads-sales-nav";
import { OmniPrismMark } from "@/components/omni-icons";

const typeTone: Record<PaymentType, "brand" | "warn" | "ok" | "bad"> = { advance: "brand", partial: "warn", final: "ok", refund: "bad" };

export default function PaymentsPage() {
  const s = useStore();
  const [tab, setTab] = React.useState<"tx" | "insights">("tx");
  const [q, setQ] = React.useState("");
  const [type, setType] = React.useState<PaymentType | "all">("all");
  const [sort, setSort] = React.useState("newest");
  const [open, setOpen] = React.useState(false);
  const proj = (id: string) => s.projects.find((p) => p.id === id);
  const signed = (x: { type: PaymentType; amount: number }) => (x.type === "refund" ? -x.amount : x.amount);
  const active = s.projects.filter((p) => !["closed", "cancelled"].includes(p.stage));
  const pending = active.reduce((a, p) => a + Math.max(0, projectMoney(s, p).remaining), 0);
  const upcoming = active.flatMap((p) => p.schedule.filter((r) => r.status !== "paid" && r.due >= TODAY && r.due <= addDays(TODAY, 30)));

  const list = s.payments
    .filter((x) => type === "all" || x.type === type)
    .filter((x) => { const t = q.toLowerCase(); return !t || (proj(x.projectId)?.clientName.toLowerCase().includes(t) ?? false) || (x.notes ?? "").toLowerCase().includes(t) || (x.reference ?? "").toLowerCase().includes(t); })
    .sort((a, b) => (sort === "newest" ? b.date.localeCompare(a.date) : sort === "oldest" ? a.date.localeCompare(b.date) : b.amount - a.amount));

  const exportCsv = () => {
    const rows = [["Date", "Client", "Project", "Type", "Amount", "Method", "Reference"], ...list.map((x) => [x.date, proj(x.projectId)?.clientName ?? "", proj(x.projectId)?.number ?? "", x.type, String(signed(x)), x.method, x.reference ?? ""])];
    const blob = new Blob([rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `payments-${TODAY}.csv`; a.click();
    toast("CSV downloaded");
  };

  const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2025, 10 + i, 1)).toISOString().slice(0, 7));
  const methodSplit = Object.entries(s.payments.reduce<Record<string, number>>((a, x) => { a[x.method] = (a[x.method] ?? 0) + signed(x); return a; }, {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  const byClient = Object.values(s.payments.reduce<Record<string, { label: string; value: number }>>((a, x) => { const n = proj(x.projectId)?.clientName ?? "—"; a[n] = { label: n, value: (a[n]?.value ?? 0) + signed(x) }; return a; }, {})).sort((a, b) => b.value - a.value).slice(0, 5);
  const booked = s.projects.filter((p) => p.stage !== "cancelled");
  const avg = booked.length ? booked.reduce((a, p) => a + projectMoney(s, p).budget, 0) / booked.length : 0;

  return (
    <div className="omni-surface -mx-4 -my-6 min-h-screen px-4 py-6 sm:-mx-6 sm:px-6 lg:-mx-8 lg:-my-7 lg:px-8 lg:py-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="omni-pill flex h-10 w-10 items-center justify-center rounded-full">
            <OmniPrismMark size={20} />
          </span>
          <div>
            <h1 className="font-semibold tracking-tight text-[var(--omni-ink)]">Payments</h1>
            <p className="text-xs font-medium text-[var(--omni-muted)]">
              {s.payments.length} transactions recorded
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="omni-btn-ghost inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
          >
            <Download size={15} />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="omni-btn-dark inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-semibold"
          >
            <Plus size={15} />
            <span>Record payment</span>
          </button>
        </div>
      </div>

      <FinanceNav />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <CloudboardFolderCard
          featured
          title="Collected"
          metric={rupeeShort(s.payments.reduce((a, x) => a + signed(x), 0))}
          sub="all time"
        />
        <CloudboardFolderCard
          title="This month"
          metric={rupeeShort(s.payments.filter((x) => x.date.slice(0, 7) === TODAY.slice(0, 7)).reduce((a, x) => a + signed(x), 0))}
          sub={monthName(Number(TODAY.slice(5, 7)) - 1)}
        />
        <CloudboardFolderCard
          title="Pending due"
          metric={rupeeShort(pending)}
          sub={`${active.length} active projects`}
        />
        <CloudboardFolderCard
          title="Upcoming"
          metric={rupeeShort(upcoming.reduce((a, r) => a + r.amount, 0))}
          sub={`${upcoming.length} instalments · next 30 days`}
        />
      </div>

      <div className="mb-5">
        <div className="omni-well inline-flex items-center gap-1 rounded-full p-1.5">
          {[
            { value: "tx" as const, label: "Transactions" },
            { value: "insights" as const, label: "Insights" },
          ].map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setTab(t.value)}
              className={cn(
                "rounded-full px-5 py-2 text-xs font-semibold transition",
                tab === t.value
                  ? "omni-btn-dark"
                  : "text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "tx" ? (
        <>
          <div className="omni-card mb-4 rounded-[24px] p-4">
            <div className="flex flex-wrap gap-2.5">
              <div className="relative min-w-[220px] flex-1">
                <Search size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--omni-muted)]" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search client, notes or reference"
                  className="h-10 w-full rounded-full border pl-10 pr-4 text-xs font-medium outline-none"
                />
              </div>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="h-10 w-44 rounded-full border px-4 text-xs font-semibold outline-none"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="amount">Largest amount</option>
              </select>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setType("all")}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold transition",
                  type === "all" ? "omni-btn-dark" : "omni-pill text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
                )}
              >
                All ({s.payments.length})
              </button>
              {(["advance", "partial", "final", "refund"] as PaymentType[]).map((t, idx) => {
                const tagCls = ["omni-tag-violet", "omni-tag-amber", "omni-tag-mint", "omni-tag-orchid"][idx % 4];
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={cn(
                      "rounded-full px-3.5 py-1.5 text-xs font-semibold transition",
                      type === t ? "omni-btn-dark" : cn("opacity-85 hover:opacity-100", tagCls)
                    )}
                  >
                    {t[0].toUpperCase() + t.slice(1)} ({s.payments.filter((x) => x.type === t).length})
                  </button>
                );
              })}
            </div>
          </div>
          <div className="omni-card overflow-hidden rounded-[24px]">
            {list.length === 0 ? <EmptyState icon={<Wallet size={22} />} title="No payments" text="Record advances, part payments and finals here." /> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="border-b border-line bg-page/50"><tr><Th>Client</Th><Th>Type</Th><Th className="text-right">Amount</Th><Th>Method</Th><Th>Date</Th><Th>Reference</Th><Th className="text-right">Receipt</Th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {list.map((x) => { const p = proj(x.projectId); return (
                      <tr key={x.id} className="hover:bg-page/60">
                        <Td><Link href={`/projects/${x.projectId}?tab=money`} className="font-medium hover:text-brand">{p?.clientName}</Link><div className="text-xs text-muted">{p?.number}</div></Td>
                        <Td><Badge tone={typeTone[x.type]} dot>{x.type[0].toUpperCase() + x.type.slice(1)}</Badge></Td>
                        <Td className={cn("text-right font-mono tabular", x.type === "refund" && "text-bad")}>{rupee(signed(x))}</Td>
                        <Td>{x.method}</Td><Td className="text-muted">{dShort(x.date)}</Td><Td className="text-muted">{x.reference ?? "—"}</Td>
                        <Td className="text-right"><IconButton label="Receipt PDF" onClick={() => toast("Receipt PDF generated (demo)", "info")}><Receipt size={16} /></IconButton></Td>
                      </tr>); })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="p-5 lg:col-span-2"><div className="mb-4 font-semibold">Monthly collected — last 12 months</div>
            <BarChart labels={months.map((m) => monthName(Number(m.slice(5)) - 1))} series={[{ name: "Collected", values: months.map((m) => s.payments.filter((x) => x.date.slice(0, 7) === m).reduce((a, x) => a + signed(x), 0)), tone: "brand" }]} height={200} />
          </Card>
          <Card><CardHeader title="Pending by project" /><div className="px-5 pb-5"><HBars rows={active.map((p) => ({ label: p.clientName, value: Math.max(0, projectMoney(s, p).remaining) })).filter((r) => r.value > 0).sort((a, b) => b.value - a.value)} /></div></Card>
          <Card><CardHeader title="Payment methods" /><div className="px-5 pb-5"><HBars rows={methodSplit} /></div></Card>
          <Card><CardHeader title="Top clients" /><div className="px-5 pb-5"><HBars rows={byClient} /></div></Card>
          <Card className="p-5"><div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Average booking value</div><div className="mt-2 font-mono text-3xl font-semibold">{rupee(avg)}</div><div className="mt-1 text-sm text-muted">across {booked.length} bookings</div></Card>
        </div>
      )}
      <PaymentModal open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

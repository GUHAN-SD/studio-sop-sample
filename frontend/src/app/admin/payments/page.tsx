"use client";
import * as React from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { useAdmin, allPurchases } from "@/lib/admin-store";
import { exportCsv } from "@/lib/admin-ui";
import { useStore } from "@/lib/store";
import { TODAY, dShort, rupee, monthName } from "@/lib/format";
import { Button, Card, PageHeader, Select, Stat, Td, Th } from "@/components/ui";

export default function AdminPayments() {
  const a = useAdmin();
  useStore((s) => s.planPurchases);
  const all = allPurchases(a);
  const months = [...new Set(all.map((p) => p.paidAt.slice(0, 7)))].sort().reverse();
  const [month, setMonth] = React.useState(TODAY.slice(0, 7));
  const [plan, setPlan] = React.useState("all");
  const list = all.filter((p) => (month === "all" || p.paidAt.slice(0, 7) === month) && (plan === "all" || p.planId === plan));
  const sum = (k: "amount" | "gst" | "total") => list.reduce((s, p) => s + p[k], 0);
  const planName = (id: string) => a.plans.find((p) => p.id === id)?.name ?? id;
  const mLabel = (m: string) => (m === "all" ? "All months" : `${monthName(Number(m.slice(5)) - 1)} ${m.slice(0, 4)}`);

  return (
    <>
      <PageHeader title="Payments" subtitle="Every plan purchase — who paid, for which plan, for which months"
        actions={<Button variant="secondary" icon={<Download size={16} />} onClick={() => exportCsv(`payments-${month}.csv`, [["Paid on", "Studio", "Plan", "Months", "Valid from", "Valid to", "Amount", "GST", "Total", "Invoice", "Payment ID"], ...list.map((p) => [p.paidAt.slice(0, 10), p.studioName, planName(p.planId), p.months, p.starts, p.ends, p.amount, p.gst, p.total, p.invoiceNo, p.paymentId]), ["", "TOTAL", "", "", "", "", sum("amount"), sum("gst"), sum("total"), "", ""]])}>Export Excel (CSV)</Button>} />
      <Card className="mb-4 flex flex-wrap gap-2 p-4">
        <div className="w-48"><Select value={month} onChange={(e) => setMonth(e.target.value)} className="h-10"><option value="all">All months</option>{[...new Set([TODAY.slice(0, 7), ...months])].map((m) => <option key={m} value={m}>{mLabel(m)}</option>)}</Select></div>
        <div className="w-44"><Select value={plan} onChange={(e) => setPlan(e.target.value)} className="h-10"><option value="all">All plans</option>{a.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {a.plans.map((p) => { const rows = list.filter((x) => x.planId === p.id); return <Stat key={p.id} label={`${p.name} (${rupee(p.monthly)})`} value={`${rows.length} × `} sub={rupee(rows.reduce((s, r) => s + r.amount, 0))} />; })}
        <Stat label={`Total · ${mLabel(month)}`} value={rupee(sum("amount"))} sub={`+ ${rupee(sum("gst"))} GST = ${rupee(sum("total"))}`} tone="ok" />
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[1000px] text-sm">
          <thead className="border-b border-line bg-page/50"><tr><Th>Paid on</Th><Th>Studio</Th><Th>Plan</Th><Th className="text-right">Months</Th><Th>Valid</Th><Th className="text-right">Amount</Th><Th className="text-right">GST</Th><Th className="text-right">Total</Th><Th>Invoice</Th><Th>Payment ID</Th></tr></thead>
          <tbody className="divide-y divide-line">
            {list.length === 0 && <tr><Td colSpan={10} className="py-10 text-center text-muted">No payments for this filter.</Td></tr>}
            {list.map((p) => <tr key={p.id}><Td className="whitespace-nowrap">{dShort(p.paidAt.slice(0, 10))} {p.paidAt.slice(0, 4)}</Td><Td><Link href={`/admin/studios/${p.studioId}`} className="font-medium hover:text-brand">{p.studioName}</Link></Td><Td>{planName(p.planId)}</Td><Td className="text-right">{p.months}</Td><Td className="whitespace-nowrap text-muted">{dShort(p.starts)} – {dShort(p.ends)}</Td><Td className="text-right font-mono">{rupee(p.amount)}</Td><Td className="text-right font-mono">{rupee(p.gst)}</Td><Td className="text-right font-mono font-semibold">{rupee(p.total)}</Td><Td>{p.invoiceNo}</Td><Td className="font-mono text-xs text-muted">{p.paymentId}</Td></tr>)}
            {list.length > 0 && <tr className="bg-page/50 font-semibold"><Td colSpan={5}>Total ({list.length})</Td><Td className="text-right font-mono">{rupee(sum("amount"))}</Td><Td className="text-right font-mono">{rupee(sum("gst"))}</Td><Td className="text-right font-mono">{rupee(sum("total"))}</Td><Td colSpan={2} /></tr>}
          </tbody>
        </table>
      </Card>
    </>
  );
}

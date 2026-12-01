"use client";
import * as React from "react";
import { CreditCard, Smartphone, Landmark, ShieldCheck, Check } from "lucide-react";
import { useStore, projectMoney } from "@/lib/store";
import { TODAY, cn, dShort, rupee } from "@/lib/format";
import { Badge, Button, Card, Modal, Progress, toast } from "@/components/ui";
import { useCustomerProject } from "@/lib/session";

export default function PortalPay() {
  const s = useStore();
  const p = useCustomerProject();
  if (!p) return <Card className="p-8 text-center text-muted">No active project found.</Card>;
  const m = projectMoney(s, p);
  const [pay, setPay] = React.useState<{ label: string; amount: number } | null>(null);
  const [method, setMethod] = React.useState("UPI");
  const [busy, setBusy] = React.useState(false);
  const history = s.payments.filter((x) => x.projectId === p.id).sort((a, b) => b.date.localeCompare(a.date));
  const next = p.schedule.filter((r) => r.status !== "paid").sort((a, b) => a.due.localeCompare(b.due))[0];
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Payments</h1>
      <Card className="p-5">
        <div className="flex justify-between text-sm"><span className="text-muted">Total</span><span className="font-mono">{rupee(m.budget)}</span></div>
        <div className="flex justify-between text-sm"><span className="text-muted">Paid</span><span className="font-mono text-ok">{rupee(m.paid)}</span></div>
        <div className="mt-1 flex justify-between text-lg font-semibold"><span>Balance</span><span className="font-mono">{rupee(Math.max(0, m.remaining))}</span></div>
        <Progress value={m.progress} tone={m.remaining <= 0 ? "ok" : "brand"} className="mt-3" />
        {m.remaining > 0 && <Button block size="lg" className="mt-4" onClick={() => setPay({ label: next?.label ?? "Balance", amount: next ? Math.min(next.amount, m.remaining) : m.remaining })}>Pay {rupee(next ? Math.min(next.amount, m.remaining) : m.remaining)} now</Button>}
        {m.remaining <= 0 && <div className="mt-4 flex items-center gap-2 rounded-xl bg-ok-soft px-3 py-2.5 text-sm font-medium text-ok"><Check size={16} />Fully paid — thank you!</div>}
      </Card>
      <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wider text-muted">Schedule</h2>
      <Card className="divide-y divide-line">
        {p.schedule.map((r) => { const overdue = r.status !== "paid" && r.due < TODAY; return (
          <div key={r.id} className="flex items-center gap-3 px-4 py-3 text-sm">
            <div className="flex-1"><div className="font-medium">{r.label}</div><div className="text-xs text-muted">Due {dShort(r.due)}</div></div>
            <span className="font-mono">{rupee(r.amount)}</span>
            {r.status === "paid" ? <Badge tone="ok">Paid</Badge> : <Button size="sm" variant={overdue ? "danger" : "secondary"} onClick={() => setPay({ label: r.label, amount: r.amount })}>Pay</Button>}
          </div>
        ); })}
      </Card>
      <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wider text-muted">Receipts</h2>
      <Card className="divide-y divide-line">
        {history.length === 0 && <p className="p-4 text-center text-sm text-muted">No payments yet.</p>}
        {history.map((x) => <div key={x.id} className="flex items-center justify-between px-4 py-3 text-sm"><span>{dShort(x.date)} · {x.method}</span><span className="font-mono">{rupee(x.amount)}</span></div>)}
      </Card>
      <Modal open={!!pay} onClose={() => !busy && setPay(null)} title="Secure payment" width={400}
        footer={<Button block size="lg" disabled={busy} onClick={() => { setBusy(true); setTimeout(() => { s.recordPayment({ projectId: p.id, type: pay!.amount >= m.remaining ? "final" : "partial", amount: pay!.amount, method, date: TODAY, reference: `pay_${Date.now().toString(36)}` }); s.notify(`${p.clientName} paid ${rupee(pay!.amount)} online (${method})`, `/projects/${p.id}?tab=money`); setBusy(false); setPay(null); toast("Payment successful — receipt sent on WhatsApp"); }, 1200); }}>{busy ? "Processing…" : `Pay ${rupee(pay?.amount ?? 0)}`}</Button>}>
        <div className="mb-4 rounded-xl bg-page p-3 text-sm"><div className="text-muted">{s.brand.name} · {pay?.label}</div><div className="font-mono text-2xl font-semibold">{rupee(pay?.amount ?? 0)}</div></div>
        <div className="space-y-2">
          {[["UPI", <Smartphone key="u" size={18} />, "GPay, PhonePe, Paytm"], ["Card", <CreditCard key="c" size={18} />, "Debit / credit"], ["Net banking", <Landmark key="n" size={18} />, "All major banks"]].map(([k, icon, sub]) => (
            <button key={k as string} onClick={() => setMethod(k as string)} className={cn("flex w-full items-center gap-3 rounded-xl border p-3 text-left text-sm", method === k ? "border-brand bg-brand-soft/50" : "border-line")}>{icon}<span className="flex-1"><b className="font-medium">{k}</b><span className="block text-xs text-muted">{sub}</span></span>{method === k && <Check size={16} className="text-brand" />}</button>
          ))}
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted"><ShieldCheck size={13} />Powered by Razorpay (demo) · GST receipt on WhatsApp</p>
      </Modal>
    </>
  );
}

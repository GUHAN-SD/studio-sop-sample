"use client";
import * as React from "react";
import Link from "next/link";
import { Zap, ShieldCheck, Sparkles, Star, Check, Download, ExternalLink, CalendarDays, Clock, Users, Building2, Mail, Phone, MapPin, CreditCard, ArrowRight, Lock, AlertTriangle } from "lucide-react";
import { useStore, planStatus, PLAN_OF, seatLimit, monthEnd } from "@/lib/store";
import { useAdmin } from "@/lib/admin-store";
import { TODAY, addDays, cn, dShort, rupee, daysBetween, uid } from "@/lib/format";
import { Badge, Button, Card, InfoBar, Modal, PageHeader, Td, Th, toast } from "@/components/ui";
import { SettingsNav } from "@/components/layout/settings-nav";

const Tile = ({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) => (
  <div className="rounded-[14px] border border-line bg-page/60 p-4">
    <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-muted">{icon}{label}</div>
    <div className="mt-1.5 text-[17px] font-semibold">{value}</div>
  </div>
);
const Chip = ({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-[13.5px] text-muted">{icon}{children}</span>
);
const MONTHS = [1, 3, 6, 12];

/** The studio buys a plan here. Features unlock for exactly the months paid, then lock until renewed. */
export default function BillingPage() {
  const s = useStore();
  const plans = useAdmin((a) => a.plans);
  const [checkout, setCheckout] = React.useState<string | null>(null);
  const [months, setMonths] = React.useState(1);
  const sub = s.subscription;
  const st = planStatus(sub);
  const plan = PLAN_OF(sub);
  const daysLeft = Math.max(0, daysBetween(TODAY, sub.ends) + 1);
  const used = s.members.filter((m) => m.status !== "inactive").length;
  const limit = seatLimit(sub);
  const intra = s.business.state === "Tamil Nadu";
  const p = plans.find((x) => x.id === checkout);
  const base = p ? p.monthly * months : 0;
  const gst = Math.round(base * 0.18);
  const renewSame = st === "active" && sub.planId === checkout;
  const starts = renewSame ? addDays(sub.ends, 1) : TODAY;
  const ends = monthEnd(starts, months);

  return (
    <>
      <PageHeader title="Billing & plan" subtitle="Pay per month — features stay unlocked only for the months you paid" actions={<Button variant="secondary" size="lg" onClick={() => toast("Plan status refreshed")}>Refresh</Button>} />
      <SettingsNav />

      <div className="mx-auto max-w-[1180px]">
        {st === "expired" && <div className="mb-4"><InfoBar tone="bad" icon={<Lock size={15} />}><b>Your {plan?.name ?? "trial"} plan ended on {dShort(sub.ends)}.</b> Everything is locked; your data is safe. Pick a plan below to unlock it again.</InfoBar></div>}
        {st === "none" && <div className="mb-4"><InfoBar tone="warn" icon={<Lock size={15} />}>No plan yet. Choose one below to unlock leads, proposals, projects and the calendar.</InfoBar></div>}
        {(st === "active" || st === "trial") && daysLeft <= 3 && <div className="mb-4"><InfoBar tone="warn" icon={<AlertTriangle size={15} />}>Your plan ends in {daysLeft} day{daysLeft > 1 ? "s" : ""} ({dShort(sub.ends)}). Renew now — the new month starts the day after it ends, so you lose nothing.</InfoBar></div>}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <Card className="overflow-hidden">
            <div className="flex items-center gap-3 border-b border-line px-6 py-4">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand"><Sparkles size={19} /></span>
              <div className="flex-1"><div className="text-[17px] font-semibold">Current plan</div><div className="text-[13.5px] text-muted">Workspace access</div></div>
              <Badge tone={st === "active" ? "ok" : st === "trial" ? "warn" : "bad"} dot>{st === "active" ? "Active" : st === "trial" ? "Trial" : st === "expired" ? "Expired" : "No plan"}</Badge>
            </div>
            <div className="p-6">
              <div className="text-[28px] font-semibold tracking-tight">{st === "trial" ? "Free trial (Pro features)" : plan?.name ?? "—"}</div>
              <div className="text-[15px] text-muted">{plan ? `${rupee(plan.monthly)} per month + GST` : st === "trial" ? "14 days, then choose a plan" : "Choose a plan to start"}</div>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <Tile icon={<CalendarDays size={13} />} label="Started" value={dShort(sub.started) + " " + sub.started.slice(0, 4)} />
                <Tile icon={<Clock size={13} />} label="Valid until" value={dShort(sub.ends) + " " + sub.ends.slice(0, 4)} />
                <Tile icon={<Zap size={13} />} label="Days left" value={st === "expired" ? "0 — locked" : `${daysLeft} days`} />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Chip icon={<Users size={14} />}>Users: <b className="text-ink">{used}/{limit === "Unlimited" ? "∞" : limit}</b></Chip>
                <Chip icon={<Building2 size={14} />}>Brands: <b className="text-ink">{plan?.brands === "Unlimited" ? "∞" : plan?.brands ?? 1}</b></Chip>
                <Chip icon={<Zap size={14} />}>WhatsApp reminders: <b className="text-ink">{st === "trial" || plan?.gates.includes("wa_auto") ? "Automatic" : "One-tap"}</b></Chip>
              </div>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center gap-3 border-b border-line px-6 py-4">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-field text-muted"><Building2 size={19} /></span>
              <div><div className="text-[17px] font-semibold">Studio profile</div><div className="text-[13.5px] text-muted">Billing contact · shown on your invoice</div></div>
            </div>
            <div className="space-y-3 p-6 text-[15px]">
              <div><div className="text-[13px] text-muted">Business</div><div className="font-medium">{s.brand.name}</div></div>
              <div className="flex items-center gap-2.5"><Mail size={16} className="text-muted" />{s.business.email}</div>
              <div className="flex items-center gap-2.5"><Phone size={16} className="text-muted" />{s.business.phone}</div>
              <div className="flex items-start gap-2.5"><MapPin size={16} className="mt-0.5 shrink-0 text-muted" /><span className={s.business.address ? "" : "text-muted"}>{s.business.address || "No address on file"}</span></div>
              <div className="text-[13px] text-muted">GSTIN: <span className="font-mono text-ink">{s.business.gstin || "Not registered"}</span></div>
              <Link href="/settings?tab=business" className="mt-2 flex h-12 items-center justify-center gap-2 rounded-field border border-line text-[15px] font-medium hover:bg-field">Edit profile in Settings <ExternalLink size={15} /></Link>
            </div>
          </Card>
        </div>

        <div className="mt-8 flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-[22px] font-semibold">{st === "active" ? "Renew or change plan" : "Choose a plan"}</h2><p className="text-[14px] text-muted">Pay once per period via secure Razorpay link · No automatic renewal</p></div>
          <div className="flex items-center gap-1 rounded-[14px] bg-field/70 p-1">
            {MONTHS.map((m) => <button key={m} onClick={() => setMonths(m)} className={cn("h-9 rounded-[11px] px-3.5 text-[13px] font-medium", months === m ? "bg-card text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink")}>{m} month{m > 1 ? "s" : ""}</button>)}
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {plans.map((x) => {
            const current = x.id === sub.planId && st === "active";
            const tooSmall = typeof x.seats === "number" && used > x.seats;
            return (
              <div key={x.id} className={cn("relative flex flex-col rounded-card border bg-card p-6", x.popular ? "border-2 border-brand" : "border-line", current && "ring-2 ring-ok/40")}>
                {x.popular && <span className="absolute -top-px right-6 inline-flex items-center gap-1 rounded-b-lg bg-brand px-2.5 py-1 text-[11px] font-bold tracking-wide text-white"><Star size={11} />MOST POPULAR</span>}
                <div className="flex items-center gap-2 text-[17px] font-semibold">{x.name}{current && <Badge tone="ok">Current</Badge>}</div>
                <div className="text-[13.5px] text-muted">{x.seats === "Unlimited" ? "Unlimited users" : `${x.seats} users`}</div>
                <div className="mt-4"><span className="text-[34px] font-semibold tracking-tight">{rupee(x.monthly)}</span><span className="text-[15px] text-muted"> /month</span></div>
                {months > 1 && <div className="text-[13px] text-muted">{rupee(x.monthly * months)} for {months} months + GST</div>}
                <ul className="mt-4 flex-1 space-y-2.5 text-[15px]">{x.features.map((f) => <li key={f} className="flex gap-2.5"><Check size={17} className="mt-0.5 shrink-0 text-ok" />{f}</li>)}</ul>
                {tooSmall && <p className="mt-3 text-[12.5px] text-warn">You have {used} active users — deactivate {used - (x.seats as number)} in Team before choosing this plan.</p>}
                <Button className="mt-6" block size="lg" variant={x.popular ? "primary" : "soft"} disabled={tooSmall} icon={<CreditCard size={17} />} onClick={() => setCheckout(x.id)}>
                  <span className="inline-flex items-center gap-2">{current ? "Renew" : "Buy"} {x.name}<ArrowRight size={16} /></span>
                </Button>
                <div className="mt-3 flex items-center justify-center gap-1.5 text-[12.5px] text-muted"><ShieldCheck size={13} className="text-ok" />Secure Razorpay payment</div>
              </div>
            );
          })}
        </div>

        <Card className="mt-8 overflow-x-auto">
          <div className="px-6 py-4 font-semibold">Invoices</div>
          {s.planPurchases.length === 0 ? <p className="px-6 pb-6 text-sm text-muted">No payments yet.</p> : (
            <table className="w-full min-w-[640px] text-sm"><thead className="border-y border-line bg-page/50"><tr><Th>Invoice</Th><Th>Paid on</Th><Th>Plan</Th><Th>Valid</Th><Th className="text-right">Total</Th><Th className="text-right">PDF</Th></tr></thead>
              <tbody className="divide-y divide-line">{s.planPurchases.map((x) => (
                <tr key={x.id}><Td className="font-medium">{x.invoiceNo}</Td><Td className="text-muted">{dShort(x.paidAt.slice(0, 10))}</Td><Td>{plans.find((y) => y.id === x.planId)?.name} · {x.months} mo</Td><Td className="text-muted">{dShort(x.starts)} – {dShort(x.ends)}</Td><Td className="text-right font-mono">{rupee(x.total)}</Td><Td className="text-right"><Button size="sm" variant="ghost" icon={<Download size={14} />} onClick={() => toast("GST invoice PDF (demo)", "info")}>PDF</Button></Td></tr>
              ))}</tbody></table>
          )}
        </Card>
      </div>

      <Modal open={!!checkout} onClose={() => setCheckout(null)} title={`${p?.name} · ${months} month${months > 1 ? "s" : ""}`} width={440}
        footer={<><Button variant="secondary" onClick={() => setCheckout(null)}>Cancel</Button><Button onClick={() => {
          const r = s.buyPlan(checkout!, months, `pay_${uid()}${uid()}`, p?.monthly);
          setCheckout(null); toast(`Paid ${rupee(r.total)} — ${p?.name} unlocked until ${dShort(r.ends)}`);
        }}>Pay {rupee(base + gst)} on Razorpay</Button></>}>
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between"><span className="text-muted">{p?.name} × {months} month{months > 1 ? "s" : ""}</span><span className="font-mono">{rupee(base)}</span></div>
          {intra ? <><div className="flex justify-between"><span className="text-muted">CGST 9%</span><span className="font-mono">{rupee(gst / 2)}</span></div><div className="flex justify-between"><span className="text-muted">SGST 9%</span><span className="font-mono">{rupee(gst / 2)}</span></div></>
            : <div className="flex justify-between"><span className="text-muted">IGST 18%</span><span className="font-mono">{rupee(gst)}</span></div>}
          <div className="flex justify-between border-t border-line pt-2 font-semibold"><span>Total</span><span className="font-mono">{rupee(base + gst)}</span></div>
          <div className="mt-3 rounded-xl bg-page p-3 text-[13px]">Valid <b>{dShort(starts)} {starts.slice(0, 4)}</b> to <b>{dShort(ends)} {ends.slice(0, 4)}</b>, 11:59 PM IST{renewSame ? " — starts after your current period, no days lost" : ""}.</div>
          <p className="pt-1 text-xs text-muted">{s.business.gstin ? `B2B invoice with GSTIN ${s.business.gstin}` : "B2C invoice"} · {intra ? "Intra-state (Tamil Nadu)" : "Inter-state"} · Demo: payment is simulated.</p>
        </div>
      </Modal>
    </>
  );
}

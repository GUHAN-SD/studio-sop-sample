"use client";
import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { leadSources } from "@/lib/seed";
import { marketingRows, periodOf } from "@/lib/pnl";
import { TODAY, monthName, rupee, uid } from "@/lib/format";
import { Button, Card, CardHeader, Field, IconButton, Input, Modal, Select, Td, Th, toast } from "@/components/ui";

/** Ch 14.3 — spend per source and campaign per month, combined with lead data. */
export function MarketingTab() {
  const s = useStore();
  const [month, setMonth] = React.useState(TODAY.slice(0, 7));
  const [f, setF] = React.useState<{ source: string; campaign: string; amount: string } | null>(null);
  const per = periodOf("month", false, Number(month.slice(0, 4)), Number(month.slice(5)) - 1);
  const d = { projects: s.projects, proposals: s.proposals, expenses: s.expenses, tasks: s.tasks, members: s.members, printOrders: s.printOrders, payments: s.payments, business: s.business, marketingSpend: s.marketingSpend, leads: s.leads };
  const rows = marketingRows(d, per);
  const entries = s.marketingSpend.filter((m) => m.month === month);
  const campaigns = [...new Set(s.leads.map((l) => l.campaign).filter(Boolean))] as string[];
  const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, 9 - i, 1)).toISOString().slice(0, 7));
  const inr = (n: number | null) => (n === null ? "—" : rupee(n));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-44"><Select value={month} onChange={(e) => setMonth(e.target.value)} className="h-10">{months.map((m) => <option key={m} value={m}>{monthName(Number(m.slice(5)) - 1)} {m.slice(0, 4)}</option>)}</Select></div>
        <Button className="mint-btn-primary" icon={<Plus size={16} />} onClick={() => setF({ source: "Facebook", campaign: campaigns[0] ?? "", amount: "" })}>Add spend</Button>
      </div>
      <Card className="overflow-x-auto"><CardHeader title="Spend, leads and return" subtitle="Per source / campaign for the month" />
        <table className="w-full min-w-[820px] text-sm"><thead><tr><Th>Source / campaign</Th><Th className="text-right">Spend</Th><Th className="text-right">Leads</Th><Th className="text-right">Cost per lead</Th><Th className="text-right">Bookings</Th><Th className="text-right">Cost per booking</Th><Th className="text-right">Revenue</Th><Th className="text-right">Return</Th></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-muted">No spend or leads this month.</td></tr>}
            {rows.map((r) => <tr key={r.key}><Td>{r.source} · {r.campaign}</Td><Td className="text-right font-mono">{rupee(r.spend)}</Td><Td className="text-right tabular">{r.leads}</Td><Td className="text-right font-mono">{inr(r.cpl)}</Td><Td className="text-right tabular">{r.bookings}</Td><Td className="text-right font-mono">{inr(r.cpb)}</Td><Td className="text-right font-mono">{rupee(r.revenue)}</Td><Td className="text-right font-mono">{r.ret === null ? "—" : `${r.ret.toFixed(1)}×`}</Td></tr>)}
          </tbody></table>
      </Card>
      <Card><CardHeader title="Spend entries" subtitle="Entered per source and campaign, per month" />
        <div className="divide-y divide-line px-5 pb-4">
          {entries.length === 0 && <p className="py-3 text-sm text-muted">No entries for this month.</p>}
          {entries.map((m) => <div key={m.id} className="flex items-center gap-3 py-2.5 text-sm"><span className="flex-1">{m.source} · {m.campaign}</span><span className="font-mono">{rupee(m.amount)}</span><IconButton label="Delete" onClick={() => s.remove("marketingSpend", m.id)}><Trash2 size={15} /></IconButton></div>)}
        </div></Card>
      <Modal open={!!f} onClose={() => setF(null)} title="Add marketing spend" width={440}
        footer={<><Button variant="secondary" onClick={() => setF(null)}>Cancel</Button><Button disabled={!f || !Number(f.amount)} onClick={() => { if (!f) return; s.upsert("marketingSpend", { id: uid("ms"), month, source: f.source, campaign: f.campaign.trim() || "—", amount: Number(f.amount) }); toast("Spend added"); setF(null); }}>Add</Button></>}>
        {f && <div className="space-y-3">
          <Field label="Source"><Select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{[...new Set(["Meta Ads", "Google Ads", ...leadSources])].map((x) => <option key={x}>{x}</option>)}</Select></Field>
          <Field label="Campaign" helper="Same name as on the leads, e.g. Campaign 1"><Input list="mkt-campaigns" value={f.campaign} onChange={(e) => setF({ ...f, campaign: e.target.value })} /><datalist id="mkt-campaigns">{campaigns.map((c) => <option key={c} value={c} />)}</datalist></Field>
          <Field label="Spend this month"><Input inputMode="numeric" icon={<span>₹</span>} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, "") })} /></Field>
        </div>}
      </Modal>
    </div>
  );
}

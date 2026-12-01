"use client";
import * as React from "react";
import { Save } from "lucide-react";
import { useAdmin } from "@/lib/admin-store";
import type { Feature, Plan } from "@/lib/types";
import { Button, Card, Checkbox, Field, InfoBar, Input, PageHeader, Textarea, toast } from "@/components/ui";

const FEATURES: { k: Feature; label: string }[] = [
  { k: "wa_auto", label: "Automatic WhatsApp reminders" }, { k: "client_review", label: "Client review page" },
  { k: "sheet_sync", label: "Google Sheet lead sync" }, { k: "finance", label: "Finance & reports" }, { k: "multi_brand", label: "Multiple brands" },
];

export default function AdminPlans() {
  const a = useAdmin();
  const [draft, setDraft] = React.useState<Plan[]>(a.plans);
  React.useEffect(() => setDraft(a.plans), [a.plans]);
  const set = (id: string, p: Partial<Plan>) => setDraft((d) => d.map((x) => (x.id === id ? { ...x, ...p } : x)));
  return (
    <>
      <PageHeader title="Plans" subtitle="Price, users and features of each plan" />
      <InfoBar tone="neutral">Changes apply to new purchases. Studios keep what they paid for until their current period ends.</InfoBar>
      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        {draft.map((p) => (
          <Card key={p.id} className="space-y-4 p-5">
            <div className="text-lg font-semibold">{p.name}</div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Price per month (₹)"><Input inputMode="numeric" value={p.monthly} onChange={(e) => set(p.id, { monthly: Number(e.target.value.replace(/\D/g, "")) || 0 })} /></Field>
              <Field label="Users" helper="Number or Unlimited"><Input value={String(p.seats)} onChange={(e) => { const v = e.target.value.trim(); set(p.id, { seats: /^unl/i.test(v) ? "Unlimited" : Number(v.replace(/\D/g, "")) || 0 }); }} /></Field>
            </div>
            <div className="space-y-2">{FEATURES.map((f) => <Checkbox key={f.k} checked={p.gates.includes(f.k)} onChange={(v) => set(p.id, { gates: v ? [...p.gates, f.k] : p.gates.filter((g) => g !== f.k) })} label={f.label} />)}</div>
            <Field label="Feature list shown on Billing (one per line)"><Textarea value={p.features.join("\n")} onChange={(e) => set(p.id, { features: e.target.value.split("\n").filter(Boolean) })} /></Field>
            <Button block icon={<Save size={15} />} disabled={JSON.stringify(p) === JSON.stringify(a.plans.find((x) => x.id === p.id))} onClick={() => { a.savePlan(p); toast(`${p.name} saved`); }}>Save {p.name}</Button>
          </Card>
        ))}
      </div>
    </>
  );
}

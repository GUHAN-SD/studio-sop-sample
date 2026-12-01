"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Upload } from "lucide-react";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/format";
import { Button, Card, Field, Input, Select, toast } from "@/components/ui";

const STATES = ["Tamil Nadu", "Kerala", "Karnataka", "Andhra Pradesh", "Telangana", "Puducherry", "Maharashtra", "Other"];
const steps = ["Studio", "Logo & colours", "Business", "Starter kit", "Invite team"];

export default function Onboarding() {
  const router = useRouter();
  const s = useStore();
  const [step, setStep] = React.useState(0);
  const [f, setF] = React.useState({ name: s.brand.name, primary: s.brand.primary, accent: s.brand.accent, logo: s.brand.logo ?? "", phone: s.business.phone, state: s.business.state, gstin: s.business.gstin, invite: "" });
  const gstOk = !f.gstin || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(f.gstin);

  const finish = () => {
    s.setBrand({ name: f.name, primary: f.primary, accent: f.accent, logo: f.logo || undefined });
    s.setBusiness({ phone: f.phone, state: f.state, gstin: f.gstin });
    s.setSession({ role: "owner", memberId: "m_owner" });
    toast("Studio ready — starter kit seeded");
    router.push("/dashboard");
  };

  return (
    <Card className="p-6">
      <div className="mb-5 flex gap-1.5">{steps.map((x, i) => <div key={x} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-brand" : "bg-field")} />)}</div>
      <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Step {step + 1} of {steps.length}</div>
      <h1 className="mb-5 text-xl font-semibold">{steps[step]}</h1>

      {step === 0 && <Field label="Studio name" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Colour Cube Media" /></Field>}

      {step === 1 && (
        <div className="space-y-4">
          <label className="flex cursor-pointer items-center gap-4 rounded-card border border-dashed border-line p-4 hover:bg-field">
            {f.logo ? <img src={f.logo} alt="" className="h-14 w-14 rounded-xl object-cover" /> : <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-field text-muted"><Upload size={20} /></div>}
            <div className="text-sm"><div className="font-medium">Upload logo</div><div className="text-muted">Square, at least 200×200px</div></div>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) { const r = new FileReader(); r.onload = () => setF({ ...f, logo: String(r.result) }); r.readAsDataURL(file); } }} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            {(["primary", "accent"] as const).map((k) => (
              <Field key={k} label={k === "primary" ? "Primary colour" : "Accent colour"}>
                <div className="flex h-12 items-center gap-2 rounded-field bg-field px-2">
                  <input type="color" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="h-8 w-8 cursor-pointer rounded border-0 bg-transparent" />
                  <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="w-full bg-transparent font-mono text-sm outline-none" />
                </div>
              </Field>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <Field label="Business phone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="State" helper="Tamil Nadu → CGST + SGST on invoices; other states → IGST">
            <Select value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })}>{STATES.map((x) => <option key={x}>{x}</option>)}</Select>
          </Field>
          <Field label="GSTIN (optional)" error={gstOk ? null : "GSTIN must be 15 characters, e.g. 33ABCDE1234F1Z5"}>
            <Input value={f.gstin} onChange={(e) => setF({ ...f, gstin: e.target.value.toUpperCase() })} maxLength={15} className="font-mono" />
          </Field>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-2 text-sm">
          <p className="mb-3 text-muted">We&apos;ll seed your studio with a ready-to-use setup. You can edit everything in Settings.</p>
          {[`${s.eventTypes.length} event types (Wedding, Birthday, Puberty, Corporate…)`, `${s.crewRoles.length} crew roles with single / full-day rates`, `${s.deliverables.length} deliverables (album, video, digital)`, `${s.presets.length} crew presets`, "Tamil + English WhatsApp reminder templates (D-5 to D-1)"].map((x) => (
            <div key={x} className="flex items-center gap-2"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-ok-soft text-ok"><Check size={12} strokeWidth={3} /></span>{x}</div>
          ))}
        </div>
      )}

      {step === 4 && (
        <Field label="Invite team (optional)" helper="Phone numbers, comma separated. They get a WhatsApp invite link (valid 7 days).">
          <Input value={f.invite} onChange={(e) => setF({ ...f, invite: e.target.value })} placeholder="98XXXXXXXX, 97XXXXXXXX" />
        </Field>
      )}

      <div className="mt-6 flex justify-between gap-2">
        <Button variant="secondary" onClick={() => setStep((x) => Math.max(0, x - 1))} disabled={step === 0}>Back</Button>
        {step < steps.length - 1
          ? <Button onClick={() => setStep((x) => x + 1)} disabled={(step === 0 && !f.name.trim()) || (step === 2 && !gstOk)}>Continue</Button>
          : <Button onClick={finish}>Go to dashboard</Button>}
      </div>
    </Card>
  );
}

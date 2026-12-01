"use client";
import * as React from "react";
import { useParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { budgetLabels } from "@/lib/seed";
import { cn, phoneE164, uid } from "@/lib/format";
import type { BudgetRange } from "@/lib/types";
import { Button, Card, Field, Input, Textarea } from "@/components/ui";
import { ProofImage } from "@/components/proof";

export default function InquiryPublic() {
  const { page } = useParams<{ brand: string; page: string }>();
  const s = useStore();
  const ip = s.inquiryPages.find((x) => x.slug === page);
  const [f, setF] = React.useState({ name: "", phone: "", email: "", date: "", venue: "", budget: "flexible" as BudgetRange, message: "", website: "" });
  const [done, setDone] = React.useState(false);
  const counted = React.useRef(false);
  React.useEffect(() => { if (ip && !counted.current) { counted.current = true; s.patch("inquiryPages", ip.id, { views: ip.views + 1 }); } }, [ip?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ip || !ip.published) return <div className="mx-auto max-w-md px-4 py-20 text-center text-sm text-muted">This page isn&apos;t available.</div>;
  const digits = f.phone.replace(/\D/g, "");
  const valid = f.name.trim().length > 1 && digits.length === 10;
  const submit = () => {
    if (!valid) return;
    if (f.website) return setDone(true); // honeypot: bots fill hidden field
    s.createLead({ name: f.name.trim(), phone: phoneE164(digits), email: f.email || undefined, occasion: ip.eventType, budget: f.budget, source: "Inquiry page", notes: f.message || undefined, events: [{ id: uid("le"), name: ip.eventType, date: f.date || undefined, venue: f.venue || undefined }] });
    s.patch("inquiryPages", ip.id, { leads: ip.leads + 1 });
    s.notify(`New inquiry from ${f.name.trim()} (${ip.title})`, "/lead-list");
    setDone(true);
  };
  return (
    <div className="mx-auto max-w-xl pb-10">
      <div className="relative">
        <ProofImage seed={ip.slug.length * 9} label={ip.eventType} watermark="" aspect="16/9" className="sm:rounded-b-card" hideLabel />
        <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 to-transparent p-5 text-white sm:rounded-b-card">
          <div className="text-sm font-semibold">{s.brand.name}</div><div className="mt-1 text-2xl font-semibold">{ip.headline}</div>
        </div>
      </div>
      <div className="px-4 pt-5">
        <p className="mb-4 text-sm text-muted">{ip.intro}</p>
        {done ? (
          <Card className="p-8 text-center"><CheckCircle2 size={36} className="mx-auto text-ok" /><div className="mt-2 text-lg font-semibold">{ip.thankYou}</div></Card>
        ) : (
          <Card className="space-y-4 p-5">
            <Field label="Your name" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="WhatsApp number" required error={f.phone && digits.length !== 10 ? "10-digit mobile number" : null}><Input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="98XXXXXXXX" /></Field>
            <Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="Event date"><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field><Field label="Venue / city"><Input value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value })} /></Field></div>
            <Field label="Budget"><div className="flex flex-wrap gap-2">{(Object.keys(budgetLabels) as BudgetRange[]).map((b) => <button key={b} type="button" onClick={() => setF({ ...f, budget: b })} className={cn("h-9 rounded-full border px-3 text-[13px]", f.budget === b ? "border-ink bg-ink text-white" : "border-line")}>{budgetLabels[b]}</button>)}</div></Field>
            <Field label="Message"><Textarea value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} placeholder="Tell us about your event" /></Field>
            <input tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} className="hidden" aria-hidden name="website" />
            <Button block size="lg" disabled={!valid} onClick={submit}>Send enquiry</Button>
            <p className="text-center text-[11px] text-muted">By submitting you agree that {s.brand.name} may contact you on WhatsApp/phone about your enquiry (DPDP Act 2023).</p>
          </Card>
        )}
      </div>
    </div>
  );
}

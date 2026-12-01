"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";
import { uid, nowIso, phoneE164 } from "@/lib/format";
import type { Proposal } from "@/lib/types";
import { Button, Confirm, PageHeader, toast } from "@/components/ui";
import { ClientCard, EventsCard, PricingPanel, blankEvent, useUnsavedGuard, validateProposal } from "@/components/proposal-editor";

function NewProposal() {
  const s = useStore();
  const router = useRouter();
  const params = useSearchParams();
  const lead = s.leads.find((l) => l.id === params.get("lead"));
  const [p, setP] = React.useState<Proposal>(() => {
    const id = uid("pr");
    return {
      id, number: "", token: `tk_${id}_${uid()}${uid()}`, leadId: lead?.id, clientName: lead?.name ?? "", clientEmail: lead?.email, clientPhone: lead?.phone,
      events: lead?.events.length ? lead.events.map((e) => ({ id: uid("pe"), name: e.name, date: e.date ?? "", venue: e.venue ?? "", crew: [] })) : [blankEvent(0)],
      markupPct: 0, discount: 0, totalOverride: null, gstPct: s.business.gstPct, advancePct: s.business.advancePct, expiryDays: s.business.expiryDays,
      terms: "30% advance to block the date. 40% on the first event day. Balance before final delivery.",
      deliverables: s.deliverables.map((d) => ({ deliverableId: d.id, enabled: false, values: Object.fromEntries((d.fields ?? []).map((f) => [f.key, f.default])) })),
      status: "draft", createdAt: nowIso(), version: 1, notes: lead?.notes, advance: { amount: 0, status: "pending" },
    };
  });
  const [dirty, setDirty] = React.useState(false);
  const [tried, setTried] = React.useState(false);
  const [leave, setLeave] = React.useState(false);
  useUnsavedGuard(dirty);
  const v = validateProposal(p);
  const change = (patch: Partial<Proposal>) => { setP((x) => ({ ...x, ...patch })); setDirty(true); };

  const create = () => {
    setTried(true);
    if (!v.ok) { document.getElementById(v.nameError ? "client-card" : "events-card")?.scrollIntoView({ behavior: "smooth" }); return; }
    let leadId = p.leadId;
    if (!leadId) {
      const l = s.createLead({ name: p.clientName, phone: p.clientPhone ? phoneE164(p.clientPhone) : "", email: p.clientEmail, occasion: p.events[0]?.name || "Event", budget: "flexible", source: "Other", events: p.events.map((e) => ({ id: e.id, name: e.name, date: e.date || undefined, venue: e.venue })) });
      leadId = l.id;
    }
    const final = { ...p, leadId, number: s.nextProposalNumber(), events: p.events.filter((e) => e.name || e.date || e.crew.length) };
    s.saveProposal(final);
    if (s.leads.find((l) => l.id === leadId)?.status !== "proposal") s.patch("leads", leadId!, { status: "proposal" });
    setDirty(false);
    toast(`${final.number} created as draft`);
    router.push(`/proposals/${final.id}`);
  };

  return (
    <>
      <PageHeader back={<div className="mb-2 text-[13px] text-muted"><Link href="/lead-list" className="hover:text-ink">← Leads</Link> &gt; New</div>} title="Create proposal"
        actions={<><Button variant="secondary" onClick={() => (dirty ? setLeave(true) : router.push("/lead-list"))}>Cancel</Button><Button icon={<Sparkles size={16} />} onClick={create}>Create proposal</Button></>} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.85fr)_minmax(320px,1fr)]">
        <div className="space-y-5">
          <ClientCard p={p} onChange={change} nameError={tried ? v.nameError : null} />
          <EventsCard p={p} onChange={change} eventsError={tried ? v.eventsError : null} />
        </div>
        <PricingPanel p={p} onChange={change} primaryLabel="Create proposal" onPrimary={create}
          extra={<>
            <Button variant="secondary" block icon={<Eye size={16} />} onClick={() => window.open("/p/tk_pr5_9f3a7c21e4b8?preview=1", "_blank")}>See How Clients View Proposals</Button>
            <p className="text-center text-xs text-muted">Deliverables are added in the builder after creation.</p>
          </>} />
      </div>
      <Confirm open={leave} onClose={() => setLeave(false)} danger title="Discard changes?" text="You have unsaved changes in this proposal." confirmLabel="Discard" onConfirm={() => { setDirty(false); router.push("/lead-list"); }} />
    </>
  );
}

export default function Page() {
  return <React.Suspense fallback={null}><NewProposal /></React.Suspense>;
}

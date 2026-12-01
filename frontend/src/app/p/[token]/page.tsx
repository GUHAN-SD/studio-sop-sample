"use client";
import * as React from "react";
import { useParams, useSearchParams } from "next/navigation";
import { CalendarDays, MapPin, Users, Check, Phone, Mail, AtSign, Globe, MessageSquare, PartyPopper, Smartphone, Landmark, Clock } from "lucide-react";
import { useStore } from "@/lib/store";
import { price } from "@/lib/pricing";
import { addDays, dLong, dShort, rupee, TODAY } from "@/lib/format";
import { Button, Card, Checkbox, Field, Input, Modal, Textarea, toast } from "@/components/ui";
import { ProofImage } from "@/components/proof";
import { loadProposal, proposalAccept, proposalChanges } from "@/lib/public-bridge";

function PublicProposal() {
  const { token } = useParams<{ token: string }>();
  const params = useSearchParams();
  const preview = params.get("preview") === "1";
  const print = params.get("print") === "1";
  const s = useStore();
  const p = s.proposals.find((x) => x.token === token);
  const [accept, setAccept] = React.useState(false);
  const [changes, setChanges] = React.useState(false);
  const [name, setName] = React.useState("");
  const [agree, setAgree] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const [remote, setRemote] = React.useState<{ state: "loading" | "ok" | "off" | "missing"; totals?: { subtotal: number; gstPct: number; gst: number; total: number; advance: number } }>({ state: "loading" });
  React.useEffect(() => { loadProposal(token).then(setRemote); }, [token]);
  React.useEffect(() => { if (print) setTimeout(() => window.print(), 600); }, [print]);
  const role = useStore((x) => x.session.role);
  React.useEffect(() => { // Ch 15: admin is told when the client opens the quote
    if (!p || preview || print || p.viewedAt || ["owner", "admin", "staff"].includes(role)) return;
    s.patch("proposals", p.id, { viewedAt: new Date().toISOString() });
    s.notify(`${p.clientName} opened the quotation ${p.number}`, `/proposals/${p.id}`);
  }, [p?.id, p?.viewedAt, role]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { const m = document.createElement("meta"); m.name = "robots"; m.content = "noindex"; document.head.appendChild(m); return () => { m.remove(); }; }, []);

  if (remote.state === "loading" && !p) return <div className="mx-auto max-w-md px-4 py-20 text-center text-sm text-muted">Loading…</div>;
  if (!p) return <div className="mx-auto max-w-md px-4 py-20 text-center"><div className="text-lg font-semibold">Proposal not found</div><p className="mt-1 text-sm text-muted">This link may be wrong or was removed. Please contact the studio.</p></div>;
  const rt = remote.state === "ok" ? remote.totals : undefined;
  const pr = rt ? { clientTotal: rt.subtotal, gstAmount: rt.gst, grandTotal: rt.total, advanceDue: rt.advance } : price(p);
  const expiry = p.validUntil ?? (p.sentAt ? addDays(p.sentAt.slice(0, 10), p.expiryDays) : addDays(TODAY, p.expiryDays));
  const expired = p.status === "expired" || (p.status !== "booked" && expiry < TODAY);
  const adv = p.advance.amount || pr.advanceDue;
  const page = s.inquiryPages.find((x) => x.id === p.inquiryPageId);
  const crewByRole = Object.entries(p.events.flatMap((e) => e.crew).reduce<Record<string, number>>((a, l) => { a[l.roleId] = (a[l.roleId] ?? 0) + l.qty; return a; }, {}));
  const delivs = p.deliverables.filter((d) => d.enabled).map((d) => ({ d: s.deliverables.find((x) => x.id === d.deliverableId)!, v: d })).filter((x) => x.d);

  return (
    <div className="mx-auto max-w-2xl pb-28">
      {preview && <div className="sticky top-0 z-20 bg-warn px-4 py-2 text-center text-sm font-medium text-white">Preview — this is exactly what your client sees. Actions are disabled.</div>}
      <div className="relative">
        <ProofImage seed={p.number.length * 13 + 5} label={page?.title ?? "Cover"} watermark="" aspect="16/9" className="sm:rounded-b-card" hideLabel />
        <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-black/20 to-transparent p-5 text-white sm:rounded-b-card">
          <div className="flex items-center gap-2 text-sm font-semibold">{s.brand.logo && <img src={s.brand.logo} alt="" className="h-7 w-7 rounded-md object-cover" />}{s.brand.name}</div>
          <div className="mt-2 text-[28px] font-semibold leading-tight">{p.clientName}</div>
          <div className="text-sm text-white/80">Proposal {p.number}{p.version > 1 ? ` · v${p.version}` : ""}</div>
        </div>
      </div>

      <div className="space-y-4 px-4 pt-5">
        {p.status === "booked" ? (
          <Card className="p-5 text-center"><PartyPopper size={30} className="mx-auto text-ok" /><div className="mt-2 text-lg font-semibold">Booking confirmed!</div><p className="text-sm text-muted">Advance {rupee(adv)}: <b>{p.advance.status === "paid" ? "received — thank you" : "pending"}</b></p>
            {p.advance.status !== "paid" && <div className="mt-4 space-y-2 text-left text-sm">
              <div className="flex items-center gap-2 rounded-xl bg-page p-3"><Smartphone size={16} />UPI: <b className="font-mono">{s.business.upi}</b></div>
              <div className="flex items-center gap-2 rounded-xl bg-page p-3"><Landmark size={16} />{s.business.bank}</div>
              <Button block size="lg" onClick={() => toast("Opens Razorpay payment link (demo)", "info")}>Pay advance {rupee(adv)} online</Button>
            </div>}
          </Card>
        ) : expired ? (
          <Card className="p-5 text-center"><Clock size={28} className="mx-auto text-warn" /><div className="mt-2 font-semibold">This proposal has expired</div><p className="text-sm text-muted">Please contact {s.brand.name} for an updated quote.</p></Card>
        ) : null}

        <Card className="p-5">
          <div className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">Your events</div>
          <div className="space-y-3">
            {p.events.map((e, i) => (
              <div key={e.id} className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">{i + 1}</span>
                <div><div className="font-semibold">{e.name}</div><div className="flex flex-wrap gap-x-3 text-sm text-muted"><span className="inline-flex items-center gap-1"><CalendarDays size={13} />{dLong(e.date || undefined)}</span>{e.venue && <span className="inline-flex items-center gap-1"><MapPin size={13} />{e.venue}</span>}</div>
                  <div className="mt-1 text-xs text-muted">{e.crew.map((l) => `${l.qty} ${s.crewRoles.find((r) => r.id === l.roleId)?.name}`).join(" · ")}</div></div>
              </div>
            ))}
          </div>
        </Card>

        {crewByRole.length > 0 && (
          <Card className="p-5"><div className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted"><Users size={15} />Your team</div>
            <div className="grid grid-cols-2 gap-2">{crewByRole.map(([roleId, n]) => <div key={roleId} className="rounded-xl bg-page px-3 py-2.5 text-sm"><b className="text-lg">{n}</b> × {s.crewRoles.find((r) => r.id === roleId)?.name}</div>)}</div></Card>
        )}

        {delivs.length > 0 && (
          <Card className="p-5"><div className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">What you&apos;ll receive</div>
            <ul className="space-y-2.5">{delivs.map(({ d, v }) => <li key={d.id} className="flex gap-2.5 text-sm"><Check size={16} className="mt-0.5 shrink-0 text-ok" /><span>{d.text.replace(/\{(\w+)\}/g, (_, k) => v.values[k] ?? d.fields?.find((f) => f.key === k)?.default ?? "")}</span></li>)}</ul></Card>
        )}

        <Card className="p-5">
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between"><span className="text-muted">Package total</span><span className="font-mono">{rupee(pr.clientTotal)}</span></div>
            <div className="flex justify-between"><span className="text-muted">GST {p.gstPct}%</span><span className="font-mono">{rupee(pr.gstAmount)}</span></div>
            <div className="flex justify-between border-t border-line pt-2 text-lg font-semibold"><span>Grand total</span><span className="font-mono">{rupee(pr.grandTotal)}</span></div>
            <div className="flex justify-between rounded-xl bg-brand-soft px-3 py-2 font-medium text-brand"><span>Advance to confirm</span><span className="font-mono">{rupee(adv)}</span></div>
          </div>
          <p className="mt-4 whitespace-pre-line text-xs text-muted">{p.terms}</p>
          {p.status !== "booked" && <p className="mt-2 text-xs text-muted">This price is valid until {dShort(expiry)}.</p>}
        </Card>

        <Card className="space-y-2 p-5 text-sm">
          <div className="font-semibold">{s.brand.name}</div>
          <a href={`tel:${s.brand.phone}`} className="flex items-center gap-2 text-muted"><Phone size={14} />{s.brand.phone}</a>
          <a href={`mailto:${s.brand.email}`} className="flex items-center gap-2 text-muted"><Mail size={14} />{s.brand.email}</a>
          {s.brand.instagram && <div className="flex items-center gap-2 text-muted"><AtSign size={14} />{s.brand.instagram}</div>}
          {s.brand.website && <div className="flex items-center gap-2 text-muted"><Globe size={14} />{s.brand.website}</div>}
        </Card>
      </div>

      {p.status !== "booked" && !expired && !print && (
        <div className="fixed bottom-0 left-1/2 z-20 w-full max-w-2xl -translate-x-1/2 border-t border-line bg-card/95 p-3 backdrop-blur">
          <div className="flex gap-2"><Button variant="secondary" size="lg" className="flex-1" icon={<MessageSquare size={16} />} disabled={preview} onClick={() => setChanges(true)}>Request changes</Button><Button size="lg" className="flex-[1.4]" disabled={preview} onClick={() => setAccept(true)}>Accept proposal</Button></div>
        </div>
      )}

      <Modal open={accept} onClose={() => setAccept(false)} title="Accept proposal" width={420}
        footer={<><Button variant="secondary" onClick={() => setAccept(false)}>Cancel</Button><Button disabled={name.trim().length < 2 || !agree} onClick={() => { if (remote.state === "ok") { proposalAccept(token, name.trim()).then(() => { toast("Booking confirmed — thank you!"); loadProposal(token).then(setRemote); }).catch((e) => toast(e instanceof Error ? e.message : "Could not accept", "bad")); setAccept(false); return; } const r = s.bookProposal(p.id, name.trim()); setAccept(false); if (r.error) return toast(r.error, "bad"); toast("Booked — thank you!"); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Accept & confirm</Button></>}>
        <div className="space-y-4">
          <Field label="Your full name" required><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="As on ID" /></Field>
          <Checkbox checked={agree} onChange={setAgree} label={<span className="text-sm">I agree to the terms and the {rupee(adv)} advance</span>} />
          <p className="text-xs text-muted">We record your name, time and device for your booking record.</p>
        </div>
      </Modal>
      <Modal open={changes} onClose={() => setChanges(false)} title="Request changes" width={420}
        footer={<><Button variant="secondary" onClick={() => setChanges(false)}>Cancel</Button><Button disabled={!msg.trim()} onClick={() => { if (remote.state === "ok") proposalChanges(token, msg.trim()).catch(() => {}); else s.requestChanges(token, msg.trim()); setChanges(false); setMsg(""); toast("Sent — the studio will update your proposal"); }}>Send</Button></>}>
        <Field label="What would you like to change?"><Textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="e.g. Add drone for reception, remove post-wedding shoot" /></Field>
      </Modal>
    </div>
  );
}

export default function Page() { return <React.Suspense fallback={null}><PublicProposal /></React.Suspense>; }

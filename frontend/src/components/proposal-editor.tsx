"use client";
import * as React from "react";
import { FileText, User, Mail, Phone, StickyNote, CalendarDays, Clock, MapPin, Users, LayoutGrid, Plus, X, MoreHorizontal, Copy, Trash2, Sparkles, RotateCcw, Gift, AlertTriangle } from "lucide-react";
import { useStore } from "@/lib/store";
import { canSeeCosts } from "@/lib/session";
import { price, lineTotal } from "@/lib/pricing";
import { cn, dLong, rupee, uid } from "@/lib/format";
import * as seed from "@/lib/seed";
import type { CrewLine, Proposal, ProposalEvent, RateType } from "@/lib/types";
import { Button, Card, CardHeader, Confirm, DynIcon, Field, Input, Menu, MenuItem, MenuLabel, Select, Stepper, Textarea } from "./ui";
import { useDateConflict } from "./lead-modal";

export const blankEvent = (n: number): ProposalEvent => ({ id: uid("pe"), name: "", date: "", venue: "", crew: [] });

/* ---------- Pricing panel (right column) ---------- */
export function PricingPanel({ p, onChange, primaryLabel, onPrimary, primaryDisabled, extra }: { p: Proposal; onChange: (patch: Partial<Proposal>) => void; primaryLabel: string; onPrimary: () => void; primaryDisabled?: boolean; extra?: React.ReactNode }) {
  const showCost = useStore((s) => canSeeCosts(s.session.role));
  const pr = price(p);
  const [typed, setTyped] = React.useState<string>("");
  React.useEffect(() => { setTyped(String(pr.clientTotal)); }, [pr.clientTotal]);
  return (
    <div className="space-y-3 lg:sticky lg:top-6">
      <div className="rounded-card bg-gradient-to-br from-[#1C0D06] to-[#140905] p-5 text-white shadow-pop">
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">Proposal total</div>
        <div className="mt-1 font-mono text-[34px] font-semibold tabular">{rupee(pr.clientTotal)}</div>
        <div className="text-[13px] text-white/60">{p.deliverables.some((d) => d.enabled) ? `+ GST ${p.gstPct}% = ${rupee(pr.grandTotal)}` : "Deliverables TBD"}</div>
        {pr.manual && (
          <button onClick={() => onChange({ totalOverride: null })} className="mt-2 inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium hover:bg-white/20">
            Manual total <RotateCcw size={11} /> reset
          </button>
        )}
      </div>

      <div className="flex items-center gap-3 rounded-card bg-accent-soft p-3.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-card text-accent"><Gift size={16} /></span>
        <div className="flex-1">
          <div className="text-[13px] font-semibold text-accent">Client discount</div>
          <div className="flex items-center gap-1 text-xs text-accent/80">₹
            <input type="number" min={0} value={pr.manual ? pr.discount : p.discount} disabled={pr.manual} onChange={(e) => onChange({ discount: Math.max(0, Number(e.target.value)) })}
              className="h-7 w-24 rounded-md bg-card px-2 font-mono text-[13px] text-ink outline-none disabled:opacity-60" aria-label="Discount" />
          </div>
        </div>
        <span className="font-mono text-sm font-semibold text-accent">-{rupee(pr.discount)}</span>
      </div>
      {pr.discount > 0 && <Input value={p.discountReason ?? ""} onChange={(e) => onChange({ discountReason: e.target.value })} placeholder="Discount reason (e.g. 5 deliverables package, festival offer)" />}

      <Card className="p-4">
        {showCost && <div className="flex justify-between py-1 text-sm"><span className="flex items-center gap-2 text-muted"><Users size={15} />Crew cost</span><span className="font-mono tabular">{rupee(pr.crewCost)}</span></div>}
        {pr.discount > 0 && <div className="flex justify-between py-1 text-sm"><span className="text-muted">Discount</span><span className="font-mono text-accent tabular">-{rupee(pr.discount)}</span></div>}
        <div className="mt-2 border-t border-line pt-3">
          <Field label="Client total" helper="Type an exact total — markup or discount adjusts to match">
            <Input value={typed} inputMode="numeric" icon={<span className="text-sm">₹</span>}
              onChange={(e) => setTyped(e.target.value.replace(/[^\d]/g, ""))}
              onBlur={() => { const n = Number(typed); if (typed !== "" && n !== pr.clientTotal) onChange({ totalOverride: n }); }}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} className="font-mono" />
          </Field>
          {showCost && pr.loss > 0 && <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-bad"><AlertTriangle size={13} />Below crew cost — loss of {rupee(pr.loss)}</p>}
        </div>
      </Card>

      <Button block size="lg" icon={<Sparkles size={17} />} onClick={onPrimary} disabled={primaryDisabled}>{primaryLabel}</Button>
      {extra}

      <Card className="p-4">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Summary</div>
        {[["Events", p.events.length], ["Total crew", pr.totalCrew], ...(showCost ? [["Internal cost", rupee(pr.crewCost)]] : [])].map(([k, v]) => (
          <div key={String(k)} className="flex justify-between py-1 text-sm"><span className="text-muted">{k}</span><span className="font-mono tabular">{v}</span></div>
        ))}
        {showCost && <div className="flex justify-between py-1 text-sm"><span className="text-muted">Margin</span><span className={cn("font-mono font-semibold tabular", pr.marginPct >= 0 ? "text-ok" : "text-bad")}>{pr.marginPct.toFixed(1)}%</span></div>}
      </Card>
    </div>
  );
}

/* ---------- Client details card ---------- */
export function ClientCard({ p, onChange, nameError }: { p: Proposal; onChange: (patch: Partial<Proposal>) => void; nameError?: string | null }) {
  const leads = useStore((s) => s.leads);
  return (
    <Card id="client-card">
      <CardHeader icon={<FileText size={18} />} title="Client details" subtitle="Contact information for the proposal" />
      <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
        <Field label="Client Name" required error={nameError} className="sm:col-span-2" helper={!p.leadId ? "Type a new name, or pick an existing lead" : undefined}>
          <Input icon={<User size={16} />} list="lead-names" value={p.clientName} placeholder="e.g. Arjun & Priya Sharma"
            onChange={(e) => {
              const l = leads.find((x) => x.name === e.target.value);
              onChange(l ? { clientName: l.name, leadId: l.id, clientPhone: l.phone, clientEmail: l.email } : { clientName: e.target.value });
            }} />
          <datalist id="lead-names">{leads.filter((l) => !["booked", "lost"].includes(l.status)).map((l) => <option key={l.id} value={l.name} />)}</datalist>
        </Field>
        <Field label="Email" helper="Optional — on proposal PDF"><Input icon={<Mail size={16} />} type="email" value={p.clientEmail ?? ""} onChange={(e) => onChange({ clientEmail: e.target.value })} placeholder="name@example.com" /></Field>
        <Field label="Phone"><Input icon={<Phone size={16} />} value={p.clientPhone ?? ""} onChange={(e) => onChange({ clientPhone: e.target.value })} placeholder="+91 98765 43210" /></Field>
        <Field label={<span className="inline-flex items-center gap-1.5"><StickyNote size={14} />Internal Notes</span>} helper="Private — not shown to client" className="sm:col-span-2">
          <Textarea value={p.notes ?? ""} onChange={(e) => onChange({ notes: e.target.value })} placeholder="Special requirements, budget notes, referral source…" />
        </Field>
      </div>
    </Card>
  );
}

/* ---------- Events & crew card ---------- */
export function EventsCard({ p, onChange, eventsError }: { p: Proposal; onChange: (patch: Partial<Proposal>) => void; eventsError?: string | null }) {
  const roles = useStore((s) => s.crewRoles);
  const presets = useStore((s) => s.presets);
  const eventTypes = useStore((s) => s.eventTypes);
  const allTemplates = useStore((s) => s.templates);
  const templates = allTemplates.filter((t) => t.kind === "proposal");
  const conflict = useDateConflict();
  const [delEv, setDelEv] = React.useState<string | null>(null);
  const [tpl, setTpl] = React.useState(false);

  const setEvents = (events: ProposalEvent[]) => onChange({ events });
  const patchEv = (id: string, patch: Partial<ProposalEvent>) => setEvents(p.events.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  const patchLine = (evId: string, lineId: string, patch: Partial<CrewLine>) =>
    setEvents(p.events.map((e) => (e.id === evId ? { ...e, crew: e.crew.map((l) => (l.id === lineId ? { ...l, ...patch } : l)) } : e)));
  const addRole = (evId: string, roleId: string, qty = 1, rateType: RateType = "full") => {
    const r = roles.find((x) => x.id === roleId)!;
    setEvents(p.events.map((e) => (e.id === evId ? { ...e, crew: [...e.crew, { id: uid("c"), roleId, qty, rateType, rate: rateType === "full" ? r.full : r.single }] } : e)));
  };
  const applyPreset = (evId: string, presetId: string) => {
    const ps = presets.find((x) => x.id === presetId)!;
    setEvents(p.events.map((e) => (e.id === evId ? { ...e, crew: [...e.crew, ...ps.roles.map((pr) => { const r = roles.find((x) => x.id === pr.roleId)!; return { id: uid("c"), roleId: pr.roleId, qty: pr.qty, rateType: pr.rateType, rate: pr.rateType === "full" ? r.full : r.single }; })] } : e)));
  };
  const applyEventProduction = (evId: string, eventTypeId: string) => {
    const et = eventTypes.find((x) => x.id === eventTypeId);
    if (!et) return;
    const prod = (et.production && et.production.length > 0 ? et.production : seed.productionTemplateRoles).filter((r) => r.enabled !== false);
    setEvents(p.events.map((e) => (e.id === evId ? {
      ...e,
      crew: prod.map((pr) => {
        const r = roles.find((x) => x.id === pr.roleId);
        const singleRate = r?.single ?? 5000;
        const fullRate = r?.full ?? 10000;
        return {
          id: uid("c"),
          roleId: pr.roleId,
          qty: pr.qty,
          rateType: pr.rateType,
          rate: pr.rateType === "full" ? fullRate : singleRate,
        };
      })
    } : e)));
  };
  const applyTemplate = () => {
    const gold = presets.find((x) => x.id === "ps_gold") ?? presets[0];
    const mk = (name: string): ProposalEvent => ({ id: uid("pe"), name, date: "", venue: "", crew: gold.roles.map((pr) => { const r = roles.find((x) => x.id === pr.roleId)!; return { id: uid("c"), roleId: pr.roleId, qty: pr.qty, rateType: pr.rateType, rate: pr.rateType === "full" ? r.full : r.single }; }) });
    onChange({ events: [mk("Nalangu"), mk("Muhurtham"), mk("Grand Reception")] });
  };

  return (
    <Card id="events-card">
      <CardHeader icon={<CalendarDays size={18} />} iconTone="accent" title="Events & crew" subtitle="Add shoot days and assign your team" />
      {eventsError && <p className="mx-5 mb-2 text-xs text-bad">{eventsError}</p>}
      <div className="space-y-3 px-5 pb-5">
        {p.events.map((e, i) => {
          const c = conflict(e.date);
          return (
            <div key={e.id} className="rounded-[14px] bg-page p-4">
              <div className="mb-3 flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-[13px] font-bold text-white">{i + 1}</span>
                <div className="flex-1"><div className="text-sm font-semibold">{e.name || `Event ${i + 1}`}</div><div className="text-xs text-muted">{dLong(e.date || undefined)}</div></div>
                <Menu trigger={(t) => <button onClick={t} aria-label="Event menu" className="rounded-full p-1.5 text-muted hover:bg-card"><MoreHorizontal size={17} /></button>}>
                  {(close) => <>
                    <MenuItem icon={<Copy size={15} />} onClick={() => { close(); const copy = { ...structuredClone(e), id: uid("pe"), crew: e.crew.map((l) => ({ ...l, id: uid("c") })) }; const ev = [...p.events]; ev.splice(i + 1, 0, copy); setEvents(ev); }}>Duplicate event</MenuItem>
                    <MenuItem danger icon={<Trash2 size={15} />} onClick={() => { close(); if (e.crew.length) setDelEv(e.id); else setEvents(p.events.filter((x) => x.id !== e.id)); }}>Delete event</MenuItem>
                  </>}
                </Menu>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-[1.2fr_1fr]">
                <Input value={e.name} onChange={(x) => patchEv(e.id, { name: x.target.value })} placeholder="e.g. Haldi" className="bg-card" aria-label="Event name" />
                <Input type="date" value={e.date ?? ""} onChange={(x) => patchEv(e.id, { date: x.target.value })} className="bg-card" aria-label="Event date" />
              </div>
              <div className="mt-2.5 grid gap-2.5 grid-cols-2">
                <div className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2">
                  <Clock size={15} className="text-muted shrink-0" />
                  <span className="text-xs text-muted font-medium shrink-0">Start time</span>
                  <input
                    type="time"
                    value={e.startTime ?? ""}
                    onChange={(x) => patchEv(e.id, { startTime: x.target.value })}
                    className="w-full bg-transparent text-sm font-medium outline-none cursor-pointer"
                    aria-label="Start time"
                  />
                </div>
                <div className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-2">
                  <Clock size={15} className="text-muted shrink-0" />
                  <span className="text-xs text-muted font-medium shrink-0">End time</span>
                  <input
                    type="time"
                    value={e.endTime ?? ""}
                    onChange={(x) => patchEv(e.id, { endTime: x.target.value })}
                    className="w-full bg-transparent text-sm font-medium outline-none cursor-pointer"
                    aria-label="End time"
                  />
                </div>
              </div>
              <div className="mt-2.5"><Input icon={<MapPin size={15} />} value={e.venue ?? ""} onChange={(x) => patchEv(e.id, { venue: x.target.value })} placeholder="e.g. Kongu Kalyana Mandapam, Erode" className="bg-card" aria-label="Venue" /></div>
              {c && <p className="mt-1.5 text-xs text-warn">⚠ {c}</p>}

              <div className="mt-4 flex items-center justify-between">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-muted">Crew</span>
                <div className="flex gap-3 text-[13px]">
                  <Menu width={260} trigger={(t) => <button onClick={t} className="inline-flex items-center gap-1 text-brand"><LayoutGrid size={14} />Production template</button>}>
                    {(close) => <>
                      <MenuLabel>Production templates</MenuLabel>
                      {eventTypes.map((et) => (
                        <MenuItem key={et.id} onClick={() => { close(); applyEventProduction(e.id, et.id); }}>
                          <span className="flex items-center gap-1.5"><DynIcon name={et.icon} size={15} />{et.name}</span>
                        </MenuItem>
                      ))}
                    </>}
                  </Menu>
                  <Menu width={240} trigger={(t) => <button onClick={t} className="inline-flex items-center gap-1 text-brand"><Users size={14} />Preset</button>}>
                    {(close) => <><MenuLabel>Apply preset</MenuLabel>{presets.map((ps) => <MenuItem key={ps.id} onClick={() => { close(); applyPreset(e.id, ps.id); }}>{ps.name}</MenuItem>)}</>}
                  </Menu>
                </div>
              </div>
              {e.crew.length === 0 ? (
                <p className="mt-2 rounded-xl border border-dashed border-line bg-card/60 px-3 py-3 text-center text-xs text-muted">No crew added yet — Use &apos;Add role&apos; or apply a preset</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {e.crew.map((l) => {
                    const r = roles.find((x) => x.id === l.roleId);
                    return (
                      <div key={l.id} className="flex items-center justify-between gap-3 rounded-xl bg-card px-4 py-2.5">
                        <span className="text-sm font-medium text-gray-900">{r?.name}</span>
                        <div className="flex items-center gap-3">
                          <Stepper value={l.qty} onChange={(v) => patchLine(e.id, l.id, { qty: v })} />
                          <button
                            onClick={() => patchEv(e.id, { crew: e.crew.filter((x) => x.id !== l.id) })}
                            aria-label="Remove role"
                            className="rounded-full p-1 text-muted hover:text-bad transition-colors"
                          >
                            <X size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <Menu align="left" width={280} trigger={(t) => <button onClick={t} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line py-2 text-[13px] font-medium text-muted hover:border-brand hover:text-brand"><Plus size={14} />Add role</button>}>
                {(close) => <><MenuLabel>Crew roles</MenuLabel>{roles.map((r) => (
                  <button key={r.id} onClick={() => { close(); addRole(e.id, r.id); }} className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[13.5px] hover:bg-field">
                    <span>{r.name}</span>
                  </button>
                ))}</>}
              </Menu>
            </div>
          );
        })}
        <button onClick={() => setEvents([...p.events, blankEvent(p.events.length)])} className="flex w-full items-center justify-center gap-1.5 rounded-[14px] border-2 border-dashed border-line py-3 text-sm font-medium text-muted hover:border-brand hover:text-brand">
          <Plus size={16} />Add another event
        </button>
      </div>
      <Confirm open={!!delEv} onClose={() => setDelEv(null)} danger title="Delete event?" text="This event has crew added. Remove it and its crew?" confirmLabel="Delete" onConfirm={() => setEvents(p.events.filter((x) => x.id !== delEv))} />
      <Confirm open={tpl} onClose={() => setTpl(false)} title={`Apply template "${templates[0]?.name ?? "Wedding Gold"}"?`} text="This replaces all events and crew in this proposal." confirmLabel="Replace" onConfirm={applyTemplate} />
    </Card>
  );
}

/** Unsaved-changes guard (PROP-03) */
export function useUnsavedGuard(dirty: boolean) {
  React.useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
}

export function validateProposal(p: Proposal) {
  const nameError = p.clientName.trim() ? null : "Client name is required";
  const noCrew = p.events.every((e) => e.crew.length === 0) && !(p.totalOverride && p.totalOverride > 0);
  const eventsError = !p.events.some((e) => e.date) ? "Add at least one event with a date" : noCrew ? "Add crew, or type a client total for a proposal without crew" : null;
  return { nameError, eventsError, ok: !nameError && !eventsError };
}



"use client";
// Leads & Sales / Project Management → New quotation (4 steps): Lead → Event Days & Coverage → Deliverables & Extras → Pricing & Terms.
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Trash2, Check, ArrowRight, Save, ChevronDown, ChevronUp, FileText } from "lucide-react";
import { useStore, isMemberQualifiedForRole, memberBusy, DEFAULT_MILESTONES, MILESTONE_UNLOCKS } from "@/lib/store";
import { useCatalog, lineCost, discountPctFor, type CatChoice, type CatItem } from "@/lib/catalog";
import { Stepper, DeliverableCatalog } from "@/components/deliverable-catalog";
import { TODAY, addDays, cn, dShort, rupee, uid, nowIso } from "@/lib/format";
import type { Project, ProjectEvent, CrewSlot, CoverageLine, EventFn, DeliverableKind, ScheduleRow, Proposal, Milestone } from "@/lib/types";
import { Badge, Button, Card, EmptyState, Field, Input, Select, Textarea, toast } from "@/components/ui";
import { downloadQuotationPdf } from "@/lib/quotation-pdf";
import {
  CloudboardProjectHeader,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/project-management-nav";

const STEPS = [
  { id: 1, label: "Lead" },
  { id: 2, label: "Event Days & Coverage" },
  { id: 3, label: "Deliverables & Extras" },
  { id: 4, label: "Pricing & Terms" },
];
type Trigger = NonNullable<Milestone["trigger"]>;
const TRIGGER_LABEL: Record<Trigger, string> = { booking: "At Booking", before_event: "Before Event", after_event: "After Event", delivery: "On Delivery" };
const TRIGGER_UNLOCK: Record<Trigger, string> = { booking: MILESTONE_UNLOCKS[0], before_event: MILESTONE_UNLOCKS[1], after_event: MILESTONE_UNLOCKS[2], delivery: MILESTONE_UNLOCKS[3] };
/** Older milestone lists carry no trigger: the usual order (booking, shoot day, after editing, delivery) is assumed. */
const withTriggers = (list: Milestone[]): Milestone[] => list.map((m, i) => m.trigger ? m : { ...m, trigger: (["booking", "before_event", "after_event", "delivery"] as Trigger[])[Math.min(i, 3)], days: m.days ?? (i === 2 ? 30 : 0) });
const pill = "rounded-full";
const num = (v: string) => (v === "" ? 0 : Math.max(0, Number(v) || 0));
const slug = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

type Extra = { id: string; label: string; amount: number };
type CustomDl = { id: string; name: string; price: number; qty: number };
type TermRow = { id: string; title: string; content: string };

function NewQuotationPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const s = useStore();
  const leadId = searchParams.get("leadId") || searchParams.get("lead");
  const stepParam = searchParams.get("step");
  const proposalId = searchParams.get("proposalId"); // edit mode: open an existing quotation in this same flow
  const returnTo = searchParams.get("returnTo");
  const [currentStep, setCurrentStep] = React.useState(1);
  const editProp = proposalId ? s.proposals.find((x) => x.id === proposalId) : undefined;
  const editProj = editProp?.projectId ? s.projects.find((x) => x.id === editProp.projectId) : undefined;
  const legacy = !!editProp && !editProp.builder?.v2; // quotation made before the 4-step builder: its price and crew lines stay as they were
  const filled = React.useRef(false);
  const crewRoles = s.crewRoles;
  const catalog = useCatalog();
  const gstRate = s.business.gstPct || 18;
  const [teamTypeFilter, setTeamTypeFilter] = React.useState<"all" | "in_house" | "freelancer">("all");
  const [teamOpen, setTeamOpen] = React.useState(false);
  const [termsOpen, setTermsOpen] = React.useState(false);
  const [payOpen, setPayOpen] = React.useState(true);

  // 1. Lead
  const [clientName, setClientName] = React.useState("");
  const [clientPhone, setClientPhone] = React.useState("");
  const [clientEmail, setClientEmail] = React.useState("");
  const [occasion, setOccasion] = React.useState("Wedding");
  const [address, setAddress] = React.useState("");

  // role lookups (a custom role created a moment ago is not in the store snapshot yet)
  const fresh = React.useRef<Record<string, { id: string; name: string; single: number; full: number; payout: number }>>({});
  const roleOf = (id?: string) => (id ? crewRoles.find((r) => r.id === id) ?? fresh.current[id] : undefined);
  const roleByName = (name: string) => crewRoles.find((r) => r.name.toLowerCase() === name.trim().toLowerCase()) ?? Object.values(fresh.current).find((r) => r.name.toLowerCase() === name.trim().toLowerCase());
  const rateFor = (roleId: string | undefined, dayType: "half" | "full") => { const r = roleOf(roleId); return r ? (dayType === "half" ? r.single : r.full) : 0; };

  /** Usual crew for a new day: the event-type template if there is one, otherwise the four main camera roles. */
  const seedCoverage = (name?: string): CoverageLine[] => {
    const et = name ? s.eventTypes.find((x) => name.toLowerCase().includes(x.name.toLowerCase().split(" ")[0])) : undefined;
    const fromTpl = (et?.production ?? []).filter((r) => r.enabled !== false && crewRoles.some((c) => c.id === r.roleId));
    const base: CoverageLine[] = fromTpl.length
      ? fromTpl.map((r) => { const dayType = r.rateType === "single" ? "half" as const : "full" as const; return { id: uid("cv"), roleId: r.roleId, dayType, qty: r.qty || 1, price: rateFor(r.roleId, dayType) }; })
      : ["cr_tp", "cr_tv", "cr_cp", "cr_cv"].filter((id) => crewRoles.some((c) => c.id === id)).map((id) => ({ id: uid("cv"), roleId: id, dayType: "full" as const, qty: 1, price: rateFor(id, "full") }));
    return [...base, { id: uid("cv"), custom: "", dayType: "full", qty: 1, price: 0 }];
  };
  const newDay = (date: string, name = "", venue = ""): ProjectEvent => ({ id: uid("pe"), name: name || "Event day", date, venue, dayType: "full", functions: [{ id: uid("fn"), name, start: "", end: "" }], coverage: undefined, slots: [] });

  // 2. Event days
  const [events, setEvents] = React.useState<ProjectEvent[]>(() => [newDay(addDays(TODAY, 14))]);
  const normalize = (e: ProjectEvent): ProjectEvent => {
    const f = e.functions ?? [];
    const named = f.map((x) => x.name.trim()).filter(Boolean);
    return { ...e, name: named.length ? named.join(" & ") : "Event day", callTime: f[0]?.start || undefined, endTime: f.length ? f[f.length - 1].end || undefined : e.endTime };
  };
  const patchDay = (id: string, fn: (e: ProjectEvent) => ProjectEvent) => setEvents((evs) => evs.map((e) => (e.id === id ? normalize(fn(e)) : e)));

  // first load: give a brand-new quotation its usual coverage lines once the crew roles are available
  React.useEffect(() => {
    if (editProp || !crewRoles.length) return;
    setEvents((evs) => (evs.some((e) => !e.coverage) ? evs.map((e) => (e.coverage ? e : { ...e, coverage: seedCoverage(e.functions?.[0]?.name) })) : evs));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crewRoles.length, editProp?.id]);

  // Pre-populate when opened from a lead
  React.useEffect(() => {
    if (leadId && !editProp) {
      const lead = s.leads.find((l) => l.id === leadId);
      if (lead) {
        setClientName(lead.name);
        if (lead.phone) setClientPhone(lead.phone);
        if (lead.email) setClientEmail(lead.email);
        if (lead.events && lead.events.length > 0) {
          setEvents(lead.events.map((ev, i) => normalize({ ...newDay(ev.date || addDays(TODAY, 14 + i), ev.name || "", ev.venue || ""), id: ev.id || uid("pe"), coverage: seedCoverage(ev.name) })));
        }
      }
    }
    if (stepParam === "requirements") setCurrentStep(2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId, stepParam, s.leads.length]);

  /** Keep the crew slots of a day in step with its coverage lines (people already allocated are kept). */
  const syncSlots = (ev: ProjectEvent): ProjectEvent => {
    const keep = ev.slots.filter((x) => !x.id.startsWith("cv_"));
    const have = ev.slots.filter((x) => x.id.startsWith("cv_"));
    const want = (ev.coverage ?? []).flatMap((c) => (c.roleId ? Array.from({ length: Math.max(0, c.qty) }, (_, k) => ({ key: `cv_${c.id}_${k}`, roleId: c.roleId as string })) : []));
    const slots = want.map((w) => {
      const ex = have.find((x) => x.id === w.key);
      if (ex && ex.roleId === w.roleId) return ex;
      return { id: w.key, roleId: w.roleId, memberId: undefined, status: "empty", payout: roleOf(w.roleId)?.payout ?? 6000, advance: 0, paid: false } as CrewSlot;
    });
    return { ...ev, slots: [...keep, ...slots] };
  };
  const covSig = events.map((e) => `${e.id}:${(e.coverage ?? []).map((c) => `${c.id}-${c.roleId ?? ""}-${c.qty}`).join(",")}`).join("|");
  React.useEffect(() => {
    if (legacy) return; // old quotation: keep its crew slots as they are
    setEvents((evs) => {
      const next = evs.map(syncSlots);
      const same = next.every((n, i) => n.slots.length === evs[i].slots.length && n.slots.every((x, k) => x.id === evs[i].slots[k].id && x.roleId === evs[i].slots[k].roleId));
      return same ? evs : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [covSig, legacy]);

  /** A coverage line typed as free text becomes a real crew role (so it can be allocated and paid). */
  const resolveCustom = (c: CoverageLine): CoverageLine => {
    const name = (c.custom ?? "").trim();
    if (c.roleId || !name) return c;
    let r = roleByName(name);
    if (!r) {
      r = { id: `cr_${slug(name) || uid("c")}`, name, single: Math.round(c.price / (c.dayType === "half" ? 1 : 2)) || 0, full: c.dayType === "full" ? c.price : c.price * 2, payout: Math.round(c.price * 0.6) };
      fresh.current[r.id] = r;
      s.upsert("crewRoles", r);
    }
    return { ...c, roleId: r.id, custom: "" };
  };
  const commitCustoms = (evs: ProjectEvent[]) => evs.map((e) => syncSlots({ ...e, coverage: e.coverage?.map(resolveCustom) }));

  const addDay = (name = "") => {
    const last = events.map((e) => e.date).filter(Boolean).sort().slice(-1)[0];
    const d = { ...newDay(last ? addDays(last, 1) : addDays(TODAY, 15), name), coverage: seedCoverage(name) };
    setEvents((evs) => [...evs, normalize(d)]);
  };
  const removeDay = (id: string) => { if (events.length <= 1) return toast("A quotation needs at least one event day", "bad"); setEvents((evs) => evs.filter((e) => e.id !== id)); };
  const setFn = (dayId: string, fnId: string, patch: Partial<EventFn>) => patchDay(dayId, (e) => ({ ...e, functions: (e.functions ?? []).map((f) => (f.id === fnId ? { ...f, ...patch } : f)) }));
  const addFn = (dayId: string) => patchDay(dayId, (e) => ({ ...e, functions: [...(e.functions ?? []), { id: uid("fn"), name: "", start: "", end: "" }] }));
  const delFn = (dayId: string, fnId: string) => patchDay(dayId, (e) => ((e.functions ?? []).length <= 1 ? e : { ...e, functions: (e.functions ?? []).filter((f) => f.id !== fnId) }));
  const setCov = (dayId: string, covId: string, patch: Partial<CoverageLine>) => patchDay(dayId, (e) => ({ ...e, coverage: (e.coverage ?? []).map((c) => (c.id === covId ? { ...c, ...patch } : c)) }));
  const addCov = (dayId: string) => patchDay(dayId, (e) => ({ ...e, coverage: [...(e.coverage ?? []), { id: uid("cv"), custom: "", dayType: "full", qty: 1, price: 0 }] }));
  const delCov = (dayId: string, covId: string) => patchDay(dayId, (e) => ({ ...e, coverage: (e.coverage ?? []).filter((c) => c.id !== covId) }));
  /** Typing a name: an exact crew-role name picks that role (and its rate), anything else stays a free-text item. */
  const typeRole = (dayId: string, c: CoverageLine, text: string) => {
    const r = roleByName(text);
    if (r) setCov(dayId, c.id, { roleId: r.id, custom: "", price: !c.price || c.price === rateFor(c.roleId, c.dayType) ? rateFor(r.id, c.dayType) : c.price });
    else setCov(dayId, c.id, { roleId: undefined, custom: text });
  };
  const changeDayType = (dayId: string, c: CoverageLine, dayType: "half" | "full") => setCov(dayId, c.id, { dayType, price: !c.price || c.price === rateFor(c.roleId, c.dayType) ? rateFor(c.roleId, dayType) : c.price });
  const setSde = (dayId: string, on: boolean) => patchDay(dayId, (e) => {
    const keep = e.slots.filter((x) => !x.id.startsWith(`sde_${e.id}_`));
    if (!on) return { ...e, sde: false, slots: keep };
    const add = [["Spot Video Editor", "spot", "cr_sve"], ["Live Editor", "live", "cr_live"]].map(([nm, k, fb]) => { const r = roleByName(nm) ?? roleOf(fb); return { id: `sde_${e.id}_${k}`, roleId: r?.id ?? fb, memberId: undefined, status: "empty", payout: r?.payout ?? 6000, advance: 0, paid: false } as CrewSlot; });
    return { ...e, sde: true, slots: [...keep, ...add] };
  });

  // 3. Deliverables (catalogue) + custom + extra charges
  const [picked, setPicked] = React.useState<Record<string, CatChoice>>({});
  const [separateCrew] = React.useState<Record<string, boolean>>({});
  const [priceOv, setPriceOv] = React.useState<Record<string, number>>({});
  const [customDl, setCustomDl] = React.useState<CustomDl[]>([]);
  const [extras, setExtras] = React.useState<Extra[]>([]);
  const shown = catalog.filter((i) => !i.teamRole); // crew services are priced in Event Days & Coverage
  const chosen = shown.filter((i) => picked[i.id]);
  const choiceOf = (i: CatItem): CatChoice => picked[i.id] ?? { itemId: i.id, qty: i.qty ?? 1, sheets: i.sheets, people: i.teamCount ?? 1 };
  const togglePick = (i: CatItem) => setPicked((p) => { const n = { ...p }; if (n[i.id]) delete n[i.id]; else n[i.id] = { itemId: i.id, qty: i.qty ?? 1, sheets: i.sheets, people: i.teamCount ?? 1, padId: i.pads?.[0]?.id, box: false }; return n; });
  const setChoice = (i: CatItem, patch: Partial<CatChoice>) => { setPicked((p) => ({ ...p, [i.id]: { ...choiceOf(i), ...patch } })); setPriceOv((o) => { const n = { ...o }; delete n[i.id]; return n; }); };
  const lastShoot = events.map((e) => e.date).filter(Boolean).sort().slice(-1)[0] ?? TODAY;
  const lineAmt = (i: CatItem) => priceOv[i.id] ?? lineCost(i, choiceOf(i));
  const dlSum = chosen.reduce((a, i) => a + lineAmt(i), 0);
  const dlPct = discountPctFor(chosen.length);

  // 4. Pricing & terms
  const [bufferOn, setBufferOn] = React.useState(false);
  const [bufferPct, setBufferPct] = React.useState(s.business.markupPct || 10);
  const [discountOn, setDiscountOn] = React.useState(false);
  const [discountAmt, setDiscountAmt] = React.useState(0);
  const [discountReason, setDiscountReason] = React.useState("");
  const [gstMode, setGstMode] = React.useState<"none" | "excl" | "incl">(s.business.gstPct > 0 ? "excl" : "none");
  const [advanceAmt, setAdvanceAmt] = React.useState(0);
  const [priceTouched, setPriceTouched] = React.useState(false);
  const [advTouched, setAdvTouched] = React.useState(false);
  const [legacyBase, setLegacyBase] = React.useState<number | null>(null);
  const [ms, setMs] = React.useState<Milestone[]>(() => withTriggers(s.business.milestones?.length ? s.business.milestones.map((m) => ({ ...m })) : DEFAULT_MILESTONES.map((m) => ({ ...m }))));
  const [termsList, setTermsList] = React.useState<TermRow[]>([]);
  const termsEdited = React.useRef(false);
  React.useEffect(() => { if (termsEdited.current) return; try { const raw = localStorage.getItem("ccm_studio_terms_v2"); if (raw) { const a = JSON.parse(raw); if (Array.isArray(a)) setTermsList(a.map((t: TermRow) => ({ id: t.id, title: t.title, content: t.content }))); } } catch {} }, []);

  const covSum = events.reduce((a, e) => a + (e.coverage ?? []).reduce((b, c) => b + (Number(c.price) || 0) * (c.qty || 0), 0), 0);
  const customSum = customDl.reduce((a, d) => a + d.price * d.qty, 0);
  const extrasSum = extras.reduce((a, x) => a + x.amount, 0);
  const calc = legacyBase ?? covSum + dlSum + customSum + extrasSum;
  const bufferAmt = bufferOn ? Math.round((calc * bufferPct) / 100) : 0;
  const basePrice = calc + bufferAmt; // quoted price before discount (the project's budget)
  const discount = discountOn ? Math.min(Math.max(0, discountAmt), basePrice) : 0;
  const subtotal = basePrice - discount;
  const gstAmt = gstMode === "excl" ? Math.round((subtotal * gstRate) / 100) : 0;
  const gstIncl = gstMode === "incl" ? Math.round(subtotal - subtotal / (1 + gstRate / 100)) : 0;
  const netPrice = subtotal + gstAmt; // what the client pays
  const balanceDue = Math.max(0, netPrice - advanceAmt);

  // package discount follows how many deliverables are chosen, until the user edits the discount themselves
  React.useEffect(() => {
    if (priceTouched || legacy) return;
    const d = Math.round((dlSum * dlPct) / 100);
    setDiscountAmt(d);
    setDiscountOn(d > 0);
    setDiscountReason(chosen.length && d > 0 ? `${chosen.length} deliverable${chosen.length > 1 ? "s" : ""} · ${dlPct}% package discount` : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dlSum, dlPct, priceTouched]);
  React.useEffect(() => { if (!advTouched) setAdvanceAmt(Math.round(netPrice * ((ms[0]?.pct ?? 0) / 100))); }, [netPrice, advTouched, ms]);

  // Edit mode: fill every step from the saved quotation (and its project) once.
  React.useEffect(() => {
    if (!editProp || filled.current) return;
    filled.current = true;
    const b = editProp.builder;
    setClientName(editProp.clientName);
    setClientPhone(editProp.clientPhone ?? "");
    setClientEmail(editProp.clientEmail ?? "");
    setOccasion(b?.occasion ?? "Wedding");
    setAddress(b?.address ?? "");
    if (b?.picked) setPicked(b.picked as Record<string, CatChoice>);
    setAdvanceAmt(editProj?.advance?.amount ?? b?.advanceAmt ?? 0);
    if (b?.ms?.length) setMs(withTriggers(b.ms));
    if (b?.v2) {
      const v = b.v2;
      setEvents(v.events.map((e) => ({ ...e, slots: editProj?.events.find((x) => x.id === e.id)?.slots ?? e.slots })));
      setExtras(v.extras); setCustomDl(v.customDl); setPriceOv(v.priceOv);
      setGstMode(v.gstMode); setBufferOn(v.bufferOn); setBufferPct(v.bufferPct);
      setDiscountOn(v.discountOn); setDiscountAmt(v.discountAmt);
      if (v.terms) { termsEdited.current = true; setTermsList(v.terms); }
    } else {
      setEvents(
        (editProj?.events?.length
          ? editProj.events
          : editProp.events.map(
              (e): ProjectEvent => ({
                id: e.id,
                name: e.name,
                date: e.date ?? "",
                callTime: e.startTime,
                endTime: e.endTime,
                venue: e.venue ?? "",
                slots: [],
              })
            )
        ).map((e) => {
          const propEv = editProp.events.find((pe) => pe.id === e.id);
          const derivedCov: CoverageLine[] =
            e.coverage && e.coverage.length > 0
              ? e.coverage
              : propEv?.crew?.length
              ? propEv.crew.map((cl) => ({
                  id: cl.id || uid("cv"),
                  roleId: cl.roleId,
                  dayType: cl.rateType === "single" ? ("half" as const) : ("full" as const),
                  qty: cl.qty || 1,
                  price: cl.rate || rateFor(cl.roleId, cl.rateType === "single" ? "half" : "full"),
                }))
              : seedCoverage(e.name);
          return normalize({
            ...e,
            functions: e.functions?.length
              ? e.functions
              : [{ id: uid("fn"), name: e.name, start: e.callTime ?? "", end: e.endTime ?? "" }],
            coverage: derivedCov,
          });
        })
      );
      setLegacyBase(b?.basePrice ?? editProj?.budget ?? (editProp.totalOverride ?? 0) + editProp.discount);
      setDiscountOn(editProp.discount > 0); setDiscountAmt(editProp.discount);
      setGstMode("none");
    }
    setDiscountReason(editProp.discountReason ?? "");
    setPriceTouched(true);
    setAdvTouched(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editProp?.id, editProj?.id]);

  /** Payment schedule (Ch 4.3): every split has a trigger (at booking, before / after the event, on delivery). The last split takes whatever is left. */
  const dueFor = (m: Milestone, evs: ProjectEvent[]): string => {
    const dates = evs.map((e) => e.date).filter(Boolean).sort();
    const first = dates[0] ?? TODAY;
    const last = dates[dates.length - 1] ?? TODAY;
    const n = Math.max(0, m.days ?? 0);
    return m.trigger === "booking" ? TODAY : m.trigger === "before_event" ? addDays(first, -n) : m.trigger === "after_event" ? addDays(last, n) : addDays(last, n || 40);
  };
  const buildSchedule = (evs: ProjectEvent[]): ScheduleRow[] => {
    const amts = ms.map((m, i) => (i === 0 && m.trigger === "booking" ? advanceAmt : Math.round((netPrice * m.pct) / 100)));
    if (amts.length) amts[amts.length - 1] = Math.max(0, netPrice - amts.slice(0, -1).reduce((a, b) => a + b, 0));
    return ms.map((m, i) => ({ id: uid("sc"), label: m.label, amount: amts[i], due: dueFor(m, evs), status: i === 0 && m.trigger === "booking" ? "paid" : "due", pct: m.pct, unlocks: TRIGGER_UNLOCK[m.trigger ?? "after_event"], trigger: m.trigger, days: m.days } as ScheduleRow));
  };

  const buildDeliverables = (evs: ProjectEvent[]): Project["deliverables"] => [
    ...evs.filter((e) => e.sde).map((e) => ({ id: uid("del"), name: `SDE video · ${e.name}`, kind: "video" as DeliverableKind, units: 1, unitLabel: "Video", mode: "Google Drive", due: e.date })),
    ...chosen.map((i) => {
      const c = choiceOf(i);
      const nm = i.name.toLowerCase();
      const kind: DeliverableKind = i.kind === "album" ? "album" : nm.includes("frame") ? "frame" : nm.includes("retouch") ? "retouch" : nm.includes("teaser") || nm.includes("reel") ? "highlight" : i.group === "Video" ? "video" : "photo";
      const padName = i.pads?.find((p) => p.id === c.padId)?.name;
      return {
        id: uid("del"),
        name: i.kind === "album" ? `${i.name} · ${(c.copies ?? 1) > 1 ? `${c.copies} albums × ` : ""}${c.sheets ?? i.sheets} sheets${padName ? ` · ${padName} pad` : ""}${c.box ? " · box" : ""}` : i.kind === "count" ? `${i.name}${c.size ? ` ${c.size}` : i.sizes?.length ? ` ${i.sizes[0]}` : ""} × ${c.qty}` : i.fixedQty ? `${i.name} · ${i.fixedQty}` : i.name,
        mode: c.mode ?? i.modes?.[0],
        due: c.due ?? addDays(lastShoot, i.dueDays ?? 30),
        kind,
        units: i.kind === "album" ? c.sheets ?? i.sheets ?? 1 : i.kind === "count" ? c.qty : 1,
        unitLabel: i.kind === "album" ? "Sheet" : i.kind === "count" ? i.unit.replace("per ", "").replace(/^./, (x) => x.toUpperCase()) : "Package",
      };
    }),
    ...customDl.filter((d) => d.name.trim()).map((d) => ({ id: uid("del"), name: d.qty > 1 ? `${d.name.trim()} × ${d.qty}` : d.name.trim(), kind: "photo" as DeliverableKind, units: d.qty, unitLabel: "Item", mode: "Google Drive", due: addDays(lastShoot, 30) })),
  ];

  /** Booking changes on the project: the discount is negative, GST (if added on top) positive, so budget + changes = what the client pays. */
  const buildChanges = (firstId?: string) => [
    ...(discount > 0 ? [{ id: firstId ?? uid("ch"), desc: discountReason || "Package discount", delta: -discount, date: TODAY }] : []),
    ...(gstAmt > 0 ? [{ id: uid("ch"), desc: `GST ${gstRate}%`, delta: gstAmt, date: TODAY }] : []),
  ];

  const proposalEvents = (evs: ProjectEvent[]): Proposal["events"] => evs.map((e) => {
    const old = editProp?.events.find((x) => x.id === e.id);
    const crew = legacy ? old?.crew ?? [] : (e.coverage ?? []).filter((c) => c.roleId && c.qty > 0).map((c) => ({ id: uid("cl"), roleId: c.roleId as string, qty: c.qty, rateType: (c.dayType === "half" ? "single" : "full") as "single" | "full", rate: Number(c.price) || 0 }));
    return { id: e.id, name: e.name, date: e.date, venue: e.venue, startTime: e.callTime, endTime: e.endTime, crew };
  });
  const termsText = termsList.length ? termsList.filter((t) => t.title.trim() || t.content.trim()).map((t) => `${t.title}\n${t.content}`).join("\n\n") : "Advance to block the date. Balance as agreed. Final files after full payment.";
  const snapshot = (evs: ProjectEvent[]) => ({
    picked: picked as Record<string, unknown>, separateCrew, basePrice, advanceAmt, ms, occasion, address,
    v2: { events: evs, extras, customDl, priceOv, gstMode, bufferOn, bufferPct, discountOn, discountAmt, terms: termsList },
  });

  const checkReady = (): boolean => {
    if (!clientName.trim()) { toast("Please enter the client name", "bad"); setCurrentStep(1); return false; }
    const badDay = events.findIndex((e) => !(e.functions ?? []).some((f) => f.name.trim()) || !e.date);
    if (badDay >= 0) { toast(`Day ${badDay + 1}: enter the date and at least one function name`, "bad"); setCurrentStep(2); return false; }
    const pct = ms.reduce((a, m) => a + m.pct, 0);
    if (!ms.length || pct !== 100) { toast(`Payment splits must add up to 100% (now ${pct}%)`, "bad"); setCurrentStep(4); return false; }
    return true;
  };

  const nextBookingNumber = () => {
    const maxBkg = s.projects.reduce((max, pr) => {
      const match = pr.number.match(/BKG-\d{4}-(\d+)/i);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    return `BKG-2026-${String(maxBkg + 1).padStart(4, "0")}`;
  };

  const nextQuotationNumber = () => {
    const yr = new Date().getFullYear();
    const maxQ = s.proposals.reduce((max, pr) => {
      const match = pr.number.match(/Q-\d{4}-(\d+)/i);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    return `Q-${yr}-${String(maxQ + 1).padStart(3, "0")}`;
  };

  /** Edit mode: save the changes onto the SAME quotation (new version) and its project. Nothing new is created. */
  const saveQuotationEdit = (mode: "finish" | "continue" = "finish") => {
    if (!editProp || !checkReady()) return;
    const evs = legacy ? events : commitCustoms(events);
    const picksChanged = !legacy && !!editProp.builder && JSON.stringify(editProp.builder.picked) !== JSON.stringify(picked);
    let targetProjId = editProj?.id;
    let note = "";
    if (editProj) {
      const old = editProj.schedule ?? [];
      const sched = buildSchedule(evs).map((r, i) => { const o = old.find((x) => x.label === r.label) ?? old[i]; return { ...r, id: o?.id ?? r.id, status: o?.status ?? r.status }; });
      const progressed = editProj.stage !== "booked";
      const patch: Partial<Project> = {
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim() || editProj.clientPhone,
        clientEmail: clientEmail.trim() || undefined,
        events: evs,
        budget: basePrice,
        advance: { status: "pending" as const, ...editProj.advance, amount: advanceAmt },
        schedule: sched,
        changes: buildChanges(editProj.changes?.[0]?.id),
      };
      if (picksChanged && !progressed) patch.deliverables = buildDeliverables(evs);
      else if (picksChanged) note = " Project deliverables were not changed because the project has already moved on.";
      s.patch("projects", editProj.id, patch);
    } else if (mode === "continue") {
      const newProjId = uid("p");
      targetProjId = newProjId;
      const newProject: Project = {
        id: newProjId,
        number: nextBookingNumber(),
        proposalId: editProp.id,
        leadId: editProp.leadId || leadId || undefined,
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim() || editProp.clientPhone || "+919876543210",
        clientEmail: clientEmail.trim() || undefined,
        occasion,
        address: address.trim() || undefined,
        stage: "booked",
        state: "active",
        finalDue: "after_editing",
        budget: basePrice,
        events: evs,
        advance: { amount: advanceAmt, status: "pending" },
        schedule: buildSchedule(evs),
        steps: [
          { id: uid("st"), label: "Project Created", date: TODAY, done: true },
          ...evs.map((e) => ({ id: uid("st"), label: e.name, date: e.date, done: false })),
          { id: uid("st"), label: "Final Delivery", done: false },
        ],
        equipment: [],
        contract: { status: "not_started", link: "" },
        changes: buildChanges(),
        deliverables: buildDeliverables(evs),
        expectedDelivery: addDays(TODAY, 45),
        physical: [],
      };
      useStore.setState((prev) => ({ projects: [newProject, ...prev.projects] }));
    }
    s.patch("proposals", editProp.id, {
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim() || editProp.clientPhone,
      clientEmail: clientEmail.trim() || undefined,
      events: proposalEvents(evs),
      discount,
      totalOverride: subtotal,
      gstPct: gstMode === "excl" ? gstRate : 0,
      discountReason: discountReason || undefined,
      advancePct: netPrice > 0 ? Math.round((advanceAmt / netPrice) * 100) : editProp.advancePct,
      terms: termsText,
      version: editProp.version + 1,
      projectId: targetProjId ?? editProp.projectId,
      builder: legacy ? { ...snapshot(evs), v2: undefined } : snapshot(evs),
    });
    if (editProp.leadId) {
      const lead = s.leads.find((l) => l.id === editProp.leadId);
      if (lead) {
        const advSplit = ms[0];
        const advSplitAmt = advanceAmt || (advSplit ? Math.round((netPrice * advSplit.pct) / 100) : 0);
        s.patch("leads", lead.id, {
          funnel: {
            stage: lead.funnel?.stage ?? "interested",
            ...lead.funnel,
            quotation: { ...(lead.funnel?.quotation ?? { status: "sent" }), amount: netPrice },
            advance: {
              status: lead.funnel?.advance?.status ?? "pending",
              ...lead.funnel?.advance,
              amount: advSplitAmt,
              trigger: advSplit?.trigger ?? "booking",
              days: advSplit?.days ?? 0,
            },
          },
        });
      }
    }
    toast(`Quotation ${editProp.number} updated (v${editProp.version + 1}).${note}`);
    if (mode === "continue" && targetProjId) {
      router.push(`/projects/${targetProjId}?tab=client_notes${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ""}`);
      return;
    }
    router.push(returnTo || "/proposals");
  };

  const handleFinalizeProject = (mode: "finish" | "continue" = "finish") => {
    if (editProp) return saveQuotationEdit(mode);
    if (!checkReady()) return;
    const evs = commitCustoms(events);
    const newProjId = uid("p");
    const newPropId = uid("pr");
    const quoteNo = nextQuotationNumber();
    const normP = (v?: string) => (v ?? "").replace(/\D/g, "").slice(-10);
    const cPhone10 = normP(clientPhone);
    const matchedLead =
      (leadId ? s.leads.find((l) => l.id === leadId) : undefined) ||
      s.leads.find(
        (l) =>
          (cPhone10.length === 10 && normP(l.phone) === cPhone10) ||
          (clientName.trim() && l.name.trim().toLowerCase() === clientName.trim().toLowerCase())
      );
    const resolvedLeadId = matchedLead?.id || leadId || undefined;
    const delivs = buildDeliverables(evs);
    const newProject: Project = {
      id: newProjId,
      number: nextBookingNumber(),
      proposalId: newPropId,
      leadId: resolvedLeadId,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim() || "+919876543210",
      clientEmail: clientEmail.trim() || undefined,
      occasion,
      address: address.trim() || undefined,
      stage: "booked",
      state: "active",
      finalDue: "after_editing",
      budget: basePrice, // quoted price before discount; discount (and GST) are the booking changes below (Ch 14.1)
      events: evs,
      advance: { amount: advanceAmt, status: "paid", paidDate: TODAY },
      schedule: buildSchedule(evs),
      steps: [
        { id: uid("st"), label: "Project Created", date: TODAY, done: true },
        ...evs.map((e) => ({ id: uid("st"), label: e.name, date: e.date, done: false })),
        { id: uid("st"), label: "Final Delivery", done: false },
      ],
      equipment: [],
      contract: { status: "not_started", link: "" },
      changes: buildChanges(),
      deliverables: delivs,
      expectedDelivery: addDays(TODAY, 45),
      physical: [],
      estAlbumPrint: chosen.filter((i) => i.kind === "album" || i.deliveryType === "hard").reduce((a, i) => a + (i.kind === "album" ? lineCost({ ...i, priceMode: "manual" }, choiceOf(i)) : (i.costPrice ?? 0) * Math.max(1, choiceOf(i).qty || 1)), 0),
    };
    const newProposal: Proposal = {
      id: newPropId,
      number: quoteNo,
      token: `tk_${newPropId}_${uid()}`,
      leadId: resolvedLeadId,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim() || "+919876543210",
      clientEmail: clientEmail.trim() || undefined,
      events: proposalEvents(evs),
      deliverables: [],
      markupPct: 0,
      discount,
      totalOverride: subtotal,
      gstPct: gstMode === "excl" ? gstRate : 0,
      advancePct: netPrice > 0 ? Math.round((advanceAmt / netPrice) * 100) : 25,
      expiryDays: 14,
      terms: termsText,
      status: "sent",
      version: 1,
      createdAt: nowIso(),
      projectId: newProjId,
      builder: snapshot(evs),
      discountReason: discountReason || undefined,
      advance: { amount: advanceAmt, status: "paid", paidDate: TODAY, mode: "UPI" },
    };
    useStore.setState((prev) => ({ projects: [newProject, ...prev.projects], proposals: [newProposal, ...prev.proposals] }));
    if (resolvedLeadId) {
      const existingLead = s.leads.find((l) => l.id === resolvedLeadId);
      const cameFromAwareness =
        Boolean(returnTo && returnTo.includes("stage=awareness")) ||
        existingLead?.funnel?.stage === "awareness" ||
        existingLead?.status === "contacted";
      const advSplit = ms[0];
      const advSplitAmt = advanceAmt || (advSplit ? Math.round((netPrice * advSplit.pct) / 100) : 0);
      s.patch("leads", resolvedLeadId, {
        detailStatus: cameFromAwareness ? (existingLead?.detailStatus ?? "Contacted") : "Quoted",
        funnel: {
          ...existingLead?.funnel,
          stage: cameFromAwareness ? "awareness" : "interested",
          quotation: { status: "sent", amount: netPrice, validUntil: addDays(TODAY, 14), fileName: newProposal.number },
          advance: {
            status: existingLead?.funnel?.advance?.status ?? "pending",
            ...existingLead?.funnel?.advance,
            amount: advSplitAmt,
            trigger: advSplit?.trigger ?? "booking",
            days: advSplit?.days ?? 0,
          },
        },
      });
    }
    toast(`Quotation ${newProposal.number} created!`);
    if (mode === "continue") {
      router.push(`/projects/${newProjId}?tab=client_notes${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ""}`);
      return;
    }
    router.push(returnTo || `/proposals`);
  };

  const assignMember = (eventId: string, slotId: string, memberId: string) =>
    setEvents((evs) => evs.map((ev) => (ev.id !== eventId ? ev : { ...ev, slots: ev.slots.map((x) => (x.id === slotId ? { ...x, memberId: memberId || undefined, status: memberId ? "accepted" : "empty" } : x)) })));

  if (proposalId && !editProp) {
    return <Card><EmptyState icon={<FileText size={22} />} title="Quotation not found" text="It may have been deleted, or the data is still loading." action={<Link href="/proposals"><Button>Back to Quotations</Button></Link>} /></Card>;
  }

  const roleName = (c: CoverageLine) => (c.roleId ? roleOf(c.roleId)?.name ?? "" : c.custom ?? "");
  const nextStep = () => {
    if (currentStep === 1 && !clientName.trim()) return toast("Please enter the client name", "bad");
    if (currentStep === 2) setEvents(commitCustoms(events));
    setCurrentStep((p) => Math.min(STEPS.length, p + 1));
  };
  const sched = buildSchedule(events);
  const pctTotal = ms.reduce((a, m) => a + m.pct, 0);

  return (
    <div className="pb-12 text-[#1C0D06]">
      <CloudboardProjectHeader
        backHref={returnTo || "/proposals"}
        backLabel={returnTo ? "Back" : "Quotations"}
        title={
          editProp
            ? `Edit Quotation · ${editProp.number}`
            : `New Quotation · ${nextQuotationNumber()}`
        }
        subtitle="Lead → Event Days & Coverage → Deliverables & Extras → Pricing & Terms"
        breadcrumbLabel={
          editProp ? `Edit ${editProp.number}` : "New Quotation"
        }
        icon={<FileText size={15} />}
      />

      <div className="mx-auto max-w-[1200px] px-5 pt-6 sm:px-8">
        {/* Cloudboard Stepper */}
        <div className="mb-6 flex items-center overflow-x-auto rounded-[22px] border border-[#E7D6C1] bg-[#FAF6F0] p-4">
          {STEPS.map((st, idx) => {
            const active = currentStep === st.id;
            const done = currentStep > st.id;
            return (
              <React.Fragment key={st.id}>
                <button
                  type="button"
                  onClick={() => setCurrentStep(st.id)}
                  className="flex shrink-0 items-center gap-3"
                >
                  <span
                    className={cn(
                      "flex h-10 w-10 items-center justify-center rounded-full text-sm font-extrabold transition-all",
                      active
                        ? "bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] text-white shadow-[0_8px_18px_-4px_rgba(196,138,90,0.45)]"
                        : done
                        ? "bg-[#1C0D06] text-white"
                        : "border border-[#E7D6C1] bg-white text-[#6E5340]"
                    )}
                  >
                    {done ? <Check size={17} strokeWidth={3} /> : st.id}
                  </span>
                  <span
                    className={cn(
                      "text-[14px]",
                      active
                        ? "font-extrabold text-[#1C0D06]"
                        : done
                        ? "font-bold text-[#1C0D06]"
                        : "font-medium text-[#6E5340]"
                    )}
                  >
                    {st.label}
                  </span>
                </button>
                {idx < STEPS.length - 1 && (
                  <div
                    className={cn(
                      "mx-4 h-0.5 min-w-[28px] flex-1 rounded-full",
                      currentStep > st.id ? "bg-[#6B4A3A]" : "bg-[#E7D6C1]"
                    )}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>

        <div className="w-full">
        <div className="min-w-0 space-y-5">
          {/* STEP 1: LEAD */}
          {currentStep === 1 && (
            <Card className="space-y-4 rounded-3xl p-6">
              <div><h2 className="text-base font-bold text-ink">Lead</h2><p className="text-xs text-muted">Client contact details and the occasion</p></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Client Name" required><Input autoFocus className={pill} value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="e.g. Arun & Keerthana" /></Field>
                <Field label="Phone Number" required><Input className={pill} value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} placeholder="e.g. 9843210011" /></Field>
                <Field label="Email Address"><Input className={pill} type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} placeholder="e.g. arun.keerthana@gmail.com" /></Field>
                <Field label="Occasion / Event Type">
                  <Select className={pill} value={occasion} onChange={(e) => setOccasion(e.target.value)}>
                    {["Wedding", "Reception", "Pre-wedding", "Baby Shower", "Birthday", "Corporate Event"].map((o) => <option key={o} value={o}>{o}</option>)}
                  </Select>
                </Field>
              </div>
              <Field label="Address / Venue Location"><Input className={pill} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="e.g. Perundurai Road, Erode" /></Field>
            </Card>
          )}

          {/* STEP 2: EVENT DAYS & COVERAGE */}
          {currentStep === 2 && (
            <>
              {events.map((ev, di) => (
                <Card key={ev.id} className="space-y-5 rounded-3xl p-6">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand/10 text-sm font-bold text-brand">{di + 1}</span>
                    <Input type="date" className={cn(pill, "h-12 flex-1")} value={ev.date} onChange={(e) => patchDay(ev.id, (x) => ({ ...x, date: e.target.value }))} />
                    {events.length > 1 && <button type="button" aria-label={`Remove day ${di + 1}`} onClick={() => removeDay(ev.id)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-muted hover:text-bad"><Trash2 size={16} /></button>}
                  </div>

                  <div>
                    <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Functions</div>
                    <div className="mb-1 grid grid-cols-[minmax(0,1fr)_120px_120px_44px] gap-2 text-[10.5px] font-bold uppercase tracking-wider text-muted max-sm:hidden"><span>Function name</span><span>Start time</span><span>End time</span><span /></div>
                    <div className="space-y-2">
                      {(ev.functions ?? []).map((f) => (
                        <div key={f.id} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_120px_120px_44px]">
                          <Input className={pill} value={f.name} onChange={(e) => setFn(ev.id, f.id, { name: e.target.value })} placeholder="e.g. Muhurtham, Reception, Haldi" />
                          <Input className={pill} type="time" aria-label="Start time" value={f.start ?? ""} onChange={(e) => setFn(ev.id, f.id, { start: e.target.value })} />
                          <Input className={pill} type="time" aria-label="End time" value={f.end ?? ""} onChange={(e) => setFn(ev.id, f.id, { end: e.target.value })} />
                          <button type="button" aria-label="Remove function" onClick={() => delFn(ev.id, f.id)} className="flex h-12 w-11 items-center justify-center rounded-full border border-line text-muted hover:text-bad"><Trash2 size={16} /></button>
                        </div>
                      ))}
                    </div>
                    <Button type="button" variant="secondary" size="sm" className="mt-2 rounded-full" icon={<Plus size={14} />} onClick={() => addFn(ev.id)}>Add Function</Button>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <Input className={pill} value={ev.venue ?? ""} onChange={(e) => patchDay(ev.id, (x) => ({ ...x, venue: e.target.value }))} placeholder="Venue, e.g. Sri Mahal, Erode" />
                      <Input className={pill} value={ev.mapUrl ?? ""} onChange={(e) => patchDay(ev.id, (x) => ({ ...x, mapUrl: e.target.value || undefined }))} placeholder="Google Maps link (optional)" />
                    </div>
                    <label className="mt-2 flex cursor-pointer items-start gap-2 text-xs text-muted"><input type="checkbox" checked={!!ev.sde} onChange={(e) => setSde(ev.id, e.target.checked)} className="mt-0.5" /><span><b className="text-ink">Same-day delivery (SDE)</b> adds a spot editor and a live editor and an SDE video due the same day.</span></label>
                  </div>

                  <div>
                    <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Coverage</div>
                    <div className="mb-1 grid grid-cols-[minmax(0,1fr)_130px_130px_120px_44px] gap-2 text-[10.5px] font-bold uppercase tracking-wider text-muted max-md:hidden"><span>Role</span><span>Day type</span><span>Price (₹)</span><span>Qty</span><span /></div>
                    <datalist id="crew-role-names">{crewRoles.map((r) => <option key={r.id} value={r.name} />)}</datalist>
                    <div className="space-y-2">
                      {(ev.coverage ?? []).map((c) => (
                        <div key={c.id} className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1fr)_130px_130px_120px_44px]">
                          <div className="col-span-2 md:col-span-1 space-y-1.5">
                            <Select
                              className={pill}
                              aria-label="Crew role"
                              value={c.roleId || "__custom__"}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === "__custom__") {
                                  setCov(ev.id, c.id, { roleId: undefined, custom: c.custom || "" });
                                } else {
                                  setCov(ev.id, c.id, {
                                    roleId: val,
                                    custom: "",
                                    price: rateFor(val, c.dayType),
                                  });
                                }
                              }}
                            >
                              {crewRoles.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name}
                                </option>
                              ))}
                              <option value="__custom__">+ Custom Role / Item</option>
                            </Select>
                            {!c.roleId && (
                              <Input
                                className={pill}
                                list="crew-role-names"
                                value={c.custom ?? ""}
                                onChange={(e) => typeRole(ev.id, c, e.target.value)}
                                placeholder="Enter custom role or item name..."
                              />
                            )}
                          </div>
                          <Select className={pill} aria-label="Day type" value={c.dayType} onChange={(e) => changeDayType(ev.id, c, e.target.value as "half" | "full")}><option value="full">Full Day</option><option value="half">Half Day</option></Select>
                          <Input className={pill} type="number" min={0} aria-label="Price" placeholder="Price" value={c.price || ""} onChange={(e) => setCov(ev.id, c.id, { price: num(e.target.value) })} />
                          <div className="flex h-12 items-center"><Stepper label="qty" value={c.qty} min={1} onChange={(n) => setCov(ev.id, c.id, { qty: n })} /></div>
                          <button type="button" aria-label="Remove coverage line" onClick={() => delCov(ev.id, c.id)} className="flex h-12 w-11 items-center justify-center rounded-full border border-line text-muted hover:text-bad"><Trash2 size={16} /></button>
                        </div>
                      ))}
                    </div>
                    <Button type="button" variant="secondary" size="sm" className="mt-2 rounded-full" icon={<Plus size={14} />} onClick={() => addCov(ev.id)}>Add Coverage</Button>
                  </div>
                </Card>
              ))}
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="secondary" className="rounded-full" icon={<Plus size={15} />} onClick={() => addDay()}>Add Day</Button>
                {["Muhurtham / Wedding", "Grand Reception", "Engagement", "Pre-wedding Shoot", "Haldi / Nalangu"].map((n) => (
                  <button key={n} type="button" onClick={() => addDay(n)} className="rounded-full border border-line bg-card px-3 py-1.5 text-xs font-medium text-muted hover:border-brand hover:text-brand">+ {n}</button>
                ))}
              </div>
            </>
          )}

          {/* STEP 3: DELIVERABLES & EXTRAS */}
          {currentStep === 3 && (
            <>
              <Card className="space-y-3 rounded-3xl p-6">
                <div className="flex items-center justify-between gap-3">
                  <div className="grid flex-1 grid-cols-[minmax(0,1fr)_140px_130px] gap-3 pl-14 text-[11px] font-bold uppercase tracking-[0.14em] text-muted max-sm:hidden"><span>Deliverable</span><span>Price (₹)</span><span>Qty</span></div>
                  <DeliverableCatalog addOnly label="Add deliverable" />
                </div>
                {shown.length === 0 && <p className="text-sm text-muted">No deliverable types yet. Add them in Project Management → Deliverables manage → Deliverable types.</p>}
                {shown.map((i) => {
                  const on = !!picked[i.id]; const c = choiceOf(i);
                  return (
                    <div key={i.id} className={cn("rounded-2xl border px-4 py-3 transition-all", on ? "border-violet-400 bg-violet-50/45 shadow-[0_6px_20px_-14px_rgba(124,58,237,0.35)] dark:border-violet-500/60 dark:bg-violet-500/10" : "border-line bg-card/80 hover:border-violet-300/60")}>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex min-w-[200px] flex-1 cursor-pointer items-center gap-4">
                          <input type="checkbox" checked={on} onChange={() => togglePick(i)} className="h-5 w-5 rounded-md accent-violet-600" />
                          <span className="text-[15px] font-semibold text-ink">{i.name}{i.optional && <Badge tone="neutral" className="ml-2">Optional</Badge>}</span>
                        </label>
                        {on && (
                          <>
                            <div className="w-[140px]">
                              <Input
                                className={cn(pill, "h-11")}
                                type="number"
                                min={0}
                                aria-label={`${i.name} price`}
                                value={lineAmt(i) || ""}
                                placeholder="Price"
                                onChange={(e) => setPriceOv((o) => ({ ...o, [i.id]: num(e.target.value) }))}
                              />
                            </div>
                            <div className="flex w-[130px] items-center">
                              {i.fixedQty ? <span className="text-xs font-medium">{i.fixedQty}</span>
                                : i.kind === "album" ? <Stepper label="albums" value={c.copies ?? 1} min={1} onChange={(n) => setChoice(i, { copies: n })} />
                                : <Stepper label={i.name} value={c.qty || 1} min={1} step={i.unit.includes("photo") ? 5 : 1} onChange={(n) => setChoice(i, { qty: n })} />}
                            </div>
                          </>
                        )}
                      </div>
                      {on && (
                        <details className="mt-3" open={i.kind === "album"}>
                          <summary className="cursor-pointer text-xs font-semibold text-brand">Options · delivery mode, due date{i.kind === "album" ? ", sheets, pad, box" : ""}</summary>
                          <div className="mt-3 grid gap-3 sm:grid-cols-3">
                            <div><div className="mb-1 text-xs text-muted">Delivery mode</div>
                              <Select value={c.mode ?? i.modes?.[0] ?? ""} onChange={(e) => setChoice(i, { mode: e.target.value })} className="h-9 text-xs">{(i.modes?.length ? i.modes : ["Google Drive"]).map((m) => <option key={m} value={m}>{m}</option>)}</Select></div>
                            <div><div className="mb-1 text-xs text-muted">Due date</div><Input type="date" value={c.due ?? addDays(lastShoot, i.dueDays ?? 30)} onChange={(e) => setChoice(i, { due: e.target.value })} className="h-9 text-xs" /></div>
                            {i.group === "Storage" && <div><div className="mb-1 text-xs text-muted">Supplied by</div><Select value={c.clientSupplied ? "Client" : "Studio"} onChange={(e) => setChoice(i, { clientSupplied: e.target.value === "Client" })} className="h-9 text-xs"><option>Studio</option><option>Client</option></Select></div>}
                            {i.sizes?.length ? <div><div className="mb-1 text-xs text-muted">{i.group === "Storage" ? "Capacity" : "Frame size"}</div><Select value={c.size ?? i.sizes[0]} onChange={(e) => setChoice(i, { size: e.target.value })} className="h-9 text-xs">{i.sizes.map((z) => <option key={z} value={z}>{z}</option>)}</Select></div> : null}
                            {i.kind === "album" && (
                              <>
                                <div><div className="mb-1 text-xs text-muted">Number of sheets</div><Stepper label="sheets" value={c.sheets ?? i.sheets ?? 0} min={1} onChange={(n) => setChoice(i, { sheets: n })} /></div>
                                <div>
                                  <label className="mb-1 flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={!!c.padId} onChange={(e) => setChoice(i, { padId: e.target.checked ? i.pads?.[0]?.id : undefined })} />Pad</label>
                                  <Select value={c.padId ?? ""} disabled={!c.padId} onChange={(e) => setChoice(i, { padId: e.target.value })} className="h-9 text-xs">{(i.pads ?? []).map((p) => <option key={p.id} value={p.id}>{p.name} · {rupee(p.price)}</option>)}</Select>
                                </div>
                                {i.boxes?.length ? (
                                  <div><div className="mb-1 text-xs text-muted">Box</div><Select value={c.boxId ?? ""} onChange={(e) => setChoice(i, { boxId: e.target.value || undefined })} className="h-9 text-xs"><option value="">No box</option>{i.boxes.map((b) => <option key={b.id} value={b.id}>{b.name} · {rupee(b.price)}</option>)}</Select></div>
                                ) : (
                                  <div><label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={!!c.box} onChange={(e) => setChoice(i, { box: e.target.checked })} />Box · {rupee(i.boxPrice ?? 0)}</label></div>
                                )}
                                {i.albumSizes?.length ? <div><div className="mb-1 text-xs text-muted">Album size</div><Select value={c.albumSizeId ?? i.albumSizes[0].id} onChange={(e) => setChoice(i, { albumSizeId: e.target.value })} className="h-9 text-xs">{i.albumSizes.map((z) => <option key={z.id} value={z.id}>{z.name}{z.diff ? ` · +${rupee(z.diff)}` : ""}</option>)}</Select></div> : null}
                                {i.qualities?.length ? <div><div className="mb-1 text-xs text-muted">Sheet quality</div><Select value={c.qualityId ?? i.qualities[0].id} onChange={(e) => setChoice(i, { qualityId: e.target.value })} className="h-9 text-xs">{i.qualities.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</Select></div> : null}
                                {(i.bagPrice ?? 0) > 0 && <div><label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={!!c.bag} onChange={(e) => setChoice(i, { bag: e.target.checked })} />Bag</label></div>}
                                {(c.copies ?? 1) > 1 && <div className="sm:col-span-3"><label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={!!c.differentDesigns} onChange={(e) => setChoice(i, { differentDesigns: e.target.checked })} />Different albums (e.g. bride's side / groom's side): photo selection counts for each.</label></div>}
                              </>
                            )}
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })}

                <div className="border-t border-line pt-4">
                  <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Custom deliverables (this quotation only)</div>
                  <div className="space-y-2">
                    {customDl.map((d) => (
                      <div key={d.id} className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_140px_120px_44px]">
                        <Input className={cn(pill, "col-span-2 sm:col-span-1")} value={d.name} onChange={(e) => setCustomDl((l) => l.map((x) => (x.id === d.id ? { ...x, name: e.target.value } : x)))} placeholder="Custom deliverable name" />
                        <Input className={pill} type="number" min={0} placeholder="Price" value={d.price || ""} onChange={(e) => setCustomDl((l) => l.map((x) => (x.id === d.id ? { ...x, price: num(e.target.value) } : x)))} />
                        <div className="flex h-12 items-center"><Stepper label="qty" value={d.qty} min={1} onChange={(n) => setCustomDl((l) => l.map((x) => (x.id === d.id ? { ...x, qty: n } : x)))} /></div>
                        <button type="button" aria-label="Remove" onClick={() => setCustomDl((l) => l.filter((x) => x.id !== d.id))} className="flex h-12 w-11 items-center justify-center rounded-full border border-line text-muted hover:text-bad"><Trash2 size={16} /></button>
                      </div>
                    ))}
                  </div>
                  <Button type="button" variant="secondary" size="sm" className="mt-2 rounded-full" icon={<Plus size={14} />} onClick={() => setCustomDl((l) => [...l, { id: uid("cd"), name: "", price: 0, qty: 1 }])}>Add Custom Deliverable</Button>
                </div>
              </Card>

              <Card className="rounded-3xl p-6">
                <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Extra charges</div>
                <p className="mb-3 mt-1 text-xs text-muted">Travel, accommodation, outstation costs and the like. Added to the subtotal, so discount and GST apply. Shown on the quotation.</p>
                <div className="space-y-2">
                  {extras.map((x) => (
                    <div key={x.id} className="grid grid-cols-[minmax(0,1fr)_150px_44px] gap-2">
                      <Input className={pill} value={x.label} onChange={(e) => setExtras((l) => l.map((y) => (y.id === x.id ? { ...y, label: e.target.value } : y)))} placeholder="e.g. Travel, Accommodation" />
                      <Input className={pill} type="number" min={0} placeholder="Amount" value={x.amount || ""} onChange={(e) => setExtras((l) => l.map((y) => (y.id === x.id ? { ...y, amount: num(e.target.value) } : y)))} />
                      <button type="button" aria-label="Remove extra charge" onClick={() => setExtras((l) => l.filter((y) => y.id !== x.id))} className="flex h-12 w-11 items-center justify-center rounded-full border border-line text-muted hover:text-bad"><Trash2 size={16} /></button>
                    </div>
                  ))}
                </div>
                <Button type="button" variant="secondary" size="sm" className="mt-2 rounded-full" icon={<Plus size={14} />} onClick={() => setExtras((l) => [...l, { id: uid("ex"), label: "", amount: 0 }])}>Add Extra Charge</Button>
              </Card>

              {/* Allocate team: optional, now or later */}
              <Card className="rounded-3xl p-0">
                <button type="button" onClick={() => setTeamOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 p-6 text-left">
                  <div><div className="text-base font-bold text-ink">Allocate team <span className="text-xs font-medium text-muted">(optional)</span></div><p className="text-xs text-muted">Pick the crew now, or skip and allocate later from the project.</p></div>
                  <span className="flex items-center gap-2 text-xs text-muted">{events.reduce((a, e) => a + e.slots.filter((x) => x.memberId).length, 0)} / {events.reduce((a, e) => a + e.slots.length, 0)} allocated {teamOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</span>
                </button>
                {teamOpen && (
                  <div className="space-y-4 border-t border-line p-6">
                    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-card px-4 py-2.5">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink select-none">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded accent-brand"
                          checked={teamTypeFilter === "all" || teamTypeFilter === "in_house"}
                          onChange={(e) => {
                            const inHouseChecked = e.target.checked;
                            const freeChecked = teamTypeFilter === "all" || teamTypeFilter === "freelancer";
                            if (inHouseChecked && freeChecked) setTeamTypeFilter("all");
                            else if (inHouseChecked) setTeamTypeFilter("in_house");
                            else if (freeChecked) setTeamTypeFilter("freelancer");
                            else setTeamTypeFilter("all");
                          }}
                        />
                        <span>In-house</span>
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink select-none">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded accent-brand"
                          checked={teamTypeFilter === "all" || teamTypeFilter === "freelancer"}
                          onChange={(e) => {
                            const freeChecked = e.target.checked;
                            const inHouseChecked = teamTypeFilter === "all" || teamTypeFilter === "in_house";
                            if (inHouseChecked && freeChecked) setTeamTypeFilter("all");
                            else if (freeChecked) setTeamTypeFilter("freelancer");
                            else if (inHouseChecked) setTeamTypeFilter("in_house");
                            else setTeamTypeFilter("all");
                          }}
                        />
                        <span>Freelancer</span>
                      </label>
                    </div>
                    {events.every((e) => e.slots.length === 0) && <p className="text-sm text-muted">No crew yet. Add coverage lines in Event Days & Coverage first.</p>}
                    {events.filter((e) => e.slots.length).map((ev) => (
                      <div key={ev.id} className="space-y-2 rounded-2xl border border-line bg-page/30 p-4">
                        <div className="text-sm font-bold text-ink">{ev.name} · <span className="font-normal text-muted">{dShort(ev.date)}</span></div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {ev.slots.map((slot, sIdx) => {
                            const role = roleOf(slot.roleId);
                            const sameRoleSlots = ev.slots.filter((x) => x.roleId === slot.roleId);
                            const idxInRole = sameRoleSlots.findIndex((x) => x.id === slot.id) + 1;
                            const isFreelancer = (m: any) => m.external === true || m.accessRole === "freelancer";
                            const eligible = s.members.filter((m) => {
                              if (slot.memberId && m.id === slot.memberId) return true;
                              if (!isMemberQualifiedForRole(m, slot.roleId, role?.name)) return false;
                              if (teamTypeFilter === "in_house") return !isFreelancer(m);
                              if (teamTypeFilter === "freelancer") return isFreelancer(m);
                              return true;
                            });
                            return (
                              <div key={slot.id} className="space-y-1.5 rounded-xl border border-line bg-card p-3">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-bold text-ink">
                                    {role?.name ?? "Crew role"}{sameRoleSlots.length > 1 ? ` (#${idxInRole} of ${sameRoleSlots.length})` : ""}
                                  </span>
                                  <span className="font-mono text-[11px] text-muted">{rupee(slot.payout)}</span>
                                </div>
                                <Select value={slot.memberId || ""} onChange={(e) => assignMember(ev.id, slot.id, e.target.value)} className="h-9 text-xs">
                                  <option value="">{eligible.length ? `Choose ${role?.name ?? "member"}` : `No ${role?.name ?? "matching"} in team`}</option>
                                  {eligible.map((m) => { const why = memberBusy(s, m.id, ev.date); return <option key={m.id} value={m.id} disabled={!!why && m.id !== slot.memberId}>{m.name} ({isFreelancer(m) ? "Freelancer" : "In-house"}) · {why ?? "Free"}</option>; })}
                                </Select>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}

          {/* STEP 4: PRICING & TERMS */}
          {currentStep === 4 && (
            <>
              <Card className="space-y-4 rounded-3xl p-6">
                <div className="flex items-center justify-between text-[15px] text-muted"><span>Calculated Price (coverage + deliverables{extras.length ? " + extras" : ""})</span><span className="font-mono text-lg font-semibold text-ink">{rupee(calc)}</span></div>
                {legacy && <p className="rounded-xl bg-field px-3 py-2 text-xs text-muted">This quotation was made before the coverage lines existed, so its earlier price is kept as it was. Buffer, discount and GST can still be changed.</p>}
                <div className="border-t border-line pt-4 space-y-3">
                  <label className="flex cursor-pointer items-center gap-3 text-[15px] text-ink"><input type="checkbox" className="h-5 w-5 rounded-lg" checked={bufferOn} onChange={(e) => setBufferOn(e.target.checked)} />Apply Buffer</label>
                  {bufferOn && <div className="grid max-w-xs grid-cols-[1fr_auto] items-center gap-2"><Input className={pill} type="number" min={0} max={100} value={bufferPct} onChange={(e) => setBufferPct(Math.min(100, num(e.target.value)))} suffix="%" /><span className="font-mono text-sm text-muted">+ {rupee(bufferAmt)}</span></div>}
                  <label className="flex cursor-pointer items-center gap-3 text-[15px] text-ink"><input type="checkbox" className="h-5 w-5 rounded-lg" checked={discountOn} onChange={(e) => { setPriceTouched(true); setDiscountOn(e.target.checked); }} />Apply Discount</label>
                  {discountOn && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Discount amount (₹)"><Input className={pill} type="number" min={0} value={discountAmt || ""} onChange={(e) => { setPriceTouched(true); setDiscountAmt(num(e.target.value)); }} /></Field>
                      <Field label="Discount reason"><Input className={pill} value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} placeholder="e.g. Festival offer" /></Field>
                    </div>
                  )}
                  <Select className={pill} aria-label="GST" value={gstMode} onChange={(e) => setGstMode(e.target.value as "none" | "excl" | "incl")}>
                    <option value="none">No GST</option>
                    <option value="excl">GST Excluded - add {gstRate}% on top</option>
                    <option value="incl">GST Included - {gstRate}% already in the price</option>
                  </Select>
                  <Field label="Advance token required (₹)"><Input className={pill} type="number" min={0} value={advanceAmt || ""} onChange={(e) => { setAdvTouched(true); setAdvanceAmt(num(e.target.value)); }} /></Field>
                </div>
              </Card>

              <Card className="rounded-3xl p-0">
                <button type="button" onClick={() => setPayOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 p-6 text-left">
                  <span className="text-lg font-bold text-ink">Payment Terms</span>
                  <span className={cn("flex items-center gap-2 text-sm font-semibold", pctTotal === 100 ? "text-ok" : "text-bad")}>{ms.length} split{ms.length === 1 ? "" : "s"} · {pctTotal}% {payOpen ? <ChevronUp size={16} className="text-muted" /> : <ChevronDown size={16} className="text-muted" />}</span>
                </button>
                {payOpen && (
                  <div className="space-y-3 px-6 pb-6">
                    <div className="grid grid-cols-[minmax(0,1fr)_90px_150px_90px_44px] gap-2 text-[10.5px] font-bold uppercase tracking-wider text-muted max-md:hidden"><span>Label</span><span>%</span><span>When</span><span>Days</span><span /></div>
                    {ms.map((m, i) => {
                      const upd = (patch: Partial<Milestone>) => { if (i === 0 && ("pct" in patch || "trigger" in patch)) setAdvTouched(false); setMs((l) => l.map((x, k) => (k === i ? { ...x, ...patch } : x))); };
                      const needsDays = m.trigger === "before_event" || m.trigger === "after_event";
                      return (
                        <div key={i} className="grid grid-cols-2 items-center gap-2 md:grid-cols-[minmax(0,1fr)_90px_150px_90px_44px]">
                          <Input className={cn(pill, "col-span-2 md:col-span-1")} value={m.label} placeholder="Label" onChange={(e) => upd({ label: e.target.value })} />
                          <Input className={pill} type="number" min={0} max={100} aria-label="Percent" value={m.pct} onChange={(e) => upd({ pct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
                          <Select className={pill} aria-label="When" value={m.trigger ?? "after_event"} onChange={(e) => upd({ trigger: e.target.value as Trigger })}>
                            {(Object.keys(TRIGGER_LABEL) as Trigger[]).map((k) => <option key={k} value={k}>{TRIGGER_LABEL[k]}</option>)}
                          </Select>
                          {needsDays ? <Input className={pill} type="number" min={0} aria-label="Days" value={m.days ?? 0} onChange={(e) => upd({ days: Math.max(0, Number(e.target.value) || 0) })} /> : <div className="flex h-12 items-center justify-center text-xs text-muted">fixed</div>}
                          <button type="button" aria-label="Remove split" onClick={() => { if (ms.length <= 1) return toast("At least one payment split is needed", "bad"); if (i === 0) setAdvTouched(false); setMs((l) => l.filter((_, k) => k !== i)); }} className="flex h-12 w-11 items-center justify-center rounded-full border border-line text-muted hover:text-bad"><Trash2 size={16} /></button>
                          <div className="col-span-2 -mt-1 flex justify-between px-2 text-[11px] text-muted md:col-span-5"><span>{needsDays ? `${m.days ?? 0} day${(m.days ?? 0) === 1 ? "" : "s"} ${m.trigger === "before_event" ? "before the first event" : "after the last event"}` : m.trigger === "booking" ? "When the quotation is booked" : "When the work is delivered"}</span><span className="font-mono">{sched[i] ? rupee(sched[i].amount) : ""}</span></div>
                        </div>
                      );
                    })}
                    <Button type="button" variant="secondary" size="sm" className="rounded-full" icon={<Plus size={14} />} onClick={() => setMs((l) => [...l, { label: "", pct: 0, trigger: "after_event", days: 0 }])}>Add Split</Button>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="text-[11px] text-muted">The splits must add up to 100%. The last split takes whatever is left. Printing stays blocked until the full balance is paid and confirmed.</p>
                      <Button size="sm" variant="secondary" className="rounded-full" onClick={() => { if (pctTotal !== 100) return toast("Splits must add up to 100%", "bad"); s.setBusiness({ milestones: ms }); toast("Saved as the studio default"); }}>Save as studio default</Button>
                    </div>
                  </div>
                )}
              </Card>

              <Card className="rounded-3xl p-0">
                <button type="button" onClick={() => setTermsOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 p-6 text-left">
                  <span className="text-lg font-bold text-ink">Terms & Conditions</span>
                  <span className="flex items-center gap-2 text-sm text-muted">{termsList.length} point{termsList.length === 1 ? "" : "s"} {termsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</span>
                </button>
                {termsOpen && (
                  <div className="space-y-3 px-6 pb-6">
                    {termsList.length === 0 && <p className="text-sm text-muted">No terms yet. Add the points this quotation should carry.</p>}
                    {termsList.map((tm) => (
                      <div key={tm.id} className="space-y-2 rounded-2xl border border-line bg-page/30 p-3">
                        <div className="flex items-center gap-2">
                          <Input className={pill} value={tm.title} placeholder="Title, e.g. 1. Booking & advance" onChange={(e) => { termsEdited.current = true; setTermsList((l) => l.map((x) => (x.id === tm.id ? { ...x, title: e.target.value } : x))); }} />
                          <button type="button" aria-label="Delete term" onClick={() => { termsEdited.current = true; setTermsList((l) => l.filter((x) => x.id !== tm.id)); }} className="flex h-12 w-11 shrink-0 items-center justify-center rounded-full border border-line text-muted hover:text-bad"><Trash2 size={16} /></button>
                        </div>
                        <Textarea rows={3} value={tm.content} placeholder="Write the term" onChange={(e) => { termsEdited.current = true; setTermsList((l) => l.map((x) => (x.id === tm.id ? { ...x, content: e.target.value } : x))); }} />
                      </div>
                    ))}
                    <Button type="button" variant="secondary" size="sm" className="rounded-full" icon={<Plus size={14} />} onClick={() => { termsEdited.current = true; setTermsList((l) => [...l, { id: uid("tm"), title: "", content: "" }]); }}>Add Term</Button>
                    <p className="text-[11px] text-muted">Changes here apply to this quotation only. The studio default list is in Project Management → Terms & conditions.</p>
                  </div>
                )}
              </Card>

              <Card className="space-y-2 rounded-3xl p-6 text-[15px]">
                <div className="mb-1 text-lg font-bold text-ink">Total Pricing</div>
                <div className="flex justify-between text-muted"><span>Calculated Price</span><span className="font-mono">{rupee(calc)}</span></div>
                {bufferAmt > 0 && <div className="flex justify-between text-muted"><span>Buffer ({bufferPct}%)</span><span className="font-mono">+ {rupee(bufferAmt)}</span></div>}
                {discount > 0 && <div className="flex justify-between text-bad"><span>Discount</span><span className="font-mono">- {rupee(discount)}</span></div>}
                <div className="flex justify-between text-muted"><span>Subtotal</span><span className="font-mono">{rupee(subtotal)}</span></div>
                {gstAmt > 0 && <div className="flex justify-between text-muted"><span>GST ({gstRate}%)</span><span className="font-mono">+ {rupee(gstAmt)}</span></div>}
                {gstIncl > 0 && <div className="flex justify-between text-xs text-muted"><span>Includes GST ({gstRate}%)</span><span className="font-mono">{rupee(gstIncl)}</span></div>}
                <div className="flex justify-between border-t border-line pt-3 text-xl font-bold text-ink"><span>Total Amount</span><span className="font-mono text-brand">{rupee(netPrice)}</span></div>
                <div className="flex justify-between text-sm text-ok"><span>Advance token</span><span className="font-mono">{rupee(advanceAmt)}</span></div>
                <div className="flex justify-between text-sm text-muted"><span>Balance after advance</span><span className="font-mono">{rupee(balanceDue)}</span></div>
              </Card>
            </>
          )}

          {/* Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              disabled={currentStep <= 1}
              onClick={() => setCurrentStep((p) => Math.max(1, p - 1))}
              className={cn(CLOUDBOARD_BTN_SECONDARY, "h-11 px-6 text-[13px]")}
            >
              Previous
            </button>
            {currentStep < STEPS.length ? (
              <div className="flex flex-wrap items-center gap-2.5">
                {currentStep === 3 && (
                  <button
                    type="button"
                    onClick={() => handleFinalizeProject("finish")}
                    className={cn(CLOUDBOARD_BTN_SECONDARY, "h-11 px-6 text-[13px]")}
                  >
                    <FileText size={16} />
                    <span>{editProp ? "Update Quotation" : "Create Quotation"}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={nextStep}
                  className={cn(CLOUDBOARD_BTN_PRIMARY, "h-11 px-8 text-[13px]")}
                >
                  <span>Next</span>
                  <ArrowRight size={17} />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleFinalizeProject("finish")}
                  className={cn(CLOUDBOARD_BTN_PRIMARY, "h-11 px-7 text-[13px]")}
                >
                  <FileText size={16} />
                  <span>{editProp ? "Update Quotation" : "Create Quotation"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleFinalizeProject("continue")}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#1C0D06] px-7 text-[13px] font-bold text-white shadow-[0_10px_24px_-6px_rgba(28,13,6,0.45)] transition hover:bg-[#2C180E]"
                >
                  <span>Continue</span>
                  <ArrowRight size={17} />
                </button>
              </div>
            )}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <React.Suspense fallback={<div className="p-8 text-center text-sm text-muted">Loading quotation…</div>}>
      <NewQuotationPage />
    </React.Suspense>
  );
}

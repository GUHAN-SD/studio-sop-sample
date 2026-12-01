"use client";
// Funnel: Leads → Awareness (+ Quotation) → Interested → Booking. Works on the same clients (leads); the funnel position lives in lead.funnel.
import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import { Search, Users, Megaphone, Heart, CalendarCheck, FileText, Info, Phone, MessageCircle, Upload, Trash2, Pencil, MoreHorizontal, CalendarClock, Clock, XCircle } from "lucide-react";
import { useStore } from "@/lib/store";
import { TODAY, addDays, cn, dShort, phonePretty, rupee, ago, waLink } from "@/lib/format";
import type { FunnelStage, FunnelStatus, Lead, LeadFunnel } from "@/lib/types";
import { Avatar, Badge, Button, Confirm, EmptyState, Field, Input, Menu, MenuDivider, MenuItem, Modal, Td, Th, toast } from "@/components/ui";
import type { Tone } from "@/components/ui";
import { LeadModal } from "@/components/lead-modal";
import {
  CloudboardLeadsHeader,
  CloudboardPillTabs,
  LeadsSalesNav,
} from "@/components/layout/leads-sales-nav";

const STAGES: FunnelStage[] = ["leads", "awareness", "interested", "booking"];
const stageOf = (l: Lead): FunnelStage => l.funnel?.stage ?? "leads";
const FS: Record<FunnelStatus, { label: string; tone: Tone; why: string }> = {
  new: { label: "New", tone: "accent", why: "Not called yet" },
  attended: { label: "Attended", tone: "info", why: "Client picked up the call" },
  not_attended: { label: "Not attended", tone: "warn", why: "Client did not pick up — stays in Leads, call again" },
  contacted: { label: "Contacted", tone: "violet", why: "Talked to the client → moves to Awareness" },
  asked_quote: { label: "Asked for quotation", tone: "brand", why: "Client wants a quotation → opens the Quotation tab" },
  not_asked: { label: "Not asked", tone: "neutral", why: "Client has not asked for a quotation yet" },
  waiting: { label: "Waiting", tone: "warn", why: "Client is thinking / waiting" },
  not_interested: { label: "Not interested", tone: "neutral", why: "Client is not interested" },
  booked: { label: "Booked", tone: "ok", why: "Client confirmed the booking" },
  complete: { label: "Complete", tone: "info", why: "Project delivered" },
  not_booked: { label: "Not booked", tone: "bad", why: "Booking did not happen" },
};
const LEAD_PICK: FunnelStatus[] = ["attended", "not_attended", "contacted"];
const AWARE_PICK: FunnelStatus[] = ["not_asked", "asked_quote"];
const BOOK_PICK: FunnelStatus[] = ["waiting", "not_interested", "booked", "not_booked"];
const TITLES: Record<FunnelStage, { title: string; sub: string; icon: React.ReactNode }> = {
  leads: { title: "Funnel · Leads", sub: "Call the client from your own phone, then update the status here", icon: <Users size={16} /> },
  awareness: { title: "Funnel · Awareness", sub: "Clients you have talked to — track who wants a quotation", icon: <Megaphone size={16} /> },
  interested: { title: "Funnel · Interested", sub: "Quotation sent — waiting for the client's decision", icon: <Heart size={16} /> },
  booking: { title: "Funnel · Booking", sub: "Final stage — Waiting, Not interested, Booked or Not booked", icon: <CalendarCheck size={16} /> },
};

export default function FunnelPage() {
  const s = useStore();
  const router = useRouter();
  const params = useParams<{ stage: string }>();
  const stage: FunnelStage = (STAGES as string[]).includes(params.stage) ? (params.stage as FunnelStage) : "leads";
  const [tab, setTab] = React.useState<"clients" | "quotation">("clients");
  const [interestedTab, setInterestedTab] = React.useState<"waiting" | "not_interested" | "all">("waiting");
  const [q, setQ] = React.useState("");
  const [quote, setQuote] = React.useState<Lead | null>(null);
  const [qAmount, setQAmount] = React.useState("");
  const [qValid, setQValid] = React.useState(addDays(TODAY, 7));
  const [qFile, setQFile] = React.useState<{ name: string; url: string } | null>(null);
  const [advEdit, setAdvEdit] = React.useState<Lead | null>(null);
  const [advAmt, setAdvAmt] = React.useState("");
  const [del, setDel] = React.useState<Lead | null>(null);
  const [edit, setEdit] = React.useState<Lead | null>(null);

  const live = s.leads.filter((l) => l.status !== "lost" && l.status !== "proposal");
  const inStage = (st: FunnelStage) => live.filter((l) => stageOf(l) === st);
  const search = (l: Lead) => { const t = q.toLowerCase(); return !t || l.name.toLowerCase().includes(t) || l.phone.includes(t.replace(/\s/g, "")); };
  const list = inStage(stage).filter(search).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const quoteList = inStage("awareness").filter((l) => l.funnel?.status === "asked_quote" || l.funnel?.quotation).filter(search);
  const waitingList = inStage("interested").filter((l) => (l.funnel?.status ?? "waiting") === "waiting").filter(search);
  const notInterestedList = inStage("interested").filter((l) => l.funnel?.status === "not_interested").filter(search);
  const interestedList = inStage("interested").filter(search);
  const displayedInterested =
    interestedTab === "waiting" ? waitingList :
    interestedTab === "not_interested" ? notInterestedList : interestedList;

  const setF = (l: Lead, p: Partial<LeadFunnel>, msg?: string) => {
    s.patch("leads", l.id, { funnel: { stage: stageOf(l), ...l.funnel, ...p, updatedAt: new Date().toISOString() } });
    if (msg) { toast(msg); s.log("Leads", "Updated", `${l.name} — ${msg}`, `/funnel/${p.stage ?? stageOf(l)}`); }
  };
  const go = (st: FunnelStage | "booked") => router.push(st === "booked" ? "/projects" : `/funnel/${st}`);

  const pickLead = (l: Lead, st: FunnelStatus) => {
    if (st === "contacted") { setF(l, { stage: "awareness", status: "not_asked" }, `${l.name} → Contacted · moved to Awareness`); return; }
    setF(l, { status: st }, `${l.name} → ${FS[st].label}`);
  };
  const pickAware = (l: Lead, st: FunnelStatus) => {
    const quotation = st === "asked_quote" ? (l.funnel?.quotation ?? { status: "not_sent" as const, requestedAt: new Date().toISOString() }) : l.funnel?.quotation;
    setF(l, { status: st, quotation }, `${l.name} → ${FS[st].label}`);
  };
  // Interested: status change moves clients between Waiting and Not interested sections. "Booked" opens Projects.
  const pickInterested = (l: Lead, st: FunnelStatus) => {
    setF(l, { status: st }, `${l.name} → ${FS[st].label}${st === "not_interested" ? " · moved to Not interested section" : st === "waiting" ? " · moved to Waiting section" : ""}`);
    if (st === "booked") router.push("/projects");
  };
  const pickBooking = (l: Lead, st: FunnelStatus) => setF(l, { stage: "booking", status: st }, `${l.name} → ${FS[st].label}`);
  const markLost = (l: Lead) => { const r = s.setLeadStatus(l.id, "lost", "Said no"); if (r.error) toast(r.error, "bad"); else toast(`${l.name} → Lost`); };

  const openQuote = (l: Lead) => {
    const x = l.funnel?.quotation;
    setQuote(l); setQAmount(x?.amount ? String(x.amount) : ""); setQValid(x?.validUntil ?? addDays(TODAY, 7)); setQFile(x?.fileUrl ? { name: x.fileName ?? "Quotation", url: x.fileUrl } : null);
  };
  const onFile = (f?: File) => {
    if (!f) return;
    if (f.size > 1_500_000) return toast("File is too big (max 1.5 MB in demo mode)", "bad");
    const r = new FileReader();
    r.onload = () => setQFile({ name: f.name, url: String(r.result) });
    r.readAsDataURL(f);
  };
  const saveQuote = (send: boolean) => {
    if (!quote) return;
    const l = quote;
    const base = l.funnel?.quotation ?? { status: "not_sent" as const };
    const quotation = { ...base, amount: Number(qAmount) || undefined, validUntil: qValid, fileName: qFile?.name, fileUrl: qFile?.url, status: send ? ("sent" as const) : ("not_sent" as const), sentAt: send ? new Date().toISOString() : undefined };
    if (send) setF(l, { stage: "interested", status: "waiting", quotation }, `${l.name} → Quotation sent · moved to Interested`);
    else setF(l, { quotation }, `Quotation saved for ${l.name}`);
    setQuote(null);
  };
  const setQuoteStatus = (l: Lead, st: "sent" | "not_sent") => {
    if (st === "sent") { if (!l.funnel?.quotation?.fileUrl && !l.funnel?.quotation?.amount) return openQuote(l); setF(l, { stage: "interested", status: "waiting", quotation: { ...l.funnel!.quotation!, status: "sent", sentAt: new Date().toISOString() } }, `${l.name} → Quotation sent · moved to Interested`); }
    else setF(l, { quotation: { ...(l.funnel?.quotation ?? { status: "not_sent" }), status: "not_sent" } }, `${l.name} → Quotation not sent`);
  };

  const clientCell = (l: Lead, sub?: string) => (
    <div className="flex items-center gap-3"><Avatar name={l.name} /><div className="min-w-0">
      <div className="font-medium">{l.name}</div>
      <div className="flex items-center gap-1.5 text-xs text-muted tabular">
        {l.phone ? (<>
          <a href={`tel:${l.phone}`} className="hover:text-ink hover:underline">{phonePretty(l.phone)}</a>
          <a href={`tel:${l.phone}`} aria-label={`Call ${l.name}`} className="text-muted hover:text-ink"><Phone size={12} /></a>
          <a href={waLink(l.phone, `Hi ${l.name}, thanks for contacting ${s.brand.name}!`)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${l.name}`} className="text-ok hover:opacity-80"><MessageCircle size={12} /></a>
        </>) : "—"}
      </div>
      <div className="text-[11px] text-muted">{sub}</div>
    </div></div>
  );
  const eventCell = (l: Lead) => { const ev = l.events[0]; return (<>
    <div className="font-medium">{ev?.name || l.occasion || "Shoot"}</div>
    <div className="text-xs text-muted">{ev?.date ? dShort(ev.date) : "—"}{ev?.venue ? ` · ${ev.venue}` : ""}{l.events.length > 1 ? ` · +${l.events.length - 1} more` : ""}</div>
  </>); };
  const pick = (l: Lead, options: FunnelStatus[], onPick: (l: Lead, st: FunnelStatus) => void, fallback: FunnelStatus) => {
    const cur = l.funnel?.status ?? fallback;
    const opts = options.includes(cur) ? options : [cur, ...options];
    return (
      <Menu align="left" width={300} trigger={(t) => <button onClick={t} aria-label={`Status for ${l.name}`}><Badge tone={FS[cur].tone} dot>{FS[cur].label} ▾</Badge></button>}>
        {(close) => opts.map((st) => (
          <MenuItem key={st} checked={cur === st} onClick={() => { close(); onPick(l, st); }}>
            <div><div className="font-medium">{FS[st].label}</div><div className="text-[11.5px] text-muted">{FS[st].why}</div></div>
          </MenuItem>
        ))}
      </Menu>
    );
  };
  const more = (l: Lead, lost = true) => (
    <Menu width={190} trigger={(t) => <button onClick={t} aria-label="More" className="rounded-full p-2 text-muted hover:bg-field"><MoreHorizontal size={17} /></button>}>
      {(close) => <>
        <MenuItem icon={<Pencil size={15} />} onClick={() => { close(); setEdit(l); }}>Edit proposal</MenuItem>
        {(stage === "awareness" || stage === "interested") && <MenuItem icon={<FileText size={15} />} onClick={() => { close(); openQuote(l); }}>Edit quotation</MenuItem>}
        <MenuDivider />
        {lost && <MenuItem onClick={() => { close(); markLost(l); }}>Client said no → Lost</MenuItem>}
                <MenuItem danger icon={<Trash2 size={15} />} onClick={() => { close(); setDel(l); }}>Delete</MenuItem>
      </>}
    </Menu>
  );
  const quoteBadge = (l: Lead) => { const x = l.funnel?.quotation; return x?.status === "sent" ? <Badge tone="ok" dot>Sent</Badge> : <Badge tone="warn" dot>Not sent</Badge>; };

  const tabs = [
    ...STAGES.filter((st) => st !== "booking").map((st) => ({ value: st as FunnelStage | "booked", label: TITLES[st].title.replace("Funnel · ", ""), icon: TITLES[st].icon, count: inStage(st).length })),
    { value: "booked" as FunnelStage | "booked", label: "Booked", icon: <CalendarCheck size={16} />, count: s.projects.filter((p) => p.state === "active").length },
  ];
  const T = TITLES[stage];
  const showQuote = stage === "awareness" && tab === "quotation";

  return (
    <div className="pb-10 text-[#1C0D06]">
      <CloudboardLeadsHeader
        title={T.title}
        subtitle={T.sub}
        breadcrumbLabel={T.title}
        breadcrumbCount={list.length}
        icon={T.icon}
      />

      <div className="space-y-6 px-5 pt-6 sm:px-8">
        <LeadsSalesNav />

        <div className="space-y-4 rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
          <CloudboardPillTabs value={stage} onChange={go} tabs={tabs} />
          {stage === "awareness" && (
            <div>
              <CloudboardPillTabs
                value={tab}
                onChange={setTab}
                tabs={[
                  {
                    value: "clients",
                    label: "Clients",
                    icon: <Users size={15} />,
                    count: inStage("awareness").length,
                  },
                  {
                    value: "quotation",
                    label: "Quotation",
                    icon: <FileText size={15} />,
                    count: quoteList.length,
                  },
                ]}
              />
            </div>
          )}
          {stage === "interested" && (
            <div>
              <CloudboardPillTabs
                value={interestedTab}
                onChange={(v) => setInterestedTab(v as "waiting" | "not_interested" | "all")}
                tabs={[
                  {
                    value: "waiting",
                    label: "Waiting",
                    icon: <Clock size={15} />,
                    count: inStage("interested").filter(
                      (l) => (l.funnel?.status ?? "waiting") === "waiting"
                    ).length,
                  },
                  {
                    value: "not_interested",
                    label: "Not interested",
                    icon: <XCircle size={15} />,
                    count: inStage("interested").filter(
                      (l) => l.funnel?.status === "not_interested"
                    ).length,
                  },
                  {
                    value: "all",
                    label: "All Interested",
                    icon: <Users size={15} />,
                    count: inStage("interested").length,
                  },
                ]}
              />
            </div>
          )}

          <div className="relative">
            <Search
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5340]"
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name or phone…"
              className="h-[44px] w-full rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] pl-10 pr-4 text-[13px] font-medium text-[#1C0D06] placeholder:text-[#6E5340] outline-none transition focus:border-[#C48A5A] focus:bg-white"
            />
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3 text-xs text-[#1C0D06]">
            <Info size={15} className="mt-0.5 shrink-0 text-[#C48A5A]" />
            <div>
              {stage === "leads" && (
                <>
                  Call the client from your own phone, then update the status.{" "}
                  <b>Contacted</b> moves the client to <b>Awareness</b>;{" "}
                  <b>Not attended</b> keeps the client here.
                </>
              )}
              {stage === "awareness" && !showQuote && (
                <>
                  If the client asks for a quotation, choose{" "}
                  <b>Asked for quotation</b> — the client then appears in the{" "}
                  <b>Quotation</b> tab.
                </>
              )}
              {showQuote && (
                <>
                  Upload the quotation file and mark it <b>Sent</b> — the client
                  then moves to <b>Interested</b> automatically.
                </>
              )}
              {stage === "interested" && (
                <>
                  Track clients waiting on quotations or marked not interested.
                  Changing status to <b>Not interested</b> or <b>Waiting</b>{" "}
                  moves them to that section automatically.
                </>
              )}
              {stage === "booking" && (
                <>
                  Final stage. Set each client to <b>Waiting</b>,{" "}
                  <b>Not interested</b>, <b>Booked</b> or <b>Not booked</b>.
                </>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
        {(showQuote ? quoteList : stage === "interested" ? displayedInterested : list).length === 0 ? (
          <EmptyState icon={T.icon as React.ReactElement}
            title={showQuote ? "No quotation requests" : stage === "interested" ? (interestedTab === "waiting" ? "No clients in Waiting" : interestedTab === "not_interested" ? "No clients in Not interested" : "No clients here") : stage === "leads" ? "New enquiries show up here." : "Clients arrive here from the previous step."}
            text={showQuote ? "Set a client to “Asked for quotation” in the Clients tab." : stage === "interested" ? (interestedTab === "waiting" ? "Clients thinking / waiting on quotations will show up here." : interestedTab === "not_interested" ? "Clients who are not interested will appear here." : "Clients arrive here when quotation is sent.") : stage === "leads" ? "New enquiries show up here." : "Clients arrive here from the previous step."} />
        ) : (
          <div className="overflow-x-auto">
            {stage === "leads" && (
              <table className="w-full min-w-[780px] text-sm">
                <thead className="border-b border-line bg-page/50">
                  <tr>
                    <Th>Client Name</Th>
                    <Th>Event</Th>
                    <Th>Shoot Date</Th>
                    <Th>Status</Th>
                    <Th>Phone & WhatsApp</Th>
                    <Th className="text-right">Actions</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {list.map((l) => {
                    const ev = l.events[0];
                    return (
                      <tr key={l.id} className="hover:bg-page/60">
                        <Td>
                          <div className="flex items-center gap-3">
                            <Avatar name={l.name} />
                            <div className="min-w-0">
                              <div className="font-medium text-ink">{l.name}</div>
                              <div className="text-[11px] text-muted">{l.source} · {ago(l.createdAt)}</div>
                            </div>
                          </div>
                        </Td>
                        <Td>
                          <div className="font-medium text-ink">{ev?.name || l.occasion || "Event"}</div>
                          {ev?.venue && <div className="text-xs text-muted">{ev.venue}</div>}
                        </Td>
                        <Td>
                          <div className="text-sm font-medium text-ink">{ev?.date ? dShort(ev.date) : "—"}</div>
                        </Td>
                        <Td>{pick(l, LEAD_PICK, pickLead, "new")}</Td>
                        <Td>
                          <div className="flex items-center gap-2">
                            {l.phone ? (
                              <>
                                <a
                                  href={`tel:${l.phone}`}
                                  title={`Call ${l.name} (${phonePretty(l.phone)})`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-page text-muted transition-colors hover:border-brand hover:bg-brand/10 hover:text-brand"
                                >
                                  <Phone size={14} />
                                </a>
                                <a
                                  href={waLink(l.phone, `Hi ${l.name}, thanks for contacting ${s.brand.name}!`)}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={`WhatsApp ${l.name} (${phonePretty(l.phone)})`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-page text-ok transition-colors hover:border-ok hover:bg-ok/10"
                                >
                                  <MessageCircle size={15} />
                                </a>
                                <span className="text-xs text-muted tabular">{phonePretty(l.phone)}</span>
                              </>
                            ) : (
                              <span className="text-xs text-muted">—</span>
                            )}
                          </div>
                        </Td>
                        <Td className="text-right">
                          <Menu
                            width={200}
                            trigger={(t) => (
                              <button
                                onClick={t}
                                aria-label="Actions"
                                className="rounded-full p-2 text-muted hover:bg-field"
                              >
                                <MoreHorizontal size={17} />
                              </button>
                            )}
                          >
                            {(close) => (
                              <>
                                <MenuItem icon={<Pencil size={15} />} onClick={() => { close(); setEdit(l); }}>Edit proposal</MenuItem>
<MenuItem
                                  onClick={() => {
                                    close();
                                    markLost(l);
                                  }}
                                >
                                  Client said no → Lost
                                </MenuItem>
                                <MenuDivider />
                                <MenuItem
                                  danger
                                  icon={<Trash2 size={15} />}
                                  onClick={() => {
                                    close();
                                    setDel(l);
                                  }}
                                >
                                  Delete
                                </MenuItem>
                              </>
                            )}
                          </Menu>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {stage === "awareness" && !showQuote && (
              <table className="w-full min-w-[780px] text-sm">
                <thead className="border-b border-line bg-page/50">
                  <tr>
                    <Th>Client Name</Th>
                    <Th>Event</Th>
                    <Th>Shoot Date</Th>
                    <Th>Status</Th>
                    <Th>Phone & WhatsApp</Th>
                    <Th className="text-right">Actions</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {list.map((l) => {
                    const ev = l.events[0];
                    return (
                      <tr key={l.id} className="hover:bg-page/60">
                        <Td>
                          <div className="flex items-center gap-3">
                            <Avatar name={l.name} />
                            <div className="min-w-0">
                              <div className="font-medium text-ink">{l.name}</div>
                              <div className="text-[11px] text-muted">{l.source} · {ago(l.createdAt)}</div>
                            </div>
                          </div>
                        </Td>
                        <Td>
                          <div className="font-medium text-ink">{ev?.name || l.occasion || "Event"}</div>
                          {ev?.venue && <div className="text-xs text-muted">{ev.venue}</div>}
                        </Td>
                        <Td>
                          <div className="text-sm font-medium text-ink">{ev?.date ? dShort(ev.date) : "—"}</div>
                        </Td>
                        <Td>{pick(l, AWARE_PICK, pickAware, "not_asked")}</Td>
                        <Td>
                          <div className="flex items-center gap-2">
                            {l.phone ? (
                              <>
                                <a
                                  href={`tel:${l.phone}`}
                                  title={`Call ${l.name} (${phonePretty(l.phone)})`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-page text-muted transition-colors hover:border-brand hover:bg-brand/10 hover:text-brand"
                                >
                                  <Phone size={14} />
                                </a>
                                <a
                                  href={waLink(l.phone, `Hi ${l.name}, thanks for contacting ${s.brand.name}!`)}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={`WhatsApp ${l.name} (${phonePretty(l.phone)})`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-page text-ok transition-colors hover:border-ok hover:bg-ok/10"
                                >
                                  <MessageCircle size={15} />
                                </a>
                                <span className="text-xs text-muted tabular">{phonePretty(l.phone)}</span>
                              </>
                            ) : (
                              <span className="text-xs text-muted">—</span>
                            )}
                          </div>
                        </Td>
                        <Td className="text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={<FileText size={14} />}
                              onClick={() => {
                                pickAware(l, "asked_quote");
                                setTab("quotation");
                              }}
                            >
                              Quotation
                            </Button>
                            <Menu
                              width={200}
                              trigger={(t) => (
                                <button
                                  onClick={t}
                                  aria-label="Actions"
                                  className="rounded-full p-2 text-muted hover:bg-field"
                                >
                                  <MoreHorizontal size={17} />
                                </button>
                              )}
                            >
                              {(close) => (
                                <>
                                  <MenuItem icon={<Pencil size={15} />} onClick={() => { close(); setEdit(l); }}>Edit proposal</MenuItem>
<MenuItem
                                    onClick={() => {
                                      close();
                                      markLost(l);
                                    }}
                                  >
                                    Client said no → Lost
                                  </MenuItem>
                                  <MenuDivider />
                                  <MenuItem
                                    danger
                                    icon={<Trash2 size={15} />}
                                    onClick={() => {
                                      close();
                                      setDel(l);
                                    }}
                                  >
                                    Delete
                                  </MenuItem>
                                </>
                              )}
                            </Menu>
                          </div>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {showQuote && (
              <table className="w-full min-w-[820px] text-sm">
                <thead className="border-b border-line bg-page/50"><tr><Th>Client</Th><Th>Event</Th><Th>Quotation file</Th><Th className="text-right">Amount</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr></thead>
                <tbody className="divide-y divide-line">{quoteList.map((l) => { const x = l.funnel?.quotation; return (
                  <tr key={l.id} className="hover:bg-page/60">
                    <Td>{clientCell(l, x?.requestedAt ? `Asked ${ago(x.requestedAt)}` : undefined)}</Td>
                    <Td>{eventCell(l)}</Td>
                    <Td>{x?.fileUrl ? <a href={x.fileUrl} download={x.fileName} className="text-brand hover:underline">{x.fileName ?? "Quotation"}</a> : <span className="text-muted">No file</span>}</Td>
                    <Td className="text-right font-mono">{x?.amount ? rupee(x.amount) : "—"}</Td>
                    <Td>
                      <Menu align="left" width={220} trigger={(t) => <button onClick={t}>{quoteBadge(l)}</button>}>
                        {(close) => <>
                          <MenuItem checked={x?.status !== "sent"} onClick={() => { close(); setQuoteStatus(l, "not_sent"); }}>Not sent</MenuItem>
                          <MenuItem checked={x?.status === "sent"} onClick={() => { close(); setQuoteStatus(l, "sent"); }}>Sent → moves to Interested</MenuItem>
                        </>}
                      </Menu>
                    </Td>
                    <Td className="text-right"><div className="inline-flex items-center gap-1">
                      <Button size="sm" variant="secondary" icon={<Upload size={14} />} onClick={() => openQuote(l)}>{x?.fileUrl ? "Edit" : "Upload"}</Button>{more(l)}
                    </div></Td>
                  </tr>); })}
                </tbody>
              </table>
            )}

            {stage === "interested" && (
              <table className="w-full min-w-[960px] text-sm">
                <thead className="border-b border-line bg-page/50">
                  <tr>
                    <Th>Client Name</Th>
                    <Th>Event</Th>
                    <Th>Shoot Date</Th>
                    <Th className="text-right">Total</Th>
                    <Th className="text-right">Advance</Th>
                    <Th>Validity</Th>
                    <Th>Status</Th>
                    <Th className="text-right">Booking</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {displayedInterested.map((l) => {
                    const ev = l.events[0];
                    const x = l.funnel?.quotation;
                    const a = l.funnel?.advance;
                    const exp = !!x?.validUntil && x.validUntil < TODAY;
                    return (
                      <tr key={l.id} className="hover:bg-page/60">
                        <Td>{clientCell(l, x?.fileName)}</Td>
                        <Td>
                          <div className="font-medium text-ink">{ev?.name || l.occasion || "Event"}</div>
                          {ev?.venue && <div className="text-xs text-muted">{ev.venue}</div>}
                        </Td>
                        <Td>
                          <div className="text-sm font-medium text-ink">{ev?.date ? dShort(ev.date) : "—"}</div>
                        </Td>
                        <Td className="text-right font-mono font-semibold">{x?.amount ? rupee(x.amount) : "—"}</Td>
                        <Td className="text-right font-mono">
                          <button
                            onClick={() => {
                              setAdvEdit(l);
                              setAdvAmt(a?.amount ? String(a.amount) : "");
                            }}
                            className="font-semibold text-brand hover:underline"
                          >
                            {a?.amount ? rupee(a.amount) : "Set advance"}
                          </button>
                        </Td>
                        <Td>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium",
                              exp ? "border-warn/40 bg-warn-soft text-warn" : "border-line bg-field"
                            )}
                          >
                            <CalendarClock size={12} />
                            {!x?.validUntil ? "—" : exp ? `Expired ${dShort(x.validUntil)}` : `Until ${dShort(x.validUntil)}`}
                          </span>
                        </Td>
                        <Td>{pick(l, BOOK_PICK, pickInterested, "waiting")}</Td>
                        <Td className="text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button size="sm" icon={<CalendarCheck size={14} />} onClick={() => pickInterested(l, "booked")}>
                              Booked
                            </Button>
                            {more(l)}
                          </div>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {stage === "booking" && (
              <table className="w-full min-w-[820px] text-sm">
                <thead className="border-b border-line bg-page/50"><tr><Th>Client</Th><Th>Event & Shoot date</Th><Th className="text-right">Total</Th><Th className="text-right">Advance</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr></thead>
                <tbody className="divide-y divide-line">{list.map((l) => { const x = l.funnel?.quotation; const a = l.funnel?.advance; return (
                  <tr key={l.id} className={cn("hover:bg-page/60", l.funnel?.status === "booked" && "bg-ok-soft/30")}>
                    <Td>{clientCell(l, x?.fileName)}</Td>
                    <Td>{eventCell(l)}</Td>
                    <Td className="text-right font-mono font-semibold">{x?.amount ? rupee(x.amount) : "—"}</Td>
                    <Td className="text-right font-mono">{a?.amount ? `${rupee(a.amount)} · ${a.status === "paid" ? "Paid" : "Pending"}` : "—"}</Td>
                    <Td>{pick(l, BOOK_PICK, pickBooking, "waiting")}</Td>
                    <Td className="text-right">{more(l)}</Td>
                  </tr>); })}
                </tbody>
              </table>
            )}
          </div>
        )}
        </div>
      </div>

      <Modal open={!!quote} onClose={() => setQuote(null)} title={`Quotation — ${quote?.name ?? ""}`} width={480}
        footer={<><Button variant="secondary" onClick={() => saveQuote(false)}>Save (not sent)</Button><Button onClick={() => saveQuote(true)}>Mark Sent → Interested</Button></>}>
        <div className="space-y-3">
          <Field label="Quotation file (PDF / image)">
            <input type="file" accept=".pdf,image/*,.doc,.docx,.xls,.xlsx" onChange={(e) => onFile(e.target.files?.[0])} className="block w-full text-sm" />
            {qFile && <div className="mt-1 text-xs text-muted">Selected: {qFile.name}</div>}
          </Field>
          <Field label="Quotation amount (₹)"><Input type="number" value={qAmount} onChange={(e) => setQAmount(e.target.value)} placeholder="e.g. 85000" /></Field>
          <Field label="Valid until"><Input type="date" value={qValid} onChange={(e) => setQValid(e.target.value)} /></Field>
        </div>
      </Modal>

      <Modal open={!!advEdit} onClose={() => setAdvEdit(null)} title={`Advance — ${advEdit?.name ?? ""}`} width={400}
        footer={<><Button variant="secondary" onClick={() => setAdvEdit(null)}>Cancel</Button><Button onClick={() => { if (advEdit) setF(advEdit, { advance: { amount: Number(advAmt) || 0, status: advEdit.funnel?.advance?.status ?? "pending" } }, "Advance updated"); setAdvEdit(null); }}>Save</Button></>}>
        <Field label="Advance amount (₹)"><Input type="number" value={advAmt} onChange={(e) => setAdvAmt(e.target.value)} /></Field>
      </Modal>

      <LeadModal open={!!edit} onClose={() => setEdit(null)} lead={edit ?? undefined} />

      <Confirm open={!!del} onClose={() => setDel(null)} danger confirmLabel="Delete" title={`Delete ${del?.name}?`}
        text="The client is removed from Leads, Sales and the Funnel for good."
        onConfirm={() => { if (del) { s.deleteLead(del.id); toast("Client deleted"); } }} />
    </div>
  );
}

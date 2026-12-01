"use client";
import * as React from "react";
import Link from "next/link";
import {
  UserPlus,
  X,
  Flame,
  Thermometer,
  Snowflake,
  Plus,
  Trash2,
  MapPin,
  FileText,
  Phone,
  Mail,
  CalendarDays,
  Tag,
  Wallet,
  Sparkles,
  ArrowLeft,
  Download,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { budgetLabels, leadSources } from "@/lib/seed";
import { TODAY, cn, dShort, nowIso, phoneE164, rupee, uid } from "@/lib/format";
import { price } from "@/lib/pricing";
import { downloadQuotationPdf, getDefaultStudioTerms } from "@/lib/quotation-pdf";
import type {
  BudgetRange,
  Lead,
  LeadDetailStatus,
  LeadEvent,
  LeadFunnel,
  LeadPriority,
  LeadStatus,
} from "@/lib/types";
import { toast } from "./ui";

export const LEAD_DETAIL_STATUSES: LeadDetailStatus[] = [
  "New",
  "Contacted",
  "Quoted",
  "In Discussion",
  "Booking Confirmed",
  "Completed",
  "Lost",
  "Cancelled",
];

export function deriveDetailStatus(l?: Lead): LeadDetailStatus {
  if (!l) return "New";
  if (l.detailStatus) return l.detailStatus;
  if (l.funnel?.status === "complete") return "Completed";
  if (l.funnel?.status === "booked") return "Booking Confirmed";
  if (l.funnel?.status === "not_interested" || l.status === "lost") return "Lost";
  if (l.funnel?.status === "waiting") return "In Discussion";
  if (l.funnel?.status === "asked_quote" || l.funnel?.stage === "interested" || l.status === "proposal") return "Quoted";
  if (l.funnel?.stage === "awareness" || l.funnel?.status === "contacted" || l.status === "contacted") return "Contacted";
  return "New";
}

export function mapDetailStatusToPipeline(
  detailStatus: LeadDetailStatus,
  existingFunnel?: LeadFunnel
): { status: LeadStatus; funnel: LeadFunnel } {
  const base = existingFunnel ?? { stage: "leads" as const };
  const updatedAt = nowIso();
  switch (detailStatus) {
    case "New":
      return { status: "new", funnel: { ...base, stage: "leads", status: "new", updatedAt } };
    case "Contacted":
      return { status: "contacted", funnel: { ...base, stage: "awareness", status: "contacted", updatedAt } };
    case "Quoted":
      return { status: "proposal", funnel: { ...base, stage: "interested", status: "asked_quote", updatedAt } };
    case "In Discussion":
      return { status: "proposal", funnel: { ...base, stage: "interested", status: "waiting", updatedAt } };
    case "Booking Confirmed":
      return { status: "proposal", funnel: { ...base, stage: "booking", status: "booked", updatedAt } };
    case "Completed":
      return { status: "proposal", funnel: { ...base, stage: "booking", status: "complete", updatedAt } };
    case "Lost":
    case "Cancelled":
      return { status: "lost", funnel: { ...base, stage: "interested", status: "not_interested", updatedAt } };
  }
}

export function useDateConflict() {
  const projects = useStore((s) => s.projects);
  const blocks = useStore((s) => s.blocks);
  return React.useCallback((date?: string, ignoreProjectId?: string) => {
    if (!date) return null;
    if (date < TODAY) return "This date is in the past — please check";
    const block = blocks.find((b) => !b.memberId && b.start <= date && b.end >= date);
    if (block) return `Studio blocked on ${dShort(date)}: ${block.title}`;
    const n = projects.filter((p) => p.id !== ignoreProjectId && p.state !== "archived" && p.stage !== "cancelled").reduce((a, p) => a + p.events.filter((e) => e.date === date && !e.cancelled).length, 0);
    if (n) return `${dShort(date)} already has ${n} shoot${n > 1 ? "s" : ""} booked — that's fine, each shoot gets its own team`;
    return null;
  }, [projects, blocks]);
}

const empty = (): LeadEvent => ({ id: uid("le"), name: "", date: "", venue: "" });

export function LeadModal({
  open,
  onClose,
  lead,
  onCreated,
  defaultCampaign,
  defaultSource,
  defaultStatus,
  hideCampaign,
}: {
  open: boolean;
  onClose: () => void;
  lead?: Lead;
  onCreated?: (l: Lead) => void;
  defaultCampaign?: string;
  defaultSource?: string;
  defaultStatus?: LeadDetailStatus;
  hideCampaign?: boolean;
}) {
  const s = useStore();
  const conflict = useDateConflict();
  const liveLead = lead ? (s.leads.find((x) => x.id === lead.id) ?? lead) : undefined;

  const buildInitialState = React.useCallback(() => {
    const srcLead = liveLead;
    const firstEv = srcLead?.events?.[0];
    const lastEv = srcLead?.events && srcLead.events.length > 1 ? srcLead.events[srcLead.events.length - 1] : firstEv;
    return {
      name: srcLead?.name ?? "",
      phone: srcLead?.phone.replace(/^\+91/, "") ?? "",
      email: srcLead?.email ?? "",
      eventName: srcLead?.eventName ?? firstEv?.name ?? "",
      occasion: srcLead?.occasion || "Wedding",
      customOccasion: "",
      eventStartDate: srcLead?.eventStartDate ?? firstEv?.date ?? "",
      eventEndDate: srcLead?.eventEndDate ?? firstEv?.endDate ?? lastEv?.date ?? "",
      venue: srcLead?.venue ?? firstEv?.venue ?? srcLead?.address ?? "",
      city: srcLead?.city ?? "",
      guests: srcLead?.guests ?? "",
      budget: (srcLead?.budget ?? "flexible") as BudgetRange,
      budgetAmount: srcLead?.budgetAmount ?? "",
      services: srcLead?.services ?? "",
      priority: (srcLead?.priority ?? "warm") as LeadPriority,
      detailStatus: srcLead ? deriveDetailStatus(srcLead) : defaultStatus ?? "New",
      source: srcLead?.source ?? defaultSource ?? "Not specified",
      customSource: "",
      campaign: srcLead?.campaign ?? defaultCampaign ?? "Campaign 1",
      notes: srcLead?.notes ?? "",
      events: srcLead?.events?.length ? srcLead.events.map((e) => ({ ...e })) : [empty()],
      showExtraEvents: (srcLead?.events?.length ?? 0) > 1,
      customFieldsList: Object.entries(srcLead?.customFields ?? {}).map(([key, value]) => ({
        id: uid("cf"),
        key,
        value,
      })),
      address: srcLead?.address ?? "",
      referredBy: srcLead?.referredBy ?? "",
      alternatePhone: srcLead?.alternatePhone ?? "",
      referredByType: (srcLead?.referredByType ?? "team") as NonNullable<Lead["referredByType"]>,
      referredByLeadId: srcLead?.referredByLeadId ?? "",
      refQuery: "",
    };
  }, [liveLead, defaultCampaign, defaultSource, defaultStatus]);

  const [f, setF] = React.useState(buildInitialState);
  const [isEditing, setIsEditing] = React.useState(!lead);
  const [quickNotes, setQuickNotes] = React.useState(liveLead?.notes ?? "");

  React.useEffect(() => {
    if (open) {
      setF(buildInitialState());
      setIsEditing(!lead);
      setQuickNotes(liveLead?.notes ?? "");
    }
  }, [open, lead?.id]);

  React.useEffect(() => {
    setQuickNotes(liveLead?.notes ?? "");
  }, [liveLead?.notes]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);

    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyPaddingRight = body.style.paddingRight;
    const prevHtmlOverscroll = html.style.overscrollBehavior;

    const scrollbarWidth = window.innerWidth - html.clientWidth;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.paddingRight = prevBodyPaddingRight;
      html.style.overscrollBehavior = prevHtmlOverscroll;
    };
  }, [open, onClose]);

  if (!open) return null;

  const resolvedSource = f.source === "__custom__" ? f.customSource.trim() || "Other" : f.source;
  const resolvedOccasion = f.occasion === "__custom__" ? f.customOccasion.trim() || "Wedding" : f.occasion;

  const isNonAdSource =
    Boolean(hideCampaign) ||
    !resolvedSource ||
    resolvedSource === "Not specified" ||
    /web|inquiry|site|referral|walk|manual|phone|whatsapp|repeat|other|not specified/i.test(resolvedSource);

  const digits = f.phone.replace(/\D/g, "");
  const phoneErr =
    !f.phone
      ? null
      : /[^\d\s+-]/.test(f.phone)
      ? "Phone can contain numbers only"
      : digits.length !== 10
      ? "Enter a 10-digit mobile number"
      : null;

  const matchingLeads = s.leads.filter((l) => {
    if (l.id === lead?.id) return false;
    const nameMatch = f.name.trim().length >= 2 && l.name.toLowerCase().includes(f.name.trim().toLowerCase());
    const phoneMatch = digits.length >= 4 && l.phone.replace(/\D/g, "").includes(digits);
    return nameMatch || phoneMatch;
  });

  const emailErr = f.email && !/\S+@\S+\.\S+/.test(f.email) ? "Enter a valid email" : null;
  const valid = f.name.trim().length >= 2 && digits.length === 10 && !phoneErr && !emailErr;

  const setEv = (i: number, p: Partial<LeadEvent>) =>
    setF({ ...f, events: f.events.map((e, j) => (j === i ? { ...e, ...p } : e)) });

  const submit = () => {
    if (!valid) return;
    const primaryEvent: LeadEvent = {
      id: f.events[0]?.id || uid("le"),
      name: f.eventName.trim() || resolvedOccasion || "Wedding",
      date: f.eventStartDate || undefined,
      endDate: f.eventEndDate || undefined,
      venue: f.venue.trim() || undefined,
    };

    const extraEvents = f.showExtraEvents
      ? f.events.slice(1).filter((e) => e.name || e.date || e.endDate || e.venue)
      : [];

    const events = [primaryEvent, ...extraEvents]
      .filter((e) => e.name || e.date || e.endDate || e.venue)
      .map((e) => ({ ...e, date: e.date || undefined, endDate: e.endDate || undefined }));

    const customFields: Record<string, string> = {};
    for (const cf of f.customFieldsList) {
      const k = cf.key.trim();
      if (k) {
        customFields[k] = cf.value.trim();
      }
    }

    const pipelineMapped = mapDetailStatusToPipeline(f.detailStatus, lead?.funnel);

    const data: Omit<Lead, "id" | "createdAt" | "status"> & { status?: LeadStatus } = {
      name: f.name.trim(),
      phone: digits ? phoneE164(digits) : "",
      email: f.email.trim() || undefined,
      occasion: resolvedOccasion || "Wedding",
      eventName: f.eventName.trim() || undefined,
      eventStartDate: f.eventStartDate || undefined,
      eventEndDate: f.eventEndDate || undefined,
      venue: f.venue.trim() || undefined,
      guests: f.guests.trim() || undefined,
      budget: f.budget,
      budgetAmount: f.budgetAmount.trim() || undefined,
      services: f.services.trim() || undefined,
      priority: f.priority,
      detailStatus: f.detailStatus,
      source: resolvedSource === "Not specified" ? "Manual" : resolvedSource || "Manual",
      campaign: !hideCampaign ? f.campaign || defaultCampaign || "Campaign 1" : undefined,
      notes: f.notes.trim() || undefined,
      events: events.length ? events : [primaryEvent],
      address: f.venue.trim() || f.address.trim() || undefined,
      city: f.city.trim() || undefined,
      alternatePhone: f.alternatePhone.trim() || undefined,
      referredBy: /referral/i.test(resolvedSource) ? f.referredBy || "Others" : undefined,
      referredByType: /referral/i.test(resolvedSource) ? f.referredByType : undefined,
      referredByLeadId:
        /referral/i.test(resolvedSource) && f.referredByType === "client"
          ? f.referredByLeadId || undefined
          : undefined,
      customFields: Object.keys(customFields).length > 0 ? customFields : undefined,
      funnel: pipelineMapped.funnel,
    };

    if (liveLead) {
      s.patch("leads", liveLead.id, {
        ...data,
        status: pipelineMapped.status,
      });
      s.log("Leads", "Updated", `Updated enquiry for ${data.name}`, `/lead-list/${liveLead.id}`);
      toast("Lead updated");
      setIsEditing(false);
      return;
    } else {
      const created = s.createLead({
        ...data,
        timeline: [
          {
            id: uid("tl"),
            type: "created",
            title: "Lead created",
            subtitle: `Source: ${data.source}${data.eventName ? ` · ${data.eventName}` : ""}`,
            at: nowIso(),
          },
        ],
      });
      if (f.detailStatus !== "New") {
        s.patch("leads", created.id, {
          status: pipelineMapped.status,
          detailStatus: f.detailStatus,
          funnel: pipelineMapped.funnel,
        });
      }
      toast("Lead added");
      onCreated?.(created);
    }
    onClose();
  };

  const startConflict = conflict(f.eventStartDate);

  const fmtDMY = (isoStr?: string) => {
    if (!isoStr) return "—";
    const p = isoStr.slice(0, 10).split("-");
    return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : isoStr;
  };

  if (liveLead && !isEditing) {
    const viewStatus = deriveDetailStatus(liveLead);
    const viewEventType = liveLead.occasion || "Wedding";
    const viewEventName = liveLead.eventName || liveLead.events?.[0]?.name || viewEventType;
    const viewLocation =
      liveLead.venue ||
      liveLead.events?.[0]?.venue ||
      liveLead.city ||
      liveLead.address ||
      "Location not specified";
    const viewStartDate = liveLead.eventStartDate || liveLead.events?.[0]?.date || "";
    const viewEndDate =
      liveLead.eventEndDate ||
      (liveLead.events?.length > 1 ? liveLead.events[liveLead.events.length - 1]?.date : "") ||
      "";
    const viewPhoneDisplay = liveLead.phone
      ? `+91 ${liveLead.phone.replace(/^\+?91[\s-]?/, "").trim()}`
      : "—";
    const viewBudget = liveLead.budgetAmount
      ? rupee(Number(liveLead.budgetAmount) || 0)
      : budgetLabels[liveLead.budget] || "Flexible";
    const customEntries = Object.entries(liveLead.customFields ?? {});
    const linkedProp = s.proposals.find((pr) => pr.leadId === liveLead.id);
    const canCreateQuotation =
      viewStatus === "New" ||
      viewStatus === "Contacted" ||
      viewStatus === "In Discussion";
    const hasQuotation = Boolean(
      linkedProp ||
        liveLead.funnel?.quotation?.sentAt ||
        liveLead.funnel?.quotation?.fileUrl ||
        viewStatus === "Quoted" ||
        viewStatus === "Booking Confirmed" ||
        viewStatus === "Completed"
    );

    const handleDownloadQuotation = () => {
      if (liveLead.funnel?.quotation?.fileUrl && !linkedProp) {
        const a = document.createElement("a");
        a.href = liveLead.funnel.quotation.fileUrl;
        a.download = liveLead.funnel.quotation.fileName || `Quotation-${liveLead.name.replace(/\s+/g, "-")}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        toast("Quotation downloaded!");
        return;
      }

      if (linkedProp) {
        const proj = linkedProp.projectId
          ? s.projects.find((x) => x.id === linkedProp.projectId)
          : undefined;
        const v2 = linkedProp.builder?.v2;
        const evsForPdf =
          v2?.events && v2.events.length > 0
            ? v2.events
            : linkedProp.events.map((ev) => ({
                id: ev.id,
                name: ev.name,
                date: ev.date || "",
                venue: ev.venue,
                dayType: "full" as const,
                coverage: ev.crew.map((c) => ({
                  id: c.id,
                  roleId: c.roleId,
                  dayType: c.rateType === "single" ? ("half" as const) : ("full" as const),
                  qty: c.qty,
                  price: c.rate,
                })),
                slots: [],
              }));
        const prCalc = price(linkedProp);
        downloadQuotationPdf({
          number: linkedProp.number,
          date: linkedProp.createdAt.slice(0, 10) || TODAY,
          validUntil: linkedProp.validUntil || liveLead.funnel?.quotation?.validUntil,
          brand: s.brand,
          business: s.business,
          clientName: linkedProp.clientName,
          clientPhone: linkedProp.clientPhone || liveLead.phone,
          clientEmail: linkedProp.clientEmail || liveLead.email,
          occasion: linkedProp.builder?.occasion || liveLead.occasion || "Wedding",
          address: linkedProp.builder?.address || liveLead.address || liveLead.city,
          events: evsForPdf,
          roleNameOf: (roleId?: string, custom?: string) =>
            custom || s.crewRoles.find((r) => r.id === roleId)?.name || "Coverage",
          deliverables: proj?.deliverables ?? [],
          extras: v2?.extras ?? [],
          calcPrice: linkedProp.builder?.basePrice ?? prCalc.clientTotal,
          bufferAmt: 0,
          discount: linkedProp.discount || 0,
          subtotal: linkedProp.totalOverride ?? prCalc.clientTotal,
          gstAmt: prCalc.gstAmount,
          gstRate: linkedProp.gstPct || s.business.gstPct || 18,
          netPrice: prCalc.grandTotal,
          advanceAmt: linkedProp.builder?.advanceAmt ?? linkedProp.advance?.amount ?? 0,
          milestones: linkedProp.builder?.ms ?? [],
          terms: v2?.terms ?? getDefaultStudioTerms(),
        });
        toast(`Quotation ${linkedProp.number} PDF downloaded!`);
        return;
      }

      const quoteAmt =
        liveLead.funnel?.quotation?.amount ||
        (Number(liveLead.budgetAmount) || 0);
      const advAmt = liveLead.funnel?.advance?.amount || 0;
      const quoteNum = `QT-${liveLead.id.replace(/\W+/g, "").slice(-4).toUpperCase() || "0001"}`;
      const leadEvs =
        liveLead.events && liveLead.events.length > 0
          ? liveLead.events.map((ev) => ({
              id: ev.id,
              name: ev.name || viewEventName,
              date: ev.date || viewStartDate || "",
              venue: ev.venue || liveLead.venue || "",
              dayType: "full" as const,
              coverage: [],
              slots: [],
            }))
          : [
              {
                id: uid("pe"),
                name: viewEventName,
                date: viewStartDate || "",
                venue: liveLead.venue || "",
                dayType: "full" as const,
                coverage: [],
                slots: [],
              },
            ];

      downloadQuotationPdf({
        number: quoteNum,
        date:
          (liveLead.funnel?.quotation?.sentAt || liveLead.createdAt || TODAY).slice(0, 10),
        validUntil: liveLead.funnel?.quotation?.validUntil,
        brand: s.brand,
        business: s.business,
        clientName: liveLead.name,
        clientPhone: liveLead.phone,
        clientEmail: liveLead.email,
        occasion: liveLead.occasion || "Wedding",
        address: liveLead.address || liveLead.city,
        events: leadEvs,
        roleNameOf: (roleId?: string, custom?: string) =>
          custom || s.crewRoles.find((r) => r.id === roleId)?.name || "Coverage",
        deliverables: [],
        extras: [],
        calcPrice: quoteAmt,
        bufferAmt: 0,
        discount: 0,
        subtotal: quoteAmt,
        gstAmt: 0,
        gstRate: 0,
        netPrice: quoteAmt,
        advanceAmt: advAmt,
        milestones: [],
        terms: getDefaultStudioTerms(),
      });
      toast(`Quotation ${quoteNum} PDF downloaded!`);
    };

    return (
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center bg-black/25 px-4 py-8 backdrop-blur-[2px] sm:px-6 lg:pl-[104px]"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="flex max-h-[76vh] w-full max-w-[1220px] flex-col overflow-hidden rounded-[24px] border border-[rgb(var(--line))] bg-[rgb(var(--card))] shadow-[0_24px_60px_-14px_rgba(17,19,24,0.28)]">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[rgb(var(--line))] bg-white/45 px-6 py-4">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="truncate text-xl font-bold tracking-[-0.02em] text-[var(--omni-ink)]">
                  {liveLead.name}
                </h2>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
                    viewStatus === "Booking Confirmed" || viewStatus === "Completed"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : viewStatus === "Lost" || viewStatus === "Cancelled"
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : viewStatus === "Quoted" || viewStatus === "In Discussion"
                          ? "border-amber-200 bg-amber-50 text-amber-800"
                          : viewStatus === "Contacted"
                            ? "border-blue-200 bg-blue-50 text-blue-700"
                            : "border-purple-200 bg-purple-50 text-purple-700"
                  )}
                >
                  {viewStatus}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[13px] font-medium text-[var(--omni-muted)]">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8D1FE4]/25 bg-[#EFE7FA]/70 px-2.5 py-0.5 text-[12px] font-semibold text-[#7C3AED]">
                  <Sparkles size={12} />
                  <span>{viewEventType}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[var(--omni-ink)]">
                  <MapPin size={14} className="shrink-0 text-[#8D1FE4]" />
                  <span>{viewLocation}</span>
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {canCreateQuotation ? (
                <Link
                  href={`/projects/new?leadId=${liveLead.id}&step=requirements&returnTo=${encodeURIComponent("/lead-list")}`}
                  onClick={onClose}
                  className="omni-btn-dark inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition hover:opacity-95"
                >
                  <FileText size={14} />
                  <span>Create Quotation</span>
                </Link>
              ) : hasQuotation ? (
                <button
                  type="button"
                  onClick={handleDownloadQuotation}
                  className="omni-btn-dark inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition hover:opacity-95"
                >
                  <Download size={14} />
                  <span>Download Quotation</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[rgb(var(--line))] bg-black/[0.03] text-[var(--omni-muted)] transition hover:bg-black/[0.07] hover:text-[var(--omni-ink)]"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 py-5">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] p-4 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                  Client Info
                </div>

                <div className="space-y-2.5 text-[13px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                      <Phone size={13} />
                      Phone
                    </span>
                    {liveLead.phone ? (
                      <a
                        href={`tel:${liveLead.phone}`}
                        className="font-mono font-semibold text-[var(--omni-ink)] hover:text-[#8D1FE4] hover:underline"
                      >
                        {viewPhoneDisplay}
                      </a>
                    ) : (
                      <span className="text-[var(--omni-muted)]">—</span>
                    )}
                  </div>

                  {liveLead.alternatePhone && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="shrink-0 text-[var(--omni-muted)]">Alt Phone</span>
                      <span className="font-mono font-medium text-[var(--omni-ink)]">
                        {liveLead.alternatePhone}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                      <Mail size={13} />
                      Email
                    </span>
                    <span className="truncate font-medium text-[var(--omni-ink)]">
                      {liveLead.email || "—"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="shrink-0 text-[var(--omni-muted)]">City / Address</span>
                    <span className="text-right font-medium text-[var(--omni-ink)]">
                      {liveLead.address || liveLead.city || "—"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] p-4 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                  Event Details
                </div>

                <div className="space-y-2.5 text-[13px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="shrink-0 text-[var(--omni-muted)]">Event Name</span>
                    <span className="text-right font-semibold text-[var(--omni-ink)]">
                      {viewEventName}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                      <CalendarDays size={13} />
                      Event Date
                    </span>
                    <span className="font-mono font-semibold text-[var(--omni-ink)]">
                      {viewStartDate
                        ? viewEndDate && viewEndDate !== viewStartDate
                          ? `${fmtDMY(viewStartDate)} → ${fmtDMY(viewEndDate)}`
                          : fmtDMY(viewStartDate)
                        : "—"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                      <MapPin size={13} />
                      Venue
                    </span>
                    <span className="max-w-[200px] text-right font-medium text-[var(--omni-ink)]">
                      {liveLead.venue || liveLead.events?.[0]?.venue || "—"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] p-4 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                  Pipeline &amp; Tracking
                </div>

                <div className="space-y-2.5 text-[13px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                      <Tag size={13} />
                      Source / Campaign
                    </span>
                    <span className="text-right font-semibold text-[var(--omni-ink)]">
                      {liveLead.source || "Manual"}
                      {liveLead.campaign ? ` · ${liveLead.campaign}` : ""}
                    </span>
                  </div>

                  {liveLead.referredBy && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="shrink-0 text-[var(--omni-muted)]">Referred By</span>
                      <span className="font-medium text-[var(--omni-ink)]">
                        {liveLead.referredBy}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                      <Wallet size={13} />
                      Budget
                    </span>
                    <span className="font-mono font-semibold text-[var(--omni-ink)]">
                      {viewBudget}
                    </span>
                  </div>

                  {(viewStatus === "Lost" || viewStatus === "Cancelled") && liveLead.lostReason && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="shrink-0 text-[var(--omni-muted)]">Reason</span>
                      <span className="text-right font-medium text-rose-700">
                        {liveLead.lostReason}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {(() => {
              const followUpEntries: { date: string }[] = [];
              if (liveLead.followUps && liveLead.followUps.length > 0) {
                const sorted = [...liveLead.followUps].sort((a, b) =>
                  (a.date || a.doneAt || a.createdAt).localeCompare(
                    b.date || b.doneAt || b.createdAt
                  )
                );
                for (const fu of sorted) {
                  const d = fu.doneAt || fu.date || "";
                  if (d) followUpEntries.push({ date: d });
                }
                if (
                  liveLead.followUpAt &&
                  !followUpEntries.some(
                    (x) => x.date && x.date.slice(0, 10) === liveLead.followUpAt!.slice(0, 10)
                  )
                ) {
                  followUpEntries.push({ date: liveLead.followUpAt });
                }
              } else {
                if (liveLead.lastContactedAt) {
                  followUpEntries.push({ date: liveLead.lastContactedAt });
                }
                if (
                  liveLead.followUpAt &&
                  liveLead.followUpAt.slice(0, 10) !== liveLead.lastContactedAt?.slice(0, 10)
                ) {
                  followUpEntries.push({ date: liveLead.followUpAt });
                }
              }

              const quotationDate =
                liveLead.funnel?.quotation?.sentAt ||
                liveLead.funnel?.quotation?.requestedAt ||
                linkedProp?.sentAt ||
                linkedProp?.createdAt ||
                "";

              const bookedDate =
                linkedProp?.bookedAt ||
                liveLead.funnel?.advance?.date ||
                (liveLead.funnel?.status === "booked" || liveLead.funnel?.status === "complete"
                  ? liveLead.funnel?.updatedAt
                  : "") ||
                "";

              type TimelineStep = {
                id: string;
                label: string;
                date: string;
                tone?: "purple" | "emerald" | "amber" | "rose";
              };

              const steps: TimelineStep[] = [
                { id: "created", label: "Created", date: liveLead.createdAt || "", tone: "purple" },
                ...followUpEntries.map((fu, idx) => ({
                  id: `follow_${idx + 1}`,
                  label: `Follow-up ${idx + 1}`,
                  date: fu.date,
                  tone: "purple" as const,
                })),
              ];

              if (viewStatus === "Quoted") {
                steps.push({ id: "quotation", label: "Quotation", date: quotationDate, tone: "purple" });
              } else if (viewStatus === "In Discussion") {
                if (quotationDate) {
                  steps.push({ id: "quotation", label: "Quotation", date: quotationDate, tone: "purple" });
                }
                steps.push({
                  id: "in_discussion",
                  label: "In Discussion",
                  date: liveLead.funnel?.updatedAt || liveLead.lastContactedAt || "",
                  tone: "amber",
                });
              } else if (viewStatus === "Booking Confirmed") {
                steps.push({ id: "quotation", label: "Quotation", date: quotationDate, tone: "purple" });
                steps.push({ id: "booked", label: "Booked", date: bookedDate, tone: "emerald" });
              } else if (viewStatus === "Completed") {
                steps.push({ id: "quotation", label: "Quotation", date: quotationDate, tone: "purple" });
                steps.push({ id: "booked", label: "Booked", date: bookedDate, tone: "emerald" });
                steps.push({
                  id: "completed",
                  label: "Completed",
                  date: liveLead.funnel?.updatedAt || bookedDate,
                  tone: "emerald",
                });
              } else if (viewStatus === "Lost" || viewStatus === "Cancelled") {
                if (quotationDate) {
                  steps.push({ id: "quotation", label: "Quotation", date: quotationDate, tone: "purple" });
                }
                steps.push({
                  id: "closed_lost",
                  label: viewStatus,
                  date: liveLead.lostAt || liveLead.funnel?.updatedAt || "",
                  tone: "rose",
                });
              }

              return (
                <div className="rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] px-6 py-4">
                  <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                    Lead Timeline
                  </div>
                  <div className="overflow-x-auto">
                    <div className="relative flex w-full min-w-max items-center justify-between gap-10 px-6 pt-10 pb-1">
                      {steps.length > 1 && (
                        <div className="pointer-events-none absolute left-10 right-10 top-[47px] h-[2px] bg-[rgb(var(--line))]" />
                      )}

                      {steps.map((step) => {
                        const hasDate = Boolean(step.date);
                        return (
                          <div
                            key={step.id}
                            className="group/step relative z-10 flex cursor-pointer flex-col items-center gap-2"
                          >
                            <div className="pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#111318] px-2.5 py-1 font-mono text-[11px] font-semibold text-white opacity-0 shadow-md transition-all duration-150 group-hover/step:mb-2.5 group-hover/step:opacity-100">
                              {hasDate ? fmtDMY(step.date) : "Not set"}
                            </div>

                            <span
                              className={cn(
                                "flex h-4 w-4 items-center justify-center rounded-full border-2 transition-transform duration-150 group-hover/step:scale-125",
                                step.tone === "emerald" && hasDate
                                  ? "border-emerald-600 bg-emerald-600 shadow-[0_0_0_4px_rgba(16,185,129,0.16)]"
                                  : step.tone === "amber" && hasDate
                                    ? "border-amber-500 bg-amber-500 shadow-[0_0_0_4px_rgba(245,158,11,0.16)]"
                                    : step.tone === "rose" && hasDate
                                      ? "border-rose-500 bg-rose-500 shadow-[0_0_0_4px_rgba(244,63,94,0.16)]"
                                      : hasDate
                                        ? "border-[#8D1FE4] bg-[#8D1FE4] shadow-[0_0_0_4px_rgba(141,31,228,0.14)]"
                                        : "border-[rgb(var(--line))] bg-[rgb(var(--card))]"
                              )}
                            />

                            <span
                              className={cn(
                                "whitespace-nowrap text-[12px] font-semibold transition-colors group-hover/step:text-[#8D1FE4]",
                                step.tone === "emerald" && hasDate
                                  ? "text-emerald-700"
                                  : step.tone === "amber" && hasDate
                                    ? "text-amber-700"
                                    : step.tone === "rose" && hasDate
                                      ? "text-rose-700"
                                      : hasDate
                                        ? "text-[var(--omni-ink)]"
                                        : "text-[var(--omni-muted)]"
                              )}
                            >
                              {step.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] p-4 md:col-span-2">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                    Notes
                  </span>
                  {(viewStatus === "New" || viewStatus === "Contacted") &&
                    quickNotes.trim() !== (liveLead.notes ?? "").trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          s.patch("leads", liveLead.id, {
                            notes: quickNotes.trim() || undefined,
                          });
                          toast("Notes saved");
                        }}
                        className="omni-btn-dark inline-flex h-7 items-center rounded-full px-3 text-[11px] font-semibold transition hover:opacity-95"
                      >
                        Save Note
                      </button>
                    )}
                </div>
                {viewStatus === "New" || viewStatus === "Contacted" ? (
                  <textarea
                    rows={3}
                    value={quickNotes}
                    onChange={(e) => setQuickNotes(e.target.value)}
                    placeholder="Type notes about this lead..."
                    className="w-full resize-none rounded-xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] px-3 py-2 text-[13px] leading-relaxed text-[var(--omni-ink)] outline-none transition focus:border-[#8D1FE4]/60"
                  />
                ) : (
                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--omni-ink)]">
                    {liveLead.notes || "No notes added."}
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] p-4">
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                  Additional Details
                </div>
                {customEntries.length > 0 ? (
                  <div className="space-y-1.5 text-[13px]">
                    {customEntries.map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between gap-2">
                        <span className="text-[var(--omni-muted)]">{k}</span>
                        <span className="font-medium text-[var(--omni-ink)]">{v}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--omni-muted)]">
                    No custom fields added.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overscroll-contain bg-black/25 px-4 py-8 backdrop-blur-[2px] sm:px-6 lg:pl-[104px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[76vh] w-full max-w-[1220px] flex-col overflow-hidden rounded-[24px] border border-[rgb(var(--line))] bg-[rgb(var(--card))] shadow-[0_24px_60px_-14px_rgba(17,19,24,0.28)]">
        <div className="flex items-center justify-between border-b border-[rgb(var(--line))] bg-white/45 px-6 py-3.5">
          <div className="flex items-center gap-2.5">
            {liveLead && (
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="omni-pill inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/40"
              >
                <ArrowLeft size={14} />
                <span>Back</span>
              </button>
            )}
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-brand">
              <UserPlus size={16} />
            </div>
            <h2 className="text-[15px] font-bold text-ink">{liveLead ? "Edit Lead" : "Add Lead"}</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-field/60 text-muted transition hover:bg-field hover:text-ink"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-6 py-4">
          {(!lead || matchingLeads.length > 0) && (
            <div className="rounded-2xl border border-line bg-page/50 px-4 py-2.5 text-center shadow-2xs">
              {matchingLeads.length === 0 ? (
                <p className="text-xs text-muted">Start typing a name or phone number.</p>
              ) : (
                <div className="space-y-1.5 text-left">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-warn">
                    Existing lead match found ({matchingLeads.length})
                  </div>
                  {matchingLeads.slice(0, 3).map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-xl border border-line bg-card px-3 py-1.5 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-ink">{m.name}</span>{" "}
                        <span className="text-muted">· {m.phone}</span>
                      </div>
                      <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10.5px] font-semibold text-brand">
                        {deriveDetailStatus(m)} · {m.source}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Name</label>
              <input
                autoFocus
                value={f.name}
                maxLength={100}
                onChange={(e) => setF({ ...f, name: e.target.value })}
                placeholder="Client name"
                className="h-11 w-full rounded-xl border border-line bg-page/40 px-3.5 text-sm text-ink outline-none transition focus:border-brand focus:bg-card"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Phone</label>
              <input
                inputMode="tel"
                value={f.phone}
                onChange={(e) => setF({ ...f, phone: e.target.value })}
                placeholder="9876543210"
                className={cn(
                  "h-11 w-full rounded-xl border bg-page/40 px-3.5 text-sm text-ink outline-none transition focus:bg-card",
                  phoneErr ? "border-bad focus:border-bad" : "border-line focus:border-brand"
                )}
              />
              {phoneErr && <p className="mt-1 text-[11px] text-bad">{phoneErr}</p>}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Event Name</label>
              <input
                value={f.eventName}
                onChange={(e) => setF({ ...f, eventName: e.target.value })}
                placeholder="Riya & Arjun's Wedding"
                className="h-11 w-full rounded-xl border border-line bg-page/40 px-3.5 text-sm text-ink outline-none transition focus:border-brand focus:bg-card"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Event Type</label>
              <select
                value={f.occasion}
                onChange={(e) => setF({ ...f, occasion: e.target.value })}
                className="h-11 w-full rounded-xl border border-line bg-page/40 px-3.5 text-sm text-ink outline-none transition focus:border-brand focus:bg-card"
              >
                <option value="Wedding">Wedding</option>
                <option value="Reception">Reception</option>
                <option value="Engagement">Engagement</option>
                <option value="Pre-Wedding">Pre-Wedding</option>
                <option value="Baby Shower">Baby Shower</option>
                <option value="Birthday">Birthday</option>
                <option value="Maternity">Maternity</option>
                <option value="Corporate">Corporate</option>
                <option value="Ear Piercing / Puberty">Ear Piercing / Puberty</option>
                {s.eventTypes
                  .filter(
                    (et) =>
                      ![
                        "Wedding",
                        "Reception",
                        "Engagement",
                        "Pre-Wedding",
                        "Baby Shower",
                        "Birthday",
                        "Maternity",
                        "Corporate",
                      ].includes(et.name)
                  )
                  .map((et) => (
                    <option key={et.id} value={et.name}>
                      {et.name}
                    </option>
                  ))}
                <option value="__custom__">+ Other / Custom Event Type...</option>
              </select>
              {f.occasion === "__custom__" && (
                <input
                  value={f.customOccasion}
                  onChange={(e) => setF({ ...f, customOccasion: e.target.value })}
                  placeholder="Type custom event type..."
                  className="mt-2 h-10 w-full rounded-xl border border-brand bg-card px-3.5 text-xs text-ink outline-none"
                />
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Event Start Date</label>
              <input
                type="date"
                value={f.eventStartDate}
                onChange={(e) =>
                  setF({
                    ...f,
                    eventStartDate: e.target.value,
                    eventEndDate: f.eventEndDate || e.target.value,
                  })
                }
                className="h-11 w-full rounded-xl border border-line bg-page/40 px-3.5 text-sm text-ink outline-none transition focus:border-brand focus:bg-card"
              />
              {startConflict && (
                <p className="mt-1 text-[11px] text-warn">{startConflict}</p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Event End Date</label>
              <input
                type="date"
                value={f.eventEndDate}
                min={f.eventStartDate || undefined}
                onChange={(e) => setF({ ...f, eventEndDate: e.target.value })}
                className="h-11 w-full rounded-xl border border-line bg-page/40 px-3.5 text-sm text-ink outline-none transition focus:border-brand focus:bg-card"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="block text-xs font-semibold text-sub">Venue</label>
              <button
                type="button"
                onClick={() =>
                  setF({
                    ...f,
                    showExtraEvents: !f.showExtraEvents,
                    events: f.events.length < 2 ? [...f.events, empty()] : f.events,
                  })
                }
                className="text-[11px] font-semibold text-brand hover:underline"
              >
                {f.showExtraEvents ? "Hide extra shoot days" : "+ Add multiple shoot days"}
              </button>
            </div>
            <input
              value={f.venue}
              onChange={(e) => setF({ ...f, venue: e.target.value })}
              placeholder="Venue / city"
              className="h-11 w-full rounded-xl border border-line bg-page/40 px-3.5 text-sm text-ink outline-none transition focus:border-brand focus:bg-card"
            />
          </div>

          {f.showExtraEvents && (
            <div className="space-y-3 rounded-2xl border border-line bg-page/40 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sub">Additional Shoot Days</span>
                <button
                  type="button"
                  onClick={() => setF({ ...f, events: [...f.events, empty()] })}
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-card px-2.5 py-1 text-xs font-semibold text-ink hover:bg-field"
                >
                  <Plus size={12} /> Add Event Day
                </button>
              </div>
              {f.events.slice(1).map((e, idx) => {
                const i = idx + 1;
                return (
                  <div key={e.id} className="space-y-2 rounded-xl border border-line bg-card p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-brand">
                        Shoot Day {i + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => setF({ ...f, events: f.events.filter((_, j) => j !== i) })}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted hover:bg-bad-soft hover:text-bad"
                      >
                        <Trash2 size={12} /> Remove
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[10.5px] font-semibold text-muted">Event Name</label>
                        <input
                          value={e.name}
                          onChange={(x) => setEv(i, { name: x.target.value })}
                          placeholder={`Day ${i + 1} Event Name (e.g. Reception)`}
                          className="h-9 w-full rounded-lg border border-line bg-page/40 px-3 text-xs text-ink outline-none focus:border-brand"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10.5px] font-semibold text-muted">Venue</label>
                        <input
                          value={e.venue ?? ""}
                          onChange={(x) => setEv(i, { venue: x.target.value })}
                          placeholder="Venue / hall / city"
                          className="h-9 w-full rounded-lg border border-line bg-page/40 px-3 text-xs text-ink outline-none focus:border-brand"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10.5px] font-semibold text-muted">Start Date</label>
                        <input
                          type="date"
                          value={e.date ?? ""}
                          onChange={(x) =>
                            setEv(i, {
                              date: x.target.value,
                              endDate: e.endDate || x.target.value,
                            })
                          }
                          className="h-9 w-full rounded-lg border border-line bg-page/40 px-3 text-xs text-ink outline-none focus:border-brand"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10.5px] font-semibold text-muted">End Date</label>
                        <input
                          type="date"
                          value={e.endDate ?? ""}
                          min={e.date || undefined}
                          onChange={(x) => setEv(i, { endDate: x.target.value })}
                          className="h-9 w-full rounded-lg border border-line bg-page/40 px-3 text-xs text-ink outline-none focus:border-brand"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Source</label>
              <select
                value={f.source}
                onChange={(e) => setF({ ...f, source: e.target.value })}
                className="h-11 w-full rounded-xl border border-line bg-page/40 px-3.5 text-sm text-ink outline-none transition focus:border-brand focus:bg-card"
              >
                <option value="Not specified">Not specified</option>
                {leadSources.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
                <option value="Meta Ads">Meta Ads</option>
                <option value="Google Ads">Google Ads</option>
                <option value="Website Ads">Website Ads</option>
                <option value="Manual">Manual</option>
                <option value="__custom__">+ Other / Custom Source...</option>
              </select>
              {f.source === "__custom__" && (
                <input
                  value={f.customSource}
                  onChange={(e) => setF({ ...f, customSource: e.target.value })}
                  placeholder="Type custom lead source..."
                  className="mt-2 h-10 w-full rounded-xl border border-brand bg-card px-3.5 text-xs text-ink outline-none"
                />
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Status</label>
              <select
                value={f.detailStatus}
                onChange={(e) => setF({ ...f, detailStatus: e.target.value as LeadDetailStatus })}
                className="h-11 w-full rounded-xl border border-line bg-page/40 px-3.5 text-sm text-ink outline-none transition focus:border-brand focus:bg-card"
              >
                {LEAD_DETAIL_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!isNonAdSource && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">Campaign</label>
              <input
                list="campaign-options"
                value={f.campaign}
                onChange={(e) => setF({ ...f, campaign: e.target.value })}
                placeholder="e.g. Campaign 1"
                className="h-11 w-full rounded-xl border border-line bg-page/40 px-3.5 text-sm text-ink outline-none transition focus:border-brand focus:bg-card"
              />
              <datalist id="campaign-options">
                <option value="Campaign 1" />
                <option value="Campaign 2" />
                <option value="Campaign 3" />
              </datalist>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-sub">Notes</label>
            <textarea
              value={f.notes}
              onChange={(e) => setF({ ...f, notes: e.target.value })}
              placeholder="Anything worth remembering about this lead..."
              rows={3}
              className="w-full rounded-2xl border border-line bg-page/40 p-3.5 text-sm text-ink outline-none transition focus:border-brand focus:bg-card"
            />
          </div>

          <div className="space-y-2.5 rounded-2xl border border-line bg-page/40 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-sub">Custom Fields</span>
              <button
                type="button"
                onClick={() =>
                  setF({
                    ...f,
                    customFieldsList: [
                      ...f.customFieldsList,
                      { id: uid("cf"), key: "", value: "" },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-brand/40 bg-brand-soft/40 px-2.5 py-1 text-xs font-semibold text-brand hover:bg-brand-soft"
              >
                <Plus size={12} /> Add New Field
              </button>
            </div>

            {f.customFieldsList.length === 0 ? (
              <p className="text-[11px] text-muted">
                Click &quot;+ Add New Field&quot; to add custom fields (saved directly to Lead Details).
              </p>
            ) : (
              <div className="space-y-2">
                {f.customFieldsList.map((cf, idx) => (
                  <div key={cf.id} className="grid grid-cols-[1fr_1.2fr_auto] items-center gap-2">
                    <input
                      value={cf.key}
                      onChange={(e) =>
                        setF({
                          ...f,
                          customFieldsList: f.customFieldsList.map((item, k) =>
                            k === idx ? { ...item, key: e.target.value } : item
                          ),
                        })
                      }
                      placeholder="Field Name (e.g. Bride Name)"
                      className="h-9 rounded-lg border border-line bg-card px-3 text-xs font-semibold text-ink outline-none focus:border-brand"
                    />
                    <input
                      value={cf.value}
                      onChange={(e) =>
                        setF({
                          ...f,
                          customFieldsList: f.customFieldsList.map((item, k) =>
                            k === idx ? { ...item, value: e.target.value } : item
                          ),
                        })
                      }
                      placeholder="Field Value"
                      className="h-9 rounded-lg border border-line bg-card px-3 text-xs text-ink outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setF({
                          ...f,
                          customFieldsList: f.customFieldsList.filter((_, k) => k !== idx),
                        })
                      }
                      className="p-1.5 text-muted hover:text-bad"
                      title="Remove field"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[rgb(var(--line))] bg-[rgb(var(--card))] px-6 py-3.5">
          <button
            type="button"
            disabled={!valid}
            onClick={submit}
            className="omni-btn-dark inline-flex h-10 items-center justify-center rounded-full px-7 text-xs font-bold transition hover:opacity-95 disabled:opacity-40"
          >
            {lead ? "Save" : "Add Lead"}
          </button>
        </div>
      </div>
    </div>
  );
}

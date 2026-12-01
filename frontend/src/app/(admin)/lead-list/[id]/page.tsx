"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Phone,
  MessageCircle,
  Share2,
  Bell,
  Check,
  Calendar,
  Clock,
  Trash2,
  Pencil,
  FileText,
  CalendarCheck,
  ArrowRight,
  Flame,
  Thermometer,
  Snowflake,
  MapPin,
  Plus,
  ChevronDown,
  Mail,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { price } from "@/lib/pricing";
import { budgetLabels } from "@/lib/seed";
import { TODAY, addDays, cn, dShort, nowIso, phonePretty, rupee, uid, waLink } from "@/lib/format";
import type {
  Lead,
  LeadDetailStatus,
  LeadEvent,
  LeadFollowUp,
  LeadPriority,
  LeadTimelineItem,
} from "@/lib/types";
import {
  LEAD_DETAIL_STATUSES,
  LeadModal,
  deriveDetailStatus,
  mapDetailStatusToPipeline,
} from "@/components/lead-modal";
import {
  CloudboardLeadsHeader,
  CloudboardPillTabs,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/leads-sales-nav";
import { toast } from "@/components/ui";

function formatDDMMYYYY(isoDate?: string): string {
  if (!isoDate) return "—";
  const clean = isoDate.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function formatShortDayDate(isoDate: string): string {
  const d = new Date(isoDate + "T00:00:00");
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function formatFollowUpWhen(date: string, time?: string, noSpecificTime?: boolean): string {
  let dayLabel = formatDDMMYYYY(date);
  if (date === TODAY) dayLabel = "Today";
  else if (date === addDays(TODAY, 1)) dayLabel = "Tomorrow";
  else dayLabel = dShort(date);

  if (noSpecificTime || !time) return dayLabel;
  return `${dayLabel} · ${time.toLowerCase()}`;
}

export default function LeadDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const s = useStore();

  const lead = s.leads.find((l) => l.id === params.id);

  const [activeTab, setActiveTab] = React.useState<"timeline" | "followups" | "details">("followups");
  const [editModalOpen, setEditModalOpen] = React.useState(false);
  const [inlineEditing, setInlineEditing] = React.useState(false);

  // Follow-up scheduler form state
  const [fuType, setFuType] = React.useState<LeadFollowUp["type"]>("Call");
  const [fuDate, setFuDate] = React.useState<string>(addDays(TODAY, 1));
  const [fuTime, setFuTime] = React.useState<string>("11:00 AM");
  const [fuNoTime, setFuNoTime] = React.useState<boolean>(false);
  const [fuNote, setFuNote] = React.useState<string>("");

  // Reschedule popover state
  const [rescheduleId, setRescheduleId] = React.useState<string | null>(null);
  const [reschedDate, setReschedDate] = React.useState<string>(addDays(TODAY, 1));
  const [reschedTime, setReschedTime] = React.useState<string>("11:00 AM");
  const [reschedPreset, setReschedPreset] = React.useState<"tomorrow" | "3days" | "nextweek" | "custom">("tomorrow");

  // Timeline quick note state
  const [newNote, setNewNote] = React.useState("");
  const [callOutcome, setCallOutcome] = React.useState<"answered" | "not_reachable" | "call_back">("answered");

  // Inline details edit state
  const [detailsDraft, setDetailsDraft] = React.useState<{
    name: string;
    phone: string;
    email: string;
    city: string;
    eventName: string;
    occasion: string;
    eventStartDate: string;
    eventEndDate: string;
    venue: string;
    guests: string;
    budgetAmount: string;
    services: string;
    source: string;
    campaign: string;
    referredBy: string;
    notes: string;
    extraEvents: LeadEvent[];
    customFieldsList: { id: string; key: string; value: string }[];
  }>({
    name: "",
    phone: "",
    email: "",
    city: "",
    eventName: "",
    occasion: "",
    eventStartDate: "",
    eventEndDate: "",
    venue: "",
    guests: "",
    budgetAmount: "",
    services: "",
    source: "",
    campaign: "",
    referredBy: "",
    notes: "",
    extraEvents: [],
    customFieldsList: [],
  });

  // Quick "+ Add New Field" composer directly in Details view
  const [addingCustomField, setAddingCustomField] = React.useState(false);
  const [newFieldName, setNewFieldName] = React.useState("");
  const [newFieldValue, setNewFieldValue] = React.useState("");

  // Quick "+ Add New Event" composer directly in Details view
  const [addingNewEvent, setAddingNewEvent] = React.useState(false);
  const [newEvName, setNewEvName] = React.useState("");
  const [newEvStartDate, setNewEvStartDate] = React.useState("");
  const [newEvEndDate, setNewEvEndDate] = React.useState("");
  const [newEvVenue, setNewEvVenue] = React.useState("");

  React.useEffect(() => {
    if (!lead) return;
    const ev = lead.events?.[0];
    setDetailsDraft({
      name: lead.name || "",
      phone: lead.phone || "",
      email: lead.email || "",
      city: lead.city || "",
      eventName: lead.eventName || ev?.name || "",
      occasion: lead.occasion || "Wedding",
      eventStartDate: lead.eventStartDate || ev?.date || "",
      eventEndDate: lead.eventEndDate || ev?.endDate || "",
      venue: lead.venue || ev?.venue || lead.address || "",
      guests: lead.guests || "",
      budgetAmount: lead.budgetAmount || (lead.budget ? budgetLabels[lead.budget] : ""),
      services: lead.services || "",
      source: lead.source || "",
      campaign: lead.campaign || "",
      referredBy: lead.referredBy || "",
      notes: lead.notes || "",
      extraEvents: (lead.events ?? []).slice(1).map((e) => ({ ...e })),
      customFieldsList: Object.entries(lead.customFields ?? {}).map(([key, value]) => ({
        id: uid("cf"),
        key,
        value,
      })),
    });
  }, [lead]);

  if (!lead) {
    return (
      <div className="mx-auto max-w-4xl py-12 text-center">
        <p className="text-base font-semibold text-ink">Lead not found</p>
        <p className="mt-1 text-sm text-muted">This lead may have been removed.</p>
        <Link
          href="/lead-list"
          className="mt-4 inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-xs font-semibold text-white"
        >
          <ArrowLeft size={14} /> Back to Leads
        </Link>
      </div>
    );
  }

  const currentStatus = deriveDetailStatus(lead);
  const currentPriority: LeadPriority = lead.priority ?? "warm";
  const firstEvent = lead.events?.[0];
  const displayEventName = lead.eventName || firstEvent?.name || lead.occasion || "Event";
  const displayEventDate = lead.eventStartDate || firstEvent?.date || "";
  const displayVenue = lead.venue || firstEvent?.venue || lead.city || lead.address || "—";

  // Linked quotation & booking
  const linkedProposal = s.proposals.find(
    (pr) =>
      pr.leadId === lead.id ||
      (lead.phone && pr.clientPhone && pr.clientPhone.replace(/\D/g, "") === lead.phone.replace(/\D/g, ""))
  );
  const linkedProject = s.projects.find((p) => p.leadId === lead.id);

  // Build follow-ups list (combining lead.followUps + legacy lead.followUpAt if no followUps array exists yet)
  const followUps: LeadFollowUp[] = React.useMemo(() => {
    if (lead.followUps && lead.followUps.length > 0) {
      return lead.followUps;
    }
    if (lead.followUpAt) {
      return [
        {
          id: "fu_legacy",
          type: "Call",
          date: lead.followUpAt,
          time: "11:00 AM",
          note: "Follow-up call",
          done: false,
          createdAt: lead.createdAt,
        },
      ];
    }
    return [];
  }, [lead.followUps, lead.followUpAt, lead.createdAt]);

  const upcomingFollowUps = followUps
    .filter((f) => !f.done)
    .sort((a, b) => a.date.localeCompare(b.date));
  const completedFollowUps = followUps
    .filter((f) => f.done)
    .sort((a, b) => (b.doneAt || b.date).localeCompare(a.doneAt || a.date));

  const nextFollowUp = upcomingFollowUps[0];

  // Build combined timeline items
  const timelineItems: LeadTimelineItem[] = React.useMemo(() => {
    const items: LeadTimelineItem[] = [...(lead.timeline ?? [])];

    // Add call logs
    for (const c of lead.callLog ?? []) {
      items.push({
        id: `call_${c.id}`,
        type: "call",
        title: `Call (${c.outcome.replace("_", " ")})`,
        subtitle: c.note,
        at: c.at,
        by: c.by,
      });
    }

    // Add repeat enquiries
    for (const enq of lead.enquiries ?? []) {
      items.push({
        id: `enq_${enq.id}`,
        type: "note",
        title: `Repeat enquiry via ${enq.source}`,
        subtitle: `${enq.campaign ? `${enq.campaign} · ` : ""}${enq.notes || ""}`,
        at: enq.at,
      });
    }

    // Always ensure "Lead created" is present
    if (!items.some((i) => i.type === "created")) {
      items.push({
        id: "tl_created",
        type: "created",
        title: "Lead created",
        subtitle: `Source: ${lead.source || "Manual"}${displayEventName ? ` · ${displayEventName}` : ""}`,
        at: lead.createdAt,
      });
    }

    return items.sort((a, b) => b.at.localeCompare(a.at));
  }, [lead.timeline, lead.callLog, lead.enquiries, lead.createdAt, lead.source, displayEventName]);

  const appendTimeline = (entry: Omit<LeadTimelineItem, "id" | "at">) => {
    const item: LeadTimelineItem = {
      id: uid("tl"),
      at: nowIso(),
      ...entry,
    };
    return [item, ...(lead.timeline ?? [])];
  };

  // Update Status handler
  const handleStatusChange = (newStatus: LeadDetailStatus) => {
    const mapped = mapDetailStatusToPipeline(newStatus, lead.funnel);
    s.patch("leads", lead.id, {
      detailStatus: newStatus,
      status: mapped.status,
      funnel: mapped.funnel,
      lastContactedAt: newStatus !== "New" ? lead.lastContactedAt || nowIso() : lead.lastContactedAt,
      timeline: appendTimeline({
        type: "status",
        title: `Status changed to ${newStatus}`,
        subtitle: `Pipeline updated automatically`,
      }),
    });
    if (linkedProposal) {
      if (newStatus === "Booking Confirmed" || newStatus === "Completed") {
        s.bookProposal(linkedProposal.id);
      } else if (linkedProposal.status === "booked") {
        s.patch("proposals", linkedProposal.id, { status: "sent" });
      }
    }
    toast(`Status updated to ${newStatus}`);
  };

  // Update Priority handler
  const handlePriorityChange = (p: LeadPriority) => {
    s.patch("leads", lead.id, { priority: p });
    toast(`Priority set to ${p.toUpperCase()}`);
  };

  // Schedule a new follow-up
  const handleScheduleFollowUp = () => {
    if (!fuDate) {
      toast("Please pick a follow-up date", "bad");
      return;
    }
    const newFu: LeadFollowUp = {
      id: uid("fu"),
      type: fuType,
      date: fuDate,
      time: fuNoTime ? undefined : fuTime || "11:00 AM",
      noSpecificTime: fuNoTime,
      note: fuNote.trim() || undefined,
      done: false,
      createdAt: nowIso(),
    };
    const nextList = [...followUps, newFu];
    s.patch("leads", lead.id, {
      followUps: nextList,
      followUpAt: fuDate,
      timeline: appendTimeline({
        type: "followup",
        title: `Scheduled ${fuType} follow-up`,
        subtitle: `${formatFollowUpWhen(fuDate, newFu.time, fuNoTime)}${fuNote.trim() ? ` — ${fuNote.trim()}` : ""}`,
      }),
    });
    setFuNote("");
    toast("Follow-up scheduled");
  };

  // Complete a follow-up
  const handleCompleteFollowUp = (fuId: string) => {
    const target = followUps.find((f) => f.id === fuId);
    const updated = followUps.map((f) =>
      f.id === fuId ? { ...f, done: true, doneAt: nowIso() } : f
    );
    const remainingUpcoming = updated.filter((f) => !f.done).sort((a, b) => a.date.localeCompare(b.date));
    s.patch("leads", lead.id, {
      followUps: updated,
      followUpAt: remainingUpcoming[0]?.date,
      lastContactedAt: nowIso(),
      timeline: appendTimeline({
        type: "followup",
        title: `Completed ${target?.type || "Call"} follow-up`,
        subtitle: target?.note || undefined,
      }),
    });
    toast("Follow-up marked as Done!");
  };

  // Delete a follow-up
  const handleDeleteFollowUp = (fuId: string) => {
    const updated = followUps.filter((f) => f.id !== fuId);
    const remainingUpcoming = updated.filter((f) => !f.done).sort((a, b) => a.date.localeCompare(b.date));
    s.patch("leads", lead.id, {
      followUps: updated,
      followUpAt: remainingUpcoming[0]?.date,
    });
    toast("Follow-up removed");
  };

  // Move / Reschedule a follow-up
  const handleMoveFollowUp = (fuId: string, newDate: string, newTime?: string) => {
    const updated = followUps.map((f) =>
      f.id === fuId
        ? { ...f, date: newDate, time: newTime ?? f.time, noSpecificTime: false }
        : f
    );
    const remainingUpcoming = updated.filter((f) => !f.done).sort((a, b) => a.date.localeCompare(b.date));
    s.patch("leads", lead.id, {
      followUps: updated,
      followUpAt: remainingUpcoming[0]?.date,
      timeline: appendTimeline({
        type: "followup",
        title: `Rescheduled follow-up to ${formatFollowUpWhen(newDate, newTime)}`,
      }),
    });
    setRescheduleId(null);
    toast(`Follow-up moved to ${formatFollowUpWhen(newDate, newTime)}`);
  };

  // Add note / call log to timeline
  const handleAddTimelineEntry = () => {
    if (!newNote.trim()) return;
    const callEntry = {
      id: uid("cl"),
      at: nowIso(),
      outcome: callOutcome,
      note: newNote.trim(),
    };
    s.patch("leads", lead.id, {
      lastContactedAt: nowIso(),
      callLog: [callEntry, ...(lead.callLog ?? [])],
    });
    setNewNote("");
    toast("Logged to timeline");
  };

  // Save inline details edit
  const handleSaveInlineDetails = () => {
    const primaryEv: LeadEvent = {
      id: lead.events?.[0]?.id || uid("le"),
      name: detailsDraft.eventName || detailsDraft.occasion || lead.events?.[0]?.name || "Wedding",
      date: detailsDraft.eventStartDate || undefined,
      endDate: detailsDraft.eventEndDate || undefined,
      venue: detailsDraft.venue || undefined,
    };

    const cleanedExtraEvents = detailsDraft.extraEvents
      .filter((e) => e.name || e.date || e.endDate || e.venue)
      .map((e) => ({
        ...e,
        date: e.date || undefined,
        endDate: e.endDate || undefined,
        venue: e.venue || undefined,
      }));

    const updatedEvents = [primaryEv, ...cleanedExtraEvents];

    const customFields: Record<string, string> = {};
    for (const cf of detailsDraft.customFieldsList) {
      const k = cf.key.trim();
      if (k) {
        customFields[k] = cf.value.trim();
      }
    }

    s.patch("leads", lead.id, {
      name: detailsDraft.name.trim() || lead.name,
      phone: detailsDraft.phone.trim() || lead.phone,
      email: detailsDraft.email.trim() || undefined,
      city: detailsDraft.city.trim() || undefined,
      eventName: detailsDraft.eventName.trim() || undefined,
      occasion: detailsDraft.occasion.trim() || "Wedding",
      eventStartDate: detailsDraft.eventStartDate || undefined,
      eventEndDate: detailsDraft.eventEndDate || undefined,
      venue: detailsDraft.venue.trim() || undefined,
      address: detailsDraft.venue.trim() || lead.address,
      guests: detailsDraft.guests.trim() || undefined,
      budgetAmount: detailsDraft.budgetAmount.trim() || undefined,
      services: detailsDraft.services.trim() || undefined,
      source: detailsDraft.source.trim() || lead.source,
      campaign: detailsDraft.campaign.trim() || undefined,
      referredBy: detailsDraft.referredBy.trim() || undefined,
      notes: detailsDraft.notes.trim() || undefined,
      events: updatedEvents,
      customFields: Object.keys(customFields).length > 0 ? customFields : undefined,
      timeline: appendTimeline({
        type: "note",
        title: "Lead details updated",
      }),
    });
    setInlineEditing(false);
    toast("Lead details saved!");
  };

  // Save a single new custom field directly from Details view
  const handleAddQuickCustomField = () => {
    const k = newFieldName.trim();
    if (!k) {
      toast("Please enter a field name", "bad");
      return;
    }
    const nextCustomFields: Record<string, string> = {
      ...(lead.customFields ?? {}),
      [k]: newFieldValue.trim(),
    };
    s.patch("leads", lead.id, {
      customFields: nextCustomFields,
      timeline: appendTimeline({
        type: "note",
        title: `Added field "${k}" to details`,
      }),
    });
    setNewFieldName("");
    setNewFieldValue("");
    setAddingCustomField(false);
    toast(`Field "${k}" added to Details!`);
  };

  // Save a new event / shoot day directly from Details view
  const handleAddQuickNewEvent = () => {
    if (!newEvName.trim() && !newEvStartDate && !newEvVenue.trim()) {
      toast("Please enter event name, date, or venue", "bad");
      return;
    }
    const primaryEv: LeadEvent =
      lead.events && lead.events.length > 0
        ? lead.events[0]
        : {
            id: uid("le"),
            name: lead.eventName || lead.occasion || "Wedding",
            date: lead.eventStartDate || undefined,
            endDate: lead.eventEndDate || undefined,
            venue: lead.venue || lead.address || undefined,
          };
    const newEv: LeadEvent = {
      id: uid("le"),
      name: newEvName.trim() || `Day ${(lead.events?.length ?? 1) + 1} Event`,
      date: newEvStartDate || undefined,
      endDate: newEvEndDate || newEvStartDate || undefined,
      venue: newEvVenue.trim() || undefined,
    };
    const nextEvents =
      lead.events && lead.events.length > 0
        ? [...lead.events, newEv]
        : [primaryEv, newEv];

    s.patch("leads", lead.id, {
      events: nextEvents,
      timeline: appendTimeline({
        type: "note",
        title: `Added new event "${newEv.name}" to details`,
      }),
    });
    setNewEvName("");
    setNewEvStartDate("");
    setNewEvEndDate("");
    setNewEvVenue("");
    setAddingNewEvent(false);
    toast(`Event "${newEv.name}" added to Details!`);
  };

  const isNonAdSource = /web|inquiry|site|referral|walk|manual|phone|whatsapp|repeat|other/i.test(
    lead.source || ""
  );

  const eventDatePassed = Boolean(displayEventDate && displayEventDate < TODAY);

  return (
    <div className="pb-14 text-[#1C0D06]">
      <CloudboardLeadsHeader
        backHref="/lead-list"
        backLabel="Leads"
        title={lead.name}
        subtitle={`${displayEventName}${
          displayEventDate ? ` · ${formatDDMMYYYY(displayEventDate)}` : ""
        }`}
        breadcrumbLabel={lead.name}
        icon={
          <span className="text-sm font-extrabold text-[#1C0D06]">
            {(lead.name || "L").trim().charAt(0).toUpperCase()}
          </span>
        }
        actions={
          <>
            <a
              href={`tel:${lead.phone}`}
              onClick={() =>
                s.patch("leads", lead.id, { lastContactedAt: nowIso() })
              }
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              <Phone size={14} className="text-[#C48A5A]" />
              <span>Call</span>
            </a>

            <a
              href={waLink(
                lead.phone,
                `Hi ${lead.name}, thanks for reaching out to ${s.brand.name}!`
              )}
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                s.patch("leads", lead.id, { lastContactedAt: nowIso() })
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3.5 py-2 text-xs font-bold text-[#6B4A3A] transition hover:bg-[#E7D6C1]"
            >
              <MessageCircle size={14} />
              <span>WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={() => {
                setActiveTab("timeline");
                toast("Type a message or call note below");
              }}
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              <Share2 size={14} className="text-[#C48A5A]" />
              <span>Message</span>
            </button>

            <button
              type="button"
              onClick={() => setEditModalOpen(true)}
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              <Pencil size={13} />
              <span>Edit Lead</span>
            </button>
          </>
        }
      />

      <div className="mx-auto max-w-[1320px] space-y-5 px-5 pt-6 sm:px-8">
        {/* Bar 1: STATUS · PRIORITY · LAST CONTACTED */}
        <div className="flex flex-wrap items-center gap-6 rounded-[24px] border border-[#E7D6C1] bg-[#FAF6F0] px-6 py-4 md:gap-10">
          {/* STATUS Dropdown */}
          <div className="min-w-[200px]">
            <div className="mb-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
              STATUS
            </div>
            <select
              value={currentStatus}
              onChange={(e) =>
                handleStatusChange(e.target.value as LeadDetailStatus)
              }
              className="h-10 w-full rounded-xl border border-[#E7D6C1] bg-white px-3.5 text-xs font-bold text-[#1C0D06] shadow-2xs outline-none focus:border-[#C48A5A]"
            >
              {LEAD_DETAIL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {/* PRIORITY Pill Selector */}
          <div>
            <div className="mb-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
              PRIORITY
            </div>
            <div className="inline-flex items-center gap-1 rounded-full border border-[#E7D6C1] bg-white p-1">
              {(
                [
                  { id: "hot", label: "Hot", icon: <Flame size={12} /> },
                  {
                    id: "warm",
                    label: "Warm",
                    icon: <Thermometer size={12} />,
                  },
                  { id: "cold", label: "Cold", icon: <Snowflake size={12} /> },
                ] as const
              ).map((p) => {
                const active = currentPriority === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handlePriorityChange(p.id)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold transition",
                      active
                        ? p.id === "hot"
                          ? "bg-rose-50 text-rose-600 shadow-2xs"
                          : p.id === "warm"
                          ? "bg-amber-50 text-amber-700 shadow-2xs"
                          : "bg-sky-50 text-sky-700 shadow-2xs"
                        : "text-[#6E5340] hover:text-[#1C0D06]"
                    )}
                  >
                    {p.icon}
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* LAST CONTACTED */}
          <div>
            <div className="mb-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
              LAST CONTACTED
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#1C0D06]">
                {lead.lastContactedAt
                  ? formatDDMMYYYY(lead.lastContactedAt.slice(0, 10))
                  : "Not yet"}
              </span>
              {!lead.lastContactedAt && (
                <button
                  type="button"
                  onClick={() => {
                    s.patch("leads", lead.id, { lastContactedAt: nowIso() });
                    toast("Marked as contacted today");
                  }}
                  className="rounded-full border border-[#E7D6C1] bg-[#E7D6C1] px-2.5 py-0.5 text-[10.5px] font-bold text-[#1C0D06] hover:bg-[#E7D6C1]"
                >
                  Mark today
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Bar 2: Active Follow-up Reminder Banner */}
        {nextFollowUp && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[#E7D6C1] bg-[#FAF6F0] px-5 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E7D6C1] text-[#1C0D06]">
                <Bell size={17} />
              </div>
              <div>
                <div className="text-xs font-extrabold text-[#1C0D06]">
                  {nextFollowUp.type}
                  {nextFollowUp.note ? ` — ${nextFollowUp.note}` : ""}
                </div>
                <div className="text-[11.5px] text-[#6E5340]">
                  Next follow-up:{" "}
                  {formatFollowUpWhen(
                    nextFollowUp.date,
                    nextFollowUp.time,
                    nextFollowUp.noSpecificTime
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCompleteFollowUp(nextFollowUp.id)}
                className={CLOUDBOARD_BTN_PRIMARY}
              >
                <Check size={13} /> Done
              </button>
              <button
                type="button"
                onClick={() =>
                  handleMoveFollowUp(
                    nextFollowUp.id,
                    addDays(TODAY, 1),
                    nextFollowUp.time
                  )
                }
                className={CLOUDBOARD_BTN_SECONDARY}
              >
                Tomorrow
              </button>
              <button
                type="button"
                onClick={() =>
                  handleMoveFollowUp(
                    nextFollowUp.id,
                    addDays(TODAY, 3),
                    nextFollowUp.time
                  )
                }
                className={CLOUDBOARD_BTN_SECONDARY}
              >
                +3 days
              </button>
            </div>
          </div>
        )}

        {/* Main 2-Column Layout */}
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
          {/* LEFT COLUMN: Cloudboard Pill Tabs (Timeline | Follow-ups | Details) */}
          <div className="space-y-4">
            <CloudboardPillTabs<"timeline" | "followups" | "details">
              value={activeTab}
              onChange={setActiveTab}
              tabs={[
                {
                  value: "followups",
                  label: "Follow-ups",
                  icon: <Clock size={14} />,
                  count: upcomingFollowUps.length,
                },
                {
                  value: "timeline",
                  label: "Timeline",
                  icon: <Calendar size={14} />,
                  count: timelineItems.length,
                },
                {
                  value: "details",
                  label: "Details",
                  icon: <Pencil size={14} />,
                },
              ]}
            />

            {/* TAB 1: FOLLOW-UPS */}
            {activeTab === "followups" && (
              <div className="space-y-5">
                {/* Schedule a follow-up Card */}
                <div className="space-y-4 rounded-[24px] border border-[#E7D6C1] bg-white p-6 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
                  <div className="text-sm font-bold text-[#1C0D06]">
                    Schedule a follow-up
                  </div>

                  <div className="grid gap-3 sm:grid-cols-[140px_165px_140px_1fr]">
                    <select
                      value={fuType}
                      onChange={(e) =>
                        setFuType(e.target.value as LeadFollowUp["type"])
                      }
                      className="h-10 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 text-xs font-semibold text-[#1C0D06] outline-none focus:border-[#C48A5A]"
                    >
                      <option value="Call">Call</option>
                      <option value="WhatsApp">WhatsApp</option>
                      <option value="Meeting">Meeting</option>
                      <option value="Quotation">Quotation</option>
                      <option value="Other">Other</option>
                    </select>

                    <input
                      type="date"
                      value={fuDate}
                      onChange={(e) => setFuDate(e.target.value)}
                      className="h-10 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 text-xs font-semibold text-[#1C0D06] outline-none focus:border-[#C48A5A]"
                    />

                    <input
                      type="text"
                      value={fuTime}
                      disabled={fuNoTime}
                      onChange={(e) => setFuTime(e.target.value)}
                      placeholder="11:00 AM"
                      className="h-10 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 text-xs font-semibold text-[#1C0D06] outline-none focus:border-[#C48A5A] disabled:opacity-40"
                    />

                    <input
                      type="text"
                      value={fuNote}
                      onChange={(e) => setFuNote(e.target.value)}
                      placeholder="What for? e.g. Send album samples"
                      className="h-10 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3.5 text-xs text-[#1C0D06] outline-none focus:border-[#C48A5A]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#6E5340] select-none">
                      <input
                        type="checkbox"
                        checked={fuNoTime}
                        onChange={(e) => setFuNoTime(e.target.checked)}
                        className="h-4 w-4 rounded border-[#E7D6C1] accent-[#C48A5A]"
                      />
                      <span>No specific time</span>
                    </label>

                    <button
                      type="button"
                      onClick={handleScheduleFollowUp}
                      className={CLOUDBOARD_BTN_PRIMARY}
                    >
                      <Plus size={14} /> Schedule
                    </button>
                  </div>
                </div>

              {/* UPCOMING Follow-ups List */}
              <div className="space-y-2.5">
                <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-muted">
                  UPCOMING
                </div>

                {upcomingFollowUps.length === 0 ? (
                  <div className="rounded-2xl border border-line bg-card/70 p-6 text-center text-xs text-muted">
                    No upcoming follow-ups scheduled. Use the form above to schedule one.
                  </div>
                ) : (
                  upcomingFollowUps.map((fu) => {
                    const isReschedOpen = rescheduleId === fu.id;
                    const tmrw = addDays(TODAY, 1);
                    const in3Days = addDays(TODAY, 3);
                    const nextWeek = addDays(TODAY, 7);

                    return (
                      <div
                        key={fu.id}
                        className="relative flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-field/60 px-4 py-3.5"
                      >
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleCompleteFollowUp(fu.id)}
                            title="Mark follow-up done"
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-card text-muted transition hover:border-ok hover:bg-ok-soft hover:text-ok"
                          >
                            <Check size={14} />
                          </button>
                          <div>
                            <div className="text-xs font-bold text-ink">
                              {fu.type}
                              {fu.note ? ` · ${fu.note}` : ""}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1 text-[11.5px] text-muted">
                              <Clock size={11} />
                              <span>{formatFollowUpWhen(fu.date, fu.time, fu.noSpecificTime)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {/* Reschedule Button (Opens Popover matching Image 2) */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => {
                                if (isReschedOpen) {
                                  setRescheduleId(null);
                                } else {
                                  setRescheduleId(fu.id);
                                  setReschedDate(fu.date || tmrw);
                                  setReschedTime(fu.time || "11:00 AM");
                                  setReschedPreset("tomorrow");
                                }
                              }}
                              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-card px-3.5 text-xs font-semibold text-ink shadow-2xs transition hover:bg-field"
                            >
                              <Calendar size={13} />
                              <span>Reschedule</span>
                              <ChevronDown size={13} />
                            </button>

                            {/* Floating Reschedule Popover (Image 2) */}
                            {isReschedOpen && (
                              <div className="absolute right-0 top-11 z-40 w-[290px] rounded-2xl border border-line bg-card p-3.5 shadow-xl space-y-2.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReschedPreset("tomorrow");
                                    setReschedDate(tmrw);
                                  }}
                                  className={cn(
                                    "flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition",
                                    reschedPreset === "tomorrow" ? "bg-field text-ink" : "hover:bg-field/60 text-ink"
                                  )}
                                >
                                  <span>Tomorrow</span>
                                  <span className="text-[11px] font-normal text-muted">
                                    {formatShortDayDate(tmrw)}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setReschedPreset("3days");
                                    setReschedDate(in3Days);
                                  }}
                                  className={cn(
                                    "flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition",
                                    reschedPreset === "3days" ? "bg-field text-ink" : "hover:bg-field/60 text-ink"
                                  )}
                                >
                                  <span>In 3 days</span>
                                  <span className="text-[11px] font-normal text-muted">
                                    {formatShortDayDate(in3Days)}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setReschedPreset("nextweek");
                                    setReschedDate(nextWeek);
                                  }}
                                  className={cn(
                                    "flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition",
                                    reschedPreset === "nextweek" ? "bg-field text-ink" : "hover:bg-field/60 text-ink"
                                  )}
                                >
                                  <span>Next week</span>
                                  <span className="text-[11px] font-normal text-muted">
                                    {formatShortDayDate(nextWeek)}
                                  </span>
                                </button>

                                <div className="border-t border-line pt-2.5">
                                  <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                                    PICK DATE & TIME
                                  </div>
                                  <div className="grid grid-cols-2 gap-2">
                                    <input
                                      type="date"
                                      value={reschedDate}
                                      onChange={(e) => {
                                        setReschedPreset("custom");
                                        setReschedDate(e.target.value);
                                      }}
                                      className="h-9 rounded-xl border border-line bg-page/50 px-2.5 text-xs font-semibold text-ink outline-none focus:border-brand"
                                    />
                                    <input
                                      type="text"
                                      value={reschedTime}
                                      onChange={(e) => setReschedTime(e.target.value)}
                                      placeholder="11:00 AM"
                                      className="h-9 rounded-xl border border-line bg-page/50 px-2.5 text-xs font-semibold text-ink outline-none focus:border-brand"
                                    />
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => handleMoveFollowUp(fu.id, reschedDate, reschedTime)}
                                  className="mt-1 flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-brand to-accent text-xs font-bold text-white shadow-sm transition hover:opacity-95"
                                >
                                  <Check size={13} /> Move follow-up
                                </button>
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleDeleteFollowUp(fu.id)}
                            title="Delete follow-up"
                            className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-card text-muted transition hover:border-bad hover:bg-bad-soft hover:text-bad"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* COMPLETED Follow-ups */}
              {completedFollowUps.length > 0 && (
                <div className="space-y-2 pt-2">
                  <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-muted">
                    COMPLETED ({completedFollowUps.length})
                  </div>
                  {completedFollowUps.map((fu) => (
                    <div
                      key={fu.id}
                      className="flex items-center justify-between rounded-2xl border border-line bg-card/60 px-4 py-3 opacity-75"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-ok-soft text-ok">
                          <Check size={13} />
                        </div>
                        <div>
                          <div className="text-xs font-semibold line-through text-ink">
                            {fu.type}
                            {fu.note ? ` · ${fu.note}` : ""}
                          </div>
                          <div className="text-[11px] text-muted">
                            Done · {formatFollowUpWhen(fu.date, fu.time, fu.noSpecificTime)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteFollowUp(fu.id)}
                        className="p-1.5 text-muted hover:text-bad"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DETAILS (Matching Image 3 + Combined Lead Data + Custom Fields + Additional Shoot Days) */}
          {activeTab === "details" && (
            <div className="rounded-3xl border border-line bg-card p-6 shadow-sm">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-ink">Lead details</h2>
                <div className="flex items-center gap-2">
                  {inlineEditing ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setInlineEditing(false)}
                        className="inline-flex h-8 items-center rounded-full border border-line bg-field px-3.5 text-xs font-semibold text-muted hover:text-ink"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveInlineDetails}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-gradient-to-r from-brand to-accent px-4 text-xs font-bold text-white shadow-sm"
                      >
                        <Check size={13} /> Save
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingNewEvent((v) => !v);
                          setAddingCustomField(false);
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-brand/40 bg-brand-soft/40 px-3.5 text-xs font-semibold text-brand transition hover:bg-brand-soft"
                      >
                        <Plus size={12} /> Add New Event
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingCustomField((v) => !v);
                          setAddingNewEvent(false);
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-brand/40 bg-brand-soft/40 px-3.5 text-xs font-semibold text-brand transition hover:bg-brand-soft"
                      >
                        <Plus size={12} /> Add New Field
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditModalOpen(true)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-card px-3.5 text-xs font-semibold text-ink shadow-2xs transition hover:bg-field"
                      >
                        <Pencil size={12} /> Edit Lead
                      </button>
                      <button
                        type="button"
                        onClick={() => setInlineEditing(true)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-card px-3.5 text-xs font-semibold text-ink shadow-2xs transition hover:bg-field"
                      >
                        <Pencil size={12} /> Inline Edit
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Quick "+ Add New Event" bar inside Details section */}
              {!inlineEditing && addingNewEvent && (
                <div className="mb-6 rounded-2xl border border-brand/30 bg-brand-soft/20 p-4 space-y-3">
                  <div className="text-xs font-bold text-ink">Add New Event / Shoot Day</div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">Event Name</label>
                      <input
                        autoFocus
                        value={newEvName}
                        onChange={(e) => setNewEvName(e.target.value)}
                        placeholder="e.g. Reception, Haldi, Muhurtham"
                        className="h-9 w-full rounded-xl border border-line bg-card px-3 text-xs font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">Venue</label>
                      <input
                        value={newEvVenue}
                        onChange={(e) => setNewEvVenue(e.target.value)}
                        placeholder="Venue / hall / city"
                        className="h-9 w-full rounded-xl border border-line bg-card px-3 text-xs text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">Start Date</label>
                      <input
                        type="date"
                        value={newEvStartDate}
                        onChange={(e) => {
                          setNewEvStartDate(e.target.value);
                          if (!newEvEndDate) setNewEvEndDate(e.target.value);
                        }}
                        className="h-9 w-full rounded-xl border border-line bg-card px-3 text-xs text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">End Date</label>
                      <input
                        type="date"
                        value={newEvEndDate}
                        min={newEvStartDate || undefined}
                        onChange={(e) => setNewEvEndDate(e.target.value)}
                        className="h-9 w-full rounded-xl border border-line bg-card px-3 text-xs text-ink outline-none focus:border-brand"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAddingNewEvent(false);
                        setNewEvName("");
                        setNewEvStartDate("");
                        setNewEvEndDate("");
                        setNewEvVenue("");
                      }}
                      className="inline-flex h-9 items-center rounded-xl border border-line bg-card px-3 text-xs font-semibold text-muted hover:text-ink"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleAddQuickNewEvent}
                      className="inline-flex h-9 items-center gap-1 rounded-xl bg-brand px-4 text-xs font-bold text-white shadow-2xs"
                    >
                      <Check size={13} /> Save Event
                    </button>
                  </div>
                </div>
              )}

              {/* Quick "+ Add New Field" bar inside Details section */}
              {!inlineEditing && addingCustomField && (
                <div className="mb-6 rounded-2xl border border-brand/30 bg-brand-soft/20 p-4 space-y-3">
                  <div className="text-xs font-bold text-ink">Add New Custom Field to Details</div>
                  <div className="grid gap-2.5 sm:grid-cols-[1fr_1.3fr_auto]">
                    <input
                      autoFocus
                      value={newFieldName}
                      onChange={(e) => setNewFieldName(e.target.value)}
                      placeholder="Field Name (e.g. Bride Name, Instagram ID)"
                      className="h-9 rounded-xl border border-line bg-card px-3 text-xs font-semibold text-ink outline-none focus:border-brand"
                    />
                    <input
                      value={newFieldValue}
                      onChange={(e) => setNewFieldValue(e.target.value)}
                      placeholder="Field Value"
                      className="h-9 rounded-xl border border-line bg-card px-3 text-xs text-ink outline-none focus:border-brand"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleAddQuickCustomField}
                        className="inline-flex h-9 items-center gap-1 rounded-xl bg-brand px-3.5 text-xs font-bold text-white shadow-2xs"
                      >
                        <Check size={13} /> Save Field
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingCustomField(false);
                          setNewFieldName("");
                          setNewFieldValue("");
                        }}
                        className="inline-flex h-9 items-center rounded-xl border border-line bg-card px-3 text-xs font-semibold text-muted hover:text-ink"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {!inlineEditing ? (
                <div className="space-y-6">
                  <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">NAME</div>
                      <div className="mt-1 text-sm font-bold text-ink">{lead.name || "—"}</div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">PHONE</div>
                      <div className="mt-1 text-sm font-bold text-ink">{phonePretty(lead.phone) || "—"}</div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">EMAIL</div>
                      <div className="mt-1 text-sm font-bold text-ink">{lead.email || "—"}</div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">CITY</div>
                      <div className="mt-1 text-sm font-bold text-ink">{lead.city || "—"}</div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">EVENT NAME</div>
                      <div className="mt-1 text-sm font-bold text-ink">{displayEventName || "—"}</div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">EVENT TYPE</div>
                      <div className="mt-1 text-sm font-bold text-ink">{lead.occasion || "Wedding"}</div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">EVENT DATES</div>
                      <div className="mt-1 text-sm font-bold text-ink">
                        {displayEventDate ? formatDDMMYYYY(displayEventDate) : "—"}
                        {lead.eventEndDate && lead.eventEndDate !== displayEventDate
                          ? ` to ${formatDDMMYYYY(lead.eventEndDate)}`
                          : ""}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">VENUE</div>
                      <div className="mt-1 text-sm font-bold text-ink">
                        {lead.venue || firstEvent?.venue || lead.address || "—"}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">GUESTS</div>
                      <div className="mt-1 text-sm font-bold text-ink">{lead.guests || "—"}</div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">BUDGET</div>
                      <div className="mt-1 text-sm font-bold text-ink">
                        {lead.budgetAmount || (lead.budget ? budgetLabels[lead.budget] : "—")}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">SERVICES</div>
                      <div className="mt-1 text-sm font-bold text-ink">{lead.services || "—"}</div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">SOURCE</div>
                      <div className="mt-1 text-sm font-bold text-ink">{lead.source || "—"}</div>
                    </div>

                    {!isNonAdSource && lead.campaign && (
                      <div>
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">CAMPAIGN</div>
                        <div className="mt-1 text-sm font-bold text-ink">{lead.campaign}</div>
                      </div>
                    )}

                    {/referral/i.test(lead.source || "") && (
                      <div>
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">REFERRED BY</div>
                        <div className="mt-1 text-sm font-bold text-ink">{lead.referredBy || "Others"}</div>
                      </div>
                    )}

                    {/* Dynamic Custom Fields saved from Add Lead / Edit Lead / Details */}
                    {Object.entries(lead.customFields ?? {}).map(([fieldKey, fieldVal]) => (
                      <div key={fieldKey} className="group flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[10.5px] font-bold uppercase tracking-wider text-brand">
                            {fieldKey}
                          </div>
                          <div className="mt-1 text-sm font-bold text-ink">{fieldVal || "—"}</div>
                        </div>
                        <button
                          type="button"
                          title={`Delete ${fieldKey}`}
                          onClick={() => {
                            const next = { ...(lead.customFields ?? {}) };
                            delete next[fieldKey];
                            s.patch("leads", lead.id, {
                              customFields: Object.keys(next).length > 0 ? next : undefined,
                            });
                            toast(`Removed field "${fieldKey}"`);
                          }}
                          className="mt-1 rounded p-1 text-muted opacity-0 transition group-hover:opacity-100 hover:bg-bad-soft hover:text-bad"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}

                    {lead.notes && (
                      <div className="sm:col-span-2">
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted">NOTES</div>
                        <div className="mt-1 text-sm font-medium text-ink">{lead.notes}</div>
                      </div>
                    )}
                  </div>

                  {/* Additional Shoot Days Full Details Section */}
                  {lead.events && lead.events.length > 1 && (
                    <div className="border-t border-line pt-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-extrabold uppercase tracking-wider text-ink">
                          Additional Shoot Days ({lead.events.length - 1})
                        </div>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {lead.events.slice(1).map((ev, idx) => (
                          <div
                            key={ev.id || idx}
                            className="rounded-2xl border border-line bg-page/40 p-4 space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-brand">
                                Shoot Day {idx + 2}
                              </span>
                            </div>
                            <div className="grid gap-2 text-xs">
                              <div>
                                <span className="text-[10px] font-bold uppercase text-muted">EVENT NAME: </span>
                                <span className="font-bold text-ink">{ev.name || `Day ${idx + 2} Event`}</span>
                              </div>
                              <div>
                                <span className="text-[10px] font-bold uppercase text-muted">DATES: </span>
                                <span className="font-semibold text-ink">
                                  {ev.date ? formatDDMMYYYY(ev.date) : "—"}
                                  {ev.endDate && ev.endDate !== ev.date ? ` to ${formatDDMMYYYY(ev.endDate)}` : ""}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] font-bold uppercase text-muted">VENUE: </span>
                                <span className="font-semibold text-ink">{ev.venue || "—"}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Inline Edit Form inside Lead details */
                <div className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">NAME</label>
                      <input
                        value={detailsDraft.name}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, name: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">PHONE</label>
                      <input
                        value={detailsDraft.phone}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, phone: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">EMAIL</label>
                      <input
                        value={detailsDraft.email}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, email: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">CITY</label>
                      <input
                        value={detailsDraft.city}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, city: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">EVENT NAME</label>
                      <input
                        value={detailsDraft.eventName}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, eventName: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">EVENT TYPE</label>
                      <input
                        value={detailsDraft.occasion}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, occasion: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">EVENT START DATE</label>
                      <input
                        type="date"
                        value={detailsDraft.eventStartDate}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, eventStartDate: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">EVENT END DATE</label>
                      <input
                        type="date"
                        value={detailsDraft.eventEndDate}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, eventEndDate: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">VENUE</label>
                      <input
                        value={detailsDraft.venue}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, venue: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">GUESTS</label>
                      <input
                        value={detailsDraft.guests}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, guests: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">BUDGET</label>
                      <input
                        value={detailsDraft.budgetAmount}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, budgetAmount: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">SERVICES</label>
                      <input
                        value={detailsDraft.services}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, services: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">SOURCE</label>
                      <input
                        value={detailsDraft.source}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, source: e.target.value })}
                        className="h-10 w-full rounded-xl border border-line bg-page/50 px-3 text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[10.5px] font-bold uppercase text-muted">NOTES</label>
                      <textarea
                        rows={2}
                        value={detailsDraft.notes}
                        onChange={(e) => setDetailsDraft({ ...detailsDraft, notes: e.target.value })}
                        className="w-full rounded-xl border border-line bg-page/50 p-3 text-sm text-ink outline-none focus:border-brand"
                      />
                    </div>
                  </div>

                  {/* Additional Shoot Days inside Inline Edit */}
                  <div className="space-y-3 rounded-2xl border border-line bg-page/40 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-sub">Additional Shoot Days</span>
                      <button
                        type="button"
                        onClick={() =>
                          setDetailsDraft({
                            ...detailsDraft,
                            extraEvents: [
                              ...detailsDraft.extraEvents,
                              { id: uid("le"), name: "", date: "", endDate: "", venue: "" },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-card px-2.5 py-1 text-xs font-semibold text-ink hover:bg-field"
                      >
                        <Plus size={12} /> Add Shoot Day
                      </button>
                    </div>
                    {detailsDraft.extraEvents.map((ev, idx) => (
                      <div key={ev.id || idx} className="space-y-2 rounded-xl border border-line bg-card p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-brand">
                            Shoot Day {idx + 2}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setDetailsDraft({
                                ...detailsDraft,
                                extraEvents: detailsDraft.extraEvents.filter((_, k) => k !== idx),
                              })
                            }
                            className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-bad"
                          >
                            <Trash2 size={12} /> Remove
                          </button>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <input
                            value={ev.name}
                            onChange={(e) =>
                              setDetailsDraft({
                                ...detailsDraft,
                                extraEvents: detailsDraft.extraEvents.map((x, k) =>
                                  k === idx ? { ...x, name: e.target.value } : x
                                ),
                              })
                            }
                            placeholder={`Day ${idx + 2} Event Name`}
                            className="h-9 rounded-lg border border-line bg-page/40 px-3 text-xs text-ink outline-none focus:border-brand"
                          />
                          <input
                            value={ev.venue ?? ""}
                            onChange={(e) =>
                              setDetailsDraft({
                                ...detailsDraft,
                                extraEvents: detailsDraft.extraEvents.map((x, k) =>
                                  k === idx ? { ...x, venue: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Venue"
                            className="h-9 rounded-lg border border-line bg-page/40 px-3 text-xs text-ink outline-none focus:border-brand"
                          />
                          <input
                            type="date"
                            value={ev.date ?? ""}
                            onChange={(e) =>
                              setDetailsDraft({
                                ...detailsDraft,
                                extraEvents: detailsDraft.extraEvents.map((x, k) =>
                                  k === idx ? { ...x, date: e.target.value, endDate: x.endDate || e.target.value } : x
                                ),
                              })
                            }
                            className="h-9 rounded-lg border border-line bg-page/40 px-3 text-xs text-ink outline-none focus:border-brand"
                          />
                          <input
                            type="date"
                            value={ev.endDate ?? ""}
                            onChange={(e) =>
                              setDetailsDraft({
                                ...detailsDraft,
                                extraEvents: detailsDraft.extraEvents.map((x, k) =>
                                  k === idx ? { ...x, endDate: e.target.value } : x
                                ),
                              })
                            }
                            className="h-9 rounded-lg border border-line bg-page/40 px-3 text-xs text-ink outline-none focus:border-brand"
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Custom Fields inside Inline Edit */}
                  <div className="space-y-3 rounded-2xl border border-line bg-page/40 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-sub">Custom Fields</span>
                      <button
                        type="button"
                        onClick={() =>
                          setDetailsDraft({
                            ...detailsDraft,
                            customFieldsList: [
                              ...detailsDraft.customFieldsList,
                              { id: uid("cf"), key: "", value: "" },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-brand/40 bg-brand-soft/40 px-2.5 py-1 text-xs font-semibold text-brand hover:bg-brand-soft"
                      >
                        <Plus size={12} /> Add New Field
                      </button>
                    </div>
                    {detailsDraft.customFieldsList.map((cf, idx) => (
                      <div key={cf.id} className="grid grid-cols-[1fr_1.2fr_auto] items-center gap-2">
                        <input
                          value={cf.key}
                          onChange={(e) =>
                            setDetailsDraft({
                              ...detailsDraft,
                              customFieldsList: detailsDraft.customFieldsList.map((item, k) =>
                                k === idx ? { ...item, key: e.target.value } : item
                              ),
                            })
                          }
                          placeholder="Field Name"
                          className="h-9 rounded-lg border border-line bg-card px-3 text-xs font-semibold text-ink outline-none focus:border-brand"
                        />
                        <input
                          value={cf.value}
                          onChange={(e) =>
                            setDetailsDraft({
                              ...detailsDraft,
                              customFieldsList: detailsDraft.customFieldsList.map((item, k) =>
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
                            setDetailsDraft({
                              ...detailsDraft,
                              customFieldsList: detailsDraft.customFieldsList.filter((_, k) => k !== idx),
                            })
                          }
                          className="p-1.5 text-muted hover:text-bad"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: TIMELINE */}
          {activeTab === "timeline" && (
            <div className="space-y-4">
              {/* Quick Call Log / Note Composer */}
              <div className="rounded-3xl border border-line bg-card p-5 shadow-sm space-y-3">
                <div className="text-xs font-bold text-ink">Log Call / Add Note</div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    value={callOutcome}
                    onChange={(e) => setCallOutcome(e.target.value as typeof callOutcome)}
                    className="h-9 rounded-xl border border-line bg-page/50 px-3 text-xs font-semibold text-ink outline-none"
                  >
                    <option value="answered">Call Answered</option>
                    <option value="not_reachable">Not Reachable</option>
                    <option value="call_back">Asked to Call Back</option>
                  </select>
                  <input
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder="Write what was discussed with the client..."
                    className="h-9 flex-1 min-w-[220px] rounded-xl border border-line bg-page/50 px-3.5 text-xs text-ink outline-none focus:border-brand"
                  />
                  <button
                    type="button"
                    onClick={handleAddTimelineEntry}
                    disabled={!newNote.trim()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-brand to-accent px-4 text-xs font-bold text-white shadow-sm disabled:opacity-40"
                  >
                    <Plus size={13} /> Add Entry
                  </button>
                </div>
              </div>

              {/* Timeline Feed */}
              <div className="rounded-3xl border border-line bg-card p-6 shadow-sm space-y-4">
                {timelineItems.map((item, idx) => (
                  <div key={item.id} className="flex items-start gap-3.5">
                    <div className="relative flex flex-col items-center">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-brand text-xs font-bold">
                        {idx + 1}
                      </div>
                      {idx < timelineItems.length - 1 && (
                        <div className="mt-1 h-8 w-px bg-line" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 pb-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-ink">{item.title}</div>
                        <div className="text-[11px] text-muted">
                          {formatDDMMYYYY(item.at.slice(0, 10))}
                        </div>
                      </div>
                      {item.subtitle && (
                        <div className="mt-0.5 text-xs text-muted">{item.subtitle}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Sidebar Cards (CONTACT / EVENT + LINKED) */}
        <div className="space-y-4">
          {/* Card 1: CONTACT & EVENT */}
          <div className="space-y-4 rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
            {/* CONTACT */}
            <div className="space-y-2.5">
              <div className="text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                CONTACT
              </div>
              <div className="flex items-center gap-2.5 text-xs font-semibold text-[#1C0D06]">
                <Phone size={14} className="shrink-0 text-[#C48A5A]" />
                <a href={`tel:${lead.phone}`} className="hover:underline">
                  {lead.phone.replace(/^\+91\s?/, "") || "—"}
                </a>
              </div>
              <div className="flex items-center gap-2.5 text-xs font-medium text-[#1C0D06]">
                <MapPin size={14} className="shrink-0 text-[#C48A5A]" />
                <span>{displayVenue}</span>
              </div>
              {lead.email && (
                <div className="flex items-center gap-2.5 text-xs font-medium text-[#1C0D06]">
                  <Mail size={14} className="shrink-0 text-[#C48A5A]" />
                  <span className="truncate">{lead.email}</span>
                </div>
              )}
            </div>

            {/* EVENT */}
            <div className="space-y-2 border-t border-[#E7D6C1] pt-4">
              <div className="text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                EVENT
              </div>
              <div className="flex items-center gap-2.5 text-xs font-bold text-[#1C0D06]">
                <Calendar size={14} className="shrink-0 text-[#C48A5A]" />
                <span>
                  {lead.occasion || "Wedding"}
                  {displayEventDate ? ` · ${formatDDMMYYYY(displayEventDate)}` : ""}
                </span>
              </div>
              {displayEventDate && (
                <div className="pl-6">
                  {eventDatePassed ? (
                    <span className="text-[11px] font-bold text-[#C48A5A]">
                      Event date has passed
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-[#6B4A3A]">
                      Upcoming shoot date
                    </span>
                  )}
                </div>
              )}
              {lead.events && lead.events.length > 1 && (
                <div className="space-y-1.5 pl-6 pt-1">
                  {lead.events.slice(1).map((ev, idx) => (
                    <div key={ev.id || idx} className="text-[11px] text-[#6E5340]">
                      <span className="font-bold text-[#1C0D06]">
                        Day {idx + 2}:
                      </span>{" "}
                      {ev.name || "Event"}
                      {ev.date ? ` · ${formatDDMMYYYY(ev.date)}` : ""}
                      {ev.venue ? ` · ${ev.venue}` : ""}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Source & Added Footer */}
            <div className="space-y-1 border-t border-[#E7D6C1] pt-3.5 text-xs text-[#6E5340]">
              <div>
                Source:{" "}
                <b className="font-bold text-[#1C0D06]">
                  {lead.source || "Manual"}
                </b>
              </div>
              {!isNonAdSource && lead.campaign && (
                <div>
                  Campaign:{" "}
                  <b className="font-bold text-[#1C0D06]">{lead.campaign}</b>
                </div>
              )}
              {/referral/i.test(lead.source || "") && lead.referredBy && (
                <div>
                  Referred by:{" "}
                  <b className="font-bold text-[#1C0D06]">{lead.referredBy}</b>
                </div>
              )}
              <div>Added {formatDDMMYYYY(lead.createdAt.slice(0, 10))}</div>
            </div>
          </div>

          {/* Card 2: LINKED (Quotation & Booking) */}
          <div className="space-y-3 rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
            <div className="text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
              LINKED
            </div>

            {/* Quotation Link Box */}
            {linkedProposal ? (
              <Link
                href={`/projects/new?leadId=${lead.id}&proposalId=${linkedProposal.id}&step=requirements&returnTo=${encodeURIComponent(`/lead-list/${lead.id}`)}`}
                className="flex items-center justify-between rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3 text-xs font-bold text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
              >
                <span className="flex items-center gap-2.5">
                  <FileText size={15} className="text-[#C48A5A]" />
                  <span>
                    {linkedProposal.number} ·{" "}
                    {rupee(price(linkedProposal).grandTotal)}
                  </span>
                </span>
                <ArrowRight size={14} className="text-[#C48A5A]" />
              </Link>
            ) : lead.funnel?.quotation?.amount ? (
              <Link
                href={`/projects/new?leadId=${lead.id}&step=requirements&returnTo=${encodeURIComponent(`/lead-list/${lead.id}`)}`}
                className="flex items-center justify-between rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3 text-xs font-bold text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
              >
                <span className="flex items-center gap-2.5">
                  <FileText size={15} className="text-[#C48A5A]" />
                  <span>Quotation · {rupee(lead.funnel.quotation.amount)}</span>
                </span>
                <ArrowRight size={14} className="text-[#C48A5A]" />
              </Link>
            ) : (
              <Link
                href={`/projects/new?leadId=${lead.id}&step=requirements&returnTo=${encodeURIComponent(`/lead-list/${lead.id}`)}`}
                className="flex items-center justify-between rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3 text-xs font-bold text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#FAF6F0]"
              >
                <span className="flex items-center gap-2.5">
                  <FileText size={15} className="text-[#C48A5A]" />
                  <span>No quotation yet</span>
                </span>
                <ArrowRight size={14} className="text-[#6E5340]" />
              </Link>
            )}

            {/* Booking Link Box */}
            {linkedProject ? (
              <Link
                href={`/projects/${linkedProject.id}`}
                className="flex items-center justify-between rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0]/70 px-4 py-3 text-xs font-bold text-emerald-900 transition hover:bg-[#E7D6C1]/70"
              >
                <span className="flex items-center gap-2.5">
                  <CalendarCheck size={15} className="text-[#6B4A3A]" />
                  <span>
                    {linkedProject.number} · {rupee(linkedProject.budget)}
                  </span>
                </span>
                <ArrowRight size={14} className="text-[#6B4A3A]" />
              </Link>
            ) : (
              <Link
                href={`/projects/new?leadId=${lead.id}&step=requirements`}
                className="flex items-center justify-between rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3 text-xs font-bold text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#FAF6F0]"
              >
                <span className="flex items-center gap-2.5">
                  <CalendarCheck size={15} className="text-[#C48A5A]" />
                  <span>No booking yet</span>
                </span>
                <ArrowRight size={14} className="text-[#6E5340]" />
              </Link>
            )}
          </div>
        </div>
      </div>
      </div>

      {/* Full Edit Modal */}
      <LeadModal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        lead={lead}
      />
    </div>
  );
}


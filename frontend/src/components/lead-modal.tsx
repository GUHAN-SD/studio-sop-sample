"use client";
import * as React from "react";
import { UserPlus, X, Flame, Thermometer, Snowflake, Plus, Trash2, MapPin } from "lucide-react";
import { useStore } from "@/lib/store";
import { budgetLabels, leadSources } from "@/lib/seed";
import { TODAY, cn, dShort, nowIso, phoneE164, uid } from "@/lib/format";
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

/** Info about how busy a date already is. Same-date shoots are allowed (each shoot has its own team), so this never blocks. */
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

  const buildInitialState = React.useCallback(() => {
    const firstEv = lead?.events?.[0];
    const lastEv = lead?.events && lead.events.length > 1 ? lead.events[lead.events.length - 1] : firstEv;
    return {
      name: lead?.name ?? "",
      phone: lead?.phone.replace(/^\+91/, "") ?? "",
      email: lead?.email ?? "",
      eventName: lead?.eventName ?? firstEv?.name ?? "",
      occasion: lead?.occasion || "Wedding",
      customOccasion: "",
      eventStartDate: lead?.eventStartDate ?? firstEv?.date ?? "",
      eventEndDate: lead?.eventEndDate ?? firstEv?.endDate ?? lastEv?.date ?? "",
      venue: lead?.venue ?? firstEv?.venue ?? lead?.address ?? "",
      city: lead?.city ?? "",
      guests: lead?.guests ?? "",
      budget: (lead?.budget ?? "flexible") as BudgetRange,
      budgetAmount: lead?.budgetAmount ?? "",
      services: lead?.services ?? "",
      priority: (lead?.priority ?? "warm") as LeadPriority,
      detailStatus: lead ? deriveDetailStatus(lead) : defaultStatus ?? "New",
      source: lead?.source ?? defaultSource ?? "Not specified",
      customSource: "",
      campaign: lead?.campaign ?? defaultCampaign ?? "Campaign 1",
      notes: lead?.notes ?? "",
      events: lead?.events?.length ? lead.events.map((e) => ({ ...e })) : [empty()],
      showExtraEvents: (lead?.events?.length ?? 0) > 1,
      customFieldsList: Object.entries(lead?.customFields ?? {}).map(([key, value]) => ({
        id: uid("cf"),
        key,
        value,
      })),
      address: lead?.address ?? "",
      referredBy: lead?.referredBy ?? "",
      alternatePhone: lead?.alternatePhone ?? "",
      referredByType: (lead?.referredByType ?? "team") as NonNullable<Lead["referredByType"]>,
      referredByLeadId: lead?.referredByLeadId ?? "",
      refQuery: "",
    };
  }, [lead, defaultCampaign, defaultSource, defaultStatus]);

  const [f, setF] = React.useState(buildInitialState);

  React.useEffect(() => {
    if (open) setF(buildInitialState());
  }, [open, buildInitialState]);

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

  // Smart match for top box ("Start typing a name or phone number.")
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

    if (lead) {
      s.patch("leads", lead.id, {
        ...data,
        status: pipelineMapped.status,
      });
      s.log("Leads", "Updated", `Updated enquiry for ${data.name}`, `/lead-list/${lead.id}`);
      toast("Lead updated");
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-[650px] flex-col overflow-hidden rounded-3xl border border-line bg-card shadow-2xl">
        {/* Top Accent Strip */}
        <div className="h-1.5 w-full bg-gradient-to-r from-brand to-accent" />

        {/* Header matching Image 5: Icon + "Add Lead" on left, [Add Lead] button + [X] on right */}
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-soft text-brand">
              <UserPlus size={19} />
            </div>
            <h2 className="text-lg font-bold text-ink">{lead ? "Edit Lead" : "Add Lead"}</h2>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={!valid}
              onClick={submit}
              className="inline-flex h-9 items-center justify-center rounded-full bg-gradient-to-r from-brand to-accent px-5 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-40"
            >
              {lead ? "Save Lead" : "Add Lead"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-field/60 text-muted transition hover:bg-field hover:text-ink"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {/* Top Smart Box: "Start typing a name or phone number." */}
          <div className="rounded-2xl border border-line bg-page/50 px-4 py-3 text-center shadow-2xs">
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

          {/* Row 1: Name & Phone */}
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

          {/* Row 2: Event Name & Event Type */}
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

          {/* Row 3: Event Start Date & Event End Date */}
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

          {/* Row 4: Venue */}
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

          {/* Optional Multi-Event Shoot Days */}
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

          {/* Row 5: Source & Status (matching Image 5) */}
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

          {/* Conditional Campaign (Only for Meta Ads / Google Ads) */}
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

          {/* Notes */}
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

          {/* Custom Fields (+ Add New Field) */}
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
      </div>
    </div>
  );
}

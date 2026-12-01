"use client";
import * as React from "react";
import Link from "next/link";
import {
  Users,
  Search,
  ChevronDown,
  ArrowUpDown,
  CalendarDays,
  MapPin,
  Phone,
  Mail,
  Wallet,
  Sparkles,
  Download,
  ExternalLink,
  UserPlus,
  CalendarCheck,
  X,
  Tag,
  Share2,
  UserCheck,
  Building2,
  CreditCard,
  Gift,
  Plus,
  Trash2,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { isReferral } from "@/lib/session";
import { TODAY, cn, rupee, uid } from "@/lib/format";
import { price } from "@/lib/pricing";
import { downloadQuotationPdf, getDefaultStudioTerms } from "@/lib/quotation-pdf";
import type { Lead, Project } from "@/lib/types";
import { toast } from "@/components/ui";
import { LeadModal, deriveDetailStatus } from "@/components/lead-modal";
import {
  CloudboardLeadsHeader,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/leads-sales-nav";

type ClientStatus = "Booked" | "Ongoing" | "Completed";
type SourceFilter = "all" | "referral" | "meta" | "google" | "website" | "manual";

interface ReferredLeadSummary {
  id: string;
  name: string;
  occasion: string;
  status: string;
}

interface ClientRecord {
  id: string;
  name: string;
  phone: string;
  alternatePhone: string;
  whatsappNumber: string;
  email: string;
  city: string;
  address: string;
  occasion: string;
  eventName: string;
  eventDate: string;
  eventEndDate: string;
  venue: string;
  guests: string;
  services: string;
  source: string;
  platform: string;
  campaign: string;
  bookingNumber: string;
  isReferralClient: boolean;
  referredBy: string;
  referredByType: string;
  referredByChain: string[];
  referredClients: ReferredLeadSummary[];
  totalProjects: number;
  completedProjects: number;
  totalValue: number;
  paidAmount: number;
  balanceAmount: number;
  paymentMode: string;
  paymentRef: string;
  paymentDate: string;
  status: ClientStatus;
  createdAt: string;
  quotationDate: string;
  bookedAt: string;
  followUpDates: string[];
  notes: string;
  eventsCount: number;
  eventsList: { id: string; name: string; date?: string; venue?: string }[];
  customEntries: [string, string][];
  lead?: Lead;
  project?: Project;
}

const fmtDMY = (iso?: string) => {
  if (!iso) return "—";
  const d = new Date(iso.includes("T") ? iso : `${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

const fmtPhoneDisplay = (phone?: string) => {
  if (!phone) return "—";
  const cleaned = phone.replace(/^\+?91[\s-]?/, "").trim();
  return cleaned ? `+91 ${cleaned}` : "—";
};

function statusBadgeClass(st: ClientStatus) {
  if (st === "Completed") return "border-sky-200 bg-sky-50 text-sky-700";
  if (st === "Ongoing") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-emerald-200 bg-emerald-50 text-emerald-700";
}

function sourceBadgeStyle(source: string, isRef: boolean): string {
  if (isRef) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  const t = source.toLowerCase();
  if (t.includes("insta") || t.includes("meta") || t.includes("fb") || t.includes("facebook")) {
    return "border-purple-200 bg-purple-50 text-purple-700";
  }
  if (t.includes("google") || t.includes("sheet")) {
    return "border-blue-200 bg-blue-50 text-blue-700";
  }
  if (t.includes("web") || t.includes("site") || t.includes("inquiry")) {
    return "border-amber-200 bg-amber-50 text-amber-800";
  }
  return "border-slate-200 bg-slate-50 text-slate-700";
}

function referralTypeLabel(t?: Lead["referredByType"]): string {
  if (t === "client") return "Past Client";
  if (t === "team") return "Team Member";
  if (t === "partner") return "Partner / Vendor";
  if (t === "other") return "Other";
  return "";
}

function matchesSourceFilter(c: ClientRecord, filter: SourceFilter): boolean {
  if (filter === "all") return true;
  if (filter === "referral") return c.isReferralClient;
  const s = `${c.source} ${c.platform}`.toLowerCase();
  if (filter === "meta") return /meta|insta|fb|facebook/i.test(s);
  if (filter === "google") return /google|sheet/i.test(s);
  if (filter === "website") return /web|site|inquiry/i.test(s);
  return !c.isReferralClient && !/meta|insta|fb|facebook|google|sheet|web|site|inquiry/i.test(s);
}

const SOURCE_FILTER_LABELS: Record<SourceFilter, string> = {
  all: "All Sources",
  referral: "Referral Only",
  meta: "Meta / Instagram",
  google: "Google Ads",
  website: "Website",
  manual: "Walk-in / Direct",
};

export default function ClientsPage() {
  const s = useStore();

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | ClientStatus>("all");
  const [sourceFilter, setSourceFilter] = React.useState<SourceFilter>("all");
  const [eventFilter, setEventFilter] = React.useState<string>("all");
  const [openMenu, setOpenMenu] = React.useState<"status" | "source" | "event" | null>(null);
  const [sortBy, setSortBy] = React.useState<
    "name" | "referrals" | "totalProjects" | "completedProjects" | "value"
  >("value");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("desc");

  const [selectedClientId, setSelectedClientId] = React.useState<string | null>(null);
  const [addClientOpen, setAddClientOpen] = React.useState(false);
  const [extraTextDraft, setExtraTextDraft] = React.useState("");
  const [extraFieldsDraft, setExtraFieldsDraft] = React.useState<
    { id: string; key: string; value: string }[]
  >([]);
  const [projectExtras, setProjectExtras] = React.useState<
    Record<string, { text: string; fields: Record<string, string> }>
  >(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem("studio_crm_client_additional_details");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  React.useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(`[data-dropdown-root="${openMenu}"]`)) return;
      setOpenMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  React.useEffect(() => {
    if (!selectedClientId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedClientId(null);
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
    if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`;

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.paddingRight = prevBodyPaddingRight;
      html.style.overscrollBehavior = prevHtmlOverscroll;
    };
  }, [selectedClientId]);

  const clients: ClientRecord[] = React.useMemo(() => {
    const out: ClientRecord[] = [];
    const seenProjectIds = new Set<string>();
    const seenPhones = new Set<string>();

    const normPhone = (p?: string) => (p || "").replace(/\D/g, "").slice(-10);

    const findReferredClients = (clientName: string, leadId?: string): ReferredLeadSummary[] => {
      const lowerName = clientName.trim().toLowerCase();
      return s.leads
        .filter((other) => {
          if (leadId && other.id === leadId) return false;
          if (leadId && other.referredByLeadId === leadId) return true;
          if (lowerName && other.referredBy && other.referredBy.trim().toLowerCase() === lowerName) {
            return true;
          }
          return false;
        })
        .map((other) => ({
          id: other.id,
          name: other.name,
          occasion: other.occasion || "Event",
          status: deriveDetailStatus(other),
        }));
    };

    const resolveReferralChain = (lead: Lead): string[] => {
      const chain: string[] = [];
      let cur: Lead | undefined = lead;
      const seen = new Set<string>([lead.id]);
      while (cur?.referredByLeadId && !seen.has(cur.referredByLeadId)) {
        const up = s.leads.find((x) => x.id === cur!.referredByLeadId);
        if (!up) break;
        chain.unshift(up.name);
        seen.add(up.id);
        cur = up;
      }
      if (chain.length === 0 && lead.referredBy) {
        chain.push(lead.referredBy);
      }
      return chain;
    };

    const collectFollowUpDates = (lead: Lead): string[] => {
      const dates: string[] = [];
      if (lead.followUps && lead.followUps.length > 0) {
        const sorted = [...lead.followUps].sort((a, b) =>
          (a.date || a.doneAt || a.createdAt).localeCompare(b.date || b.doneAt || b.createdAt)
        );
        for (const fu of sorted) {
          const d = fu.doneAt || fu.date || "";
          if (d) dates.push(d);
        }
        if (
          lead.followUpAt &&
          !dates.some((d) => d.slice(0, 10) === lead.followUpAt!.slice(0, 10))
        ) {
          dates.push(lead.followUpAt);
        }
      } else {
        if (lead.lastContactedAt) dates.push(lead.lastContactedAt);
        if (
          lead.followUpAt &&
          lead.followUpAt.slice(0, 10) !== lead.lastContactedAt?.slice(0, 10)
        ) {
          dates.push(lead.followUpAt);
        }
      }
      return dates;
    };

    const projectValueOf = (p: Project): number => {
      if (p.budget && p.budget > 0) return p.budget;
      const lp = s.proposals.find((pr) => pr.projectId === p.id || pr.id === p.proposalId);
      if (lp) {
        const gt = price(lp).grandTotal;
        if (gt > 0) return gt;
      }
      return p.events.reduce(
        (sum, ev) => sum + (ev.coverage ?? []).reduce((cs, c) => cs + (c.price || 0) * (c.qty || 1), 0),
        0
      );
    };

    const isProjectCompleted = (p: Project): boolean =>
      p.state === "completed" || p.stage === "delivered" || p.stage === "closed";

    for (const l of s.leads) {
      const ds = deriveDetailStatus(l);
      const lPhoneKey = normPhone(l.phone);
      const lNameKey = l.name.trim().toLowerCase();
      const matchingProjs = s.projects.filter(
        (p) =>
          p.state !== "archived" &&
          p.stage !== "cancelled" &&
          (p.leadId === l.id ||
            (lPhoneKey && normPhone(p.clientPhone) === lPhoneKey) ||
            (lNameKey && p.clientName.trim().toLowerCase() === lNameKey))
      );
      const linkedProj = matchingProjs[0];
      const isClientLead =
        ds === "Booking Confirmed" ||
        ds === "Completed" ||
        l.funnel?.status === "booked" ||
        l.funnel?.status === "complete" ||
        matchingProjs.length > 0;

      if (!isClientLead) continue;
      for (const mp of matchingProjs) seenProjectIds.add(mp.id);
      if (lPhoneKey) seenPhones.add(lPhoneKey);

      const linkedProp = s.proposals.find(
        (pr) => pr.leadId === l.id || (linkedProj && pr.projectId === linkedProj.id)
      );
      const propTotal = linkedProp ? price(linkedProp).grandTotal : 0;
      const sumProjsValue = matchingProjs.reduce((sum, mp) => sum + projectValueOf(mp), 0);
      const totalValue =
        sumProjsValue ||
        propTotal ||
        l.funnel?.quotation?.amount ||
        (Number(l.budgetAmount) || 0);

      const totalProjects = matchingProjs.length > 0 ? matchingProjs.length : 1;
      const completedProjects =
        matchingProjs.length > 0
          ? matchingProjs.filter(isProjectCompleted).length
          : ds === "Completed" || l.funnel?.status === "complete"
            ? 1
            : 0;

      const projIdsSet = new Set(matchingProjs.map((mp) => mp.id));
      const projPays =
        projIdsSet.size > 0
          ? s.payments.filter((pay) => projIdsSet.has(pay.projectId))
          : [];
      const projPayments = projPays.reduce((sum, pay) => sum + pay.amount, 0);
      const advPaid =
        l.funnel?.advance?.status === "paid" ? l.funnel.advance.amount || 0 : 0;
      const paidAmount = Math.max(projPayments, advPaid);
      const balanceAmount = Math.max(0, totalValue - paidAmount);
      const lastPay = projPays[projPays.length - 1];

      let status: ClientStatus = "Booked";
      if (
        ds === "Completed" ||
        l.funnel?.status === "complete" ||
        (matchingProjs.length > 0 && matchingProjs.every(isProjectCompleted))
      ) {
        status = "Completed";
      } else if (
        matchingProjs.some((mp) =>
          ["shooting", "editing", "review", "printing"].includes(mp.stage)
        )
      ) {
        status = "Ongoing";
      }

      const firstEv = linkedProj?.events?.[0] || l.events?.[0];
      const lastEv =
        l.events && l.events.length > 1
          ? l.events[l.events.length - 1]
          : linkedProj?.events && linkedProj.events.length > 1
            ? linkedProj.events[linkedProj.events.length - 1]
            : firstEv;

      const refLead = l.referredByLeadId
        ? s.leads.find((x) => x.id === l.referredByLeadId)
        : undefined;
      const referredBy = l.referredBy || refLead?.name || "";
      const refFlag = isReferral(l) || Boolean(referredBy);

      const evList =
        linkedProj?.events?.length
          ? linkedProj.events.map((ev) => ({
              id: ev.id,
              name: ev.name,
              date: ev.date,
              venue: ev.venue,
            }))
          : (l.events ?? []).map((ev) => ({
              id: ev.id,
              name: ev.name,
              date: ev.date,
              venue: ev.venue,
            }));

      out.push({
        id: l.id,
        name: l.name,
        phone: l.phone,
        alternatePhone: l.alternatePhone || "",
        whatsappNumber: l.whatsappNumber || l.phone || "",
        email: l.email || linkedProj?.clientEmail || "",
        city: l.city || "",
        address: l.address || linkedProj?.address || l.city || "",
        occasion: l.occasion || linkedProj?.occasion || "Wedding",
        eventName:
          l.eventName ||
          (linkedProj?.title && linkedProj.title !== "Untitled event" ? linkedProj.title : "") ||
          firstEv?.name ||
          l.occasion ||
          "Event",
        eventDate: l.eventStartDate || firstEv?.date || "",
        eventEndDate: l.eventEndDate || lastEv?.date || "",
        venue: l.venue || firstEv?.venue || linkedProj?.address || "",
        guests: l.guests || "",
        services: l.services || "",
        source: l.source || "Manual",
        platform: l.platform || "",
        campaign: l.campaign || "",
        bookingNumber: linkedProj?.number || linkedProp?.number || "",
        isReferralClient: refFlag,
        referredBy,
        referredByType: referralTypeLabel(l.referredByType) || (refFlag ? "Referral" : ""),
        referredByChain: resolveReferralChain(l),
        referredClients: findReferredClients(l.name, l.id),
        totalProjects,
        completedProjects,
        totalValue,
        paidAmount,
        balanceAmount,
        paymentMode: lastPay?.method || l.funnel?.advance?.mode || "",
        paymentRef: lastPay?.reference || l.funnel?.advance?.reference || "",
        paymentDate: lastPay?.date || l.funnel?.advance?.date || "",
        status,
        createdAt: l.createdAt || "",
        quotationDate:
          l.funnel?.quotation?.sentAt ||
          l.funnel?.quotation?.requestedAt ||
          linkedProp?.sentAt ||
          linkedProp?.createdAt ||
          "",
        bookedAt:
          linkedProp?.bookedAt ||
          l.funnel?.advance?.date ||
          l.funnel?.updatedAt ||
          l.createdAt ||
          "",
        followUpDates: collectFollowUpDates(l),
        notes: l.notes || linkedProj?.clientNotes?.map((n) => n.text).join("\n") || "",
        eventsCount: evList.length || 1,
        eventsList: evList,
        customEntries: Object.entries(l.customFields ?? {}),
        lead: l,
        project: linkedProj,
      });
    }

    for (const p of s.projects) {
      if (p.state === "archived" || p.stage === "cancelled") continue;
      if (seenProjectIds.has(p.id)) continue;
      const phoneKey = normPhone(p.clientPhone);
      if (phoneKey && seenPhones.has(phoneKey)) continue;
      const nameKey = p.clientName.trim().toLowerCase();

      const clientProjs = s.projects.filter(
        (other) =>
          other.state !== "archived" &&
          other.stage !== "cancelled" &&
          !seenProjectIds.has(other.id) &&
          (other.id === p.id ||
            (phoneKey && normPhone(other.clientPhone) === phoneKey) ||
            (nameKey && other.clientName.trim().toLowerCase() === nameKey))
      );
      for (const cp of clientProjs) seenProjectIds.add(cp.id);
      if (phoneKey) seenPhones.add(phoneKey);

      const linkedProp = s.proposals.find((pr) => pr.projectId === p.id || pr.id === p.proposalId);
      const totalValue = clientProjs.reduce((sum, cp) => sum + projectValueOf(cp), 0);
      const totalProjects = clientProjs.length;
      const completedProjects = clientProjs.filter(isProjectCompleted).length;

      const cpIds = new Set(clientProjs.map((cp) => cp.id));
      const projPays = s.payments.filter((pay) => cpIds.has(pay.projectId));
      const paidAmount = projPays.reduce((sum, pay) => sum + pay.amount, 0);
      const balanceAmount = Math.max(0, totalValue - paidAmount);
      const lastPay = projPays[projPays.length - 1];

      let status: ClientStatus = "Booked";
      if (clientProjs.every(isProjectCompleted)) status = "Completed";
      else if (
        clientProjs.some((cp) => ["shooting", "editing", "review", "printing"].includes(cp.stage))
      ) {
        status = "Ongoing";
      }

      const firstEv = p.events?.[0];
      const lastEv = p.events && p.events.length > 1 ? p.events[p.events.length - 1] : firstEv;

      const servicesFromCoverage = Array.from(
        new Set(
          p.events.flatMap((ev) =>
            (ev.coverage ?? []).map(
              (c) => c.custom || s.crewRoles.find((r) => r.id === c.roleId)?.name || ""
            )
          )
        )
      )
        .filter(Boolean)
        .join(", ");

      out.push({
        id: p.id,
        name: p.clientName,
        phone: p.clientPhone || "",
        alternatePhone: "",
        whatsappNumber: p.clientPhone || "",
        email: p.clientEmail || "",
        city: p.address?.split(",").pop()?.trim() || "",
        address: p.address || "",
        occasion: p.occasion || "Wedding",
        eventName:
          (p.title && p.title !== "Untitled event" ? p.title : "") ||
          firstEv?.functions?.map((f) => f.name).join(" & ") ||
          firstEv?.name ||
          p.occasion ||
          "Event",
        eventDate: firstEv?.date || "",
        eventEndDate: lastEv?.date || "",
        venue: firstEv?.venue || p.address || "",
        guests: "",
        services: projectExtras[p.id]?.text ?? servicesFromCoverage,
        source: "Direct Booking",
        platform: "",
        campaign: "",
        bookingNumber: p.number || "",
        isReferralClient: false,
        referredBy: "",
        referredByType: "",
        referredByChain: [],
        referredClients: findReferredClients(p.clientName, p.leadId),
        totalProjects,
        completedProjects,
        totalValue,
        paidAmount,
        balanceAmount,
        paymentMode: lastPay?.method || "",
        paymentRef: lastPay?.reference || "",
        paymentDate: lastPay?.date || "",
        status,
        createdAt: p.schedule?.[0]?.due || firstEv?.date || TODAY,
        quotationDate: linkedProp?.sentAt || linkedProp?.createdAt || "",
        bookedAt: linkedProp?.bookedAt || p.schedule?.[0]?.due || TODAY,
        followUpDates: [],
        notes: p.clientNotes?.map((n) => n.text).join("\n") || "",
        eventsCount: p.events?.length || 1,
        eventsList: (p.events ?? []).map((ev) => ({
          id: ev.id,
          name: ev.functions?.length ? `${ev.name} (${ev.functions.map((f) => f.name).join(", ")})` : ev.name,
          date: ev.date,
          venue: ev.venue,
        })),
        customEntries: Object.entries(projectExtras[p.id]?.fields ?? {}),
        project: p,
      });
    }

    return out;
  }, [s.leads, s.projects, s.proposals, s.payments, s.crewRoles, projectExtras]);

  const selectedClient = React.useMemo(
    () => (selectedClientId ? clients.find((x) => x.id === selectedClientId) ?? null : null),
    [clients, selectedClientId]
  );

  React.useEffect(() => {
    if (!selectedClient) return;
    setExtraTextDraft(selectedClient.services || "");
    setExtraFieldsDraft(
      selectedClient.customEntries.map(([key, value]) => ({
        id: uid("cf"),
        key,
        value,
      }))
    );
  }, [selectedClient?.id]);

  const saveAdditionalDetails = (c: ClientRecord) => {
    const cleanedFields: Record<string, string> = {};
    for (const row of extraFieldsDraft) {
      const k = row.key.trim();
      const v = row.value.trim();
      if (k && v) cleanedFields[k] = v;
    }
    const cleanedText = extraTextDraft.trim();

    if (c.lead) {
      s.patch("leads", c.lead.id, {
        services: cleanedText || undefined,
        customFields: Object.keys(cleanedFields).length > 0 ? cleanedFields : undefined,
      });
    } else {
      const next = {
        ...projectExtras,
        [c.id]: { text: cleanedText, fields: cleanedFields },
      };
      setProjectExtras(next);
      try {
        localStorage.setItem("studio_crm_client_additional_details", JSON.stringify(next));
      } catch {
      }
    }
    toast("Additional details saved");
  };

  const eventTypes = React.useMemo(() => {
    const set = new Set<string>();
    for (const c of clients) {
      if (c.occasion) set.add(c.occasion);
    }
    return Array.from(set).sort();
  }, [clients]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients
      .filter((c) => {
        if (statusFilter !== "all" && c.status !== statusFilter) return false;
        if (!matchesSourceFilter(c, sourceFilter)) return false;
        if (eventFilter !== "all" && c.occasion !== eventFilter) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.venue.toLowerCase().includes(q) ||
          c.city.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q) ||
          c.eventName.toLowerCase().includes(q) ||
          c.occasion.toLowerCase().includes(q) ||
          c.source.toLowerCase().includes(q) ||
          c.campaign.toLowerCase().includes(q) ||
          c.referredBy.toLowerCase().includes(q) ||
          c.bookingNumber.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dir = sortDir === "asc" ? 1 : -1;
        if (sortBy === "name") return a.name.localeCompare(b.name) * dir;
        if (sortBy === "referrals") return (a.referredClients.length - b.referredClients.length) * dir;
        if (sortBy === "totalProjects") return (a.totalProjects - b.totalProjects) * dir;
        if (sortBy === "completedProjects") return (a.completedProjects - b.completedProjects) * dir;
        return (a.totalValue - b.totalValue) * dir;
      });
  }, [clients, search, statusFilter, sourceFilter, eventFilter, sortBy, sortDir]);

  const toggleSort = (
    col: "name" | "referrals" | "totalProjects" | "completedProjects" | "value"
  ) => {
    if (sortBy === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortBy(col);
      setSortDir(col === "name" ? "asc" : "desc");
    }
  };

  const handleDownloadClientQuotation = (c: ClientRecord) => {
    const linkedProp = s.proposals.find(
      (pr) => (c.lead && pr.leadId === c.lead.id) || (c.project && pr.projectId === c.project.id)
    );
    if (c.lead?.funnel?.quotation?.fileUrl && !linkedProp) {
      const a = document.createElement("a");
      a.href = c.lead.funnel.quotation.fileUrl;
      a.download = c.lead.funnel.quotation.fileName || `Quotation-${c.name.replace(/\s+/g, "-")}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast("Quotation downloaded!");
      return;
    }

    if (linkedProp) {
      const v2 = linkedProp.builder?.v2;
      const prCalc = price(linkedProp);
      downloadQuotationPdf({
        number: linkedProp.number,
        date: linkedProp.createdAt.slice(0, 10) || TODAY,
        validUntil: linkedProp.validUntil,
        brand: s.brand,
        business: s.business,
        clientName: c.name,
        clientPhone: c.phone,
        clientEmail: c.email,
        occasion: c.occasion,
        address: c.address,
        events:
          v2?.events && v2.events.length > 0
            ? v2.events
            : c.project?.events ||
              linkedProp.events.map((ev) => ({
                id: ev.id,
                name: ev.name,
                date: ev.date || "",
                venue: ev.venue,
                dayType: "full" as const,
                coverage: ev.crew.map((cr) => ({
                  id: cr.id,
                  roleId: cr.roleId,
                  dayType: cr.rateType === "single" ? ("half" as const) : ("full" as const),
                  qty: cr.qty,
                  price: cr.rate,
                })),
                slots: [],
              })),
        roleNameOf: (roleId?: string, custom?: string) =>
          custom || s.crewRoles.find((r) => r.id === roleId)?.name || "Coverage",
        deliverables: c.project?.deliverables ?? [],
        extras: v2?.extras ?? [],
        calcPrice: linkedProp.builder?.basePrice ?? prCalc.clientTotal,
        bufferAmt: 0,
        discount: linkedProp.discount || 0,
        subtotal: linkedProp.totalOverride ?? prCalc.clientTotal,
        gstAmt: prCalc.gstAmount,
        gstRate: linkedProp.gstPct || s.business.gstPct || 18,
        netPrice: prCalc.grandTotal,
        advanceAmt: linkedProp.builder?.advanceAmt ?? linkedProp.advance?.amount ?? c.paidAmount,
        milestones: linkedProp.builder?.ms ?? [],
        terms: v2?.terms ?? getDefaultStudioTerms(),
      });
      toast(`Quotation ${linkedProp.number} PDF downloaded!`);
      return;
    }

    const quoteNum = c.bookingNumber || `QT-${c.id.replace(/\W+/g, "").slice(-4).toUpperCase() || "0001"}`;
    const evs = c.project?.events?.length
      ? c.project.events
      : [
          {
            id: uid("pe"),
            name: c.eventName,
            date: c.eventDate || "",
            venue: c.venue || "",
            dayType: "full" as const,
            coverage: [],
            slots: [],
          },
        ];

    downloadQuotationPdf({
      number: quoteNum,
      date: (c.bookedAt || TODAY).slice(0, 10),
      brand: s.brand,
      business: s.business,
      clientName: c.name,
      clientPhone: c.phone,
      clientEmail: c.email,
      occasion: c.occasion,
      address: c.address,
      events: evs,
      roleNameOf: (roleId?: string, custom?: string) =>
        custom || s.crewRoles.find((r) => r.id === roleId)?.name || "Coverage",
      deliverables: c.project?.deliverables ?? [],
      extras: [],
      calcPrice: c.totalValue,
      bufferAmt: 0,
      discount: 0,
      subtotal: c.totalValue,
      gstAmt: 0,
      gstRate: 0,
      netPrice: c.totalValue,
      advanceAmt: c.paidAmount,
      milestones: [],
      terms: getDefaultStudioTerms(),
    });
    toast(`Quotation ${quoteNum} PDF downloaded!`);
  };

  const bookedCount = clients.filter((c) => c.status === "Booked").length;
  const ongoingCount = clients.filter((c) => c.status === "Ongoing").length;
  const referralClientsCount = clients.filter((c) => c.isReferralClient).length;
  const totalReferralsBrought = clients.reduce((sum, c) => sum + c.referredClients.length, 0);
  const totalRevenue = clients.reduce((sum, c) => sum + c.totalValue, 0);
  const totalPaid = clients.reduce((sum, c) => sum + c.paidAmount, 0);

  return (
    <div className="omni-surface min-h-screen w-full">
      <CloudboardLeadsHeader
        title="Clients"
        subtitle="Complete client directory with referral origin, source, events, and payments"
        breadcrumbLabel="Clients"
        breadcrumbCount={clients.length}
        icon={<Users size={18} />}
        actions={
          <>
            <Link href="/lead-list" className={CLOUDBOARD_BTN_SECONDARY}>
              <Users size={14} />
              <span>All Leads</span>
            </Link>
            <button
              type="button"
              onClick={() => setAddClientOpen(true)}
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              <UserPlus size={14} />
              <span>Add Client</span>
            </button>
          </>
        }
      />

      <div className="mx-auto max-w-[1440px] space-y-5 px-5 pb-12 pt-5 sm:px-8">
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] px-5 py-4 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
              <span>Total Clients</span>
              <Users size={14} className="text-[#8D1FE4]" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-[var(--omni-ink)]">
              {clients.length}
            </div>
            <div className="mt-1 text-[12px] font-medium text-[var(--omni-muted)]">
              Confirmed &amp; active studio clients
            </div>
          </div>

          <div className="rounded-2xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] px-5 py-4 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
              <span>Booked / Ongoing</span>
              <CalendarCheck size={14} className="text-emerald-600" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-[var(--omni-ink)]">
              {bookedCount + ongoingCount}
            </div>
            <div className="mt-1 text-[12px] font-medium text-[var(--omni-muted)]">
              {bookedCount} booked · {ongoingCount} ongoing
            </div>
          </div>

          <div className="rounded-2xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] px-5 py-4 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
              <span>Referrals</span>
              <Share2 size={14} className="text-emerald-600" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-[var(--omni-ink)]">
              {referralClientsCount}
            </div>
            <div className="mt-1 text-[12px] font-medium text-[var(--omni-muted)]">
              {totalReferralsBrought} new {totalReferralsBrought === 1 ? "lead" : "leads"} referred by clients
            </div>
          </div>

          <div className="rounded-2xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] px-5 py-4 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
              <span>Total Booking Value</span>
              <Wallet size={14} className="text-[#8D1FE4]" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-[var(--omni-ink)]">
              {rupee(totalRevenue)}
            </div>
            <div className="mt-1 text-[12px] font-medium text-emerald-700">
              {rupee(totalPaid)} collected
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative" data-dropdown-root="source">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === "source" ? null : "source"))}
                className="flex h-10 w-[184px] items-center justify-between gap-2 rounded-full border border-[rgb(var(--line))] bg-[rgb(var(--card))] px-4 text-[13px] font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/45"
              >
                <span className="truncate">{SOURCE_FILTER_LABELS[sourceFilter]}</span>
                <ChevronDown
                  size={14}
                  className={cn(
                    "shrink-0 text-[var(--omni-muted)] transition-transform",
                    openMenu === "source" && "rotate-180"
                  )}
                />
              </button>
              {openMenu === "source" && (
                <div className="absolute left-0 top-full z-[90] mt-1.5 w-full rounded-2xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] p-1.5 shadow-xl">
                  {(Object.keys(SOURCE_FILTER_LABELS) as SourceFilter[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setSourceFilter(key);
                        setOpenMenu(null);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[12.5px] font-semibold transition",
                        sourceFilter === key
                          ? "bg-[#EFE7FA] text-[#7C3AED]"
                          : "text-[var(--omni-ink)] hover:bg-black/[0.04]"
                      )}
                    >
                      <span>{SOURCE_FILTER_LABELS[key]}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative" data-dropdown-root="status">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === "status" ? null : "status"))}
                className="flex h-10 w-[158px] items-center justify-between gap-2 rounded-full border border-[rgb(var(--line))] bg-[rgb(var(--card))] px-4 text-[13px] font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/45"
              >
                <span className="truncate">
                  {statusFilter === "all" ? "All Status" : statusFilter}
                </span>
                <ChevronDown
                  size={14}
                  className={cn(
                    "shrink-0 text-[var(--omni-muted)] transition-transform",
                    openMenu === "status" && "rotate-180"
                  )}
                />
              </button>
              {openMenu === "status" && (
                <div className="absolute left-0 top-full z-[90] mt-1.5 w-full rounded-2xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] p-1.5 shadow-xl">
                  {(["all", "Booked", "Ongoing", "Completed"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setStatusFilter(st);
                        setOpenMenu(null);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[12.5px] font-semibold transition",
                        statusFilter === st
                          ? "bg-[#EFE7FA] text-[#7C3AED]"
                          : "text-[var(--omni-ink)] hover:bg-black/[0.04]"
                      )}
                    >
                      <span>{st === "all" ? "All Status" : st}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative" data-dropdown-root="event">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === "event" ? null : "event"))}
                className="flex h-10 w-[170px] items-center justify-between gap-2 rounded-full border border-[rgb(var(--line))] bg-[rgb(var(--card))] px-4 text-[13px] font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/45"
              >
                <span className="truncate">
                  {eventFilter === "all" ? "All Events" : eventFilter}
                </span>
                <ChevronDown
                  size={14}
                  className={cn(
                    "shrink-0 text-[var(--omni-muted)] transition-transform",
                    openMenu === "event" && "rotate-180"
                  )}
                />
              </button>
              {openMenu === "event" && (
                <div className="absolute left-0 top-full z-[90] mt-1.5 w-full rounded-2xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] p-1.5 shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setEventFilter("all");
                      setOpenMenu(null);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[12.5px] font-semibold transition",
                      eventFilter === "all"
                        ? "bg-[#EFE7FA] text-[#7C3AED]"
                        : "text-[var(--omni-ink)] hover:bg-black/[0.04]"
                    )}
                  >
                    <span>All Events</span>
                  </button>
                  {eventTypes.map((ev) => (
                    <button
                      key={ev}
                      type="button"
                      onClick={() => {
                        setEventFilter(ev);
                        setOpenMenu(null);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[12.5px] font-semibold transition",
                        eventFilter === ev
                          ? "bg-[#EFE7FA] text-[#7C3AED]"
                          : "text-[var(--omni-ink)] hover:bg-black/[0.04]"
                      )}
                    >
                      <span className="truncate">{ev}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="relative w-full sm:w-[310px]">
            <Search
              size={14}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--omni-muted)]"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client, phone, referral, source, venue..."
              className="h-10 w-full rounded-full border border-[rgb(var(--line))] bg-[rgb(var(--card))] pl-9 pr-4 text-[13px] font-medium text-[var(--omni-ink)] outline-none transition placeholder:text-[var(--omni-muted)] focus:border-[#8D1FE4]/50"
            />
          </div>
        </div>

        <div className="overflow-hidden rounded-[24px] border border-[rgb(var(--line))] bg-[rgb(var(--card))] shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[rgb(var(--line))] bg-black/[0.015] text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--omni-muted)]">
                  <th className="px-5 py-3.5">
                    <button
                      type="button"
                      onClick={() => toggleSort("name")}
                      className="inline-flex items-center gap-1 hover:text-[var(--omni-ink)]"
                    >
                      <span>Client &amp; Contact</span>
                      <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th className="px-4 py-3.5">How They Came / Referral</th>
                  <th className="px-4 py-3.5 text-center">
                    <button
                      type="button"
                      onClick={() => toggleSort("referrals")}
                      className="inline-flex items-center gap-1 hover:text-[var(--omni-ink)]"
                    >
                      <span>Referral Count</span>
                      <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th className="px-4 py-3.5 text-center">
                    <button
                      type="button"
                      onClick={() => toggleSort("totalProjects")}
                      className="inline-flex items-center gap-1 hover:text-[var(--omni-ink)]"
                    >
                      <span>Total Projects</span>
                      <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th className="px-4 py-3.5 text-center">
                    <button
                      type="button"
                      onClick={() => toggleSort("completedProjects")}
                      className="inline-flex items-center gap-1 hover:text-[var(--omni-ink)]"
                    >
                      <span>Completed Projects</span>
                      <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th className="px-5 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("value")}
                      className="inline-flex items-center gap-1 hover:text-[var(--omni-ink)]"
                    >
                      <span>Total Project Value</span>
                      <ArrowUpDown size={11} />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgb(var(--line))] text-[13px]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-14 text-center">
                      <div className="mx-auto max-w-sm space-y-2">
                        <div className="text-sm font-semibold text-[var(--omni-ink)]">
                          No clients found
                        </div>
                        <p className="text-xs text-[var(--omni-muted)]">
                          Confirmed bookings from All Leads or newly added clients will appear here with full contact and referral details.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedClientId(c.id)}
                      className="group cursor-pointer transition-colors hover:bg-black/[0.02]"
                    >
                      <td className="px-5 py-3.5 align-top">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedClientId(c.id);
                          }}
                          className="text-left text-[14px] font-bold text-[var(--omni-ink)] transition hover:text-[#8D1FE4]"
                        >
                          {c.name}
                        </button>
                        <div className="mt-1 space-y-0.5 text-[12px] text-[var(--omni-muted)]">
                          <div className="flex items-center gap-1.5 font-mono">
                            <Phone size={11} className="shrink-0" />
                            <span>{fmtPhoneDisplay(c.phone)}</span>
                            {c.alternatePhone && (
                              <span className="text-[11px]">/ {c.alternatePhone}</span>
                            )}
                          </div>
                          {c.email && (
                            <div className="flex items-center gap-1.5">
                              <Mail size={11} className="shrink-0" />
                              <span className="max-w-[210px] truncate">{c.email}</span>
                            </div>
                          )}
                          {(c.address || c.city) && (
                            <div className="flex items-center gap-1.5">
                              <Building2 size={11} className="shrink-0" />
                              <span className="max-w-[210px] truncate">
                                {c.address || c.city}
                              </span>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                              sourceBadgeStyle(c.source, c.isReferralClient)
                            )}
                          >
                            {c.isReferralClient && <Share2 size={10} />}
                            <span>{c.isReferralClient ? "Referral" : c.source}</span>
                          </span>
                          {c.campaign && (
                            <span className="inline-flex items-center rounded-full border border-teal-300/70 bg-teal-50/70 px-2 py-0.5 text-[10.5px] font-semibold text-teal-800">
                              {c.campaign}
                            </span>
                          )}
                          {c.platform && (
                            <span className="inline-flex items-center rounded-full border border-[rgb(var(--line))] px-2 py-0.5 text-[10.5px] font-medium text-[var(--omni-muted)]">
                              {c.platform}
                            </span>
                          )}
                        </div>

                        {c.isReferralClient ? (
                          <div className="mt-1.5 space-y-0.5 text-[12px]">
                            <div className="flex items-center gap-1 font-semibold text-emerald-700">
                              <UserCheck size={12} className="shrink-0" />
                              <span>
                                Referred by: {c.referredBy || "Not specified"}
                              </span>
                            </div>
                            {c.referredByType && (
                              <div className="text-[11px] font-medium text-[var(--omni-muted)]">
                                Type: {c.referredByType}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="mt-1.5 text-[11.5px] font-medium text-[var(--omni-muted)]">
                            {c.source === "Manual"
                              ? "Walk-in / Direct enquiry"
                              : c.source === "Direct Booking"
                                ? `Direct booking${c.bookingNumber ? ` · ${c.bookingNumber}` : ""}`
                                : `Via ${c.source}${c.campaign ? ` (${c.campaign})` : ""}`}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-center align-middle">
                        <span
                          className={cn(
                            "inline-flex min-w-[34px] items-center justify-center rounded-full border px-2.5 py-1 font-mono text-[12.5px] font-bold tabular",
                            c.referredClients.length > 0
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-[rgb(var(--line))] bg-black/[0.02] text-[var(--omni-muted)]"
                          )}
                        >
                          {c.referredClients.length}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-center align-middle">
                        <span className="inline-flex min-w-[34px] items-center justify-center rounded-full border border-[rgb(var(--line))] bg-black/[0.02] px-2.5 py-1 font-mono text-[12.5px] font-bold text-[var(--omni-ink)] tabular">
                          {c.totalProjects}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-center align-middle">
                        <span
                          className={cn(
                            "inline-flex min-w-[34px] items-center justify-center rounded-full border px-2.5 py-1 font-mono text-[12.5px] font-bold tabular",
                            c.completedProjects > 0
                              ? "border-sky-200 bg-sky-50 text-sky-700"
                              : "border-[rgb(var(--line))] bg-black/[0.02] text-[var(--omni-muted)]"
                          )}
                        >
                          {c.completedProjects}
                        </span>
                      </td>

                      <td className="px-5 py-3.5 text-right align-middle">
                        <span className="font-mono text-[13.5px] font-bold text-[var(--omni-ink)] tabular">
                          {c.totalValue > 0 ? rupee(c.totalValue) : "—"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <LeadModal
        open={addClientOpen}
        defaultStatus="Booking Confirmed"
        onClose={() => setAddClientOpen(false)}
      />

      {selectedClient && (() => {
        const c = selectedClient;
        const timelineSteps: { id: string; label: string; date: string; tone?: "purple" | "emerald" }[] = [
          { id: "created", label: "Created", date: c.createdAt, tone: "purple" },
          ...c.followUpDates.map((d, idx) => ({
            id: `follow_${idx + 1}`,
            label: `Follow-up ${idx + 1}`,
            date: d,
            tone: "purple" as const,
          })),
          { id: "quotation", label: "Quotation", date: c.quotationDate, tone: "purple" },
          { id: "booked", label: "Booked", date: c.bookedAt, tone: "emerald" },
        ];
        if (c.status === "Completed") {
          timelineSteps.push({
            id: "completed",
            label: "Completed",
            date: c.lead?.funnel?.updatedAt || c.eventEndDate || c.eventDate || c.bookedAt,
            tone: "emerald",
          });
        }

        return (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center overscroll-contain bg-black/25 px-4 py-8 backdrop-blur-[2px] sm:px-6 lg:pl-[104px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setSelectedClientId(null);
            }}
          >
            <div className="flex max-h-[78vh] w-full max-w-[1220px] flex-col overflow-hidden rounded-[24px] border border-[rgb(var(--line))] bg-[rgb(var(--card))] shadow-[0_24px_60px_-14px_rgba(17,19,24,0.28)]">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[rgb(var(--line))] bg-white/45 px-6 py-4">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="truncate text-xl font-bold tracking-[-0.02em] text-[var(--omni-ink)]">
                      {c.name}
                    </h2>
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
                        statusBadgeClass(c.status)
                      )}
                    >
                      {c.status}
                    </span>
                    {c.bookingNumber && (
                      <span className="inline-flex items-center rounded-full border border-[rgb(var(--line))] bg-black/[0.03] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--omni-muted)]">
                        {c.bookingNumber}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[13px] font-medium text-[var(--omni-muted)]">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8D1FE4]/25 bg-[#EFE7FA]/70 px-2.5 py-0.5 text-[12px] font-semibold text-[#7C3AED]">
                      <Sparkles size={12} />
                      <span>{c.occasion}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[var(--omni-ink)]">
                      <MapPin size={14} className="shrink-0 text-[#8D1FE4]" />
                      <span>{c.venue || c.address || "Location not specified"}</span>
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {c.project && (
                    <Link
                      href={`/projects/${c.project.id}`}
                      onClick={() => setSelectedClientId(null)}
                      className="omni-pill inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/50"
                    >
                      <ExternalLink size={13} className="text-[#8D1FE4]" />
                      <span>Open Project</span>
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownloadClientQuotation(c)}
                    className="omni-btn-dark inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition hover:opacity-95"
                  >
                    <Download size={14} />
                    <span>Download Quotation</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedClientId(null)}
                    aria-label="Close"
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-[rgb(var(--line))] bg-black/[0.03] text-[var(--omni-muted)] transition hover:bg-black/[0.07] hover:text-[var(--omni-ink)]"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 py-5">
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="space-y-3 rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] p-4">
                    <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                      Client Info
                    </div>
                    <div className="space-y-2.5 text-[13px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                          <Phone size={13} />
                          Phone
                        </span>
                        {c.phone ? (
                          <a
                            href={`tel:${c.phone}`}
                            className="font-mono font-semibold text-[var(--omni-ink)] hover:text-[#8D1FE4] hover:underline"
                          >
                            {fmtPhoneDisplay(c.phone)}
                          </a>
                        ) : (
                          <span className="text-[var(--omni-muted)]">—</span>
                        )}
                      </div>
                      {c.alternatePhone && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="shrink-0 text-[var(--omni-muted)]">Alt Phone</span>
                          <span className="font-mono font-medium text-[var(--omni-ink)]">
                            {c.alternatePhone}
                          </span>
                        </div>
                      )}
                      {c.whatsappNumber && c.whatsappNumber !== c.phone && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="shrink-0 text-[var(--omni-muted)]">WhatsApp</span>
                          <span className="font-mono font-medium text-[var(--omni-ink)]">
                            {fmtPhoneDisplay(c.whatsappNumber)}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                          <Mail size={13} />
                          Email
                        </span>
                        <span className="truncate font-medium text-[var(--omni-ink)]">
                          {c.email || "—"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="shrink-0 text-[var(--omni-muted)]">City / Address</span>
                        <span className="text-right font-medium text-[var(--omni-ink)]">
                          {c.address || c.city || "—"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] p-4">
                    <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                      How They Came &amp; Referral
                    </div>
                    <div className="space-y-2.5 text-[13px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                          <Tag size={13} />
                          Lead Source
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                            sourceBadgeStyle(c.source, c.isReferralClient)
                          )}
                        >
                          {c.source}
                        </span>
                      </div>

                      {c.campaign && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="shrink-0 text-[var(--omni-muted)]">Campaign</span>
                          <span className="font-semibold text-[var(--omni-ink)]">{c.campaign}</span>
                        </div>
                      )}

                      {c.platform && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="shrink-0 text-[var(--omni-muted)]">Platform</span>
                          <span className="font-medium text-[var(--omni-ink)]">{c.platform}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                          <Share2 size={13} />
                          Came via Referral?
                        </span>
                        <span
                          className={cn(
                            "font-semibold",
                            c.isReferralClient ? "text-emerald-700" : "text-[var(--omni-muted)]"
                          )}
                        >
                          {c.isReferralClient ? "Yes" : "No (Direct / Ads)"}
                        </span>
                      </div>

                      {c.isReferralClient && (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <span className="shrink-0 text-[var(--omni-muted)]">Referred By</span>
                            <span className="text-right font-semibold text-emerald-700">
                              {c.referredByChain.length > 1
                                ? c.referredByChain.join(" → ")
                                : c.referredBy || "—"}
                            </span>
                          </div>
                          {c.referredByType && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="shrink-0 text-[var(--omni-muted)]">Referrer Type</span>
                              <span className="font-medium text-[var(--omni-ink)]">
                                {c.referredByType}
                              </span>
                            </div>
                          )}
                        </>
                      )}

                      {c.referredClients.length > 0 && (
                        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-[12px]">
                          <div className="flex items-center gap-1 font-bold text-emerald-800">
                            <Gift size={12} />
                            <span>
                              Referred {c.referredClients.length}{" "}
                              {c.referredClients.length === 1 ? "client" : "clients"} to studio
                            </span>
                          </div>
                          <div className="mt-1 space-y-0.5 text-emerald-900">
                            {c.referredClients.map((rc) => (
                              <div key={rc.id} className="flex items-center justify-between gap-2">
                                <span className="font-medium">{rc.name}</span>
                                <span className="text-[11px] text-emerald-700">
                                  {rc.occasion} · {rc.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3 rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] p-4">
                    <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                      Event &amp; Payment
                    </div>
                    <div className="space-y-2.5 text-[13px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="shrink-0 text-[var(--omni-muted)]">Event Name</span>
                        <span className="text-right font-semibold text-[var(--omni-ink)]">
                          {c.eventName}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                          <CalendarDays size={13} />
                          Event Date
                        </span>
                        <span className="font-mono font-semibold text-[var(--omni-ink)]">
                          {c.eventDate
                            ? c.eventEndDate && c.eventEndDate !== c.eventDate
                              ? `${fmtDMY(c.eventDate)} → ${fmtDMY(c.eventEndDate)}`
                              : fmtDMY(c.eventDate)
                            : "—"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                          <Wallet size={13} />
                          Package Value
                        </span>
                        <span className="font-mono font-bold text-[var(--omni-ink)]">
                          {c.totalValue > 0 ? rupee(c.totalValue) : "—"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--omni-muted)]">
                          <CreditCard size={13} />
                          Paid / Balance
                        </span>
                        <span className="font-mono text-[12.5px] font-semibold">
                          <span className="text-emerald-700">{rupee(c.paidAmount)}</span>
                          <span className="text-[var(--omni-muted)]"> / </span>
                          <span className="text-amber-700">{rupee(c.balanceAmount)}</span>
                        </span>
                      </div>
                      {(c.paymentMode || c.paymentRef) && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="shrink-0 text-[var(--omni-muted)]">Payment Mode</span>
                          <span className="text-right font-mono text-[12px] font-medium text-[var(--omni-ink)]">
                            {c.paymentMode}
                            {c.paymentRef ? ` · ${c.paymentRef}` : ""}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] px-6 py-4">
                  <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                    Client Timeline
                  </div>
                  <div className="overflow-x-auto">
                    <div className="relative flex w-full min-w-max items-center justify-between gap-10 px-6 pt-10 pb-1">
                      {timelineSteps.length > 1 && (
                        <div className="pointer-events-none absolute left-10 right-10 top-[47px] h-[2px] bg-[rgb(var(--line))]" />
                      )}
                      {timelineSteps.map((step) => {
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

                {c.eventsList.length > 0 && (
                  <div className="rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] p-4">
                    <div className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                      Booked Events ({c.eventsList.length})
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {c.eventsList.map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded-xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] px-3.5 py-2.5 text-xs"
                        >
                          <div className="font-semibold text-[var(--omni-ink)]">{ev.name}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[var(--omni-muted)]">
                            {ev.date && <span className="font-mono">{fmtDMY(ev.date)}</span>}
                            {ev.venue && <span>· {ev.venue}</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid gap-4 md:grid-cols-3">
                  <div className="rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] p-4 md:col-span-2">
                    <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                      Notes
                    </div>
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--omni-ink)]">
                      {c.notes || "No notes added."}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[rgb(var(--line))] bg-black/[0.015] p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                        Additional Details
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setExtraFieldsDraft((prev) => [
                              ...prev,
                              { id: uid("cf"), key: "", value: "" },
                            ])
                          }
                          className="omni-pill inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/50"
                        >
                          <Plus size={11} />
                          <span>Add</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => saveAdditionalDetails(c)}
                          className="omni-btn-dark inline-flex h-7 items-center rounded-full px-3 text-[11px] font-semibold transition hover:opacity-95"
                        >
                          Save
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <textarea
                        rows={2}
                        value={extraTextDraft}
                        onChange={(e) => setExtraTextDraft(e.target.value)}
                        placeholder="Add services or additional client details..."
                        className="w-full resize-none rounded-xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] px-3 py-2 text-[12.5px] leading-relaxed text-[var(--omni-ink)] outline-none transition focus:border-[#8D1FE4]/60"
                      />

                      {extraFieldsDraft.length > 0 && (
                        <div className="space-y-1.5">
                          {extraFieldsDraft.map((row) => (
                            <div key={row.id} className="flex items-center gap-1.5">
                              <input
                                value={row.key}
                                onChange={(e) =>
                                  setExtraFieldsDraft((prev) =>
                                    prev.map((x) =>
                                      x.id === row.id ? { ...x, key: e.target.value } : x
                                    )
                                  )
                                }
                                placeholder="Label"
                                className="h-8 w-[42%] rounded-lg border border-[rgb(var(--line))] bg-[rgb(var(--card))] px-2.5 text-[12px] font-medium text-[var(--omni-ink)] outline-none focus:border-[#8D1FE4]/60"
                              />
                              <input
                                value={row.value}
                                onChange={(e) =>
                                  setExtraFieldsDraft((prev) =>
                                    prev.map((x) =>
                                      x.id === row.id ? { ...x, value: e.target.value } : x
                                    )
                                  )
                                }
                                placeholder="Value"
                                className="h-8 flex-1 rounded-lg border border-[rgb(var(--line))] bg-[rgb(var(--card))] px-2.5 text-[12px] font-medium text-[var(--omni-ink)] outline-none focus:border-[#8D1FE4]/60"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setExtraFieldsDraft((prev) =>
                                    prev.filter((x) => x.id !== row.id)
                                  )
                                }
                                aria-label="Remove detail"
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[rgb(var(--line))] bg-[rgb(var(--card))] text-[var(--omni-muted)] transition hover:border-rose-300 hover:text-rose-600"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

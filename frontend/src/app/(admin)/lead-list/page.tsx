"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { PhoneCall } from "lucide-react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Phone,
  MessageCircle,
  Plus,
  Search,
  Sheet,
  Users,
  CalendarDays,
  UserPlus,
  FolderPlus,
  MoreHorizontal,
  MoreVertical,
  Pencil,
  Trash2,
  XCircle,
  CheckCircle2,
  Clock,
  Heart,
  Megaphone,
  Check,
  FileText,
  Upload,
  CalendarClock,
  CalendarCheck,
  ArrowRight,
  ExternalLink,
  Info,
  ArrowUpDown,
  Download,
  Share2,
  Send,
  Eye,
  Bell,
  BarChart3,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { price } from "@/lib/pricing";
import { downloadQuotationPdf, openQuotationPdf } from "@/lib/quotation-pdf";
import { isReferral } from "@/lib/session";
import { TODAY, addDays, ago, cn, dShort, phonePretty, rupee, waLink } from "@/lib/format";
import type { Lead, LeadDetailStatus, Project, CallLog } from "@/lib/types";
import { REJECT_REASONS } from "@/lib/types";
import { uid } from "@/lib/format";
import {
  Avatar,
  Badge,
  Button,
  Card,
  Confirm,
  EmptyState,
  Field,
  InfoBar,
  Input,
  Menu,
  MenuDivider,
  MenuItem,
  Modal,
  PageHeader,
  PillTabs,
  Select,
  Td,
  Th,
  toast,
} from "@/components/ui";
import {
  LEAD_DETAIL_STATUSES,
  LeadModal,
  deriveDetailStatus,
  mapDetailStatusToPipeline,
} from "@/components/lead-modal";
import {
  LeadsSalesNav,
  CloudboardLeadsHeader,
  CloudboardPillTabs,
  CloudboardClientTile,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/leads-sales-nav";
import { OmniPrismMark } from "@/components/omni-icons";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const cameOn = (l: Lead) => {
  const d = new Date(l.createdAt);
  return Number.isNaN(d.getTime()) ? "" : keyOf(d.getFullYear(), d.getMonth(), d.getDate());
};
type Range = { kind: "all" } | { kind: "month" } | { kind: "day"; date: string };

type StageKey = "leads" | "awareness" | "interest" | "waiting" | "not_interest" | "booked" | "complete";

const STAGES: {
  id: StageKey;
  label: string;
  tone: "accent" | "violet" | "brand" | "warn" | "neutral" | "ok" | "info";
  icon: React.ComponentType<{ size?: number; className?: string }>;
  description: string;
}[] = [
    { id: "leads", label: "New lead", tone: "accent", icon: Users, description: "New enquiries to be called" },
    { id: "awareness", label: "Awareness", tone: "violet", icon: Megaphone, description: "Contacted & requirements discussed" },
    { id: "interest", label: "Quotation shared", tone: "brand", icon: Heart, description: "Quotation sent · client evaluating" },
    { id: "waiting", label: "Waiting", tone: "warn", icon: Clock, description: "Quotation follow-up & decision waiting" },
    { id: "not_interest", label: "Rejected", tone: "neutral", icon: XCircle, description: "Declined or dropped enquiries" },
    { id: "booked", label: "Booked", tone: "ok", icon: CalendarCheck, description: "Advance received & shoot confirmed" },
    { id: "complete", label: "Complete", tone: "info", icon: CheckCircle2, description: "Project delivered & finalized" },
  ];

const NEXT_STAGES: Record<StageKey, StageKey[]> = {
  leads: ["awareness", "not_interest"],
  awareness: ["interest", "not_interest"],
  interest: ["waiting", "not_interest", "booked"],
  waiting: ["not_interest", "booked"],
  not_interest: ["awareness"],
  booked: ["complete"],
  complete: [],
};

function resolveLeadStage(l: Lead, projects: Project[]): StageKey {
  if (l.funnel?.status === "complete") return "complete";
  if (l.funnel?.status === "booked") return "booked";
  if (l.funnel?.status === "not_interested" || l.status === "lost") return "not_interest";
  if (l.funnel?.status === "waiting") return "waiting";
  if (l.funnel?.stage === "awareness" || l.funnel?.status === "contacted") return "awareness";
  if (l.funnel?.status === "asked_quote" || l.funnel?.stage === "interested") return "interest";
  const project = projects.find((p) => p.leadId === l.id);
  if (project) {
    if (project.state === "completed" || project.stage === "delivered") return "complete";
    if (project.stage !== "cancelled") return "booked";
  }
  if (l.status === "proposal") return "interest";
  if (l.status === "contacted") return "awareness";
  return "leads";
}

function sourceTone(src: string): "violet" | "info" | "ok" | "brand" | "neutral" {
  const t = src.toLowerCase();
  return t.includes("insta")
    ? "violet"
    : t.includes("face") || t.includes("meta")
      ? "info"
      : t.includes("refer")
        ? "ok"
        : t.includes("google") || t.includes("sheet")
          ? "brand"
          : "neutral";
}

function sourceChipStyle(src: string): { pill: string; dot: string } {
  const t = (src || "").toLowerCase();
  if (t.includes("insta")) {
    return {
      pill: "border-pink-200 bg-pink-50 text-pink-700 hover:border-pink-300",
      dot: "bg-pink-500",
    };
  }
  if (t.includes("face") || t.includes("meta") || t.includes("fb")) {
    return {
      pill: "border-blue-200 bg-blue-50 text-blue-700 hover:border-blue-300",
      dot: "bg-blue-500",
    };
  }
  if (t.includes("google") || t.includes("sheet")) {
    return {
      pill: "border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-300",
      dot: "bg-amber-500",
    };
  }
  if (t.includes("web") || t.includes("site") || t.includes("inquiry")) {
    return {
      pill: "border-sky-200 bg-sky-50 text-sky-700 hover:border-sky-300",
      dot: "bg-sky-500",
    };
  }
  if (t.includes("refer")) {
    return {
      pill: "border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300",
      dot: "bg-emerald-500",
    };
  }
  return {
    pill: "border-violet-200 bg-violet-50 text-violet-700 hover:border-violet-300",
    dot: "bg-violet-500",
  };
}

function sourceShortLabel(src: string): string {
  const t = (src || "").toLowerCase();
  if (t.includes("insta")) return "Insta";
  if (t.includes("face") || t.includes("meta") || t.includes("fb")) return "Meta";
  if (t.includes("google") || t.includes("sheet")) return "Google";
  if (t.includes("refer")) return "Ref";
  if (t.includes("web") || t.includes("site") || t.includes("inquiry")) return "Web";
  return "Manual";
}

function LeadListContent() {
  const s = useStore();
  const router = useRouter();
  const searchParams = useSearchParams();
  const sourceParam = searchParams.get("source")?.toLowerCase() || "";

  const now = new Date();
  const [y, setY] = React.useState(now.getFullYear());
  const [m, setM] = React.useState(now.getMonth());
  const [range, setRange] = React.useState<Range>({ kind: "all" });
  const [q, setQ] = React.useState("");

  const [selectedCampaign, setSelectedCampaign] = React.useState<string>("all");
  const [customCampaigns, setCustomCampaigns] = React.useState<string[]>([]);
  const [deletedCampaigns, setDeletedCampaigns] = React.useState<string[]>([]);
  const [campToDelete, setCampToDelete] = React.useState<string | null>(null);
  const [campModal, setCampModal] = React.useState(false);
  React.useEffect(() => { if (searchParams.get("campaigns") === "1") setCampModal(true); }, [searchParams]);
  const [newCampName, setNewCampName] = React.useState("");
  const [newCampSource, setNewCampSource] = React.useState("Meta Ads");
  const [newCampDate, setNewCampDate] = React.useState(TODAY);
  const [campDates, setCampDates] = React.useState<Record<string, string>>({});
  const [allDates, setAllDates] = React.useState(false);
  const [sortField, setSortField] = React.useState<"created" | "event" | "followup">("created");
  const [dateSort, setDateSort] = React.useState<"old" | "new">("old");
  const toggleDateSort = (field: "created" | "event" | "followup") => {
    if (sortField === field) {
      setDateSort((prev) => (prev === "old" ? "new" : "old"));
    } else {
      setSortField(field);
      setDateSort("old");
    }
  };
  const [openMenu, setOpenMenu] = React.useState<"source" | "campaign" | "status" | "actions" | null>(null);
  const [selectedSources, setSelectedSources] = React.useState<
    ("meta" | "google" | "website" | "referral" | "manual")[]
  >(() =>
    ["meta", "google", "website", "referral", "manual"].includes(sourceParam)
      ? [sourceParam as "meta" | "google" | "website" | "referral" | "manual"]
      : []
  );
  const [selectedCampaigns, setSelectedCampaigns] = React.useState<string[]>([]);
  const [selectedStatuses, setSelectedStatuses] = React.useState<
    ("New" | "Contacted" | "Quoted" | "In Discussion" | "Booked" | "Rejected")[]
  >([]);
  const [needsAttentionOnly, setNeedsAttentionOnly] = React.useState(false);
  const filterBarRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest(`[data-dropdown-root="${openMenu}"]`)) {
        setOpenMenu(null);
      }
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

  const stageParam = searchParams.get("stage");
  const campaignParam = searchParams.get("campaign");
  const awarenessTabParam = searchParams.get("awarenessTab") as "clients" | "quotation" | null;
  const interestedTabParam = searchParams.get("interestedTab") as "waiting" | "not_interested" | "all" | null;

  const [selectedStage, setSelectedStage] = React.useState<string>(stageParam || "all");
  const [interestedTab, setInterestedTab] = React.useState<"waiting" | "not_interested" | "all">(interestedTabParam || "all");
  const [awarenessTab, setAwarenessTab] = React.useState<"clients" | "quotation">(awarenessTabParam || "clients");
  const [leadsStatusFilter, setLeadsStatusFilter] = React.useState<"all" | "new" | "awareness" | "interested" | "booked">("all");

  const [periodMode, setPeriodMode] = React.useState<"fy" | "cy" | "custom">("fy");
  const [fyStartYear, setFyStartYear] = React.useState<number>(2026);
  const [refStatusFilter, setRefStatusFilter] = React.useState<string>("all");

  React.useEffect(() => {
    setSelectedStage(stageParam || "all");
    setSelectedStatuses([]);
    setSelectedSources(
      ["meta", "google", "website", "referral", "manual"].includes(sourceParam)
        ? [sourceParam as "meta" | "google" | "website" | "referral" | "manual"]
        : []
    );
    setSelectedCampaign(campaignParam || "all");
    setSelectedCampaigns(
      campaignParam && campaignParam !== "all" ? [campaignParam] : []
    );
    if (awarenessTabParam) setAwarenessTab(awarenessTabParam);
    if (interestedTabParam) setInterestedTab(interestedTabParam);
    setRefStatusFilter("all");
  }, [sourceParam, stageParam, campaignParam, awarenessTabParam, interestedTabParam]);

  const returnToUrl = React.useMemo(() => {
    const p = new URLSearchParams();
    if (sourceParam) p.set("source", sourceParam);
    if (selectedStage) p.set("stage", selectedStage);
    if (selectedCampaign && selectedCampaign !== "all") p.set("campaign", selectedCampaign);
    if (selectedStage === "awareness" && awarenessTab !== "clients") p.set("awarenessTab", awarenessTab);
    if (["waiting", "not_interest", "interest", "interested"].includes(selectedStage) && interestedTab !== "all") {
      p.set("interestedTab", interestedTab);
    }
    const qs = p.toString();
    return `/lead-list${qs ? `?${qs}` : ""}`;
  }, [sourceParam, selectedStage, selectedCampaign, awarenessTab, interestedTab]);

  const [leadModalOpen, setLeadModalOpen] = React.useState(false);
  const [editLead, setEditLead] = React.useState<Lead | null>(null);
  const [delLead, setDelLead] = React.useState<Lead | null>(null);

  const [quoteLead, setQuoteLead] = React.useState<Lead | null>(null);
  const [qAmount, setQAmount] = React.useState("");
  const [qValid, setQValid] = React.useState(addDays(TODAY, 7));
  const [qFile, setQFile] = React.useState<{ name: string; url: string } | null>(null);

  const [advLead, setAdvLead] = React.useState<Lead | null>(null);
  const [advAmt, setAdvAmt] = React.useState("");
  const [advStatus, setAdvStatus] = React.useState<"pending" | "paid">("pending");
  const [advTrigger, setAdvTrigger] = React.useState<"booking" | "before_event" | "after_event" | "delivery">("booking");
  const [advDays, setAdvDays] = React.useState("0");

  const [move, setMove] = React.useState<{ lead: Lead; target: StageKey } | null>(null);
  const [mvFollow, setMvFollow] = React.useState(addDays(TODAY, 2));
  const [mvReason, setMvReason] = React.useState<string>(REJECT_REASONS[0]);
  const [mvReengage, setMvReengage] = React.useState("");
  const [mvAmt, setMvAmt] = React.useState("");
  const [mvMode, setMvMode] = React.useState("UPI");
  const [mvDate, setMvDate] = React.useState(TODAY);
  const [mvRef, setMvRef] = React.useState("");
  const [callLead, setCallLead] = React.useState<Lead | null>(null);
  const [callOutcome, setCallOutcome] = React.useState<CallLog["outcome"]>("answered");
  const [callNote, setCallNote] = React.useState("");
  const [callFollow, setCallFollow] = React.useState("");
  const [newCampEnd, setNewCampEnd] = React.useState("");
  const [newCampSpend, setNewCampSpend] = React.useState("");

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem("ccm_custom_campaigns");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setCustomCampaigns(parsed);
      }
      const savedDeleted = localStorage.getItem("ccm_deleted_campaigns");
      if (savedDeleted) {
        const parsedDel = JSON.parse(savedDeleted);
        if (Array.isArray(parsedDel)) setDeletedCampaigns(parsedDel);
      }
    } catch {
    }
  }, []);

  const allCampaignNames = React.useMemo(() => {
    const list = ["Campaign 1", "Campaign 2", "Campaign 3", ...customCampaigns];
    for (const l of s.leads) {
      if (l.campaign && !list.includes(l.campaign)) list.push(l.campaign);
    }
    return Array.from(new Set(list)).filter(
      (c) => !deletedCampaigns.includes(c) || s.leads.some((l) => l.campaign === c)
    );
  }, [customCampaigns, s.leads, deletedCampaigns]);

  React.useEffect(() => {
    try { const raw = localStorage.getItem("ccm_campaign_dates"); if (raw) setCampDates(JSON.parse(raw)); } catch { }
  }, []);

  const campStart = (name: string): string => {
    if (campDates[name]) return campDates[name];
    const days = s.leads.filter((l) => (l.campaign || "Campaign 1") === name).map(cameOn).filter(Boolean).sort();
    return days[0] ?? "";
  };

  const handleAddCampaign = () => {
    const trimmed = newCampName.trim();
    if (!trimmed) {
      toast("Please enter a campaign name", "bad");
      return;
    }
    if (allCampaignNames.map((c) => c.toLowerCase()).includes(trimmed.toLowerCase())) {
      toast("Campaign with this name already exists", "bad");
      return;
    }
    const updated = [...customCampaigns, trimmed];
    setCustomCampaigns(updated);
    try {
      localStorage.setItem("ccm_custom_campaigns", JSON.stringify(updated));
    } catch {
    }
    if (deletedCampaigns.includes(trimmed)) {
      const updatedDel = deletedCampaigns.filter((c) => c !== trimmed);
      setDeletedCampaigns(updatedDel);
      try {
        localStorage.setItem("ccm_deleted_campaigns", JSON.stringify(updatedDel));
      } catch { }
    }
    try {
      const meta = JSON.parse(localStorage.getItem("ccm_campaign_meta") || "{}");
      meta[trimmed] = { source: newCampSource, end: newCampEnd || undefined, spend: Number(newCampSpend) || 0 };
      localStorage.setItem("ccm_campaign_meta", JSON.stringify(meta));
    } catch { }
    setNewCampEnd(""); setNewCampSpend("");
    const nextDates = { ...campDates, [trimmed]: newCampDate || TODAY };
    setCampDates(nextDates);
    try { localStorage.setItem("ccm_campaign_dates", JSON.stringify(nextDates)); } catch { }
    setSelectedCampaign(trimmed);
    setNewCampName("");
    setCampModal(false);
    toast(`Campaign "${trimmed}" added!`);
  };

  const handleDeleteCampaign = (campName: string) => {
    const remaining = allCampaignNames.filter((c) => c !== campName);
    const fallbackCamp = remaining[0] || "Campaign 1";
    for (const l of s.leads) {
      if (l.campaign === campName) {
        s.patch("leads", l.id, { campaign: fallbackCamp });
      }
    }
    const updatedCustom = customCampaigns.filter((c) => c !== campName);
    setCustomCampaigns(updatedCustom);
    try {
      localStorage.setItem("ccm_custom_campaigns", JSON.stringify(updatedCustom));
    } catch { }

    const updatedDel = Array.from(new Set([...deletedCampaigns, campName]));
    setDeletedCampaigns(updatedDel);
    try {
      localStorage.setItem("ccm_deleted_campaigns", JSON.stringify(updatedDel));
    } catch { }

    if (selectedCampaign === campName) {
      setSelectedCampaign("all");
    }
    setCampToDelete(null);
    toast(`Campaign "${campName}" deleted`);
  };

  const sourceChannelOf = (
    l: Lead
  ): "meta" | "google" | "website" | "referral" | "manual" => {
    const src = (l.source || "").toLowerCase();
    if (/meta|insta|fb|facebook/i.test(src)) return "meta";
    if (/google|sheet/i.test(src)) return "google";
    if (/web|inquiry|site/i.test(src)) return "website";
    if (/refer/i.test(src)) return "referral";
    return "manual";
  };

  const filterBySource = (l: Lead) => {
    if (selectedSources.length > 0) {
      return selectedSources.includes(sourceChannelOf(l));
    }
    if (!sourceParam || sourceParam === "all") return true;
    return sourceChannelOf(l) === sourceParam;
  };

  const showCampaigns = !["website", "manual", "referral"].includes(sourceParam);
  const allLeads = s.leads;
  const filteredSourceLeads = allLeads.filter(filterBySource);

  const monthPrefix = `${y}-${pad(m + 1)}`;
  const perDay = React.useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of filteredSourceLeads) {
      const k = cameOn(l);
      if (k) c[k] = (c[k] ?? 0) + 1;
    }
    return c;
  }, [filteredSourceLeads]);

  const dateFilteredLeads = filteredSourceLeads.filter((l) =>
    range.kind === "all" ? true : range.kind === "month" ? cameOn(l).startsWith(monthPrefix) : cameOn(l) === range.date
  );

  const campaignFilteredLeads = dateFilteredLeads.filter((l) => {
    if (!showCampaigns) return true;
    if (selectedCampaigns.length > 0) {
      const camp = l.campaign || "Campaign 1";
      return selectedCampaigns.includes(camp);
    }
    if (selectedCampaign === "all") return true;
    const camp = l.campaign || "Campaign 1";
    return camp === selectedCampaign;
  });

  const stageCounts = React.useMemo(() => {
    const counts: Record<string, number> = { all: campaignFilteredLeads.length };
    for (const st of STAGES) counts[st.id] = 0;
    for (const l of campaignFilteredLeads) {
      const st = resolveLeadStage(l, s.projects);
      counts[st] = (counts[st] ?? 0) + 1;
    }
    return counts;
  }, [campaignFilteredLeads, s.projects]);

  const waitingCount = campaignFilteredLeads.filter((l) => {
    const st = resolveLeadStage(l, s.projects);
    return st === "waiting" || st === "interest";
  }).length;
  const notInterestedCount = campaignFilteredLeads.filter((l) => resolveLeadStage(l, s.projects) === "not_interest").length;
  const allInterestedCount = campaignFilteredLeads.filter((l) =>
    ["interest", "waiting", "not_interest"].includes(resolveLeadStage(l, s.projects))
  ).length;

  const awarenessLeads = campaignFilteredLeads.filter((l) => resolveLeadStage(l, s.projects) === "awareness");
  const quoteAwarenessCount = awarenessLeads.filter(
    (l) => l.funnel?.status === "asked_quote" || Boolean(l.funnel?.quotation)
  ).length;

  const statusFilterKeyOf = (
    l: Lead
  ): "New" | "Contacted" | "Quoted" | "In Discussion" | "Booked" | "Rejected" => {
    const ds = deriveDetailStatus(l);
    if (ds === "Booking Confirmed" || ds === "Completed") return "Booked";
    if (ds === "Lost" || ds === "Cancelled") return "Rejected";
    return ds;
  };

  const leadNeedsAttention = (l: Lead): boolean => {
    const ds = deriveDetailStatus(l);
    if (["Booking Confirmed", "Completed", "Lost", "Cancelled"].includes(ds)) return false;
    if (ds === "New") return true;
    const nextPendingFu =
      l.followUps
        ?.filter((x) => !x.done && Boolean(x.date))
        .sort((a, b) => a.date.localeCompare(b.date))[0]?.date ||
      l.followUpAt ||
      "";
    return Boolean(nextPendingFu);
  };

  const needsAttentionCount = campaignFilteredLeads.filter(leadNeedsAttention).length;

  const list = campaignFilteredLeads
    .filter((l) => (needsAttentionOnly ? leadNeedsAttention(l) : true))
    .filter((l) => {
      if (selectedStatuses.length > 0) {
        return selectedStatuses.includes(statusFilterKeyOf(l));
      }
      if (selectedStage === "all") return true;
      const ds = deriveDetailStatus(l);
      if (selectedStage.startsWith("detail:")) {
        return ds === selectedStage.slice(7);
      }
      if (selectedStage === "open") {
        return ["New", "Contacted", "Quoted", "In Discussion"].includes(ds);
      }
      if (selectedStage === "closed") {
        return ["Booking Confirmed", "Completed", "Lost", "Cancelled"].includes(ds);
      }
      if (selectedStage === "booked") {
        return ["Booking Confirmed", "Completed"].includes(ds);
      }
      if (selectedStage === "not_interest") {
        return ["Lost", "Cancelled"].includes(ds);
      }
      const st = resolveLeadStage(l, s.projects);
      if (selectedStage === "leads") {
        if (leadsStatusFilter === "new") return st === "leads";
        if (leadsStatusFilter === "awareness") return st === "awareness";
        if (leadsStatusFilter === "interested") return ["interest", "waiting", "not_interest"].includes(st);
        if (leadsStatusFilter === "booked") return st === "booked" || st === "complete";
        return true;
      }
      if (selectedStage === "interested") {
        return ["interest", "waiting", "not_interest"].includes(st);
      }
      if (selectedStage === "waiting") {
        return st === "waiting" || st === "interest";
      }
      if (selectedStage === "awareness") {
        if (awarenessTab === "quotation") {
          return st === "awareness" && (l.funnel?.status === "asked_quote" || Boolean(l.funnel?.quotation));
        }
        return st === "awareness";
      }
      if (selectedStage === "booked") {
        return st === "booked" || st === "complete";
      }
      return st === selectedStage;
    })
    .filter((l) => {
      const t = q.toLowerCase().trim();
      if (!t) return true;
      const ph = l.phone.replace(/\s/g, "");
      const occ = (l.occasion || "").toLowerCase();
      const evName = (l.events[0]?.name || "").toLowerCase();
      const camp = (l.campaign || "").toLowerCase();
      return (
        l.name.toLowerCase().includes(t) ||
        ph.includes(t) ||
        l.source.toLowerCase().includes(t) ||
        occ.includes(t) ||
        evName.includes(t) ||
        camp.includes(t)
      );
    })
    .sort((a, b) => {
      if (sortField === "event") {
        const ea = a.eventStartDate || a.events[0]?.date || "";
        const eb = b.eventStartDate || b.events[0]?.date || "";
        if (!ea && !eb) return 0;
        if (!ea) return 1;
        if (!eb) return -1;
        const ta = Date.parse(ea) || 0;
        const tb = Date.parse(eb) || 0;
        return dateSort === "old" ? ta - tb : tb - ta;
      }
      if (sortField === "followup") {
        const getFu = (x: Lead) =>
          x.followUps
            ?.filter((f) => !f.done)
            .sort((m, n) => m.date.localeCompare(n.date))[0]?.date ||
          x.followUpAt ||
          "";
        const fa = getFu(a);
        const fb = getFu(b);
        if (!fa && !fb) return 0;
        if (!fa) return 1;
        if (!fb) return -1;
        const ta = Date.parse(fa) || 0;
        const tb = Date.parse(fb) || 0;
        return dateSort === "old" ? ta - tb : tb - ta;
      }
      const ta = Date.parse(a.createdAt || "") || 0;
      const tb = Date.parse(b.createdAt || "") || 0;
      return dateSort === "old" ? ta - tb : tb - ta;
    });

  const first = new Date(y, m, 1).getDay();
  const total = new Date(y, m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  const todayKey = keyOf(now.getFullYear(), now.getMonth(), now.getDate());
  const shift = (d: number) => {
    const n = new Date(y, m + d, 1);
    setY(n.getFullYear());
    setM(n.getMonth());
  };
  const years = Array.from({ length: 7 }, (_, i) => now.getFullYear() - 5 + i);
  const label = range.kind === "all" ? "All dates" : range.kind === "month" ? `${MONTHS[m]} ${y}` : dShort(range.date);

  const pageInfo: { title: string; subtitle: string } = {
    meta: { title: "Meta Ads Leads", subtitle: "Enquiries from Instagram and Facebook ad campaigns" },
    google: { title: "Google Ads Leads", subtitle: "Enquiries from Google Ads and connected Google Sheets" },
    website: { title: "Website Leads", subtitle: "Enquiries from your studio website and forms" },
    manual: { title: "Manual Leads", subtitle: "Walk-ins, direct phone calls and WhatsApp enquiries" },
    referral: { title: "Referral Leads", subtitle: "Enquiries referred by past clients, team members and partners" },
    all: { title: "All Leads", subtitle: "Manage campaigns, pipeline stages, quotations, advances and bookings" },
  }[sourceParam] ?? { title: "All Leads", subtitle: "Manage campaigns, pipeline stages, quotations, advances and bookings" };

  const openQuoteModal = (l: Lead) => {
    const x = l.funnel?.quotation;
    setQuoteLead(l);
    setQAmount(x?.amount ? String(x.amount) : "");
    setQValid(x?.validUntil ?? addDays(TODAY, 7));
    setQFile(x?.fileUrl ? { name: x.fileName ?? "Quotation", url: x.fileUrl } : null);
  };

  const onFileSelect = (f?: File) => {
    if (!f) return;
    if (f.size > 2_000_000) return toast("File is too big (max 2 MB)", "bad");
    const r = new FileReader();
    r.onload = () => setQFile({ name: f.name, url: String(r.result) });
    r.readAsDataURL(f);
  };

  const saveQuotation = (markSent: boolean) => {
    if (!quoteLead) return;
    const l = quoteLead;
    const base = l.funnel?.quotation ?? { status: "not_sent" as const };
    const quotation = {
      ...base,
      amount: Number(qAmount) || undefined,
      validUntil: qValid,
      fileName: qFile?.name,
      fileUrl: qFile?.url,
      status: markSent ? ("sent" as const) : ("not_sent" as const),
      sentAt: markSent ? new Date().toISOString() : undefined,
    };
    if (markSent) {
      s.patch("leads", l.id, {
        status: "proposal",
        followUpAt: l.followUpAt && l.followUpAt >= TODAY ? l.followUpAt : addDays(TODAY, 2),
        funnel: {
          stage: "interested",
          status: "waiting",
          ...l.funnel,
          quotation,
          updatedAt: new Date().toISOString(),
        },
      });
      toast(`${l.name} → Quotation sent · moved to Quotation shared`);
    } else {
      s.patch("leads", l.id, {
        funnel: {
          stage: l.funnel?.stage ?? "leads",
          ...l.funnel,
          quotation,
          updatedAt: new Date().toISOString(),
        },
      });
      toast(`Quotation saved for ${l.name}`);
    }
    setQuoteLead(null);
  };

  const openAdvanceModal = (l: Lead) => {
    const a = l.funnel?.advance;
    const lq = s.proposals.find(
      (pr) =>
        pr.leadId === l.id ||
        (l.phone && pr.clientPhone && pr.clientPhone.replace(/\D/g, "") === l.phone.replace(/\D/g, ""))
    );
    const qSplit = lq?.builder?.ms?.[0];
    const amt = a?.amount ?? lq?.builder?.advanceAmt ?? lq?.advance?.amount ?? 0;
    const trig = a?.trigger ?? qSplit?.trigger ?? "booking";
    const days = a?.days ?? qSplit?.days ?? 0;
    setAdvLead(l);
    setAdvAmt(amt ? String(amt) : "");
    setAdvStatus(a?.status ?? "pending");
    setAdvTrigger(trig);
    setAdvDays(String(days));
  };

  const updateLeadAdvance = (
    lead: Lead,
    next: {
      amount: number;
      status: "pending" | "paid";
      trigger: "booking" | "before_event" | "after_event" | "delivery";
      days?: number;
    }
  ) => {
    s.patch("leads", lead.id, {
      funnel: {
        stage: lead.funnel?.stage ?? "interested",
        ...lead.funnel,
        advance: {
          ...lead.funnel?.advance,
          amount: next.amount,
          status: next.status,
          trigger: next.trigger,
          days: next.days ?? 0,
        },
        updatedAt: new Date().toISOString(),
      },
    });
    const lq = s.proposals.find(
      (pr) =>
        pr.leadId === lead.id ||
        (lead.phone && pr.clientPhone && pr.clientPhone.replace(/\D/g, "") === lead.phone.replace(/\D/g, ""))
    );
    if (lq?.builder) {
      const nextMs = lq.builder.ms?.length
        ? lq.builder.ms.map((m, idx) => (idx === 0 ? { ...m, trigger: next.trigger, days: next.days ?? m.days } : m))
        : [{ label: "Booking Advance", pct: 50, trigger: next.trigger, days: next.days ?? 0 }];
      s.patch("proposals", lq.id, {
        builder: {
          ...lq.builder,
          advanceAmt: next.amount,
          ms: nextMs,
        },
      });
    }
  };

  const saveAdvance = () => {
    if (!advLead) return;
    const amt = Number(advAmt) || 0;
    updateLeadAdvance(advLead, {
      amount: amt,
      status: advStatus,
      trigger: advTrigger,
      days: Number(advDays) || 0,
    });
    toast(`Advance updated for ${advLead.name}`);
    setAdvLead(null);
  };

  const applyStage = (lead: Lead, targetStage: StageKey, extra: { lostReason?: string } = {}) => {
    const nowIso = new Date().toISOString();
    if (targetStage === "leads") {
      s.patch("leads", lead.id, {
        status: "new",
        funnel: { ...lead.funnel, stage: "leads", status: "new", updatedAt: nowIso },
      });
      toast(`${lead.name} moved to Leads`);
    } else if (targetStage === "awareness") {
      s.patch("leads", lead.id, {
        status: "contacted",
        funnel: { ...lead.funnel, stage: "awareness", status: "contacted", updatedAt: nowIso },
      });
      toast(`${lead.name} moved to Awareness`);
    } else if (targetStage === "interest") {
      s.patch("leads", lead.id, {
        status: "proposal",
        funnel: { ...lead.funnel, stage: "interested", status: "asked_quote", updatedAt: nowIso },
      });
      toast(`${lead.name} moved to Quotation shared`);
    } else if (targetStage === "waiting") {
      s.patch("leads", lead.id, {
        status: "proposal",
        funnel: { ...lead.funnel, stage: "interested", status: "waiting", updatedAt: nowIso },
      });
      toast(`${lead.name} moved to Waiting`);
    } else if (targetStage === "not_interest") {
      s.patch("leads", lead.id, {
        status: "lost",
        lostReason: extra.lostReason ?? "Not interested",
        funnel: { ...lead.funnel, stage: "booking", status: "not_interested", updatedAt: nowIso },
      });
      toast(`${lead.name} moved to Rejected`);
    } else if (targetStage === "booked") {
      s.patch("leads", lead.id, {
        funnel: { ...lead.funnel, stage: "booking", status: "booked", updatedAt: nowIso },
      });
      toast(`${lead.name} marked as Booked`);
    } else if (targetStage === "complete") {
      const proj = s.projects.find((p) => p.leadId === lead.id);
      if (proj) {
        s.moveToCompleted(proj.id);
      }
      s.patch("leads", lead.id, {
        funnel: { ...lead.funnel, stage: "booking", status: "complete", updatedAt: nowIso },
      });
      toast(`${lead.name} marked as Complete`);
    }
  };

  const updateStage = (lead: Lead, target: StageKey) => {
    if (target === "complete" || target === "leads") return applyStage(lead, target);
    setMove({ lead, target });
    setMvFollow(lead.followUpAt && lead.followUpAt >= TODAY ? lead.followUpAt : addDays(TODAY, 2));
    setMvReason(REJECT_REASONS[0]);
    setMvReengage("");
    const a = lead.funnel?.advance;
    setMvAmt(a?.amount ? String(a.amount) : "");
    setMvMode(a?.mode ?? "UPI");
    setMvDate(a?.date ?? TODAY);
    setMvRef(a?.reference ?? "");
  };
  const markAsBooked = (l: Lead) => updateStage(l, "booked");

  const confirmMove = () => {
    if (!move) return;
    const { lead, target } = move;
    if (target === "not_interest") {
      applyStage(lead, target, { lostReason: mvReason });
      s.patch("leads", lead.id, { reengageOn: mvReengage || undefined, followUpAt: undefined });
    } else if (target === "booked") {
      if (!(Number(mvAmt) > 0) || !mvDate || !mvRef.trim()) return toast("Advance amount, payment mode, date and reference are required", "bad");
      const advance = { amount: Number(mvAmt), status: "paid" as const, mode: mvMode, date: mvDate, reference: mvRef.trim() };
      applyStage({ ...lead, funnel: { stage: "booking", ...lead.funnel, advance } }, target);
      s.patch("leads", lead.id, { followUpAt: undefined });
    } else {
      if (!mvFollow) return toast("Next follow-up date is required", "bad");
      applyStage(lead, target);
      s.patch("leads", lead.id, { followUpAt: mvFollow, reengageOn: undefined });
    }
    s.log("Leads", "Updated", `${lead.name} — moved to ${STAGES.find((x) => x.id === target)?.label}`, "/lead-list", [{ field: "Stage", from: STAGES.find((x) => x.id === resolveLeadStage(lead, s.projects))?.label ?? "", to: STAGES.find((x) => x.id === target)?.label ?? "" }]);
    setMove(null);
  };

  const openCall = (l: Lead) => { setCallLead(l); setCallOutcome("answered"); setCallNote(""); setCallFollow(l.followUpAt ?? ""); };
  const saveCall = () => {
    if (!callLead) return;
    const entry: CallLog = { id: uid("cl"), at: new Date().toISOString(), outcome: callOutcome, note: callNote.trim(), by: s.members.find((m) => m.id === s.session.memberId)?.name };
    const callLog = [...(callLead.callLog ?? []), entry];
    s.patch("leads", callLead.id, { callLog, ...(callFollow ? { followUpAt: callFollow } : {}) });
    s.log("Leads", "Updated", `Call logged for ${callLead.name} — ${callOutcome.replace("_", " ")}`, "/lead-list");
    const last3 = callLog.slice(-3);
    if (last3.length === 3 && last3.every((c) => c.outcome === "not_reachable")) toast(`${callLead.name} was not reachable 3 times — consider moving to Rejected`, "bad");
    else toast("Call logged");
    setCallLead(null);
  };

  const setCampaign = (lead: Lead, campaignName: string) => {
    s.patch("leads", lead.id, { campaign: campaignName });
    toast(`${lead.name} moved to ${campaignName}`);
  };

  const updateLeadNextFollowUp = (lead: Lead, newDate: string) => {
    const existingList = lead.followUps ?? [];
    const upcomingSorted = existingList
      .filter((f) => !f.done)
      .sort((a, b) => a.date.localeCompare(b.date));
    let nextFollowUps = existingList;
    if (!newDate) {
      nextFollowUps = existingList.filter((f) => f.done);
    } else if (upcomingSorted.length > 0) {
      const firstId = upcomingSorted[0].id;
      nextFollowUps = existingList.map((f) =>
        f.id === firstId ? { ...f, date: newDate } : f
      );
    } else {
      nextFollowUps = [
        ...existingList,
        {
          id: uid("fu"),
          type: "Call" as const,
          date: newDate,
          time: "11:00 AM",
          note: "Follow-up call",
          done: false,
          createdAt: new Date().toISOString(),
        },
      ];
    }
    s.patch("leads", lead.id, {
      followUpAt: newDate || undefined,
      followUps: nextFollowUps,
    });
    toast(
      newDate
        ? `Next follow-up updated for ${lead.name}`
        : `Follow-up cleared for ${lead.name}`
    );
  };

  const activeMainStage =
    selectedStage === "all"
      ? ""
      : ["waiting", "not_interest", "interest", "interested"].includes(selectedStage)
        ? "interested"
        : selectedStage === "complete"
          ? "booked"
          : selectedStage;

  return (
    <div className="omni-surface min-h-screen pb-10 text-[var(--omni-ink)]">
      <CloudboardLeadsHeader
        title={pageInfo.title}
        subtitle={pageInfo.subtitle}
        breadcrumbLabel={pageInfo.title}
        breadcrumbCount={list.length}
        icon={<OmniPrismMark size={19} />}
        actions={
          <Link href="/sales-reports" className={CLOUDBOARD_BTN_SECONDARY}>
            <BarChart3 size={14} className="text-[#8D1FE4]" />
            <span>Report</span>
          </Link>
        }
      />

      <div className="space-y-2.5 px-5 pt-3 sm:px-8">
        <div ref={filterBarRef} className="relative z-30 space-y-1.5">
          <div className="omni-card relative z-30 flex flex-wrap items-center gap-2 rounded-[18px] px-3.5 py-2">
            {(() => {
              type SrcKey = "meta" | "google" | "website" | "referral" | "manual";
              const SOURCE_OPTIONS: { key: SrcKey; label: string }[] = [
                { key: "meta", label: "Meta Ads" },
                { key: "google", label: "Google Ads" },
                { key: "website", label: "Website Ads" },
                { key: "referral", label: "Referral" },
                { key: "manual", label: "Manual" },
              ];
              const isAllSources =
                selectedSources.length === 0 ||
                selectedSources.length === SOURCE_OPTIONS.length;
              const matchedSourceCount = isAllSources
                ? allLeads.length
                : allLeads.filter((l) => selectedSources.includes(sourceChannelOf(l))).length;
              const srcButtonLabel = isAllSources
                ? "All Leads"
                : selectedSources.length === 1
                  ? SOURCE_OPTIONS.find((o) => o.key === selectedSources[0])?.label ?? "Leads"
                  : `Leads (${selectedSources.length})`;

              const toggleSourceKey = (k: SrcKey) => {
                setSelectedSources((prev) =>
                  prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]
                );
              };

              return (
                <div data-dropdown-root="source" className="relative w-[172px] shrink-0">
                  <button
                    type="button"
                    onClick={() => setOpenMenu(openMenu === "source" ? null : "source")}
                    className={cn(
                      "inline-flex h-[36px] w-full items-center justify-between gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-all",
                      !isAllSources
                        ? "omni-btn-dark"
                        : "omni-pill text-[var(--omni-ink)] hover:border-[#8D1FE4]/40"
                    )}
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Users
                        size={14}
                        className={cn(
                          "shrink-0",
                          !isAllSources ? "text-white" : "text-[#8D1FE4]"
                        )}
                      />
                      <span className="truncate">{srcButtonLabel}</span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1.5">
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular",
                          !isAllSources
                            ? "bg-white/20 text-white"
                            : "bg-black/5 text-[var(--omni-ink)]"
                        )}
                      >
                        {matchedSourceCount}
                      </span>
                      <ChevronDown
                        size={14}
                        className={cn(
                          "opacity-80 transition-transform",
                          openMenu === "source" && "rotate-180"
                        )}
                      />
                    </span>
                  </button>

                  {openMenu === "source" && (
                    <div className="absolute left-0 right-0 top-full z-[90] mt-2 w-full rounded-2xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] p-1.5 shadow-[0_18px_42px_-10px_rgba(17,19,24,0.32)]">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSources([]);
                          setNeedsAttentionOnly(false);
                          setOpenMenu(null);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-[13px] font-semibold transition",
                          isAllSources
                            ? "bg-[var(--omni-btn-bg,#111318)] text-white"
                            : "text-[var(--omni-ink)] hover:bg-black/5"
                        )}
                      >
                        <span>All Leads</span>
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular",
                            isAllSources
                              ? "bg-white/20 text-white"
                              : "bg-black/5 text-[var(--omni-ink)]"
                          )}
                        >
                          {allLeads.length}
                        </span>
                      </button>

                      <div className="my-1 border-t border-[rgb(var(--line))]" />

                      <div className="space-y-0.5">
                        {SOURCE_OPTIONS.map((opt) => {
                          const checked = selectedSources.includes(opt.key);
                          const cnt = allLeads.filter(
                            (l) => sourceChannelOf(l) === opt.key
                          ).length;
                          return (
                            <label
                              key={opt.key}
                              className={cn(
                                "flex w-full cursor-pointer items-center justify-between rounded-xl px-2 py-1.5 text-[12.5px] font-medium transition",
                                checked
                                  ? "bg-[#EFE7FA]/75 text-[#7C3AED]"
                                  : "text-[var(--omni-ink)] hover:bg-black/5"
                              )}
                            >
                              <span className="inline-flex min-w-0 items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSourceKey(opt.key)}
                                  className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-[#8D1FE4]"
                                />
                                <span className="truncate">{opt.label}</span>
                              </span>
                              <span className="rounded-full bg-black/5 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[var(--omni-ink)] tabular">
                                {cnt}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {showCampaigns ? (
              (() => {
                const isAllCampaigns =
                  selectedCampaigns.length === 0 ||
                  selectedCampaigns.length === allCampaignNames.length;
                const matchedCampCount = isAllCampaigns
                  ? dateFilteredLeads.length
                  : dateFilteredLeads.filter((l) =>
                      selectedCampaigns.includes(l.campaign || "Campaign 1")
                    ).length;
                const campButtonLabel = isAllCampaigns
                  ? "All Campaigns"
                  : selectedCampaigns.length === 1
                    ? selectedCampaigns[0]
                    : `Campaigns (${selectedCampaigns.length})`;

                const toggleCampaignKey = (camp: string) => {
                  setSelectedCampaign("all");
                  setSelectedCampaigns((prev) =>
                    prev.includes(camp)
                      ? prev.filter((x) => x !== camp)
                      : [...prev, camp]
                  );
                };

                return (
                  <div data-dropdown-root="campaign" className="relative w-[184px] shrink-0">
                    <button
                      type="button"
                      onClick={() => setOpenMenu(openMenu === "campaign" ? null : "campaign")}
                      className={cn(
                        "inline-flex h-[36px] w-full items-center justify-between gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-all",
                        !isAllCampaigns
                          ? "omni-btn-dark"
                          : "omni-pill text-[var(--omni-ink)] hover:border-[#8D1FE4]/40"
                      )}
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <Megaphone
                          size={13}
                          className={cn(
                            "shrink-0",
                            !isAllCampaigns ? "text-white" : "text-[#8D1FE4]"
                          )}
                        />
                        <span className="truncate">{campButtonLabel}</span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5">
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular",
                            !isAllCampaigns
                              ? "bg-white/20 text-white"
                              : "bg-black/5 text-[var(--omni-ink)]"
                          )}
                        >
                          {matchedCampCount}
                        </span>
                        <ChevronDown
                          size={14}
                          className={cn(
                            "opacity-80 transition-transform",
                            openMenu === "campaign" && "rotate-180"
                          )}
                        />
                      </span>
                    </button>

                    {openMenu === "campaign" && (
                      <div className="absolute left-0 right-0 top-full z-[90] mt-2 w-full rounded-2xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] p-1.5 shadow-[0_18px_42px_-10px_rgba(17,19,24,0.32)]">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCampaign("all");
                            setSelectedCampaigns([]);
                            setNeedsAttentionOnly(false);
                            setOpenMenu(null);
                          }}
                          className={cn(
                            "flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-[13px] font-semibold transition",
                            isAllCampaigns
                              ? "bg-[var(--omni-btn-bg,#111318)] text-white"
                              : "text-[var(--omni-ink)] hover:bg-black/5"
                          )}
                        >
                          <span>All Campaigns</span>
                          <span
                            className={cn(
                              "rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular",
                              isAllCampaigns
                                ? "bg-white/20 text-white"
                                : "bg-black/5 text-[var(--omni-ink)]"
                            )}
                          >
                            {dateFilteredLeads.length}
                          </span>
                        </button>

                        <div className="my-1 border-t border-[rgb(var(--line))]" />

                        <div className="max-h-[220px] space-y-0.5 overflow-y-auto">
                          {allCampaignNames.map((camp) => {
                            const count = dateFilteredLeads.filter(
                              (l) => (l.campaign || "Campaign 1") === camp
                            ).length;
                            const checked = selectedCampaigns.includes(camp);
                            return (
                              <label
                                key={camp}
                                className={cn(
                                  "flex w-full cursor-pointer items-center justify-between rounded-xl px-2 py-1.5 text-[12.5px] font-medium transition",
                                  checked
                                    ? "bg-[#EFE7FA]/75 text-[#7C3AED]"
                                    : "text-[var(--omni-ink)] hover:bg-black/5"
                                )}
                              >
                                <span className="inline-flex min-w-0 items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleCampaignKey(camp)}
                                    className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-[#8D1FE4]"
                                  />
                                  <span className="truncate">{camp}</span>
                                </span>
                                <span className="rounded-full bg-black/5 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[var(--omni-ink)] tabular">
                                  {count}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <div className="shrink-0 border-r border-[var(--omni-line)] pr-3 text-[13px] font-medium text-[var(--omni-muted)]">
                Enquiries:{" "}
                <b className="font-mono font-semibold text-[var(--omni-ink)] tabular">
                  {filteredSourceLeads.length}
                </b>
              </div>
            )}

            {(() => {
              type SKey =
                | "New"
                | "Contacted"
                | "Quoted"
                | "In Discussion"
                | "Booked"
                | "Rejected";
              const OPEN_KEYS: SKey[] = ["New", "Contacted", "Quoted", "In Discussion"];
              const CLOSED_KEYS: SKey[] = ["Booked", "Rejected"];
              const ALL_KEYS: SKey[] = [...OPEN_KEYS, ...CLOSED_KEYS];

              const countByKey = (k: SKey) =>
                campaignFilteredLeads.filter((l) => statusFilterKeyOf(l) === k).length;

              const openCount = campaignFilteredLeads.filter((l) =>
                OPEN_KEYS.includes(statusFilterKeyOf(l))
              ).length;
              const closedCount = campaignFilteredLeads.filter((l) =>
                CLOSED_KEYS.includes(statusFilterKeyOf(l))
              ).length;
              const allCount = campaignFilteredLeads.length;

              const isAllChecked =
                selectedStatuses.length === 0 ||
                selectedStatuses.length === ALL_KEYS.length;
              const isAllOpenChecked = OPEN_KEYS.every((k) =>
                selectedStatuses.includes(k)
              );
              const isAllClosedChecked = CLOSED_KEYS.every((k) =>
                selectedStatuses.includes(k)
              );

              const toggleKey = (k: SKey) => {
                setSelectedStage("all");
                setSelectedStatuses((prev) =>
                  prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]
                );
              };

              const toggleGroup = (keys: SKey[]) => {
                setSelectedStage("all");
                setSelectedStatuses((prev) => {
                  const allIn = keys.every((k) => prev.includes(k));
                  if (allIn) {
                    return prev.filter((k) => !keys.includes(k));
                  }
                  return Array.from(new Set([...prev, ...keys]));
                });
              };

              const matchedCount = isAllChecked
                ? allCount
                : campaignFilteredLeads.filter((l) =>
                    selectedStatuses.includes(statusFilterKeyOf(l))
                  ).length;

              const isExactOpen =
                selectedStatuses.length === OPEN_KEYS.length && isAllOpenChecked;
              const isExactClosed =
                selectedStatuses.length === CLOSED_KEYS.length && isAllClosedChecked;

              const statusMeta = isAllChecked
                ? { label: "Status · All", count: allCount, active: false }
                : isExactOpen
                  ? { label: "Status · Open", count: openCount, active: true }
                  : isExactClosed
                    ? { label: "Status · Closed", count: closedCount, active: true }
                    : selectedStatuses.length === 1
                      ? {
                          label: `Status · ${selectedStatuses[0]}`,
                          count: matchedCount,
                          active: true,
                        }
                      : {
                          label: `Status (${selectedStatuses.length})`,
                          count: matchedCount,
                          active: true,
                        };

              return (
                <div data-dropdown-root="status" className="relative w-[195px] shrink-0">
                  <button
                    type="button"
                    onClick={() => setOpenMenu(openMenu === "status" ? null : "status")}
                    className={cn(
                      "inline-flex h-[36px] w-full items-center justify-between gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-all",
                      statusMeta.active
                        ? "omni-btn-dark"
                        : "omni-pill text-[var(--omni-ink)] hover:border-[#8D1FE4]/40"
                    )}
                  >
                    <span className="truncate">{statusMeta.label}</span>
                    <span className="inline-flex shrink-0 items-center gap-1.5">
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular",
                          statusMeta.active
                            ? "bg-white/20 text-white"
                            : "bg-black/5 text-[var(--omni-ink)]"
                        )}
                      >
                        {statusMeta.count}
                      </span>
                      <ChevronDown
                        size={14}
                        className={cn(
                          "opacity-80 transition-transform",
                          openMenu === "status" && "rotate-180"
                        )}
                      />
                    </span>
                  </button>

                  {openMenu === "status" && (
                    <div className="absolute left-0 right-0 top-full z-[90] mt-2 w-full rounded-2xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] p-1.5 shadow-[0_18px_42px_-10px_rgba(17,19,24,0.32)]">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStage("all");
                          setSelectedStatuses([]);
                          setNeedsAttentionOnly(false);
                          setOpenMenu(null);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-[13px] font-semibold transition",
                          isAllChecked
                            ? "bg-[var(--omni-btn-bg,#111318)] text-white"
                            : "text-[var(--omni-ink)] hover:bg-black/5"
                        )}
                      >
                        <span>All</span>
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular",
                            isAllChecked
                              ? "bg-white/20 text-white"
                              : "bg-black/5 text-[var(--omni-ink)]"
                          )}
                        >
                          {allCount}
                        </span>
                      </button>

                      <div className="my-1 border-t border-[rgb(var(--line))]" />

                      <label
                        className={cn(
                          "flex w-full cursor-pointer items-center justify-between rounded-xl px-2 py-1.5 text-[13px] font-semibold transition",
                          isAllOpenChecked
                            ? "bg-[#EFE7FA]/75 text-[#7C3AED]"
                            : "text-[var(--omni-ink)] hover:bg-black/5"
                        )}
                      >
                        <span className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isAllOpenChecked}
                            onChange={() => toggleGroup(OPEN_KEYS)}
                            className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-[#8D1FE4]"
                          />
                          <span>Open</span>
                        </span>
                        <span className="rounded-full bg-black/5 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--omni-ink)] tabular">
                          {openCount}
                        </span>
                      </label>

                      <div className="mt-0.5 space-y-0.5 pl-2">
                        {OPEN_KEYS.map((stName) => {
                          const checked = selectedStatuses.includes(stName);
                          const cnt = countByKey(stName);
                          return (
                            <label
                              key={stName}
                              className={cn(
                                "flex w-full cursor-pointer items-center justify-between rounded-xl px-2 py-1.5 text-[12.5px] font-medium transition",
                                checked
                                  ? "bg-[#EFE7FA]/75 text-[#7C3AED]"
                                  : "text-[var(--omni-ink)] hover:bg-black/5"
                              )}
                            >
                              <span className="inline-flex min-w-0 items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleKey(stName)}
                                  className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-[#8D1FE4]"
                                />
                                <span className="truncate">{stName}</span>
                              </span>
                              <span className="rounded-full bg-black/5 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[var(--omni-ink)] tabular">
                                {cnt}
                              </span>
                            </label>
                          );
                        })}
                      </div>

                      <div className="my-1 border-t border-[rgb(var(--line))]" />

                      <label
                        className={cn(
                          "flex w-full cursor-pointer items-center justify-between rounded-xl px-2 py-1.5 text-[13px] font-semibold transition",
                          isAllClosedChecked
                            ? "bg-[#EFE7FA]/75 text-[#7C3AED]"
                            : "text-[var(--omni-ink)] hover:bg-black/5"
                        )}
                      >
                        <span className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isAllClosedChecked}
                            onChange={() => toggleGroup(CLOSED_KEYS)}
                            className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-[#8D1FE4]"
                          />
                          <span>Closed</span>
                        </span>
                        <span className="rounded-full bg-black/5 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--omni-ink)] tabular">
                          {closedCount}
                        </span>
                      </label>

                      <div className="mt-0.5 space-y-0.5 pl-2">
                        {CLOSED_KEYS.map((stName) => {
                          const checked = selectedStatuses.includes(stName);
                          const cnt = countByKey(stName);
                          return (
                            <label
                              key={stName}
                              className={cn(
                                "flex w-full cursor-pointer items-center justify-between rounded-xl px-2 py-1.5 text-[12.5px] font-medium transition",
                                checked
                                  ? "bg-[#EFE7FA]/75 text-[#7C3AED]"
                                  : "text-[var(--omni-ink)] hover:bg-black/5"
                              )}
                            >
                              <span className="inline-flex min-w-0 items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleKey(stName)}
                                  className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-[#8D1FE4]"
                                />
                                <span className="truncate">{stName}</span>
                              </span>
                              <span className="rounded-full bg-black/5 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[var(--omni-ink)] tabular">
                                {cnt}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                const next = !needsAttentionOnly;
                setNeedsAttentionOnly(next);
                if (next) void s.syncFromBackend?.();
              }}
              className={cn(
                "inline-flex h-[36px] shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition-all",
                needsAttentionOnly
                  ? "omni-btn-dark"
                  : "omni-pill text-[var(--omni-ink)] hover:border-[#8D1FE4]/40"
              )}
            >
              <span className="inline-flex items-center gap-1.5">
                <Bell
                  size={13}
                  className={cn(
                    "shrink-0",
                    needsAttentionOnly ? "text-white" : "text-[#8D1FE4]"
                  )}
                />
                <span>Needs Attention</span>
              </span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular",
                  needsAttentionOnly
                    ? "bg-white/20 text-white"
                    : "bg-black/5 text-[var(--omni-ink)]"
                )}
              >
                {needsAttentionCount}
              </span>
            </button>

            <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  setAllDates(true);
                }}
                className={cn(
                  "inline-flex h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition-all",
                  range.kind !== "all"
                    ? "omni-btn-dark"
                    : "omni-pill text-[var(--omni-ink)] hover:border-[#8D1FE4]/40"
                )}
              >
                <CalendarDays
                  size={14}
                  className={range.kind !== "all" ? "text-white" : "text-[#8D1FE4]"}
                />
                <span>All Dates{range.kind !== "all" ? ` · ${label}` : ""}</span>
              </button>

              <div className="relative flex-1 sm:w-[210px] lg:w-[235px]">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--omni-muted)]"
                />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search leads..."
                  className="h-[36px] w-full rounded-full border pl-9 pr-3.5 text-[13px] font-medium outline-none transition"
                />
              </div>

              <div data-dropdown-root="actions" className="relative shrink-0">
                <button
                  type="button"
                  aria-label="More actions"
                  title="More actions"
                  onClick={() => setOpenMenu(openMenu === "actions" ? null : "actions")}
                  className={cn(
                    "inline-flex h-[36px] w-[36px] items-center justify-center rounded-full transition-all",
                    openMenu === "actions"
                      ? "omni-btn-dark"
                      : "omni-pill text-[var(--omni-ink)] hover:border-[#8D1FE4]/40"
                  )}
                >
                  <MoreVertical size={16} />
                </button>

                {openMenu === "actions" && (
                  <div className="absolute right-0 top-full z-[90] mt-2 min-w-[210px] rounded-2xl border border-[rgb(var(--line))] bg-[rgb(var(--card))] p-1.5 shadow-[0_18px_42px_-10px_rgba(17,19,24,0.32)]">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        setEditLead(null);
                        setLeadModalOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-[13.5px] font-semibold text-[var(--omni-ink)] transition hover:bg-black/5"
                    >
                      <UserPlus size={15} className="text-[#8D1FE4]" />
                      <span>Add Lead</span>
                    </button>

                    {showCampaigns && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          setCampModal(true);
                        }}
                        className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-[13.5px] font-semibold text-[var(--omni-ink)] transition hover:bg-black/5"
                      >
                        <FolderPlus size={15} className="text-[#8D1FE4]" />
                        <span>Add Campaign</span>
                      </button>
                    )}

                    <Link
                      href="/lead-list/sources"
                      onClick={() => setOpenMenu(null)}
                      className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-[13.5px] font-semibold text-[var(--omni-ink)] transition hover:bg-black/5"
                    >
                      <Sheet size={15} className="text-[#8D1FE4]" />
                      <span>Fetch from Sheets</span>
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 px-1 text-[12.5px] text-[var(--omni-muted)]">
            {selectedStage === "leads" && (
              <>
                <Users size={14} className="shrink-0 text-[#8D1FE4]" />
                <span className="truncate">
                  <b className="text-[var(--omni-ink)]">New enquiries:</b> Call the client from your phone, then update status.{" "}
                  <b className="text-[var(--omni-ink)]">Contacted</b> moves them to <b className="text-[var(--omni-ink)]">Awareness</b>.
                </span>
              </>
            )}
            {selectedStage === "open" && (
              <>
                <Users size={14} className="shrink-0 text-emerald-600" />
                <span className="truncate">
                  <b className="text-[var(--omni-ink)]">Open pipeline:</b> All active enquiries in Leads, Awareness and Interested stages.
                </span>
              </>
            )}
            {selectedStage === "closed" && (
              <>
                <CheckCircle2 size={14} className="shrink-0 text-emerald-600" />
                <span className="truncate">
                  <b className="text-[var(--omni-ink)]">Closed enquiries:</b> Booked, completed and rejected enquiries.
                </span>
              </>
            )}
            {selectedStage === "awareness" && awarenessTab === "clients" && (
              <>
                <Megaphone size={14} className="shrink-0 text-[#8D1FE4]" />
                <span className="truncate">
                  <b className="text-[var(--omni-ink)]">Awareness:</b> Click <b className="text-[var(--omni-ink)]">Create Quotation</b> to build or upload quote PDF and set validity.
                </span>
              </>
            )}
            {selectedStage === "awareness" && awarenessTab === "quotation" && (
              <>
                <FileText size={14} className="shrink-0 text-[#8D1FE4]" />
                <span className="truncate">
                  <b className="text-[var(--omni-ink)]">Quotation requests:</b> Upload quotation PDF and mark <b className="text-[var(--omni-ink)]">Sent</b> to move to Interested.
                </span>
              </>
            )}
            {(selectedStage === "interested" ||
              selectedStage === "waiting" ||
              selectedStage === "interest") && (
                <>
                  <Clock size={14} className="shrink-0 text-amber-600" />
                  <span className="truncate">
                    <b className="text-[var(--omni-ink)]">Waiting for decision:</b> Set advance amount and mark <b className="text-[var(--omni-ink)]">Booking Confirmed</b> when confirmed.
                  </span>
                </>
              )}
            {selectedStage === "not_interest" && (
              <>
                <XCircle size={14} className="shrink-0 text-rose-500" />
                <span className="truncate">
                  <b className="text-[var(--omni-ink)]">Not interested / Rejected:</b> You can restore or move enquiries back anytime.
                </span>
              </>
            )}
            {(selectedStage === "booked" || selectedStage === "complete") && (
              <>
                <CalendarCheck size={14} className="shrink-0 text-[#0F766E]" />
                <span className="truncate">
                  <b className="text-[var(--omni-ink)]">Booked projects:</b> Manage crew, timeline and delivery in <b className="text-[var(--omni-ink)]">Projects</b>.
                </span>
              </>
            )}
          </div>
        </div>

        <div className="omni-card overflow-hidden rounded-[24px]">
          {list.length === 0 ? (
            <EmptyState
              icon={<Users size={24} />}
              title="No leads found in this view"
              text="Try adjusting your campaign, stage, source, or date filters."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setEditLead(null);
                    setLeadModalOpen(true);
                  }}
                  className={CLOUDBOARD_BTN_PRIMARY}
                >
                  <UserPlus size={15} />
                  <span>Add New Lead</span>
                </button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-center text-sm">
                <thead>
                  <tr className="border-b border-[var(--omni-line)] bg-white/45 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                    <th className="whitespace-nowrap px-2.5 py-3 text-center">
                      <div className="mx-auto w-[178px] text-left">NAME ⇅</div>
                    </th>
                    <th className="whitespace-nowrap px-2 py-3 text-center">EVENT</th>
                    <th className="whitespace-nowrap px-2 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => toggleDateSort("event")}
                        title={
                          sortField === "event"
                            ? dateSort === "old"
                              ? "Event date: Ascending (Earliest first) — click for Descending"
                              : "Event date: Descending (Latest first) — click for Ascending"
                            : "Click to sort by Event date"
                        }
                        className={cn(
                          "inline-flex items-center justify-center gap-1 uppercase tracking-[0.08em] transition hover:text-[#8D1FE4]",
                          sortField === "event" ? "text-[var(--omni-ink)]" : "text-[var(--omni-muted)]"
                        )}
                      >
                        <span>EVENT DATE</span>
                        <span
                          className={cn(
                            "text-[12px]",
                            sortField === "event" ? "text-[#8D1FE4]" : "opacity-60"
                          )}
                        >
                          {sortField === "event" ? (dateSort === "old" ? "↑" : "↓") : "⇅"}
                        </span>
                      </button>
                    </th>
                    <th className="whitespace-nowrap px-2 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => toggleDateSort("created")}
                        title={
                          sortField === "created"
                            ? dateSort === "old"
                              ? "Created date: Ascending (Oldest first) — click for Descending"
                              : "Created date: Descending (Newest first) — click for Ascending"
                            : "Click to sort by Created date"
                        }
                        className={cn(
                          "inline-flex items-center justify-center gap-1 uppercase tracking-[0.08em] transition hover:text-[#8D1FE4]",
                          sortField === "created" ? "text-[var(--omni-ink)]" : "text-[var(--omni-muted)]"
                        )}
                      >
                        <span>CREATED DATE</span>
                        <span
                          className={cn(
                            "text-[12px]",
                            sortField === "created" ? "text-[#8D1FE4]" : "opacity-60"
                          )}
                        >
                          {sortField === "created" ? (dateSort === "old" ? "↑" : "↓") : "⇅"}
                        </span>
                      </button>
                    </th>
                    <th className="whitespace-nowrap px-2 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => toggleDateSort("followup")}
                        title={
                          sortField === "followup"
                            ? dateSort === "old"
                              ? "Next follow-up: Ascending (Earliest first) — click for Descending"
                              : "Next follow-up: Descending (Latest first) — click for Ascending"
                            : "Click to sort by Next Follow-up date"
                        }
                        className={cn(
                          "inline-flex items-center justify-center gap-1 uppercase tracking-[0.08em] transition hover:text-[#8D1FE4]",
                          sortField === "followup" ? "text-[var(--omni-ink)]" : "text-[var(--omni-muted)]"
                        )}
                      >
                        <span>NEXT FOLLOW-UP</span>
                        <span
                          className={cn(
                            "text-[12px]",
                            sortField === "followup" ? "text-[#8D1FE4]" : "opacity-60"
                          )}
                        >
                          {sortField === "followup" ? (dateSort === "old" ? "↑" : "↓") : "⇅"}
                        </span>
                      </button>
                    </th>

                    {selectedStage === "interest" ||
                      selectedStage === "waiting" ||
                      selectedStage === "interested" ? (
                      <th className="whitespace-nowrap px-2 py-3 text-center">
                        ADVANCE
                      </th>
                    ) : selectedStage === "not_interest" ? (
                      <th className="whitespace-nowrap px-2 py-3 text-center">LOST REASON</th>
                    ) : selectedStage === "booked" ||
                      selectedStage === "complete" ? (
                      <>
                        <th className="whitespace-nowrap px-2 py-3 text-center">
                          LINKED PROJECT
                        </th>
                        <th className="whitespace-nowrap px-2 py-3 text-center">
                          ADVANCE RECEIVED
                        </th>
                      </>
                    ) : null}

                    <th className="whitespace-nowrap px-2 py-3 text-center">STATUS ⇅</th>
                    <th className="whitespace-nowrap px-2.5 py-3 text-center">
                      ACTIONS
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--omni-line)]">
                  {list.map((l, rowIdx) => {
                    const ev = l.events[0];
                    const evName = l.eventName || ev?.name || l.occasion || "Event";
                    const evDate = l.eventStartDate || ev?.date || "";
                    const nextFu =
                      l.followUps
                        ?.filter((f) => !f.done)
                        .sort((a, b) => a.date.localeCompare(b.date))[0]?.date ||
                      l.followUpAt ||
                      "";
                    const fmtDMY = (isoStr?: string) => {
                      if (!isoStr) return "—";
                      const p = isoStr.slice(0, 10).split("-");
                      return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : isoStr;
                    };
                    const curDetailStatus = deriveDetailStatus(l);
                    const prio = l.priority || "warm";
                    const currentStageKey = resolveLeadStage(l, s.projects);
                    const campName = l.campaign || "Campaign 1";
                    const qInfo = l.funnel?.quotation;
                    const advInfo = l.funnel?.advance;
                    const project = s.projects.find((p) => p.leadId === l.id);
                    const normPhone = (v?: string) =>
                      (v ?? "").replace(/\D/g, "").slice(-10);
                    const lPhone10 = normPhone(l.phone);
                    const linkedQuote = s.proposals.find(
                      (pr) =>
                        pr.leadId === l.id ||
                        (lPhone10.length === 10 &&
                          normPhone(pr.clientPhone) === lPhone10) ||
                        (l.name &&
                          pr.clientName &&
                          pr.clientName.trim().toLowerCase() ===
                          l.name.trim().toLowerCase())
                    );
                    const quoteIdLabel =
                      linkedQuote?.number ||
                      (qInfo?.fileName && /^Q-\d{4}-\d+/i.test(qInfo.fileName)
                        ? qInfo.fileName
                        : undefined);

                    const chipColors = sourceChipStyle(l.source || "Manual");
                    const sourceLabel = sourceShortLabel(l.source || "Manual");

                    return (
                      <tr
                        key={l.id}
                        className={cn(
                          "group transition-colors hover:bg-white/60",
                          currentStageKey === "booked" && "bg-[#E3F7ED]/25",
                          currentStageKey === "complete" && "bg-[#EFE7FA]/25"
                        )}
                      >
                        <td className="px-2.5 py-3 text-center">
                          <div className="mx-auto flex w-[178px] flex-col items-start gap-1 text-left">
                            <button
                              type="button"
                              onClick={() => {
                                setEditLead(l);
                                setLeadModalOpen(true);
                              }}
                              className="w-full cursor-pointer truncate text-left text-[13.5px] font-semibold leading-tight text-[var(--omni-ink)] transition group-hover:text-[#8D1FE4] hover:underline"
                            >
                              {l.name}
                            </button>
                            <div className="flex items-center gap-1.5 text-[11.5px] leading-tight text-[var(--omni-muted)] tabular">
                              <Phone size={11} className="shrink-0" />
                              {l.phone ? (
                                <a
                                  href={`tel:${l.phone}`}
                                  className="hover:text-[var(--omni-ink)] hover:underline"
                                >
                                  {`+91 ${l.phone.replace(/^\+?91[\s-]?/, "").trim()}`}
                                </a>
                              ) : (
                                "—"
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              {showCampaigns && (
                                <span className="inline-flex h-[18px] items-center whitespace-nowrap rounded-full border border-teal-500/75 bg-teal-50/70 px-1.5 text-[9.5px] font-semibold text-teal-800">
                                  {campName}
                                </span>
                              )}
                              <span
                                title={l.referredBy ? `Referred by ${l.referredBy}` : (l.source || "Manual")}
                                className={cn(
                                  "inline-flex h-[18px] items-center whitespace-nowrap rounded-full border px-1.5 text-[10px] font-semibold",
                                  chipColors.pill
                                )}
                              >
                                {sourceLabel}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-2 py-3 text-center">
                          <div className="text-[13px] font-semibold text-[var(--omni-ink)]">
                            {evName}
                          </div>
                          <div className="text-[11.5px] text-[var(--omni-muted)]">
                            {l.occasion || "Wedding"}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-2 py-3 text-center">
                          <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-mono text-xs font-medium text-[var(--omni-ink)]">
                            <CalendarDays
                              size={13}
                              className="shrink-0 text-[var(--omni-muted)]"
                            />
                            <span>{evDate ? fmtDMY(evDate) : "—"}</span>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-2 py-3 text-center">
                          <span className="whitespace-nowrap font-mono text-xs font-medium text-[var(--omni-muted)]">
                            {l.createdAt ? fmtDMY(l.createdAt) : "—"}
                          </span>
                        </td>

                        <td className="whitespace-nowrap px-2 py-3 text-center">
                          <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-mono text-xs font-medium text-[var(--omni-ink)]">
                            <Bell
                              size={13}
                              className={cn(
                                "shrink-0",
                                nextFu ? "text-[#8D1FE4]" : "text-[var(--omni-muted)]"
                              )}
                            />
                            <span className={!nextFu ? "text-[var(--omni-muted)]" : ""}>
                              {nextFu ? fmtDMY(nextFu) : "—"}
                            </span>
                          </div>
                        </td>

                        {selectedStage === "interest" ||
                          selectedStage === "waiting" ||
                          selectedStage === "interested" ? (
                          <td className="whitespace-nowrap px-2 py-3 text-center">
                            {(() => {
                              const qSplit = linkedQuote?.builder?.ms?.[0];
                              const effAmt =
                                advInfo?.amount ??
                                linkedQuote?.builder?.advanceAmt ??
                                linkedQuote?.advance?.amount ??
                                0;
                              const effTrigger =
                                advInfo?.trigger ?? qSplit?.trigger ?? "booking";
                              const effDays = advInfo?.days ?? qSplit?.days ?? 0;
                              const effStatus = advInfo?.status ?? "pending";
                              const statusSuffix = ` · (${effStatus === "paid" ? "Paid" : "Pending"
                                })`;
                              return (
                                <div className="inline-flex flex-col items-center gap-1">
                                  <div className="inline-flex items-center gap-1.5">
                                    <select
                                      value={effTrigger}
                                      onChange={(e) => {
                                        if (e.target.value === "__set_amount__") {
                                          openAdvanceModal(l);
                                          return;
                                        }
                                        const nextTrig = e.target.value as
                                          | "booking"
                                          | "before_event"
                                          | "after_event"
                                          | "delivery";
                                        updateLeadAdvance(l, {
                                          amount: effAmt,
                                          status: effStatus,
                                          trigger: nextTrig,
                                          days: effDays,
                                        });
                                        toast(
                                          `Advance payment term updated for ${l.name}`
                                        );
                                      }}
                                      className="h-8 rounded-full border px-3 text-xs font-semibold outline-none transition"
                                    >
                                      <option value="booking">
                                        At Booking
                                        {effTrigger === "booking"
                                          ? statusSuffix
                                          : ""}
                                      </option>
                                      <option value="before_event">
                                        Before Event
                                        {effTrigger === "before_event"
                                          ? statusSuffix
                                          : ""}
                                      </option>
                                      <option value="after_event">
                                        After Event
                                        {effTrigger === "after_event"
                                          ? statusSuffix
                                          : ""}
                                      </option>
                                      <option value="delivery">
                                        On Delivery
                                        {effTrigger === "delivery"
                                          ? statusSuffix
                                          : ""}
                                      </option>
                                      <option value="__set_amount__">
                                        {effAmt
                                          ? `Advance Amount: ${rupee(
                                            effAmt
                                          )} (+ Set advance amount...)`
                                          : "+ Set advance amount..."}
                                      </option>
                                    </select>
                                  </div>
                                  {(effTrigger === "before_event" ||
                                    effTrigger === "after_event") &&
                                    effDays > 0 && (
                                      <span className="text-[10.5px] text-[var(--omni-muted)]">
                                        {effDays} day{effDays === 1 ? "" : "s"}{" "}
                                        {effTrigger === "before_event"
                                          ? "before event"
                                          : "after event"}
                                      </span>
                                    )}
                                </div>
                              );
                            })()}
                          </td>
                        ) : selectedStage === "not_interest" ? (
                          <td className="px-2 py-3 text-center">
                            <span className="text-xs text-[var(--omni-muted)]">
                              {l.lostReason || l.notes || "Client not interested"}
                            </span>
                          </td>
                        ) : selectedStage === "booked" ||
                          selectedStage === "complete" ? (
                          <>
                            <td className="whitespace-nowrap px-2 py-3 text-center">
                              {project ? (
                                <Link
                                  href={`/projects/${project.id}`}
                                  className="inline-flex items-center gap-1 rounded-full bg-[#EFE7FA] px-3 py-1 font-mono text-xs font-semibold text-[#7C3AED] hover:underline"
                                >
                                  {project.number}
                                  <ExternalLink size={11} />
                                </Link>
                              ) : (
                                <span className="text-xs text-[var(--omni-muted)]">
                                  Booked (lead)
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-2 py-3 text-center font-mono">
                              <span className="rounded-full bg-[#E3F7ED] px-3 py-1 text-xs font-semibold text-[#0F766E]">
                                {advInfo?.amount
                                  ? `${rupee(advInfo.amount)} · ${advInfo.status === "paid" ? "Paid" : "Pending"
                                  }`
                                  : project
                                    ? "In Project"
                                    : "—"}
                              </span>
                            </td>
                          </>
                        ) : null}

                        <td className="whitespace-nowrap px-2 py-3 text-center">
                          <span
                            className={cn(
                              "inline-flex items-center justify-center rounded-full border px-3 py-1 text-xs font-semibold",
                              curDetailStatus === "Booking Confirmed" ||
                                curDetailStatus === "Completed"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : curDetailStatus === "Lost" ||
                                    curDetailStatus === "Cancelled"
                                  ? "border-rose-200 bg-rose-50 text-rose-700"
                                  : curDetailStatus === "Quoted" ||
                                      curDetailStatus === "In Discussion"
                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : curDetailStatus === "Contacted"
                                      ? "border-blue-200 bg-blue-50 text-blue-700"
                                      : "border-purple-200 bg-purple-50 text-purple-700"
                            )}
                          >
                            {curDetailStatus}
                          </span>
                        </td>

                        <td className="px-2.5 py-3 text-center">
                          <Menu
                            align="right"
                            width={215}
                            trigger={(openMenu) => (
                              <button
                                type="button"
                                onClick={openMenu}
                                className="omni-pill inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
                                aria-label={`Actions for ${l.name}`}
                              >
                                <MoreHorizontal size={16} />
                              </button>
                            )}
                          >
                            {(close) => (
                              <>
                                <MenuItem
                                  icon={<Pencil size={14} />}
                                  onClick={() => {
                                    close();
                                    setEditLead(l);
                                    setLeadModalOpen(true);
                                  }}
                                >
                                  Edit Lead
                                </MenuItem>

                                {linkedQuote ? (
                                  <>
                                    <div className="my-1 border-t border-line" />
                                    <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                                      Quotation ({linkedQuote.number})
                                    </div>
                                    <MenuItem
                                      icon={
                                        <Eye size={14} className="text-[#C48A5A]" />
                                      }
                                      onClick={() => {
                                        close();
                                        const v2 = linkedQuote.builder?.v2;
                                        const evsForPdf =
                                          v2?.events && v2.events.length > 0
                                            ? v2.events
                                            : project?.events && project.events.length > 0
                                              ? project.events
                                              : linkedQuote.events.map((ev) => ({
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
                                        const prCalc = price(linkedQuote);
                                        openQuotationPdf({
                                          number: linkedQuote.number,
                                          date:
                                            linkedQuote.createdAt.slice(0, 10) ||
                                            TODAY,
                                          validUntil: addDays(
                                            linkedQuote.createdAt.slice(0, 10) ||
                                            TODAY,
                                            linkedQuote.expiryDays || 14
                                          ),
                                          brand: s.brand,
                                          business: s.business,
                                          clientName:
                                            linkedQuote.clientName || l.name,
                                          clientPhone:
                                            linkedQuote.clientPhone || l.phone,
                                          clientEmail:
                                            linkedQuote.clientEmail || l.email,
                                          occasion:
                                            linkedQuote.builder?.occasion ||
                                            l.occasion ||
                                            "Wedding",
                                          address:
                                            linkedQuote.builder?.address ||
                                            l.address,
                                          events: evsForPdf,
                                          roleNameOf: (roleId, custom) =>
                                            custom ||
                                            s.crewRoles.find(
                                              (r) => r.id === roleId
                                            )?.name ||
                                            "Coverage",
                                          deliverables:
                                            project?.deliverables ?? [],
                                          extras: v2?.extras ?? [],
                                          calcPrice:
                                            linkedQuote.builder?.basePrice ??
                                            prCalc.clientTotal,
                                          bufferAmt: 0,
                                          discount: linkedQuote.discount || 0,
                                          subtotal:
                                            linkedQuote.totalOverride ??
                                            prCalc.clientTotal,
                                          gstAmt: prCalc.gstAmount,
                                          gstRate:
                                            linkedQuote.gstPct ||
                                            s.business.gstPct ||
                                            18,
                                          netPrice: prCalc.grandTotal,
                                          advanceAmt:
                                            linkedQuote.builder?.advanceAmt ??
                                            linkedQuote.advance?.amount ??
                                            0,
                                          milestones:
                                            linkedQuote.builder?.ms ?? [],
                                          terms: v2?.terms ?? [],
                                        });
                                      }}
                                    >
                                      View Quotation
                                    </MenuItem>

                                    <MenuItem
                                      icon={
                                        <Pencil
                                          size={14}
                                          className="text-[#C48A5A]"
                                        />
                                      }
                                      onClick={() => {
                                        close();
                                        router.push(
                                          `/projects/new?leadId=${l.id}&proposalId=${linkedQuote.id}&step=requirements&returnTo=${encodeURIComponent(
                                            returnToUrl
                                          )}`
                                        );
                                      }}
                                    >
                                      Edit Quotation
                                    </MenuItem>

                                    <MenuItem
                                      icon={
                                        <Download
                                          size={14}
                                          className="text-[#C48A5A]"
                                        />
                                      }
                                      onClick={() => {
                                        close();
                                        const v2 = linkedQuote.builder?.v2;
                                        const evsForPdf =
                                          v2?.events ?? project?.events ?? [];
                                        if (evsForPdf.length > 0) {
                                          const prCalc = price(linkedQuote);
                                          downloadQuotationPdf({
                                            number: linkedQuote.number,
                                            date:
                                              linkedQuote.createdAt.slice(0, 10) ||
                                              TODAY,
                                            validUntil: addDays(
                                              linkedQuote.createdAt.slice(0, 10) ||
                                              TODAY,
                                              linkedQuote.expiryDays || 14
                                            ),
                                            brand: s.brand,
                                            business: s.business,
                                            clientName:
                                              linkedQuote.clientName || l.name,
                                            clientPhone:
                                              linkedQuote.clientPhone || l.phone,
                                            clientEmail:
                                              linkedQuote.clientEmail || l.email,
                                            occasion:
                                              linkedQuote.builder?.occasion ||
                                              l.occasion ||
                                              "Wedding",
                                            address:
                                              linkedQuote.builder?.address ||
                                              l.address,
                                            events: evsForPdf,
                                            roleNameOf: (roleId, custom) =>
                                              custom ||
                                              s.crewRoles.find(
                                                (r) => r.id === roleId
                                              )?.name ||
                                              "Coverage",
                                            deliverables:
                                              project?.deliverables ?? [],
                                            extras: v2?.extras ?? [],
                                            calcPrice:
                                              linkedQuote.builder?.basePrice ??
                                              prCalc.clientTotal,
                                            bufferAmt: 0,
                                            discount: linkedQuote.discount || 0,
                                            subtotal:
                                              linkedQuote.totalOverride ??
                                              prCalc.clientTotal,
                                            gstAmt: prCalc.gstAmount,
                                            gstRate:
                                              linkedQuote.gstPct ||
                                              s.business.gstPct ||
                                              18,
                                            netPrice: prCalc.grandTotal,
                                            advanceAmt:
                                              linkedQuote.builder?.advanceAmt ??
                                              linkedQuote.advance?.amount ??
                                              0,
                                            milestones:
                                              linkedQuote.builder?.ms ?? [],
                                            terms: v2?.terms ?? [],
                                          });
                                          toast(
                                            `Quotation ${linkedQuote.number} PDF downloaded!`
                                          );
                                        } else {
                                          window.open(
                                            `/p/${linkedQuote.token}?print=1`,
                                            "_blank"
                                          );
                                        }
                                      }}
                                    >
                                      Download Quotation
                                    </MenuItem>

                                    <MenuItem
                                      icon={
                                        <Share2
                                          size={14}
                                          className="text-[#C48A5A]"
                                        />
                                      }
                                      onClick={() => {
                                        close();
                                        const quoteUrl = `${typeof window !== "undefined"
                                          ? window.location.origin
                                          : ""
                                          }/p/${linkedQuote.token}`;
                                        if (
                                          typeof navigator !== "undefined" &&
                                          navigator.clipboard
                                        ) {
                                          navigator.clipboard.writeText(quoteUrl);
                                        }
                                        if (l.phone) {
                                          window.open(
                                            waLink(
                                              l.phone,
                                              `Hi ${l.name}, here is your quotation (${linkedQuote.number}) from ${s.brand.name}: ${quoteUrl}`
                                            ),
                                            "_blank"
                                          );
                                        } else {
                                          toast(
                                            "Quotation link copied to clipboard!"
                                          );
                                        }
                                      }}
                                    >
                                      Share Quotation
                                    </MenuItem>
                                    <div className="my-1 border-t border-line" />
                                  </>
                                ) : (
                                  <MenuItem
                                    icon={<FileText size={14} />}
                                    onClick={() => {
                                      close();
                                      router.push(
                                        `/projects/new?leadId=${l.id}&step=requirements&returnTo=${encodeURIComponent(
                                          returnToUrl
                                        )}`
                                      );
                                    }}
                                  >
                                    Create Quotation
                                  </MenuItem>
                                )}

                                <MenuItem
                                  icon={<CalendarCheck size={14} />}
                                  onClick={() => {
                                    close();
                                    router.push(`/lead-list/${l.id}`);
                                  }}
                                >
                                  Schedule Follow-up / Book
                                </MenuItem>

                                {l.phone && (
                                  <MenuItem
                                    icon={
                                      <MessageCircle
                                        size={14}
                                        className="text-[#6B4A3A]"
                                      />
                                    }
                                    onClick={() => {
                                      close();
                                      window.open(
                                        waLink(
                                          l.phone,
                                          `Hi ${l.name}, thanks for contacting ${s.brand.name}!`
                                        ),
                                        "_blank"
                                      );
                                    }}
                                  >
                                    WhatsApp Client
                                  </MenuItem>
                                )}
                              </>
                            )}
                          </Menu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(quoteLead)}
        onClose={() => setQuoteLead(null)}
        title={`Quotation · ${quoteLead?.name ?? ""}`}
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => saveQuotation(false)}>
              Save Draft (not sent)
            </Button>
            <Button onClick={() => saveQuotation(true)} icon={<Check size={16} />}>
              Mark Sent → Quotation shared
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Field label="Quotation File (PDF or Image)">
            <input
              type="file"
              accept=".pdf,image/*,.doc,.docx,.xls,.xlsx"
              onChange={(e) => onFileSelect(e.target.files?.[0])}
              className="block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border file:border-line file:bg-page file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-ink hover:file:bg-field"
            />
            {qFile && (
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-brand font-medium">
                <FileText size={13} />
                Selected: {qFile.name}
              </div>
            )}
          </Field>

          <Field label="Quotation Amount (₹)">
            <Input
              type="number"
              value={qAmount}
              onChange={(e) => setQAmount(e.target.value)}
              placeholder="e.g. 85000"
            />
          </Field>

          <Field label="Valid Until">
            <Input type="date" value={qValid} onChange={(e) => setQValid(e.target.value)} />
          </Field>

          <p className="text-[11.5px] text-muted">
            Marking as Sent will advance the client to the <b>Quotation shared</b> stage and begin the follow-up window.
          </p>
        </div>
      </Modal>

      <Modal
        open={Boolean(advLead)}
        onClose={() => setAdvLead(null)}
        title={`Advance Payment · ${advLead?.name ?? ""}`}
        width={420}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdvLead(null)}>
              Cancel
            </Button>
            <Button onClick={saveAdvance} icon={<Check size={16} />}>
              Save Advance
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Field label="Advance Amount (₹)" required>
            <Input
              type="number"
              value={advAmt}
              onChange={(e) => setAdvAmt(e.target.value)}
              placeholder="e.g. 25000"
            />
          </Field>

          <Field label="When (Payment Terms)">
            <Select
              value={advTrigger}
              onChange={(e) => setAdvTrigger(e.target.value as "booking" | "before_event" | "after_event" | "delivery")}
            >
              <option value="booking">At Booking</option>
              <option value="before_event">Before Event</option>
              <option value="after_event">After Event</option>
              <option value="delivery">On Delivery</option>
            </Select>
          </Field>

          {(advTrigger === "before_event" || advTrigger === "after_event") && (
            <Field label={`Days (${advTrigger === "before_event" ? "Before Event" : "After Event"})`}>
              <Input
                type="number"
                min={0}
                value={advDays}
                onChange={(e) => setAdvDays(e.target.value)}
                placeholder="e.g. 15"
              />
            </Field>
          )}

          <Field label="Payment Status">
            <Select
              value={advStatus}
              onChange={(e) => setAdvStatus(e.target.value as "pending" | "paid")}
            >
              <option value="pending">Pending (Waiting for client)</option>
              <option value="paid">Paid (Advance received)</option>
            </Select>
          </Field>

          <p className="text-[11.5px] text-muted">
            Automatically synced with Quotation Payment Terms, or can be manually updated here.
          </p>
        </div>
      </Modal>

      <Modal open={allDates} onClose={() => setAllDates(false)} title="All Dates · campaigns & leads" width={860}
        footer={<>
          <Button variant="secondary" onClick={() => { setRange({ kind: "all" }); setAllDates(false); }}>Show all dates</Button>
          <Button variant="secondary" onClick={() => { setRange({ kind: "month" }); setAllDates(false); }}>Whole {MONTHS[m]} {y}</Button>
          <Button onClick={() => setAllDates(false)}>Close</Button>
        </>}>
        {(() => {
          const monthLeads = filteredSourceLeads.filter((l) => cameOn(l).startsWith(monthPrefix));
          const names = showCampaigns ? allCampaignNames : [];
          const startsOn = (k: string) => names.filter((c) => campStart(c) === k);
          const monthCamps = names.filter((c) => campStart(c).startsWith(monthPrefix));
          return (
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <button onClick={() => shift(-1)} aria-label="Previous month" className="rounded-full p-2 hover:bg-field"><ChevronLeft size={18} /></button>
                <Select value={String(m)} onChange={(e) => setM(Number(e.target.value))} aria-label="Month" className="w-40">{MONTHS.map((n, i) => <option key={n} value={i}>{n}</option>)}</Select>
                <Select value={String(y)} onChange={(e) => setY(Number(e.target.value))} aria-label="Year" className="w-28">{years.map((n) => <option key={n} value={n}>{n}</option>)}</Select>
                <button onClick={() => shift(1)} aria-label="Next month" className="rounded-full p-2 hover:bg-field"><ChevronRight size={18} /></button>
                <div className="ml-auto flex flex-wrap gap-2 text-[13px]">
                  {showCampaigns && <span className="rounded-full bg-teal-soft px-3 py-1 font-semibold text-[#6B4A3A]">{monthCamps.length} campaign{monthCamps.length === 1 ? "" : "s"} this month</span>}
                  <span className="rounded-full bg-brand-soft px-3 py-1 font-semibold text-brand">{monthLeads.length} lead{monthLeads.length === 1 ? "" : "s"} this month</span>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {DAYS.map((d) => <div key={d} className="py-1 text-center text-[11.5px] font-semibold uppercase tracking-wider text-muted">{d}</div>)}
                {cells.map((d, i) => {
                  if (!d) return <div key={`e${i}`} />;
                  const k = keyOf(y, m, d); const n = perDay[k] ?? 0; const cs = startsOn(k);
                  const byCamp: Record<string, number> = {};
                  if (showCampaigns) filteredSourceLeads.forEach((l) => { if (cameOn(l) === k) { const c = l.campaign || "Campaign 1"; byCamp[c] = (byCamp[c] ?? 0) + 1; } });
                  const campRows = Object.entries(byCamp);
                  const on = range.kind === "day" && range.date === k;
                  return (
                    <button key={k} onClick={() => { setRange({ kind: "day", date: k }); setAllDates(false); }} aria-pressed={on}
                      className={cn("flex min-h-[96px] flex-col items-start gap-1 rounded-xl border p-1.5 text-left transition-colors",
                        on ? "border-brand bg-brand/10" : n || cs.length ? "border-line bg-card hover:border-brand" : "border-line/60 bg-page/40 hover:bg-field",
                        k === todayKey && "ring-1 ring-brand/50")}>
                      <span className="text-[12.5px] font-semibold">{d}</span>
                      {cs.length > 0 && <span className="w-full truncate rounded bg-teal-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-[#6B4A3A]" title={cs.join(", ")}>{cs.length} campaign{cs.length > 1 ? "s" : ""} · {cs[0]}{cs.length > 1 ? "…" : ""}</span>}
                      {showCampaigns && campRows.slice(0, 3).map(([c, v]) => <span key={c} className="w-full truncate rounded bg-brand-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-brand" title={`${c}: ${v} leads`}>{c} · {v}</span>)}
                      {showCampaigns && campRows.length > 3 && <span className="text-[10px] text-muted">+{campRows.length - 3} more</span>}
                      {n > 0 && <span className="text-[10.5px] font-semibold text-ink">Total {n} lead{n > 1 ? "s" : ""}</span>}
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-[12px] text-muted">Purple = campaign started that day · Blue = campaign name · leads that came in that day. Tap a day to filter the list.</p>
            </div>
          );
        })()}
      </Modal>

      <Modal
        open={campModal}
        onClose={() => setCampModal(false)}
        title="Campaign Manager · Add & Delete"
        width={500}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCampModal(false)}>
              Close
            </Button>
            <Button onClick={handleAddCampaign} icon={<Check size={16} />}>
              Create Campaign
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-line bg-page/60 p-3.5 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-muted">Create New Campaign</div>
            <Field label="Campaign Name" required>
              <Input
                autoFocus
                value={newCampName}
                onChange={(e) => setNewCampName(e.target.value)}
                placeholder="e.g. Campaign 4, Summer Wedding Promo, Google Search 2026"
              />
            </Field>

            <Field label="Campaign start date" required>
              <Input type="date" value={newCampDate} onChange={(e) => setNewCampDate(e.target.value)} />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="End date"><Input type="date" value={newCampEnd} onChange={(e) => setNewCampEnd(e.target.value)} /></Field>
              <Field label="Spend (₹)" helper="Used for cost per lead"><Input type="number" min={0} value={newCampSpend} onChange={(e) => setNewCampSpend(e.target.value)} /></Field>
            </div>
            <Field label="Platform / Channel">
              <Select value={newCampSource} onChange={(e) => setNewCampSource(e.target.value)}>
                <option value="Meta Ads">Meta Ads (Instagram & Facebook)</option>
                <option value="Google Ads">Google Ads</option>
                <option value="Website Ads">Website Ads / Organic Web</option>
                <option value="Manual / Walk-in">Manual / Walk-in / Referral</option>
                <option value="Other">Other Channel</option>
              </Select>
            </Field>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted">Active Campaigns ({allCampaignNames.length})</span>
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1.5 divide-y divide-line/40 rounded-xl border border-line p-2 bg-card">
              {allCampaignNames.map((c) => {
                const count = s.leads.filter((l) => (l.campaign || "Campaign 1") === c).length;
                return (
                  <div key={c} className="flex items-center justify-between pt-1.5 first:pt-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-ink">{c}</span>
                      <span className="rounded-full bg-field px-1.5 py-0.5 text-[10px] font-bold text-muted tabular">
                        {count} {count === 1 ? "lead" : "leads"}
                      </span>
                    </div>
                    <button
                      onClick={() => setCampToDelete(c)}
                      className="rounded-lg p-1 text-muted hover:bg-bad/10 hover:text-bad transition-colors"
                      title={`Delete ${c}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-muted">
              Deleting a campaign will reassign any tagged leads to another campaign.
            </p>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(move)}
        onClose={() => setMove(null)}
        title={move ? `${move.lead.name} → ${STAGES.find((x) => x.id === move.target)?.label}` : ""}
        width={440}
        footer={<><Button variant="secondary" onClick={() => setMove(null)}>Cancel</Button><Button onClick={confirmMove} icon={<Check size={16} />}>Confirm</Button></>}
      >
        {move && (
          <div className="space-y-3.5">
            {["awareness", "interest", "waiting"].includes(move.target) && (
              <Field label="Next follow-up date" required helper="Every lead in New, Awareness, Quotation shared or Waiting needs one">
                <Input type="date" value={mvFollow} min={TODAY} onChange={(e) => setMvFollow(e.target.value)} />
              </Field>
            )}
            {move.target === "not_interest" && (
              <>
                <Field label="Reason" required>
                  <Select value={mvReason} onChange={(e) => setMvReason(e.target.value)}>
                    {REJECT_REASONS.map((r) => <option key={r}>{r}</option>)}
                  </Select>
                </Field>
                <Field label="Re-engage on (optional)"><Input type="date" value={mvReengage} min={TODAY} onChange={(e) => setMvReengage(e.target.value)} /></Field>
              </>
            )}
            {move.target === "booked" && (
              <>
                <Field label="Advance amount (₹)" required><Input type="number" min={0} value={mvAmt} onChange={(e) => setMvAmt(e.target.value)} /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Payment mode" required>
                    <Select value={mvMode} onChange={(e) => setMvMode(e.target.value)}>
                      {["UPI", "Cash", "Bank transfer", "Card", "Cheque"].map((m) => <option key={m}>{m}</option>)}
                    </Select>
                  </Field>
                  <Field label="Date" required><Input type="date" value={mvDate} onChange={(e) => setMvDate(e.target.value)} /></Field>
                </div>
                <Field label="Reference" required helper="UPI ref / receipt no."><Input value={mvRef} onChange={(e) => setMvRef(e.target.value)} /></Field>
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(callLead)}
        onClose={() => setCallLead(null)}
        title={`Log call · ${callLead?.name ?? ""}`}
        width={440}
        footer={<><Button variant="secondary" onClick={() => setCallLead(null)}>Cancel</Button><Button onClick={saveCall} icon={<Check size={16} />}>Save call</Button></>}
      >
        {callLead && (
          <div className="space-y-3.5">
            <Field label="Outcome" required>
              <Select value={callOutcome} onChange={(e) => setCallOutcome(e.target.value as CallLog["outcome"])}>
                <option value="answered">Answered</option>
                <option value="not_reachable">Not reachable</option>
                <option value="call_back">Call back</option>
              </Select>
            </Field>
            <Field label="Note"><Input value={callNote} onChange={(e) => setCallNote(e.target.value)} placeholder="What was discussed" /></Field>
            <Field label="Next follow-up date"><Input type="date" value={callFollow} min={TODAY} onChange={(e) => setCallFollow(e.target.value)} /></Field>
            {(callLead.callLog?.length ?? 0) > 0 && (
              <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-line p-2 text-xs">
                {[...(callLead.callLog ?? [])].reverse().map((c) => (
                  <div key={c.id} className="flex justify-between gap-2"><span>{dShort(c.at.slice(0, 10))} · {c.outcome.replace("_", " ")}{c.note ? ` — ${c.note}` : ""}</span><span className="text-muted">{c.by}</span></div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      <LeadModal
        open={leadModalOpen}
        onClose={() => {
          setLeadModalOpen(false);
          setEditLead(null);
        }}
        lead={editLead ?? undefined}
        defaultCampaign={selectedCampaign !== "all" ? selectedCampaign : "Campaign 1"}
        defaultStatus={
          selectedStage === "awareness"
            ? "Contacted"
            : selectedStage === "interested" || selectedStage === "interest"
              ? "Quoted"
              : selectedStage === "waiting"
                ? "In Discussion"
                : selectedStage === "not_interest"
                  ? "Lost"
                  : selectedStage === "booked"
                    ? "Booking Confirmed"
                    : selectedStage === "complete"
                      ? "Completed"
                      : "New"
        }
        defaultSource={
          sourceParam === "website"
            ? "Website"
            : sourceParam === "referral"
              ? "Referral"
              : sourceParam === "manual"
                ? "Walk-in"
                : sourceParam === "google"
                  ? "Google Ads"
                  : sourceParam === "meta"
                    ? "Instagram"
                    : undefined
        }
        hideCampaign={!showCampaigns}
      />

      <Confirm
        open={Boolean(delLead)}
        onClose={() => setDelLead(null)}
        onConfirm={() => {
          if (delLead) {
            s.deleteLead(delLead.id);
            toast(`Lead ${delLead.name} deleted`);
            setDelLead(null);
          }
        }}
        title={`Delete lead ${delLead?.name}?`}
        text="This enquiry will be removed completely from your database."
        danger
        confirmLabel="Delete"
      />

      <Confirm
        open={Boolean(campToDelete)}
        onClose={() => setCampToDelete(null)}
        onConfirm={() => {
          if (campToDelete) {
            handleDeleteCampaign(campToDelete);
          }
        }}
        title={`Delete campaign "${campToDelete}"?`}
        text={`Are you sure you want to delete this campaign? Leads currently tagged with "${campToDelete}" will be reassigned automatically.`}
        danger
        confirmLabel="Delete Campaign"
      />
    </div>
  );
}

export default function LeadListPage() {
  return (
    <React.Suspense fallback={null}>
      <LeadListContent />
    </React.Suspense>
  );
}

"use client";
// Lead & Sales → All Leads: Campaign tabs, Add Campaign, Manual Add, and 7-stage pipeline
// (Leads, Awareness, Interest, Waiting, Not Interest, Booked, Complete) with full quotation, advance & booking details!
import * as React from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { PhoneCall } from "lucide-react";
import {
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

/** Where a client can go from each stage. Interest → exactly one of Waiting / Not Interest / Booked. */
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

  // Campaign state
  const [selectedCampaign, setSelectedCampaign] = React.useState<string>("all");
  const [customCampaigns, setCustomCampaigns] = React.useState<string[]>([]);
  const [deletedCampaigns, setDeletedCampaigns] = React.useState<string[]>([]);
  const [campToDelete, setCampToDelete] = React.useState<string | null>(null);
  const [campModal, setCampModal] = React.useState(false);
  // sidebar "Campaigns" link (/lead-list?campaigns=1) opens the campaign manager
  React.useEffect(() => { if (searchParams.get("campaigns") === "1") setCampModal(true); }, [searchParams]);
  const [newCampName, setNewCampName] = React.useState("");
  const [newCampSource, setNewCampSource] = React.useState("Meta Ads");
  const [newCampDate, setNewCampDate] = React.useState(TODAY);
  const [campDates, setCampDates] = React.useState<Record<string, string>>({});
  const [allDates, setAllDates] = React.useState(false);
  const [dateSort, setDateSort] = React.useState<"old" | "new">("old");

  // Stage state (default to "leads" so Pipeline Stages: Leads is always selected by default, or restore from URL when returning from Create Quotation)
  const stageParam = searchParams.get("stage");
  const campaignParam = searchParams.get("campaign");
  const awarenessTabParam = searchParams.get("awarenessTab") as "clients" | "quotation" | null;
  const interestedTabParam = searchParams.get("interestedTab") as "waiting" | "not_interested" | "all" | null;

  const [selectedStage, setSelectedStage] = React.useState<string>(stageParam || "leads");
  const [interestedTab, setInterestedTab] = React.useState<"waiting" | "not_interested" | "all">(interestedTabParam || "all");
  const [awarenessTab, setAwarenessTab] = React.useState<"clients" | "quotation">(awarenessTabParam || "clients");
  const [leadsStatusFilter, setLeadsStatusFilter] = React.useState<"all" | "new" | "awareness" | "interested" | "booked">("all");

  // Referral clean view states (matching uploaded screenshot without the 4 KPI cards)
  const [periodMode, setPeriodMode] = React.useState<"fy" | "cy" | "custom">("fy");
  const [fyStartYear, setFyStartYear] = React.useState<number>(2026);
  const [refStatusFilter, setRefStatusFilter] = React.useState<string>("all");

  // Whenever source channel changes (All Leads, Google Ads, Website Ads, Manual), default Pipeline Stage to "leads" unless a specific stage is requested in URL
  React.useEffect(() => {
    setSelectedStage(stageParam || "leads");
    setSelectedCampaign(campaignParam || "all");
    if (awarenessTabParam) setAwarenessTab(awarenessTabParam);
    if (interestedTabParam) setInterestedTab(interestedTabParam);
    setRefStatusFilter("all");
  }, [sourceParam, stageParam, campaignParam, awarenessTabParam, interestedTabParam]);

  // Build returnTo URL so Create Quotation returns to the exact same page/stage/tab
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

  // Lead modal & edit/delete state
  const [leadModalOpen, setLeadModalOpen] = React.useState(false);
  const [editLead, setEditLead] = React.useState<Lead | null>(null);
  const [delLead, setDelLead] = React.useState<Lead | null>(null);

  // Quotation modal state
  const [quoteLead, setQuoteLead] = React.useState<Lead | null>(null);
  const [qAmount, setQAmount] = React.useState("");
  const [qValid, setQValid] = React.useState(addDays(TODAY, 7));
  const [qFile, setQFile] = React.useState<{ name: string; url: string } | null>(null);

  // Advance modal state
  const [advLead, setAdvLead] = React.useState<Lead | null>(null);
  const [advAmt, setAdvAmt] = React.useState("");
  const [advStatus, setAdvStatus] = React.useState<"pending" | "paid">("pending");
  const [advTrigger, setAdvTrigger] = React.useState<"booking" | "before_event" | "after_event" | "delivery">("booking");
  const [advDays, setAdvDays] = React.useState("0");

  // Stage-move modal (follow-up date / rejection reason / booking advance) and call log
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

  // Calendar popover
  const [calOpen, setCalOpen] = React.useState(false);
  const calRef = React.useRef<HTMLDivElement>(null);

  // Load custom and deleted campaigns from localStorage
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
      // ignore
    }
  }, []);

  // Sync click-outside for calendar
  React.useEffect(() => {
    if (!calOpen) return;
    const h = (e: MouseEvent) => {
      if (calRef.current && !calRef.current.contains(e.target as Node)) setCalOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [calOpen]);

  // Combine campaign names and filter out deleted ones (leads with existing campaign are always preserved)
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

  /** Day a campaign started: the date entered when it was created, else the day its first lead came in. */
  const campStart = (name: string): string => {
    if (campDates[name]) return campDates[name];
    const days = s.leads.filter((l) => (l.campaign || "Campaign 1") === name).map(cameOn).filter(Boolean).sort();
    return days[0] ?? "";
  };

  // Handle add campaign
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
      // ignore
    }
    // If it was in deleted list before, remove from deleted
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

  // Handle delete campaign
  const handleDeleteCampaign = (campName: string) => {
    const remaining = allCampaignNames.filter((c) => c !== campName);
    const fallbackCamp = remaining[0] || "Campaign 1";
    // Reassign leads in this campaign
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

  // Filter leads by source
  const filterBySource = (l: Lead) => {
    if (!sourceParam || sourceParam === "all") return true;
    const src = (l.source || "").toLowerCase();
    if (sourceParam === "meta") return /meta|insta|fb|facebook/i.test(src);
    if (sourceParam === "google") return /google|sheet/i.test(src);
    if (sourceParam === "website") return /web|inquiry|site/i.test(src);
    if (sourceParam === "manual") return !/meta|insta|fb|facebook|google|sheet|web|inquiry|site/i.test(src);
    return true;
  };

  // Hide Campaign pills and Campaign Name column for Website Ads, Manual, and Referral
  const showCampaigns = !["website", "manual", "referral"].includes(sourceParam);
  const allLeads = s.leads;
  const filteredSourceLeads = allLeads.filter(filterBySource);

  // Month prefix and counts for calendar
  const monthPrefix = `${y}-${pad(m + 1)}`;
  const perDay = React.useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of filteredSourceLeads) {
      const k = cameOn(l);
      if (k) c[k] = (c[k] ?? 0) + 1;
    }
    return c;
  }, [filteredSourceLeads]);
  const monthCount = filteredSourceLeads.filter((l) => cameOn(l).startsWith(monthPrefix)).length;

  // Filter by date
  const dateFilteredLeads = filteredSourceLeads.filter((l) =>
    range.kind === "all" ? true : range.kind === "month" ? cameOn(l).startsWith(monthPrefix) : cameOn(l) === range.date
  );

  // Leads filtered by active campaign
  const campaignFilteredLeads = dateFilteredLeads.filter((l) => {
    if (!showCampaigns || selectedCampaign === "all") return true;
    const camp = l.campaign || "Campaign 1";
    return camp === selectedCampaign;
  });

  // Calculate stage counts for the currently selected campaign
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

  // Final list filtered by selected stage & search query
  const list = campaignFilteredLeads
    .filter((l) => {
      if (selectedStage === "all") return true;
      const st = resolveLeadStage(l, s.projects);
      if (selectedStage === "leads") {
        if (leadsStatusFilter === "new") return st === "leads";
        if (leadsStatusFilter === "awareness") return st === "awareness";
        if (leadsStatusFilter === "interested") return ["interest", "waiting", "not_interest"].includes(st);
        if (leadsStatusFilter === "booked") return st === "booked" || st === "complete";
        return true; // "all": retains all leads in register non-destructively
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
    .sort((a, b) => (dateSort === "old" ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt)));

  // Calendar dates setup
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

  // Page header descriptions
  const pageInfo: { title: string; subtitle: string } = {
    meta: { title: "Meta Ads Leads", subtitle: "Enquiries from Instagram and Facebook ad campaigns" },
    google: { title: "Google Ads Leads", subtitle: "Enquiries from Google Ads and connected Google Sheets" },
    website: { title: "Website Leads", subtitle: "Enquiries from your studio website and forms" },
    manual: { title: "Manual Leads", subtitle: "Walk-ins, direct phone calls and WhatsApp enquiries" },
    referral: { title: "Referral Leads", subtitle: "Enquiries referred by past clients, team members and partners" },
    all: { title: "All Leads", subtitle: "Manage campaigns, pipeline stages, quotations, advances and bookings" },
  }[sourceParam] ?? { title: "All Leads", subtitle: "Manage campaigns, pipeline stages, quotations, advances and bookings" };

  // Open Quotation Modal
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

  // Open Advance Modal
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

  // Quick stage changer function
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

  /** Moving a stage asks for what the SOP requires: follow-up date, rejection reason, or booking advance. */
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

  // Reassign campaign function
  const setCampaign = (lead: Lead, campaignName: string) => {
    s.patch("leads", lead.id, { campaign: campaignName });
    toast(`${lead.name} moved to ${campaignName}`);
  };

  // Inline update for NEXT FOLLOW-UP directly from the table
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
      {/* 1. Flush Omni Top Bar + Page Title & Toolbar */}
      <CloudboardLeadsHeader
        title={pageInfo.title}
        subtitle={pageInfo.subtitle}
        breadcrumbLabel={pageInfo.title}
        breadcrumbCount={list.length}
        icon={<OmniPrismMark size={19} />}
        actions={
          <>
            <Link href="/lead-list/sources" className={CLOUDBOARD_BTN_SECONDARY}>
              <Sheet size={14} className="text-[#8D1FE4]" />
              <span>Fetch from Sheet</span>
            </Link>
            {showCampaigns && (
              <button
                type="button"
                onClick={() => setCampModal(true)}
                className={CLOUDBOARD_BTN_SECONDARY}
              >
                <FolderPlus size={14} className="text-[#8D1FE4]" />
                <span>Add Campaign</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDateSort(dateSort === "old" ? "new" : "old")}
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              <ArrowUpDown size={14} className="text-[#8D1FE4]" />
              <span>Date: {dateSort === "old" ? "Oldest first" : "Newest first"}</span>
            </button>
            <button
              type="button"
              onClick={() => setAllDates(true)}
              className="omni-btn-dark inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-5 text-xs font-semibold"
            >
              <CalendarDays size={14} />
              <span>All Dates{range.kind !== "all" ? ` · ${label}` : ""}</span>
            </button>
          </>
        }
      />

      {/* Main Padded Omni Canvas */}
      <div className="space-y-5 px-5 pt-5 sm:px-8">
        <LeadsSalesNav />

        {/* 2. Omni Frosted Campaigns, Stage Pills & Search Panel */}
        <div className="omni-card space-y-4 rounded-[24px] p-5">
          {/* Level 1: Campaign Pills + Total Enquiries + Add Lead */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--omni-line)] pb-3.5">
            {showCampaigns ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                  Campaign:
                </span>

                {/* All Campaigns */}
                <button
                  type="button"
                  onClick={() => setSelectedCampaign("all")}
                  className={cn(
                    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-all",
                    selectedCampaign === "all"
                      ? "omni-btn-dark"
                      : "omni-pill text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
                  )}
                >
                  <span>All Campaigns</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold tabular",
                      selectedCampaign === "all"
                        ? "bg-white/20 text-white"
                        : "bg-black/5 text-[var(--omni-ink)]"
                    )}
                  >
                    {dateFilteredLeads.length}
                  </span>
                </button>

                {/* Dynamic Campaign Pills */}
                {allCampaignNames.map((camp) => {
                  const count = dateFilteredLeads.filter(
                    (l) => (l.campaign || "Campaign 1") === camp
                  ).length;
                  const active = selectedCampaign === camp;
                  return (
                    <div key={camp} className="inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => setSelectedCampaign(camp)}
                        className={cn(
                          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 pr-2.5 text-[12.5px] font-semibold transition-all",
                          active
                            ? "omni-btn-dark"
                            : "omni-pill text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
                        )}
                      >
                        <span className="whitespace-nowrap">{camp}</span>
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 font-mono text-[10.5px] font-bold tabular",
                            active
                              ? "bg-white/20 text-white"
                              : "bg-black/5 text-[var(--omni-ink)]"
                          )}
                        >
                          {count}
                        </span>
                        <span
                          role="button"
                          tabIndex={0}
                          title={`Delete ${camp}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setCampToDelete(camp);
                          }}
                          className={cn(
                            "ml-0.5 -mr-0.5 rounded-full p-0.5 transition-colors hover:scale-110",
                            active
                              ? "text-white/70 hover:text-white"
                              : "text-[var(--omni-muted)] hover:text-rose-600"
                          )}
                        >
                          <Trash2 size={11} />
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-[12.5px] font-medium text-[var(--omni-muted)]">
                Showing{" "}
                <b className="font-mono font-semibold text-[var(--omni-ink)] tabular">
                  {filteredSourceLeads.length}
                </b>{" "}
                enquiries in this channel
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="omni-pill whitespace-nowrap rounded-full px-4 py-2 text-[12px] font-semibold text-[var(--omni-ink)]">
                Total Enquiries:{" "}
                <b className="font-mono font-bold text-[#7C3AED] tabular">
                  {filteredSourceLeads.length}
                </b>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditLead(null);
                  setLeadModalOpen(true);
                }}
                className={CLOUDBOARD_BTN_PRIMARY}
              >
                <UserPlus size={14} />
                <span>+ Add Lead</span>
              </button>
            </div>
          </div>

          {/* Level 2: Pipeline Stages Flow */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                Pipeline Stages:
              </span>
              {selectedStage !== "all" ? (
                <button
                  type="button"
                  onClick={() => setSelectedStage("all")}
                  className="text-[12px] font-semibold text-[#8D1FE4] hover:underline"
                >
                  Clear stage filter (Show All Leads · {campaignFilteredLeads.length})
                </button>
              ) : (
                <span className="text-[11.5px] font-medium text-[var(--omni-muted)]">
                  Showing all leads — click any stage pill to filter
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <CloudboardPillTabs
                value={activeMainStage}
                onChange={(v) => {
                  if (activeMainStage === v) {
                    setSelectedStage("all");
                    return;
                  }
                  if (v === "interested") {
                    if (interestedTab === "waiting") setSelectedStage("waiting");
                    else if (interestedTab === "not_interested")
                      setSelectedStage("not_interest");
                    else setSelectedStage("interested");
                  } else if (v === "awareness") {
                    setSelectedStage("awareness");
                  } else {
                    setSelectedStage(v);
                  }
                }}
                tabs={[
                  {
                    value: "leads",
                    label: "Leads",
                    icon: <Users size={14} />,
                    count: stageCounts["leads"] ?? 0,
                  },
                  {
                    value: "awareness",
                    label: "Awareness",
                    icon: <Megaphone size={14} />,
                    count: stageCounts["awareness"] ?? 0,
                  },
                  {
                    value: "interested",
                    label: "Interested",
                    icon: <Heart size={14} />,
                    count: allInterestedCount,
                  },
                  {
                    value: "booked",
                    label: "Booked",
                    icon: <CalendarCheck size={14} />,
                    count:
                      (stageCounts["booked"] ?? 0) +
                      (stageCounts["complete"] ?? 0),
                  },
                ]}
              />
            </div>

            {/* Sub-tabs when Interested is active */}
            {activeMainStage === "interested" && (
              <div className="pt-0.5">
                <CloudboardPillTabs
                  value={interestedTab}
                  onChange={(v) => {
                    setInterestedTab(v as "all" | "waiting" | "not_interested");
                    if (v === "waiting") setSelectedStage("waiting");
                    else if (v === "not_interested")
                      setSelectedStage("not_interest");
                    else setSelectedStage("interested");
                  }}
                  tabs={[
                    {
                      value: "all",
                      label: "All Interested",
                      icon: <Users size={14} />,
                      count: allInterestedCount,
                    },
                    {
                      value: "waiting",
                      label: "Waiting",
                      icon: <Clock size={14} />,
                      count: waitingCount,
                    },
                    {
                      value: "not_interested",
                      label: "Not interested",
                      icon: <XCircle size={14} />,
                      count: notInterestedCount,
                    },
                  ]}
                />
              </div>
            )}

            {/* Sub-tabs when Awareness is active */}
            {activeMainStage === "awareness" && (
              <div className="pt-0.5">
                <CloudboardPillTabs
                  value={awarenessTab}
                  onChange={(v) => setAwarenessTab(v as "clients" | "quotation")}
                  tabs={[
                    {
                      value: "clients",
                      label: "Clients",
                      icon: <Users size={14} />,
                      count: stageCounts["awareness"] ?? 0,
                    },
                    {
                      value: "quotation",
                      label: "Quotation",
                      icon: <FileText size={14} />,
                      count: quoteAwarenessCount,
                    },
                  ]}
                />
              </div>
            )}
          </div>

          {/* Dynamic Workflow Hint Bar in Omni Frosted Glass */}
          {selectedStage === "leads" && (
            <div className="omni-well flex items-start gap-2.5 rounded-2xl px-4 py-3 text-xs text-[var(--omni-ink)]">
              <Users size={15} className="mt-0.5 shrink-0 text-[#8D1FE4]" />
              <div>
                <b>New enquiries:</b> Call the client from your phone, then update status.{" "}
                <b>Contacted</b> moves them to <b>Awareness</b>; <b>Not attended</b> keeps them here for follow-up.
              </div>
            </div>
          )}
          {selectedStage === "awareness" && awarenessTab === "clients" && (
            <div className="omni-well flex items-start gap-2.5 rounded-2xl px-4 py-3 text-xs text-[var(--omni-ink)]">
              <Megaphone size={15} className="mt-0.5 shrink-0 text-[#8D1FE4]" />
              <div>
                <b>Awareness:</b> Clients you have talked to. Click <b>Create Quotation</b> to build or upload quote PDF, enter amount ₹, and set validity.
              </div>
            </div>
          )}
          {selectedStage === "awareness" && awarenessTab === "quotation" && (
            <div className="omni-well flex items-start gap-2.5 rounded-2xl px-4 py-3 text-xs text-[var(--omni-ink)]">
              <FileText size={15} className="mt-0.5 shrink-0 text-[#8D1FE4]" />
              <div>
                <b>Quotation requests:</b> Upload quotation PDF and mark it <b>Sent</b> — the client then moves to <b>Interested</b> automatically.
              </div>
            </div>
          )}
          {(selectedStage === "interested" ||
            selectedStage === "waiting" ||
            selectedStage === "interest") && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-xs text-amber-950 backdrop-blur-md">
                <Clock size={15} className="mt-0.5 shrink-0 text-amber-600" />
                <div>
                  <b>Waiting for client decision:</b> Quotation sent to client. Set advance amount, monitor expiry dates, and mark <b>Booking Confirmed</b> when confirmed.
                </div>
              </div>
            )}
          {selectedStage === "not_interest" && (
            <div className="omni-well flex items-start gap-2.5 rounded-2xl px-4 py-3 text-xs text-[var(--omni-muted)]">
              <XCircle size={15} className="mt-0.5 shrink-0 text-rose-500" />
              <div>
                <b>Not interested / Rejected:</b> Enquiries where client said no or pricing didn&apos;t match. You can restore or move them back to earlier stages anytime.
              </div>
            </div>
          )}
          {(selectedStage === "booked" || selectedStage === "complete") && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-[#E3F7ED]/70 px-4 py-3 text-xs text-[#0F766E] backdrop-blur-md">
              <CalendarCheck size={15} className="mt-0.5 shrink-0 text-[#0F766E]" />
              <div>
                <b>Booked projects:</b> Confirmed bookings with advances. Manage crew, timeline and delivery in <b>Projects</b>.
              </div>
            </div>
          )}

          {/* Date Filter & Search Row */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {/* Calendar Picker */}
            <div className="relative" ref={calRef}>
              <button
                type="button"
                onClick={() => setCalOpen((o) => !o)}
                aria-expanded={calOpen}
                className={cn(
                  "inline-flex h-[42px] items-center gap-2 rounded-full px-4 text-[13px] font-semibold transition-all",
                  range.kind === "all"
                    ? "omni-pill text-[var(--omni-ink)] hover:border-[#8D1FE4]/40"
                    : "omni-btn-dark"
                )}
              >
                <CalendarDays size={16} className={range.kind === "all" ? "text-[#8D1FE4]" : "text-white"} />
                <span>{label}</span>
              </button>

              {calOpen && (
                <div className="omni-card absolute left-0 top-full z-40 mt-2 w-[312px] rounded-[24px] p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <CalendarDays size={16} className="text-[#8D1FE4]" />
                    <span className="text-[12px] font-semibold uppercase tracking-wider text-[var(--omni-muted)]">
                      Filter by date
                    </span>
                  </div>
                  <div className="mb-3 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => shift(-1)}
                      aria-label="Previous month"
                      className="rounded-full p-2 text-[var(--omni-muted)] hover:bg-white/80 hover:text-[var(--omni-ink)]"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <Select
                      value={String(m)}
                      onChange={(e) => setM(Number(e.target.value))}
                      aria-label="Month"
                    >
                      {MONTHS.map((n, i) => (
                        <option key={n} value={i}>
                          {n}
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={String(y)}
                      onChange={(e) => setY(Number(e.target.value))}
                      aria-label="Year"
                    >
                      {years.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </Select>
                    <button
                      type="button"
                      onClick={() => shift(1)}
                      aria-label="Next month"
                      className="rounded-full p-2 text-[var(--omni-muted)] hover:bg-white/80 hover:text-[var(--omni-ink)]"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {DAYS.map((d) => (
                      <div
                        key={d}
                        className="py-1 text-[11px] font-semibold text-[var(--omni-muted)]"
                      >
                        {d}
                      </div>
                    ))}
                    {cells.map((d, i) => {
                      if (!d) return <div key={`e${i}`} />;
                      const k = keyOf(y, m, d);
                      const n = perDay[k] ?? 0;
                      const on = range.kind === "day" && range.date === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() =>
                            setRange(on ? { kind: "all" } : { kind: "day", date: k })
                          }
                          aria-pressed={on}
                          className={cn(
                            "relative flex h-10 flex-col items-center justify-center rounded-xl text-[13px] transition-colors",
                            on
                              ? "bg-[#111318] font-semibold text-white"
                              : n
                                ? "bg-[#EFE7FA] font-semibold text-[#7C3AED] hover:bg-[#EFE7FA]/80"
                                : "text-[var(--omni-ink)] hover:bg-white/70",
                            k === todayKey && !on && "ring-1 ring-[#8D1FE4]/60"
                          )}
                        >
                          {d}
                          {n > 0 && (
                            <span
                              className={cn(
                                "text-[9.5px] font-bold leading-none",
                                on ? "text-white/90" : "text-[#8D1FE4]"
                              )}
                            >
                              {n}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setRange({ kind: "month" })}
                      className={cn(
                        "rounded-full px-3.5 py-1.5 text-[12px] font-semibold",
                        range.kind === "month"
                          ? "omni-btn-dark"
                          : "omni-pill text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
                      )}
                    >
                      Whole {MONTHS[m].slice(0, 3)} {y} · {monthCount}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRange({ kind: "all" })}
                      className={cn(
                        "rounded-full px-3.5 py-1.5 text-[12px] font-semibold",
                        range.kind === "all"
                          ? "omni-btn-dark"
                          : "omni-pill text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
                      )}
                    >
                      All · {filteredSourceLeads.length}
                    </button>
                  </div>
                  <p className="mt-3 text-[11.5px] text-[var(--omni-muted)]">
                    Number on a date = leads received that day.
                  </p>
                </div>
              )}
            </div>

            {/* Search Box */}
            <div className="relative min-w-[220px] flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--omni-muted)]"
              />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by client name, phone, occasion, campaign..."
                className="h-[42px] w-full rounded-full border pl-10 pr-4 text-[13px] font-medium outline-none transition"
              />
            </div>

            <div className="whitespace-nowrap text-[13px] font-medium text-[var(--omni-muted)]">
              Showing <b className="font-mono font-semibold text-[var(--omni-ink)]">{list.length}</b>{" "}
              {list.length === 1 ? "lead" : "leads"}
            </div>
          </div>
        </div>

        {/* 4. Omni Frosted Glass Leads Table */}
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
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--omni-line)] bg-white/45 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                    <th className="whitespace-nowrap px-5 py-3.5">NAME ⇅</th>
                    {showCampaigns && (
                      <th className="whitespace-nowrap px-4 py-3.5">CAMPAIGN</th>
                    )}
                    <th className="whitespace-nowrap px-4 py-3.5">EVENT</th>
                    <th className="whitespace-nowrap px-4 py-3.5">DATES ⇅</th>
                    <th className="whitespace-nowrap px-4 py-3.5">
                      NEXT FOLLOW-UP
                    </th>

                    {selectedStage === "awareness" ? (
                      <th className="whitespace-nowrap px-4 py-3.5">QUOTATION</th>
                    ) : selectedStage === "interest" ||
                      selectedStage === "waiting" ||
                      selectedStage === "interested" ? (
                      <>
                        <th className="whitespace-nowrap px-4 py-3.5">QUOTATION</th>
                        <th className="whitespace-nowrap px-4 py-3.5 text-right">
                          ADVANCE
                        </th>
                      </>
                    ) : selectedStage === "not_interest" ? (
                      <th className="whitespace-nowrap px-4 py-3.5">LOST REASON</th>
                    ) : selectedStage === "booked" ||
                      selectedStage === "complete" ? (
                      <>
                        <th className="whitespace-nowrap px-4 py-3.5">
                          LINKED PROJECT
                        </th>
                        <th className="whitespace-nowrap px-4 py-3.5 text-right">
                          ADVANCE RECEIVED
                        </th>
                      </>
                    ) : (
                      <>
                        <th className="whitespace-nowrap px-4 py-3.5">QUOTATION</th>
                        <th className="whitespace-nowrap px-4 py-3.5">SOURCE</th>
                      </>
                    )}

                    <th className="whitespace-nowrap px-4 py-3.5">STATUS ⇅</th>
                    <th className="whitespace-nowrap px-5 py-3.5 text-right">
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

                    return (
                      <tr
                        key={l.id}
                        className={cn(
                          "group transition-colors hover:bg-white/60",
                          currentStageKey === "booked" && "bg-[#E3F7ED]/25",
                          currentStageKey === "complete" && "bg-[#EFE7FA]/25"
                        )}
                      >
                        {/* NAME (Omni Pastel Avatar Tile + Client Name + Priority Dot + Phone) */}
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <CloudboardClientTile name={l.name} index={rowIdx} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <Link
                                  href={`/lead-list/${l.id}`}
                                  className="truncate text-[13.5px] font-semibold text-[var(--omni-ink)] transition group-hover:text-[#8D1FE4] hover:underline"
                                >
                                  {l.name}
                                </Link>
                                <span
                                  className={cn(
                                    "h-2 w-2 shrink-0 rounded-full",
                                    prio === "hot"
                                      ? "bg-rose-500"
                                      : prio === "warm"
                                        ? "bg-amber-500"
                                        : "bg-sky-500"
                                  )}
                                  title={`Priority: ${prio}`}
                                />
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-[var(--omni-muted)] tabular">
                                <Phone size={11} />
                                {l.phone ? (
                                  <a
                                    href={`tel:${l.phone}`}
                                    className="hover:text-[var(--omni-ink)] hover:underline"
                                  >
                                    {l.phone.replace(/^\+91\s?/, "")}
                                  </a>
                                ) : (
                                  "—"
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* CAMPAIGN */}
                        {showCampaigns && (
                          <td className="whitespace-nowrap px-4 py-3.5">
                            <Menu
                              align="left"
                              width={240}
                              trigger={(openMenu) => (
                                <button
                                  type="button"
                                  onClick={openMenu}
                                  className="omni-pill inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/40"
                                >
                                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#8D1FE4]" />
                                  <span className="whitespace-nowrap">{campName}</span>
                                  <span className="shrink-0 text-[10px] text-[var(--omni-muted)]">
                                    ▾
                                  </span>
                                </button>
                              )}
                            >
                              {(close) => (
                                <>
                                  <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                                    Assign Campaign
                                  </div>
                                  {allCampaignNames.map((c) => (
                                    <MenuItem
                                      key={c}
                                      checked={campName === c}
                                      onClick={() => {
                                        close();
                                        setCampaign(l, c);
                                      }}
                                    >
                                      {c}
                                    </MenuItem>
                                  ))}
                                </>
                              )}
                            </Menu>
                          </td>
                        )}

                        {/* EVENT */}
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <div className="text-[13px] font-semibold text-[var(--omni-ink)]">
                            {evName}
                          </div>
                          <div className="text-[11.5px] text-[var(--omni-muted)]">
                            {l.occasion || "Wedding"}
                          </div>
                        </td>

                        {/* DATES */}
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <div className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-xs font-medium text-[var(--omni-muted)]">
                            <CalendarDays
                              size={13}
                              className="shrink-0 text-[var(--omni-muted)]"
                            />
                            <span>{evDate ? fmtDMY(evDate) : "—"}</span>
                          </div>
                        </td>

                        {/* NEXT FOLLOW-UP */}
                        <td className="px-4 py-3.5">
                          <div className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-[var(--omni-ink)] transition focus-within:border-[#8D1FE4]/40">
                            <Bell
                              size={13}
                              className={cn(
                                "shrink-0",
                                nextFu ? "text-[#8D1FE4]" : "text-[var(--omni-muted)]"
                              )}
                            />
                            <input
                              type="date"
                              value={nextFu ? nextFu.slice(0, 10) : ""}
                              onChange={(e) =>
                                updateLeadNextFollowUp(l, e.target.value)
                              }
                              className="h-6 cursor-pointer !border-0 !bg-transparent !shadow-none text-xs font-semibold text-[var(--omni-ink)] outline-none"
                              title="Click to set or update Next Follow-up date"
                            />
                          </div>
                        </td>

                        {/* Stage-specific columns OR QUOTATION + SOURCE */}
                        {selectedStage === "awareness" ? (
                          <td className="whitespace-nowrap px-4 py-3.5">
                            {quoteIdLabel ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFE7FA] px-3 py-1 font-mono text-xs font-semibold text-[#7C3AED]">
                                <FileText size={12} />
                                {quoteIdLabel}
                              </span>
                            ) : qInfo?.fileUrl ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#EFE7FA] px-3 py-1 text-xs font-semibold text-[#7C3AED]">
                                <FileText size={13} />
                                {qInfo.fileName ?? "Quotation"}
                              </span>
                            ) : (
                              <Link
                                href={`/projects/new?leadId=${l.id}&step=requirements&returnTo=${encodeURIComponent(
                                  returnToUrl
                                )}`}
                                className="omni-pill inline-flex h-8 items-center gap-1 rounded-full px-3.5 text-xs font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/40"
                              >
                                <Plus size={12} />
                                <span>Create Quotation</span>
                              </Link>
                            )}
                          </td>
                        ) : selectedStage === "interest" ||
                          selectedStage === "waiting" ||
                          selectedStage === "interested" ? (
                          <>
                            <td className="whitespace-nowrap px-4 py-3.5">
                              {quoteIdLabel ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFE7FA] px-3 py-1 font-mono text-xs font-semibold text-[#7C3AED]">
                                  <FileText size={12} />
                                  {quoteIdLabel}
                                </span>
                              ) : (
                                <Link
                                  href={`/projects/new?leadId=${l.id}&step=requirements&returnTo=${encodeURIComponent(
                                    returnToUrl
                                  )}`}
                                  className="omni-pill inline-flex h-8 items-center gap-1 rounded-full px-3.5 text-xs font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/40"
                                >
                                  <Plus size={12} />
                                  <span>Create Quotation</span>
                                </Link>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 text-right">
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
                                  <div className="inline-flex flex-col items-end gap-1">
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
                          </>
                        ) : selectedStage === "not_interest" ? (
                          <td className="px-4 py-3.5">
                            <span className="text-xs text-[var(--omni-muted)]">
                              {l.lostReason || l.notes || "Client not interested"}
                            </span>
                          </td>
                        ) : selectedStage === "booked" ||
                          selectedStage === "complete" ? (
                          <>
                            <td className="whitespace-nowrap px-4 py-3.5">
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
                            <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono">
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
                        ) : (
                          <>
                            <td className="whitespace-nowrap px-4 py-3.5">
                              {quoteIdLabel ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFE7FA] px-3 py-1 font-mono text-xs font-semibold text-[#7C3AED]">
                                  <FileText size={12} />
                                  {quoteIdLabel}
                                </span>
                              ) : (
                                <Link
                                  href={`/projects/new?leadId=${l.id}&step=requirements&returnTo=${encodeURIComponent(
                                    returnToUrl
                                  )}`}
                                  className="omni-pill inline-flex h-8 items-center gap-1 rounded-full px-3.5 text-xs font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/40"
                                >
                                  <Plus size={12} />
                                  <span>Create Quotation</span>
                                </Link>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5">
                              <span className="omni-pill inline-flex rounded-full px-3 py-1 text-[11.5px] font-semibold text-[var(--omni-muted)]">
                                {l.referredBy || l.source || "Manual"}
                              </span>
                            </td>
                          </>
                        )}

                        {/* STATUS DROPDOWN */}
                        <td className="px-4 py-3.5">
                          <select
                            value={curDetailStatus}
                            onChange={(e) => {
                              const nextSt = e.target.value as LeadDetailStatus;
                              const mapped = mapDetailStatusToPipeline(
                                nextSt,
                                l.funnel
                              );
                              s.patch("leads", l.id, {
                                detailStatus: nextSt,
                                status: mapped.status,
                                funnel: mapped.funnel,
                              });
                              if (linkedQuote) {
                                if (
                                  nextSt === "Booking Confirmed" ||
                                  nextSt === "Completed"
                                ) {
                                  s.bookProposal(linkedQuote.id);
                                } else if (linkedQuote.status === "booked") {
                                  s.patch("proposals", linkedQuote.id, {
                                    status: "sent",
                                  });
                                }
                              }
                              toast(`${l.name} status updated to ${nextSt}`);
                            }}
                            className="h-9 w-40 rounded-full border px-3 text-xs font-semibold outline-none transition"
                          >
                            {LEAD_DETAIL_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* 3-DOTS ACTIONS MENU */}
                        <td className="px-5 py-3.5 text-right">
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
                                  icon={<Eye size={14} />}
                                  onClick={() => {
                                    close();
                                    router.push(`/lead-list/${l.id}`);
                                  }}
                                >
                                  View Lead
                                </MenuItem>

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

                                <div className="my-1 border-t border-line" />

                                <MenuItem
                                  icon={
                                    <Trash2 size={14} className="text-rose-600" />
                                  }
                                  onClick={() => {
                                    close();
                                    setDelLead(l);
                                  }}
                                >
                                  Delete Lead
                                </MenuItem>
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

      {/* Quotation Modal */}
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

      {/* Advance Modal */}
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

      {/* All Dates: big calendar — campaigns started + leads received on every day */}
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

      {/* Add & Manage Campaigns Modal */}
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

          {/* Manage Existing Campaigns */}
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

      {/* Stage move: SOP rules */}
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

      {/* Call log */}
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

      {/* Lead Modal (New or Edit) */}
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

      {/* Delete Lead Confirmation Modal */}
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

      {/* Delete Campaign Confirmation Modal */}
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

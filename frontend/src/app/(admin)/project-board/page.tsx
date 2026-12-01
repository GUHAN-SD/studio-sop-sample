"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  Users,
  HardDriveUpload,
  Film,
  CheckCircle2,
  Search,
  CalendarDays,
  MapPin,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  GripVertical,
  Package,
  Wallet,
  Plus,
  Camera,
  Video,
  Clock,
  SlidersHorizontal,
  ChevronDown,
} from "lucide-react";
import { useStore, nextEvent, projectMoney } from "@/lib/store";
import { useAutoSync } from "@/lib/use-auto-sync";
import { getToken } from "@/lib/api";
import { TODAY, cn, dShort, rupee } from "@/lib/format";
import type { Project, ProjectBoardStage } from "@/lib/types";
import { toast } from "@/components/ui";
import { CloudboardProjectHeader } from "@/components/layout/project-management-nav";

interface BoardColumn {
  id: ProjectBoardStage;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  dotColor: string;
  ringBg: string;
  ringText: string;
  dropBorder: string;
}

const BOARD_COLUMNS: BoardColumn[] = [
  {
    id: "new_project",
    title: "New Project",
    subtitle: "Confirmed bookings ready to kick off",
    icon: Sparkles,
    dotColor: "#7C3AED",
    ringBg: "#EFE7FA",
    ringText: "#6D28D9",
    dropBorder: "border-[#7C3AED] bg-[#EFE7FA]/40",
  },
  {
    id: "team_assign",
    title: "Team Assign",
    subtitle: "Allocate photographers, videographers & crew",
    icon: Users,
    dotColor: "#2563EB",
    ringBg: "#DBEAFE",
    ringText: "#1D4ED8",
    dropBorder: "border-[#2563EB] bg-[#DBEAFE]/40",
  },
  {
    id: "data_handover",
    title: "Data Hand-Over",
    subtitle: "Collect & verify RAW photos and footage",
    icon: HardDriveUpload,
    dotColor: "#D97706",
    ringBg: "#FEF3C7",
    ringText: "#B45309",
    dropBorder: "border-[#D97706] bg-[#FEF3C7]/40",
  },
  {
    id: "editor_assign",
    title: "Editor Assign",
    subtitle: "Post-production editing & task tracking",
    icon: Film,
    dotColor: "#9333EA",
    ringBg: "#F3E8FF",
    ringText: "#7E22CE",
    dropBorder: "border-[#9333EA] bg-[#F3E8FF]/40",
  },
  {
    id: "client_review",
    title: "Client Review",
    subtitle: "Selection gallery, video review & final delivery",
    icon: CheckCircle2,
    dotColor: "#059669",
    ringBg: "#D1FAE5",
    ringText: "#047857",
    dropBorder: "border-[#059669] bg-[#D1FAE5]/40",
  },
];

const SEGMENT_COLORS = [
  "#7C3AED", "#8B5CF6", "#9333EA", "#A855F7", "#C084FC",
  "#D946EF", "#EC4899", "#F43F5E", "#FB7185", "#F97316",
  "#FB923C", "#F59E0B", "#FBBF24", "#10B981",
];

function SegmentedBar({ pct, label }: { pct: number; label: string }) {
  const filled = Math.round((Math.max(0, Math.min(100, pct)) / 100) * 14);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[10.5px] font-semibold text-slate-500">
        <span>{label}</span>
        <span className="font-mono font-bold text-slate-800 tabular">{pct}%</span>
      </div>
      <div
        className="grid gap-[3px]"
        style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}
      >
        {Array.from({ length: 14 }, (_, idx) => (
          <span
            key={idx}
            className="h-2 rounded-full transition-colors"
            style={{
              backgroundColor: idx < filled ? SEGMENT_COLORS[idx] : "#E2E8F0",
            }}
          />
        ))}
      </div>
    </div>
  );
}

const OCCASION_TONES: Record<string, { bg: string; text: string }> = {
  Wedding: { bg: "#FCE7F3", text: "#BE185D" },
  Engagement: { bg: "#EDE9FE", text: "#6D28D9" },
  Reception: { bg: "#DBEAFE", text: "#1D4ED8" },
  "Puberty Ceremony": { bg: "#FEF3C7", text: "#B45309" },
  "Baby Shower": { bg: "#D1FAE5", text: "#047857" },
  "Corporate Event": { bg: "#E2E8F0", text: "#334155" },
};

function occasionTone(occ?: string) {
  if (!occ) return { bg: "#F1F5F9", text: "#475569" };
  return OCCASION_TONES[occ] ?? { bg: "#EFE7FA", text: "#5B21B6" };
}

export default function ProjectBoardPage() {
  const s = useStore();
  const router = useRouter();
  useAutoSync(15000);
  const [syncing, setSyncing] = React.useState(false);

  // Always pull fresh real data from PostgreSQL database on mount
  React.useEffect(() => {
    if (!getToken()) return;
    setSyncing(true);
    void useStore
      .getState()
      .syncFromBackend()
      .catch(() => false)
      .finally(() => setSyncing(false));
  }, []);

  const [q, setQ] = React.useState("");
  const [occFilter, setOccFilter] = React.useState("all");
  const [occOpen, setOccOpen] = React.useState(false);
  const occRef = React.useRef<HTMLDivElement>(null);
  const [draggingId, setDraggingId] = React.useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = React.useState<ProjectBoardStage | null>(null);

  React.useEffect(() => {
    if (!occOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!occRef.current?.contains(e.target as Node)) setOccOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOccOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [occOpen]);

  // Strict real database projects only — deduplicated by id, excluding blank/archived/cancelled entries
  const activeProjects = React.useMemo(() => {
    const seen = new Set<string>();
    const out: Project[] = [];
    for (const p of s.projects) {
      if (seen.has(p.id)) continue;
      if (
        p.state !== "active" ||
        p.stage === "cancelled" ||
        p.stage === "closed" ||
        !p.clientName?.trim()
      ) {
        continue;
      }
      seen.add(p.id);
      out.push(p);
    }
    return out;
  }, [s.projects]);

  // Infer smart default stage from live CRM data when user hasn't manually dragged the card yet
  const stageOf = React.useCallback(
    (p: Project): ProjectBoardStage => {
      if (p.boardStage) return p.boardStage;
      const pTasks = s.tasks.filter((t) => t.projectId === p.id);
      if (pTasks.some((t) => ["sent", "changes", "approved", "done"].includes(t.status))) {
        return "client_review";
      }
      if (pTasks.length > 0) return "editor_assign";
      const pHandovers = s.handovers.filter((h) => h.projectId === p.id);
      if (pHandovers.length > 0) return "data_handover";
      const allSlots = p.events.filter((e) => !e.cancelled).flatMap((e) => e.slots);
      if (allSlots.some((sl) => !!sl.memberId)) return "team_assign";
      return "new_project";
    },
    [s.tasks, s.handovers]
  );

  const occasions = React.useMemo(() => {
    const set = new Set<string>();
    activeProjects.forEach((p) => {
      if (p.occasion) set.add(p.occasion);
    });
    return ["all", ...Array.from(set)];
  }, [activeProjects]);

  const filtered = React.useMemo(() => {
    const query = q.trim().toLowerCase();
    return activeProjects.filter((p) => {
      if (occFilter !== "all" && (p.occasion || "") !== occFilter) return false;
      if (!query) return true;
      return (
        p.clientName.toLowerCase().includes(query) ||
        p.number.toLowerCase().includes(query) ||
        (p.occasion || "").toLowerCase().includes(query) ||
        p.events.some((e) => e.name.toLowerCase().includes(query) || (e.venue || "").toLowerCase().includes(query))
      );
    });
  }, [activeProjects, q, occFilter]);

  const moveProject = (projectId: string, target: ProjectBoardStage) => {
    const p = activeProjects.find((x) => x.id === projectId);
    if (!p) return;
    if (stageOf(p) === target) return;
    s.patch("projects", projectId, { boardStage: target });
    const colTitle = BOARD_COLUMNS.find((c) => c.id === target)?.title ?? target;
    toast(`Moved ${p.clientName} → ${colTitle}`, "ok");
  };

  const memberName = (id?: string) => s.members.find((m) => m.id === id)?.name ?? "";

  return (
    <div className="min-h-screen pb-24 text-[var(--omni-ink)]">
      <CloudboardProjectHeader
        title="Project"
        subtitle={
          syncing
            ? "Syncing live projects from database…"
            : "Live database projects — drag & drop across New Project → Team Assign → Data Hand-Over → Editor Assign → Client Review"
        }
        breadcrumbLabel="Project"
        breadcrumbCount={filtered.length}
        backLabel="Back"
        onBack={() => {
          if (typeof window !== "undefined" && window.history.length > 1) {
            router.back();
          } else {
            router.push("/projects");
          }
        }}
      />

      <div className="space-y-5 px-5 pt-5 sm:px-8">
        {/* Slim Frosted Toolbar */}
        <div className="relative z-30 flex flex-wrap items-center justify-between gap-2.5 rounded-[20px] border border-white/80 bg-white/75 px-3 py-2.5 shadow-[0_6px_22px_-10px_rgba(15,23,42,0.08)] backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2">
            {/* Occasion Filter Dropdown */}
            <div ref={occRef} className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={occOpen}
                onClick={() => setOccOpen((o) => !o)}
                className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-200/80 bg-white px-3.5 text-[12.5px] font-semibold text-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition hover:border-slate-300"
              >
                <SlidersHorizontal size={13} className="text-slate-500" />
                <span>{occFilter === "all" ? "All Occasions" : occFilter}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800 tabular">
                  {filtered.length}
                </span>
                <ChevronDown
                  size={13}
                  className={cn("text-slate-400 transition-transform", occOpen && "rotate-180 text-slate-700")}
                />
              </button>

              {occOpen && (
                <div
                  role="listbox"
                  style={{ backgroundColor: "#FFFFFF" }}
                  className="absolute left-0 top-[44px] z-50 w-56 rounded-[18px] border border-slate-300/80 p-2 shadow-[0_20px_48px_-10px_rgba(15,23,42,0.28)]"
                >
                  <div className="space-y-1">
                    {occasions.map((occ) => {
                      const isActive = occFilter === occ;
                      const cnt =
                        occ === "all"
                          ? activeProjects.length
                          : activeProjects.filter((p) => p.occasion === occ).length;
                      return (
                        <button
                          key={occ}
                          type="button"
                          onClick={() => {
                            setOccFilter(occ);
                            setOccOpen(false);
                          }}
                          style={
                            isActive
                              ? { backgroundColor: "#111318", color: "#FFFFFF" }
                              : { backgroundColor: "transparent", color: "#111827" }
                          }
                          className="flex w-full items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-left text-[13px] font-semibold transition hover:bg-slate-100"
                        >
                          <span className="flex items-center gap-2.5 truncate">
                            {!isActive && (
                              <span
                                aria-hidden
                                style={{ backgroundColor: "#FFFFFF", borderColor: "#475569" }}
                                className="h-4 w-4 shrink-0 rounded-[4px] border-[1.5px]"
                              />
                            )}
                            <span className="truncate">{occ === "all" ? "All Occasions" : occ}</span>
                          </span>
                          <span
                            style={{
                              backgroundColor: isActive ? "rgba(255,255,255,0.22)" : "#F1F5F9",
                              color: isActive ? "#FFFFFF" : "#0F172A",
                            }}
                            className="shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold tabular"
                          >
                            {cnt}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <span className="hidden items-center gap-1.5 text-[12px] font-medium text-slate-500 md:inline-flex">
              <GripVertical size={13} className="text-slate-400" />
              Drag any card to move it to the next workflow stage
            </span>
          </div>

          <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-initial">
            <div className="relative min-w-[210px] flex-1 sm:w-[250px] sm:flex-initial">
              <Search
                size={14}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search client, ID, venue…"
                className="h-9 w-full rounded-full border border-slate-200/80 bg-white pl-9 pr-3.5 text-[12.5px] font-medium text-slate-800 placeholder:text-slate-400 shadow-[0_1px_3px_rgba(15,23,42,0.05)] outline-none transition focus:border-slate-400"
              />
            </div>

            <button
              type="button"
              onClick={() => router.push("/projects")}
              className="omni-btn-dark inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-semibold"
            >
              <Plus size={14} />
              <span>Manage Projects</span>
            </button>
          </div>
        </div>

        {/* 5-Column Transparent Drag & Drop Workflow Board */}
        <div className="overflow-x-auto pb-4">
          <div className="grid min-w-[1420px] grid-cols-5 gap-4">
            {BOARD_COLUMNS.map((col, colIdx) => {
              const Icon = col.icon;
              const colProjects = filtered.filter((p) => stageOf(p) === col.id);
              const isDropTarget = dragOverCol === col.id;

              return (
                <div
                  key={col.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverCol !== col.id) setDragOverCol(col.id);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      setDragOverCol((cur) => (cur === col.id ? null : cur));
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const pid = e.dataTransfer.getData("text/plain") || draggingId;
                    setDragOverCol(null);
                    setDraggingId(null);
                    if (pid) moveProject(pid, col.id);
                  }}
                  className={cn(
                    "flex min-h-[540px] flex-col rounded-[24px] border-2 border-dashed p-2.5 transition-all duration-150",
                    isDropTarget
                      ? col.dropBorder
                      : "border-transparent bg-transparent"
                  )}
                >
                  {/* Column Header */}
                  <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-white/70 bg-white/65 px-3.5 py-2.5 backdrop-blur-md">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                        style={{ backgroundColor: col.ringBg, color: col.ringText }}
                      >
                        <Icon size={15} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h2 className="truncate text-[13.5px] font-extrabold text-slate-900">
                            {col.title}
                          </h2>
                          <span
                            className="rounded-full px-2 py-0.5 font-mono text-[11px] font-bold tabular"
                            style={{ backgroundColor: col.ringBg, color: col.ringText }}
                          >
                            {colProjects.length}
                          </span>
                        </div>
                        <p className="truncate text-[10.5px] font-medium text-slate-500">
                          {col.subtitle}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Cards Stack */}
                  <div className="flex flex-1 flex-col gap-3">
                    {colProjects.length === 0 ? (
                      <div className="flex flex-1 flex-col items-center justify-center rounded-[20px] border border-dashed border-slate-300/80 bg-white/40 px-4 py-10 text-center">
                        <Icon size={22} className="mb-2 text-slate-300" />
                        <p className="text-[12px] font-semibold text-slate-500">
                          No projects in {col.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Drag a project card here
                        </p>
                      </div>
                    ) : (
                      colProjects.map((p) => {
                        const ev = nextEvent(p) ?? p.events[0];
                        const activeEvs = p.events.filter((e) => !e.cancelled);
                        const allSlots = activeEvs.flatMap((e) => e.slots);
                        const assignedSlots = allSlots.filter((sl) => !!sl.memberId);
                        const crewPct = allSlots.length
                          ? Math.round((assignedSlots.length / allSlots.length) * 100)
                          : 0;
                        const crewNames = [
                          ...new Set(
                            assignedSlots
                              .map((sl) => memberName(sl.memberId))
                              .filter(Boolean)
                          ),
                        ];

                        const pHandovers = s.handovers.filter((h) => h.projectId === p.id);
                        const totalPhotos = pHandovers.reduce((a, h) => a + (h.photos || 0), 0);
                        const totalVideos = pHandovers.reduce((a, h) => a + (h.videos || 0), 0);
                        const allHandoverApproved =
                          pHandovers.length > 0 && pHandovers.every((h) => h.status === "approved");

                        const pTasks = s.tasks.filter((t) => t.projectId === p.id);
                        const doneTasks = pTasks.filter((t) => t.status === "done").length;
                        const editPct = pTasks.length
                          ? Math.round((doneTasks / pTasks.length) * 100)
                          : 0;
                        const editorNames = [
                          ...new Set(pTasks.map((t) => memberName(t.editorId)).filter(Boolean)),
                        ];

                        const money = projectMoney(s, p);
                        const occTone = occasionTone(p.occasion);
                        const prevCol = colIdx > 0 ? BOARD_COLUMNS[colIdx - 1] : null;
                        const nextCol = colIdx < BOARD_COLUMNS.length - 1 ? BOARD_COLUMNS[colIdx + 1] : null;

                        return (
                          <article
                            key={p.id}
                            draggable
                            onDragStart={(e) => {
                              setDraggingId(p.id);
                              e.dataTransfer.setData("text/plain", p.id);
                              e.dataTransfer.effectAllowed = "move";
                            }}
                            onDragEnd={() => {
                              setDraggingId(null);
                              setDragOverCol(null);
                            }}
                            style={{ backgroundColor: "#FFFFFF" }}
                            className={cn(
                              "group cursor-grab rounded-[20px] border border-slate-200/80 p-3.5 shadow-[0_8px_24px_-14px_rgba(15,23,42,0.14)] transition-all duration-150 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_14px_30px_-14px_rgba(15,23,42,0.22)] active:cursor-grabbing",
                              draggingId === p.id && "scale-[0.98] opacity-50"
                            )}
                          >
                            {/* Top Row: Occasion Tag + Booking ID + Drag Handle */}
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="rounded-full px-2.5 py-0.5 text-[10.5px] font-bold"
                                style={{ backgroundColor: occTone.bg, color: occTone.text }}
                              >
                                {p.occasion || "Event"}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                                  {p.number}
                                </span>
                                <GripVertical size={13} className="text-slate-300 group-hover:text-slate-500" />
                              </div>
                            </div>

                            {/* Client Name + Event Name */}
                            <div className="mt-2.5">
                              <Link
                                href={`/projects/${p.id}`}
                                className="block truncate text-[15px] font-extrabold text-slate-900 transition hover:text-[var(--omni-accent-strong)]"
                              >
                                {p.clientName}
                              </Link>
                              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-slate-500">
                                {ev?.date && (
                                  <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                                    <CalendarDays size={11} className="text-slate-400" />
                                    {dShort(ev.date)}
                                  </span>
                                )}
                                {ev?.venue && (
                                  <span className="inline-flex max-w-[165px] items-center gap-1 truncate">
                                    <MapPin size={11} className="shrink-0 text-rose-400" />
                                    <span className="truncate">{ev.venue}</span>
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Stage-Specific Smart Details */}
                            <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-2.5">
                              {col.id === "new_project" && (
                                <>
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                                    <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                                      <Package size={12} className="text-violet-500" />
                                      {p.deliverables.length} deliverables · {activeEvs.length} {activeEvs.length === 1 ? "day" : "days"}
                                    </span>
                                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-slate-800">
                                      <Wallet size={11} className="text-emerald-600" />
                                      {rupee(p.budget || money.budget)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span
                                      className={cn(
                                        "rounded-full px-2 py-0.5 font-bold",
                                        p.advance?.status === "paid"
                                          ? "bg-emerald-50 text-emerald-700"
                                          : "bg-amber-50 text-amber-700"
                                      )}
                                    >
                                      {p.advance?.status === "paid" ? "Advance Paid ✓" : "Advance Pending"}
                                    </span>
                                    <Link
                                      href={`/projects/${p.id}`}
                                      className="inline-flex items-center gap-1 font-bold text-slate-700 hover:text-[var(--omni-accent-strong)]"
                                    >
                                      Details <ExternalLink size={10} />
                                    </Link>
                                  </div>
                                </>
                              )}

                              {col.id === "team_assign" && (
                                <>
                                  <SegmentedBar
                                    pct={crewPct}
                                    label={`Crew (${assignedSlots.length}/${allSlots.length || 0} roles)`}
                                  />
                                  <div className="flex items-center justify-between gap-2 pt-0.5">
                                    <div className="flex items-center -space-x-1.5">
                                      {crewNames.slice(0, 4).map((nm) => (
                                        <span
                                          key={nm}
                                          title={nm}
                                          className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-slate-900 text-[9.5px] font-extrabold text-white"
                                        >
                                          {nm.charAt(0).toUpperCase()}
                                        </span>
                                      ))}
                                      {crewNames.length === 0 && (
                                        <span className="text-[11px] font-semibold text-amber-600">
                                          No crew assigned yet
                                        </span>
                                      )}
                                    </div>
                                    <Link
                                      href={`/projects/${p.id}?tab=crew_scheduling`}
                                      className="rounded-full bg-blue-50 px-2.5 py-1 text-[10.5px] font-bold text-blue-700 transition hover:bg-blue-100"
                                    >
                                      Assign Crew
                                    </Link>
                                  </div>
                                </>
                              )}

                              {col.id === "data_handover" && (
                                <>
                                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                                    <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                                      <Camera size={12} className="text-amber-600" />
                                      {totalPhotos} Photos
                                    </span>
                                    <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                                      <Video size={12} className="text-indigo-600" />
                                      {totalVideos} Videos
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <span
                                      className={cn(
                                        "rounded-full px-2.5 py-0.5 font-bold",
                                        allHandoverApproved
                                          ? "bg-emerald-50 text-emerald-700"
                                          : pHandovers.length > 0
                                          ? "bg-amber-50 text-amber-700"
                                          : "bg-slate-100 text-slate-600"
                                      )}
                                    >
                                      {allHandoverApproved
                                        ? "Verified ✓"
                                        : pHandovers.length > 0
                                        ? "Pending Review"
                                        : "Awaiting Upload"}
                                    </span>
                                    <Link
                                      href="/handover"
                                      className="inline-flex items-center gap-1 font-bold text-amber-700 hover:underline"
                                    >
                                      Handover <ExternalLink size={10} />
                                    </Link>
                                  </div>
                                </>
                              )}

                              {col.id === "editor_assign" && (
                                <>
                                  <SegmentedBar
                                    pct={editPct}
                                    label={`Editing (${doneTasks}/${pTasks.length} tasks)`}
                                  />
                                  <div className="flex items-center justify-between gap-2 pt-0.5">
                                    <div className="flex items-center -space-x-1.5">
                                      {editorNames.slice(0, 4).map((nm) => (
                                        <span
                                          key={nm}
                                          title={nm}
                                          className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-purple-700 text-[9.5px] font-extrabold text-white"
                                        >
                                          {nm.charAt(0).toUpperCase()}
                                        </span>
                                      ))}
                                      {editorNames.length === 0 && (
                                        <span className="text-[11px] font-semibold text-purple-600">
                                          Assign editor
                                        </span>
                                      )}
                                    </div>
                                    <Link
                                      href="/post-production"
                                      className="rounded-full bg-purple-50 px-2.5 py-1 text-[10.5px] font-bold text-purple-700 transition hover:bg-purple-100"
                                    >
                                      Editing Board
                                    </Link>
                                  </div>
                                </>
                              )}

                              {col.id === "client_review" && (
                                <>
                                  <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                                      <Clock size={11} className="text-emerald-600" />
                                      Due {p.expectedDelivery ? dShort(p.expectedDelivery) : "TBD"}
                                    </span>
                                    <span
                                      className={cn(
                                        "rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold",
                                        money.remaining <= 0
                                          ? "bg-emerald-50 text-emerald-700"
                                          : "bg-rose-50 text-rose-700"
                                      )}
                                    >
                                      {money.remaining <= 0 ? "Paid ✓" : `Bal ${rupee(money.remaining)}`}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-bold text-emerald-700">
                                      {pTasks.some((t) => t.status === "changes")
                                        ? "Changes Requested"
                                        : "In Client Review"}
                                    </span>
                                    <Link
                                      href={`/projects/${p.id}`}
                                      className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
                                    >
                                      Open <ExternalLink size={10} />
                                    </Link>
                                  </div>
                                </>
                              )}
                            </div>

                            {/* Bottom Quick Move Controls (← Prev | Next →) */}
                            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                              {prevCol ? (
                                <button
                                  type="button"
                                  onClick={() => moveProject(p.id, prevCol.id)}
                                  className="inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-[10.5px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                                >
                                  <ChevronLeft size={12} />
                                  <span>{prevCol.title}</span>
                                </button>
                              ) : (
                                <span />
                              )}
                              {nextCol ? (
                                <button
                                  type="button"
                                  onClick={() => moveProject(p.id, nextCol.id)}
                                  className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 px-2.5 py-1 text-[10.5px] font-bold text-slate-800 transition hover:bg-slate-900 hover:text-white"
                                >
                                  <span>{nextCol.title}</span>
                                  <ChevronRight size={12} />
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-600">
                                  <CheckCircle2 size={12} /> Final Stage
                                </span>
                              )}
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

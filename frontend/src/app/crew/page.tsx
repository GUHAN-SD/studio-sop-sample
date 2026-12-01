"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Camera,
  Clapperboard,
  Film,
  BookOpen,
  Layers,
  MapPin,
  Clock,
  Star,
  Users,
  Check,
  X,
  Navigation,
  IndianRupee,
  BellRing,
  HardDriveUpload,
  ChevronRight,
  MessageSquare,
  ArrowRight,
  Sparkles,
  Eye,
  Image as ImageIcon,
} from "lucide-react";
import { useStore, reminderPlan, dedupeHandoversClient } from "@/lib/store";
import { TaskClientSelectionModal } from "@/components/work/task-client-selection-modal";
import type { CrewShootStage, TaskStatus } from "@/lib/types";
import {
  hasTaskOutput,
  resolveShootStatus,
  shootStatusLabel,
  shootSelectableOptions,
  editingKindTitle,
  editingTaskStatusLabel,
  editingSelectableOptions,
} from "@/lib/crew-status";
import {
  TODAY,
  cn,
  dLong,
  dShort,
  rupee,
  monthName,
  dayName,
  addDays,
} from "@/lib/format";
import { Confirm, toast } from "@/components/ui";
import { useCrewMember } from "@/lib/session";
import { SculptedStudioFolder } from "@/components/handover/sculpted-media-folder";
import {
  CloudboardPillTabs,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/production-nav";

type WorkTypeFilter = "all" | "shoots" | "editing";
type TimelineFilter = "active" | "completed";

function CrewShootsAndTasksInner() {
  const s = useStore();
  const me = useCrewMember();
  const router = useRouter();
  const searchParams = useSearchParams();

  React.useEffect(() => {
    void s.syncFromBackend?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const paramFilter = searchParams.get("filter");
  const [workType, setWorkType] = React.useState<WorkTypeFilter>(() =>
    paramFilter === "shoots" || paramFilter === "editing" ? paramFilter : "all"
  );
  const [timeline, setTimeline] = React.useState<TimelineFilter>("active");
  const [decline, setDecline] = React.useState<{
    p: string;
    e: string;
    sl: string;
  } | null>(null);

  /** Opens the Client Selected Photos & Album Templates modal for an Album / Photo task */
  const [openSelectionTaskId, setOpenSelectionTaskId] = React.useState<
    string | null
  >(null);

  React.useEffect(() => {
    if (
      paramFilter === "shoots" ||
      paramFilter === "editing" ||
      paramFilter === "all"
    ) {
      setWorkType(paramFilter);
    }
  }, [paramFilter]);

  const handovers = React.useMemo(
    () => dedupeHandoversClient(s.handovers),
    [s.handovers]
  );

  /* ==================== 1. SHOOT ASSIGNMENTS ==================== */
  const mineShoots = s.projects
    .filter((p) => p.stage !== "cancelled")
    .flatMap((p) =>
      p.events.flatMap((e) =>
        e.slots
          .filter((sl) => sl.memberId === me.id)
          .map((sl) => {
            const h = handovers.find(
              (x) =>
                x.projectId === p.id &&
                x.eventId === e.id &&
                x.memberId === me.id
            );
            const eff = resolveShootStatus(sl, e.date, h);
            return { p, e, sl, h, eff };
          })
      )
    );

  // Active shoots = upcoming shoots OR past shoots where RAW data hasn't been approved yet & crew is still updating status/uploading
  const activeShoots = mineShoots
    .filter(
      (x) =>
        x.e.date >= TODAY ||
        (x.eff !== "raw_approved" && x.eff !== "raw_uploaded")
    )
    .sort((a, b) => a.e.date.localeCompare(b.e.date));

  const completedShoots = mineShoots
    .filter(
      (x) =>
        x.e.date < TODAY &&
        (x.eff === "raw_approved" || x.eff === "raw_uploaded")
    )
    .sort((a, b) => b.e.date.localeCompare(a.e.date));

  const pendingShootReplies = activeShoots.filter(
    (x) => x.sl.status === "tentative"
  ).length;
  const next14DaysCount = mineShoots.filter(
    (x) => x.e.date >= TODAY && x.e.date <= addDays(TODAY, 14)
  ).length;
  const urgentShootsCount = activeShoots.filter(
    (x) => x.e.date >= TODAY && x.e.date <= addDays(TODAY, 2)
  ).length;
  const totalAgreedPayout = mineShoots.reduce(
    (acc, x) => acc + (x.sl.payout || 0),
    0
  );

  /* ==================== 2. EDITING TASKS ==================== */
  const mineTasks = s.tasks.filter((t) => t.editorId === me.id);

  const activeEditingTasks = mineTasks
    .filter((t) => t.status !== "done")
    .sort((a, b) => {
      const rank = (st: string, media?: boolean) =>
        st === "changes"
          ? 0
          : st === "editing"
          ? 1
          : st === "to_edit" || (st === "upcoming" && media)
          ? 2
          : st === "ready"
          ? 3
          : 4;
      return (
        rank(a.status, !!a.mediaAccess) - rank(b.status, !!b.mediaAccess) ||
        (a.due ?? "9").localeCompare(b.due ?? "9")
      );
    });

  const doneEditingTasks = mineTasks
    .filter((t) => t.status === "done")
    .sort((a, b) => (b.due ?? "").localeCompare(a.due ?? ""));

  const openCorrectionsTotal = activeEditingTasks.reduce(
    (sum, t) =>
      sum +
      s.proofComments.filter((c) => c.taskId === t.id && !c.resolved).length,
    0
  );
  const dueSoonTasksCount = activeEditingTasks.filter(
    (t) => t.due && t.due <= addDays(TODAY, 2) && t.status !== "ready"
  ).length;
  const urgentTotal =
    urgentShootsCount +
    pendingShootReplies +
    dueSoonTasksCount +
    openCorrectionsTotal;

  /* ==================== FILTERED LISTS ==================== */
  const visibleShoots = timeline === "active" ? activeShoots : completedShoots;
  const visibleTasks =
    timeline === "active" ? activeEditingTasks : doneEditingTasks;

  const activeTotalCount = activeShoots.length + activeEditingTasks.length;
  const completedTotalCount = completedShoots.length + doneEditingTasks.length;

  const showShootsSection = workType === "all" || workType === "shoots";
  const showEditingSection = workType === "all" || workType === "editing";

  return (
    <div className="space-y-6 text-[#1C0D06]">
      {/* ==================== PAGE HEADER & CLEAR WORK-TYPE CONTROLS ==================== */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-extrabold tracking-tight text-[#1C0D06]">
              Shoots &amp; My Tasks
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#1C0D06] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#FAF6F0]">
              <Camera size={11} /> {activeShoots.length} Shoot
              {activeShoots.length === 1 ? "" : "s"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-white">
              <Clapperboard size={11} /> {activeEditingTasks.length} Editing
            </span>
          </div>
          <p className="mt-1 text-xs font-medium text-[#6E5340] sm:text-[13px]">
            {dLong(TODAY).split(",")[0]} IST · Update status per task type:{" "}
            <b className="text-[#1C0D06]">Shoot</b> (Confirm → Ready → On Venue →
            Upload RAW) &amp; <b className="text-[#C48A5A]">Editing</b> (Video /
            Album / Retouch)
          </p>
        </div>

        {/* Filter Bar: Work Type (All / Shoot / Editing) + Timeline (Active / Completed) */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-[#E7D6C1] bg-[#E7D6C1] p-1">
            <button
              type="button"
              onClick={() => setWorkType("all")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition",
                workType === "all"
                  ? "bg-white text-[#1C0D06] shadow-2xs"
                  : "text-[#6E5340] hover:text-[#1C0D06]"
              )}
            >
              <Layers size={13} />
              <span>All Work</span>
              <span className="rounded-full bg-[#E7D6C1] px-1.5 py-0.5 font-mono text-[10.5px] font-extrabold text-[#1C0D06]">
                {timeline === "active" ? activeTotalCount : completedTotalCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setWorkType("shoots")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition",
                workType === "shoots"
                  ? "bg-[#1C0D06] text-[#FAF6F0] shadow-2xs"
                  : "text-[#6E5340] hover:text-[#1C0D06]"
              )}
            >
              <Camera size={13} />
              <span>Shoots</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 font-mono text-[10.5px] font-extrabold",
                  workType === "shoots"
                    ? "bg-[#6B4A3A] text-white"
                    : "bg-[#E7D6C1] text-[#1C0D06]"
                )}
              >
                {visibleShoots.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setWorkType("editing")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition",
                workType === "editing"
                  ? "bg-[#6B4A3A] text-white shadow-2xs"
                  : "text-[#6E5340] hover:text-[#1C0D06]"
              )}
            >
              <Clapperboard size={13} />
              <span>Editing</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 font-mono text-[10.5px] font-extrabold",
                  workType === "editing"
                    ? "bg-white text-[#1C0D06]"
                    : "bg-[#E7D6C1] text-[#1C0D06]"
                )}
              >
                {visibleTasks.length}
              </span>
            </button>
          </div>

          <CloudboardPillTabs<TimelineFilter>
            value={timeline}
            onChange={setTimeline}
            tabs={[
              {
                value: "active",
                label: "Active / Upcoming",
                count: activeTotalCount,
              },
              {
                value: "completed",
                label: "Completed / Past",
                count: completedTotalCount,
              },
            ]}
          />
        </div>
      </div>

      {/* ==================== 4 MODERN SIGNATURE PASTEL KPI CARDS ==================== */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setWorkType(workType === "shoots" ? "all" : "shoots");
            setTimeline("active");
          }}
          className={cn(
            "group flex flex-col justify-between rounded-[24px] p-5 text-left transition-all duration-150 hover:-translate-y-0.5",
            workType === "shoots"
              ? "mint-btn-primary"
              : "pastel-card-honey"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <span
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-xl",
                workType === "shoots"
                  ? "bg-white/20 text-[#FAF6F0]"
                  : "bg-white/55 text-[#1C0D06]"
              )}
            >
              <Camera size={18} />
            </span>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wider",
                workType === "shoots"
                  ? "bg-white/20 text-[#FAF6F0]"
                  : "bg-[#1C0D06]/10 text-current"
              )}
            >
              Shoots
            </span>
          </div>
          <div className="mt-4">
            <div className="font-mono text-2xl font-extrabold tracking-tight tabular">
              {activeShoots.length} Active
            </div>
            <div className="mt-0.5 text-xs font-medium opacity-80">
              {pendingShootReplies > 0
                ? `${pendingShootReplies} awaiting reply · ${next14DaysCount} in 14d`
                : `${next14DaysCount} in 14 days · ${completedShoots.length} handed over`}
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs font-bold opacity-85">
            <span>
              {workType === "shoots" ? "Showing Shoots Only" : "Filter Shoots"}
            </span>
            <ArrowRight size={13} />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setWorkType(workType === "editing" ? "all" : "editing");
            setTimeline("active");
          }}
          className={cn(
            "group flex flex-col justify-between rounded-[24px] p-5 text-left transition-all duration-150 hover:-translate-y-0.5",
            workType === "editing"
              ? "mint-btn-primary"
              : "pastel-card-sky"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <span
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-xl",
                workType === "editing"
                  ? "bg-white/20 text-[#FAF6F0]"
                  : "bg-white/55 text-[#1C0D06]"
              )}
            >
              <Clapperboard size={18} />
            </span>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wider",
                workType === "editing"
                  ? "bg-white/20 text-[#FAF6F0]"
                  : "bg-[#1C0D06]/10 text-current"
              )}
            >
              Editing
            </span>
          </div>
          <div className="mt-4">
            <div className="font-mono text-2xl font-extrabold tracking-tight tabular">
              {activeEditingTasks.length} Tasks
            </div>
            <div className="mt-0.5 text-xs font-medium opacity-80">
              {doneEditingTasks.length} approved · Video, Highlight &amp; Album
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs font-bold opacity-85">
            <span>
              {workType === "editing" ? "Showing Editing Only" : "Filter Editing"}
            </span>
            <ArrowRight size={13} />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setWorkType("all");
            setTimeline("active");
          }}
          className="pastel-card-rose group flex flex-col justify-between rounded-[24px] p-5 text-left transition-all duration-150 hover:-translate-y-0.5"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/55 text-[#1C0D06]">
              <Sparkles size={18} />
            </span>
            <span className="rounded-full bg-[#1C0D06]/10 px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wider">
              Urgent
            </span>
          </div>
          <div className="mt-4">
            <div className="font-mono text-2xl font-extrabold tracking-tight tabular">
              {urgentTotal} Priority
            </div>
            <div className="mt-0.5 text-xs font-medium opacity-80">
              {urgentShootsCount} shoot(s) soon · {openCorrectionsTotal} correction(s)
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs font-bold opacity-85">
            <span>Show Active Queue</span>
            <ArrowRight size={13} />
          </div>
        </button>

        <Link
          href="/crew/payouts"
          className="pastel-card-lavender group flex flex-col justify-between rounded-[24px] p-5 text-left transition-all duration-150 hover:-translate-y-0.5"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/55 text-[#1C0D06]">
              <IndianRupee size={18} />
            </span>
            <span className="rounded-full bg-[#1C0D06]/10 px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wider">
              Shoot Fee
            </span>
          </div>
          <div className="mt-4">
            <div className="font-mono text-2xl font-extrabold tracking-tight tabular">
              {rupee(totalAgreedPayout)}
            </div>
            <div className="mt-0.5 text-xs font-medium opacity-80">
              {completedTotalCount} completed ({completedShoots.length} shoot ·{" "}
              {doneEditingTasks.length} edit)
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs font-bold opacity-85">
            <span>Open Payouts</span>
            <ArrowRight size={13} />
          </div>
        </Link>
      </div>

      {/* ==================== SECTION 1: SHOOT ASSIGNMENTS ==================== */}
      {showShootsSection && (
        <section className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E7D6C1] bg-white px-4 py-3 shadow-2xs">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1C0D06] text-[#FAF6F0]">
                <Camera size={16} />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#1C0D06]">
                    Shoots
                  </h2>
                  <span className="rounded-full bg-[#E7D6C1] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#1C0D06]">
                    {visibleShoots.length}
                  </span>
                </div>
                <p className="text-[11.5px] font-medium text-[#6E5340]">
                  Shoot status flow: Confirm → Gear Ready → On Venue Shooting →
                  Shoot Completed → Upload RAW Data
                </p>
              </div>
            </div>

            {workType === "all" && visibleShoots.length > 0 && (
              <button
                type="button"
                onClick={() => setWorkType("shoots")}
                className="text-xs font-bold text-[#C48A5A] hover:underline"
              >
                Only Shoots →
              </button>
            )}
          </div>

          {visibleShoots.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-[22px] border border-dashed border-[#CFC9BA] bg-white/70 p-8 text-center text-sm text-[#6E5340]">
              <Camera size={24} className="text-[#1C0D06]/50" />
              <span>
                {timeline === "active"
                  ? "No active shoots right now."
                  : "No completed shoots yet."}
              </span>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {visibleShoots.map(({ p, e, sl, h, eff }) => {
                const role = s.crewRoles.find((r) => r.id === sl.roleId);
                const roleTitle = sl.customRole || role?.name || "Crew";
                const co = e.slots
                  .filter((x) => x.memberId && x.memberId !== me.id)
                  .map(
                    (x) =>
                      s.members
                        .find((m) => m.id === x.memberId)
                        ?.name.split(" ")[0]
                  )
                  .filter(Boolean);
                const head = e.crewHeadId === me.id;
                const days = Math.round(
                  (Date.parse(e.date) - Date.parse(TODAY)) / 86400000
                );
                const urgent = days >= 0 && days <= 2;
                const shootOptions = shootSelectableOptions(roleTitle);
                const currentStageValue: CrewShootStage =
                  eff === "ready" || eff === "on_shoot" || eff === "shoot_done"
                    ? eff
                    : "confirmed";

                return (
                  <div
                    key={sl.id}
                    className="flex flex-col justify-between overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.10)] transition hover:-translate-y-0.5 hover:border-[#C48A5A]"
                  >
                    <div>
                      {/* UNMISTAKABLE SHOOT TOP RIBBON WITH LIVE SHOOT STATUS */}
                      <div className="flex items-center justify-between gap-2 bg-[#1C0D06] px-4 py-2.5 text-[#FAF6F0]">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#6B4A3A] px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wider text-white">
                            <Camera size={12} /> Shoot
                          </span>
                          <span className="truncate text-xs font-bold text-[#FAF6F0]/90">
                            {roleTitle}
                          </span>
                        </div>

                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold",
                            eff === "tentative" || eff === "raw_rejected"
                              ? "bg-[#FAF6F0] text-[#1C0D06]"
                              : eff === "on_shoot" || eff === "raw_approved"
                              ? "bg-[#6B4A3A] text-white"
                              : "bg-white/14 text-[#FAF6F0]"
                          )}
                        >
                          {shootStatusLabel(eff, roleTitle)}
                        </span>
                      </div>

                      {/* Card Body */}
                      <div className="flex gap-3.5 p-5">
                        <div
                          className={cn(
                            "flex w-16 shrink-0 flex-col items-center justify-center rounded-2xl py-2.5",
                            urgent
                              ? "bg-[#1C0D06] text-white shadow-xs"
                              : "bg-[#E7D6C1] text-[#1C0D06]"
                          )}
                        >
                          <span
                            className={cn(
                              "text-[10px] font-extrabold uppercase",
                              urgent ? "text-white/75" : "text-[#C48A5A]"
                            )}
                          >
                            {monthName(Number(e.date.slice(5, 7)) - 1)}
                          </span>
                          <span className="my-0.5 font-mono text-2xl font-extrabold leading-none">
                            {Number(e.date.slice(8))}
                          </span>
                          <span
                            className={cn(
                              "text-[10px] font-semibold",
                              urgent ? "text-white/80" : "text-[#6E5340]"
                            )}
                          >
                            {dayName(e.date)}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="truncate text-[16px] font-extrabold leading-tight text-[#1C0D06]">
                              {p.clientName}
                            </div>
                            {days >= 0 && days <= 5 && (
                              <span className="shrink-0 rounded-full bg-[#E7D6C1] px-2 py-0.5 font-mono text-[10.5px] font-extrabold text-[#1C0D06]">
                                {days === 0
                                  ? "Today"
                                  : days === 1
                                  ? "Tomorrow"
                                  : `In ${days}d`}
                              </span>
                            )}
                          </div>

                          <div className="mt-0.5 text-xs font-bold text-[#C48A5A]">
                            {e.name} · {dShort(e.date)}
                          </div>

                          <div className="mt-3 space-y-1.5 text-[12.5px] text-[#4A3326]">
                            {e.callTime && (
                              <div className="flex items-center gap-1.5 font-medium">
                                <Clock size={13} className="text-[#6E5340]" />
                                Call time{" "}
                                <b className="text-[#1C0D06]">{e.callTime}</b>
                              </div>
                            )}

                            {e.venue && (
                              <a
                                href={`https://www.google.com/maps/search/${encodeURIComponent(
                                  e.venue
                                )}`}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1.5 font-semibold text-[#C48A5A] hover:underline"
                              >
                                <MapPin size={13} className="shrink-0" />
                                <span className="truncate">{e.venue}</span>
                                <Navigation size={11} className="shrink-0" />
                              </a>
                            )}

                            {co.length > 0 && (
                              <div className="flex items-center gap-1.5 text-xs text-[#6E5340]">
                                <Users size={13} className="text-[#6E5340]" />
                                Co-crew: {co.join(", ")}
                              </div>
                            )}

                            {head && (
                              <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#E7D6C1] px-2.5 py-1 text-xs font-bold text-[#1C0D06]">
                                <Star
                                  size={12}
                                  className="text-[#C48A5A]"
                                  fill="currentColor"
                                />
                                Crew Head
                                {e.cashFunding
                                  ? ` · Cash ${rupee(e.cashFunding)}`
                                  : ""}
                              </div>
                            )}

                            {e.addOns?.length ? (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {e.addOns.map((a) => (
                                  <span
                                    key={a}
                                    className="rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-2 py-0.5 text-[10.5px] font-bold text-[#1C0D06]"
                                  >
                                    {a}
                                  </span>
                                ))}
                              </div>
                            ) : null}

                            {(p.clientNotes ?? []).filter(
                              (n) =>
                                !n.covered &&
                                (n.scope === "Whole event" || n.scope === e.name)
                            ).length > 0 && (
                              <div className="mt-2 space-y-1 rounded-xl border border-[#E7D6C1] bg-[#E7D6C1] p-2.5">
                                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#1C0D06]">
                                  Client Requests &amp; Notes
                                </div>
                                {(p.clientNotes ?? [])
                                  .filter(
                                    (n) =>
                                      !n.covered &&
                                      (n.scope === "Whole event" ||
                                        n.scope === e.name)
                                  )
                                  .map((n) => (
                                    <div
                                      key={n.id}
                                      className="text-xs text-[#1C0D06]"
                                    >
                                      •{" "}
                                      <span className="font-semibold">
                                        {n.text}
                                      </span>
                                      {n.important && (
                                        <span className="ml-1.5 rounded bg-[#1C0D06] px-1.5 py-0.5 text-[10px] font-bold text-[#FAF6F0]">
                                          Important
                                        </span>
                                      )}
                                    </div>
                                  ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* ==================== SHOOT-SPECIFIC STATUS UPDATER FOOTER ==================== */}
                    <div className="space-y-2.5 border-t border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3">
                      {sl.status === "tentative" ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs font-bold text-[#1C0D06]">
                            <span>Shoot Assignment Reply</span>
                            <span className="font-mono text-[#C48A5A]">
                              {rupee(sl.payout)}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                s.respondSlot(p.id, e.id, sl.id, true);
                                toast("Shoot accepted & confirmed!");
                              }}
                              className={cn(
                                CLOUDBOARD_BTN_PRIMARY,
                                "w-full justify-center"
                              )}
                            >
                              <Check size={15} />
                              <span>Accept Shoot</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDecline({ p: p.id, e: e.id, sl: sl.id })
                              }
                              className={cn(
                                CLOUDBOARD_BTN_SECONDARY,
                                "w-full justify-center"
                              )}
                            >
                              <X size={15} />
                              <span>Decline</span>
                            </button>
                          </div>
                        </div>
                      ) : eff === "raw_approved" || eff === "raw_uploaded" ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-1 font-mono font-bold text-[#1C0D06]">
                            <IndianRupee size={13} className="text-[#C48A5A]" />
                            {rupee(sl.payout)}
                          </span>
                          <span
                            className={cn(
                              "rounded-full px-2.5 py-1 text-[11px] font-extrabold",
                              eff === "raw_approved"
                                ? "bg-[#6B4A3A] text-white"
                                : "bg-[#E7D6C1] text-[#1C0D06]"
                            )}
                          >
                            {shootStatusLabel(eff, roleTitle)}
                          </span>
                          <Link
                            href="/crew/handover"
                            className="inline-flex items-center gap-1 font-bold text-[#C48A5A] hover:underline"
                          >
                            <span>View Uploads</span>
                            <ArrowRight size={12} />
                          </Link>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6E5340]">
                              Shoot Status
                            </span>

                            <select
                              aria-label="Update shoot status"
                              value={currentStageValue}
                              onChange={(evSel) => {
                                const val = evSel.target.value as
                                  | CrewShootStage
                                  | "upload_raw"
                                  | "decline";
                                if (val === "upload_raw") {
                                  router.push("/crew/handover");
                                  return;
                                }
                                if (val === "decline") {
                                  setDecline({ p: p.id, e: e.id, sl: sl.id });
                                  return;
                                }
                                s.setShootSlotStage(p.id, e.id, sl.id, val);
                                toast(
                                  `Shoot status → ${shootStatusLabel(
                                    val,
                                    roleTitle
                                  )}`
                                );
                              }}
                              className="h-8 min-w-[205px] flex-1 rounded-xl border border-[#E7D6C1] bg-white px-2.5 text-xs font-bold text-[#1C0D06] outline-none focus:border-[#C48A5A]"
                            >
                              {shootOptions.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                              {e.date >= TODAY && (
                                <option value="decline">
                                  ✕ Decline Shoot Assignment
                                </option>
                              )}
                            </select>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#6E5340]">
                            {e.date >= TODAY && eff !== "shoot_done" ? (
                              <span className="flex items-center gap-1.5 truncate">
                                <BellRing
                                  size={12}
                                  className="shrink-0 text-[#C48A5A]"
                                />
                                Reminders:{" "}
                                {reminderPlan(s.reminderRules, e.date)
                                  .filter((r) => r.offset > 0)
                                  .map((r) => dShort(r.sendOn))
                                  .join(", ") || "Scheduled"}
                              </span>
                            ) : (
                              <span className="font-mono font-bold text-[#1C0D06]">
                                Fee: {rupee(sl.payout)}
                              </span>
                            )}

                            {(eff === "shoot_done" ||
                              eff === "raw_rejected" ||
                              e.date <= TODAY) && (
                              <Link
                                href="/crew/handover"
                                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-gradient-to-r from-[#C48A5A] to-[#6B4A3A] px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs"
                              >
                                <HardDriveUpload size={12} />
                                <span>
                                  {eff === "raw_rejected"
                                    ? "Re-upload RAW"
                                    : "Upload RAW"}
                                </span>
                              </Link>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== SECTION 2: EDITING TASKS ==================== */}
      {showEditingSection && (
        <section className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E7D6C1] bg-white px-4 py-3 shadow-2xs">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#6B4A3A] text-white">
                <Clapperboard size={16} />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#1C0D06]">
                    Editing Tasks
                  </h2>
                  <span className="rounded-full bg-[#E7D6C1] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#1C0D06]">
                    {visibleTasks.length}
                  </span>
                </div>
                <p className="text-[11.5px] font-medium text-[#6E5340]">
                  Task-specific status options for Video Editing, Highlight
                  Reels, Album PDF Layout &amp; Photo Retouching
                </p>
              </div>
            </div>

            {workType === "all" && visibleTasks.length > 0 && (
              <button
                type="button"
                onClick={() => setWorkType("editing")}
                className="text-xs font-bold text-[#C48A5A] hover:underline"
              >
                Only Editing →
              </button>
            )}
          </div>

          {visibleTasks.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-[22px] border border-dashed border-[#CFC9BA] bg-white/70 p-8 text-center text-sm text-[#6E5340]">
              <Clapperboard size={24} className="text-[#C48A5A]/60" />
              <span>
                {timeline === "active"
                  ? "No active editing tasks assigned right now."
                  : "No completed editing tasks yet."}
              </span>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {visibleTasks.map((t) => {
                const p = s.projects.find((x) => x.id === t.projectId);
                const ev = p?.events.find((e) => e.id === t.eventId);
                const overdue = t.due && t.due < TODAY && t.status !== "done";
                const soon = t.due && !overdue && t.due <= addDays(TODAY, 1);
                const openC = s.proofComments.filter(
                  (c) => c.taskId === t.id && !c.resolved
                ).length;
                const pct = Math.min(
                  100,
                  Math.round(
                    (t.unitsDone.length / Math.max(1, t.unitsTotal)) * 100
                  )
                );
                const isAlbum = t.kind === "album";
                const isVideoOrHighlight =
                  t.kind === "video" || t.kind === "highlight";
                const kindBadgeLabel = editingKindTitle(t.kind);
                const liveStatusText = editingTaskStatusLabel(t, openC);
                const statusOptions = editingSelectableOptions(t, openC);
                const locked =
                  t.status === "done" ||
                  (t.status === "ready" && !!t.sentToClientAt);
                const hasOutput = hasTaskOutput(t);
                const isPhotoSelectionTask =
                  isAlbum ||
                  t.kind === "photo" ||
                  t.kind === "retouch" ||
                  t.kind === "frame";

                const statusFieldPrefix = isAlbum
                  ? "Album Status"
                  : t.kind === "highlight"
                  ? "Highlight Status"
                  : t.kind === "video"
                  ? "Video Status"
                  : "Task Status";

                return (
                  <div
                    key={t.id}
                    className="flex flex-col justify-between overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.10)] transition hover:-translate-y-0.5 hover:border-[#C48A5A]"
                  >
                    <div>
                      {/* UNMISTAKABLE EDITING TOP RIBBON WITH KIND + TASK-SPECIFIC LIVE STATUS */}
                      <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-[#C48A5A] to-[#C48A5A] px-4 py-2.5 text-white">
                        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1C0D06] px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wider text-[#FAF6F0]">
                          {isAlbum ? (
                            <BookOpen size={12} />
                          ) : isVideoOrHighlight ? (
                            <Film size={12} />
                          ) : (
                            <ImageIcon size={12} />
                          )}
                          {kindBadgeLabel}
                        </span>

                        <span className="truncate rounded-full bg-white/20 px-2.5 py-0.5 text-[10.5px] font-extrabold text-white">
                          {liveStatusText}
                        </span>
                      </div>

                      <Link href={`/crew/tasks/${t.id}`} className="block p-5">
                        <div className="flex items-start gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-[16px] font-extrabold leading-snug text-[#1C0D06] hover:text-[#C48A5A]">
                              {t.title}
                            </div>
                            <div className="mt-0.5 text-xs font-semibold text-[#6E5340]">
                              {p?.clientName}
                              {ev ? ` · ${ev.name} · ${dShort(ev.date)}` : ""}
                            </div>
                            <div className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-[#E7D6C1] px-2.5 py-1 text-[11.5px] font-bold text-[#1C0D06]">
                              {isAlbum
                                ? "Download selected photos → upload album PDF"
                                : isVideoOrHighlight
                                ? "Download RAW footage → upload edited video"
                                : "Download source photos → upload final files"}
                            </div>
                          </div>
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E7D6C1] text-[#C48A5A]">
                            <ChevronRight size={16} />
                          </span>
                        </div>

                        {t.status === "upcoming" && !t.mediaAccess ? (
                          <p className="mt-3.5 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 py-2 text-xs font-medium text-[#6E5340]">
                            {isAlbum
                              ? "Waiting for client photo selection / shared folder."
                              : `Waiting for shoot RAW footage ${
                                  ev
                                    ? `(around ${dShort(addDays(ev.date, 1))})`
                                    : "(after event shoot)"
                                }.`}{" "}
                            You can still update status below once files arrive.
                          </p>
                        ) : (
                          <div className="mt-4 space-y-1.5">
                            <div className="flex items-center justify-between text-xs font-medium text-[#6E5340]">
                              <span>
                                {isAlbum
                                  ? "Album Sheets Progress"
                                  : isVideoOrHighlight
                                  ? "Video Progress"
                                  : "Units Progress"}
                              </span>
                              <span className="font-mono font-bold text-[#1C0D06] tabular">
                                {t.unitsDone.length}/{t.unitsTotal}{" "}
                                {t.unitLabel.toLowerCase()}s
                              </span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-[#E7D6C1]">
                              <div
                                className="h-full rounded-full bg-[#6B4A3A] transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        )}

                        <div className="mt-3.5 flex flex-wrap items-center gap-2">
                          {openC > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#1C0D06] px-2.5 py-0.5 text-[11px] font-extrabold text-[#FAF6F0]">
                              <MessageSquare size={11} />
                              {openC} correction{openC > 1 ? "s" : ""}
                            </span>
                          )}
                          {hasOutput && t.status !== "done" && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#E7D6C1] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1C0D06]">
                              <Check size={11} className="text-[#C48A5A]" />
                              {t.pdfKey
                                ? "PDF Uploaded"
                                : t.videoKey
                                ? "Video Uploaded"
                                : "Output Linked"}
                            </span>
                          )}
                          {t.due && (
                            <span
                              className={cn(
                                "ml-auto rounded-full px-2.5 py-0.5 font-mono text-xs font-bold",
                                overdue
                                  ? "bg-[#1C0D06] text-[#FAF6F0]"
                                  : soon
                                  ? "bg-[#E7D6C1] text-[#1C0D06]"
                                  : "text-[#6E5340]"
                              )}
                            >
                              {overdue
                                ? "Overdue · "
                                : soon
                                ? "Due soon · "
                                : "Due "}
                              {dShort(t.due)}
                            </span>
                          )}
                        </div>
                      </Link>
                    </div>

                    {/* ==================== TASK-SPECIFIC EDITING STATUS UPDATER FOOTER ==================== */}
                    <div className="space-y-2.5 border-t border-[#E7D6C1] bg-[#FAF6F0] px-4 py-3">
                      {!locked ? (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#6E5340]">
                              {statusFieldPrefix}
                            </span>

                            <select
                              aria-label={`Update ${statusFieldPrefix}`}
                              value={t.status}
                              onChange={(e) => {
                                const nextSt = e.target.value as TaskStatus;
                                if (nextSt === "ready" && !hasOutput) {
                                  toast(
                                    isAlbum
                                      ? "Open Workspace & upload the Album PDF first, then mark Completed"
                                      : "Open Workspace & upload the Edited Video first, then mark Completed",
                                    "bad"
                                  );
                                  router.push(`/crew/tasks/${t.id}`);
                                  return;
                                }
                                const err = s.setTaskStatus(t.id, nextSt);
                                if (err) toast(err, "bad");
                                else
                                  toast(
                                    `${t.title} → ${editingTaskStatusLabel(
                                      { ...t, status: nextSt },
                                      openC
                                    )}`
                                  );
                              }}
                              className="h-8 min-w-[200px] flex-1 rounded-xl border border-[#E7D6C1] bg-white px-2.5 text-xs font-bold text-[#1C0D06] outline-none focus:border-[#C48A5A]"
                            >
                              {statusOptions.map((opt) => (
                                <option
                                  key={opt.value}
                                  value={opt.value}
                                  disabled={opt.disabled}
                                >
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                            {isPhotoSelectionTask ? (
                              <button
                                type="button"
                                onClick={() => setOpenSelectionTaskId(t.id)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#6B4A3A] px-3 py-1.5 text-xs font-extrabold text-white shadow-2xs transition hover:bg-[#5B3E30]"
                              >
                                <Eye size={13} />
                                <span>Open Client Selection</span>
                              </button>
                            ) : (
                              <span className="truncate font-medium text-[#6E5340]">
                                {openC > 0
                                  ? `Resolve ${openC} client correction(s)`
                                  : hasOutput
                                  ? "Output attached — ready to submit"
                                  : "Open workspace to download & upload"}
                              </span>
                            )}
                            <Link
                              href={`/crew/tasks/${t.id}`}
                              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#1C0D06] px-3 py-1.5 text-xs font-bold text-[#FAF6F0] transition hover:bg-[#6B4A3A] hover:text-white"
                            >
                              <span>Open Workspace</span>
                              <ArrowRight size={12} />
                            </Link>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-[#1C0D06]">
                            {liveStatusText}
                          </span>
                          <div className="flex items-center gap-2">
                            {isPhotoSelectionTask && (
                              <button
                                type="button"
                                onClick={() => setOpenSelectionTaskId(t.id)}
                                className="inline-flex items-center gap-1 rounded-xl bg-[#6B4A3A] px-2.5 py-1 text-[11px] font-extrabold text-white"
                              >
                                <Eye size={12} /> Open
                              </button>
                            )}
                            <Link
                              href={`/crew/tasks/${t.id}`}
                              className="inline-flex items-center gap-1 font-bold text-[#C48A5A] hover:underline"
                            >
                              <span>View Details</span>
                              <ArrowRight size={12} />
                            </Link>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <Confirm
        open={!!decline}
        onClose={() => setDecline(null)}
        danger
        title="Decline this shoot?"
        text="The studio will be notified and assign someone else."
        confirmLabel="Decline"
        onConfirm={() => {
          if (decline) {
            s.respondSlot(decline.p, decline.e, decline.sl, false);
            toast("Declined — studio notified");
          }
        }}
      />

      {openSelectionTaskId && (
        <TaskClientSelectionModal
          taskId={openSelectionTaskId}
          memberId={me.id}
          onClose={() => setOpenSelectionTaskId(null)}
        />
      )}
    </div>
  );
}

export default function CrewShootsAndTasksPage() {
  return (
    <React.Suspense
      fallback={
        <div className="rounded-[24px] border border-[#E7D6C1] bg-white p-8 text-center text-sm font-semibold text-[#6E5340]">
          Loading Shoots &amp; Tasks…
        </div>
      }
    >
      <CrewShootsAndTasksInner />
    </React.Suspense>
  );
}

"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Search,
  Film,
  Send,
  ExternalLink,
  AlertTriangle,
  MessageSquareWarning,
  CalendarClock,
  HardDriveUpload,
  PlayCircle,
  Undo2,
  CheckCheck,
  FolderOpen,
  Plus,
  MoreHorizontal,
  ChevronRight,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { taskStatus } from "@/lib/meta";
import { TODAY, addDays, cn, dShort, uid } from "@/lib/format";
import {
  COLUMNS,
  POST_TYPES,
  columnOf,
  roundsUsed,
  typeForKind,
  type PostType,
} from "@/lib/post";
import type { DeliverableKind, Task, TaskStatus } from "@/lib/types";
import {
  Avatar,
  Badge,
  Button,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  toast,
} from "@/components/ui";
import { EditorPicker } from "@/components/post/editor-picker";
import { TaskDetail } from "@/components/post/task-detail";
import { AlbumTemplateLibrary } from "@/components/post/album-templates";
import { DeadlinePlan } from "@/components/post/deadline-plan";
import {
  PostProductionNav,
  CloudboardPostHeader,
  PostAvatarCluster,
  CloudboardPillTabs,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/post-production-nav";
import {
  OmniPrismMark,
  OmniStageRingIcon,
  OmniCirclePlusIcon,
} from "@/components/omni-icons";

const NEXT: Record<string, string> = {
  upcoming: "Wait for the shoot and the footage.",
  to_edit: "Editor starts editing.",
  editing: "Editor uploads the finished file.",
  internal: "You: approve & send to the client, or send it back.",
  sent: "Waiting for the client to approve or ask for changes.",
  changes: "Editor fixes the corrections and sends a new version.",
  approved: "Mark Done once it is delivered.",
  done: "Finished.",
};
type Tab = "board" | "templates" | "plan";

export default function PostProductionPage() {
  return (
    <React.Suspense fallback={null}>
      <Inner />
    </React.Suspense>
  );
}

/** Ch 10.4 editing board — Upcoming → To edit → Editing → Internal review → Sent to client → Changes → Approved → Done. */
function Inner() {
  const s = useStore();
  const qs = useSearchParams();
  const [tab, setTab] = React.useState<Tab>(
    (["board", "templates", "plan"].includes(qs.get("tab") ?? "")
      ? qs.get("tab")
      : "board") as Tab
  );
  React.useEffect(() => {
    const t = qs.get("tab") ?? "";
    if (["board", "templates", "plan"].includes(t)) {
      setTab(t as Tab);
    } else {
      setTab("board");
    }
  }, [qs]);

  const [q, setQ] = React.useState("");
  const [editor, setEditor] = React.useState("all");
  const [type, setType] = React.useState<PostType | "all">("all");
  const [detail, setDetail] = React.useState<string | null>(null);
  const [pick, setPick] = React.useState<string | null>(null);
  const [view, setView] = React.useState<"list" | "board" | "table">("board");
  const [only, setOnly] = React.useState<string>("all");
  const [back, setBack] = React.useState<{ id: string; note: string } | null>(
    null
  );
  const [addOpen, setAddOpen] = React.useState(false);
  const [customEditorName, setCustomEditorName] = React.useState("");
  const [newTask, setNewTask] = React.useState<{
    projectId: string;
    title: string;
    kind: DeliverableKind;
    editorId: string;
    status: TaskStatus;
    unitsTotal: number;
    unitLabel: string;
    due: string;
    sourceLink: string;
  }>({
    projectId: "",
    title: "",
    kind: "photo",
    editorId: "",
    status: "to_edit",
    unitsTotal: 1,
    unitLabel: "deliverable",
    due: addDays(TODAY, 7),
    sourceLink: "",
  });

  const projects = new Map(s.projects.map((p) => [p.id, p]));
  const activeProjects = s.projects.filter(
    (p) => p.state === "active" && p.stage !== "cancelled"
  );
  const list = s.tasks.filter((t) => {
    const p = projects.get(t.projectId);
    if (!p || p.state === "archived") return false;
    if (
      editor !== "all" &&
      (editor === "none" ? !!t.editorId : t.editorId !== editor)
    )
      return false;
    if (type !== "all" && typeForKind(t.kind) !== type) return false;
    return (
      !q ||
      t.title.toLowerCase().includes(q.toLowerCase()) ||
      p.clientName.toLowerCase().includes(q.toLowerCase())
    );
  });

  const editors = s.members.filter(
    (m) => (m.isEditor || m.isCrew) && m.status !== "inactive"
  );

  const lateFootage = list.filter(
    (t) => t.status === "upcoming" && t.footageAlerted
  );
  const pickTask = s.tasks.find((t) => t.id === pick);
  const detailTask = s.tasks.find((t) => t.id === detail) ?? null;

  const openDeliverablesCount = list.filter((t) => t.status !== "done").length;
  const doneDeliverablesCount = list.filter((t) => t.status === "done").length;
  const internalReviewCount = list.filter(
    (t) => columnOf(t) === "internal"
  ).length;
  const changesCount = list.filter((t) => columnOf(t) === "changes").length;
  const unassignedCount = list.filter(
    (t) => !t.editorId && t.status !== "done"
  ).length;
  const sentToClientCount = list.filter((t) => columnOf(t) === "sent").length;

  const handleCreateTask = () => {
    const projId = newTask.projectId || activeProjects[0]?.id;
    if (!projId || !newTask.title.trim()) {
      toast("Select a project and enter task title", "bad");
      return;
    }
    const targetProj = s.projects.find((p) => p.id === projId);
    const evId = targetProj?.events[0]?.id;
    let resolvedEditorId = newTask.editorId || undefined;
    if (newTask.editorId === "__custom__" && customEditorName.trim()) {
      const mId = uid("m");
      s.upsert("members", {
        id: mId,
        name: customEditorName.trim(),
        phone: "",
        type: "production",
        roleLabel: "Editor",
        accessRole: "freelancer",
        status: "active",
        external: true,
        isCrew: false,
        isEditor: true,
        capacity: 2,
        crewRoleIds: [],
        postAmount: 4000,
      });
      resolvedEditorId = mId;
    }
    const taskId = uid("tk");
    s.upsert("tasks", {
      id: taskId,
      projectId: projId,
      eventId: evId,
      title: newTask.title.trim(),
      kind: newTask.kind,
      editorId: resolvedEditorId,
      status: newTask.status,
      start: TODAY,
      due: newTask.due || addDays(TODAY, 7),
      unitsTotal: Math.max(1, Number(newTask.unitsTotal) || 1),
      unitLabel: newTask.unitLabel || "unit",
      unitsDone: [],
      approvedUnits: [],
      sourceLink: newTask.sourceLink.trim() || undefined,
      footageLinks: newTask.sourceLink.trim()
        ? [newTask.sourceLink.trim()]
        : undefined,
      version: 1,
    });
    toast(`Editing task "${newTask.title.trim()}" added to board`);
    setAddOpen(false);
    setCustomEditorName("");
    setNewTask({
      projectId: projId,
      title: "",
      kind: "photo",
      editorId: "",
      status: "to_edit",
      unitsTotal: 1,
      unitLabel: "deliverable",
      due: addDays(TODAY, 7),
      sourceLink: "",
    });
  };

  const CardFor = ({ t }: { t: Task }) => {
    const p = projects.get(t.projectId)!;
    const ev = p.events.find((e) => e.id === t.eventId);
    const ed = s.members.find((m) => m.id === t.editorId);
    const col = columnOf(t);
    const step = COLUMNS.findIndex((c) => c.key === col);
    const overdue = t.due && t.due < TODAY && t.status !== "done";
    const src = t.footageLinks?.[0] ?? t.sourceLink;
    const tp = s.albumTemplates.find((x) => x.id === t.albumTemplateId);

    const pctStep = Math.round(((Math.max(0, step) + 1) / Math.max(1, COLUMNS.length)) * 100);
    const segColors = [
      "#7C3AED", "#8B5CF6", "#9333EA", "#A855F7", "#C026D3",
      "#D946EF", "#EC4899", "#F43F5E", "#FB7185", "#F97316",
      "#FB923C", "#F59E0B", "#FBBF24", "#FCD34D",
    ];
    const filledSegs = Math.max(1, Math.round((pctStep / 100) * 14));
    const kindChip =
      t.kind === "album"
        ? "bg-[#FCE7F3] text-[#9D174D] dark:bg-pink-500/20 dark:text-pink-200"
        : t.kind === "video" || t.kind === "highlight"
          ? "bg-[#EDE9FE] text-[#5B21B6] dark:bg-violet-500/20 dark:text-violet-200"
          : t.kind === "photo"
            ? "bg-[#DCFCE7] text-[#166534] dark:bg-emerald-500/20 dark:text-emerald-200"
            : "bg-[#FEF3C7] text-[#92400E] dark:bg-amber-500/20 dark:text-amber-200";

    return (
      <div className="group space-y-3 rounded-[20px] border border-black/[0.06] bg-white p-4 text-[var(--omni-ink)] shadow-[0_8px_24px_-12px_rgba(17,19,24,0.1)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-12px_rgba(124,58,237,0.16)] dark:border-white/10 dark:bg-[#171B26]">
        <div className="flex items-center justify-between gap-2">
          <span className={cn("rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize", kindChip)}>
            {t.kind}
          </span>
          <span className="shrink-0 rounded-full bg-black/[0.05] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--omni-muted)] dark:bg-white/10">
            v{t.version}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setDetail(t.id)}
          className="block text-left text-[14.5px] font-bold leading-snug tracking-[-0.01em] text-[var(--omni-ink)] transition hover:text-[#7C3AED]"
        >
          {t.title}
        </button>

        {/* Omni 14-Segment Violet→Pink→Amber Pill Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-[var(--omni-muted)]">
            <span>Progress</span>
            <span className="font-mono font-bold text-[var(--omni-ink)] tabular">{pctStep}%</span>
          </div>
          <div className="flex items-center gap-[3px]">
            {Array.from({ length: 14 }, (_, i) => (
              <span
                key={i}
                className="h-2.5 flex-1 rounded-full transition-colors"
                style={{
                  backgroundColor:
                    i < filledSegs ? segColors[i] : "rgba(17, 19, 24, 0.08)",
                }}
              />
            ))}
          </div>
        </div>

        <div className="text-xs font-medium text-[var(--omni-muted)]">
          <Link
            href={`/projects/${p.id}?tab=post_production`}
            className="font-semibold text-[var(--omni-ink)] hover:text-[#8D1FE4]"
          >
            {p.clientName}
          </Link>
          {ev ? ` · ${ev.name} ${dShort(ev.date)}` : ""}
        </div>

        <div className="flex items-center gap-2 text-xs">
          {ed ? (
            <button
              type="button"
              onClick={() => setPick(t.id)}
              className="flex items-center gap-1.5 font-semibold text-[var(--omni-ink)] hover:text-[#8D1FE4]"
              title="Change editor"
            >
              <Avatar name={ed.name} size={22} />
              <span>{ed.name}</span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[9.5px] font-semibold",
                  ed.external
                    ? "bg-[#FDF2E4] text-[#B45309]"
                    : "bg-[#111318]/8 text-[var(--omni-ink)]"
                )}
              >
                {ed.external ? "Freelancer" : "In-house"}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPick(t.id)}
              className="font-semibold text-[#B45309] underline decoration-dotted hover:text-[#8D1FE4]"
            >
              No editor — choose
            </button>
          )}
          {t.due && (
            <span
              className={cn(
                "ml-auto inline-flex items-center gap-1 font-mono text-[11px]",
                overdue ? "font-bold text-rose-600" : "text-[var(--omni-muted)]"
              )}
            >
              <CalendarClock size={12} />
              {dShort(t.due)}
            </span>
          )}
        </div>

        {t.status === "upcoming" && ev && (
          <div
            className={cn(
              "flex items-center gap-1 text-[11.5px] font-medium",
              t.footageAlerted ? "text-rose-600" : "text-[var(--omni-muted)]"
            )}
          >
            {t.footageAlerted ? (
              <AlertTriangle size={12} />
            ) : (
              <HardDriveUpload size={12} />
            )}
            {t.footageAlerted
              ? "No footage uploaded yet"
              : `Footage arrives ${dShort(addDays(ev.date, 1))}`}
          </div>
        )}

        {t.kind === "album" && t.status !== "done" && (
          <div className="text-[11.5px] text-[var(--omni-muted)]">
            Template:{" "}
            {tp ? (
              <b className="text-[var(--omni-ink)]">{tp.code}</b>
            ) : (
              <span className="font-semibold text-[#B45309]">not set</span>
            )}
          </div>
        )}

        {t.internalNote && col === "editing" && (
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/80 px-2.5 py-1.5 text-[11.5px] text-amber-800">
            Internal note: {t.internalNote}
          </div>
        )}

        {t.status === "changes" && t.clientComment && (
          <div className="flex items-start gap-1.5 rounded-xl border border-rose-200/80 bg-rose-50/80 px-2.5 py-1.5 text-[11.5px] text-rose-700">
            <MessageSquareWarning size={12} className="mt-0.5 shrink-0" />“
            {t.clientComment}”
          </div>
        )}

        {t.extraRound && (
          <Badge tone="bad">
            Beyond {s.business.freeRounds ?? 2} free rounds
          </Badge>
        )}

        {roundsUsed(t) > 0 && !t.extraRound && (
          <div className="text-[11px] font-medium text-[var(--omni-muted)]">
            Correction round {roundsUsed(t)} of {s.business.freeRounds ?? 2}{" "}
            free
          </div>
        )}

        <div className="rounded-xl border border-white/75 bg-white/55 px-3 py-2 text-[11.5px] backdrop-blur-md">
          <b className="text-[var(--omni-ink)]">Next:</b>{" "}
          <span className="text-[var(--omni-muted)]">{NEXT[col]}</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="omni-pill inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--omni-ink)] tabular">
              <FolderOpen size={11} className="text-[#6D28D9]" />
              {String((t.footageLinks?.length ?? (src ? 1 : 0)) + (t.outputLink ? 1 : 0)).padStart(2, "0")}
            </span>
            <span className="omni-pill inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--omni-ink)] tabular">
              <MessageSquareWarning size={11} className="text-[#D97706]" />
              {String(roundsUsed(t)).padStart(2, "0")}
            </span>
            {src && (
              <a
                href={src.startsWith("http") ? src : undefined}
                target="_blank"
                rel="noreferrer"
                className="omni-pill inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-[var(--omni-ink)] hover:border-[#6D28D9]/40"
              >
                <FolderOpen size={11} />
                Source folder
              </a>
            )}
            {t.outputLink && (
              <a
                href={t.outputLink}
                target="_blank"
                rel="noreferrer"
                className="omni-pill inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-[var(--omni-ink)] hover:border-[#6D28D9]/40"
              >
                <ExternalLink size={11} />
                Edited
              </a>
            )}
          </div>

          <select
            value={t.status}
            onChange={(ev) => {
              const st = ev.target.value as TaskStatus;
              s.patch("tasks", t.id, {
                status: st,
                ...(st === "ready"
                  ? {
                    outputLink:
                      t.outputLink ||
                      "https://drive.google.com/drive/folders/edited-output",
                  }
                  : {}),
              });
              toast(`Moved "${t.title}" to ${taskStatus[st]?.label ?? st}`);
            }}
            className="h-7 rounded-full border border-white/80 bg-white/70 px-2.5 text-[11px] font-semibold text-[var(--omni-ink)] outline-none focus:border-[#8D1FE4]/50"
            title="Move task stage"
          >
            <option value="upcoming">Upcoming</option>
            <option value="to_edit">To Edit</option>
            <option value="editing">Editing</option>
            <option value="ready">Internal Review</option>
            <option value="changes">Changes</option>
            <option value="done">Done</option>
          </select>
        </div>

        {col === "internal" && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => {
                const e = s.sendToClient(t.id);
                if (e) return toast(e, "bad");
                toast("Approved — WhatsApp link sent to client");
              }}
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              <Send size={13} />
              <span>Approve &amp; send</span>
            </button>
            <button
              type="button"
              onClick={() => setBack({ id: t.id, note: "" })}
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              <Undo2 size={13} />
              <span>Send back</span>
            </button>
          </div>
        )}

        {col === "sent" && (
          <Badge tone="violet">
            With client since {dShort(t.sentToClientAt!.slice(0, 10))}
          </Badge>
        )}

        {col === "approved" && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <Badge tone="ok">
              v{t.approvedVersion ?? t.version}
              {t.approvedAt ? ` · ${dShort(t.approvedAt.slice(0, 10))}` : ""}
            </Badge>
            <button
              type="button"
              onClick={() => {
                s.closeTask(t.id);
                toast("Marked Done");
              }}
              className={CLOUDBOARD_BTN_SECONDARY}
            >
              <CheckCheck size={13} />
              <span>Mark Done</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const headerConfig =
    tab === "templates"
      ? {
        title: "Album Templates",
        subtitle: `${s.albumTemplates.length} studio album designs · upload PDFs or layout previews for client album tasks`,
        breadcrumb: "Album templates",
        count: s.albumTemplates.length,
      }
      : tab === "plan"
        ? {
          title: "Post-Production Deadline Plan",
          subtitle:
            "Default turnaround days after last event day (D), free revision rounds, and per-project deadline overrides",
          breadcrumb: "Deadline plan",
          count: activeProjects.length,
        }
        : {
          title: "Post-Production — Editing Board",
          subtitle: `${openDeliverablesCount} open deliverables · allocate editors early or after the shoot, approve cuts, and send client links`,
          breadcrumb: "Editing board",
          count: openDeliverablesCount,
        };

  return (
    <div className="omni-surface min-h-screen pb-10 text-[var(--omni-ink)]">
      <CloudboardPostHeader
        title={headerConfig.title}
        subtitle={headerConfig.subtitle}
        breadcrumbLabel={headerConfig.breadcrumb}
        breadcrumbCount={headerConfig.count}
        icon={<OmniPrismMark size={18} />}
        actions={
          tab === "board" ? (
            <button
              type="button"
              onClick={() => {
                setNewTask((prev) => ({
                  ...prev,
                  projectId: prev.projectId || activeProjects[0]?.id || "",
                }));
                setAddOpen(true);
              }}
              className="omni-btn-dark inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
            >
              <Plus size={15} />
              <span>Add Editing Task</span>
            </button>
          ) : undefined
        }
      />

      <div className="space-y-6 px-5 pt-5 sm:px-8">
        <PostProductionNav />

        {tab === "templates" && <AlbumTemplateLibrary />}
        {tab === "plan" && <DeadlinePlan />}

        {tab === "board" && (
          <>
            {/* 1. Omni Frosted 4-Tile Summary Strip */}
            <section className="space-y-3">
              {only !== "all" && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setOnly("all")}
                    className="omni-pill rounded-full px-3.5 py-1 text-xs font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/40"
                  >
                    Show all ({list.length})
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
                {[
                  {
                    id: "internal",
                    label: "Waiting for review",
                    hint: "Approve & send",
                    count: internalReviewCount,
                    icon: CheckCheck,
                    chip: "bg-[#EFE7FA] text-[#7C3AED]",
                  },
                  {
                    id: "changes",
                    label: "Client changes",
                    hint: "Needs revision",
                    count: changesCount,
                    icon: MessageSquareWarning,
                    chip: "bg-[#FEECEB] text-[#E11D48]",
                  },
                  {
                    id: "none",
                    label: "No editor",
                    hint: "Assign editor",
                    count: unassignedCount,
                    icon: AlertTriangle,
                    chip: "bg-[#FDF2E4] text-[#B45309]",
                  },
                  {
                    id: "sent",
                    label: "With client",
                    hint: `${doneDeliverablesCount} done`,
                    count: sentToClientCount,
                    icon: Send,
                    chip: "bg-[#E3F7ED] text-[#0F766E]",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = only === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setOnly(active ? "all" : item.id)}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-[22px] border px-4 py-3.5 text-left shadow-[0_8px_24px_-14px_rgba(17,19,24,0.12)] transition-all duration-150",
                        active
                          ? "border-[#111318] bg-[#111318] text-white -translate-y-0.5"
                          : "border-black/[0.06] bg-white text-[var(--omni-ink)] hover:-translate-y-0.5 dark:border-white/10 dark:bg-[#171B26]"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                            active ? "bg-white/15 text-white" : item.chip
                          )}
                        >
                          <Icon size={17} />
                        </span>
                        <div className="min-w-0">
                          <div
                            className={cn(
                              "truncate text-[13.5px] font-semibold leading-tight",
                              active ? "text-white" : "text-[var(--omni-ink)]"
                            )}
                          >
                            {item.label}
                          </div>
                          <div
                            className={cn(
                              "mt-0.5 truncate text-[11px] font-medium",
                              active ? "text-white/70" : "text-[var(--omni-muted)]"
                            )}
                          >
                            {item.hint}
                          </div>
                        </div>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 font-mono text-xl font-semibold tabular",
                          active ? "text-white" : "text-[var(--omni-ink)]"
                        )}
                      >
                        {item.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. Transparent Top Filter Strip + Crisp White Controls */}
            <div className="space-y-3.5 bg-transparent py-1">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CloudboardPillTabs<"list" | "board" | "table">
                  value={view}
                  onChange={setView}
                  tabs={[
                    {
                      value: "list",
                      label: "Stage List",
                      count: list.length,
                    },
                    {
                      value: "board",
                      label: "Kanban Board",
                      count: COLUMNS.length,
                    },
                    {
                      value: "table",
                      label: "Table View",
                      count: list.length,
                    },
                  ]}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-56 sm:w-64">
                    <Search
                      size={15}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--omni-muted)]"
                    />
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Search client or deliverable…"
                      className="h-10 w-full rounded-full border pl-9 pr-4 text-xs font-medium outline-none"
                    />
                  </div>

                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as PostType | "all")}
                    className="h-10 rounded-full border px-3.5 text-xs font-semibold outline-none"
                  >
                    <option value="all">All types</option>
                    {POST_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label} work
                      </option>
                    ))}
                  </select>

                  <select
                    value={editor}
                    onChange={(e) => setEditor(e.target.value)}
                    className="h-10 rounded-full border px-3.5 text-xs font-semibold outline-none"
                  >
                    <option value="all">All editors</option>
                    <option value="none">Not allocated</option>
                    {editors.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Interactive 8-Stage Post-Production Pipeline Filter Chips */}
              <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--omni-line)] pt-3.5">
                <button
                  type="button"
                  onClick={() => setOnly("all")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition",
                    only === "all"
                      ? "omni-btn-dark"
                      : "omni-pill text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
                  )}
                >
                  <span>All Stages</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-bold",
                      only === "all"
                        ? "bg-white/20 text-white"
                        : "bg-black/5 text-[var(--omni-ink)]"
                    )}
                  >
                    {list.length}
                  </span>
                </button>

                {COLUMNS.map((c, idx) => {
                  const cnt = list.filter((t) => columnOf(t) === c.key).length;
                  const active = only === c.key;
                  return (
                    <React.Fragment key={c.key}>
                      {idx > 0 && (
                        <ChevronRight
                          size={12}
                          className="hidden text-[var(--omni-subtle)] xl:inline"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setOnly(active ? "all" : c.key)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition",
                          active
                            ? "omni-btn-dark font-semibold"
                            : "omni-pill text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
                        )}
                      >
                        <span>{c.label}</span>
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular",
                            active
                              ? "bg-white/20 text-white"
                              : "bg-black/5 text-[var(--omni-ink)]"
                          )}
                        >
                          {cnt}
                        </span>
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>

              {lateFootage.length > 0 && (
                <div className="flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                  <AlertTriangle size={15} className="shrink-0 text-rose-600" />
                  <span>
                    {lateFootage.length} shoot
                    {lateFootage.length > 1 ? "s are" : " is"} done but no
                    footage link was uploaded yet, so the editor is waiting.
                  </span>
                </div>
              )}
            </div>

            {/* 3. Deliverables Board / Stage List / Table */}
            {(() => {
              const shown = list.filter((t) =>
                only === "all"
                  ? true
                  : only === "none"
                    ? !t.editorId && t.status !== "done"
                    : columnOf(t) === only
              );

              if (view === "table") {
                return (
                  <div className="omni-card overflow-hidden rounded-[24px]">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[780px] text-left text-sm">
                        <thead>
                          <tr className="border-b border-[var(--omni-line)] bg-white/45 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                            <th className="py-3.5 pl-5 pr-4">
                              Deliverable / Client
                            </th>
                            <th className="py-3.5 pr-4">Editor</th>
                            <th className="py-3.5 pr-4">Due Date</th>
                            <th className="py-3.5 pr-4">Stage / Version</th>
                            <th className="py-3.5 pr-5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--omni-line)]">
                          {shown.length === 0 ? (
                            <tr>
                              <td
                                colSpan={5}
                                className="py-10 text-center text-xs font-medium text-[var(--omni-muted)]"
                              >
                                No deliverables match your filters.
                              </td>
                            </tr>
                          ) : (
                            shown.map((t) => {
                              const p = projects.get(t.projectId)!;
                              const ed = s.members.find(
                                (m) => m.id === t.editorId
                              );
                              return (
                                <tr
                                  key={t.id}
                                  onClick={() => setDetail(t.id)}
                                  className="group cursor-pointer transition hover:bg-white/60"
                                >
                                  <td className="py-3.5 pl-5 pr-4">
                                    <div className="flex items-center gap-3">
                                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#111318] text-xs font-semibold text-white shadow-xs">
                                        {t.kind.charAt(0).toUpperCase()}
                                      </span>
                                      <div className="min-w-0">
                                        <div className="truncate text-[13.5px] font-semibold text-[var(--omni-ink)] group-hover:text-[#8D1FE4]">
                                          {t.title}
                                        </div>
                                        <div className="text-[11px] font-medium text-[var(--omni-muted)]">
                                          {p.clientName} · {p.number}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td
                                    className="py-3.5 pr-4"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {ed ? (
                                      <button
                                        type="button"
                                        onClick={() => setPick(t.id)}
                                        className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--omni-ink)] hover:text-[#8D1FE4]"
                                      >
                                        <PostAvatarCluster names={[ed.name]} />
                                        <span>{ed.name}</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setPick(t.id)}
                                        className="omni-pill rounded-full px-3 py-1 text-[11px] font-semibold text-[var(--omni-ink)] hover:border-[#8D1FE4]/40"
                                      >
                                        Assign Editor
                                      </button>
                                    )}
                                  </td>
                                  <td className="py-3.5 pr-4 font-mono text-[12.5px] font-medium text-[var(--omni-muted)]">
                                    {t.due ? dShort(t.due) : "—"}
                                  </td>
                                  <td
                                    className="py-3.5 pr-4"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <div className="flex items-center gap-2">
                                      <select
                                        value={t.status}
                                        onChange={(ev) => {
                                          const st = ev.target
                                            .value as TaskStatus;
                                          s.patch("tasks", t.id, {
                                            status: st,
                                          });
                                          toast(
                                            `Moved "${t.title}" to ${taskStatus[st]?.label ?? st
                                            }`
                                          );
                                        }}
                                        className="h-8 rounded-full border border-white/80 bg-white/70 px-3 text-xs font-semibold text-[var(--omni-ink)] outline-none"
                                      >
                                        <option value="upcoming">
                                          Upcoming
                                        </option>
                                        <option value="to_edit">To Edit</option>
                                        <option value="editing">Editing</option>
                                        <option value="ready">
                                          Internal Review
                                        </option>
                                        <option value="changes">Changes</option>
                                        <option value="done">Done</option>
                                      </select>
                                      <span className="rounded-full bg-[#111318]/8 px-2 py-0.5 font-mono text-[10.5px] font-bold text-[var(--omni-ink)]">
                                        v{t.version}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="py-3.5 pr-5 text-right">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setDetail(t.id);
                                      }}
                                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--omni-muted)] hover:bg-white/80 hover:text-[var(--omni-ink)]"
                                    >
                                      <MoreHorizontal size={16} />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              }

              if (view === "list")
                return (
                  <div className="space-y-5">
                    {shown.length === 0 && (
                      <div className="omni-card rounded-[24px] p-10 text-center text-sm text-[var(--omni-muted)]">
                        No deliverables to show. Click{" "}
                        <b className="text-[var(--omni-ink)]">+ Add Editing Task</b>{" "}
                        above or add deliverables in a project.
                      </div>
                    )}
                    {COLUMNS.filter((c) =>
                      shown.some((t) => columnOf(t) === c.key)
                    ).map((c) => (
                      <section
                        key={c.key}
                        className="omni-col rounded-[24px] p-4 sm:p-5"
                      >
                        <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
                          <Badge
                            tone={
                              c.key === "done" || c.key === "approved"
                                ? "ok"
                                : c.key === "changes"
                                  ? "bad"
                                  : c.key === "internal" || c.key === "sent"
                                    ? "violet"
                                    : "neutral"
                            }
                            dot
                          >
                            {c.label}
                          </Badge>
                          <span className="text-xs font-medium text-[var(--omni-muted)]">
                            {c.help}
                          </span>
                          <span className="omni-pill ml-auto rounded-full px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--omni-ink)] tabular">
                            {shown.filter((t) => columnOf(t) === c.key).length}
                          </span>
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                          {shown
                            .filter((t) => columnOf(t) === c.key)
                            .sort((a, b) =>
                              (a.due ?? "9").localeCompare(b.due ?? "9")
                            )
                            .map((t) => (
                              <CardFor key={t.id} t={t} />
                            ))}
                        </div>
                      </section>
                    ))}
                  </div>
                );

              return (
                <div className="no-scrollbar flex gap-4 overflow-x-auto pb-4">
                  {COLUMNS.map((c) => {
                    const colTasks = shown
                      .filter((t) => columnOf(t) === c.key)
                      .sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));
                    return (
                      <div
                        key={c.key}
                        className="flex w-[316px] shrink-0 flex-col rounded-[24px] bg-transparent p-1.5"
                      >
                        {/* Crisp White Column Header Pill */}
                        <div className="mb-3 flex items-center justify-between rounded-2xl border border-black/[0.06] bg-white px-3.5 py-2.5 shadow-[0_4px_14px_-6px_rgba(17,19,24,0.08)] dark:border-white/10 dark:bg-[#1A1F2E]">
                          <div className="flex min-w-0 items-center gap-2">
                            <OmniStageRingIcon stage={c.key} size={19} className="shrink-0" />
                            <span className="truncate text-[13.5px] font-bold text-[var(--omni-ink)]">
                              {c.label}
                            </span>
                            <span className="font-mono text-xs font-medium text-[var(--omni-muted)] tabular">
                              ({colTasks.length})
                            </span>
                          </div>
                          <MoreHorizontal
                            size={15}
                            className="shrink-0 text-[var(--omni-muted)]"
                          />
                        </div>

                        <div className="flex-1 space-y-3">
                          {colTasks.map((t) => (
                            <CardFor key={t.id} t={t} />
                          ))}
                        </div>

                        {/* Modern Omni Column Footer Add Task Button */}
                        <button
                          type="button"
                          onClick={() => {
                            setNewTask((prev) => ({
                              ...prev,
                              projectId: prev.projectId || activeProjects[0]?.id || "",
                            }));
                            setAddOpen(true);
                          }}
                          className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-2xl border border-black/[0.06] bg-white text-xs font-semibold text-[var(--omni-ink)] shadow-[0_4px_14px_-8px_rgba(17,19,24,0.1)] transition hover:bg-[#111318] hover:text-white dark:border-white/10 dark:bg-[#171B26] dark:hover:bg-white dark:hover:text-[#111318]"
                        >
                          <span>Add Task</span>
                          <OmniCirclePlusIcon size={16} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            <p className="flex items-center gap-1.5 text-xs text-[var(--omni-muted)]">
              <Film size={13} className="text-[#8D1FE4]" />
              Click any deliverable to see versions, corrections and the album
              template. Editors can also be allocated from a project&apos;s
              Post-Production tab.
            </p>
          </>
        )}
      </div>

      {pickTask && (
        <EditorPicker
          task={pickTask}
          open
          onClose={() => setPick(null)}
          onPick={(id) => {
            s.changeEditor(pickTask.id, id);
            toast("Editor allocated");
          }}
        />
      )}
      <TaskDetail
        task={detailTask}
        onClose={() => setDetail(null)}
        onPickEditor={() => detailTask && setPick(detailTask.id)}
      />

      <Modal
        open={!!back}
        onClose={() => setBack(null)}
        title="Send back to the editor"
        width={460}
        footer={
          <>
            <Button variant="secondary" onClick={() => setBack(null)}>
              Cancel
            </Button>
            <Button
              disabled={!back?.note.trim()}
              onClick={() => {
                if (!back) return;
                const e = s.sendBack(back.id, back.note);
                if (e) return toast(e, "bad");
                toast("Sent back with your note");
                setBack(null);
              }}
            >
              Send back
            </Button>
          </>
        }
      >
        {back && (
          <Textarea
            autoFocus
            value={back.note}
            onChange={(e) => setBack({ ...back, note: e.target.value })}
            placeholder="What should the editor fix before the client sees it?"
            className="min-h-[90px]"
          />
        )}
      </Modal>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Editing Task (Manual Input)"
        width={540}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateTask}>Create Editing Task</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Client Project" required className="sm:col-span-2">
            <Select
              value={newTask.projectId}
              onChange={(e) =>
                setNewTask({ ...newTask, projectId: e.target.value })
              }
            >
              <option value="">Choose project…</option>
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.clientName} ({p.number})
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Deliverable / Task Title"
            required
            className="sm:col-span-2"
          >
            <Input
              value={newTask.title}
              onChange={(e) =>
                setNewTask({ ...newTask, title: e.target.value })
              }
              placeholder="e.g. Edited Candid Photos (600 Pics) / Wedding Cinematic Highlight"
            />
          </Field>
          <Field label="Deliverable Type">
            <Select
              value={newTask.kind}
              onChange={(e) =>
                setNewTask({
                  ...newTask,
                  kind: e.target.value as DeliverableKind,
                })
              }
            >
              <option value="photo">Photo Editing / Color Grading</option>
              <option value="album">Album Design</option>
              <option value="highlight">Cinematic Highlight / Teaser</option>
              <option value="video">Traditional Full Video</option>
              <option value="retouch">Retouching</option>
              <option value="frame">Photo Frame</option>
            </Select>
          </Field>
          <Field label="Assign Editor (In-house / Freelancer)">
            <Select
              value={newTask.editorId}
              onChange={(e) =>
                setNewTask({ ...newTask, editorId: e.target.value })
              }
            >
              <option value="">Not allocated yet</option>
              {editors.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.external ? "Freelancer" : "In-house"})
                </option>
              ))}
              <option value="__custom__">
                + Other / Custom Editor (Type Name)
              </option>
            </Select>
            {newTask.editorId === "__custom__" && (
              <Input
                className="mt-1.5"
                value={customEditorName}
                onChange={(e) => setCustomEditorName(e.target.value)}
                placeholder="Type custom editor name..."
              />
            )}
          </Field>
          <Field label="Initial Board Stage">
            <Select
              value={newTask.status}
              onChange={(e) =>
                setNewTask({
                  ...newTask,
                  status: e.target.value as TaskStatus,
                })
              }
            >
              <option value="upcoming">Upcoming</option>
              <option value="to_edit">To Edit</option>
              <option value="editing">Editing</option>
              <option value="ready">Internal Review</option>
              <option value="changes">Changes</option>
              <option value="done">Done</option>
            </Select>
          </Field>
          <Field label="Due Date">
            <Input
              type="date"
              value={newTask.due}
              onChange={(e) => setNewTask({ ...newTask, due: e.target.value })}
            />
          </Field>
          <Field label="Units / Quantity">
            <Input
              type="number"
              min={1}
              value={newTask.unitsTotal}
              onChange={(e) =>
                setNewTask({
                  ...newTask,
                  unitsTotal: Math.max(1, Number(e.target.value) || 1),
                })
              }
            />
          </Field>
          <Field label="Unit Label">
            <Input
              value={newTask.unitLabel}
              onChange={(e) =>
                setNewTask({ ...newTask, unitLabel: e.target.value })
              }
              placeholder="photos / sheets / mins / album"
            />
          </Field>
          <Field label="Source Footage Link (Optional)" className="sm:col-span-2">
            <Input
              value={newTask.sourceLink}
              onChange={(e) =>
                setNewTask({ ...newTask, sourceLink: e.target.value })
              }
              placeholder="https://drive.google.com/drive/folders/..."
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

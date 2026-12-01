"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CheckCircle2, ChevronRight, Clock, Eye, Film, ListTodo, MessageSquare } from "lucide-react";
import { TaskClientSelectionModal } from "@/components/work/task-client-selection-modal";
import { useStore } from "@/lib/store";
import { taskStatus } from "@/lib/meta";
import type { TaskStatus } from "@/lib/types";
import {
  hasTaskOutput,
  editingKindTitle,
  editingTaskStatusLabel,
  editingSelectableOptions,
} from "@/lib/crew-status";
import { TODAY, addDays, cn, dShort } from "@/lib/format";
import { Badge, toast } from "@/components/ui";
import { useEditor } from "@/lib/session";
import { CrewKpiCard } from "@/components/crew/crew-kpi-card";
import {
  CloudboardPillTabs,
} from "@/components/layout/production-nav";

export default function MyTasks() {
  const s = useStore();
  const me = useEditor();
  React.useEffect(() => {
    void s.syncFromBackend?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const base = usePathname()?.startsWith("/crew")
    ? "/crew/tasks"
    : "/work/tasks";
  const [f, setF] = React.useState<"active" | "upcoming" | "done">("active");
  const [openSelectionTaskId, setOpenSelectionTaskId] = React.useState<
    string | null
  >(null);

  const myAllTasks = s.tasks.filter((t) => t.editorId === me.id);
  const activeCount = myAllTasks.filter(
    (t) =>
      !["done", "upcoming"].includes(t.status) ||
      (t.status === "upcoming" && !!t.mediaAccess)
  ).length;
  const upcomingCount = myAllTasks.filter(
    (t) => t.status === "upcoming" && !t.mediaAccess
  ).length;
  const doneCount = myAllTasks.filter((t) => t.status === "done").length;

  const tasks = myAllTasks
    .filter((t) =>
      f === "active"
        ? !["done", "upcoming"].includes(t.status) ||
          (t.status === "upcoming" && !!t.mediaAccess)
        : f === "upcoming"
        ? t.status === "upcoming" && !t.mediaAccess
        : t.status === f
    )
    .sort(
      (a, b) =>
        (a.status === "changes" ? -1 : 0) - (b.status === "changes" ? -1 : 0) ||
        (a.due ?? "9").localeCompare(b.due ?? "9")
    );

  const today = myAllTasks.filter(
    (t) =>
      t.start &&
      t.due &&
      t.start <= TODAY &&
      t.due >= TODAY &&
      !["done", "upcoming"].includes(t.status)
  );

  return (
    <div className="space-y-6 text-[#1C0D06]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-extrabold tracking-tight text-[#1C0D06]">
            My Tasks
          </h1>
          <p className="mt-0.5 text-xs font-medium text-[#6E5340] sm:text-[13px]">
            Open a task → download footage / photos → edit → upload the album
            PDF or video ({today.length} on your plate today)
          </p>
        </div>

        <CloudboardPillTabs<"active" | "upcoming" | "done">
          value={f}
          onChange={setF}
          tabs={[
            { value: "active", label: "To do", count: activeCount },
            { value: "upcoming", label: "Upcoming", count: upcomingCount },
            { value: "done", label: "Done", count: doneCount },
          ]}
        />
      </div>

      {/* 4 Modern Pastel Editor Task KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CrewKpiCard
          pastel="honey"
          active={f === "active"}
          icon={<ListTodo size={17} />}
          title="To Do Now"
          metric={activeCount}
          sub="Assigned editing & album tasks"
          onClick={() => setF("active")}
        />

        <CrewKpiCard
          pastel="peach"
          icon={<Clock size={17} />}
          title="On Plate Today"
          metric={today.length}
          sub="Active tasks within current due window"
          onClick={() => setF("active")}
        />

        <CrewKpiCard
          pastel="sky"
          active={f === "upcoming"}
          icon={<Film size={17} />}
          title="Upcoming"
          metric={upcomingCount}
          sub="Awaiting shoot & RAW footage upload"
          onClick={() => setF("upcoming")}
        />

        <CrewKpiCard
          pastel="lavender"
          active={f === "done"}
          icon={<CheckCircle2 size={17} />}
          title="Completed"
          metric={doneCount}
          sub="Approved & delivered tasks"
          onClick={() => setF("done")}
        />
      </div>

      {tasks.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-[24px] border border-dashed border-[#CFC9BA] bg-[#FAF6F0] p-10 text-center text-sm text-[#6E5340]">
          <ListTodo size={26} className="text-[#C48A5A]/60" />
          <span>
            Nothing here yet. Tasks appear when the studio assigns you a
            deliverable.
          </span>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {tasks.map((t) => {
            const p = s.projects.find((x) => x.id === t.projectId);
            const overdue = t.due && t.due < TODAY && t.status !== "done";
            const ev = p?.events.find((e) => e.id === t.eventId);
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

            return (
              <div
                key={t.id}
                className="flex flex-col justify-between overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)] transition hover:-translate-y-0.5 hover:border-[#C48A5A]"
              >
                <Link href={`${base}/${t.id}`} className="block p-5">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold leading-snug text-[#1C0D06] hover:text-[#C48A5A]">
                        {t.title}
                      </div>
                      <div className="mt-0.5 text-xs font-medium text-[#6E5340]">
                        {p?.clientName}
                        {ev ? ` · ${ev.name} · ${dShort(ev.date)}` : ""}
                      </div>
                      <div className="mt-1 text-xs font-semibold text-[#C48A5A]">
                        {t.kind === "album"
                          ? "Download photos → upload album PDF"
                          : "Download footage → upload edited video"}
                      </div>
                    </div>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E7D6C1] text-[#C48A5A]">
                      <ChevronRight size={16} />
                    </span>
                  </div>

                  {t.status === "upcoming" && !t.mediaAccess ? (
                    <p className="mt-3 text-xs text-[#6E5340]">
                      Footage reaches you{" "}
                      {ev ? `on ${dShort(addDays(ev.date, 1))}` : "after the shoot"}.
                    </p>
                  ) : (
                    <div className="mt-3.5 space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-medium text-[#6E5340]">
                        <span>Progress</span>
                        <span className="font-mono font-bold text-[#1C0D06] tabular">
                          {t.unitsDone.length}/{t.unitsTotal}{" "}
                          {t.unitLabel.toLowerCase()}s
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[#E7D6C1]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#C48A5A] to-[#C48A5A] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="mt-3.5 flex flex-wrap items-center gap-2">
                    <Badge tone={taskStatus[t.status].tone} dot>
                      {taskStatus[t.status].label}
                    </Badge>
                    {openC > 0 && (
                      <Badge tone="bad">
                        <MessageSquare size={11} />
                        {openC} correction{openC > 1 && "s"}
                      </Badge>
                    )}
                    {t.due && (
                      <span
                        className={cn(
                          "ml-auto font-mono text-xs",
                          overdue
                            ? "font-bold text-rose-600"
                            : soon
                            ? "font-bold text-amber-700"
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

                {t.status !== "done" && !(t.status === "ready" && t.sentToClientAt) ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#E7D6C1] bg-[#FAF6F0] px-5 py-3">
                    {(t.kind === "album" ||
                      t.kind === "photo" ||
                      t.kind === "retouch" ||
                      t.kind === "frame") && (
                      <button
                        type="button"
                        onClick={() => setOpenSelectionTaskId(t.id)}
                        className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#6B4A3A] px-3 text-xs font-extrabold text-white transition hover:bg-[#5B3E30]"
                      >
                        <Eye size={12} /> Open
                      </button>
                    )}
                    <span className="text-xs font-bold text-[#6E5340]">
                      {editingKindTitle(t.kind)} Status
                    </span>
                    <select
                      value={t.status}
                      onChange={(e) => {
                        const v = e.target.value as TaskStatus;
                        if (v === "ready" && !hasTaskOutput(t))
                          return toast(
                            "Open task & upload the edited file first, then mark Completed",
                            "bad"
                          );
                        const err = s.setTaskStatus(t.id, v);
                        if (err) toast(err, "bad");
                        else
                          toast(
                            `${t.title} → ${editingTaskStatusLabel(
                              { ...t, status: v },
                              openC
                            )}`
                          );
                      }}
                      className="ml-auto h-8 rounded-xl border border-[#E7D6C1] bg-white px-2.5 text-xs font-bold text-[#1C0D06] outline-none focus:border-[#C48A5A]"
                    >
                      {editingSelectableOptions(t, openC).map((opt) => (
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
                ) : null}
              </div>
            );
          })}
        </div>
      )}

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

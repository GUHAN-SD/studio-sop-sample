"use client";
import * as React from "react";
import { CalendarClock, RotateCcw, Sliders } from "lucide-react";
import { useStore } from "@/lib/store";
import { dShort } from "@/lib/format";
import {
  DEFAULT_DEADLINE_PLAN,
  lastEventDay,
  planOf,
  planDue,
} from "@/lib/post";
import type { DeadlineItem } from "@/lib/types";
import { Input, Select, toast } from "@/components/ui";
import {
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/post-production-nav";

const BASE: Record<DeadlineItem["base"], string> = {
  D: "after last event day (D)",
  link: "after the client link is sent (old plans)",
  start: "after album design starts",
  payment: "after final payment",
};

/** Ch 10.2: studio default plan (editable) + per-project override, applied to the project's tasks. */
export function DeadlinePlan() {
  const s = useStore();
  const biz = s.business;
  const [pid, setPid] = React.useState("studio");
  const project = s.projects.find((p) => p.id === pid);
  const plan = planOf(s.business, project);
  const D = project ? lastEventDay(project) : undefined;
  const save = (next: DeadlineItem[]) => {
    if (project)
      s.patchProject(project.id, (x) => {
        x.deadlinePlan = next;
      });
    else s.setBusiness({ deadlinePlan: next });
  };
  const set = (key: string, days: number) =>
    save(plan.map((r) => (r.key === key ? { ...r, days } : r)));
  const open = s.projects.filter((p) => p.state === "active");

  return (
    <div className="space-y-6">
      {/* Studio Post-Production Settings Card */}
      <div className="rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)] sm:p-6">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7D6C1] text-[#C48A5A]">
            <Sliders size={18} />
          </span>
          <div>
            <h3 className="text-[15.5px] font-bold text-[#1C0D06]">
              Studio post-production settings
            </h3>
            <p className="text-xs text-[#6E5340]">
              Default revision limits and album layout estimation
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="rounded-[20px] border border-[#E7D6C1] bg-[#FAF6F0] p-4 text-sm font-semibold text-[#1C0D06]">
            <div>Free correction rounds per deliverable</div>
            <Input
              type="number"
              min={0}
              className="mt-2 h-9 w-28"
              value={biz.freeRounds ?? 2}
              onChange={(e) =>
                s.setBusiness({
                  freeRounds: Math.max(0, Number(e.target.value) || 0),
                })
              }
            />
            <span className="mt-1.5 block text-xs font-normal text-[#6E5340]">
              Further rounds are flagged to the admin (may be chargeable)
            </span>
          </label>

          <label className="rounded-[20px] border border-[#E7D6C1] bg-[#FAF6F0] p-4 text-sm font-semibold text-[#1C0D06]">
            <div>Average photos per album sheet (default)</div>
            <Input
              type="number"
              min={1}
              className="mt-2 h-9 w-28"
              value={biz.avgPhotosPerSheet ?? 6}
              onChange={(e) =>
                s.setBusiness({
                  avgPhotosPerSheet: Math.max(1, Number(e.target.value) || 1),
                })
              }
            />
            <span className="mt-1.5 block text-xs font-normal text-[#6E5340]">
              Usual 6; 8–10 for collage sheets. Used for new photo selections.
            </span>
          </label>
        </div>
      </div>

      {/* Deadline Plan Cloudboard Table Card */}
      <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E7D6C1] p-5 sm:px-6">
          <div className="min-w-[240px] flex-1 max-w-md">
            <div className="mb-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
              Plan for
            </div>
            <Select value={pid} onChange={(e) => setPid(e.target.value)}>
              <option value="studio">Studio default (all new projects)</option>
              {open.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.clientName}
                  {p.deadlinePlan ? " · edited" : ""}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {project && (
              <span className="rounded-full bg-[#FAF6F0] px-3.5 py-1.5 text-xs font-semibold text-[#4A3326]">
                D = last event day:{" "}
                <b className="font-mono text-[#1C0D06]">
                  {D ? dShort(D) : "—"}
                </b>
              </span>
            )}
            {project?.deadlinePlan && (
              <button
                type="button"
                onClick={() => {
                  s.patchProject(project.id, (x) => {
                    x.deadlinePlan = undefined;
                  });
                  toast("Back to the studio plan");
                }}
                className={CLOUDBOARD_BTN_SECONDARY}
              >
                <RotateCcw size={13} />
                <span>Reset to studio plan</span>
              </button>
            )}
            {!project && (
              <button
                type="button"
                onClick={() => {
                  s.setBusiness({ deadlinePlan: DEFAULT_DEADLINE_PLAN });
                  toast("Suggested defaults restored");
                }}
                className={CLOUDBOARD_BTN_SECONDARY}
              >
                <RotateCcw size={13} />
                <span>Restore suggested defaults</span>
              </button>
            )}
            {project && (
              <button
                type="button"
                onClick={() => {
                  const n = s.applyDeadlinePlan(project.id, true);
                  toast(
                    n
                      ? `Deadlines set on ${n} task${n > 1 ? "s" : ""}`
                      : "No task needed a change"
                  );
                }}
                className={CLOUDBOARD_BTN_PRIMARY}
              >
                <CalendarClock size={14} />
                <span>Apply to this project&apos;s tasks</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                <th className="py-3.5 pl-6 pr-4">Deliverable</th>
                <th className="py-3.5 pr-4">Due Formula</th>
                <th className="py-3.5 pr-4">Days</th>
                {project && <th className="py-3.5 pr-4">Calculated Date</th>}
                <th className="py-3.5 pr-6">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7D6C1]">
              {plan.map((r) => {
                const sample = project
                  ? planDue(
                      [r],
                      {
                        title: r.label,
                        kind: r.key.includes("video")
                          ? "video"
                          : r.key === "album_draft"
                          ? "album"
                          : r.key === "teaser"
                          ? "highlight"
                          : "photo",
                      },
                      project
                    )
                  : undefined;
                return (
                  <tr
                    key={r.key}
                    className="transition hover:bg-[#FAF6F0]"
                  >
                    <td className="py-3.5 pl-6 pr-4 font-bold text-[#1C0D06]">
                      {r.label}
                    </td>
                    <td className="py-3.5 pr-4 text-xs font-medium text-[#6E5340]">
                      {r.base === "payment"
                        ? BASE.payment
                        : `D${
                            r.base === "D"
                              ? ""
                              : r.base === "link"
                              ? " (link)"
                              : " (start)"
                          } + days`}
                    </td>
                    <td className="py-3.5 pr-4">
                      {r.base === "payment" ? (
                        <span className="text-xs text-[#6E5340]">—</span>
                      ) : (
                        <Input
                          type="number"
                          min={0}
                          value={r.days}
                          onChange={(e) =>
                            set(r.key, Math.max(0, Number(e.target.value) || 0))
                          }
                          className="h-8 w-20"
                        />
                      )}
                    </td>
                    {project && (
                      <td className="py-3.5 pr-4 font-mono text-xs font-bold text-[#1C0D06] tabular">
                        {sample
                          ? dShort(sample)
                          : r.base === "D"
                          ? "—"
                          : "when it starts"}
                      </td>
                    )}
                    <td className="py-3.5 pr-6 text-xs text-[#6E5340]">
                      {r.note ?? BASE[r.base]}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="border-t border-[#E7D6C1] bg-[#FAF6F0] px-6 py-3 text-xs text-[#6E5340]">
          Example: wedding 31 Oct – 1 Nov → D = 1 Nov; reels due 3 Nov at the
          latest, teaser 6 Nov. New tasks pick their due date from this plan;
          the date can still be changed on each task.
        </p>
      </div>
    </div>
  );
}

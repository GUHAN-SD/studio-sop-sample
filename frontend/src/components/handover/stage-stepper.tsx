"use client";
import * as React from "react";
import { Check, AlertTriangle, Lock } from "lucide-react";
import { cn } from "@/lib/format";
import type { Handover } from "@/lib/types";

export interface SopStepItem {
  key: "allocated" | "photos" | "videos" | "proof" | "locked" | "review" | "approved";
  num: number;
  shortLabel: string;
  title: string;
  owner: "Admin" | "Crew" | "System";
  helper: string;
}

export const SOP_STEPS_CONFIG: readonly SopStepItem[] = [
  {
    key: "allocated",
    num: 1,
    shortLabel: "Allocate",
    title: "Shoot Allocated",
    owner: "Admin",
    helper: "Crew assigned to this function.",
  },
  {
    key: "photos",
    num: 2,
    shortLabel: "Photos",
    title: "Photos Uploaded",
    owner: "Crew",
    helper: "RAW/JPG photos uploaded in Session 01–03.",
  },
  {
    key: "videos",
    num: 3,
    shortLabel: "Videos",
    title: "Videos Uploaded",
    owner: "Crew",
    helper: "Video clips uploaded to Drive folder.",
  },
  {
    key: "proof",
    num: 4,
    shortLabel: "Proof",
    title: "Proof Screenshot",
    owner: "Crew",
    helper: "Folder properties screenshot submitted.",
  },
  {
    key: "locked",
    num: 5,
    shortLabel: "Lock",
    title: "Finish & Lock",
    owner: "Crew",
    helper: "Crew can't upload more after this.",
  },
  {
    key: "review",
    num: 6,
    shortLabel: "Review",
    title: "Verify, Backup & Low-Res",
    owner: "Admin",
    helper: "Admin reviews files & converts Low-Res.",
  },
  {
    key: "approved",
    num: 7,
    shortLabel: "Approved",
    title: "Client Selection & Post",
    owner: "Admin",
    helper: "Approved — editing & client selection start.",
  },
] as const;

export function isSopStepDone(
  h: Handover | null | undefined,
  key: SopStepItem["key"]
): boolean {
  if (key === "allocated") return true;
  if (!h) return false;
  switch (key) {
    case "photos":
      return (
        (h.photos ?? 0) > 0 || (h.files ?? []).some((f) => f.type === "photo")
      );
    case "videos":
      return (
        (h.videos ?? 0) > 0 || (h.files ?? []).some((f) => f.type === "video")
      );
    case "proof":
      return !!h.proofKey || (h.screenshots?.length ?? 0) > 0;
    case "locked":
      return !!h.locked || h.status === "approved" || h.status === "verified";
    case "review":
      return (
        h.status === "approved" ||
        h.status === "verified" ||
        h.status === "rejected" ||
        h.photoStatus === "approved" ||
        h.videoStatus === "approved"
      );
    case "approved":
      return h.status === "approved" || h.status === "verified";
  }
}

export function isSopStepProblem(
  h: Handover | null | undefined,
  key: SopStepItem["key"]
): boolean {
  if (!h) return false;
  if (key === "photos") return h.photoStatus === "rejected";
  if (key === "videos") return h.videoStatus === "rejected";
  if (key === "proof") return h.proofStatus === "rejected";
  if (key === "review") return h.status === "rejected";
  return false;
}

/**
 * Slim 7-step progress bar for Handover Cards on Screen 1
 * (Allocate -> Photos -> Videos -> Proof -> Lock -> Review -> Approved)
 */
export function SlimStageBar({ handover }: { handover: Handover }) {
  const firstPendingIdx = SOP_STEPS_CONFIG.findIndex(
    (s) => !isSopStepDone(handover, s.key)
  );
  const currentIdx =
    firstPendingIdx === -1 ? SOP_STEPS_CONFIG.length - 1 : firstPendingIdx;
  const currentStep = SOP_STEPS_CONFIG[currentIdx];
  const doneCount = SOP_STEPS_CONFIG.filter((s) =>
    isSopStepDone(handover, s.key)
  ).length;
  const hasRejection =
    handover.status === "rejected" ||
    handover.photoStatus === "rejected" ||
    handover.videoStatus === "rejected";

  return (
    <div className="rounded-xl border border-line bg-field/40 px-3.5 py-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted tabular-nums">
            SOP Stage {currentStep.num}/7
          </span>
          <span className="font-bold text-ink truncate">
            {currentStep.title}
          </span>
          <span className="hidden sm:inline text-muted text-[11px] truncate">
            — {currentStep.helper}
          </span>
        </div>
        <span className="font-mono text-[11px] font-bold text-muted tabular-nums">
          {doneCount}/7 complete
        </span>
      </div>

      {/* 7-step segmented bar with tooltips */}
      <div
        className="grid grid-cols-7 gap-1.5"
        role="list"
        aria-label="7-step SOP progress"
      >
        {SOP_STEPS_CONFIG.map((step, idx) => {
          const done = isSopStepDone(handover, step.key);
          const problem = isSopStepProblem(handover, step.key);
          const isCurrent = idx === currentIdx && !done;

          return (
            <div
              key={step.key}
              role="listitem"
              title={`Step ${step.num}: ${step.title} (${step.owner}) — ${step.helper}`}
              className="group flex flex-col gap-1"
            >
              <div
                className={cn(
                  "h-2 w-full rounded-full transition-all duration-150",
                  problem
                    ? "bg-rose-500"
                    : done
                    ? "bg-[#C48A5A]"
                    : isCurrent
                    ? hasRejection
                      ? "bg-rose-500"
                      : "bg-sky-500 ring-2 ring-sky-500/25"
                    : "bg-slate-200 dark:bg-slate-700"
                )}
              />
              <div className="flex items-center justify-between gap-0.5 text-[10px] leading-none">
                <span
                  className={cn(
                    "truncate font-semibold",
                    problem
                      ? "text-rose-600 dark:text-rose-400"
                      : isCurrent
                      ? "text-sky-700 dark:text-sky-300 font-bold"
                      : done
                      ? "text-[#6B4A3A] dark:text-[#E7D6C1]"
                      : "text-muted"
                  )}
                >
                  {step.shortLabel}
                </span>
                {done && !problem && (
                  <Check
                    size={10}
                    className="shrink-0 text-[#6B4A3A] dark:text-[#E7D6C1] hidden sm:inline"
                  />
                )}
                {problem && (
                  <AlertTriangle
                    size={10}
                    className="shrink-0 text-rose-600 dark:text-rose-400 hidden sm:inline"
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Horizontal 7-stage stepper for Screen 2 (/handover/project/[projectId])
 * Big numbered circles joined by a line on desktop; vertical timeline on mobile.
 */
export function HorizontalStageStepper({
  handover,
  onSelectStep,
}: {
  handover: Handover | null | undefined;
  onSelectStep?: (stepKey: SopStepItem["key"]) => void;
}) {
  const firstPendingIdx = SOP_STEPS_CONFIG.findIndex(
    (s) => !isSopStepDone(handover, s.key)
  );
  const currentIdx =
    firstPendingIdx === -1 ? SOP_STEPS_CONFIG.length - 1 : firstPendingIdx;

  return (
    <div className="w-full">
      {/* Desktop Horizontal Stepper (lg+) */}
      <div className="hidden lg:grid lg:grid-cols-7 lg:gap-3 relative">
        {SOP_STEPS_CONFIG.map((step, idx) => {
          const done = isSopStepDone(handover, step.key);
          const problem = isSopStepProblem(handover, step.key);
          const isCurrent = idx === currentIdx && !done;
          const isLast = idx === SOP_STEPS_CONFIG.length - 1;

          return (
            <button
              key={step.key}
              type="button"
              onClick={() => onSelectStep?.(step.key)}
              title={`${step.title}: ${step.helper}`}
              className={cn(
                "group relative flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                problem
                  ? "border-rose-300 bg-rose-50/50 dark:border-rose-800 dark:bg-rose-950/30"
                  : isCurrent
                  ? "border-sky-400 bg-sky-50/60 shadow-xs ring-2 ring-sky-500/15 dark:border-sky-700 dark:bg-sky-950/40"
                  : done
                  ? "border-[#E7D6C1]/90 bg-[#FAF6F0]/30 hover:bg-[#FAF6F0]/60 dark:border-emerald-800/70 dark:bg-emerald-950/20"
                  : "border-line bg-card hover:bg-field/50"
              )}
            >
              {/* Top Row: Circle + Connector Line + Owner Chip */}
              <div className="flex w-full items-center justify-between gap-2">
                <div className="relative flex items-center">
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-xs font-extrabold transition-transform duration-150 group-hover:scale-105",
                      problem
                        ? "bg-rose-600 text-white"
                        : done
                        ? "bg-[#6B4A3A] text-white"
                        : isCurrent
                        ? "bg-sky-600 text-white ring-4 ring-sky-500/20"
                        : "border border-line bg-field text-muted"
                    )}
                  >
                    {problem ? (
                      <AlertTriangle size={15} />
                    ) : done ? (
                      <Check size={16} />
                    ) : step.key === "locked" ? (
                      <Lock size={14} />
                    ) : (
                      step.num
                    )}
                  </span>
                  {isCurrent && (
                    <span
                      className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-sky-500 animate-ping motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  )}
                </div>

                {/* Owner Chip */}
                <span
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                    step.owner === "Crew"
                      ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                      : step.owner === "Admin"
                      ? "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                      : "border-slate-200 bg-slate-100 text-slate-700"
                  )}
                >
                  {step.owner}
                </span>
              </div>

              {/* Connector Bar */}
              {!isLast && (
                <div
                  className={cn(
                    "mt-2.5 h-1 w-full rounded-full",
                    done
                      ? "bg-[#C48A5A]/70"
                      : isCurrent
                      ? "bg-sky-400/60"
                      : "bg-slate-200 dark:bg-slate-800"
                  )}
                />
              )}
              {isLast && (
                <div
                  className={cn(
                    "mt-2.5 h-1 w-full rounded-full",
                    done ? "bg-[#C48A5A]/70" : "bg-slate-200 dark:bg-slate-800"
                  )}
                />
              )}

              {/* Caption & One-Line Plain Note */}
              <div className="mt-2.5 space-y-0.5">
                <div className="text-xs font-extrabold text-ink leading-snug">
                  {step.num}. {step.title}
                </div>
                <p className="text-[11px] text-muted leading-snug">
                  {step.helper}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Mobile / Tablet Vertical Timeline (< lg) */}
      <div className="space-y-2 lg:hidden">
        {SOP_STEPS_CONFIG.map((step, idx) => {
          const done = isSopStepDone(handover, step.key);
          const problem = isSopStepProblem(handover, step.key);
          const isCurrent = idx === currentIdx && !done;

          return (
            <button
              key={step.key}
              type="button"
              onClick={() => onSelectStep?.(step.key)}
              className={cn(
                "flex w-full items-start gap-3 rounded-xl border p-3 text-left transition",
                problem
                  ? "border-rose-300 bg-rose-50/50"
                  : isCurrent
                  ? "border-sky-400 bg-sky-50/60 ring-1 ring-sky-500/20"
                  : done
                  ? "border-[#E7D6C1] bg-[#FAF6F0]/30"
                  : "border-line bg-card"
              )}
            >
              <span
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-extrabold",
                  problem
                    ? "bg-rose-600 text-white"
                    : done
                    ? "bg-[#6B4A3A] text-white"
                    : isCurrent
                    ? "bg-sky-600 text-white"
                    : "border border-line bg-field text-muted"
                )}
              >
                {problem ? (
                  <AlertTriangle size={14} />
                ) : done ? (
                  <Check size={14} />
                ) : (
                  step.num
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-xs font-extrabold text-ink">
                    {step.num}. {step.title}
                  </span>
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase",
                      step.owner === "Crew"
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : "border-sky-200 bg-sky-50 text-sky-800"
                    )}
                  >
                    {step.owner}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted">{step.helper}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}


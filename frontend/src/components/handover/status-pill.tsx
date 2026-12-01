"use client";
import * as React from "react";
import {
  Clock,
  CheckCircle2,
  XCircle,
  Lock,
  UploadCloud,
  AlertCircle,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/format";

export type HandoverVisualState =
  | "pending"
  | "uploading"
  | "waiting"
  | "approved"
  | "rejected"
  | "locked";

const STATE_STYLES: Record<
  HandoverVisualState,
  {
    wrapper: string;
    icon: React.ReactNode;
    defaultLabel: string;
  }
> = {
  pending: {
    wrapper:
      "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300",
    icon: <Clock size={12} className="shrink-0" />,
    defaultLabel: "Pending",
  },
  uploading: {
    wrapper:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
    icon: <UploadCloud size={12} className="shrink-0" />,
    defaultLabel: "Uploading",
  },
  waiting: {
    wrapper:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
    icon: <AlertCircle size={12} className="shrink-0" />,
    defaultLabel: "Waiting for Admin",
  },
  approved: {
    wrapper:
      "border-[#E7D6C1] bg-[#FAF6F0] text-[#6B4A3A] dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
    icon: <CheckCircle2 size={12} className="shrink-0" />,
    defaultLabel: "Approved",
  },
  rejected: {
    wrapper:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
    icon: <XCircle size={12} className="shrink-0" />,
    defaultLabel: "Rejected",
  },
  locked: {
    wrapper:
      "border-[#E7D6C1] bg-[#E7D6C1] text-[#1C0D06] dark:border-[#E7D6C1] dark:bg-[#1C0D06] dark:text-[#C48A5A]",
    icon: <Lock size={12} className="shrink-0" />,
    defaultLabel: "Locked",
  },
};

export function resolveVisualState(
  status?: string,
  locked?: boolean
): HandoverVisualState {
  if (status === "rejected") return "rejected";
  if (status === "approved" || status === "verified") return "approved";
  if (locked) return "locked";
  if (status === "received") return "waiting";
  if (status === "uploaded" || status === "converting" || status === "scanning")
    return "uploading";
  return "pending";
}

export function StatusPill({
  state,
  label,
  size = "md",
  className,
}: {
  state: HandoverVisualState;
  label?: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const cfg = STATE_STYLES[state] ?? STATE_STYLES.pending;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-semibold tracking-tight transition-colors duration-150",
        size === "sm" ? "px-2.5 py-0.5 text-[11px]" : "px-3 py-1 text-xs",
        cfg.wrapper,
        className
      )}
    >
      {cfg.icon}
      <span>{label ?? cfg.defaultLabel}</span>
    </span>
  );
}

export function CategoryStatusPill({ status }: { status?: string }) {
  if (status === "approved") {
    return <StatusPill state="approved" label="Approved" size="sm" />;
  }
  if (status === "rejected") {
    return <StatusPill state="rejected" label="Rejected" size="sm" />;
  }
  if (status === "uploaded" || status === "received") {
    return <StatusPill state="waiting" label="Needs Review" size="sm" />;
  }
  return <StatusPill state="pending" label="Pending" size="sm" />;
}

export function ProgressRing({
  percent,
  size = 64,
  strokeWidth = 6,
  tone = "brand",
}: {
  percent: number;
  size?: number;
  strokeWidth?: number;
  tone?: "brand" | "emerald" | "rose" | "sky";
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    tone === "emerald" || clamped === 100
      ? "text-[#6B4A3A] dark:text-[#E7D6C1]"
      : tone === "rose"
      ? "text-rose-600 dark:text-rose-400"
      : tone === "sky"
      ? "text-sky-600 dark:text-sky-400"
      : "text-brand";

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`SOP completion ${clamped}%`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          strokeWidth={strokeWidth}
          className="stroke-slate-200 dark:stroke-slate-800"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className={cn(
            "stroke-current transition-all duration-300 motion-reduce:transition-none",
            strokeColor
          )}
        />
      </svg>
      <span className="absolute font-mono text-xs font-extrabold text-ink tabular-nums">
        {clamped}%
      </span>
    </div>
  );
}

export function AttemptsMeter({
  used,
  max,
  locked,
}: {
  used: number;
  max: number;
  locked?: boolean;
}) {
  const safeMax = Math.max(1, max);
  const ratio = Math.min(100, Math.round((used / safeMax) * 100));
  const exhausted = used >= safeMax;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted font-medium">Upload Attempts</span>
        <span
          className={cn(
            "font-mono font-bold tabular-nums",
            exhausted
              ? "text-rose-600 dark:text-rose-400"
              : locked
              ? "text-[#1C0D06] dark:text-[#C48A5A]"
              : "text-ink"
          )}
        >
          {used} / {safeMax} used
        </span>
      </div>
      <div className="flex items-center gap-1">
        {Array.from({ length: Math.min(safeMax, 6) }).map((_, idx) => {
          const isUsed = idx < used;
          return (
            <span
              key={idx}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors duration-150",
                isUsed
                  ? exhausted
                    ? "bg-rose-500"
                    : "bg-sky-500"
                  : "bg-slate-200 dark:bg-slate-700"
              )}
              title={`Attempt ${idx + 1}: ${isUsed ? "Used" : "Available"}`}
            />
          );
        })}
        {safeMax > 6 && (
          <span className="text-[10px] font-mono text-muted tabular-nums">
            ({ratio}%)
          </span>
        )}
      </div>
    </div>
  );
}

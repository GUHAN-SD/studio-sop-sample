"use client";
import * as React from "react";
import { cn } from "@/lib/format";

export type KpiTone =
  | "slate"
  | "sky"
  | "amber"
  | "emerald"
  | "rose"
  | "violet"
  | "brand";

const TONE_ACCENTS: Record<
  KpiTone,
  {
    iconBg: string;
    valueText: string;
    activeRing: string;
    dot: string;
  }
> = {
  slate: {
    iconBg:
      "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    valueText: "text-ink",
    activeRing:
      "border-slate-500 ring-2 ring-slate-400/25 bg-slate-50/60 dark:bg-slate-900/50",
    dot: "bg-slate-500",
  },
  sky: {
    iconBg: "bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300",
    valueText: "text-sky-700 dark:text-sky-300",
    activeRing:
      "border-sky-500 ring-2 ring-sky-500/20 bg-sky-50/40 dark:bg-sky-950/30",
    dot: "bg-sky-500",
  },
  amber: {
    iconBg:
      "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300",
    valueText: "text-amber-700 dark:text-amber-300",
    activeRing:
      "border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/40 dark:bg-amber-950/30",
    dot: "bg-amber-500",
  },
  emerald: {
    iconBg:
      "bg-[#E7D6C1] text-[#6B4A3A] dark:bg-emerald-950/70 dark:text-emerald-300",
    valueText: "text-[#6B4A3A] dark:text-emerald-300",
    activeRing:
      "border-emerald-500 ring-2 ring-emerald-500/20 bg-[#FAF6F0]/40 dark:bg-emerald-950/30",
    dot: "bg-[#C48A5A]",
  },
  rose: {
    iconBg:
      "bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300",
    valueText: "text-rose-700 dark:text-rose-300",
    activeRing:
      "border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/40 dark:bg-rose-950/30",
    dot: "bg-rose-500",
  },
  violet: {
    iconBg:
      "bg-[#E7D6C1] text-[#1C0D06] dark:bg-[#1C0D06] dark:text-[#C48A5A]",
    valueText: "text-[#1C0D06] dark:text-[#C48A5A]",
    activeRing:
      "border-[#C48A5A] ring-2 ring-[#C48A5A]/20 bg-[#E7D6C1] dark:bg-[#1C0D06]",
    dot: "bg-[#E7D6C1]0",
  },
  brand: {
    iconBg: "bg-brand-soft text-brand",
    valueText: "text-brand",
    activeRing: "border-brand ring-2 ring-brand/20 bg-brand-soft/20",
    dot: "bg-brand",
  },
};

export function KpiTile({
  label,
  value,
  hint,
  icon,
  tone = "slate",
  active = false,
  onClick,
  badgeText,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon: React.ReactNode;
  tone?: KpiTone;
  active?: boolean;
  onClick?: () => void;
  badgeText?: string;
  className?: string;
}) {
  const styles = TONE_ACCENTS[tone] ?? TONE_ACCENTS.slate;

  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted tracking-tight">
          {label}
        </span>
        <span
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105",
            styles.iconBg
          )}
        >
          {icon}
        </span>
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <div
          className={cn(
            "font-mono text-2xl font-extrabold tracking-tight tabular-nums",
            styles.valueText
          )}
        >
          {value}
        </div>
        {badgeText && (
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-field px-2 py-0.5 text-[10px] font-semibold text-muted">
            <span className={cn("h-1.5 w-1.5 rounded-full", styles.dot)} />
            {badgeText}
          </span>
        )}
      </div>
      {hint && (
        <div className="mt-1 text-[11px] text-muted leading-snug line-clamp-1">
          {hint}
        </div>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={cn(
          "group relative flex w-full flex-col justify-between rounded-2xl border bg-card p-4 text-left shadow-xs transition-all duration-150 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
          active ? styles.activeRing : "border-line hover:border-ink/20",
          className
        )}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={cn(
        "group relative flex flex-col justify-between rounded-2xl border border-line bg-card p-4 shadow-xs transition-shadow duration-150 hover:shadow-sm",
        className
      )}
    >
      {content}
    </div>
  );
}


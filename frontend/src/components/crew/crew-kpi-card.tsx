"use client";
import * as React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/format";

export type CrewPastel = "honey" | "sky" | "lavender" | "peach" | "orchid" | "rose";

const OMNI_CARD_CLS: Record<CrewPastel, string> = {
  honey: "omni-card-amber",
  sky: "omni-card",
  lavender: "omni-card-lavender",
  peach: "omni-card-amber",
  orchid: "omni-card-orchid",
  rose: "omni-card-orchid",
};

const OMNI_ICON_CLS: Record<CrewPastel, string> = {
  honey: "omni-tag-amber",
  sky: "omni-tag-slate",
  lavender: "omni-tag-violet",
  peach: "omni-tag-amber",
  orchid: "omni-tag-orchid",
  rose: "omni-tag-orchid",
};

/** Omni Frosted Glass KPI Card for Crew & Editor Portal pages */
export function CrewKpiCard({
  title,
  metric,
  sub,
  icon,
  pastel = "honey",
  active = false,
  href,
  onClick,
}: {
  title: string;
  metric: React.ReactNode;
  sub: string;
  icon: React.ReactNode;
  pastel?: CrewPastel;
  active?: boolean;
  href?: string;
  onClick?: () => void;
}) {
  const interactive = Boolean(href || onClick);
  const cls = cn(
    "group flex flex-col justify-between rounded-[24px] p-5 text-left transition-all duration-150",
    interactive && "cursor-pointer hover:-translate-y-0.5",
    active ? "omni-card-dark text-white" : OMNI_CARD_CLS[pastel]
  );

  const inner = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl",
            active ? "bg-white/15 text-white" : OMNI_ICON_CLS[pastel]
          )}
        >
          {icon}
        </span>
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "font-mono text-2xl font-semibold tracking-tight tabular",
              active ? "text-white" : "text-[var(--omni-ink)]"
            )}
          >
            {metric}
          </span>
          {interactive && (
            <ArrowUpRight
              size={15}
              className="opacity-55 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:opacity-100"
            />
          )}
        </div>
      </div>

      <div className="mt-4">
        <div
          className={cn(
            "truncate text-[14.5px] font-semibold tracking-tight",
            active ? "text-white" : "text-[var(--omni-ink)]"
          )}
        >
          {title}
        </div>
        <div
          className={cn(
            "mt-0.5 line-clamp-1 text-[12px] font-medium",
            active ? "text-white/70" : "text-[var(--omni-muted)]"
          )}
        >
          {sub}
        </div>
      </div>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={cls}>
        {inner}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {inner}
      </button>
    );
  }
  return <div className={cls}>{inner}</div>;
}

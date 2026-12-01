"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Film,
  MessageSquareText,
  LayoutTemplate,
  Printer,
  CalendarClock,
  Sparkles,
  Bell,
  ChevronDown,
  ArrowLeft,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/format";
import { columnOf } from "@/lib/post";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import {
  StudioFolderGlyph,
  ProductionAvatarCluster as PostAvatarCluster,
  ProductionSculptedFolderCard as PostSculptedFolderCard,
  CloudboardPillTabs,
  CloudboardClientTile,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/production-nav";

export {
  StudioFolderGlyph,
  PostAvatarCluster,
  PostSculptedFolderCard,
  CloudboardPillTabs,
  CloudboardClientTile,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
};

/** Flush Cloudboard Top Utility Bar + Dedicated Page Title & Action Toolbar tailored to Studio Post-Production */
export function CloudboardPostHeader({
  title,
  subtitle,
  breadcrumbLabel,
  breadcrumbCount,
  icon,
  backHref,
  backLabel,
  actions,
}: {
  title: string;
  subtitle?: string;
  breadcrumbLabel?: string;
  breadcrumbCount?: number;
  icon?: React.ReactNode;
  backHref?: string;
  backLabel?: string;
  actions?: React.ReactNode;
}) {
  const s = useStore();
  const me = s.members.find((m) => m.id === s.session.memberId) ?? s.members[0];
  const isLeadManager = s.session.role === "staff";

  const liveTasks = s.tasks.filter((t) => {
    const p = s.projects.find((x) => x.id === t.projectId);
    return !!p && p.state !== "archived";
  });
  const waitingYourReview = liveTasks.filter(
    (t) => columnOf(t) === "internal"
  ).length;
  const clientChanges = liveTasks.filter(
    (t) => columnOf(t) === "changes"
  ).length;
  const withClient = liveTasks.filter((t) => columnOf(t) === "sent").length;
  const readyForPrint = s.projects.filter(
    (p) => p.state !== "archived" && p.stage === "ready_for_print"
  ).length;

  return (
    <div>
      {/* 1. Omni Top Breadcrumb & Live Post-Production Pulse Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--omni-line)] px-5 py-3.5 sm:px-8">
        <div className="flex min-w-0 items-center gap-2.5 text-[13px] text-[var(--omni-muted)]">
          <span className="omni-pill flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#8D1FE4]">
            {icon ?? <Film size={15} />}
          </span>
          <Link
            href="/post-production"
            className="font-medium hover:text-[#8D1FE4]"
          >
            Post-Production
          </Link>
          <span className="text-[var(--omni-subtle)]">/</span>
          <span className="inline-flex items-center gap-1.5 truncate font-semibold text-[var(--omni-ink)]">
            <span className="truncate">{breadcrumbLabel || title}</span>
            <ChevronDown size={13} className="shrink-0 text-[var(--omni-muted)]" />
          </span>
          {breadcrumbCount !== undefined && (
            <span className="rounded-full bg-[#EFE7FA] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#7C3AED] tabular">
              {breadcrumbCount}
            </span>
          )}
        </div>

        {/* Right: Quick Counters + Theme Toggle + Bell + Profile */}
        <div className="flex items-center gap-2.5">
          <div className="hidden items-center gap-2 text-xs xl:flex">
            <Link
              href="/post-production"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>Your review</span>
              <b className="rounded-full bg-[#EFE7FA] px-1.5 py-0.2 font-mono text-[11px] font-bold text-[#7C3AED] tabular">
                {waitingYourReview}
              </b>
            </Link>
            <Link
              href="/post-production/reviews"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>Changes</span>
              <b className="rounded-full bg-[#FEECEB] px-1.5 py-0.2 font-mono text-[11px] font-bold text-[#E11D48] tabular">
                {clientChanges}
              </b>
            </Link>
            <Link
              href="/post-production/reviews"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>With client</span>
              <b className="rounded-full bg-[#E8F1FD] px-1.5 py-0.2 font-mono text-[11px] font-bold text-[#2563EB] tabular">
                {withClient}
              </b>
            </Link>
            <Link
              href="/post-production/printing"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>Ready to print</span>
              <b className="rounded-full bg-[#E3F7ED] px-1.5 py-0.2 font-mono text-[11px] font-bold text-[#0F766E] tabular">
                {readyForPrint}
              </b>
            </Link>
          </div>

          <span className="hidden h-5 w-px bg-[var(--omni-line)] xl:block" />

          <ThemeModeToggle variant="pill" />

          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(new Event("studio_crm_open_notifications"))
            }
            title="Notifications"
            className="omni-pill relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
          >
            <Bell size={16} />
            {s.notifications.some((n) => !n.read) && (
              <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#E11D48]" />
            )}
          </button>

          <Link
            href={isLeadManager ? "/dashboard" : "/settings"}
            title={me?.name || "Profile"}
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#8D1FE4] to-[#E9A554] text-xs font-bold text-white ring-2 ring-white/90 shadow-sm"
          >
            {(me?.name || "S").charAt(0).toUpperCase()}
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#22C55E]" />
          </Link>
        </div>
      </div>

      {/* 2. Dedicated Page Title & Action Toolbar Row */}
      <div className="flex flex-col gap-3.5 border-b border-[var(--omni-line)] bg-[var(--omni-card)]/70 px-5 py-4 backdrop-blur-md sm:px-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          {backHref && (
            <Link
              href={backHref}
              className="omni-pill inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/40"
            >
              <ArrowLeft size={14} />
              {backLabel ? <span>{backLabel}</span> : null}
            </Link>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-semibold tracking-tight text-[var(--omni-ink)] sm:text-[24px]">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-0.5 truncate text-[12.5px] font-medium text-[var(--omni-muted)]">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}

/** Cloudboard Deep Velvet Plum + Electric Violet Sub-Navigation Capsule (matches LeadsSalesNav & ProjectManagementNav) */
function PostProductionNavInner() {
  const s = useStore();
  const pathname = usePathname();
  const qs = useSearchParams();
  const tabParam = qs.get("tab") ?? "";

  const openTasksCount = s.tasks.filter((t) => {
    const p = s.projects.find((x) => x.id === t.projectId);
    return !!p && p.state !== "archived" && t.status !== "done";
  }).length;
  const reviewsCount = s.tasks.filter((t) => {
    const p = s.projects.find((x) => x.id === t.projectId);
    return (
      !!p &&
      p.state !== "archived" &&
      (t.status === "changes" || (t.status === "ready" && t.sentToClientAt))
    );
  }).length;
  const templatesCount = s.albumTemplates.length;
  const printCount = s.printOrders.length;

  const tabs = [
    {
      id: "board",
      href: "/post-production",
      label: "Editing board",
      count: openTasksCount as number | undefined,
      icon: Film,
      isActive:
        pathname === "/post-production" && (!tabParam || tabParam === "board"),
    },
    {
      id: "selection",
      href: "/post-production/selection",
      label: "Client Selection",
      count: undefined as number | undefined,
      icon: Sparkles,
      isActive: pathname.startsWith("/post-production/selection"),
    },
    {
      id: "reviews",
      href: "/post-production/reviews",
      label: "Reviews & corrections",
      count: reviewsCount as number | undefined,
      icon: MessageSquareText,
      isActive: pathname.startsWith("/post-production/reviews"),
    },
    {
      id: "templates",
      href: "/post-production?tab=templates",
      label: "Album templates",
      count: templatesCount as number | undefined,
      icon: LayoutTemplate,
      isActive: pathname === "/post-production" && tabParam === "templates",
    },
    {
      id: "printing",
      href: "/post-production/printing",
      label: "Printing",
      count: printCount as number | undefined,
      icon: Printer,
      isActive: pathname.startsWith("/post-production/printing"),
    },
    {
      id: "plan",
      href: "/post-production?tab=plan",
      label: "Deadline plan",
      count: undefined as number | undefined,
      icon: CalendarClock,
      isActive: pathname === "/post-production" && tabParam === "plan",
    },
  ];

  return (
    <div className="scrollbar-thin max-w-full overflow-x-auto">
      <div className="omni-well flex w-full min-w-max flex-nowrap items-center gap-1.5 rounded-full p-1.5">
        {tabs.map((sp) => {
          const active = sp.isActive;
          const Icon = sp.icon;
          return (
            <Link
              key={sp.id}
              href={sp.href}
              className={cn(
                "group flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-[13px] font-semibold tracking-[-0.01em] transition-all duration-150",
                active
                  ? "omni-btn-dark"
                  : "text-[var(--omni-muted)] hover:bg-white/70 hover:text-[var(--omni-ink)]"
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors",
                  active
                    ? "bg-white/15 text-white"
                    : "bg-white/80 text-[#8D1FE4]"
                )}
              >
                <Icon size={13} />
              </span>
              <span>{sp.label}</span>
              {sp.count !== undefined && (
                <span
                  className={cn(
                    "ml-0.5 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold tabular",
                    active
                      ? "bg-white text-[#111318]"
                      : "bg-white/80 text-[var(--omni-ink)]"
                  )}
                >
                  {sp.count}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function PostProductionNav() {
  return (
    <React.Suspense fallback={null}>
      <PostProductionNavInner />
    </React.Suspense>
  );
}

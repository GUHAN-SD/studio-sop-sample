"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FolderKanban,
  CalendarDays,
  CalendarCheck,
  UserCog,
  Package,
  FileText,
  Bell,
  ChevronDown,
  ArrowLeft,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/format";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import { OmniPrismMark, OmniProfilePill } from "@/components/omni-icons";
import {
  CloudboardFolderCard,
  CloudboardPillTabs,
  CloudboardClientTile,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/leads-sales-nav";

export {
  CloudboardFolderCard,
  CloudboardPillTabs,
  CloudboardClientTile,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
};

export function CloudboardProjectHeader({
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

  const activeCount = s.projects.filter((p) => p.state === "active").length;
  const completedCount = s.projects.filter((p) => p.state === "completed").length;
  const openTasksCount = s.tasks.filter((t) => t.status !== "done").length;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--omni-line)] px-5 py-3.5 sm:px-8">
        <div className="flex min-w-0 items-center gap-2.5 text-[13px] text-[var(--omni-muted)]">
          <span className="omni-pill flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--omni-ink)]">
            {icon ?? <OmniPrismMark size={19} />}
          </span>
          <Link href="/projects" className="font-medium hover:text-[#6D28D9]">
            Project Management
          </Link>
          <span className="text-[var(--omni-subtle)]">/</span>
          <span className="inline-flex items-center gap-1.5 truncate font-semibold text-[var(--omni-ink)]">
            <span className="truncate">{breadcrumbLabel || title}</span>
            <ChevronDown size={13} className="shrink-0 text-[var(--omni-muted)]" />
          </span>
          {breadcrumbCount !== undefined && (
            <span className="omni-tag-violet rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold tabular">
              {breadcrumbCount}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden items-center gap-2 text-xs xl:flex">
            <Link
              href="/projects"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>Active bookings:</span>
              <b className="omni-tag-violet rounded-full px-1.5 font-mono text-[11px] font-bold tabular">
                {activeCount}
              </b>
            </Link>
            <Link
              href="/task-manager"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>Open tasks:</span>
              <b className="omni-tag-amber rounded-full px-1.5 font-mono text-[11px] font-bold tabular">
                {openTasksCount}
              </b>
            </Link>
            <Link
              href="/team"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>Team:</span>
              <b className="omni-tag-slate rounded-full px-1.5 font-mono text-[11px] font-bold tabular">
                {s.members.length}
              </b>
            </Link>
            <Link
              href="/projects?tab=completed"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>Completed:</span>
              <b className="omni-tag-mint rounded-full px-1.5 font-mono text-[11px] font-bold tabular">
                {completedCount}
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

          <OmniProfilePill
            name={me?.name || "Studio Owner"}
            roleLabel={me?.roleLabel || (isLeadManager ? "Lead Manager" : "Studio Owner")}
            isLeadManager={isLeadManager}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3.5 border-b border-[var(--omni-line)] bg-white/40 px-5 py-4 backdrop-blur-xl sm:px-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          {backHref && (
            <Link
              href={backHref}
              className="omni-pill inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-[var(--omni-ink)] transition hover:border-[#6D28D9]/40"
            >
              <ArrowLeft size={14} />
              {backLabel ? <span>{backLabel}</span> : null}
            </Link>
          )}
          <div className="min-w-0">
            <h1 className="truncate font-semibold tracking-tight text-[var(--omni-ink)]">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-0.5 truncate text-[13px] font-medium text-[var(--omni-muted)]">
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

export function ProjectManagementNav() {
  const s = useStore();
  const pathname = usePathname();
  const isOwner = s.session.role === "owner" || s.session.role === "admin";

  const activeProjectsCount = s.projects.filter(
    (p) => p.state === "active"
  ).length;
  const openTasksCount = s.tasks.filter((t) => t.status !== "done").length;

  const tabs = [
    {
      id: "projects",
      href: "/projects",
      label: "Projects",
      count: activeProjectsCount as number | undefined,
      icon: FolderKanban,
      ownerOnly: false,
    },
    {
      id: "task-manager",
      href: "/task-manager",
      label: "Task manager",
      count: openTasksCount as number | undefined,
      icon: CalendarCheck,
      ownerOnly: false,
    },
  ].filter((t) => isOwner || !t.ownerOnly);

  return (
    <div className="no-scrollbar max-w-full overflow-x-auto">
      <div className="omni-card flex w-full min-w-max flex-nowrap items-center gap-1.5 rounded-full p-1.5">
        {tabs.map((sp) => {
          const active =
            pathname === sp.href || pathname.startsWith(sp.href + "/");
          const Icon = sp.icon;
          return (
            <Link
              key={sp.id}
              href={sp.href}
              className={cn(
                "group flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-semibold tracking-[-0.01em] transition-all duration-150",
                active
                  ? "omni-btn-dark"
                  : "text-[var(--omni-muted)] hover:bg-white/75 hover:text-[var(--omni-ink)]"
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors",
                  active
                    ? "bg-white/15 text-white"
                    : "bg-[#DFC8FB]/70 text-[#42158A] group-hover:bg-[#DFC8FB]"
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
                      ? "bg-white/20 text-white"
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

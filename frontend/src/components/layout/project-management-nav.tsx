"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  ArrowLeft,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import { OmniProfilePill } from "@/components/omni-icons";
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

/** Omni Frosted Top Utility Bar + Dedicated Page Title & Action Toolbar for Project Management */
export function CloudboardProjectHeader({
  title,
  subtitle,
  breadcrumbLabel,
  breadcrumbCount,
  icon,
  backHref,
  onBack,
  backLabel,
  actions,
}: {
  title: string;
  subtitle?: string;
  breadcrumbLabel?: string;
  breadcrumbCount?: number;
  icon?: React.ReactNode;
  backHref?: string;
  onBack?: () => void;
  backLabel?: string;
  actions?: React.ReactNode;
}) {
  const s = useStore();
  const me = s.members.find((m) => m.id === s.session.memberId) ?? s.members[0];
  const isLeadManager = s.session.role === "staff";

  return (
    <div>
      {/* Single Clean Top Page Title & Utility Bar */}
      <div className="flex flex-col gap-3.5 border-b border-[var(--omni-line)] bg-white/40 px-5 py-4 backdrop-blur-xl sm:px-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="omni-pill inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[var(--omni-ink)] shadow-[0_2px_8px_rgba(15,23,42,0.05)] transition hover:border-slate-300"
            >
              <ArrowLeft size={14} />
              <span>{backLabel || "Back"}</span>
            </button>
          ) : backHref ? (
            <Link
              href={backHref}
              className="omni-pill inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[var(--omni-ink)] shadow-[0_2px_8px_rgba(15,23,42,0.05)] transition hover:border-slate-300"
            >
              <ArrowLeft size={14} />
              {backLabel ? <span>{backLabel}</span> : null}
            </Link>
          ) : null}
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

        {/* Right: Optional Page Actions + Mode + Bell + Omni Profile Pill */}
        <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
          {actions}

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
    </div>
  );
}

export function ProjectManagementNav() {
  // All sub-sections (Event Manager, Team, Deliverables, Terms -> Settings; Task Manager -> Production)
  // have moved out, so no redundant single-tab bar is needed on Projects.
  return null;
}

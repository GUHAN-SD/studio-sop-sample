"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Users,
  Megaphone,
  Sheet,
  ExternalLink,
  UserPlus,
  FileText,
  BarChart3,
  Bell,
  ChevronDown,
  ArrowLeft,
  ArrowRight,
  Check,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { TODAY, cn } from "@/lib/format";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import { OmniPrismMark, OmniProfilePill } from "@/components/omni-icons";

export const CLOUDBOARD_AVATAR_TONES = [
  "bg-[#EFE7FA] text-[#7C3AED]",
  "bg-[#111318] text-white",
  "bg-[#FDF2E4] text-[#B45309]",
  "bg-[#E3F7ED] text-[#0F766E]",
  "bg-[#FBE9F2] text-[#BE185D]",
];

export const CLOUDBOARD_BTN_PRIMARY =
  "omni-btn-dark inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-5 text-xs font-semibold disabled:opacity-45";

export const CLOUDBOARD_BTN_SECONDARY =
  "omni-btn-ghost inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-semibold text-[var(--omni-ink)] transition hover:border-[#8D1FE4]/40 disabled:opacity-45";

/** Omni Minimalist Studio Glyph */
export function StudioFolderGlyph({ dark = false }: { dark?: boolean }) {
  return (
    <div
      className={cn(
        "flex h-9 w-9 items-center justify-center rounded-2xl",
        dark ? "bg-white/12" : "omni-well"
      )}
    >
      <OmniPrismMark size={19} />
    </div>
  );
}

/** Kept exported for compatibility — renders clean Omni count badge instead of cluttered avatar stack */
export function CloudboardAvatarCluster({
  names,
  extra = 0,
  onDark = false,
}: {
  names: string[];
  extra?: number;
  onDark?: boolean;
}) {
  const total = names.length + extra;
  if (total <= 0) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular",
        onDark
          ? "bg-white/15 text-white"
          : "bg-[#111318]/8 text-[var(--omni-ink)]"
      )}
    >
      {total}
    </span>
  );
}

/** Clean Omni Pastel / Obsidian Client Initial Tile */
export function CloudboardClientTile({
  name,
  index = 0,
}: {
  name: string;
  index?: number;
}) {
  const tone = CLOUDBOARD_AVATAR_TONES[index % CLOUDBOARD_AVATAR_TONES.length];
  return (
    <span
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold shadow-2xs",
        tone
      )}
    >
      {(name || "C").trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** Omni Frosted Glass Summary Card (Featured Obsidian Dark or Translucent Glass) */
export function CloudboardFolderCard({
  title,
  metric,
  sub,
  href,
  onClick,
  featured = false,
}: {
  title: string;
  metric: React.ReactNode;
  sub: string;
  href?: string;
  onClick?: () => void;
  avatars?: string[];
  extraCount?: number;
  featured?: boolean;
}) {
  const inner = (
    <div
      className={cn(
        "relative flex h-full flex-col justify-between overflow-hidden rounded-[24px] p-5 text-left transition-all duration-200 group-hover:-translate-y-1",
        featured
          ? "omni-card-dark text-white"
          : "omni-card text-[var(--omni-ink)]"
      )}
    >
      {featured && (
        <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-[#8D1FE4]/30 blur-2xl" />
      )}

      <div className="relative z-10 flex items-start justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold tracking-tight",
            featured ? "bg-white/14 text-white" : "omni-tag-violet"
          )}
        >
          {title}
        </span>
        <span
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform group-hover:scale-105",
            featured
              ? "bg-white text-[#111318]"
              : "omni-pill text-[var(--omni-ink)]"
          )}
        >
          <ArrowRight size={13} className="-rotate-45" />
        </span>
      </div>

      <div className="relative z-10 mt-5">
        <div
          className={cn(
            "font-mono text-[28px] font-semibold leading-none tracking-tight tabular",
            featured ? "text-white" : "text-[var(--omni-ink)]"
          )}
        >
          {metric}
        </div>
        <div
          className={cn(
            "mt-2 truncate text-[12px] font-medium",
            featured ? "text-white/70" : "text-[var(--omni-muted)]"
          )}
        >
          {sub}
        </div>
      </div>

      <div className="relative z-10 mt-5 flex items-center justify-between gap-3 border-t border-[var(--omni-line)] pt-3">
        <span
          className={cn(
            "h-1.5 w-16 rounded-full",
            featured ? "bg-white/30" : "omni-gradient-bar opacity-80"
          )}
        />
        <span
          className={cn(
            "inline-flex items-center gap-1 text-[11px] font-semibold transition-transform group-hover:translate-x-0.5",
            featured
              ? "text-white/80"
              : "text-[var(--omni-muted)] group-hover:text-[var(--omni-ink)]"
          )}
        >
          <span>Open</span>
          <ArrowRight size={12} />
        </span>
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="group block h-full">
        {inner}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="group block h-full w-full cursor-pointer text-left"
      >
        {inner}
      </button>
    );
  }

  return <div className="group block h-full">{inner}</div>;
}

/** Omni Translucent Pill Tray + Jet-Black #111318 Active Tab */
export function CloudboardPillTabs<T extends string>({
  value,
  onChange,
  tabs,
}: {
  value: T;
  onChange: (val: T) => void;
  tabs: {
    value: T;
    label: string;
    icon?: React.ReactNode;
    count?: number;
  }[];
}) {
  return (
    <div className="omni-well inline-flex max-w-full flex-wrap items-center gap-1 rounded-full p-1.5">
      {tabs.map((tab) => {
        const active = value === tab.value;
        return (
          <button
            key={tab.value}
            type="button"
            onClick={() => onChange(tab.value)}
            className={cn(
              "flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold transition-all",
              active
                ? "omni-btn-dark"
                : "text-[var(--omni-muted)] hover:bg-white/70 hover:text-[var(--omni-ink)]"
            )}
          >
            {active ? (
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/20 text-white">
                <Check size={10} strokeWidth={3} />
              </span>
            ) : tab.icon ? (
              <span className="shrink-0 text-[var(--omni-muted)]">{tab.icon}</span>
            ) : null}
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold tabular",
                  active
                    ? "bg-white/20 text-white"
                    : "bg-white/80 text-[var(--omni-ink)]"
                )}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Omni Frosted Leads & Sales Top Utility Bar + Clean Page Title & Action Toolbar */
export function CloudboardLeadsHeader({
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

  const followUpsDue = s.leads.filter(
    (l) => l.status !== "lost" && l.followUpAt && l.followUpAt <= TODAY
  ).length;
  const activeBooked = s.projects.filter((p) => p.state === "active").length;

  return (
    <div>
      {/* 1. Flush Omni Top Utility & Breadcrumb Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--omni-line)] px-5 py-3.5 sm:px-8">
        <div className="flex min-w-0 items-center gap-2.5 text-[13px] text-[var(--omni-muted)]">
          <span className="omni-pill flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--omni-ink)]">
            {icon ?? <OmniPrismMark size={19} />}
          </span>
          <Link href="/lead-list" className="font-medium hover:text-[#6D28D9]">
            Leads &amp; Sales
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

        {/* Right: Live Quick Counters + Theme Toggle + Notification Bell + Omni Profile Pill */}
        <div className="flex items-center gap-2.5">
          <div className="hidden items-center gap-2 text-xs xl:flex">
            <Link
              href="/lead-list"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>All enquiries:</span>
              <b className="omni-tag-violet rounded-full px-1.5 font-mono text-[11px] font-bold tabular">
                {s.leads.length}
              </b>
            </Link>
            <Link
              href="/lead-list"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>Follow-ups due:</span>
              <b className="omni-tag-amber rounded-full px-1.5 font-mono text-[11px] font-bold tabular">
                {followUpsDue}
              </b>
            </Link>
            <Link
              href="/proposals"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>Quotations:</span>
              <b className="omni-tag-slate rounded-full px-1.5 font-mono text-[11px] font-bold tabular">
                {s.proposals.length}
              </b>
            </Link>
            <Link
              href="/projects"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>Booked:</span>
              <b className="omni-tag-mint rounded-full px-1.5 font-mono text-[11px] font-bold tabular">
                {activeBooked}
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

      {/* 2. Dedicated Omni Page Title & Action Toolbar Row */}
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

function LeadsSalesNavInner() {
  const s = useStore();
  const pathname = usePathname();
  const qs = useSearchParams();
  const sourceParam = qs.get("source") ?? "";
  const allLeads = s.leads;

  const tabs = [
    {
      id: "",
      href: "/lead-list",
      label: "All Leads",
      count: allLeads.length as number | undefined,
      icon: Users,
      isActive: pathname === "/lead-list" && !sourceParam,
    },
    {
      id: "meta",
      href: "/lead-list?source=meta",
      label: "Meta Ads",
      count: allLeads.filter((l) => /meta|insta|fb|facebook/i.test(l.source))
        .length as number | undefined,
      icon: Megaphone,
      isActive: pathname === "/lead-list" && sourceParam === "meta",
    },
    {
      id: "google",
      href: "/lead-list?source=google",
      label: "Google Ads",
      count: allLeads.filter((l) => /google|sheet/i.test(l.source))
        .length as number | undefined,
      icon: Sheet,
      isActive: pathname === "/lead-list" && sourceParam === "google",
    },
    {
      id: "website",
      href: "/lead-list?source=website",
      label: "Website Ads",
      count: allLeads.filter((l) => /web|inquiry|site/i.test(l.source))
        .length as number | undefined,
      icon: ExternalLink,
      isActive: pathname === "/lead-list" && sourceParam === "website",
    },
    {
      id: "manual",
      href: "/lead-list?source=manual",
      label: "Manual",
      count: allLeads.filter(
        (l) =>
          !/meta|insta|fb|facebook|google|sheet|web|inquiry|site/i.test(
            l.source
          )
      ).length as number | undefined,
      icon: UserPlus,
      isActive: pathname === "/lead-list" && sourceParam === "manual",
    },
    {
      id: "quotations",
      href: "/proposals",
      label: "Quotations",
      count: s.proposals.length as number | undefined,
      icon: FileText,
      isActive: pathname.startsWith("/proposals"),
    },
    {
      id: "sales-reports",
      href: "/sales-reports",
      label: "Lead reports",
      count: undefined as number | undefined,
      icon: BarChart3,
      isActive: pathname.startsWith("/sales-reports"),
    },
  ];

  return (
    <div className="no-scrollbar max-w-full overflow-x-auto">
      <div className="omni-card flex w-full min-w-max flex-nowrap items-center gap-1.5 rounded-full p-1.5">
        {tabs.map((sp) => {
          const active = sp.isActive;
          const Icon = sp.icon;
          return (
            <Link
              key={sp.id || "all"}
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
                    : "bg-[#DFC8FB]/75 text-[#42158A] group-hover:bg-[#DFC8FB]"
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

export function LeadsSalesNav() {
  return (
    <React.Suspense fallback={null}>
      <LeadsSalesNavInner />
    </React.Suspense>
  );
}

"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  CalendarCheck,
  BellRing,
  HardDriveUpload,
  Bell,
  ChevronDown,
  ArrowLeft,
  Cloud,
  Sun,
  Moon,
  Crown,
  MoreHorizontal,
  ArrowRight,
  Check,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { TODAY, cn, dShort, dayName } from "@/lib/format";
import { getToken } from "@/lib/api";
import { getStorageUsage } from "@/lib/uploads";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import { OmniCloudIcon, OmniPrismMark, OmniProfilePill } from "@/components/omni-icons";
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

const AVATAR_TONES = [
  "from-[#C48A5A] to-[#6B4A3A]",
  "from-[#2C180E] to-[#C48A5A]",
  "from-[#B37848] to-[#4A2B17]",
  "from-[#8F5B34] to-[#23140B]",
  "from-[#D19B6E] to-[#6B4A3A]",
];

/** 5-petal Studio Emblem in Warm Cream + Caramel (#FAF6F0 · #C48A5A · #E7D6C1) */
export function StudioFolderGlyph({ dark = false }: { dark?: boolean }) {
  return (
    <div
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
        dark ? "bg-white/12" : "mint-well"
      )}
    >
      <div className="grid grid-cols-2 gap-[2px]">
        <span className="h-2.5 w-2.5 rounded-l-full bg-[#C48A5A]" />
        <span className={cn("h-2.5 w-2.5 rounded-r-full", dark ? "bg-[#FAF6F0]" : "bg-[#23140B]")} />
        <span className={cn("h-2.5 w-2.5 rounded-l-full", dark ? "bg-[#E7D6C1]" : "bg-[#C48A5A]")} />
        <span className="h-2.5 w-2.5 rounded-full bg-[#C48A5A]" />
        <span className={cn("h-2 w-2.5 rounded-b-full rounded-tl-full", dark ? "bg-[#E7D6C1]/85" : "bg-[#23140B]")} />
      </div>
    </div>
  );
}

/** Overlapping Member Avatars + Warm Sand "+N" Badge */
export function ProductionAvatarCluster({
  names,
  extra = 0,
  onDark = false,
}: {
  names: string[];
  extra?: number;
  onDark?: boolean;
}) {
  const shown = (names.length ? names : ["Studio", "Crew"]).slice(0, 3);
  const rest = Math.max(0, names.length - 3) + extra;
  return (
    <div className="flex items-center -space-x-2">
      {shown.map((nm, idx) => (
        <span
          key={nm + idx}
          title={nm}
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-full border-2 bg-gradient-to-br text-[10.5px] font-extrabold text-white shadow-2xs",
            onDark ? "border-[#1C0D06]" : "border-[var(--mint-card)]",
            AVATAR_TONES[idx % AVATAR_TONES.length]
          )}
        >
          {(nm || "S").trim().charAt(0).toUpperCase()}
        </span>
      ))}
      {rest > 0 && (
        <span
          className={cn(
            "flex h-7 min-w-7 items-center justify-center rounded-full border-2 px-1.5 font-mono text-[10px] font-extrabold shadow-2xs tabular",
            onDark
              ? "border-[#1C0D06] bg-[#FAF6F0] text-[#1C0D06]"
              : "border-[var(--mint-card)] bg-[#E7D6C1] text-[#23140B]"
          )}
        >
          +{rest}
        </span>
      )}
    </div>
  );
}

/** Omni Frosted Glass Production Summary Card */
export function ProductionSculptedFolderCard({
  title,
  metric,
  sub,
  href,
  onClick,
  avatars,
  extraCount = 0,
  featured = false,
}: {
  title: string;
  metric: React.ReactNode;
  sub: string;
  href?: string;
  onClick?: () => void;
  avatars: string[];
  extraCount?: number;
  featured?: boolean;
}) {
  const inner = (
    <div
      className={cn(
        "flex h-full flex-col justify-between rounded-[24px] p-5 text-left transition-all duration-200 hover:-translate-y-1",
        featured ? "omni-card-dark text-white" : "omni-card text-[var(--omni-ink)]"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold",
            featured
              ? "bg-white/14 text-white"
              : "omni-tag-violet"
          )}
        >
          {title}
        </span>
        <span
          className={cn(
            "font-mono text-2xl font-semibold tracking-tight tabular",
            featured ? "text-white" : "text-[var(--omni-ink)]"
          )}
        >
          {metric}
        </span>
      </div>

      <div className="mt-3">
        <div
          className={cn(
            "truncate text-[12px] font-medium",
            featured ? "text-white/70" : "text-[var(--omni-muted)]"
          )}
        >
          {sub}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--omni-line)] pt-3">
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

  if (href && !onClick) {
    return (
      <Link href={href} className="group block">
        {inner}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className="group block w-full cursor-pointer text-left">
      {inner}
    </button>
  );
}

/** Omni Frosted Preview Document Card + Jet-Black Floating Pill */
export function ProductionPreviewDocCard({
  badgeLetter = "W",
  badgeBg = "omni-gradient-bar",
  statusText,
  statusClassName = "omni-tag-violet",
  ctaLabel = "See details",
  alwaysShowCta = false,
  title,
  sub,
  href,
  onClick,
}: {
  badgeLetter?: string;
  badgeBg?: string;
  statusText: string;
  statusClassName?: string;
  ctaLabel?: string;
  alwaysShowCta?: boolean;
  title: string;
  sub: string;
  href?: string;
  onClick?: () => void;
}) {
  const content = (
    <>
      <div className="relative w-full pt-1.5">
        <div className="omni-well relative rounded-[18px] p-4">
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-xs",
                badgeBg.includes("#C48A5A") || badgeBg.includes("#6B4A3A")
                  ? "omni-gradient-bar"
                  : badgeBg
              )}
            >
              {badgeLetter}
            </span>
            <span
              className={cn(
                "truncate rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular",
                statusClassName
              )}
            >
              {statusText}
            </span>
          </div>

          <div className="mt-3.5 space-y-2">
            <div className="h-2.5 w-[84%] rounded-full bg-[#111318]/10" />
            <div className="h-2.5 w-[62%] rounded-full bg-[#111318]/7" />
          </div>

          <span
            className={cn(
              "omni-btn-dark pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full px-4 py-1.5 text-[11.5px] font-semibold transition-all",
              alwaysShowCta
                ? "group-hover:scale-105"
                : "opacity-0 group-hover:opacity-100"
            )}
          >
            {ctaLabel}
          </span>
        </div>
      </div>

      <div className="mt-3.5 flex w-full items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <div className="truncate text-[14.5px] font-semibold text-[var(--omni-ink)]">
            {title}
          </div>
          <div className="mt-0.5 truncate text-xs font-medium text-[var(--mint-muted)]">
            {sub}
          </div>
        </div>
        <MoreHorizontal
          size={17}
          className="shrink-0 text-[var(--mint-muted)] group-hover:text-[var(--mint-ink)]"
        />
      </div>
    </>
  );

  const cls =
    "mint-card group flex flex-col justify-between rounded-[24px] p-4 text-left transition-all hover:-translate-y-0.5 lg:col-span-4";

  if (href && !onClick) {
    return (
      <Link href={href} className={cls}>
        {content}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className={cn(cls, "cursor-pointer")}>
      {content}
    </button>
  );
}

/** Dark Espresso Showcase Banner Card with Warm Cream Preview Sheets */
export function ProductionShowcaseBanner({
  miniLeftLabel,
  miniLeftValue,
  miniRightLabel,
  miniRightValue,
  title,
  sub,
  href,
  targetBlank,
  onClick,
}: {
  miniLeftLabel: string;
  miniLeftValue: React.ReactNode;
  miniRightLabel: string;
  miniRightValue: React.ReactNode;
  title: string;
  sub: string;
  href?: string;
  targetBlank?: boolean;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <div className="pointer-events-none absolute -right-8 -top-8 h-36 w-36 rounded-full bg-[#C48A5A]/28 blur-2xl" />

      <div className="pointer-events-none absolute inset-x-4 top-3.5 flex items-start justify-between gap-2">
        <div className="w-[54%] -rotate-2 rounded-xl bg-[#FAF6F0] p-2.5 text-[#23140B] shadow-lg transition-transform duration-300 group-hover:rotate-0">
          <div className="truncate text-[9px] font-bold uppercase tracking-wider text-[#C48A5A]">
            {miniLeftLabel}
          </div>
          <div className="mt-0.5 truncate font-mono text-sm font-extrabold tabular">
            {miniLeftValue}
          </div>
        </div>

        <div className="w-[44%] translate-y-1.5 rotate-3 rounded-xl bg-[#E7D6C1] p-2.5 text-[#23140B] shadow-lg">
          <div className="truncate text-[9px] font-bold text-[#6E5340]">
            {miniRightLabel}
          </div>
          <div className="mt-0.5 truncate font-mono text-xs font-extrabold text-[#1C0D06] tabular">
            {miniRightValue}
          </div>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#140905] via-[#20110A]/75 to-transparent" />

      <div className="relative z-10 flex items-end justify-between gap-3 pt-16 text-left">
        <div className="min-w-0">
          <div className="truncate text-[15.5px] font-extrabold tracking-tight text-[#FAF6F0]">
            {title}
          </div>
          <p className="mt-0.5 truncate text-xs text-[#E7D6C1]/80">{sub}</p>
        </div>
        <span className="mint-btn-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition group-hover:scale-105">
          <ArrowRight size={15} />
        </span>
      </div>
    </>
  );

  const cls =
    "group relative flex min-h-[196px] flex-col justify-end overflow-hidden rounded-[24px] border border-[#C48A5A]/25 bg-gradient-to-br from-[#2C180E] via-[#20110A] to-[#140905] p-5 text-[#FAF6F0] shadow-[0_20px_42px_-12px_rgba(28,13,6,0.45)] transition hover:-translate-y-0.5 lg:col-span-4";

  if (href && !onClick) {
    return (
      <Link
        href={href}
        target={targetBlank ? "_blank" : undefined}
        className={cls}
      >
        {inner}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className={cn(cls, "cursor-pointer")}>
      {inner}
    </button>
  );
}

/** Exact Dashboard-Matching 2-Row Flush Top Chrome (Row 1: Storage Bar + Bell + Upgrade + [M], Row 2: Breadcrumb + Actions) */
export function CloudboardProductionHeader({
  title,
  subtitle,
  breadcrumbLabel,
  breadcrumbCount,
  icon,
  backHref,
  backLabel,
  actions,
  hideStorage = false,
}: {
  title: string;
  subtitle?: string;
  breadcrumbLabel?: string;
  breadcrumbCount?: number;
  icon?: React.ReactNode;
  backHref?: string;
  backLabel?: string;
  actions?: React.ReactNode;
  hideStorage?: boolean;
}) {
  const s = useStore();
  const me = s.members.find((m) => m.id === s.session.memberId) ?? s.members[0];
  const firstName = me?.name?.split(" ")[0] ?? "there";
  const isLeadManager = s.session.role === "staff";

  // Live Photo & Drive Storage bar (exact match to Dashboard)
  const defaultLimitBytes = 15 * 1024 * 1024 * 1024;
  const [r2Usage, setR2Usage] = React.useState<{
    usedBytes: number;
    limitBytes: number;
    pct: number;
  } | null>(null);
  React.useEffect(() => {
    if (!getToken()) return;
    getStorageUsage()
      .then(setR2Usage)
      .catch(() => {});
  }, []);
  const usedBytes = r2Usage?.usedBytes ?? 0;
  const limitBytes = r2Usage?.limitBytes ?? defaultLimitBytes;
  const storagePct = Math.min(
    100,
    Math.round((usedBytes / limitBytes) * 1000) / 10
  );
  const fmtBytes = (b: number) =>
    b >= 1024 * 1024 * 1024
      ? `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`
      : b >= 1024 * 1024
      ? `${(b / (1024 * 1024)).toFixed(1)} MB`
      : b > 0
      ? `${Math.max(1, Math.round(b / 1024))} KB`
      : "0 MB";

  const activeEvents = s.projects
    .filter((p) => p.state === "active" && p.stage !== "cancelled")
    .flatMap((p) => p.events.filter((e) => !e.cancelled));
  const todaysShoots = activeEvents.filter((e) => e.date === TODAY).length;

  if (hideStorage) {
    return (
      <div>
        {/* Single Clean Top Page Title & Utility Bar (matches Project Management) */}
        <div className="flex flex-col gap-3.5 border-b border-[var(--omni-line)] bg-white/40 px-5 py-4 backdrop-blur-xl sm:px-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            {backHref && (
              <Link
                href={backHref}
                className="omni-pill inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[var(--omni-ink)] shadow-[0_2px_8px_rgba(15,23,42,0.05)] transition hover:border-slate-300"
              >
                <ArrowLeft size={14} />
                {backLabel ? <span>{backLabel}</span> : null}
              </Link>
            )}
            <div className="min-w-0">
              <h1 className="truncate font-semibold tracking-tight text-[var(--omni-ink)]">
                {title}
              </h1>
              <p className="mt-0.5 truncate text-[13px] font-medium text-[var(--omni-muted)]">
                {subtitle
                  ? subtitle
                  : title === "Scheduler"
                  ? "Tamil calendar, muhurtham dates, crew availability & shoot bookings"
                  : "Production · Studio workflow & file management"}
              </p>
            </div>
          </div>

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

  return (
    <div>
      {/* ==================== 1. OMNI TOP STORAGE & PROFILE BAR ==================== */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--omni-line)] px-5 py-4 sm:px-8">
        <div className="flex min-w-[260px] flex-1 items-center gap-3.5 sm:max-w-md">
          <div className="omni-pill flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
            <OmniCloudIcon size={21} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex items-center justify-between gap-3 text-[13px]">
              <span className="font-semibold text-[var(--omni-ink)]">
                Photo &amp; Drive Storage
              </span>
              <span className="font-mono text-xs font-semibold text-[var(--omni-muted)] tabular">
                {fmtBytes(usedBytes)} /{" "}
                {(limitBytes / (1024 * 1024 * 1024)).toFixed(0)} GB
              </span>
            </div>
            <div className="omni-well h-2 w-full overflow-hidden rounded-full p-[1px]">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-500",
                  storagePct >= 90
                    ? "bg-gradient-to-r from-[#E9A554] to-[#E11D48]"
                    : "omni-gradient-bar"
                )}
                style={{ width: `${Math.max(12, storagePct)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Right: Greeting + Bell + Mode + Jet-Black Upgrade + Profile */}
        <div className="flex items-center gap-2.5">
          <span className="omni-pill hidden rounded-full px-3.5 py-1.5 text-xs font-medium text-[var(--omni-muted)] xl:inline-flex">
            Vanakkam, <b className="ml-1 font-semibold text-[var(--omni-ink)]">{firstName}</b> ·{" "}
            {dayName(TODAY, true)}, {dShort(TODAY)}
          </span>

          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(new Event("studio_crm_open_notifications"))
            }
            title="Notifications"
            className="omni-pill relative flex h-9 w-9 items-center justify-center rounded-full text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
          >
            <Bell size={16} />
            {s.notifications.some((n) => !n.read) && (
              <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#E11D48]" />
            )}
          </button>

          <ThemeModeToggle variant="pill" />

          {!isLeadManager && (
            <Link
              href="/billing"
              className="omni-btn-dark inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
            >
              <Crown size={14} />
              <span>Upgrade</span>
            </Link>
          )}

          <OmniProfilePill
            name={me?.name || "Studio Owner"}
            roleLabel={me?.roleLabel || (isLeadManager ? "Lead Manager" : "Studio Owner")}
            isLeadManager={isLeadManager}
          />
        </div>
      </div>

      {/* ==================== 2. PROFESSIONAL PAGE TITLE, STATS & ACTION BAR ==================== */}
      <div className="flex flex-col gap-3.5 border-b border-[var(--omni-line)] bg-white/45 px-5 py-4 backdrop-blur-xl sm:px-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3.5">
          {backHref && (
            <Link
              href={backHref}
              className="omni-pill inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-[var(--omni-ink)] shadow-[0_2px_8px_rgba(15,23,42,0.04)] transition hover:border-slate-300"
            >
              <ArrowLeft size={14} />
              {backLabel ? <span>{backLabel}</span> : null}
            </Link>
          )}
          <div className="flex items-center gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/80 shadow-[0_4px_14px_-4px_rgba(15,23,42,0.12)]"
              style={{
                backgroundColor: "var(--omni-accent-soft, #EFE7FA)",
                color: "var(--omni-accent-strong, #6D28D9)",
              }}
            >
              {icon ?? <OmniPrismMark size={19} />}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="truncate text-[22px] font-bold leading-tight tracking-tight text-[var(--omni-ink)]">
                  {title}
                </h1>
                {breadcrumbCount !== undefined && (
                  <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 text-[11.5px] font-semibold text-slate-600 shadow-[0_1px_4px_rgba(15,23,42,0.04)]">
                    <span>{title === "Scheduler" ? "Scheduled" : "Total"}:</span>
                    <b
                      className="rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular"
                      style={{
                        backgroundColor: "var(--omni-accent-soft, #EFE7FA)",
                        color: "var(--omni-accent-ink, #5B21B6)",
                      }}
                    >
                      {breadcrumbCount}
                    </b>
                  </span>
                )}
                <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 text-[11.5px] font-semibold text-slate-600 shadow-[0_1px_4px_rgba(15,23,42,0.04)]">
                  <span>Today&apos;s shoots:</span>
                  <b className="rounded-full bg-[#E3F7ED] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#0F766E] tabular">
                    {todaysShoots}
                  </b>
                </span>
              </div>
              {subtitle ? (
                <p className="mt-0.5 truncate text-[12.5px] font-medium text-[var(--omni-muted)]">
                  {subtitle}
                </p>
              ) : (
                <p className="mt-0.5 truncate text-[12.5px] font-medium text-[var(--omni-muted)]">
                  {title === "Scheduler"
                    ? "Tamil calendar, muhurtham dates, crew availability & shoot bookings"
                    : "Production · Studio workflow & file management"}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          {actions}
        </div>
      </div>
    </div>
  );
}

/** Omni Pill Tray Navigation for Production Sub-Sections */
export function ProductionNav() {
  const s = useStore();
  const pathname = usePathname();

  const upcomingShootsCount = s.projects
    .filter((p) => p.state === "active" && p.stage === "booked")
    .flatMap((p) => p.events.filter((e) => !e.cancelled && e.date >= TODAY))
    .length;
  const activeRemindersCount = s.reminderRules.filter((r) => r.enabled).length;
  const pendingHandoverCount = s.handovers.filter(
    (h) =>
      h.status === "pending" ||
      h.status === "received" ||
      h.status === "verified"
  ).length;
  const openTasksCount = s.tasks.filter((t) => t.status !== "done").length;

  const tabs = [
    {
      id: "task-manager",
      href: "/task-manager",
      label: "Task manager",
      count: openTasksCount,
      icon: CalendarCheck,
    },
    {
      id: "handover",
      href: "/handover",
      label: "Data hand-over",
      count: pendingHandoverCount,
      icon: HardDriveUpload,
    },
  ];

  return (
    <div className="no-scrollbar max-w-full overflow-x-auto">
      <div className="omni-well inline-flex min-w-max items-center gap-1 rounded-full p-1.5">
        {tabs.map((sp) => {
          const active =
            pathname === sp.href || pathname.startsWith(sp.href + "/");
          const Icon = sp.icon;
          return (
            <Link
              key={sp.id}
              href={sp.href}
              className={cn(
                "inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-[12.5px] transition",
                active
                  ? "omni-btn-dark font-semibold"
                  : "font-medium text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
              )}
            >
              {active ? (
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/20 text-white">
                  <Check size={10} strokeWidth={3} />
                </span>
              ) : (
                <Icon size={14} className="shrink-0 text-[#8D1FE4]" />
              )}
              <span>{sp.label}</span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold tabular",
                  active
                    ? "bg-white text-[#111318]"
                    : "bg-white/80 text-[var(--omni-ink)]"
                )}
              >
                {sp.count}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

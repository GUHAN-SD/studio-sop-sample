"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LogOut,
  Download,
  X,
  Camera,
  ChevronDown,
  Menu as MenuIcon,
  Mail,
  Phone,
  ShieldCheck,
  Briefcase,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { getSavedAuthState, clearStoredAuthSession } from "@/lib/auth-store";
import { TODAY, cn, dShort, dayName } from "@/lib/format";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import { OmniPrismMark, OmniProfilePill } from "@/components/omni-icons";

export interface TabDef {
  href: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  exact?: boolean;
  alsoMatch?: string[];
}

/**
 * Modern Crew & Editor Portal Shell:
 * - Expanded: Rich dark espresso full sidebar (profile card, member switcher, workspace nav, footer)
 * - Compressed (Menu click): Admin-style floating vertical dark espresso pill sidebar (top-[10%], w-[60px], circular active pill + tooltips)
 */
export function MobileShell({
  title,
  subtitle,
  tabs,
  children,
  install,
}: {
  title: string;
  subtitle?: string;
  tabs: TabDef[];
  children: React.ReactNode;
  install?: boolean;
}) {
  const pathname = usePathname();
  const s = useStore();
  const brand = s.brand;
  const [prompt, setPrompt] = React.useState(install);
  const [compressed, setCompressed] = React.useState(false);
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [loggedAuth, setLoggedAuth] = React.useState<ReturnType<typeof getSavedAuthState>["current"]>(null);

  React.useEffect(() => {
    setLoggedAuth(getSavedAuthState().current);
  }, []);

  const isCrewPortal = pathname.startsWith("/crew");
  const isWorkPortal = pathname.startsWith("/work");
  const currentMemberId =
    loggedAuth?.memberId ||
    s.session.memberId ||
    (isCrewPortal ? "m_arun" : isWorkPortal ? "m_divya" : "");
  const activeMember =
    s.members.find((m) => m.id === currentMemberId) ??
    s.members.find((m) => m.status !== "inactive" && (m.isCrew || m.isEditor));

  const displayName = loggedAuth?.name || activeMember?.name || title;
  const displayRole = loggedAuth?.roleLabel || activeMember?.roleLabel || "Crew Member";
  const displayEmail = loggedAuth?.email || activeMember?.email || "";
  const displayPhone = loggedAuth?.phone || activeMember?.phone || "";
  const employmentType = activeMember?.external ? "Freelancer" : "In-house";

  const isTabActive = (t: TabDef) => {
    if (
      t.alsoMatch?.some(
        (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
      )
    ) {
      return true;
    }
    return t.exact
      ? pathname === t.href
      : pathname === t.href || pathname.startsWith(t.href + "/");
  };

  const activeTab = tabs.find(isTabActive) ?? tabs[0];
  const portalName = isCrewPortal
    ? "Crew Portal"
    : isWorkPortal
    ? "Editor Portal"
    : "Client Portal";

  return (
    <div className="omni-surface flex min-h-screen w-full text-[var(--omni-ink)]">
      {/* ==================== DESKTOP SIDEBAR: COMPRESSED (OMNI FLOATING PILL) ==================== */}
      {compressed && (
        <aside
          aria-label="Crew compact navigation"
          className="fixed left-3.5 top-[10%] z-40 hidden select-none md:flex"
        >
          <nav className="flex w-[60px] flex-col items-center gap-2 rounded-[34px] border border-white/12 bg-gradient-to-b from-[#1A1F2E] via-[#131722] to-[#0E111A] py-3 shadow-[0_22px_50px_-10px_rgba(14,17,26,0.55)]">
            {/* Top Menu Button → Expand back to full sidebar */}
            <button
              type="button"
              onClick={() => setCompressed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.1] text-white transition hover:bg-white hover:text-[#111318]"
            >
              <MenuIcon size={19} />
            </button>

            <div className="h-[1px] w-6 bg-white/12" />

            {/* Portal Nav Icons */}
            {tabs.map((t) => {
              const active = isTabActive(t);
              return (
                <div
                  key={t.href}
                  className="group relative flex w-full items-center justify-center"
                >
                  <Link
                    href={t.href}
                    aria-label={t.label}
                    className={cn(
                      "relative flex h-11 w-11 items-center justify-center rounded-full transition-all duration-150",
                      active
                        ? "bg-white text-[#111318] shadow-[0_6px_16px_rgba(0,0,0,0.35)]"
                        : "text-white/80 hover:bg-white/[0.1] hover:text-white"
                    )}
                  >
                    <span className="[&>svg]:h-[19px] [&>svg]:w-[19px]">
                      {t.icon}
                    </span>
                    {!!t.badge && !active && (
                      <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#A95EF7] ring-2 ring-[#131722]" />
                    )}
                  </Link>
                  <span className="pointer-events-none absolute left-[66px] z-50 whitespace-nowrap rounded-full border border-white/80 bg-white/95 px-3 py-1 text-[11.5px] font-semibold text-[#111318] opacity-0 shadow-md backdrop-blur-md transition-opacity group-hover:opacity-100">
                    {t.label}
                    {t.badge ? ` (${t.badge})` : ""}
                  </span>
                </div>
              );
            })}

            <div className="my-0.5 h-[1px] w-6 bg-white/12" />

            {/* Log out */}
            <div className="group relative flex w-full items-center justify-center">
              <Link
                href="/login"
                onClick={() => clearStoredAuthSession()}
                aria-label="Log out"
                className="flex h-11 w-11 items-center justify-center rounded-full text-white/80 transition hover:bg-white/[0.1] hover:text-white"
              >
                <LogOut size={18} />
              </Link>
              <span className="pointer-events-none absolute left-[66px] z-50 whitespace-nowrap rounded-full border border-white/80 bg-white/95 px-3 py-1 text-[11.5px] font-semibold text-[#111318] opacity-0 shadow-md backdrop-blur-md transition-opacity group-hover:opacity-100">
                Log out
              </span>
            </div>
          </nav>
        </aside>
      )}

      {/* ==================== DESKTOP SIDEBAR: EXPANDED (OMNI OBSIDIAN PANEL) ==================== */}
      {!compressed && (
        <aside className="sticky top-0 z-30 hidden h-screen w-[264px] shrink-0 select-none p-2.5 pr-0 md:flex">
          <div className="relative flex w-full flex-col overflow-hidden rounded-[28px] border border-white/10 bg-gradient-to-b from-[#171B28] via-[#121622] to-[#0D1019] px-4 py-4 text-white shadow-[0_20px_50px_-15px_rgba(14,17,26,0.55)]">
            <div className="pointer-events-none absolute -left-10 top-20 h-48 w-48 rounded-full bg-[#6D28D9]/25 blur-3xl" />
            <div className="pointer-events-none absolute -right-12 bottom-16 h-44 w-44 rounded-full bg-[#D97706]/18 blur-3xl" />

            {/* Top Header with Menu / Compress Button */}
            <div className="relative z-10 mb-3.5 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setCompressed(true)}
                  aria-label="Compress sidebar"
                  title="Compress to floating pill sidebar"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/[0.08] text-white transition hover:bg-white hover:text-[#111318]"
                >
                  <MenuIcon size={17} />
                </button>
                <div className="min-w-0">
                  <div className="truncate text-[15.5px] font-semibold tracking-tight text-white">
                    {portalName}
                  </div>
                  <div className="truncate text-[10.5px] font-medium text-white/60">
                    {brand.name || "Studio CRM"}
                  </div>
                </div>
              </div>
            </div>

            {/* Logged-In Professional Profile Card & Dropdown */}
            <div className="relative z-10 mb-4 rounded-2xl border border-white/10 bg-white/[0.06] p-3">
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                aria-expanded={profileOpen}
                className="flex w-full items-center gap-2.5 text-left transition hover:opacity-95"
              >
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6D28D9] via-[#A21CAF] to-[#D97706] text-sm font-bold text-white shadow-sm">
                  {displayName.charAt(0).toUpperCase()}
                  <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#121622] bg-[#22C55E]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold text-white">
                    {displayName}
                  </div>
                  <div className="truncate text-[11px] font-medium text-white/65">
                    {displayRole} · {employmentType}
                  </div>
                </div>
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-white/80 transition-transform duration-150",
                    profileOpen && "rotate-180 bg-white/[0.18] text-white"
                  )}
                >
                  <ChevronDown size={13} />
                </span>
              </button>

              {profileOpen && (
                <div className="mt-3 space-y-2 border-t border-white/10 pt-3 text-[11.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-white/75">
                      <ShieldCheck size={12} className="text-[#A95EF7]" />
                      <span>Signed in</span>
                    </span>
                    <span className="rounded-full bg-[#DFC8FB] px-2 py-0.5 text-[10px] font-bold text-[#42158A]">
                      {employmentType}
                    </span>
                  </div>

                  <div className="space-y-1.5 rounded-xl bg-black/25 px-2.5 py-2 text-white/85">
                    <div className="flex items-center gap-2 truncate">
                      <Briefcase size={11.5} className="shrink-0 text-[#A95EF7]" />
                      <span className="truncate font-semibold text-white">
                        {displayRole}
                      </span>
                    </div>
                    {displayEmail && (
                      <div className="flex items-center gap-2 truncate">
                        <Mail size={11.5} className="shrink-0 text-[#A95EF7]" />
                        <span className="truncate">{displayEmail}</span>
                      </div>
                    )}
                    {displayPhone && (
                      <div className="flex items-center gap-2 truncate font-mono text-[11px]">
                        <Phone size={11.5} className="shrink-0 text-[#A95EF7]" />
                        <span className="truncate">{displayPhone}</span>
                      </div>
                    )}
                  </div>

                  <Link
                    href="/login"
                    onClick={() => clearStoredAuthSession()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-full bg-white/[0.08] py-1.5 text-[11.5px] font-semibold text-rose-300 transition hover:bg-rose-500/20 hover:text-rose-200"
                  >
                    <LogOut size={12} />
                    <span>Sign out</span>
                  </Link>
                </div>
              )}
            </div>

            {/* Crew Navigation Menu */}
            <nav className="relative z-10 flex-1 space-y-1 overflow-y-auto">
              <div className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-white/45">
                Crew Workspace
              </div>
              {tabs.map((t) => {
                const active = isTabActive(t);
                return (
                  <Link
                    key={t.href}
                    href={t.href}
                    className={cn(
                      "flex items-center justify-between rounded-full px-3.5 py-2.5 text-[13px] font-semibold transition-all",
                      active
                        ? "bg-white text-[#111318] shadow-[0_10px_24px_-6px_rgba(0,0,0,0.4)]"
                        : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="[&>svg]:h-[16px] [&>svg]:w-[16px]">
                        {t.icon}
                      </span>
                      <span>{t.label}</span>
                    </span>
                    {!!t.badge && (
                      <span
                        className={cn(
                          "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[10.5px] font-bold",
                          active
                            ? "bg-[#111318] text-white"
                            : "bg-white/14 text-white"
                        )}
                      >
                        {t.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>

            {/* Footer Actions */}
            <div className="relative z-10 mt-4 border-t border-white/10 pt-3">
              <Link
                href="/login"
                onClick={() => clearStoredAuthSession()}
                className="flex w-full items-center justify-center gap-2 rounded-full border border-white/12 bg-white/[0.05] px-3 py-2 text-xs font-semibold text-white/80 transition hover:bg-rose-500/20 hover:text-rose-200"
              >
                <LogOut size={14} /> Log out
              </Link>
            </div>
          </div>
        </aside>
      )}

      {/* ==================== MAIN CONTENT WORKSPACE ==================== */}
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col transition-all duration-200",
          compressed ? "md:pl-[82px]" : "md:pl-0"
        )}
      >
        {/* Top Utility & Breadcrumb Header */}
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--omni-line)] bg-white/45 px-4 py-3.5 backdrop-blur-xl sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5 text-[13px] text-[var(--omni-muted)]">
            <button
              type="button"
              onClick={() => setCompressed((v) => !v)}
              title={compressed ? "Expand sidebar" : "Compress sidebar"}
              className="omni-pill hidden h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--omni-ink)] transition hover:border-[#6D28D9]/40 md:flex"
            >
              <MenuIcon size={15} />
            </button>
            <span className="omni-pill flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--omni-ink)]">
              <OmniPrismMark size={18} />
            </span>
            <span className="hidden font-medium sm:inline">{portalName}</span>
            <span className="hidden text-[var(--omni-subtle)] sm:inline">/</span>
            <span className="inline-flex items-center gap-1.5 truncate font-semibold text-[var(--omni-ink)]">
              <span className="truncate">{activeTab?.label || title}</span>
              <ChevronDown
                size={13}
                className="shrink-0 text-[var(--omni-muted)]"
              />
            </span>
            {!!activeTab?.badge && (
              <span className="omni-tag-violet rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold">
                {activeTab.badge}
              </span>
            )}
          </div>

          {/* Right: Date Pill + Theme Toggle + Omni Profile Pill */}
          <div className="flex items-center gap-2">
            <span className="omni-pill hidden rounded-full px-3.5 py-1.5 text-xs font-medium text-[var(--omni-muted)] lg:inline-flex">
              {dayName(TODAY, true)}, {dShort(TODAY)}
            </span>

            <ThemeModeToggle variant="pill" />

            <OmniProfilePill
              name={displayName}
              roleLabel={displayRole}
              isLeadManager
            />
          </div>
        </header>

        {/* Optional Install Banner */}
        {prompt && (
          <div className="px-4 pt-4 sm:px-8">
            <div className="omni-card-lavender flex flex-wrap items-center gap-3 rounded-2xl px-4 py-2.5 text-xs font-medium">
              <Download size={16} className="shrink-0 text-[#6D28D9]" />
              <span className="flex-1">
                Add <b>{brand.name || "Studio CRM"}</b> Crew Portal to your home
                screen for 1-tap shoot &amp; upload access.
              </span>
              <button
                type="button"
                className="omni-btn-dark rounded-full px-3.5 py-1 text-xs font-semibold"
                onClick={() => setPrompt(false)}
              >
                Got it
              </button>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => setPrompt(false)}
                className="opacity-70 hover:opacity-100"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        {/* Main Padded Crew Content Canvas */}
        <main className="mx-auto w-full max-w-[1520px] flex-1 px-4 pb-28 pt-5 sm:px-8 md:pb-12 md:pt-6">
          {children}
        </main>

        {/* Mobile Floating Omni Obsidian Bottom Pill Bar */}
        <nav className="fixed bottom-3 left-3 right-3 z-30 md:hidden">
          <div
            className="grid items-center gap-1 rounded-full border border-white/12 bg-gradient-to-b from-[#1A1F2E] to-[#0E111A] p-1.5 shadow-[0_18px_40px_-8px_rgba(14,17,26,0.6)]"
            style={{
              gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`,
            }}
          >
            {tabs.map((t) => {
              const active = isTabActive(t);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  className={cn(
                    "relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[10px] font-semibold transition",
                    active
                      ? "bg-white text-[#111318] shadow-sm"
                      : "text-white/75 hover:text-white"
                  )}
                >
                  <span className="relative [&>svg]:h-[17px] [&>svg]:w-[17px]">
                    {t.icon}
                    {!!t.badge && (
                      <span className="absolute -right-2.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DFC8FB] px-1 text-[9px] font-bold text-[#42158A]">
                        {t.badge}
                      </span>
                    )}
                  </span>
                  <span className="max-w-full truncate">{t.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}

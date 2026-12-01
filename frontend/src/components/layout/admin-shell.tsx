"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutGrid,
  Users,
  FolderKanban,
  Kanban,
  CalendarDays,
  Clapperboard,
  Film,
  Wallet,
  Settings,
  LogOut,
  Bell,
  ChevronsLeft,
  ChevronsRight,
  Menu as MenuIcon,
  Pencil,
  ChevronDown,
  ChevronRight,
  Plus,
  Camera,
  Lock,
  Search,
  CreditCard,
  Home,
  Folder,
  FolderOpen,
  X,
} from "lucide-react";
import { useStore, planStatus, hasFeature } from "@/lib/store";
import { syncShootsToServer } from "@/lib/wa-client";
import { api } from "@/lib/api";
import { cn, ago } from "@/lib/format";
import { canSeeCosts, allowedPath, ACCESS_ROLE_LABEL } from "@/lib/session";
import { Button, Drawer, IconButton } from "@/components/ui";
import { ThemeModeToggle, readStoredColorMode } from "@/components/theme-mode-toggle";

type TreeChild = {
  href: string;
  label: string;
  badge?: number;
  ownerOnly?: boolean;
  children?: { href: string; label: string; badge?: number; ownerOnly?: boolean }[];
};

type FolderGroup = {
  id: string;
  label: string;
  href: string;
  sales?: boolean;
  ownerOnly?: boolean;
  badge?: number;
  children?: TreeChild[];
};

const AVATAR_TONES = [
  "from-[#E7D6C1] to-[#C48A5A]",
  "from-[#FAF6F0] to-[#C48A5A]",
  "from-[#E7D6C1] to-[#8F5B34]",
  "from-[#D8C1A6] to-[#6B4A3A]",
  "from-[#F1E6D8] to-[#C48A5A]",
];

function ThemeBootstrapper() {
  React.useEffect(() => {
    try {
      const savedTheme = localStorage.getItem("studio_crm_unique_theme") || "teal";
      document.documentElement.setAttribute("data-theme", savedTheme);
      const savedMode = readStoredColorMode();
      document.documentElement.setAttribute("data-mode", savedMode);
      document.documentElement.classList.toggle("dark", savedMode === "dark");
    } catch { }
  }, []);
  return null;
}

function NotificationsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const items = useStore((s) => s.notifications);
  const markAllRead = useStore((s) => s.markAllRead);
  const patch = useStore((s) => s.patch);
  const router = useRouter();
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Notifications"
      width={420}
      footer={
        <button
          type="button"
          onClick={markAllRead}
          className="omni-btn-dark inline-flex h-9 items-center justify-center rounded-full px-5 text-xs font-semibold"
        >
          Mark all read
        </button>
      }
    >
      <div className="omni-surface -mx-2 space-y-2 rounded-2xl p-2">
        {items.length === 0 && (
          <div className="omni-card rounded-2xl py-10 text-center text-xs font-medium text-[var(--omni-muted)]">
            No notifications yet.
          </div>
        )}
        {items.map((n) => (
          <button
            key={n.id}
            onClick={() => {
              patch("notifications", n.id, { read: true });
              onClose();
              if (n.href) router.push(n.href);
            }}
            className={cn(
              "flex w-full items-start gap-3 rounded-2xl px-3.5 py-3 text-left transition hover:-translate-y-0.5",
              !n.read ? "omni-card-lavender" : "omni-card"
            )}
          >
            <span
              className={cn(
                "mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full",
                n.read ? "bg-[#111318]/15" : "bg-[#6D28D9] ring-4 ring-[#6D28D9]/15"
              )}
            />
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium leading-snug text-[var(--omni-ink)]">
                {n.text}
              </span>
              <span className="mt-1 inline-flex rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-medium text-[var(--omni-muted)]">
                {ago(n.at)}
              </span>
            </span>
          </button>
        ))}
      </div>
    </Drawer>
  );
}

function CloudboardSidebar({
  collapsed,
  onNavigate,
  onBell,
  onToggleCollapse,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
  onBell: () => void;
  onToggleCollapse?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const s = useStore();
  const session = s.session;
  const isOwner = canSeeCosts(session.role);
  const isLeadManager = session.role === "staff";

  const [editingBrand, setEditingBrand] = React.useState(false);
  const [brandDraft, setBrandDraft] = React.useState(s.brand.name || "Studio CRM");
  const [searchQuery, setSearchQuery] = React.useState("");
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  // Support Cmd+K / Ctrl+K to focus sidebar search
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (searchInputRef.current) {
          e.preventDefault();
          searchInputRef.current.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const newLeadsCount = s.leads.filter((l) => l.status === "new").length;
  const activeBookingsCount = s.projects.filter((p) => p.state === "active").length;
  const pendingHandoversCount = s.handovers.filter(
    (h) => h.status === "received" || h.status === "verified"
  ).length;
  const openTasksCount = s.tasks.filter((t) => t.status !== "done").length;
  const unreadCount = s.notifications.filter((n) => !n.read).length;

  const folderGroups: FolderGroup[] = React.useMemo(() => {
    // Exact Studio CRM order:
    // 1. Dashboard (top pill)
    // 2. Leads & Sales
    // 3. Project Management
    // 4. Production
    // 5. Post-Production
    // 6. Finance
    // 7. Settings
    // 8. Recent Activity (last)
    const all: FolderGroup[] = [
      {
        id: "leads_sales",
        label: "Leads & Sales",
        href: "/lead-list",
        sales: true,
        badge: newLeadsCount || undefined,
        children: [
          { href: "/lead-list", label: "Leads", badge: newLeadsCount || undefined },
          { href: "/proposals", label: "Proposals" },
          { href: "/sales-reports", label: "Lead Reports" },
        ],
      },
      {
        id: "projects_hub",
        label: "Project Management",
        href: "/projects",
        badge: activeBookingsCount || undefined,
      },
      {
        id: "project_board",
        label: "Project",
        href: "/project-board",
        badge: activeBookingsCount || undefined,
      },
      {
        id: "scheduler",
        label: "Scheduler",
        href: "/calendar",
      },
      {
        id: "production",
        label: "Production",
        href: "/task-manager",
        badge: (openTasksCount + pendingHandoversCount) || undefined,
        children: [
          { href: "/task-manager", label: "Task Manager", badge: openTasksCount || undefined },
          {
            href: "/handover",
            label: "Data Handover",
            badge: pendingHandoversCount || undefined,
          },
        ],
      },
      {
        id: "post",
        label: "Post-Production",
        href: "/post-production",
        badge: openTasksCount || undefined,
      },
      {
        id: "finance",
        label: "Finance",
        href: "/payments",
        ownerOnly: true,
        children: [
          { href: "/payments", label: "Payments" },
          { href: "/advance", label: "Advance" },
          { href: "/finance", label: "Finance & P&L" },
        ],
      },
      {
        id: "settings",
        label: "Settings",
        href: "/settings",
        ownerOnly: true,
        children: [
          { href: "/settings", label: "Settings" },
          { href: "/event-manager", label: "Event Manager" },
          ...(isOwner ? [{ href: "/team", label: "Team Management" }] : []),
          { href: "/deliverables", label: "Deliverables" },
          { href: "/terms", label: "Terms & Conditions" },
          { href: "/reminders", label: "Reminders" },
          { href: "/templates", label: "Templates" },
          { href: "/billing", label: "Billing" },
        ],
      },
      {
        id: "recent_activity",
        label: "Recent Activity",
        href: "/activity",
        ownerOnly: true,
        badge: s.activities.length || undefined,
      },
    ];

    return all.filter((g) => (isLeadManager ? !!g.sales : isOwner || !g.ownerOnly));
  }, [
    activeBookingsCount,
    isLeadManager,
    isOwner,
    newLeadsCount,
    openTasksCount,
    pendingHandoversCount,
    s.activities.length,
  ]);

  const [openFolders, setOpenFolders] = React.useState<Record<string, boolean>>({
    leads_sales: true,
    projects_hub: false,
    production: false,
    finance: false,
    settings: false,
  });
  const [openNested, setOpenNested] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    for (const g of folderGroups) {
      const matchesGroup =
        pathname === g.href ||
        pathname.startsWith(g.href + "/") ||
        g.children?.some(
          (c) =>
            pathname === c.href ||
            pathname.startsWith(c.href + "/") ||
            c.children?.some(
              (gc) => pathname === gc.href || pathname.startsWith(gc.href + "/")
            )
        );
      if (matchesGroup && g.children?.length) {
        setOpenFolders((prev) => ({ ...prev, [g.id]: true }));
      }
    }
  }, [pathname, folderGroups]);

  const isRouteActive = (href: string) =>
    pathname === href || (href !== "/dashboard" && pathname.startsWith(href + "/"));

  const isGroupRouteActive = (g: FolderGroup) =>
    isRouteActive(g.href) ||
    Boolean(
      g.children?.some(
        (c) =>
          isRouteActive(c.href) ||
          c.children?.some((gc) => isRouteActive(gc.href))
      )
    );

  // Outer Light Icon Rail items in exact 1 -> 6 order (+ Settings at bottom)
  const railItems = [
    {
      id: "rail-dashboard",
      href: "/dashboard",
      label: "Dashboard",
      icon: LayoutGrid,
      active: pathname === "/dashboard",
      show: true,
    },
    {
      id: "rail-leads",
      href: "/lead-list",
      label: "Leads & Sales",
      icon: Users,
      active: ["/lead-list", "/proposals", "/funnel", "/sales-reports"].some((p) =>
        pathname.startsWith(p)
      ),
      badgeDot: newLeadsCount > 0,
      show: true,
    },
    {
      id: "rail-projects",
      href: "/projects",
      label: "Project Management",
      icon: FolderKanban,
      active: pathname.startsWith("/projects"),
      show: !isLeadManager,
    },
    {
      id: "rail-project-board",
      href: "/project-board",
      label: "Project",
      icon: Kanban,
      active: pathname.startsWith("/project-board"),
      show: !isLeadManager,
    },
    {
      id: "rail-scheduler",
      href: "/calendar",
      label: "Scheduler",
      icon: CalendarDays,
      active: pathname.startsWith("/calendar"),
      show: !isLeadManager,
    },
    {
      id: "rail-production",
      href: "/task-manager",
      label: "Production",
      icon: Clapperboard,
      active: ["/task-manager", "/handover"].some((p) =>
        pathname.startsWith(p)
      ),
      badgeDot: pendingHandoversCount > 0,
      show: !isLeadManager,
    },
    {
      id: "rail-post",
      href: "/post-production",
      label: "Post-Production",
      icon: Film,
      active: pathname.startsWith("/post-production"),
      show: !isLeadManager,
    },
    {
      id: "rail-finance",
      href: "/payments",
      label: "Finance",
      icon: Wallet,
      active: ["/payments", "/advance", "/finance"].some((p) =>
        pathname.startsWith(p)
      ),
      show: isOwner && !isLeadManager,
    },
  ].filter((x) => x.show);

  const filteredGroups = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return folderGroups;
    return folderGroups
      .map((g) => {
        if (g.label.toLowerCase().includes(q)) return g;
        const matchedChildren = (g.children ?? []).filter(
          (c) =>
            c.label.toLowerCase().includes(q) ||
            c.children?.some((gc) => gc.label.toLowerCase().includes(q))
        );
        return matchedChildren.length > 0 ? { ...g, children: matchedChildren } : null;
      })
      .filter((x): x is FolderGroup => Boolean(x));
  }, [folderGroups, searchQuery]);

  const previewAlerts = React.useMemo(() => {
    if (s.notifications.length > 0) {
      return s.notifications.slice(0, 2).map((n, idx) => {
        const matchedMember = s.members.find((m) =>
          n.text.toLowerCase().includes(m.name.split(" ")[0].toLowerCase())
        );
        const actorName = matchedMember?.name || s.brand.name || "Studio Alert";
        return {
          id: n.id,
          actor: actorName,
          text: n.text,
          unread: !n.read,
          href: n.href,
          tone: AVATAR_TONES[idx % AVATAR_TONES.length],
          notifId: n.id,
        };
      });
    }
    return [...s.activities]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 2)
      .map((a, idx) => ({
        id: a.id,
        actor: a.actor || "Studio Team",
        text: a.description,
        unread: idx === 0,
        href: a.href || "/activity",
        tone: AVATAR_TONES[idx % AVATAR_TONES.length],
        notifId: undefined as string | undefined,
      }));
  }, [s.activities, s.brand.name, s.members, s.notifications]);

  const activeHeaderTitle = React.useMemo(() => {
    if (
      pathname.startsWith("/lead-list") ||
      pathname.startsWith("/proposals") ||
      pathname.startsWith("/sales-reports") ||
      pathname.startsWith("/funnel")
    )
      return "Leads & Sales";
    if (pathname.startsWith("/projects"))
      return "Project Management";
    if (pathname.startsWith("/project-board"))
      return "Project";
    if (pathname.startsWith("/calendar"))
      return "Scheduler";
    if (["/handover", "/task-manager"].some((p) => pathname.startsWith(p)))
      return "Production";
    if (
      [
        "/settings",
        "/event-manager",
        "/team",
        "/deliverables",
        "/terms",
        "/reminders",
        "/templates",
        "/billing",
      ].some((p) => pathname.startsWith(p))
    )
      return "Settings";
    if (pathname.startsWith("/post-production")) return "Post-Production";
    if (pathname.startsWith("/payments") || pathname.startsWith("/finance"))
      return "Finance";
    if (pathname.startsWith("/activity")) return "Activity";
    return "Dashboard";
  }, [pathname]);

  return (
    <div className="flex h-full select-none bg-[#140905]">
      {/* ==================== ZONE 1: DEEP ESPRESSO OUTER ICON RAIL (#140905) ==================== */}
      <div className="flex w-[66px] shrink-0 flex-col items-center justify-between border-r border-[#2E1A10] bg-gradient-to-b from-[#1C0D06] via-[#140905] to-[#120804] py-4">
        <div className="flex w-full flex-col items-center gap-2.5">
          {/* Studio Brand Mark on Dark Espresso Rail */}
          <Link
            href="/dashboard"
            onClick={onNavigate}
            title={s.brand.name || "Studio CRM"}
            className="mb-2 flex h-11 w-11 items-center justify-center rounded-2xl border border-[#4D3424] bg-[#2B150B] text-[#E7D6C1] shadow-2xs transition-transform hover:scale-105 hover:bg-[#381C0E]"
          >
            <Camera size={20} strokeWidth={2.3} />
          </Link>

          <div className="h-[1px] w-7 bg-[#2E1A10]" />

          {/* Module Rail Icons (Active = Light Warm Sand #E7D6C1 Rounded Square) */}
          {railItems.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                className="relative flex w-full items-center justify-center"
              >
                {item.active && (
                  <span className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-[#E7D6C1]" />
                )}
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  title={item.label}
                  className={cn(
                    "relative flex h-11 w-11 items-center justify-center rounded-2xl transition-all duration-150",
                    item.active
                      ? "bg-[#E7D6C1] text-[#1C0D06] shadow-[0_10px_22px_-6px_rgba(231,214,193,0.45)]"
                      : "bg-[#1F1009] text-[#A89285] hover:bg-[#321C0F] hover:text-[#FAF6F0]"
                  )}
                >
                  <Icon size={18} />
                  {item.badgeDot && (
                    <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#C48A5A] ring-2 ring-[#140905]" />
                  )}
                </Link>
              </div>
            );
          })}

          {/* Notification Bell in Espresso Rail */}
          <button
            type="button"
            onClick={onBell}
            title="Notifications"
            className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1F1009] text-[#A89285] transition hover:bg-[#321C0F] hover:text-[#FAF6F0]"
          >
            <Bell size={18} />
            {(unreadCount > 0 || previewAlerts.length > 0) && (
              <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-[#E7D6C1] ring-2 ring-[#1F1009]" />
            )}
          </button>

          {/* Light Sand "+" Create Button */}
          <Link
            href={isLeadManager ? "/lead-list" : "/projects/new"}
            onClick={onNavigate}
            title={isLeadManager ? "Leads" : "New Quotation / Booking"}
            className="mt-0.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#321C0F] text-[#E7D6C1] transition hover:bg-[#E7D6C1] hover:text-[#1C0D06]"
          >
            <Plus size={19} />
          </Link>
        </div>

        {/* Bottom Theme Mode / Settings / Expand / Logout on Espresso Rail */}
        <div className="flex flex-col items-center gap-2">
          <ThemeModeToggle variant="rail" />
          {collapsed && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expand sidebar"
              className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#1F1009] text-[#A89285] hover:bg-[#321C0F] hover:text-[#FAF6F0]"
            >
              <ChevronsRight size={17} />
            </button>
          )}
          {isOwner && (
            <Link
              href="/settings"
              onClick={onNavigate}
              title="Settings"
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-2xl transition",
                pathname.startsWith("/settings")
                  ? "bg-[#E7D6C1] text-[#1C0D06] shadow-[0_8px_18px_-6px_rgba(231,214,193,0.45)]"
                  : "bg-[#1F1009] text-[#A89285] hover:bg-[#321C0F] hover:text-[#FAF6F0]"
              )}
            >
              <Settings size={17} />
            </Link>
          )}
          <Link
            href="/"
            title="Log out"
            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#1F1009] text-[#A89285] transition hover:bg-[#3D1816] hover:text-[#E7D6C1]"
          >
            <LogOut size={16} />
          </Link>
        </div>
      </div>

      {/* ==================== ZONE 2: DARK ESPRESSO SIDEBAR (#1C0D06) + LIGHT CREAM ACCENTS (#E7D6C1) ==================== */}
      {!collapsed && (
        <div className="relative flex w-[254px] shrink-0 flex-col overflow-hidden bg-gradient-to-b from-[#20110C] via-[#1C0D06] to-[#190C04] px-4 py-4 text-[#FAF6F0] shadow-[0_20px_50px_-15px_rgba(20,9,5,0.65)]">
          {/* Subtle Warm Sand Glow */}
          <div className="pointer-events-none absolute -left-10 top-10 h-48 w-48 rounded-full bg-[#E7D6C1]/10 blur-3xl" />
          <div className="pointer-events-none absolute -right-12 bottom-16 h-44 w-44 rounded-full bg-[#C48A5A]/8 blur-3xl" />

          {/* Top Header: Circular "<<" Collapse + Bold Title + Settings */}
          <div className="relative z-10 mb-3.5 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              {onToggleCollapse && (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  title="Collapse panel"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#45342C] bg-[#321C0F] text-[#C4B0A4] transition hover:border-[#E7D6C1]/50 hover:bg-[#3D2115] hover:text-[#FAF6F0]"
                >
                  <ChevronsLeft size={14} />
                </button>
              )}
              {editingBrand ? (
                <input
                  autoFocus
                  value={brandDraft}
                  onChange={(e) => setBrandDraft(e.target.value)}
                  onBlur={() => {
                    s.setBrand({ name: brandDraft.trim() || s.brand.name });
                    setEditingBrand(false);
                  }}
                  onKeyDown={(e) =>
                    e.key === "Enter" && (e.target as HTMLInputElement).blur()
                  }
                  className="min-w-0 flex-1 rounded-lg border border-[#E7D6C1]/60 bg-[#321C0F] px-2 py-0.5 text-sm font-bold text-[#FAF6F0] outline-none"
                />
              ) : (
                <div className="truncate text-[16px] font-bold tracking-tight text-[#FAF6F0]">
                  {activeHeaderTitle}
                </div>
              )}
            </div>

            {isOwner && (
              <Link
                href="/settings"
                onClick={onNavigate}
                title="Studio Settings"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#45342C] bg-[#321C0F] text-[#C4B0A4] transition hover:border-[#E7D6C1]/50 hover:bg-[#3D2115] hover:text-[#FAF6F0]"
              >
                <Settings size={14} />
              </Link>
            )}
          </div>

          {/* Search Bar */}
          <div className="relative z-10 mb-4 flex items-center gap-2 border-b border-[#321C0F] pb-3">
            <Search size={14} className="shrink-0 text-[#A89285]" />
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              className="min-w-0 flex-1 bg-transparent text-[12.5px] text-[#FAF6F0] placeholder:text-[#8E776B] outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="text-[#A89285] hover:text-[#FAF6F0]"
              >
                <X size={13} />
              </button>
            ) : (
              <span className="rounded-lg border border-[#45342C] bg-[#2A160C] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#C4B0A4]">
                ⌘K
              </span>
            )}
          </div>

          {/* Scrollable Navigation Tree */}
          <div className="scrollbar-thin relative z-10 flex-1 space-y-4 overflow-y-auto pr-0.5">
            {/* 1. Dashboard Primary Light Sand Pill */}
            <div>
              <Link
                href="/dashboard"
                onClick={onNavigate}
                className={cn(
                  "flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[13px] font-semibold transition-all",
                  pathname === "/dashboard"
                    ? "bg-[#E7D6C1] text-[#1C0D06] shadow-[0_10px_26px_-4px_rgba(231,214,193,0.35)]"
                    : "bg-[#2B170D] text-[#E6D5C8] hover:bg-[#3D2115] hover:text-[#FAF6F0]"
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Home size={15} className="shrink-0" />
                  <span>Dashboard</span>
                </span>
                <ChevronRight size={14} className="opacity-85" />
              </Link>
            </div>

            {/* Studio Modules Header + Pencil */}
            <div>
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="truncate text-[11.5px] font-medium text-[#A89285]">
                  {s.brand.name || "Studio Workspace"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setBrandDraft(s.brand.name || "Studio CRM");
                    setEditingBrand(true);
                  }}
                  title="Edit studio name"
                  className="text-[#8E776B] transition hover:text-[#FAF6F0]"
                >
                  <Pencil size={12} />
                </button>
              </div>

              {/* 2 -> 8 Collapsible Folder Hierarchy */}
              <div className="space-y-1">
                {filteredGroups.map((group) => {
                  const hasChildren = Boolean(group.children?.length);
                  const isOpen = !!openFolders[group.id];
                  const groupActive = isGroupRouteActive(group);

                  if (!hasChildren) {
                    return (
                      <Link
                        key={group.id}
                        href={group.href}
                        onClick={onNavigate}
                        className={cn(
                          "flex items-center justify-between rounded-xl px-2.5 py-2 text-[13px] transition",
                          groupActive
                            ? "bg-[#E7D6C1] font-semibold text-[#1C0D06] shadow-[0_8px_22px_-4px_rgba(231,214,193,0.35)]"
                            : "text-[#CCB9AD] hover:bg-[#2E190E] hover:text-[#FAF6F0]"
                        )}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Folder
                            size={15}
                            className={cn(
                              "shrink-0",
                              groupActive ? "text-[#1C0D06]" : "text-[#A89285]"
                            )}
                          />
                          <span className="truncate">{group.label}</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          {group.badge ? (
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold tabular",
                                groupActive
                                  ? "bg-[#1C0D06]/15 text-[#1C0D06]"
                                  : "bg-[#321C0F] text-[#D8C5B8]"
                              )}
                            >
                              {group.badge}
                            </span>
                          ) : null}
                          <ChevronRight
                            size={13}
                            className={
                              groupActive ? "text-[#1C0D06]/80" : "text-[#8E776B]"
                            }
                          />
                        </div>
                      </Link>
                    );
                  }

                  return (
                    <div key={group.id}>
                      <div
                        className={cn(
                          "flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-[13px] transition",
                          groupActive
                            ? "border border-[#5A4232] bg-[#3D2115] font-semibold text-[#FAF6F0] shadow-[0_6px_18px_-6px_rgba(20,9,5,0.7)]"
                            : isOpen
                              ? "bg-[#2C180E] font-semibold text-[#FAF6F0] hover:bg-[#3D2115]"
                              : "text-[#CCB9AD] hover:bg-[#2E190E] hover:text-[#FAF6F0]"
                        )}
                      >
                        <Link
                          href={group.href}
                          onClick={() => {
                            setOpenFolders((prev) => ({
                              ...prev,
                              [group.id]: true,
                            }));
                            onNavigate?.();
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 truncate"
                        >
                          {isOpen ? (
                            <FolderOpen
                              size={15}
                              className={cn(
                                "shrink-0",
                                groupActive ? "text-[#E7D6C1]" : "text-[#D8C5B8]"
                              )}
                            />
                          ) : (
                            <Folder
                              size={15}
                              className={cn(
                                "shrink-0",
                                groupActive ? "text-[#E7D6C1]" : "text-[#A89285]"
                              )}
                            />
                          )}
                          <span className="truncate">{group.label}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenFolders((prev) => ({
                              ...prev,
                              [group.id]: !prev[group.id],
                            }));
                          }}
                          aria-label={`Toggle ${group.label}`}
                          className="ml-1 flex items-center gap-1.5 rounded-md p-0.5"
                        >
                          {group.badge ? (
                            <span
                              className={cn(
                                "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular",
                                groupActive
                                  ? "bg-[#E7D6C1]/20 text-[#FAF6F0]"
                                  : "bg-[#321C0F] text-[#D8C5B8]"
                              )}
                            >
                              {group.badge}
                            </span>
                          ) : null}
                          <ChevronDown
                            size={13}
                            className={cn(
                              "transition-transform",
                              groupActive ? "text-[#E7D6C1]" : "text-[#8E776B]",
                              isOpen ? "rotate-180" : "-rotate-90"
                            )}
                          />
                        </button>
                      </div>

                      {isOpen && group.children && (
                        <div className="ml-4 mt-1 border-l border-[#3D2418] pl-3 space-y-0.5">
                          {group.children.map((child) => {
                            if (child.children?.length) {
                              const nestedOpen = openNested[child.href] ?? true;
                              return (
                                <div key={child.label}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenNested((prev) => ({
                                        ...prev,
                                        [child.href]: !nestedOpen,
                                      }))
                                    }
                                    className="relative flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[12.5px] font-medium text-[#CCB9AD] transition hover:text-[#FAF6F0] before:absolute before:-left-3 before:top-1/2 before:h-[1px] before:w-2.5 before:bg-[#3D2418]"
                                  >
                                    <span className="flex items-center gap-2 truncate">
                                      <Folder
                                        size={13.5}
                                        className="shrink-0 text-[#A89285]"
                                      />
                                      <span className="truncate">{child.label}</span>
                                    </span>
                                    <ChevronDown
                                      size={12}
                                      className={cn(
                                        "text-[#8E776B] transition-transform",
                                        nestedOpen ? "rotate-180" : "-rotate-90"
                                      )}
                                    />
                                  </button>
                                  {nestedOpen && (
                                    <div className="ml-3.5 mt-0.5 border-l border-[#3D2418] pl-3 space-y-0.5">
                                      {child.children.map((subItem) => {
                                        const subActive = isRouteActive(
                                          subItem.href
                                        );
                                        return (
                                          <Link
                                            key={subItem.href + subItem.label}
                                            href={subItem.href}
                                            onClick={onNavigate}
                                            className={cn(
                                              "relative flex items-center justify-between rounded-lg px-2 py-1.5 text-[12px] transition before:absolute before:-left-3 before:top-1/2 before:h-[1px] before:w-2.5",
                                              subActive
                                                ? "bg-[#3D2115] font-semibold text-[#FAF6F0] before:bg-[#E7D6C1]"
                                                : "text-[#B5A094] hover:text-[#FAF6F0] before:bg-[#3D2418]"
                                            )}
                                          >
                                            <span className="truncate">
                                              {subItem.label}
                                            </span>
                                            {subItem.badge ? (
                                              <span
                                                className={cn(
                                                  "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular",
                                                  subActive
                                                    ? "bg-[#E7D6C1]/20 text-[#FAF6F0]"
                                                    : "bg-[#321C0F] text-[#C4B0A4]"
                                                )}
                                              >
                                                {subItem.badge}
                                              </span>
                                            ) : null}
                                          </Link>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            }

                            const childActive = isRouteActive(child.href);
                            return (
                              <Link
                                key={child.href + child.label}
                                href={child.href}
                                onClick={onNavigate}
                                className={cn(
                                  "relative flex items-center justify-between rounded-lg px-2 py-1.5 text-[12.5px] transition before:absolute before:-left-3 before:top-1/2 before:h-[1px] before:w-2.5",
                                  childActive
                                    ? "bg-[#3D2115] font-semibold text-[#FAF6F0] before:bg-[#E7D6C1]"
                                    : "text-[#B5A094] hover:bg-[#2B170D] hover:text-[#FAF6F0] before:bg-[#3D2418]"
                                )}
                              >
                                <span className="flex items-center gap-2 truncate">
                                  <Folder
                                    size={13.5}
                                    className={cn(
                                      "shrink-0",
                                      childActive ? "text-[#E7D6C1]" : "text-[#8E776B]"
                                    )}
                                  />
                                  <span className="truncate">{child.label}</span>
                                </span>
                                {child.badge ? (
                                  <span
                                    className={cn(
                                      "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular",
                                      childActive
                                        ? "bg-[#E7D6C1]/20 text-[#FAF6F0]"
                                        : "bg-[#321C0F] text-[#C4B0A4]"
                                    )}
                                  >
                                    {child.badge}
                                  </span>
                                ) : (
                                  <ChevronRight
                                    size={12}
                                    className={childActive ? "text-[#E7D6C1]" : "text-[#8E776B]"}
                                  />
                                )}
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* "+ New Booking" Pill Button */}
            <div className="pt-1">
              <Link
                href={isLeadManager ? "/lead-list" : "/projects/new"}
                onClick={onNavigate}
                className="flex items-center gap-2.5 rounded-2xl border border-[#5C453A] bg-[#45342C] px-3.5 py-2.5 text-[12.5px] font-semibold text-[#FAF6F0] transition hover:border-[#E7D6C1] hover:bg-[#523C32]"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#E7D6C1] text-[#1C0D06]">
                  <Plus size={12} strokeWidth={3} />
                </span>
                <span>{isLeadManager ? "New Enquiry" : "New Booking"}</span>
              </Link>
            </div>
          </div>

          {/* Bottom Notifications Card */}
          <div className="relative z-10 mt-4 rounded-[22px] border border-[#45342C]/70 bg-gradient-to-br from-[#321C0F] via-[#27150B] to-[#1C0D06] p-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#C4B0A4]">
                  Notifications
                </span>
                <span className="rounded-full bg-[#E7D6C1] px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold leading-none text-[#1C0D06] tabular">
                  {unreadCount || previewAlerts.length}
                </span>
              </div>
              <button
                type="button"
                onClick={onBell}
                className="text-[10.5px] font-semibold text-[#E7D6C1] hover:text-[#FAF6F0]"
              >
                View all
              </button>
            </div>

            <div className="space-y-1.5">
              {previewAlerts.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.notifId) {
                      s.patch("notifications", item.notifId, { read: true });
                    }
                    onNavigate?.();
                    if (item.href) router.push(item.href);
                    else onBell();
                  }}
                  className="group relative flex w-full items-center gap-2.5 rounded-xl bg-[#45342C]/55 p-2 text-left transition hover:bg-[#45342C]"
                >
                  {item.unread && (
                    <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#E7D6C1]" />
                  )}
                  <div className="relative shrink-0">
                    <div
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br text-[11px] font-extrabold text-[#1C0D06]",
                        item.tone
                      )}
                    >
                      {(item.actor || "S").charAt(0).toUpperCase()}
                    </div>
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#27150B] bg-[#C48A5A]" />
                  </div>
                  <div className="min-w-0 flex-1 pr-2">
                    <div className="truncate text-[11.5px] font-bold text-[#FAF6F0]">
                      {item.actor}
                    </div>
                    <div className="truncate text-[10.5px] text-[#C4B0A4]">
                      {item.text}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FloatingIconSidebar({
  expanded,
  onToggleExpand,
  onBell,
}: {
  expanded: boolean;
  onToggleExpand: () => void;
  onBell: () => void;
}) {
  const pathname = usePathname();
  const s = useStore();
  const isOwner = canSeeCosts(s.session.role);
  const isLeadManager = s.session.role === "staff";

  const newLeadsCount = s.leads.filter((l) => l.status === "new").length;
  const pendingHandoversCount = s.handovers.filter(
    (h) => h.status === "received" || h.status === "verified"
  ).length;

  const items = [
    {
      id: "dashboard",
      href: "/dashboard",
      label: "Dashboard",
      icon: Home,
      active: pathname === "/dashboard" || pathname.startsWith("/activity"),
      show: true,
    },
    {
      id: "leads",
      href: "/lead-list",
      label: "Leads & Sales",
      icon: Users,
      active: ["/lead-list", "/proposals", "/funnel", "/sales-reports"].some(
        (p) => pathname.startsWith(p)
      ),
      badgeDot: newLeadsCount > 0,
      show: true,
    },
    {
      id: "projects",
      href: "/projects",
      label: "Project Management",
      icon: FolderKanban,
      active: pathname.startsWith("/projects"),
      show: !isLeadManager,
    },
    {
      id: "project-board",
      href: "/project-board",
      label: "Project",
      icon: Kanban,
      active: pathname.startsWith("/project-board"),
      show: !isLeadManager,
    },
    {
      id: "scheduler",
      href: "/calendar",
      label: "Scheduler",
      icon: CalendarDays,
      active: pathname.startsWith("/calendar"),
      show: !isLeadManager,
    },
    {
      id: "production",
      href: "/task-manager",
      label: "Production",
      icon: Clapperboard,
      active: ["/task-manager", "/handover"].some((p) =>
        pathname.startsWith(p)
      ),
      badgeDot: pendingHandoversCount > 0,
      show: !isLeadManager,
    },
    {
      id: "post",
      href: "/post-production",
      label: "Post-Production",
      icon: Film,
      active: pathname.startsWith("/post-production"),
      show: !isLeadManager,
    },
    {
      id: "finance",
      href: "/payments",
      label: "Finance",
      icon: Wallet,
      active: ["/payments", "/advance", "/finance"].some((p) =>
        pathname.startsWith(p)
      ),
      show: isOwner && !isLeadManager,
    },
    {
      id: "settings",
      href: "/settings",
      label: "Settings",
      icon: Settings,
      active: [
        "/settings",
        "/event-manager",
        "/team",
        "/deliverables",
        "/terms",
        "/reminders",
        "/templates",
        "/billing",
      ].some((p) => pathname.startsWith(p)),
      show: isOwner,
    },
  ].filter((x) => x.show);

  const isOmni = true;

  return (
    <aside className="pointer-events-none fixed left-3.5 top-[10%] z-40 hidden lg:flex">
      <nav
        aria-label="Main navigation"
        className={cn(
          "pointer-events-auto flex flex-col gap-2 py-3.5 transition-all duration-200",
          isOmni
            ? "border border-white/[0.12] bg-gradient-to-b from-[#1A1F2E] via-[#131722] to-[#0E111A] shadow-[0_20px_42px_-10px_rgba(17,19,24,0.45)]"
            : "border border-white/[0.1] bg-gradient-to-b from-[#33221A] via-[#2B1C15] to-[#21150F] shadow-[0_20px_42px_-8px_rgba(28,13,6,0.55)]",
          expanded
            ? "w-[232px] items-stretch rounded-[28px] px-3"
            : "w-[60px] items-center rounded-full px-1.5"
        )}
      >
        {/* Top Menu Expand / Collapse Button */}
        <div
          className={cn(
            "flex items-center",
            expanded ? "justify-between px-1 pb-1" : "justify-center"
          )}
        >
          {expanded && (
            <span className="truncate text-[13.5px] font-extrabold tracking-tight text-[#FAF6F0]">
              {s.brand.name || "Studio CRM"}
            </span>
          )}
          <button
            type="button"
            onClick={onToggleExpand}
            aria-label={expanded ? "Collapse menu" : "Expand menu"}
            title={expanded ? "Collapse menu" : "Expand menu"}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/[0.1] text-[#FAF6F0] transition hover:bg-[#FAF6F0] hover:text-[#1C0D06]"
          >
            {expanded ? <X size={18} /> : <MenuIcon size={19} />}
          </button>
        </div>

        <div className={cn("h-[1px] bg-white/12", expanded ? "mx-1" : "w-6")} />

        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.id}
              className={cn(
                "group relative flex items-center",
                expanded ? "w-full" : "w-full justify-center"
              )}
            >
              <Link
                href={item.href}
                aria-label={item.label}
                className={cn(
                  "relative flex items-center transition-all duration-150",
                  expanded
                    ? "h-10 w-full gap-3 rounded-2xl px-3 text-[13px]"
                    : "h-11 w-11 justify-center rounded-full",
                  item.active
                    ? "bg-[#FAF6F0] font-bold text-[#1C0D06] shadow-[0_6px_16px_rgba(0,0,0,0.35)]"
                    : "font-medium text-[#FAF6F0]/85 hover:bg-white/[0.1] hover:text-white"
                )}
              >
                <Icon
                  size={expanded ? 18 : 20}
                  strokeWidth={item.active ? 2.3 : 1.9}
                  className="shrink-0"
                />
                {expanded && <span className="truncate">{item.label}</span>}
                {item.badgeDot && !item.active && (
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full bg-[#E5A024]",
                      expanded ? "ml-auto shrink-0" : "absolute right-2 top-2"
                    )}
                  />
                )}
              </Link>
              {!expanded && (
                <span className="pointer-events-none absolute left-[66px] z-50 whitespace-nowrap rounded-lg border border-[#E7D6C1] bg-[#FAF6F0] px-2.5 py-1 text-[11.5px] font-bold text-[#1C0D06] opacity-0 shadow-md transition-opacity group-hover:opacity-100">
                  {item.label}
                </span>
              )}
            </div>
          );
        })}

        <div className={cn("my-0.5 h-[1px] bg-white/12", expanded ? "mx-1" : "w-6")} />

        <div
          className={cn(
            "group relative flex items-center",
            expanded ? "w-full" : "w-full justify-center"
          )}
        >
          <button
            type="button"
            onClick={onBell}
            aria-label="Notifications"
            className={cn(
              "relative flex items-center text-[#FAF6F0]/85 transition hover:bg-white/[0.1] hover:text-white",
              expanded
                ? "h-10 w-full gap-3 rounded-2xl px-3 text-[13px] font-medium"
                : "h-11 w-11 justify-center rounded-full"
            )}
          >
            <Bell size={expanded ? 18 : 19} className="shrink-0" />
            {expanded && <span className="truncate">Notifications</span>}
            {s.notifications.some((n) => !n.read) && (
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full bg-[#E5A024]",
                  expanded ? "ml-auto shrink-0" : "absolute right-2.5 top-2.5"
                )}
              />
            )}
          </button>
          {!expanded && (
            <span className="pointer-events-none absolute left-[66px] z-50 whitespace-nowrap rounded-lg border border-[#E7D6C1] bg-[#FAF6F0] px-2.5 py-1 text-[11.5px] font-bold text-[#1C0D06] opacity-0 shadow-md transition-opacity group-hover:opacity-100">
              Notifications
            </span>
          )}
        </div>

        <div
          className={cn(
            "group relative flex items-center",
            expanded ? "w-full" : "w-full justify-center"
          )}
        >
          <Link
            href="/login"
            aria-label="Log out"
            className={cn(
              "flex items-center text-[#FAF6F0]/85 transition hover:bg-white/[0.1] hover:text-white",
              expanded
                ? "h-10 w-full gap-3 rounded-2xl px-3 text-[13px] font-medium"
                : "h-11 w-11 justify-center rounded-full"
            )}
          >
            <LogOut size={expanded ? 18 : 19} className="shrink-0" />
            {expanded && <span className="truncate">Log out</span>}
          </Link>
          {!expanded && (
            <span className="pointer-events-none absolute left-[66px] z-50 whitespace-nowrap rounded-lg border border-[#E7D6C1] bg-[#FAF6F0] px-2.5 py-1 text-[11.5px] font-bold text-[#1C0D06] opacity-0 shadow-md transition-opacity group-hover:opacity-100">
              Log out
            </span>
          )}
        </div>
      </nav>
    </aside>
  );
}

function FloatingBottomDock({ expanded }: { expanded: boolean }) {
  const pathname = usePathname();
  const s = useStore();
  const isOwner = canSeeCosts(s.session.role);
  const isLeadManager = s.session.role === "staff";

  type DockItem = { label: string; href: string; active: boolean };

  const dockItems: DockItem[] = React.useMemo(() => {
    const onLeads = ["/lead-list", "/proposals", "/funnel", "/sales-reports"].some(
      (p) => pathname.startsWith(p)
    );
    const onProjects = pathname.startsWith("/projects") || pathname.startsWith("/project-board");
    const onScheduler = pathname.startsWith("/calendar");
    const onProduction = ["/task-manager", "/handover"].some((p) =>
      pathname.startsWith(p)
    );
    const onPost = pathname.startsWith("/post-production");
    const onFinance = ["/payments", "/advance", "/finance"].some((p) =>
      pathname.startsWith(p)
    );
    const onSettings = [
      "/settings",
      "/event-manager",
      "/team",
      "/deliverables",
      "/terms",
      "/reminders",
      "/templates",
      "/billing",
    ].some((p) => pathname.startsWith(p));

    if (onLeads) {
      return [
        { label: "Overview", href: "/dashboard", active: pathname === "/dashboard" },
        { label: "All Leads", href: "/lead-list", active: pathname.startsWith("/lead-list") },
        { label: "Proposals", href: "/proposals", active: pathname.startsWith("/proposals") },
        { label: "Lead Reports", href: "/sales-reports", active: pathname.startsWith("/sales-reports") },
      ];
    }
    if (onProjects) {
      return [
        { label: "Projects", href: "/projects", active: pathname.startsWith("/projects") },
        { label: "Project Board", href: "/project-board", active: pathname.startsWith("/project-board") },
      ];
    }
    if (onScheduler) {
      return [
        { label: "Overview", href: "/dashboard", active: pathname === "/dashboard" },
        { label: "Scheduler", href: "/calendar", active: pathname.startsWith("/calendar") },
      ];
    }
    if (onProduction) {
      return [
        { label: "Overview", href: "/dashboard", active: pathname === "/dashboard" },
        { label: "Tasks", href: "/task-manager", active: pathname.startsWith("/task-manager") },
        { label: "Handover", href: "/handover", active: pathname.startsWith("/handover") },
      ];
    }
    if (onPost) {
      return [
        { label: "Editing Board", href: "/post-production", active: pathname === "/post-production" },
        { label: "Client Selection", href: "/post-production/selection", active: pathname.startsWith("/post-production/selection") },
        { label: "Video Reviews", href: "/post-production/reviews", active: pathname.startsWith("/post-production/reviews") },
        { label: "Printing", href: "/post-production/printing", active: pathname.startsWith("/post-production/printing") },
      ];
    }
    if (onFinance) {
      return [
        { label: "Payments", href: "/payments", active: pathname.startsWith("/payments") },
        { label: "Expenses", href: "/finance?tab=expenses", active: pathname === "/finance" },
        { label: "Payouts", href: "/finance?tab=payouts", active: false },
        { label: "P&L Reports", href: "/finance?tab=reports", active: false },
      ];
    }
    if (onSettings) {
      return [
        { label: "Settings", href: "/settings", active: pathname.startsWith("/settings") },
        { label: "Events", href: "/event-manager", active: pathname.startsWith("/event-manager") },
        ...(isOwner ? [{ label: "Team", href: "/team", active: pathname.startsWith("/team") }] : []),
        { label: "Deliverables", href: "/deliverables", active: pathname.startsWith("/deliverables") },
        { label: "Terms", href: "/terms", active: pathname.startsWith("/terms") },
        { label: "Reminders", href: "/reminders", active: pathname.startsWith("/reminders") },
      ];
    }
    return [
      { label: "Overview", href: "/dashboard", active: pathname === "/dashboard" },
      ...(isOwner ? [{ label: "Activity", href: "/activity", active: pathname.startsWith("/activity") }] : []),
      { label: "Leads", href: "/lead-list", active: pathname.startsWith("/lead-list") },
      ...(!isLeadManager ? [{ label: "Projects", href: "/projects", active: pathname.startsWith("/projects") }] : []),
      ...(!isLeadManager ? [{ label: "Shoots", href: "/calendar", active: pathname.startsWith("/calendar") }] : []),
      ...(!isLeadManager ? [{ label: "Editing", href: "/post-production", active: pathname.startsWith("/post-production") }] : []),
      ...(isOwner && !isLeadManager ? [{ label: "Reports", href: "/finance?tab=reports", active: pathname.startsWith("/finance") }] : []),
    ];
  }, [pathname, isOwner, isLeadManager]);

  const isOmniDock = true;

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-3 transition-all duration-200",
        expanded ? "lg:pl-[256px]" : "lg:pl-[86px]"
      )}
    >
      <nav
        aria-label="Quick navigation bar"
        className={cn(
          "pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto no-scrollbar rounded-full p-1.5",
          isOmniDock
            ? "border border-white/[0.12] bg-gradient-to-b from-[#1A1F2E] via-[#131722] to-[#0E111A] shadow-[0_20px_44px_-10px_rgba(17,19,24,0.45)]"
            : "border border-white/[0.08] bg-gradient-to-b from-[#33221A] via-[#2B1C15] to-[#22150F] shadow-[0_20px_44px_-8px_rgba(28,13,6,0.55)]"
        )}
      >
        {dockItems.map((item, idx) => {
          const prevActive = idx > 0 && dockItems[idx - 1].active;
          const showDivider = idx > 0 && !item.active && !prevActive;
          return (
            <React.Fragment key={item.href + item.label}>
              {showDivider && (
                <span
                  aria-hidden="true"
                  className="mx-0.5 h-3.5 w-[1px] shrink-0 bg-white/15"
                />
              )}
              <Link
                href={item.href}
                className={cn(
                  "whitespace-nowrap rounded-full px-4 py-2 text-[13px] transition-all duration-150",
                  item.active
                    ? "bg-[#FAF6F0] px-5 font-bold text-[#1C0D06] shadow-xs"
                    : "font-medium text-[#D8C7BA] hover:text-[#FAF6F0]"
                )}
              >
                {item.label}
              </Link>
            </React.Fragment>
          );
        })}

        <Link
          href={isLeadManager ? "/lead-list" : "/projects/new"}
          title={isLeadManager ? "New Enquiry" : "New Booking / Quotation"}
          aria-label={isLeadManager ? "New Enquiry" : "New Booking / Quotation"}
          className="ml-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FAF6F0] text-[#1C0D06] shadow-xs transition hover:scale-105 hover:bg-white"
        >
          <Plus size={18} strokeWidth={2.6} />
        </Link>
      </nav>
    </div>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isCloudboardSurface =
    pathname === "/dashboard" ||
    [
      "/lead-list",
      "/proposals",
      "/sales-reports",
      "/funnel",
      "/projects",
      "/project-board",
      "/event-manager",
      "/task-manager",
      "/team",
      "/deliverables",
      "/terms",
      "/calendar",
      "/reminders",
      "/handover",
      "/post-production",
    ].some((p) => pathname === p || pathname.startsWith(p + "/"));
  const [sidebarExpanded, setSidebarExpanded] = React.useState(false);
  const [mobile, setMobile] = React.useState(false);
  const [bell, setBell] = React.useState(false);
  const role = useStore((s) => s.session.role);
  const setSession = useStore((s) => s.setSession);

  React.useEffect(() => {
    const onOpenBell = () => setBell(true);
    window.addEventListener("studio_crm_open_notifications", onOpenBell);
    return () =>
      window.removeEventListener("studio_crm_open_notifications", onOpenBell);
  }, []);

  React.useEffect(() => {
    let alive = true;
    void (async () => {
      const st = useStore.getState();
      if (["owner", "admin", "staff"].includes(st.session.role)) {
        await api.ensureAdminSession().catch(() => false);
      }
      if (!alive) return;
      syncShootsToServer(st, st.projects, false, true);
      await st.syncFromBackend();
    })();
    return () => {
      alive = false;
    };
  }, [role]);

  const isOmniRoute = true;

  return (
    <div className={cn(isOmniRoute ? "omni-surface" : "mint-surface", "flex min-h-screen")}>
      <ThemeBootstrapper />

      {/* Desktop Left Floating Pill Icon Sidebar (expandable via top Menu button) */}
      <React.Suspense fallback={null}>
        <FloatingIconSidebar
          expanded={sidebarExpanded}
          onToggleExpand={() => setSidebarExpanded((v) => !v)}
          onBell={() => setBell(true)}
        />
      </React.Suspense>

      {/* Mobile Drawer Sidebar */}
      {mobile && (
        <div
          className="fixed inset-0 z-50 bg-[#1C0D06]/55 backdrop-blur-xs lg:hidden"
          onClick={() => setMobile(false)}
        >
          <aside
            className="h-full w-[320px] max-w-[92vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <React.Suspense fallback={null}>
              <CloudboardSidebar
                collapsed={false}
                onNavigate={() => setMobile(false)}
                onBell={() => {
                  setMobile(false);
                  setBell(true);
                }}
              />
            </React.Suspense>
          </aside>
        </div>
      )}

      {/* Main Content Area — Full Omni or Warm Cream with left clearance for floating pill */}
      <div
        className={cn(
          isOmniRoute ? "omni-surface" : "mint-surface",
          "min-w-0 flex-1 transition-all duration-200",
          sidebarExpanded ? "lg:pl-[256px]" : "lg:pl-[86px]"
        )}
      >
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-card/95 px-4 py-3 backdrop-blur lg:hidden">
          <IconButton label="Open menu" onClick={() => setMobile(true)}>
            <MenuIcon size={20} />
          </IconButton>
          <span className="font-extrabold tracking-tight text-ink">
            Studio CRM
          </span>
          <div className="flex items-center gap-1.5">
            <ThemeModeToggle variant="icon" />
            <IconButton label="Notifications" onClick={() => setBell(true)}>
              <Bell size={19} />
            </IconButton>
          </div>
        </header>

        {!["owner", "admin", "staff"].includes(role) && (
          <div className="flex items-center justify-between gap-2 bg-warn-soft px-4 py-2 text-[13px] text-warn">
            You are viewing the admin app as a {role}. In production this role
            would be redirected to its own app.
            <button
              className="font-semibold underline"
              onClick={() => {
                setSession({ role: "owner", memberId: "m_owner" });
                void api
                  .ensureAdminSession()
                  .then(() => useStore.getState().syncFromBackend());
              }}
            >
              Switch to owner
            </button>
          </div>
        )}

        <div>
          <main
            className={cn(
              isCloudboardSurface
                ? "min-h-screen w-full pb-10"
                : "min-h-screen w-full px-4 py-6 pb-10 sm:px-6 lg:px-8 lg:py-7 lg:pb-10"
            )}
          >
            <PlanGate>{children}</PlanGate>
          </main>
        </div>
      </div>

      <NotificationsPanel open={bell} onClose={() => setBell(false)} />
    </div>
  );
}

/** Locks the app when the plan has ended (or a page needs a higher plan). Billing and Settings always stay open. */
function PlanGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const role = useStore((s) => s.session.role);
  if (!allowedPath(role, pathname))
    return (
      <Locked
        title="No access"
        text={`Your role (${ACCESS_ROLE_LABEL.lead_manager}) can open the Dashboard and Leads & Sales only. Ask the studio owner if you need more access.`}
      />
    );
  const sub = useStore((s) => s.subscription);
  const st = planStatus(sub);
  const open =
    pathname.startsWith("/billing") || pathname.startsWith("/settings");
  const feature = pathname.startsWith("/finance")
    ? "finance"
    : pathname.startsWith("/lead-list/sources") ||
      pathname.startsWith("/leads/sources")
      ? "sheet_sync"
      : null;
  if (sub.suspended)
    return (
      <Locked
        title="Account suspended"
        text="Please contact Studio CRM support to reactivate your studio. Your data is safe."
      />
    );
  if (!open && (st === "expired" || st === "none"))
    return (
      <Locked
        title={
          st === "expired"
            ? `Your plan ended on ${sub.ends.slice(8)}/${sub.ends.slice(5, 7)}`
            : "Choose a plan to start"
        }
        text="Your data is safe. Renew to unlock leads, proposals, projects, calendar and reminders."
      />
    );
  if (!open && feature && !hasFeature(sub, feature))
    return (
      <Locked
        title={
          feature === "finance"
            ? "Finance & reports are in Pro and Business"
            : "Google Sheet lead sync is in Pro and Business"
        }
        text="Upgrade your plan to unlock this page."
      />
    );
  return <>{children}</>;
}

const Locked = ({ title, text }: { title: string; text: string }) => (
  <div className="mx-auto mt-16 max-w-md rounded-card border border-line bg-card p-8 text-center text-ink shadow-card">
    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-warn-soft text-warn">
      <Lock size={24} />
    </span>
    <div className="mt-4 text-lg font-semibold">{title}</div>
    <p className="mt-1 text-sm text-muted">{text}</p>
    <Link href="/billing">
      <Button className="mt-5" size="lg" icon={<CreditCard size={17} />}>
        Choose a plan
      </Button>
    </Link>
  </div>
);

export const BackLink = ({ href, label }: { href: string; label: string }) => (
  <Link
    href={href}
    className="mb-2 inline-flex items-center gap-1 text-[13px] font-medium text-muted hover:text-ink"
  >
    ← {label}
  </Link>
);

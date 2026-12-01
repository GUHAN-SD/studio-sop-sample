"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Settings,
  LayoutTemplate,
  BellRing,
  Plug,
  CreditCard,
  History,
  CalendarDays,
  UserCog,
  Package,
  FileText,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/format";

function SettingsNavInner() {
  const s = useStore();
  const pathname = usePathname();
  const qs = useSearchParams();
  const tabParam = qs.get("tab") ?? "";
  const isOwner = s.session.role === "owner" || s.session.role === "admin";

  const templatesCount = s.templates.length;
  const activeRemindersCount = s.reminderRules.filter((r) => r.enabled).length;
  const activitiesCount = s.activities.length;
  const eventsCount = s.eventTypes.length;
  const membersCount = s.members.length;
  const deliverablesCount = s.deliverables.length;

  const tabs = [
    {
      id: "brand",
      href: "/settings?tab=brand",
      label: "Studio profile & branding",
      count: undefined as number | undefined,
      icon: Settings,
      isActive: pathname === "/settings" && tabParam !== "integrations",
      ownerOnly: false,
    },
    {
      id: "event-manager",
      href: "/event-manager",
      label: "Event manager",
      count: eventsCount as number | undefined,
      icon: CalendarDays,
      isActive: pathname.startsWith("/event-manager"),
      ownerOnly: false,
    },
    {
      id: "team",
      href: "/team",
      label: "Team management",
      count: membersCount as number | undefined,
      icon: UserCog,
      isActive: pathname.startsWith("/team"),
      ownerOnly: true,
    },
    {
      id: "deliverables",
      href: "/deliverables",
      label: "Deliverables management",
      count: deliverablesCount as number | undefined,
      icon: Package,
      isActive: pathname.startsWith("/deliverables"),
      ownerOnly: false,
    },
    {
      id: "terms",
      href: "/terms",
      label: "Terms & conditions",
      count: undefined as number | undefined,
      icon: FileText,
      isActive: pathname.startsWith("/terms"),
      ownerOnly: false,
    },
    {
      id: "reminders",
      href: "/reminders",
      label: "Reminders",
      count: activeRemindersCount as number | undefined,
      icon: BellRing,
      isActive: pathname.startsWith("/reminders"),
      ownerOnly: false,
    },
    {
      id: "templates",
      href: "/templates",
      label: "Message templates",
      count: templatesCount as number | undefined,
      icon: LayoutTemplate,
      isActive: pathname.startsWith("/templates"),
      ownerOnly: false,
    },
    {
      id: "integrations",
      href: "/settings?tab=integrations",
      label: "Integrations",
      count: 4 as number | undefined,
      icon: Plug,
      isActive: pathname === "/settings" && tabParam === "integrations",
      ownerOnly: false,
    },
    {
      id: "billing",
      href: "/billing",
      label: "Subscription",
      count: undefined as number | undefined,
      icon: CreditCard,
      isActive: pathname.startsWith("/billing"),
      ownerOnly: false,
    },
    {
      id: "activity",
      href: "/activity",
      label: "Activity log",
      count: activitiesCount as number | undefined,
      icon: History,
      isActive: pathname.startsWith("/activity"),
      ownerOnly: false,
    },
  ].filter((t) => isOwner || !t.ownerOnly);

  return (
    <div className="mb-5 no-scrollbar max-w-full overflow-x-auto">
      <div className="omni-card flex w-full min-w-max flex-nowrap items-center gap-1.5 rounded-full p-1.5">
        {tabs.map((sp) => {
          const active = sp.isActive;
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

export function SettingsNav() {
  return (
    <React.Suspense fallback={null}>
      <SettingsNavInner />
    </React.Suspense>
  );
}

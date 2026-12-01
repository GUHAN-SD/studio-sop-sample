"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Wallet,
  HandCoins,
  PiggyBank,
  Users,
  Megaphone,
  BarChart3,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/format";

function FinanceNavInner() {
  const s = useStore();
  const pathname = usePathname();
  const qs = useSearchParams();
  const tabParam = qs.get("tab") ?? "";
  const scopeParam = qs.get("scope") ?? "";
  const focusParam = qs.get("focus") ?? "";

  const paymentsCount = s.payments.length;
  const projectExpensesCount = s.expenses.filter((e) => !!e.projectId).length;
  const overheadsCount = s.expenses.filter((e) => !e.projectId).length;

  const tabs = [
    {
      id: "payments",
      href: "/payments",
      label: "Payments & milestones",
      count: paymentsCount as number | undefined,
      icon: Wallet,
      isActive: pathname === "/payments" || pathname.startsWith("/advance"),
    },
    {
      id: "project-expenses",
      href: "/finance?tab=expenses&scope=project",
      label: "Project expenses",
      count: projectExpensesCount as number | undefined,
      icon: HandCoins,
      isActive: pathname === "/finance" && (!tabParam || tabParam === "expenses") && scopeParam !== "overhead",
    },
    {
      id: "overheads",
      href: "/finance?tab=expenses&scope=overhead",
      label: "Overheads",
      count: overheadsCount as number | undefined,
      icon: PiggyBank,
      isActive: pathname === "/finance" && (!tabParam || tabParam === "expenses") && scopeParam === "overhead",
    },
    {
      id: "payouts",
      href: "/finance?tab=payouts",
      label: "Crew payouts",
      count: undefined as number | undefined,
      icon: Users,
      isActive: pathname === "/finance" && tabParam === "payouts",
    },
    {
      id: "marketing",
      href: "/finance?tab=marketing",
      label: "Marketing spend",
      count: undefined as number | undefined,
      icon: Megaphone,
      isActive: pathname === "/finance" && (tabParam === "marketing" || focusParam === "marketing"),
    },
    {
      id: "reports",
      href: "/finance?tab=reports",
      label: "P&L reports",
      count: undefined as number | undefined,
      icon: BarChart3,
      isActive: pathname === "/finance" && tabParam === "reports" && focusParam !== "marketing",
    },
  ];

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

export function FinanceNav() {
  return (
    <React.Suspense fallback={null}>
      <FinanceNavInner />
    </React.Suspense>
  );
}

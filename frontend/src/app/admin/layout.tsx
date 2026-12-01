"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Building2,
  Receipt,
  Layers,
  ScrollText,
  LogOut,
  ShieldCheck,
  Menu as MenuIcon,
  X,
  ArrowUpRight,
} from "lucide-react";
import { useAdmin } from "@/lib/admin-store";
import { cn } from "@/lib/format";

const NAV = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/studios", label: "Photo Studios", icon: Building2 },
  { href: "/admin/payments", label: "Subscriptions & Payments", icon: Receipt },
  { href: "/admin/plans", label: "Plans & Pricing", icon: Layers },
  { href: "/admin/log", label: "Admin Audit Log", icon: ScrollText },
];

/** Platform Admin (Super Admin) Console — separate login & warm cream/espresso shell. */
export default function AdminConsoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useAdmin((a) => a.session);
  const logout = useAdmin((a) => a.logout);
  const [open, setOpen] = React.useState(false);
  const [hydrated, setHydrated] = React.useState(false);

  const isLogin = pathname === "/admin/login";

  // Hydrate persisted Platform Admin session on mount so refresh doesn't log out
  React.useEffect(() => {
    void Promise.resolve(useAdmin.persist.rehydrate()).finally(() =>
      setHydrated(true)
    );
  }, []);

  React.useEffect(() => {
    if (hydrated && !session && !isLogin) {
      router.replace("/admin/login");
    }
  }, [hydrated, session, isLogin, router]);

  React.useEffect(() => {
    const m = document.createElement("meta");
    m.name = "robots";
    m.content = "noindex";
    document.head.appendChild(m);
    return () => {
      m.remove();
    };
  }, []);

  if (isLogin) return <>{children}</>;

  if (!hydrated || !session) {
    return (
      <div className="mint-surface flex min-h-screen items-center justify-center text-sm font-semibold text-[var(--mint-muted)]">
        Checking Platform Admin session…
      </div>
    );
  }

  const Side = () => (
    <div className="flex h-full flex-col bg-gradient-to-b from-[#2B1911] via-[#21130C] to-[#160B06] text-[#FAF6F0]">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#6B4A3A] text-[#FAF6F0] shadow-md">
          <ShieldCheck size={19} />
        </span>
        <div className="min-w-0">
          <div className="truncate text-[15px] font-extrabold tracking-tight text-[#FAF6F0]">
            Studio CRM
          </div>
          <div className="text-[11px] font-semibold text-[#E7D6C1]/75">
            Super Admin Console
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1.5 px-3 py-4">
        {NAV.map((n) => {
          const active = n.exact
            ? pathname === n.href
            : pathname.startsWith(n.href);
          const Icon = n.icon;
          return (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[13.5px] font-semibold transition-all",
                active
                  ? "bg-[#FAF6F0] font-bold text-[#1C0D06] shadow-[0_8px_20px_rgba(0,0,0,0.3)]"
                  : "text-[#E7D6C1]/85 hover:bg-white/[0.08] hover:text-white"
              )}
            >
              <Icon size={17} />
              <span className="truncate">{n.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-white/10 p-4 text-[12px]">
        <Link
          href="/dashboard"
          className="flex items-center justify-between rounded-xl bg-white/[0.07] px-3 py-2 font-semibold text-[#E7D6C1] transition hover:bg-white/[0.12] hover:text-white"
        >
          <span>Open Studio App</span>
          <ArrowUpRight size={14} />
        </Link>
        <div className="px-1 pt-1">
          <div className="truncate text-[11.5px] font-semibold text-[#E7D6C1]/80">
            {session.email}
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              router.replace("/admin/login");
            }}
            className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#F0B9A4] transition hover:text-white"
          >
            <LogOut size={13} />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="mint-surface flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[252px] shrink-0 lg:block">
        <Side />
      </aside>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs lg:hidden"
          onClick={() => setOpen(false)}
        >
          <aside
            className="h-full w-[252px]"
            onClick={(e) => e.stopPropagation()}
          >
            <Side />
          </aside>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--mint-line)] bg-[var(--mint-card)]/90 px-4 py-3 backdrop-blur-md lg:hidden">
          <button
            type="button"
            aria-label="Menu"
            onClick={() => setOpen(true)}
            className="mint-pill rounded-xl p-2 text-[var(--mint-ink)]"
          >
            {open ? <X size={19} /> : <MenuIcon size={19} />}
          </button>
          <span className="text-sm font-extrabold text-[var(--mint-ink)]">
            Super Admin Console
          </span>
          <span className="w-9" />
        </header>

        <main className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

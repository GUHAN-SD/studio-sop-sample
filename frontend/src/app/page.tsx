"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  Camera,
  Film,
  Heart,
  Globe,
  FileText,
  Headset,
  RotateCcw,
  LogIn,
  ArrowUpRight,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/format";
import { toast } from "@/components/ui";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import { OmniPrismMark } from "@/components/omni-icons";
import type { Session } from "@/lib/types";

const roles: {
  title: string;
  who: string;
  text: string;
  icon: React.ReactNode;
  session: Session;
  href: string;
  cardCls: string;
  tagCls: string;
  featured?: boolean;
}[] = [
  {
    title: "Studio owner",
    who: "Studio owner",
    text: "Leads, proposals, projects, money, team, settings",
    icon: <Briefcase size={19} />,
    session: { role: "owner", memberId: "m_owner" },
    href: "/dashboard",
    cardCls: "omni-card-dark text-white",
    tagCls: "bg-white/15 text-white",
    featured: true,
  },
  {
    title: "Staff / telecaller",
    who: "Kavya",
    text: "Leads, follow-ups, proposals, calendar (no finance)",
    icon: <Headset size={19} />,
    session: { role: "staff", memberId: "m_kavya" },
    href: "/lead-list",
    cardCls: "omni-card-lavender",
    tagCls: "omni-tag-violet",
  },
  {
    title: "Crew app",
    who: "Guhan · Candidate Photographer",
    text: "My shoots, accept, block dates, data handover, payouts",
    icon: <Camera size={19} />,
    session: { role: "crew", memberId: "m_guhan" },
    href: "/crew",
    cardCls: "omni-card-amber",
    tagCls: "omni-tag-amber",
  },
  {
    title: "Editor app",
    who: "Divya S · Album Designer",
    text: "My tasks, sheet-by-sheet progress, corrections",
    icon: <Film size={19} />,
    session: { role: "editor", memberId: "m_divya" },
    href: "/work",
    cardCls: "omni-card-orchid",
    tagCls: "omni-tag-orchid",
  },
  {
    title: "Customer portal",
    who: "Suresh & Divya",
    text: "Timeline, album proof, comments, approve, pay",
    icon: <Heart size={19} />,
    session: { role: "customer", projectId: "p2" },
    href: "/portal",
    cardCls: "omni-card",
    tagCls: "omni-tag-mint",
  },
];

export default function Home() {
  const router = useRouter();
  const setSession = useStore((s) => s.setSession);
  const reset = useStore((s) => s.reset);
  const brand = useStore((s) => s.brand);
  const proposal = useStore((s) => s.proposals.find((p) => p.id === "pr5"));

  return (
    <div className="omni-surface min-h-screen w-full text-[var(--omni-ink)]">
      <div className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-16">
        {/* Top Omni Header */}
        <div className="mb-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="omni-pill flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
              <OmniPrismMark size={28} />
            </span>
            <div>
              <h1 className="font-semibold tracking-tight text-[var(--omni-ink)]">
                Studio CRM
              </h1>
              <p className="mt-0.5 text-sm font-medium text-[var(--omni-muted)]">
                {brand.name} · frontend demo with sample data
              </p>
            </div>
          </div>

          <ThemeModeToggle variant="pill" />
        </div>

        {/* Role Launcher Grid */}
        <div className="mb-4 text-xs font-semibold uppercase tracking-[0.09em] text-[var(--omni-muted)]">
          Open the app as
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {roles.map((r) => (
            <button
              key={r.title}
              type="button"
              onClick={() => {
                setSession(r.session);
                router.push(r.href);
              }}
              className="group text-left"
            >
              <div
                className={cn(
                  "relative flex h-full flex-col justify-between overflow-hidden rounded-[24px] p-5 transition-all duration-200 group-hover:-translate-y-1",
                  r.cardCls
                )}
              >
                {r.featured && (
                  <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[#6D28D9]/35 blur-2xl" />
                )}

                <div className="relative z-10 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl",
                        r.tagCls
                      )}
                    >
                      {r.icon}
                    </span>
                    <div className="min-w-0">
                      <div
                        className={cn(
                          "text-[15.5px] font-semibold tracking-tight",
                          r.featured ? "text-white" : "text-[var(--omni-ink)]"
                        )}
                      >
                        {r.title}
                      </div>
                      <span
                        className={cn(
                          "mt-1 inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          r.tagCls
                        )}
                      >
                        {r.who}
                      </span>
                    </div>
                  </div>

                  <span
                    className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform group-hover:scale-105",
                      r.featured
                        ? "bg-white text-[#111318]"
                        : "omni-pill text-[var(--omni-ink)]"
                    )}
                  >
                    <ArrowUpRight size={15} />
                  </span>
                </div>

                <p
                  className={cn(
                    "relative z-10 mt-3.5 text-[13px] font-medium leading-relaxed",
                    r.featured ? "text-white/75" : "text-[var(--omni-muted)]"
                  )}
                >
                  {r.text}
                </p>
              </div>
            </button>
          ))}

          {/* Public Pages Card */}
          <div className="omni-card flex flex-col justify-between rounded-[24px] p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="text-[15.5px] font-semibold tracking-tight text-[var(--omni-ink)]">
                Public pages (no login)
              </div>
              <span className="omni-tag-slate rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                3 links
              </span>
            </div>
            <div className="space-y-2">
              <Link
                href={`/p/${proposal?.token ?? "tk_pr5_9f3a7c21e4b8"}`}
                className="omni-well flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-[13px] font-semibold text-[var(--omni-ink)] transition hover:bg-white/80 hover:text-[#6D28D9]"
              >
                <FileText size={15} className="shrink-0 text-[#6D28D9]" />
                <span className="truncate">
                  Client proposal view — Vignesh &amp; Harini
                </span>
              </Link>
              <Link
                href="/review/rv_t2_7c1e"
                className="omni-well flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-[13px] font-semibold text-[var(--omni-ink)] transition hover:bg-white/80 hover:text-[#6D28D9]"
              >
                <FileText size={15} className="shrink-0 text-[#D97706]" />
                <span className="truncate">
                  Client review link — Album design (Suresh &amp; Divya)
                </span>
              </Link>
              <Link
                href="/i/colour-cube-media/wedding-erode"
                className="omni-well flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-[13px] font-semibold text-[var(--omni-ink)] transition hover:bg-white/80 hover:text-[#6D28D9]"
              >
                <Globe size={15} className="shrink-0 text-[#0F766E]" />
                <span className="truncate">
                  Inquiry page — Wedding Photography Erode
                </span>
              </Link>
            </div>
          </div>
        </div>

        {/* Bottom Omni Pill Action Row */}
        <div className="mt-8 flex flex-wrap items-center gap-2.5">
          <Link
            href="/login"
            className="omni-btn-ghost inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-semibold"
          >
            <LogIn size={15} />
            <span>Login screen</span>
          </Link>
          <Link
            href="/signup"
            className="omni-btn-ghost inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-semibold"
          >
            <span>Sign up + onboarding</span>
          </Link>
          <Link
            href="/admin/login"
            className="omni-btn-dark inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-semibold"
          >
            <span>Platform Admin (CCM only)</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              reset();
              toast("Demo data reset");
            }}
            className="omni-pill inline-flex h-10 items-center gap-2 rounded-full px-4 text-xs font-semibold text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
          >
            <RotateCcw size={14} />
            <span>Reset demo data</span>
          </button>
        </div>
      </div>
    </div>
  );
}

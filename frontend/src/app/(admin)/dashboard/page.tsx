"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  HardDriveUpload,
  Film,
  Wallet,
  PhoneCall,
  MessageCircleWarning,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Search,
  Settings,
  FileClock,
  Users,
  Database,
  Cloud,
  Bell,
  Sun,
  Moon,
  Crown,
  ArrowRight,
  MoreHorizontal,
  Download,
  Sparkles,
  Check,
  Lock,
} from "lucide-react";
import {
  useStore,
  projectMoney,
  needsCrew,
  paymentDue,
  emptySlots,
} from "@/lib/store";
import {
  TODAY,
  addDays,
  ago,
  cn,
  dShort,
  rupee,
  rupeeShort,
  monthName,
  dayName,
} from "@/lib/format";
import { canSeeCosts } from "@/lib/session";
import { getToken } from "@/lib/api";
import { getStorageUsage } from "@/lib/uploads";
import { downloadProjectCopy } from "@/components/delete-project";
import { toast } from "@/components/ui";
import {
  OmniPrismMark,
  OmniTargetIcon,
  OmniGridOrbsIcon,
  OmniBarsFrameIcon,
  OmniCloudIcon,
  OmniProfilePill,
} from "@/components/omni-icons";

type BottomTab = "shoots" | "attention" | "activity";

const AVATAR_TONES = [
  "from-[#8D1FE4] to-[#A95EF7]",
  "from-[#151925] to-[#4B5563]",
  "from-[#D97CE5] to-[#E9A554]",
  "from-[#6366F1] to-[#A95EF7]",
  "from-[#E9A554] to-[#E28C7B]",
];

const SEGMENT_COLORS = [
  "#8D1FE4",
  "#9834EC",
  "#A34AF3",
  "#AE5FF8",
  "#BA6EF2",
  "#C87BE9",
  "#D787DD",
  "#E092C8",
  "#E59BA4",
  "#E9A554",
  "#EDAE4B",
  "#F2B844",
];

/** Omni-style Segmented Gradient Pill Progress Bar */
function OmniSegmentedBar({ pct, segments = 12 }: { pct: number; segments?: number }) {
  const filled = Math.max(pct > 0 ? 1 : 0, Math.round((Math.min(100, Math.max(0, pct)) / 100) * segments));
  return (
    <div className="flex items-center gap-[3px]">
      {Array.from({ length: segments }, (_, i) => (
        <span
          key={i}
          className="h-2.5 flex-1 rounded-[4px] transition-all duration-300"
          style={{
            backgroundColor:
              i < filled ? SEGMENT_COLORS[i % SEGMENT_COLORS.length] : "rgba(17, 19, 24, 0.08)",
          }}
        />
      ))}
    </div>
  );
}

/** Omni Minimalist Studio Glyph */
function StudioFolderGlyph({ dark = false }: { dark?: boolean }) {
  return (
    <div
      className={cn(
        "flex h-9 w-9 items-center justify-center rounded-2xl",
        dark ? "bg-white/12" : "omni-well"
      )}
    >
      <div className="grid grid-cols-2 gap-[2px]">
        <span className="h-2.5 w-2.5 rounded-l-full bg-[#8D1FE4]" />
        <span className={cn("h-2.5 w-2.5 rounded-r-full", dark ? "bg-white" : "bg-[#111318]")} />
        <span className="h-2.5 w-2.5 rounded-l-full bg-[#D97CE5]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#E9A554]" />
      </div>
    </div>
  );
}

/** Overlapping Member Avatars + Warm Sand "+N" Badge */
function AvatarCluster({
  names,
  extra = 0,
  onDark = false,
}: {
  names: string[];
  extra?: number;
  onDark?: boolean;
}) {
  const shown = names.slice(0, 3);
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

type PastelKey = "honey" | "sky" | "lavender" | "peach" | "orchid" | "rose";

const OMNI_TAG_TONE: Record<PastelKey, string> = {
  honey: "omni-tag-amber",
  sky: "omni-tag-slate",
  lavender: "omni-tag-violet",
  peach: "omni-tag-amber",
  orchid: "omni-tag-orchid",
  rose: "omni-tag-orchid",
};

/** Omni Frosted Glass Studio Summary Card */
function SculptedFolderCard({
  title,
  metric,
  sub,
  href,
  avatars,
  extraCount = 0,
  featured = false,
  pastel = "lavender",
}: {
  title: string;
  metric: React.ReactNode;
  sub: string;
  href: string;
  avatars: string[];
  extraCount?: number;
  featured?: boolean;
  pastel?: PastelKey;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group relative flex flex-col justify-between rounded-[24px] p-5 transition-all duration-200 hover:-translate-y-1",
        featured
          ? "omni-card-dark text-white"
          : pastel === "lavender"
            ? "omni-card-lavender"
            : pastel === "honey" || pastel === "peach"
              ? "omni-card-amber"
              : pastel === "orchid" || pastel === "rose"
                ? "omni-card-orchid"
                : "omni-card"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold tracking-tight",
            featured ? "bg-white/12 text-white" : OMNI_TAG_TONE[pastel]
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

      <div className="mt-5">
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

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--omni-line)] pt-3">
        <span
          className={cn(
            "h-1.5 w-16 rounded-full",
            featured ? "bg-white/30" : "omni-gradient-bar opacity-80"
          )}
        />
        <span
          className={cn(
            "inline-flex items-center gap-1 text-[11px] font-semibold transition-transform group-hover:translate-x-0.5",
            featured ? "text-white/80" : "text-[var(--omni-muted)] group-hover:text-[var(--omni-ink)]"
          )}
        >
          <span>Open</span>
          <ArrowRight size={12} />
        </span>
      </div>
    </Link>
  );
}

/** Omni Segmented Violet-to-Amber Lead Funnel */
function CloudLightFunnel({
  stages,
}: {
  stages: { label: string; value: number }[];
}) {
  const max = Math.max(1, stages[0]?.value ?? 1);
  return (
    <div className="space-y-3.5">
      {stages.map((st, idx) => {
        const prev = idx > 0 ? stages[idx - 1].value : null;
        const pctWidth = Math.max(
          st.value > 0 ? 8 : 0,
          Math.round((st.value / max) * 100)
        );
        return (
          <div key={st.label}>
            <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
              <span className="font-semibold text-[var(--omni-ink)]">{st.label}</span>
              <span className="font-mono text-xs text-[var(--omni-muted)] tabular">
                <b className="font-bold text-[var(--omni-ink)]">{st.value}</b>
                {prev !== null
                  ? ` · ${Math.round((st.value / Math.max(1, prev)) * 100)}%`
                  : ""}
              </span>
            </div>
            <OmniSegmentedBar pct={pctWidth} segments={14} />
          </div>
        );
      })}
    </div>
  );
}

/** Omni Task-Completion-Style Bar Chart (Diagonal Hatch + Signature Violet→Amber Highlight Bar) */
function CloudLightBarChart({
  labels,
  collected,
  spent,
  height = 168,
}: {
  labels: string[];
  collected: number[];
  spent: number[];
  height?: number;
}) {
  const [hover, setHover] = React.useState<number | null>(null);
  const max = Math.max(1, ...collected, ...spent);
  const peakIdx = collected.reduce(
    (best, val, idx) => (val > collected[best] ? idx : best),
    0
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs font-medium text-[var(--omni-muted)]">
        <span className="flex items-center gap-1.5">
          <span className="omni-gradient-bar h-2.5 w-2.5 rounded-full" />
          <span>Collected</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="omni-hatch h-2.5 w-2.5 rounded-full border border-black/15" />
          <span>Expenses</span>
        </span>
      </div>

      <div className="relative flex items-end gap-2.5" style={{ height }}>
        {[0.25, 0.5, 0.75, 1].map((g) => (
          <div
            key={g}
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--omni-line)]"
            style={{ bottom: `${g * 100}%` }}
          />
        ))}

        {labels.map((label, i) => {
          const cPct = Math.max(
            collected[i] > 0 ? 8 : 0,
            (Math.max(0, collected[i]) / max) * 100
          );
          const sPct = Math.max(
            spent[i] > 0 ? 8 : 0,
            (Math.max(0, spent[i]) / max) * 100
          );
          const isHighlight = hover === i || (hover === null && i === peakIdx);
          return (
            <div
              key={label + i}
              className="relative flex h-full flex-1 flex-col justify-end"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              {hover === i && (
                <div className="absolute -top-2 left-1/2 z-20 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full bg-[#111318] px-3 py-1.5 text-[11px] font-semibold text-white shadow-xl">
                  <span className="text-[#DDC9EE]">{label}</span> ·{" "}
                  <span className="tabular">{rupeeShort(collected[i])}</span> /{" "}
                  <span className="text-white/75 tabular">
                    {rupeeShort(spent[i])}
                  </span>
                </div>
              )}

              <div className="flex h-full items-end justify-center gap-1">
                <div
                  className={cn(
                    "relative w-full max-w-[22px] rounded-t-xl transition-all duration-300",
                    isHighlight ? "omni-gradient-v shadow-md" : "omni-hatch",
                    hover !== null && hover !== i && "opacity-45"
                  )}
                  style={{ height: `${cPct}%` }}
                >
                  {isHighlight && cPct > 12 && (
                    <span className="absolute -top-1.5 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-[#111318] ring-2 ring-white" />
                  )}
                </div>
                <div
                  className={cn(
                    "w-full max-w-[14px] rounded-t-xl bg-[#111318]/15 transition-opacity",
                    hover !== null && hover !== i && "opacity-35"
                  )}
                  style={{ height: `${sPct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex gap-2.5">
        {labels.map((l, idx) => (
          <div
            key={l + idx}
            className="flex-1 text-center text-[11px] font-medium text-[var(--omni-muted)]"
          >
            {l}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const s = useStore();
  const router = useRouter();
  const currentMonth = TODAY.slice(0, 7);
  const [month, setMonth] = React.useState(currentMonth);
  const [tableSearch, setTableSearch] = React.useState("");

  const shiftMonth = (delta: number) => {
    const [yy, mm] = month.split("-").map(Number);
    const d = new Date(yy, mm - 1 + delta, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };

  const active = s.projects.filter(
    (p) => p.state === "active" && p.stage !== "cancelled"
  );

  const [bottomTab, setBottomTab] = React.useState<BottomTab>("shoots");
  const [checkedIds, setCheckedIds] = React.useState<Record<string, boolean>>({});
  const [colorMode, setColorMode] = React.useState<"light" | "dark">("light");

  React.useEffect(() => {
    try {
      const m =
        (localStorage.getItem("studio_crm_color_mode") as "light" | "dark") ||
        "light";
      setColorMode(m);
    } catch { }
    const onSync = () => {
      try {
        const m =
          (localStorage.getItem("studio_crm_color_mode") as "light" | "dark") ||
          "light";
        setColorMode(m);
      } catch { }
    };
    window.addEventListener("studio_crm_mode_change", onSync);
    return () => window.removeEventListener("studio_crm_mode_change", onSync);
  }, []);

  const toggleGlobalMode = () => {
    const next = colorMode === "dark" ? "light" : "dark";
    setColorMode(next);
    try {
      localStorage.setItem("studio_crm_color_mode", next);
      localStorage.setItem("studio_crm_mode", next);
      localStorage.setItem("studio_crm_dark", next === "dark" ? "1" : "0");
      document.documentElement.setAttribute("data-mode", next);
      document.documentElement.classList.toggle("dark", next === "dark");
      window.dispatchEvent(new Event("studio_crm_mode_change"));
      toast(`Switched to ${next} mode`);
    } catch { }
  };

  // Studio CRM KPIs
  const kpi = {
    newLeads: s.leads.filter((l) => l.createdAt.slice(0, 7) === month).length,
    sent: s.proposals.filter((p) => p.sentAt?.slice(0, 7) === month).length,
    bookings: s.proposals.filter(
      (p) =>
        p.status === "booked" &&
        (p.bookedAt ?? p.acceptedAt)?.slice(0, 7) === month
    ).length,
    collected: s.payments
      .filter((p) => p.date.slice(0, 7) === month)
      .reduce((a, p) => a + (p.type === "refund" ? -p.amount : p.amount), 0),
    pending: active.reduce(
      (a, p) => a + Math.max(0, projectMoney(s, p).remaining),
      0
    ),
  };

  const showMoney = canSeeCosts(s.session.role);
  const isLeadManager = s.session.role === "staff";
  const todaysShoots = active.flatMap((p) =>
    p.events.filter((e) => !e.cancelled && e.date === TODAY)
  ).length;
  const followUpsDue = s.leads.filter(
    (l) =>
      l.followUpAt &&
      l.followUpAt.slice(0, 10) <= TODAY &&
      !["lost", "booked"].includes(l.status)
  ).length;
  const paymentsDue = active.filter((p) => paymentDue(s, p)).length;
  const monthExpenses = s.expenses
    .filter((e) => e.date.slice(0, 7) === month && e.status !== "submitted")
    .reduce((a, e) => a + e.amount, 0);
  const tomorrow = addDays(TODAY, 1);

  const shoots = active
    .flatMap((p) =>
      p.events.filter((e) => !e.cancelled).map((e) => ({ p, e }))
    )
    .filter((x) => x.e.date >= TODAY && x.e.date <= addDays(TODAY, 7))
    .sort((a, b) => a.e.date.localeCompare(b.e.date));

  // Auto-select most informative tab if there are no shoots this week
  React.useEffect(() => {
    if (shoots.length === 0) {
      setBottomTab("activity");
    }
  }, [shoots.length]);

  const handovers = s.handovers.filter((h) =>
    ["received", "verified"].includes(h.status)
  );
  const due = s.tasks.filter(
    (t) =>
      t.due &&
      t.due <= tomorrow &&
      ["to_edit", "editing", "changes"].includes(t.status)
  );
  const overdueTasks = s.tasks.filter(
    (t) =>
      t.due &&
      t.due < TODAY &&
      ["to_edit", "editing", "changes"].includes(t.status)
  );
  const corrections = s.proofComments.filter((c) => !c.resolved);
  const followUps = s.leads.filter((l) =>
    ["new", "not_attended"].includes(l.status)
  );
  const failed = s.messages.filter((m) => m.status === "failed");

  const attention = [
    ...active.filter(needsCrew).map((p) => ({
      id: `att_crew_${p.id}`,
      tile: "C",
      tileBg: "bg-[#6B4A3A]",
      tone: "warn" as const,
      text: `${p.clientName || p.title || p.number} — ${emptySlots(p)} role${emptySlots(p) > 1 ? "s" : ""
        } without a team member`,
      sub: `${p.number} · Crew Allocation`,
      date: dShort(TODAY),
      meta: `${emptySlots(p)} Open`,
      href: `/projects/${p.id}?tab=shoots`,
    })),
    ...s.proposals
      .filter(
        (p) =>
          p.advance.status === "pending" &&
          p.advance.amount > 0 &&
          p.advance.expectedDate &&
          p.advance.expectedDate < TODAY &&
          p.status !== "expired"
      )
      .map((p) => ({
        id: `att_adv_${p.id}`,
        tile: "₹",
        tileBg: "bg-[#DC2626]",
        tone: "bad" as const,
        text: `${p.clientName} promised advance ${rupee(
          p.advance.amount
        )} on ${dShort(p.advance.expectedDate)} — not paid`,
        sub: `${p.number} · Advance Overdue`,
        date: dShort(p.advance.expectedDate),
        meta: rupeeShort(p.advance.amount),
        href: "/payments",
      })),
    ...s.tasks
      .filter((t) => t.status === "upcoming" && t.footageAlerted)
      .map((t) => ({
        id: `att_ftg_${t.id}`,
        tile: "F",
        tileBg: "bg-[#DC2626]",
        tone: "bad" as const,
        text: `No footage uploaded for ${s.projects.find((p) => p.id === t.projectId)?.clientName
          } — editor waiting`,
        sub: "RAW Handover Pending",
        date: dShort(TODAY),
        meta: "Waiting",
        href: `/projects/${t.projectId}?tab=shoots`,
      })),
    ...s.tasks
      .filter((t) => t.status === "ready" && !t.sentToClientAt)
      .map((t) => ({
        id: `att_rdy_${t.id}`,
        tile: "R",
        tileBg: "bg-[#6B4A3A]",
        tone: "warn" as const,
        text: `${t.title} is ready — send it to ${s.projects.find((p) => p.id === t.projectId)?.clientName
          }`,
        sub: "Ready for Client Review",
        date: dShort(TODAY),
        meta: "Ready",
        href: `/projects/${t.projectId}?tab=delivery`,
      })),
    ...active
      .filter((p) => paymentDue(s, p))
      .map((p) => ({
        id: `att_pay_${p.id}`,
        tile: "₹",
        tileBg: "bg-[#DC2626]",
        tone: "bad" as const,
        text: `${p.clientName || p.title || p.number} payment due · ${rupee(
          projectMoney(s, p).remaining
        )} remaining`,
        sub: `${p.number} · Milestone Due`,
        date: dShort(TODAY),
        meta: rupeeShort(projectMoney(s, p).remaining),
        href: `/projects/${p.id}?tab=money`,
      })),
    ...s.proposals
      .filter(
        (p) =>
          p.status === "sent" &&
          p.validUntil &&
          p.validUntil <= addDays(TODAY, 3)
      )
      .map((p) => ({
        id: `att_exp_${p.id}`,
        tile: "Q",
        tileBg: "bg-[#6B4A3A]",
        tone: "warn" as const,
        text: `${p.number} for ${p.clientName} — validity ends ${dShort(
          p.validUntil
        )}`,
        sub: "Quotation Expiring",
        date: dShort(p.validUntil),
        meta: "Expiring",
        href: `/proposals/${p.id}`,
      })),
    ...overdueTasks.map((t) => ({
      id: `att_ovd_${t.id}`,
      tile: "T",
      tileBg: "bg-[#1C0D06]",
      tone: "bad" as const,
      text: `Overdue: ${t.title} (${s.projects.find((p) => p.id === t.projectId)?.clientName
        })`,
      sub: "Post-Production Task",
      date: dShort(t.due),
      meta: "Overdue",
      href: "/post-production",
    })),
    ...failed.map((m) => ({
      id: `att_wa_${m.id}`,
      tile: "W",
      tileBg: "bg-[#DC2626]",
      tone: "bad" as const,
      text: `WhatsApp failed to ${m.toName}: ${m.template.replace("_", " ")}`,
      sub: "WhatsApp Automation",
      date: ago(m.at),
      meta: "Failed",
      href: m.projectId ? `/projects/${m.projectId}?tab=messages` : "/reminders",
    })),
  ];

  // Lead funnel
  const booked = (id: string) => s.projects.some((p) => p.leadId === id);
  const funnel = [
    { label: "New enquiries", value: s.leads.length },
    {
      label: "Contacted",
      value: s.leads.filter(
        (l) =>
          ["contacted", "proposal"].includes(l.status) ||
          (l.status === "lost" && l.prevStatus === "contacted")
      ).length,
    },
    {
      label: "Waiting for booking",
      value: s.leads.filter((l) => l.status === "proposal").length,
    },
    { label: "Booked", value: s.leads.filter((l) => booked(l.id)).length },
  ];
  const conversionPct = Math.round(
    (funnel[3].value / Math.max(1, funnel[0].value)) * 100
  );

  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 9 - 5 + i, 1));
    return d.toISOString().slice(0, 7);
  });
  const collected = months.map((m) =>
    s.payments
      .filter((p) => p.date.slice(0, 7) === m)
      .reduce((a, p) => a + (p.type === "refund" ? -p.amount : p.amount), 0)
  );
  const spent = months.map((m) =>
    s.expenses
      .filter((e) => e.date.slice(0, 7) === m && e.status !== "submitted")
      .reduce((a, e) => a + e.amount, 0)
  );

  // Storage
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
      .catch(() => { });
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

  const me =
    s.members.find((m) => m.id === s.session.memberId) ?? s.members[0];
  const firstName = me?.name?.split(" ")[0] ?? "there";
  const allMemberNames = s.members.map((m) => m.name);
  const crewNames = s.members.filter((m) => m.isCrew).map((m) => m.name);
  const editorNames = s.members.filter((m) => m.isEditor).map((m) => m.name);
  const recentActivities = [...s.activities]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);

  const todayChecklistCount =
    handovers.length +
    due.length +
    corrections.length +
    followUps.length +
    failed.length;

  return (
    <div className="omni-surface min-h-screen pb-10 text-[var(--omni-ink)]">
      {/* ==================== 1. FLUSH TOP STORAGE & PROFILE BAR ==================== */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--omni-line)] px-5 py-4 sm:px-8">
        {/* Left: Omni Frosted Circle + "Photo & Drive Storage" + Violet→Amber Gradient Progress Track */}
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

        {/* Right: Greeting + Bell + Mode + Jet-Black Upgrade Pill + Profile */}
        <div className="flex items-center gap-2.5">
          <span className="omni-pill hidden rounded-full px-3.5 py-1.5 text-xs font-medium text-[var(--omni-muted)] xl:inline-flex">
            Vanakkam, <b className="ml-1 font-semibold text-[var(--omni-ink)]">{firstName}</b> ·{" "}
            {dayName(TODAY, true)}, {dShort(TODAY)}
          </span>

          {!isLeadManager && (
            <Link
              href="/settings"
              title="Settings"
              className="omni-pill flex h-9 w-9 items-center justify-center rounded-full text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <Settings size={16} />
            </Link>
          )}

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

          <button
            type="button"
            onClick={toggleGlobalMode}
            title={`Switch to ${colorMode === "dark" ? "Light" : "Dark"} mode`}
            className="omni-pill flex h-9 w-9 items-center justify-center rounded-full text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
          >
            {colorMode === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>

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

      {/* ==================== 2. FLUSH BREADCRUMB & LIVE PULSE STRIP ==================== */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--omni-line)] px-5 py-3 sm:px-8">
        <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-[var(--omni-muted)]">
          <OmniPrismMark size={20} className="shrink-0" />
          <span className="font-medium text-[var(--omni-ink)]">Dashboard</span>
          <span className="text-[var(--omni-subtle)]">/</span>
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--omni-ink)]">
            <span>Overview</span>
            <ChevronDown size={13} className="text-[var(--omni-muted)]" />
          </span>
          <span className="text-[var(--omni-subtle)]">/</span>
          <Link
            href="/activity"
            className="inline-flex items-center gap-2 font-medium text-[var(--omni-ink)] hover:text-[#8D1FE4]"
          >
            <span>Recent Activity</span>
            <span className="rounded-full bg-[#EFE7FA] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#7C3AED] tabular">
              {s.activities.length}
            </span>
          </Link>
        </div>

        {/* Live Today Quick Counters (Omni Metric Pills) */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            href="/calendar"
            className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
          >
            <span>Today&apos;s shoots</span>
            <b className="rounded-full bg-[#E3F7ED] px-1.5 py-0.2 font-mono text-[11px] font-bold text-[#0F766E] tabular">
              {todaysShoots}
            </b>
          </Link>
          <Link
            href="/lead-list"
            className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
          >
            <span>Follow-ups</span>
            <b className="rounded-full bg-[#EFE7FA] px-1.5 py-0.2 font-mono text-[11px] font-bold text-[#7C3AED] tabular">
              {followUpsDue}
            </b>
          </Link>
          <Link
            href="/post-production"
            className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
          >
            <span>Overdue</span>
            <b className="rounded-full bg-[#FEECEB] px-1.5 py-0.2 font-mono text-[11px] font-bold text-[#E11D48] tabular">
              {overdueTasks.length}
            </b>
          </Link>
          {showMoney && (
            <Link
              href="/payments"
              className="omni-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-[var(--omni-muted)] transition hover:text-[var(--omni-ink)]"
            >
              <span>Payments due</span>
              <b className="rounded-full bg-[#FDF2E4] px-1.5 py-0.2 font-mono text-[11px] font-bold text-[#B45309] tabular">
                {paymentsDue}
              </b>
            </Link>
          )}
        </div>
      </div>

      {/* Main Padded Dashboard Canvas */}
      <div className="space-y-8 px-5 pt-6 sm:px-8">
        {/* Low Storage Warning if >= 80% */}
        {storagePct >= 80 && (
          <div
            className={cn(
              "flex items-start gap-3 rounded-2xl border px-4 py-3 text-xs",
              storagePct >= 95
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-amber-200 bg-amber-50 text-amber-900"
            )}
          >
            <Database size={16} className="mt-0.5 shrink-0" />
            <div>
              <b>
                {storagePct >= 95
                  ? "Storage almost full (95%+):"
                  : "Low photo storage warning (80%+):"}
              </b>{" "}
              {fmtBytes(usedBytes)} of{" "}
              {(limitBytes / (1024 * 1024 * 1024)).toFixed(0)} GB used (
              {storagePct}%). No photos are auto-deleted and no paid tier is
              enabled without your approval.
            </div>
          </div>
        )}

        {/* ==================== 3. ROW 1: STUDIO HIGHLIGHTS (OMNI FROSTED + LAVENDER + OBSIDIAN) ==================== */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="inline-flex items-center gap-2 text-[18px] font-semibold tracking-tight text-[var(--omni-ink)]">
              <OmniTargetIcon size={20} className="text-[var(--omni-ink)]" />
              <span>Today &amp; Studio Highlights</span>
            </h2>
            <Link
              href="/calendar"
              className="omni-btn-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition"
            >
              <span>View Calendar</span>
              <ArrowRight size={12} />
            </Link>
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Card 1: Next 7 Days Shoots (Frosted Omni Glass Card) */}
            <Link
              href="/calendar"
              className="omni-card group flex flex-col justify-between rounded-[24px] p-5 transition-all hover:-translate-y-0.5 lg:col-span-4"
            >
              <div className="relative">
                <div className="omni-well relative rounded-[18px] p-4">
                  <div className="flex items-center justify-between">
                    <span className="omni-gradient-bar flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white shadow-xs">
                      S
                    </span>
                    <span className="omni-pill rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--omni-ink)] tabular">
                      {shoots.length} in 7 days
                    </span>
                  </div>

                  <div className="mt-4 flex items-end gap-1.5 h-10">
                    <span className="omni-hatch h-6 flex-1 rounded-t-md" />
                    <span className="omni-hatch h-8 flex-1 rounded-t-md" />
                    <span className="omni-gradient-v h-10 flex-1 rounded-t-md" />
                    <span className="omni-hatch h-5 flex-1 rounded-t-md" />
                    <span className="omni-hatch h-7 flex-1 rounded-t-md" />
                  </div>

                  <span className="omni-btn-dark absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full px-4 py-1.5 text-[11.5px] font-semibold transition-transform group-hover:scale-105">
                    See shoots
                  </span>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 px-0.5">
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-semibold text-[var(--omni-ink)]">
                    Next 7 Days Shoots ({shoots.length})
                  </div>
                  <div className="mt-0.5 truncate text-xs font-medium text-[var(--omni-muted)]">
                    {shoots[0]
                      ? `Next: ${shoots[0].p.clientName || shoots[0].p.number
                      } · ${dShort(shoots[0].e.date)}`
                      : `${todaysShoots} shoots today · All clear`}
                  </div>
                </div>
                <MoreHorizontal
                  size={17}
                  className="shrink-0 text-[var(--omni-muted)] group-hover:text-[var(--omni-ink)]"
                />
              </div>
            </Link>

            {/* Card 2: Needs Attention & Today Checklist (Omni Frosted Lavender Card — Exact Project Labels) */}
            <button
              type="button"
              onClick={() => setBottomTab("attention")}
              className="omni-card-lavender group flex flex-col justify-between rounded-[24px] p-5 text-left transition-all hover:-translate-y-0.5 lg:col-span-4"
            >
              <div className="flex w-full items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-2 text-[14px] font-semibold">
                    <OmniGridOrbsIcon size={18} className="text-[#8D1FE4]" />
                    <span>Needs Attention &amp; Checklist</span>
                  </span>
                  <div className="mt-2 font-mono text-[28px] font-semibold leading-none tracking-tight tabular">
                    {todayChecklistCount}
                    <span className="ml-1.5 font-sans text-xs font-medium opacity-70">
                      tasks
                    </span>
                  </div>
                </div>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/80 text-[#111318] shadow-xs transition group-hover:scale-105">
                  <ArrowRight size={13} className="-rotate-45" />
                </span>
              </div>

              <div className="mt-4 flex w-full flex-wrap gap-1.5">
                <span className="rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-semibold text-[#111318] shadow-2xs">
                  {attention.length} alerts
                </span>
                <span className="rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-semibold text-[#111318] shadow-2xs">
                  {handovers.length} handovers
                </span>
                <span className="rounded-full bg-[#111318] px-2.5 py-1 text-[11px] font-semibold text-white">
                  {followUps.length} leads
                </span>
              </div>

              <div className="mt-4 flex w-full items-center justify-between gap-2">
                <div className="min-w-0 truncate text-xs font-medium opacity-75">
                  {handovers.length} handovers · {due.length} tasks due ·{" "}
                  {followUps.length} leads
                </div>
                <MoreHorizontal size={17} className="shrink-0 opacity-70" />
              </div>
            </button>

            {/* Card 3: Revenue / Profit & Funnel Showcase Card (Omni Obsidian Card — Exact Project Labels) */}
            <Link
              href={showMoney ? "/finance" : "/lead-list"}
              className="omni-card-dark group relative flex min-h-[196px] flex-col justify-between overflow-hidden rounded-[24px] p-5 text-white transition hover:-translate-y-0.5 lg:col-span-4"
            >
              <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-[#8D1FE4]/30 blur-2xl" />

              <div className="relative z-10 flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-white/60">
                    {showMoney ? "Monthly Profit" : "Lead Funnel"}
                  </div>
                  <div className="mt-1.5 font-mono text-[24px] font-semibold tracking-tight tabular">
                    {showMoney
                      ? `Revenue ${rupeeShort(kpi.collected)}`
                      : `${kpi.bookings} Bookings This Month`}
                  </div>
                </div>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#111318]">
                  <MoreHorizontal size={15} />
                </span>
              </div>

              <p className="relative z-10 mt-2 text-xs text-white/70">
                {showMoney
                  ? `Pending due ${rupeeShort(kpi.pending)} across ${active.length} active projects`
                  : `${kpi.newLeads} new leads · ${kpi.sent} proposals sent`}
              </p>

              <div className="relative z-10 mt-4 flex items-center justify-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#111318] transition group-hover:bg-[#F3F2F5]">
                <span>{showMoney ? "Finance" : "Lead list"}</span>
                <ArrowRight size={14} />
              </div>
            </Link>
          </div>
        </section>

        {/* ==================== 4. ROW 2: 4 OMNI FROSTED SUMMARY CARDS ==================== */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="inline-flex items-center gap-2 text-[18px] font-semibold tracking-tight text-[var(--omni-ink)]">
              <OmniBarsFrameIcon size={20} className="text-[var(--omni-ink)]" />
              <span>Monthly Studio Summary</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="omni-pill inline-flex items-center gap-1 rounded-full p-1">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Previous month"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--omni-muted)] transition hover:bg-white hover:text-[var(--omni-ink)]"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="min-w-[116px] text-center text-xs font-semibold text-[var(--omni-ink)]">
                  {monthName(Number(month.slice(5, 7)) - 1)} {month.slice(0, 4)}
                </span>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Next month"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--omni-muted)] transition hover:bg-white hover:text-[var(--omni-ink)]"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
              {month !== currentMonth && (
                <button
                  type="button"
                  onClick={() => setMonth(currentMonth)}
                  className="omni-btn-ghost rounded-full px-3 py-1.5 text-xs font-semibold"
                >
                  This month
                </button>
              )}
              <Link
                href="/projects"
                className="omni-btn-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition"
              >
                <span>View all</span>
                <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            <SculptedFolderCard
              pastel="honey"
              title="New Leads"
              metric={kpi.newLeads}
              sub={`${s.leads.length} total leads · ${followUpsDue} follow-ups`}
              href="/lead-list"
              avatars={allMemberNames}
              extraCount={kpi.newLeads}
            />

            <SculptedFolderCard
              pastel="sky"
              title="Proposals Sent"
              metric={kpi.sent}
              sub={`${s.proposals.length} quotations · ${conversionPct}% conv.`}
              href="/proposals"
              avatars={allMemberNames.slice(0, 3)}
              extraCount={s.proposals.length}
            />

            <SculptedFolderCard
              pastel="lavender"
              title="Active Bookings"
              metric={kpi.bookings}
              sub={`${active.length} active projects · ${shoots.length} shoots`}
              href="/projects"
              avatars={crewNames.length ? crewNames : allMemberNames}
              extraCount={active.length}
            />

            <SculptedFolderCard
              pastel="peach"
              title={showMoney ? "Collected & Due" : "Post-Production"}
              metric={
                showMoney ? rupeeShort(kpi.collected) : `${s.tasks.length}`
              }
              sub={
                showMoney
                  ? `${rupeeShort(kpi.pending)} pending · ${paymentsDue} due`
                  : `${due.length} due soon · ${overdueTasks.length} overdue`
              }
              href={showMoney ? "/payments" : "/post-production"}
              avatars={editorNames.length ? editorNames : allMemberNames}
              extraCount={showMoney ? paymentsDue : overdueTasks.length}
            />
          </div>
        </section>

        {/* ==================== 5. ROW 3: TODAY PANEL + LEAD FUNNEL + COLLECTED VS SPENT ==================== */}
        <section className="grid gap-5 lg:grid-cols-3">
          {/* Today Panel */}
          <div className="omni-card rounded-[24px] p-5">
            <div className="mb-4 flex items-center gap-3">
              <span className="omni-btn-dark flex h-9 w-9 items-center justify-center rounded-2xl">
                <Sparkles size={15} />
              </span>
              <div>
                <h3 className="text-[15px] font-semibold text-[var(--omni-ink)]">
                  Today panel
                </h3>
                <p className="text-xs text-[var(--omni-muted)]">
                  Daily studio action checklist
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {[
                {
                  icon: <HardDriveUpload size={15} />,
                  label: "Data handovers to approve",
                  n: handovers.length,
                  href: "/handover",
                },
                {
                  icon: <Film size={15} />,
                  label: "Tasks due today / tomorrow",
                  n: due.length,
                  href: "/post-production",
                },
                {
                  icon: <Film size={15} />,
                  label: "Customer corrections open",
                  n: corrections.length,
                  href: "/post-production",
                },
                {
                  icon: <PhoneCall size={15} />,
                  label: "Leads to call (new / not attended)",
                  n: followUps.length,
                  href: "/lead-list",
                },
                {
                  icon: <MessageCircleWarning size={15} />,
                  label: "Failed WhatsApp messages",
                  n: failed.length,
                  href: "/reminders",
                },
              ].map((row) => (
                <Link
                  key={row.label}
                  href={row.href}
                  className="omni-well flex items-center gap-3 rounded-2xl px-3.5 py-2.5 transition hover:border-[#8D1FE4]/30"
                >
                  <span className="text-[#8D1FE4]">{row.icon}</span>
                  <span className="flex-1 text-[13px] font-medium text-[var(--omni-ink)]">
                    {row.label}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold tabular",
                      row.n > 0
                        ? "bg-[#111318] text-white"
                        : "bg-white/80 text-[var(--omni-muted)]"
                    )}
                  >
                    {row.n}
                  </span>
                  <ChevronRight size={14} className="text-[var(--omni-subtle)]" />
                </Link>
              ))}
            </div>
          </div>

          {/* Lead Funnel */}
          <div className="omni-card rounded-[24px] p-5">
            <div className="mb-1 text-[15px] font-semibold text-[var(--omni-ink)]">
              Lead funnel
            </div>
            <div className="mb-4 text-xs text-[var(--omni-muted)]">
              Conversion <b className="text-[#8D1FE4]">{conversionPct}%</b> ·
              all leads
            </div>
            <CloudLightFunnel stages={funnel} />
          </div>

          {/* Collected vs Spent */}
          <div className="omni-card rounded-[24px] p-5">
            <div className="mb-1 text-[15px] font-semibold text-[var(--omni-ink)]">
              Collected vs spent
            </div>
            <div className="mb-4 text-xs text-[var(--omni-muted)]">Last 6 months</div>
            <CloudLightBarChart
              labels={months.map((m) => monthName(Number(m.slice(5)) - 1))}
              collected={collected}
              spent={spent}
              height={168}
            />
          </div>
        </section>

        {/* ==================== 6. BOTTOM PILL TABS + FULL-WIDTH TABLE ==================== */}
        <section className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="omni-well inline-flex flex-wrap items-center gap-1 rounded-full p-1.5">
              {[
                {
                  id: "shoots" as BottomTab,
                  label: `Next 7 Days Shoots (${shoots.length})`,
                },
                {
                  id: "attention" as BottomTab,
                  label: `Needs Attention (${attention.length})`,
                },
                {
                  id: "activity" as BottomTab,
                  label: `Recent Activity (${recentActivities.length})`,
                },
              ].map((tab) => {
                const on = bottomTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setBottomTab(tab.id)}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full px-4 py-2 text-[12.5px] transition",
                      on
                        ? "omni-btn-dark font-semibold"
                        : "font-medium text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
                    )}
                  >
                    {on && (
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-white">
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-52 sm:w-64">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--omni-muted)]"
                />
                <input
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Search records..."
                  className="h-9 w-full rounded-full border pl-9 pr-3.5 text-xs font-medium outline-none"
                />
              </div>
              <Link
                href={
                  bottomTab === "shoots"
                    ? "/calendar"
                    : bottomTab === "attention"
                      ? "/projects"
                      : "/activity"
                }
                className="omni-btn-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition"
              >
                <span>View all</span>
                <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          {/* Omni Frosted Glass Table */}
          <div className="omni-card overflow-hidden rounded-[24px]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--omni-line)] bg-[var(--omni-well)] text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--omni-muted)]">
                    <th className="w-12 py-3.5 pl-5">
                      <span className="inline-block h-4 w-4 rounded-md border border-[var(--mint-line)] bg-[var(--mint-card)]" />
                    </th>
                    <th className="py-3.5 pr-4">Record / Client</th>
                    <th className="py-3.5 pr-4">Team / Owner</th>
                    <th className="py-3.5 pr-4">Date Updated</th>
                    <th className="py-3.5 pr-4">Status / Amount</th>
                    <th className="py-3.5 pr-5 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[var(--mint-line)]">
                  {/* TAB 1: NEXT 7 DAYS SHOOTS */}
                  {bottomTab === "shoots" &&
                    (() => {
                      const qLower = tableSearch.trim().toLowerCase();
                      const filteredShoots = qLower
                        ? shoots.filter(
                            ({ p, e }) =>
                              (p.clientName || "").toLowerCase().includes(qLower) ||
                              (p.number || "").toLowerCase().includes(qLower) ||
                              (e.name || "").toLowerCase().includes(qLower) ||
                              (e.venue || "").toLowerCase().includes(qLower)
                          )
                        : shoots;
                      return filteredShoots.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-10 text-center text-xs font-medium text-[var(--omni-muted)]"
                        >
                          {qLower
                            ? "No matching shoots found."
                            : "No shoots scheduled in the next 7 days."}
                        </td>
                      </tr>
                    ) : (
                      filteredShoots.map(({ p, e }, idx) => {
                        const rowId = `sh_${p.id}_${e.id}`;
                        const isChecked =
                          checkedIds[rowId] ?? idx === 1;
                        const assignedCrew = e.slots
                          .map(
                            (sl) =>
                              s.members.find((m) => m.id === sl.memberId)?.name
                          )
                          .filter((x): x is string => Boolean(x));
                        const missingCrew = e.slots.some((sl) => !sl.memberId);

                        return (
                          <tr
                            key={rowId}
                            onClick={() =>
                              router.push(`/projects/${p.id}?tab=shoots`)
                            }
                            className="group cursor-pointer transition hover:bg-[var(--mint-well)]"
                          >
                            <td
                              className="py-3.5 pl-5"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setCheckedIds((prev) => ({
                                  ...prev,
                                  [rowId]: !isChecked,
                                }));
                              }}
                            >
                              <span
                                className={cn(
                                  "flex h-4 w-4 items-center justify-center rounded-md border transition",
                                  isChecked
                                    ? "border-[#6B4A3A] bg-[#6B4A3A] text-[#FAF6F0]"
                                    : "border-[var(--mint-line)] bg-[var(--mint-card)]"
                                )}
                              >
                                {isChecked && (
                                  <Check size={10} strokeWidth={3} />
                                )}
                              </span>
                            </td>

                            <td className="py-3.5 pr-4">
                              <div className="flex items-center gap-3">
                                <span
                                  className={cn(
                                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold shadow-2xs",
                                    idx % 2 === 0
                                      ? "bg-[#EFE7FA] text-[#7C3AED]"
                                      : "bg-[#111318] text-white"
                                  )}
                                >
                                  {idx % 2 === 0 ? "W" : "S"}
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate text-[13.5px] font-semibold text-[var(--omni-ink)]">
                                    {p.clientName || p.title || p.number} —{" "}
                                    {e.name}
                                  </div>
                                  <div className="text-[11px] font-medium text-[var(--omni-muted)]">
                                    {e.callTime ? `${e.callTime} · ` : ""}
                                    {e.venue || p.number}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 pr-4">
                              {missingCrew ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDF2E4] px-2.5 py-1 text-[11px] font-semibold text-[#B45309]">
                                  <span>Needs Crew</span>
                                  <Lock size={11} />
                                </span>
                              ) : (
                                <span className="omni-pill inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold text-[var(--omni-ink)]">
                                  {assignedCrew.length
                                    ? `${assignedCrew[0]}${assignedCrew.length > 1 ? ` +${assignedCrew.length - 1}` : ""}`
                                    : "Crew Assigned"}
                                </span>
                              )}
                            </td>

                            <td className="py-3.5 pr-4 text-[12.5px] font-medium text-[var(--mint-muted)]">
                              {e.date === TODAY ? "Today" : dShort(e.date)}
                            </td>

                            <td className="py-3.5 pr-4 font-mono text-[12.5px] font-bold text-[var(--mint-ink)] tabular">
                              {showMoney
                                ? rupeeShort(projectMoney(s, p).budget)
                                : `${e.slots.length} Slots`}
                            </td>

                            <td
                              className="py-3.5 pr-5 text-right"
                              onClick={(ev) => ev.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  title="Download Summary CSV"
                                  onClick={() => {
                                    downloadProjectCopy(p.id);
                                    toast("Project summary downloaded");
                                  }}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--mint-muted)] hover:bg-[var(--mint-card)] hover:text-[var(--mint-btn)]"
                                >
                                  <Download size={14} />
                                </button>
                                <Link
                                  href={`/projects/${p.id}?tab=shoots`}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--mint-muted)] hover:bg-[var(--mint-card)] hover:text-[var(--mint-ink)]"
                                >
                                  <MoreHorizontal size={15} />
                                </Link>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    );
                    })()}

                  {/* TAB 2: NEEDS ATTENTION */}
                  {bottomTab === "attention" &&
                    (() => {
                      const qLower = tableSearch.trim().toLowerCase();
                      const filteredAtt = qLower
                        ? attention.filter(
                            (a) =>
                              a.text.toLowerCase().includes(qLower) ||
                              a.sub.toLowerCase().includes(qLower)
                          )
                        : attention;
                      return filteredAtt.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-10 text-center text-xs font-medium text-[var(--omni-muted)]"
                        >
                          {qLower
                            ? "No matching attention items."
                            : "All clear — zero pending attention items!"}
                        </td>
                      </tr>
                    ) : (
                      filteredAtt.map((a) => {
                        const isChecked = Boolean(checkedIds[a.id]);
                        return (
                          <tr
                            key={a.id}
                            onClick={() => router.push(a.href)}
                            className="group cursor-pointer transition hover:bg-[var(--mint-well)]"
                          >
                            <td
                              className="py-3.5 pl-5"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setCheckedIds((prev) => ({
                                  ...prev,
                                  [a.id]: !isChecked,
                                }));
                              }}
                            >
                              <span
                                className={cn(
                                  "flex h-4 w-4 items-center justify-center rounded-md border transition",
                                  isChecked
                                    ? "border-[#111318] bg-[#111318] text-white"
                                    : "border-[var(--omni-line)] bg-white/70"
                                )}
                              >
                                {isChecked && (
                                  <Check size={10} strokeWidth={3} />
                                )}
                              </span>
                            </td>

                            <td className="py-3.5 pr-4">
                              <div className="flex items-center gap-3">
                                <span
                                  className={cn(
                                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold",
                                    a.tone === "bad"
                                      ? "bg-[#FEECEB] text-[#E11D48]"
                                      : "bg-[#EFE7FA] text-[#7C3AED]"
                                  )}
                                >
                                  {a.tile}
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate text-[13.5px] font-semibold text-[var(--omni-ink)]">
                                    {a.text}
                                  </div>
                                  <div className="text-[11px] font-medium text-[var(--omni-muted)]">
                                    {a.sub}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 pr-4">
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold",
                                  a.tone === "bad"
                                    ? "bg-[#FEECEB] text-[#E11D48]"
                                    : "bg-[#FDF2E4] text-[#B45309]"
                                )}
                              >
                                {a.tone === "bad" ? "High" : "Medium"}
                              </span>
                            </td>

                            <td className="py-3.5 pr-4 text-[12.5px] font-medium text-[var(--mint-muted)]">
                              {a.date}
                            </td>

                            <td className="py-3.5 pr-4 font-mono text-[12.5px] font-bold text-[var(--mint-ink)] tabular">
                              {a.meta}
                            </td>

                            <td className="py-3.5 pr-5 text-right">
                              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--mint-muted)] group-hover:bg-[var(--mint-card)] group-hover:text-[var(--mint-ink)]">
                                <MoreHorizontal size={15} />
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    );
                    })()}

                  {/* TAB 3: RECENT ACTIVITY */}
                  {bottomTab === "activity" &&
                    (() => {
                      const qLower = tableSearch.trim().toLowerCase();
                      const filteredAct = qLower
                        ? recentActivities.filter(
                            (a) =>
                              a.description.toLowerCase().includes(qLower) ||
                              (a.actor || "").toLowerCase().includes(qLower) ||
                              (a.entity || "").toLowerCase().includes(qLower)
                          )
                        : recentActivities;
                      return filteredAct.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-10 text-center text-xs font-medium text-[var(--omni-muted)]"
                        >
                          {qLower
                            ? "No matching activity found."
                            : "No recent activity yet."}
                        </td>
                      </tr>
                    ) : (
                      filteredAct.map((a, idx) => {
                        const isChecked =
                          checkedIds[a.id] ?? idx === 1;
                        return (
                          <tr
                            key={a.id}
                            onClick={() => router.push(a.href ?? "/activity")}
                            className="group cursor-pointer transition hover:bg-[var(--mint-well)]"
                          >
                            <td
                              className="py-3.5 pl-5"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setCheckedIds((prev) => ({
                                  ...prev,
                                  [a.id]: !isChecked,
                                }));
                              }}
                            >
                              <span
                                className={cn(
                                  "flex h-4 w-4 items-center justify-center rounded-md border transition",
                                  isChecked
                                    ? "border-[#111318] bg-[#111318] text-white"
                                    : "border-[var(--omni-line)] bg-white/70"
                                )}
                              >
                                {isChecked && (
                                  <Check size={10} strokeWidth={3} />
                                )}
                              </span>
                            </td>

                            <td className="py-3.5 pr-4">
                              <div className="flex items-center gap-3">
                                <span
                                  className={cn(
                                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold shadow-2xs",
                                    idx % 2 === 0
                                      ? "bg-[#EFE7FA] text-[#7C3AED]"
                                      : "bg-[#111318] text-white"
                                  )}
                                >
                                  {(a.entity || "S").charAt(0).toUpperCase()}
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate text-[13.5px] font-semibold text-[var(--omni-ink)]">
                                    {a.description}
                                  </div>
                                  <div className="text-[11px] font-medium text-[var(--omni-muted)]">
                                    Shared · {a.entity}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 pr-4">
                              <span className="omni-pill inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold text-[var(--omni-ink)]">
                                {a.actor || me?.name || "Studio"}
                              </span>
                            </td>

                            <td className="py-3.5 pr-4 text-[12.5px] font-medium text-[var(--mint-muted)]">
                              {ago(a.at)}
                            </td>

                            <td className="py-3.5 pr-4">
                              <span className="rounded-full bg-[var(--mint-accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--mint-ink)]">
                                {a.action || a.entity}
                              </span>
                            </td>

                            <td className="py-3.5 pr-5 text-right">
                              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--mint-muted)] group-hover:bg-[var(--mint-card)] group-hover:text-[var(--mint-ink)]">
                                <MoreHorizontal size={15} />
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    );
                    })()}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

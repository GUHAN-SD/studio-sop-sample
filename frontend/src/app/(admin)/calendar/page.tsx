"use client";
import * as React from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  User,
  MapPin,
  CalendarDays,
  Trash2,
  Clock,
  Users,
  AlertTriangle,
  ArrowRight,
} from "lucide-react";
import { useStore, memberDay, type DayStatus } from "@/lib/store";
import { useRouter } from "next/navigation";
import {
  TODAY,
  addDays,
  cn,
  dShort,
  dayName,
  monthName,
  parse,
  iso,
  uid,
} from "@/lib/format";
import type { CalendarBlock } from "@/lib/types";
import { useLang } from "@/lib/lang";
import { LangToggle } from "@/components/lang-toggle";
import { monthLong, weekHeaders } from "@/lib/format";
import { tamilDay, tamilDateLabel, TAMIL_MONTHS, TAMIL_MONTHS_EN } from "@/lib/tamil-calendar";
import { DayIcons, MonthPicker, MonthlyTamilSummaryCards, MuhurthamThaaliIcon, PanchangDayPanel, PanchangToolbar, TONE, VIRATHAM_META, VirathamIcon, YearPicker, tr, usePanchang } from "@/components/calendar/panchang-bits";
import { STRONG_SCORE, eventOf, festLabel, hasMuhurthamList, holidayKind } from "@/lib/panchang";
import {
  Badge,
  Button,
  Drawer,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  Toggle,
  toast,
} from "@/components/ui";
import { CrewSchedulingTab } from "@/components/project/booking-tabs/crew-scheduling-tab";
import {
  ProductionNav,
  CloudboardProductionHeader,
  CloudboardPillTabs,
  CloudboardClientTile,
  ProductionPreviewDocCard,
  ProductionShowcaseBanner,
  ProductionSculptedFolderCard,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/production-nav";

type Kind = "booked" | "proposal" | "lead" | CalendarBlock["type"];
interface Item {
  id: string;
  projectId?: string;
  projectNumber?: string;
  occasion?: string;
  eventId?: string;
  date: string;
  end?: string;
  kind: Kind;
  title: string;
  client?: string;
  venue?: string;
  href?: string;
  blockId?: string;
  member?: string;
  time?: string;
  team?: string[];
  open?: number;
  assignedCount?: number;
  totalSlots?: number;
}
const kindMeta: Record<
  Kind,
  {
    label: string;
    dot: string;
    badge: "dark" | "ok" | "brand" | "violet" | "bad" | "warn" | "info";
  }
> = {
  booked: { label: "Booked shoot", dot: "bg-rose-600", badge: "bad" },
  proposal: { label: "Proposal", dot: "bg-[#C48A5A]", badge: "ok" },
  lead: { label: "Lead", dot: "bg-[#6B4A3A]", badge: "brand" },
  personal: { label: "Personal", dot: "bg-[#1C0D06]", badge: "violet" },
  blocked: { label: "Blocked", dot: "bg-rose-500", badge: "bad" },
  external: { label: "External shoot", dot: "bg-amber-500", badge: "warn" },
  travel: { label: "Travel", dot: "bg-sky-500", badge: "info" },
};
const cellLabel: Record<DayStatus, string> = {
  free: "Free",
  partial: "Editing",
  booked: "Shoot",
  tentative: "2+ Shoots",
  rework: "Changes",
  blocked: "Leave",
};
const cellTone: Record<DayStatus, string> = {
  free: "border border-[#C48A5A] bg-[#FAF6F0] text-emerald-800",
  partial: "border border-amber-300 bg-amber-50 text-amber-800",
  booked: "border border-rose-400 bg-rose-50 text-rose-800",
  rework: "border border-sky-300 bg-sky-50 text-sky-800",
  blocked: "border border-[#E7D6C1] bg-[#FAF6F0] text-[#6E5340]",
  tentative:
    "border border-rose-500 bg-rose-100 text-rose-900 ring-1 ring-rose-500",
};

function useItems(): Item[] {
  const s = useStore();
  return React.useMemo(() => {
    const out: Item[] = [];
    s.projects
      .filter(
        (p) =>
          p.state === "active" &&
          p.stage !== "cancelled" &&
          p.stage !== "closed" &&
          Boolean(p.clientName?.trim())
      )
      .forEach((p) =>
        p.events
          .filter((e) => !e.cancelled)
          .forEach((e) =>
            out.push({
              id: `b-${p.id}-${e.id}`,
              projectId: p.id,
              projectNumber: p.number,
              occasion: p.occasion,
              eventId: e.id,
              date: e.date,
              kind: "booked",
              title:
                e.name && e.name.trim().toLowerCase() !== "event day"
                  ? e.name
                  : p.occasion || p.title || e.name,
              client: p.clientName,
              venue: e.venue,
              href: `/projects/${p.id}?tab=crew_scheduling`,
              time: e.callTime
                ? `${e.callTime}${e.endTime ? `–${e.endTime}` : ""}`
                : undefined,
              team: e.slots
                .map((sl) => s.members.find((m) => m.id === sl.memberId)?.name)
                .filter(Boolean) as string[],
              open: e.slots.filter((sl) => !sl.memberId).length,
              assignedCount: e.slots.filter((sl) => !!sl.memberId).length,
              totalSlots: e.slots.length,
            })
          )
      );
    // Only confirmed projects (assigned shoots) and the team's own blocks show here. Draft proposals and leads stay out of the calendar.
    s.blocks.forEach((b) =>
      out.push({
        id: `k-${b.id}`,
        date: b.start,
        end: b.end,
        kind: b.type,
        title: b.title,
        member: s.members.find((m) => m.id === b.memberId)?.name,
        blockId: b.id,
      })
    );
    return out;
  }, [s.projects, s.blocks, s.members]);
}
const onDate = (items: Item[], d: string) =>
  items.filter((i) => (i.end ? i.date <= d && i.end >= d : i.date === d));

export default function CalendarPage() {
  const s = useStore();
  const { lang } = useLang();
  const auspicious = s.business.auspiciousDays ?? [];
  const isAuspicious = (d: string) => auspicious.some((a) => a.date === d);
  const toggleAuspicious = (d: string) =>
    s.setBusiness({
      auspiciousDays: isAuspicious(d)
        ? auspicious.filter((a) => a.date !== d)
        : [...auspicious, { date: d }].sort((a, b) => a.date.localeCompare(b.date)),
    });
  const router = useRouter();
  const items = useItems();
  const [add, setAdd] = React.useState(false);
  const [af, setAf] = React.useState({
    projectId: "",
    name: "",
    start: "",
    end: "",
    venue: "",
  });
  const [addErr, setAddErr] = React.useState<string | null>(null);
  // Switching language remounts the page, so the view, month and day are kept in sessionStorage for this tab.
  const saved = React.useMemo(() => {
    try { return JSON.parse(sessionStorage.getItem("calendar_state") || "{}") as { view?: "month" | "week" | "team"; cursor?: string; sel?: string }; } catch { return {}; }
  }, []);
  const [view, setView] = React.useState<"month" | "week" | "team">(saved.view ?? "month");
  const [cursor, setCursor] = React.useState(saved.cursor ?? TODAY.slice(0, 7) + "-01");
  const [sel, setSel] = React.useState(saved.sel ?? TODAY);
  React.useEffect(() => {
    try { sessionStorage.setItem("calendar_state", JSON.stringify({ view, cursor, sel })); } catch { /* ignore */ }
  }, [view, cursor, sel]);
  const [block, setBlock] = React.useState(false);
  const [bf, setBf] = React.useState({
    type: "blocked" as CalendarBlock["type"],
    title: "",
    start: TODAY,
    end: TODAY,
    allDay: true,
    memberId: "",
    notes: "",
  });
  const [cell, setCell] = React.useState<{
    memberId: string;
    date: string;
  } | null>(null);
  const [roleF, setRoleF] = React.useState("all");
  const [teamStart, setTeamStart] = React.useState(() => {
    const wd = (parse(TODAY).getUTCDay() + 6) % 7;
    return addDays(TODAY, -wd);
  });
  const [assignProjId, setAssignProjId] = React.useState<string | null>(null);

  const roleName = (id: string) =>
    s.crewRoles.find((r) => r.id === id)?.name ?? "Crew";

  const first = parse(cursor);
  // Sunday-first Tamil calendar grid (Sun = 0, Mon = 1, ..., Sat = 6)
  const offset = first.getUTCDay();
  const gridStart = addDays(cursor, -offset);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const month = first.getUTCMonth();
  const weekStart = addDays(sel, -parse(sel).getUTCDay());
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const pg = usePanchang([...new Set([days[0].slice(0, 4), days[41].slice(0, 4), week[0].slice(0, 4), week[6].slice(0, 4)])].map(Number));
  const upcoming = items
    .filter((i) => (i.end ?? i.date) >= TODAY)
    .sort((a, b) => a.date.localeCompare(b.date));
  const groups: { title: string; kinds: Kind[] }[] = [
    { title: "Confirmed bookings", kinds: ["booked"] },
    { title: "Blocks", kinds: ["personal", "blocked", "external", "travel"] },
  ];
  const team = s.members
    .filter((m) => (m.isCrew || m.isEditor) && m.status === "active")
    .filter(
      (m) =>
        roleF === "all" || (roleF === "crew" ? m.isCrew : m.isEditor)
    );
  const teamDays = Array.from({ length: 14 }, (_, i) => addDays(teamStart, i));

  const memberShootOnDate = (memberId: string, date: string) =>
    s.projects
      .filter((p) => p.state === "active" && p.stage !== "cancelled")
      .flatMap((p) =>
        p.events
          .filter((e) => !e.cancelled && e.date === date)
          .flatMap((e) =>
            e.slots
              .filter((sl) => sl.memberId === memberId)
              .map((sl) => ({
                client: p.clientName,
                eventName: e.name,
                roleName: roleName(sl.roleId),
              }))
          )
      )[0];

  const activeCrew = s.members.filter(
    (m) => m.isCrew && m.status !== "inactive"
  );

  const saveBlock = () => {
    s.upsert("blocks", {
      id: uid("b"),
      type: bf.type,
      title: bf.title || kindMeta[bf.type].label,
      start: bf.start,
      end: bf.end < bf.start ? bf.start : bf.end,
      memberId: bf.memberId || undefined,
      notes: bf.notes,
    });
    s.log(
      "Calendar",
      "Created",
      `Blocked ${dShort(bf.start)}${
        bf.end !== bf.start ? `–${dShort(bf.end)}` : ""
      }: ${bf.title || kindMeta[bf.type].label}`,
      "/calendar"
    );
    setBlock(false);
    toast("Date blocked");
  };

  const ItemRow = ({ i }: { i: Item }) => {
    const total = i.totalSlots ?? ((i.assignedCount ?? 0) + (i.open ?? 0));
    const assigned = i.assignedCount ?? 0;
    const allAssigned = total > 0 && assigned >= total;
    return (
      <div className="flex items-center gap-3 py-3">
        <div className="flex w-11 shrink-0 flex-col items-center rounded-xl bg-slate-100 py-1.5 text-slate-900">
          <span className="text-[9px] font-bold uppercase text-slate-500">
            {monthName(Number(i.date.slice(5, 7)) - 1)}
          </span>
          <span className="font-mono text-base font-extrabold leading-none">
            {Number(i.date.slice(8))}
          </span>
          <span className="text-[9px] text-slate-500">{dayName(i.date)}</span>
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          {/* Row 1: Event Name */}
          <div className="flex items-center gap-1.5 truncate text-[13.5px] font-bold text-slate-900">
            <span
              className={cn("h-2 w-2 shrink-0 rounded-full", kindMeta[i.kind].dot)}
            />
            {i.href ? (
              <Link href={i.href} className="truncate hover:text-[var(--omni-accent-strong)]">
                {i.title}
              </Link>
            ) : (
              <span className="truncate">{i.title}</span>
            )}
          </div>

          {/* Row 2: Client Name + Venue / Location + Time */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-slate-600">
            {i.client && (
              <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                <User size={11} className="shrink-0 text-slate-400" />
                {i.client}
              </span>
            )}
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin size={11} className="shrink-0 text-rose-500" />
              <span className="truncate">{i.venue || "Location not set"}</span>
            </span>
            {i.time && (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <Clock size={11} className="shrink-0" />
                {i.time}
              </span>
            )}
            {i.member && (
              <span className="inline-flex items-center gap-1">
                <User size={11} />
                {i.member}
              </span>
            )}
          </div>

          {/* Row 3: Team Assignment Progress (e.g. 2/5 assigned) */}
          {i.kind === "booked" && total > 0 && (
            <div className="pt-0.5">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold tabular",
                  allAssigned
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-amber-50 text-amber-700"
                )}
              >
                <Users size={10} />
                {assigned}/{total} assigned
              </span>
            </div>
          )}
        </div>

        {/* Right: Booking ID pill (replaces Assign team button) */}
        {i.kind === "booked" && i.projectId ? (
          <button
            type="button"
            onClick={() => setAssignProjId(i.projectId!)}
            title="Click to view or assign team"
            className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] font-bold text-slate-800 transition hover:border-slate-400 hover:bg-white"
          >
            {i.projectNumber || "Booking"}
          </button>
        ) : (
          <Badge tone={kindMeta[i.kind].badge}>{kindMeta[i.kind].label}</Badge>
        )}
        {i.blockId && (
          <button
            type="button"
          title="Remove block"
          onClick={() => {
            s.remove("blocks", i.blockId!);
            toast("Block removed");
          }}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAF6F0] text-[#6E5340] transition hover:bg-rose-50 hover:text-rose-600"
        >
          <Trash2 size={13} />
        </button>
      )}
    </div>
    );
  };

  const todaysItems = onDate(items, TODAY);
  const next7Shoots = upcoming.filter(
    (i) => i.kind === "booked" && i.date <= addDays(TODAY, 7)
  );
  const bookedUpcoming = upcoming.filter((i) => i.kind === "booked");
  const openSlotsTotal = bookedUpcoming.reduce(
    (sum, i) => sum + (i.open ?? 0),
    0
  );
  const monthPrefix = cursor.slice(0, 7);
  const monthShootsCount = items.filter(
    (i) => i.kind === "booked" && i.date.startsWith(monthPrefix)
  ).length;
  const weekShootsCount = items.filter(
    (i) => i.kind === "booked" && i.date >= week[0] && i.date <= week[6]
  ).length;
  const freeCrewToday = activeCrew.filter(
    (m) => memberDay(s, m, TODAY).status === "free"
  );
  const tentativeAndBlocksCount = upcoming.filter(
    (i) => i.kind !== "booked"
  ).length;
  const crewNames = activeCrew.map((m) => m.name);
  const allMemberNames = s.members.map((m) => m.name);

  return (
    <div className="omni-surface min-h-screen pb-10 text-[var(--omni-ink)]">
      <CloudboardProductionHeader
        title="Scheduler"
        breadcrumbLabel="Scheduler"
        breadcrumbCount={upcoming.length}
        icon={<CalendarDays size={15} />}
        hideStorage
        actions={
          <>
            <LangToggle />
            <button
              type="button"
              onClick={() => {
                const firstProj = s.projects.find(
                  (p) => p.state === "active" && p.stage !== "cancelled"
                );
                setAf({
                  projectId: firstProj?.id ?? "",
                  name: "",
                  start: sel,
                  end: sel,
                  venue: "",
                });
                setAddErr(null);
                setAdd(true);
              }}
              className="omni-btn-ghost inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
            >
              <Plus size={14} />
              <span>Add Event</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBf({ ...bf, start: sel, end: sel, title: "" });
                setBlock(true);
              }}
              className="omni-btn-dark inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
            >
              <Plus size={15} />
              <span>Block date</span>
            </button>
          </>
        }
      />

      <div className="space-y-6 px-5 pt-5 sm:px-8">
        {/* ==================== 3. ROW 3: OMNI PILL TABS + CALENDAR WORKSPACE ==================== */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CloudboardPillTabs<"month" | "week" | "team">
              value={view}
              onChange={setView}
              tabs={[
                {
                  value: "month",
                  label: "Month View",
                  count: monthShootsCount,
                },
                { value: "week", label: "Week View", count: weekShootsCount },
                {
                  value: "team",
                  label: "Team Availability",
                  count: team.length,
                },
              ]}
            />

            {view !== "team" && (
              <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[var(--omni-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-rose-600" />
                  Booked
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#6D28D9]" />
                  Proposal
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#D97706]" />
                  Blocked
                </span>
              </div>
            )}
          </div>

        {view === "team" ? (
          <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7D6C1] px-5 py-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Previous"
                  onClick={() => setTeamStart(addDays(teamStart, -7))}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="text-sm font-extrabold text-[#1C0D06]">
                  {dShort(teamDays[0])} – {dShort(teamDays[13])}
                </span>
                <button
                  type="button"
                  aria-label="Next"
                  onClick={() => setTeamStart(addDays(teamStart, 7))}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {(
                  [
                    "free",
                    "booked",
                    "tentative",
                    "partial",
                    "rework",
                    "blocked",
                  ] as DayStatus[]
                ).map((d) => (
                  <span
                    key={d}
                    className="inline-flex items-center gap-1.5 font-medium text-[#4A3326]"
                  >
                    <span className={cn("h-3 w-5 rounded", cellTone[d])} />
                    {cellLabel[d]}
                  </span>
                ))}
                <select
                  value={roleF}
                  onChange={(e) => setRoleF(e.target.value)}
                  className="h-9 rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3 text-xs font-bold text-[#1C0D06] outline-none focus:border-[#C48A5A]"
                >
                  <option value="all">All roles</option>
                  <option value="crew">Crew</option>
                  <option value="editor">Editors</option>
                </select>
              </div>
            </div>

            <div className="scrollbar-thin overflow-x-auto">
              <table className="w-full min-w-[980px] text-xs">
                <thead>
                  <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0]">
                    <th className="sticky left-0 z-10 w-60 bg-[#FAF6F0] px-4 py-3 text-left text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                      Team Member (In-house / Freelancer)
                    </th>
                    {teamDays.map((d) => (
                      <th
                        key={d}
                        className={cn(
                          "px-1 py-2.5 text-center font-semibold",
                          d === TODAY ? "text-[#C48A5A]" : "text-[#6E5340]"
                        )}
                      >
                        <div className="text-[10px] uppercase">
                          {dayName(d)}
                        </div>
                        <div className="font-mono text-sm font-extrabold text-[#1C0D06]">
                          {Number(d.slice(8))}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7D6C1]">
                  {team.map((m, idx) => (
                    <tr key={m.id} className="hover:bg-[#FAF6F0]">
                      <td className="sticky left-0 z-10 bg-white px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <CloudboardClientTile name={m.name} index={idx} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-bold text-[#1C0D06]">
                              <span className="truncate">{m.name}</span>
                              <span
                                className={cn(
                                  "shrink-0 rounded-full px-2 py-0.2 text-[9.5px] font-bold",
                                  m.external
                                    ? "bg-amber-50 text-amber-700"
                                    : "bg-[#FAF6F0] text-[#6B4A3A]"
                                )}
                              >
                                {m.external ? "Freelancer" : "In-house"}
                              </span>
                            </div>
                            <div className="truncate text-[11px] text-[#6E5340]">
                              {m.roleLabel}
                            </div>
                          </div>
                        </div>
                      </td>
                      {teamDays.map((d) => {
                        const st = memberDay(s, m, d);
                        const sh = memberShootOnDate(m.id, d);
                        return (
                          <td key={d} className="p-1">
                            <button
                              type="button"
                              onClick={() =>
                                setCell({ memberId: m.id, date: d })
                              }
                              title={`${m.name} (${
                                m.external ? "Freelancer" : "In-house"
                              }) · ${dShort(d)} · ${
                                sh
                                  ? `Shoot: ${sh.client} · ${sh.eventName}`
                                  : cellLabel[st.status]
                              }`}
                              className={cn(
                                "h-9 w-full truncate rounded-lg px-1 text-[9.5px] font-bold transition-transform hover:scale-105",
                                cellTone[st.status]
                              )}
                            >
                              {sh
                                ? sh.eventName
                                : st.status === "free"
                                ? "Free"
                                : cellLabel[st.status]}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(360px,1fr)] lg:items-stretch">
            <div className="rounded-[26px] border border-slate-200/90 bg-white p-4 sm:p-5 shadow-[0_16px_38px_-16px_rgba(15,23,42,0.10)]">
              {/* Vibrant Tamil Calendar Banner Header (matches Image 2) */}
              {(() => {
                const yr = first.getUTCFullYear();
                const mStartIso = iso(new Date(Date.UTC(yr, month, 1)));
                const mEndIso = iso(new Date(Date.UTC(yr, month + 1, 0)));
                const tmNames = lang === "ta" ? TAMIL_MONTHS : TAMIL_MONTHS_EN;
                const tm1 = tmNames[tamilDay(mStartIso).month];
                const tm2 = tmNames[tamilDay(mEndIso).month];
                const tamilMonthPair = tm1 === tm2 ? tm1 : `${tm1} - ${tm2}`;
                return (
                  <div
                    className="mb-4 flex items-center justify-between gap-2 rounded-[20px] px-3 py-3.5 text-white shadow-[0_12px_28px_-10px_rgba(15,23,42,0.35)] sm:px-5"
                    style={{
                      background: "linear-gradient(135deg, var(--omni-accent-strong, #6D28D9), var(--omni-btn-bg, #111318))",
                    }}
                  >
                    <button
                      type="button"
                      aria-label="Previous"
                      onClick={() =>
                        view === "month"
                          ? setCursor(iso(new Date(Date.UTC(yr, month - 1, 1))))
                          : setSel(addDays(sel, -7))
                      }
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25"
                    >
                      <ChevronLeft size={22} strokeWidth={2.5} />
                    </button>
                    {view === "month" ? (
                      <div className="flex flex-col items-center text-center">
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <MonthPicker
                            label={lang === "ta" ? "மாதம்" : "Month"}
                            value={month}
                            months={Array.from({ length: 12 }, (_, i) => monthLong(i))}
                            onChange={(m) => {
                              const c = iso(new Date(Date.UTC(yr, m, 1)));
                              setCursor(c);
                              setSel(c);
                            }}
                          />
                          <span className="text-[18px] font-black text-white/75">–</span>
                          <YearPicker
                            label={lang === "ta" ? "ஆண்டு" : "Year"}
                            value={yr}
                            onChange={(y) => {
                              const c = iso(new Date(Date.UTC(y, month, 1)));
                              setCursor(c);
                              setSel(c);
                            }}
                          />
                        </div>
                        <div className="mt-1 text-[13.5px] font-bold tracking-wide text-white/90">
                          {tamilMonthPair}
                        </div>
                      </div>
                    ) : (
                      <span className="text-[16px] font-extrabold tracking-tight text-white">{`${dShort(week[0])} – ${dShort(week[6])}`}</span>
                    )}
                    <button
                      type="button"
                      aria-label="Next"
                      onClick={() =>
                        view === "month"
                          ? setCursor(iso(new Date(Date.UTC(yr, month + 1, 1))))
                          : setSel(addDays(sel, 7))
                      }
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25"
                    >
                      <ChevronRight size={22} strokeWidth={2.5} />
                    </button>
                  </div>
                );
              })()}

              <PanchangToolbar pg={pg} lang={lang} />
              {view === "month" ? (
                <>
                  {/* Bold Tamil / English Weekday Header Row — Sunday First */}
                  <div className="mb-1.5 grid grid-cols-7 border-b border-slate-100 pb-2 text-center text-[14px] font-black tracking-tight">
                    {(lang === "ta"
                      ? ["ஞா", "தி", "செ", "பு", "வி", "வெ", "ச"]
                      : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
                    ).map((d, idx) => (
                      <div
                        key={d}
                        className={cn(
                          "py-1",
                          idx === 0 ? "text-[#DC2626]" : "text-slate-900"
                        )}
                      >
                        {d}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                    {days.map((d, idx) => {
                      const colIdx = idx % 7;
                      const its = onDate(items, d);
                      const bookedShoots = its.filter((i) => i.kind === "booked");
                      const hasLeaveBlock = its.some((i) => i.kind === "blocked" || i.kind === "personal");
                      const inMonth = parse(d).getUTCMonth() === month;
                      const td = tamilDay(d);
                      const marks = pg.marks(d);
                      const muhScore = pg.suggested(d);
                      const isMuh = isAuspicious(d) || muhScore !== undefined;
                      const isValar = (muhScore ?? 0) >= STRONG_SCORE;
                      const isToday = d === TODAY;
                      const isGov = !!marks.gov;
                      const isFestOrLeave = !isGov && (holidayKind(marks) === "festival" || hasLeaveBlock);
                      const isSelected = d === sel;
                      const isSolidDark = isToday;

                      // Out-of-month filler cells: clean pale box with just the light gray date number (exact Image 2 style)
                      if (!inMonth) {
                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setSel(d)}
                            className="relative flex aspect-square min-h-[88px] sm:min-h-[98px] flex-col items-center justify-center rounded-[12px] border border-slate-100 bg-[#F9FAFB] p-1.5 text-center transition hover:border-slate-300"
                          >
                            <span className="text-[20px] sm:text-[24px] font-bold leading-none text-slate-300 tabular-nums">
                              {Number(d.slice(8))}
                            </span>
                          </button>
                        );
                      }

                      // Exclude minor viratha items from festivals list when already shown in virathams pills (prevents duplicate Pradosham/Ekadashi/Sankatahara)
                      const virathaFestIds: Record<string, string> = {
                        pradosha: "pradosham",
                        vaishnava_ekadashi: "ekadashi",
                        sankashti_chaturthi: "sankatahara",
                      };
                      const hoverFests = marks.fests.filter(
                        (f) => !(virathaFestIds[f.id] && marks.virathams.includes(virathaFestIds[f.id] as never))
                      );

                      const hasHoverDetails =
                        isGov ||
                        hoverFests.length > 0 ||
                        isMuh ||
                        marks.virathams.length > 0 ||
                        its.length > 0;

                      const majorFests = marks.fests.filter(
                        (f) => f.level === "major" && f.icon !== "eclipse"
                      );
                      const boxHolidayLabel = marks.gov
                        ? festLabel(marks.gov, lang)
                        : majorFests.length > 0
                        ? festLabel(majorFests[0], lang)
                        : null;

                      return (
                        <div key={d} className="group relative">
                          <button
                            type="button"
                            onClick={() => setSel(d)}
                            className={cn(
                              "relative flex w-full min-h-[100px] sm:min-h-[110px] flex-col justify-between overflow-hidden rounded-[12px] border p-1.5 sm:p-2 text-left transition-all",
                              isToday
                                ? "border-[#2E7D32] bg-[#43A047] text-white shadow-[0_8px_18px_-8px_rgba(46,125,50,0.65)]"
                                : isFestOrLeave
                                ? "border-[#EA580C] bg-[#FFEDD5] text-[#7C2D12] shadow-[inset_0_0_0_1px_rgba(234,88,12,0.18)] hover:bg-[#FED7AA]"
                                : bookedShoots.length > 0
                                ? "border-[#6366F1] bg-[#EEF2FF] text-slate-900 shadow-[inset_0_0_0_1px_rgba(99,102,241,0.18)] hover:bg-[#E0E7FF]"
                                : isMuh
                                ? "border-[#F4C430] bg-[#FFFBEB] text-slate-900 hover:border-[#D97706] hover:bg-[#FEF3C7]/70"
                                : "border-[#E5E7EB] bg-[#F3F4F6] text-slate-900 hover:border-slate-400 hover:bg-white",
                              isSelected &&
                                (isSolidDark
                                  ? "ring-2 ring-slate-900 ring-offset-2"
                                  : "ring-2 ring-slate-900 ring-offset-1")
                            )}
                          >
                            {/* Top Row: Exact Muhurtham Thaali Icon (left) + Tamil Date Number (right) */}
                            <div className="flex w-full items-start justify-between gap-1">
                              <span className="flex h-5 items-center">
                                {isMuh && (
                                  <span
                                    title={
                                      isValar
                                        ? lang === "ta"
                                          ? "வளர்பிறை முகூர்த்தம்"
                                          : "Valarpirai Muhurtham"
                                        : lang === "ta"
                                        ? "சுபமுகூர்த்தம்"
                                        : "Subha Muhurtham"
                                    }
                                  >
                                    <MuhurthamThaaliIcon size={30} valar={isValar} onDark={isSolidDark} />
                                  </span>
                                )}
                              </span>
                              <span
                                className={cn(
                                  "text-[11px] font-bold leading-none tabular-nums",
                                  isSolidDark ? "text-white/90" : isFestOrLeave ? "text-[#9A3412]" : "text-slate-500"
                                )}
                                title={tamilDateLabel(d, lang)}
                              >
                                {td.day}
                              </span>
                            </div>

                            {/* Center: Large Bold English Date Number */}
                            <div className="my-0.5 flex w-full items-center justify-center">
                              <span
                                className={cn(
                                  "text-[23px] sm:text-[27px] font-black leading-none tracking-tight tabular-nums",
                                  isSolidDark
                                    ? "text-white"
                                    : marks.sunday || isGov
                                    ? "text-[#DC2626]"
                                    : isFestOrLeave
                                    ? "text-[#9A3412]"
                                    : "text-slate-900"
                                )}
                              >
                                {Number(d.slice(8))}
                              </span>
                            </div>

                            {/* Holiday / Festival Name directly inside the box */}
                            {boxHolidayLabel && (
                              <div
                                title={boxHolidayLabel}
                                className={cn(
                                  "w-full truncate rounded px-1 py-0.5 text-center text-[9px] font-extrabold leading-tight",
                                  isSolidDark
                                    ? "bg-black/20 text-white"
                                    : isGov
                                    ? "bg-red-50 text-[#DC2626]"
                                    : "bg-amber-200/70 text-[#9A3412]"
                                )}
                              >
                                {boxHolidayLabel}
                              </div>
                            )}

                            {/* Bottom Row: Exact Viratha / Moon Icons (left) + Shoot Badges */}
                            <div className="w-full space-y-1">
                              <div className="flex min-h-[20px] items-center justify-between gap-1">
                                <div className="flex flex-wrap items-center gap-1">
                                  {marks.virathams.slice(0, 2).map((vk) => (
                                    <span key={vk} title={lang === "ta" ? VIRATHAM_META[vk].ta : VIRATHAM_META[vk].en}>
                                      <VirathamIcon kind={vk} size={25} onDark={isSolidDark} />
                                    </span>
                                  ))}
                                </div>
                                {its.length > 0 && bookedShoots.length === 0 && (
                                  <span
                                    className={cn(
                                      "h-1.5 w-1.5 rounded-full",
                                      isSolidDark ? "bg-white" : kindMeta[its[0].kind].dot
                                    )}
                                  />
                                )}
                              </div>

                              {bookedShoots.slice(0, 1).map((sh) => (
                                <div
                                  key={sh.id}
                                  title={`${sh.client ? `${sh.client} · ` : ""}${sh.title}`}
                                  className={cn(
                                    "w-full truncate rounded-md px-1.5 py-0.5 text-[9px] font-bold leading-tight",
                                    isSolidDark ? "bg-black/25 text-white" : "bg-[#4F46E5] text-white"
                                  )}
                                >
                                  {sh.title}
                                </div>
                              ))}
                              {bookedShoots.length > 1 && (
                                <div className={cn("text-[8.5px] font-bold leading-none", isSolidDark ? "text-white/90" : "text-[#4338CA]")}>
                                  +{bookedShoots.length - 1} more
                                </div>
                              )}
                            </div>
                          </button>

                          {/* Rich Hover Popover Card — shows Holiday, Festival, Muhurtham, Viratham & FULL details of ALL Shoots on mouse hover */}
                          <div
                            role="tooltip"
                            className={cn(
                              "invisible absolute bottom-full z-50 pb-2 opacity-0 transition-all duration-150 group-hover:visible group-hover:opacity-100",
                              its.length > 0 ? "w-80" : "w-64",
                              colIdx === 0
                                ? "left-0"
                                : colIdx === 6
                                ? "right-0"
                                : "left-1/2 -translate-x-1/2"
                            )}
                          >
                            <div
                              style={{ backgroundColor: "#FFFFFF" }}
                              className="max-h-[360px] overflow-y-auto rounded-2xl border border-slate-200 p-3.5 text-left text-slate-900 shadow-[0_22px_48px_-10px_rgba(15,23,42,0.28)]"
                            >
                              {/* Date + Tamil Date Header */}
                              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                                <span className="text-[12.5px] font-extrabold text-slate-900">
                                  {dShort(d)} · {dayName(d)}
                                </span>
                                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-700">
                                  {tamilDateLabel(d, lang)}
                                </span>
                              </div>

                              <div className="mt-2 space-y-1.5 text-[11px]">
                                {/* Government Holiday */}
                                {marks.gov && (
                                  <div className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[#DC2626]">
                                    <span className="h-2 w-2 shrink-0 rounded-full bg-[#DC2626]" />
                                    <span className="font-bold">
                                      {lang === "ta" ? "அரசு விடுமுறை: " : "Govt Holiday: "}
                                      {festLabel(marks.gov, lang)}
                                    </span>
                                  </div>
                                )}

                                {/* Sunday weekly holiday (if not already gov holiday) */}
                                {marks.sunday && !marks.gov && (
                                  <div className="flex items-center gap-1.5 text-[#DC2626]">
                                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#DC2626]" />
                                    <span className="font-semibold">
                                      {lang === "ta" ? "ஞாயிறு · வாராந்திர விடுமுறை" : "Sunday · Weekly Holiday"}
                                    </span>
                                  </div>
                                )}

                                {/* Festivals */}
                                {hoverFests.length > 0 && (
                                  <div className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-900">
                                    <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                                    <span className="font-semibold">
                                      {hoverFests.map((f) => festLabel(f, lang)).join(" · ")}
                                    </span>
                                  </div>
                                )}

                                {/* Muhurtham */}
                                {isMuh && (
                                  <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-amber-900">
                                    <MuhurthamThaaliIcon size={20} valar={isValar} />
                                    <span className="font-bold">
                                      {isValar
                                        ? lang === "ta"
                                          ? "வளர்பிறை சுபமுகூர்த்தம்"
                                          : "Valarpirai Subha Muhurtham"
                                        : lang === "ta"
                                        ? "சுபமுகூர்த்த நாள்"
                                        : "Subha Muhurtham Day"}
                                    </span>
                                  </div>
                                )}

                                {/* Viratha Days */}
                                {marks.virathams.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                                    {marks.virathams.map((vk) => (
                                      <span
                                        key={vk}
                                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-800"
                                      >
                                        <VirathamIcon kind={vk} size={16} />
                                        {lang === "ta" ? VIRATHAM_META[vk].ta : VIRATHAM_META[vk].en}
                                      </span>
                                    ))}
                                  </div>
                                )}

                                {/* Studio Booked Shoots & Crew Blocks — FULL DETAILS of ALL events */}
                                {its.length > 0 && (
                                  <div className="space-y-2 border-t border-slate-200 pt-2">
                                    <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-[0.08em] text-indigo-600">
                                      <span>
                                        {lang === "ta"
                                          ? `நிகழ்வுகள் (${its.length})`
                                          : `All Events (${its.length})`}
                                      </span>
                                    </div>
                                    <div className="space-y-1.5">
                                      {its.map((it) => (
                                        <div
                                          key={it.id}
                                          className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px]"
                                        >
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="flex min-w-0 items-center gap-1.5">
                                              <span
                                                className={cn(
                                                  "mt-0.5 h-2 w-2 shrink-0 rounded-full",
                                                  it.kind === "booked" ? "bg-indigo-600" : "bg-amber-500"
                                                )}
                                              />
                                              <span className="truncate font-extrabold text-slate-900">
                                                {it.client ? `${it.client} · ${it.title}` : it.title}
                                              </span>
                                            </div>
                                            {it.projectNumber && (
                                              <span className="shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-slate-600 border border-slate-200">
                                                {it.projectNumber}
                                              </span>
                                            )}
                                          </div>

                                          <div className="mt-1 space-y-0.5 pl-3.5 text-[10.5px] text-slate-600">
                                            {it.occasion && (
                                              <div className="font-medium text-slate-700">
                                                {it.occasion}
                                              </div>
                                            )}
                                            {it.time && (
                                              <div className="flex items-center gap-1 text-sky-700">
                                                <Clock size={10} className="shrink-0" />
                                                <span>{it.time}</span>
                                              </div>
                                            )}
                                            {it.venue && (
                                              <div className="flex items-center gap-1 text-slate-700">
                                                <MapPin size={10} className="shrink-0 text-rose-500" />
                                                <span className="truncate">{it.venue}</span>
                                              </div>
                                            )}
                                            {it.team && it.team.length > 0 && (
                                              <div className="flex items-start gap-1 font-medium text-emerald-700">
                                                <Users size={10} className="mt-0.5 shrink-0" />
                                                <span>{it.team.join(", ")}</span>
                                              </div>
                                            )}
                                            {it.kind === "booked" && (it.open ?? 0) > 0 && (
                                              <div className="flex items-center gap-1 font-semibold text-amber-700">
                                                <AlertTriangle size={10} className="shrink-0" />
                                                <span>
                                                  {it.open} {it.open === 1 ? "role" : "roles"} not assigned
                                                </span>
                                              </div>
                                            )}
                                            {it.kind !== "booked" && it.member && (
                                              <div className="flex items-center gap-1 text-amber-700">
                                                <User size={10} className="shrink-0" />
                                                <span>
                                                  {kindMeta[it.kind].label} · {it.member}
                                                </span>
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {!hasHoverDetails && !marks.sunday && (
                                  <div className="text-[11px] text-slate-500">
                                    {lang === "ta" ? "சிறப்பு நிகழ்வுகள் / விடுமுறை இல்லை" : "No holidays or scheduled events"}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-7">
                  {week.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSel(d)}
                      className={cn(
                        "min-h-[148px] rounded-2xl border p-2.5 text-left transition",
                        d === sel
                          ? "border-[#C48A5A] bg-[#FAF6F0]"
                          : isAuspicious(d) || pg.suggested(d) !== undefined
                          ? "border-[#CBB9EC] bg-[#F2ECFB]"
                          : holidayKind(pg.marks(d)) === "gov"
                          ? "border-[#EDB1AA] bg-[#FCE9E7]"
                          : holidayKind(pg.marks(d)) === "festival"
                          ? "border-[#F0BE7A] bg-[#FFF1DB]"
                          : pg.marks(d).sunday
                          ? "border-[#F0CFCB] bg-[#FFF5F4]"
                          : "border-[#E7D6C1] bg-white hover:bg-[#FAF6F0]"
                      )}
                    >
                      <div
                        className={cn(
                          "mb-1.5 text-xs font-bold",
                          d === TODAY ? "text-[#C48A5A]" : "text-[#1C0D06]"
                        )}
                      >
                        {dayName(d)} {Number(d.slice(8))}
                        <span className="ml-1.5 text-[10px] font-semibold text-[var(--omni-muted)]">{tamilDateLabel(d, lang)}</span>
                        <DayIcons marks={pg.marks(d)} suggested={pg.suggested(d)} owner={isAuspicious(d)} selected={false} lang={lang} eventIcon={eventOf(pg.event).icon} />
                      </div>
                      <div className="space-y-1">
                        {onDate(items, d).map((i) => (
                          <div
                            key={i.id}
                            className={cn(
                              "flex items-center gap-1 truncate rounded-lg px-1.5 py-1 text-[11px]",
                              i.kind === "booked"
                                ? "bg-rose-600 font-bold text-white"
                                : "border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06]"
                            )}
                          >
                            <span
                              className={cn(
                                "h-1.5 w-1.5 shrink-0 rounded-full",
                                i.kind === "booked"
                                  ? "bg-white"
                                  : kindMeta[i.kind].dot
                              )}
                            />
                            {i.client ? `${i.client} · ` : ""}
                            {i.title}
                          </div>
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col">
              {/* Upcoming Card — exact height matched to Calendar card */}
              <div className="flex flex-1 flex-col overflow-hidden rounded-[26px] border border-slate-200/90 bg-white shadow-[0_16px_38px_-16px_rgba(15,23,42,0.10)]">
                <div className="shrink-0 border-b border-slate-200/80 px-5 py-4">
                  <div className="text-[15px] font-bold text-slate-900">
                    Upcoming
                  </div>
                  <div className="text-xs text-slate-500">
                    Next shoots and blocks
                  </div>
                </div>
                <div className="relative min-h-[420px] flex-1">
                  <div className="h-full overflow-y-auto px-5 pb-4 pt-2 lg:absolute lg:inset-0">
                  {groups.map((g) => {
                    const its = upcoming.filter((i) =>
                      g.kinds.includes(i.kind)
                    );
                    if (!its.length) return null;
                    return (
                      <div key={g.title} className="mb-3">
                        <div className="py-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                          {g.title} · {its.length}
                        </div>
                        <div className="divide-y divide-[#E7D6C1]">
                          {its.slice(0, 8).map((i) => (
                            <ItemRow key={i.id} i={i} />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
        </section>
      </div>

      {/* Assign team · Modal inside Shoot Calendar */}
      {(() => {
        const op = s.projects.find((x) => x.id === assignProjId);
        if (!op) return null;
        return (
          <Modal
            open
            onClose={() => setAssignProjId(null)}
            title={`Assign team · ${op.clientName}`}
            width={920}
            footer={
              <>
                <Button
                  variant="secondary"
                  onClick={() =>
                    router.push(`/projects/${op.id}?tab=crew_scheduling`)
                  }
                >
                  Open Crew Scheduling
                </Button>
                <Button onClick={() => setAssignProjId(null)}>Done</Button>
              </>
            }
          >
            <CrewSchedulingTab project={op} />
          </Modal>
        );
      })()}

      <Modal
        open={block}
        onClose={() => setBlock(false)}
        title="Block date"
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setBlock(false)}>
              Cancel
            </Button>
            <Button onClick={saveBlock}>Save block</Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type" className="col-span-2">
            <Select
              value={bf.type}
              onChange={(e) =>
                setBf({ ...bf, type: e.target.value as CalendarBlock["type"] })
              }
            >
              <option value="blocked">Blocked</option>
              <option value="personal">Personal / leave</option>
              <option value="external">External shoot</option>
              <option value="travel">Travel</option>
            </Select>
          </Field>
          <Field label="Title" className="col-span-2">
            <Input
              value={bf.title}
              onChange={(e) => setBf({ ...bf, title: e.target.value })}
              placeholder="e.g. Studio maintenance"
            />
          </Field>
          <Field label="Start">
            <Input
              type="date"
              value={bf.start}
              onChange={(e) => setBf({ ...bf, start: e.target.value })}
            />
          </Field>
          <Field label="End">
            <Input
              type="date"
              value={bf.end}
              onChange={(e) => setBf({ ...bf, end: e.target.value })}
            />
          </Field>
          <label className="col-span-2 flex items-center gap-3 text-sm">
            <Toggle
              checked={bf.allDay}
              onChange={(v) => setBf({ ...bf, allDay: v })}
              label="All day"
            />
            All day
          </label>
          <Field label="Member (optional — for leave)" className="col-span-2">
            <Select
              value={bf.memberId}
              onChange={(e) => setBf({ ...bf, memberId: e.target.value })}
            >
              <option value="">Whole studio</option>
              {s.members
                .filter((m) => m.status === "active")
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Notes" className="col-span-2">
            <Textarea
              value={bf.notes}
              onChange={(e) => setBf({ ...bf, notes: e.target.value })}
              className="min-h-[60px]"
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={add}
        onClose={() => setAdd(false)}
        title={`Add shoot on ${dShort(sel)}`}
        width={500}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdd(false)}>
              Cancel
            </Button>
            <Button
              disabled={!af.projectId || !af.name.trim()}
              onClick={() => {
                const id = uid("pe");
                const err = s.saveShoot(af.projectId, {
                  id,
                  name: af.name.trim(),
                  date: sel,
                  callTime: af.start,
                  endTime: af.end,
                  venue: af.venue,
                  slots: [],
                });
                if (err) return setAddErr(err);
                setAdd(false);
                toast("Shoot added — now assign the team");
                router.push(`/projects/${af.projectId}?tab=crew_scheduling`);
              }}
            >
              Add &amp; assign team
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Client (booked project)" required>
            <Select
              value={af.projectId}
              onChange={(e) => setAf({ ...af, projectId: e.target.value })}
            >
              <option value="">Choose client…</option>
              {s.projects
                .filter((p) => p.state === "active" && p.stage !== "cancelled")
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.clientName} · {p.number}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Shoot type" required>
            <Input
              list="cal-types"
              value={af.name}
              onChange={(e) => setAf({ ...af, name: e.target.value })}
              placeholder="Wedding, Baby shoot, Photo shoot…"
            />
            <datalist id="cal-types">
              {[
                ...s.eventTypes.map((e) => e.name),
                "Reception",
                "Photo shoot",
                "Baby shoot",
              ].map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start">
              <Input
                type="time"
                value={af.start}
                onChange={(e) => setAf({ ...af, start: e.target.value })}
              />
            </Field>
            <Field label="End">
              <Input
                type="time"
                value={af.end}
                onChange={(e) => setAf({ ...af, end: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Place">
            <Input
              icon={<MapPin size={15} />}
              value={af.venue}
              onChange={(e) => setAf({ ...af, venue: e.target.value })}
            />
          </Field>
          {onDate(items, sel).filter((i) => i.kind === "booked").length > 0 && (
            <p className="text-xs text-muted">
              {dShort(sel)} already has{" "}
              {onDate(items, sel).filter((i) => i.kind === "booked").length}{" "}
              shoot(s). That&apos;s fine — the time decides who is free.
            </p>
          )}
          {addErr && <p className="text-sm text-bad">{addErr}</p>}
        </div>
      </Modal>

      <Drawer
        open={!!cell}
        onClose={() => setCell(null)}
        title={
          cell
            ? `${s.members.find((m) => m.id === cell.memberId)?.name} · ${dShort(
                cell.date
              )}`
            : ""
        }
        width={400}
      >
        {cell &&
          (() => {
            const m = s.members.find((x) => x.id === cell.memberId)!;
            const d = memberDay(s, m, cell.date);
            return (
              <div className="space-y-3">
                <span
                  className={cn(
                    "inline-block rounded-md px-2.5 py-1 text-xs font-semibold uppercase",
                    cellTone[d.status]
                  )}
                >
                  {cellLabel[d.status]}
                </span>
                {d.work.length === 0 ? (
                  <p className="text-sm text-muted">
                    Free all day — available to assign.
                  </p>
                ) : (
                  d.work.map((w, i) => (
                    <div
                      key={i}
                      className="rounded-xl bg-[#FAF6F0] px-3 py-2.5 text-sm font-medium text-[#1C0D06]"
                    >
                      {w.href ? (
                        <Link
                          href={w.href}
                          className="hover:text-[#C48A5A] hover:underline"
                        >
                          {w.label}
                        </Link>
                      ) : (
                        w.label
                      )}
                    </div>
                  ))
                )}
                <p className="text-xs text-muted">
                  Daily capacity:{" "}
                  {m.isEditor ? `${m.capacity} task units` : "1 shoot"}
                </p>
              </div>
            );
          })()}
      </Drawer>
    </div>
  );
}



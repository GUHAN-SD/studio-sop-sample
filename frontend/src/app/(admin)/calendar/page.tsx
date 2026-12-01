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
import { tamilDay, tamilDateLabel, tithiName, pakshaName, festivalName, NAKSHATRA_TA, NAKSHATRA_EN } from "@/lib/tamil-calendar";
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
      .filter((p) => p.stage !== "cancelled" && p.state !== "archived")
      .forEach((p) =>
        p.events
          .filter((e) => !e.cancelled)
          .forEach((e) =>
            out.push({
              id: `b-${p.id}-${e.id}`,
              projectId: p.id,
              eventId: e.id,
              date: e.date,
              kind: "booked",
              title: e.name,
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
            })
          )
      );
    const openProps = s.proposals.filter((p) =>
      ["draft", "sent"].includes(p.status)
    );
    openProps.forEach((p) =>
      p.events.forEach(
        (e) =>
          e.date &&
          out.push({
            id: `p-${e.id}`,
            date: e.date,
            kind: "proposal",
            title: e.name || "Event",
            client: p.clientName,
            venue: e.venue,
            href: `/proposals`,
          })
      )
    );
    const propLeadIds = new Set(openProps.map((p) => p.leadId));
    s.leads
      .filter(
        (l) => !["proposal", "lost"].includes(l.status) && !propLeadIds.has(l.id)
      )
      .forEach((l) =>
        l.events.forEach(
          (e) =>
            e.date &&
            out.push({
              id: `l-${e.id}`,
              date: e.date,
              kind: "lead",
              title: e.name,
              client: l.name,
              venue: e.venue,
              href: "/lead-list",
            })
        )
      );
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
  }, [s.projects, s.proposals, s.leads, s.blocks, s.members]);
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
  const [view, setView] = React.useState<"month" | "week" | "team">("month");
  const [cursor, setCursor] = React.useState(TODAY.slice(0, 7) + "-01");
  const [sel, setSel] = React.useState(TODAY);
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
  const offset = (first.getUTCDay() + 6) % 7;
  const gridStart = addDays(cursor, -offset);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const month = first.getUTCMonth();
  const weekStart = addDays(sel, -((parse(sel).getUTCDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const upcoming = items
    .filter((i) => (i.end ?? i.date) >= TODAY)
    .sort((a, b) => a.date.localeCompare(b.date));
  const groups: { title: string; kinds: Kind[] }[] = [
    { title: "Confirmed bookings", kinds: ["booked"] },
    { title: "Proposals", kinds: ["proposal"] },
    { title: "Leads", kinds: ["lead"] },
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

  const ItemRow = ({ i }: { i: Item }) => (
    <div className="flex items-center gap-3 py-3">
      <div className="flex w-11 shrink-0 flex-col items-center rounded-xl bg-[#FAF6F0] py-1.5 text-[#1C0D06]">
        <span className="text-[9px] font-bold uppercase text-[#C48A5A]">
          {monthName(Number(i.date.slice(5, 7)) - 1)}
        </span>
        <span className="font-mono text-base font-extrabold leading-none">
          {Number(i.date.slice(8))}
        </span>
        <span className="text-[9px] text-[#6E5340]">{dayName(i.date)}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 truncate text-sm font-bold text-[#1C0D06]">
          <span
            className={cn("h-2 w-2 shrink-0 rounded-full", kindMeta[i.kind].dot)}
          />
          {i.href ? (
            <Link href={i.href} className="truncate hover:text-[#C48A5A]">
              {i.client ? `${i.client} · ${i.title}` : i.title}
            </Link>
          ) : (
            <span>{i.client ? `${i.client} · ${i.title}` : i.title}</span>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-[#6E5340]">
          <span className="font-medium text-[#4A3326]">Event: {i.title}</span>
          {i.time && (
            <span className="inline-flex items-center gap-1">
              <Clock size={11} />
              {i.time}
            </span>
          )}
          {i.team && i.team.length > 0 && (
            <span className="inline-flex items-center gap-1 font-semibold text-[#6B4A3A]">
              <Users size={11} />
              {i.team.join(", ")}
            </span>
          )}
          {!!i.open && (
            <span className="inline-flex items-center gap-1 font-semibold text-rose-600">
              <AlertTriangle size={11} />
              {i.open} role{i.open > 1 ? "s" : ""} not assigned
            </span>
          )}
          {i.member && (
            <span className="inline-flex items-center gap-1">
              <User size={11} />
              {i.member}
            </span>
          )}
          {i.venue && (
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin size={11} />
              {i.venue}
            </span>
          )}
        </div>
      </div>
      {i.kind === "booked" && i.projectId ? (
        <button
          type="button"
          onClick={() => setAssignProjId(i.projectId!)}
          className={CLOUDBOARD_BTN_SECONDARY}
        >
          Assign team ·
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
        title="Shoot Calendar"
        breadcrumbLabel="Shoot calendar"
        breadcrumbCount={upcoming.length}
        icon={<CalendarDays size={15} />}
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
        <ProductionNav />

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
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(350px,1fr)]">
            <div className="rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
              <div className="mb-4 flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Previous"
                  onClick={() =>
                    view === "month"
                      ? setCursor(
                          iso(
                            new Date(
                              Date.UTC(first.getUTCFullYear(), month - 1, 1)
                            )
                          )
                        )
                      : setSel(addDays(sel, -7))
                  }
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
                >
                  <ChevronLeft size={17} />
                </button>
                <span className="text-[16px] font-extrabold tracking-tight text-[#1C0D06]">
                  {view === "month"
                    ? `${monthLong(month)} ${first.getUTCFullYear()}`
                    : `${dShort(week[0])} – ${dShort(week[6])}`}
                </span>
                <button
                  type="button"
                  aria-label="Next"
                  onClick={() =>
                    view === "month"
                      ? setCursor(
                          iso(
                            new Date(
                              Date.UTC(first.getUTCFullYear(), month + 1, 1)
                            )
                          )
                        )
                      : setSel(addDays(sel, 7))
                  }
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
                >
                  <ChevronRight size={17} />
                </button>
              </div>

              {view === "month" ? (
                <>
                  <div className="grid grid-cols-7 text-center text-[11px] font-extrabold uppercase tracking-[0.06em] text-[#6E5340]">
                    {weekHeaders().map((d) => (
                      <div key={d} className="py-2">
                        {d}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {days.map((d) => {
                      const its = onDate(items, d);
                      const bookedShoots = its.filter(
                        (i) => i.kind === "booked"
                      );
                      const inMonth = parse(d).getUTCMonth() === month;
                      const td = tamilDay(d);
                      const special = td.kind || td.festival;
                      const muhurtham = isAuspicious(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setSel(d)}
                          className={cn(
                            "flex min-h-[84px] flex-col items-start justify-start rounded-2xl border p-2 text-left text-xs transition-all",
                            d === sel
                              ? "border-transparent bg-gradient-to-br from-[#1C0D06] to-[#1C0D06] text-white shadow-[0_10px_22px_-6px_rgba(28,13,6,0.45)]"
                              : bookedShoots.length > 0
                              ? "border-rose-300 bg-rose-50/75 text-[#1C0D06] hover:border-rose-500"
                              : d === TODAY
                              ? "border-[#E7D6C1] bg-[#E7D6C1] text-[#1C0D06]"
                              : "border-[#E7D6C1] bg-white text-[#1C0D06] hover:border-[#E7D6C1] hover:bg-[#FAF6F0]",
                            !inMonth && d !== sel && "opacity-40"
                          )}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span className="font-mono font-extrabold">
                              {Number(d.slice(8))}
                            </span>
                            <span
                              className={cn("text-[10px] font-semibold leading-none", d === sel ? "text-white/85" : "text-[var(--omni-muted)]")}
                              title={tamilDateLabel(d, lang)}
                            >
                              {td.day === 1 ? tamilDateLabel(d, lang) : td.day}
                            </span>
                            <span className="flex gap-0.5">
                              {[...new Set(its.map((i) => i.kind))]
                                .slice(0, 3)
                                .map((k) => (
                                  <span
                                    key={k}
                                    className={cn(
                                      "h-1.5 w-1.5 rounded-full",
                                      d === sel ? "bg-white" : kindMeta[k].dot
                                    )}
                                  />
                                ))}
                            </span>
                          </div>
                          {(special || muhurtham) && (
                            <div className={cn("mt-0.5 flex w-full flex-wrap items-center gap-x-1 text-[9.5px] font-bold leading-tight", d === sel ? "text-white/90" : "text-[var(--omni-muted)]")}>
                              {td.kind === "pournami" && <span title={lang === "ta" ? "பௌர்ணமி" : "Pournami (full moon)"}>🌕 {lang === "ta" ? "பௌர்ணமி" : "Pournami"}</span>}
                              {td.kind === "amavasai" && <span title={lang === "ta" ? "அமாவாசை" : "Amavasai (new moon)"}>🌑 {lang === "ta" ? "அமாவாசை" : "Amavasai"}</span>}
                              {td.festival && <span className={d === sel ? "" : "text-[#9A4A12]"}>{festivalName(td.festival, lang)}</span>}
                              {muhurtham && <span className={d === sel ? "" : "text-[#4F6A17]"} title={lang === "ta" ? "முகூர்த்த நாள்" : "Muhurtham day"}>★ {lang === "ta" ? "முகூர்த்தம்" : "Muhurtham"}</span>}
                            </div>
                          )}
                          <div className="mt-1 w-full space-y-0.5">
                            {bookedShoots.slice(0, 2).map((sh) => (
                              <div
                                key={sh.id}
                                title={`${sh.client ? `${sh.client} · ` : ""}${
                                  sh.title
                                }`}
                                className={cn(
                                  "w-full truncate rounded-md px-1.5 py-0.5 text-[9.5px] font-bold leading-tight",
                                  d === sel
                                    ? "bg-white/20 text-white"
                                    : "bg-rose-600 text-white"
                                )}
                              >
                                {sh.title}
                              </div>
                            ))}
                            {bookedShoots.length > 2 && (
                              <div
                                className={cn(
                                  "text-[9px] font-bold",
                                  d === sel ? "text-white/90" : "text-rose-700"
                                )}
                              >
                                +{bookedShoots.length - 2} more shoot
                                {bookedShoots.length - 2 > 1 ? "s" : ""}
                              </div>
                            )}
                            {bookedShoots.length === 0 && its.length > 0 && (
                              <div
                                className={cn(
                                  "truncate text-[9.5px] font-medium",
                                  d === sel ? "text-white/90" : "text-[#6E5340]"
                                )}
                              >
                                {its[0].title}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-3 text-[11px] text-[var(--omni-muted)]">
                    {lang === "ta"
                      ? "தமிழ் தேதி, திதி, நட்சத்திரம் கணக்கிடப்பட்டவை (காலை 6 மணி, IST). முக்கிய நிகழ்வுகளுக்கு முன் உங்கள் பஞ்சாங்கத்தில் சரிபார்க்கவும்; முகூர்த்த நாட்களை நீங்களே குறிக்கவும்."
                      : "Tamil date, tithi and nakshatra are calculated for 6 am IST. Check your panchangam before fixing important events, and mark muhurtham days yourself."}
                  </p>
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

            <div className="space-y-5">
              <div className="omni-card overflow-hidden rounded-[24px]">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--omni-line)] px-5 py-4">
                  <div className="flex items-center gap-3">
                    <span className="omni-tag-violet flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
                      <CalendarDays size={17} />
                    </span>
                    <div>
                      <div className="text-[15px] font-semibold text-[var(--omni-ink)]">
                        {dayName(sel, true)}, {dShort(sel)}
                      </div>
                      <PanchangamLine date={sel} lang={lang} marked={isAuspicious(sel)} onToggle={() => toggleAuspicious(sel)} />
                      <div className="text-xs text-[var(--omni-muted)]">
                        {onDate(items, sel).filter((i) => i.kind === "booked")
                          .length
                          ? `${
                              onDate(items, sel).filter(
                                (i) => i.kind === "booked"
                              ).length
                            } shoot(s)`
                          : onDate(items, sel).length
                          ? `${onDate(items, sel).length} item(s)`
                          : "No shoots"}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-[var(--omni-line)] px-5 pb-3">
                  {onDate(items, sel).length === 0 ? (
                    <p className="py-5 text-center text-sm text-[var(--omni-muted)]">
                      No events on this date.
                    </p>
                  ) : (
                    onDate(items, sel).map((i) => <ItemRow key={i.id} i={i} />)
                  )}
                </div>
              </div>

              <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
                <div className="border-b border-[#E7D6C1] px-5 py-4">
                  <div className="text-[15px] font-bold text-[#1C0D06]">
                    Upcoming
                  </div>
                  <div className="text-xs text-[#6E5340]">
                    Next shoots, proposals, and blocks
                  </div>
                </div>
                <div className="max-h-[500px] overflow-y-auto px-5 pb-4 pt-2">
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
        )}
        </section>

        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[16.5px] font-bold tracking-tight text-[#1C0D06]">
              Upcoming Confirmed Shoots ({bookedUpcoming.length})
            </h2>
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#E7D6C1] px-3.5 py-1.5 text-xs font-bold text-[#1C0D06] transition hover:bg-[#E7D6C1]"
            >
              <span>All Projects</span>
              <ArrowRight size={12} />
            </Link>
          </div>

          <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                    <th className="py-3.5 pl-5 pr-4">Shoot / Client</th>
                    <th className="py-3.5 pr-4">Assigned Crew</th>
                    <th className="py-3.5 pr-4">Shoot Date</th>
                    <th className="py-3.5 pr-4">Venue / Time</th>
                    <th className="py-3.5 pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7D6C1]">
                  {bookedUpcoming.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-10 text-center text-xs font-medium text-[#6E5340]"
                      >
                        No upcoming confirmed shoots scheduled yet.
                      </td>
                    </tr>
                  ) : (
                    bookedUpcoming.slice(0, 8).map((sh, idx) => (
                      <tr
                        key={sh.id}
                        className="group transition hover:bg-[#FAF6F0]"
                      >
                        <td className="py-3.5 pl-5 pr-4">
                          <div className="flex items-center gap-3">
                            <span
                              className={cn(
                                "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold text-white shadow-2xs",
                                idx % 2 === 0 ? "bg-[#6B4A3A]" : "bg-[#6B4A3A]"
                              )}
                            >
                              {idx % 2 === 0 ? "W" : "S"}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-[13.5px] font-bold text-[#1C0D06] group-hover:text-[#1C0D06]">
                                {sh.client ? `${sh.client} — ${sh.title}` : sh.title}
                              </div>
                              <div className="text-[11px] font-medium text-[#6E5340]">
                                {sh.open
                                  ? `${sh.open} crew slot(s) open`
                                  : "All crew assigned"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 pr-4">
                          {sh.team && sh.team.length > 0 ? (
                            <span className="text-xs font-semibold text-[#1C0D06]">
                              {sh.team.join(", ")}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-[#E7D6C1] bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-bold text-[#1C0D06]">
                              Needs Crew
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 pr-4 font-mono text-[12.5px] font-semibold text-[#4A3326]">
                          {sh.date === TODAY ? "Today" : dShort(sh.date)}
                        </td>
                        <td className="py-3.5 pr-4 text-[12.5px] text-[#4A3326]">
                          {sh.venue || "—"}
                          {sh.time ? ` · ${sh.time}` : ""}
                        </td>
                        <td className="py-3.5 pr-5 text-right">
                          {sh.projectId ? (
                            <button
                              type="button"
                              onClick={() => setAssignProjId(sh.projectId!)}
                              className={CLOUDBOARD_BTN_SECONDARY}
                            >
                              Assign team ·
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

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

function PanchangamLine({ date, lang, marked, onToggle }: { date: string; lang: "en" | "ta"; marked: boolean; onToggle: () => void }) {
  const t = tamilDay(date);
  const ta = lang === "ta";
  return (
    <div className="my-1 space-y-1">
      <div className="text-xs font-semibold text-[var(--omni-ink)]">
        {tamilDateLabel(date, lang)}
        {t.kind === "pournami" && ` · 🌕 ${ta ? "பௌர்ணமி" : "Pournami"}`}
        {t.kind === "amavasai" && ` · 🌑 ${ta ? "அமாவாசை" : "Amavasai"}`}
        {t.festival && ` · ${festivalName(t.festival, lang)}`}
      </div>
      <div className="text-[11px] text-[var(--omni-muted)]">
        {pakshaName(t.paksha, lang)} {tithiName(t.tithi, lang)} · {(ta ? NAKSHATRA_TA : NAKSHATRA_EN)[t.nakshatra]}
      </div>
      <button
        type="button"
        aria-pressed={marked}
        onClick={onToggle}
        className={cn(
          "rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition focus-visible:outline focus-visible:outline-2",
          marked ? "border-[#C6E385] bg-[#EEF6DC] text-[#4F6A17]" : "border-[var(--omni-line)] text-[var(--omni-muted)] hover:text-[var(--omni-ink)]"
        )}
      >
        {marked ? (ta ? "★ முகூர்த்த நாள் (நீக்க)" : "★ Muhurtham day (remove)") : ta ? "☆ முகூர்த்த நாளாக குறி" : "☆ Mark as muhurtham day"}
      </button>
    </div>
  );
}

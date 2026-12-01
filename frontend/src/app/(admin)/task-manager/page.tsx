"use client";
// Task manager: booked projects → who does what. Production = the crew slots of each shoot (from Requirements),
// Post-production = editing work. The calendar shows the shoot dates so you can see who is already busy before assigning.
import * as React from "react";
import { CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Film, Package, Pencil, Search, Trash2, Users } from "lucide-react";
import { useStore, isMemberQualifiedForRole, nextEvent } from "@/lib/store";
import { TODAY, addDays, cn, dShort, rupee } from "@/lib/format";
import type { Member } from "@/lib/types";
import { useRouter } from "next/navigation";
import { Button, EmptyState, Modal, toast } from "@/components/ui";
import { CrewSchedulingTab } from "@/components/project/booking-tabs/crew-scheduling-tab";
import { PostProductionTab } from "@/components/project/booking-tabs/post-production-tab";
import {
  CloudboardProjectHeader,
  CloudboardPillTabs,
  CloudboardClientTile,
} from "@/components/layout/project-management-nav";
import { ProductionNav } from "@/components/layout/production-nav";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

type Dept = "crew" | "editor";
interface ProdRow { key: string; projectId: string; client: string; number: string; eventId: string; eventName: string; date: string; slotId: string; roleId: string; roleName: string; memberId?: string }
interface PostRow { key: string; taskId: string; client: string; title: string; shootDate: string; due?: string; start?: string; editorId?: string; status: string }

export default function TaskManagerPage() {
  const s = useStore();
  const router = useRouter();
  const [dept, setDept] = React.useState<Dept>("crew");
  const [sub, setSub] = React.useState("all");
  const [state, setState] = React.useState<"all" | "open" | "done">("all");
  const [q, setQ] = React.useState("");
  const now = new Date(TODAY);
  const [y, setY] = React.useState(now.getFullYear());
  const [m, setM] = React.useState(now.getMonth());
  const [day, setDay] = React.useState<string | null>(null);
  const [cal, setCal] = React.useState(false);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [modalTab, setModalTab] = React.useState<Dept>("crew");
  const [focus, setFocus] = React.useState<string | null>(null);
  const [cm, setCm] = React.useState<{ y: number; m: number } | null>(null);

  const roleName = (id: string) => s.crewRoles.find((r) => r.id === id)?.name ?? "Crew";
  const active = s.projects.filter((p) => p.state === "active" && p.stage === "booked"); // production work starts once a project is Booked
  const withTasks = s.projects.filter((p) => p.state === "active" && (p.stage === "booked" || s.tasks.some((tk) => tk.projectId === p.id)));

  const prod: ProdRow[] = active.flatMap((p) => p.events.filter((e) => !e.cancelled).flatMap((e) => e.slots.map((sl) => ({
    key: `${e.id}_${sl.id}`, projectId: p.id, client: p.clientName, number: p.number, eventId: e.id, eventName: e.name, date: e.date, slotId: sl.id, roleId: sl.roleId, roleName: roleName(sl.roleId), memberId: sl.memberId,
  }))));
  const post: PostRow[] = s.tasks.map((t) => {
    const p = s.projects.find((x) => x.id === t.projectId);
    const ev = p?.events.find((e) => e.id === t.eventId);
    return { key: t.id, taskId: t.id, client: p?.clientName ?? "—", title: t.title, shootDate: ev?.date ?? p?.events[0]?.date ?? "", due: t.due, start: t.start, editorId: t.editorId, status: t.status };
  }).filter((t) => withTasks.some((p) => p.clientName === t.client));

  // who is on which shoot day (a person can't be in two places)
  const busyOn = (memberId: string, date: string, exceptKey?: string) =>
    prod.find((r) => r.memberId === memberId && r.date === date && r.key !== exceptKey);

  const assignProd = (r: ProdRow, memberId: string) => {
    s.patchProject(r.projectId, (proj) => {
      const sl = proj.events.find((e) => e.id === r.eventId)?.slots.find((x) => x.id === r.slotId);
      if (sl) { sl.memberId = memberId || undefined; sl.status = memberId ? "accepted" : "empty"; }
    });
    const mem = s.members.find((x) => x.id === memberId);
    toast(mem ? `${mem.name} assigned · ${r.roleName} · ${dShort(r.date)}` : "Task unassigned");
  };
  const assignPost = (r: PostRow, editorId: string) => {
    if (!editorId) return;
    s.assignTask(r.taskId, editorId, r.start ?? TODAY, r.due ?? addDays(TODAY, 7));
    toast(`${s.members.find((x) => x.id === editorId)?.name} assigned · ${r.title}`);
  };

  const subOptions = dept === "crew"
    ? s.crewRoles.filter((r) => prod.some((x) => x.roleId === r.id)).map((r) => ({ value: r.id, label: r.name }))
    : [];
  const match = (t: string) => !q || t.toLowerCase().includes(q.toLowerCase());
  const prodList = prod.filter((r) => (sub === "all" || r.roleId === sub) && (state === "all" || (state === "open" ? !r.memberId : !!r.memberId)) && (!day || r.date === day) && match(r.client + r.number + r.roleName))
    .sort((a, b) => a.date.localeCompare(b.date));
  const postList = post.filter((r) => (state === "all" || (state === "open" ? !r.editorId : !!r.editorId)) && (!day || r.shootDate === day || r.due === day) && match(r.client + r.title))
    .sort((a, b) => (a.due ?? a.shootDate).localeCompare(b.due ?? b.shootDate));

  // calendar
  const first = new Date(y, m, 1).getDay();
  const dim = new Date(y, m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: dim }, (_, i) => i + 1)];
  const shootsOn = (k: string) => { const seen = new Map<string, string>(); active.forEach((p) => p.events.filter((e) => !e.cancelled && e.date === k).forEach((e) => seen.set(e.id, `${p.clientName} · ${e.name}`))); return [...seen.values()]; };
  const dueOn = (k: string) => post.filter((t) => t.due === k);
  const shift = (d: number) => { const dt = new Date(y, m + d, 1); setY(dt.getFullYear()); setM(dt.getMonth()); };
  const eligible = (r: ProdRow): Member[] => s.members.filter((mm) => mm.isCrew && (r.memberId === mm.id || isMemberQualifiedForRole(mm, r.roleId, r.roleName)));

  // team on a given day: busy (with the shoot) or free
  const crewDay = (k: string) => s.members.filter((mm) => mm.isCrew && mm.status !== "inactive").map((mm) => ({ mm, busy: prod.find((r) => r.memberId === mm.id && r.date === k) }));
  const groupBy = <T extends { client: string }>(rows: T[]) => { const g: { client: string; rows: T[] }[] = []; rows.forEach((r) => { const x = g.find((y) => y.client === r.client); if (x) x.rows.push(r); else g.push({ client: r.client, rows: [r] }); }); return g; };
  const projectOf = (name: string) => active.find((p) => p.clientName === name);
  const dayShoots = day ? active.flatMap((p) => p.events.filter((e) => !e.cancelled && e.date === day).map((e) => ({ p, e }))) : [];

  return (
    <div className="pb-10 text-[#1C0D06]">
      <CloudboardProjectHeader
        title="Task manager"
        subtitle="Assign each booked project's requirements to your team — the calendar shows who is on a shoot, so nobody is double-booked"
        breadcrumbLabel="Task manager"
        breadcrumbCount={dept === "crew" ? prod.length : post.length}
        icon={<ClipboardList size={15} />}
        actions={
          <button
            type="button"
            onClick={() => setCal(true)}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1C0D06] px-4 text-xs font-bold text-white shadow-[0_8px_18px_-4px_rgba(28,13,6,0.4)] transition hover:bg-[#2C180E]"
          >
            <CalendarDays size={14} />
            <span>All Dates{day ? ` · ${dShort(day)}` : ""}</span>
          </button>
        }
      />

      <div className="space-y-5 px-5 pt-5 sm:px-8">
        <ProductionNav />

        <div className="space-y-4 rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
          <CloudboardPillTabs<Dept>
            value={dept}
            onChange={(v) => {
              setDept(v);
              setSub("all");
            }}
            tabs={[
              {
                value: "crew",
                label: "Production",
                icon: <ClipboardList size={15} />,
                count: prod.length,
              },
              {
                value: "editor",
                label: "Post-production",
                icon: <ClipboardList size={15} />,
                count: post.length,
              },
            ]}
          />

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5340]"
              />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search client, project or requirement…"
                className="h-[42px] w-full rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] pl-10 pr-4 text-[13px] font-medium text-[#1C0D06] placeholder:text-[#6E5340] outline-none transition focus:border-[#C48A5A] focus:bg-white"
              />
            </div>

            {dept === "crew" && (
              <div className="w-full sm:w-[230px]">
                <select
                  value={sub}
                  onChange={(e) => setSub(e.target.value)}
                  aria-label="Production type"
                  className="h-[42px] w-full rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3.5 text-[13px] font-semibold text-[#1C0D06] outline-none transition focus:border-[#C48A5A]"
                >
                  <option value="all">All production types</option>
                  {subOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="w-full sm:w-[175px]">
              <select
                value={state}
                onChange={(e) =>
                  setState(e.target.value as "all" | "open" | "done")
                }
                aria-label="Status"
                className="h-[42px] w-full rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] px-3.5 text-[13px] font-semibold text-[#1C0D06] outline-none transition focus:border-[#C48A5A]"
              >
                <option value="all">All tasks</option>
                <option value="open">Not assigned</option>
                <option value="done">Assigned</option>
              </select>
            </div>

            {day && (
              <button
                type="button"
                onClick={() => setDay(null)}
                className="rounded-full border border-[#E7D6C1] bg-[#E7D6C1] px-3.5 py-2 text-xs font-bold text-[#1C0D06]"
              >
                {dShort(day)} ✕
              </button>
            )}
          </div>
        </div>

        <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
          {(() => {
            const rows = (dept === "crew" ? active : withTasks)
              .filter((p) => {
                const evs = p.events.filter((e) => !e.cancelled);
                const slots = evs.flatMap((e) => e.slots);
                if (
                  day &&
                  !evs.some((e) => e.date === day) &&
                  !(
                    dept === "editor" &&
                    s.tasks.some((t) => t.projectId === p.id && t.due === day)
                  )
                )
                  return false;
                if (!match(p.clientName + p.number)) return false;
                if (dept === "crew") {
                  if (!slots.length) return state !== "done";
                  if (sub !== "all" && !slots.some((x) => x.roleId === sub))
                    return false;
                  const scoped =
                    sub === "all" ? slots : slots.filter((x) => x.roleId === sub);
                  return (
                    state === "all" ||
                    (state === "open"
                      ? scoped.some((x) => !x.memberId)
                      : scoped.every((x) => x.memberId))
                  );
                }
                const tk = s.tasks.filter((t) => t.projectId === p.id);
                return (
                  state === "all" ||
                  (state === "open"
                    ? tk.some((t) => !t.editorId)
                    : tk.length > 0 && tk.every((t) => t.editorId))
                );
              })
              .sort((a, b) =>
                (nextEvent(a)?.date ?? "9").localeCompare(
                  nextEvent(b)?.date ?? "9"
                )
              );

            if (rows.length === 0)
              return (
                <EmptyState
                  icon={<ClipboardList size={22} />}
                  title="No tasks"
                  text="Booked projects appear here."
                />
              );

            return (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[840px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                      <th className="px-5 py-3.5">Client</th>
                      <th className="px-4 py-3.5">Shoot date</th>
                      {dept === "crew" ? (
                        <>
                          <th className="px-4 py-3.5">Requirements</th>
                          <th className="px-5 py-3.5">Allocate Team</th>
                        </>
                      ) : (
                        <>
                          <th className="px-4 py-3.5">Editing tasks</th>
                          <th className="px-4 py-3.5">Editors</th>
                          <th className="px-5 py-3.5">Due</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7D6C1]">
                    {rows.map((p, idx) => {
                      const ne = nextEvent(p);
                      const first = p.events[0];
                      const evs = p.events.filter((e) => !e.cancelled);
                      const slots = evs.flatMap((e) => e.slots);
                      const done = slots.filter((x) => x.memberId);
                      const roleNames = Array.from(
                        new Set(slots.map((x) => roleName(x.roleId)))
                      );
                      const names = Array.from(
                        new Set(
                          done
                            .map(
                              (x) =>
                                s.members.find((mm) => mm.id === x.memberId)
                                  ?.name
                            )
                            .filter(Boolean)
                        )
                      );
                      const tk = s.tasks.filter((t) => t.projectId === p.id);
                      const eds = Array.from(
                        new Set(
                          tk
                            .map(
                              (t) =>
                                s.members.find((mm) => mm.id === t.editorId)
                                  ?.name
                            )
                            .filter(Boolean)
                        )
                      );
                      const go = (_step: string) => (e: React.MouseEvent) => {
                        e.stopPropagation();
                        setModalTab(dept);
                        setOpenId(p.id);
                        setFocus(null);
                        setCm(null);
                      };
                      return (
                        <tr
                          key={p.id}
                          className="group cursor-pointer transition-colors hover:bg-[#FAF6F0]"
                          onClick={() => {
                            setModalTab(dept);
                            setOpenId(p.id);
                            setFocus(null);
                            setCm(null);
                          }}
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <CloudboardClientTile
                                name={p.clientName || p.title || "C"}
                                index={idx}
                              />
                              <div>
                                <div className="font-bold text-[#1C0D06] transition group-hover:text-[#1C0D06]">
                                  {p.clientName}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#6E5340]">
                                  <span className="font-mono text-[11px] font-semibold">
                                    {p.number}
                                  </span>
                                  {p.clientPhone && (
                                    <span>· {p.clientPhone}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5" onClick={go("shoot_date")}>
                            {p.events.length > 0 ? (
                              <div>
                                <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-[#1C0D06]">
                                  <CalendarDays
                                    size={14}
                                    className="shrink-0 text-[#C48A5A]"
                                  />
                                  <span>
                                    {ne
                                      ? dShort(ne.date)
                                      : first
                                      ? dShort(first.date)
                                      : "—"}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-xs text-[#6E5340]">
                                  {ne
                                    ? `${ne.name}${
                                        p.events.length > 1
                                          ? ` (+${p.events.length - 1} shoot${
                                              p.events.length > 2 ? "s" : ""
                                            })`
                                          : ""
                                      }`
                                    : `${p.events.length} Shoot${
                                        p.events.length > 1 ? "s" : ""
                                      } completed`}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs italic text-[#6E5340]">
                                No shoot set
                              </span>
                            )}
                          </td>
                          {dept === "crew" ? (
                            <>
                              <td
                                className="px-4 py-3.5"
                                onClick={go("requirements")}
                              >
                                <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FAF6F0] px-2.5 py-1 text-xs font-bold text-[#1C0D06] transition hover:bg-[#E7D6C1]">
                                  <Film
                                    size={13}
                                    className="shrink-0 text-[#C48A5A]"
                                  />
                                  <span>
                                    {slots.length > 0
                                      ? `${slots.length} Crew Roles`
                                      : "Add requirements"}
                                  </span>
                                </div>
                                <div className="mt-1 max-w-[210px] truncate text-xs text-[#6E5340]">
                                  {roleNames.join(", ") || "Tap to add"}
                                </div>
                              </td>
                              <td
                                className="px-5 py-3.5"
                                onClick={go("allocate_team")}
                              >
                                {slots.length > 0 &&
                                done.length === slots.length ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] px-2.5 py-1 text-xs font-bold text-[#6B4A3A]">
                                    <CheckCircle2 size={12} />
                                    <span>
                                      {done.length}/{slots.length} Allocated
                                    </span>
                                  </span>
                                ) : done.length > 0 ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">
                                    <Users size={12} />
                                    <span>
                                      {done.length}/{slots.length} Assigned
                                    </span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E7D6C1] px-2.5 py-1 text-xs font-bold text-[#1C0D06]">
                                    <Users size={12} />
                                    <span>Team needed</span>
                                  </span>
                                )}
                                <div className="mt-1 max-w-[220px] truncate text-[11px] text-[#6E5340]">
                                  {names.length
                                    ? names.join(", ")
                                    : "Tap to assign crew"}
                                </div>
                              </td>
                            </>
                          ) : (
                            <>
                              <td
                                className="px-4 py-3.5"
                                onClick={go("deliverables")}
                              >
                                <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FAF6F0] px-2.5 py-1 text-xs font-bold text-[#1C0D06]">
                                  <Package
                                    size={13}
                                    className="shrink-0 text-[#C48A5A]"
                                  />
                                  <span>
                                    {tk.length} Task{tk.length === 1 ? "" : "s"}
                                  </span>
                                </div>
                                <div className="mt-1 text-xs text-[#6E5340]">
                                  {p.deliverables?.length ?? 0} deliverables
                                </div>
                              </td>
                              <td
                                className="px-4 py-3.5"
                                onClick={go("editors")}
                              >
                                {tk.length > 0 &&
                                tk.every((t) => t.editorId) ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] px-2.5 py-1 text-xs font-bold text-[#6B4A3A]">
                                    <CheckCircle2 size={12} />
                                    <span>Assigned</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">
                                    <Users size={12} />
                                    <span>Editor needed</span>
                                  </span>
                                )}
                                <div className="mt-1 max-w-[200px] truncate text-[11px] text-[#6E5340]">
                                  {eds.length
                                    ? eds.join(", ")
                                    : "Tap to assign editor"}
                                </div>
                              </td>
                              <td className="px-5 py-3.5 font-mono text-xs font-semibold text-[#4A3326]">
                                {p.expectedDelivery
                                  ? dShort(p.expectedDelivery)
                                  : "—"}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </div>
      </div>

      {(() => {
        const op = s.projects.find((x) => x.id === openId);
        if (!op) return null;
        const evs = op.events.filter((e) => !e.cancelled);
        const firstDate = evs[0]?.date ?? TODAY;
        const cd = cm ?? { y: new Date(firstDate).getFullYear(), m: new Date(firstDate).getMonth() };
        const cdim = new Date(cd.y, cd.m + 1, 0).getDate(); const cfirst = new Date(cd.y, cd.m, 1).getDay();
        const ccells: (number | null)[] = [...Array(cfirst).fill(null), ...Array.from({ length: cdim }, (_, i) => i + 1)];
        const fm = s.members.find((x) => x.id === focus);
        const mine = fm
          ? s.projects.flatMap((pp) =>
              pp.events
                .filter((e) => !e.cancelled)
                .flatMap((e) =>
                  e.slots
                    .filter((x) => x.memberId === fm.id)
                    .map(() => ({ date: e.date, client: pp.clientName, eventName: e.name }))
                )
            )
          : [];
        const thisEventsByDate = new Map<string, string[]>();
        evs.forEach((e) => {
          const prev = thisEventsByDate.get(e.date) ?? [];
          prev.push(e.name);
          thisEventsByDate.set(e.date, prev);
        });
        const allShootsByDate = (k: string) =>
          s.projects
            .filter((pp) => pp.state === "active" && pp.stage !== "cancelled")
            .flatMap((pp) =>
              pp.events
                .filter((ev) => !ev.cancelled && ev.date === k)
                .map((ev) => ({ client: pp.clientName, eventName: ev.name }))
            );

        return (
          <Modal
            open
            onClose={() => setOpenId(null)}
            title={`Assign team · ${op.clientName}`}
            width={1140}
            footer={
              <>
                <Button
                  variant="secondary"
                  onClick={() =>
                    router.push(
                      `/projects/${op.id}?tab=${modalTab === "crew" ? "crew_scheduling" : "post_production"}`
                    )
                  }
                >
                  Open in Project
                </Button>
                <Button variant="secondary" onClick={() => router.push("/login")}>
                  Team Login Portal
                </Button>
                <Button onClick={() => setOpenId(null)}>Done</Button>
              </>
            }
          >
            {/* Switcher between Production (Crew Scheduling) & Post-Production */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-page/60 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalTab("crew")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
                    modalTab === "crew"
                      ? "bg-brand text-white shadow-xs"
                      : "bg-card text-ink hover:bg-brand-soft"
                  )}
                >
                  <Film size={13} />
                  Production (Crew Scheduling)
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab("editor")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
                    modalTab === "editor"
                      ? "bg-brand text-white shadow-xs"
                      : "bg-card text-ink hover:bg-brand-soft"
                  )}
                >
                  <Package size={13} />
                  Post-Production
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400 bg-[#FAF6F0] px-2.5 py-0.5 font-semibold text-emerald-800">
                  <span className="h-2 w-2 rounded-full bg-[#6B4A3A]" /> Free (Green)
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400 bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-800">
                  <span className="h-2 w-2 rounded-full bg-rose-600" /> On Shoot (Red)
                </span>
              </div>
            </div>

            {modalTab === "editor" ? (
              <PostProductionTab project={op} />
            ) : (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
                <div>
                  <CrewSchedulingTab project={op} />
                </div>
                <div className="space-y-3">
                <div className="rounded-xl border border-line bg-card p-3">
                  <div className="mb-2 flex items-center gap-2">
                    <button onClick={() => setCm({ y: new Date(cd.y, cd.m - 1, 1).getFullYear(), m: new Date(cd.y, cd.m - 1, 1).getMonth() })} aria-label="Previous month" className="rounded-full p-2 hover:bg-field"><ChevronLeft size={16} /></button>
                    <div className="flex-1 text-center text-sm font-semibold">{MONTHS[cd.m]} {cd.y}</div>
                    <button onClick={() => setCm({ y: new Date(cd.y, cd.m + 1, 1).getFullYear(), m: new Date(cd.y, cd.m + 1, 1).getMonth() })} aria-label="Next month" className="rounded-full p-2 hover:bg-field"><ChevronRight size={16} /></button>
                  </div>
                  {fm && (
                    <div className="mb-2 flex items-center justify-between rounded-lg border border-line bg-page px-2.5 py-1.5 text-xs">
                      <span>Viewing: <b>{fm.name}</b> ({fm.external ? "Freelancer" : "In-house"})</span>
                      <button type="button" onClick={() => setFocus(null)} className="text-[11px] font-semibold text-brand hover:underline">Show all</button>
                    </div>
                  )}
                  <div className="grid grid-cols-7 gap-1">
                    {DAYS.map((d) => <div key={d} className="py-1 text-center text-[11px] font-semibold uppercase text-muted">{d}</div>)}
                    {ccells.map((d, i) => {
                      if (!d) return <div key={`e${i}`} />;
                      const k = keyOf(cd.y, cd.m, d);
                      const thisEvNames = thisEventsByDate.get(k);
                      const isThis = Boolean(thisEvNames && thisEvNames.length > 0);
                      const busyDay = mine.find((x) => x.date === k);
                      const dayShootsAll = allShootsByDate(k);
                      const hasShoot = fm ? Boolean(busyDay) : dayShootsAll.length > 0;

                      return (
                        <div
                          key={k}
                          title={
                            busyDay
                              ? `${fm?.name}: ${busyDay.client} · ${busyDay.eventName}`
                              : isThis
                              ? `${op.clientName}: ${thisEvNames?.join(", ")}`
                              : dayShootsAll.map((s) => `${s.client} · ${s.eventName}`).join(", ")
                          }
                          className={cn(
                            "flex min-h-[54px] flex-col rounded-lg border p-1 text-[10px] transition-colors",
                            fm
                              ? busyDay
                                ? "border-rose-400 bg-rose-50 font-semibold text-rose-800"
                                : isThis
                                ? "border-emerald-400 bg-[#FAF6F0] font-semibold text-emerald-800"
                                : "border-[#E7D6C1]/70 bg-[#FAF6F0]/40 text-[#6B4A3A]"
                              : isThis
                              ? "border-rose-400 bg-rose-50 font-semibold text-rose-800"
                              : dayShootsAll.length > 0
                              ? "border-rose-300 bg-rose-50/70 text-rose-700"
                              : "border-[#E7D6C1]/70 bg-[#FAF6F0]/40 text-[#6B4A3A]"
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold">{d}</span>
                            <span className={cn("h-1.5 w-1.5 rounded-full", hasShoot ? "bg-rose-600" : "bg-[#C48A5A]")} />
                          </div>
                          {fm ? (
                            busyDay ? (
                              <span className="mt-0.5 truncate rounded bg-rose-600 px-1 py-0.2 text-[8.5px] font-semibold text-white">
                                {busyDay.eventName}
                              </span>
                            ) : isThis ? (
                              <span className="mt-0.5 truncate rounded bg-[#6B4A3A] px-1 py-0.2 text-[8.5px] font-semibold text-white">
                                Free · {thisEvNames?.[0]}
                              </span>
                            ) : (
                              <span className="mt-0.5 text-[8.5px] font-medium text-[#6B4A3A]">Free</span>
                            )
                          ) : isThis ? (
                            <span className="mt-0.5 truncate rounded bg-rose-600 px-1 py-0.2 text-[8.5px] font-semibold text-white">
                              {thisEvNames?.[0]}
                            </span>
                          ) : dayShootsAll.length > 0 ? (
                            <span className="mt-0.5 truncate rounded bg-rose-200 px-1 py-0.2 text-[8.5px] font-semibold text-rose-900">
                              {dayShootsAll[0].eventName}
                            </span>
                          ) : (
                            <span className="mt-0.5 text-[8.5px] font-medium text-[#6B4A3A]">Free</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-[11px] text-muted">
                    <span className="font-semibold text-rose-700">Red</span> = Shoot scheduled (shows shoot event name) · <span className="font-semibold text-[#6B4A3A]">Green</span> = Free date.
                  </p>
                </div>
              </div>
              </div>
            )}
          </Modal>
        );
      })()}

      <Modal open={cal} onClose={() => setCal(false)} title="All Dates · shoots & team" width={960}
        footer={<><Button variant="secondary" onClick={() => { setDay(null); setCal(false); }}>Show all dates</Button>{day && <Button variant="secondary" onClick={() => setCal(false)}>Show tasks of {dShort(day)}</Button>}<Button onClick={() => setCal(false)}>Close</Button></>}>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div>
            <div className="mb-3 flex items-center gap-2">
              <button onClick={() => shift(-1)} aria-label="Previous month" className="rounded-full p-2 hover:bg-field"><ChevronLeft size={18} /></button>
              <div className="flex-1 text-center text-[15px] font-semibold">{MONTHS[m]} {y}</div>
              <button onClick={() => shift(1)} aria-label="Next month" className="rounded-full p-2 hover:bg-field"><ChevronRight size={18} /></button>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {DAYS.map((d) => <div key={d} className="py-1 text-center text-[11px] font-semibold uppercase text-muted">{d}</div>)}
              {cells.map((d, i) => {
                if (!d) return <div key={`e${i}`} />;
                const k = keyOf(y, m, d); const sh = shootsOn(k); const du = dueOn(k);
                return (
                  <button key={k} onClick={() => setDay(day === k ? null : k)} aria-pressed={day === k}
                    className={cn("flex min-h-[70px] flex-col items-start gap-0.5 rounded-lg border p-1 text-left transition-colors",
                      day === k ? "border-brand bg-brand/10 ring-2 ring-brand/30" : sh.length ? "border-rose-300 bg-rose-50/70 hover:border-rose-500" : "border-[#E7D6C1]/80 bg-[#FAF6F0]/30 hover:bg-[#FAF6F0]", k === TODAY && "ring-1 ring-brand/50")}>
                    <span className="text-[12px] font-semibold">{d}</span>
                    {sh.slice(0, 2).map((label, idx) => (
                      <span key={idx} className="w-full truncate rounded bg-rose-600 px-1 py-0.2 text-[9px] font-semibold text-white" title={label}>
                        {label}
                      </span>
                    ))}
                    {sh.length > 2 && <span className="text-[9px] font-semibold text-rose-700">+{sh.length - 2} more</span>}
                    {du.length > 0 && <span className="rounded bg-teal-soft px-1 text-[9.5px] font-semibold text-[#6B4A3A]">{du.length} due</span>}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11.5px] text-muted"><b className="text-rose-700">Red</b> = Shoot event on that date · <b className="text-[#6B4A3A]">Green</b> = Free date. Tap any day to inspect In-house & Freelancer availability.</p>
          </div>
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><CalendarDays size={15} />{day ? dShort(day) : "Pick a day"}</div>
            {!day && <p className="text-xs text-muted">Tap a date to see the shoot event names, who is on a shoot (Red), and who is free (Green).</p>}
            {day && dayShoots.length === 0 && <p className="mb-2 text-xs text-muted">No shoots on this day — all In-house & Freelancer crew are Free (Green).</p>}
            {dayShoots.map(({ p, e }) => (
              <div key={e.id} className="mb-2.5 rounded-xl border border-rose-300 bg-rose-50/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-rose-950">{p.clientName} · {e.name}</div>
                  <Button size="sm" variant="secondary" onClick={() => { setCal(false); setOpenId(p.id); }}>Assign team</Button>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {e.slots.map((sl) => {
                    const mem = s.members.find((x) => x.id === sl.memberId);
                    return (
                      <span key={sl.id} className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", mem ? "border-rose-400 bg-rose-100 text-rose-900" : "border-line bg-card text-muted")}>
                        {roleName(sl.roleId)}: {mem ? `${mem.name} (${mem.external ? "Freelancer" : "In-house"})` : "not assigned"}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
            {day && (
              <div className="rounded-xl border border-line bg-card p-3">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">In-house & Freelancer Team on {dShort(day)}</div>
                <div className="space-y-1.5 max-h-[320px] overflow-y-auto pr-1">
                  {crewDay(day).map(({ mm, busy }) => (
                    <div
                      key={mm.id}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs",
                        busy
                          ? "border-rose-300 bg-rose-50 text-rose-950"
                          : "border-[#C48A5A] bg-[#FAF6F0] text-emerald-950"
                      )}
                    >
                      <div className="min-w-0">
                        <span className="font-semibold">{mm.name}</span>{" "}
                        <span className={cn("rounded px-1.5 py-0.2 text-[10px] font-bold", busy ? "bg-rose-200 text-rose-900" : "bg-emerald-200 text-emerald-900")}>
                          {mm.external ? "Freelancer" : "In-house"}
                        </span>
                        <span className="ml-1 text-[11px] opacity-75">· {mm.roleLabel}</span>
                      </div>
                      {busy ? (
                        <span className="shrink-0 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          Shoot · {busy.client} ({busy.eventName})
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-[#6B4A3A] px-2 py-0.5 text-[10px] font-bold text-white">
                          Free
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}

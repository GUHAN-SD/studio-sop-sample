"use client";
import * as React from "react";
import Link from "next/link";
import { BarChart3, FileText } from "lucide-react";
import { useStore } from "@/lib/store";
import { TODAY, cn, rupee } from "@/lib/format";
import { canSeeCosts } from "@/lib/session";
import {
  CloudboardLeadsHeader,
  CloudboardFolderCard,
  CloudboardClientTile,
} from "@/components/layout/leads-sales-nav";
import type { Lead, Project } from "@/lib/types";

type Key =
  | "new"
  | "awareness"
  | "quotation"
  | "waiting"
  | "booked"
  | "rejected";
const STAGES: { id: Key; label: string }[] = [
  { id: "new", label: "New lead" },
  { id: "awareness", label: "Awareness" },
  { id: "quotation", label: "Quotation shared" },
  { id: "waiting", label: "Waiting" },
  { id: "booked", label: "Booked" },
  { id: "rejected", label: "Rejected" },
];
const stageOf = (l: Lead, projects: Project[]): Key => {
  if (projects.some((p) => p.leadId === l.id && p.stage !== "cancelled"))
    return "booked";
  const f = l.funnel?.status;
  if (f === "booked" || f === "complete") return "booked";
  if (f === "not_interested" || l.status === "lost") return "rejected";
  if (f === "waiting") return "waiting";
  if (
    f === "asked_quote" ||
    l.funnel?.stage === "interested" ||
    l.status === "proposal"
  )
    return "quotation";
  if (
    l.funnel?.stage === "awareness" ||
    f === "contacted" ||
    l.status === "contacted"
  )
    return "awareness";
  return "new";
};
const ORDER: Key[] = ["new", "awareness", "quotation", "waiting", "booked"];
const reached = (k: Key, target: Key) =>
  k === "rejected" ? target === "new" : ORDER.indexOf(k) >= ORDER.indexOf(target);
const pct = (a: number, b: number) =>
  b ? `${Math.round((a / b) * 100)}%` : "—";

const PASTEL_STAGE_CARDS = [
  "pastel-card-honey",
  "pastel-card-sky",
  "pastel-card-lavender",
  "pastel-card-peach",
  "pastel-card-orchid",
  "pastel-card-rose",
];

export default function SalesReports() {
  const s = useStore();
  const showCost = canSeeCosts(s.session.role);
  const [meta, setMeta] = React.useState<Record<string, { spend?: number }>>(
    {}
  );
  React.useEffect(() => {
    try {
      setMeta(JSON.parse(localStorage.getItem("ccm_campaign_meta") || "{}"));
    } catch { }
  }, []);

  const rows = s.leads.map((l) => ({ l, k: stageOf(l, s.projects) }));
  const total = rows.length;
  const group = (by: (l: Lead) => string) => {
    const m = new Map<string, typeof rows>();
    rows.forEach((r) => {
      const g = by(r.l) || "—";
      m.set(g, [...(m.get(g) ?? []), r]);
    });
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  };
  const bySource = group((l) => l.source);
  const byCampaign = group((l) => l.campaign || "No campaign");
  const reasons = group((l) =>
    l.status === "lost" ? l.lostReason || "Other" : ""
  ).filter(([g]) => g !== "—");
  const staff = s.members.filter(
    (m) => m.type === "staff" || m.type === "admin" || m.type === "owner"
  );
  const calls = (id: string) =>
    s.leads
      .filter((l) => l.telecallerId === id)
      .flatMap((l) => l.callLog ?? []).length;

  const countAt = (id: Key) =>
    id === "rejected"
      ? rows.filter((r) => r.k === "rejected").length
      : rows.filter((r) => reached(r.k, id)).length;

  const stageCells = (rs: typeof rows) =>
    STAGES.map((st) => (
      <td
        key={st.id}
        className="px-4 py-3.5 font-mono text-xs font-semibold text-[#4A3326] tabular"
      >
        {st.id === "rejected"
          ? rs.filter((r) => r.k === "rejected").length
          : rs.filter((r) => reached(r.k, st.id)).length}
      </td>
    ));

  const head = (first: string) => (
    <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
      <th className="px-5 py-3.5">{first}</th>
      <th className="px-4 py-3.5">Leads</th>
      {STAGES.map((st) => (
        <th key={st.id} className="px-4 py-3.5">
          {st.label}
        </th>
      ))}
      <th className="px-5 py-3.5 text-right">Conversion</th>
    </tr>
  );

  return (
    <div className="omni-surface min-h-screen pb-10 text-[var(--omni-ink)]">
      <CloudboardLeadsHeader
        title="Report"
        subtitle={`${total} leads · as of ${TODAY}`}
        breadcrumbLabel="Report"
        backHref="/lead-list"
        icon={<BarChart3 size={18} />}
      />

      <div className="space-y-5 px-5 pt-5 sm:px-8">
        <div className="omni-well inline-flex flex-wrap items-center gap-1 rounded-full p-1.5">
          <Link
            href="/sales-reports"
            className="omni-btn-dark flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold transition-all"
          >
            <BarChart3 size={14} />
            <span>Lead Reports</span>
          </Link>
          <Link
            href="/proposals"
            className="flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold text-[var(--omni-muted)] transition-all hover:bg-white/70 hover:text-[var(--omni-ink)]"
          >
            <FileText size={14} />
            <span>Quotations</span>
            <span className="rounded-full bg-white/80 px-2 py-0.5 font-mono text-[10.5px] font-bold text-[var(--omni-ink)] tabular">
              {s.proposals.length}
            </span>
          </Link>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <CloudboardFolderCard
            featured
            title="New Leads"
            metric={countAt("new")}
            sub="100% of total enquiries"
            avatars={rows.map((r) => r.l.name)}
            href="/lead-list"
          />
          <CloudboardFolderCard
            title="Awareness Reached"
            metric={countAt("awareness")}
            sub={`${pct(countAt("awareness"), total)} of total enquiries`}
            avatars={rows
              .filter((r) => reached(r.k, "awareness"))
              .map((r) => r.l.name)}
            href="/lead-list"
          />
          <CloudboardFolderCard
            title="Quotation Shared"
            metric={countAt("quotation")}
            sub={`${countAt("waiting")} currently waiting`}
            avatars={rows
              .filter((r) => reached(r.k, "quotation"))
              .map((r) => r.l.name)}
            href="/proposals"
          />
          <CloudboardFolderCard
            title="Booked Conversions"
            metric={countAt("booked")}
            sub={`${pct(countAt("booked"), total)} overall win rate`}
            avatars={rows
              .filter((r) => r.k === "booked")
              .map((r) => r.l.name)}
            href="/projects"
          />
        </div>

        <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white p-6 shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-bold tracking-tight text-[#1C0D06]">
                Conversion funnel
              </h2>
              <p className="mt-0.5 text-xs font-medium text-[#6E5340]">
                Count at each stage (a lead counts in every stage it passed) and
                % of all leads
              </p>
            </div>
            <span className="pastel-pill-lavender rounded-full px-3 py-1 font-mono text-xs font-extrabold">
              {pct(countAt("booked"), total)} conversion
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
            {STAGES.map((st, idx) => {
              const n = countAt(st.id);
              const barPct = Math.max(
                n > 0 ? 10 : 0,
                Math.round((n / Math.max(1, total)) * 100)
              );
              return (
                <div
                  key={st.id}
                  className={cn(
                    "rounded-2xl p-4 transition hover:-translate-y-0.5",
                    PASTEL_STAGE_CARDS[idx % PASTEL_STAGE_CARDS.length]
                  )}
                >
                  <div className="text-xs font-bold opacity-80">
                    {st.label}
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-extrabold tabular">
                    {n}
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-bold opacity-75 tabular">
                    {pct(n, total)}
                  </div>
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-black/10">
                    <div
                      className="h-full rounded-full bg-[#1C0D06]/65"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {[
          ["Per source", bySource, "Source"],
          ["Per campaign", byCampaign, "Campaign"],
        ].map(([title, data, first]) => (
          <div
            key={title as string}
            className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]"
          >
            <div className="border-b border-[#E7D6C1] px-6 py-4">
              <h3 className="text-[15.5px] font-bold tracking-tight text-[#1C0D06]">
                Funnel {String(title).toLowerCase()}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead>{head(first as string)}</thead>
                <tbody className="divide-y divide-[#E7D6C1]">
                  {(data as typeof bySource).map(([g, rs]) => (
                    <tr
                      key={g}
                      className="transition-colors hover:bg-[#FAF6F0]"
                    >
                      <td className="px-5 py-3.5 font-bold text-[#1C0D06]">
                        {g}
                      </td>
                      <td className="px-4 py-3.5 font-mono font-bold text-[#1C0D06] tabular">
                        {rs.length}
                      </td>
                      {stageCells(rs)}
                      <td className="px-5 py-3.5 text-right">
                        <span className="rounded-full bg-[#E7D6C1] px-2.5 py-0.5 font-mono text-xs font-extrabold text-[#1C0D06] tabular">
                          {pct(
                            rs.filter((r) => r.k === "booked").length,
                            rs.length
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}

        {showCost && (
          <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
            <div className="border-b border-[#E7D6C1] px-6 py-4">
              <h3 className="text-[15.5px] font-bold tracking-tight text-[#1C0D06]">
                Cost per lead &amp; per booking
              </h3>
              <p className="mt-0.5 text-xs font-medium text-[#6E5340]">
                Uses campaign spend entered in Add Campaign
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                    <th className="px-5 py-3.5">Campaign</th>
                    <th className="px-4 py-3.5">Spend</th>
                    <th className="px-4 py-3.5">Leads</th>
                    <th className="px-4 py-3.5">Bookings</th>
                    <th className="px-4 py-3.5">Cost / lead</th>
                    <th className="px-5 py-3.5 text-right">Cost / booking</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7D6C1]">
                  {byCampaign.map(([g, rs]) => {
                    const spend = meta[g]?.spend ?? 0;
                    const b = rs.filter((r) => r.k === "booked").length;
                    return (
                      <tr
                        key={g}
                        className="transition-colors hover:bg-[#FAF6F0]"
                      >
                        <td className="px-5 py-3.5 font-bold text-[#1C0D06]">
                          {g}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs font-semibold text-[#4A3326] tabular">
                          {spend ? rupee(spend) : "—"}
                        </td>
                        <td className="px-4 py-3.5 font-mono font-bold text-[#1C0D06] tabular">
                          {rs.length}
                        </td>
                        <td className="px-4 py-3.5 font-mono font-bold text-[#6B4A3A] tabular">
                          {b}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs font-semibold text-[#4A3326] tabular">
                          {spend && rs.length
                            ? rupee(Math.round(spend / rs.length))
                            : "—"}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs font-bold text-[#1C0D06] tabular">
                          {spend && b ? rupee(Math.round(spend / b)) : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)] lg:col-span-7">
            <div className="border-b border-[#E7D6C1] px-6 py-4">
              <h3 className="text-[15.5px] font-bold tracking-tight text-[#1C0D06]">
                Telecaller performance
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                    <th className="px-5 py-3.5">Name</th>
                    <th className="px-4 py-3.5">Leads assigned</th>
                    <th className="px-4 py-3.5">Calls made</th>
                    <th className="px-4 py-3.5">Follow-ups on time</th>
                    <th className="px-5 py-3.5 text-right">Conversions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7D6C1]">
                  {staff.map((m, idx) => {
                    const mine = s.leads.filter((l) => l.telecallerId === m.id);
                    const open = mine.filter((l) => l.followUpAt);
                    const onTime = open.filter(
                      (l) => (l.followUpAt as string) >= TODAY
                    ).length;
                    return (
                      <tr
                        key={m.id}
                        className="transition-colors hover:bg-[#FAF6F0]"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <CloudboardClientTile name={m.name} index={idx} />
                            <span className="font-bold text-[#1C0D06]">
                              {m.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono font-bold text-[#1C0D06] tabular">
                          {mine.length}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[#4A3326] tabular">
                          {calls(m.id)}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[#4A3326] tabular">
                          {open.length ? `${onTime}/${open.length}` : "—"}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <span className="rounded-full bg-[#E7D6C1] px-2.5 py-0.5 font-mono text-xs font-extrabold text-[#1C0D06] tabular">
                            {
                              mine.filter(
                                (l) => stageOf(l, s.projects) === "booked"
                              ).length
                            }
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-[24px] border border-[#E7D6C1] bg-white p-6 shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)] lg:col-span-5">
            <h3 className="text-[15.5px] font-bold tracking-tight text-[#1C0D06]">
              Rejection reasons
            </h3>
            <div className="mt-4 space-y-3">
              {reasons.length === 0 && (
                <p className="text-sm text-[#6E5340]">No rejected leads yet.</p>
              )}
              {reasons.map(([g, rs]) => {
                const maxTotal = Math.max(
                  1,
                  reasons.reduce((a, r) => a + r[1].length, 0)
                );
                return (
                  <div key={g} className="space-y-1.5 text-sm">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#6B4A3A]">{g}</span>
                      <span className="font-mono font-extrabold text-[#1C0D06] tabular">
                        {rs.length}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#FAF6F0]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#C48A5A] to-[#1C0D06]"
                        style={{
                          width: `${Math.max(
                            8,
                            Math.round((rs.length / maxTotal) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

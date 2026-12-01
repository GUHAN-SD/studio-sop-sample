"use client";
import * as React from "react";
import { CheckCircle2, Clock, Receipt, Wallet } from "lucide-react";
import { useStore } from "@/lib/store";
import { TODAY, cn, dShort, rupee } from "@/lib/format";
import { Badge } from "@/components/ui";
import { useCrewMember } from "@/lib/session";
import { CrewKpiCard } from "@/components/crew/crew-kpi-card";
import {
  CloudboardPillTabs,
} from "@/components/layout/production-nav";

type PayoutFilter = "all" | "payable" | "pending" | "settled";

export default function CrewPayouts() {
  const s = useStore();
  const me = useCrewMember();
  const [filter, setFilter] = React.useState<PayoutFilter>("all");

  const rows = s.projects
    .filter((p) => p.stage !== "cancelled")
    .flatMap((p) =>
      p.events.flatMap((e) =>
        e.slots
          .filter((x) => x.memberId === me.id)
          .map((x) => ({
            p,
            e,
            x,
            approved:
              s.handovers.some(
                (h) =>
                  h.projectId === p.id &&
                  h.eventId === e.id &&
                  h.memberId === me.id &&
                  h.status === "approved"
              ) || p.stage === "closed",
          }))
      )
    )
    .sort((a, b) => b.e.date.localeCompare(a.e.date));

  const payable = rows
    .filter((r) => r.approved && !r.x.paid)
    .reduce((a, r) => a + r.x.payout - r.x.advance, 0);
  const upcoming = rows
    .filter((r) => !r.approved && !r.x.paid)
    .reduce((a, r) => a + r.x.payout - r.x.advance, 0);
  const settled = rows
    .filter((r) => r.x.paid)
    .reduce((a, r) => a + r.x.payout, 0);
  const reimb = s.expenses
    .filter((x) => x.memberId === me.id && x.status === "approved")
    .reduce((a, x) => a + x.amount, 0);

  const shown = rows.filter((r) => {
    if (filter === "payable") return r.approved && !r.x.paid;
    if (filter === "pending") return !r.approved && !r.x.paid;
    if (filter === "settled") return !!r.x.paid;
    return true;
  });

  return (
    <div className="space-y-6 text-[#1C0D06]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-extrabold tracking-tight text-[#1C0D06]">
            My payouts
          </h1>
          <p className="mt-0.5 text-xs font-medium text-[#6E5340] sm:text-[13px]">
            Shoot fees unlock automatically once your RAW handover is approved
            by the studio
          </p>
        </div>

        <CloudboardPillTabs<PayoutFilter>
          value={filter}
          onChange={setFilter}
          tabs={[
            { value: "all", label: "All Shoots", count: rows.length },
            {
              value: "payable",
              label: "Payable Now",
              count: rows.filter((r) => r.approved && !r.x.paid).length,
            },
            {
              value: "pending",
              label: "After Handover",
              count: rows.filter((r) => !r.approved && !r.x.paid).length,
            },
            {
              value: "settled",
              label: "Settled",
              count: rows.filter((r) => r.x.paid).length,
            },
          ]}
        />
      </div>

      {/* 4 Modern Pastel Crew Payout KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CrewKpiCard
          pastel="honey"
          active={filter === "payable"}
          icon={<Wallet size={17} />}
          title="Payable now"
          metric={rupee(payable)}
          sub="Handover approved · ready for payout"
          onClick={() => setFilter(filter === "payable" ? "all" : "payable")}
        />

        <CrewKpiCard
          pastel="peach"
          active={filter === "pending"}
          icon={<Clock size={17} />}
          title="After handover"
          metric={rupee(upcoming)}
          sub="Unlocks after RAW data verification"
          onClick={() => setFilter(filter === "pending" ? "all" : "pending")}
        />

        <CrewKpiCard
          pastel="sky"
          active={filter === "settled"}
          icon={<CheckCircle2 size={17} />}
          title="Settled"
          metric={rupee(settled)}
          sub="Paid & settled shoot fees"
          onClick={() => setFilter(filter === "settled" ? "all" : "settled")}
        />

        <CrewKpiCard
          pastel="lavender"
          icon={<Receipt size={17} />}
          title="Expense refund"
          metric={rupee(reimb)}
          sub="Approved expenses, awaiting settlement"
          href="/crew/expenses"
        />
      </div>

      {/* Crisp Cloudboard 5-Column Payouts Table */}
      <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
        <div className="flex items-center gap-3 border-b border-[#E7D6C1] px-5 py-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E7D6C1] text-[#C48A5A]">
            <Wallet size={17} />
          </span>
          <div>
            <h2 className="text-[15px] font-bold text-[#1C0D06]">
              Shoot Payout Ledger ({shown.length})
            </h2>
            <p className="text-xs text-[#6E5340]">
              Agreed fee, advance received, and remaining balance per shoot
            </p>
          </div>
        </div>

        {shown.length === 0 ? (
          <p className="flex items-center justify-center gap-2 p-10 text-sm text-[#6E5340]">
            <Wallet size={16} />
            No assignments in this category.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                  <th className="py-3.5 pl-5 pr-4">Client / Event</th>
                  <th className="py-3.5 pr-4">Shoot Date</th>
                  <th className="py-3.5 pr-4">Agreed &amp; Advance</th>
                  <th className="py-3.5 pr-4">Balance Due</th>
                  <th className="py-3.5 pr-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7D6C1]">
                {shown.map(({ p, e, x, approved }, idx) => {
                  const bal = x.paid ? 0 : x.payout - x.advance;
                  return (
                    <tr
                      key={x.id}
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
                            {(p.clientName || "C").charAt(0).toUpperCase()}
                          </span>
                          <div>
                            <div className="font-bold text-[#1C0D06]">
                              {p.clientName}
                            </div>
                            <div className="text-xs text-[#6E5340]">
                              {e.name}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 pr-4 font-mono text-xs text-[#4A3326]">
                        {dShort(e.date)}
                      </td>
                      <td className="py-3.5 pr-4 font-mono text-xs text-[#4A3326] tabular">
                        Agreed <b className="text-[#1C0D06]">{rupee(x.payout)}</b>{" "}
                        · Adv {rupee(x.advance)}
                      </td>
                      <td className="py-3.5 pr-4 font-mono text-sm font-extrabold text-[#1C0D06] tabular">
                        {rupee(bal)}
                      </td>
                      <td className="py-3.5 pr-5 text-right">
                        <Badge
                          tone={
                            x.paid
                              ? "ok"
                              : approved
                              ? "violet"
                              : "neutral"
                          }
                        >
                          {x.paid
                            ? "Settled"
                            : approved
                            ? "Payable"
                            : e.date >= TODAY
                            ? "Upcoming"
                            : "Awaiting data approval"}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

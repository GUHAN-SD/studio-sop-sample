"use client";
import { useStore } from "@/lib/store";
import { rupee } from "@/lib/format";
import type { Project } from "@/lib/types";
import { BarChart3, EyeOff, TrendingUp, Users, Film, Receipt } from "lucide-react";

export function AnalyticsTab({
  project: p,
  onHideTab,
}: {
  project: Project;
  onHideTab?: () => void;
}) {
  const s = useStore();

  const packageAmount = p.budget || 0;
  const extrasTotal = p.changes.reduce((sum, c) => sum + c.delta, 0);
  const totalRevenue = packageAmount + extrasTotal;

  const projectPayments = s.payments.filter((x) => x.projectId === p.id);
  const cashCollected = projectPayments.reduce(
    (sum, x) => sum + (x.type === "refund" ? -x.amount : x.amount),
    0
  );

  // Crew fees across all event days
  const crewCost = p.events.reduce(
    (sum, ev) =>
      sum +
      ev.slots.reduce(
        (s2, sl) => s2 + (sl.memberId || sl.isExtra ? sl.payout || 0 : 0),
        0
      ),
    0
  );

  // Editor fees across all tasks
  const postTasks = s.tasks.filter((t) => t.projectId === p.id);
  const postCost = postTasks.reduce((sum, t) => sum + (t.payout || 0), 0);

  // Direct shoot & print expenses
  const projectExpenses = s.expenses.filter((e) => e.projectId === p.id);
  const directExpenseCost = projectExpenses.reduce((sum, e) => sum + e.amount, 0);

  const totalCost = crewCost + postCost + directExpenseCost;
  const netProfit = totalRevenue - totalCost;
  const marginPct =
    totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header + Top KPIs */}
      <div className="rounded-3xl border border-slate-200/90 bg-white px-7 py-6 shadow-sm">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#E7D6C1]/80 text-[#6B4A3A]">
              <BarChart3 className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] font-bold text-slate-900">
                  Booking Profit &amp; Analytics
                </h3>
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                  Optional Section
                </span>
              </div>
              <p className="text-[12px] text-slate-400">
                Real-time profitability breakdown comparing booking revenue against crew, editing, and shoot expenses.
              </p>
            </div>
          </div>

          {onHideTab && (
            <button
              type="button"
              onClick={onHideTab}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-[12px] font-semibold text-slate-600 hover:border-[#E7D6C1] hover:bg-[#FAF6F0] hover:text-[#6B4A3A]"
            >
              <EyeOff className="h-3.5 w-3.5" /> Hide Analytics Tab
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              TOTAL REVENUE
            </div>
            <div className="mt-1 text-[22px] font-extrabold text-slate-900">
              {rupee(totalRevenue)}
            </div>
            <div className="text-[11.5px] text-slate-400">
              Collected: {rupee(cashCollected)}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              TOTAL PRODUCTION COST
            </div>
            <div className="mt-1 text-[22px] font-extrabold text-rose-600">
              {rupee(totalCost)}
            </div>
            <div className="text-[11.5px] text-slate-400">
              Crew + Editing + Expenses
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              ESTIMATED NET PROFIT
            </div>
            <div
              className={`mt-1 text-[22px] font-extrabold ${
                netProfit >= 0 ? "text-[#6B4A3A]" : "text-rose-600"
              }`}
            >
              {rupee(netProfit)}
            </div>
            <div className="text-[11.5px] text-slate-400">
              After all direct costs
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              PROFIT MARGIN
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[22px] font-extrabold text-[#6B4A3A]">
              <TrendingUp className="h-5 w-5" />
              {marginPct}%
            </div>
            <div className="text-[11.5px] text-slate-400">
              Target studio margin: 45%+
            </div>
          </div>
        </div>
      </div>

      {/* Detailed Cost Breakdown Card */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-[13.5px] font-bold text-slate-800">
              <Users className="h-4 w-4 text-[#6B4A3A]" /> Crew Scheduling Cost
            </span>
            <span className="text-[15px] font-extrabold text-slate-900">
              {rupee(crewCost)}
            </span>
          </div>
          <p className="mt-2 text-[12px] text-slate-400">
            Sum of assigned photographers, videographers, and extra helpers across {p.events.length} event day(s).
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-[13.5px] font-bold text-slate-800">
              <Film className="h-4 w-4 text-[#6B4A3A]" /> Post-Production Fees
            </span>
            <span className="text-[15px] font-extrabold text-slate-900">
              {rupee(postCost)}
            </span>
          </div>
          <p className="mt-2 text-[12px] text-slate-400">
            Editor payouts across {postTasks.length} deliverable task(s) (Full Film, Reels, Album).
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-[13.5px] font-bold text-slate-800">
              <Receipt className="h-4 w-4 text-[#6B4A3A]" /> Direct Shoot Expenses
            </span>
            <span className="text-[15px] font-extrabold text-slate-900">
              {rupee(directExpenseCost)}
            </span>
          </div>
          <p className="mt-2 text-[12px] text-slate-400">
            {projectExpenses.length} expense bill(s) recorded under the Expense tab.
          </p>
        </div>
      </div>
    </div>
  );
}


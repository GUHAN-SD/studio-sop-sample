"use client";
import * as React from "react";
import { Camera, CheckCircle2, Clock, PlusCircle, Receipt, Wallet } from "lucide-react";
import { useStore } from "@/lib/store";
import { expenseCategories } from "@/lib/seed";
import { TODAY, addDays, cn, dShort, rupee, uid } from "@/lib/format";
import { Badge, Field, Input, Select, Textarea, toast } from "@/components/ui";
import { useCrewMember } from "@/lib/session";
import { CrewKpiCard } from "@/components/crew/crew-kpi-card";
import {
  CLOUDBOARD_BTN_PRIMARY,
} from "@/components/layout/production-nav";

export default function CrewExpenses() {
  const s = useStore();
  const me = useCrewMember();
  const shoots = s.projects
    .filter((p) => p.stage !== "cancelled")
    .flatMap((p) =>
      p.events
        .filter(
          (e) =>
            e.slots.some((x) => x.memberId === me.id) &&
            e.date >= addDays(TODAY, -30) &&
            e.date <= addDays(TODAY, 7)
        )
        .map((e) => ({ p, e }))
    );

  const [f, setF] = React.useState({
    sel: shoots[0] ? `${shoots[0].p.id}|${shoots[0].e.id}` : "",
    category: "Travel",
    amount: "",
    note: "",
    photo: "",
  });

  const mine = s.expenses
    .filter((x) => x.memberId === me.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  const totalSubmitted = mine.reduce((a, x) => a + x.amount, 0);
  const pendingAmt = mine
    .filter((x) => x.status === "submitted")
    .reduce((a, x) => a + x.amount, 0);
  const approvedAmt = mine
    .filter((x) => x.status === "approved")
    .reduce((a, x) => a + x.amount, 0);
  const settledAmt = mine
    .filter((x) => x.status === "settled")
    .reduce((a, x) => a + x.amount, 0);

  return (
    <div className="space-y-6 text-[#1C0D06]">
      <div>
        <h1 className="text-[22px] font-extrabold tracking-tight text-[#1C0D06]">
          Expenses
        </h1>
        <p className="mt-0.5 text-xs font-medium text-[#6E5340] sm:text-[13px]">
          Travel, food, rent — submit with a photo of the bill. The studio
          approves and settles.
        </p>
      </div>

      {/* 4 Modern Pastel Crew Expense KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CrewKpiCard
          pastel="honey"
          icon={<Receipt size={17} />}
          title="Total Submitted"
          metric={rupee(totalSubmitted)}
          sub={`${mine.length} expense claim(s) logged`}
        />

        <CrewKpiCard
          pastel="peach"
          icon={<Clock size={17} />}
          title="Pending Approval"
          metric={rupee(pendingAmt)}
          sub="Awaiting studio admin verification"
        />

        <CrewKpiCard
          pastel="sky"
          icon={<CheckCircle2 size={17} />}
          title="Approved Refund"
          metric={rupee(approvedAmt)}
          sub="Approved — queued for settlement"
          href="/crew/payouts"
        />

        <CrewKpiCard
          pastel="lavender"
          icon={<Wallet size={17} />}
          title="Settled"
          metric={rupee(settledAmt)}
          sub="Paid & reimbursed to you"
        />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1.15fr_1.15fr]">
        {/* Submit Expense Form Card */}
        <div className="space-y-4 rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)] sm:p-6">
          <div className="flex items-center gap-3 border-b border-[#E7D6C1] pb-3.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E7D6C1] text-[#C48A5A]">
              <PlusCircle size={17} />
            </span>
            <div>
              <h2 className="text-[15px] font-bold text-[#1C0D06]">
                Submit New Expense
              </h2>
              <p className="text-xs text-[#6E5340]">
                Attach bill photo for fast studio approval
              </p>
            </div>
          </div>

          <Field label="Shoot">
            <Select
              value={f.sel}
              onChange={(e) => setF({ ...f, sel: e.target.value })}
            >
              {shoots.length === 0 && <option value="">No recent shoots</option>}
              {shoots.map(({ p, e }) => (
                <option key={e.id} value={`${p.id}|${e.id}`}>
                  {p.clientName} — {e.name} ({dShort(e.date)})
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <Select
                value={f.category}
                onChange={(e) => setF({ ...f, category: e.target.value })}
              >
                {expenseCategories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field label="Amount">
              <Input
                inputMode="numeric"
                icon={<span>₹</span>}
                value={f.amount}
                onChange={(e) =>
                  setF({ ...f, amount: e.target.value.replace(/\D/g, "") })
                }
              />
            </Field>
          </div>

          <Field label="Note">
            <Textarea
              value={f.note}
              onChange={(e) => setF({ ...f, note: e.target.value })}
              className="min-h-[68px]"
              placeholder="e.g. Fuel Erode → Salem"
            />
          </Field>

          <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-[#E7D6C1] bg-[#FAF6F0] p-3.5 text-sm font-semibold text-[#1C0D06] transition hover:bg-[#E7D6C1]">
            <Camera size={18} />
            {f.photo ? (
              <span className="text-[#6B4A3A]">
                ✓ Bill photo attached ({f.photo})
              </span>
            ) : (
              "Take / attach bill photo"
            )}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) =>
                setF({ ...f, photo: e.target.files?.[0]?.name ?? "" })
              }
            />
          </label>

          <button
            type="button"
            disabled={!f.sel || !Number(f.amount)}
            onClick={() => {
              const [projectId, eventId] = f.sel.split("|");
              s.upsert("expenses", {
                id: uid("x"),
                projectId,
                eventId,
                category: f.category,
                amount: Number(f.amount),
                memberId: me.id,
                note: f.note,
                status: "submitted",
                date: TODAY,
              });
              s.notify(
                `${me.name} submitted ${rupee(Number(f.amount))} ${
                  f.category
                } expense`,
                "/finance"
              );
              s.log(
                "Expenses",
                "Submitted",
                `${me.name} submitted ${rupee(Number(f.amount))} ${f.category}`,
                "/finance"
              );
              setF({ ...f, amount: "", note: "", photo: "" });
              toast("Expense submitted for approval");
            }}
            className={cn(
              CLOUDBOARD_BTN_PRIMARY,
              "h-11 w-full justify-center text-sm disabled:opacity-40"
            )}
          >
            Submit expense
          </button>
        </div>

        {/* My Expenses Cloudboard Table */}
        <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
          <div className="flex items-center gap-3 border-b border-[#E7D6C1] px-5 py-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E7D6C1] text-[#C48A5A]">
              <Receipt size={17} />
            </span>
            <div>
              <h2 className="text-[15px] font-bold text-[#1C0D06]">
                My expenses ({mine.length})
              </h2>
              <p className="text-xs text-[#6E5340]">
                Claim history &amp; reimbursement status
              </p>
            </div>
          </div>

          {mine.length === 0 ? (
            <p className="flex items-center justify-center gap-2 p-10 text-sm text-[#6E5340]">
              <Receipt size={16} />
              No expenses submitted yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E7D6C1] bg-[#FAF6F0] text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                    <th className="py-3 pl-5 pr-3">Category / Shoot</th>
                    <th className="py-3 pr-3">Date</th>
                    <th className="py-3 pr-3">Amount</th>
                    <th className="py-3 pr-5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7D6C1]">
                  {mine.map((x, idx) => (
                    <tr key={x.id} className="hover:bg-[#FAF6F0]">
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={cn(
                              "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold text-white",
                              idx % 2 === 0 ? "bg-[#6B4A3A]" : "bg-[#6B4A3A]"
                            )}
                          >
                            {x.category.charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-[#1C0D06]">
                              {x.category}
                            </div>
                            <div className="truncate text-xs text-[#6E5340]">
                              {
                                s.projects.find((p) => p.id === x.projectId)
                                  ?.clientName
                              }
                              {x.note ? ` · ${x.note}` : ""}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 pr-3 font-mono text-xs text-[#4A3326]">
                        {dShort(x.date)}
                      </td>
                      <td className="py-3.5 pr-3 font-mono text-xs font-extrabold text-[#1C0D06] tabular">
                        {rupee(x.amount)}
                      </td>
                      <td className="py-3.5 pr-5 text-right">
                        <Badge
                          tone={
                            x.status === "settled"
                              ? "ok"
                              : x.status === "approved"
                              ? "violet"
                              : "neutral"
                          }
                        >
                          {x.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

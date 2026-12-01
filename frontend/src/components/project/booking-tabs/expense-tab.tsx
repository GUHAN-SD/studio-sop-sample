"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { uid, rupee, TODAY, dShort } from "@/lib/format";
import type { Expense, ExpenseStatus, Member, Project } from "@/lib/types";
import { Receipt, Plus, Trash2, EyeOff } from "lucide-react";

const EXPENSE_CATEGORIES = [
  "Fuel & Travel",
  "Crew Food & Refreshments",
  "Hotel & Stay",
  "Equipment Rental",
  "Album Printing & Binding",
  "Frame & Packaging",
  "Props & Consumables",
  "Other Shoot Expense",
];

export function ExpenseTab({
  project: p,
  onHideTab,
}: {
  project: Project;
  onHideTab?: () => void;
}) {
  const s = useStore();
  const projectExpenses = s.expenses.filter((e) => e.projectId === p.id);

  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState("");
  const [amount, setAmount] = useState<string>("");
  const [date, setDate] = useState(TODAY);
  const [memberId, setMemberId] = useState("");
  const [customMemberName, setCustomMemberName] = useState("");
  const [note, setNote] = useState("");

  const totalSpent = projectExpenses.reduce((sum, e) => sum + e.amount, 0);
  const settledTotal = projectExpenses
    .filter((e) => e.status === "settled")
    .reduce((sum, e) => sum + e.amount, 0);
  const pendingReimbursement = totalSpent - settledTotal;

  const handleAddExpense = () => {
    const amt = Number(amount);
    if (!amt || amt <= 0) return;

    let resolvedMemberId = memberId || undefined;
    if (memberId === "__custom__") {
      if (!customMemberName.trim()) return;
      const newId = uid("m");
      const newMem: Member = {
        id: newId,
        name: customMemberName.trim(),
        phone: "",
        type: "production",
        roleLabel: "Team Member",
        accessRole: "freelancer",
        status: "active",
        external: true,
        isCrew: true,
        isEditor: false,
        capacity: 1,
        crewRoleIds: [],
      };
      s.upsert("members", newMem);
      resolvedMemberId = newId;
    }

    const resolvedCat =
      category === "Other Shoot Expense" && customCategory.trim()
        ? customCategory.trim()
        : category;

    const item: Expense = {
      id: uid("exp"),
      projectId: p.id,
      category: resolvedCat,
      amount: amt,
      date: date || TODAY,
      memberId: resolvedMemberId,
      note: note.trim() || undefined,
      status: "approved",
    };
    s.upsert("expenses", item);
    setAmount("");
    setNote("");
    setCustomCategory("");
    setCustomMemberName("");
  };

  return (
    <div className="space-y-6">
      {/* Top Optional Banner + KPI Summary */}
      <div className="rounded-3xl border border-slate-200/90 bg-white px-7 py-6 shadow-sm">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#E7D6C1]/80 text-[#6B4A3A]">
              <Receipt className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] font-bold text-slate-900">Booking Expenses</h3>
                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 border border-amber-200">
                  Optional Section
                </span>
              </div>
              <p className="text-[12px] text-slate-400">
                Track shoot-day fuel, food, stay, equipment rent, and album printing bills for this booking.
              </p>
            </div>
          </div>

          {onHideTab && (
            <button
              type="button"
              onClick={onHideTab}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-[12px] font-semibold text-slate-600 hover:border-[#E7D6C1] hover:bg-[#FAF6F0] hover:text-[#6B4A3A]"
            >
              <EyeOff className="h-3.5 w-3.5" /> Hide Expense Tab
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              TOTAL EXPENSES
            </div>
            <div className="mt-1 text-[22px] font-extrabold text-slate-900">
              {rupee(totalSpent)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              SETTLED / PAID
            </div>
            <div className="mt-1 text-[22px] font-extrabold text-[#6B4A3A]">
              {rupee(settledTotal)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              TO REIMBURSE / PENDING
            </div>
            <div className="mt-1 text-[22px] font-extrabold text-amber-600">
              {rupee(pendingReimbursement)}
            </div>
          </div>
        </div>
      </div>

      {/* Add Expense Card */}
      <div className="rounded-3xl border border-slate-200/90 bg-white px-7 py-6 shadow-sm">
        <div className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500">
          RECORD A SHOOT OR PRODUCTION EXPENSE
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 rounded-2xl border border-[#E7D6C1]/80 bg-gradient-to-r from-slate-50/70 via-teal-50/25 to-teal-50/50 p-3.5 md:grid-cols-12">
          <div className="md:col-span-2">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-9 w-full rounded-full border border-slate-200/90 bg-white px-3 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 w-full rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === "Other Shoot Expense" ? "+ Other / Custom Expense (Type)" : c}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Amount ₹"
              className="h-9 w-full rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
            />
          </div>
          <div className="md:col-span-2">
            <select
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
              className="h-9 w-full rounded-full border border-slate-200/90 bg-white px-3 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
            >
              <option value="">Paid by Studio</option>
              {s.members.map((m) => (
                <option key={m.id} value={m.id}>
                  Paid by {m.name}
                </option>
              ))}
              <option value="__custom__">+ Other / Custom Person (Type Name)</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (e.g. Cab bill)"
              className="h-9 w-full rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
            />
          </div>
          <div className="md:col-span-1 flex justify-end">
            <button
              type="button"
              onClick={handleAddExpense}
              disabled={!amount || Number(amount) <= 0 || (memberId === "__custom__" && !customMemberName.trim())}
              className="inline-flex h-9 w-full items-center justify-center gap-1 rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 px-3.5 text-[12.5px] font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
          {(category === "Other Shoot Expense" || memberId === "__custom__") && (
            <div className="md:col-span-12 flex flex-wrap items-center gap-2 pt-1">
              {category === "Other Shoot Expense" && (
                <input
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="Type custom expense category (e.g. Generator Rent, Make-up Room)..."
                  className="h-9 min-w-[240px] flex-1 rounded-full border border-teal-300 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
                />
              )}
              {memberId === "__custom__" && (
                <input
                  value={customMemberName}
                  onChange={(e) => setCustomMemberName(e.target.value)}
                  placeholder="Type custom person name who paid..."
                  className="h-9 min-w-[240px] flex-1 rounded-full border border-teal-300 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
                />
              )}
            </div>
          )}
        </div>

        {projectExpenses.length === 0 ? (
          <div className="mt-6 text-center text-[12.5px] text-slate-400">
            No expenses recorded for this booking yet.
          </div>
        ) : (
          <div className="mt-5 space-y-2 border-t border-slate-100 pt-4">
            {projectExpenses.map((exp) => {
              const mem = s.members.find((m) => m.id === exp.memberId);
              return (
                <div
                  key={exp.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-slate-50/50 px-4 py-2.5 text-[13px]"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="rounded-full bg-[#E7D6C1] px-3 py-0.5 text-[11.5px] font-bold text-[#6B4A3A]">
                      {exp.category}
                    </span>
                    <span className="font-semibold text-slate-800">{dShort(exp.date)}</span>
                    {mem && (
                      <span className="text-[12px] text-slate-500">· Paid by {mem.name}</span>
                    )}
                    {exp.note && (
                      <span className="text-[12px] text-slate-500">· {exp.note}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <select
                      value={exp.status}
                      onChange={(e) =>
                        s.patch("expenses", exp.id, {
                          status: e.target.value as ExpenseStatus,
                        })
                      }
                      className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11.5px] font-semibold text-slate-700 outline-none"
                    >
                      <option value="submitted">Submitted</option>
                      <option value="approved">Approved</option>
                      <option value="settled">✓ Settled</option>
                    </select>
                    <span className="font-extrabold text-slate-900">{rupee(exp.amount)}</span>
                    <button
                      type="button"
                      onClick={() => s.remove("expenses", exp.id)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}


"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { uid, rupee, TODAY, dShort } from "@/lib/format";
import type { Project, ScheduleRow } from "@/lib/types";
import { Plus, Trash2, Edit3, Check } from "lucide-react";

const TRIGGER_TEXT = (r: ScheduleRow) => {
  if (r.trigger === "booking") return "At the time of booking";
  if (r.trigger === "before_event") return `${r.days ?? 15} days before first event day`;
  if (r.trigger === "after_event") return `${r.days ?? 7} days after event`;
  if (r.trigger === "delivery") return "On final delivery";
  if (r.label.toLowerCase().includes("advance") || r.label.toLowerCase().includes("booking")) return "At the time of booking";
  if (r.label.toLowerCase().includes("second") || r.label.toLowerCase().includes("shoot")) return "15 days before first event day";
  return "On final delivery";
};

export function PaymentsTab({ project: p }: { project: Project }) {
  const s = useStore();
  const [editingSchedule, setEditingSchedule] = useState(false);
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(String(p.budget || 0));

  // After-event extra state
  const [extraName, setExtraName] = useState("");
  const [extraAmount, setExtraAmount] = useState<string>("");

  // Record a payment state
  const [payDate, setPayDate] = useState(TODAY);
  const [payAmount, setPayAmount] = useState<string>("");
  const [payMethod, setPayMethod] = useState("");
  const [payRef, setPayRef] = useState("");
  const [payNote, setPayNote] = useState("");

  const extrasTotal = p.changes.reduce((sum, c) => sum + c.delta, 0);
  const totalDue = (p.budget || 0) + extrasTotal;

  const projectPayments = s.payments.filter((x) => x.projectId === p.id);
  const received = projectPayments.reduce((sum, x) => sum + (x.type === "refund" ? -x.amount : x.amount), 0);
  const pending = Math.max(0, totalDue - received);

  // Default 3-split schedule matching screenshot if schedule is empty
  const scheduleRows: ScheduleRow[] =
    p.schedule && p.schedule.length > 0
      ? p.schedule
      : [
          {
            id: "sr_1",
            label: "Booking Advance",
            pct: 50,
            trigger: "booking",
            amount: Math.round((p.budget || 0) * 0.5),
            due: TODAY,
            status: "due",
          },
          {
            id: "sr_2",
            label: "Second Payment",
            pct: 30,
            trigger: "before_event",
            days: 15,
            amount: Math.round((p.budget || 0) * 0.3),
            due: p.events[0]?.date || TODAY,
            status: "due",
          },
          {
            id: "sr_3",
            label: "Final Payment",
            pct: 20,
            trigger: "delivery",
            amount: Math.round((p.budget || 0) * 0.2) + extrasTotal,
            due: p.expectedDelivery || TODAY,
            status: "due",
          },
        ];

  const handleAddAfterEventExtra = () => {
    const amt = Number(extraAmount);
    if (!extraName.trim() || !amt) return;
    s.patchProject(p.id, (proj) => {
      proj.changes.push({
        id: uid("chg"),
        desc: extraName.trim(),
        delta: amt,
        date: TODAY,
      });
    });
    setExtraName("");
    setExtraAmount("");
  };

  const handleRecordPayment = () => {
    const amt = Number(payAmount);
    if (!amt || amt <= 0) return;
    s.recordPayment({
      projectId: p.id,
      type: received === 0 ? "advance" : amt >= pending ? "final" : "partial",
      amount: amt,
      method: payMethod || "UPI",
      date: payDate || TODAY,
      reference: payRef.trim() || undefined,
      notes: payNote.trim() || undefined,
    });
    setPayAmount("");
    setPayRef("");
    setPayNote("");
  };

  const updateScheduleRow = (idx: number, patch: Partial<ScheduleRow>) => {
    s.patchProject(p.id, (proj) => {
      if (!proj.schedule || proj.schedule.length === 0) {
        proj.schedule = structuredClone(scheduleRows);
      }
      const target = proj.schedule[idx];
      if (!target) return;
      Object.assign(target, patch);
      if (patch.pct !== undefined) {
        target.amount = Math.round(((proj.budget || 0) * (patch.pct || 0)) / 100);
      }
    });
  };

  const addScheduleSplit = () => {
    s.patchProject(p.id, (proj) => {
      if (!proj.schedule || proj.schedule.length === 0) {
        proj.schedule = structuredClone(scheduleRows);
      }
      proj.schedule.push({
        id: uid("sr"),
        label: "Installment",
        pct: 10,
        trigger: "after_event",
        days: 7,
        amount: Math.round((proj.budget || 0) * 0.1),
        due: TODAY,
        status: "due",
      });
    });
  };

  const removeScheduleSplit = (idx: number) => {
    s.patchProject(p.id, (proj) => {
      if (!proj.schedule || proj.schedule.length === 0) {
        proj.schedule = structuredClone(scheduleRows);
      }
      proj.schedule.splice(idx, 1);
    });
  };

  const saveBudget = () => {
    const val = Math.max(0, Number(budgetDraft) || 0);
    s.patchProject(p.id, (proj) => {
      proj.budget = val;
      if (proj.schedule && proj.schedule.length > 0) {
        proj.schedule.forEach((r) => {
          if (r.pct !== undefined) {
            r.amount = Math.round((val * r.pct) / 100);
          }
        });
      }
    });
    setEditingBudget(false);
  };

  return (
    <div className="space-y-5">
      {/* Top Summary Card: TOTAL DUE / RECEIVED / PENDING */}
      <div className="rounded-3xl border border-slate-200/90 bg-white px-7 py-6 shadow-sm">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <span>TOTAL DUE</span>
              <button
                type="button"
                onClick={() => {
                  setBudgetDraft(String(p.budget || 0));
                  setEditingBudget((v) => !v);
                }}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-[#6B4A3A]"
                title="Edit Base Package Price"
              >
                <Edit3 className="h-3 w-3" />
              </button>
            </div>
            {editingBudget ? (
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="number"
                  value={budgetDraft}
                  onChange={(e) => setBudgetDraft(e.target.value)}
                  className="w-36 rounded-xl border border-teal-300 px-3 py-1 text-[16px] font-bold text-slate-900 outline-none"
                />
                <button
                  type="button"
                  onClick={saveBudget}
                  className="rounded-xl bg-[#6B4A3A] px-3 py-1.5 text-[12px] font-semibold text-white"
                >
                  Save
                </button>
              </div>
            ) : (
              <div className="mt-1 text-[22px] font-extrabold text-slate-900">{rupee(totalDue)}</div>
            )}
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">RECEIVED</div>
            <div className="mt-1 text-[22px] font-extrabold text-[#6B4A3A]">{rupee(received)}</div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">PENDING</div>
            <div className="mt-1 text-[22px] font-extrabold text-[#6B4A3A]">{rupee(pending)}</div>
          </div>
        </div>
      </div>

      {/* PAYMENT SCHEDULE Card */}
      <div className="rounded-3xl border border-slate-200/90 bg-white px-7 py-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500">
            PAYMENT SCHEDULE
          </div>
          <button
            type="button"
            onClick={() => setEditingSchedule((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11.5px] font-semibold text-slate-600 hover:border-[#E7D6C1] hover:bg-[#FAF6F0] hover:text-[#6B4A3A]"
          >
            {editingSchedule ? <Check className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
            {editingSchedule ? "Done Editing" : "Customize Schedule"}
          </button>
        </div>

        {!editingSchedule ? (
          <div className="space-y-3">
            {scheduleRows.map((row, idx) => {
              const isLast = idx === scheduleRows.length - 1;
              const pct = row.pct ?? (idx === 0 ? 50 : idx === 1 ? 30 : 20);
              const computedAmt =
                Math.round(((p.budget || 0) * pct) / 100) + (isLast ? extrasTotal : 0);
              return (
                <div key={row.id || idx} className="flex items-center justify-between text-[13.5px]">
                  <div>
                    <span className="font-semibold text-slate-800">
                      {row.label} ({pct}%)
                    </span>
                    <span className="ml-1.5 text-[12.5px] text-slate-400">
                      · {TRIGGER_TEXT(row)}
                    </span>
                  </div>
                  <div className="font-bold text-slate-900">{rupee(computedAmt)}</div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3">
            {scheduleRows.map((row, idx) => (
              <div
                key={row.id || idx}
                className="grid grid-cols-1 gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-4">
                  <input
                    value={row.label}
                    onChange={(e) => updateScheduleRow(idx, { label: e.target.value })}
                    placeholder="Installment Label"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-slate-800 outline-none focus:border-teal-500"
                  />
                </div>
                <div className="flex items-center gap-1.5 sm:col-span-2">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={row.pct ?? 0}
                    onChange={(e) => updateScheduleRow(idx, { pct: Number(e.target.value) || 0 })}
                    className="w-16 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px] font-bold text-slate-800 outline-none focus:border-teal-500"
                  />
                  <span className="text-[12px] font-semibold text-slate-500">%</span>
                </div>
                <div className="sm:col-span-3">
                  <select
                    value={row.trigger || "booking"}
                    onChange={(e) =>
                      updateScheduleRow(idx, {
                        trigger: e.target.value as ScheduleRow["trigger"],
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px] text-slate-700 outline-none focus:border-teal-500"
                  >
                    <option value="booking">At Booking</option>
                    <option value="before_event">Before Event</option>
                    <option value="after_event">After Event</option>
                    <option value="delivery">On Final Delivery</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-2 sm:col-span-3">
                  {(row.trigger === "before_event" || row.trigger === "after_event") ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={1}
                        value={row.days ?? 15}
                        onChange={(e) => updateScheduleRow(idx, { days: Number(e.target.value) || 1 })}
                        className="w-14 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[12px] text-slate-700 outline-none"
                      />
                      <span className="text-[11px] text-slate-500">days</span>
                    </div>
                  ) : (
                    <span className="text-[12px] text-slate-400">—</span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeScheduleSplit(idx)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={addScheduleSplit}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-[#FAF6F0]/70 px-3.5 py-1.5 text-[12px] font-semibold text-[#6B4A3A] hover:bg-[#E7D6C1]"
            >
              <Plus className="h-3.5 w-3.5" /> Add Split
            </button>
          </div>
        )}
      </div>

      {/* AFTER-EVENT EXTRA Card */}
      <div className="rounded-3xl border border-slate-200/90 bg-white px-7 py-6 shadow-sm">
        <div className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500">
          AFTER-EVENT EXTRA
        </div>
        <p className="mt-1 text-[12.5px] text-slate-400">
          Added after the event (total fuel &amp; food cost during event, ...). Added to Total Due, the invoice and final delivery payment. The quoted amount and earlier installment percentages stay the same.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E7D6C1]/80 bg-gradient-to-r from-slate-50/70 via-teal-50/25 to-teal-50/50 p-3.5">
          <input
            value={extraName}
            onChange={(e) => setExtraName(e.target.value)}
            placeholder="Name (e.g. Fuel cost)"
            className="h-9 min-w-[220px] flex-1 rounded-full border border-slate-200/90 bg-white px-4 text-[12.5px] text-slate-800 outline-none transition focus:border-teal-500"
          />
          <input
            type="number"
            value={extraAmount}
            onChange={(e) => setExtraAmount(e.target.value)}
            placeholder="Amount"
            className="h-9 w-32 rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none transition focus:border-teal-500"
          />
          <button
            type="button"
            onClick={handleAddAfterEventExtra}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 px-4 text-[12.5px] font-semibold text-white shadow-sm hover:opacity-95"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>

        {p.changes.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
            {p.changes.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between rounded-2xl bg-slate-50/70 px-4 py-2 text-[12.5px]"
              >
                <div>
                  <span className="font-semibold text-slate-800">{c.desc}</span>
                  <span className="ml-2 text-[11.5px] text-slate-400">· {dShort(c.date)}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-slate-900">{rupee(c.delta)}</span>
                  <button
                    type="button"
                    onClick={() =>
                      s.patchProject(p.id, (proj) => {
                        proj.changes = proj.changes.filter((x) => x.id !== c.id);
                      })
                    }
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* RECORD A PAYMENT Card */}
      <div className="rounded-3xl border border-slate-200/90 bg-white px-7 py-6 shadow-sm">
        <div className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500">
          RECORD A PAYMENT
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[#E7D6C1]/80 bg-gradient-to-r from-slate-50/70 via-teal-50/25 to-teal-50/50 p-3.5">
          <input
            type="date"
            value={payDate}
            onChange={(e) => setPayDate(e.target.value)}
            className="h-9 w-36 rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
          />
          <input
            type="number"
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            placeholder="Amount"
            className="h-9 w-28 rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
          />
          <select
            value={payMethod}
            onChange={(e) => setPayMethod(e.target.value)}
            className="h-9 w-36 rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
          >
            <option value="">Received in...</option>
            <option value="UPI">UPI / GPay</option>
            <option value="Bank Transfer">Bank Transfer</option>
            <option value="Cash">Cash</option>
            <option value="Cheque">Cheque</option>
            <option value="Online Link">Online Link</option>
          </select>
          <input
            value={payRef}
            onChange={(e) => setPayRef(e.target.value)}
            placeholder="—"
            title="UTR / Reference (optional)"
            className="h-9 w-24 rounded-full border border-slate-200/90 bg-white px-3 text-center text-[12.5px] text-slate-700 outline-none focus:border-teal-500"
          />
          <input
            value={payNote}
            onChange={(e) => setPayNote(e.target.value)}
            placeholder="Note (optional)"
            className="h-9 min-w-[180px] flex-1 rounded-full border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
          />
          <button
            type="button"
            onClick={handleRecordPayment}
            disabled={!payAmount || Number(payAmount) <= 0}
            className="inline-flex h-9 items-center gap-1 rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 px-4 text-[12.5px] font-semibold text-white shadow-sm transition hover:opacity-95 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>

        {projectPayments.length === 0 ? (
          <div className="mt-6 text-center text-[12.5px] text-slate-400">
            No payments recorded yet.
          </div>
        ) : (
          <div className="mt-5 space-y-2 border-t border-slate-100 pt-4">
            {projectPayments.map((pmt) => (
              <div
                key={pmt.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-slate-50/60 px-4 py-2.5 text-[13px]"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="rounded-full bg-[#E7D6C1] px-2.5 py-0.5 text-[11px] font-bold uppercase text-[#6B4A3A]">
                    {pmt.method || "UPI"}
                  </span>
                  <span className="font-semibold text-slate-800">{dShort(pmt.date)}</span>
                  {pmt.reference && (
                    <span className="text-[12px] text-slate-500">Ref: {pmt.reference}</span>
                  )}
                  {pmt.notes && (
                    <span className="text-[12px] text-slate-500">· {pmt.notes}</span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-extrabold text-[#6B4A3A]">{rupee(pmt.amount)}</span>
                  <button
                    type="button"
                    onClick={() => s.voidPayment(pmt.id, "Removed from booking payments tab")}
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Void / Remove payment"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


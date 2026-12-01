"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { uid, rupee, TODAY } from "@/lib/format";
import type { DeliverableKind, Project, ProjectDeliverable } from "@/lib/types";
import { Package, Plus, Trash2, Check, Sparkles, Film, Image as ImageIcon, BookOpen, Frame } from "lucide-react";

export function DeliverablesTab({ project: p }: { project: Project }) {
  const s = useStore();
  const [newName, setNewName] = useState("");
  const [newUnits, setNewUnits] = useState(1);
  const [newPrice, setNewPrice] = useState<number | "">("");
  const [newDue, setNewDue] = useState(p.expectedDelivery || "");

  const [extraDesc, setExtraDesc] = useState("");
  const [extraAmt, setExtraAmt] = useState<number | "">("");

  const inferKind = (name: string): DeliverableKind => {
    const n = name.toLowerCase();
    if (/album|book/.test(n)) return "album";
    if (/frame|print/.test(n)) return "frame";
    if (/reel|story|stories|post|teaser|highlight/.test(n)) return "highlight";
    if (/photo|raw|ai|face/.test(n)) return "photo";
    return "video";
  };

  const syncTaskForDeliverable = (deliv: ProjectDeliverable) => {
    const existing = s.tasks.find(
      (t) => t.projectId === p.id && (t.deliverableId === deliv.id || t.title.toLowerCase() === deliv.name.toLowerCase())
    );
    if (!existing) {
      s.upsert("tasks", {
        id: uid("t"),
        projectId: p.id,
        deliverableId: deliv.id,
        title: deliv.name,
        kind: deliv.kind,
        status: "to_edit",
        due: deliv.due || p.expectedDelivery || undefined,
        unitsTotal: deliv.units || 1,
        unitLabel: deliv.unitLabel || "Item",
        unitsDone: [],
        approvedUnits: [],
        version: 1,
        payout: 0,
      });
    }
  };

  const addDeliverable = () => {
    if (!newName.trim()) return;
    const kind = inferKind(newName);
    const item: ProjectDeliverable = {
      id: uid("pd"),
      name: newName.trim(),
      kind,
      units: Number(newUnits) || 1,
      unitLabel: "Qty",
      price: Number(newPrice) || 0,
      due: newDue || p.expectedDelivery || undefined,
      status: "pending",
      mode: kind === "album" || kind === "frame" ? "Hard Copy" : "Digital Link",
    };
    s.patchProject(p.id, (proj) => {
      proj.deliverables.push(item);
    });
    syncTaskForDeliverable(item);
    setNewName("");
    setNewUnits(1);
    setNewPrice("");
  };

  const toggleCatalogItem = (catName: string, defaultKind: DeliverableKind, unitLabel: string) => {
    const exists = p.deliverables.find((d) => d.name.toLowerCase() === catName.toLowerCase());
    if (exists) {
      s.patchProject(p.id, (proj) => {
        proj.deliverables = proj.deliverables.filter((d) => d.id !== exists.id);
      });
      const linkedTask = s.tasks.find((t) => t.projectId === p.id && (t.deliverableId === exists.id || t.title.toLowerCase() === exists.name.toLowerCase()));
      if (linkedTask && !linkedTask.editorId) {
        s.remove("tasks", linkedTask.id);
      }
    } else {
      const item: ProjectDeliverable = {
        id: uid("pd"),
        name: catName,
        kind: defaultKind,
        units: 1,
        unitLabel,
        due: p.expectedDelivery || undefined,
        status: "pending",
        mode: defaultKind === "album" || defaultKind === "frame" ? "Hard Copy" : "Digital Link",
      };
      s.patchProject(p.id, (proj) => {
        proj.deliverables.push(item);
      });
      syncTaskForDeliverable(item);
    }
  };

  const updateDeliverable = (id: string, patch: Partial<ProjectDeliverable>) => {
    s.patchProject(p.id, (proj) => {
      const d = proj.deliverables.find((x) => x.id === id);
      if (d) Object.assign(d, patch);
    });
    const linkedTask = s.tasks.find((t) => t.projectId === p.id && t.deliverableId === id);
    if (linkedTask) {
      s.patch("tasks", linkedTask.id, {
        ...(patch.name ? { title: patch.name } : {}),
        ...(patch.due !== undefined ? { due: patch.due } : {}),
        ...(patch.units !== undefined ? { unitsTotal: patch.units } : {}),
      });
    }
  };

  const removeDeliverable = (id: string) => {
    const target = p.deliverables.find((d) => d.id === id);
    s.patchProject(p.id, (proj) => {
      proj.deliverables = proj.deliverables.filter((d) => d.id !== id);
    });
    if (target) {
      const linkedTask = s.tasks.find(
        (t) => t.projectId === p.id && (t.deliverableId === id || t.title.toLowerCase() === target.name.toLowerCase())
      );
      if (linkedTask) s.remove("tasks", linkedTask.id);
    }
  };

  const addExtra = () => {
    if (!extraDesc.trim() || !extraAmt) return;
    s.patchProject(p.id, (proj) => {
      proj.changes.push({
        id: uid("chg"),
        desc: extraDesc.trim(),
        delta: Number(extraAmt) || 0,
        date: TODAY,
      });
    });
    setExtraDesc("");
    setExtraAmt("");
  };

  const removeExtra = (id: string) => {
    s.patchProject(p.id, (proj) => {
      proj.changes = proj.changes.filter((c) => c.id !== id);
    });
  };

  const quickPresets: { name: string; kind: DeliverableKind; unitLabel: string }[] = [
    { name: "Full Film", kind: "video", unitLabel: "Qty" },
    { name: "Instagram Reels", kind: "highlight", unitLabel: "Qty" },
    { name: "Instagram Stories", kind: "highlight", unitLabel: "Qty" },
    { name: "Instagram Posts", kind: "highlight", unitLabel: "Qty" },
    { name: "Same-Day Editing", kind: "video", unitLabel: "Qty" },
    { name: "Edited Photos", kind: "photo", unitLabel: "Qty" },
    { name: "Album", kind: "album", unitLabel: "Qty" },
    { name: "Raw Data", kind: "photo", unitLabel: "Qty" },
    { name: "AI Face Recognition Photos Link", kind: "photo", unitLabel: "Qty" },
  ];

  const iconForKind = (k: DeliverableKind) => {
    if (k === "video" || k === "highlight") return <Film className="h-4 w-4 text-violet-600 dark:text-violet-400" />;
    if (k === "album") return <BookOpen className="h-4 w-4 text-violet-600 dark:text-violet-400" />;
    if (k === "frame") return <Frame className="h-4 w-4 text-violet-600 dark:text-violet-400" />;
    return <ImageIcon className="h-4 w-4 text-violet-600 dark:text-violet-400" />;
  };

  return (
    <div className="space-y-6">
      {/* Quick Presets Bar */}
      <div className="omni-card rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-[15px] font-bold text-[var(--ink)] flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-400" />
            Quick Select Deliverables
          </h3>
          <span className="omni-tag-violet rounded-full px-3 py-1 text-[12px] font-semibold">
            {p.deliverables.length} Selected
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {quickPresets.map((qp) => {
            const active = p.deliverables.some((d) => d.name.toLowerCase() === qp.name.toLowerCase());
            return (
              <button
                key={qp.name}
                type="button"
                onClick={() => toggleCatalogItem(qp.name, qp.kind, qp.unitLabel)}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-[12.5px] font-semibold transition ${
                  active
                    ? "border-[#111318] bg-[#111318] text-white shadow-sm"
                    : "border-[var(--line)] bg-white/70 text-[var(--ink)] hover:border-violet-400 dark:bg-white/5"
                }`}
              >
                {active ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5 text-[var(--muted)]" />}
                {qp.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Deliverables List & Custom Deliverable Builder */}
      <div className="omni-card rounded-3xl p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-[var(--ink)] flex items-center gap-2">
            <Package className="h-4 w-4 text-violet-600 dark:text-violet-400" />
            Booking Deliverables ({p.deliverables.length})
          </h3>
        </div>

        {/* Add Custom Deliverable Row (Name + Price + Quantity + Due + Add) */}
        <div className="omni-well mb-5 grid grid-cols-1 gap-2 rounded-2xl p-3.5 md:grid-cols-12">
          <div className="md:col-span-5">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Deliverable name (e.g. Full Film, Instagram Reels)"
              className="h-9 w-full rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 text-[12.5px] text-[var(--ink)] outline-none focus:border-violet-500"
            />
          </div>
          <div className="md:col-span-2">
            <input
              type="number"
              min={0}
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value === "" ? "" : Math.max(0, Number(e.target.value) || 0))}
              placeholder="Price (₹)"
              className="h-9 w-full rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 text-[12.5px] text-[var(--ink)] outline-none focus:border-violet-500"
              title="Price"
            />
          </div>
          <div className="md:col-span-2">
            <input
              type="number"
              min={1}
              value={newUnits}
              onChange={(e) => setNewUnits(Math.max(1, Number(e.target.value) || 1))}
              placeholder="Quantity"
              className="h-9 w-full rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 text-[12.5px] text-[var(--ink)] outline-none focus:border-violet-500"
              title="Quantity"
            />
          </div>
          <div className="md:col-span-2">
            <input
              type="date"
              value={newDue}
              onChange={(e) => setNewDue(e.target.value)}
              className="h-9 w-full rounded-full border border-[var(--line)] bg-[var(--card)] px-3 text-[12px] text-[var(--ink)] outline-none focus:border-violet-500"
            />
          </div>
          <div className="md:col-span-1 flex items-center justify-end">
            <button
              type="button"
              onClick={addDeliverable}
              className="omni-btn-dark inline-flex h-9 w-full items-center justify-center gap-1 rounded-full px-3.5 text-[12px] font-semibold transition"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
        </div>

        {p.deliverables.length === 0 ? (
          <div className="omni-well rounded-2xl border border-dashed border-[var(--line)] py-10 text-center text-[13px] text-[var(--muted)]">
            No deliverables added yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {p.deliverables.map((d) => (
              <div
                key={d.id}
                className="omni-well flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 transition hover:border-violet-400/50"
              >
                <div className="flex items-center gap-3 min-w-[200px] flex-1">
                  <div className="omni-card flex h-9 w-9 items-center justify-center rounded-xl">
                    {iconForKind(d.kind)}
                  </div>
                  <div className="flex-1">
                    <input
                      value={d.name}
                      onChange={(e) => updateDeliverable(d.id, { name: e.target.value })}
                      className="w-full bg-transparent text-[13.5px] font-bold text-[var(--ink)] outline-none focus:underline"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex h-8 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--card)] px-3 text-[11.5px]">
                    <span className="text-[var(--muted)]">Price:</span>
                    <span className="text-[var(--muted)]">₹</span>
                    <input
                      type="number"
                      min={0}
                      value={d.price ?? ""}
                      placeholder="0"
                      onChange={(e) => updateDeliverable(d.id, { price: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-20 font-semibold text-[var(--ink)] outline-none bg-transparent tabular-nums"
                    />
                  </div>

                  <div className="flex h-8 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--card)] px-3 text-[11.5px]">
                    <span className="text-[var(--muted)]">Qty:</span>
                    <input
                      type="number"
                      min={1}
                      value={d.units}
                      onChange={(e) => updateDeliverable(d.id, { units: Math.max(1, Number(e.target.value) || 1) })}
                      className="w-12 font-semibold text-[var(--ink)] outline-none bg-transparent tabular-nums"
                    />
                  </div>

                  <div className="flex h-8 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--card)] px-3 text-[11.5px]">
                    <span className="text-[var(--muted)]">Due:</span>
                    <input
                      type="date"
                      value={d.due || ""}
                      onChange={(e) => updateDeliverable(d.id, { due: e.target.value })}
                      className="text-[var(--ink)] outline-none bg-transparent"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => removeDeliverable(d.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--card)] text-[var(--muted)] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
                    title="Remove Deliverable"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Extras & Add-ons Section */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-[15px] font-bold text-slate-900">Extras &amp; Add-Ons</h3>
            <p className="text-[12px] text-slate-500">
              Additional album sheets, drone add-ons, LED wall, live streaming, or travel charges added to the booking total.
            </p>
          </div>
          <div className="text-right">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Extras Total</div>
            <div className="text-[15px] font-bold text-[#6B4A3A]">
              {rupee(p.changes.reduce((sum, c) => sum + c.delta, 0))}
            </div>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E7D6C1]/80 bg-gradient-to-r from-slate-50/70 via-teal-50/25 to-teal-50/50 p-3.5">
          <input
            value={extraDesc}
            onChange={(e) => setExtraDesc(e.target.value)}
            placeholder="Extra item name (e.g. Drone Coverage, 10 Extra Album Sheets, LED Wall)"
            className="h-9 min-w-[240px] flex-1 rounded-full border border-slate-200/90 bg-white px-4 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
          />
          <input
            type="number"
            value={extraAmt}
            onChange={(e) => setExtraAmt(e.target.value === "" ? "" : Number(e.target.value))}
            placeholder="Amount ₹"
            className="h-9 w-36 rounded-full border border-slate-200/90 bg-white px-4 text-[12.5px] text-slate-800 outline-none focus:border-teal-500"
          />
          <button
            type="button"
            onClick={addExtra}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 px-4 text-[12.5px] font-semibold text-white shadow-sm hover:opacity-95"
          >
            <Plus className="h-3.5 w-3.5" /> Add Extra
          </button>
        </div>

        {p.changes.length === 0 ? (
          <div className="text-center py-4 text-[12.5px] text-slate-400">
            No extra add-ons added yet.
          </div>
        ) : (
          <div className="space-y-2">
            {p.changes.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between rounded-2xl border border-[#E7D6C1]/80 bg-gradient-to-r from-slate-50/70 via-teal-50/25 to-teal-50/50 px-4 py-2.5 text-[12.5px]"
              >
                <div>
                  <span className="font-semibold text-slate-800">{c.desc}</span>
                  <span className="ml-2 text-[11.5px] text-slate-400">· Added {c.date}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-slate-900">{rupee(c.delta)}</span>
                  <button
                    type="button"
                    onClick={() => removeExtra(c.id)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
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


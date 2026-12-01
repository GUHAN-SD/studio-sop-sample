"use client";
import { useState, useEffect } from "react";
import { useStore } from "@/lib/store";
import { uid, rupee } from "@/lib/format";
import type { DeliverableKind, Member, Project, Task, TaskStatus } from "@/lib/types";
import { CheckCircle2, Pencil, Trash2, UserPlus, Plus, Minus } from "lucide-react";

const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: "to_edit", label: "To Do" },
  { value: "editing", label: "In Progress" },
  { value: "ready", label: "Internal Review" },
  { value: "changes", label: "Changes Requested" },
  { value: "done", label: "Ready for Delivery" },
];

function formatDueLabel(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d.getTime())) return "";
  return `Due ${d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
}

function isFreelancerMember(m: Member): boolean {
  return m.external === true || m.accessRole === "freelancer";
}

interface TaskGroup {
  key: string;
  title: string;
  kind: DeliverableKind;
  due?: string;
  deliverableId?: string;
  tasks: Task[];
}

export function PostProductionTab({ project: p }: { project: Project }) {
  const s = useStore();

  // In-house & Freelancer checkbox filter
  const [showInHouse, setShowInHouse] = useState<boolean>(true);
  const [showFreelancer, setShowFreelancer] = useState<boolean>(true);

  // Draft state for unassigned slots: taskId -> { editorId, customName, customExternal, fee }
  const [drafts, setDrafts] = useState<
    Record<string, { editorId: string; customName: string; customExternal: boolean; fee: string }>
  >({});
  // Inline editing for assigned tasks: taskId -> { editorId, fee }
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editMemberDraft, setEditMemberDraft] = useState<string>("");
  const [editCustomName, setEditCustomName] = useState<string>("");
  const [editCustomExternal, setEditCustomExternal] = useState<boolean>(true);
  const [feeDraft, setFeeDraft] = useState<string>("");

  // Add new post-production task state
  const [newTaskPreset, setNewTaskPreset] = useState<string>("Candid Teaser");
  const [newTaskTitle, setNewTaskTitle] = useState("Candid Teaser");
  const [newTaskKind, setNewTaskKind] = useState<DeliverableKind>("highlight");

  const projectTasks = s.tasks.filter((t) => t.projectId === p.id);

  // Auto-seed default "Full Film" & "Instagram Reels" (or sync from p.deliverables) if no tasks exist yet for this booking
  useEffect(() => {
    if (projectTasks.length > 0) return;
    if (p.deliverables.length > 0) {
      p.deliverables.forEach((d) => {
        s.upsert("tasks", {
          id: uid("t"),
          projectId: p.id,
          deliverableId: d.id,
          title: d.name,
          kind: d.kind,
          status: "to_edit",
          due: d.due || p.expectedDelivery || undefined,
          unitsTotal: d.units || 1,
          unitLabel: d.unitLabel || "Item",
          unitsDone: [],
          approvedUnits: [],
          version: 1,
          payout: 0,
        });
      });
    } else {
      s.upsert("tasks", {
        id: uid("t"),
        projectId: p.id,
        title: "Full Film",
        kind: "video",
        status: "to_edit",
        due: p.expectedDelivery || "2026-10-31",
        unitsTotal: 1,
        unitLabel: "Film",
        unitsDone: [],
        approvedUnits: [],
        version: 1,
        payout: 0,
      });
      s.upsert("tasks", {
        id: uid("t"),
        projectId: p.id,
        title: "Instagram Reels",
        kind: "highlight",
        status: "to_edit",
        due: undefined,
        unitsTotal: 1,
        unitLabel: "Reel",
        unitsDone: [],
        approvedUnits: [],
        version: 1,
        payout: 0,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id, projectTasks.length]);

  const teamMembers = s.members.filter((m) => m.status !== "inactive");

  const filteredMembers = teamMembers.filter((m) => {
    const free = isFreelancerMember(m);
    if (showInHouse && showFreelancer) return true;
    if (showInHouse && !showFreelancer) return !free;
    if (!showInHouse && showFreelancer) return free;
    return false;
  });

  // Group tasks by title so Quantity (Qty - 1 +) works just like Crew Scheduling
  const taskGroups: TaskGroup[] = (() => {
    const groups: TaskGroup[] = [];
    for (const t of projectTasks) {
      const key = t.title.trim().toLowerCase();
      const existing = groups.find((g) => g.key === key);
      if (existing) {
        existing.tasks.push(t);
        if (!existing.due && t.due) existing.due = t.due;
      } else {
        groups.push({
          key,
          title: t.title,
          kind: t.kind,
          due: t.due,
          deliverableId: t.deliverableId,
          tasks: [t],
        });
      }
    }
    return groups;
  })();

  const changeGroupQuantity = (group: TaskGroup, delta: 1 | -1) => {
    if (delta === 1) {
      const base = group.tasks[0];
      s.upsert("tasks", {
        id: uid("t"),
        projectId: p.id,
        deliverableId: group.deliverableId,
        title: group.title,
        kind: group.kind,
        status: "to_edit",
        due: group.due || p.expectedDelivery || undefined,
        unitsTotal: base?.unitsTotal || 1,
        unitLabel: base?.unitLabel || "Item",
        unitsDone: [],
        approvedUnits: [],
        version: 1,
        payout: 0,
      });
    } else if (delta === -1 && group.tasks.length > 1) {
      // Remove an unassigned task slot first, else the last slot in the group
      const unassigned = [...group.tasks].reverse().find((t) => !t.editorId);
      const target = unassigned ?? group.tasks[group.tasks.length - 1];
      s.remove("tasks", target.id);
    }
  };

  const updateGroupDueDate = (group: TaskGroup, newDue: string) => {
    group.tasks.forEach((t) => {
      s.patch("tasks", t.id, { due: newDue });
    });
  };

  const getDraft = (taskId: string) =>
    drafts[taskId] ?? { editorId: "", customName: "", customExternal: true, fee: "" };
  const setDraft = (
    taskId: string,
    patch: Partial<{ editorId: string; customName: string; customExternal: boolean; fee: string }>
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [taskId]: { ...getDraft(taskId), ...patch },
    }));
  };

  const handleAssignTask = (task: Task) => {
    const d = getDraft(task.id);
    if (!d.editorId) return;
    let resolvedEditorId = d.editorId;
    if (d.editorId === "__custom__") {
      if (!d.customName.trim()) return;
      const newId = uid("m");
      const customFee = Number(d.fee) || 4000;
      const isExternal = showFreelancer && !showInHouse ? true : !showInHouse && !showFreelancer ? true : showFreelancer;
      const newMem: Member = {
        id: newId,
        name: d.customName.trim(),
        phone: "",
        type: "production",
        roleLabel: `${task.title} Editor`,
        accessRole: isExternal ? "freelancer" : "post",
        status: "active",
        external: isExternal,
        isCrew: false,
        isEditor: true,
        capacity: 2,
        crewRoleIds: [],
        postAmount: customFee,
      };
      s.upsert("members", newMem);
      resolvedEditorId = newId;
    }
    s.patch("tasks", task.id, {
      editorId: resolvedEditorId,
      payout: Number(d.fee) || 0,
      status: task.status === "upcoming" ? "to_edit" : task.status,
    });
    setDraft(task.id, { editorId: "", customName: "", fee: "" });
  };

  const handleUnassignTask = (task: Task, groupQty: number) => {
    s.patch("tasks", task.id, {
      editorId: undefined,
      payout: 0,
      status: "to_edit",
    });
  };

  const handleSaveEdit = (taskId: string) => {
    let resolvedEditorId = editMemberDraft;
    if (editMemberDraft === "__custom__") {
      if (!editCustomName.trim()) return;
      const newId = uid("m");
      const customFee = Math.max(0, Number(feeDraft) || 4000);
      const isExternal = showFreelancer && !showInHouse ? true : !showInHouse && !showFreelancer ? true : showFreelancer;
      const newMem: Member = {
        id: newId,
        name: editCustomName.trim(),
        phone: "",
        type: "production",
        roleLabel: "Editor",
        accessRole: isExternal ? "freelancer" : "post",
        status: "active",
        external: isExternal,
        isCrew: false,
        isEditor: true,
        capacity: 2,
        crewRoleIds: [],
        postAmount: customFee,
      };
      s.upsert("members", newMem);
      resolvedEditorId = newId;
    }
    s.patch("tasks", taskId, {
      ...(resolvedEditorId ? { editorId: resolvedEditorId } : {}),
      payout: Math.max(0, Number(feeDraft) || 0),
    });
    setEditCustomName("");
    setEditingTaskId(null);
  };

  const handleAddCustomTask = () => {
    const resolvedTitle =
      newTaskPreset === "__custom__" ? newTaskTitle.trim() : newTaskPreset || newTaskTitle.trim();
    if (!resolvedTitle) return;
    s.upsert("tasks", {
      id: uid("t"),
      projectId: p.id,
      title: resolvedTitle,
      kind: newTaskKind,
      status: "to_edit",
      due: p.expectedDelivery || undefined,
      unitsTotal: 1,
      unitLabel: "Item",
      unitsDone: [],
      approvedUnits: [],
      version: 1,
      payout: 0,
    });
    if (newTaskPreset === "__custom__") setNewTaskTitle("");
  };

  return (
    <div className="bg-transparent space-y-5">
      {taskGroups.map((group) => {
        const qty = group.tasks.length;
        const assignedTasks = group.tasks.filter((t) => !!t.editorId);
        const filledCount = assignedTasks.length;
        const allAssigned = qty > 0 && filledCount === qty;

        return (
          <div
            key={group.key}
            className="rounded-3xl border border-black/[0.06] bg-white p-5 shadow-[0_10px_28px_-14px_rgba(17,19,24,0.1)] transition space-y-4 dark:border-white/10 dark:bg-[#171B26]"
          >
            {/* Card Header: Deliverable Name + filled count on left, Qty Stepper + Status Pill on right */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] font-bold text-[var(--ink)]">
                  {group.title}
                </h3>
                <span className="text-[12.5px] text-[var(--muted)]">
                  · {filledCount}/{qty} filled
                </span>
              </div>

              {/* Right Side: Qty Stepper Button + Assigned Status Badge */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="omni-pill inline-flex h-9 items-center gap-1.5 rounded-full px-2.5">
                  <span className="pl-1 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    Qty
                  </span>
                  <button
                    type="button"
                    disabled={qty <= 1}
                    onClick={() => changeGroupQuantity(group, -1)}
                    className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] transition hover:border-violet-400 hover:text-violet-600 disabled:opacity-35"
                    title="Decrease quantity"
                  >
                    <Minus className="h-3 w-3 stroke-[2.5]" />
                  </button>
                  <span className="min-w-[20px] text-center text-[13px] font-bold text-[var(--ink)] tabular-nums">
                    {qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => changeGroupQuantity(group, 1)}
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-[#111318] text-white transition hover:bg-violet-600"
                    title="Increase quantity to assign extra team member"
                  >
                    <Plus className="h-3 w-3 stroke-[2.5]" />
                  </button>
                </div>

                {allAssigned ? (
                  <span className="omni-tag-mint inline-flex h-9 items-center gap-1 rounded-full px-3.5 text-[12px] font-bold">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Assigned
                  </span>
                ) : filledCount > 0 ? (
                  <span className="omni-tag-amber inline-flex h-9 items-center rounded-full px-3.5 text-[12px] font-bold">
                    {filledCount} / {qty} Assigned
                  </span>
                ) : (
                  <span className="omni-tag-orchid inline-flex h-9 items-center rounded-full px-3.5 text-[12px] font-bold">
                    Not assigned
                  </span>
                )}
              </div>
            </div>

            {/* Due Date Row */}
            <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
              <span className="font-medium text-[var(--muted)]">Due date</span>
              <input
                type="date"
                value={group.due || ""}
                onChange={(e) => updateGroupDueDate(group, e.target.value)}
                className="rounded-full border border-[var(--line)] bg-[var(--card)] px-4 py-1.5 text-[12.5px] font-medium text-[var(--ink)] outline-none focus:border-violet-500"
              />
              {group.due && (
                <span className="text-[12px] text-[var(--muted)]">
                  {formatDueLabel(group.due)}
                </span>
              )}
            </div>

            {/* Slots List inside this Post-Production Deliverable Group */}
            <div className="space-y-2">
              {group.tasks.map((task, slotIdx) => {
                const isAssigned = !!task.editorId;
                const editor = s.members.find((m) => m.id === task.editorId);
                const draft = getDraft(task.id);

                if (isAssigned) {
                  const isFree = editor ? isFreelancerMember(editor) : false;
                  return (
                    <div
                      key={task.id}
                      className="omni-card rounded-2xl p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {qty > 1 && (
                            <span className="omni-tag-violet rounded-full px-2 py-0.5 text-[10px] font-bold">
                              Member #{slotIdx + 1}
                            </span>
                          )}
                          <span className="text-[13px] font-bold text-[var(--ink)]">
                            {editor?.name || "Assigned Editor"}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              isFree ? "omni-tag-amber" : "omni-tag-mint"
                            }`}
                          >
                            {isFree ? "Freelancer" : "In-house"}
                          </span>
                          <span className="text-[11.5px] text-[var(--muted)]">
                            {editor?.roleLabel?.toLowerCase() || "editor"}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="omni-pill inline-flex h-7.5 items-center rounded-full px-3 text-[11.5px] font-bold text-[var(--ink)] tabular-nums">
                            {rupee(task.payout ?? 0)}
                          </span>

                          {/* Status Dropdown */}
                          <select
                            value={
                              STATUS_OPTIONS.some((o) => o.value === task.status)
                                ? task.status
                                : "to_edit"
                            }
                            onChange={(e) =>
                              s.setTaskStatus(task.id, e.target.value as TaskStatus)
                            }
                            className="h-7.5 rounded-full border border-[var(--line)] bg-[var(--card)] px-3 text-[11.5px] font-semibold text-[var(--ink)] outline-none focus:border-violet-500"
                          >
                            {STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          {/* Edit Button */}
                          <button
                            type="button"
                            onClick={() => {
                              if (editingTaskId === task.id) {
                                setEditingTaskId(null);
                              } else {
                                setEditingTaskId(task.id);
                                setEditMemberDraft(task.editorId || "");
                                setFeeDraft(String(task.payout ?? 0));
                              }
                            }}
                            className="omni-btn-ghost inline-flex h-7.5 items-center gap-1 rounded-full px-3 text-[11px] font-semibold transition"
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </button>

                          {/* Remove / Unassign Button */}
                          <button
                            type="button"
                            onClick={() => {
                              handleUnassignTask(task, qty);
                              if (editingTaskId === task.id) setEditingTaskId(null);
                            }}
                            className="inline-flex h-7.5 items-center gap-1 rounded-full border border-rose-200 bg-rose-50/80 px-3 text-[11px] font-semibold text-rose-600 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                            title="Remove member"
                          >
                            <Trash2 className="h-3 w-3" /> Remove
                          </button>
                        </div>
                      </div>

                      {editingTaskId === task.id && (
                        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-violet-300/70 bg-violet-50/40 p-2.5 dark:border-violet-500/30 dark:bg-violet-500/10">
                          <select
                            value={editMemberDraft}
                            onChange={(e) => setEditMemberDraft(e.target.value)}
                            className="h-8.5 w-52 sm:w-60 rounded-full border border-[var(--line)] bg-[var(--card)] px-3 text-[11.5px] text-[var(--ink)] outline-none focus:border-violet-500"
                          >
                            {filteredMembers.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name} [{isFreelancerMember(m) ? "Freelancer" : "In-house"}] · {m.roleLabel}
                              </option>
                            ))}
                            <option value="__custom__">+ Other / Custom (Type Member Name)</option>
                          </select>
                          {editMemberDraft === "__custom__" && (
                            <input
                              value={editCustomName}
                              onChange={(e) => setEditCustomName(e.target.value)}
                              placeholder="Type custom member name..."
                              className="h-8.5 w-44 sm:w-52 rounded-full border border-violet-400 bg-[var(--card)] px-3 text-[11.5px] font-medium text-[var(--ink)] outline-none focus:border-violet-500"
                            />
                          )}
                          <input
                            type="number"
                            value={feeDraft}
                            onChange={(e) => setFeeDraft(e.target.value)}
                            placeholder="Fee ₹"
                            className="h-8.5 w-24 rounded-full border border-[var(--line)] bg-[var(--card)] px-3 text-[11.5px] font-bold text-[var(--ink)] outline-none focus:border-violet-500"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(task.id)}
                            disabled={editMemberDraft === "__custom__" && !editCustomName.trim()}
                            className="h-8.5 rounded-full bg-violet-600 px-4 text-[11.5px] font-semibold text-white transition hover:bg-violet-700 disabled:opacity-40"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTaskId(null)}
                            className="omni-btn-ghost h-8.5 rounded-full px-3.5 text-[11.5px]"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      {/* Compact Note input inside assigned card */}
                      <input
                        value={task.internalNote || ""}
                        onChange={(e) =>
                          s.patch("tasks", task.id, { internalNote: e.target.value })
                        }
                        placeholder="Note - what needs to be done (optional)"
                        className="h-8 w-full max-w-md rounded-full border border-[var(--line)] bg-[var(--field)] px-3.5 text-[11.5px] text-[var(--ink)] outline-none focus:border-violet-500 focus:bg-[var(--card)]"
                      />
                    </div>
                  );
                }

                // Unassigned Slot UI
                return (
                  <div
                    key={task.id}
                    className="omni-card rounded-2xl p-3 space-y-2.5"
                  >
                    {/* In-house & Freelancer Checkboxes */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-3">
                        {qty > 1 && (
                          <span className="omni-tag-violet rounded-full px-2 py-0.5 text-[10px] font-bold">
                            Member #{slotIdx + 1}
                          </span>
                        )}
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] font-bold text-[var(--ink)] select-none">
                          <input
                            type="checkbox"
                            checked={showInHouse}
                            onChange={(e) => setShowInHouse(e.target.checked)}
                            className="h-3.5 w-3.5 rounded accent-violet-600"
                          />
                          <span>In-house</span>
                        </label>

                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] font-bold text-[var(--ink)] select-none">
                          <input
                            type="checkbox"
                            checked={showFreelancer}
                            onChange={(e) => setShowFreelancer(e.target.checked)}
                            className="h-3.5 w-3.5 rounded accent-violet-600"
                          />
                          <span>Freelancer</span>
                        </label>
                      </div>
                    </div>

                    {/* Compact Select Member + Fee + Assign + Note Row */}
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={draft.editorId}
                        onChange={(e) => {
                          const mId = e.target.value;
                          const mem = teamMembers.find((m) => m.id === mId);
                          setDraft(task.id, {
                            editorId: mId,
                            fee: draft.fee || (mem?.postAmount ? String(mem.postAmount) : ""),
                          });
                        }}
                        className="h-9 w-52 sm:w-60 rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 text-[12px] text-[var(--ink)] outline-none focus:border-violet-500"
                      >
                        <option value="">Select team member</option>
                        {filteredMembers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} [{isFreelancerMember(m) ? "Freelancer" : "In-house"}] · {m.roleLabel}
                          </option>
                        ))}
                        <option value="__custom__">+ Other / Custom (Type Member Name)</option>
                      </select>

                      {draft.editorId === "__custom__" && (
                        <input
                          value={draft.customName}
                          onChange={(e) => setDraft(task.id, { customName: e.target.value })}
                          placeholder="Type custom member name..."
                          className="h-9 w-44 sm:w-52 rounded-full border border-violet-400 bg-[var(--card)] px-3.5 text-[12px] font-medium text-[var(--ink)] outline-none focus:border-violet-500"
                        />
                      )}

                      <input
                        type="number"
                        value={draft.fee}
                        onChange={(e) => setDraft(task.id, { fee: e.target.value })}
                        placeholder="Fee ₹"
                        className="h-9 w-24 rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 text-[12px] text-[var(--ink)] outline-none focus:border-violet-500"
                      />

                      <button
                        type="button"
                        onClick={() => handleAssignTask(task)}
                        disabled={!draft.editorId || (draft.editorId === "__custom__" && !draft.customName.trim())}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-violet-600 px-4 text-[12px] font-bold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-40"
                      >
                        <UserPlus className="h-3.5 w-3.5" /> Assign
                      </button>

                      <input
                        value={task.internalNote || ""}
                        onChange={(e) =>
                          s.patch("tasks", task.id, { internalNote: e.target.value })
                        }
                        placeholder="Note - what needs to be done (optional)"
                        className="h-9 w-56 sm:w-64 rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 text-[12px] text-[var(--ink)] outline-none focus:border-violet-500"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Add Another Post-Production Deliverable Card */}
      <div className="omni-well flex flex-wrap items-center gap-2.5 rounded-2xl border border-dashed border-[var(--line)] p-3.5">
        <select
          value={newTaskPreset}
          onChange={(e) => {
            const val = e.target.value;
            setNewTaskPreset(val);
            if (val !== "__custom__") setNewTaskTitle(val);
            else setNewTaskTitle("");
          }}
          className="h-9.5 rounded-full border border-[var(--line)] bg-[var(--card)] px-4 text-[12.5px] font-medium text-[var(--ink)] outline-none focus:border-violet-500"
        >
          <option value="Full Film">Full Film</option>
          <option value="Instagram Reels">Instagram Reels</option>
          <option value="Candid Teaser">Candid Teaser</option>
          <option value="Wedding Album">Wedding Album</option>
          <option value="Edited Photos Batch">Edited Photos Batch</option>
          <option value="Photo Frame">Photo Frame</option>
          <option value="__custom__">+ Other / Custom Item (Type)</option>
        </select>
        {newTaskPreset === "__custom__" && (
          <input
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="Type custom post-production item name..."
            className="h-9.5 min-w-[220px] flex-1 rounded-full border border-violet-400 bg-[var(--card)] px-4 text-[12.5px] text-[var(--ink)] outline-none focus:border-violet-500"
          />
        )}
        <select
          value={newTaskKind}
          onChange={(e) => setNewTaskKind(e.target.value as DeliverableKind)}
          className="h-9.5 rounded-full border border-[var(--line)] bg-[var(--card)] px-4 text-[12.5px] text-[var(--ink)] outline-none focus:border-violet-500"
        >
          <option value="video">Full Film / Video</option>
          <option value="highlight">Reels / Teaser</option>
          <option value="photo">Photos Batch</option>
          <option value="album">Album Design</option>
          <option value="frame">Frame / Print</option>
        </select>
        <button
          type="button"
          onClick={handleAddCustomTask}
          disabled={newTaskPreset === "__custom__" && !newTaskTitle.trim()}
          className="omni-btn-dark inline-flex h-9.5 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-bold transition disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" /> Add Item
        </button>
      </div>
    </div>
  );
}

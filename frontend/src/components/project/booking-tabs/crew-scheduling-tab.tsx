"use client";
import { useState } from "react";
import { useStore, availability, isMemberQualifiedForRole } from "@/lib/store";
import { uid, rupee } from "@/lib/format";
import type { CrewSlot, Member, Project, ProjectEvent } from "@/lib/types";
import { UserPlus, Plus, Minus, Trash2, Sparkles, Check, X, MapPin, Clock, Pencil } from "lucide-react";

function formatDayDate(iso?: string) {
  if (!iso) return "Date not set";
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function isFreelancerMember(m: Member): boolean {
  return m.external === true || m.accessRole === "freelancer";
}

interface RoleGroup {
  key: string;
  roleId: string;
  roleLabel: string;
  slots: CrewSlot[];
}

export function CrewSchedulingTab({ project: p }: { project: Project }) {
  const s = useStore();

  // In-house & Freelancer checkbox filter (default: both checked so user can untick/tick either)
  const [showInHouse, setShowInHouse] = useState<boolean>(true);
  const [showFreelancer, setShowFreelancer] = useState<boolean>(true);
  const [strictRoleMatch, setStrictRoleMatch] = useState<boolean>(true);

  // Which role group is currently open for assigning: `${ev.id}::${group.key}`
  const [openGroupKey, setOpenGroupKey] = useState<string | null>(null);
  const [targetSlotId, setTargetSlotId] = useState<string | null>(null);
  const [pickMemberId, setPickMemberId] = useState<string>("");
  const [pickCustomName, setPickCustomName] = useState<string>("");
  const [pickCustomExternal, setPickCustomExternal] = useState<boolean>(true);
  const [pickFee, setPickFee] = useState<string>("");

  // Per-event Extra Crew form state
  const [extraOpenForEvent, setExtraOpenForEvent] = useState<Record<string, boolean>>({});
  const [editingExtra, setEditingExtra] = useState<{
    evId: string;
    slotId: string;
    memberId: string;
    role: string;
    dayType: "full" | "half";
    fee: string;
  } | null>(null);
  const [extraForms, setExtraForms] = useState<
    Record<
      string,
      {
        memberId: string;
        customMemberName: string;
        customMemberExternal: boolean;
        rolePreset: string;
        role: string;
        dayType: "full" | "half";
        fee: string;
      }
    >
  >({});

  // Add role slot selector per event
  const [addingRoleForEvent, setAddingRoleForEvent] = useState<string | null>(null);
  const [newRoleId, setNewRoleId] = useState<string>(s.crewRoles[0]?.id || "cr_tp");
  const [newCustomRoleName, setNewCustomRoleName] = useState<string>("");

  const EXTRA_ROLE_PRESETS = [
    "Light Assistant / Helper",
    "Drone Operator",
    "LED Wall Tech",
    "Live Stream Tech",
    "Gimbal Assistant",
    "Jimmy Jib / Crane Operator",
  ];

  const activeMembers = s.members.filter((m) => m.status !== "inactive");

  // Filter members by In-house & Freelancer checkboxes
  const filterByTeamType = (list: Member[]) => {
    return list.filter((m) => {
      const free = isFreelancerMember(m);
      if (showInHouse && showFreelancer) return true;
      if (showInHouse && !showFreelancer) return !free;
      if (!showInHouse && showFreelancer) return free;
      return false; // neither checked
    });
  };

  const getExtraForm = (evId: string) =>
    extraForms[evId] ?? {
      memberId: "",
      customMemberName: "",
      customMemberExternal: true,
      rolePreset: "Light Assistant / Helper",
      role: "Light Assistant / Helper",
      dayType: "full",
      fee: "",
    };

  const setExtraForm = (
    evId: string,
    patch: Partial<{
      memberId: string;
      customMemberName: string;
      customMemberExternal: boolean;
      rolePreset: string;
      role: string;
      dayType: "full" | "half";
      fee: string;
    }>
  ) => {
    setExtraForms((prev) => ({
      ...prev,
      [evId]: { ...getExtraForm(evId), ...patch },
    }));
  };

  const roleNameOf = (slot: CrewSlot) => {
    if (slot.customRole) return slot.customRole;
    return s.crewRoles.find((r) => r.id === slot.roleId)?.name ?? "Photography / Video";
  };

  // Group regular slots by role so Quantity (e.g. Traditional Photography Qty 2 -> 0/2 filled) works seamlessly
  const groupRegularSlots = (slots: CrewSlot[]): RoleGroup[] => {
    const groups: RoleGroup[] = [];
    for (const sl of slots) {
      const label = roleNameOf(sl);
      const key = `${sl.roleId || "custom"}::${label.toLowerCase()}`;
      const existing = groups.find((g) => g.key === key);
      if (existing) {
        existing.slots.push(sl);
      } else {
        groups.push({
          key,
          roleId: sl.roleId,
          roleLabel: label,
          slots: [sl],
        });
      }
    }
    return groups;
  };

  // Change quantity for a role group (+1 adds a slot, -1 removes an empty or last slot)
  const changeRoleQuantity = (ev: ProjectEvent, group: RoleGroup, delta: 1 | -1) => {
    s.patchProject(p.id, (proj) => {
      const targetEv = proj.events.find((e) => e.id === ev.id);
      if (!targetEv) return;

      if (delta === 1) {
        const defaultPayout =
          s.crewRoles.find((r) => r.id === group.roleId)?.payout ??
          group.slots[0]?.payout ??
          6000;
        const newSlot: CrewSlot = {
          id: uid("sl"),
          roleId: group.roleId,
          customRole: group.roleLabel,
          status: "empty",
          payout: defaultPayout,
          advance: 0,
          dayType: group.slots[0]?.dayType ?? "full",
        };
        targetEv.slots.push(newSlot);
      } else if (delta === -1 && group.slots.length > 1) {
        // Prefer removing an unassigned slot from this group first
        const emptySlot = [...group.slots].reverse().find((sl) => !sl.memberId);
        const toRemoveId = emptySlot ? emptySlot.id : group.slots[group.slots.length - 1].id;
        targetEv.slots = targetEv.slots.filter((sl) => sl.id !== toRemoveId);
      }

      // Sync coverage line qty if present
      if (targetEv.coverage) {
        const cov = targetEv.coverage.find(
          (c) =>
            c.roleId === group.roleId ||
            (c.custom && c.custom.toLowerCase() === group.roleLabel.toLowerCase())
        );
        if (cov) {
          cov.qty = Math.max(1, (cov.qty || group.slots.length) + delta);
        }
      }
    });
  };

  const openGroupAssign = (ev: ProjectEvent, group: RoleGroup, specificSlot?: CrewSlot) => {
    const gk = `${ev.id}::${group.key}`;
    if (openGroupKey === gk && !specificSlot) {
      setOpenGroupKey(null);
      setTargetSlotId(null);
      return;
    }
    const emptySlot = specificSlot ?? group.slots.find((sl) => !sl.memberId);
    setOpenGroupKey(gk);
    setTargetSlotId(emptySlot?.id ?? null); // if null, confirming will auto-increment quantity and assign!
    setPickMemberId(specificSlot?.memberId || "");
    const defaultRate =
      s.crewRoles.find((r) => r.id === group.roleId)?.payout ??
      group.slots[0]?.payout ??
      6000;
    setPickFee(String(specificSlot?.payout || defaultRate || ""));
  };

  const confirmGroupAssign = (ev: ProjectEvent, group: RoleGroup, memberIdOverride?: string) => {
    let chosenMemberId = memberIdOverride || pickMemberId;
    if (!chosenMemberId) return;

    const defaultRate =
      s.crewRoles.find((r) => r.id === group.roleId)?.payout ??
      group.slots[0]?.payout ??
      6000;

    if (chosenMemberId === "__custom__") {
      if (!pickCustomName.trim()) return;
      const newId = uid("m");
      const customFee = Number(pickFee) || defaultRate;
      const isExternal = showFreelancer && !showInHouse ? true : !showInHouse && !showFreelancer ? true : showFreelancer;
      const newMember: Member = {
        id: newId,
        name: pickCustomName.trim(),
        phone: "",
        type: "production",
        roleLabel: group.roleLabel,
        accessRole: isExternal ? "freelancer" : "crew",
        status: "active",
        external: isExternal,
        isCrew: true,
        isEditor: false,
        capacity: 1,
        crewRoleIds: group.roleId ? [group.roleId] : [],
        payoutFull: customFee,
        payoutSingle: Math.round(customFee * 0.6),
      };
      s.upsert("members", newMember);
      chosenMemberId = newId;
    }

    const member = s.members.find((m) => m.id === chosenMemberId);
    const feeNum =
      Number(pickFee) ||
      member?.payoutFull ||
      defaultRate;

    s.patchProject(p.id, (proj) => {
      const targetEv = proj.events.find((e) => e.id === ev.id);
      if (!targetEv) return;

      // Find an existing target slot or empty slot in this role group
      let slot =
        (targetSlotId ? targetEv.slots.find((sl) => sl.id === targetSlotId) : undefined) ??
        targetEv.slots.find(
          (sl) =>
            !sl.isExtra &&
            !sl.memberId &&
            (sl.roleId === group.roleId ||
              (sl.customRole ?? "").toLowerCase() === group.roleLabel.toLowerCase())
        );

      // If all existing slots for this role are already filled, automatically add +1 quantity slot and assign!
      if (!slot) {
        slot = {
          id: uid("sl"),
          roleId: group.roleId,
          customRole: group.roleLabel,
          memberId: chosenMemberId,
          status: "accepted",
          payout: feeNum,
          advance: 0,
          dayType: group.slots[0]?.dayType ?? "full",
        };
        targetEv.slots.push(slot);
        if (targetEv.coverage) {
          const cov = targetEv.coverage.find((c) => c.roleId === group.roleId);
          if (cov) cov.qty = (cov.qty || group.slots.length) + 1;
        }
      } else {
        slot.memberId = chosenMemberId;
        slot.payout = feeNum;
        slot.status = "accepted";
      }
    });

    setPickMemberId("");
    setPickCustomName("");
    // Keep drawer open if there are still more unfilled slots in this quantity!
    const remainingEmpty =
      group.slots.filter((sl) => !sl.memberId && sl.id !== targetSlotId).length - 1;
    if (remainingEmpty <= 0) {
      setOpenGroupKey(null);
      setTargetSlotId(null);
    } else {
      setTargetSlotId(null);
    }
  };

  const saveEditExtraCrew = () => {
    if (!editingExtra) return;
    s.patchProject(p.id, (proj) => {
      const targetEv = proj.events.find((e) => e.id === editingExtra.evId);
      const slot = targetEv?.slots.find((sl) => sl.id === editingExtra.slotId);
      if (!slot) return;
      slot.memberId = editingExtra.memberId || undefined;
      slot.customRole = editingExtra.role.trim() || "Helper";
      slot.dayType = editingExtra.dayType;
      slot.payout = Math.max(0, Number(editingExtra.fee) || 0);
      slot.status = editingExtra.memberId ? "accepted" : "empty";
    });
    setEditingExtra(null);
  };

  const deleteExtraCrew = (evId: string, slotId: string) => {
    s.patchProject(p.id, (proj) => {
      const targetEv = proj.events.find((e) => e.id === evId);
      if (!targetEv) return;
      targetEv.slots = targetEv.slots.filter((sl) => sl.id !== slotId);
    });
    if (editingExtra?.slotId === slotId) setEditingExtra(null);
  };

  const unassignSlot = (evId: string, slotId: string) => {
    s.patchProject(p.id, (proj) => {
      const targetEv = proj.events.find((e) => e.id === evId);
      const targetSlot = targetEv?.slots.find((sl) => sl.id === slotId);
      if (targetSlot) {
        targetSlot.memberId = undefined;
        targetSlot.status = "empty";
      }
    });
  };

  const addExtraCrew = (evId: string) => {
    const f = getExtraForm(evId);
    const resolvedRole =
      f.rolePreset === "__custom__" ? f.role.trim() || "Custom Extra Crew" : f.rolePreset || f.role.trim() || "Helper";
    if (!f.memberId && !resolvedRole) return;

    let resolvedMemberId = f.memberId;
    if (f.memberId === "__custom__") {
      if (!f.customMemberName.trim()) return;
      const newId = uid("m");
      const customFee = Number(f.fee) || 1500;
      const isExternal = showFreelancer && !showInHouse ? true : !showInHouse && !showFreelancer ? true : showFreelancer;
      const newMem: Member = {
        id: newId,
        name: f.customMemberName.trim(),
        phone: "",
        type: "production",
        roleLabel: resolvedRole,
        accessRole: isExternal ? "freelancer" : "crew",
        status: "active",
        external: isExternal,
        isCrew: true,
        isEditor: false,
        capacity: 1,
        crewRoleIds: ["cr_asst"],
        payoutFull: customFee,
        payoutSingle: Math.round(customFee * 0.6),
      };
      s.upsert("members", newMem);
      resolvedMemberId = newId;
    }

    const member = activeMembers.find((m) => m.id === resolvedMemberId);
    const feeNum =
      Number(f.fee) ||
      (f.dayType === "half" ? member?.payoutSingle : member?.payoutFull) ||
      1500;

    s.patchProject(p.id, (proj) => {
      const targetEv = proj.events.find((e) => e.id === evId);
      if (!targetEv) return;
      targetEv.slots.push({
        id: uid("sl"),
        roleId: "cr_asst",
        customRole: resolvedRole,
        memberId: resolvedMemberId || undefined,
        status: resolvedMemberId ? "accepted" : "empty",
        payout: feeNum,
        advance: 0,
        dayType: f.dayType,
        isExtra: true,
      });
    });

    setExtraForm(evId, {
      memberId: "",
      customMemberName: "",
      rolePreset: "Light Assistant / Helper",
      role: "Light Assistant / Helper",
      dayType: "full",
      fee: "",
    });
  };

  const addRegularRoleSlot = (evId: string) => {
    const isCustom = newRoleId === "__custom__";
    if (isCustom && !newCustomRoleName.trim()) return;
    const role = isCustom ? undefined : s.crewRoles.find((r) => r.id === newRoleId);
    const customLabel = isCustom ? newCustomRoleName.trim() : role?.name || "Custom Crew Role";
    const resolvedRoleId = isCustom ? `cr_custom_${uid("r")}` : newRoleId;

    s.patchProject(p.id, (proj) => {
      const targetEv = proj.events.find((e) => e.id === evId);
      if (!targetEv) return;
      targetEv.slots.push({
        id: uid("sl"),
        roleId: resolvedRoleId,
        customRole: customLabel,
        status: "empty",
        payout: role?.payout ?? 6000,
        advance: 0,
        dayType: "full",
      });
    });
    setNewCustomRoleName("");
    setAddingRoleForEvent(null);
  };

  const handleAutoAssignDay = (evId: string) => {
    const picks = s.autoAssign(p.id, evId);
    if (Object.keys(picks).length > 0) {
      s.applyAssignments(p.id, evId, picks);
    }
  };

  if (p.events.length === 0) {
    return (
      <div className="rounded-3xl border border-slate-200/90 bg-white p-10 text-center shadow-sm">
        <div className="text-[15px] font-bold text-slate-800">No Event Days Configured Yet</div>
        <p className="mt-1 text-[13px] text-slate-500">
          Add an event day in the &ldquo;Event Days &amp; Coverage&rdquo; tab first, or click below to create Day 1 with 4 standard crew slots.
        </p>
        <button
          type="button"
          onClick={() =>
            s.patchProject(p.id, (proj) => {
              proj.events.push({
                id: uid("ev"),
                name: "Muhurtham & Reception",
                date: "2026-10-23",
                dayType: "full",
                slots: [
                  { id: uid("sl"), roleId: "cr_tp", customRole: "Traditional Photography", status: "empty", payout: 6000, advance: 0 },
                  { id: uid("sl"), roleId: "cr_tv", customRole: "Traditional Video", status: "empty", payout: 6000, advance: 0 },
                  { id: uid("sl"), roleId: "cr_cp", customRole: "Candid Photography", status: "empty", payout: 12000, advance: 0 },
                  { id: uid("sl"), roleId: "cr_cp", customRole: "Candid Photography", status: "empty", payout: 12000, advance: 0 },
                ],
              });
            })
          }
          className="mt-4 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 px-5 py-2.5 text-[13px] font-semibold text-white shadow-sm"
        >
          <Plus className="h-4 w-4" /> Create Crew Schedule
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {p.events.map((ev, dayIdx) => {
        const regularSlots = ev.slots.filter((sl) => !sl.isExtra);
        const extraSlots = ev.slots.filter((sl) => sl.isExtra);
        const roleGroups = groupRegularSlots(regularSlots);
        const assignedCount = regularSlots.filter((sl) => !!sl.memberId).length;
        const totalRegular = regularSlots.length;
        const allAssigned = totalRegular > 0 && assignedCount === totalRegular;
        const extraForm = getExtraForm(ev.id);

        const fnTitle = (ev.functions ?? [])
          .map((f) => f.name.trim())
          .filter(Boolean)
          .join(" & ");
        const dayHeading =
          fnTitle && ev.name === `Day ${dayIdx + 1}`
            ? `Day ${dayIdx + 1} · ${fnTitle}`
            : ev.name || fnTitle || `Day ${dayIdx + 1}`;

        const inHouseCount = activeMembers.filter((m) => m.isCrew && !isFreelancerMember(m)).length;
        const freelancerCount = activeMembers.filter((m) => m.isCrew && isFreelancerMember(m)).length;

        return (
          <div
            key={ev.id}
            className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm space-y-4"
          >
            {/* Day Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-[16px] font-extrabold text-slate-900">
                  {dayHeading}
                </h3>
                <div className="mt-0.5 text-[12px] text-slate-400">
                  {formatDayDate(ev.date)}
                  {ev.venue ? ` · ${ev.venue}` : ""}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {assignedCount < totalRegular && (
                  <button
                    type="button"
                    onClick={() => handleAutoAssignDay(ev.id)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E7D6C1] bg-[#FAF6F0]/70 px-3 py-1.5 text-[11.5px] font-semibold text-[#6B4A3A] hover:bg-[#E7D6C1]"
                    title="Auto-fill free crew members"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Auto-fill
                  </button>
                )}

                <span
                  className={`rounded-full border px-3.5 py-1.5 text-[12px] font-bold ${
                    allAssigned
                      ? "border-[#E7D6C1] bg-[#FAF6F0] text-[#6B4A3A]"
                      : "border-amber-200/90 bg-amber-50/90 text-amber-700"
                  }`}
                >
                  {assignedCount} / {totalRegular} assigned
                </span>
              </div>
            </div>

            {/* Role Groups with Quantity & Multi-Member Assignment */}
            <div className="space-y-3">
              {roleGroups.map((group) => {
                const gk = `${ev.id}::${group.key}`;
                const isOpen = openGroupKey === gk;
                const filledSlots = group.slots.filter((sl) => !!sl.memberId);
                const qty = group.slots.length;
                const filledCount = filledSlots.length;
                const assignedMemberIds = new Set(
                  ev.slots.map((sl) => sl.memberId).filter(Boolean)
                );

                // Filter eligible members by In-house / Freelancer checkboxes + Role match
                const roleMatchedMembers = filterByTeamType(activeMembers).filter((m) => {
                  if (!strictRoleMatch) return true;
                  return isMemberQualifiedForRole(m, group.roleId, group.roleLabel);
                });

                return (
                  <div
                    key={group.key}
                    className="rounded-2xl border border-[#E7D6C1]/80 bg-gradient-to-r from-slate-50/70 via-teal-50/25 to-teal-50/50 px-5 py-3.5 transition"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-bold text-slate-900">
                          {group.roleLabel}
                        </span>
                        <span className="text-[12.5px] text-slate-400">
                          · {filledCount}/{qty} filled
                        </span>
                      </div>

                      {/* Right Side: Qty Stepper Button + Assign Button */}
                      <div className="flex items-center gap-2.5">
                        <div className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E7D6C1]/90 bg-white px-2.5 shadow-2xs">
                          <span className="pl-1 text-[11.5px] font-bold uppercase tracking-wider text-slate-400">
                            Qty
                          </span>
                          <button
                            type="button"
                            disabled={qty <= 1}
                            onClick={() => changeRoleQuantity(ev, group, -1)}
                            className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 transition hover:border-teal-300 hover:bg-[#FAF6F0] hover:text-[#6B4A3A] disabled:opacity-35"
                            title="Decrease quantity"
                          >
                            <Minus className="h-3 w-3 stroke-[2.5]" />
                          </button>
                          <span className="min-w-[20px] text-center text-[13px] font-extrabold text-[#6B4A3A]">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => changeRoleQuantity(ev, group, 1)}
                            className="flex h-6 w-6 items-center justify-center rounded-full border border-[#E7D6C1] bg-[#FAF6F0] text-[#6B4A3A] transition hover:bg-[#6B4A3A] hover:text-white"
                            title="Increase quantity to assign extra team member"
                          >
                            <Plus className="h-3 w-3 stroke-[2.5]" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => openGroupAssign(ev, group)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 px-4 text-[12.5px] font-semibold text-white shadow-sm transition hover:opacity-95"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          {filledCount < qty ? "Assign" : "+ Assign"}
                        </button>
                      </div>
                    </div>

                    {/* Assigned Team Members List for this Role (supports 1, 2, 3+ members) */}
                    {filledSlots.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        {group.slots.map((slot, sIdx) => {
                          const assignedMember = s.members.find((m) => m.id === slot.memberId);
                          if (!assignedMember) return null;
                          const isFree = isFreelancerMember(assignedMember);
                          return (
                            <div
                              key={slot.id}
                              className="inline-flex items-center gap-2 rounded-full border border-[#E7D6C1] bg-white px-3 py-1 text-[11.5px] shadow-2xs"
                            >
                              {qty > 1 && (
                                <span className="rounded-full bg-[#E7D6C1] px-2 py-0.5 text-[10px] font-bold text-[#6B4A3A]">
                                  Member #{sIdx + 1}
                                </span>
                              )}
                              <span className="font-bold text-slate-900">
                                {assignedMember.name}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  isFree
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-sky-100 text-sky-800"
                                }`}
                              >
                                {isFree ? "Freelancer" : "In-house"}
                              </span>
                              <span className="font-semibold text-slate-600">
                                {rupee(slot.payout || 0)}
                              </span>
                              <button
                                type="button"
                                onClick={() => openGroupAssign(ev, group, slot)}
                                className="text-[11px] font-semibold text-[#6B4A3A] hover:underline"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => unassignSlot(ev.id, slot.id)}
                                className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                                title="Remove member"
                              >
                                <X className="h-3 w-3" /> Remove
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Inline Assign Drawer with Compact In-house & Freelancer Checkboxes + Compact Select */}
                    {isOpen && (
                      <div className="mt-2.5 space-y-2 rounded-xl border border-[#E7D6C1]/80 bg-white p-2.5 shadow-2xs">
                        {/* Top Filter Row inside Assign Drawer */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-3">
                            {qty > 1 && (
                              <span className="rounded-full bg-[#E7D6C1] px-2 py-0.5 text-[10px] font-bold text-[#6B4A3A]">
                                Member #{Math.min(filledCount + 1, qty)}
                              </span>
                            )}
                            <label className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-bold text-sky-800 select-none">
                              <input
                                type="checkbox"
                                checked={showInHouse}
                                onChange={(e) => setShowInHouse(e.target.checked)}
                                className="h-3.5 w-3.5 rounded border-slate-300 accent-teal-600"
                              />
                              <span>In-house</span>
                            </label>

                            <label className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-bold text-amber-800 select-none">
                              <input
                                type="checkbox"
                                checked={showFreelancer}
                                onChange={(e) => setShowFreelancer(e.target.checked)}
                                className="h-3.5 w-3.5 rounded border-slate-300 accent-teal-600"
                              />
                              <span>Freelancer</span>
                            </label>
                          </div>

                          <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-slate-500">
                            <input
                              type="checkbox"
                              checked={!strictRoleMatch}
                              onChange={(e) => setStrictRoleMatch(!e.target.checked)}
                              className="h-3.5 w-3.5 rounded border-slate-300 accent-teal-600"
                            />
                            <span>Show all roles</span>
                          </label>
                        </div>

                        {/* Compact Dropdown + Fee + Confirm Row (matching Post Production) */}
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={pickMemberId}
                            onChange={(e) => {
                              const mId = e.target.value;
                              setPickMemberId(mId);
                              if (mId && mId !== "__custom__") {
                                const mem = activeMembers.find((m) => m.id === mId);
                                if (mem?.payoutFull) setPickFee(String(mem.payoutFull));
                              }
                            }}
                            className="h-8 w-52 sm:w-60 rounded-full border border-slate-200/90 bg-white px-3 text-[11.5px] text-slate-800 outline-none focus:border-teal-500"
                          >
                            <option value="">
                              Select team member ({roleMatchedMembers.length})
                            </option>
                            {roleMatchedMembers.map((m) => {
                              const avail = availability(s, m.id, p.id, ev);
                              const isFree = isFreelancerMember(m);
                              const alreadyInThisEvent = assignedMemberIds.has(m.id);
                              const hasShoot = avail.tone !== "green" || alreadyInThisEvent;
                              const tag = hasShoot
                                ? `🔴 Shoot${avail.note ? `: ${avail.note}` : ` (${ev.name})`}`
                                : "🟢 Free";
                              return (
                                <option key={m.id} value={m.id}>
                                  {m.name} [{isFree ? "Freelancer" : "In-house"}] · {m.roleLabel} ({tag})
                                </option>
                              );
                            })}
                            <option value="__custom__">+ Other / Custom (Type Member Name)</option>
                          </select>

                          {pickMemberId === "__custom__" && (
                            <input
                              value={pickCustomName}
                              onChange={(e) => setPickCustomName(e.target.value)}
                              placeholder="Type custom member name..."
                              className="h-8 w-44 sm:w-52 rounded-full border border-teal-300 bg-[#FAF6F0]/30 px-3 text-[11.5px] font-medium text-slate-800 outline-none focus:border-teal-500"
                            />
                          )}

                          <input
                            type="number"
                            value={pickFee}
                            onChange={(e) => setPickFee(e.target.value)}
                            placeholder="Fee ₹"
                            className="h-8 w-24 rounded-full border border-slate-200/90 bg-white px-3 text-[11.5px] text-slate-800 outline-none focus:border-teal-500"
                          />

                          <button
                            type="button"
                            onClick={() => confirmGroupAssign(ev, group)}
                            disabled={!pickMemberId || (pickMemberId === "__custom__" && !pickCustomName.trim())}
                            className="inline-flex h-8 items-center gap-1 rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 px-3.5 text-[11.5px] font-semibold text-white shadow-sm transition hover:opacity-95 disabled:opacity-40"
                          >
                            <UserPlus className="h-3 w-3" />
                            {filledCount < qty ? "Assign" : "+ Assign"}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setOpenGroupKey(null);
                              setTargetSlotId(null);
                              setPickCustomName("");
                            }}
                            className="h-8 rounded-full border border-slate-200 bg-white px-3 text-[11.5px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Close
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Add another camera role slot */}
              {addingRoleForEvent === ev.id ? (
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-[#E7D6C1] bg-[#FAF6F0]/30 p-3">
                  <select
                    value={newRoleId}
                    onChange={(e) => setNewRoleId(e.target.value)}
                    className="h-8 rounded-full border border-slate-200 bg-white px-3.5 text-[11.5px] text-slate-800 outline-none"
                  >
                    {s.crewRoles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                    <option value="__custom__">+ Other / Custom Role (Type Role Name)</option>
                  </select>
                  {newRoleId === "__custom__" && (
                    <input
                      value={newCustomRoleName}
                      onChange={(e) => setNewCustomRoleName(e.target.value)}
                      placeholder="Type custom camera / crew role..."
                      className="h-8 w-52 rounded-full border border-teal-300 bg-white px-3.5 text-[11.5px] text-slate-800 outline-none focus:border-teal-500"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => addRegularRoleSlot(ev.id)}
                    disabled={newRoleId === "__custom__" && !newCustomRoleName.trim()}
                    className="h-8 rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 px-3.5 text-[11.5px] font-semibold text-white disabled:opacity-40"
                  >
                    + Add Role
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingRoleForEvent(null);
                      setNewCustomRoleName("");
                    }}
                    className="h-8 rounded-full border border-slate-200 bg-white px-3 text-[11.5px] text-slate-500"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    onClick={() => setAddingRoleForEvent(ev.id)}
                    className="text-[12px] font-semibold text-[#6B4A3A] hover:underline"
                  >
                    + Add another camera role
                  </button>
                </div>
              )}
            </div>

            {/* Extra Crew Section (Clean Omni + Violet Image Layout) */}
            <div className="pt-2">
              <div className="mb-2 flex items-center justify-between gap-3">
                <div className="text-[13px] font-bold text-slate-800 dark:text-slate-100">
                  Extra Crew
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const willOpen = !extraOpenForEvent[ev.id];
                    setExtraOpenForEvent((prev) => ({ ...prev, [ev.id]: willOpen }));
                    if (willOpen) {
                      setExtraForm(ev.id, {
                        rolePreset: "Light Assistant / Helper",
                        role: "Light Assistant / Helper",
                        dayType: "full",
                      });
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-4 text-[12px] font-bold text-slate-800 shadow-2xs transition hover:border-violet-300 hover:bg-violet-50/40 dark:border-white/15 dark:bg-white/5 dark:text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Helper
                </button>
              </div>

              {extraOpenForEvent[ev.id] && (
                <div className="mb-3 rounded-2xl border border-violet-200/80 bg-violet-50/40 p-3 dark:border-violet-500/30 dark:bg-violet-500/10">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={extraForm.memberId}
                      onChange={(e) =>
                        setExtraForm(ev.id, { memberId: e.target.value })
                      }
                      className="h-10 min-w-[220px] flex-1 rounded-full border border-violet-200 bg-white px-4 text-[12.5px] text-slate-800 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-[#151925] dark:text-white"
                    >
                      <option value="">Select team member</option>
                      {filterByTeamType(activeMembers).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} [{isFreelancerMember(m) ? "Freelancer" : "In-house"}] · {m.roleLabel}
                        </option>
                      ))}
                      <option value="__custom__">+ Other / Custom (Type Member Name)</option>
                    </select>

                    {extraForm.memberId === "__custom__" && (
                      <input
                        value={extraForm.customMemberName}
                        onChange={(e) => setExtraForm(ev.id, { customMemberName: e.target.value })}
                        placeholder="Type custom member name..."
                        className="h-10 w-48 rounded-full border border-violet-300 bg-white px-3.5 text-[12px] font-medium text-slate-800 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-[#151925] dark:text-white"
                      />
                    )}

                    <select
                      value={extraForm.dayType}
                      onChange={(e) =>
                        setExtraForm(ev.id, {
                          dayType: e.target.value as "full" | "half",
                        })
                      }
                      className="h-10 w-28 rounded-full border border-slate-200 bg-white px-3.5 text-[12px] font-medium text-slate-800 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-[#151925] dark:text-white"
                    >
                      <option value="full">Full Day</option>
                      <option value="half">Half Day</option>
                    </select>

                    <input
                      type="number"
                      min={0}
                      value={extraForm.fee}
                      onChange={(e) => setExtraForm(ev.id, { fee: e.target.value })}
                      placeholder="Fee ₹"
                      className="h-10 w-24 rounded-full border border-slate-200 bg-white px-3.5 text-[12px] text-slate-800 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-[#151925] dark:text-white"
                    />

                    <button
                      type="button"
                      onClick={() => {
                        addExtraCrew(ev.id);
                        setExtraOpenForEvent((prev) => ({ ...prev, [ev.id]: false }));
                      }}
                      disabled={
                        (extraForm.memberId === "__custom__" && !extraForm.customMemberName.trim())
                      }
                      className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-violet-600 px-5 text-[12.5px] font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-40"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}

              {extraSlots.length === 0 ? (
                <div className="text-[12px] text-slate-400">
                  No extra crew added.
                </div>
              ) : (
                <div className="space-y-2">
                  {extraSlots.map((ex) => {
                    const mem = s.members.find((m) => m.id === ex.memberId);
                    const isEditing =
                      editingExtra?.evId === ev.id && editingExtra?.slotId === ex.id;

                    if (isEditing && editingExtra) {
                      return (
                        <div
                          key={ex.id}
                          className="rounded-2xl border border-violet-300 bg-violet-50/50 p-3 dark:border-violet-500/40 dark:bg-violet-500/10"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={editingExtra.memberId}
                              onChange={(e) =>
                                setEditingExtra({ ...editingExtra, memberId: e.target.value })
                              }
                              className="h-9 min-w-[200px] flex-1 rounded-full border border-violet-200 bg-white px-3.5 text-[12px] text-slate-800 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-[#151925] dark:text-white"
                            >
                              <option value="">Select team member</option>
                              {activeMembers.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} [{isFreelancerMember(m) ? "Freelancer" : "In-house"}] · {m.roleLabel}
                                </option>
                              ))}
                            </select>
                            <input
                              value={editingExtra.role}
                              onChange={(e) =>
                                setEditingExtra({ ...editingExtra, role: e.target.value })
                              }
                              placeholder="Role (e.g. Helper)"
                              className="h-9 w-40 rounded-full border border-slate-200 bg-white px-3.5 text-[12px] text-slate-800 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-[#151925] dark:text-white"
                            />
                            <select
                              value={editingExtra.dayType}
                              onChange={(e) =>
                                setEditingExtra({
                                  ...editingExtra,
                                  dayType: e.target.value as "full" | "half",
                                })
                              }
                              className="h-9 w-28 rounded-full border border-slate-200 bg-white px-3 text-[12px] font-medium text-slate-800 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-[#151925] dark:text-white"
                            >
                              <option value="full">Full Day</option>
                              <option value="half">Half Day</option>
                            </select>
                            <input
                              type="number"
                              min={0}
                              value={editingExtra.fee}
                              onChange={(e) =>
                                setEditingExtra({ ...editingExtra, fee: e.target.value })
                              }
                              placeholder="Fee ₹"
                              className="h-9 w-24 rounded-full border border-slate-200 bg-white px-3 text-[12px] text-slate-800 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-[#151925] dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={saveEditExtraCrew}
                              className="inline-flex h-9 items-center gap-1 rounded-full bg-violet-600 px-4 text-[12px] font-semibold text-white transition hover:bg-violet-700"
                            >
                              <Check className="h-3.5 w-3.5" /> Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingExtra(null)}
                              className="inline-flex h-9 items-center rounded-full border border-slate-200 bg-white px-3.5 text-[12px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-300"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={ex.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-2.5 text-[12px] dark:border-white/10 dark:bg-white/5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {mem?.name || "Unassigned Helper"}
                          </span>
                          {mem && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                isFreelancerMember(mem)
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-sky-100 text-sky-800"
                              }`}
                            >
                              {isFreelancerMember(mem) ? "Freelancer" : "In-house"}
                            </span>
                          )}
                          <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                            {ex.customRole || "Helper"}
                          </span>
                          <span className="text-slate-400">
                            · {ex.dayType === "half" ? "Half Day" : "Full Day"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                            {rupee(ex.payout || 0)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingExtra({
                                evId: ev.id,
                                slotId: ex.id,
                                memberId: ex.memberId || "",
                                role: ex.customRole || "Helper",
                                dayType: ex.dayType === "half" ? "half" : "full",
                                fee: String(ex.payout || 0),
                              })
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                            title="Edit Helper"
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteExtraCrew(ev.id, ex.id)}
                            className="inline-flex h-7 items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-rose-600 transition hover:border-rose-200 hover:bg-rose-50 dark:border-white/15 dark:bg-white/5"
                            title="Delete Helper"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Crew brief section (Call time, Venue, Google Maps link, Crew Note) */}
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/5">
              <div className="mb-3">
                <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-slate-800 dark:text-slate-100">
                  <MapPin className="h-3.5 w-3.5 text-slate-500" />
                  <span>Crew brief</span>
                </div>
                <p className="mt-0.5 text-[11.5px] text-slate-400">
                  Goes into the crew&apos;s WhatsApp shoot reminder. Leave anything blank and it&apos;s left out.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="relative sm:col-span-3">
                  <input
                    type="time"
                    value={ev.callTime || ""}
                    onChange={(e) =>
                      s.patchProject(p.id, (proj) => {
                        const target = proj.events.find((x) => x.id === ev.id);
                        if (target) target.callTime = e.target.value;
                      })
                    }
                    placeholder="Call time"
                    aria-label="Call time"
                    className="h-10 w-full rounded-xl border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-[#151925] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-4">
                  <input
                    value={ev.venue || ""}
                    onChange={(e) =>
                      s.patchProject(p.id, (proj) => {
                        const target = proj.events.find((x) => x.id === ev.id);
                        if (target) target.venue = e.target.value;
                      })
                    }
                    placeholder="Venue"
                    className="h-10 w-full rounded-xl border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-[#151925] dark:text-white"
                  />
                </div>
                <div className="sm:col-span-5">
                  <input
                    value={ev.mapUrl || ""}
                    onChange={(e) =>
                      s.patchProject(p.id, (proj) => {
                        const target = proj.events.find((x) => x.id === ev.id);
                        if (target) target.mapUrl = e.target.value;
                      })
                    }
                    placeholder="Google Maps link, e.g. https://maps.app.goo.gl/..."
                    className="h-10 w-full rounded-xl border border-slate-200/90 bg-white px-3.5 text-[12.5px] text-slate-800 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-[#151925] dark:text-white"
                  />
                </div>
              </div>

              <textarea
                rows={3}
                value={ev.crewNote || ""}
                onChange={(e) =>
                  s.patchProject(p.id, (proj) => {
                    const target = proj.events.find((x) => x.id === ev.id);
                    if (target) target.crewNote = e.target.value;
                  })
                }
                placeholder="Note for the whole crew this day, e.g. Dress code: white kurta"
                className="mt-2.5 w-full rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-[12.5px] text-slate-800 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-[#151925] dark:text-white"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

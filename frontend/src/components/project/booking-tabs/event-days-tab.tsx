"use client";
import * as React from "react";
import { Plus, Minus, Trash2, CalendarDays, MapPin, Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";
import { TODAY, addDays, dShort, rupee, uid } from "@/lib/format";
import type { Project, ProjectEvent, EventFn, CoverageLine, CrewSlot } from "@/lib/types";
import { Button, Field, Input, Select, toast } from "@/components/ui";

const QUICK_DAY_PRESETS = [
  "Muhurtham / Wedding",
  "Reception",
  "Engagement",
  "Pre-wedding Shoot",
  "Haldi / Nalangu",
] as const;

export function EventDaysTab({ p }: { p: Project }) {
  const s = useStore();
  const crewRoles = s.crewRoles;

  const roleOf = React.useCallback(
    (id?: string) => (id ? crewRoles.find((r) => r.id === id) : undefined),
    [crewRoles]
  );
  const rateFor = React.useCallback(
    (roleId: string | undefined, dayType: "half" | "full") => {
      const r = roleOf(roleId);
      return r ? (dayType === "half" ? r.single : r.full) : 0;
    },
    [roleOf]
  );

  /**
   * Build deterministic coverage lines when `ev.coverage` has not been initialized yet.
   * Once `Array.isArray(ev.coverage)` is true (even if empty `[]`), return `ev.coverage` as-is
   * so deleting lines or typing in inputs never regenerates random IDs or resurrects deleted rows.
   */
  const ensureCoverage = React.useCallback(
    (ev: ProjectEvent): CoverageLine[] => {
      if (Array.isArray(ev.coverage)) return ev.coverage;
      const regularSlots = (ev.slots ?? []).filter((sl) => !sl.isExtra);
      if (regularSlots.length > 0) {
        const grouped = new Map<
          string,
          { roleId: string; custom?: string; qty: number; dayType: "half" | "full"; payout?: number }
        >();
        for (const sl of regularSlots) {
          const dt = sl.dayType || "full";
          const key = `${sl.roleId}_${dt}_${sl.customRole || ""}`;
          const cur = grouped.get(key);
          if (cur) cur.qty += 1;
          else {
            grouped.set(key, {
              roleId: sl.roleId,
              custom: sl.customRole,
              qty: 1,
              dayType: dt,
              payout: sl.payout,
            });
          }
        }
        return Array.from(grouped.values()).map((g, i) => ({
          id: `cv_${ev.id}_${i}_${g.roleId}`,
          roleId: g.roleId.startsWith("cr_custom_") ? undefined : g.roleId,
          custom: g.custom,
          dayType: g.dayType,
          qty: g.qty,
          price: rateFor(g.roleId, g.dayType) || (g.payout ? Math.round(g.payout / 0.6) : 10000),
        }));
      }
      return ["cr_tp", "cr_tv", "cr_cp", "cr_cv"]
        .filter((id) => crewRoles.some((r) => r.id === id))
        .map((id, i) => ({
          id: `cv_${ev.id}_${i}_${id}`,
          roleId: id,
          dayType: "full" as const,
          qty: 1,
          price: rateFor(id, "full"),
        }));
    },
    [crewRoles, rateFor]
  );

  const ensureFunctions = React.useCallback((ev: ProjectEvent): EventFn[] => {
    if (Array.isArray(ev.functions) && ev.functions.length > 0) return ev.functions;
    return [
      {
        id: `fn_${ev.id}_0`,
        name: ev.name || "Main Function",
        start: ev.callTime || "09:00",
        end: ev.endTime || "16:00",
      },
    ];
  }, []);

  // Hydrate missing `ev.coverage` and `ev.functions` once so IDs remain stable across edits
  React.useEffect(() => {
    if (!p?.events?.length) return;
    const needsHydration = p.events.some(
      (ev) => !Array.isArray(ev.coverage) || !Array.isArray(ev.functions) || ev.functions.length === 0
    );
    if (!needsHydration) return;
    const hydrated = p.events.map((ev) => ({
      ...ev,
      functions: ensureFunctions(ev),
      coverage: ensureCoverage(ev),
    }));
    s.patch("projects", p.id, { events: hydrated });
  }, [p.id, p.events, ensureCoverage, ensureFunctions, s]);

  /** Sync crew slots with coverage lines while preserving already assigned members and extra/SDE crew. */
  const syncEventSlots = (ev: ProjectEvent, covList: CoverageLine[]): ProjectEvent => {
    const fns = ensureFunctions(ev);
    const extras = (ev.slots ?? []).filter((sl) => sl.isExtra || sl.id.startsWith(`sde_${ev.id}_`));
    const regular = (ev.slots ?? []).filter((sl) => !sl.isExtra && !sl.id.startsWith(`sde_${ev.id}_`));
    const usedIds = new Set<string>();
    const nextSlots: CrewSlot[] = [];

    for (const c of covList) {
      let resolvedRoleId = c.roleId;
      if (!resolvedRoleId && c.custom?.trim()) {
        const existingRole = crewRoles.find(
          (r) => r.name.toLowerCase() === c.custom!.trim().toLowerCase()
        );
        resolvedRoleId = existingRole?.id || `cr_custom_${c.id}`;
      }
      if (!resolvedRoleId) continue;

      const count = Math.max(1, c.qty || 1);
      for (let i = 0; i < count; i++) {
        const match = regular.find((sl) => sl.roleId === resolvedRoleId && !usedIds.has(sl.id));
        if (match) {
          usedIds.add(match.id);
          nextSlots.push({
            ...match,
            customRole: c.custom?.trim() || match.customRole,
            dayType: c.dayType,
          });
        } else {
          nextSlots.push({
            id: uid("s"),
            roleId: resolvedRoleId,
            customRole: c.custom?.trim() || undefined,
            dayType: c.dayType,
            status: "empty",
            payout: roleOf(resolvedRoleId)?.payout ?? Math.round((c.price || 8000) * 0.6),
            advance: 0,
            paid: false,
          });
        }
      }
    }

    const namedFns = fns.map((f) => f.name.trim()).filter(Boolean);
    const computedName = namedFns.length > 0 ? namedFns.join(" & ") : ev.name || "Event Day";

    return {
      ...ev,
      name: computedName,
      functions: fns,
      coverage: covList,
      slots: [...nextSlots, ...extras],
    };
  };

  const updateEvents = (nextEvents: ProjectEvent[]) => {
    s.patch("projects", p.id, { events: nextEvents });
  };

  const patchDay = (dayId: string, updater: (ev: ProjectEvent) => ProjectEvent) => {
    const next = p.events.map((ev) => {
      if (ev.id !== dayId) return ev;
      const withDefaults: ProjectEvent = {
        ...ev,
        functions: ensureFunctions(ev),
        coverage: ensureCoverage(ev),
      };
      return updater(withDefaults);
    });
    updateEvents(next);
  };

  const addEventDay = (presetName?: string) => {
    const lastDate = p.events
      .map((e) => e.date)
      .filter(Boolean)
      .sort()
      .slice(-1)[0];
    const nextDate = lastDate ? addDays(lastDate, 1) : addDays(TODAY, 14);
    const fnTitle = presetName || `Day ${p.events.length + 1} Function`;
    const newDayId = uid("pe");
    const defaultCov: CoverageLine[] = ["cr_tp", "cr_tv", "cr_cp", "cr_cv"]
      .filter((id) => crewRoles.some((r) => r.id === id))
      .map((id, i) => ({
        id: `cv_${newDayId}_${i}_${id}`,
        roleId: id,
        dayType: "full" as const,
        qty: 1,
        price: rateFor(id, "full"),
      }));

    const newEv = syncEventSlots(
      {
        id: newDayId,
        name: presetName || `Day ${p.events.length + 1}`,
        date: nextDate,
        callTime: "09:00",
        endTime: "18:00",
        venue: p.address || "",
        dayType: "full",
        functions: [{ id: `fn_${newDayId}_0`, name: fnTitle, start: "09:00", end: "15:00" }],
        coverage: defaultCov,
        slots: [],
      },
      defaultCov
    );

    updateEvents([...p.events, newEv]);
    toast(`Added ${presetName || `Day ${p.events.length + 1}`}`, "ok");
  };

  const removeEventDay = (dayId: string) => {
    if (p.events.length <= 1) {
      toast("Booking must have at least 1 event day", "bad");
      return;
    }
    updateEvents(p.events.filter((e) => e.id !== dayId));
    toast("Event day removed", "info");
  };

  const toggleSde = (dayId: string, enabled: boolean) => {
    patchDay(dayId, (cur) => {
      const keep = (cur.slots ?? []).filter((x) => !x.id.startsWith(`sde_${cur.id}_`));
      if (!enabled) return { ...cur, sde: false, slots: keep };
      const sdeSlots: CrewSlot[] = [
        ["Spot Video Editor", "spot", "cr_sve"],
        ["Live Editor", "live", "cr_live"],
      ].map(([nm, key, fb]) => {
        const r = crewRoles.find((x) => x.name.toLowerCase() === nm.toLowerCase()) ?? roleOf(fb);
        return {
          id: `sde_${cur.id}_${key}`,
          roleId: r?.id ?? fb,
          customRole: r ? undefined : nm,
          status: "empty",
          payout: r?.payout ?? 6000,
          advance: 0,
          paid: false,
        };
      });
      return { ...cur, sde: true, slots: [...keep, ...sdeSlots] };
    });
  };

  const totalAllDaysCoverage = p.events.reduce((sum, ev) => {
    const cov = ensureCoverage(ev);
    return sum + cov.reduce((acc, c) => acc + (c.price || 0) * (c.qty || 1), 0);
  }, 0);

  return (
    <div className="space-y-6">
      {/* Header & Quick Ceremony Presets */}
      <div className="rounded-3xl border border-slate-200/90 bg-white px-6 py-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[15px] font-bold text-slate-900">Event Days &amp; Coverage</h3>
            <p className="text-[12px] text-slate-400">
              Configure each shoot day, ceremony functions, and camera coverage. Changes automatically update Crew Scheduling &amp; Function Handover.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-bold text-slate-700">
              Total Coverage ({p.events.length} Day{p.events.length === 1 ? "" : "s"}):{" "}
              <span className="text-[#6B4A3A]">{rupee(totalAllDaysCoverage)}</span>
            </span>
            <button
              type="button"
              onClick={() => addEventDay()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 px-4 text-[12.5px] font-semibold text-white shadow-xs transition hover:opacity-95"
            >
              <Plus size={14} /> Add Event Day
            </button>
          </div>
        </div>

        {/* Quick Function Day Presets */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Quick Add Ceremony Day:
          </span>
          {QUICK_DAY_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => addEventDay(preset)}
              className="rounded-full border border-slate-200 bg-slate-50/80 px-3 py-1 text-[11.5px] font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-[#FAF6F0] hover:text-[#6B4A3A]"
            >
              + {preset}
            </button>
          ))}
        </div>
      </div>

      {p.events.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center shadow-sm">
          <CalendarDays size={28} className="mx-auto text-teal-400" />
          <p className="mt-2 text-sm font-bold text-slate-800">No Event Days Added Yet</p>
          <p className="mt-1 text-xs text-slate-400">
            Add your first event day to define functions and camera coverage.
          </p>
          <Button className="mt-4" onClick={() => addEventDay()} icon={<Plus size={14} />}>
            Add Day 1
          </Button>
        </div>
      ) : (
        <div className="space-y-6">
          {p.events.map((ev, idx) => {
            const covList = ensureCoverage(ev);
            const fnList = ensureFunctions(ev);
            const dayTotal = covList.reduce((acc, c) => acc + (c.price || 0) * (c.qty || 1), 0);

            return (
              <div
                key={ev.id}
                className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm space-y-5"
              >
                {/* Day Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-[#E7D6C1]/80 text-xs font-extrabold text-[#6B4A3A]">
                      D{idx + 1}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[15px] font-extrabold text-slate-900">
                          Day {idx + 1}
                        </span>
                        <span className="text-xs text-slate-400">·</span>
                        <span className="text-[13px] font-bold text-[#6B4A3A]">
                          {ev.name || "Untitled Day"}
                        </span>
                      </div>
                      <div className="text-[12px] text-slate-400">
                        {ev.date ? dShort(ev.date) : "Date not set"}{" "}
                        {ev.venue ? `· ${ev.venue}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="rounded-full border border-[#E7D6C1]/80 bg-[#FAF6F0]/70 px-3.5 py-1 text-[12px] font-bold text-[#6B4A3A]">
                      Day Coverage: {rupee(dayTotal)}
                    </span>
                    {p.events.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeEventDay(ev.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/90 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                        title="Remove Day"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Date, Venue, Map Link & Call/End Times */}
                <div className="rounded-2xl border border-[#E7D6C1]/80 bg-gradient-to-r from-slate-50/70 via-teal-50/25 to-teal-50/50 p-4 space-y-3">
                  <div className="grid gap-4 sm:grid-cols-5">
                    <Field label="Event Date" required>
                      <Input
                        type="date"
                        value={ev.date || ""}
                        onChange={(e) =>
                          patchDay(ev.id, (cur) => ({ ...cur, date: e.target.value }))
                        }
                      />
                    </Field>
                    <Field label="Primary Venue / Hall" className="sm:col-span-2">
                      <Input
                        value={ev.venue || ""}
                        onChange={(e) =>
                          patchDay(ev.id, (cur) => ({ ...cur, venue: e.target.value }))
                        }
                        placeholder="e.g. Mayor Ramanathan Hall, Chennai"
                      />
                    </Field>
                    <Field label="Call Time (Start)">
                      <Input
                        type="time"
                        value={ev.callTime || "09:00"}
                        onChange={(e) =>
                          patchDay(ev.id, (cur) => ({ ...cur, callTime: e.target.value }))
                        }
                      />
                    </Field>
                    <Field label="End Time">
                      <Input
                        type="time"
                        value={ev.endTime || "18:00"}
                        onChange={(e) =>
                          patchDay(ev.id, (cur) => ({ ...cur, endTime: e.target.value }))
                        }
                      />
                    </Field>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 items-center pt-1">
                    <div className="flex items-center gap-2">
                      <MapPin size={14} className="text-[#6B4A3A] shrink-0" />
                      <Input
                        value={ev.mapUrl || ""}
                        onChange={(e) =>
                          patchDay(ev.id, (cur) => ({
                            ...cur,
                            mapUrl: e.target.value || undefined,
                          }))
                        }
                        placeholder="Google Maps Venue URL (optional)"
                      />
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={!!ev.sde}
                        onChange={(e) => toggleSde(ev.id, e.target.checked)}
                        className="h-4 w-4 rounded accent-teal-600"
                      />
                      <span>
                        <b className="text-slate-900">Same-Day Edit (SDE)</b> — adds Spot Video Editor &amp; Live Editor slots
                      </span>
                    </label>
                  </div>
                </div>

                {/* Functions inside the Day */}
                <div className="rounded-2xl border border-[#E7D6C1]/80 bg-gradient-to-r from-slate-50/70 via-teal-50/25 to-teal-50/50 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500">
                      Functions / Ceremonies on Day {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        patchDay(ev.id, (cur) => {
                          const nextFns = [
                            ...(cur.functions ?? fnList),
                            { id: uid("fn"), name: "", start: "10:00", end: "14:00" },
                          ];
                          return { ...cur, functions: nextFns };
                        })
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-full border border-[#E7D6C1] bg-white px-3 text-[11.5px] font-semibold text-[#6B4A3A] hover:bg-[#FAF6F0]"
                    >
                      <Plus size={13} /> Add Function
                    </button>
                  </div>

                  <div className="space-y-2">
                    {fnList.map((fn) => (
                      <div key={fn.id} className="grid grid-cols-12 items-center gap-2">
                        <div className="col-span-6 sm:col-span-6">
                          <Input
                            value={fn.name}
                            onChange={(e) =>
                              patchDay(ev.id, (cur) => {
                                const nextFns = (cur.functions ?? fnList).map((f) =>
                                  f.id === fn.id ? { ...f, name: e.target.value } : f
                                );
                                const named = nextFns.map((f) => f.name.trim()).filter(Boolean);
                                return {
                                  ...cur,
                                  functions: nextFns,
                                  name: named.length ? named.join(" & ") : cur.name,
                                };
                              })
                            }
                            placeholder="Function name (e.g. Muhurtham, Reception, Haldi)"
                          />
                        </div>
                        <div className="col-span-3 sm:col-span-2">
                          <Input
                            type="time"
                            value={fn.start || ""}
                            onChange={(e) =>
                              patchDay(ev.id, (cur) => ({
                                ...cur,
                                functions: (cur.functions ?? fnList).map((f) =>
                                  f.id === fn.id ? { ...f, start: e.target.value } : f
                                ),
                              }))
                            }
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-3">
                          <Input
                            type="time"
                            value={fn.end || ""}
                            onChange={(e) =>
                              patchDay(ev.id, (cur) => ({
                                ...cur,
                                functions: (cur.functions ?? fnList).map((f) =>
                                  f.id === fn.id ? { ...f, end: e.target.value } : f
                                ),
                              }))
                            }
                          />
                        </div>
                        <div className="col-span-1 flex justify-end">
                          {fnList.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                patchDay(ev.id, (cur) => {
                                  const nextFns = (cur.functions ?? fnList).filter(
                                    (f) => f.id !== fn.id
                                  );
                                  const named = nextFns.map((f) => f.name.trim()).filter(Boolean);
                                  return {
                                    ...cur,
                                    functions: nextFns,
                                    name: named.length ? named.join(" & ") : cur.name,
                                  };
                                })
                              }
                              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Coverage Lines */}
                <div className="rounded-2xl border border-[#E7D6C1]/80 bg-gradient-to-r from-slate-50/70 via-teal-50/25 to-teal-50/50 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500">
                      Crew &amp; Camera Coverage (
                      {covList.reduce((a, c) => a + (c.qty || 1), 0)} slots)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        patchDay(ev.id, (cur) => {
                          const defaultRole = crewRoles[0];
                          const nextCov: CoverageLine[] = [
                            ...(cur.coverage ?? covList),
                            {
                              id: uid("cv"),
                              roleId: defaultRole?.id,
                              dayType: "full",
                              qty: 1,
                              price: defaultRole?.full || 10000,
                            },
                          ];
                          return syncEventSlots(cur, nextCov);
                        })
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-full border border-[#E7D6C1] bg-white px-3 text-[11.5px] font-semibold text-[#6B4A3A] hover:bg-[#FAF6F0]"
                    >
                      <Plus size={13} /> Add Coverage Role
                    </button>
                  </div>

                  {covList.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-white/80 py-6 text-center text-xs text-slate-500">
                      No camera coverage lines on this day yet. Click <b>+ Add Coverage Role</b> to add crew roles.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {covList.map((c) => (
                        <div
                          key={c.id}
                          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-white p-2.5 shadow-2xs"
                        >
                          <div className="min-w-[200px] flex-1">
                            <Select
                              value={c.roleId || "__custom__"}
                              onChange={(e) => {
                                const val = e.target.value;
                                patchDay(ev.id, (cur) => {
                                  const nextCov = (cur.coverage ?? covList).map((item) => {
                                    if (item.id !== c.id) return item;
                                    if (val === "__custom__") {
                                      return {
                                        ...item,
                                        roleId: undefined,
                                        custom: item.custom || "Custom Crew",
                                      };
                                    }
                                    return {
                                      ...item,
                                      roleId: val,
                                      custom: undefined,
                                      price: rateFor(val, item.dayType),
                                    };
                                  });
                                  return syncEventSlots(cur, nextCov);
                                });
                              }}
                            >
                              {crewRoles.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name}
                                </option>
                              ))}
                              <option value="__custom__">+ Custom Role</option>
                            </Select>
                            {!c.roleId && (
                              <Input
                                className="mt-1.5"
                                value={c.custom || ""}
                                onChange={(e) =>
                                  patchDay(ev.id, (cur) => {
                                    const nextCov = (cur.coverage ?? covList).map((item) =>
                                      item.id === c.id ? { ...item, custom: e.target.value } : item
                                    );
                                    return syncEventSlots(cur, nextCov);
                                  })
                                }
                                placeholder="Enter custom role name..."
                              />
                            )}
                          </div>

                          <div className="w-40">
                            <Select
                              value={c.dayType}
                              onChange={(e) => {
                                const dt = e.target.value as "half" | "full";
                                patchDay(ev.id, (cur) => {
                                  const nextCov = (cur.coverage ?? covList).map((item) =>
                                    item.id === c.id
                                      ? {
                                          ...item,
                                          dayType: dt,
                                          price: item.roleId
                                            ? rateFor(item.roleId, dt)
                                            : item.price,
                                        }
                                      : item
                                  );
                                  return syncEventSlots(cur, nextCov);
                                });
                              }}
                            >
                              <option value="full">Full Day</option>
                              <option value="half">Half Day / Single</option>
                            </Select>
                          </div>

                          {/* Unified Qty Stepper Pill */}
                          <div className="inline-flex h-8 items-center gap-1 rounded-full border border-[#E7D6C1]/90 bg-white px-2 shadow-2xs">
                            <span className="pl-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                              Qty
                            </span>
                            <button
                              type="button"
                              disabled={(c.qty || 1) <= 1}
                              onClick={() => {
                                const qty = Math.max(1, (c.qty || 1) - 1);
                                patchDay(ev.id, (cur) => {
                                  const nextCov = (cur.coverage ?? covList).map((item) =>
                                    item.id === c.id ? { ...item, qty } : item
                                  );
                                  return syncEventSlots(cur, nextCov);
                                });
                              }}
                              className="flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 transition hover:border-teal-300 hover:bg-[#FAF6F0] hover:text-[#6B4A3A] disabled:opacity-35"
                            >
                              <Minus className="h-3 w-3 stroke-[2.5]" />
                            </button>
                            <span className="min-w-[18px] text-center text-[12px] font-extrabold text-[#6B4A3A]">
                              {c.qty || 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const qty = (c.qty || 1) + 1;
                                patchDay(ev.id, (cur) => {
                                  const nextCov = (cur.coverage ?? covList).map((item) =>
                                    item.id === c.id ? { ...item, qty } : item
                                  );
                                  return syncEventSlots(cur, nextCov);
                                });
                              }}
                              className="flex h-5 w-5 items-center justify-center rounded-full border border-[#E7D6C1] bg-[#FAF6F0] text-[#6B4A3A] transition hover:bg-[#6B4A3A] hover:text-white"
                            >
                              <Plus className="h-3 w-3 stroke-[2.5]" />
                            </button>
                          </div>

                          <div className="w-28">
                            <Input
                              type="number"
                              min={0}
                              value={c.price}
                              onChange={(e) => {
                                const price = Math.max(0, Number(e.target.value) || 0);
                                patchDay(ev.id, (cur) => {
                                  const nextCov = (cur.coverage ?? covList).map((item) =>
                                    item.id === c.id ? { ...item, price } : item
                                  );
                                  return syncEventSlots(cur, nextCov);
                                });
                              }}
                              placeholder="Rate ₹"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              patchDay(ev.id, (cur) => {
                                const nextCov = (cur.coverage ?? covList).filter(
                                  (item) => item.id !== c.id
                                );
                                return syncEventSlots(cur, nextCov);
                              })
                            }
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                            title="Remove Coverage Line"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

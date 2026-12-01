"use client";
// Event manager: the events you shoot (wedding, engagement…) and the production crew roles with their rates.
import * as React from "react";
import {
  CalendarDays,
  Clapperboard,
  Pencil,
  Plus,
  Trash2,
  User,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { rupee, uid } from "@/lib/format";
import type { CrewRole, EventType } from "@/lib/types";
import { Stepper } from "@/components/deliverable-catalog";
import * as seed from "@/lib/seed";
import {
  Button,
  Confirm,
  DynIcon,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  toast,
} from "@/components/ui";
import {
  CloudboardProjectHeader,
  CloudboardPillTabs,
  CLOUDBOARD_BTN_PRIMARY,
} from "@/components/layout/project-management-nav";
import { SettingsNav } from "@/components/layout/settings-nav";

const ICONS = [
  "Heart",
  "Sparkles",
  "Cake",
  "Baby",
  "Gift",
  "Briefcase",
  "Package",
  "Star",
  "Camera",
  "Building2",
  "User",
  "Music",
];

export default function EventManagerPage() {
  const s = useStore();
  const [tab, setTab] = React.useState<"events" | "crew">("events");
  const [ev, setEv] = React.useState<{
    item: EventType;
    isNew: boolean;
  } | null>(null);
  const [cr, setCr] = React.useState<{
    item: CrewRole;
    isNew: boolean;
  } | null>(null);
  const [del, setDel] = React.useState<{
    kind: "events" | "crew";
    id: string;
    name: string;
  } | null>(null);

  const roleName = (id: string) =>
    s.crewRoles.find((r) => r.id === id)?.name ?? "";
  const saveEv = () => {
    if (!ev || !ev.item.name.trim()) return;
    s.upsert("eventTypes", { ...ev.item, name: ev.item.name.trim() });
    toast(ev.isNew ? "Event added" : "Event saved");
    setEv(null);
  };
  const saveCr = () => {
    if (!cr || !cr.item.name.trim()) return;
    s.upsert("crewRoles", { ...cr.item, name: cr.item.name.trim() });
    toast(cr.isNew ? "Crew role added" : "Crew role saved");
    setCr(null);
  };
  const toggleRole = (roleId: string) =>
    setEv((c) => {
      if (!c) return c;
      const cur = c.item.production ?? [];
      const has = cur.find((p) => p.roleId === roleId);
      const production = has
        ? cur.map((p) =>
            p.roleId === roleId ? { ...p, enabled: p.enabled === false } : p
          )
        : [
            ...cur,
            { roleId, qty: 1, rateType: "single" as const, enabled: true },
          ];
      return { ...c, item: { ...c.item, production } };
    });

  return (
    <div className="pb-10 text-[#1C0D06]">
      <CloudboardProjectHeader
        title="Event manager"
        subtitle="Events you shoot and the production crew each one needs"
        breadcrumbLabel="Event manager"
        breadcrumbCount={
          tab === "events" ? s.eventTypes.length : s.crewRoles.length
        }
        icon={<CalendarDays size={15} />}
        actions={
          tab === "events" ? (
            <button
              type="button"
              onClick={() =>
                setEv({
                  item: { id: uid("et"), name: "", icon: "Camera", production: [] },
                  isNew: true,
                })
              }
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              <Plus size={15} />
              <span>Add event</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                setCr({
                  item: {
                    id: uid("cr"),
                    name: "",
                    single: 0,
                    full: 0,
                    payout: 0,
                  },
                  isNew: true,
                })
              }
              className={CLOUDBOARD_BTN_PRIMARY}
            >
              <Plus size={15} />
              <span>Add crew role</span>
            </button>
          )
        }
      />

      <div className="space-y-5 px-5 pt-5 sm:px-8">
        <SettingsNav />

        <div>
          <CloudboardPillTabs<"events" | "crew">
            value={tab}
            onChange={setTab}
            tabs={[
              {
                value: "events",
                label: "Events",
                icon: <CalendarDays size={15} />,
                count: s.eventTypes.length,
              },
              {
                value: "crew",
                label: "Crew Production",
                icon: <Clapperboard size={15} />,
                count: s.crewRoles.length,
              },
            ]}
          />
        </div>

        {tab === "events" ? (
          <>
            {s.eventTypes.length === 0 && (
              <div className="rounded-[24px] border border-[#E7D6C1] bg-white">
                <EmptyState
                  icon={<CalendarDays size={22} />}
                  title="No events"
                  text="Add the events your studio shoots."
                />
              </div>
            )}
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {s.eventTypes.map((e) => {
                const prod = (
                  e.production && e.production.length > 0
                    ? e.production
                    : seed.productionTemplateRoles
                ).filter((r) => r.enabled !== false);
                return (
                  <div
                    key={e.id}
                    className="group flex flex-col justify-between rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)] transition hover:-translate-y-0.5 hover:border-[#E7D6C1]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E7D6C1] text-[#C48A5A]">
                            <DynIcon name={e.icon} size={20} />
                          </span>
                          <div>
                            <div className="text-[15.5px] font-bold tracking-tight text-[#1C0D06]">
                              {e.name}
                            </div>
                            <div className="mt-0.5 text-xs font-semibold text-[#C48A5A]">
                              Production: {prod.length} roles configured
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            title="Edit event"
                            onClick={() =>
                              setEv({
                                item: {
                                  ...structuredClone(e),
                                  production:
                                    e.production && e.production.length > 0
                                      ? structuredClone(e.production)
                                      : structuredClone(
                                          seed.productionTemplateRoles
                                        ),
                                },
                                isNew: false,
                              })
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAF6F0] text-[#4A3326] transition hover:bg-[#E7D6C1] hover:text-[#1C0D06]"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            title="Delete event"
                            onClick={() =>
                              setDel({
                                kind: "events",
                                id: e.id,
                                name: e.name,
                              })
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAF6F0] text-[#6E5340] transition hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      <div className="mt-4 border-t border-[#E7D6C1] pt-3.5">
                        <div className="mb-2 text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
                          Production Template
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {prod.slice(0, 6).map((r, i) => (
                            <span
                              key={i}
                              className="rounded-full border border-[#E7D6C1] bg-[#FAF6F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#1C0D06]"
                            >
                              {r.qty > 1 ? `${r.qty}× ` : ""}
                              {roleName(r.roleId) || r.roleId}
                            </span>
                          ))}
                          {prod.length > 6 && (
                            <span className="rounded-full bg-[#FAF6F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#6E5340]">
                              +{prod.length - 6} more
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <>
            {s.crewRoles.length === 0 && (
              <div className="rounded-[24px] border border-[#E7D6C1] bg-white">
                <EmptyState
                  icon={<Clapperboard size={22} />}
                  title="No crew roles"
                  text="Add photographers, videographers and other production roles."
                />
              </div>
            )}
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {s.crewRoles.map((r) => (
                <div
                  key={r.id}
                  className="group flex items-center justify-between gap-3 rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)] transition hover:-translate-y-0.5 hover:border-[#E7D6C1]"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E7D6C1] text-[#C48A5A]">
                      <User size={19} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[15px] font-bold text-[#1C0D06]">
                        {r.name}
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-medium text-[#6E5340]">
                        Single <b className="text-[#1C0D06]">{rupee(r.single)}</b>{" "}
                        · Full day{" "}
                        <b className="text-[#1C0D06]">{rupee(r.full)}</b>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      title="Edit crew role"
                      onClick={() => setCr({ item: { ...r }, isNew: false })}
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAF6F0] text-[#4A3326] transition hover:bg-[#E7D6C1] hover:text-[#1C0D06]"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      title="Delete crew role"
                      onClick={() =>
                        setDel({ kind: "crew", id: r.id, name: r.name })
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAF6F0] text-[#6E5340] transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <Modal
        open={!!ev}
        onClose={() => setEv(null)}
        title={ev?.isNew ? "Add event" : "Edit event"}
        width={560}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEv(null)}>
              Cancel
            </Button>
            <Button disabled={!ev?.item.name.trim()} onClick={saveEv}>
              Save
            </Button>
          </>
        }
      >
        {ev && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Event name" required>
                <Input
                  autoFocus
                  value={ev.item.name}
                  onChange={(e) =>
                    setEv({
                      ...ev,
                      item: { ...ev.item, name: e.target.value },
                    })
                  }
                  placeholder="e.g. Wedding, Baby shower"
                />
              </Field>
              <Field label="Icon">
                <Select
                  value={ev.item.icon}
                  onChange={(e) =>
                    setEv({
                      ...ev,
                      item: { ...ev.item, icon: e.target.value },
                    })
                  }
                >
                  {ICONS.map((i) => (
                    <option key={i} value={i}>
                      {i}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Default production crew">
              <div className="space-y-2">
                {s.crewRoles.map((r) => {
                  const p = (ev.item.production ?? []).find(
                    (x) => x.roleId === r.id && x.enabled !== false
                  );
                  return (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2"
                    >
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={!!p}
                          onChange={() => toggleRole(r.id)}
                        />
                        {r.name}
                      </label>
                      {p && (
                        <Stepper
                          label={r.name}
                          value={p.qty}
                          min={1}
                          onChange={(n) =>
                            setEv({
                              ...ev,
                              item: {
                                ...ev.item,
                                production: (ev.item.production ?? []).map(
                                  (x) =>
                                    x.roleId === r.id ? { ...x, qty: n } : x
                                ),
                              },
                            })
                          }
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </Field>
          </div>
        )}
      </Modal>

      <Modal
        open={!!cr}
        onClose={() => setCr(null)}
        title={cr?.isNew ? "Add crew role" : "Edit crew role"}
        width={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCr(null)}>
              Cancel
            </Button>
            <Button disabled={!cr?.item.name.trim()} onClick={saveCr}>
              Save
            </Button>
          </>
        }
      >
        {cr && (
          <div className="space-y-3.5">
            <Field label="Role name" required>
              <Input
                autoFocus
                value={cr.item.name}
                onChange={(e) =>
                  setCr({
                    ...cr,
                    item: { ...cr.item, name: e.target.value },
                  })
                }
                placeholder="e.g. Candid photographer"
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Half day (₹)">
                <Input
                  type="number"
                  min={0}
                  value={cr.item.single}
                  onChange={(e) =>
                    setCr({
                      ...cr,
                      item: { ...cr.item, single: Number(e.target.value) },
                    })
                  }
                />
              </Field>
              <Field label="Full day (₹)">
                <Input
                  type="number"
                  min={0}
                  value={cr.item.full}
                  onChange={(e) =>
                    setCr({
                      ...cr,
                      item: { ...cr.item, full: Number(e.target.value) },
                    })
                  }
                />
              </Field>
              <Field label="Crew payout (₹)">
                <Input
                  type="number"
                  min={0}
                  value={cr.item.payout}
                  onChange={(e) =>
                    setCr({
                      ...cr,
                      item: { ...cr.item, payout: Number(e.target.value) },
                    })
                  }
                />
              </Field>
            </div>
          </div>
        )}
      </Modal>

      <Confirm
        open={!!del}
        onClose={() => setDel(null)}
        title={`Delete ${del?.name}?`}
        text="Existing projects are not changed."
        confirmLabel="Delete"
        danger
        onConfirm={() => {
          if (del) {
            s.remove(del.kind === "events" ? "eventTypes" : "crewRoles", del.id);
            toast(`${del.name} deleted`);
          }
          setDel(null);
        }}
      />
    </div>
  );
}

"use client";
import * as React from "react";
import Link from "next/link";
import {
  Phone,
  Send,
  Check,
  PhoneCall,
  ChevronDown,
  AlertTriangle,
  Settings2,
  RefreshCw,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { TODAY, dShort, dayName, cn } from "@/lib/format";
import { renderMsg } from "@/lib/messages";
import { waMe } from "@/lib/wa-client";
import type {
  Business,
  CrewSlot,
  Member,
  Project,
  ProjectEvent,
  SlotReminder,
} from "@/lib/types";
import { Badge, Input, toast } from "@/components/ui";
import {
  CloudboardClientTile,
  CLOUDBOARD_BTN_PRIMARY,
  CLOUDBOARD_BTN_SECONDARY,
} from "@/components/layout/production-nav";

/** Ch 8.1 T-1 phone-call checklist */
export const CHECKLIST: { key: string; label: string }[] = [
  { key: "batteries", label: "Batteries charged" },
  { key: "cards", label: "Memory cards empty and formatted" },
  {
    key: "gear",
    label: "Gear tested (bodies, lenses, gimbal, mics, lights, drone)",
  },
  { key: "travel", label: "Travel and pickup confirmed" },
  { key: "dress", label: "Dress code" },
  { key: "venue", label: "Venue location shared" },
  { key: "client", label: "Client contact shared" },
];
type Kind = "first" | "followup" | "ready" | "day";
const daysTo = (d: string) =>
  Math.round(
    (Date.parse(d + "T00:00:00Z") - Date.parse(TODAY + "T00:00:00Z")) /
      86400000
  );

/** Message in the member's language (Tamil / English / both). */
export function reminderText(
  kind: Kind,
  m: Member,
  p: Project,
  e: ProjectEvent,
  crewHead?: string,
  studio = "the studio",
  biz: Pick<Business, "messageTemplates"> = {}
): string {
  const KEY = {
    first: "crew_t5",
    followup: "crew_followup",
    ready: "crew_t2",
  } as const;
  if (kind !== "day")
    return renderMsg(biz, KEY[kind], m.lang ?? "en", {
      name: m.name,
      date: dShort(e.date),
      day: dayName(e.date, true),
      client: p.clientName,
      event: e.name,
      venue: e.venue ?? "venue TBC",
      call_time: e.callTime || "—",
      studio,
    });
  const when = `${dShort(e.date)}${e.callTime ? `, ${e.callTime}` : ""}`;
  const en: Record<Kind, string> = {
    first: `Hi ${m.name}, you have a shoot on ${when}: ${p.clientName} — ${
      e.name
    } at ${e.venue ?? "venue TBC"}. Please reply OK to confirm. — ${studio}`,
    followup: `Hi ${m.name}, you may be busy — reply OK when comfortable. Please do not miss the ${
      e.name
    } shoot for ${p.clientName} on ${dShort(e.date)}.`,
    ready: `Hi ${m.name}, shoot for ${p.clientName} is coming up (${dShort(
      e.date
    )}). Is your luggage and gear packed? Reply Ready.`,
    day: `Good morning ${m.name}! Today: ${p.clientName} — ${
      e.name
    }. Call time ${e.callTime ?? "—"}, venue ${e.venue ?? "—"}${
      e.mapUrl ? `, map ${e.mapUrl}` : ""
    }, client ${p.clientPhone}${crewHead ? `, crew head ${crewHead}` : ""}.`,
  };
  const ta: Record<Kind, string> = {
    first: `வணக்கம் ${m.name}, ${when} அன்று ${p.clientName} — ${e.name} (${
      e.venue ?? "இடம் விரைவில்"
    }) shoot உள்ளது. உறுதிப்படுத்த OK என பதில் அனுப்பவும். — ${studio}`,
    followup: `வணக்கம் ${m.name}, நீங்கள் busy-யாக இருக்கலாம் — வசதியான நேரத்தில் OK என பதில் அனுப்பவும். ${dShort(
      e.date
    )} shoot-ஐ தவறவிட வேண்டாம்.`,
    ready: `வணக்கம் ${m.name}, ${p.clientName} shoot (${dShort(
      e.date
    )}) நெருங்குகிறது. Luggage மற்றும் gear தயாரா? Ready என பதில் அனுப்பவும்.`,
    day: `காலை வணக்கம் ${m.name}! இன்று: ${p.clientName} — ${
      e.name
    }. Call time ${e.callTime ?? "—"}, இடம் ${e.venue ?? "—"}${
      e.mapUrl ? `, map ${e.mapUrl}` : ""
    }, client ${p.clientPhone}${crewHead ? `, crew head ${crewHead}` : ""}.`,
  };
  return m.lang === "ta"
    ? ta[kind]
    : m.lang === "both"
    ? `${ta[kind]}\n\n${en[kind]}`
    : en[kind];
}

const STATE = (
  r: SlotReminder | undefined,
  followHrs: number
): {
  label: string;
  tone: "neutral" | "info" | "ok" | "warn" | "bad" | "violet";
} => {
  if (r?.calledAt) return { label: "Called ✓", tone: "violet" };
  if (r?.readyAt) return { label: "Ready", tone: "ok" };
  if (r?.confirmedAt) return { label: "Confirmed", tone: "ok" };
  if (!r?.sentAt) return { label: "Not sent", tone: "neutral" };
  const hrs = (Date.now() - Date.parse(r.sentAt)) / 3600000;
  return hrs > followHrs
    ? { label: "No reply", tone: "bad" }
    : { label: "Sent", tone: "info" };
};

export function ShootBoard() {
  const s = useStore();
  const followHrs = s.business.followUpHours ?? 6;
  const alertHrs = s.business.alertHours ?? 24;
  const [open, setOpen] = React.useState<string | null>(null);
  const [cfg, setCfg] = React.useState(false);

  const rows = s.projects
    .filter((p) => p.stage !== "cancelled" && p.state === "active")
    .flatMap((p) =>
      p.events
        .filter((e) => !e.cancelled && e.date >= TODAY)
        .map((e) => ({ p, e, crew: e.slots.filter((x) => x.memberId) }))
    )
    .filter((r) => r.crew.length > 0)
    .sort((a, b) => a.e.date.localeCompare(b.e.date));

  const setRem = (
    p: Project,
    e: ProjectEvent,
    slot: CrewSlot,
    patch: Partial<SlotReminder>
  ) =>
    s.patchProject(p.id, (pp) => {
      const sl = pp.events
        .find((z) => z.id === e.id)
        ?.slots.find((z) => z.id === slot.id);
      if (sl) sl.rem = { ...sl.rem, ...patch };
    });

  const send = (
    p: Project,
    e: ProjectEvent,
    slot: CrewSlot,
    m: Member,
    kind: Kind
  ) => {
    const text = reminderText(
      kind,
      m,
      p,
      e,
      s.members.find((x) => x.id === e.crewHeadId)?.name,
      s.brand.name,
      s.business
    );
    window.open(waMe(m.phone, text), "_blank");
    setRem(
      p,
      e,
      slot,
      kind === "first"
        ? { sentAt: new Date().toISOString() }
        : kind === "followup"
        ? { followUpAt: new Date().toISOString() }
        : {}
    );
    s.sendWhatsApp({
      projectId: p.id,
      to: m.phone,
      toName: m.name,
      template: kind,
      text,
    });
  };

  const notConfirmed = rows
    .flatMap(({ p, e, crew }) =>
      crew
        .filter(
          (x) =>
            x.rem?.sentAt &&
            !x.rem.confirmedAt &&
            !x.rem.readyAt &&
            (Date.now() - Date.parse(x.rem.sentAt)) / 3600000 > alertHrs
        )
        .map((x) => ({
          p,
          e,
          x,
          m: s.members.find((mm) => mm.id === x.memberId)!,
        }))
    )
    .filter((r) => r.m);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[#E7D6C1] bg-[#FAF6F0] px-5 py-3.5">
        <p className="text-xs font-medium text-[#6E5340]">
          Every upcoming shoot with its crew: who got the reminder, who
          confirmed, who is ready. Replies (OK / Ready) normally arrive through
          the WhatsApp webhook; until it is connected, tap the buttons to record
          them.
        </p>
        <button
          type="button"
          onClick={() => setCfg(!cfg)}
          className={CLOUDBOARD_BTN_SECONDARY}
        >
          <Settings2 size={14} className="text-[#C48A5A]" />
          <span>Timing</span>
        </button>
      </div>

      {cfg && (
        <div className="rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="text-xs font-bold text-[#1C0D06]">
              Follow-up if no OK after (hours)
              <Input
                type="number"
                min={1}
                value={followHrs}
                onChange={(e) =>
                  s.setBusiness({
                    followUpHours: Math.max(1, Number(e.target.value) || 6),
                  })
                }
                className="mt-1.5"
              />
            </label>
            <label className="text-xs font-bold text-[#1C0D06]">
              Alert admin if still no OK after (hours)
              <Input
                type="number"
                min={1}
                value={alertHrs}
                onChange={(e) =>
                  s.setBusiness({
                    alertHours: Math.max(1, Number(e.target.value) || 24),
                  })
                }
                className="mt-1.5"
              />
            </label>
            <p className="text-xs text-[#6E5340]">
              The days before the shoot (5, 2, 1) are the switches in “When to
              send” on the Message queue tab. Language is set per member in
              Team.
            </p>
          </div>
        </div>
      )}

      {notConfirmed.length > 0 && (
        <div className="overflow-hidden rounded-[24px] border border-rose-200 bg-rose-50/75 p-5">
          <div className="mb-3 flex items-center gap-2.5">
            <AlertTriangle size={18} className="text-rose-600" />
            <div>
              <div className="text-sm font-extrabold text-rose-900">
                Not confirmed
              </div>
              <div className="text-xs text-rose-700">
                {notConfirmed.length} still no OK after {alertHrs} h — call them
              </div>
            </div>
          </div>
          <div className="divide-y divide-rose-200/60">
            {notConfirmed.map(({ p, e, x, m }) => (
              <div
                key={x.id}
                className="flex flex-wrap items-center gap-3 py-2.5 text-sm text-rose-950"
              >
                <span className="flex-1">
                  <b>{m.name}</b> · {p.clientName} — {e.name} ({dShort(e.date)})
                </span>
                <a href={`tel:${m.phone}`} className={CLOUDBOARD_BTN_PRIMARY}>
                  <Phone size={13} />
                  <span>Call</span>
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      {rows.length === 0 && (
        <div className="rounded-[24px] border border-[#E7D6C1] bg-white p-10 text-center text-sm text-[#6E5340] shadow-[0_14px_34px_-16px_rgba(28,13,6,0.08)]">
          No upcoming shoot has a team assigned yet.
        </div>
      )}

      <div className="space-y-4">
        {rows.map(({ p, e, crew }) => {
          const d = daysTo(e.date);
          const phase =
            d <= 0
              ? "Shoot day"
              : d === 1
              ? "T-1 · call everyone"
              : d === 2
              ? "T-2 · packing check"
              : d <= 5
              ? `T-${d} · confirmation`
              : `T-${d}`;
          const done = crew.reduce(
            (a, x) =>
              a + CHECKLIST.filter((c) => x.rem?.checklist?.[c.key]).length,
            0
          );
          const total = crew.length * CHECKLIST.length;
          return (
            <div
              key={p.id + e.id}
              className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7D6C1] px-6 py-4">
                <div>
                  <div className="text-[15.5px] font-bold text-[#1C0D06]">
                    {p.clientName} — {e.name}
                  </div>
                  <div className="mt-0.5 text-xs text-[#6E5340]">
                    {dShort(e.date)}
                    {e.callTime ? ` · call ${e.callTime}` : ""}
                    {e.venue ? ` · ${e.venue}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-bold",
                      d <= 1
                        ? "bg-amber-50 text-amber-800"
                        : "bg-[#E7D6C1] text-[#1C0D06]"
                    )}
                  >
                    {phase}
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#6E5340] tabular">
                    Checklist {done}/{total}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-[#E7D6C1] px-6 pb-3">
                {crew.map((x, idx) => {
                  const m = s.members.find((mm) => mm.id === x.memberId);
                  if (!m) return null;
                  const st = STATE(x.rem, followHrs);
                  const role = s.crewRoles.find((r) => r.id === x.roleId)?.name;
                  const key = e.id + x.id;
                  const ck = CHECKLIST.filter(
                    (c) => x.rem?.checklist?.[c.key]
                  ).length;
                  return (
                    <div key={x.id} className="py-3.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex min-w-[180px] flex-1 items-center gap-3">
                          <CloudboardClientTile name={m.name} index={idx} />
                          <div>
                            <div className="text-sm font-bold text-[#1C0D06]">
                              {m.name}
                            </div>
                            <div className="text-xs text-[#6E5340]">
                              {role}
                              {m.external ? " · Freelancer" : ""}
                            </div>
                          </div>
                        </div>

                        <Badge tone={st.tone} dot>
                          {st.label}
                        </Badge>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {!x.rem?.sentAt ? (
                            <button
                              type="button"
                              onClick={() => send(p, e, x, m, "first")}
                              className={CLOUDBOARD_BTN_SECONDARY}
                            >
                              <Send size={13} className="text-[#C48A5A]" />
                              <span>Send</span>
                            </button>
                          ) : (
                            !x.rem.confirmedAt && (
                              <button
                                type="button"
                                onClick={() =>
                                  send(
                                    p,
                                    e,
                                    x,
                                    m,
                                    st.label === "No reply"
                                      ? "followup"
                                      : "first"
                                  )
                                }
                                className={CLOUDBOARD_BTN_SECONDARY}
                              >
                                <RefreshCw
                                  size={13}
                                  className="text-[#C48A5A]"
                                />
                                <span>Resend</span>
                              </button>
                            )
                          )}
                          {x.rem?.sentAt && !x.rem.confirmedAt && (
                            <button
                              type="button"
                              onClick={() =>
                                setRem(p, e, x, {
                                  confirmedAt: new Date().toISOString(),
                                })
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#6B4A3A] hover:bg-[#FAF6F0]"
                            >
                              <Check size={13} />
                              <span>OK received</span>
                            </button>
                          )}
                          {x.rem?.confirmedAt && !x.rem.readyAt && d <= 2 && (
                            <button
                              type="button"
                              onClick={() => send(p, e, x, m, "ready")}
                              className="inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold text-[#C48A5A] hover:bg-[#E7D6C1]"
                            >
                              Ask Ready
                            </button>
                          )}
                          {x.rem?.confirmedAt && !x.rem.readyAt && (
                            <button
                              type="button"
                              onClick={() =>
                                setRem(p, e, x, {
                                  readyAt: new Date().toISOString(),
                                })
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#6B4A3A] hover:bg-[#FAF6F0]"
                            >
                              <Check size={13} />
                              <span>Ready</span>
                            </button>
                          )}
                          <a
                            href={`tel:${m.phone}`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#4A3326] hover:bg-[#E7D6C1]"
                          >
                            <Phone size={13} />
                            <span>Call</span>
                          </a>
                          <Link
                            href={`/projects/${p.id}?tab=shoots`}
                            className="inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold text-[#4A3326] hover:bg-[#E7D6C1]"
                          >
                            Replace
                          </Link>
                          <button
                            type="button"
                            onClick={() => setOpen(open === key ? null : key)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#FAF6F0] px-2.5 font-mono text-xs font-bold text-[#1C0D06] hover:bg-[#E7D6C1]"
                          >
                            <ChevronDown
                              size={13}
                              className={cn(
                                "transition-transform",
                                open === key && "rotate-180"
                              )}
                            />
                            <span>
                              {ck}/{CHECKLIST.length}
                            </span>
                          </button>
                        </div>
                      </div>

                      {open === key && (
                        <div className="mt-3 rounded-2xl border border-[#E7D6C1] bg-[#FAF6F0] p-4">
                          <div className="mb-2.5 flex items-center gap-2 text-xs font-bold text-[#1C0D06]">
                            <PhoneCall size={13} />
                            <span>T-1 call checklist</span>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {CHECKLIST.map((c) => (
                              <label
                                key={c.key}
                                className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1C0D06]"
                              >
                                <input
                                  type="checkbox"
                                  className="h-4 w-4 accent-[#C48A5A]"
                                  checked={!!x.rem?.checklist?.[c.key]}
                                  onChange={(ev) =>
                                    setRem(p, e, x, {
                                      checklist: {
                                        ...x.rem?.checklist,
                                        [c.key]: ev.target.checked,
                                      },
                                    })
                                  }
                                />
                                <span>{c.label}</span>
                              </label>
                            ))}
                          </div>
                          <button
                            type="button"
                            disabled={ck < CHECKLIST.length}
                            onClick={() => {
                              setRem(p, e, x, {
                                calledAt: new Date().toISOString(),
                              });
                              toast(`${m.name} marked Called ✓`);
                            }}
                            className={cn("mt-3", CLOUDBOARD_BTN_PRIMARY)}
                          >
                            <Check size={13} />
                            <span>Mark called</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-[#E7D6C1] bg-[#FAF6F0] px-6 py-3 text-xs text-[#6E5340]">
                Shoot-day morning message goes automatically at the time set on
                the Message queue tab
                {e.crewHeadId
                  ? ` · crew head ${
                      s.members.find((mm) => mm.id === e.crewHeadId)?.name
                    }`
                  : ""}
                .{" "}
                <button
                  type="button"
                  className="font-bold text-[#C48A5A] hover:underline"
                  onClick={() => {
                    crew.forEach((x) => {
                      const m = s.members.find((mm) => mm.id === x.memberId);
                      if (m)
                        s.sendWhatsApp({
                          projectId: p.id,
                          to: m.phone,
                          toName: m.name,
                          template: "day",
                          text: reminderText(
                            "day",
                            m,
                            p,
                            e,
                            s.members.find((z) => z.id === e.crewHeadId)?.name,
                            s.brand.name,
                            s.business
                          ),
                        });
                    });
                    toast("Shoot-day message queued for the crew");
                  }}
                >
                  Send now
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

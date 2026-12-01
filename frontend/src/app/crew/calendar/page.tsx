"use client";
import * as React from "react";
import { Ban, CalendarDays, CalendarOff, Camera, CheckCircle2, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  TODAY,
  addDays,
  cn,
  dLong,
  iso,
  monthName,
  parse,
  uid,
} from "@/lib/format";
import { Button, Field, Input, Modal, Select, toast } from "@/components/ui";
import { useCrewMember } from "@/lib/session";
import { CrewKpiCard } from "@/components/crew/crew-kpi-card";

export default function CrewCalendar() {
  const s = useStore();
  const me = useCrewMember();
  const [cursor, setCursor] = React.useState(TODAY.slice(0, 7) + "-01");
  const [sel, setSel] = React.useState<string | null>(null);
  const [f, setF] = React.useState({ reason: "Busy elsewhere", end: "" });

  const first = parse(cursor);
  const m = first.getUTCMonth();
  const start = addDays(cursor, -((first.getUTCDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));

  const shootOn = (d: string) =>
    s.projects.some(
      (p) =>
        p.stage !== "cancelled" &&
        p.events.some(
          (e) => e.date === d && e.slots.some((x) => x.memberId === me.id)
        )
    );
  const blockOn = (d: string) =>
    s.blocks.find((b) => b.memberId === me.id && b.start <= d && b.end >= d);
  const selBlock = sel ? blockOn(sel) : undefined;

  const activeBlocks = s.blocks.filter(
    (b) => b.memberId === me.id && b.end >= TODAY
  );
  const monthDays = days.filter((d) => parse(d).getUTCMonth() === m);
  const monthShootsCount = monthDays.filter((d) => shootOn(d)).length;
  const monthBlockedCount = monthDays.filter((d) => !!blockOn(d)).length;
  const availableDaysCount = monthDays.filter(
    (d) => d >= TODAY && !shootOn(d) && !blockOn(d)
  ).length;
  const allAssignedShootsCount = s.projects
    .filter((p) => p.stage !== "cancelled")
    .flatMap((p) =>
      p.events.filter(
        (e) => e.date >= TODAY && e.slots.some((x) => x.memberId === me.id)
      )
    ).length;

  return (
    <div className="space-y-6 text-[#1C0D06]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-extrabold tracking-tight text-[#1C0D06]">
            My calendar
          </h1>
          <p className="mt-0.5 text-xs font-medium text-[#6E5340] sm:text-[13px]">
            Tap any date to block it. The studio sees blocked dates in grey and
            won&apos;t assign you.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCursor(TODAY.slice(0, 7) + "-01")}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E7D6C1] bg-white px-3.5 text-xs font-bold text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
        >
          Jump to Current Month
        </button>
      </div>

      {/* 4 Modern Pastel Crew Calendar KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CrewKpiCard
          pastel="honey"
          icon={<Camera size={17} />}
          title="Assigned Shoots"
          metric={allAssignedShootsCount}
          sub="Upcoming studio shoots assigned to you"
          href="/crew"
        />

        <CrewKpiCard
          pastel="sky"
          icon={<CalendarDays size={17} />}
          title={`${monthName(m)} Shoots`}
          metric={monthShootsCount}
          sub={`Events in ${monthName(m)} ${first.getUTCFullYear()}`}
        />

        <CrewKpiCard
          pastel="rose"
          icon={<Ban size={17} />}
          title="Blocked / Leave"
          metric={activeBlocks.length}
          sub={`${monthBlockedCount} blocked day(s) this month`}
        />

        <CrewKpiCard
          pastel="lavender"
          icon={<CheckCircle2 size={17} />}
          title="Available Days"
          metric={availableDaysCount}
          sub="Open dates remaining in this month"
        />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[1.45fr_1fr]">
        {/* Crisp Cloudboard Calendar Card */}
        <div className="rounded-[24px] border border-[#E7D6C1] bg-white p-5 shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)] sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <button
              type="button"
              aria-label="Previous"
              onClick={() =>
                setCursor(
                  iso(new Date(Date.UTC(first.getUTCFullYear(), m - 1, 1)))
                )
              }
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
            >
              <ChevronLeft size={17} />
            </button>
            <span className="text-[16px] font-extrabold tracking-tight text-[#1C0D06]">
              {monthName(m)} {first.getUTCFullYear()}
            </span>
            <button
              type="button"
              aria-label="Next"
              onClick={() =>
                setCursor(
                  iso(new Date(Date.UTC(first.getUTCFullYear(), m + 1, 1)))
                )
              }
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7D6C1] bg-[#FAF6F0] text-[#1C0D06] transition hover:border-[#C48A5A] hover:bg-[#E7D6C1]"
            >
              <ChevronRight size={17} />
            </button>
          </div>

          <div className="grid grid-cols-7 text-center text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-[#6E5340]">
            {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d, i) => (
              <div key={i} className="py-2">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {days.map((d) => {
              const shoot = shootOn(d);
              const blk = blockOn(d);
              const inMonth = parse(d).getUTCMonth() === m;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setF({ reason: "Busy elsewhere", end: d });
                    setSel(d);
                  }}
                  disabled={d < TODAY}
                  className={cn(
                    "flex h-12 flex-col items-center justify-center rounded-2xl border font-mono text-sm font-bold transition disabled:opacity-40 md:h-15",
                    !inMonth && "opacity-35",
                    shoot
                      ? "border-rose-300 bg-rose-50 text-rose-700 shadow-2xs"
                      : blk
                      ? "border-[#E7D6C1] bg-[#FAF6F0] text-[#6E5340] line-through"
                      : d === TODAY
                      ? "border-[#C48A5A] bg-gradient-to-br from-[#1C0D06] to-[#1C0D06] text-white shadow-sm"
                      : "border-[#E7D6C1] bg-white text-[#1C0D06] hover:border-[#C48A5A] hover:bg-[#FAF6F0]"
                  )}
                >
                  <span>{Number(d.slice(8))}</span>
                  {shoot && (
                    <span className="mt-0.5 text-[9px] font-extrabold uppercase text-rose-600">
                      Shoot
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap gap-5 border-t border-[#E7D6C1] pt-3.5 text-xs font-semibold text-[#6E5340]">
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border border-rose-300 bg-rose-50" />
              Shoot Scheduled
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border border-[#E7D6C1] bg-[#FAF6F0]" />
              Blocked Date
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded bg-[#1C0D06]" />
              Today
            </span>
          </div>
        </div>

        {/* Blocked Dates Cloudboard Card */}
        <div className="overflow-hidden rounded-[24px] border border-[#E7D6C1] bg-white shadow-[0_16px_38px_-16px_rgba(28,13,6,0.08)]">
          <div className="flex items-center gap-3 border-b border-[#E7D6C1] px-5 py-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E7D6C1] text-[#C48A5A]">
              <CalendarOff size={17} />
            </span>
            <div>
              <h2 className="text-[15px] font-bold text-[#1C0D06]">
                Blocked Dates ({activeBlocks.length})
              </h2>
              <p className="text-xs text-[#6E5340]">
                Tap the trash icon to reopen availability
              </p>
            </div>
          </div>

          <div className="divide-y divide-[#E7D6C1]">
            {activeBlocks.map((b) => (
              <div
                key={b.id}
                className="flex items-center gap-3 px-5 py-3.5 text-sm transition hover:bg-[#FAF6F0]"
              >
                <span className="flex-1">
                  <b className="font-bold text-[#1C0D06]">{b.title}</b>
                  <span className="mt-0.5 block text-xs text-[#6E5340]">
                    {dLong(b.start)}
                    {b.end !== b.start ? ` → ${dLong(b.end)}` : ""}
                  </span>
                </span>
                <button
                  type="button"
                  title="Remove block"
                  onClick={() => {
                    s.remove("blocks", b.id);
                    toast("Date unblocked");
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FAF6F0] text-[#6E5340] transition hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {activeBlocks.length === 0 && (
              <p className="p-8 text-center text-sm text-[#6E5340]">
                No blocked dates. Tap any calendar date to mark unavailability.
              </p>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={!!sel}
        onClose={() => setSel(null)}
        title={sel ? dLong(sel) : ""}
        width={420}
        footer={
          selBlock ? (
            <Button
              variant="danger"
              onClick={() => {
                s.remove("blocks", selBlock.id);
                setSel(null);
                toast("Date unblocked");
              }}
            >
              Unblock
            </Button>
          ) : shootOn(sel ?? "") ? (
            <Button variant="secondary" onClick={() => setSel(null)}>
              Close
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setSel(null)}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (!sel) return;
                  s.upsert("blocks", {
                    id: uid("b"),
                    type:
                      f.reason === "Other studio shoot"
                        ? "external"
                        : "personal",
                    title: f.reason,
                    start: sel,
                    end: f.end < sel ? sel : f.end,
                    memberId: me.id,
                  });
                  s.notify(
                    `${me.name} blocked ${dLong(sel)} (${f.reason})`,
                    "/calendar"
                  );
                  setSel(null);
                  toast("Date blocked — studio informed");
                }}
              >
                Block date
              </Button>
            </>
          )
        }
      >
        {selBlock ? (
          <p className="text-sm text-[#6E5340]">Blocked: {selBlock.title}</p>
        ) : shootOn(sel ?? "") ? (
          <p className="text-sm text-[#6E5340]">
            You have a shoot on this date. Contact the studio to change it.
          </p>
        ) : (
          <div className="space-y-3">
            <Field label="Reason">
              <Select
                value={f.reason}
                onChange={(e) => setF({ ...f, reason: e.target.value })}
              >
                <option>Busy elsewhere</option>
                <option>Other studio shoot</option>
                <option>Leave</option>
                <option>Travel</option>
              </Select>
            </Field>
            <Field label="Until (optional)">
              <Input
                type="date"
                value={f.end}
                min={sel ?? undefined}
                onChange={(e) => setF({ ...f, end: e.target.value })}
              />
            </Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
